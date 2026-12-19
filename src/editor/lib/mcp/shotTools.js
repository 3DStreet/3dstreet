/* global AFRAME */
/**
 * Shot tools for agents (#2230): the storyboard the user sees in the Shots
 * panel. Every edit goes through lib/shots/shotActions.js, as the panel's do,
 * so it is undoable and shows at once. Views are resolved poses in the format
 * of ../geo/cameraPose.js. Docs: docs/webmcp.md, docs/shots.md.
 */
import * as THREE from 'three';
import useStore from '@/store';
import {
  normalizeCameraState,
  sameCameraState,
  shotCameraState
} from '@/tested/shot-model.js';
import { START_ACTIONS } from '@/tested/start-action.js';
import { resolvePose } from '../geo/cameraPose.js';
import {
  activateShot,
  cameraFor,
  copyShot,
  createShot,
  currentView,
  deleteShot,
  editShot,
  getShot,
  reorderShot,
  setStartAction,
  setStartingShot,
  startingShotId
} from '../shots/shotActions.js';
import { poseSchema, readViewportPose } from './cameraTools.js';

const ARRIVAL_NOTE =
  'The viewport did not settle on this view (the user may have moved the camera, or Play mode has it). The shot is unchanged.';

const startAction = () =>
  AFRAME.scenes[0].systems?.['mode-manager']?.getStartAction();

function viewportAspect() {
  const { width, height } = AFRAME.scenes[0].renderer.domElement;
  return width / height;
}

function describeShot(shot) {
  const { shots, activeShotId, shotCaptures } = useStore.getState();
  const cameraState = shotCameraState(shot);
  const { pose, warnings } = readViewportPose(
    cameraFor(cameraState, viewportAspect())
  );
  return {
    shotId: shot.id,
    name: shot.name,
    index: shots.findIndex((s) => s.id === shot.id),
    pose,
    cameraPosition: cameraState.position,
    isStartingView: startingShotId() === shot.id,
    isActive: activeShotId === shot.id,
    captures: shotCaptures[shot.id] || [],
    ...(warnings.length ? { warnings } : {})
  };
}

/** The camera state of a `pose` argument, or undefined for "as it is". */
function stateFromPose(pose) {
  if (!pose) return undefined;
  if (pose.projection === 'orthographic') {
    throw new Error('A shot is a perspective view; it cannot be orthographic.');
  }
  const { camera } = resolvePose(pose, AFRAME.scenes[0].renderer.domElement);
  const euler = new THREE.Euler().setFromQuaternion(camera.quaternion, 'XYZ');
  return normalizeCameraState({
    position: camera.position,
    rotation: euler,
    zoom: camera.fov
  });
}

// Open the panel, so the user watches the storyboard change.
const reveal = () => useStore.getState().setShotsPanelOpen(true);

// Show a view the agent composed, so the user can look and correct it.
async function show(shot) {
  const arrived = await activateShot(shot.id);
  return {
    ...describeShot(getShot(shot.id)),
    viewportShowsShot: arrived,
    ...(arrived ? {} : { note: ARRIVAL_NOTE })
  };
}

const shotIdProperty = {
  type: 'string',
  description: 'The shot id, from listShots.'
};

const schema = (properties, required = []) => ({
  type: 'object',
  properties,
  required
});

