/**
 * Download names for everything the app captures or generates (#2268):
 *
 *   3DStreet_<scene>_<kind>_<model>_<local date>_<local time>.<ext>
 *   3DStreet_Market-Street_AI-Render_Nano-Banana-Pro_2026-12-21_14-22-02.jpg
 *
 * Unknown parts are left out. Every surface that downloads a capture goes
 * through here, so the same picture is named the same way everywhere.
 */

export const CAPTURE_KINDS = {
  SNAPSHOT: 'Snapshot',
  AI_RENDER: 'AI-Render',
  RAY_TRACE: 'Ray-Traced',
  AI_VIDEO: 'AI-Video',
  AI_MODEL: 'AI-3D-Model',
  AI_SPLAT: 'AI-Splat'
};

const MAX_PART_LENGTH = 60;

const EXTENSION_BY_MIME = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov'
};

/** Extension for a Content-Type, or '' for unknown and generic types. */
export const extensionForMime = (mime) =>
  EXTENSION_BY_MIME[(mime || '').toLowerCase().split(';')[0].trim()] || '';

// Letters and digits of any script survive (scene titles aren't all English);
// anything else, underscores included since they separate the parts, is a dash.
const toFilenamePart = (value) =>
  Array.from(
    String(value ?? '')
      .normalize('NFC')
      .replace(/[^\p{L}\p{M}\p{N}.]+/gu, '-')
  )
    .slice(0, MAX_PART_LENGTH)
    .join('')
    .replace(/^[-.]+|[-.]+$/g, '');

// 'google/veo-3.1' → 'veo-3.1', 'SHARP (Image to Splat)' → 'SHARP'
const toModelPart = (model) =>
  toFilenamePart(
    String(model ?? '')
      .replace(/\s*\([^)]*\)\s*$/, '')
      .split('/')
      .pop()
  );

// Local time: the name is for a person looking for "this afternoon's render".
const toTimestampPart = (value) => {
  let date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) date = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`
  );
};

/**
 * @param {Object} capture
 * @param {string} capture.kind - one of CAPTURE_KINDS
 * @param {string} capture.extension - without the dot
 * @param {string|null} [capture.sceneTitle] - 'Untitled' counts as none
 * @param {string|null} [capture.model] - AI model name or provider id
 * @param {Date|string|number} [capture.capturedAt] - defaults to now
 * @returns {string}
 */
export function captureFilename({
  kind,
  extension,
  sceneTitle,
  model,
  capturedAt
}) {
  const scene = toFilenamePart(sceneTitle);
  const stem = [
    '3DStreet',
    scene === 'Untitled' ? '' : scene,
    kind,
    toModelPart(model),
    toTimestampPart(capturedAt)
  ]
    .filter(Boolean)
    .join('_');
  return `${stem}.${extension}`;
}

function clickDownload(href, filename) {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Save a URL under a name. Remote files are fetched first: browsers ignore
 * the `download` attribute on cross-origin links, and Storage is one.
 * @param {string} url - remote or data: URL
 * @param {(extension: string) => string} nameFor - gets the extension of the
 *   actual bytes, or '' when their type is unknown
 * @throws when the file can't be fetched
 */
export async function downloadUrl(url, nameFor) {
  if (url.startsWith('data:')) {
    clickDownload(url, nameFor(extensionForMime(url.slice(5, 60))));
    return;
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed: ${response.status}`);
  const blob = await response.blob();
  const blobUrl = URL.createObjectURL(blob);
  clickDownload(blobUrl, nameFor(extensionForMime(blob.type)));
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}
