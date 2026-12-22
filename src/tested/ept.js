/**
 * Entwine Point Tiles (EPT) reader for `point-cloud` data layers (#2263).
 *
 * EPT is an octree of small LAZ files. `ept.json` gives the root cube and CRS;
 * `ept-hierarchy/D-X-Y-Z.json` lists the points in each node (-1: the counts
 * of that branch are in its own file); `ept-data/D-X-Y-Z.laz` holds a node's
 * points. Levels are **additive**: a node adds points to its parent's rather
 * than replacing them, so loading from the coarsest level down always shows a
 * complete, gradually sharper cloud.
 * Format: https://entwine.io/entwine-point-tile.html
 *
 * Pure module: no three, no DOM. Runs in src/point-cloud/ept.worker.js.
 */
import { getProjection } from './geo-reference.js';

/** Points a layer may download, per `detail` setting. About 6 to 8 bytes each. */
export const DETAIL_POINT_BUDGETS = {
  low: 500000,
  medium: 2000000,
  high: 6000000
};

const HIERARCHY_BATCH = 8;

/** ASPRS classes for noise (low and high): sensor errors, never drawn. */
const NOISE_CLASSES = new Set([7, 18]);
export const GROUND_CLASS = 2;

/** Validate an `ept.json` and keep the parts we use. */
export function parseEptMetadata(json) {
  if (json?.dataType !== 'laszip') {
    throw new Error(`Unsupported EPT data type "${json?.dataType}"`);
  }
  if (json.hierarchyType && json.hierarchyType !== 'json') {
    throw new Error(`Unsupported EPT hierarchy "${json.hierarchyType}"`);
  }
  const [x0, y0, z0, x1] = json.bounds;
  const { authority, horizontal } = json.srs || {};
  return {
    min: [x0, y0, z0],
    size: x1 - x0,
    crs: `${authority}:${horizontal}`,
    points: json.points
  };
}

export const keyName = ({ d, x, y, z }) => `${d}-${x}-${y}-${z}`;

function childKeys({ d, x, y, z }) {
  const keys = [];
  for (let i = 0; i < 8; i++) {
    keys.push({
      d: d + 1,
      x: 2 * x + (i & 1),
      y: 2 * y + ((i >> 1) & 1),
      z: 2 * z + (i >> 2)
    });
  }
  return keys;
}

/** Horizontal distance from a projected point to a node's column. */
export function nodeDistance(meta, key, px, py) {
  const size = meta.size / 2 ** key.d;
  const x0 = meta.min[0] + key.x * size;
  const y0 = meta.min[1] + key.y * size;
  const dx = Math.max(x0 - px, 0, px - x0 - size);
  const dy = Math.max(y0 - py, 0, py - y0 - size);
  return Math.hypot(dx, dy);
}

/**
 * The circle to load, in the source's projected units. Projected metres are
 * not ground metres (Web Mercator stretches by 1/cos(latitude): 26% in San
 * Francisco), so the radius is measured at the origin.
 */
export function projectedCircle(crs, longitude, latitude, radiusM) {
  const projection = getProjection(crs);
  const [x, y] = projection.fromLonLat(longitude, latitude);
  const dLat = 0.001;
  const [nx, ny] = projection.fromLonLat(longitude, latitude + dLat);
  const metresPerDegreeLat =
    111132.95 - 559.85 * Math.cos((latitude * Math.PI) / 90);
  const scale = Math.hypot(nx - x, ny - y) / (dLat * metresPerDegreeLat);
  return { x, y, radius: radiusM * scale };
}

/**
 * Walk the octree from the root, one level at a time and nearest first within
 * a level, yielding batches of nodes that touch the circle until the point
 * budget is spent. Any radius works: a wide one just ends at a coarser level.
 *
 * @param {object} meta from parseEptMetadata
 * @param {{x, y, radius}} circle from projectedCircle
 * @param {number} budget points to download at most (the root always loads)
 * @param {(key: string) => Promise<object>} fetchHierarchy
 * @yields {{ key: string, points: number }[]}
 */
export async function* planNodes(meta, circle, budget, fetchHierarchy) {
  const counts = new Map();
  const merge = (json) => {
    for (const [key, n] of Object.entries(json)) counts.set(key, n);
  };
  merge(await fetchHierarchy('0-0-0-0'));
  let remaining = budget;
  let level = [{ d: 0, x: 0, y: 0, z: 0 }];

  while (level.length) {
    const candidates = level
      .map((key) => ({
        key,
        name: keyName(key),
        distance: nodeDistance(meta, key, circle.x, circle.y)
      }))
      .filter((c) => c.distance <= circle.radius && counts.has(c.name))
      .sort((a, b) => a.distance - b.distance);

    const next = [];
    for (let i = 0; i < candidates.length; i += HIERARCHY_BATCH) {
      const batch = candidates.slice(i, i + HIERARCHY_BATCH);
      await Promise.all(
        batch
          .filter((c) => counts.get(c.name) === -1)
          .map(async (c) => merge(await fetchHierarchy(c.name)))
      );
      const nodes = [];
      let spent = false;
      for (const c of batch) {
        const points = counts.get(c.name);
        if (points > remaining && c.key.d > 0) {
          spent = true;
          break;
        }
        next.push(...childKeys(c.key));
        if (points > 0) {
          remaining -= points;
          nodes.push({ key: c.name, points });
        }
      }
      if (nodes.length) yield nodes;
      if (spent) return;
    }
    level = next;
  }
}

