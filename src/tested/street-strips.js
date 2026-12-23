/**
 * Strips along streets, flat or raised, and putting them on the ground. Shared by
 * the layer kinds that draw lines on streets: `street-heat` and `bike-lanes`.
 *
 * Strips are collected per mesh as `{ positions, indices, shades }`, here called
 * tiers. A chain is the strips that follow one another along a street, each
 * `{ tier, first, perPoint, offsets, pts }`: the `perPoint` vertices of point k
 * of `pts` ([x, z]) start at vertex `first + k * perPoint` of that tier and sit
 * `offsets` above the ground there.
 *
 * Pure module: no three, no DOM.
 */

// Sharpest corner a strip is widened for, as a multiple of its half width.
const MAX_MITER = 2;
const DOT_SIDES = 12;
// Raised shapes: how dark the sides are, and how far they go into the ground.
const SIDE_SHADE = 0.65;
const SINK_M = 1.5;

/** The same path ([x, z] points) with a point at least every `stepM` metres. */
export function densify(pts, stepM) {
  const out = [pts[0]];
  for (let k = 1; k < pts.length; k++) {
    const [x0, z0] = pts[k - 1];
    const [x1, z1] = pts[k];
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / stepM) || 1;
    for (let i = 1; i < n; i++) {
      out.push([x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n]);
    }
    out.push(pts[k]);
  }
  return out;
}

/** An empty tier for pushStrip() and pushDot(). */
export const createTier = () => ({ positions: [], indices: [], shades: [] });

/** A tier as typed arrays. */
export const packTier = ({ positions, indices, shades }) => ({
  positions: new Float32Array(positions),
  indices: new Uint32Array(indices),
  shades: new Float32Array(shades)
});

// Add the vertices of one point: `ring` is the outline's [x, z] there. Raised
// shapes repeat it for the sides, darker, down to below the bumps in the ground.
function pushRing(out, ring, rise) {
  const add = (y, shade) => {
    for (const [x, z] of ring) {
      out.positions.push(x, y, z);
      out.shades.push(shade);
    }
  };
  add(rise, 1);
  if (!rise) return ring.map(() => 0);
  add(rise, SIDE_SHADE);
  add(-SINK_M, SIDE_SHADE);
  return [rise, rise, -SINK_M].flatMap((y) => ring.map(() => y));
}

/**
 * Add a strip along `pts`, flat or raised `rise` metres.
 *
 * @returns {{ first, perPoint, offsets, pts }} what a chain needs to know
 */
export function pushStrip(out, pts, widthM, rise = 0) {
  const dirs = [];
  for (let k = 0; k < pts.length - 1; k++) {
    const dx = pts[k + 1][0] - pts[k][0];
    const dz = pts[k + 1][1] - pts[k][1];
    const len = Math.hypot(dx, dz);
    dirs.push([dx / len, dz / len]);
  }
  const first = out.positions.length / 3;
  let offsets;
  pts.forEach(([x, z], k) => {
    const a = dirs[Math.max(0, k - 1)];
    const b = dirs[Math.min(dirs.length - 1, k)];
    let tx = a[0] + b[0];
    let tz = a[1] + b[1];
    const len = Math.hypot(tx, tz);
    // A hairpin has no average direction: keep the incoming one.
    [tx, tz] = len > 1e-6 ? [tx / len, tz / len] : a;
    const cos = Math.max(tx * a[0] + tz * a[1], 1 / MAX_MITER);
    const half = widthM / 2 / cos;
    // Scene ground plane is x (north) / z (east); side = up × tangent.
    const ring = [
      [x - tz * half, z + tx * half],
      [x + tz * half, z - tx * half]
    ];
    offsets = pushRing(out, ring, rise);
  });
  const perPoint = offsets.length;
  const quad = (a, b, c, d) => out.indices.push(a, b, c, c, b, d);
  for (let k = 0; k < pts.length - 1; k++) {
    const l0 = first + k * perPoint;
    const l1 = l0 + perPoint;
    quad(l0, l1, l0 + 1, l1 + 1);
    if (rise) {
      quad(l0 + 4, l1 + 4, l0 + 2, l1 + 2);
      quad(l0 + 3, l1 + 3, l0 + 5, l1 + 5);
    }
  }
  if (rise) {
    const end = first + (pts.length - 1) * perPoint;
    quad(first + 2, first + 3, first + 4, first + 5);
    quad(end + 3, end + 2, end + 5, end + 4);
  }
  return { first, perPoint, offsets, pts };
}

