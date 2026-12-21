/* global STREET */
/**
 * Agent render requests (#2231): an agent asks for an AI render of a source
 * image; the user sees exactly what will be sent (image, model, resolution,
 * prompt, token cost) in the editor and approves or cancels it. Nothing is
 * spent before that approval, and an approval covers that request only: a
 * change to a material field asks again.
 *
 * Submitting goes through the Screenshot modal's own path
 * (submitImageRender.js) with a request id per attempt, so a retried submit
 * is never charged twice. The render is finished and saved to the gallery
 * server-side; this module only follows it. Requests live in this tab; a job
 * outlives it and stays queryable by its id.
 *
 * Rules: src/tested/render-request-model.js. UI: AIRenderRequestModal.
 * Tools: lib/mcp/renderTools.js. Docs: docs/webmcp.md ("AI renders").
 */
import { create } from 'zustand';
import posthog from 'posthog-js';
import useStore from '@/store';
import {
  REPLICATE_MODELS,
  MODEL_GROUPS,
  DEFAULT_REPLICATE_MODEL_ID
} from '@shared/constants/replicateModels.js';
import {
  getDefaultInstructions,
  getStyleSentence,
  DEFAULT_RENDER_STYLE_ID,
  composePrompt
} from '@shared/constants/renderStyles.js';
import {
  canUseImageFeature,
  getTokenProfile,
  isTokenExhaustedError
} from '@shared/utils/tokens';
import { httpsCallable } from 'firebase/functions';
import { functions } from '@shared/services/firebase';
import {
  forceJobNotifyEmail,
  pollGenerationJob
} from '@shared/utils/generationJobs';
import { generationLibraryOrgId } from '@shared/utils/generationLibrary';
import { assetsService } from '@shared/assets';
import { teamAssetOwner } from '@shared/assets/assetOwner.js';
import {
  RENDER_STATES,
  attemptRequestId,
  canTransition,
  changedMaterialFields,
  describeRenderError,
  describeRenderModels,
  lowResolutionWarning,
  materialFingerprint,
  resolveRenderSpec,
  retryIsNewAttempt
} from '@/tested/render-request-model.js';
import {
  captureScreenshotAsJpeg,
  saveScreenshotToGallery
} from '../../api/snapshot';
import { getCurrentCameraState } from '../cameraUtils';
import {
  activateShot,
  getShot,
  shotIdOfCurrentView
} from '../shots/shotActions.js';
import { prepareRenderInput, submitImageRender } from './submitImageRender.js';

const S = RENDER_STATES;
export const RENDER_MODAL = 'ai-render-request';
const POLL_MAX_MS = 10 * 60 * 1000;
// After the tab's poll stops, getRenderStatus asks the server this often
// while it waits.
const LONG_RUNNING_CHECK_MS = 5000;
// Images returned to the agent: the takeSnapshot size.
const AGENT_IMAGE_MAX_WIDTH = 1280;
const AGENT_IMAGE_QUALITY = 0.85;
const MAX_PROMPT_LENGTH = 4000;

export const useRenderRequests = create(() => ({
  requests: {},
  // The request the approval modal shows.
  activeRequestId: null
}));

const getRequest = (requestId) =>
  useRenderRequests.getState().requests[requestId] || null;

function requireRequest(requestId) {
  const request = getRequest(requestId);
  if (!request) {
    throw new Error(
      `No render request ${requestId} in this tab (requests do not survive a reload). For a submitted render, call getRenderStatus with its jobId.`
    );
  }
  return request;
}

function patch(requestId, changes) {
  useRenderRequests.setState((state) => {
    const current = state.requests[requestId];
    const next = {
      ...current,
      ...changes,
      revision: current.revision + 1,
      updatedAt: Date.now()
    };
    next.fingerprint = materialFingerprint(next);
    return { requests: { ...state.requests, [requestId]: next } };
  });
  return getRequest(requestId);
}

function move(requestId, to, changes = {}) {
  const request = requireRequest(requestId);
  if (!canTransition(request.state, to)) {
    throw new Error(
      `Render request ${requestId} is ${request.state}; it cannot become ${to}.`
    );
  }
  return patch(requestId, { ...changes, state: to });
}

const isProUser = (user) => !!(user?.isPro || user?.isProTeam);

