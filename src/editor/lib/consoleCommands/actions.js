/* global AFRAME, STREET, THREE */
/**
 * Carries out what the command language understood. Everything goes through
 * the editor's own commands, so each line is undoable, obeys the transform
 * guard and shows up as a pill, like the same edit made by hand.
 */
import useStore from '@/store';
import Events from '../Events.js';
import { TRANSFORM_REFUSED } from '../transformGuard.js';
import { withCommandOutcome } from '../resolveCommand.js';
import { dispatchToolCall } from '../commands/registry.js';
import {
  entityCreateBatchHandler,
  entityUpdateBatchHandler
} from '../commands/entityBatchTools.js';
import {
  parentPoseFor,
  poseFromMatrix,
  matrixFromPose,
  worldBoundsOf,
  worldPoseOf
} from '../commands/entityPose.js';
import { executeSegmentUpdate } from '../segmentPanel.js';
import { orientPlanViewZoomed } from '../geo/cameraState.js';
import {
  innermostOpenGroup,
  viewCenterPoint
} from '../groups/groupPlacement.js';
import { placementKindOfMixin } from '../placementSurface.js';
import { measureModel, sizeOf } from '../realSize.js';
import * as streetPresets from '../../components/elements/AddLayerPanel/defaultStreets.js';
import { createManagedStreetFromStreetObject } from '../../components/elements/AddLayerPanel/createLayerFunctions.js';
import { getCurvedPlacement } from '@/aframe-components/street-path.js';
import { CommandProblem } from './language.js';

const GAP = 0.5;
const isBoundary = (el) =>
  el.getAttribute('street-segment')?.type === 'boundary';

// ---------------------------------------------------------------------------
// Running editor commands

function elementOf(object) {
  const el = document.getElementById(object.id);
  if (!el) throw new CommandProblem(`${object.label} is no longer there.`);
  return el;
}

/** Inspector.execute, where a refusal is an answer and not a silent no-op. */
function execute(command, payload, name) {
  const { result, outcome } = withCommandOutcome(() =>
    AFRAME.INSPECTOR.execute(command, payload, name)
  );
  if (result === TRANSFORM_REFUSED) {
    throw new CommandProblem(
      outcome?.refusal ?? 'The editor can’t make this change right now.'
    );
  }
  return result;
}

const updateEntity = (el, component, property, value) =>
  execute('entityupdate', {
    entity: el,
    component,
    ...(property ? { property } : {}),
    value
  });

const select = (el) => AFRAME.INSPECTOR.selectEntity(el);

/** One item's pose, name or model, in world coordinates. */
async function updateItem(object, changes) {
  const el = elementOf(object);
  const report = await entityUpdateBatchHandler({
    updates: [{ entityId: el.id, ...changes }]
  });
  const problem = report.results[0]?.errors?.[0];
  if (problem) {
    // "updates[0] (position): the editor refuses this: locked" → "locked"
    throw new CommandProblem(
      problem
        .replace(/^updates\[0\][^:]*:\s*/, '')
        .replace(/^the editor refuses this:\s*/, '')
    );
  }
  select(el);
}

// ---------------------------------------------------------------------------
// Directions and sizes

/**
 * The world axis nearest to the camera's own right, or away from it, so
 * "left" is left on the screen and positions stay tidy numbers.
 */
function screenAxis(direction) {
  const { camera } = AFRAME.INSPECTOR;
  camera.updateMatrixWorld();
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const axis =
    Math.abs(right.x) >= Math.abs(right.z)
      ? new THREE.Vector3(Math.sign(right.x) || 1, 0, 0)
      : new THREE.Vector3(0, 0, Math.sign(right.z));
  switch (direction) {
    case 'left':
      return axis.negate();
    case 'forward':
      return new THREE.Vector3(0, 1, 0).cross(axis);
    case 'back':
      return axis.cross(new THREE.Vector3(0, 1, 0));
    case 'up':
      return new THREE.Vector3(0, 1, 0);
    case 'down':
      return new THREE.Vector3(0, -1, 0);
    default:
      return axis;
  }
}

