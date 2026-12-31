/**
 * Flat road paint along a polyline: a ribbon of a real width, solid or cut into
 * dashes of a real length. Every dash is its own geometry, so nothing stretches
 * when the line is lengthened, and the edges stay sharp at any distance.
 *
 * Points are `{ x, y, z }` in metres. A ribbon is level across its width and
 * follows the points' heights along its run.
 *
 * Pure module: no three, no DOM.
 */

export const LINE_TYPES = ['tube', 'paint'];
// The strips of paint in each pattern, left to right as the line was drawn.
const PATTERN_STRIPS = {
  solid: ['solid'],
  dashed: ['dashed'],
  double: ['solid', 'solid'],
  'solid-dashed': ['solid', 'dashed'],
  'dashed-solid': ['dashed', 'solid'],
  'double-dashed': ['dashed', 'dashed']
};
export const LINE_PATTERNS = Object.keys(PATTERN_STRIPS);

const stripsOf = (pattern) => PATTERN_STRIPS[pattern] || PATTERN_STRIPS.solid;
export const patternHasDashes = (pattern) =>
  stripsOf(pattern).includes('dashed');
export const patternIsDouble = (pattern) => stripsOf(pattern).length > 1;

// The street "Dashed" stripe and "Double yellow", measured from their textures.
export const LINE_DASH_DEFAULT = 2;
export const LINE_GAP_DEFAULT = 4;
export const LINE_SPACING_DEFAULT = 0.12;
// Shortest dash or gap drawn; the schema and the style store share it.
export const LINE_DASH_MIN = 0.05;

// The yellow of the streets' own stripes.
export const ROAD_WHITE = '#ffffff';
export const ROAD_YELLOW = '#f7d117';

// The line picker's choices. Color, width and spacing are not part of one, so
// picking another keeps them.
const DASHED = { lineDash: LINE_DASH_DEFAULT, lineGap: LINE_GAP_DEFAULT };
export const LINE_PRESETS = {
  solid: { linePattern: 'solid' },
  dashed: { linePattern: 'dashed', ...DASHED },
  'short-dashed': { linePattern: 'dashed', lineDash: 1, lineGap: 2 },
  double: { linePattern: 'double' },
  'solid-dashed': { linePattern: 'solid-dashed', ...DASHED },
  'dashed-solid': { linePattern: 'dashed-solid', ...DASHED },
  'double-dashed': { linePattern: 'double-dashed', ...DASHED }
};

/** The preset a shape's line matches, or null when its dashes are its own. */
export function linePresetOf(data) {
  const linePattern = PATTERN_STRIPS[data.linePattern]
    ? data.linePattern
    : 'solid';
  const line = { ...data, linePattern };
  return (
    Object.keys(LINE_PRESETS).find((id) =>
      Object.entries(LINE_PRESETS[id]).every(([k, v]) => line[k] === v)
    ) || null
  );
}

// Past this many dashes the line is drawn solid: a short cycle on a line
// kilometres long would build millions of triangles nobody could tell apart.
const MAX_DASHES = 20000;
// A corner's outer point reaches at most this many half widths; sharper corners
// are cut off square, as in SVG.
const MITER_LIMIT = 4;
// Turns below this (sine of the angle) leave a gap too thin to see.
const STRAIGHT_SIN = 1e-3;
const MIN_LENGTH = 1e-6;

const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);

const lerp = (a, b, t) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t
});

// The points with repeats dropped, each with `s`, its distance along the line,
// and the first one again at the end when closed. Repeats would give a segment
// with no direction.
export function measurePath(points, closed = false) {
  const path = [];
  const add = (p) => {
    const last = path[path.length - 1];
    const step = last ? distance(last, p) : 0;
    if (last && step <= MIN_LENGTH) return;
    path.push({ x: p.x, y: p.y, z: p.z, s: last ? last.s + step : 0 });
  };
  points.forEach(add);
  if (closed && path.length >= 3) add(path[0]);
  return path;
}

