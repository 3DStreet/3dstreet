/**
 * `bike-lanes` model: bike lanes as lines, each in a class by how well it is
 * protected from traffic. The first source is Bike Bureau's per-city extract
 * of OpenStreetMap.
 *
 * The normalized model is a list of lanes:
 *
 *   { lane: index into LANE_CLASSES, points: Float64Array [lon, lat, ...] }
 *
 * Pure module: no three, no DOM.
 */
import { createTier, densify, packTier, pushStrip } from './street-strips.js';

/**
 * Least protected first: where two cross, the better one is drawn on top. The
 * colours are Bike Bureau's own as they show on its map, paler than the reports
 * drawn over them.
 */
export const LANE_CLASSES = [
  { id: 'painted', label: 'Painted', color: '#f3cf6b' },
  { id: 'protected', label: 'Protected (posts or a buffer)', color: '#7f9cec' },
  { id: 'separated', label: 'Separated path', color: '#6cc78d' }
];

const classIndex = new Map(LANE_CLASSES.map(({ id }, i) => [id, i]));

/** Files of an index that reach within `radiusM` of a place. */
function citiesNear(index, longitude, latitude, radiusM) {
  const dLat = radiusM / 111000;
  const dLon = dLat / Math.max(0.01, Math.cos((latitude * Math.PI) / 180));
  return index
    .filter(
      ({ bbox: [west, south, east, north] }) =>
        west <= longitude + dLon &&
        east >= longitude - dLon &&
        south <= latitude + dLat &&
        north >= latitude - dLat
    )
    .map(({ file }) => file);
}

/**
 * Lanes of one city's GeoJSON: LineStrings with the class in `properties.c`.
 * Classes not drawn are left out: `shared` is a bike painted on a car lane.
 */
function parseBikeBureauCity(geojson) {
  const lanes = [];
  for (const { properties, geometry } of geojson.features) {
    const lane = classIndex.get(properties?.c);
    if (lane === undefined || geometry?.type !== 'LineString') continue;
    lanes.push({
      lane,
      points: Float64Array.from(geometry.coordinates.flat())
    });
  }
  return lanes;
}

const BIKE_LANE_FORMATS = {
  'bike-bureau-lanes-geojson@1': {
    index: 'index.json',
    filesNear: citiesNear,
    parse: parseBikeBureauCity
  }
};

export function getBikeLaneFormat(format) {
  const adapter = BIKE_LANE_FORMATS[format];
  if (!adapter) throw new Error(`unknown bike-lanes format ${format}`);
  return adapter;
}

/**
 * Join lines end to end where exactly two of them meet. OSM cuts a street into
 * many ways; joined, their strips have no notches and follow the ground as one.
 *
 * @param {Array<Array<[x, z]>>} lines
 */
export function joinLines(lines) {
  const key = ([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}`;
  const ends = new Map();
  lines.forEach((pts, i) => {
    for (const end of [pts[0], pts[pts.length - 1]]) {
      const k = key(end);
      if (!ends.has(k)) ends.set(k, []);
      ends.get(k).push(i);
    }
  });
  const used = new Set();
  // Follow the lines on from the last point of `pts`.
  const extend = (pts) => {
    for (;;) {
      const k = key(pts[pts.length - 1]);
      const meeting = ends.get(k);
      const next = meeting.length === 2 && meeting.find((i) => !used.has(i));
      if (next === false || next === undefined) return pts;
      used.add(next);
      const line = lines[next];
      const forward = key(line[0]) === k;
      pts.push(...(forward ? line : line.slice().reverse()).slice(1));
    }
  };
  const out = [];
  lines.forEach((pts, i) => {
    if (used.has(i)) return;
    used.add(i);
    out.push(extend(extend(pts.slice()).reverse()));
  });
  return out;
}

/**
 * Flat strips for the lanes within `radius` metres of the scene origin, one
 * mesh's worth of arrays per lane class.
 *
 * @param {(lon, lat) => [north, up, east]} toScene
 * @returns {{ tiers: Array<{ positions, indices }>, chains, lanes }}
 *   `tiers` lines up with LANE_CLASSES; chains are described in
 *   street-strips.js.
 */
export function buildBikeLanes(
  model,
  toScene,
  { radius, widthM, stepM, heightM = 0 }
) {
  const lines = LANE_CLASSES.map(() => []);
  let lanes = 0;
  for (const { lane, points } of model.lanes) {
    let near = false;
    const pts = [];
    for (let i = 0; i < points.length; i += 2) {
      const [x, , z] = toScene(points[i], points[i + 1]);
      if (Math.hypot(x, z) <= radius) near = true;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(x - last[0], z - last[1]) > 0.1) pts.push([x, z]);
    }
    if (!near || pts.length < 2) continue;
    lanes++;
    lines[lane].push(pts);
  }
  const chains = [];
  const tiers = lines.map((classLines, tier) => {
    const out = createTier();
    for (const line of joinLines(classLines)) {
      const pts = densify(line, stepM);
      chains.push([{ tier, ...pushStrip(out, pts, widthM, heightM) }]);
    }
    return packTier(out);
  });
  return { tiers, chains, lanes };
}
