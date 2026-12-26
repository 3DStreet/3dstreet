/**
 * Public transit feeds the relay (transit.js) serves, and turning an agency's
 * GTFS archive into the few facts a map needs. Adding an agency is one entry
 * here and one in src/tested/geo-data-sources.js. Doc: docs/transit-layers.md.
 */

const zlib = require('zlib');

/**
 * `vehicles`: a GTFS Realtime VehiclePositions feed. `keyParam` and `keyEnv`:
 * the query parameter for its API key and the secret that holds it.
 * `refreshS`: how often it may be fetched; every visitor shares one fetch.
 * `gtfs`: the agency's static GTFS zip.
 */
const TRANSIT_FEEDS = {
  'sf-muni': {
    vehicles: 'https://api.511.org/transit/vehiclepositions?agency=SF',
    keyParam: 'api_key',
    keyEnv: 'TRANSIT_511_API_KEY',
    // 511.org allows 60 requests an hour per key, for all its agencies together.
    refreshS: 65,
    gtfs: 'https://muni-gtfs.apps.sfmta.com/data/muni_gtfs-current.zip'
  },
  'boston-mbta': {
    vehicles: 'https://cdn.mbta.com/realtime/VehiclePositions.pb',
    refreshS: 15,
    gtfs: 'https://cdn.mbta.com/MBTA_GTFS.zip'
  }
};

// Shapes with fewer than this share of a route's trips in a direction are
// left out: short turns and depot runs, drawn over the main line anyway.
const MIN_TRIP_SHARE = 0.1;
// Coordinates are stored in 1e-5 degrees, about a metre.
const PRECISION = 1e5;
const SIMPLIFY_M = 3;
const FETCH_TIMEOUT_MS = 20 * 1000;
// Positions older than this are not worth showing.
const MAX_AGE_MS = 5 * 60 * 1000;

const feedKey = (feed) => {
  const key = feed.keyEnv && process.env[feed.keyEnv];
  return key && key !== 'none' ? key : null;
};

