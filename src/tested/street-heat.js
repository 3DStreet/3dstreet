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

/** Fewest reports on a piece for each tier, and its colour, coolest first. */
export const HEAT_TIERS = [
  { min: 1, color: '#fd8d3c' },
  { min: 2, color: '#f03b20' },
  { min: 5, color: '#bd0026' },
  { min: 10, color: '#67000d' }
];

/** Tier index for a count, or -1 when there is nothing to draw. */
export function heatTier(count) {
  let tier = -1;
  while (tier + 1 < HEAT_TIERS.length && count >= HEAT_TIERS[tier + 1].min) {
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
    file: 'bike-bureau-heat.csv',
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
 * under the flat base maps.
 *
 * @param {(lon, lat) => [north, up, east]} toScene
 * @returns {{ tiers: Array<{ positions, indices }>, pieces, reports }}
 *   `tiers` lines up with HEAT_TIERS.
 */
export function buildStreetHeat(model, toScene, { radius, period, widthM }) {
  const tiers = HEAT_TIERS.map(() => ({ positions: [], indices: [] }));
  let pieces = 0;
  let reports = 0;
  // The strip being extended: consecutive pieces of one street in one tier are
  // drawn as one, so bends between them have no notches.
  let run = null;
  const flush = () => {
    if (run) pushStrip(tiers[run.tier], run.pts, widthM);
    run = null;
  };

  for (const piece of model.pieces) {
    const count = piece.counts[period];
    const tier = heatTier(count);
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
      pushDot(tiers[tier], pts[0], widthM);
      continue;
    }
    const end = run?.pts[run.pts.length - 1];
    if (
      run &&
      run.tier === tier &&
      run.streetId === piece.streetId &&
      run.index + 1 === piece.index &&
      Math.hypot(end[0] - pts[0][0], end[1] - pts[0][1]) < 0.1
    ) {
      run.pts.push(...pts.slice(1));
      run.index = piece.index;
    } else {
      flush();
      run = { tier, streetId: piece.streetId, index: piece.index, pts };
    }
  }
  flush();

  return {
    tiers: tiers.map(({ positions, indices }) => ({
      positions: new Float32Array(positions),
      indices: new Uint32Array(indices)
    })),
    pieces,
    reports
  };
}
