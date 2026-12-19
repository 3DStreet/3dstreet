/* global AFRAME */
/**
 * `shapeCreate` and `shapeCreateBatch` (#2212): native, editable shapes from
 * coordinate arrays, for AI agents translating GIS/CAD geometry (KML,
 * GeoJSON, survey points) into a scene. See docs/webmcp.md, "Shapes from
 * coordinates".
 *
 * Each shape is the entity the editor's Shape Tool commits (ShapeDrawAction's
 * commitShape): a `shape` with one `shape-vertex` child per vertex, each
 * positioned relative to the vertices' centroid, the entity re-posed under the
 * top-level container. So it selects, styles, vertex-edits, saves and reloads
 * like a drawn one. It is created by the same `entitycreate` command; a batch
 * is one `multi` command, so one undo step.
 *
 * - `coordinateSystem` `local` (default): [x, y, z] in scene metres.
 *   `wgs84`: [lon, lat] or [lon, lat, alt], the GeoJSON/KML order, converted
 *   through the live Google 3D Tiles frame (geoFrame.js, the transform
 *   getGeoContext and terrain flattening use). The scene's location is never
 *   changed here.
 * - `altitudeMode` `ground` ignores source heights and puts every vertex on
 *   the scene ground plane (y = 0); `absolute` uses them (local y, or wgs84
 *   altitude as ellipsoidal height in metres). Default: `ground` for wgs84,
 *   `absolute` for local. `verticalOffset` (metres) is added either way.
 * - Style keys are the `shape` component's own names; omitted ones take the
 *   Shape Tool's defaults (not the user's sticky style, so the same call
 *   makes the same shapes for everyone).
 *
 * Parsing and validation are pure functions, tested without a scene.
 */
import { DEFAULT_SHAPE_STYLE } from '../shapeStyle.js';
import {
  FILL_MATERIAL_IDS,
  FILL_PATTERNS,
  fillAngleFromRing
} from '../../../tested/shape-fill.js';
import {
  polygonAreaXZ,
  ringSelfIntersects
} from '../../../aframe-components/polygonMath.js';
import {
  getGeoFrame,
  isGeospatialActive,
  latLonToWorld
} from '../geo/geoFrame.js';
import {
  innermostOpenGroup,
  placeDefinition
} from '../groups/groupPlacement.js';
import { STREET_CONTAINER_ID, isUserGroup } from '../groups/groupModel.js';
import { TRANSFORM_REFUSED } from '../transformGuard.js';

/** Practical limits, also in the tool copy and docs/webmcp.md. */
export const LIMITS = Object.freeze({
  shapesPerBatch: 200,
  verticesPerShape: 2000,
  verticesPerCall: 10000
});
// Consecutive vertices closer than this are one (CAD exports repeat them).
export const MIN_VERTEX_SPACING_M = 0.01;

const COORDINATE_SYSTEMS = ['local', 'wgs84'];
const ALTITUDE_MODES = ['ground', 'absolute'];
const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * The `shape` component properties an agent may set, by their own names, and
 * how each is checked (the component schema's types and ranges).
 */
export const STYLE_RULES = Object.freeze({
  lineColor: 'color',
  lineWidth: { min: 0, max: 50 },
  fillColor: 'color',
  fillOpacity: { min: 0, max: 100, int: true },
  fillMaterial: FILL_MATERIAL_IDS,
  fillTint: 'color',
  fillPattern: FILL_PATTERNS,
  fillPatternOpacity: { min: 0, max: 100, int: true },
  fillPatternColor: 'color',
  fillPatternSpacing: { min: 0.05, max: 100 },
  fillPatternWidth: { min: 0.01, max: 100 },
  fillAngle: { min: -360, max: 360 },
  fillOffsetAlong: { min: -1000, max: 1000 },
  fillOffsetAcross: { min: -1000, max: 1000 },
  curveType: ['linear', 'smooth', 'arc'],
  filletRadius: { min: 0, max: 1000 },
  selectInside: 'boolean'
});

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** Checks `style`; returns `{ style, errors }`, one error per bad key. */
export function parseStyle(input, where) {
  const errors = [];
  const style = {};
  if (input === undefined) return { style, errors };
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { style, errors: [`${where}: expected an object`] };
  }
  for (const [key, value] of Object.entries(input)) {
    const rule = STYLE_RULES[key];
    const at = `${where}.${key}`;
    if (!rule) {
      errors.push(
        `${at}: not a shape style property (use one of ${Object.keys(STYLE_RULES).join(', ')})`
      );
    } else if (rule === 'color') {
      if (typeof value === 'string' && HEX_COLOR.test(value)) {
        style[key] = value;
      } else {
        errors.push(`${at}: expected a hex colour like "#ff8800"`);
      }
    } else if (rule === 'boolean') {
      if (typeof value === 'boolean') style[key] = value;
      else errors.push(`${at}: expected true or false`);
    } else if (Array.isArray(rule)) {
      if (rule.includes(value)) style[key] = value;
      else errors.push(`${at}: "${value}" is not one of ${rule.join(', ')}`);
    } else if (isNum(value) && value >= rule.min && value <= rule.max) {
      style[key] = rule.int ? Math.round(value) : value;
    } else {
      errors.push(`${at}: expected a number from ${rule.min} to ${rule.max}`);
    }
  }
  return { style, errors };
}