export const defaultRenderPrompt = () =>
  composePrompt({
    instructions: getDefaultInstructions(),
    style: getStyleSentence(DEFAULT_RENDER_STYLE_ID)
  });

/** The models an agent may choose, from the shared picker registry. */
export const listRenderModels = () => ({
  defaultModelId: DEFAULT_REPLICATE_MODEL_ID,
  models: describeRenderModels(
    REPLICATE_MODELS,
    DEFAULT_REPLICATE_MODEL_ID,
    MODEL_GROUPS
  )
});

function openModal(requestId) {
  useRenderRequests.setState({ activeRequestId: requestId });
  if (useStore.getState().modal !== RENDER_MODAL) {
    useStore.getState().setModal(RENDER_MODAL);
  }
}

/* ---------------- sources ---------------- */

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

const imageSize = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () =>
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () =>
      reject(new Error('The source image could not be read.'));
    img.src = src;
  });

/** A gallery capture of the user's or one of their teams'. */
async function findCapture(captureId, user) {
  await assetsService.init();
  const owners = [
    user.uid,
    ...(user.orgs || []).map((org) => teamAssetOwner(org.orgId))
  ];
  for (const owner of owners) {
    try {
      const asset = await assetsService.getAsset(captureId, owner);
      if (asset && !asset.deleted) return { ...asset, owner };
    } catch (error) {
      // A library this user cannot read must not hide the others.
      console.error(`could not read capture ${captureId} in ${owner}:`, error);
    }
  }
  return null;
}

/** Capture what the viewport shows now, as the Screenshot modal does. */
async function captureViewport(user, shotId) {
  const { dataUrl, width, height, pngSrc } = await captureScreenshotAsJpeg(
    isProUser(user)
  );
  return {
    original: pngSrc,
    galleryDataUrl: dataUrl,
    width,
    height,
    cameraState: getCurrentCameraState(),
    shotId: shotId || shotIdOfCurrentView() || null,
    sourceCaptureId: null
  };
}

/**
 * The source image and its framing metadata.
 * @param {{ type: 'viewport'|'capture'|'shot', captureId?, shotId? }} source
 */
async function acquireSource(source, user) {
  const type = source?.type || 'viewport';
  if (type === 'viewport') {
    return { type, ...(await captureViewport(user)) };
  }
  if (type === 'shot') {
    const shot = source.shotId && getShot(source.shotId);
    if (!shot) {
      throw new Error(`No shot ${source.shotId}. listShots gives the ids.`);
    }
    // The user sees the framing in the shared viewport first (#2229).
    const arrived = await activateShot(shot.id);
    if (!arrived) {
      throw new Error(
        'The viewport did not settle on this shot (the user may have moved the camera, or Play mode has it). Nothing was captured.'
      );
    }
    return {
      type,
      shotName: shot.name,
      ...(await captureViewport(user, shot.id))
    };
  }
  if (type === 'capture') {
    if (!source.captureId) throw new Error('A capture source needs captureId.');
    const asset = await findCapture(source.captureId, user);
    if (!asset || asset.type !== 'image' || !asset.storageUrl) {
      throw new Error(
        `No image capture ${source.captureId} in the user's assets or their teams' libraries. listShots { includeCaptures: true } lists captures by shot.`
      );
    }
    const response = await fetch(asset.storageUrl);
    if (!response.ok) {
      throw new Error(
        `The capture could not be downloaded (${response.status}).`
      );
    }
    const original = await blobToDataUrl(await response.blob());
    const { width, height } = await imageSize(original);
    const meta = asset.generationMetadata || {};
    return {
      type,
      original,
      galleryDataUrl: null,
      width,
      height,
      cameraState: meta.cameraState || null,
      shotId: meta.shotId || null,
      sourceCaptureId: asset.id,
      sourceCaptureOwner: asset.owner
    };
  }
  throw new Error(
    `Unknown source type "${type}": use viewport, capture or shot.`
  );
}

/* ---------------- lifecycle ---------------- */

function cleanPrompt(prompt) {
  const text =
    prompt === undefined || prompt === null
      ? defaultRenderPrompt()
      : String(prompt).trim();
  if (!text) throw new Error('The prompt is empty.');
  if (text.length > MAX_PROMPT_LENGTH) {
    throw new Error(
      `The prompt is ${text.length} characters; keep it under ${MAX_PROMPT_LENGTH}.`
    );
  }
  return text;
}