async function download (url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  // Never put the URL in an error: it can hold the key.
  if (!response.ok) throw new Error(`upstream answered HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

/**
 * The feed's latest positions, fetched at most every `refreshS` seconds
 * however many ask, and the ones before them: in protobuf two messages one
 * after the other are one message with the entities of both, so a visitor has
 * two positions per vehicle, and movement, from the first response.
 */
function createVehicleCache ({ fetchFeed = download, now = Date.now } = {}) {
  const states = new Map();
  return async function latest (id, feed) {
    if (!states.has(id)) states.set(id, { recent: [], triedAt: -Infinity, pending: null });
    const state = states.get(id);
    if (!state.pending && now() - state.triedAt >= feed.refreshS * 1000) {
      state.triedAt = now();
      let url = feed.vehicles;
      if (feed.keyParam) {
        url += `${url.includes('?') ? '&' : '?'}${feed.keyParam}=${encodeURIComponent(feedKey(feed))}`;
      }
      state.pending = fetchFeed(url)
        .then((bytes) => {
          state.recent = [...state.recent.slice(-1), { bytes, at: now() }];
        })
        .catch((error) => console.error(`transit ${id}: vehicles failed:`, error.message))
        .finally(() => {
          state.pending = null;
        });
    }
    if (state.pending) await state.pending;
    const fresh = state.recent.filter(({ at }) => now() - at < MAX_AGE_MS);
    return fresh.length ? Buffer.concat(fresh.map(({ bytes }) => bytes)) : null;
  };
}

/** Named files of a zip archive, as text. Missing ones are left out. */
function readZip (buffer, names) {
  // The end record is in the last 64 KB, after an optional comment.
  const end = buffer.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0) throw new Error('not a zip archive');
  const files = {};
  let at = buffer.readUInt32LE(end + 16);
  for (let i = buffer.readUInt16LE(end + 10); i > 0; i--) {
    const method = buffer.readUInt16LE(at + 10);
    const size = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28);
    const header = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    if (names.includes(name)) {
      const start = header + 30 + buffer.readUInt16LE(header + 26) + buffer.readUInt16LE(header + 28);
      const data = buffer.subarray(start, start + size);
      files[name] = (method === 0 ? data : zlib.inflateRawSync(data)).toString('utf8');
    }
    at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
  }
  return files;
}

function splitCsvLine (line) {
  if (!line.includes('"')) return line.split(',');
  const out = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"' && quoted && line[i + 1] === '"') {
      field += '"';
      i++;
    } else if (c === '"') quoted = !quoted;
    else if (c === ',' && !quoted) {
      out.push(field);
      field = '';
    } else field += c;
  }
  out.push(field);
  return out;
}

/** Calls `onRow(get)` for each row, where `get(column)` is '' if missing. */
function eachRow (text, onRow) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const columns = new Map(splitCsvLine(lines[0]).map((name, i) => [name.trim(), i]));
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const cells = splitCsvLine(lines[i]);
    onRow((name) => (cells[columns.get(name)] || '').trim());
  }
}

/** Douglas-Peucker on [lat, lon] points. */
function simplify (points, toleranceM) {
  const kLat = 111320;
  const kLon = kLat * Math.cos((points[0][0] * Math.PI) / 180);
  const keep = new Set([0, points.length - 1]);
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const ax = points[a][1] * kLon;
    const ay = points[a][0] * kLat;
    const dx = points[b][1] * kLon - ax;
    const dy = points[b][0] * kLat - ay;
    const length2 = dx * dx + dy * dy;
    let worst = toleranceM;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = points[i][1] * kLon - ax;
      const py = points[i][0] * kLat - ay;
      const t = length2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / length2)) : 0;
      const off = Math.hypot(px - t * dx, py - t * dy);
      if (off > worst) {
        worst = off;
        at = i;
      }
    }
    if (at > 0) {
      keep.add(at);
      stack.push([a, at], [at, b]);
    }
  }
  return points.filter((_, i) => keep.has(i));
}

/** [lat, lon] points as one list of integer steps: lat, lon, dLat, dLon, ... */
function encodePoints (points) {
  const out = [];
  let lat = 0;
  let lon = 0;
  for (const point of points) {
    const nextLat = Math.round(point[0] * PRECISION);
    const nextLon = Math.round(point[1] * PRECISION);
    out.push(nextLat - lat, nextLon - lon);
    lat = nextLat;
    lon = nextLon;
  }
  return out;
}

const countUp = (map, key) => map.set(key, (map.get(key) || 0) + 1);
const mostCommon = (map) => [...map].sort((a, b) => b[1] - a[1])[0][0];

/**
 * An agency's routes and the lines its vehicles follow:
 *   { routes: [{ id, name, type, color }],
 *     shapes: [{ route, direction, headsign, points }] }
 * `type` is GTFS's route_type, `route` an index into routes.
 */
function buildTransitRoutes (zip) {
  const files = readZip(zip, ['routes.txt', 'trips.txt', 'shapes.txt']);
  for (const name of ['routes.txt', 'trips.txt', 'shapes.txt']) {
    if (!files[name]) throw new Error(`GTFS archive has no ${name}`);
  }
  // Trips per route, direction and shape.
  const groups = new Map();
  eachRow(files['trips.txt'], (get) => {
    const shape = get('shape_id');
    if (!shape) return;
    const key = JSON.stringify([get('route_id'), Number(get('direction_id')) || 0]);
    if (!groups.has(key)) groups.set(key, new Map());
    const shapes = groups.get(key);
    if (!shapes.has(shape)) shapes.set(shape, { trips: 0, headsigns: new Map() });
    shapes.get(shape).trips++;
    countUp(shapes.get(shape).headsigns, get('trip_headsign'));
  });
  const wanted = [];
  for (const [key, shapes] of groups) {
    const [routeId, direction] = JSON.parse(key);
    const total = [...shapes.values()].reduce((sum, { trips }) => sum + trips, 0);
    const most = Math.max(...[...shapes.values()].map(({ trips }) => trips));
    for (const [shapeId, { trips, headsigns }] of shapes) {
      if (trips < total * MIN_TRIP_SHARE && trips < most) continue;
      wanted.push({ routeId, direction, shapeId, headsign: mostCommon(headsigns) });
    }
  }
  const lines = new Map(wanted.map(({ shapeId }) => [shapeId, []]));
  eachRow(files['shapes.txt'], (get) => {
    const line = lines.get(get('shape_id'));
    if (!line) return;
    line.push([Number(get('shape_pt_lat')), Number(get('shape_pt_lon')), Number(get('shape_pt_sequence'))]);
  });
  const routes = [];
  const routeIndex = new Map();
  eachRow(files['routes.txt'], (get) => {
    const id = get('route_id');
    if (!wanted.some(({ routeId }) => routeId === id)) return;
    routeIndex.set(id, routes.length);
    const color = get('route_color');
    routes.push({
      id,
      name: get('route_short_name') || get('route_long_name') || id,
      type: Number(get('route_type')),
      ...(/^[0-9a-f]{6}$/i.test(color) && { color: `#${color.toLowerCase()}` })
    });
  });
  const shapes = [];
  for (const { routeId, direction, shapeId, headsign } of wanted) {
    const route = routeIndex.get(routeId);
    const line = lines.get(shapeId).sort((a, b) => a[2] - b[2]);
    if (route === undefined || line.length < 2) continue;
    shapes.push({ route, direction, headsign, points: encodePoints(simplify(line, SIMPLIFY_M)) });
  }
  return { version: 1, routes, shapes };
}

module.exports = { TRANSIT_FEEDS, buildTransitRoutes, createVehicleCache, download, feedKey };