/**
 * The options a call shares with each of its shapes (a batch's top level;
 * shapeCreate's own arguments). Returns `{ options, errors }`.
 */
export function parseSharedOptions(args, where = '') {
  const errors = [];
  const at = (key) => (where ? `${where}.${key}` : key);
  const coordinateSystem = args.coordinateSystem ?? 'local';
  if (!COORDINATE_SYSTEMS.includes(coordinateSystem)) {
    errors.push(
      `${at('coordinateSystem')}: "${coordinateSystem}" is not one of ${COORDINATE_SYSTEMS.join(', ')}`
    );
  }
  const altitudeMode =
    args.altitudeMode ?? (coordinateSystem === 'wgs84' ? 'ground' : 'absolute');
  if (!ALTITUDE_MODES.includes(altitudeMode)) {
    errors.push(
      `${at('altitudeMode')}: "${altitudeMode}" is not one of ${ALTITUDE_MODES.join(', ')}`
    );
  }
  const verticalOffset = args.verticalOffset ?? 0;
  if (!isNum(verticalOffset)) {
    errors.push(`${at('verticalOffset')}: expected metres`);
  }
  const parentId = args.parentId ?? null;
  if (parentId !== null && typeof parentId !== 'string') {
    errors.push(`${at('parentId')}: expected a group id`);
  }
  return {
    options: { coordinateSystem, altitudeMode, verticalOffset, parentId },
    errors
  };
}

/**
 * Why `parentId` cannot hold new shapes, or null when it can (a user group,
 * or the top level when null).
 */
export function parentError(parentId) {
  if (!parentId || parentId === STREET_CONTAINER_ID) return null;
  const el = document.getElementById(parentId);
  if (!el) {
    return `parentId: no entity "${parentId}" (listGroups lists the groups)`;
  }
  if (!isUserGroup(el)) {
    return `parentId: "${parentId}" is not a group (create one with groupCreate)`;
  }
  return null;
}

/**
 * One shape's input, checked, before any coordinate conversion:
 * `{ shape: { name, closed, style, vertices, coordinateSystem, altitudeMode,
 * verticalOffset } | null, errors, warnings }`. Per-shape
 * coordinateSystem/altitudeMode/verticalOffset override `shared`; `style` is
 * merged over `sharedStyle`.
 */