function supersedeWaiting(exceptId) {
  const superseded = [];
  for (const request of Object.values(useRenderRequests.getState().requests)) {
    if (
      request.requestId !== exceptId &&
      request.state === S.AWAITING_APPROVAL
    ) {
      move(request.requestId, S.CANCELLED, { cancelReason: 'superseded' });
      superseded.push(request.requestId);
    }
  }
  return superseded;
}

/**
 * Make a request and show it to the user for approval. Spends nothing.
 * @returns the request (see describeRenderRequest)
 */
export async function createRenderRequest(
  { source, model, resolution, prompt },
  user
) {
  if (!user?.uid) {
    useStore.getState().setModal('signin');
    throw new Error(
      'Not signed in. The sign-in modal is now open in the 3DStreet tab: ask the user to sign in, then call requestRender again.'
    );
  }
  const spec = resolveRenderSpec(REPLICATE_MODELS, { model, resolution });
  const text = cleanPrompt(prompt);
  const acquired = await acquireSource(source, user);
  const inputImage = await prepareRenderInput(
    acquired.original,
    REPLICATE_MODELS[spec.modelId]
  );
  const input = await imageSize(inputImage);
  const requestId = `render_${crypto.randomUUID()}`;
  const warning = lowResolutionWarning(acquired.width, acquired.height);
  const request = {
    requestId,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    revision: 0,
    state: S.AWAITING_APPROVAL,
    ...spec,
    prompt: text,
    source: {
      type: acquired.type,
      ...(acquired.shotId && { shotId: acquired.shotId }),
      ...(acquired.shotName && { shotName: acquired.shotName }),
      ...(acquired.sourceCaptureId && { captureId: acquired.sourceCaptureId }),
      width: acquired.width,
      height: acquired.height
    },
    sourceKey: acquired.sourceCaptureId
      ? `capture:${acquired.sourceCaptureId}`
      : `${acquired.type}:${requestId}`,
    original: acquired.original,
    galleryDataUrl: acquired.galleryDataUrl,
    inputImage,
    inputSize: input,
    cameraState: acquired.cameraState,
    shotId: acquired.shotId,
    sourceCaptureId: acquired.sourceCaptureId,
    sceneId: STREET.utils.getCurrentSceneId() || null,
    sceneTitle: useStore.getState().sceneTitle || 'Untitled',
    warnings: warning ? [warning] : [],
    changes: [],
    attempt: 1,
    jobId: null,
    jobIds: [],
    error: null,
    blocked: null
  };
  request.fingerprint = materialFingerprint(request);
  useRenderRequests.setState((state) => ({
    requests: { ...state.requests, [requestId]: request }
  }));
  const superseded = supersedeWaiting(requestId);
  openModal(requestId);
  posthog.capture('ai_render_requested', {
    source: 'agent',
    source_type: acquired.type,
    model: spec.modelId,
    output_resolution: spec.resolution
  });
  return { request: getRequest(requestId), superseded };
}

/**
 * Change a request the user has not approved yet. Any change to the model,
 * resolution or prompt is shown to the user, who approves again.
 */
export async function updateRenderRequest(
  requestId,
  { model, resolution, prompt }
) {
  const request = requireRequest(requestId);
  if (request.state !== S.AWAITING_APPROVAL) {
    throw new Error(
      `Render request ${requestId} is ${request.state}: only a request waiting for approval can change. Make a new one with requestRender.`
    );
  }
  const spec = resolveRenderSpec(REPLICATE_MODELS, {
    model: model ?? request.modelId,
    resolution:
      resolution !== undefined
        ? resolution
        : model && model !== request.modelId
          ? undefined
          : request.resolution
  });
  const next = {
    ...spec,
    prompt: prompt === undefined ? request.prompt : cleanPrompt(prompt)
  };
  const changed = changedMaterialFields(request, { ...request, ...next });
  if (!changed.length) return getRequest(requestId);
  if (next.modelId !== request.modelId) {
    // The input cap is per model, so the bytes sent may change too.
    next.inputImage = await prepareRenderInput(
      request.original,
      REPLICATE_MODELS[next.modelId]
    );
    next.inputSize = await imageSize(next.inputImage);
    // Re-check: the user may have approved (or the request moved on) while
    // the input was prepared, and an approved request never changes.
    const now = getRequest(requestId);
    if (
      now.state !== S.AWAITING_APPROVAL ||
      now.revision !== request.revision
    ) {
      throw new Error(
        `Render request ${requestId} changed while this update was prepared (now ${now.state}). Read it with getRenderStatus and try again.`
      );
    }
  }
  const updated = patch(requestId, {
    ...next,
    changes: [...new Set([...request.changes, ...changed])],
    blocked: null
  });
  openModal(requestId);
  return updated;
}

