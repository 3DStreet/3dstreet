/* global STREET */
/**
 * Agent render requests (#2231): an agent asks for an AI render of a source
 * image; the user sees exactly what will be sent (image, model, resolution,
 * prompt, token cost) in the editor and approves or cancels it. Nothing is
 * spent before that approval, and an approval covers that request only: a
 * change to a material field asks again.
 *
 * A batch (#2267) is a set of ordinary requests, one per shot, reviewed and
 * approved together; the agent makes one with requestRenderBatch and the user
 * from the Story tab. Approval closes the review: from then on
 * AIRenderProgress shows the renders, and each one succeeds or fails alone.
 *
 * Submitting goes through the Screenshot modal's own path
 * (submitImageRender.js) with a request id per attempt, so a retried submit
 * is never charged twice. The render is finished and saved to the gallery
 * server-side; this module only follows it. Requests live in this tab; a job
 * outlives it and stays queryable by its id.
 *
 * Rules: src/tested/render-request-model.js. UI: AIRenderRequestModal,
 * AIRenderBatchModal, AIRenderProgress.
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
  composePrompt,
  withStyle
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
import { formatSharedMessage } from '@shared/i18n/sharedMessages';
import { aiModelRefusalMessage } from '@shared/api/aiModelRefusal.js';
import {
  allowedAiModelsOf,
  allowedImageModels,
  pickAllowedModel
} from '@shared/utils/aiModelPolicy.js';
import {
  MAX_BATCH_RENDERS,
  TURNED_OFF_BY_TEAM,
  RENDER_STATES,
  attemptRequestId,
  batchSignature,
  canTransition,
  changedMaterialFields,
  describeRenderError,
  describeRenderModels,
  isInProgress,
  isRetryable,
  lowResolutionWarning,
  materialFields,
  materialFingerprint,
  resolveRenderSpec,
  retryIsNewAttempt,
  summarizeBatch
} from '@/tested/render-request-model.js';
import {
  captureScreenshotAsJpeg,
  saveScreenshotToGallery
} from '../../api/snapshot';
import { getCurrentCameraState } from '../cameraUtils';
import {
  activateShot,
  getShot,
  holdView,
  isViewOnShot,
  shotIdOfCurrentView
} from '../shots/shotActions.js';
import { waitForMapReady } from '../geo/mapReadiness.js';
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
// Batch sources are attached together, so they are smaller.
const AGENT_THUMBNAIL_MAX_WIDTH = 640;
const MAX_PROMPT_LENGTH = 4000;
// How long a shot's map tiles may load before it is captured anyway.
const MAP_READY_TIMEOUT_MS = 10000;
// Each submit uploads its source image: a few at a time.
const MAX_PARALLEL_SUBMITS = 3;

export const useRenderRequests = create(() => ({
  requests: {},
  // batchId → { batchId, requestIds, requestedBy, createdAt, approvals }
  batches: {},
  // What the modal shows: one request, or a batch's waiting requests.
  activeRequestId: null,
  activeBatchId: null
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

function requireBatch(batchId) {
  const batch = useRenderRequests.getState().batches[batchId];
  if (!batch) {
    throw new Error(
      `No render batch ${batchId} in this tab (batches do not survive a reload). For a submitted render, call getRenderStatus with its jobId.`
    );
  }
  return batch;
}

export const batchRequests = ({ requests, batches }, batchId) =>
  (batches[batchId]?.requestIds || []).map((id) => requests[id]);

const membersOf = (batchId) =>
  batchRequests(useRenderRequests.getState(), requireBatch(batchId).batchId);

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

/** The registry's models that the user's teams allow (#2370). */
const renderModelsFor = (user) => allowedImageModels(allowedAiModelsOf(user));

/** The default model, or another when the user's teams don't allow it; null
 * when they allow none. */
export const defaultRenderModelId = (user) =>
  pickAllowedModel(
    allowedAiModelsOf(user),
    Object.keys(REPLICATE_MODELS),
    DEFAULT_REPLICATE_MODEL_ID
  );

