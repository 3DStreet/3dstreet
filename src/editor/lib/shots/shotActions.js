/* global AFRAME */
/**
 * Everything the editor and the WebMCP tools do with the story (#2230): its
 * shots and its play settings. Every edit is one undo step, and
 * the first one converts an old scene (ShotsCommand). Docs: docs/shots.md.
 */
import * as THREE from 'three';
import useStore from '@/store';
import {
  addShot,
  duplicateShot,
  moveShot,
  normalizeCameraState,
  removeShot,
  sameCameraState,
  shotCameraState,
  updateShot
} from '@/tested/shot-model.js';
import Events from '../Events.js';
import { getCurrentCameraState } from '../cameraUtils.js';
import { createUniqueId } from '../entity.jsx';
import { POSE_LIMITS } from '../geo/cameraPose.js';
import { motionOf } from '@/tested/shot-motion.js';
import { planMotion } from './planMotion.js';

const ARRIVAL_TIMEOUT_MS = 4000;

const currentShots = () => useStore.getState().story.shots;

export function getShot(id) {
  const shot = currentShots().find((s) => s.id === id);
  if (!shot) throw new Error(`Shot ${id} not found`);
  return shot;
}

/** The view on screen, or null under an orthographic camera (not a shot). */
export function currentView() {
  if (!AFRAME.scenes[0]?.camera?.isPerspectiveCamera) return null;
  return normalizeCameraState(getCurrentCameraState());
}

function requireView() {
  const view = currentView();
  if (!view) {
    throw new Error('A shot needs a perspective view. Switch to perspective.');
  }
  return view;
}

/** The viewport's vertical field of view, or null under an orthographic camera. */
export function viewportFov() {
  const camera = AFRAME.INSPECTOR?.camera;
  return camera?.isPerspectiveCamera ? camera.fov : null;
}

/**
 * Preview a lens (#2251): only the viewport camera's vertical field of view
 * changes, never its position or direction, and nothing is saved. Update to
 * current view, or a new shot, commits it like any other view.
 */
export function previewFov(fovDeg) {
  const camera = AFRAME.INSPECTOR?.camera;
  if (!camera?.isPerspectiveCamera) {
    throw new Error(
      'The lens needs a perspective view. Switch to perspective.'
    );
  }
  const fov = Math.min(
    POSE_LIMITS.fovMaxDeg,
    Math.max(POSE_LIMITS.fovMinDeg, Number(fovDeg))
  );
  if (!Number.isFinite(fov)) throw new Error('fov must be a number');
  camera.fov = fov;
  camera.updateProjectionMatrix();
  return fov;
}

/** Is this shot what the viewport shows now? */
export const isViewOnShot = (shot) =>
  sameCameraState(shotCameraState(shot), currentView());

/** The shot the viewport shows, the selected one first, else ''. */
export function shotIdOfCurrentView() {
  const { activeShotId } = useStore.getState();
  const matches = currentShots().filter(isViewOnShot);
  const shot = matches.find((s) => s.id === activeShotId) || matches[0];
  return shot?.id || '';
}

/* ---------------- selection ---------------- */

/**
 * Select a row of the Story tab: a shot's id, or null. The right panel shows it, so it replaces a selected object, as selecting an
 * object replaces it (Inspector.selectEntity).
 */
export function selectStoryRow(id) {
  if (id) {
    if (AFRAME.INSPECTOR.selectedEntity) AFRAME.INSPECTOR.selectEntity(null);
    useStore.getState().setRightPanelTab('properties');
  }
  useStore.setState({ activeShotId: id });
}

/**
 * Select a shot and glide the viewport to it. Resolves true once the view is
 * the shot, false if something else took the camera first.
 */
