/**
 * `transit` model: an agency's routes and where its vehicles are, from GTFS
 * and GTFS Realtime as served by public/functions/transit.js.
 *
 * Agencies report a vehicle every 10 to 90 seconds. To show movement without
 * making it up, vehicles are drawn a fixed delay behind the clock, between two
 * reports that both exist, along the route's shape. A vehicle with no newer
 * report waits where it was last seen; nothing is extrapolated.
 *
 * Ground positions are [x (north), z (east)] in metres, times are seconds
 * (Unix). Pure module: no three, no DOM. Doc: docs/transit-layers.md.
 */
import { PbfReader } from 'pbf';

const PRECISION = 1e5;
// A report farther than this from its route's line is off route: a detour, or
// a shape the archive lacks.
const ON_ROUTE_M = 45;
// Metres a line heading the other way counts as farther away: many routes go
// out and back on the same street.
const WRONG_WAY_M = 60;
// Metres of GPS noise that may look like driving backwards.
const JITTER_M = 60;
// Faster than any transit vehicle; a jump, not a move.
const MAX_SPEED = 45;
const MAX_REPORTS = 6;
/** Seconds without a report after which a vehicle is no longer shown. */
export const LOST_AFTER_S = 300;

// --- GTFS Realtime ----------------------------------------------------------

const readTrip = (tag, out, pbf) => {
  if (tag === 1) out.tripId = pbf.readString();
  else if (tag === 5) out.routeId = pbf.readString();
  else if (tag === 6) out.direction = pbf.readVarint();
};
const readPosition = (tag, out, pbf) => {
  if (tag === 1) out.latitude = pbf.readFloat();
  else if (tag === 2) out.longitude = pbf.readFloat();
  else if (tag === 3) out.bearing = pbf.readFloat();
};
const readDescriptor = (tag, out, pbf) => {
  if (tag === 1) out.id = pbf.readString();
};
const readVehicle = (tag, out, pbf) => {
  if (tag === 1) pbf.readMessage(readTrip, out);
  else if (tag === 2) pbf.readMessage(readPosition, out);
  else if (tag === 5) out.time = pbf.readVarint();
  else if (tag === 8) pbf.readMessage(readDescriptor, out);
};
const readEntity = (tag, out, pbf) => {
  if (tag === 1) out.entityId = pbf.readString();
  else if (tag === 2) out.deleted = pbf.readBoolean();
  else if (tag === 4) out.vehicle = pbf.readMessage(readVehicle, {});
};
const readHeader = (tag, out, pbf) => {
  if (tag === 3) out.time = pbf.readVarint();
};

/**
 * Vehicle reports of a VehiclePositions feed, or of several one after another
 * (the relay sends the last two). A report without a time of its own takes
 * that of the header before it.
 *
 * @param {Uint8Array} bytes
 * @returns {Array<{ id, time, latitude, longitude, bearing?, routeId?,
 *   direction?, tripId? }>}
 */
export function decodeVehicles(bytes) {
  const reports = [];
  const header = { time: 0 };
  new PbfReader(bytes).readFields((tag, _, pbf) => {
    if (tag === 1) pbf.readMessage(readHeader, header);
    else if (tag === 2) {
      const { entityId, deleted, vehicle } = pbf.readMessage(readEntity, {});
      if (deleted || !vehicle) return;
      const { latitude, longitude } = vehicle;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
      // Vehicles without a fix are reported at 0, 0.
      if (!latitude && !longitude) return;
      reports.push({
        ...vehicle,
        id: vehicle.id || entityId,
        time: vehicle.time || header.time
      });
    }
  }, null);
  return reports;
}

// --- Routes -----------------------------------------------------------------

/** A shape's points as [lon, lat, ...] from the relay's integer steps. */
export function decodePoints(steps) {
  const out = new Float64Array(steps.length);
  let lat = 0;
  let lon = 0;
  for (let i = 0; i < steps.length; i += 2) {
    lat += steps[i];
    lon += steps[i + 1];
    out[i] = lon / PRECISION;
    out[i + 1] = lat / PRECISION;
  }
  return out;
}

/** A line vehicles follow: its points and how far along it each one is. */
export function createPath(pts, route = 0, direction = 0) {
  const along = [0];
  for (let i = 1; i < pts.length; i++) {
    along.push(
      along[i - 1] +
        Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    );
  }
  return { route, direction, pts, along, length: along[along.length - 1] };
}

/**
 * The routes' shapes as paths in the scene.
 *
 * @param {(lon, lat) => [north, up, east]} toScene
 */