/** Cancel before approval: nothing is spent. */
export function cancelRenderRequest(requestId, reason = 'cancelled') {
  const request = requireRequest(requestId);
  if (request.state === S.CANCELLED) return request;
  if (request.state !== S.AWAITING_APPROVAL) {
    throw new Error(
      request.state === S.SUCCEEDED || request.state === S.FAILED
        ? `Render request ${requestId} already ${request.state}.`
        : `Render request ${requestId} was approved and submitted; it finishes server-side and is saved to the gallery. It cannot be cancelled.`
    );
  }
  return move(requestId, S.CANCELLED, { cancelReason: reason });
}

/**
 * After a failure, put the request back to the user. A provider failure
 * (refunded) becomes a new attempt; any other failure is resent under the
 * same attempt id, which the server deduplicates.
 */
export function retryRenderRequest(requestId) {
  const request = requireRequest(requestId);
  if (request.state !== S.FAILED) {
    throw new Error(
      `Render request ${requestId} is ${request.state}; only a failed request can be retried.`
    );
  }
  if (request.error?.code === 'still-rendering') {
    throw new Error(
      `It is still rendering server-side (job ${request.jobId}); check it with getRenderStatus { jobId }.`
    );
  }
  const attempt = retryIsNewAttempt(request.error)
    ? request.attempt + 1
    : request.attempt;
  const updated = move(requestId, S.AWAITING_APPROVAL, {
    attempt,
    error: null,
    blocked: null,
    changes: []
  });
  supersedeWaiting(requestId);
  openModal(requestId);
  return updated;
}

async function tokenGate(request, user) {
  const { startCheckout } = useStore.getState();
  if (!isProUser(user)) {
    let genToken = 0;
    try {
      genToken = (await getTokenProfile(user.uid))?.genToken ?? 0;
    } catch (error) {
      console.error('Error reading token balance:', error);
    }
    if (genToken < request.tokenCost) {
      startCheckout('image');
      return 'insufficient-tokens';
    }
  }
  // Pro: the monthly refill happens here, as in the Screenshot modal.
  if (!(await canUseImageFeature(user))) {
    startCheckout('image');
    return 'insufficient-tokens';
  }
  return null;
}

/**
 * The user's approval of the request as they saw it. `fingerprint` is what
 * the modal showed: if the agent changed the request since, nothing is sent
 * and the user sees the new version.
 */
const approving = new Set();

export async function approveRenderRequest(requestId, fingerprint, user) {
  // One approval at a time per request: a double click sends nothing twice.
  if (approving.has(requestId)) return requireRequest(requestId);
  approving.add(requestId);
  try {
    return await approve(requestId, fingerprint, user);
  } finally {
    approving.delete(requestId);
  }
}

async function approve(requestId, fingerprint, user) {
  const request = requireRequest(requestId);
  if (request.state !== S.AWAITING_APPROVAL) return request;
  if (fingerprint !== request.fingerprint) {
    throw new Error(
      'The request changed while you were looking at it. Review it again.'
    );
  }
  if (!user?.uid) {
    useStore.getState().setModal('signin');
    return patch(requestId, { blocked: 'signed-out' });
  }
  const blocked = await tokenGate(request, user);
  if (blocked) return patch(requestId, { blocked });
  // Re-check: the gate awaited, and the agent may have changed it meanwhile.
  if (getRequest(requestId).fingerprint !== fingerprint) {
    throw new Error(
      'The request changed while you were looking at it. Review it again.'
    );
  }
  move(requestId, S.SUBMITTING, {
    approvedAt: Date.now(),
    approvedFingerprint: fingerprint,
    changes: [],
    blocked: null
  });
  runSubmission(requestId, user);
  return getRequest(requestId);
}