export function parseShapeInput(input, shared, sharedStyle, where) {
  const warnings = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { shape: null, errors: [`${where}: expected an object`], warnings };
  }
  const merged = parseSharedOptions({ ...shared, ...pickShared(input) }, where);
  const errors = [...merged.errors];
  const { coordinateSystem, altitudeMode, verticalOffset, parentId } =
    merged.options;
  const styled = parseStyle(input.style, `${where}.style`);
  errors.push(...styled.errors);

  if (input.name !== undefined && typeof input.name !== 'string') {
    errors.push(`${where}.name: expected a string`);
  }
  if (input.closed !== undefined && typeof input.closed !== 'boolean') {
    errors.push(`${where}.closed: expected true or false`);
  }

  const raw = input.vertices;
  let vertices = [];
  if (!Array.isArray(raw)) {
    errors.push(`${where}.vertices: expected an array of coordinates`);
  } else if (raw.length > LIMITS.verticesPerShape) {
    errors.push(
      `${where}.vertices: ${raw.length} vertices; at most ${LIMITS.verticesPerShape} per shape (simplify, or split the line)`
    );
  } else {
    raw.forEach((v, i) => {
      const error = vertexError(v, coordinateSystem);
      if (error) errors.push(`${where}.vertices[${i}]: ${error}`);
    });
    vertices = raw;
  }

  let closed = input.closed ?? false;
  // A ring written closed (last vertex = first, as GeoJSON and KML do).
  if (vertices.length > 2 && sameCoordinate(vertices[0], vertices.at(-1))) {
    vertices = vertices.slice(0, -1);
    if (input.closed === undefined) {
      closed = true;
      warnings.push(
        `${where}: the last vertex repeats the first, so the shape is closed and the repeat removed (pass closed explicitly to silence this)`
      );
    } else if (!closed) {
      vertices = raw;
    }
  }
  if (!errors.length) {
    const min = closed ? 3 : 2;
    if (vertices.length < min) {
      errors.push(
        `${where}.vertices: ${vertices.length} vertices; ${closed ? 'a closed shape needs at least 3' : 'a line needs at least 2'}`
      );
    }
  }
  if (errors.length) return { shape: null, errors, warnings };
  return {
    shape: {
      name: input.name?.trim() || null,
      closed,
      style: { ...sharedStyle, ...styled.style },
      vertices,
      coordinateSystem,
      altitudeMode,
      verticalOffset,
      parentId
    },
    errors,
    warnings
  };
}

const pickShared = (input) =>
  Object.fromEntries(
    ['coordinateSystem', 'altitudeMode', 'verticalOffset', 'parentId']
      .filter((k) => input[k] !== undefined)
      .map((k) => [k, input[k]])
  );

function vertexError(v, coordinateSystem) {
  if (!Array.isArray(v) || !v.every(isNum)) {
    return coordinateSystem === 'wgs84'
      ? 'expected [lon, lat] or [lon, lat, alt] with finite numbers'
      : 'expected [x, y, z] with finite numbers';
  }
  if (coordinateSystem === 'local') {
    return v.length === 3 ? null : 'expected [x, y, z] (3 numbers)';
  }
  if (v.length !== 2 && v.length !== 3) {
    return 'expected [lon, lat] or [lon, lat, alt]';
  }
  const [lon, lat] = v;
  if (Math.abs(lon) > 180 || Math.abs(lat) > 90) {
    return `lon ${lon}, lat ${lat} is out of range (wgs84 vertices are [longitude, latitude], longitude first)`;
  }
  return null;
}

const sameCoordinate = (a, b) =>
  Array.isArray(a) &&
  Array.isArray(b) &&
  a.length === b.length &&
  a.every((n, i) => n === b[i]);

/**
 * World positions `{x, y, z}` of a parsed shape's vertices. `toWorld(lat,
 * lon, height)` converts a wgs84 vertex (geoFrame's latLonToWorld with the
 * frame bound); `height` null means the scene ground.
 */
export function worldVertices(shape, toWorld) {
  const { coordinateSystem, altitudeMode, verticalOffset } = shape;
  return shape.vertices.map((v) => {
    if (coordinateSystem === 'local') {
      const y = altitudeMode === 'ground' ? 0 : v[1];
      return { x: v[0], y: y + verticalOffset, z: v[2] };
    }
    const height = altitudeMode === 'absolute' && v.length === 3 ? v[2] : null;
    const p = toWorld(v[1], v[0], height);
    // On the ground: exactly y = 0 (latLonToWorld's ground is y ≈ 0 only at
    // the origin; the ellipsoid curves away from the tangent plane).
    const y = altitudeMode === 'ground' ? 0 : p.y;
    return { x: p.x, y: y + verticalOffset, z: p.z };
  });
}