export function buildPaths({ shapes }, toScene) {
  const paths = [];
  for (const { route, direction, points } of shapes) {
    const lonLat = decodePoints(points);
    const pts = [];
    for (let i = 0; i < lonLat.length; i += 2) {
      const [x, , z] = toScene(lonLat[i], lonLat[i + 1]);
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(x - last[0], z - last[1]) > 0.1) pts.push([x, z]);
    }
    if (pts.length > 1) paths.push(createPath(pts, route, direction));
  }
  return paths;
}

/**
 * Pieces of a path inside `radius` of the origin, none longer than `maxM`:
 * what is drawn, and what is put on the ground separately.
 *
 * @returns {Array<{ from: number, to: number }>} metres along the path
 */
export function cutPath(path, radius, maxM) {
  const pieces = [];
  let from = null;
  const inside = ([x, z]) => Math.hypot(x, z) <= radius;
  for (let i = 1; i < path.pts.length; i++) {
    if (!inside(path.pts[i - 1]) || !inside(path.pts[i])) {
      from = null;
      continue;
    }
    if (from === null || path.along[i] - from > maxM) {
      from = path.along[i - 1];
      pieces.push({ from, to: path.along[i] });
    } else pieces[pieces.length - 1].to = path.along[i];
  }
  return pieces;
}

/** Points of a path between two distances that are at points of it. */
export function pathSlice(path, { from, to }) {
  return path.pts.filter(
    (_, i) => path.along[i] >= from && path.along[i] <= to
  );
}

/** Where a path is `s` metres along, and which way it goes there (radians). */
export function pointOnPath({ pts, along, length }, s) {
  const at = Math.max(0, Math.min(length, s));
  let lo = 0;
  let hi = along.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (along[mid] <= at) lo = mid;
    else hi = mid;
  }
  const [x0, z0] = pts[lo];
  const [x1, z1] = pts[hi];
  const t = (at - along[lo]) / (along[hi] - along[lo]);
  return {
    x: x0 + (x1 - x0) * t,
    z: z0 + (z1 - z0) * t,
    yaw: Math.atan2(x1 - x0, z1 - z0)
  };
}

/**
 * The best place on a path for a report.
 *
 * @param {number|null} bearing degrees clockwise from north, if reported
 * @param {number|null} previous metres along it at the report before
 * @returns {{ s: number, off: number, cost: number }}
 */
export function projectToPath({ pts, along }, x, z, bearing, previous) {
  const heading = Number.isFinite(bearing) ? (bearing * Math.PI) / 180 : null;
  let best = { s: 0, off: Infinity, cost: Infinity };
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dz = pts[i][1] - pts[i - 1][1];
    const px = x - pts[i - 1][0];
    const pz = z - pts[i - 1][1];
    const t = Math.max(
      0,
      Math.min(1, (px * dx + pz * dz) / (dx * dx + dz * dz))
    );
    const off = Math.hypot(px - t * dx, pz - t * dz);
    if (off >= best.cost) continue;
    const s = along[i - 1] + (along[i] - along[i - 1]) * t;
    let cost = off;
    if (
      heading !== null &&
      Math.cos(heading) * dx + Math.sin(heading) * dz < 0
    ) {
      cost += WRONG_WAY_M;
    }
    // A line that passes here twice: the pass that follows the last report.
    if (previous !== null && s < previous - JITTER_M) cost += WRONG_WAY_M / 2;
    if (cost < best.cost) best = { s, off, cost };
  }
  return best;
}

// --- Vehicles ---------------------------------------------------------------

/**
 * Follows the vehicles from report to report.
 *
 * @param {object} routes the relay's routes.json
 * @param {Array} paths buildPaths() of them
 * @param {(lon, lat) => [north, up, east]} toScene
 */
