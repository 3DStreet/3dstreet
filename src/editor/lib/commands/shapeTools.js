/**
 * Reading, updating and discovering shapes over WebMCP (#2212 P0.4, P0.5):
 * `listShapePresets`, `getShape`, `shapeUpdate`. The create tools are in
 * shapeCreateTool.js, which owns the input format these share; docs in
 * docs/webmcp.md, "Shapes from coordinates".
 *
 * `shapeUpdate` changes a shape in place, with the editor's own commands as
 * one undo step: style, name and closed through `entityupdate`, a new vertex
 * array through the vertex commands (move the existing vertices, then insert
 * or remove at the end). The entity, its id, its group and any other
 * component on it (Flatten Terrain, visibility) are kept.
 */
import * as THREE from 'three';
import { DEFAULT_SHAPE_STYLE } from '../shapeStyle.js';
import { FILL_MATERIALS, FILL_PATTERNS } from '../../../tested/shape-fill.js';
import { isUserGroup } from '../groups/groupModel.js';
import { getGeoFrame, latLonToWorld, worldToLatLon } from '../geo/geoFrame.js';
import {
  LIMITS,
  MIN_VERTEX_SPACING_M,
  STYLE_RULES,
  checkGeometry,
  measure,
  parseSharedOptions,
  parseShapeInput,
  parseStyle,
  styleSchema,
  worldVertices
} from './shapeCreateTool.js';
import { RefusedError, runAsOneUndoStep } from './oneUndoStep.js';
import { describeShapeFlattening } from './mapLayerTools.js';

const round = (n, d) => Math.round(n * 10 ** d) / 10 ** d;

/** The shape entity `entityId`, or an error naming what it is instead. */
function shapeEl(entityId) {
  if (typeof entityId !== 'string' || !entityId) {
    throw new Error('entityId: expected the id of a shape');
  }
  const el = document.getElementById(entityId);
  if (!el) throw new Error(`entityId: no entity "${entityId}"`);
  if (!el.hasAttribute('shape')) {
    throw new Error(`entityId: "${entityId}" is not a shape`);
  }
  return el;
}

/** The shape component's current values (A-Frame's object, or the JSON a test element keeps). */
function shapeData(el) {
  const value = el.getAttribute('shape');
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return {};
    }
  }
  return value || {};
}

const vertexEls = (el) =>
  el.components?.shape?.getVertexEls?.() ??
  Array.from(el.children).filter((c) => c.hasAttribute('shape-vertex'));

function worldPositionOf(el) {
  el.object3D.updateWorldMatrix(true, false);
  return el.object3D.getWorldPosition(new THREE.Vector3());
}

function geoFrameOrError() {
  try {
    return getGeoFrame();
  } catch (error) {
    throw new Error(
      `wgs84 coordinates need the scene's geospatial context: ${error.message} Use coordinateSystem "local", or retry once the map has loaded.`
    );
  }
}