/**
 * Check what the world vertices make: drops consecutive vertices closer than
 * MIN_VERTEX_SPACING_M (a warning), then refuses too few distinct vertices
 * or a closed outline that crosses itself. `{ points, errors, warnings }`.
 */
export function checkGeometry(world, closed, where) {
  const warnings = [];
  const points = [];
  for (const p of world) {
    const prev = points.at(-1);
    if (prev && Math.hypot(p.x - prev.x, p.z - prev.z) < MIN_VERTEX_SPACING_M) {
      continue;
    }
    points.push(p);
  }
  if (
    closed &&
    points.length > 1 &&
    Math.hypot(points[0].x - points.at(-1).x, points[0].z - points.at(-1).z) <
      MIN_VERTEX_SPACING_M
  ) {
    points.pop();
  }
  const dropped = world.length - points.length;
  if (dropped) {
    warnings.push(
      `${where}: ${dropped} vertex${dropped === 1 ? '' : 'es'} within ${MIN_VERTEX_SPACING_M} m of the previous one dropped`
    );
  }
  const errors = [];
  if (points.length < (closed ? 3 : 2)) {
    errors.push(
      `${where}: only ${points.length} distinct vertices more than ${MIN_VERTEX_SPACING_M} m apart`
    );
  } else if (closed && ringSelfIntersects(points)) {
    errors.push(
      `${where}: the closed outline crosses itself; it must be a simple polygon (check the vertex order)`
    );
  }
  return { points, errors, warnings };
}

/** Length (with the closing side), area and world bounding box. */
export function measure(points, closed) {
  let lengthM = 0;
  const sides = closed ? points.length : points.length - 1;
  for (let i = 0; i < sides; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    lengthM += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const p of points) {
    for (const k of ['x', 'y', 'z']) {
      min[k] = Math.min(min[k], p[k]);
      max[k] = Math.max(max[k], p[k]);
    }
  }
  const r = (v) => ({ x: round(v.x), y: round(v.y), z: round(v.z) });
  return {
    lengthM: round(lengthM),
    ...(closed ? { areaM2: round(Math.abs(polygonAreaXZ(points)), 1) } : {}),
    bounds: { min: r(min), max: r(max) }
  };
}

/**
 * The entity-create definition of one shape, from world points: the
 * definition the Shape Tool commits (vertices relative to the centroid; the
 * fill Angle from the first side unless the style sets one).
 */
export function shapeDefinition({ id, name, closed, style, points }) {
  const c = { x: 0, y: 0, z: 0 };
  for (const p of points) {
    c.x += p.x / points.length;
    c.y += p.y / points.length;
    c.z += p.z / points.length;
  }
  return {
    id,
    element: 'a-entity',
    components: {
      shape: {
        ...DEFAULT_SHAPE_STYLE,
        fillAngle: fillAngleFromRing(points),
        ...style,
        // As the Shape Tool writes it: only when true, so an open shape's
        // saved JSON has no `closed` key.
        ...(closed ? { closed: true } : {})
      },
      position: `${c.x} ${c.y} ${c.z}`,
      'data-layer-name': name
    },
    // Each vertex has a stable id, so the shape recreated by a redo (the
    // same definition) has the same vertices: a later vertex command
    // (shapeUpdate, a drag) finds them again. Without ids a redone create
    // makes new, id-less vertices and that command's redo is lost.
    children: points.map((p, i) => ({
      id: `${id}-v${i}`,
      element: 'a-entity',
      class: 'hideFromSceneGraph',
      components: {
        'shape-vertex': '',
        position: `${p.x - c.x} ${p.y - c.y} ${p.z - c.z}`
      }
    }))
  };
}

let idCounter = 0;
const newShapeId = () =>
  `shape-${Date.now().toString(36)}-${(idCounter++).toString(36)}`;

/** The geoFrame conversion, or null with the reason it is unavailable. */
function geoConverter() {
  try {
    const frame = getGeoFrame();
    return {
      toWorld: (lat, lon, height) =>
        latLonToWorld(lat, lon, height, frame).clone()
    };
  } catch (error) {
    return {
      error: `wgs84 coordinates need the scene's geospatial context: ${error.message}${
        error.reason === 'tiles-loading' || error.reason === 'not-activated'
          ? ' Wait a few seconds and retry.'
          : ' Open a scene with a location and Google 3D Tiles (setLatLon), then retry; this tool never sets the location.'
      }`,
      reason: error.reason || 'unavailable'
    };
  }
}