/**
 * A measured path moved sideways, right of its direction when positive, with
 * its corners kept sharp. Points keep the `s` of the path they came from, so
 * the dashes of parallel lines stay side by side round a bend, as on a street.
 */
export function offsetPath(path, offset, closed = false) {
  if (!offset) return path;
  const dirs = [];
  for (let i = 0; i < path.length - 1; i++) {
    const dx = path[i + 1].x - path[i].x;
    const dz = path[i + 1].z - path[i].z;
    const run = Math.hypot(dx, dz);
    dirs.push(run > MIN_LENGTH ? [dx / run, dz / run] : null);
  }
  // A vertical step has no direction of its own: use its neighbor's.
  for (let i = 1; i < dirs.length; i++) dirs[i] ||= dirs[i - 1];
  for (let i = dirs.length - 2; i >= 0; i--) dirs[i] ||= dirs[i + 1];
  if (!dirs[0]) return path;
  const last = dirs.length - 1;
  return path.map((p, i) => {
    const from = dirs[i > 0 ? i - 1 : closed ? last : 0];
    const to = dirs[i <= last ? i : closed ? 0 : last];
    const dot = from[0] * to[0] + from[1] * to[1];
    // Where the two moved sides meet, but no further than the miter limit.
    const reach = offset / Math.max(1 + dot, 2 / MITER_LIMIT ** 2);
    return {
      x: p.x - (from[1] + to[1]) * reach,
      y: p.y,
      z: p.z + (from[0] + to[0]) * reach,
      s: p.s
    };
  });
}

/**
 * Cut a measured path into its dashes, each a list of points that keeps the
 * corners it runs through. A dash begins `start` metres along, and the cycle
 * runs both ways from there.
 */
export function splitDashes(path, dash, gap, start = 0) {
  const cycle = dash + gap;
  const total = path[path.length - 1].s;
  const first = (((start % cycle) + cycle) % cycle) - cycle;
  const dashes = [];
  let i = 0;
  const at = (s) => {
    const t = (s - path[i].s) / (path[i + 1].s - path[i].s);
    return { ...lerp(path[i], path[i + 1], t), s };
  };
  for (let k = 0; ; k++) {
    // From the index, not by adding up, so long lines do not drift.
    const from = Math.max(0, first + k * cycle);
    const to = Math.min(total, first + k * cycle + dash);
    if (from >= total - MIN_LENGTH) break;
    if (to - from <= MIN_LENGTH) continue;
    while (path[i + 1].s <= from + MIN_LENGTH) i++;
    const points = [at(from)];
    while (path[i + 1].s < to - MIN_LENGTH) points.push(path[++i]);
    points.push(at(to));
    dashes.push(points);
  }
  return dashes;
}