/** `listShapePresets`: everything an agent needs to style a shape. */
export function listShapePresetsHandler() {
  const style = Object.fromEntries(
    Object.entries(STYLE_RULES).map(([key, rule]) => {
      const def = DEFAULT_SHAPE_STYLE[key] ?? SHAPE_DEFAULTS[key];
      if (rule === 'color') return [key, { type: 'color', default: def }];
      if (rule === 'boolean') return [key, { type: 'boolean', default: def }];
      if (Array.isArray(rule)) {
        return [key, { type: 'enum', values: rule, default: def }];
      }
      return [
        key,
        {
          type: rule.int ? 'integer' : 'number',
          min: rule.min,
          max: rule.max,
          default: def
        }
      ];
    })
  );
  return {
    materials: Object.entries(FILL_MATERIALS).map(([id, m]) => ({
      id,
      textured: !!m.textureId,
      ...(m.textureId
        ? { tileSizeM: { across: m.tileAcross, along: m.tileAlong } }
        : {}),
      use: MATERIAL_USE[id] || ''
    })),
    patterns: FILL_PATTERNS,
    curveTypes: STYLE_RULES.curveType,
    style,
    notes: [
      'fillMaterial paints the fill with a street-surface texture at the size a street segment paints it; fillTint multiplies it ("#ffffff" = as is). "solid" uses fillColor.',
      'Opacities are 0-100; a fill with fillOpacity 0 and fillPattern "none" is not drawn (line only).',
      'A pattern (stripes, crosshatch, checkerboard, dots) is drawn over the material in fillPatternColor, every fillPatternSpacing metres, fillPatternWidth wide, at fillAngle degrees.',
      'curveType "smooth" or "arc" (with filletRadius) rounds the outline through the vertices; "linear" (default) is straight sides.',
      'Height: vertex y (local) or altitudeMode, plus verticalOffset, set on shapeCreate / shapeUpdate; layer surfaces a few centimetres apart.'
    ],
    coordinateSystems: {
      local: '[x, y, z] scene metres (default)',
      wgs84: '[lon, lat] or [lon, lat, alt], longitude first'
    },
    altitudeModes: {
      ground: 'ignore source heights; y = 0 (default for wgs84)',
      absolute:
        'use local y, or wgs84 alt as ellipsoidal height (default for local)'
    },
    limits: { ...LIMITS, minVertexSpacingM: MIN_VERTEX_SPACING_M }
  };
}

// Schema defaults of the style keys the Shape Tool's sticky style leaves out.
const SHAPE_DEFAULTS = {
  fillAngle: 0,
  fillOffsetAlong: 0,
  fillOffsetAcross: 0,
  curveType: 'linear',
  filletRadius: 20,
  selectInside: true
};

const MATERIAL_USE = {
  solid: 'flat colour (fillColor)',
  concrete: 'concrete paving, curbs, islands',
  grass: 'landscaping, planted islands',
  sidewalk: 'sidewalk paving',
  gravel: 'gravel, unpaved shoulders',
  sand: 'sand',
  'cracked-asphalt': 'asphalt roadway (weathered)',
  'parking-lot': 'asphalt with parking-lot wear'
};

/**
 * One shape as `getShape` returns it, and shapeUpdate reports it: its
 * vertices in `coordinateSystem`, ready to pass back to shapeCreate or
 * shapeUpdate.
 */
export function describeShape(el, coordinateSystem = 'local') {
  const data = shapeData(el);
  const closed = !!data.closed;
  const world = vertexEls(el).map(worldPositionOf);
  const points = world.map((p) => ({ x: p.x, y: p.y, z: p.z }));
  const style = Object.fromEntries(
    Object.keys(STYLE_RULES)
      .filter((k) => data[k] !== undefined)
      .map((k) => [k, data[k]])
  );
  const checked = checkGeometry(points, closed, 'shape');
  const warnings = [...checked.warnings, ...checked.errors];
  const parent = el.parentElement;

  let geometry;
  if (coordinateSystem === 'wgs84') {
    const frame = geoFrameOrError();
    const heights = points.map((p) => p.y);
    const flat = heights.every((h) => Math.abs(h - heights[0]) < 1e-4);
    const vertices = world.map((p) => {
      const ll = worldToLatLon(p, frame);
      const lonLat = [round(ll.longitude, 8), round(ll.latitude, 8)];
      return flat ? lonLat : [...lonLat, round(ll.height, 3)];
    });
    // Directly reusable: one height for all on the ground plane, else each
    // vertex's ellipsoidal height.
    geometry = flat
      ? {
          coordinateSystem: 'wgs84',
          altitudeMode: 'ground',
          verticalOffset: round(heights[0] ?? 0, 4),
          vertices
        }
      : { coordinateSystem: 'wgs84', altitudeMode: 'absolute', vertices };
  } else {
    geometry = {
      coordinateSystem: 'local',
      altitudeMode: 'absolute',
      vertices: points.map((p) => [round(p.x, 4), round(p.y, 4), round(p.z, 4)])
    };
  }
  return {
    entityId: el.id,
    name: el.getAttribute('data-layer-name') || null,
    parentId: parent && isUserGroup(parent) ? parent.id : null,
    closed,
    vertexCount: points.length,
    ...geometry,
    style,
    visible: el.object3D?.visible !== false,
    // Terrain flattening (#2225): configured on the shape, and whether it
    // flattens the tiles right now (with why not).
    flattening: describeShapeFlattening(el),
    ...measure(points, closed),
    warnings
  };
}