/**
 * Validate and convert every shape of a call. Returns one entry per input
 * index: `{ index, shape?, points?, errors, warnings }`.
 */
export function prepareShapes(inputs, shared, sharedStyle, geo) {
  let total = 0;
  let unnamed = 1;
  return inputs.map((input, index) => {
    const where = `shapes[${index}]`;
    const parsed = parseShapeInput(input, shared, sharedStyle, where);
    const entry = { index, errors: parsed.errors, warnings: parsed.warnings };
    if (!parsed.shape) return entry;
    const shape = parsed.shape;
    total += shape.vertices.length;
    if (total > LIMITS.verticesPerCall) {
      entry.errors.push(
        `${where}: the call passes ${LIMITS.verticesPerCall} vertices in all; send the rest in another call`
      );
      return entry;
    }
    const badParent = parentError(shape.parentId);
    if (badParent) {
      entry.errors.push(`${where}.${badParent}`);
      return entry;
    }
    if (shape.coordinateSystem === 'wgs84' && geo.error) {
      entry.errors.push(geo.error);
      return entry;
    }
    const world = worldVertices(shape, geo.toWorld);
    const checked = checkGeometry(world, shape.closed, where);
    entry.errors.push(...checked.errors);
    entry.warnings.push(...checked.warnings);
    if (entry.errors.length) return entry;
    entry.shape = {
      ...shape,
      name:
        shape.name ||
        `Shape • ${shape.closed ? 'Polygon' : 'Polyline'} ${unnamed++}`
    };
    entry.points = checked.points;
    return entry;
  });
}

/** Remove what a failed creation left behind (no undo entry is kept). */
function rollBack(ids, historyLengthBefore) {
  const history = AFRAME.INSPECTOR.history;
  if (history?.undos && history.undos.length > historyLengthBefore) {
    if (history.historyDisabled) {
      // Play mode: history.undo() is a no-op; never pop an unrelated redo entry.
      history.undos.length = historyLengthBefore;
    } else {
      history.undo();
      history.redos.pop();
    }
  }
  const selected = AFRAME.INSPECTOR?.selectedEntity;
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el) {
      if (selected === el) AFRAME.INSPECTOR.selectEntity?.(null);
      el.remove();
    }
  }
  if (selected && !selected.isConnected && ids.includes(selected.id)) {
    AFRAME.INSPECTOR.selectEntity?.(null);
  }
}

// How long a batch may take to mount before it is treated as failed.
const CREATE_TIMEOUT_MS = 10000;

/**
 * Create the prepared shapes in one undo step. Resolves with the ids created,
 * in order; rejects (after rolling back) when not all of them were. A batch
 * mounts one shape after another (each entitycreate runs once the previous
 * entity has loaded), so this waits for the command's final callback.
 */
