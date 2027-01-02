/**
 * Agent render requests (#2231): the pure rules. A request names a source
 * image, a model, an output tier and a prompt; the user approves exactly that
 * in the editor before any token is spent. Nothing here touches the DOM,
 * Firebase or the store (lib/aiRender/renderRequests.js does).
 *
 * The model table is always passed in: it is the shared picker registry
 * (src/shared/constants/replicateModels.js), never a second catalog.
 */

/** Below this long edge the model invents detail the source lacks (#1887). */
export const LOW_RES_SOURCE_LONG_EDGE = 2048;

export const RENDER_STATES = Object.freeze({
  AWAITING_APPROVAL: 'awaiting-approval',
  // Approved, waiting for its turn to be sent: nothing charged yet.
  QUEUED: 'queued',
  SUBMITTING: 'submitting',
  RENDERING: 'rendering',
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  CANCELLED: 'cancelled'
});

const S = RENDER_STATES;

// state → states it may move to. A request is charged only on
// QUEUED → SUBMITTING, and only the user's approval makes it QUEUED.
const TRANSITIONS = {
  [S.AWAITING_APPROVAL]: [S.QUEUED, S.CANCELLED, S.FAILED],
  [S.QUEUED]: [S.SUBMITTING, S.CANCELLED, S.FAILED],
  [S.SUBMITTING]: [S.RENDERING, S.FAILED],
  [S.RENDERING]: [S.SUCCEEDED, S.FAILED],
  // A new attempt is a new charge, so it goes back to the user.
  [S.FAILED]: [S.AWAITING_APPROVAL],
  [S.SUCCEEDED]: [],
  [S.CANCELLED]: []
};

export const canTransition = (from, to) =>
  (TRANSITIONS[from] || []).includes(to);

export const isTerminalState = (state) =>
  state === S.SUCCEEDED || state === S.CANCELLED;

/** States in which the request has not been sent, so nothing was spent. */
export const isUnsubmitted = (state) =>
  state === S.AWAITING_APPROVAL || state === S.QUEUED || state === S.CANCELLED;

/** Approved and not finished: the work a batch or the progress tray waits on. */
export const isInProgress = (state) =>
  state === S.QUEUED || state === S.SUBMITTING || state === S.RENDERING;

/* ---------------- batches (#2267) ---------------- */

/** Also the server's limit for one email per batch (sanitizeNotifyBatch). */
export const MAX_BATCH_RENDERS = 16;

/**
 * Where a batch stands, from its requests' states: `awaiting-approval` while
 * any of them waits for the user, then `generating` while any is in progress,
 * then how it ended. Deselected or cancelled renders do not count against it.
 */
export function summarizeBatch(requests) {
  const counts = Object.fromEntries(Object.values(S).map((s) => [s, 0]));
  for (const { state } of requests) counts[state] += 1;
  let state = 'partly-failed';
  if (counts[S.AWAITING_APPROVAL]) state = S.AWAITING_APPROVAL;
  else if (requests.some((r) => isInProgress(r.state))) state = 'generating';
  else if (!counts[S.SUCCEEDED] && !counts[S.FAILED]) state = S.CANCELLED;
  else if (!counts[S.FAILED]) state = S.SUCCEEDED;
  else if (!counts[S.SUCCEEDED]) state = S.FAILED;
  return { state, counts };
}

/**
 * Changes when there is news for whoever follows a batch: the user decided,
 * or a render ended. The steps in between are not news.
 */
export const batchSignature = (requests) =>
  requests
    .map((r) => (isInProgress(r.state) ? 'in-progress' : r.state))
    .join(',');

/** Failed renders that can be put back to the user. */
export const isRetryable = (request) =>
  request.state === S.FAILED && request.error?.code !== 'still-rendering';

/** For an agent, when the user's teams allow no image model (#2370). */
export const TURNED_OFF_BY_TEAM =
  "The user's team has turned off every AI image model, so no render can be requested. Only a team owner or manager can change that.";

/** Output tiers a model offers, default first: [] with no selectable tiers. */
export function modelTiers(model) {
  if (!model) return [];
  const base = {
    resolution: model.resolution || null,
    tokenCost: model.tokenCost || 1,
    default: true
  };
  if (!model.outputTiers || !model.resolution) return [base];
  return [
    base,
    ...Object.entries(model.outputTiers).map(([resolution, tier]) => ({
      resolution,
      tokenCost: tier.tokenCost,
      default: false
    }))
  ];
}

/**
 * The models an agent may choose, as listRenderModels reports them.
 * @param {Object} models - REPLICATE_MODELS
 * @param {string} defaultModelId
 */
export function describeRenderModels(models, defaultModelId, groups = {}) {
  return Object.entries(models).map(([modelId, model]) => ({
    modelId,
    name: model.name,
    provider: model.type === 'fal' ? 'fal' : 'replicate',
    group: groups[model.group]?.label || model.group || null,
    isDefault: modelId === defaultModelId,
    available: true,
    inputs: {
      sourceImage: 'required',
      prompt: 'required',
      maxInputMegapixels: model.maxInputMegapixels || null
    },
    outputTiers: modelTiers(model),
    estimatedSeconds: model.estimatedTime || null
  }));
}

