/**
 * `street-heat` model: counts of something reported along streets (blocked
 * bike lanes, crashes), one row per short piece of street. The first source is
 * Bike Bureau's CSV export (#2266).
 *
 * The normalized `StreetHeat` model is a list of pieces:
 *
 *   { streetId, index, points: Float64Array [lon, lat, ...], counts }
 *
 * `counts` has one number per period (HEAT_PERIODS). A piece with one point is
 * a report that matched no street; it has a place but no direction.
 *
 * Pure module: no three, no DOM.
 */

/** Time windows a piece is counted over, as of when the source was built. */
export const HEAT_PERIODS = ['all', 'year', 'month', 'week'];

/** Lengths (m) the streets are cut into, as option values. */
export const HEAT_PIECE_LENGTHS = ['25', '50', '100', '200', '400'];

/** Fewest reports on a 25 m piece for each tier, and its colour, coolest first. */
export const HEAT_TIERS = [
  { min: 1, color: '#fd8d3c' },
  { min: 2, color: '#f03b20' },
  { min: 5, color: '#bd0026' },
  { min: 10, color: '#67000d' }
];

/**
 * Fewest reports for a tier on a piece this long. It grows with the square root
 * of the length, as on Bike Bureau's own map, so that long pieces don't all
 * land in the top tier.
 */
export function tierMin(tier, lengthM = 25) {
  if (tier === 0) return HEAT_TIERS[0].min;
  return Math.round(HEAT_TIERS[tier].min * Math.sqrt(lengthM / 25));
}

/** Tier index for a count, or -1 when there is nothing to draw. */
export function heatTier(count, lengthM = 25) {
  let tier = -1;
  while (tier + 1 < HEAT_TIERS.length && count >= tierMin(tier + 1, lengthM)) {
    tier++;
  }
  return tier;
}

// ---------------------------------------------------------------------------
// Format adapters: raw file → StreetHeat
// ---------------------------------------------------------------------------

/** Rows of an RFC 4180 CSV as arrays of strings. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') field += text[++i];
      else quoted = false;
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (c !== '\r') {
      field += c;
    }
  }
  if (field || row.length) rows.push([...row, field]);
  return rows;
}

/** Coordinates of a WKT POINT or LINESTRING as [lon, lat, ...], else null. */
export function parseWktPoints(wkt) {
  const match = /^\s*(POINT|LINESTRING)\s*\(([^()]*)\)\s*$/i.exec(wkt || '');
  if (!match) return null;
  const pairs = match[2].split(',').map((p) => p.trim().split(/\s+/));
  const points = Float64Array.from(
    pairs.flatMap((p) => p.slice(0, 2)),
    Number
  );
  const isPoint = match[1].toUpperCase() === 'POINT';
  if (
    pairs.some((p) => p.length < 2) ||
    !points.every(Number.isFinite) ||
    (isPoint ? pairs.length !== 1 : pairs.length < 2)
  ) {
    return null;
  }
  return points;
}

const BIKE_BUREAU_COLUMNS = [
  'street_id',
  'piece_id',
  'wkt',
  ...HEAT_PERIODS.map((p) => `reports_${p}`)
];

/** Bike Bureau's export: loudbicycle.com/bb/heat-data/export/README.txt. */
function parseBikeBureau(text) {
  const [header = [], ...rows] = parseCsv(text);
  const column = {};
  for (const name of BIKE_BUREAU_COLUMNS) {
    column[name] = header.indexOf(name);
    if (column[name] < 0) throw new Error(`missing column ${name}`);
  }
  const pieces = [];
  for (const row of rows) {
    const points = parseWktPoints(row[column.wkt]);
    if (!points) continue;
    const counts = {};
    for (const period of HEAT_PERIODS) {
      counts[period] = Number(row[column[`reports_${period}`]]) || 0;
    }
    pieces.push({
      streetId: row[column.street_id],
      // "everett-ma/291/13": the 13th piece along street everett-ma/291.
      index: Number(row[column.piece_id].split('/')[2] ?? NaN),
      points,
      counts
    });
  }
  return { pieces };
}

const STREET_HEAT_FORMATS = {
  'bike-bureau-heat-csv@1': {
    file: (lengthM) =>
      lengthM === 25
        ? 'bike-bureau-heat.csv'
        : `bike-bureau-heat-${lengthM}m.csv`,
    parse: parseBikeBureau
  }
};