/** Width, height and depth of a library model before it is placed, or null. */
function sizeOfMixin(mixinId) {
  const object3D = new THREE.Object3D();
  const scale = document.getElementById(mixinId)?.getAttribute('scale');
  if (scale) {
    const { x, y, z } = AFRAME.utils.coordinates.parse(scale);
    object3D.scale.set(x, y, z);
  }
  // What worldBoundsOf reads of an entity whose model hasn't loaded.
  const bounds = worldBoundsOf(
    {
      components: {},
      object3D,
      getAttribute: (name) => (name === 'mixin' ? mixinId : null)
    },
    'loading'
  );
  return bounds && extentOf(bounds);
}

const extentOf = ({ min, max }) =>
  new THREE.Vector3(max.x - min.x, max.y - min.y, max.z - min.z);

const centerOf = ({ min, max }) =>
  new THREE.Vector3(
    (max.x + min.x) / 2,
    (max.y + min.y) / 2,
    (max.z + min.z) / 2
  );

const along = (size, axis) =>
  size
    ? Math.abs(size.x * axis.x) +
      Math.abs(size.y * axis.y) +
      Math.abs(size.z * axis.z)
    : 1;

/** World bounds of anything in the scene; a street is the box of its lanes. */
function boundsOf(el) {
  const known = worldBoundsOf(el);
  if (known) return known;
  const box = new THREE.Box3().setFromObject(el.object3D);
  if (!box.isEmpty()) return box;
  const { x, y, z } = el.object3D.getWorldPosition(new THREE.Vector3());
  return { min: { x, y, z }, max: { x, y, z } };
}

// ---------------------------------------------------------------------------
// Where new things go

const lanesOf = (streetEl) =>
  [...streetEl.children].filter((el) => el.hasAttribute('street-segment'));

/** World poses of `count` items spread along a lane, facing its traffic. */
function posesAlongLane(laneEl, count, spacing, baseRotation) {
  const street = laneEl.parentElement.components['managed-street'];
  const length = street?.data.length || 60;
  if (spacing && (count - 1) * spacing > length) {
    throw new CommandProblem(
      `The lane is too short: only ${Math.floor(length / spacing) + 1} fit at that distance.`
    );
  }
  const step = spacing ?? length / count;
  laneEl.object3D.updateWorldMatrix(true, false);
  const { direction } = laneEl.getAttribute('street-segment');
  // As street-generated-clones turns what it places.
  const facing = (direction === 'outbound' ? 180 : 0) + baseRotation;
  return Array.from({ length: count }, (_, i) => {
    // A lane's own origin is the middle of its run, on its surface.
    const z = (i - (count - 1) / 2) * step;
    const curved = getCurvedPlacement(laneEl, 0, z);
    const local = matrixFromPose({
      position: curved ?? { x: 0, y: 0, z },
      rotation: { x: 0, y: facing + (curved?.yawDeg ?? 0), z: 0 },
      scale: { x: 1, y: 1, z: 1 }
    });
    const pose = poseFromMatrix(
      local.clone().premultiply(laneEl.object3D.matrixWorld)
    );
    return { position: pose.position, rotation: pose.rotation };
  });
}

/** The direction a row runs: along the street it is on, else across the view. */
function rowAxis(point) {
  for (const streetEl of document.querySelectorAll('[managed-street]')) {
    const { min, max } = boundsOf(streetEl);
    if (
      point.x >= min.x &&
      point.x <= max.x &&
      point.z >= min.z &&
      point.z <= max.z
    ) {
      const direction = new THREE.Vector3(0, 0, 1).transformDirection(
        streetEl.object3D.matrixWorld
      );
      direction.y = 0;
      return direction.normalize();
    }
  }
  return screenAxis('right');
}