/**
 * Decode one LAZ node into scene space.
 *
 * Drops points outside the circle, noise, and points the survey marks as
 * withheld.
 *
 * @param {object} lazPerf a laz-perf module instance
 * @param {Uint8Array} bytes the .laz file
 * @param {object} place `{ crs, circle, frame, geoidHeight }`; `frame` from
 *   createSceneFrame
 * @returns {{ count, positions: Float32Array, intensities: Uint16Array,
 *   classes: Uint8Array, ground: { distance, height } | null }} `ground` is the ground point nearest
 *   the circle's centre: its distance in projected units and scene y.
 */
export function decodeLazNode(lazPerf, bytes, place) {
  const { crs, circle, frame, geoidHeight } = place;
  const projection = getProjection(crs);
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 227 || header.getUint32(0, false) !== 0x4c415346) {
    throw new Error('Not a LAS/LAZ file');
  }
  const scale = [131, 139, 147].map((o) => header.getFloat64(o, true));
  const offset = [155, 163, 171].map((o) => header.getFloat64(o, true));

  const laszip = new lazPerf.LASZip();
  const filePtr = lazPerf._malloc(bytes.length);
  let pointPtr = 0;
  try {
    lazPerf.HEAPU8.set(bytes, filePtr);
    laszip.open(filePtr, bytes.length);
    const total = laszip.getCount();
    const pointLength = laszip.getPointLength();
    pointPtr = lazPerf._malloc(pointLength);
    // LAS 1.4 point formats (6+) moved the class and its flags.
    const modern = laszip.getPointFormat() >= 6;

    const positions = new Float32Array(total * 3);
    const intensities = new Uint16Array(total);
    const classes = new Uint8Array(total);
    let count = 0;
    let ground = null;
    let view = null;
    for (let i = 0; i < total; i++) {
      laszip.getPoint(pointPtr);
      // The WASM heap can be replaced when it grows.
      if (view?.buffer !== lazPerf.HEAPU8.buffer) {
        view = new DataView(lazPerf.HEAPU8.buffer, pointPtr, pointLength);
      }
      const flags = view.getUint8(15);
      const withheld = modern ? flags & 4 : flags & 128;
      const cls = modern ? view.getUint8(16) : flags & 31;
      if (withheld || NOISE_CLASSES.has(cls)) continue;
      const px = view.getInt32(0, true) * scale[0] + offset[0];
      const py = view.getInt32(4, true) * scale[1] + offset[1];
      const distance = Math.hypot(px - circle.x, py - circle.y);
      if (distance > circle.radius) continue;
      const pz = view.getInt32(8, true) * scale[2] + offset[2];
      const [lon, lat] = projection.toLonLat(px, py);
      const p = frame.toScene(lon, lat, pz + geoidHeight);
      positions.set(p, count * 3);
      intensities[count] = view.getUint16(12, true);
      classes[count] = cls;
      count++;
      if (cls === GROUND_CLASS && !(distance >= ground?.distance)) {
        ground = { distance, height: p[1] };
      }
    }
    return {
      count,
      positions: positions.slice(0, count * 3),
      intensities: intensities.slice(0, count),
      classes: classes.slice(0, count),
      ground
    };
  } finally {
    if (pointPtr) lazPerf._free(pointPtr);
    lazPerf._free(filePtr);
    laszip.delete();
  }
}

// ---------------------------------------------------------------------------
// Colour
// ---------------------------------------------------------------------------

/** What `colorBy` accepts. Surveys without RGB have only these. */
export const COLOR_MODES = ['height', 'intensity', 'class'];

// Scene height (metres from the ground at the origin) → sRGB. Steps are close
// together near the street, where the detail is.
const HEIGHT_RAMP = [
  [-10, 38, 52, 110],
  [0, 58, 104, 160],
  [5, 64, 156, 150],
  [15, 122, 190, 112],
  [40, 236, 214, 98],
  [100, 240, 140, 74],
  [250, 200, 60, 78]
];

// ASPRS standard classes → sRGB.
const CLASS_COLORS = {
  2: [170, 134, 98], // ground
  3: [150, 190, 100], // low vegetation
  4: [104, 164, 84], // medium vegetation
  5: [58, 128, 66], // high vegetation
  6: [214, 120, 88], // building
  9: [74, 134, 200], // water
  17: [196, 170, 220] // bridge deck
};
const OTHER_CLASS_COLOR = [178, 182, 190];

function heightColor(h) {
  const last = HEIGHT_RAMP[HEIGHT_RAMP.length - 1];
  if (h <= HEIGHT_RAMP[0][0]) return HEIGHT_RAMP[0].slice(1);
  if (h >= last[0]) return last.slice(1);
  const i = HEIGHT_RAMP.findIndex(([stop]) => h < stop);
  const a = HEIGHT_RAMP[i - 1];
  const b = HEIGHT_RAMP[i];
  const t = (h - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map((c) => a[c] + (b[c] - a[c]) * t);
}

const srgbToLinear = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/**
 * Vertex colours (linear RGB, normalized bytes) for a decoded node. Height and
 * class are shaded by laser intensity, so kerbs, markings and roof edges read
 * in a cloud that has no colour of its own.
 */
export function colorPoints(
  { positions, intensities, classes },
  mode,
  yOffset
) {
  const count = intensities.length;
  const colors = new Uint8Array(count * 3);
  for (let i = 0; i < count; i++) {
    const brightness = Math.sqrt(intensities[i] / 65535);
    let rgb;
    let shade = 0.6 + 0.4 * brightness;
    if (mode === 'intensity') {
      rgb = [255, 255, 255];
      shade = brightness;
    } else if (mode === 'class') {
      rgb = CLASS_COLORS[classes[i]] || OTHER_CLASS_COLOR;
    } else {
      rgb = heightColor(positions[i * 3 + 1] + yOffset);
    }
    for (let c = 0; c < 3; c++) {
      colors[i * 3 + c] = Math.round(
        srgbToLinear[Math.round(rgb[c] * shade)] * 255
      );
    }
  }
  return colors;
}