export async function createShapes(entries) {
  const ids = entries.map(() => newShapeId());
  const definitions = entries.map((entry, i) => {
    const placed = placeDefinition(
      shapeDefinition({ ...entry.shape, id: ids[i], points: entry.points }),
      { parentId: entry.shape.parentId || STREET_CONTAINER_ID }
    );
    if (placed.refusal || !placed.definition) {
      throw new Error(
        placed.refusal
          ? `the group cannot take the shape: ${placed.refusal}`
          : 'the scene has no top-level container to add shapes to'
      );
    }
    // Nothing is selected per shape; the last is selected once at the end.
    return i < entries.length - 1
      ? { ...placed.definition, noSelectEntity: true }
      : placed.definition;
  });
  const historyLengthBefore = AFRAME.INSPECTOR.history?.undos?.length ?? 0;
  // Each shape's own create callback: once the last one has mounted the
  // batch is done; after a failure, a shape still queued in the batch that
  // mounts later is removed as it does.
  let aborted = false;
  let finish;
  const done = new Promise((resolve) => (finish = resolve));
  const timer = setTimeout(() => finish('timeout'), CREATE_TIMEOUT_MS);
  const mounted = (i) => (entity) => {
    if (aborted) {
      if (entity && AFRAME.INSPECTOR?.selectedEntity === entity) {
        AFRAME.INSPECTOR.selectEntity?.(null);
      }
      entity?.remove();
    } else if (i === ids.length - 1) {
      finish('done');
    }
  };
  const abort = () => {
    aborted = true;
    clearTimeout(timer);
    rollBack(ids, historyLengthBefore);
  };
  try {
    const result =
      definitions.length === 1
        ? AFRAME.INSPECTOR.execute(
            'entitycreate',
            definitions[0],
            undefined,
            mounted(0)
          )
        : AFRAME.INSPECTOR.execute(
            'multi',
            definitions.map((definition, i) => [
              'entitycreate',
              definition,
              mounted(i)
            ]),
            `Create ${definitions.length} shapes`
          );
    if (result === TRANSFORM_REFUSED) {
      abort();
      throw new Error('the scene refused the new shapes');
    }
  } catch (error) {
    abort();
    throw new Error(
      `creating the shapes failed and was undone: ${error.message}`
    );
  }
  const outcome = await done;
  clearTimeout(timer);
  const missing = ids.filter((id) => !document.getElementById(id));
  if (outcome === 'timeout' || missing.length) {
    abort();
    throw new Error(
      `${missing.length} of ${ids.length} shapes did not finish mounting within ${CREATE_TIMEOUT_MS / 1000} s; the batch was undone`
    );
  }
  return ids;
}

const report = (entry, entityId) => ({
  ...(entityId ? { entityId } : {}),
  name: entry.shape.name,
  parentId: entry.shape.parentId || null,
  closed: entry.shape.closed,
  vertexCount: entry.points.length,
  ...measure(entry.points, entry.shape.closed),
  warnings: entry.warnings
});

/**
 * A note for results when the user has a group open in the editor and shapes
 * went to the top level (no parentId), so they are outside the group the
 * person is looking at (#2224). Null when nothing needs saying.
 */
export function openGroupNote(entries, group = innermostOpenGroup()) {
  if (!group || !entries.some((e) => !e.shape.parentId)) return null;
  const name = group.getAttribute('data-layer-name') || group.id;
  return `The group "${name}" (${group.id}) is open in the editor; shapes without parentId were created at the top level, outside it. Pass parentId "${group.id}" to create into it, or move them with groupAddEntities.`;
}

const GEO_HINT =
  'Scene is geospatial: verify placement against the map with takeSnapshot { type: "plan" } before reporting done.';

/** `shapeCreate`: one shape; invalid input throws with every error. */
export async function shapeCreateHandler(args = {}) {
  const shared = parseSharedOptions(args);
  const styled = parseStyle(args.style, 'style');
  const input = { ...args, style: undefined };
  const errors = [...shared.errors, ...styled.errors];
  if (errors.length) throw new Error(errors.join('\n'));
  const geo = shared.options.coordinateSystem === 'wgs84' ? geoConverter() : {};
  const [entry] = prepareShapes([input], shared.options, styled.style, geo);
  if (entry.errors.length) {
    throw new Error(
      entry.errors.map((e) => e.replace(/^shapes\[0\]\.?/, '')).join('\n')
    );
  }
  if (args.dryRun) return { dryRun: true, ...report(entry) };
  // Capture before createShapes: selecting the new top-level shape causes
  // GroupScopeController.followSelection() to close the open group.
  const openGroupBefore = innermostOpenGroup();
  const [entityId] = await createShapes([entry]);
  const groupNote = openGroupNote([entry], openGroupBefore);
  return {
    ...report(entry, entityId),
    ...(groupNote ? { placementNote: groupNote } : {}),
    ...(isGeospatialActive() ? { nextStep: GEO_HINT } : {})
  };
}

/**
 * `shapeCreateBatch`: many shapes, one undo step. `atomic` (default true)
 * creates nothing unless every shape is valid; otherwise the valid ones are
 * created and the rest reported. `dryRun` validates and measures only.
 */
