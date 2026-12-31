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
export const LINE_PATTERNS = ['solid', 'dashed'];

// The street "Dashed" stripe, measured from its texture.
export const LINE_DASH_DEFAULT = 2;
export const LINE_GAP_DEFAULT = 4;
// Shortest dash or gap drawn; the schema and the style store share it.
export const LINE_DASH_MIN = 0.05;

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

// The points with repeats dropped, and the first one again at the end when
// closed. Repeats would give a segment with no direction.
function cleanPath(points, closed) {
  const path = [];
  for (const p of points) {
    if (!path.length || distance(path[path.length - 1], p) > MIN_LENGTH) {
      path.push(p);
    }
  }
  if (closed && path.length >= 3) {
    if (distance(path[path.length - 1], path[0]) <= MIN_LENGTH) path.pop();
    path.push(path[0]);
  }
  return path;
}

/**
 * Cut a path into its dashes, each a list of points that keeps the corners it
 * runs through. The first dash starts at the first point.
 */
export function splitDashes(path, dash, gap) {
  const cycle = dash + gap;
  const dashes = [];
  let current = [path[0]];
  let walked = 0; // distance to the start of the segment
  let index = 0; // cycle in progress
  let painting = true;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const length = distance(a, b);
    for (;;) {
      // From the cycle's index, not by adding up, so long lines do not drift.
      const next = index * cycle + (painting ? dash : cycle);
      if (next >= walked + length - MIN_LENGTH) break;
      const point = lerp(a, b, (next - walked) / length);
      if (painting) {
        current.push(point);
        dashes.push(current);
        current = null;
      } else {
        current = [point];
        index++;
      }
      painting = !painting;
    }
    if (painting) current.push(b);
    walked += length;
  }
  if (painting && current.length > 1) dashes.push(current);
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
    const r0 = add(a.x - sx, a.y, a.z - sz);
    const l0 = add(a.x + sx, a.y, a.z + sz);
    const r1 = add(b.x - sx, b.y, b.z - sz);
    const l1 = add(b.x + sx, b.y, b.z + sz);
    out.indices.push(r0, l0, r1, r1, l0, l1);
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

/**
 * Triangles for a painted line, facing up.
 *
 * @param {{x,y,z}[]} points
 * @param {object} options
 * @param {number} options.width full width of the line
 * @param {string} [options.pattern] one of LINE_PATTERNS; unknown is solid
 * @param {number} [options.dash] painted length
 * @param {number} [options.gap] length between dashes
 * @param {boolean} [options.closed] also paint from the last point to the first
 * @returns {{ positions: number[], indices: number[] }}
 */
export function buildPaintLine(points, options) {
  const { width, pattern = 'solid', closed = false } = options;
  const out = { positions: [], indices: [] };
  const path = cleanPath(points, closed);
  if (!(width > 0) || path.length < 2) return out;

  if (pattern === 'dashed') {
    const length = (value, fallback) =>
      Math.max(LINE_DASH_MIN, Number.isFinite(value) ? value : fallback);
    const dash = length(options.dash, LINE_DASH_DEFAULT);
    const gap = length(options.gap, LINE_GAP_DEFAULT);
    let total = 0;
    for (let i = 1; i < path.length; i++) {
      total += distance(path[i - 1], path[i]);
    }
    if (total / (dash + gap) <= MAX_DASHES) {
      for (const run of splitDashes(path, dash, gap)) {
        pushRun(out, run, width / 2, false);
      }
      return out;
    }
  }
  pushRun(out, path, width / 2, closed && path.length > 3);
  return out;
}