/** Poses of `count` items in a row centred on `point`. */
function posesInRow(point, count, spacing, size) {
  const axis = rowAxis(point);
  const step = spacing ?? Math.max(along(size, axis) + 1, 1.5);
  return Array.from({ length: count }, (_, i) => {
    const offset = axis.clone().multiplyScalar((i - (count - 1) / 2) * step);
    return { position: offset.add(point) };
  });
}

/** The ground point beside `el`, clear of an item of `size`. */
function pointBeside(el, side, size) {
  const bounds = boundsOf(el);
  const axis = screenAxis(side);
  const point = centerOf(bounds).add(
    axis
      .clone()
      .multiplyScalar(
        along(extentOf(bounds), axis) / 2 + along(size, axis) / 2 + GAP
      )
  );
  // A lane's box starts below the road; its origin is on the surface.
  point.y = el.hasAttribute('street-segment')
    ? el.object3D.getWorldPosition(new THREE.Vector3()).y
    : Math.max(0, bounds.min.y);
  return point;
}

/** The lane down the middle of a street. */
function middleLane(streetEl) {
  const lanes = lanesOf(streetEl).filter((el) => !isBoundary(el));
  return lanes[Math.floor(lanes.length / 2)];
}

function posesFor({ place, count = 1, spacing = null }, size, kind, turn = 0) {
  if (place.kind === 'on') {
    const el = elementOf(place.object);
    const laneEl =
      place.object.kind === 'street'
        ? middleLane(el)
        : place.object.kind === 'lane'
          ? el
          : null;
    if (laneEl) return posesAlongLane(laneEl, count, spacing, turn);
    if (place.object.kind === 'environment') {
      throw new CommandProblem('Nothing can stand on the sky.');
    }
    const bounds = boundsOf(el);
    const top = centerOf(bounds);
    top.y = bounds.max.y;
    return posesInRow(top, count, spacing, size);
  }
  let point;
  if (place.kind === 'next') {
    point = pointBeside(elementOf(place.object), place.side, size);
  } else if (place.kind === 'point') {
    point = new THREE.Vector3(place.point.x, place.point.y ?? 0, place.point.z);
  } else {
    point = viewCenterPoint(AFRAME.INSPECTOR.camera, kind).clone();
    // Tidy numbers, to a tenth of a metre.
    point.x = Math.round(point.x * 10) / 10;
    point.z = Math.round(point.z * 10) / 10;
  }
  return posesInRow(point, count, spacing, size);
}

const tidy = ({ x, y, z }) =>
  [x, y, z].map((n) => Number(n.toFixed(3))).join(' ');

// ---------------------------------------------------------------------------
// Adding

async function addModels(action) {
  const { thing, count } = action;
  const entry = STREET.catalog?.find(({ id }) => id === thing.id);
  const poses = posesFor(
    action,
    sizeOfMixin(thing.id),
    placementKindOfMixin(thing.id),
    entry?.baseRotation || 0
  );
  const parentId = innermostOpenGroup()?.id;
  const report = await entityCreateBatchHandler({
    ...(parentId ? { parentId } : {}),
    entities: poses.map((pose) => ({
      mixin: thing.id,
      name: thing.name,
      position: tidy(pose.position),
      ...(pose.rotation ? { rotation: tidy(pose.rotation) } : {})
    }))
  });
  const problem = report.results.find((result) => !result.ok);
  if (problem) throw new CommandProblem(problem.errors[0]);
  select(document.getElementById(report.results.at(-1).entityId));
  return count;
}

function addShapes(action) {
  const size = new THREE.Vector3(2, 2, 2);
  for (const { position } of posesFor(action, size, 'furniture')) {
    action.thing.create(position);
  }
}