export async function shapeCreateBatchHandler(args = {}) {
  const inputs = args.shapes;
  if (!Array.isArray(inputs) || inputs.length === 0) {
    throw new Error('shapes: give an array of 1 or more shapes');
  }
  if (inputs.length > LIMITS.shapesPerBatch) {
    throw new Error(
      `shapes: ${inputs.length} shapes; at most ${LIMITS.shapesPerBatch} per call (split the batch)`
    );
  }
  const atomic = args.atomic ?? true;
  const dryRun = !!args.dryRun;
  const shared = parseSharedOptions(args);
  const styled = parseStyle(args.style, 'style');
  const errors = [...shared.errors, ...styled.errors];
  if (errors.length) throw new Error(errors.join('\n'));

  const needsGeo = inputs.some(
    (s) => (s?.coordinateSystem ?? shared.options.coordinateSystem) === 'wgs84'
  );
  const geo = needsGeo ? geoConverter() : {};
  // Keep omitted top-level altitudeMode undefined so a per-shape
  // coordinateSystem override picks its own default (ground vs absolute).
  const batchShared =
    args.altitudeMode === undefined
      ? { ...shared.options, altitudeMode: undefined }
      : shared.options;
  const entries = prepareShapes(inputs, batchShared, styled.style, geo);
  const valid = entries.filter((e) => !e.errors.length);
  const invalidCount = entries.length - valid.length;

  const blocked = atomic && invalidCount > 0;
  const openGroupBefore = innermostOpenGroup();
  let ids = [];
  if (!dryRun && !blocked && valid.length) ids = await createShapes(valid);
  const idByIndex = new Map(valid.map((e, i) => [e.index, ids[i]]));

  const results = entries.map((entry) =>
    entry.errors.length
      ? {
          index: entry.index,
          ok: false,
          errors: entry.errors,
          warnings: entry.warnings
        }
      : {
          index: entry.index,
          ok: true,
          ...report(entry, idByIndex.get(entry.index))
        }
  );
  const created = ids.length;
  const groupNote = created ? openGroupNote(valid, openGroupBefore) : null;
  return {
    message: dryRun
      ? `Dry run: ${valid.length} of ${entries.length} shapes valid; nothing created`
      : blocked
        ? `Nothing created: ${invalidCount} of ${entries.length} shapes are invalid (atomic). Fix them, or pass atomic: false to create the valid ones.`
        : `Created ${created} of ${entries.length} shapes in one undo step`,
    atomic,
    dryRun,
    created,
    failed: invalidCount,
    results,
    ...(groupNote ? { placementNote: groupNote } : {}),
    ...(created && isGeospatialActive() ? { nextStep: GEO_HINT } : {})
  };
}

const coordinateSchema = {
  coordinateSystem: {
    type: 'string',
    enum: COORDINATE_SYSTEMS,
    description:
      'local (default): vertices are [x, y, z] scene metres. wgs84: [lon, lat] or [lon, lat, alt], GeoJSON/KML order (longitude first), converted with the scene geo frame (needs a scene location with Google 3D Tiles; never set here).'
  },
  altitudeMode: {
    type: 'string',
    enum: ALTITUDE_MODES,
    description:
      'ground: ignore source heights, put vertices on the scene ground plane (default for wgs84). absolute: use them, local y or wgs84 alt as ellipsoidal height in metres (default for local).'
  },
  verticalOffset: {
    type: 'number',
    description:
      'Metres added to every vertex height, e.g. 0.02 to layer a surface over another (default 0).'
  },
  parentId: {
    type: 'string',
    description:
      "Optional group id (groupCreate / listGroups) to create the shape in. Coordinates stay scene coordinates; the group's own transform does not move them."
  }
};

const styleSchema = {
  type: 'object',
  description: `Shape style, the shape component's own property names; omitted ones take the Shape Tool defaults (line #ffe600 0.15 m, fill #ffe600 at 40% opacity, solid). fillMaterial: ${FILL_MATERIAL_IDS.join(', ')}. fillPattern: ${FILL_PATTERNS.join(', ')}. curveType: linear, smooth, arc (filletRadius for arc). Opacities are 0-100.`,
  properties: Object.fromEntries(
    Object.entries(STYLE_RULES).map(([key, rule]) => [
      key,
      rule === 'color'
        ? { type: 'string', description: 'hex colour, e.g. "#ffffff"' }
        : rule === 'boolean'
          ? { type: 'boolean' }
          : Array.isArray(rule)
            ? { type: 'string', enum: rule }
            : { type: 'number', minimum: rule.min, maximum: rule.max }
    ])
  ),
  additionalProperties: false
};