/** `getShape` */
export function getShapeHandler(args = {}) {
  const coordinateSystem = args.coordinateSystem ?? 'local';
  if (!['local', 'wgs84'].includes(coordinateSystem)) {
    throw new Error('coordinateSystem: expected "local" or "wgs84"');
  }
  return describeShape(shapeEl(args.entityId), coordinateSystem);
}

/** `shapeUpdate` */
export async function shapeUpdateHandler(args = {}) {
  const el = shapeEl(args.entityId);
  const errors = [];
  if (args.parentId !== undefined) {
    errors.push(
      'parentId: shapeUpdate keeps the shape in its group; move it with groupAddEntities'
    );
  }
  if (args.name !== undefined && typeof args.name !== 'string') {
    errors.push('name: expected a string');
  }
  if (args.closed !== undefined && typeof args.closed !== 'boolean') {
    errors.push('closed: expected true or false');
  }
  const styled = parseStyle(args.style, 'style');
  errors.push(...styled.errors);

  const current = shapeData(el);
  const closed = args.closed ?? !!current.closed;
  let points = null;
  const warnings = [];
  if (args.vertices !== undefined) {
    const shared = parseSharedOptions(args);
    errors.push(...shared.errors);
    if (!shared.errors.length) {
      const parsed = parseShapeInput(
        { vertices: args.vertices, closed },
        { ...shared.options, parentId: null },
        {},
        'shape'
      );
      errors.push(...parsed.errors.map((e) => e.replace(/^shape\./, '')));
      warnings.push(...parsed.warnings);
      if (parsed.shape) {
        const frame =
          parsed.shape.coordinateSystem === 'wgs84' ? geoFrameOrError() : null;
        const world = worldVertices(parsed.shape, (lat, lon, h) =>
          latLonToWorld(lat, lon, h, frame).clone()
        );
        const checked = checkGeometry(world, closed, 'shape');
        errors.push(...checked.errors);
        warnings.push(...checked.warnings);
        points = checked.points;
      }
    }
  } else if (closed && !current.closed && vertexEls(el).length < 3) {
    errors.push('closed: a closed shape needs at least 3 vertices');
  }
  if (errors.length) throw new Error(errors.join('\n'));

  const tuples = [];
  const update = (component, value, property) =>
    tuples.push([
      'entityupdate',
      {
        entity: el,
        component,
        ...(property ? { property } : {}),
        value,
        noSelectEntity: true
      }
    ]);
  for (const [key, value] of Object.entries(styled.style)) {
    if (current[key] !== value) update('shape', value, key);
  }
  if (args.closed !== undefined && closed !== !!current.closed) {
    update('shape', closed, 'closed');
  }
  if (args.name !== undefined) {
    const name = args.name.trim();
    if (name && name !== el.getAttribute('data-layer-name')) {
      update('data-layer-name', name);
    }
  }
  if (points) tuples.push(...vertexTuples(el, points));

  if (args.dryRun) {
    return {
      dryRun: true,
      changes: tuples.length,
      ...(points
        ? { vertexCount: points.length, ...measure(points, closed) }
        : {}),
      warnings
    };
  }
  try {
    const outcome = await runAsOneUndoStep(tuples, { name: 'Update shape' });
    if (outcome === 'timeout') warnings.push('the update is still applying');
  } catch (error) {
    if (error instanceof RefusedError) {
      throw new Error(`shapeUpdate refused: ${error.message}`);
    }
    throw error;
  }
  return {
    ...describeShape(el, args.coordinateSystem === 'wgs84' ? 'wgs84' : 'local'),
    changes: tuples.length,
    warnings: [...warnings, ...describeShape(el).warnings]
  };
}