async function saveSourceCapture(request, user) {
  if (request.sourceCaptureId || !request.galleryDataUrl) {
    return request.sourceCaptureId || null;
  }
  try {
    const { assetId } = await saveScreenshotToGallery(
      request.galleryDataUrl,
      {
        source: 'screenshot',
        model: 'Editor Snapshot',
        width: request.source.width,
        height: request.source.height,
        isPro: isProUser(user),
        shotId: request.shotId,
        cameraState: request.cameraState
      },
      user
    );
    patch(request.requestId, { sourceCaptureId: assetId });
    return assetId;
  } catch (error) {
    // The render does not depend on it; its metadata keeps the pose.
    console.error('Failed to save the render source to the gallery:', error);
    return null;
  }
}

async function runSubmission(requestId, user) {
  let request = getRequest(requestId);
  const sourceCaptureId = await saveSourceCapture(request, user);
  request = getRequest(requestId);
  // Send only what the user approved.
  if (request.fingerprint !== request.approvedFingerprint) {
    move(requestId, S.FAILED, {
      error: {
        code: 'invalid-request',
        message: 'The request changed after it was approved; nothing was sent.',
        action: 'Make a new one with requestRender.'
      },
      finishedAt: Date.now()
    });
    return;
  }
  const serverRequestId = attemptRequestId(requestId, request.attempt);
  const galleryMetadata = {
    sceneId: request.sceneId,
    sceneTitle: request.sceneTitle,
    source: 'ai-render',
    model: request.modelName,
    modelKey: request.modelId,
    prompt: request.prompt,
    renderStyle: 'agent',
    renderMode: '1x',
    cameraState: request.cameraState,
    shotId: request.shotId || null,
    sourceType: request.source.type,
    sourceCaptureId: sourceCaptureId || null,
    renderRequestId: requestId,
    requestedBy: 'agent',
    isPro: user?.isPro || false
  };
  let data;
  try {
    data = await submitImageRender({
      modelId: request.modelId,
      prompt: request.prompt,
      inputImage: request.inputImage,
      resolution: request.tier,
      galleryMetadata,
      sceneId: request.sceneId,
      libraryOrgId: generationLibraryOrgId(
        user,
        useStore.getState().sceneOrgId
      ),
      notify: { email: true },
      requestId: serverRequestId
    });
    if (!data?.success || !data.jobId) {
      throw new Error('The render was not accepted.');
    }
  } catch (error) {
    if (isTokenExhaustedError(error)) {
      useStore.getState().startBuyTokens('image_render');
    } else {
      console.error('AI render request submit failed:', error);
    }
    const renderError = describeRenderError(error);
    move(requestId, S.FAILED, {
      error: renderError,
      finishedAt: Date.now(),
      // A job may exist under this attempt's id; a resend finds it.
      unknownSubmit: renderError.code === 'submit-failed',
      possibleJobId:
        renderError.code === 'submit-failed' ? serverRequestId : null
    });
    return;
  }
  request = getRequest(requestId);
  move(requestId, S.RENDERING, {
    jobId: data.jobId,
    jobIds: [...new Set([...request.jobIds, data.jobId])],
    duplicateSubmit: !!data.duplicate,
    unknownSubmit: false,
    remainingTokens: data.remainingTokens ?? null,
    startedAt: Date.now()
  });
  posthog.capture('ai_render_used', {
    token_type: 'gen',
    model: request.modelId,
    render_style: 'agent',
    render_mode: '1x',
    output_resolution: request.resolution,
    is_pro_user: user?.isPro || false,
    scene_id: request.sceneId,
    requested_by: 'agent'
  });
  try {
    const poll = pollGenerationJob(data.jobId, {
      resultField: 'image_url',
      maxMs: POLL_MAX_MS
    });
    finishRender(requestId, await poll.promise);
  } catch (error) {
    if (error?.timedOut) {
      // Still running server-side: it stays `rendering`, and the server
      // saves it to the gallery. getRenderStatus asks the server from now
      // on, and the user is emailed if this tab is gone by then.
      patch(requestId, { longRunning: true, pollStoppedAt: Date.now() });
      forceJobNotifyEmail(data.jobId);
      return;
    }
    console.error('AI render request failed:', error);
    move(requestId, S.FAILED, {
      error: describeRenderError(error),
      finishedAt: Date.now()
    });
  }
}