const shapeProperties = {
  name: {
    type: 'string',
    description: 'Layer name shown in the scene graph (optional)'
  },
  closed: {
    type: 'boolean',
    description:
      'true: a polygon (fillable). false: an open polyline (default, unless the last vertex repeats the first). A repeated closing vertex is removed either way.'
  },
  vertices: {
    type: 'array',
    description: `Ordered vertices: [x, y, z] (local) or [lon, lat(, alt)] (wgs84). At least 2 (3 when closed), at most ${LIMITS.verticesPerShape}.`,
    items: { type: 'array', items: { type: 'number' } }
  },
  style: styleSchema
};

export const shapeCreateTools = [
  {
    name: 'shapeCreate',
    description:
      'Create one native, editable 3DStreet shape (an open polyline or a closed, fillable polygon) from coordinates in one call: the same shape the Shape Tool draws, selectable, vertex-editable, saved with the scene, one undo step. Use for GIS/CAD geometry (KML, GeoJSON) — pass wgs84 coordinates directly; no getGeoContext call per vertex. Example: {"name":"Central Island","coordinateSystem":"wgs84","closed":true,"vertices":[[-120.62527,35.2238],[-120.62515,35.22369],[-120.62527,35.22358],[-120.62539,35.22369]],"style":{"lineColor":"#ffffff","fillMaterial":"grass","fillOpacity":100}}. Returns entityId, vertexCount, lengthM, areaM2 (closed), bounds (scene metres) and warnings. dryRun: true validates and measures without creating. For many shapes use shapeCreateBatch.',
    inputSchema: {
      type: 'object',
      properties: {
        ...shapeProperties,
        ...coordinateSchema,
        dryRun: {
          type: 'boolean',
          description: 'Validate and measure only; create nothing'
        }
      },
      required: ['vertices']
    },
    handler: shapeCreateHandler
  },
  {
    name: 'shapeCreateBatch',
    description: `Create many native shapes in one call and one undo step (same shape schema as shapeCreate). Top-level coordinateSystem, altitudeMode, verticalOffset and style are shared defaults; each shape can override them. atomic (default true): nothing is created unless every shape is valid. dryRun: validate and measure only. Returns results[] by input index: ok, entityId, measurements, errors, warnings. Limits: ${LIMITS.shapesPerBatch} shapes and ${LIMITS.verticesPerCall} vertices per call, ${LIMITS.verticesPerShape} per shape; keep each call's arguments under about 1 MB (about 5000 wgs84 vertices at full precision) and chunk large imports. Example: {"coordinateSystem":"wgs84","shapes":[{"name":"Island","closed":true,"vertices":[[-120.62527,35.2238],[-120.62515,35.22369],[-120.62527,35.22358]],"style":{"fillMaterial":"grass","fillOpacity":100}},{"name":"Curb","vertices":[[-120.62527,35.2238],[-120.62515,35.22369]],"style":{"lineColor":"#ffffff"}}]}.`,
    inputSchema: {
      type: 'object',
      properties: {
        shapes: {
          type: 'array',
          description: `1 to ${LIMITS.shapesPerBatch} shapes`,
          items: {
            type: 'object',
            properties: { ...shapeProperties, ...coordinateSchema },
            required: ['vertices']
          }
        },
        ...coordinateSchema,
        style: {
          ...styleSchema,
          description:
            'Style shared by every shape; each shape style overrides it key by key.'
        },
        atomic: {
          type: 'boolean',
          description:
            'true (default): create nothing unless every shape is valid. false: create the valid shapes and report the rest.'
        },
        dryRun: {
          type: 'boolean',
          description: 'Validate and measure only; create nothing'
        }
      },
      required: ['shapes']
    },
    handler: shapeCreateBatchHandler
  }
];
