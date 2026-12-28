/* global AFRAME */
/**
 * Shot tools for agents (#2230): the list the user sees in the Story tab.
 * Every edit goes through lib/shots/shotActions.js, as the tab's do,
 * so it is undoable and shows at once. Views are resolved poses in the format
 * of ../geo/cameraPose.js. Docs: docs/webmcp.md, docs/shots.md.
 */
import * as THREE from 'three';
import useStore from '@/store';
import { normalizeCameraState, shotCameraState } from '@/tested/shot-model.js';
import { MOVES, motionOf } from '@/tested/shot-motion.js';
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
  isViewOnShot,
  previewMotion,
  reorderShot,
  setPlaySettings,
  setShotMotion
} from '../shots/shotActions.js';
import { captureShot } from '../shots/captureShot.js';
import { findShotCaptures } from '../shots/shotCaptures.js';
import { renderImageForAgent } from '../aiRender/renderRequests.js';
import { poseSchema, readViewportPose } from './cameraTools.js';

const ARRIVAL_NOTE =
  'The viewport did not settle on this view (the user may have moved the camera, or Play mode has it). The shot is unchanged.';

// The scene's play settings as they apply now.
function playSettings() {
  const { story } = useStore.getState();
  const manager = AFRAME.scenes[0].systems?.['mode-manager'];
  return {
    ending: manager?.getEnding(),
    autoStart: story.autoStart,
    freeLook: story.freeLook
  };
}

function viewportAspect() {
  const { width, height } = AFRAME.scenes[0].renderer.domElement;
  return width / height;
}

