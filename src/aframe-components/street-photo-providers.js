/**
 * Where street photos come from, by a descriptor's `format`
 * (src/tested/geo-data-sources.js). Everything that knows a provider's API is
 * here; the layer, its panel and the agent tools use only what these return.
 *
 * A provider is `{ search, pictures, photo }`:
 * - `search(source, { longitude, latitude, radiusM })` → photos, as
 *   `parsePhoto` (src/tested/street-photos.js) returns them.
 * - `photo(source, id)` → one such photo, or null.
 * - `pictures(source, id)` → `{ small, large, full, author, page }`: picture
 *   URLs (about 256, 1024 and 2048 px), who took it and its public page.
 *   URLs may expire: never save them.
 */
import { boxAround, parsePhoto, splitBox } from '../tested/street-photos.js';

const requests = new Map();

// Cache a request by key; a failed one is dropped, so it can be retried.
function cached(key, start) {
  if (!requests.has(key)) {
    const promise = start().catch((err) => {
      requests.delete(key);
      throw err;
    });
    requests.set(key, promise);
  }
  return requests.get(key);
}

/* ---------------- Mapillary API v4 ---------------- */

// A search returns the photos nearest its box's center first and slows down
// with its limit, so several small ones are faster and cover more evenly.
const PHOTOS_PER_BOX = 500;
const ONE_BOX_RADIUS_M = 50;

const MAPILLARY_FIELDS = [
  'id',
  'sequence',
  'computed_geometry',
  'computed_rotation',
  'computed_compass_angle',
  'computed_altitude',
  'camera_parameters',
  'width',
  'height',
  'captured_at',
  'quality_score'
].join();

async function mapillaryRequest(source, path, params) {
  if (!source.accessToken) {
    throw new Error('MAPILLARY_ACCESS_TOKEN is not set (config/.env.*)');
  }
  const url = new URL(path, source.baseUrl);
  url.search = new URLSearchParams(params);
  const response = await fetch(url, {
    headers: { Authorization: `OAuth ${source.accessToken}` }
  });
  if (!response.ok) {
    throw new Error(`Mapillary ${path}: HTTP ${response.status}`);
  }
  return response.json();
}

const mapillary = {
  search(source, { longitude, latitude, radiusM }) {
    const box = boxAround(longitude, latitude, radiusM);
    return cached(`${source.id} ${box.join()}`, async () => {
      const results = await Promise.all(
        splitBox(box, radiusM > ONE_BOX_RADIUS_M ? 2 : 1).map((bbox) =>
          mapillaryRequest(source, 'images', {
            fields: MAPILLARY_FIELDS,
            bbox: bbox.map((v) => v.toFixed(7)).join(),
            is_pano: false,
            limit: PHOTOS_PER_BOX
          })
        )
      );
      const byId = new Map();
      for (const image of results.flatMap((r) => r.data ?? [])) {
        const photo = parsePhoto(image);
        if (photo) byId.set(photo.id, photo);
      }
      return [...byId.values()];
    });
  },

  photo(source, id) {
    return cached(`${source.id} photo ${id}`, async () =>
      parsePhoto(
        await mapillaryRequest(source, encodeURIComponent(id), {
          fields: MAPILLARY_FIELDS
        })
      )
    );
  },

  pictures(source, id) {
    return cached(`${source.id} pictures ${id}`, async () => {
      const image = await mapillaryRequest(source, encodeURIComponent(id), {
        fields: 'thumb_256_url,thumb_1024_url,thumb_2048_url,creator'
      });
      return {
        small: image.thumb_256_url,
        large: image.thumb_1024_url,
        full: image.thumb_2048_url,
        author: image.creator?.username ?? null,
        page: `https://www.mapillary.com/app/?pKey=${encodeURIComponent(id)}&focus=photo`
      };
    });
  }
};

const PROVIDERS = { 'mapillary@4': mapillary };

export function getPhotoProvider(source) {
  const provider = PROVIDERS[source.format];
  if (!provider) throw new Error(`Unknown photo format "${source.format}"`);
  return provider;
}
