/**
 * AI render tools for agents (#2231): render a reviewed composition through
 * the same models, token accounting and gallery as Screenshot & Render. The
 * agent proposes; the user sees the exact source image, model, resolution,
 * prompt and token cost in the editor and approves or cancels. Nothing is
 * spent before approval. Logic: lib/aiRender/renderRequests.js. Docs:
 * docs/webmcp.md ("AI renders").
 */
import { getTokenProfile } from '@shared/utils/tokens';
import { MAX_BATCH_RENDERS } from '@/tested/render-request-model.js';
import {
  awaitRenderBatch,
  awaitRenderStatus,
  batchSourcesForAgent,
  cancelRenderBatch,
  cancelRenderRequest,
  createRenderBatch,
  createRenderRequest,
  defaultRenderPrompt,
  describeRenderBatch,
  describeRenderRequest,
  listRenderModels,
  readJobStatus,
  readRenderRequest,
  renderImageForAgent,
  renderImagesForAgent,
  retryRenderBatch,
  retryRenderRequest,
  updateRenderRequest
} from '../aiRender/renderRequests.js';
import { readViewportPose } from './cameraTools.js';

const MAX_WAIT_MS = 120000;

const schema = (properties, required = []) => ({
  type: 'object',
  properties,
  required
});

const requestIdProperty = {
  type: 'string',
  description: 'The requestId requestRender returned.'
};

const batchIdProperty = {
  type: 'string',
  description: 'The batchId requestRenderBatch returned.'
};

const waitOf = (waitMs) =>
  Math.max(0, Math.min(MAX_WAIT_MS, Number(waitMs) || 0));

const modelProperty = {
  type: 'string',
  description:
    'The modelId, from listRenderModels (e.g. nano-banana-pro). Required: choose deliberately. An unavailable model is an error; no other model is used in its place.'
};

const resolutionProperty = {
  type: 'string',
  description:
    "An output tier the model lists in listRenderModels (e.g. '4K' for Nano Banana Pro, which costs more). Omit for the model's default."
};

const promptProperty = {
  type: 'string',
  description:
    "The whole prompt sent to the model. Omit for the editor's default (photoreal instructions + style). Say what to keep: the models add things that are not in the scene (traffic, signs) unless told not to."
};

async function account(currentUser) {
  if (!currentUser?.uid) return { signedIn: false };
  let genTokens = null;
  try {
    genTokens = (await getTokenProfile(currentUser.uid))?.genToken ?? null;
  } catch (error) {
    console.error('Error reading token balance:', error);
  }
  return {
    signedIn: true,
    pro: !!(currentUser.isPro || currentUser.isProTeam),
    personalGenTokens: genTokens,
    note: 'A team the user works in may pay instead (its wallet). The server checks the balance when the user approves; the editor offers tokens or an upgrade if it is short.'
  };
}

/** A request result: the exact image the model would get, then the rest. */
function withImage(request, extra = {}) {
  return {
    caption: `Render request ${request.requestId}: ${request.state}. This is the exact image the model receives.`,
    imageData: request.inputImage,
    metadata: { ...describeRenderRequest(request), ...extra }
  };
}

/**
 * A finished render as images for the agent: the source the model got and
 * the result (1280 px JPEGs), then the status. Without the images (a failed
 * download) the status alone, with a warning.
 */
async function withRenderImages(metadata, load) {
  try {
    const images = await load();
    if (images?.length) return { images, metadata };
  } catch (error) {
    console.warn('could not prepare the render images for the agent:', error);
    return {
      ...metadata,
      warnings: [
        ...(metadata.warnings || []),
        `The images could not be attached (${error.message}).${metadata.imageUrl ? ' imageUrl has the render.' : ''}`
      ]
    };
  }
  return metadata;
}

async function jobStatus(jobId, includeImages) {
  const data = await readJobStatus(jobId);
  const metadata = {
    jobId,
    status: data.status || 'unknown',
    ...(data.image_url && { imageUrl: data.image_url }),
    ...(data.assetId && { assetId: data.assetId }),
    ...(data.error && { error: data.error })
  };
  if (!includeImages || data.status !== 'succeeded' || !data.image_url) {
    return metadata;
  }
  return withRenderImages(metadata, async () => [
    { label: 'render', imageData: await renderImageForAgent(data.image_url) }
  ]);
}

