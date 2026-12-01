/**
 * 3DStreet AI Generator - Splat Tab
 *
 * Turns a source into a 3D Gaussian Splat (.ply) via a model picker, mirroring
 * how the image generator offers multiple models:
 *   - "Image → Splat (SHARP)"   — single image in, via kfarr/sharp-ml
 *   - "Video → Splat (vid2scene)" — a short phone video in, via the vid2scene
 *     pipeline packaged as a Replicate Cog (frame extraction → GLOMAP SfM →
 *     gsplat training → .ply). See docs/vid2scene-video-to-splat.md.
 *
 * Both routes go through the same generateReplicateSplat Cloud Function and the
 * same async, browser-independent flow: generateReplicateSplat creates a
 * generation job (with a Replicate webhook) and returns its jobId immediately.
 * When the job finishes, the webhook saves the .ply to the user's gallery
 * server-side, so it lands even if this tab was closed. This UI polls
 * getGenerationJobStatus only to reflect progress and show the result while open.
 *
 * The one structural difference between the two: an image is small enough to
 * base64 through the callable, but a video is not — so video mode uploads the
 * file straight to Firebase Storage (resumable, with progress) and passes the
 * storage PATH to the function, which briefly makes it fetchable for Replicate
 * and cleans it up when the job finishes.
 *
 * The saved asset is an ASSET_TYPES.SPLAT / SPLAT_OUTPUT, which can be dragged
 * into a scene from the editor's Assets panel just like a mesh.
 */

import FluxUI from './main.js';
import ImageUploadUtils from './image-upload-utils.js';
import useImageGenStore from './store.js';
import { httpsCallable } from 'firebase/functions';
import { functions, auth, storage } from '@shared/services/firebase.js';
import { ref as storageRef, uploadBytesResumable } from 'firebase/storage';
import posthog from 'posthog-js';
import { syncJobNotifyEmail } from './job-notify.js';
import {
  pollGenerationJob,
  forceJobNotifyEmail
} from '@shared/utils/generationJobs.js';
import { t } from './i18n/messages.js';
import {
  pickImageFromAssets,
  pickVideoFromAssets
} from './mount-asset-picker.jsx';
import { mountModelSelector } from './mount-model-selector.js';
import { isTokenExhaustedError } from '@shared/utils/tokens.js';

// Shared notice for all vid2scene tiers.
const VID2SCENE_NOTICE = t('splat.vid2sceneNotice');

// Client-side model catalog for the Splat tab. The authoritative token charge
// and model config live server-side (public/functions/replicate-models.js);
// these values drive only the dropdown, button label, and the client pre-check.
const SPLAT_MODELS = {
  'sharp-ml': {
    label: t('splat.modelSharpLabel'),
    inputKind: 'image',
    tokenCost: 1,
    etaText: t('splat.etaAboutFiveMinutes'),
    blurb: t('splat.blurbSharp'),
    notice: t('splat.noticeSharp')
  },
  // vid2scene quality tiers — same pipeline, different frames/steps/gaussians
  // budgets (the knobs live on the server-side model config). The three tiers
  // share ONE dropdown entry (`tierGroup`); the active tier is picked with the
  // Basic/High/Max buttons below the source video and is what's submitted as
  // model_id. `vid2scene` (High) is the tier the dropdown entry lands on.
  // `videoHint` is the recommended source length, derived from each tier's
  // frame budget (300/450/900 frames ≈ 10/15/30 s of unique frames at 30 fps;
  // beyond ~2.5x that, subsampling gets sparse and quality drops). etaText
  // reflects the 2026-06-11 calibration wall times.
  'vid2scene-basic': {
    label: t('splat.modelVid2sceneBasicLabel'),
    tierGroup: 'vid2scene',
    tier: t('splat.tierBasic'),
    videoHint: t('splat.videoHintBasic'),
    inputKind: 'video',
    tokenCost: 15,
    etaText: t('splat.etaAboutThirtyMinutes'),
    blurb: t('splat.blurbVid2sceneBasic'),
    notice: VID2SCENE_NOTICE
  },
  vid2scene: {
    label: t('splat.modelVid2sceneHighLabel'),
    groupLabel: t('splat.modelVid2sceneGroupLabel'),
    tierGroup: 'vid2scene',
    tier: t('splat.tierHigh'),
    videoHint: t('splat.videoHintHigh'),
    inputKind: 'video',
    tokenCost: 30,
    etaText: t('splat.etaAboutAnHour'),
    blurb: t('splat.blurbVid2sceneHigh'),
    notice: VID2SCENE_NOTICE
  },
  'vid2scene-max': {
    label: t('splat.modelVid2sceneMaxLabel'),
    tierGroup: 'vid2scene',
    tier: t('splat.tierMax'),
    videoHint: t('splat.videoHintMax'),
    inputKind: 'video',
    tokenCost: 60,
    etaText: t('splat.etaOneToTwoHours'),
    blurb: t('splat.blurbVid2sceneMax'),
    notice: VID2SCENE_NOTICE
  }
};