// One run of paint: a rectangle per segment and, at each corner, the wedge the
// two rectangles leave open on the outside. The rectangles overlap on the
// inside, which does not show because the paint is opaque.
function pushRun(out, path, half, closed) {
  const add = (x, y, z) => out.positions.push(x, y, z) / 3 - 1;
  const segments = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const run = Math.hypot(b.x - a.x, b.z - a.z);
    if (run <= MIN_LENGTH) continue; // vertical: nothing to see from above
    const dx = (b.x - a.x) / run;
    const dz = (b.z - a.z) / run;
    segments.push({ a, b, dx, dz });
    const sx = -dz * half;
    const sz = dx * half;
    const l0 = add(a.x - sx, a.y, a.z - sz);
    const r0 = add(a.x + sx, a.y, a.z + sz);
    const l1 = add(b.x - sx, b.y, b.z - sz);
    const r1 = add(b.x + sx, b.y, b.z + sz);
    out.indices.push(l0, r0, l1, l1, r0, r1);
  }

  const corner = (from, to) => {
    const cross = from.dx * to.dz - from.dz * to.dx;
    const dot = from.dx * to.dx + from.dz * to.dz;
    if (Math.abs(cross) < STRAIGHT_SIN) return;
    const p = to.a;
    const side = cross > 0 ? -half : half;
    const ax = -from.dz * side;
    const az = from.dx * side;
    const bx = -to.dz * side;
    const bz = to.dx * side;
    const center = add(p.x, p.y, p.z);
    const outer = [add(p.x + ax, p.y, p.z + az), add(p.x + bx, p.y, p.z + bz)];
    // 1 + dot is twice the squared cosine of half the turn, so this puts the
    // tip where the two outer edges meet.
    if (Math.sqrt(2 / (1 + dot)) <= MITER_LIMIT) {
      const tip = add(
        p.x + (ax + bx) / (1 + dot),
        p.y,
        p.z + (az + bz) / (1 + dot)
      );
      outer.splice(1, 0, tip);
    }
    if (cross > 0) outer.reverse(); // face up
    for (let i = 0; i < outer.length - 1; i++) {
      out.indices.push(center, outer[i], outer[i + 1]);
    }
  };
  for (let i = 1; i < segments.length; i++) {
    corner(segments[i - 1], segments[i]);
  }
  if (closed && segments.length > 1) {
    corner(segments[segments.length - 1], segments[0]);
  }
}

/** Full width of a line's paint, across both strips when it is double. */
export function paintLineWidth({ width, pattern, spacing = 0 }) {
  if (!(width > 0)) return 0;
  return patternIsDouble(pattern) ? 2 * width + Math.max(0, spacing) : width;
}

/**
 * Triangles for a painted line, facing up.
 *
 * @param {{x,y,z}[]|function(number): {x,y,z,s}[]} points or, for a line whose
 *   sideways offset is not plain (a street's own curve frames), a function that
 *   gives the path at a sideways distance, each point with its `s`
 * @param {object} options
 * @param {number} options.width full width of one strip
 * @param {string} [options.pattern] one of LINE_PATTERNS; unknown is solid
 * @param {number} [options.dash] painted length
 * @param {number} [options.gap] length between dashes
 * @param {number} [options.dashStart] where along the line a dash begins
 * @param {number} [options.spacing] clear distance between two strips
 * @param {number} [options.offset] sideways, to the right when positive
 * @param {boolean} [options.closed] also paint from the last point to the first
 * @returns {{ positions: number[], indices: number[] }}
 */
export function buildPaintLine(points, options) {
  const { width, pattern } = options;
  const out = { positions: [], indices: [] };
  const pathAt =
    typeof points === 'function'
      ? points
      : (offset) => offsetPath(base, offset, ring);
  const base =
    typeof points === 'function'
      ? points(0)
      : measurePath(points, options.closed);
  if (!(width > 0) || base.length < 2) return out;
  const ring = !!options.closed && base.length > 3;

  const number = (value, fallback) =>
    Number.isFinite(value) ? value : fallback;
  const dash = Math.max(LINE_DASH_MIN, number(options.dash, LINE_DASH_DEFAULT));
  const gap = Math.max(LINE_DASH_MIN, number(options.gap, LINE_GAP_DEFAULT));
  const spacing = Math.max(0, number(options.spacing, LINE_SPACING_DEFAULT));
  const cuttable = base[base.length - 1].s / (dash + gap) <= MAX_DASHES;

  const strips = stripsOf(pattern);
  strips.forEach((strip, i) => {
    const across = (i - (strips.length - 1) / 2) * (width + spacing);
    const path = pathAt(number(options.offset, 0) + across);
    if (strip === 'dashed' && cuttable) {
      const start = number(options.dashStart, 0);
      for (const run of splitDashes(path, dash, gap, start)) {
        pushRun(out, run, width / 2, false);
      }
    } else {
      pushRun(out, path, width / 2, ring);
    }
  });
  return out;
}