/**
 * Resolve the model and tier an agent asked for. Never substitutes: an
 * unknown model or a tier the model does not offer is an error naming the
 * valid choices.
 * @returns {{ modelId, modelName, resolution, tier, tokenCost }}
 */
export function resolveRenderSpec(models, { model, resolution } = {}) {
  if (!Object.keys(models).length) throw new Error(TURNED_OFF_BY_TEAM);
  if (!model || typeof model !== 'string') {
    throw new Error(
      `Choose a model: ${Object.keys(models).join(', ')} (see listRenderModels).`
    );
  }
  const config = models[model];
  if (!config) {
    throw new Error(
      `Model "${model}" is not available. Available models: ${Object.keys(models).join(', ')}. No other model is used in its place.`
    );
  }
  const tiers = modelTiers(config);
  let picked = tiers[0];
  if (resolution !== undefined && resolution !== null && resolution !== '') {
    picked = tiers.find(
      (t) =>
        t.resolution &&
        t.resolution.toLowerCase() === String(resolution).toLowerCase()
    );
    if (!picked) {
      const offered = tiers.map((t) => t.resolution).filter(Boolean);
      throw new Error(
        offered.length
          ? `${config.name} renders at ${offered.join(' or ')}, not ${resolution}.`
          : `${config.name} has no selectable output resolution; leave resolution out.`
      );
    }
  }
  return {
    modelId: model,
    modelName: config.name,
    resolution: picked.resolution,
    // What the callable takes: null for the model's default tier.
    tier: picked.default ? null : picked.resolution,
    tokenCost: picked.tokenCost
  };
}

/** The fields whose change needs the user to approve again. */
export const MATERIAL_FIELDS = Object.freeze([
  'modelId',
  'resolution',
  'prompt',
  'sourceKey'
]);

export const materialFields = (request) =>
  Object.fromEntries(MATERIAL_FIELDS.map((field) => [field, request[field]]));

/** One string for everything the user approves. */
export const materialFingerprint = (request) =>
  JSON.stringify(MATERIAL_FIELDS.map((field) => request[field] ?? null));

/** The material fields that differ between two versions of a request. */
export const changedMaterialFields = (before, after) =>
  MATERIAL_FIELDS.filter(
    (field) => (before[field] ?? null) !== (after[field] ?? null)
  );

/**
 * The server request id of one attempt: stable for the attempt (retries of
 * its submit are free), new for each attempt the user approves.
 */
export const attemptRequestId = (requestId, attempt) =>
  `${requestId}_${attempt}`;

/** A warning when the source is too small for the output, else null. */
export function lowResolutionWarning(width, height) {
  if (!width || !height) return null;
  const longEdge = Math.max(width, height);
  return longEdge < LOW_RES_SOURCE_LONG_EDGE
    ? `The source image is ${width}×${height}; below ${LOW_RES_SOURCE_LONG_EDGE} px on its long edge the model has to invent detail.`
    : null;
}

/** What to tell the agent to do about a failed submit or render. */
export function describeRenderError(error) {
  const code = error?.code || '';
  const message = error?.message || String(error || 'Render failed.');
  if (
    code === 'functions/resource-exhausted' ||
    /not enough generation tokens/i.test(message)
  ) {
    return {
      code: 'insufficient-tokens',
      message,
      action:
        'The user does not have enough tokens. The editor offers them tokens or an upgrade; nothing was charged. Ask them, then call retryRender.'
    };
  }
  if (code === 'functions/unauthenticated') {
    return {
      code: 'signed-out',
      message,
      action: 'Ask the user to sign in, then call retryRender.'
    };
  }
  if (error?.details?.reason === 'ai-model-not-allowed') {
    return {
      code: 'model-not-allowed',
      message,
      action:
        "The user's team doesn't allow this model; nothing was charged. Call listRenderModels for the allowed ones and make a new request with requestRender."
    };
  }
  if (
    code === 'functions/invalid-argument' ||
    code === 'functions/already-exists'
  ) {
    return {
      code: 'invalid-request',
      message,
      action:
        'Fix the request (see the message) and make a new one with requestRender.'
    };
  }
  if (error?.jobStatus === 'failed' || error?.jobStatus === 'canceled') {
    return {
      code: 'render-failed',
      message,
      action:
        'The provider failed this render and its tokens were refunded. Call retryRender to ask the user to approve another attempt, or choose another model with requestRender.'
    };
  }
  if (error?.timedOut) {
    return {
      code: 'still-rendering',
      message,
      action:
        'The render is still running server-side and will be saved to the gallery; check later with getRenderStatus { jobId }.'
    };
  }
  return {
    code: 'submit-failed',
    message,
    action:
      'Submitting failed after retries; the server may or may not have accepted it. Call retryRender: it resends the same attempt, so the user is never charged twice for it.'
  };
}

/**
 * Whether a retry after this error is a new attempt or the same one resent.
 * A render the provider failed (and the server refunded) gets a new id, and
 * so does a refused charge: the server marks that job failed without charging
 * it, and resending its id would only return the failed job again. Anything
 * else is resent under its own id: an unknown outcome is deduplicated by the
 * server, so one approval is never charged twice.
 */
export const retryIsNewAttempt = (renderError) =>
  renderError?.code === 'render-failed' ||
  renderError?.code === 'insufficient-tokens';