/** Add a round dot, flat or raised. Returns the same as pushStrip(). */
export function pushDot(out, [x, z], widthM, rise = 0) {
  const first = out.positions.length / 3;
  const rim = Array.from({ length: DOT_SIDES }, (_, k) => {
    const a = (k / DOT_SIDES) * 2 * Math.PI;
    return [x + (Math.cos(a) * widthM) / 2, z + (Math.sin(a) * widthM) / 2];
  });
  const offsets = pushRing(out, [[x, z], ...rim], rise);
  const ring = DOT_SIDES + 1;
  for (let k = 0; k < DOT_SIDES; k++) {
    const a = first + 1 + k;
    const b = first + 1 + ((k + 1) % DOT_SIDES);
    out.indices.push(first, b, a);
    if (rise) {
      out.indices.push(a + ring, b + ring, a + 2 * ring);
      out.indices.push(a + 2 * ring, b + ring, b + 2 * ring);
    }
  }
  return { first, perPoint: offsets.length, offsets, pts: [[x, z]] };
}

/** Back to level ground at y = 0. */
export function flattenChain(tiers, chain) {
  placeChain(tiers, chain, () => 0);
}

// Write the y of a chain's vertices for the ground height at each point.
function placeChain(tiers, chain, groundAt) {
  let i = 0;
  for (const { tier, first, perPoint, offsets, pts } of chain) {
    const { positions } = tiers[tier];
    for (let k = 0; k < pts.length; k++, i++) {
      const ground = groundAt(i);
      for (let v = 0; v < perPoint; v++) {
        positions[(first + k * perPoint + v) * 3 + 1] = ground + offsets[v];
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Draping
// ---------------------------------------------------------------------------

// Steeper than nearly any street, gentler than the side of a tree or a truck.
const MAX_GRADE = 0.2;
// How far to each side of the centre line the ground is also measured.
const SIDE_M = 3;

/**
 * Road heights from surface heights measured along a street. The surface is a
 * photogrammetry skin, so a tree or a truck over the road reads as a bump. Each
 * height is lowered to what a road of MAX_GRADE could reach from the points
 * around it, which cuts bumps down and leaves hills alone. NaN (no surface
 * there) takes the nearest measured height. In place; false if all are NaN.
 *
 * @param {number[]} heights
 * @param {number[]} along distance of each point along the street, metres
 */
export function roadProfile(heights, along) {
  const n = heights.length;
  const measured = heights.map(Number.isFinite);
  if (!measured.includes(true)) return false;
  const reach = (i, j) =>
    heights[j] + MAX_GRADE * Math.abs(along[i] - along[j]);
  for (let i = 0; i < n; i++) if (!measured[i]) heights[i] = Infinity;
  for (let i = 1; i < n; i++) {
    heights[i] = Math.min(heights[i], reach(i, i - 1));
  }
  for (let i = n - 2; i >= 0; i--) {
    heights[i] = Math.min(heights[i], reach(i, i + 1));
  }
  // Unmeasured points: level with the nearest measured one.
  const nearest = heights.map((_, i) => (measured[i] ? i : -1));
  for (let i = 1; i < n; i++) if (nearest[i] < 0) nearest[i] = nearest[i - 1];
  for (let i = n - 1, next = -1; i >= 0; i--) {
    if (measured[i]) next = i;
    else if (
      next >= 0 &&
      (nearest[i] < 0 || along[next] - along[i] < along[i] - along[nearest[i]])
    ) {
      nearest[i] = next;
    }
  }
  const road = heights.slice();
  for (let i = 0; i < n; i++) heights[i] = road[nearest[i]];
  return true;
}

/**
 * Where drapeChain() needs the ground's height: three places per point of the
 * chain, on the centre line and to each side of it, as [x, z, x, z, ...].
 */
export function groundPoints(chain) {
  const out = [];
  for (const { pts } of chain) {
    pts.forEach(([x, z], k) => {
      const a = pts[Math.max(0, k - 1)];
      const b = pts[Math.min(pts.length - 1, k + 1)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || Infinity;
      const sx = (-(b[1] - a[1]) / len) * SIDE_M;
      const sz = ((b[0] - a[0]) / len) * SIDE_M;
      out.push(x, z, x + sx, z + sz, x - sx, z - sz);
    });
  }
  return out;
}

/**
 * Put one chain on the ground: writes the y of its
 * vertices in `tiers[].positions`.
 *
 * @param {ArrayLike<number>} ground surface height at each of groundPoints(),
 *   NaN where there is none
 * @returns {boolean} false, and nothing written, where no ground was found
 */
export function drapeChain(tiers, chain, ground) {
  const heights = [];
  const along = [];
  let distance = 0;
  let last = null;
  for (const { pts } of chain) {
    for (const pt of pts) {
      if (last) distance += Math.hypot(pt[0] - last[0], pt[1] - last[1]);
      last = pt;
      along.push(distance);
      const at = heights.length * 3;
      const found = [ground[at], ground[at + 1], ground[at + 2]].filter(
        Number.isFinite
      );
      heights.push(found.length ? Math.min(...found) : NaN);
    }
  }
  if (!roadProfile(heights, along)) return false;
  placeChain(tiers, chain, (i) => heights[i]);
  return true;
}

const SAMPLER_CELL_M = 8;
const cellKey = (i, j) => i * 1e6 + j;

/**
 * Height of the topmost surface over many points at once. Going through the
 * surface's triangles one time is far cheaper than a raycast per point.
 *
 * @param {ArrayLike<number>} points [x, z, x, z, ...]
 */
export function createSurfaceSampler(points) {
  const heights = new Float64Array(points.length / 2).fill(NaN);
  const cells = new Map();
  for (let p = 0; p < heights.length; p++) {
    const key = cellKey(
      Math.floor(points[p * 2] / SAMPLER_CELL_M),
      Math.floor(points[p * 2 + 1] / SAMPLER_CELL_M)
    );
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(p);
  }
  return {
    heights,
    addTriangle(ax, ay, az, bx, by, bz, cx, cy, cz) {
      const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(area) < 1e-9) return;
      const i1 = Math.floor(Math.max(ax, bx, cx) / SAMPLER_CELL_M);
      const j0 = Math.floor(Math.min(az, bz, cz) / SAMPLER_CELL_M);
      const j1 = Math.floor(Math.max(az, bz, cz) / SAMPLER_CELL_M);
      for (
        let i = Math.floor(Math.min(ax, bx, cx) / SAMPLER_CELL_M);
        i <= i1;
        i++
      ) {
        for (let j = j0; j <= j1; j++) {
          const inCell = cells.get(cellKey(i, j));
          if (!inCell) continue;
          for (const p of inCell) {
            const x = points[p * 2] - ax;
            const z = points[p * 2 + 1] - az;
            const v = (x * (cz - az) - (cx - ax) * z) / area;
            const w = ((bx - ax) * z - x * (bz - az)) / area;
            if (v < 0 || w < 0 || v + w > 1) continue;
            const y = ay + v * (by - ay) + w * (cy - ay);
            if (!(heights[p] >= y)) heights[p] = y;
          }
        }
      }
    }
  };
}