export function createTracker({ routes }, paths, toScene) {
  const routeIndex = new Map(routes.map(({ id }, i) => [id, i]));
  const vehicles = new Map();

  function locate(report, before) {
    const [x, , z] = toScene(report.longitude, report.latitude);
    const place = { time: report.time, x, z, path: null, s: 0, yaw: null };
    if (Number.isFinite(report.bearing)) {
      const b = (report.bearing * Math.PI) / 180;
      place.yaw = Math.atan2(Math.cos(b), Math.sin(b));
    }
    const route = routeIndex.get(report.routeId);
    let best = null;
    for (const path of paths) {
      if (path.route !== route) continue;
      if (
        report.direction !== undefined &&
        path.direction !== report.direction
      ) {
        continue;
      }
      const isSame = before?.path === path;
      const found = projectToPath(
        path,
        x,
        z,
        report.bearing,
        isSame ? before.s : null
      );
      if (found.off > ON_ROUTE_M) continue;
      // Shapes of one route share streets: stay on the one it was on.
      const cost = found.cost - (isSame ? ON_ROUTE_M : 0);
      if (!best || cost < best.cost) best = { ...found, cost, path };
    }
    if (best) {
      place.path = best.path;
      place.s = best.s;
      if (
        before?.path === best.path &&
        best.s < before.s &&
        best.s > before.s - JITTER_M
      ) {
        place.s = before.s;
      }
    }
    return place;
  }

  return {
    /** Take in reports, in any order; ones already known are ignored. */
    observe(reports) {
      for (const report of [...reports].sort((a, b) => a.time - b.time)) {
        let vehicle = vehicles.get(report.id);
        if (!vehicle) {
          vehicle = { id: report.id, places: [] };
          vehicles.set(report.id, vehicle);
        }
        const { places } = vehicle;
        const before = places[places.length - 1];
        if (before && report.time <= before.time) continue;
        vehicle.route = routeIndex.get(report.routeId);
        places.push(locate(report, before));
        if (places.length > MAX_REPORTS) places.shift();
      }
    },

    /**
     * Where each vehicle was at `time`.
     *
     * @returns {Array<{ id, route, x, z, yaw, path, s, reported }>} `route` is
     *   undefined for a vehicle on no known route, `yaw` null when unknown
     */
    at(time) {
      const out = [];
      for (const [id, { route, places }] of vehicles) {
        const last = places[places.length - 1];
        if (time - last.time > LOST_AFTER_S) {
          vehicles.delete(id);
          continue;
        }
        let i = places.length - 1;
        while (i > 0 && places[i].time > time) i--;
        const between = moveBetween(places[i], places[i + 1], time);
        out.push({ id, route, reported: last.time, ...between });
      }
      return out;
    }
  };
}

const onPath = (path, s) => ({ ...pointOnPath(path, s), path, s });
const standing = (place) =>
  place.path
    ? onPath(place.path, place.s)
    : { x: place.x, z: place.z, yaw: place.yaw, path: null, s: 0 };

function moveBetween(a, b, time) {
  if (!b || time <= a.time) return standing(a);
  const dt = b.time - a.time;
  const t = Math.min(1, (time - a.time) / dt);
  if (a.path && a.path === b.path && b.s >= a.s) {
    if ((b.s - a.s) / dt > MAX_SPEED) return standing(a);
    return onPath(a.path, a.s + (b.s - a.s) * t);
  }
  const from = standing(a);
  const to = standing(b);
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  if (distance / dt > MAX_SPEED) return from;
  return {
    x: from.x + (to.x - from.x) * t,
    z: from.z + (to.z - from.z) * t,
    yaw:
      distance > 5
        ? Math.atan2(to.x - from.x, to.z - from.z)
        : (from.yaw ?? to.yaw),
    path: null,
    s: 0
  };
}

// --- How vehicles look ------------------------------------------------------

/**
 * What a GTFS route_type is drawn as: a 3DStreet model (mixin id), its size
 * [width, height, length] in metres, and a colour for routes without one.
 */
export function vehicleStyle(routeType) {
  switch (routeType) {
    case 0: // tram, light rail
    case 1: // subway
      return { model: 'tram', size: [2.7, 3.5, 22.9], color: '#c8443c' };
    case 2: // rail
      return { model: null, size: [3, 4.5, 60], color: '#80276c' };
    case 4: // ferry
      return { model: null, size: [9, 9, 40], color: '#2c8c99' };
    case 5: // cable car
      return { model: 'trolley', size: [2.5, 3.2, 8.4], color: '#b5651d' };
    default: // bus, trolleybus
      return { model: 'bus', size: [2.6, 3.1, 11.3], color: '#2f6fb7' };
  }
}

// Length on screen, as a share of the distance, below which a vehicle is
// enlarged: about 14 pixels in an 800 pixel high view.
const MIN_APPARENT = 0.016;
const MAX_GROWTH = 14;

/** How much to enlarge a vehicle `distance` metres away so it can be seen. */
export function vehicleGrowth(distance, lengthM) {
  return Math.max(1, Math.min(MAX_GROWTH, (distance * MIN_APPARENT) / lengthM));
}