function addStreet({ thing, place }) {
  const preset = streetPresets[thing.id];
  const streets = [...document.querySelectorAll('[managed-street]')];
  let point = new THREE.Vector3();
  if (place.kind === 'on') {
    throw new CommandProblem(
      'A street lies on the ground. Try: next to, or at a point.'
    );
  }
  if (place.kind === 'point') {
    point.set(place.point.x, place.point.y ?? 0, place.point.z);
  } else if (place.kind === 'next') {
    const el = elementOf(place.object);
    point = pointBeside(
      el,
      place.side,
      new THREE.Vector3(preset.width, 0, preset.length)
    );
    point.y = 0;
  } else if (streets.length) {
    // Beside the streets there are, not through them.
    const right = Math.max(...streets.map((el) => boundsOf(el).max.x));
    point.x = Math.ceil(right + preset.width / 2 + 5);
  }
  createManagedStreetFromStreetObject(point, { ...preset, name: thing.label });
}

const TRAVEL_LANES = [
  'drive-lane',
  'bike-lane',
  'bus-lane',
  'parking-lane',
  'rail'
];

/** Where a new lane goes: sidewalks stay outside it, buildings outermost. */
function laneIndex(streetEl, type, side, besideEl) {
  const lanes = lanesOf(streetEl);
  if (besideEl) return lanes.indexOf(besideEl) + (side === 'right' ? 1 : 0);
  const outside =
    type === 'boundary'
      ? []
      : type === 'sidewalk'
        ? ['boundary']
        : ['boundary', 'sidewalk'];
  const isOutside = (el) =>
    outside.includes(el.getAttribute('street-segment').type);
  let index = side === 'left' ? 0 : lanes.length;
  if (side === 'left') {
    while (index < lanes.length && isOutside(lanes[index])) index++;
    return index === lanes.length ? 0 : index;
  }
  while (index > 0 && isOutside(lanes[index - 1])) index--;
  return index === 0 ? lanes.length : index;
}

async function addLanes({ thing, street, beside, side, count }, currentUser) {
  const streetEl = elementOf(street);
  const besideEl = beside && elementOf(beside);
  const type = thing.id;
  const segmentIndex = laneIndex(streetEl, type, side, besideEl);
  const besideDirection = besideEl?.getAttribute('street-segment').direction;
  const direction = !TRAVEL_LANES.includes(type)
    ? 'none'
    : besideDirection && besideDirection !== 'none'
      ? besideDirection
      : side === 'left'
        ? 'inbound'
        : 'outbound';
  // What makes a sidewalk look like one: its curb, paving and people.
  const { color, surface, elevation, generated } = STREET.types[type] ?? {};
  for (let i = 0; i < count; i++) {
    await dispatchToolCall(
      'managedStreetUpdate',
      {
        entityId: streetEl.id,
        operation: 'add-segment',
        segmentIndex,
        segment: {
          type,
          name: thing.name,
          width: thing.width,
          direction,
          color,
          surface,
          elevation,
          // A row of buildings makes its own from its variant.
          ...(thing.variant ? {} : { generated }),
          ...(thing.variant ? { variant: thing.variant, side } : {})
        }
      },
      currentUser
    );
  }
}

// ---------------------------------------------------------------------------
// Changing

function copy({ object, times }) {
  const el = elementOf(object);
  if (object.kind === 'lane') {
    execute(
      'multi',
      Array.from({ length: times }, () => ['entityclone', el]),
      `Copy ${object.label}`
    );
    return;
  }
  const bounds = boundsOf(el);
  const size = extentOf(bounds);
  let axis = screenAxis('right');
  // A street is copied to its side, never end to end into itself.
  if (object.kind === 'street' && size.x < size.z) {
    axis = new THREE.Vector3(1, 0, 0);
  } else if (object.kind === 'street') {
    axis = new THREE.Vector3(0, 0, 1);
  }
  const step = along(size, axis) + GAP;
  const world = worldPoseOf(el);
  const commands = [];
  for (let i = 1; i <= times; i++) {
    const position = axis
      .clone()
      .multiplyScalar(step * i)
      .add(world.position);
    const local = parentPoseFor(el.parentElement, { ...world, position });
    if (!local) {
      throw new CommandProblem(`${object.label} can't be copied here.`);
    }
    commands.push([
      'entityclone',
      { entity: el, position: tidy(local.position) }
    ]);
  }
  execute('multi', commands, `Copy ${object.label}`);
}

