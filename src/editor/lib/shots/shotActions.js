/* global AFRAME */
/**
 * Everything the editor and the WebMCP tools do with shots (#2230). Every
 * edit is one undo step. Docs: docs/shots.md.
 */
import * as THREE from 'three';
import useStore from '@/store';
import {
  addCapture,
  addShot,
  duplicateShot,
  moveShot,
  normalizeCameraState,
  removeShot,
  sameCameraState,
  shotCameraState,
  updateShot
} from '@/tested/shot-model.js';
import { viewerStartCameraState } from '@/aframe-components/play/viewer-start-pose.js';
import Events from '../Events.js';
import { getCurrentCameraState } from '../cameraUtils.js';
import {
  createUniqueId,
  ensureViewerStartAtCurrentView,
  getViewerStartEntity,
  viewerStartUpdates
} from '../entity.jsx';
import { writeStoryboard } from './storyboard.js';

const ARRIVAL_TIMEOUT_MS = 4000;

const currentShots = () => useStore.getState().shots;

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

/** Is the active shot what the viewport shows now? */
export function isViewOnActiveShot() {
  const { shots, activeShotId } = useStore.getState();
  const shot = shots.find((s) => s.id === activeShotId);
  return !!shot && sameCameraState(shotCameraState(shot), currentView());
}

/** The active shot's id while the view still is that shot, else ''. */
export const shotIdOfCurrentView = () =>
  isViewOnActiveShot() ? useStore.getState().activeShotId : '';

/**
 * The shot the Starting View shows, or null. The link alone is not enough:
 * moving the Starting View any other way (gizmo, thumbnail, menu) leaves it
 * somewhere else, and it is then no longer that shot.
 */
export function startingShotId() {
  const el = getViewerStartEntity();
  const id = el?.getAttribute('viewer-start')?.shotId;
  const shot = id && currentShots().find((s) => s.id === id);
  return shot &&
    sameCameraState(shotCameraState(shot), viewerStartCameraState(el))
    ? id
    : null;
}

const modeManager = () => AFRAME.scenes[0]?.systems?.['mode-manager'];

// A second shot makes a sequence: suggest playing it on Start, as a saved and
// undoable choice the author sees in the panel. Only where Start would
// otherwise leave the camera to the visitor, and nothing was chosen yet.
function suggestedStartAction(shots) {
  return shots.length >= 2 &&
    !useStore.getState().startAction &&
    modeManager()?.getStartAction() === 'explore'
    ? 'shots'
    : undefined;
}

function run(name, shots, activeShotId, extra = []) {
  const startAction =
    shots.length > currentShots().length
      ? suggestedStartAction(shots)
      : undefined;
  const commands = [['shots', { shots, activeShotId, startAction }], ...extra];
  AFRAME.INSPECTOR.execute('multi', commands, name);
}

/** Save a view as a new shot (default: the current one) after the last. */
export function createShot({ name, cameraState = requireView(), index } = {}) {
  const id = createUniqueId();
  const shots = addShot(currentShots(), { id, name, cameraState }, index);
  run('Add Shot', shots, id);
  return getShot(id);
}

/**
 * Change a shot's name and / or view. If the Starting View shows this shot it
 * moves along, in the same undo step.
 */
export function editShot(id, changes) {
  const shots = updateShot(currentShots(), id, changes);
  const moved = changes.cameraState !== undefined;
  const follow = moved && startingShotId() === id;
  run(
    moved ? 'Update Shot' : 'Rename Shot',
    shots,
    moved ? id : undefined,
    follow
      ? viewerStartUpdates(getViewerStartEntity(), {
          cameraState: shotCameraState(shots.find((s) => s.id === id)),
          shotId: id
        })
      : []
  );
  return getShot(id);
}

export const updateShotToCurrentView = (id) =>
  editShot(id, { cameraState: requireView() });

/** The copy becomes the active shot, so the next Update changes the copy. */
export function copyShot(id) {
  const newId = createUniqueId();
  run('Duplicate Shot', duplicateShot(currentShots(), id, newId), newId);
  return getShot(newId);
}

export function reorderShot(id, toIndex) {
  const shots = moveShot(currentShots(), id, toIndex);
  if (shots.every((s, i) => s === currentShots()[i])) return;
  run('Move Shot', shots);
}

/**
 * Delete a shot. If it was the starting view, the scene still opens there:
 * the Starting View keeps its pose and only loses the link.
 */
export function deleteShot(id) {
  const start = getViewerStartEntity();
  const shots = removeShot(currentShots(), id);
  const { activeShotId } = useStore.getState();
  run(
    'Delete Shot',
    shots,
    activeShotId === id ? null : undefined,
    start?.getAttribute('viewer-start')?.shotId === id
      ? [
          [
            'entityupdate',
            {
              entity: start,
              component: 'viewer-start',
              property: 'shotId',
              value: '',
              noSelectEntity: true
            }
          ]
        ]
      : []
  );
}

/** Choose what Start does (src/tested/start-action.js). */
export function setStartAction(startAction) {
  const options = modeManager().getStartActionOptions();
  if (!options.includes(startAction)) {
    throw new Error(
      `This scene cannot start with "${startAction}". Options: ${options.join(', ')}.`
    );
  }
  AFRAME.INSPECTOR.execute('shots', { startAction }, 'Change Start Action');
}

/** Preview the shots as a visitor sees them; Stop returns to the editor. */
export function playShots() {
  useStore.getState().enterViewerMode();
  AFRAME.scenes[0].systems['play-mode'].start({
    origin: 'editor',
    action: 'shots'
  });
}

/** Move (or create) the scene's Starting View at this shot. */
export function setStartingShot(id) {
  ensureViewerStartAtCurrentView({
    cameraState: shotCameraState(getShot(id)),
    shotId: id
  });
}

/**
 * Glide the viewport to a shot. Resolves true once the view is the shot,
 * false if something else took the camera first.
 */
export async function activateShot(id) {
  const cameraState = shotCameraState(getShot(id));
  useStore.setState({ activeShotId: id });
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
 * Remember an asset made from a shot, with the pose it was taken from. Not an
 * undo step: the asset exists whatever the user undoes. Ignored if the shot
 * is not in the open scene (deleted, or another scene was opened meanwhile).
 */
export function linkShotCapture(shotId, capture) {
  const { shots, shotCaptures } = useStore.getState();
  if (!shots.some((s) => s.id === shotId)) return;
  writeStoryboard({ captures: addCapture(shotCaptures, shotId, capture) });
  // Autosave and the save status listen for edits here.
  Events.emit('historychanged', { type: 'shotcapture', name: 'Link Capture' });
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
