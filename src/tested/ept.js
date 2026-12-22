/**
 * Entwine Point Tiles (EPT) reader for `point-cloud` data layers (#2263).
 *
 * EPT is an octree of small LAZ files. `ept.json` gives the root cube and CRS;
 * `ept-hierarchy/D-X-Y-Z.json` lists the points in each node (-1: the counts
 * of that branch are in its own file); `ept-data/D-X-Y-Z.laz` holds a node's
 * points. Levels are **additive**: a node adds points to its parent's rather
 * than replacing them.
 * Format: https://entwine.io/entwine-point-tile.html
 *
 * This module knows the format and the maths. Which nodes to load for a camera
 * is 3d-tiles-renderer's job, through src/point-cloud/ept-plugin.js.
 *
 * Pure module: no three, no DOM. Safe to import from workers.
 */
import { getProjection } from './geo-reference.js';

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
    // Points per side of a node: its point spacing is size / span.
    span: json.span,
    crs: `${authority}:${horizontal}`,
    points: json.points
  };
}

export const keyName = ({ d, x, y, z }) => `${d}-${x}-${y}-${z}`;

export function parseKey(name) {
  const [d, x, y, z] = name.split('-').map(Number);
  return { d, x, y, z };
}

/** The eight possible children of a node. */
export function childKeys({ d, x, y, z }) {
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

/**
 * A node's path from the root, one octant digit (4x + 2y + z) per level: how
 * 3d-tiles-renderer names octree nodes for its adaptive point size.
 */
export function octantPath({ d, x, y, z }) {
  let path = '';
  for (let bit = d - 1; bit >= 0; bit--) {
    path += 4 * ((x >> bit) & 1) + 2 * ((y >> bit) & 1) + ((z >> bit) & 1);
  }
  return path;
}

/** Source CRS coordinates (heights orthometric) to scene [x, y, z]. */
export function createToScene(crs, frame, geoidHeight) {
  const projection = getProjection(crs);
  return (x, y, z) => {
    const [lon, lat] = projection.toLonLat(x, y);
    return frame.toScene(lon, lat, z + geoidHeight);
  };
}

/**
 * A node's cube as an oriented box in the scene: its centre and three half
 * axes. Each node is converted on its own because the scene is not an affine
 * image of the source: Web Mercator's scale changes with latitude and the
 * ground curves away, by metres across a city.
 */
export function nodeBox(meta, { d, x, y, z }, toScene) {
  const half = meta.size / 2 ** d / 2;
  const c = [x, y, z].map((n, i) => meta.min[i] + (2 * n + 1) * half);
  const halfAxes = [0, 1, 2].map((axis) => {
    const at = (sign) =>
      toScene(...c.map((v, i) => (i === axis ? v + sign * half : v)));
    const a = at(1);
    const b = at(-1);
    return a.map((v, i) => (v - b[i]) / 2);
  });
  return { center: toScene(...c), halfAxes };
}

/** Point counts by node, fetching the files of split branches as needed. */
export class EptHierarchy {
  /** @param {(key: string) => Promise<object>} fetchFile */
  constructor(fetchFile) {
    this.fetchFile = fetchFile;
    this.counts = new Map();
    this.files = new Map();
  }

  loadFile(name) {
    if (!this.files.has(name)) {
      const file = this.fetchFile(name).then(
        (json) => {
          for (const [key, n] of Object.entries(json)) this.counts.set(key, n);
        },
        (err) => {
          // Let the next request try again.
          this.files.delete(name);
          throw err;
        }
      );
      this.files.set(name, file);
    }
    return this.files.get(name);
  }

  /** Whether a node's branch is in a file of its own that is not read yet. */
  isSplit(name) {
    return this.counts.get(name) === -1;
  }

  /** A node's point count, once its children are known too. */
  async count(name) {
    if (this.isSplit(name)) await this.loadFile(name);
    return this.counts.get(name) ?? 0;
  }

  children(key) {
    return childKeys(key).filter((k) => this.counts.has(keyName(k)));
  }
}

/**
 * Decode one LAZ node into scene space, without noise and the points the
 * survey marks as withheld.
 *
 * @param {object} lazPerf a laz-perf module instance
 * @param {Uint8Array} bytes the .laz file
 * @param {(x, y, z) => number[]} toScene from createToScene
 * @param {number[]} center scene point the positions are relative to, which
 *   keeps them precise far from the scene's origin
 * @returns {{ count, positions: Float32Array, intensities: Uint16Array,
 *   classes: Uint8Array, ground: { distance, height } | null }} `ground` is
 *   the ground point nearest the scene's origin: how far, and its scene y.
 */
export function decodeLazNode(lazPerf, bytes, toScene, center) {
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
      const pz = view.getInt32(8, true) * scale[2] + offset[2];
      const p = toScene(px, py, pz);
      for (let c = 0; c < 3; c++) positions[count * 3 + c] = p[c] - center[c];
      intensities[count] = view.getUint16(12, true);
      classes[count] = cls;
      count++;
      if (cls === GROUND_CLASS) {
        const distance = Math.hypot(p[0], p[2]);
        if (!(distance >= ground?.distance)) {
          ground = { distance, height: p[1] };
        }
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
 * in a cloud that has no colour of its own. `yOffset` turns the node's
 * positions into heights above the origin's ground.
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