function finishRender(requestId, job) {
  const request = getRequest(requestId);
  move(requestId, S.SUCCEEDED, {
    imageUrl: job.image_url,
    assetId: job.assetId || null,
    assetOwner: job.assetOwner || null,
    longRunning: false,
    finishedAt: Date.now()
  });
  window.dispatchEvent(new Event('assets:refresh'));
  STREET.notify.successMessage(
    `AI render saved to your gallery (${request.modelName}).`
  );
}

/** One server read of a job (getGenerationJobStatus). */
export async function readJobStatus(jobId) {
  const getGenerationJobStatus = httpsCallable(
    functions,
    'getGenerationJobStatus'
  );
  const { data } = await getGenerationJobStatus({ jobId });
  return data || {};
}

/**
 * For a render the tab stopped following: ask the server once and move the
 * request on if the job has finished.
 */
export async function refreshLongRunning(requestId) {
  const request = requireRequest(requestId);
  if (request.state !== S.RENDERING || !request.longRunning) return request;
  let job;
  try {
    job = await readJobStatus(request.jobId);
  } catch (error) {
    console.warn('Render job status read failed (will retry):', error);
    return getRequest(requestId);
  }
  const current = getRequest(requestId);
  if (current.state !== S.RENDERING) return current;
  if (job.status === 'succeeded' && job.image_url) {
    finishRender(requestId, job);
  } else if (job.status === 'failed' || job.status === 'canceled') {
    move(requestId, S.FAILED, {
      error: describeRenderError(
        Object.assign(new Error(job.error || 'Generation failed.'), {
          jobStatus: job.status
        })
      ),
      longRunning: false,
      finishedAt: Date.now()
    });
  }
  return getRequest(requestId);
}

/**
 * getRenderStatus's wait: until the request changes or `waitMs` passes. A
 * render the tab stopped following is checked with the server every few
 * seconds meanwhile.
 */
export async function awaitRenderStatus(requestId, waitMs = 0) {
  const start = Date.now();
  const since = requireRequest(requestId).revision;
  for (;;) {
    let request = await refreshLongRunning(requestId);
    if (request.revision !== since) return request;
    const left = waitMs - (Date.now() - start);
    if (left <= 0) return request;
    const slice = request.longRunning
      ? Math.min(left, LONG_RUNNING_CHECK_MS)
      : left;
    request = await waitForRenderRequest(requestId, {
      waitMs: slice,
      sinceRevision: since
    });
    if (request.revision !== since) return request;
  }
}

/* ---------------- images for the agent ---------------- */

const agentImages = new Map(); // requestId → Promise<{ source, render }>