const DEFAULT_SPLAT_MODEL = 'sharp-ml';

// The source video is capped by the user's plan-scaled PER-FILE limit
// (MAX_FILE_BYTES_BY_PLAN in public/functions/asset-quota.js — FREE 100 MB /
// PRO 1 GB / MAX 5 GB, type-agnostic by design), fetched via getUploadQuota's
// `perFileLimit`. Only the per-file gate applies: the video is transient
// (deleted server-side when the job finishes, never a gallery asset), so the
// total-storage quota is irrelevant here. This constant is the FALLBACK used
// when the plan can't be resolved (signed out, callable unavailable); decimal
// MB to match how plan limits are displayed. Storage rules hold the 5 GB hard
// ceiling either way.
const VIDEO_FALLBACK_MAX_BYTES = 200 * 1000 * 1000; // 200 MB

const SplatTab = {
  elements: {},
  currentModelId: DEFAULT_SPLAT_MODEL,
  sourceImageData: null, // full data URL of the uploaded source image
  sourceVideoFile: null, // File object for the uploaded source video
  // Or a video picked from the asset library: { url, name, size }. Sent to
  // the server as its download URL — never its Storage path, which the
  // callable would treat as a temp upload and delete after the job.
  sourceVideoAsset: null,
  currentSplatUrl: '',
  timerInterval: null,
  startTime: null,
  activePoll: null, // { promise, cancel } from pollGenerationJob
  activeJobId: null, // in-flight job — target of the email toggle

  init() {
    const container = document.getElementById('splat-tab');
    if (!container) {
      console.error('Splat Tab: container element not found!');
      return;
    }

    this.createTabContent(container);
    this.getElements();
    this.setupEventListeners();
    this.selectModel(this.currentModelId);

    FluxUI.tabModules.splat = this;
  },

  modelOptions() {
    // One option per model "group": tiered models collapse into a single
    // dropdown entry (the entry whose id === its tierGroup), badged with the
    // group's cost range; the tier itself is picked with the quality buttons.
    return Object.entries(SPLAT_MODELS)
      .filter(([id, m]) => !m.tierGroup || id === m.tierGroup)
      .map(([id, m]) => {
        const option = { id, name: m.groupLabel || m.label };
        if (!m.tierGroup) return { ...option, tokenCost: m.tokenCost };
        const costs = Object.values(SPLAT_MODELS)
          .filter((tier) => tier.tierGroup === m.tierGroup)
          .map((tier) => tier.tokenCost);
        return {
          ...option,
          tokenCostLabel: `${Math.min(...costs)}–${Math.max(...costs)}`
        };
      });
  },

  qualityButtonsHtml() {
    // Colors live on .splat-tier-btn[.selected] in styles/styles.css (with
    // .dark variants) — Tailwind-utility colors here would miss the dark theme.
    return Object.entries(SPLAT_MODELS)
      .filter(([, m]) => m.tierGroup)
      .map(
        ([id, m]) => `
          <button type="button" data-tier-id="${id}"
            class="splat-tier-btn border rounded-lg px-1 py-2 text-sm text-center transition-colors">
            <span class="block font-medium">${m.tier}</span>
            <span class="block text-xs mt-0.5">${t('splat.tokensCount', { count: m.tokenCost })}</span>
          </button>`
      )
      .join('');
  },

  createTabContent(container) {
    container.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <!-- Parameters Column -->
        <div class="lg:col-span-1 bg-white rounded-lg shadow p-6">
          <h2 class="text-lg font-medium mb-1">${t('splat.createSplatHeading')}</h2>
          <p class="text-sm text-gray-500 mb-4">
            ${t('splat.createSplatDescription')}
          </p>

          <!-- Model selector -->
          <div class="mb-4">
            <label class="block text-sm font-medium text-gray-700 mb-1">${t('splat.modelLabel')}</label>
            <div id="splat-model-selector-container"></div>
          </div>

          <!-- Source Image (image models) -->
          <div id="splat-image-block" class="mb-4">
            <label class="block text-sm font-medium text-gray-700 mb-1">
              ${t('splat.sourceImageLabel')} <span class="text-red-500">*</span>
            </label>
            <label id="splat-source-upload-label"
              class="flex items-center justify-center w-full h-20 border-2 border-gray-300 border-dashed rounded-lg cursor-pointer hover:bg-gray-50">
              <div class="flex flex-col items-center">
                <p class="text-sm text-gray-500">${t('splat.imageUploadPrompt')}</p>
                <p id="splat-source-name" class="text-xs text-gray-400 mt-1">${t('splat.noFileSelected')}</p>
              </div>
              <input id="splat-source-input" type="file" class="hidden" accept="image/png, image/jpeg, image/jpg, image/webp" />
            </label>
            <button id="splat-source-pick" type="button" class="flex items-center justify-center gap-1 w-full mt-2 px-3 py-1.5 text-sm text-gray-500 border border-gray-300 rounded-lg hover:bg-gray-50">
              ${t('splat.chooseFromAssets')}
            </button>
            <div id="splat-source-preview-container" class="hidden relative mt-2">
              <img id="splat-source-preview" class="w-full rounded-lg border border-gray-300" alt="${t('splat.selectedImageAlt')}">
              <button id="splat-source-clear"
                class="absolute top-2 right-2 p-1 bg-white bg-opacity-80 rounded-full hover:bg-opacity-100 hover:bg-red-50 shadow"
                title="${t('splat.clearImageTitle')}">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-gray-600 hover:text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          <!-- Source Video (video models) -->
          <div id="splat-video-block" class="mb-4 hidden">
            <label class="block text-sm font-medium text-gray-700 mb-1">
              ${t('splat.sourceVideoLabel')} <span class="text-red-500">*</span>
            </label>
            <label id="splat-video-upload-label"
              class="flex items-center justify-center w-full h-20 border-2 border-gray-300 border-dashed rounded-lg cursor-pointer hover:bg-gray-50">
              <div class="flex flex-col items-center">
                <p class="text-sm text-gray-500">${t('splat.videoUploadPrompt')}</p>
                <p id="splat-video-name" class="text-xs text-gray-400 mt-1">${t('splat.noFileSelected')}</p>
              </div>
              <input id="splat-video-input" type="file" class="hidden" accept="video/mp4, video/quicktime, video/webm, video/*" />
            </label>
            <button id="splat-video-pick" type="button" class="flex items-center justify-center gap-1 w-full mt-2 px-3 py-1.5 text-sm text-gray-500 border border-gray-300 rounded-lg hover:bg-gray-50">
              ${t('splat.chooseFromAssets')}
            </button>
            <div id="splat-video-selected" class="hidden relative mt-2 flex items-center justify-between bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">
              <span id="splat-video-selected-name" class="text-sm text-gray-700 truncate"></span>
              <button id="splat-video-clear"
                class="ml-2 p-1 rounded-full hover:bg-red-50 shadow-sm" title="${t('splat.clearVideoTitle')}">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-gray-600 hover:text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          <!-- Quality tier (tiered models, e.g. vid2scene) — three budgets of
               the same pipeline; the active button decides the model_id. -->
          <div id="splat-quality-block" class="mb-4 hidden">
            <label class="block text-sm font-medium text-gray-700 mb-1">${t('splat.qualityLabel')}</label>
            <div id="splat-quality-buttons" class="grid grid-cols-3 gap-2">
              ${this.qualityButtonsHtml()}
            </div>
          </div>

          <p id="splat-model-blurb" class="text-xs text-gray-400 mb-4"></p>

          <!-- Generate Button -->
          <button id="splat-generate-btn"
            class="w-full flex items-center justify-center bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-2 px-4 rounded-lg transition-colors">
            <svg id="splat-generate-spinner" class="hidden animate-spin -ml-1 mr-2 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
              <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
            </svg>
            <span id="splat-generate-text">${t('splat.generateSplat')}</span>
          </button>

          <!-- Email when done. Hidden until a job is in flight — mid-render
               it's the "you can close this tab" affordance; toggling writes
               through to the job doc (setGenerationJobNotify). Default on:
               splats take minutes, so most users navigate away. The email is
               suppressed server-side if the tab is still open when it
               finishes (see generation-job-reconcile.js). -->
          <label id="splat-notify-email-row" class="hidden flex items-center gap-2 mt-3 text-sm text-gray-600 cursor-pointer select-none">
            <input id="splat-notify-email" type="checkbox" checked
              class="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500" />
            ${t('splat.emailWhenReady')}
          </label>

          <!-- Research preview / license notice (model-aware) -->
          <p id="splat-model-notice" class="text-[11px] leading-relaxed text-gray-400 mt-3"></p>
        </div>

        <!-- Preview Column -->
        <div class="lg:col-span-2 bg-white rounded-lg shadow p-6">
          <h2 class="text-lg font-medium mb-4">${t('splat.resultHeading')}</h2>

          <div id="splat-preview-container"
            class="relative flex items-center justify-center bg-gray-800 rounded-lg border border-gray-700"
            style="min-height: 320px;">

            <!-- Placeholder -->
            <div id="splat-placeholder" class="text-center text-gray-300 p-8">
              <svg class="mx-auto h-12 w-12 mb-3" fill="currentColor" viewBox="0 0 24 24">
                <circle cx="7" cy="8" r="1.6" /><circle cx="13" cy="6" r="1.2" />
                <circle cx="17" cy="10" r="1.8" /><circle cx="9" cy="13" r="1.3" />
                <circle cx="15" cy="15" r="1.5" /><circle cx="6" cy="17" r="1.2" />
                <circle cx="12" cy="18" r="1.7" /><circle cx="18" cy="17" r="1.1" />
              </svg>
              <p id="splat-placeholder-text" class="text-sm">${t('splat.placeholderText')}</p>
            </div>

            <!-- Loading -->
            <div id="splat-loading-indicator" class="hidden text-center text-gray-300 p-8">
              <svg class="mx-auto animate-spin h-10 w-10 text-indigo-400 mb-3" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
              </svg>
              <p id="splat-loading-text" class="text-sm">${t('splat.uploading')}</p>
              <p id="splat-loading-subtext" class="text-xs text-gray-400 mt-1 hidden">${t('splat.loadingSubtextDefault')}</p>
            </div>

            <!-- Result -->
            <div id="splat-result" class="hidden w-full p-4">
              <iframe id="splat-viewer-frame"
                class="w-full rounded-lg border border-gray-200 bg-gray-800"
                style="height: max(360px, 55vh);"
                title="${t('splat.viewerFrameTitle')}"
                allow="fullscreen"></iframe>
              <p class="text-xs text-gray-500 mt-2 mb-3 text-center">
                ${t('splat.resultHint')}
              </p>
              <div class="flex items-center justify-center gap-3">
                <a id="splat-open-btn" href="#" target="_blank" rel="noopener"
                  class="inline-flex items-center px-3 py-2 text-sm rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-medium">
                  ${t('splat.openInEditor')}
                </a>
                <button id="splat-download-btn"
                  class="inline-flex items-center px-3 py-2 text-sm rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700">
                  ${t('splat.download')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  },

  getElements() {
    const byId = (id) => document.getElementById(id);
    this.elements = {
      modelSelectorContainer: byId('splat-model-selector-container'),
      modelBlurb: byId('splat-model-blurb'),
      modelNotice: byId('splat-model-notice'),
      imageBlock: byId('splat-image-block'),
      videoBlock: byId('splat-video-block'),
      qualityBlock: byId('splat-quality-block'),
      qualityButtons: byId('splat-quality-buttons'),
      // image inputs
      sourceUploadLabel: byId('splat-source-upload-label'),
      sourceInput: byId('splat-source-input'),
      sourceName: byId('splat-source-name'),
      sourcePreviewContainer: byId('splat-source-preview-container'),
      sourcePreview: byId('splat-source-preview'),
      sourceClear: byId('splat-source-clear'),
      sourcePick: byId('splat-source-pick'),
      // video inputs
      videoUploadLabel: byId('splat-video-upload-label'),
      videoInput: byId('splat-video-input'),
      videoName: byId('splat-video-name'),
      videoSelected: byId('splat-video-selected'),
      videoSelectedName: byId('splat-video-selected-name'),
      videoClear: byId('splat-video-clear'),
      videoPick: byId('splat-video-pick'),
      // shared
      generateBtn: byId('splat-generate-btn'),
      generateSpinner: byId('splat-generate-spinner'),
      generateText: byId('splat-generate-text'),
      notifyEmail: byId('splat-notify-email'),
      notifyEmailRow: byId('splat-notify-email-row'),
      previewContainer: byId('splat-preview-container'),
      placeholder: byId('splat-placeholder'),
      placeholderText: byId('splat-placeholder-text'),
      loadingIndicator: byId('splat-loading-indicator'),
      loadingText: byId('splat-loading-text'),
      loadingSubtext: byId('splat-loading-subtext'),
      result: byId('splat-result'),
      viewerFrame: byId('splat-viewer-frame'),
      openBtn: byId('splat-open-btn'),
      downloadBtn: byId('splat-download-btn')
    };
  },

  setupEventListeners() {
    const els = this.elements;

    // Same dropdown as the image tab, with each model's token cost badged
    this.modelSelector = mountModelSelector(els.modelSelectorContainer, {
      value: this.currentModelId,
      options: this.modelOptions(),
      onChange: (modelId) => this.selectModel(modelId)
    });

    els.qualityButtons.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tier-id]');
      if (btn) this.selectModel(btn.dataset.tierId);
    });

    // Image input
    els.sourceInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) =>
        this.setSourceImage(event.target.result, file.name);
      reader.readAsDataURL(file);
    });

    ImageUploadUtils.setupDragAndDrop(
      els.sourceUploadLabel,
      els.sourceInput,
      (dataUrl, fileName) => this.setSourceImage(dataUrl, fileName)
    );

    els.sourceClear.addEventListener('click', (e) => {
      e.preventDefault();
      this.clearSourceImage();
    });

    els.sourcePick.addEventListener('click', () =>
      this.pickSourceImageFromAssets()
    );

    // Video input
    els.videoInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      this.setSourceVideo(file);
    });

    els.videoClear.addEventListener('click', (e) => {
      e.preventDefault();
      this.clearSourceVideo();
    });

    els.videoPick.addEventListener('click', () =>
      this.pickSourceVideoFromAssets()
    );

    els.generateBtn.addEventListener('click', () => this.generateSplat());

    // Mid-render email opt-in writes through to the in-flight job doc
    els.notifyEmail?.addEventListener('change', () => {
      syncJobNotifyEmail(this.activeJobId, els.notifyEmail);
    });

    els.downloadBtn.addEventListener('click', () => {
      if (this.currentSplatUrl) this.downloadSplat();
    });
  },

  currentModel() {
    return (
      SPLAT_MODELS[this.currentModelId] || SPLAT_MODELS[DEFAULT_SPLAT_MODEL]
    );
  },

  // Switch the active model: toggles which source input is shown and updates the
  // labels/notice/button. Selecting a model does not clear the other source so a
  // user can flip back and forth, but generateSplat only reads the active one.
  selectModel(modelId) {
    if (!SPLAT_MODELS[modelId]) modelId = DEFAULT_SPLAT_MODEL;
    this.currentModelId = modelId;
    const model = this.currentModel();
    const els = this.elements;

    const isVideo = model.inputKind === 'video';
    els.imageBlock.classList.toggle('hidden', isVideo);
    els.videoBlock.classList.toggle('hidden', !isVideo);

    // Tiered model → show the quality row and highlight the active tier.
    els.qualityBlock.classList.toggle('hidden', !model.tierGroup);
    els.qualityButtons.querySelectorAll('[data-tier-id]').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.tierId === modelId);
    });

    els.modelBlurb.textContent = model.blurb;
    els.modelNotice.innerHTML = model.notice;
    // The dropdown carries one entry per group, valued at the group's default
    // tier id — keep it on that entry while tier buttons change the model.
    this.modelSelector?.update({ value: model.tierGroup || modelId });

    this.updateGenerateLabel();
  },

  updateGenerateLabel() {
    const cost = this.currentModel().tokenCost;
    const label = t('splat.generateSplatWithTokens', { count: cost });
    if (this.elements.generateText) {
      this.elements.generateText.textContent = label;
    }
  },

  setSourceImage(dataUrl, fileName = t('splat.defaultImageFilename')) {
    this.sourceImageData = dataUrl;
    this.elements.sourceName.textContent = fileName;
    this.elements.sourcePreview.src = dataUrl;
    this.elements.sourceUploadLabel.classList.add('hidden');
    this.elements.sourcePick.classList.add('hidden');
    this.elements.sourcePreviewContainer.classList.remove('hidden');
  },

  // Fill the source image from the user's asset library (#2188).
  async pickSourceImageFromAssets() {
    try {
      const picked = await pickImageFromAssets({
        title: t('splat.chooseSourceImage')
      });
      if (!picked) return;
      this.setSourceImage(picked.dataUrl, picked.name);
      posthog.capture('generator_source_image_picked', { tab: 'splat' });
    } catch (error) {
      console.error('Failed to load image from assets:', error);
      FluxUI.showNotification(t('splat.chooseImageFromAssetsFailed'), 'error');
    }
  },

  clearSourceImage() {
    this.sourceImageData = null;
    this.elements.sourceInput.value = '';
    this.elements.sourceName.textContent = t('splat.noFileSelected');
    this.elements.sourcePreview.src = '';
    this.elements.sourcePreviewContainer.classList.add('hidden');
    this.elements.sourceUploadLabel.classList.remove('hidden');
    this.elements.sourcePick.classList.remove('hidden');
  },

  // Plan-scaled per-file cap check. Resolves to an error message when the
  // file exceeds the user's per-file limit, else null. Falls back to the
  // flat 200 MB guard when the plan can't be resolved.
  async videoSizeError(file) {
    // A library video with no recorded size can't be checked here; the
    // server still enforces its own limits.
    if (!Number.isFinite(file?.size)) return null;
    const fallbackError =
      file.size > VIDEO_FALLBACK_MAX_BYTES
        ? t('splat.videoTooLargeFallback', {
            maxMb: Math.round(VIDEO_FALLBACK_MAX_BYTES / 1e6)
          })
        : null;
    if (!auth.currentUser) {
      // Signed-out users can still stage a file; generateSplat re-checks
      // against the real plan after sign-in.
      return fallbackError;
    }
    try {
      const getUploadQuota = httpsCallable(functions, 'getUploadQuota');
      const { data: quota } = await getUploadQuota({ proposedBytes: 0 });
      const limit = Number(quota?.perFileLimit);
      if (!limit) return fallbackError;
      if (file.size <= limit) return null;
      const limitMb = Math.round(limit / 1e6);
      const fileMb = Math.round(file.size / 1e6);
      return t('splat.videoTooLargeForPlan', {
        fileMb,
        planName: quota.planName,
        limitMb
      });
    } catch (err) {
      console.warn(
        '[splat] per-file limit check unavailable, using fallback',
        err
      );
      return fallbackError;
    }
  },

  showSelectedVideo(name) {
    this.elements.videoSelectedName.textContent = name;
    this.elements.videoUploadLabel.classList.add('hidden');
    this.elements.videoPick.classList.add('hidden');
    this.elements.videoSelected.classList.remove('hidden');
  },

  async setSourceVideo(file) {
    // Show the selection immediately, then validate against the plan's
    // per-file cap (callable round-trip) and roll back if it fails.
    this.sourceVideoAsset = null;
    this.sourceVideoFile = file;
    this.showSelectedVideo(file.name);

    const error = await this.videoSizeError(file);
    // Only roll back if this file is still the active selection.
    if (error && this.sourceVideoFile === file) {
      FluxUI.showNotification(error, 'error');
      this.clearSourceVideo();
    }
  },

  // Fill the source video from the user's asset library (#2188). The video is
  // already in Storage, so nothing is uploaded: the job fetches it by URL.
  async pickSourceVideoFromAssets() {
    try {
      const picked = await pickVideoFromAssets({
        title: t('splat.chooseSourceVideo')
      });
      if (!picked) return;
      const asset = { url: picked.url, name: picked.name, size: picked.size };
      this.sourceVideoFile = null;
      this.elements.videoInput.value = '';
      this.sourceVideoAsset = asset;
      this.showSelectedVideo(asset.name);
      posthog.capture('generator_source_video_picked', { tab: 'splat' });

      const error = await this.videoSizeError(asset);
      if (error && this.sourceVideoAsset === asset) {
        FluxUI.showNotification(error, 'error');
        this.clearSourceVideo();
      }
    } catch (error) {
      console.error('Failed to load video from assets:', error);
      FluxUI.showNotification(t('splat.chooseVideoFromAssetsFailed'), 'error');
    }
  },

  clearSourceVideo() {
    this.sourceVideoAsset = null;
    this.sourceVideoFile = null;
    this.elements.videoInput.value = '';
    this.elements.videoName.textContent = t('splat.noFileSelected');
    this.elements.videoSelectedName.textContent = '';
    this.elements.videoSelected.classList.add('hidden');
    this.elements.videoUploadLabel.classList.remove('hidden');
    this.elements.videoPick.classList.remove('hidden');
  },

  validate() {
    if (!window.authState || !window.authState.isAuthenticated) {
      useImageGenStore.getState().setModal('signin');
      return false;
    }
    const cost = this.currentModel().tokenCost;
    const tokens = window.authState.tokenProfile?.genToken || 0;
    if (tokens < cost) {
      window.dispatchEvent(
        new CustomEvent('openPurchaseModal', {
          detail: { tokenType: 'genToken' }
        })
      );
      return false;
    }
    if (this.currentModel().inputKind === 'video') {
      if (!this.sourceVideoFile && !this.sourceVideoAsset) {
        FluxUI.showNotification(t('splat.chooseSourceVideoFirst'), 'error');
        return false;
      }
    } else if (!this.sourceImageData) {
      FluxUI.showNotification(t('splat.uploadSourceImageFirst'), 'error');
      return false;
    }
    return true;
  },

  toggleLoading(isLoading) {
    const els = this.elements;
    els.generateBtn.disabled = isLoading;
    els.generateSpinner.classList.toggle('hidden', !isLoading);
    if (isLoading) {
      els.generateText.textContent = t('splat.generating');
      els.placeholder.classList.add('hidden');
      els.result.classList.add('hidden');
      els.loadingIndicator.classList.remove('hidden');
      // Start in the "uploading" phase: the source is still being sent to the
      // server, so the tab can't be closed yet and a generation timer would be
      // misleading. generateSplat() flips to 'processing' once the job is
      // actually submitted.
      this.setLoadingPhase('uploading');
    } else {
      // Terminal (or reset): the email toggle only applies to an in-flight
      // job, so it leaves with the loading state.
      this.activeJobId = null;
      els.notifyEmailRow?.classList.add('hidden');
      els.loadingIndicator.classList.add('hidden');
      this.stopTimer();
      this.updateGenerateLabel();
    }
  },

  // Switch the loading panel between the upload-in-flight phase and the
  // server-processing phase. Only the latter shows the "you can close this tab"
  // reassurance (true only once the upload is done and the job is queued) and
  // the generation timer.
  setLoadingPhase(phase) {
    const els = this.elements;
    if (phase === 'uploading') {
      this.stopTimer();
      if (els.loadingText) els.loadingText.textContent = t('splat.uploading');
      if (els.loadingSubtext) els.loadingSubtext.classList.add('hidden');
      if (els.generateText) els.generateText.textContent = t('splat.uploading');
    } else if (phase === 'processing') {
      if (els.loadingSubtext) {
        // Honest, model-aware expectation — "a few minutes" undersells a
        // ~45-minute vid2scene High run.
        const eta = this.currentModel().etaText || t('splat.etaFewMinutes');
        els.loadingSubtext.textContent = t('splat.loadingSubtextProcessing', {
          eta
        });
        els.loadingSubtext.classList.remove('hidden');
      }
      if (els.generateText) {
        els.generateText.textContent = t('splat.generating');
      }
      this.startTimer();
    }
  },

  startTimer() {
    this.startTime = Date.now();
    this.stopTimer();
    const tick = () => {
      const seconds = Math.floor((Date.now() - this.startTime) / 1000);
      const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
      const ss = String(seconds % 60).padStart(2, '0');
      if (this.elements.loadingText) {
        this.elements.loadingText.textContent = t(
          'splat.generatingSplatTimer',
          {
            time: `${mm}:${ss}`
          }
        );
      }
    };
    tick(); // set the label immediately so it doesn't lag a second behind
    this.timerInterval = setInterval(tick, 1000);
  },

  stopTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  },

  // Overall ceiling for the status loop. Cold boots + video reconstruction
  // can run several minutes; 20 min is generous headroom before we give up
  // locally (the job still finishes server-side regardless).
  POLL_MAX_MS: 20 * 60 * 1000,

  // Upload the chosen video straight to Firebase Storage (resumable, with a
  // progress label) and return the storage PATH. The Cloud Function makes this
  // path briefly fetchable for Replicate and deletes it when the job finishes.
  async uploadSourceVideo() {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error(t('splat.notSignedIn'));
    const file = this.sourceVideoFile;
    const ext = (file.name.split('.').pop() || 'mp4').toLowerCase();
    const path = `users/${uid}/assets/splat-sources/${crypto.randomUUID()}.${ext}`;
    const task = uploadBytesResumable(storageRef(storage, path), file, {
      contentType: file.type || 'video/mp4'
    });
    await new Promise((resolve, reject) => {
      task.on(
        'state_changed',
        (snap) => {
          const pct = Math.round(
            (snap.bytesTransferred / snap.totalBytes) * 100
          );
          if (this.elements.loadingText) {
            this.elements.loadingText.textContent = t(
              'splat.uploadingVideoPct',
              {
                pct
              }
            );
          }
        },
        reject,
        resolve
      );
    });
    return path;
  },

  async generateSplat() {
    if (!this.validate()) return;

    const model = this.currentModel();

    // Re-check the per-file cap at generate time: the file may have been
    // staged while signed out, or the plan may have changed since selection.
    if (model.inputKind === 'video') {
      const sizeError = await this.videoSizeError(
        this.sourceVideoFile || this.sourceVideoAsset
      );
      if (sizeError) {
        FluxUI.showNotification(sizeError, 'error');
        return;
      }
    }

    this.stopPolling();
    this.toggleLoading(true);

    try {
      const generateReplicateSplat = httpsCallable(
        functions,
        'generateReplicateSplat'
      );

      const payload = {
        model_id: this.currentModelId,
        source: 'generator',
        // Opt-in completion email, recorded on the job doc. The server only
        // sends it if this tab isn't around to ack the result (i.e. closed).
        notify: { email: !!this.elements.notifyEmail?.checked }
      };

      if (model.inputKind === 'video') {
        // Videos are too large to base64 through the callable, so upload to
        // Storage first and pass the path.
        // A library video is already in Storage: pass its download URL
        // (never its path — the server deletes staged paths after the job).
        payload.input_video = this.sourceVideoAsset
          ? this.sourceVideoAsset.url
          : await this.uploadSourceVideo();
      } else {
        payload.input_image = this.sourceImageData;
      }

      const result = await generateReplicateSplat(payload);

      if (!result.data || !result.data.success || !result.data.jobId) {
        throw new Error(t('splat.couldNotStart'));
      }

      // The token was charged on submit; reflect that immediately.
      window.dispatchEvent(new CustomEvent('tokenCountChanged'));

      // Upload is done and the job is queued server-side — now it's safe to tell
      // the user they can close the tab, and to start the generation timer.
      this.setLoadingPhase('processing');

      // Also the moment the email opt-in becomes meaningful (check it, close
      // the tab, get the result by email).
      this.activeJobId = result.data.jobId;
      this.elements.notifyEmailRow?.classList.remove('hidden');

      // The job now shows as a pending card in the assets gallery, driven by a
      // live Firestore listener on the job doc (written before this returns) —
      // so it persists across reloads and tabs without any client state here.
      this.pollSplatStatus(result.data.jobId);
    } catch (error) {
      console.error('Error starting splat generation:', error);
      this.failGeneration(this.errorMessage(error));
    }
  },

  // Drive the live UI off the shared getGenerationJobStatus poll until the
  // job is terminal. Any non-terminal status (queued|running|saving) just
  // keeps polling; the gallery's pending card reflects the live status from
  // Firestore either way.
  pollSplatStatus(jobId) {
    this.stopPolling();
    this.activePoll = pollGenerationJob(jobId, {
      resultField: 'splat_url',
      maxMs: this.POLL_MAX_MS
    });
    this.activePoll.promise
      .then((data) => {
        if (!data) return; // cancelled — a newer submit or teardown took over

        // The splat was saved to the gallery server-side (works even if this
        // tab had been closed). Just reflect it in the UI and refresh the
        // gallery island so the new asset shows up. The pending-job card clears
        // itself once the job doc leaves the non-terminal set (its listener also
        // refreshes the grid), so the card hands its slot to the real asset.
        this.currentSplatUrl = data.splat_url;
        this.showResult(data.splat_url, data.assetId);
        this.toggleLoading(false);
        window.dispatchEvent(new Event('assets:refresh'));
        FluxUI.showNotification(t('splat.splatGenerated'), 'success');
        posthog.capture('splat_generated', { model: this.currentModelId });
      })
      .catch(async (error) => {
        if (error.timedOut) {
          // The job outlived the poll window — unusual enough that the user
          // shouldn't have to babysit the tab: force the completion email on.
          const forced = await forceJobNotifyEmail(jobId);
          if (this.elements.notifyEmail) {
            this.elements.notifyEmail.checked = true;
          }
          this.failGeneration(
            forced
              ? t('splat.timedOutEmailForced')
              : t('splat.timedOutCheckGallery'),
            forced ? 'warning' : 'error'
          );
          return;
        }
        // failed/canceled — the server refunds on failure; refresh the balance.
        window.dispatchEvent(new CustomEvent('tokenCountChanged'));
        this.failGeneration(
          error.jobError
            ? t('splat.generationFailedWithError', { error: error.jobError })
            : t('splat.generationFailedRefunded')
        );
      });
  },

  stopPolling() {
    if (this.activePoll) {
      this.activePoll.cancel();
      this.activePoll = null;
    }
  },

  // Reset to the idle placeholder state and surface an error toast. The
  // gallery's pending-job card clears on its own when the job doc reaches a
  // terminal state (server marks failed + refunds); a local poll timeout just
  // stops our polling — the job may still finish server-side and surface later.
  failGeneration(message, type = 'error') {
    this.stopPolling();
    this.toggleLoading(false);
    this.elements.placeholder.classList.remove('hidden');
    FluxUI.showNotification(message, type);
  },

  errorMessage(error) {
    if (error.code === 'unauthenticated') {
      return t('splat.errorSignIn');
    }
    if (isTokenExhaustedError(error)) {
      return t('splat.errorNoTokens');
    }
    if (error.message) {
      return t('splat.errorFailedWithMessage', { message: error.message });
    }
    return t('splat.errorFailed');
  },

  showResult(splatUrl, assetId) {
    this.elements.placeholder.classList.add('hidden');
    this.elements.result.classList.remove('hidden');
    // "Open in 3DStreet" deep-links to the editor with the asset's detail modal
    // already open (#asset:OWNER/ID — same shape as the completion email CTA),
    // where the user gets the live viewer + a "Place in scene" button. Falls
    // back to the raw .ply if we somehow lack an assetId/uid.
    const uid = auth.currentUser?.uid;
    this.elements.openBtn.href =
      assetId && uid
        ? `${window.location.origin}/?utm_source=generator&utm_medium=splat_result&utm_campaign=open_in_editor#asset:${uid}/${assetId}`
        : splatUrl;
    // Live Spark preview in a sandboxed iframe (same pattern as the mesh
    // model-viewer). Points at the freshly generated splat URL.
    this.elements.viewerFrame.src = `/splat-viewer.html?src=${encodeURIComponent(splatUrl)}`;
  },

  async downloadSplat() {
    try {
      const response = await fetch(this.currentSplatUrl);
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const slug =
        this.currentModel().inputKind === 'video' ? 'vid2scene' : 'sharp';
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `${slug}-splat-${stamp}.ply`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    } catch (e) {
      console.error('Splat download failed, opening in new tab:', e);
      window.open(this.currentSplatUrl, '_blank');
    }
  }
};

export default SplatTab;