async function resize(object, factorFor) {
  const el = elementOf(object);
  const factor = factorFor(el);
  const { position, scale } = worldPoseOf(el);
  // Keep the base where it stands: many models have their origin mid-height.
  const base = boundsOf(el).min.y;
  await updateItem(object, {
    scale: tidy({
      x: scale.x * factor,
      y: scale.y * factor,
      z: scale.z * factor
    }),
    position: tidy({
      ...position,
      y: base + (position.y - base) * factor
    })
  });
}

function dimensionOf(el, dimension) {
  const box = el.getObject3D('mesh') && measureModel(el);
  if (box) return sizeOf(box, worldPoseOf(el).scale)[dimension];
  const size = extentOf(boundsOf(el));
  return { width: size.x, height: size.y, depth: size.z }[dimension];
}

function replace({ object, thing }, things) {
  const el = elementOf(object);
  if (object.kind === 'lane') {
    execute(
      'segmentupdate',
      {
        entity: el,
        segment: {
          type: thing.id,
          name: thing.name,
          ...(thing.variant ? { variant: thing.variant } : {})
        }
      },
      `Replace ${object.label}`
    );
    return null;
  }
  // A name the user chose stays; the library's own goes with the model.
  const name = el.getAttribute('data-layer-name');
  const isLibraryName = !name || things.some((item) => item.name === name);
  return updateItem(object, {
    mixin: thing.id,
    ...(isLibraryName ? { name: thing.name } : {})
  });
}

// ---------------------------------------------------------------------------
// Undo, location

function stepHistory(direction, times) {
  const { history } = AFRAME.INSPECTOR;
  const stack = direction === 'undo' ? 'undos' : 'redos';
  const names = [];
  for (let i = 0; i < times && history[stack].length; i++) {
    const before = history[stack].length;
    const { name } = history[stack].at(-1);
    AFRAME.INSPECTOR[direction]();
    if (history[stack].length === before) break;
    names.push(name);
  }
  if (!names.length) {
    throw new CommandProblem(`There is nothing to ${direction}.`);
  }
  const done = direction === 'undo' ? 'Undid' : 'Brought back';
  return names.length === 1
    ? `${done}: ${names[0]}`
    : `${done} ${names.length} changes`;
}

/** As the File menu's location entry does, which asks for an account first. */
function openLocation(currentUser) {
  const { setModal, openSignInForGeo } = useStore.getState();
  if (currentUser) setModal('geo');
  else openSignInForGeo();
}

// ---------------------------------------------------------------------------

const listed = (items, command) =>
  items.map(({ label }) => ({ label, input: `/${command} ${label}` }));

/**
 * Run an action from `parse`. Resolves with what to show: `{ text, choices,
 * snapshot, panel }`, where `panel` is left for the Console itself to do.
 */