export const mcpRenderTools = [
  {
    name: 'listRenderModels',
    description:
      "The image models an AI render can use (the same list as Screenshot & Render), each with its inputs, output tiers and their token costs, the default, and the user's sign-in and token state. Models the user's team doesn't allow are left out. Read this before requestRender.",
    inputSchema: schema({}),
    handler: async (_args, currentUser) => ({
      ...listRenderModels(currentUser),
      sources: {
        viewport:
          'what the shared viewport shows now (compose it with setCameraPose or a shot first, so the user sees the framing)',
        shot: 'a saved shot: the viewport moves to it, then it is captured (shotId from listShots)',
        capture:
          "a picture already in the user's gallery (captureId: a gallery asset id, e.g. from listShots { includeCaptures: true })"
      },
      defaultPrompt: defaultRenderPrompt(),
      account: await account(currentUser),
      scope: 'Still images only.'
    })
  },
  {
    name: 'requestRender',
    description:
      'Ask the user to render an AI image of a source through a chosen model. Captures the source now and opens a review in the editor showing the exact image sent, the model, resolution, prompt and token cost; the user can edit those, and approves or cancels it there (`editedByUser` in the status lists what they changed). NOTHING is spent until they approve, and only they can approve. Returns the requestId and the source image at once; then wait for the decision and the result with getRenderStatus { requestId, waitMs }. For a presentation still, frame the view in the shared viewport first (setCameraPose or activateShot) and let the user see it. A new request cancels one still waiting for approval: for several shots, use requestRenderBatch. The finished image is saved to the gallery with the source capture, camera pose, model, prompt and settings.',
    mutating: true,
    consequential: true,
    inputSchema: schema(
      {
        source: {
          type: 'object',
          description:
            "What to render. { type: 'viewport' } (default), { type: 'shot', shotId } or { type: 'capture', captureId }.",
          properties: {
            type: { type: 'string', enum: ['viewport', 'shot', 'capture'] },
            shotId: { type: 'string' },
            captureId: { type: 'string' }
          }
        },
        model: modelProperty,
        resolution: resolutionProperty,
        prompt: promptProperty
      },
      ['model']
    ),
    handler: async (args, currentUser) => {
      const { request, superseded } = await createRenderRequest(
        args,
        currentUser
      );
      let viewportPose = null;
      if (request.source.type !== 'capture') {
        try {
          viewportPose = readViewportPose().pose;
        } catch (error) {
          console.warn('could not read the viewport pose:', error);
        }
      }
      return withImage(request, {
        ...(viewportPose && { pose: viewportPose }),
        ...(superseded.length && { cancelledWaitingRequests: superseded })
      });
    }
  },
  {
    name: 'requestRenderBatch',
    description: `Ask the user to approve AI renders of several shots at once (up to ${MAX_BATCH_RENDERS}), each with its own prompt, through one model and resolution. The viewport visits each shot and captures it now (a few seconds per shot, more while map tiles load), then returns to where it was; the editor opens one review with every image, prompt and cost and the total. The user can deselect renders and edit the model, resolution and prompts, then approves the rest once. NOTHING is spent until they approve, and only they can approve. The images and settings are fixed: later scene edits do not change them. Returns the batchId, a requestId per render and the source images, without waiting for the decision; follow with getRenderBatchStatus { batchId, waitMs }. A new request cancels one still waiting for approval. If a shot cannot be captured, no batch is made.`,
    mutating: true,
    consequential: true,
    inputSchema: schema(
      {
        model: modelProperty,
        resolution: resolutionProperty,
        renders: {
          type: 'array',
          description: 'One entry per image, in the order to review them.',
          minItems: 1,
          maxItems: MAX_BATCH_RENDERS,
          items: schema(
            {
              shotId: {
                type: 'string',
                description: 'The shot to render, from listShots.'
              },
              prompt: promptProperty
            },
            ['shotId']
          )
        }
      },
      ['model', 'renders']
    ),
    handler: async (args, currentUser) => {
      const { batchId, superseded } = await createRenderBatch(
        args,
        currentUser
      );
      return withRenderImages(
        {
          ...describeRenderBatch(batchId),
          ...(superseded.length && { cancelledWaitingRequests: superseded })
        },
        () => batchSourcesForAgent(batchId)
      );
    }
  },
  {
    name: 'getRenderBatchStatus',
    description:
      'Where a batch stands: its state (awaiting-approval, generating, succeeded, partly-failed, failed or cancelled), counts, tokens, and per render its state (awaiting-approval, queued, submitting, rendering, succeeded, failed or cancelled), assetId, imageUrl and error; `editedByUser` lists what the user changed from your request, with the prompt they approved: judge the result against that. One failed render does not stop the others. With waitMs (up to 120000) it returns as soon as there is news since your last call: the user decided, or a render ended. No images: get each finished one with getRenderStatus { requestId } while the others keep going.',
    inputSchema: schema(
      {
        batchId: batchIdProperty,
        waitMs: {
          type: 'number',
          description:
            'Wait up to this many milliseconds for news (max 120000). Default 0.'
        }
      },
      ['batchId']
    ),
    handler: async ({ batchId, waitMs }) => {
      await awaitRenderBatch(batchId, waitOf(waitMs));
      return describeRenderBatch(batchId);
    }
  },
  {
    name: 'getRenderStatus',
    description:
      'Where a render stands: awaiting-approval (the user is reviewing it), queued (approved, about to be sent), submitting, rendering, succeeded, failed (with error.code, error.message and error.action saying what to do) or cancelled (nothing spent). On success it returns two images, the source the model got and the render (at most 1280 px wide), with the gallery assetId and imageUrl: compare them with the prompt before reporting back. A render that takes longer than 10 minutes stays `rendering` with `longRunning: true`; each call then asks the server. With waitMs (up to 120000) it waits for the next change first. By requestId (this tab) or, after a reload, by jobId (the render image alone).',
    inputSchema: schema({
      requestId: requestIdProperty,
      jobId: {
        type: 'string',
        description:
          'A job id a request reported, to look the job up directly (e.g. after a reload).'
      },
      waitMs: {
        type: 'number',
        description:
          'Wait up to this many milliseconds for the request to change (max 120000). Default 0.'
      },
      includeImages: {
        type: 'boolean',
        description:
          'Attach the source and render images when it has succeeded. Default true; pass false on later calls to save tokens.'
      }
    }),
    handler: async ({ requestId, jobId, waitMs = 0, includeImages = true }) => {
      if (!requestId && !jobId) throw new Error('Give requestId or jobId.');
      if (!requestId) return await jobStatus(jobId, includeImages);
      const request = await awaitRenderStatus(requestId, waitOf(waitMs));
      const metadata = describeRenderRequest(request);
      if (!includeImages || request.state !== 'succeeded') return metadata;
      return withRenderImages(metadata, async () => {
        const images = await renderImagesForAgent(requestId);
        return images
          ? [
              {
                label: 'source (what the model got)',
                imageData: images.source
              },
              { label: 'render', imageData: images.render }
            ]
          : null;
      });
    }
  },
  {
    name: 'updateRenderRequest',
    description:
      'Change the model, resolution or prompt of a request the user has not approved yet. The editor shows the user what changed and they approve again; an approved request cannot change (make a new one). Returns the updated request with its image.',
    mutating: true,
    consequential: true,
    inputSchema: schema(
      {
        requestId: requestIdProperty,
        model: modelProperty,
        resolution: resolutionProperty,
        prompt: promptProperty
      },
      ['requestId']
    ),
    handler: async ({ requestId, ...changes }, currentUser) => {
      const request = await updateRenderRequest(requestId, changes, {
        user: currentUser
      });
      return withImage(request);
    }
  },
  {
    name: 'cancelRenderRequest',
    description:
      'Cancel a request that has not been sent (waiting for approval, or queued): nothing is spent. A submitted render cannot be cancelled; it finishes and is saved to the gallery. Give requestId, or batchId for everything a batch has not sent.',
    inputSchema: schema({
      requestId: requestIdProperty,
      batchId: batchIdProperty
    }),
    handler: async ({ requestId, batchId }) => {
      if (!requestId && !batchId) throw new Error('Give requestId or batchId.');
      const reason = 'cancelled by the agent';
      if (requestId) {
        return describeRenderRequest(cancelRenderRequest(requestId, reason));
      }
      cancelRenderBatch(batchId, reason);
      return describeRenderBatch(batchId);
    }
  },
  {
    name: 'retryRender',
    description:
      'After a failed request, show it to the user again for approval. A render the provider failed was refunded, so the retry is a new attempt (charged once more if it is approved). Any other failure resends the same attempt, which the server never charges twice. Give requestId, or batchId to put every failed render of a batch in one review.',
    mutating: true,
    consequential: true,
    inputSchema: schema({
      requestId: requestIdProperty,
      batchId: batchIdProperty
    }),
    handler: async ({ requestId, batchId }) => {
      if (!requestId && !batchId) throw new Error('Give requestId or batchId.');
      if (!requestId) {
        retryRenderBatch(batchId);
        return describeRenderBatch(batchId);
      }
      retryRenderRequest(requestId);
      return readRenderRequest(requestId);
    }
  }
];

export const RENDER_TOOL_NAMES = mcpRenderTools.map((tool) => tool.name);
