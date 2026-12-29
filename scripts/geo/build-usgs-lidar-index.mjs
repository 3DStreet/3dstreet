/**
 * Builds src/usgs-lidar-index.json: the USGS 3DEP lidar surveys 3DStreet can
 * offer as data layers, from the public Entwine index.
 *
 *   npm run geo:usgs-lidar
 *
 * The index says where each survey is, but not what its heights are. Most are
 * metres above sea level; some are ellipsoidal, some are in feet, and a few are
 * in the wrong place. Nothing in ept.json tells them apart, so this measures:
 * it decodes a few coarse nodes of each survey and compares the ground points
 * with public terrain tiles. Surveys it cannot vouch for are left out and listed.
 *
 * Downloads about 2 GB and takes a few minutes. Needs no keys.
 */
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createLazPerf } from 'laz-perf';
import pngjs from 'pngjs';
import { simplifyRing } from '../../src/tested/usgs-lidar.js';
import { getProjection } from '../../src/tested/geo-reference.js';

const INDEX_URL =
  'https://raw.githubusercontent.com/hobuinc/usgs-lidar/master/boundaries/resources.geojson';
const BUCKET = 'https://s3-us-west-2.amazonaws.com/usgs-lidar-public/';
const TERRAIN = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';
const GEOID = 'https://geodesy.noaa.gov/api/geoid/ght';
const OUT = new URL('../../src/usgs-lidar-index.json', import.meta.url);

const GROUND = 2;
const MIN_GROUND_POINTS = 30;
const PARALLEL = 12;
const MERCATOR_HALF = 20037508.342789244;

async function get(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (res.status === 404 || res.status === 403) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
  }
}

const getJson = async (url) => JSON.parse(await get(url));

const median = (values) =>
  values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** The ground points of a LAZ file, in source units. */
function groundPoints(lazPerf, bytes) {
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const scale = [131, 139, 147].map((o) => header.getFloat64(o, true));
  const offset = [155, 163, 171].map((o) => header.getFloat64(o, true));
  const laszip = new lazPerf.LASZip();
  const file = lazPerf._malloc(bytes.length);
  lazPerf.HEAPU8.set(bytes, file);
  laszip.open(file, bytes.length);
  const modern = laszip.getPointFormat() >= 6;
  const length = laszip.getPointLength();
  const point = lazPerf._malloc(length);
  const points = [];
  for (let i = laszip.getCount(); i > 0; i--) {
    laszip.getPoint(point);
    const view = new DataView(lazPerf.HEAPU8.buffer, point, length);
    const cls = modern ? view.getUint8(16) : view.getUint8(15) & 31;
    if (cls !== GROUND) continue;
    points.push(
      [0, 1, 2].map((k) => view.getInt32(4 * k, true) * scale[k] + offset[k])
    );
  }
  lazPerf._free(point);
  lazPerf._free(file);
  laszip.delete();
  return points;
}

const terrainTiles = new Map();
function terrainTile(zoom, key) {
  const path = `${zoom}/${key}.png`;
  if (!terrainTiles.has(path)) {
    terrainTiles.set(
      path,
      get(TERRAIN + path).then((png) => png && pngjs.PNG.sync.read(png).data)
    );
  }
  return terrainTiles.get(path);
}

/** Compare ground points with the terrain tiles most of them are on. */
async function compare(points, zoom, maxTiles) {
  const byTile = new Map();
  for (const [x, y, z] of points) {
    const px = ((x + MERCATOR_HALF) / (2 * MERCATOR_HALF)) * 2 ** zoom;
    const py = ((MERCATOR_HALF - y) / (2 * MERCATOR_HALF)) * 2 ** zoom;
    const key = `${Math.floor(px)}/${Math.floor(py)}`;
    if (!byTile.has(key)) byTile.set(key, []);
    byTile.get(key).push([px % 1, py % 1, z]);
  }
  const pairs = [];
  const busiest = [...byTile].sort((a, b) => b[1].length - a[1].length);
  for (const [key, inTile] of busiest.slice(0, maxTiles)) {
    const data = await terrainTile(zoom, key);
    if (!data) continue;
    for (const [fx, fy, z] of inTile) {
      const i = (Math.floor(fy * 256) * 256 + Math.floor(fx * 256)) * 4;
      const terrain = data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768;
      pairs.push([terrain, z]);
    }
  }
  if (pairs.length < MIN_GROUND_POINTS) return null;
  const mean = [0, 1].map(
    (k) => pairs.reduce((sum, p) => sum + p[k], 0) / pairs.length
  );
  let covariance = 0;
  let variance = 0;
  for (const [t, z] of pairs) {
    covariance += (t - mean[0]) * (z - mean[1]);
    variance += (t - mean[0]) ** 2;
  }
  return {
    offset: median(pairs.map(([t, z]) => z - t)),
    errorMetres: median(pairs.map(([t, z]) => Math.abs(z - t))),
    errorFeet: median(pairs.map(([t, z]) => Math.abs(z * 0.3048 - t))),
    slope: variance ? covariance / variance : 0
  };
}

