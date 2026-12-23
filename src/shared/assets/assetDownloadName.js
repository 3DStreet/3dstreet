import { ASSET_CATEGORIES, ASSET_TYPES } from './constants.js';
import { CAPTURE_KINDS, captureFilename } from '../utils/captureDownload.js';

const AI_KIND_BY_TYPE = {
  [ASSET_TYPES.IMAGE]: CAPTURE_KINDS.AI_RENDER,
  [ASSET_TYPES.VIDEO]: CAPTURE_KINDS.AI_VIDEO,
  [ASSET_TYPES.MESH]: CAPTURE_KINDS.AI_MODEL,
  [ASSET_TYPES.SPLAT]: CAPTURE_KINDS.AI_SPLAT
};

const captureKind = (item) => {
  if (item.category === ASSET_CATEGORIES.SCREENSHOT) {
    return item.metadata?.source === 'ray-trace'
      ? CAPTURE_KINDS.RAY_TRACE
      : CAPTURE_KINDS.SNAPSHOT;
  }
  if (
    item.category === ASSET_CATEGORIES.AI_RENDER ||
    item.category === ASSET_CATEGORIES.SPLAT_OUTPUT
  ) {
    return AI_KIND_BY_TYPE[item.type] || null;
  }
  return null;
};

// Used when the downloaded bytes carry no usable Content-Type. Only a guess:
// `output_format` is inconsistent across the paths that write it.
const guessExtension = (item) => {
  if (item.type === ASSET_TYPES.VIDEO) return 'mp4';
  const format = (item.metadata?.output_format || '').toLowerCase();
  if (format === 'jpeg' || format === 'jpg') return 'jpg';
  return ['webp', 'gif'].includes(format) ? format : 'png';
};

/**
 * File name for downloading a gallery item (#2268). Captures and generations
 * get the descriptive name (captureDownload.js); a file the user uploaded
 * keeps its own name.
 * @param {Object} item - display item (assetToDisplayItem)
 * @param {string} blobExtension - from the downloaded bytes, '' if unknown
 * @returns {string}
 */
export function assetDownloadName(item, blobExtension) {
  const { metadata = {} } = item;
  const source = item.originalFilename || '';
  const [, sourceStem, sourceExtension] = source.match(
    /^(.+)\.([a-z0-9]+)$/i
  ) || [null, source, ''];

  // Splats and meshes are 3D files served with a generic Content-Type: only
  // the source file's extension says what they are, and a wrong one makes
  // the download unusable.
  const is3d =
    item.type === ASSET_TYPES.SPLAT || item.type === ASSET_TYPES.MESH;
  const extension = is3d
    ? sourceExtension || (item.type === ASSET_TYPES.SPLAT ? 'ply' : 'glb')
    : blobExtension || guessExtension(item);

  const kind = captureKind(item);
  if (!kind) {
    return `${sourceStem || item.name || '3DStreet'}.${extension}`;
  }
  return captureFilename({
    kind,
    extension,
    sceneTitle: metadata.sceneTitle,
    // A snapshot's `model` is the surface it was taken from, not an AI model,
    // and a ray trace's repeats its kind.
    model:
      kind === CAPTURE_KINDS.SNAPSHOT || kind === CAPTURE_KINDS.RAY_TRACE
        ? null
        : metadata.model_name || metadata.model,
    capturedAt: metadata.timestamp
  });
}
