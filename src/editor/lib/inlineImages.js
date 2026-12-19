/**
 * Images embedded in a scene as `data:` URIs (a pasted texture, imported
 * JSON, an agent's material) are stored once per entity using them, and a
 * single photo can exceed the 1 MiB a scene document holds. On save, each
 * distinct image is uploaded to the asset library and its URL is saved in its
 * place.
 *
 * Only the saved JSON changes, not the live entities: no texture reload and
 * nothing for undo to trip over. The uploads are remembered, so later saves
 * from this tab reuse the URL; a reloaded scene already has it.
 */
// The raster formats the asset library accepts (uploadAsset IMAGE_EXTS).
const INLINE_IMAGE =
  /data:image\/(png|jpeg|jpg|webp|avif);base64,[A-Za-z0-9+/]+=*/g;
// Leave icons alone unless repeated often enough to matter.
const MIN_TOTAL_CHARS = 4096;
// After a failed upload (e.g. storage full), wait before trying again:
// autosave runs after every edit.
const RETRY_MS = 60 * 1000;

const uploaded = new Map(); // `${orgId}|${dataUri}` -> url
const failedAt = new Map(); // same key -> time

const keyOf = (uri, orgId) => `${orgId || ''}|${uri}`;

/** Distinct embedded images worth uploading. */
export function findInlineImages(json) {
  const totals = new Map();
  for (const [uri] of json.matchAll(INLINE_IMAGE)) {
    totals.set(uri, (totals.get(uri) || 0) + uri.length);
  }
  return [...totals]
    .filter(([, total]) => total >= MIN_TOTAL_CHARS)
    .map(([uri]) => uri);
}

function toFile(uri) {
  const [, subtype] = /^data:image\/([a-z]+);/.exec(uri);
  const binary = atob(uri.slice(uri.indexOf(',') + 1));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const ext = subtype === 'jpeg' ? 'jpg' : subtype;
  const type = `image/${subtype === 'jpg' ? 'jpeg' : subtype}`;
  return new File([bytes], `Embedded image.${ext}`, { type });
}

async function uploadImage(uri, orgId) {
  const [{ uploadAsset }, { assetsService }] = await Promise.all([
    import('@shared/asset-upload/uploadAsset.js'),
    import('@shared/assets')
  ]);
  const result = await uploadAsset(toFile(uri), { orgId });
  if (!result.ok) throw new Error(result.error || 'Upload cancelled');
  const asset = await assetsService.getAsset(result.assetId, result.ownerUid);
  if (!asset?.storageUrl) throw new Error('Uploaded image has no URL');
  return asset.storageUrl;
}

const isConcurrentUploadError = (error) =>
  /already in progress/i.test(error?.message || '');

/**
 * `data` with its embedded images replaced by URLs. An image that can't be
 * uploaded stays embedded: the scene still saves when it fits.
 * Explicit user saves (`retryFailed: true`) bypass the autosave failure
 * backoff so clicking Save / "Try again" always retries immediately.
 */
export async function externalizeInlineImages(
  data,
  { orgId = null, upload = uploadImage, retryFailed = false } = {}
) {
  const json = JSON.stringify(data);
  const images = findInlineImages(json);
  if (!images.length) return data;

  // One at a time: the uploader refuses a second concurrent upload.
  for (const uri of images) {
    const key = keyOf(uri, orgId);
    if (uploaded.has(key)) continue;
    if (
      !retryFailed &&
      Date.now() - (failedAt.get(key) ?? -Infinity) < RETRY_MS
    ) {
      continue;
    }
    try {
      uploaded.set(key, await upload(uri, orgId));
      failedAt.delete(key);
    } catch (error) {
      // Transient contention with another user upload shouldn't trigger the
      // 60-second cooldown.
      if (!isConcurrentUploadError(error)) {
        failedAt.set(key, Date.now());
      }
      console.warn('Could not upload an image embedded in the scene:', error);
    }
  }
  return JSON.parse(
    json.replace(INLINE_IMAGE, (uri) => uploaded.get(keyOf(uri, orgId)) ?? uri)
  );
}
