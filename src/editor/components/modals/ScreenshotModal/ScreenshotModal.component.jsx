import { useEffect, useMemo, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import styles from './ScreenshotModal.module.scss';
import { Sheen } from '../LoadOnOpen';
import Modal from '@shared/components/Modal/Modal.jsx';
import posthog from 'posthog-js';
import { dialog } from '@shared/dialog';
import useStore from '@/store';
import { canSaveInPlace } from '@/editor/lib/sceneAccess';
import { generationLibraryOrgId } from '@shared/utils/generationLibrary';
import { Button } from '../../elements';
import { DownloadIcon } from '@shared/icons';
import { afterNextPaint } from '../../../lib/afterNextPaint';
import { getCurrentCameraState } from '../../../lib/cameraUtils';
import {
  captureScreenshotAsJpeg,
  createSceneSnapshot,
  createSnapshotFromImageUrl,
  saveScreenshotToGallery,
  setSnapshotAsSceneThumbnail
} from '../../../api/snapshot';
import {
  setOpeningView,
  shotIdOfCurrentView
} from '../../../lib/shots/shotActions.js';
import { functions } from '@shared/services/firebase';
import { useAuthContext } from '../../../contexts';
import { httpsCallable } from 'firebase/functions';
import { ImgComparisonSlider } from '@img-comparison-slider/react';
import 'img-comparison-slider/dist/styles.css';
import {
  canUseImageFeature,
  getTokenProfile,
  isTokenExhaustedError
} from '@shared/utils/tokens';
import {
  CAPTURE_KINDS,
  captureFilename,
  downloadUrl
} from '@shared/utils/captureDownload.js';
import { TokenDisplayInner } from '@shared/auth/components';
import {
  DEFAULT_REPLICATE_MODEL_ID,
  REPLICATE_MODELS,
  getOutputTiers,
  getTierTokenCost
} from '@shared/constants/replicateModels.js';
import {
  prepareRenderInput,
  submitImageRender
} from '../../../lib/aiRender/submitImageRender.js';
import {
  RAY_TRACED_MODEL,
  RAY_TRACED_MODEL_ID,
  startRayTrace
} from '../../../lib/rayTrace';
import {
  drawCaptureLogo,
  drawCommunityWatermark
} from '../../../../aframe-components/screentock.js';
import { computeRenderGridCell, RENDER_GRID_GAP } from './renderGridLayout.js';
import {
  DEFAULT_RENDER_STYLE_ID,
  getDefaultInstructions,
  getStyleSentence,
  describeStyleText,
  composePrompt
} from '@shared/constants/renderStyles.js';
import AIModelSelector from '@shared/components/AIModelSelector';
import { formatSharedMessage } from '@shared/i18n/sharedMessages';
import { aiModelRefusalMessage } from '@shared/api/aiModelRefusal.js';
import {
  allowedAiModelsOf,
  isAiModelRefusal,
  mixed4xModels,
  pickAllowedModel
} from '@shared/utils/aiModelPolicy.js';
import RenderStyleSelector from '@shared/components/RenderStyleSelector';
import promptFieldStyles from '@shared/styles/promptFields.module.scss';
import {
  pollGenerationJob,
  forceJobNotifyEmail
} from '@shared/utils/generationJobs';
import { getLocalizedStyleLabels } from './renderStyleMessages';
import { signalAction } from '@/editor/lib/tutorials/signals.js';
import {
  isTutorialDownload,
  markTutorialDownloadUsed
} from '@/editor/lib/tutorials/tutorialStore.js';

// Available AI models (use shared constants)
const AI_MODELS = REPLICATE_MODELS;

// Below this long edge (the 2K output size) the model has to invent detail
// the source doesn't have, so the modal flags the capture as low-res (#1887).
// The capture is window size × device pixel ratio, invisible to the user.
const LOW_RES_SOURCE_LONG_EDGE = 2048;

// AI renders are async generation jobs since #1835: the submit callable
// returns a jobId immediately and the server saves the finished image to the
// gallery (so closing this modal or the tab mid-render no longer loses it).
// The shared poll (pollGenerationJob) only drives the live modal UI.
const AI_RENDER_POLL_MAX_MS = 10 * 60 * 1000;

/** Shows a canvas React didn't make: the picture a ray trace is drawing. */
const LiveCanvas = ({ canvas }) => {
  const hostRef = useRef(null);
  useEffect(() => {
    hostRef.current.replaceChildren(canvas);
    return () => canvas.remove();
  }, [canvas]);
  return <div ref={hostRef} className={styles.liveCanvas} />;
};

function ScreenshotModal() {
  const intl = useIntl();
  const setModal = useStore((state) => state.setModal);
  const modal = useStore((state) => state.modal);
  const startCheckout = useStore((state) => state.startCheckout);
  const startBuyTokens = useStore((state) => state.startBuyTokens);
  const watermarkUpsellShown = useStore((state) => state.watermarkUpsellShown);
  const setWatermarkUpsellShown = useStore(
    (state) => state.setWatermarkUpsellShown
  );
  const setPendingPostCheckoutAction = useStore(
    (state) => state.setPendingPostCheckoutAction
  );
  const { currentUser, tokenProfile, refreshTokenProfile } = useAuthContext();
  // Pro entitlement for feature gating — true for both subscription Pro and
  // ProTeam (team membership). Analytics fields elsewhere intentionally use
  // currentUser.isPro alone to distinguish the two.
  const isPro = currentUser?.isPro || currentUser?.isProTeam;
  // The latest user for the capture effect, which runs once per opening
  // (keyed on the uid): its teams pick where the snapshot is saved. Kept
  // current by an effect declared before that one, so it runs first.
  const currentUserRef = useRef(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [originalImageUrl, setOriginalImageUrl] = useState(null);
  const [captureFailed, setCaptureFailed] = useState(false);
  // Pixel size of the capture the AI render will use (#1887).
  const [sourceSize, setSourceSize] = useState(null);
  const [aiImageUrl, setAiImageUrl] = useState(null);
  const [showOriginal, setShowOriginal] = useState(true);
  const [comparisonMode, setComparisonMode] = useState(false);
  const [isSavingSnapshot, setIsSavingSnapshot] = useState(false);
  const [currentSceneId, setCurrentSceneId] = useState(null);
  const [renderProgress, setRenderProgress] = useState(0);
  const [renderStartTime, setRenderStartTime] = useState(null);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [chosenModel, setSelectedModel] = useState(DEFAULT_REPLICATE_MODEL_ID);
  // The models the user's teams allow, null for all (#2370). Another stands
  // in for a chosen one that isn't; with none left, the ray tracer, which
  // runs on this device.
  const allowedModels = allowedAiModelsOf(currentUser);
  const selectedModel =
    chosenModel === RAY_TRACED_MODEL_ID
      ? chosenModel
      : (pickAllowedModel(allowedModels, Object.keys(AI_MODELS), chosenModel) ??
        RAY_TRACED_MODEL_ID);
  // 1x output resolution (#1887); null = the model's default tier. 4x always
  // renders at each model's default.
  const [outputTier, setOutputTier] = useState(null);
  const selectedModelTiers = getOutputTiers(AI_MODELS[selectedModel]);
  const activeOutputTier = selectedModelTiers.includes(outputTier)
    ? outputTier
    : null;
  const [renderMode, setRenderMode] = useState('1x'); // '1x' or '4x'
  const [aiImages, setAiImages] = useState({}); // Store multiple AI images with model keys
  // When each shown image was made and by which model, by URL, for its
  // download name: the model picker may have moved on since.
  const imageInfoRef = useRef(new Map());
  const [renderTimers, setRenderTimers] = useState({}); // Individual timers for each model
  const [renderingStates, setRenderingStates] = useState({}); // Track which models are rendering
  const [renderErrors, setRenderErrors] = useState({}); // Track which models had errors
  const [useMixedModels, setUseMixedModels] = useState(true); // Toggle for model mixing
  // The prompt is two stacked, prefilled fields sent as one string
  // (composePrompt): instructions + style sentence. Style chips write only
  // the style field, so instructions survive style switching.
  const [promptInstructions, setPromptInstructions] = useState(
    getDefaultInstructions()
  );
  const [promptStyleText, setPromptStyleText] = useState(
    getStyleSentence(DEFAULT_RENDER_STYLE_ID)
  );
  const [showOvertimeWarning, setShowOvertimeWarning] = useState(false); // Show overtime warning for 1x mode
  const [isClosing, setIsClosing] = useState(false); // Track closing animation
  // The ray traced render in progress on this device (docs/ray-traced-render.md):
  // { samples, total, canvas }, null when idle. `canvas` is the live picture.
  const [rayTrace, setRayTrace] = useState(null);
  const rayTraceJobRef = useRef(null);
  const isRayTracedSelected =
    renderMode === '1x' && selectedModel === RAY_TRACED_MODEL_ID;

  // Completion-email opt-in. The checkbox only shows while a render is in
  // flight (that's when "close this window and get emailed" is meaningful);
  // its state at submit rides the job doc, and mid-render toggles write
  // through via setGenerationJobNotify. In-flight job ids live in a ref (no
  // re-render needed), as does the shared batch identity during a 4x submit.
  const [notifyEmail, setNotifyEmail] = useState(true);
  // Live mirror of the checkbox for async code: a submit callable can take
  // seconds, and the job registers against the CURRENT preference, not the
  // click-time closure value (a mid-submit toggle must not be lost).
  const notifyEmailRef = useRef(true);
  const activeJobIdsRef = useRef(new Set());
  // Cancel handles for in-flight status polls. A poll that outlives the modal
  // would keep acking the job server-side, which suppresses the opted-in
  // completion email — cancelled on close/unmount (the render itself finishes
  // and saves server-side regardless).
  const activePollsRef = useRef(new Set());
  const batch4xRef = useRef(null);
  // 4x grid sizing: the image area's size and the screenshot's aspect ratio
  // decide whether cells keep the screenshot's shape (see renderGridLayout).
  const imageContainerRef = useRef(null);
  const [imageAreaSize, setImageAreaSize] = useState({ width: 0, height: 0 });
  const [sourceAspect, setSourceAspect] = useState(null);

  useEffect(() => {
    const polls = activePollsRef.current;
    return () => {
      polls.forEach((poll) => poll.cancel());
      polls.clear();
      rayTraceJobRef.current?.cancel();
    };
  }, []);

  const handleNotifyToggle = (checked) => {
    setNotifyEmail(checked);
    notifyEmailRef.current = checked;
    if (activeJobIdsRef.current.size === 0) return;
    const setGenerationJobNotify = httpsCallable(
      functions,
      'setGenerationJobNotify'
    );
    activeJobIdsRef.current.forEach((jobId) => {
      setGenerationJobNotify({ jobId, email: checked }).catch((err) => {
        console.warn('Failed to update email preference for job:', err);
      });
    });
  };

  // Chip highlight and analytics derive from the style text itself: an
  // unedited chip sentence maps to its style, empty is 'none', anything
  // else is 'custom' (which highlights no chip).
  const activeStyleId = describeStyleText(promptStyleText);
  const styleLabels = useMemo(() => getLocalizedStyleLabels(intl), [intl]);
  // Default/preset text stays muted gray; user-authored text renders white
  const isInstructionsEdited =
    promptInstructions.trim() !== getDefaultInstructions().trim();
  // Any generation in flight (1x or 4x) — gates every prompt/model control
  const isServerRendering =
    isGeneratingAI || Object.values(renderingStates).some((state) => state);
  const isAnyRendering = isServerRendering || !!rayTrace;

  // The capture is on its way: the image area shows a sheen until then.
  const isCapturing = !originalImageUrl && !captureFailed;

  // Get token cost for the selected model
  const getTokenCost = (modelKey) => {
    return AI_MODELS[modelKey]?.tokenCost || 1;
  };

  // The model of each image of a 4x render; empty when none is allowed.
  const mixedModels = mixed4xModels(allowedModels);
  const areModelsOff = !mixedModels.length;
  const modelsFor4x = useMixedModels
    ? mixedModels
    : Array(mixedModels.length).fill(selectedModel);
  const tokenCost4x = modelsFor4x.reduce(
    (sum, key) => sum + getTokenCost(key),
    0
  );

  // Ensure token profile is loaded when modal opens
  useEffect(() => {
    if (currentUser && !tokenProfile) {
      refreshTokenProfile();
    }
  }, [currentUser, tokenProfile, refreshTokenProfile]);

  const resetModalState = () => {
    imageInfoRef.current.clear();
    setOriginalImageUrl(null);
    setSourceSize(null);
    setAiImageUrl(null);
    setShowOriginal(true);
    setComparisonMode(false);
    setIsGeneratingAI(false);
    setIsSavingSnapshot(false);
    setRenderProgress(0);
    setRenderStartTime(null);
    setElapsedTime(0);
    setAiImages({});
    setRenderTimers({});
    setRenderingStates({});
    setRenderErrors({});
    setPromptInstructions(getDefaultInstructions());
    setPromptStyleText(getStyleSentence(DEFAULT_RENDER_STYLE_ID));
    setShowOvertimeWarning(false);
    // Keep model selection and render mode when resetting
  };

  const handleClose = async () => {
    // Since #1835 the render finishes server-side either way; closing only
    // stops the live preview. With the email opt-in checked, closing
    // mid-render is the advertised flow ("you can close this window"), so
    // only an opted-out user gets the are-you-sure prompt.
    if (isServerRendering && !notifyEmail) {
      const confirmClose = await dialog.confirm({
        message: intl.formatMessage({
          id: 'screenshotModal.confirmClose',
          defaultMessage:
            'Rendering in progress. Close anyway? The render will finish in the background and be saved to your gallery.'
        })
      });
      if (!confirmClose) {
        return;
      }
    }

    // A ray traced render runs in this tab and is only useful here.
    rayTraceJobRef.current?.cancel();

    // Trigger closing animation
    setIsClosing(true);

    // Wait for animation to complete, then close
    setTimeout(() => {
      // Stop the orphaned status polls: a poll that outlives the modal would
      // ack the finished job server-side and suppress the opted-in email —
      // the whole point of "you can close this window". The renders finish
      // and save to the gallery server-side either way.
      activePollsRef.current.forEach((poll) => poll.cancel());
      activePollsRef.current.clear();
      activeJobIdsRef.current.clear();
      // Reset all state when closing
      resetModalState();
      setIsClosing(false);
      setModal(null);
    }, 600); // Match animation duration
  };

  // The tutorial strip closes this dialog from outside, without handleClose.
  // A detour that comes back here (sign-in, checkout) keeps everything.
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (modal === 'screenshot') {
      wasOpenRef.current = true;
      return;
    }
    const isDetour =
      modal && useStore.getState().previousModal === 'screenshot';
    if (!wasOpenRef.current || isDetour) return;
    wasOpenRef.current = false;
    rayTraceJobRef.current?.cancel();
    activePollsRef.current.forEach((poll) => poll.cancel());
    activePollsRef.current.clear();
    activeJobIdsRef.current.clear();
    resetModalState();
  }, [modal]);

  const performDownloadScreenshot = (targetImageUrl, modelKey) => {
    const isOriginal = targetImageUrl === originalImageUrl;
    const { capturedAt, model, kind } =
      imageInfoRef.current.get(targetImageUrl) || {};

    downloadUrl(targetImageUrl, (extension) =>
      captureFilename({
        kind:
          kind ||
          (isOriginal ? CAPTURE_KINDS.SNAPSHOT : CAPTURE_KINDS.AI_RENDER),
        extension: extension || 'jpg',
        sceneTitle: useStore.getState().sceneTitle,
        model,
        capturedAt
      })
    ).catch((error) => {
      console.error('Failed to download, opening in new tab:', error);
      window.open(targetImageUrl, '_blank');
    });

    posthog.capture('screenshot_downloaded', {
      scene_id: STREET.utils.getCurrentSceneId(),
      is_ai_render: !isOriginal && kind !== CAPTURE_KINDS.RAY_TRACE,
      model: modelKey || selectedModel,
      render_mode: renderMode
    });
  };

  const handleDownloadScreenshot = async (imageUrl = null, modelKey = null) => {
    const targetImageUrl =
      imageUrl || (showOriginal ? originalImageUrl : aiImageUrl);
    if (!targetImageUrl) {
      STREET.notify.errorMessage(
        intl.formatMessage({
          id: 'screenshotModal.noImageToDownload',
          defaultMessage: 'No image available to download'
        })
      );
      return;
    }

    // First-of-session watermark paywall: non-Pro users see the upsell once
    // per page load before their first download. The "Continue free with
    // watermark" CTA reuses pendingPostCheckoutAction to run this exact
    // download in one click. Subsequent downloads bypass the modal.
    // The basics tutorial's picture is let through, once per device; the
    // upgrade button in the sidebar is still there.
    if (!isPro && !watermarkUpsellShown && !isTutorialDownload()) {
      setWatermarkUpsellShown(true);
      setPendingPostCheckoutAction(() =>
        performDownloadScreenshot(targetImageUrl, modelKey)
      );
      startCheckout('watermark');
      return;
    }

    if (isTutorialDownload()) markTutorialDownloadUsed();
    performDownloadScreenshot(targetImageUrl, modelKey);
  };

  const handleSetAsSceneThumbnail = async () => {
    const sceneId = STREET.utils.getCurrentSceneId();

    if (!sceneId) {
      STREET.notify.errorMessage(
        intl.formatMessage({
          id: 'screenshotModal.saveSceneFirst',
          defaultMessage: 'Please save your scene first'
        })
      );
      return;
    }

    // Your scene, or a team scene this tab holds the edit lock of (#1267).
    if (!currentUser || !canSaveInPlace(currentUser)) {
      STREET.notify.errorMessage(
        intl.formatMessage({
          id: 'screenshotModal.onlyAuthorCanSetThumbnail',
          defaultMessage: 'Only the scene author can set the thumbnail'
        })
      );
      return;
    }

    setIsSavingSnapshot(true);

    try {
      // Check if we're currently showing an AI-generated image
      const currentImageUrl =
        showOriginal || !aiImageUrl ? originalImageUrl : aiImageUrl;
      const isAIImage =
        !showOriginal && aiImageUrl && currentImageUrl === aiImageUrl;

      if (isAIImage) {
        // For AI images, create a new snapshot from the URL to avoid tainted canvas
        const snapshot = await createSnapshotFromImageUrl(
          sceneId,
          aiImageUrl,
          'AI Generated Thumbnail'
        );
        // Set this new snapshot as the scene thumbnail
        await setSnapshotAsSceneThumbnail(sceneId, snapshot.id);
      } else {
        // For original screenshots, use the existing method
        await createSceneSnapshot(sceneId, true, 'Scene Thumbnail');
      }
      // The thumbnail's view IS where the scene opens, so it becomes shot 1's
      // (docs/shots.md). The camera hasn't moved since the capture.
      const openingViewChanged = setOpeningView();

      STREET.notify.successMessage(
        openingViewChanged
          ? intl.formatMessage({
              id: 'screenshotModal.thumbnailSavedOpensHere',
              defaultMessage:
                'Scene thumbnail saved. The scene now opens at this view.'
            })
          : intl.formatMessage({
              id: 'screenshotModal.thumbnailSaved',
              defaultMessage: 'Scene thumbnail saved successfully!'
            })
      );

      posthog.capture('scene_thumbnail_set', {
        scene_id: sceneId,
        is_ai_generated: isAIImage
      });
    } catch (error) {
      console.error('Error setting scene thumbnail:', error);
      STREET.notify.errorMessage(
        intl.formatMessage({
          id: 'screenshotModal.thumbnailFailed',
          defaultMessage: 'Failed to set scene thumbnail. Please try again.'
        })
      );
    } finally {
      setIsSavingSnapshot(false);
    }
  };

  // Ray trace the view on this device: no upload, account or tokens needed.
  const handleRayTrace = async () => {
    if (!sourceSize || rayTraceJobRef.current) return;
    // Taken by this call before anything async, so a double click starts one
    // render and a close while the renderer loads still cancels it.
    let cancelled = false;
    const job = { finish: () => {}, cancel: () => (cancelled = true) };
    rayTraceJobRef.current = job;
    setComparisonMode(false);
    setRayTrace({ samples: 0, total: 0, canvas: null });
    try {
      const render = await startRayTrace({
        ...sourceSize,
        onStart: (canvas) =>
          setRayTrace((state) => state && { ...state, canvas }),
        onProgress: ({ samples, total }) =>
          setRayTrace((state) => {
            const done = Math.floor(samples);
            return !state || (state.samples === done && state.total === total)
              ? state
              : { ...state, samples: done, total };
          })
      });
      job.finish = render.finish;
      job.cancel = render.cancel;
      if (cancelled) render.cancel();
      const result = await render.promise;
      if (!result) return;

      if (!isPro) {
        // Marks are drawn at the capture's scale, as on the original.
        const ctx = result.canvas.getContext('2d');
        const scale = result.width / sourceSize.width;
        ctx.scale(scale, scale);
        drawCommunityWatermark(ctx, sourceSize.width, sourceSize.height);
        drawCaptureLogo(ctx);
      }
      const dataUrl = result.canvas.toDataURL('image/jpeg', 0.95);
      imageInfoRef.current.set(dataUrl, {
        capturedAt: new Date(),
        kind: CAPTURE_KINDS.RAY_TRACE
      });
      setAiImageUrl(dataUrl);
      setShowOriginal(false);
      signalAction('render');

      if (result.dropped > 0) {
        STREET.notify.warningMessage(
          intl.formatMessage(
            {
              id: 'screenshotModal.rayTraceDropped',
              defaultMessage:
                'This scene is very large: {count, plural, one {# small or distant object was} other {# small or distant objects were}} left out of the ray traced render.'
            },
            { count: result.dropped }
          )
        );
      }
      posthog.capture('ray_trace_rendered', {
        scene_id: STREET.utils.getCurrentSceneId(),
        samples: result.samples,
        seconds: Math.round(result.seconds),
        triangles: result.triangles,
        width: result.width,
        height: result.height
      });

      if (currentUser?.uid) {
        saveScreenshotToGallery(
          dataUrl,
          {
            source: 'ray-trace',
            model: RAY_TRACED_MODEL.name,
            width: result.width,
            height: result.height,
            isPro,
            shotId: shotIdOfCurrentView()
          },
          currentUser
        ).catch((error) => {
          console.error('Failed to save ray traced render to gallery:', error);
        });
      }
    } catch (error) {
      console.error('Ray traced render failed:', error);
      STREET.notify.errorMessage(
        intl.formatMessage({
          id: 'screenshotModal.rayTraceFailed',
          defaultMessage:
            'Ray tracing did not work on this device. Close other tabs and try again, or pick an AI model.'
        })
      );
    } finally {
      rayTraceJobRef.current = null;
      setRayTrace(null);
    }
  };

  const handleGenerateAIImage = async (modelKey = null) => {
    if (!originalImageUrl) {
      STREET.notify.errorMessage(
        intl.formatMessage({
          id: 'screenshotModal.noScreenshotToRender',
          defaultMessage: 'No screenshot available to render'
        })
      );
      return;
    }

    // Explicit prompts only: the two visible fields are the whole prompt,
    // with no hidden fallback. Both cleared means there's nothing to send.
    const aiPrompt = composePrompt({
      instructions: promptInstructions,
      style: promptStyleText
    });
    if (!aiPrompt) {
      STREET.notify.errorMessage(
        intl.formatMessage({
          id: 'screenshotModal.emptyPromptError',
          defaultMessage: 'Add instructions or pick a style before rendering.'
        })
      );
      return;
    }

    const targetModel = modelKey || selectedModel;

    // Guard against re-entry (e.g. double-click before state flushes)
    if (
      renderingStates[targetModel] ||
      (renderMode === '1x' && isGeneratingAI)
    ) {
      return;
    }

    // Pre-flight token check for non-Pro users. Mirrors the 4x path so 1x
    // users hit the paywall up front instead of round-tripping to the cloud
    // function and surfacing a toast on rejection. Pro/ProTeam users skip
    // this gate — canUseImageFeature below handles their monthly auto-refill.
    // Only a 1x render (no slot key) takes the chosen output tier.
    const requestedTier = modelKey ? null : activeOutputTier;
    const tokenCost = getTierTokenCost(AI_MODELS[targetModel], requestedTier);
    if (!isPro && (tokenProfile?.genToken ?? 0) < tokenCost) {
      startCheckout('image');
      return;
    }

    // Clear any previous error state for this model
    setRenderErrors((prev) => {
      const next = { ...prev };
      delete next[targetModel];
      return next;
    });

    // Update rendering state immediately (no timer yet — show "Sending...")
    setRenderingStates((prev) => ({ ...prev, [targetModel]: true }));

    // For single render mode, set global states (no timer yet)
    if (renderMode === '1x') {
      setIsGeneratingAI(true);
      setRenderProgress(0);
      setRenderStartTime(null);
      setElapsedTime(0);
    }

    // Pro/ProTeam path: triggers the monthly token auto-refill side-effect.
    // Non-Pro users were already gated above against the selected model's cost.
    const canUse = await canUseImageFeature(currentUser);
    if (!canUse) {
      // Reset states before returning
      setRenderingStates((prev) => ({ ...prev, [targetModel]: false }));
      if (renderMode === '1x') {
        setIsGeneratingAI(false);
        setRenderStartTime(null);
      }
      startCheckout('image');
      return;
    }

    // The submitted job's id, tracked for the mid-render email toggle and
    // cleared in `finally` (the toggle only applies to an in-flight job).
    let submittedJobId = null;
    try {
      // Simple approach: try the key as-is first, then try removing numeric suffix
      let selectedModelConfig = AI_MODELS[targetModel];
      let baseModelKey = targetModel;

      if (!selectedModelConfig) {
        // If direct lookup fails, try removing numeric suffix (for 4x compound keys)
        const parts = targetModel.split('-');
        const lastPart = parts[parts.length - 1];
        if (/^\d+$/.test(lastPart) && parts.length > 1) {
          baseModelKey = parts.slice(0, -1).join('-');
          selectedModelConfig = AI_MODELS[baseModelKey];
        }
      }

      if (!selectedModelConfig) {
        throw new Error(`Model configuration not found for: ${baseModelKey}`);
      }

      // aiPrompt was composed (and emptiness rejected) at the top of this
      // handler; here we only derive the analytics label for the style field.
      const promptStyle = describeStyleText(promptStyleText);

      if (!originalImageUrl) {
        throw new Error('No image source available for rendering');
      }

      let inputImageSrc = originalImageUrl;

      // Convert to JPEG with 90% quality to reduce upload time
      if (inputImageSrc && inputImageSrc.startsWith('data:image/')) {
        try {
          inputImageSrc = await prepareRenderInput(
            inputImageSrc,
            selectedModelConfig
          );
        } catch (error) {
          console.warn('Failed to convert to JPEG, using original:', error);
        }
      }

      const sceneId = STREET.utils.getCurrentSceneId();

      // Now that image is prepared and ready to send, start the timer
      const startTime = Date.now();
      setRenderTimers((prev) => ({
        ...prev,
        [targetModel]: { startTime, elapsed: 0 }
      }));
      if (renderMode === '1x') {
        setRenderStartTime(startTime);
      }

      // Metadata for the saved gallery asset. The gallery save happens
      // SERVER-SIDE now (#1835) in the job's terminal processor, so anything
      // only this client knows — the scene link fields and the camera pose
      // that powers the focus button (#1605) — rides the job doc from submit.
      const galleryMetadata = {
        sceneId: sceneId || null,
        sceneTitle: useStore.getState().sceneTitle || 'Untitled',
        source: 'ai-render',
        model: selectedModelConfig.name,
        modelKey: baseModelKey,
        prompt: aiPrompt,
        renderStyle: promptStyle,
        renderMode: renderMode,
        // The camera hasn't moved since the base capture, so this is the
        // render's vantage.
        cameraState: getCurrentCameraState(),
        // The shot it was rendered from, if the view is one (#2230).
        shotId: shotIdOfCurrentView() || null,
        isPro: currentUser?.isPro || false
      };

      // Completion-email opt-in, recorded on the job doc. Only sends if
      // nothing acks the result (i.e. this browser tab is gone before the
      // render finishes). 4x jobs share a batch identity so the whole batch
      // produces at most one email (first finisher decides, server-side).
      const notify = {
        email: notifyEmail,
        ...(batch4xRef.current && {
          batchId: batch4xRef.current.id,
          batchTotal: batch4xRef.current.total
        })
      };

      // Submit-and-return (lib/aiRender/submitImageRender.js, shared with
      // agent render requests): the callable charges tokens, creates the
      // provider job, and hands back a jobId; the render is finished (and
      // saved to the gallery) server-side even if this modal or tab closes
      // mid-render. The request id makes a retried submit free (#2231).
      const libraryOrgId = generationLibraryOrgId(
        currentUser,
        useStore.getState().sceneOrgId
      );
      const result = {
        data: await submitImageRender({
          modelId: baseModelKey,
          prompt: aiPrompt,
          inputImage: inputImageSrc,
          resolution: requestedTier,
          galleryMetadata,
          sceneId,
          libraryOrgId,
          notify,
          requestId: `modal_${crypto.randomUUID()}`
        })
      };

      if (result.data.success && result.data.jobId) {
        // In flight — the email toggle targets this job until it's terminal.
        submittedJobId = result.data.jobId;
        activeJobIdsRef.current.add(submittedJobId);
        // The submit rode the click-time notify value; if the checkbox was
        // toggled while the upload was in flight (it wasn't addressable in
        // activeJobIdsRef yet), write the current value through now.
        if (notifyEmailRef.current !== notify.email) {
          const setGenerationJobNotify = httpsCallable(
            functions,
            'setGenerationJobNotify'
          );
          setGenerationJobNotify({
            jobId: submittedJobId,
            email: notifyEmailRef.current
          }).catch((err) => {
            console.warn('Failed to sync email preference for job:', err);
          });
        }
        // Poll until the job is terminal; the server has already saved the
        // image to the gallery by the time this resolves. The cancel handle
        // lets handleClose stop the poll (a null result means cancelled).
        const poll = pollGenerationJob(submittedJobId, {
          resultField: 'image_url',
          maxMs: AI_RENDER_POLL_MAX_MS
        });
        activePollsRef.current.add(poll);
        let jobData;
        try {
          jobData = await poll.promise;
        } finally {
          activePollsRef.current.delete(poll);
        }
        if (!jobData) {
          // Modal closed mid-render — the server finishes, saves, and (if
          // opted in) emails; nothing more for this UI to do.
          return;
        }
        const renderedImageUrl = jobData.image_url;
        imageInfoRef.current.set(renderedImageUrl, {
          capturedAt: new Date(),
          model: selectedModelConfig.name
        });

        // Store image in the appropriate place based on render mode
        if (renderMode === '1x') {
          setAiImageUrl(renderedImageUrl);
          setShowOriginal(false);
          signalAction('render');
        } else {
          setAiImages((prev) => ({
            ...prev,
            [targetModel]: renderedImageUrl
          }));
          signalAction('render');
          // The renders are side by side already.
          signalAction('compare');
        }

        // Nudge the Assets panel — the server-side save doesn't fire the
        // client-side assetAdded events the old in-browser save did.
        window.dispatchEvent(new Event('assets:refresh'));

        // Show appropriate success message based on user type
        if (currentUser?.isProTeam) {
          STREET.notify.successMessage(
            intl.formatMessage(
              {
                id: 'screenshotModal.aiRenderSuccess',
                defaultMessage:
                  'AI render generated successfully! ({modelName})'
              },
              { modelName: selectedModelConfig.name }
            )
          );
        } else if (result.data.remainingTokens !== undefined) {
          const message = currentUser?.isPro
            ? intl.formatMessage(
                {
                  id: 'screenshotModal.aiRenderCompleteTokens',
                  defaultMessage:
                    'AI render complete! {remainingTokens} tokens remaining. ({modelName})'
                },
                {
                  remainingTokens: result.data.remainingTokens,
                  modelName: selectedModelConfig.name
                }
              )
            : intl.formatMessage(
                {
                  id: 'screenshotModal.aiRenderCompleteGenTokens',
                  defaultMessage:
                    'AI render complete! {remainingTokens} gen tokens remaining. ({modelName})'
                },
                {
                  remainingTokens: result.data.remainingTokens,
                  modelName: selectedModelConfig.name
                }
              );
          STREET.notify.successMessage(message);
        } else {
          STREET.notify.successMessage(
            intl.formatMessage(
              {
                id: 'screenshotModal.aiRenderSuccess',
                defaultMessage:
                  'AI render generated successfully! ({modelName})'
              },
              { modelName: selectedModelConfig.name }
            )
          );
        }

        // Refresh token profile to show updated count in UI
        await refreshTokenProfile();

        posthog.capture('ai_image_generated', {
          scene_id: STREET.utils.getCurrentSceneId(),
          prompt: aiPrompt,
          model: baseModelKey,
          render_style: promptStyle,
          render_mode: renderMode,
          output_resolution:
            requestedTier || selectedModelConfig.resolution || null,
          is_pro_user: currentUser?.isPro || false,
          tokens_available: tokenProfile?.genToken || 0
        });

        // Funnel event: ai_render_used (standardized event for conversion funnel)
        posthog.capture('ai_render_used', {
          token_type: 'gen',
          model: baseModelKey,
          render_style: promptStyle,
          render_mode: renderMode,
          output_resolution:
            requestedTier || selectedModelConfig.resolution || null,
          is_pro_user: currentUser?.isPro || false,
          scene_id: STREET.utils.getCurrentSceneId()
        });

        // Check if user just used their last gen token (track token_limit_reached)
        const remainingTokens = result.data.remainingTokens;
        if (
          !currentUser?.isPro &&
          remainingTokens !== undefined &&
          remainingTokens === 0
        ) {
          posthog.capture('token_limit_reached', {
            token_type: 'gen',
            scene_id: STREET.utils.getCurrentSceneId()
          });
        }
      } else {
        throw new Error('Failed to generate image');
      }
    } catch (error) {
      if (error?.timedOut && submittedJobId) {
        // The poll gave up but the job is still running server-side. A render
        // that outlives the poll window is unusual — don't make the user
        // babysit the tab for it: force the completion email on.
        forceJobNotifyEmail(submittedJobId);
        setNotifyEmail(true);
        notifyEmailRef.current = true;
        STREET.notify.warningMessage(
          intl.formatMessage({
            id: 'screenshotModal.aiRenderTimeoutEmail',
            defaultMessage:
              "This render is taking longer than expected. We'll email you when it's ready — it will also be saved to your gallery."
          })
        );
        return;
      }
      // Charge-at-submit rejected the job: out of tokens. Non-Pro users are
      // gated up front, so landing here means a paid user's balance ran short
      // (mid-month exhaustion, stale profile, spent in another tab) — offer
      // the one-time token pack purchase (#1374) instead of a failure toast.
      // startBuyTokens is idempotent, so a 4x batch rejecting several jobs
      // opens the modal once; `finally` still resets this model's state.
      if (isTokenExhaustedError(error)) {
        setRenderErrors((prev) => ({ ...prev, [targetModel]: true }));
        startBuyTokens('image_render');
        return;
      }
      console.error('Error generating AI image:', error);
      const baseModelKey = AI_MODELS[targetModel]
        ? targetModel
        : targetModel.replace(/-\d+$/, '');
      const modelName =
        AI_MODELS[baseModelKey]?.name ||
        intl.formatMessage({
          id: 'screenshotModal.selectedModelFallback',
          defaultMessage: 'selected model'
        });

      // Track error state for this model
      setRenderErrors((prev) => ({ ...prev, [targetModel]: true }));

      // The team changed its models since this page read them. Said once for
      // a 4x batch.
      if (isAiModelRefusal(error)) {
        if (batch4xRef.current?.isRefused) return;
        if (batch4xRef.current) batch4xRef.current.isRefused = true;
        STREET.notify.errorMessage(aiModelRefusalMessage(error));
        return;
      }

      // Only show error notification for single renders or if all renders have completed
      if (renderMode === '1x') {
        STREET.notify.errorMessage(
          intl.formatMessage(
            {
              id: 'screenshotModal.aiRenderFailed',
              defaultMessage:
                'Failed to generate AI render for {modelName}. Please try again.'
            },
            { modelName }
          )
        );
      }
    } finally {
      if (submittedJobId) activeJobIdsRef.current.delete(submittedJobId);
      // Update rendering state for this specific model
      setRenderingStates((prev) => ({ ...prev, [targetModel]: false }));

      // For single render mode, clear global states
      if (renderMode === '1x') {
        setIsGeneratingAI(false);
        setRenderProgress(0);
        setRenderStartTime(null);
        setElapsedTime(0);
      }
    }
  };

  const handleGenerate4xRender = async () => {
    if (!originalImageUrl) {
      STREET.notify.errorMessage(
        intl.formatMessage({
          id: 'screenshotModal.noScreenshotToRender',
          defaultMessage: 'No screenshot available to render'
        })
      );
      return;
    }

    // Reject an all-empty prompt once, up front — the per-model guard in
    // handleGenerateAIImage fires after the previous batch is already wiped
    // below, and would toast once per model.
    if (
      !composePrompt({
        instructions: promptInstructions,
        style: promptStyleText
      })
    ) {
      STREET.notify.errorMessage(
        intl.formatMessage({
          id: 'screenshotModal.emptyPromptError',
          defaultMessage: 'Add instructions or pick a style before rendering.'
        })
      );
      return;
    }

    // Check if user has enough tokens for 4x render. Non-Pro users see the
    // paywall (custom 'image' surface communicates the gap); Pro/ProTeam
    // users who've exhausted their monthly allowance get the one-time token
    // pack purchase (#1374) instead of a dead-end toast.
    if (!tokenProfile || tokenProfile.genToken < tokenCost4x) {
      if (!isPro) {
        startCheckout('image');
        return;
      }
      // Pro: only gate on a LOADED profile that's actually short. A not-yet-
      // loaded profile is no evidence of a shortfall — fall through and let
      // charge-at-submit decide (the isTokenExhaustedError catch below routes
      // to the pack modal if they're truly out).
      // The cached profile can lag a server-side grant (e.g. the Pro monthly
      // tokens right after upgrading, #2191): re-read the balance before
      // asking anyone to pay. If the read fails, fall through and let
      // charge-at-submit decide.
      if (tokenProfile) {
        let freshGenToken = null;
        try {
          const fresh = await getTokenProfile(currentUser.uid);
          freshGenToken = fresh?.genToken ?? null;
        } catch (error) {
          console.error('Error re-reading token balance:', error);
        }
        if (freshGenToken !== null && freshGenToken < tokenCost4x) {
          startBuyTokens('image_render_4x');
          return;
        }
      }
    }

    // Clear previous render states before starting new batch
    setRenderErrors({});
    setAiImages({});

    // A plain array: react-hooks/purity takes .map() on a list of unknown
    // type for a call during render.
    const modelsToRender = Array.from(modelsFor4x);

    // One user action → one batch identity: every job in this 4x submit
    // carries the same batchId, so the server sends at most one email for
    // the whole batch (first finisher decides) instead of four.
    batch4xRef.current = {
      id: crypto.randomUUID(),
      total: modelsToRender.length
    };
    try {
      // Generate renders for each model concurrently
      const renderPromises = modelsToRender.map((modelKey, index) =>
        handleGenerateAIImage(`${modelKey}-${index}`)
      );

      await Promise.allSettled(renderPromises);
    } finally {
      batch4xRef.current = null;
    }
  };

  // Progress bar animation effect for single render
  useEffect(() => {
    let progressInterval;

    if (isGeneratingAI && renderStartTime) {
      const estimatedTime = AI_MODELS[selectedModel]?.estimatedTime || 30;

      progressInterval = setInterval(() => {
        const elapsed = Date.now() - renderStartTime;
        const progress = Math.min(
          (elapsed / (estimatedTime * 1000)) * 100,
          100
        );
        const currentElapsed = Math.round(elapsed / 1000);

        setRenderProgress(progress);
        setElapsedTime(currentElapsed);

        // Show overtime warning if elapsed time is more than 10s over estimate
        if (currentElapsed > estimatedTime + 10) {
          setShowOvertimeWarning(true);
        } else {
          setShowOvertimeWarning(false);
        }
      }, 100); // Update every 100ms for smooth animation
    }

    return () => {
      if (progressInterval) {
        clearInterval(progressInterval);
      }
    };
  }, [isGeneratingAI, renderStartTime, selectedModel]);

  // Track the image area's size for the 4x grid layout.
  useEffect(() => {
    const el = imageContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setImageAreaSize({ width, height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [modal]);

  // The screenshot's aspect ratio (width / height).
  useEffect(() => {
    if (!originalImageUrl) {
      setSourceAspect(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled && img.naturalHeight) {
        setSourceAspect(img.naturalWidth / img.naturalHeight);
      }
    };
    img.src = originalImageUrl;
    return () => {
      cancelled = true;
    };
  }, [originalImageUrl]);

  const renderGridCell = computeRenderGridCell({
    width: imageAreaSize.width,
    height: imageAreaSize.height,
    aspect: sourceAspect
  });

  // Timer updates for individual renders in 4x mode
  useEffect(() => {
    const intervals = {};

    Object.keys(renderingStates).forEach((modelKey) => {
      if (renderingStates[modelKey] && renderTimers[modelKey]) {
        intervals[modelKey] = setInterval(() => {
          const elapsed = Math.round(
            (Date.now() - renderTimers[modelKey].startTime) / 1000
          );

          // Extract base model key to get estimated time
          const baseModelKey = modelKey.split('-').slice(0, -1).join('-');
          const estimatedTime = AI_MODELS[baseModelKey]?.estimatedTime || 30;
          const isOvertime = elapsed > estimatedTime + 10;

          setRenderTimers((prev) => ({
            ...prev,
            [modelKey]: { ...prev[modelKey], elapsed, isOvertime }
          }));
        }, 1000);
      }
    });

    return () => {
      Object.values(intervals).forEach((interval) => clearInterval(interval));
    };
  }, [renderingStates, renderTimers]);

  useEffect(() => {
    if (modal === 'screenshot') {
      const sceneId = STREET.utils.getCurrentSceneId();

      // Reset state if scene has changed or modal is opening fresh
      if (sceneId !== currentSceneId) {
        resetModalState();
        setCurrentSceneId(sceneId);
      }

      posthog.capture('screenshot_modal_opened', {
        scene_id: sceneId
      });
    }
  }, [modal, currentSceneId]);

  useEffect(() => {
    if (modal !== 'screenshot') return;
    setCaptureFailed(false);
    // The capture blocks the main thread (a full-size PNG encode), so the
    // window is drawn first.
    return afterNextPaint(() => {
      // Shared capture + gallery-save pipeline (also used by the
      // viewer's snapshot button) — see editor/api/snapshot.js.
      captureScreenshotAsJpeg(isPro)
        .then(({ dataUrl, width, height, pngSrc }) => {
          imageInfoRef.current.set(pngSrc, { capturedAt: new Date() });
          setOriginalImageUrl(pngSrc);
          setSourceSize({ width, height });
          if (!currentUser?.uid) {
            console.log('User not logged in, skipping gallery save');
            return;
          }
          // The shot this is a picture of, if the view is one (#2230).
          const shotId = shotIdOfCurrentView();
          // Save to gallery in the background (never blocks the UI)
          saveScreenshotToGallery(
            dataUrl,
            {
              source: 'screenshot',
              model: 'Editor Snapshot',
              width,
              height,
              isPro,
              shotId
            },
            currentUserRef.current
          )
            .then(({ assetId, orgId }) => {
              console.log(
                `Screenshot saved to ${orgId ? `team ${orgId}` : 'My assets'}: ${assetId}`
              );
            })
            .catch((error) => {
              console.error('Failed to save screenshot to gallery:', error);
            });
        })
        .catch((error) => {
          console.error('Screenshot capture failed:', error);
          setCaptureFailed(true);
        });
    });
  }, [modal, isPro, currentUser?.uid]);

  return (
    <Modal
      className={`${styles.screenshotModalWrapper} ${isClosing ? styles.closing : ''}`}
      isOpen={modal === 'screenshot'}
      onClose={handleClose}
      titleElement={
        <div className="flex pr-4 pt-5">
          <div className="font-large text-center text-2xl">
            <FormattedMessage
              id="screenshotModal.title"
              defaultMessage="Screenshot & Render"
            />
          </div>
        </div>
      }
    >
      <div className={styles.modalContent}>
        <div className={styles.sidebar}>
          {/* Render Mode Tabs */}
          <div className={styles.renderModeTabs}>
            <button
              className={`${styles.tabButton} ${renderMode === '1x' ? styles.active : ''}`}
              onClick={() => setRenderMode('1x')}
              disabled={isAnyRendering}
            >
              <FormattedMessage
                id="screenshotModal.render1x"
                defaultMessage="1x Render"
              />
            </button>
            <button
              className={`${styles.tabButton} ${renderMode === '4x' ? styles.active : ''}`}
              onClick={() => {
                // 4x compares server models only.
                if (selectedModel === RAY_TRACED_MODEL_ID) {
                  setSelectedModel(DEFAULT_REPLICATE_MODEL_ID);
                }
                setRenderMode('4x');
              }}
              disabled={isAnyRendering}
            >
              <FormattedMessage
                id="screenshotModal.render4x"
                defaultMessage="4x Render"
              />
            </button>
          </div>

          <div className={styles.sidebarScroll}>
            <div className={styles.aiSection}>
              {renderMode === '1x' && (
                <div className={styles.modelSelector} data-tutorial="ai-model">
                  <label className={styles.modelLabel}>
                    <FormattedMessage
                      id="screenshotModal.aiModelLabel"
                      defaultMessage="AI Model:"
                    />
                  </label>
                  <AIModelSelector
                    value={selectedModel}
                    onChange={setSelectedModel}
                    disabled={isAnyRendering}
                    allowedModels={allowedModels}
                    extraGroup={{
                      label: intl.formatMessage({
                        id: 'screenshotModal.onThisDevice',
                        defaultMessage: 'On this device, free'
                      }),
                      models: [RAY_TRACED_MODEL]
                    }}
                  />
                </div>
              )}

              {renderMode === '1x' && selectedModelTiers.length > 0 && (
                <div className={styles.modelSelector}>
                  <label className={styles.modelLabel}>
                    <FormattedMessage
                      id="screenshotModal.outputResolutionLabel"
                      defaultMessage="Output resolution:"
                    />
                  </label>
                  <div className={styles.renderModeTabs}>
                    {selectedModelTiers.map((tier, index) => {
                      const isActive =
                        (activeOutputTier || selectedModelTiers[0]) === tier;
                      return (
                        <button
                          key={tier}
                          type="button"
                          className={`${styles.tabButton} ${isActive ? styles.active : ''}`}
                          onClick={() => setOutputTier(index ? tier : null)}
                          disabled={isAnyRendering}
                        >
                          {tier} ·{' '}
                          <FormattedMessage
                            id="screenshotModal.tierTokens"
                            defaultMessage="{count, plural, one {# token} other {# tokens}}"
                            values={{
                              count: getTierTokenCost(
                                AI_MODELS[selectedModel],
                                tier
                              )
                            }}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {areModelsOff && (
                <p className={styles.lowResWarning}>
                  {formatSharedMessage('aiModelsOff')}
                </p>
              )}

              {renderMode === '4x' && !areModelsOff && (
                <div className={styles.modelMixToggle}>
                  <label className={styles.toggleLabel}>
                    <span className={styles.toggleText}>
                      {useMixedModels ? (
                        <FormattedMessage
                          id="screenshotModal.mixedModels"
                          defaultMessage="Mixed Models"
                        />
                      ) : (
                        <FormattedMessage
                          id="screenshotModal.sameModel"
                          defaultMessage="Same Model"
                        />
                      )}
                    </span>
                    <input
                      type="checkbox"
                      checked={useMixedModels}
                      onChange={(e) => setUseMixedModels(e.target.checked)}
                      disabled={isAnyRendering}
                    />
                    <div className={styles.toggleSwitch}></div>
                  </label>
                  {!useMixedModels && (
                    <AIModelSelector
                      value={selectedModel}
                      onChange={setSelectedModel}
                      disabled={isAnyRendering}
                      allowedModels={allowedModels}
                    />
                  )}
                </div>
              )}

              {sourceSize && (
                <div className={styles.sourceSize}>
                  <FormattedMessage
                    id="screenshotModal.sourceSize"
                    defaultMessage="Source image: {width} × {height}"
                    values={sourceSize}
                  />
                  {!isRayTracedSelected &&
                    Math.max(sourceSize.width, sourceSize.height) <
                      LOW_RES_SOURCE_LONG_EDGE && (
                      <p className={styles.lowResWarning}>
                        <FormattedMessage
                          id="screenshotModal.lowResSource"
                          defaultMessage="Low-resolution source: renders will have less detail. Maximize the window or use a high-resolution display, then reopen this dialog."
                        />
                      </p>
                    )}
                </div>
              )}

              {isRayTracedSelected && (
                <p className={styles.rayTraceInfo}>
                  <FormattedMessage
                    id="screenshotModal.rayTraceInfo"
                    defaultMessage="Traces real light through your scene for soft shadows, sky light and reflections. Nothing is invented or moved: you get exactly what you built. Runs on your graphics card, so keep this window open. Splats and text labels are not included."
                  />
                </p>
              )}

              {/* The prompt, shown as its two parts stacked in send order:
                instructions + style sentence (composePrompt joins them
                verbatim). Style chips write only the style field. */}
              <div
                className={styles.promptSection}
                hidden={isRayTracedSelected}
              >
                <label className={styles.promptLabel}>
                  <FormattedMessage
                    id="screenshotModal.promptLabel"
                    defaultMessage="Prompt:"
                  />
                </label>
                <div className={promptFieldStyles.fieldGroup}>
                  <label
                    htmlFor="prompt-instructions"
                    className={promptFieldStyles.fieldLabel}
                  >
                    <FormattedMessage
                      id="screenshotModal.promptInstructionsLabel"
                      defaultMessage="Instructions"
                    />
                  </label>
                  <textarea
                    id="prompt-instructions"
                    value={promptInstructions}
                    onChange={(e) => setPromptInstructions(e.target.value)}
                    placeholder={intl.formatMessage({
                      id: 'screenshotModal.promptInstructionsPlaceholder',
                      defaultMessage:
                        'Describe how to use the input image such as keeping or changing layout, composition or camera angle...'
                    })}
                    className={`${promptFieldStyles.textarea} ${
                      isInstructionsEdited ? promptFieldStyles.userText : ''
                    }`}
                    disabled={isAnyRendering}
                    rows={4}
                    maxLength={2000}
                  />
                  <label
                    htmlFor="prompt-style"
                    className={promptFieldStyles.fieldLabel}
                  >
                    <FormattedMessage
                      id="screenshotModal.promptStyleLabel"
                      defaultMessage="Style"
                    />
                  </label>
                  <RenderStyleSelector
                    activeStyleId={activeStyleId}
                    labels={styleLabels}
                    onSelect={(styleId) => {
                      setPromptStyleText(getStyleSentence(styleId));
                      signalAction('style');
                    }}
                    disabled={isAnyRendering}
                  />
                  <textarea
                    id="prompt-style"
                    value={promptStyleText}
                    onChange={(e) => setPromptStyleText(e.target.value)}
                    placeholder={intl.formatMessage({
                      id: 'screenshotModal.promptStylePlaceholder',
                      defaultMessage: 'No style; instructions only'
                    })}
                    className={`${promptFieldStyles.textarea} ${
                      activeStyleId === 'custom'
                        ? promptFieldStyles.userText
                        : ''
                    }`}
                    disabled={isAnyRendering}
                    rows={3}
                    maxLength={2000}
                  />
                </div>
              </div>
            </div>

            {renderMode === '1x' && aiImageUrl && (
              <div className={styles.viewControls}>
                <div className={styles.toggleButtons}>
                  <Button
                    variant={
                      showOriginal && !comparisonMode ? 'filled' : 'outline'
                    }
                    onClick={() => {
                      setShowOriginal(true);
                      setComparisonMode(false);
                    }}
                    size="small"
                  >
                    <FormattedMessage
                      id="screenshotModal.showOriginal"
                      defaultMessage="Show Original"
                    />
                  </Button>
                  <Button
                    variant={
                      !showOriginal && !comparisonMode ? 'filled' : 'outline'
                    }
                    onClick={() => {
                      setShowOriginal(false);
                      setComparisonMode(false);
                    }}
                    size="small"
                  >
                    <FormattedMessage
                      id="screenshotModal.showRender"
                      defaultMessage="Show Render"
                    />
                  </Button>
                  <Button
                    variant={comparisonMode ? 'filled' : 'outline'}
                    onClick={() => {
                      setComparisonMode(!comparisonMode);
                      signalAction('compare');
                    }}
                    data-tutorial="compare"
                    size="small"
                  >
                    <FormattedMessage
                      id="screenshotModal.compareAB"
                      defaultMessage="Compare A/B"
                    />
                  </Button>
                </div>
              </div>
            )}

            {!isPro && (
              <div className={styles.upsellSection}>
                <Button
                  variant="toolbtn"
                  className={styles.upsellButton}
                  onClick={() => startCheckout('watermark')}
                >
                  <FormattedMessage
                    id="screenshotModal.upgradeToPro"
                    defaultMessage="Upgrade to Pro to hide 3DStreet Free watermark"
                  />
                </Button>
              </div>
            )}
          </div>

          {/* Pinned footer: the generate button stays visible even when the
              controls above need to scroll on short screens */}
          <div className={styles.sidebarFooter}>
            {isRayTracedSelected ? (
              <Button
                onClick={
                  rayTrace
                    ? () => rayTraceJobRef.current?.finish()
                    : handleRayTrace
                }
                data-tutorial="generate"
                data-ray-traced=""
                variant="filled"
                className={`${styles.aiButton} ${rayTrace ? styles.renderingButton : ''}`}
                disabled={!sourceSize || (!!rayTrace && !rayTrace.canvas)}
              >
                {rayTrace ? (
                  <div className={styles.renderingContent}>
                    <div className={styles.progressContainer}>
                      <div
                        className={styles.progressBar}
                        style={{
                          width: `${rayTrace.total ? (rayTrace.samples / rayTrace.total) * 100 : 0}%`
                        }}
                      />
                      <div className={styles.progressStripes} />
                    </div>
                    <span className={styles.progressText}>
                      {rayTrace.canvas ? (
                        <FormattedMessage
                          id="screenshotModal.rayTraceStop"
                          defaultMessage="{percent}% · Stop and keep"
                          values={{
                            percent: Math.floor(
                              (rayTrace.samples / rayTrace.total) * 100
                            )
                          }}
                        />
                      ) : (
                        <FormattedMessage
                          id="screenshotModal.rayTracePreparing"
                          defaultMessage="Preparing the scene..."
                        />
                      )}
                    </span>
                  </div>
                ) : (
                  <FormattedMessage
                    id="screenshotModal.generateRender"
                    defaultMessage="Generate Render"
                  />
                )}
              </Button>
            ) : renderMode === '1x' ? (
              <Button
                onClick={() => handleGenerateAIImage()}
                data-tutorial="generate"
                variant="filled"
                className={`${styles.aiButton} ${isGeneratingAI ? styles.renderingButton : ''}`}
                disabled={isGeneratingAI || !currentUser}
              >
                {isGeneratingAI ? (
                  <div className={styles.renderingContent}>
                    {renderStartTime ? (
                      <>
                        <div className={styles.progressContainer}>
                          <div
                            className={styles.progressBar}
                            style={{ width: `${renderProgress}%` }}
                          />
                          <div className={styles.progressStripes} />
                        </div>
                        <span className={styles.progressText}>
                          {`${elapsedTime}/${AI_MODELS[selectedModel]?.estimatedTime || 30}s`}
                        </span>
                        {showOvertimeWarning && (
                          <span className={styles.overtimeText}>
                            <FormattedMessage
                              id="screenshotModal.overtimeWarning"
                              defaultMessage="Generation taking longer than expected."
                            />
                          </span>
                        )}
                      </>
                    ) : (
                      <span className={styles.progressText}>
                        <FormattedMessage
                          id="screenshotModal.sendingRequest"
                          defaultMessage="Sending request..."
                        />
                      </span>
                    )}
                  </div>
                ) : (
                  <span
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px'
                    }}
                  >
                    <span>
                      <FormattedMessage
                        id="screenshotModal.generateRender"
                        defaultMessage="Generate Render"
                      />
                    </span>
                    {tokenProfile && (
                      <TokenDisplayInner
                        count={getTierTokenCost(
                          AI_MODELS[selectedModel],
                          activeOutputTier
                        )}
                        inline={true}
                      />
                    )}
                  </span>
                )}
              </Button>
            ) : (
              <Button
                onClick={handleGenerate4xRender}
                variant="filled"
                className={styles.aiButton}
                disabled={isAnyRendering || !currentUser || areModelsOff}
                title={intl.formatMessage(
                  {
                    id: 'screenshotModal.generate4xTooltip',
                    defaultMessage:
                      'Generate 4 renders simultaneously (uses {tokens} tokens)'
                  },
                  {
                    tokens: tokenCost4x
                  }
                )}
              >
                <span
                  style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <span>
                    <FormattedMessage
                      id="screenshotModal.generateRenders"
                      defaultMessage="Generate Renders"
                    />
                  </span>
                  {tokenProfile && (
                    <TokenDisplayInner count={tokenCost4x} inline={true} />
                  )}
                </span>
              </Button>
            )}
            {/* Email opt-in: only meaningful while a render is in flight
                (check it, close this window, get the result by email).
                Toggling writes through to the in-flight job docs. */}
            {isServerRendering && (
              <label className={styles.notifyEmailRow}>
                <input
                  type="checkbox"
                  checked={notifyEmail}
                  onChange={(e) => handleNotifyToggle(e.target.checked)}
                />
                <FormattedMessage
                  id="screenshotModal.emailWhenDone"
                  defaultMessage="Email me when it's ready (you can close this window)"
                />
              </label>
            )}
            {!currentUser && !isRayTracedSelected && (
              <p className={styles.loginPrompt}>
                <FormattedMessage
                  id="screenshotModal.loginPrompt"
                  defaultMessage="Please log in to use AI rendering"
                />
              </p>
            )}
            {tokenProfile && (
              <div className={styles.sidebarTokenDisplay}>
                <TokenDisplayInner showLabel={true} />
              </div>
            )}
          </div>
        </div>

        <div className={styles.imageContainer} ref={imageContainerRef}>
          {renderMode === '1x' ? (
            rayTrace?.canvas ? (
              <div className={styles.imageContent}>
                <LiveCanvas canvas={rayTrace.canvas} />
              </div>
            ) : comparisonMode && aiImageUrl ? (
              <div className={styles.comparisonContainer}>
                <ImgComparisonSlider>
                  <img
                    slot="first"
                    src={originalImageUrl}
                    alt="Original Screenshot"
                  />
                  <img slot="second" src={aiImageUrl} alt="AI Rendered Image" />
                </ImgComparisonSlider>
              </div>
            ) : (
              <div className={styles.imageContent}>
                {/* Set as Scene Thumbnail button - only show for scene authors */}
                {currentUser &&
                  STREET.utils.getCurrentSceneId() &&
                  canSaveInPlace(currentUser) && (
                    <button
                      className={styles.thumbnailButton}
                      onClick={handleSetAsSceneThumbnail}
                      disabled={isSavingSnapshot || !originalImageUrl}
                      title={intl.formatMessage({
                        id: 'screenshotModal.setAsThumbnailTooltip',
                        defaultMessage: 'Set as scene thumbnail'
                      })}
                      aria-label={intl.formatMessage({
                        id: 'screenshotModal.setAsThumbnailTooltip',
                        defaultMessage: 'Set as scene thumbnail'
                      })}
                    >
                      {isSavingSnapshot ? (
                        <span>
                          <FormattedMessage
                            id="screenshotModal.saving"
                            defaultMessage="Saving..."
                          />
                        </span>
                      ) : (
                        <>
                          <span>📌</span>
                          <span>
                            <FormattedMessage
                              id="screenshotModal.setAsThumbnail"
                              defaultMessage="Set as Scene Thumbnail"
                            />
                          </span>
                        </>
                      )}
                    </button>
                  )}
                {isCapturing ? (
                  <Sheen className={styles.capturing} />
                ) : (
                  <img
                    src={
                      showOriginal || !aiImageUrl
                        ? originalImageUrl
                        : aiImageUrl
                    }
                    alt={
                      showOriginal || !aiImageUrl
                        ? 'Original Screenshot'
                        : 'AI Rendered Image'
                    }
                  />
                )}
                <button
                  className={styles.downloadButton}
                  data-tutorial="download"
                  onClick={() => handleDownloadScreenshot()}
                  disabled={!originalImageUrl}
                  title={intl.formatMessage({
                    id: 'screenshotModal.downloadImage',
                    defaultMessage: 'Download image'
                  })}
                  aria-label={intl.formatMessage({
                    id: 'screenshotModal.downloadImage',
                    defaultMessage: 'Download image'
                  })}
                >
                  <DownloadIcon />
                  <span>
                    <FormattedMessage
                      id="screenshotModal.download"
                      defaultMessage="Download"
                    />
                  </span>
                </button>
              </div>
            )
          ) : (
            // 4x Mode Display Logic
            <>
              {/* Show original screenshot if no renders are in progress and no completed renders and no errors */}
              {!Object.values(renderingStates).some((state) => state) &&
              Object.keys(aiImages).length === 0 &&
              Object.keys(renderErrors).length === 0 ? (
                <div className={styles.imageContent}>
                  {/* Set as Scene Thumbnail button - only show for scene authors */}
                  {currentUser &&
                    STREET.utils.getCurrentSceneId() &&
                    canSaveInPlace(currentUser) && (
                      <button
                        className={styles.thumbnailButton}
                        onClick={handleSetAsSceneThumbnail}
                        disabled={isSavingSnapshot || !originalImageUrl}
                        title={intl.formatMessage({
                          id: 'screenshotModal.setAsThumbnailTooltip',
                          defaultMessage: 'Set as scene thumbnail'
                        })}
                        aria-label={intl.formatMessage({
                          id: 'screenshotModal.setAsThumbnailTooltip',
                          defaultMessage: 'Set as scene thumbnail'
                        })}
                      >
                        {isSavingSnapshot ? (
                          <span>
                            <FormattedMessage
                              id="screenshotModal.saving"
                              defaultMessage="Saving..."
                            />
                          </span>
                        ) : (
                          <>
                            <span>📌</span>
                            <span>
                              <FormattedMessage
                                id="screenshotModal.setAsThumbnail"
                                defaultMessage="Set as Scene Thumbnail"
                              />
                            </span>
                          </>
                        )}
                      </button>
                    )}
                  {isCapturing ? (
                    <Sheen className={styles.capturing} />
                  ) : (
                    <img src={originalImageUrl} alt="Original Screenshot" />
                  )}
                  <button
                    className={styles.downloadButton}
                    onClick={() => handleDownloadScreenshot()}
                    disabled={!originalImageUrl}
                    title="Download image"
                    aria-label="Download image"
                  >
                    <DownloadIcon />
                    <span>Download</span>
                  </button>
                </div>
              ) : (
                // 4x Render Grid - show when renders are in progress or completed
                <div
                  className={`${styles.renderGrid} ${renderGridCell ? styles.renderGridSourceAspect : ''}`}
                  style={
                    renderGridCell
                      ? {
                          width: `${renderGridCell.width * 2 + RENDER_GRID_GAP}px`,
                          height: `${renderGridCell.height * 2 + RENDER_GRID_GAP}px`,
                          gridTemplateColumns: `repeat(2, ${renderGridCell.width}px)`,
                          gridTemplateRows: `repeat(2, ${renderGridCell.height}px)`
                        }
                      : undefined
                  }
                >
                  {Array.from({ length: 4 }, (_, index) => {
                    const modelKey = modelsFor4x[index]
                      ? `${modelsFor4x[index]}-${index}`
                      : null;
                    const baseModelKey = modelKey
                      ? modelKey.split('-').slice(0, -1).join('-')
                      : null;
                    const modelConfig = baseModelKey
                      ? AI_MODELS[baseModelKey]
                      : null;
                    const imageUrl = modelKey ? aiImages[modelKey] : null;
                    const isRendering = modelKey
                      ? renderingStates[modelKey]
                      : false;
                    const hasError = modelKey ? renderErrors[modelKey] : false;
                    const timer = modelKey ? renderTimers[modelKey] : null;

                    return (
                      <div key={index} className={styles.renderSlot}>
                        {modelKey && modelConfig ? (
                          <>
                            <div className={styles.renderOverlay}>
                              <div className={styles.modelName}>
                                {modelConfig.name}
                              </div>
                              <div
                                className={`${styles.timeOverlay} ${hasError ? styles.errorOverlay : ''} ${isRendering && timer?.isOvertime ? styles.overtimeOverlay : ''}`}
                              >
                                {isRendering
                                  ? `${timer?.elapsed || 0}s`
                                  : imageUrl
                                    ? `${timer?.elapsed || 0}s`
                                    : '—'}
                              </div>
                            </div>
                            {isRendering ? (
                              <div className={styles.renderingPlaceholder}>
                                <div className={styles.spinner}></div>
                                <span>
                                  {timer?.startTime ? (
                                    <FormattedMessage
                                      id="screenshotModal.rendering"
                                      defaultMessage="Rendering..."
                                    />
                                  ) : (
                                    <FormattedMessage
                                      id="screenshotModal.sending"
                                      defaultMessage="Sending..."
                                    />
                                  )}
                                </span>
                              </div>
                            ) : imageUrl ? (
                              <>
                                <img
                                  src={imageUrl}
                                  alt={`AI Render - ${modelConfig.name}`}
                                  className={styles.renderImage}
                                />
                                <button
                                  className={styles.slotDownloadButton}
                                  onClick={() =>
                                    handleDownloadScreenshot(imageUrl, modelKey)
                                  }
                                  title={intl.formatMessage({
                                    id: 'screenshotModal.downloadImage',
                                    defaultMessage: 'Download image'
                                  })}
                                  aria-label={intl.formatMessage({
                                    id: 'screenshotModal.downloadImage',
                                    defaultMessage: 'Download image'
                                  })}
                                >
                                  <DownloadIcon />
                                </button>
                              </>
                            ) : hasError ? (
                              <div className={styles.errorSlot}>
                                <span>
                                  <FormattedMessage
                                    id="screenshotModal.error"
                                    defaultMessage="Error"
                                  />
                                </span>
                              </div>
                            ) : (
                              <div className={styles.emptySlot}>
                                <span>
                                  <FormattedMessage
                                    id="screenshotModal.ready"
                                    defaultMessage="Ready"
                                  />
                                </span>
                              </div>
                            )}
                          </>
                        ) : (
                          <div className={styles.emptySlot}>
                            <span>
                              <FormattedMessage
                                id="screenshotModal.empty"
                                defaultMessage="Empty"
                              />
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

export { ScreenshotModal };