/** The models an agent may choose, from the shared picker registry. */
export const listRenderModels = (user) => {
  const defaultModelId = defaultRenderModelId(user);
  return {
    defaultModelId,
    models: describeRenderModels(
      renderModelsFor(user),
      defaultModelId,
      MODEL_GROUPS
    ),
    ...(!defaultModelId && { turnedOff: TURNED_OFF_BY_TEAM })
  };
};

/**
 * Show a request: its batch's review while it waits for approval in one, else
 * the request alone.
 */
export function openRenderRequest(requestId) {
  const { batchId, state } = requireRequest(requestId);
  const inReview = batchId && state === S.AWAITING_APPROVAL;
  useRenderRequests.setState({
    activeRequestId: inReview ? null : requestId,
    activeBatchId: inReview ? batchId : null
  });
  if (useStore.getState().modal !== RENDER_MODAL) {
    useStore.getState().setModal(RENDER_MODAL);
  }
}

function closeModal() {
  if (useStore.getState().modal === RENDER_MODAL) {
    useStore.getState().setModal(null);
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

// Captures move and read the one viewport camera: one at a time.
let lastCapture = Promise.resolve();
function withViewport(run) {
  const result = lastCapture.then(run);
  lastCapture = result.catch(() => {});
  return result;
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
    // The glide ends before the map tiles of the new view have loaded.
    const map = await waitForMapReady({ timeoutMs: MAP_READY_TIMEOUT_MS });
    if (!isViewOnShot(shot)) {
      throw new Error(
        `The camera left the shot “${shot.name}” before it was captured. Nothing was captured.`
      );
    }
    return {
      type,
      shotName: shot.name,
      ...(map.timedOut && {
        warning: 'The map was still loading when this image was captured.'
      }),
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

/** Cancel what waits for approval, except the requests `keep` picks. */
function supersedeWaiting(keep) {
  const superseded = [];
  for (const request of Object.values(useRenderRequests.getState().requests)) {
    if (!keep(request) && request.state === S.AWAITING_APPROVAL) {
      move(request.requestId, S.CANCELLED, { cancelReason: 'superseded' });
      superseded.push(request.requestId);
    }
  }
  return superseded;
}

function requireUser(user, toolName) {
  if (user?.uid) return;
  useStore.getState().setModal('signin');
  throw new Error(
    `Not signed in. The sign-in modal is now open in the 3DStreet tab: ask the user to sign in, then call ${toolName} again.`
  );
}

/** A request waiting for approval; not in the store yet. */
async function buildRequest(
  acquired,
  { spec, prompt, requestedBy = 'agent', batchId = null }
) {
  const inputImage = await prepareRenderInput(
    acquired.original,
    REPLICATE_MODELS[spec.modelId]
  );
  const requestId = `render_${crypto.randomUUID()}`;
  const request = {
    requestId,
    batchId,
    requestedBy,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    revision: 0,
    state: S.AWAITING_APPROVAL,
    ...spec,
    prompt,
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
    inputSize: await imageSize(inputImage),
    cameraState: acquired.cameraState,
    shotId: acquired.shotId,
    sourceCaptureId: acquired.sourceCaptureId,
    sceneId: STREET.utils.getCurrentSceneId() || null,
    sceneTitle: useStore.getState().sceneTitle || 'Untitled',
    warnings: [
      lowResolutionWarning(acquired.width, acquired.height),
      acquired.warning
    ].filter(Boolean),
    changes: [],
    attempt: 1,
    jobId: null,
    jobIds: [],
    error: null,
    blocked: null
  };
  request.fingerprint = materialFingerprint(request);
  // What the agent asked for, to tell it what the user edited.
  if (requestedBy === 'agent') request.proposed = materialFields(request);
  return request;
}

/**
 * Make a request and show it to the user for approval. Spends nothing.
 * @returns the request (see describeRenderRequest)
 */
export async function createRenderRequest(
  { source, model, resolution, prompt },
  user
) {
  requireUser(user, 'requestRender');
  const spec = resolveRenderSpec(renderModelsFor(user), { model, resolution });
  const text = cleanPrompt(prompt);
  const acquired = await withViewport(() => acquireSource(source, user));
  const request = await buildRequest(acquired, { spec, prompt: text });
  const { requestId } = request;
  useRenderRequests.setState((state) => ({
    requests: { ...state.requests, [requestId]: request }
  }));
  const superseded = supersedeWaiting((r) => r.requestId === requestId);
  openRenderRequest(requestId);
  posthog.capture('ai_render_requested', {
    source: 'agent',
    source_type: acquired.type,
    model: spec.modelId,
    output_resolution: spec.resolution
  });
  return { request: getRequest(requestId), superseded };
}

/** Capture each shot once, then put the user's view back. */
async function captureShots(shotIds, user) {
  const restoreView = holdView();
  const captures = new Map();
  for (const shotId of new Set(shotIds)) {
    // On a failure the view stays: the user may have taken the camera.
    captures.set(shotId, await acquireSource({ type: 'shot', shotId }, user));
  }
  restoreView();
  return captures;
}

/**
 * Make one request per entry of `renders` and show them to the user in one
 * review (#2267). Spends nothing. All or nothing: a bad entry, or a shot that
 * cannot be captured, makes no batch. The images are captured now, so later
 * scene edits do not change what is approved.
 * @param {{ model, resolution?, renders: Array<{ shotId, prompt? }> }} args
 * @param {'agent'|'user'} [requestedBy]
 */
export async function createRenderBatch(
  { model, resolution, renders },
  user,
  requestedBy = 'agent'
) {
  requireUser(user, 'requestRenderBatch');
  const spec = resolveRenderSpec(renderModelsFor(user), { model, resolution });
  if (!Array.isArray(renders) || !renders.length) {
    throw new Error('renders needs at least one { shotId, prompt }.');
  }
  if (renders.length > MAX_BATCH_RENDERS) {
    throw new Error(
      `A batch takes up to ${MAX_BATCH_RENDERS} renders, not ${renders.length}.`
    );
  }
  const entries = renders.map((entry, index) => {
    try {
      if (!entry?.shotId || !getShot(entry.shotId)) {
        throw new Error(`No shot ${entry?.shotId}. listShots gives the ids.`);
      }
      return { shotId: entry.shotId, prompt: cleanPrompt(entry.prompt) };
    } catch (error) {
      throw new Error(`renders[${index}]: ${error.message}`);
    }
  });
  const captures = await withViewport(() =>
    captureShots(
      entries.map((entry) => entry.shotId),
      user
    )
  );
  const batchId = `batch_${crypto.randomUUID()}`;
  const requests = [];
  for (const { shotId, prompt } of entries) {
    requests.push(
      await buildRequest(captures.get(shotId), {
        spec,
        prompt,
        requestedBy,
        batchId
      })
    );
  }
  useRenderRequests.setState((state) => ({
    requests: {
      ...state.requests,
      ...Object.fromEntries(requests.map((r) => [r.requestId, r]))
    },
    batches: {
      ...state.batches,
      [batchId]: {
        batchId,
        requestIds: requests.map((r) => r.requestId),
        requestedBy,
        createdAt: Date.now(),
        approvals: 0
      }
    }
  }));
  reportedSignatures.set(batchId, batchSignature(requests));
  const superseded = supersedeWaiting((r) => r.batchId === batchId);
  openRenderRequest(requests[0].requestId);
  posthog.capture('ai_render_batch_requested', {
    source: requestedBy,
    renders: requests.length,
    model: spec.modelId,
    output_resolution: spec.resolution
  });
  return { batchId, superseded };
}

/**
 * Change a request the user has not approved yet. Any change to the model,
 * resolution or prompt is shown to the user, who approves again.
 */
export async function updateRenderRequest(
  requestId,
  { model, resolution, prompt },
  { byUser = false, user = null } = {}
) {
  const request = requireRequest(requestId);
  if (request.state !== S.AWAITING_APPROVAL) {
    throw new Error(
      `Render request ${requestId} is ${request.state}: only a request waiting for approval can change. Make a new one with requestRender.`
    );
  }
  const spec = resolveRenderSpec(renderModelsFor(user), {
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
    // Only the agent's changes are pointed out to the user.
    ...(!byUser && {
      changes: [...new Set([...request.changes, ...changed])],
      proposed: request.proposed && {
        ...request.proposed,
        ...Object.fromEntries(
          changed.map((field) => [field, { ...request, ...next }[field]])
        )
      }
    }),
    blocked: null
  });
  if (!byUser) openRenderRequest(requestId);
  return updated;
}

/* The user's own edits in a review. The agent reads them as `editedByUser`. */

const stillWaiting = (requestIds) =>
  requestIds.map(requireRequest).filter((r) => r.state === S.AWAITING_APPROVAL);

/** Another model or tier for the requests in review. */
export async function setReviewModel(requestIds, { model, resolution }) {
  for (const { requestId } of stillWaiting(requestIds)) {
    await updateRenderRequest(
      requestId,
      { model, resolution },
      { byUser: true }
    );
  }
}

/** One render style for the requests in review; the rest of each prompt stays. */
export function setReviewStyle(requestIds, styleId) {
  for (const { requestId, prompt } of stillWaiting(requestIds)) {
    patch(requestId, { prompt: withStyle(prompt, styleId) });
  }
}

/** Checked when they approve, so it can be empty while they type. */
export function setReviewPrompt(requestIds, prompt) {
  for (const { requestId } of stillWaiting(requestIds)) {
    patch(requestId, { prompt });
  }
}

/** What the user changed from what the agent asked for. */
const editedByUser = (request) =>
  request.proposed ? changedMaterialFields(request.proposed, request) : [];

/** Cancel before it is sent: nothing is spent. */
export function cancelRenderRequest(requestId, reason = 'cancelled') {
  const request = requireRequest(requestId);
  if (request.state === S.CANCELLED) return request;
  if (!canTransition(request.state, S.CANCELLED)) {
    throw new Error(
      request.state === S.SUCCEEDED || request.state === S.FAILED
        ? `Render request ${requestId} already ${request.state}.`
        : `Render request ${requestId} was approved and submitted; it finishes server-side and is saved to the gallery. It cannot be cancelled.`
    );
  }
  const wasApproved = request.state === S.QUEUED;
  const cancelled = move(requestId, S.CANCELLED, { cancelReason: reason });
  if (wasApproved) announceWhenDone(cancelled);
  return cancelled;
}

/** Cancel what a batch has not sent yet; what was sent goes on. */
export function cancelRenderBatch(batchId, reason = 'cancelled') {
  for (const { requestId, state } of membersOf(batchId)) {
    if (state === S.AWAITING_APPROVAL || state === S.QUEUED) {
      cancelRenderRequest(requestId, reason);
    }
  }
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
  // Retries in one batch are reviewed together.
  supersedeWaiting(
    (r) =>
      r.requestId === requestId || (r.batchId && r.batchId === request.batchId)
  );
  openRenderRequest(requestId);
  return updated;
}

/** Put every failed render of a batch back to the user in one review. */
export function retryRenderBatch(batchId) {
  const failed = membersOf(batchId).filter(isRetryable);
  if (!failed.length) {
    throw new Error(`Render batch ${batchId} has no failed render to retry.`);
  }
  failed.forEach(({ requestId }) => retryRenderRequest(requestId));
}

/** `tokenCost`: the whole approval's, so a batch is checked as one. */
async function tokenGate(tokenCost, user) {
  const { startCheckout } = useStore.getState();
  if (!isProUser(user)) {
    let genToken = 0;
    try {
      genToken = (await getTokenProfile(user.uid))?.genToken ?? 0;
    } catch (error) {
      console.error('Error reading token balance:', error);
    }
    if (genToken < tokenCost) {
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
export async function approveRenderRequest(requestId, fingerprint, user) {
  await approveTogether([{ requestId, fingerprint }], user);
  return requireRequest(requestId);
}

/**
 * The user's one approval of the renders they left selected in a batch's
 * review; the others are cancelled. `selected` holds each one's fingerprint
 * as shown.
 */
export async function approveRenderBatch(batchId, selected, user) {
  const kept = new Set(selected.map(({ requestId }) => requestId));
  if (!(await approveTogether(selected, user))) return;
  for (const { requestId, state } of membersOf(batchId)) {
    if (state === S.AWAITING_APPROVAL && !kept.has(requestId)) {
      cancelRenderRequest(requestId, 'deselected by the user');
    }
  }
}

const approving = new Set();

/**
 * Approve all of `items` ({ requestId, fingerprint }) or none. Returns
 * whether they were sent.
 */
async function approveTogether(items, user) {
  // One approval at a time per request: a double click sends nothing twice.
  if (!items.length || items.some((item) => approving.has(item.requestId))) {
    return false;
  }
  items.forEach((item) => approving.add(item.requestId));
  try {
    return await approve(items, user);
  } finally {
    items.forEach((item) => approving.delete(item.requestId));
  }
}

const checkUnchanged = (items) => {
  for (const { requestId, fingerprint } of items) {
    const { state, fingerprint: current } = requireRequest(requestId);
    if (state !== S.AWAITING_APPROVAL || current !== fingerprint) {
      throw new Error(
        'The request changed while you were looking at it. Review it again.'
      );
    }
  }
};

async function approve(items, user) {
  const ids = items.map((item) => item.requestId);
  if (ids.every((id) => requireRequest(id).state !== S.AWAITING_APPROVAL)) {
    return false;
  }
  checkUnchanged(items);
  // A prompt the user edited in the review.
  ids.forEach((id) => cleanPrompt(getRequest(id).prompt));
  const block = (blocked) => {
    ids.forEach((id) => patch(id, { blocked }));
    return false;
  };
  if (!user?.uid) {
    useStore.getState().setModal('signin');
    return block('signed-out');
  }
  const tokenCost = ids.reduce((sum, id) => sum + getRequest(id).tokenCost, 0);
  const blocked = await tokenGate(tokenCost, user);
  if (blocked) return block(blocked);
  // Re-check: the gate awaited, and the agent may have changed it meanwhile.
  checkUnchanged(items);
  const approvalId = nextApprovalId(getRequest(ids[0]));
  for (const { requestId, fingerprint } of items) {
    move(requestId, S.QUEUED, {
      approvedAt: Date.now(),
      approvedFingerprint: fingerprint,
      approvalId,
      approvalTotal: ids.length,
      dismissed: false,
      changes: [],
      blocked: null
    });
    submitQueue.push({ requestId, user });
  }
  pumpSubmits();
  // The progress tray takes over.
  closeModal();
  return true;
}

/** Names the renders approved together: one toast and one email for them. */
function nextApprovalId({ requestId, batchId, attempt }) {
  if (!batchId) return attemptRequestId(requestId, attempt);
  const batch = requireBatch(batchId);
  const approvals = batch.approvals + 1;
  useRenderRequests.setState((state) => ({
    batches: { ...state.batches, [batchId]: { ...batch, approvals } }
  }));
  return `${batchId}_${approvals}`;
}

let submitQueue = [];
let submitting = 0;

function pumpSubmits() {
  while (submitting < MAX_PARALLEL_SUBMITS && submitQueue.length) {
    const { requestId, user } = submitQueue.shift();
    // Cancelled while it was queued.
    if (getRequest(requestId)?.state !== S.QUEUED) continue;
    submitting += 1;
    move(requestId, S.SUBMITTING);
    submitApproved(requestId, user)
      .catch((error) => {
        // One render's trouble never stops the others.
        console.error('AI render submit failed unexpectedly:', error);
        if (canTransition(getRequest(requestId)?.state, S.FAILED)) {
          failRender(requestId, describeRenderError(error));
        }
      })
      .finally(() => {
        submitting -= 1;
        pumpSubmits();
      });
  }
}

function failRender(requestId, error, changes = {}) {
  announceWhenDone(
    move(requestId, S.FAILED, { ...changes, error, finishedAt: Date.now() })
  );
}

/** One toast when the last of the renders approved together has ended. */
function announceWhenDone(request) {
  const together = Object.values(useRenderRequests.getState().requests).filter(
    (r) => r.approvalId === request.approvalId
  );
  if (together.some((r) => isInProgress(r.state))) return;
  const succeeded = together.filter((r) => r.state === S.SUCCEEDED).length;
  const failed = together.filter((r) => r.state === S.FAILED);
  if (together.length === 1) {
    if (succeeded) {
      STREET.notify.successMessage(
        `AI render saved to your gallery (${request.modelName}).`
      );
    } else if (failed.length) {
      STREET.notify.errorMessage(
        formatSharedMessage('aiRenderFailed', { reason: request.error.message })
      );
    }
  } else if (failed.length) {
    STREET.notify.errorMessage(
      formatSharedMessage('aiRendersPartlyFailed', {
        succeeded,
        failed: failed.length
      })
    );
  } else if (succeeded) {
    STREET.notify.successMessage(
      formatSharedMessage('aiRendersSaved', { count: succeeded })
    );
  }
}

/** Take finished renders out of the progress tray. */
export function dismissFinishedRenders() {
  useRenderRequests.setState((state) => ({
    requests: Object.fromEntries(
      Object.entries(state.requests).map(([id, request]) => [
        id,
        isInProgress(request.state) ? request : { ...request, dismissed: true }
      ])
    )
  }));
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

/** Send an approved request; resolves once it renders or has failed. */
async function submitApproved(requestId, user) {
  let request = getRequest(requestId);
  const sourceCaptureId = await saveSourceCapture(request, user);
  request = getRequest(requestId);
  // Send only what the user approved.
  if (request.fingerprint !== request.approvedFingerprint) {
    failRender(requestId, {
      code: 'invalid-request',
      message: 'The request changed after it was approved; nothing was sent.',
      action: 'Make a new one with requestRender.'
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
    renderStyle: request.requestedBy,
    renderMode: '1x',
    cameraState: request.cameraState,
    shotId: request.shotId || null,
    sourceType: request.source.type,
    sourceCaptureId: sourceCaptureId || null,
    renderRequestId: requestId,
    ...(request.batchId && { renderBatchId: request.batchId }),
    requestedBy: request.requestedBy,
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
      notify: {
        email: true,
        ...(request.approvalTotal > 1 && {
          batchId: request.approvalId,
          batchTotal: request.approvalTotal
        })
      },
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
    renderError.message = aiModelRefusalMessage(error) || renderError.message;
    failRender(requestId, renderError, {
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
    render_style: request.requestedBy,
    render_mode: '1x',
    output_resolution: request.resolution,
    is_pro_user: user?.isPro || false,
    scene_id: request.sceneId,
    requested_by: request.requestedBy,
    ...(request.batchId && { batch_size: request.approvalTotal })
  });
  followRender(requestId, data.jobId);
}

async function followRender(requestId, jobId) {
  try {
    const poll = pollGenerationJob(jobId, {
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
      forceJobNotifyEmail(jobId);
      return;
    }
    console.error('AI render request failed:', error);
    failRender(requestId, describeRenderError(error));
  }
}

function finishRender(requestId, job) {
  const request = move(requestId, S.SUCCEEDED, {
    imageUrl: job.image_url,
    assetId: job.assetId || null,
    assetOwner: job.assetOwner || null,
    longRunning: false,
    finishedAt: Date.now(),
    // Only a request in review or a submit reads these: free the memory.
    original: null,
    galleryDataUrl: null
  });
  // The Story tab lists it under its shot (shotId in its metadata).
  window.dispatchEvent(new Event('assets:refresh'));
  announceWhenDone(request);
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
    failRender(
      requestId,
      describeRenderError(
        Object.assign(new Error(job.error || 'Generation failed.'), {
          jobStatus: job.status
        })
      ),
      { longRunning: false }
    );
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
    // Finished: nothing will change without the agent or the user.
    if (request.state !== S.AWAITING_APPROVAL && !isInProgress(request.state)) {
      return request;
    }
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

// batchId → the batchSignature getRenderBatchStatus last returned.
const reportedSignatures = new Map();

/**
 * getRenderBatchStatus's wait: until there is news since the last call (the
 * user decided, or a render ended), nothing is left to wait for, or `waitMs`
 * passes.
 */
export async function awaitRenderBatch(batchId, waitMs = 0) {
  const start = Date.now();
  for (;;) {
    await Promise.all(
      membersOf(batchId)
        .filter((r) => r.longRunning)
        .map((r) => refreshLongRunning(r.requestId))
    );
    const requests = membersOf(batchId);
    const signature = batchSignature(requests);
    const left = waitMs - (Date.now() - start);
    const isOpen = requests.some(
      (r) => r.state === S.AWAITING_APPROVAL || isInProgress(r.state)
    );
    if (!isOpen || left <= 0 || signature !== reportedSignatures.get(batchId)) {
      reportedSignatures.set(batchId, signature);
      return requests;
    }
    await untilStore(
      (state) => batchSignature(batchRequests(state, batchId)) !== signature,
      requests.some((r) => r.longRunning)
        ? Math.min(left, LONG_RUNNING_CHECK_MS)
        : left
    );
  }
}

/* ---------------- images for the agent ---------------- */

const agentImages = new Map(); // requestId → Promise<{ source, render }>

async function toAgentJpeg(src, maxWidth = AGENT_IMAGE_MAX_WIDTH) {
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
    const scale = Math.min(1, maxWidth / img.naturalWidth);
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

/** The images a batch would send, small, in its order. */
export const batchSourcesForAgent = (batchId) =>
  Promise.all(
    membersOf(batchId).map(async (request) => ({
      label: `${request.requestId}: source of shot “${request.source.shotName}”`,
      imageData: await toAgentJpeg(
        request.inputImage,
        AGENT_THUMBNAIL_MAX_WIDTH
      )
    }))
  );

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
    case S.QUEUED:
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
    [S.QUEUED]:
      'Approved; waiting for its turn to be sent. Wait with getRenderStatus.',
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
    ...(request.batchId && { batchId: request.batchId }),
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
    ...(editedByUser(request).length && {
      editedByUser: editedByUser(request)
    }),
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

/** A batch as the agent sees it: its state, totals and one line per render. */
export function describeRenderBatch(batchId) {
  const requests = membersOf(batchId);
  const { state, counts } = summarizeBatch(requests);
  const spent = requests.map(tokensSpent);
  return {
    batchId,
    state,
    counts,
    totalTokenCost: requests.reduce((sum, r) => sum + r.tokenCost, 0),
    // null while a submit's outcome is unknown.
    tokensSpent: spent.includes(null)
      ? null
      : spent.reduce((sum, tokens) => sum + tokens, 0),
    renders: requests.map((r) => ({
      requestId: r.requestId,
      shotId: r.shotId,
      shotName: r.source.shotName,
      state: r.state,
      modelId: r.modelId,
      resolution: r.resolution,
      tokenCost: r.tokenCost,
      ...(editedByUser(r).length && {
        editedByUser: editedByUser(r),
        prompt: r.prompt
      }),
      ...(r.blocked && { blocked: r.blocked }),
      ...(r.cancelReason && { cancelReason: r.cancelReason }),
      ...(r.longRunning && { longRunning: true }),
      ...(r.jobId && { jobId: r.jobId }),
      ...(r.assetId && { assetId: r.assetId }),
      ...(r.imageUrl && { imageUrl: r.imageUrl }),
      ...(r.error && { error: r.error }),
      ...(r.warnings.length && { warnings: r.warnings })
    })),
    nextStep:
      state === S.AWAITING_APPROVAL
        ? 'The user is reviewing it in the editor. Wait with getRenderBatchStatus { batchId, waitMs }. Nothing is spent until they approve.'
        : state === 'generating'
          ? 'Look at each succeeded render with getRenderStatus { requestId }; the others keep going. Wait for the next one with getRenderBatchStatus { batchId, waitMs }.'
          : state === S.CANCELLED
            ? 'Cancelled before submission: nothing was spent.'
            : 'Nothing is left to wait for. Look at each succeeded render with getRenderStatus { requestId } and compare it with its source and prompt.' +
              (counts[S.FAILED]
                ? ' retryRender { batchId } asks the user to approve the failed ones again.'
                : '')
  };
}

/** Resolves when `test(state)` holds, or after `ms`. */
function untilStore(test, ms) {
  return new Promise((resolve) => {
    let timer = null;
    const done = () => {
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const unsubscribe = useRenderRequests.subscribe(
      (state) => test(state) && done()
    );
    timer = setTimeout(done, ms);
  });
}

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
  return untilStore(
    ({ requests }) =>
      requests[requestId] && requests[requestId].revision !== since,
    waitMs
  ).then(() => getRequest(requestId));
}

/** For tests: forget every request. */
export function resetRenderRequests() {
  agentImages.clear();
  reportedSignatures.clear();
  submitQueue = [];
  useRenderRequests.setState({
    requests: {},
    batches: {},
    activeRequestId: null,
    activeBatchId: null
  });
}
