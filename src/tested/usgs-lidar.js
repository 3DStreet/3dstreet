/**
 * USGS 3DEP lidar surveys as geospatial data sources: over 2,000 across the
 * US, each an Entwine Point Tiles dataset in one public bucket.
 *
 * They are too many to write out in geo-data-sources.js, or to download before
 * someone needs them, so they are built from src/usgs-lidar-index.json, which
 * `loadUsgsLidarSources` there fetches on demand. scripts/geo/build-usgs-lidar-index.mjs
 * makes that file. Its entries:
 *
 *   { name, points, rings, ellipsoidal? }
 *
 * `rings` outline the survey; each is a flat list of lon, lat in thousandths of
 * a degree, every pair after the first relative to the one before.
 *
 * Pure module: no three, no DOM.
 */

/** Every id starts with this, so a saved scene's id says where to look. */
export const USGS_LIDAR_PREFIX = 'usgs-lidar-';

const UNITS_PER_DEGREE = 1000;
// How far a simplified outline may stray, in those units: about 600 m. The
// outlines are made of hexagons 1.5 km wide, so a coarser one saves little.
const TOLERANCE = 6;

function distanceToSegment([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const along = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1);
  const t = Math.min(1, Math.max(0, along));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

function simplifyLine(points) {
  const first = points[0];
  const last = points[points.length - 1];
  let worst = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const distance = distanceToSegment(points[i], first, last);
    if (distance > worst) {
      worst = distance;
      at = i;
    }
  }
  if (worst <= TOLERANCE) return [first, last];
  return [
    ...simplifyLine(points.slice(0, at + 1)).slice(0, -1),
    ...simplifyLine(points.slice(at))
  ];
}

/** GeoJSON ring to an index ring; empty when too small to matter. */
export function simplifyRing(ring) {
  const points = ring.map((p) =>
    [p[0], p[1]].map((v) => Math.round(v * UNITS_PER_DEGREE))
  );
  // A closed ring has no ends to keep, so split it at the point farthest away.
  let far = 0;
  const reach = ([x, y]) => Math.hypot(x - points[0][0], y - points[0][1]);
  points.forEach((p, i) => {
    if (reach(p) > reach(points[far])) far = i;
  });
  const simple = [
    ...simplifyLine(points.slice(0, far + 1)).slice(0, -1),
    ...simplifyLine(points.slice(far)).slice(0, -1)
  ];
  if (simple.length < 3) return [];
  return simple.flatMap(([x, y], i) =>
    i ? [x - simple[i - 1][0], y - simple[i - 1][1]] : [x, y]
  );
}

/** Index ring to [lon, lat] points. */
export function decodeRing(ring) {
  const points = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < ring.length; i += 2) {
    x += ring[i];
    y += ring[i + 1];
    points.push([x / UNITS_PER_DEGREE, y / UNITS_PER_DEGREE]);
  }
  return points;
}

/** The survey's year, from its name; null when it has none. */
export function surveyYear(name) {
  // `_2018_LAS_2019` was surveyed in 2018 and published in 2019. Newer names
  // end in a contract letter and a short year: `_B23`.
  const full = /(?:^|\D)((?:19|20)\d\d)(?!\d)/.exec(name);
  if (full) return Number(full[1]);
  const short = /_[A-Z](\d\d)$/.exec(name);
  return short ? 2000 + Number(short[1]) : null;
}

/** `USGS_LPC_CA_LosAngeles_2016_LAS_2018` → `Los Angeles, CA lidar 2016`. */
export function surveyTitle(name) {
  const year = surveyYear(name);
  const words = name
    .replace(/^USGS_(LPC|Lidar_Point_Cloud)_/, '')
    .replace(/^ARRA-/, '')
    .replace(/_LAS_\d{4}$/, '')
    .replace(/_[A-Z]\d\d$/, '')
    .replace(new RegExp(`[_-]?${year}(?!\\d)`), '');
  const [, state, place] = /^([A-Z]{2})_(.+)$/.exec(words) || ['', '', words];
  const spaced = place
    .replace(/[_]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\bCo\b/g, 'County')
    .trim();
  return [spaced + (state && `, ${state}`), 'lidar', year]
    .filter(Boolean)
    .join(' ');
}

export function surveyId(name) {
  return (
    USGS_LIDAR_PREFIX +
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
  );
}

function formatPoints(count) {
  return count >= 1e9
    ? `${(count / 1e9).toFixed(count >= 1e10 ? 0 : 1)} billion`
    : `${Math.max(1, Math.round(count / 1e6))} million`;
}

/** An index entry as a data source; `shared` is what all surveys have. */
export function surveySource({ name, points, rings, ellipsoidal }, shared) {
  const area = rings.map(decodeRing);
  const lons = area.flat().map((p) => p[0]);
  const lats = area.flat().map((p) => p[1]);
  const year = surveyYear(name);
  return {
    ...shared,
    id: surveyId(name),
    name: surveyTitle(name),
    description: `Airborne laser survey ${name}: ${formatPoints(points)} measured points of ground, buildings, trees and water.`,
    baseUrl: `${shared.baseUrl}${name}/`,
    version: name,
    ...(year && { era: String(year) }),
    verticalDatum: ellipsoidal ? 'Ellipsoid' : 'NAVD88',
    ellipsoidalHeights: !!ellipsoidal,
    coverage: {
      west: Math.min(...lons),
      south: Math.min(...lats),
      east: Math.max(...lons),
      north: Math.max(...lats)
    },
    area
  };
}

/** Is a point inside the rings (holes are rings too)? */
export function areaContains(area, longitude, latitude) {
  let inside = false;
  for (const ring of area) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[j];
      if (
        ay > latitude !== by > latitude &&
        longitude < ((bx - ax) * (latitude - ay)) / (by - ay) + ax
      ) {
        inside = !inside;
      }
    }
  }
  return inside;
}