async function toAgentJpeg(src) {
  let url = src;
  let objectUrl = null;
  if (!src.startsWith('data:')) {
    const response = await fetch(src);
    if (!response.ok) {
      throw new Error(
        `The render could not be downloaded (${response.status}).`
      );
    }
    objectUrl = URL.createObjectURL(await response.blob());
    url = objectUrl;
  }
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('The image could not be read.'));
      image.src = url;
    });
    const scale = Math.min(1, AGENT_IMAGE_MAX_WIDTH / img.naturalWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', AGENT_IMAGE_QUALITY);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

/**
 * The source the model got and the finished render, each at most 1280 px
 * wide, so the agent can compare them. Encoded once per request.
 */
export function renderImagesForAgent(requestId) {
  const request = requireRequest(requestId);
  if (request.state !== S.SUCCEEDED || !request.imageUrl) {
    return Promise.resolve(null);
  }
  if (!agentImages.has(requestId)) {
    const images = Promise.all([
      toAgentJpeg(request.inputImage),
      toAgentJpeg(request.imageUrl)
    ]).then(([source, render]) => ({ source, render }));
    // A failed download is tried again on the next call.
    images.catch(() => agentImages.delete(requestId));
    agentImages.set(requestId, images);
  }
  return agentImages.get(requestId);
}

/** The finished render of a job, by its URL (after a reload). */
export const renderImageForAgent = (imageUrl) => toAgentJpeg(imageUrl);

/* ---------------- reading ---------------- */

/**
 * Tokens this request has cost the user: 0 before submission and after a
 * refused submit or a refunded provider failure, the price once a job runs,
 * null when a submit's outcome is unknown (the server charges it at most once).
 */
function tokensSpent(request) {
  switch (request.state) {
    case S.AWAITING_APPROVAL:
    case S.CANCELLED:
      // After a submit whose outcome is unknown, its job may exist (the
      // server would have charged it once).
      return request.unknownSubmit ? null : 0;
    case S.SUBMITTING:
      return null;
    case S.RENDERING:
    case S.SUCCEEDED:
      return request.tokenCost;
    default:
      return request.error?.code === 'submit-failed' ||
        request.error?.code === 'still-rendering'
        ? null
        : 0;
  }
}

/** A request as the agent sees it: everything but the image bytes. */
export function describeRenderRequest(request) {
  if (!request) return null;
  const nextStep = {
    [S.AWAITING_APPROVAL]: request.blocked
      ? `Blocked: ${request.blocked}. The editor shows the user what to do; wait with getRenderStatus.`
      : 'The user is reviewing it in the editor. Wait with getRenderStatus { requestId, waitMs }. Nothing is spent until they approve.',
    [S.SUBMITTING]: 'Approved; submitting. Wait with getRenderStatus.',
    [S.RENDERING]: request.longRunning
      ? 'Still rendering server-side, longer than usual. It is saved to the gallery when done (the user is emailed if the tab is closed). Keep checking with getRenderStatus { requestId, waitMs }: each call asks the server.'
      : 'Rendering. Wait with getRenderStatus.',
    [S.SUCCEEDED]:
      'Done: the render is in the gallery (assetId). Compare it with the source image and the prompt before reporting back.',
    [S.FAILED]: request.error?.action,
    [S.CANCELLED]: 'Cancelled before submission: nothing was spent.'
  }[request.state];
  return {
    requestId: request.requestId,
    state: request.state,
    revision: request.revision,
    model: { modelId: request.modelId, name: request.modelName },
    resolution: request.resolution,
    tokenCost: request.tokenCost,
    prompt: request.prompt,
    source: request.source,
    sourceCaptureId: request.sourceCaptureId || null,
    cameraState: request.cameraState,
    shotId: request.shotId || null,
    inputImage: request.inputSize,
    attempt: request.attempt,
    ...(request.changes.length && { changedSinceShown: request.changes }),
    ...(request.blocked && { blocked: request.blocked }),
    ...(request.cancelReason && { cancelReason: request.cancelReason }),
    tokensSpent: tokensSpent(request),
    jobId: request.jobId,
    ...(request.possibleJobId && { possibleJobId: request.possibleJobId }),
    ...(request.jobIds.length > 1 && { jobIds: request.jobIds }),
    ...(request.duplicateSubmit && { duplicateSubmit: true }),
    ...(request.longRunning && { longRunning: true }),
    assetId: request.assetId || null,
    imageUrl: request.imageUrl || null,
    error: request.error,
    ...(request.warnings.length && { warnings: request.warnings }),
    nextStep
  };
}

export const readRenderRequest = (requestId) =>
  describeRenderRequest(requireRequest(requestId));

/**
 * Wait until the request changes (another revision than `sinceRevision`,
 * default the current one) or `waitMs` passes; returns it either way.
 */
export function waitForRenderRequest(
  requestId,
  { waitMs = 0, sinceRevision } = {}
) {
  const request = requireRequest(requestId);
  const since = sinceRevision ?? request.revision;
  if (request.revision !== since || waitMs <= 0) {
    return Promise.resolve(request);
  }
  return new Promise((resolve) => {
    let timer = null;
    const unsubscribe = useRenderRequests.subscribe((state) => {
      const current = state.requests[requestId];
      if (current && current.revision !== since) {
        clearTimeout(timer);
        unsubscribe();
        resolve(current);
      }
    });
    timer = setTimeout(() => {
      unsubscribe();
      resolve(getRequest(requestId));
    }, waitMs);
  });
}

/** For tests: forget every request. */
export function resetRenderRequests() {
  agentImages.clear();
  useRenderRequests.setState({ requests: {}, activeRequestId: null });
}
