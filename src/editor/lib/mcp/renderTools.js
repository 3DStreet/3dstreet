/**
 * AI render tools for agents (#2231): render a reviewed composition through
 * the same models, token accounting and gallery as Screenshot & Render. The
 * agent proposes; the user sees the exact source image, model, resolution,
 * prompt and token cost in the editor and approves or cancels. Nothing is
 * spent before approval. Logic: lib/aiRender/renderRequests.js. Docs:
 * docs/webmcp.md ("AI renders").
 */
import { httpsCallable } from 'firebase/functions';
import { functions } from '@shared/services/firebase';
import { getTokenProfile } from '@shared/utils/tokens';
import {
  cancelRenderRequest,
  createRenderRequest,
  defaultRenderPrompt,
  describeRenderRequest,
  listRenderModels,
  readRenderRequest,
  retryRenderRequest,
  updateRenderRequest,
  waitForRenderRequest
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

async function jobStatus(jobId) {
  const getGenerationJobStatus = httpsCallable(
    functions,
    'getGenerationJobStatus'
  );
  const { data } = await getGenerationJobStatus({ jobId });
  return {
    jobId,
    status: data?.status || 'unknown',
    ...(data?.image_url && { imageUrl: data.image_url }),
    ...(data?.assetId && { assetId: data.assetId }),
    ...(data?.error && { error: data.error })
  };
}

export const mcpRenderTools = [
  {
    name: 'listRenderModels',
    description:
      "The image models an AI render can use (the same list as Screenshot & Render), each with its inputs, output tiers and their token costs, the default, and the user's sign-in and token state. Read this before requestRender.",
    inputSchema: schema({}),
    handler: async (_args, currentUser) => ({
      ...listRenderModels(),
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
      'Ask the user to render an AI image of a source through a chosen model. Captures the source now and opens a review in the editor showing the exact image sent, the model, resolution, prompt and token cost; the user approves or cancels it there. NOTHING is spent until they approve, and only they can approve. Returns the requestId and the source image at once; then wait for the decision and the result with getRenderStatus { requestId, waitMs }. For a presentation still, frame the view in the shared viewport first (setCameraPose or activateShot) and let the user see it. A new request cancels one still waiting for approval. The finished image is saved to the gallery with the source capture, camera pose, model, prompt and settings.',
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
    name: 'getRenderStatus',
    description:
      'Where a render stands: awaiting-approval (the user is reviewing it), submitting, rendering, succeeded (with the gallery assetId and imageUrl), failed (with error.code, error.message and error.action saying what to do) or cancelled (nothing spent). With waitMs (up to 120000) it waits for the next change first. By requestId (this tab) or, after a reload, by jobId.',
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
      }
    }),
    handler: async ({ requestId, jobId, waitMs = 0 }) => {
      if (!requestId && !jobId) throw new Error('Give requestId or jobId.');
      if (!requestId) return await jobStatus(jobId);
      const wait = Math.max(0, Math.min(MAX_WAIT_MS, Number(waitMs) || 0));
      const request = await waitForRenderRequest(requestId, { waitMs: wait });
      return describeRenderRequest(request);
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
    handler: async ({ requestId, ...changes }) => {
      const request = await updateRenderRequest(requestId, changes);
      return withImage(request);
    }
  },
  {
    name: 'cancelRenderRequest',
    description:
      'Cancel a request the user has not approved: nothing is spent and the review closes. A submitted render cannot be cancelled; it finishes and is saved to the gallery.',
    inputSchema: schema({ requestId: requestIdProperty }, ['requestId']),
    handler: async ({ requestId }) =>
      describeRenderRequest(
        cancelRenderRequest(requestId, 'cancelled by the agent')
      )
  },
  {
    name: 'retryRender',
    description:
      'After a failed request, show it to the user again for approval. A render the provider failed was refunded, so the retry is a new attempt (charged once more if it is approved). Any other failure resends the same attempt, which the server never charges twice.',
    mutating: true,
    consequential: true,
    inputSchema: schema({ requestId: requestIdProperty }, ['requestId']),
    handler: async ({ requestId }) => {
      retryRenderRequest(requestId);
      return readRenderRequest(requestId);
    }
  }
];

export const RENDER_TOOL_NAMES = mcpRenderTools.map((tool) => tool.name);