/** Metres above sea level, as far as terrain tiles can tell? */
function isOrthometric({ errorMetres, errorFeet, slope }) {
  return (
    (errorMetres <= 12 && errorMetres < 0.35 * errorFeet) ||
    (errorMetres <= 4 && slope > 0.75 && slope < 1.25) ||
    // Too flat and low to tell, and then it doesn't matter.
    (errorMetres <= 1.5 && errorFeet <= 1.5)
  );
}

/** @returns {Promise<string>} orthometric, ellipsoidal or why it is left out */
async function measure(lazPerf, name) {
  const base = `${BUCKET}${name}/`;
  const root = await get(`${base}ept-data/0-0-0-0.laz`);
  if (root) {
    const fit = await compare(groundPoints(lazPerf, root), 11, 4);
    if (fit && isOrthometric(fit)) return 'orthometric';
  }
  // Look closer: more ground, against finer terrain.
  const counts = await getJson(`${base}ept-hierarchy/0-0-0-0.json`);
  const depthOf = (key) => Number(key.split('-')[0]);
  const depth = Math.min(5, Math.max(...Object.keys(counts).map(depthOf)));
  const nodes = Object.keys(counts)
    .filter((key) => counts[key] > 0 && depthOf(key) === depth)
    .sort((a, b) => counts[b] - counts[a]);
  const picked = new Set(
    [0, 0.1, 0.2, 0.35, 0.5].map((f) => nodes[Math.floor(f * nodes.length)])
  );
  const points = [];
  for (const key of picked) {
    const bytes = key && (await get(`${base}ept-data/${key}.laz`));
    if (bytes) for (const p of groundPoints(lazPerf, bytes)) points.push(p);
  }
  const fit = await compare(points, 13, 6);
  if (!fit) return 'too few ground points';
  if (fit.errorMetres > 8) {
    const [x, y] = points[Math.floor(points.length / 2)];
    const [lon, lat] = getProjection('EPSG:3857').toLonLat(x, y);
    // Outside the geoid model's area this answers with an error or a zero.
    const geoid = await getJson(`${GEOID}?lat=${lat}&lon=${lon}`)
      .then((json) => json.geoidHeight)
      .catch(() => 0);
    if (geoid && Math.abs(fit.offset - geoid) < 3) return 'ellipsoidal';
  }
  if (isOrthometric(fit)) return 'orthometric';
  const { slope, offset } = fit;
  return `heights do not match terrain (slope ${slope.toFixed(1)}, offset ${offset.toFixed(0)} m)`;
}

async function runWorker() {
  const lazPerf = await createLazPerf();
  process.on('message', async (names) => {
    const results = {};
    const next = async () => {
      while (names.length) {
        const name = names.shift();
        results[name] = await measure(lazPerf, name).catch(
          (error) => `failed: ${error.message}`
        );
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, next));
    process.send(results, () => process.exit());
  });
}

function measureAll(names) {
  const count = Math.min(4, cpus().length);
  return Promise.all(
    Array.from(
      { length: count },
      (_, i) =>
        new Promise((resolve, reject) => {
          const child = fork(fileURLToPath(import.meta.url), ['--worker']);
          child.on('message', resolve);
          child.on('error', reject);
          child.on('exit', (code) => code && reject(new Error(`exit ${code}`)));
          child.send(names.filter((_name, n) => n % count === i));
        })
    )
  ).then((parts) => Object.assign({}, ...parts));
}

async function main() {
  const { features } = await getJson(INDEX_URL);
  const heights = await measureAll(features.map((f) => f.properties.name));

  const surveys = [];
  const leftOut = [];
  for (const { properties, geometry } of features) {
    const { name, count } = properties;
    if (!['orthometric', 'ellipsoidal'].includes(heights[name])) {
      leftOut.push(`${name}: ${heights[name]}`);
      continue;
    }
    const rings = geometry.coordinates
      .flat()
      .map(simplifyRing)
      .filter((ring) => ring.length);
    if (!rings.length) {
      leftOut.push(`${name}: no outline`);
      continue;
    }
    const survey = { name, points: count, rings };
    if (heights[name] === 'ellipsoidal') survey.ellipsoidal = true;
    surveys.push(survey);
  }
  surveys.sort((a, b) => (a.name < b.name ? -1 : 1));
  // One survey per line, so an update has a readable diff.
  writeFileSync(
    OUT,
    `[\n${surveys.map((s) => JSON.stringify(s)).join(',\n')}\n]\n`
  );
  console.log(leftOut.sort().join('\n'));
  console.log(`${surveys.length} surveys written, ${leftOut.length} left out`);
}

if (process.argv.includes('--worker')) await runWorker();
else await main();
