/**
 * Offline only. Check one unpacked Living Cities archive and stage the objects
 * the editor uses in a fresh directory. Fails on anything the renderer does not
 * understand, so a changed upstream format never reaches users. Usually run by
 * fetch-living-cities.mjs. See docs/living-city-releases.md.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { cityBuildDate, nativeIndex } from '../../src/living/native-index.js';
import { cityCoverage } from '../../src/living/coverage.js';
import { decodeHeight, decodeTile } from '../../src/living/native/codec.js';
import { cityPlaces } from '../../src/living/places.js';
import { PAL } from '../../src/living/native/ground.js';

const STYLES =
  'wood brick brownstone stone concrete glass industrial civic structure modern';
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const unpack = (bytes) =>
  gunzipSync(bytes, { maxOutputLength: 64 * 1024 * 1024 });

function verifyTile(uri, bytes, forest) {
  const { s } = decodeTile(new Uint8Array(bytes).buffer);
  if (uri.startsWith('t/')) {
    // Living Okanagan's forest tiles can hold only land cover, not drawn here.
    assert(s.t || s.l || forest, 'Missing trees or lamps');
    for (const points of [s.t, s.l]) {
      if (points) {
        assert(points instanceof Int16Array && points.length % 4 === 0);
      }
    }
    return;
  }
  const terrain = /^[fg]\//.test(uri);
  assert(terrain ? s.bp || s.wp : s.p, 'Missing terrain or building positions');
  for (const key of terrain ? ['b', 'o', 's', 'w'] : ['']) {
    const p = s[key + 'p'];
    const a = s[key + 'a'];
    const i = s[key + 'i'];
    if (!p && !a && !i) continue;
    assert(p instanceof Int16Array && p.length % 4 === 0, 'Bad positions');
    assert(a instanceof Uint8Array && a.length === p.length, 'Bad attributes');
    assert(i instanceof Uint16Array || i instanceof Uint32Array, 'Bad indices');
    assert(
      i.length % 3 === 0 && i.every((n) => n * 4 < p.length),
      'Bad triangle'
    );
  }
}

// Validate the entire regional archive, including optional distant tiles.
function editorAssets(meta, slug) {
  // The first bake, Boston's, does not say which city it is.
  assert.equal(meta.city ?? 'boston', slug);
  assert(
    meta.mats?.every((name, i) => name === PAL[i]?.[0]),
    'Unknown ground materials'
  );
  assert.equal(meta.styles?.join(' '), STYLES, 'Unknown building styles');
  assert(
    meta.base === undefined || Number.isFinite(meta.base),
    'Invalid height base'
  );
  assert.equal(meta.tile, 1000);
  // It becomes a folder name and part of an address.
  assert(/^[a-zA-Z0-9]{1,40}$/.test(meta.v), 'Missing source version');
  assert(cityBuildDate(meta.built), 'Invalid map build date');
  assert(
    [meta.gw, meta.gh].every((n) => Number.isInteger(n) && n > 0) &&
      meta.gw * meta.gh <= 16000000,
    'Invalid terrain dimensions'
  );
  assert(
    [meta.gx0, meta.gn0, meta.cell].every(Number.isFinite) && meta.cell > 0,
    'Invalid terrain frame'
  );
  const { tiles } = nativeIndex(meta);
  const selected = new Set(tiles.map(({ uri }) => uri));
  assert.equal(selected.size, tiles.length, 'Duplicate tile');
  assert(
    selected.has('f/0_0.bin') && selected.has('g/0_0.bin'),
    'Missing city centre'
  );
  for (const { uri, parent } of tiles) {
    assert(!parent || selected.has(parent), 'Missing parent for ' + uri);
  }
  return selected;
}

export function prepareLivingRelease(source, output, slug) {
  const root = realpathSync(source);
  // Never glob a city archive. The application doesn't need the live feeds,
  // property records, shapes, or other files packaged alongside the map.
  function read(key) {
    const path = join(root, key + '.gz');
    assert.equal(realpathSync(path), path, 'Unexpected link in city package');
    return readFileSync(path);
  }
  const metadata = read('meta.json');
  const manifest = JSON.parse(unpack(metadata));
  const selected = editorAssets(manifest, slug);
  const coverage = cityCoverage(manifest);
  mkdirSync(output);
  const objects = [];
  function stage(key, bytes) {
    // The stored bytes are already compressed. Use the exact URL path so
    // each directory can be uploaded in one batch with Content-Encoding.
    const path = join(output, 'city', key);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes, { flag: 'wx' });
    objects.push({
      key,
      bytes: bytes.length,
      sha256: sha256(bytes),
      contentType: key.endsWith('.json')
        ? 'application/json'
        : 'application/octet-stream'
    });
  }
  for (const key of [
    ...selected,
    'height.bin',
    'shore.bin',
    'places.json'
  ].sort()) {
    try {
      const bytes = read(key);
      const data = unpack(bytes);
      if (key === 'height.bin') {
        decodeHeight(new Uint8Array(data).buffer, manifest.gw, manifest.gh);
      } else if (key === 'shore.bin') {
        const w = data.readFloatLE(16);
        const h = data.readFloatLE(20);
        assert(
          [w, h].every((n) => Number.isInteger(n) && n > 0) &&
            w * h === data.length - 24,
          'Bad shoreline'
        );
      } else if (key === 'places.json') {
        cityPlaces(JSON.parse(data), manifest.hoods ?? []);
      } else {
        verifyTile(key, data, Boolean(manifest.canopy));
      }
      stage(key, bytes);
    } catch (error) {
      throw new Error(key + ': ' + error.message, { cause: error });
    }
  }
  stage('meta.json', metadata);
  const inventory = {
    city: slug,
    built: manifest.built,
    upstream: manifest.v,
    coverage,
    release: sha256(JSON.stringify(objects)),
    bytes: objects.reduce((sum, o) => sum + o.bytes, 0),
    contentEncoding: 'gzip',
    objects
  };
  // Only a complete package gets an inventory.
  writeFileSync(
    join(output, 'inventory.json'),
    JSON.stringify(inventory, null, 2) + '\n',
    { flag: 'wx' }
  );
  return inventory;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv.length !== 5) {
    throw new Error(
      'Usage: node scripts/geo/prepare-living-release.mjs SOURCE_CITY NEW_DIRECTORY SLUG'
    );
  }
  const { objects, ...info } = prepareLivingRelease(
    process.argv[2],
    process.argv[3],
    process.argv[4]
  );
  console.log({ ...info, objects: objects.length });
}
