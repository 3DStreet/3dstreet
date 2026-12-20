/**
 * One image-to-image submit, shared by the Screenshot & Render modal and the
 * agent render requests (#2231), so both reach the same callables with the
 * same input preparation, metadata and routing.
 *
 * The callables charge tokens at submit and return a jobId; the server
 * finishes the render and saves it to the gallery (docs/generation-job-queue.md).
 * With a `requestId` the submit is idempotent server-side
 * (public/functions/image-request.js): a retry returns the first attempt's
 * job and is not charged again, so a dropped connection is retried here with
 * the same id.
 */
import { httpsCallable } from 'firebase/functions';
import { functions } from '@shared/services/firebase';
import { REPLICATE_MODELS } from '@shared/constants/replicateModels.js';
import { fitScale } from '@shared/utils/imageScale.js';

const SUBMIT_TIMEOUT_MS = 120000;
// Retried only with a requestId, which makes a retry safe to charge.
const TRANSIENT_CODES = new Set([
  'functions/unavailable',
  'functions/deadline-exceeded',
  'functions/internal',
  'functions/unknown'
]);
const RETRY_DELAYS_MS = [1500, 4000];

/**
 * Re-encode a data URL as JPEG (90%), downscaled to the model's input cap.
 * A URL that is not a data URL is returned as it is.
 */
export function prepareRenderInput(dataUrl, modelConfig, quality = 0.9) {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) {
    return Promise.resolve(dataUrl);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = fitScale(
        img.width,
        img.height,
        modelConfig?.maxInputMegapixels || null
      );
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(img.width * scale);
      canvas.height = Math.floor(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

const isTransient = (error) => TRANSIENT_CODES.has(error?.code);

/**
 * Submit one render. Resolves with the callable's data
 * ({ success, jobId, status, remainingTokens?, duplicate? }).
 * @param {Object} params
 * @param {string} params.modelId - REPLICATE_MODELS key
 * @param {string} params.prompt
 * @param {string} params.inputImage - prepared data URL (prepareRenderInput)
 * @param {string|null} [params.resolution] - a paid output tier, or null for
 *   the model's default
 * @param {Object} params.galleryMetadata - merged into the saved asset's
 *   generationMetadata
 * @param {string|null} params.sceneId
 * @param {string|null} params.libraryOrgId
 * @param {Object} [params.notify] - { email, batchId?, batchTotal? }
 * @param {string} [params.requestId] - idempotency key (16-100 of [A-Za-z0-9_-])
 * @param {(ms: number) => Promise<void>} [params.sleep] - for tests
 */
export async function submitImageRender({
  modelId,
  prompt,
  inputImage,
  resolution = null,
  galleryMetadata,
  sceneId,
  libraryOrgId,
  notify = { email: false },
  requestId,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
}) {
  const modelConfig = REPLICATE_MODELS[modelId];
  if (!modelConfig) {
    throw new Error(`Model configuration not found for: ${modelId}`);
  }
  const request =
    modelConfig.type === 'fal'
      ? {
          name: 'generateFalImage',
          data: {
            prompt,
            input_image: inputImage,
            model_id: modelId,
            scene_id: sceneId || null,
            source: 'editor',
            gallery_metadata: galleryMetadata,
            library_org_id: libraryOrgId,
            notify,
            ...(requestId && { request_id: requestId })
          }
        }
      : {
          name: 'generateReplicateImage',
          data: {
            prompt,
            input_image: inputImage,
            guidance: 2.5,
            num_inference_steps: 30,
            model_version: modelConfig.version,
            model_id: modelId,
            scene_id: sceneId || null,
            gallery_metadata: galleryMetadata,
            library_org_id: libraryOrgId,
            ...(resolution && { resolution }),
            notify,
            ...(requestId && { request_id: requestId })
          }
        };
  const callable = httpsCallable(functions, request.name, {
    timeout: SUBMIT_TIMEOUT_MS
  });
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await callable(request.data);
      return result.data;
    } catch (error) {
      if (
        !requestId ||
        !isTransient(error) ||
        attempt >= RETRY_DELAYS_MS.length
      ) {
        throw error;
      }
      console.warn(
        `Render submit failed (${error.code}); retrying with the same request id`
      );
      await sleep(RETRY_DELAYS_MS[attempt]);
    }
  }
}