export async function activateShot(id) {
  const cameraState = shotCameraState(getShot(id));
  selectStoryRow(id);
  const inspector = AFRAME.INSPECTOR;
  // The controls ignore poses while an orthographic view is up.
  if (!inspector.camera?.isPerspectiveCamera) {
    Events.emit('cameraperspectivetoggle');
  }
  inspector.controls.focusCameraState(cameraState);
  const t0 = Date.now();
  while (Date.now() - t0 < ARRIVAL_TIMEOUT_MS) {
    if (sameCameraState(cameraState, currentView())) return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return false;
}

/**
 * Remember the view and the selection; the function returned puts them back.
 * For work that visits shots (AI render batches, #2267).
 */
export function holdView() {
  const inspector = AFRAME.INSPECTOR;
  const view = currentView();
  const { activeShotId } = useStore.getState();
  const { selectedEntity } = inspector;
  return () => {
    if (view) inspector.controls.focusCameraState(view);
    if (selectedEntity?.isConnected) inspector.selectEntity(selectedEntity);
    else selectStoryRow(activeShotId);
  };
}

/* ---------------- edits ---------------- */

function run(name, story, activeShotId) {
  AFRAME.INSPECTOR.execute('shots', { story, activeShotId }, name);
}

/**
 * Save a view as a new shot (default: the current one) after the last. It gets
 * Auto motion (#2328), which only shows while the shots play.
 */
export function createShot({ name, cameraState = requireView(), index } = {}) {
  const id = createUniqueId();
  run(
    'Add Shot',
    {
      shots: addShot(
        currentShots(),
        { id, name, cameraState, motion: motionFor(cameraState) },
        index
      )
    },
    id
  );
  return getShot(id);
}

const motionFor = (cameraState, options) =>
  planMotion(cameraState, cameraFor(cameraState, 16 / 9), options);

// A shot with motion keeps having one when its view changes, chosen anew: the
// old move may suit the new view badly, or start inside something.
const withMotion = (shot, changes) =>
  changes.cameraState && changes.motion === undefined && shot.motion
    ? { ...changes, motion: motionFor(changes.cameraState) }
    : changes;

/** Change a shot's name, view and / or motion (null for none). */
export function editShot(id, changes) {
  const moved = changes.cameraState !== undefined;
  const all = withMotion(getShot(id), changes);
  const renamed = changes.motion === undefined;
  run(
    moved ? 'Update Shot' : renamed ? 'Rename Shot' : 'Change Shot Motion',
    { shots: updateShot(currentShots(), id, all) },
    moved ? id : undefined
  );
  return getShot(id);
}

export const updateShotToCurrentView = (id) =>
  editShot(id, { cameraState: requireView() });

/**
 * Auto motion (#2328): choose a move for the shot's view, and save it.
 * `after` takes the next choice instead; `move` a particular one.
 */
export function setShotMotion(id, options) {
  const motion = motionFor(shotCameraState(getShot(id)), options);
  if (!motion) {
    throw new Error('There is no room for the camera to move here.');
  }
  return editShot(id, { motion });
}

/** Show the shot's motion in the viewport, starting from the shot's view. */
export function previewMotion(id) {
  const shot = getShot(id);
  const motion = motionOf(shot);
  if (!motion) return;
  if (!AFRAME.INSPECTOR.camera?.isPerspectiveCamera) {
    Events.emit('cameraperspectivetoggle');
  }
  AFRAME.INSPECTOR.controls.playShotMotion(shotCameraState(shot), motion, {
    fromView: true
  });
}

/** The copy is selected, so the next Update changes the copy. */
export function copyShot(id) {
  const newId = createUniqueId();
  run(
    'Duplicate Shot',
    { shots: duplicateShot(currentShots(), id, newId) },
    newId
  );
  return getShot(newId);
}

/** Moving a shot to or from the first place changes where the scene opens. */
export function reorderShot(id, toIndex) {
  const shots = moveShot(currentShots(), id, toIndex);
  if (shots.every((s, i) => s === currentShots()[i])) return;
  run('Move Shot', { shots });
}

export const deleteShot = (id) => deleteShots([id]);

/** Delete several shots as one undo step. */
export function deleteShots(ids) {
  run(ids.length > 1 ? 'Delete Shots' : 'Delete Shot', {
    shots: ids.reduce(removeShot, currentShots())
  });
}

/**
 * Make the scene open at the current view, as Set as thumbnail does: move
 * shot 1 there, or create it. Returns whether the opening view changed; an
 * orthographic view cannot be one.
 */
export function setOpeningView() {
  const cameraState = currentView();
  const [first] = currentShots();
  if (!cameraState || (first && isViewOnShot(first))) return false;
  const shots = first
    ? updateShot(currentShots(), first.id, withMotion(first, { cameraState }))
    : addShot([], {
        id: createUniqueId(),
        cameraState,
        motion: motionFor(cameraState)
      });
  run('Set Opening View', { shots });
  return true;
}

/**
 * Change `autoStart` and `freeLook`: settings of older scenes, which nothing
 * turns on any more.
 */
export function setPlaySettings({ autoStart, freeLook }) {
  const { story } = useStore.getState();
  const changes = Object.fromEntries(
    Object.entries({ autoStart, freeLook }).filter(
      ([key, value]) => value !== undefined && value !== story[key]
    )
  );
  if (Object.keys(changes).length) run('Change Play Settings', changes);
}

/** Play from this shot, as visitors see it; Stop returns here. */
export function playFromShot(id) {
  const shotIndex = currentShots().indexOf(getShot(id));
  useStore.getState().enterViewerMode();
  AFRAME.scenes[0].systems['play-mode'].start({
    origin: 'editor',
    shotIndex
  });
}

/** A camera posed as `cameraState`, not part of any scene. */
export function cameraFor(cameraState, aspect, far = 20000) {
  const { position: p, rotation: r, zoom } = cameraState;
  const camera = new THREE.PerspectiveCamera(zoom, aspect, 0.1, far);
  camera.position.set(p.x, p.y, p.z);
  camera.rotation.set(r.x, r.y, r.z, 'XYZ');
  camera.updateMatrixWorld(true);
  return camera;
}