export async function runAction(action, { currentUser, ctx }) {
  const { object } = action;
  const done = { text: action.preview };
  switch (action.type) {
    case 'add':
      if (action.thing.kind === 'street') addStreet(action);
      else if (action.thing.kind === 'shape') {
        addShapes(action);
        if (action.count > 1) {
          done.text += ` (undo ${action.count} takes them back)`;
        }
      } else await addModels(action);
      return done;
    case 'addLane':
      await addLanes(action, currentUser);
      return done;
    case 'delete': {
      const el = elementOf(object);
      if (object.kind === 'lane') {
        execute('segmentremove', { entity: el }, `Remove ${object.label}`);
      } else {
        execute('entityremove', el, `Delete ${object.label}`);
      }
      return done;
    }
    case 'moveBy': {
      const position = screenAxis(action.direction)
        .multiplyScalar(action.distance)
        .add(worldPoseOf(elementOf(object)).position);
      await updateItem(object, { position: tidy(position) });
      return done;
    }
    case 'moveTo': {
      const el = elementOf(object);
      const size = extentOf(boundsOf(el));
      const kind = object.kind === 'street' ? 'street' : 'furniture';
      const [{ position }] = posesFor({ place: action.place }, size, kind);
      if (action.place.kind === 'point' && action.place.point.y === null) {
        position.y = worldPoseOf(el).position.y;
      }
      await updateItem(object, { position: tidy(position) });
      return done;
    }
    case 'turn': {
      const { rotation } = worldPoseOf(elementOf(object));
      await updateItem(object, {
        rotation: tidy({ ...rotation, y: rotation.y + action.degrees })
      });
      return done;
    }
    case 'resize':
      await resize(object, () => action.factor);
      return done;
    case 'resizeTo':
      await resize(object, (el) => {
        const now = dimensionOf(el, action.dimension);
        if (!(now > 0)) {
          throw new CommandProblem(`I can't measure ${object.label} yet.`);
        }
        return action.target / now;
      });
      return done;
    case 'set': {
      const el = elementOf(object);
      const { componentName, property } = action.setting;
      if (object.kind === 'lane') {
        executeSegmentUpdate(el, componentName, property, action.value);
      } else {
        updateEntity(el, componentName, property, action.value);
      }
      return done;
    }
    case 'copy':
      copy(action);
      return done;
    case 'replace':
      await replace(action, ctx.things());
      return done;
    case 'rename':
      updateEntity(elementOf(object), 'data-layer-name', null, action.name);
      return done;
    case 'visible':
      updateEntity(elementOf(object), 'visible', null, action.visible);
      return done;
    case 'select':
      select(elementOf(object));
      return done;
    case 'look': {
      const el = elementOf(object);
      select(el);
      Events.emit('objectfocus', el.object3D);
      return done;
    }
    case 'lookFromAbove':
      await orientPlanViewZoomed();
      return done;
    case 'sky':
      execute('entityupdate', {
        entity: document.getElementById('environment'),
        component: 'street-environment',
        property: 'preset',
        value: action.preset,
        noSelectEntity: true
      });
      return done;
    case 'location':
      openLocation(currentUser);
      return done;
    case 'title':
      await dispatchToolCall('updateSceneTitle', { value: action.title });
      return done;
    case 'undo':
    case 'redo':
      return { text: stepHistory(action.type, action.times) };
    case 'list':
      return action.items.length > 1
        ? { text: 'In the scene:', choices: listed(action.items, 'select') }
        : {
            text: 'The scene is empty. Try:',
            choices: [
              { label: 'add 60 ft Street', input: '/add 60 ft Street' },
              { label: 'add Tree', input: '/add Tree' }
            ]
          };
    case 'listThings':
      if (!action.items.length) {
        throw new CommandProblem(
          `The library has nothing called "${action.name}".`
        );
      }
      return { text: 'You can add:', choices: listed(action.items, 'add') };
    case 'photo': {
      const { imageData } = await dispatchToolCall('takeSnapshot', {
        type: 'focus'
      });
      return { text: 'Picture of the view', snapshot: imageData };
    }
    case 'play': {
      const sceneEl = AFRAME.scenes[0];
      if (!sceneEl.systems['mode-manager']?.hasPlayable()) {
        throw new CommandProblem(
          'Nothing in the scene moves yet. Add something to drive, or let a street play its traffic.',
          {
            choices: [
              { label: 'add Driveable Taxi', input: '/add Driveable Taxi' }
            ]
          }
        );
      }
      useStore.getState().enterViewerMode();
      sceneEl.systems['play-mode'].start({ origin: 'editor' });
      return done;
    }
    case 'save':
      useStore.getState().saveScene(false);
      return { text: currentUser ? 'Saving the scene' : 'Log in to save' };
    case 'help': {
      if (!action.command) return { ...done, panel: action };
      const { summary, usage, examples } = action.command;
      return {
        text: `${summary}: /${usage}`,
        choices: examples.map((example) => ({
          label: example,
          // To be read and changed, not run.
          input: `/${example} `
        }))
      };
    }
    default:
      // assistant, mcp, log: the Console's own.
      return { ...done, panel: action };
  }
}