export const mcpShotTools = [
  {
    name: 'listShots',
    description:
      "List the scene's shots: the ordered, named camera views in the Shots panel. Each has its shotId, index, resolved reusable `pose`, whether it is the starting view or the active shot, and `captures` (gallery assets made from it, each with the camera state at capture time). `startAction` is what the Start button does (see setStartAction). `activeShotModified` is true when the user has moved the viewport away from the active shot.",
    inputSchema: schema({}),
    handler: async () => {
      const { shots, activeShotId } = useStore.getState();
      const active = shots.find((s) => s.id === activeShotId);
      return {
        shots: shots.map(describeShot),
        activeShotId: active ? active.id : null,
        activeShotModified: active
          ? !sameCameraState(shotCameraState(active), currentView())
          : false,
        startingShotId: startingShotId(),
        startAction: startAction()
      };
    }
  },
  {
    name: 'createShot',
    description:
      'Save a camera view as a named shot at the end of the list (or at `index`). Without `pose` it saves what the user sees now. With `pose` it saves that view and moves the shared viewport there, so the user can inspect and adjust it; if they do, call updateShot without a pose to keep their framing. Do not capture final images before the user has seen the view.',
    inputSchema: schema({
      name: {
        type: 'string',
        description: 'Short name, e.g. "Approach". Default "Shot N".'
      },
      pose: poseSchema,
      index: {
        type: 'number',
        description: '0-based place in the list. Default: last.'
      }
    }),
    mutating: true,
    handler: async ({ name, pose, index }) => {
      if (index !== undefined && (!Number.isInteger(index) || index < 0)) {
        throw new Error('index must be a whole number from 0.');
      }
      const cameraState = stateFromPose(pose);
      const shot = createShot({ name, cameraState, index });
      reveal();
      return cameraState ? show(shot) : describeShot(shot);
    }
  },
  {
    name: 'activateShot',
    description:
      "Move the shared editor viewport to a shot's saved view and wait until it arrives. Changes nothing in the scene.",
    inputSchema: schema({ shotId: shotIdProperty }, ['shotId']),
    handler: async ({ shotId }) => {
      const shot = getShot(shotId);
      reveal();
      return show(shot);
    }
  },
  {
    name: 'updateShot',
    description:
      'Change a shot: its `name`, its view, or both. Pass `pose` for an explicit view (the viewport moves there), or `useCurrentView: true` to save what the user sees now, for example after they adjusted the framing. If the shot is the starting view, the starting view moves with it.',
    inputSchema: schema(
      {
        shotId: shotIdProperty,
        name: { type: 'string', description: 'New name.' },
        pose: poseSchema,
        useCurrentView: {
          type: 'boolean',
          description: 'Save the current viewport view into the shot.'
        }
      },
      ['shotId']
    ),
    mutating: true,
    handler: async ({ shotId, name, pose, useCurrentView }) => {
      if (pose && useCurrentView) {
        throw new Error('Pass either pose or useCurrentView, not both.');
      }
      if (!pose && !useCurrentView && name === undefined) {
        throw new Error(
          'Nothing to change: pass name, pose or useCurrentView.'
        );
      }
      getShot(shotId);
      let cameraState = stateFromPose(pose);
      if (useCurrentView) {
        cameraState = currentView();
        if (!cameraState) throw new Error('The viewport is orthographic.');
      }
      const shot = editShot(shotId, {
        ...(name !== undefined && { name }),
        ...(cameraState && { cameraState })
      });
      reveal();
      return pose ? show(shot) : describeShot(shot);
    }
  },
  {
    name: 'duplicateShot',
    description:
      'Copy a shot. The copy goes right after it, with its own shotId and no captures, and becomes the active shot.',
    inputSchema: schema({ shotId: shotIdProperty }, ['shotId']),
    mutating: true,
    handler: async ({ shotId }) => {
      const copy = copyShot(shotId);
      reveal();
      return describeShot(copy);
    }
  },
  {
    name: 'reorderShot',
    description:
      'Move a shot so that it ends up at `toIndex` (0-based) in the list. Returns the new order.',
    inputSchema: schema(
      {
        shotId: shotIdProperty,
        toIndex: { type: 'number', description: 'Its final 0-based index.' }
      },
      ['shotId', 'toIndex']
    ),
    mutating: true,
    handler: async ({ shotId, toIndex }) => {
      reorderShot(shotId, toIndex);
      reveal();
      return {
        order: useStore
          .getState()
          .shots.map((s, index) => ({ index, shotId: s.id, name: s.name }))
      };
    }
  },
  {
    name: 'deleteShot',
    description:
      'Delete a shot. Undoable. If it was the starting view, the scene still opens at that view; it just no longer belongs to a shot.',
    inputSchema: schema({ shotId: shotIdProperty }, ['shotId']),
    mutating: true,
    handler: async ({ shotId }) => {
      const { name } = getShot(shotId);
      const wasStartingView = startingShotId() === shotId;
      deleteShot(shotId);
      reveal();
      return { deleted: { shotId, name }, wasStartingView };
    }
  },
  {
    name: 'setStartingShot',
    description:
      "Make the scene open at this shot, for everyone. It moves the scene's one Starting View there (creating it if needed). Does not change the scene thumbnail.",
    inputSchema: schema({ shotId: shotIdProperty }, ['shotId']),
    mutating: true,
    handler: async ({ shotId }) => {
      setStartingShot(shotId);
      reveal();
      // A new Starting View entity takes a frame to load its pose.
      const system = AFRAME.scenes[0].systems?.['viewer-start'];
      await new Promise((resolve) =>
        system ? system.whenReady(resolve) : resolve()
      );
      return describeShot(getShot(shotId));
    }
  },
  {
    name: 'setStartAction',
    description:
      'Choose what the Start button does with the camera, for everyone who opens the scene: "shots" plays the shots in order, "explore" leaves the camera to the visitor, "drive" / "fly" put them in the scene\'s vehicle. Adding a second shot to a scene without a choice or a vehicle sets "shots".',
    inputSchema: schema({ action: { type: 'string', enum: START_ACTIONS } }, [
      'action'
    ]),
    mutating: true,
    handler: async ({ action }) => {
      setStartAction(action);
      reveal();
      return { startAction: startAction() };
    }
  }
];