/**
 * The vertex commands that turn `el`'s vertices into `points` (world): move
 * each existing vertex, then insert the extra ones at the end or remove the
 * surplus from the end. Positions are written in the shape's own frame.
 */
function vertexTuples(el, points) {
  el.object3D.updateWorldMatrix(true, false);
  const toLocal = (p) =>
    el.object3D.worldToLocal(new THREE.Vector3(p.x, p.y, p.z));
  const existing = vertexEls(el);
  const tuples = [];
  points.forEach((p, i) => {
    const local = toLocal(p);
    const value = { x: local.x, y: local.y, z: local.z };
    if (i < existing.length) {
      const old = existing[i].object3D.position;
      tuples.push([
        'shapevertexmove',
        {
          entity: existing[i],
          component: 'position',
          value,
          oldValue: { x: old.x, y: old.y, z: old.z }
        }
      ]);
    } else {
      tuples.push([
        'shapevertexinsert',
        { shapeEl: el, index: i, position: `${value.x} ${value.y} ${value.z}` }
      ]);
    }
  });
  for (let i = existing.length - 1; i >= points.length; i--) {
    tuples.push(['shapevertexremove', { vertexEl: existing[i] }]);
  }
  return tuples;
}

const coordinateSystemProp = {
  type: 'string',
  enum: ['local', 'wgs84'],
  description:
    'local (default): [x, y, z] scene metres. wgs84: [lon, lat(, alt)], longitude first.'
};

export const shapeReadTools = [
  {
    name: 'listShapePresets',
    description:
      'List what a shape can look like: fill materials (textured street surfaces: concrete, grass, sidewalk, gravel, sand, cracked-asphalt, parking-lot, or solid colour), patterns, curve types, every style property with its type, range and default, the coordinate systems and the size limits. Call before styling shapes with shapeCreate, shapeCreateBatch or shapeUpdate.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    handler: listShapePresetsHandler
  },
  {
    name: 'getShape',
    description:
      'Read a shape: name, group (parentId), ordered vertices, closed, style, visibility, terrain flattening (configured, effective, and why not: open, flattening off for the scene, map hidden or still loading), lengthM, areaM2, bounds and geometry warnings. coordinateSystem "wgs84" returns [lon, lat] vertices (needs the geo layer). The geometry and style are directly reusable as shapeCreate or shapeUpdate input.',
    inputSchema: {
      type: 'object',
      properties: {
        entityId: { type: 'string', description: 'The shape entity id' },
        coordinateSystem: coordinateSystemProp
      },
      required: ['entityId']
    },
    handler: getShapeHandler
  }
];

export const shapeWriteTools = [
  {
    name: 'shapeUpdate',
    description:
      'Change an existing shape in place, as one undo step: any style properties (others are kept), name, closed, and/or the whole vertex array (vertices replaces every vertex; coordinateSystem / altitudeMode / verticalOffset as in shapeCreate). The entity id, its group and its other components are kept. Changing only style never moves the geometry. Example: {"entityId":"shape-123","style":{"fillMaterial":"concrete","fillOpacity":100}}. Returns the shape as getShape does. dryRun validates only.',
    inputSchema: {
      type: 'object',
      properties: {
        entityId: { type: 'string', description: 'The shape entity id' },
        name: { type: 'string', description: 'New layer name' },
        closed: { type: 'boolean', description: 'Polygon (true) or polyline' },
        vertices: {
          type: 'array',
          description: `Replacement vertices, in order (at most ${LIMITS.verticesPerShape})`,
          items: { type: 'array', items: { type: 'number' } }
        },
        coordinateSystem: coordinateSystemProp,
        altitudeMode: { type: 'string', enum: ['ground', 'absolute'] },
        verticalOffset: { type: 'number' },
        style: {
          ...styleSchema,
          description:
            'Style properties to change (listShapePresets lists them); the rest are kept.'
        },
        dryRun: { type: 'boolean' }
      },
      required: ['entityId']
    },
    handler: shapeUpdateHandler
  }
];