function describeShot(shot) {
  const { story, activeShotId } = useStore.getState();
  const index = story.shots.findIndex((s) => s.id === shot.id);
  const cameraState = shotCameraState(shot);
  const { pose, warnings } = readViewportPose(
    cameraFor(cameraState, viewportAspect())
  );
  return {
    shotId: shot.id,
    name: shot.name,
    index,
    pose,
    cameraPosition: cameraState.position,
    motion: motionOf(shot)?.move ?? 'off',
    sceneOpensHere: index === 0,
    isActive: activeShotId === shot.id,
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

// Open the Story tab, so the user watches the list change.
const reveal = () => useStore.getState().setLeftPanelTab('story');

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
      "List the scene's shots: the ordered, named camera views in the Story tab. The scene opens at the first one, and with two or more, visitors go through them with Next. Each has its shotId, index, resolved reusable `pose`, and whether it is the active shot. `playSettings.ending` is what follows the last shot (with fewer than two, what Start does): `drive` or `fly` if the scene has a car or helicopter, else `explore`, which after shots means only Start over. It cannot be set. The other play settings: see setPlaySettings. `activeShotModified` is true when the user has moved the viewport away from the active shot. With `includeCaptures`, each shot also lists the gallery pictures made from it.",
    inputSchema: schema({
      includeCaptures: {
        type: 'boolean',
        description:
          "Also look up the pictures made from each shot, in the user's own assets and their teams' libraries. Slower."
      }
    }),
    handler: async ({ includeCaptures }, currentUser) => {
      const { story, activeShotId } = useStore.getState();
      const sceneId = includeCaptures && STREET.utils.getCurrentSceneId();
      const active = story.shots.find((s) => s.id === activeShotId);
      const shots = await Promise.all(
        story.shots.map(async (shot) => ({
          ...describeShot(shot),
          ...(includeCaptures && {
            captures: await findShotCaptures(shot.id, currentUser, sceneId)
          })
        }))
      );
      return {
        shots,
        activeShotId: active ? active.id : null,
        activeShotModified: active ? !isViewOnShot(active) : false,
        playSettings: playSettings()
      };
    }
  },
  {
    name: 'createShot',
    description:
      'Save a camera view as a named shot at the end of the list (or at `index`). Without `pose` it saves what the user sees now. With `pose` it saves that view and moves the shared viewport there, so the user can inspect and adjust it; if they do, call updateShot without a pose to keep their framing. Do not capture final images before the user has seen the view. A new shot gets a slow automatic camera `motion`, seen only while the shots play; updateShot changes it or turns it off.',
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
    name: 'captureShot',
    description:
      'Save a still of a shot to its captures, where the user sees it in the Story tab and listShots { includeCaptures: true } lists it: the same picture opening Screenshot & Render on the shot saves, with no dialog, AI render or tokens. Each call saves ONE new picture, so use captureView to preview. It takes what the viewport shows, at its size, and never moves the camera: the viewport must be on the shot (activateShot first). If the camera or the selected shot changes meanwhile, or the map does not finish loading, it fails and saves nothing. Returns `shotId`, `captureId` (a gallery asset id, which requestRender takes as a source), `owner` and the picture. Needs a signed-in user and a saved scene.',
    inputSchema: schema({
      shotId: {
        type: 'string',
        description: 'The shot id, from listShots. Default: the active shot.'
      },
      readyTimeoutMs: {
        type: 'number',
        description:
          'Longest wait for the map to load, milliseconds (default 10000, max 30000).'
      },
      requireReady: {
        type: 'boolean',
        description:
          'Default true: save nothing if the map is not ready in time. false saves the picture anyway, with a warning in `mapReadiness`.'
      }
    }),
    mutating: true,
    consequential: true,
    handler: async (args, currentUser) => {
      if (!currentUser?.uid) {
        useStore.getState().setModal('signin');
        throw new Error(
          "Not signed in, and captures are saved to the user's assets. The sign-in modal is now open in the 3DStreet tab: ask the user to sign in, then call captureShot again."
        );
      }
      const { dataUrl, orgId, ...metadata } = await captureShot(
        args,
        currentUser
      );
      const result = {
        ...metadata,
        savedTo: orgId ? 'team library' : "the user's own assets"
      };
      // It is saved by now: a failed preview must not read as a failed capture.
      try {
        return {
          caption: `Saved as capture ${result.captureId} of shot ${result.shotId}.`,
          imageData: await renderImageForAgent(dataUrl),
          metadata: result
        };
      } catch (error) {
        console.warn('could not prepare the capture for the agent:', error);
        return {
          ...result,
          warnings: ['Saved, but the picture could not be attached.']
        };
      }
    }
  },
  {
    name: 'updateShot',
    description:
      'Change a shot: its `name`, its view, or its `motion`. Pass `pose` for an explicit view (the viewport moves there), or `useCurrentView: true` to save what the user sees now, for example after they adjusted the framing.',
    inputSchema: schema(
      {
        shotId: shotIdProperty,
        name: { type: 'string', description: 'New name.' },
        pose: poseSchema,
        useCurrentView: {
          type: 'boolean',
          description: 'Save the current viewport view into the shot.'
        },
        motion: {
          type: 'string',
          enum: ['off', 'auto', ...MOVES],
          description:
            "A slow, small camera move while the shot is on screen, starting from the shot's view. `auto` picks one that suits the view and has room; the user sees it play. Prefer `auto`."
        }
      },
      ['shotId']
    ),
    mutating: true,
    handler: async ({ shotId, name, pose, useCurrentView, motion }) => {
      if (pose && useCurrentView) {
        throw new Error('Pass either pose or useCurrentView, not both.');
      }
      const changesView = !!pose || !!useCurrentView;
      if (!changesView && name === undefined && motion === undefined) {
        throw new Error(
          'Nothing to change: pass name, pose, useCurrentView or motion.'
        );
      }
      getShot(shotId);
      let cameraState = stateFromPose(pose);
      if (useCurrentView) {
        cameraState = currentView();
        if (!cameraState) throw new Error('The viewport is orthographic.');
      }
      if (changesView || name !== undefined || motion === 'off') {
        editShot(shotId, {
          ...(name !== undefined && { name }),
          ...(cameraState && { cameraState }),
          ...(motion === 'off' && { motion: null })
        });
      }
      const moves = motion !== undefined && motion !== 'off';
      if (moves) {
        setShotMotion(shotId, motion === 'auto' ? {} : { move: motion });
      }
      reveal();
      if (pose) return show(getShot(shotId));
      if (moves) previewMotion(shotId);
      return describeShot(getShot(shotId));
    }
  },
  {
    name: 'duplicateShot',
    description:
      'Copy a shot. The copy goes right after it, with its own shotId, and becomes the active shot.',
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
      'Move a shot so that it ends up at `toIndex` (0-based) in the list. The scene opens at the shot at index 0, so moving one there changes that. Returns the new order.',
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
        order: useStore.getState().story.shots.map((s, index) => ({
          index,
          shotId: s.id,
          name: s.name
        }))
      };
    }
  },
  {
    name: 'deleteShot',
    description:
      'Delete a shot. Undoable. Deleting the first one makes the scene open at the next.',
    inputSchema: schema({ shotId: shotIdProperty }, ['shotId']),
    mutating: true,
    handler: async ({ shotId }) => {
      const { name } = getShot(shotId);
      deleteShot(shotId);
      reveal();
      return { deleted: { shotId, name } };
    }
  },
  {
    name: 'setPlaySettings',
    description:
      'Clear a play setting of an older scene, for everyone who opens it. Both apply only with one shot or none: a scene with two or more always opens live on the first, visitors press Next, and the camera is fixed.',
    inputSchema: schema({
      autoStart: {
        type: 'boolean',
        enum: [false],
        description: 'Stop a scene with one shot or none from starting itself.'
      },
      freeLook: {
        type: 'boolean',
        enum: [true],
        description:
          'Let visitors move the camera in a scene with one shot or none.'
      }
    }),
    mutating: true,
    handler: async ({ autoStart, freeLook }) => {
      setPlaySettings({ autoStart, freeLook });
      reveal();
      return playSettings();
    }
  }
];