export function getStreetHeatFormat(format) {
  const adapter = STREET_HEAT_FORMATS[format];
  if (!adapter) throw new Error(`unknown street-heat format ${format}`);
  return adapter;
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

// Sharpest corner a strip is widened for, as a multiple of its half width.
const MAX_MITER = 2;
const DOT_SIDES = 12;

/** The same path with a point at least every `stepM` metres. */
function densify(pts, stepM) {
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

function pushStrip(out, pts, widthM) {
  const dirs = [];
  for (let k = 0; k < pts.length - 1; k++) {
    const dx = pts[k + 1][0] - pts[k][0];
    const dz = pts[k + 1][1] - pts[k][1];
    const len = Math.hypot(dx, dz);
    dirs.push([dx / len, dz / len]);
  }
  const base = out.positions.length / 3;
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
    out.positions.push(x - tz * half, 0, z + tx * half);
    out.positions.push(x + tz * half, 0, z - tx * half);
  });
  for (let k = 0; k < pts.length - 1; k++) {
    const l0 = base + k * 2;
    out.indices.push(l0, l0 + 2, l0 + 1, l0 + 1, l0 + 2, l0 + 3);
  }
}

function pushDot(out, [x, z], widthM) {
  const base = out.positions.length / 3;
  out.positions.push(x, 0, z);
  for (let k = 0; k < DOT_SIDES; k++) {
    const a = (k / DOT_SIDES) * 2 * Math.PI;
    out.positions.push(
      x + (Math.cos(a) * widthM) / 2,
      0,
      z + (Math.sin(a) * widthM) / 2
    );
    out.indices.push(base, base + 1 + ((k + 1) % DOT_SIDES), base + 1 + k);
  }
}

/**
 * Flat strips (and dots for reports with no street) within `radius` metres of
 * the scene origin, one mesh's worth of arrays per tier. y is 0: the source has
 * no heights, and following the earth's curve instead would sink the strips
 * under the flat base maps. `chains` is what drapeChain() needs to put them on
 * the ground.
 *
 * @param {(lon, lat) => [north, up, east]} toScene
 * @returns {{ tiers: Array<{ positions, indices }>, chains, pieces, reports }}
 *   `tiers` lines up with HEAT_TIERS. A chain is the strips that follow one
 *   another along a street, each `{ tier, first, perPoint, pts }`: the
 *   `perPoint` vertices of point k start at vertex `first + k * perPoint`.
 */
export function buildStreetHeat(
  model,
  toScene,
  { radius, period, widthM, lengthM = 25, stepM = Infinity }
) {
  const tiers = HEAT_TIERS.map(() => ({ positions: [], indices: [] }));
  const chains = [];
  let pieces = 0;
  let reports = 0;
  // The strip being extended: consecutive pieces of one street in one tier are
  // drawn as one, so bends between them have no notches.
  let run = null;
  const flush = () => {
    if (run) {
      const { tier } = run;
      const pts = densify(run.pts, stepM);
      const first = tiers[tier].positions.length / 3;
      pushStrip(tiers[tier], pts, widthM);
      run.chain.push({ tier, first, perPoint: 2, pts });
    }
    run = null;
  };

  for (const piece of model.pieces) {
    const count = piece.counts[period];
    // A report with no street is a 25 m piece at every length.
    const isDot = piece.points.length === 2;
    const tier = heatTier(count, isDot ? 25 : lengthM);
    if (tier < 0) continue;
    const pts = [];
    for (let i = 0; i < piece.points.length; i += 2) {
      const [x, , z] = toScene(piece.points[i], piece.points[i + 1]);
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(x - last[0], z - last[1]) > 1e-3) {
        pts.push([x, z]);
      }
    }
    // Pieces are short, so whole pieces in or out is precise enough.
    if (!pts.some(([x, z]) => Math.hypot(x, z) <= radius)) continue;
    pieces++;
    reports += count;
    if (pts.length === 1) {
      const first = tiers[tier].positions.length / 3;
      chains.push([{ tier, first, perPoint: DOT_SIDES + 1, pts }]);
      pushDot(tiers[tier], pts[0], widthM);
      continue;
    }
    const end = run?.pts[run.pts.length - 1];
    const follows =
      run &&
      run.streetId === piece.streetId &&
      run.index + 1 === piece.index &&
      Math.hypot(end[0] - pts[0][0], end[1] - pts[0][1]) < 0.1;
    if (follows && run.tier === tier) {
      run.pts.push(...pts.slice(1));
      run.index = piece.index;
    } else {
      const chain = follows ? run.chain : [];
      if (!follows) chains.push(chain);
      flush();
      run = { tier, streetId: piece.streetId, index: piece.index, pts, chain };
    }
  }
  flush();

  return {
    tiers: tiers.map(({ positions, indices }) => ({
      positions: new Float32Array(positions),
      indices: new Uint32Array(indices)
    })),
    chains,
    pieces,
    reports
  };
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
 * Put one chain from buildStreetHeat() on the ground: writes the y of its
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
  let i = 0;
  for (const { tier, first, perPoint, pts } of chain) {
    const { positions } = tiers[tier];
    for (let k = 0; k < pts.length; k++, i++) {
      for (let v = 0; v < perPoint; v++) {
        positions[(first + k * perPoint + v) * 3 + 1] = heights[i];
      }
    }
  }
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
