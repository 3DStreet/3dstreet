/* global STREET */
/**
 * Save the viewport's picture of a shot as one of its captures (#2275), as
 * opening Screenshot & Render on that shot does: the same screenshot, library
 * and metadata, without the modal or an AI render. Docs: docs/shots.md,
 * docs/webmcp.md.
 */
import useStore from '@/store';
import { sameCameraState } from '@/tested/shot-model.js';
import { teamAssetOwner } from '@shared/assets/assetOwner.js';
import {
  captureScreenshotAsJpeg,
  saveScreenshotToGallery
} from '../../api/snapshot';
import { summarizeReadiness } from '../geo/diagnosticCapture.js';
import { waitForMapReady } from '../geo/mapReadiness.js';
import { currentView, getShot, isViewOnShot } from './shotActions.js';

const DEFAULT_READY_TIMEOUT_MS = 10000;

/**
 * Never moves the camera, selects a shot or edits the scene. Throws, with
 * nothing saved, unless the viewport shows the shot from the call until the
 * picture is taken.
 * @param {{ shotId?: string, readyTimeoutMs?: number, requireReady?: boolean }}
 *   options `shotId` defaults to the active shot
 * @returns {Promise<{ shotId, captureId, owner, orgId, dataUrl, width, height,
 *   cameraState, mapReadiness }>}
 */
export async function captureShot(
  {
    shotId = useStore.getState().activeShotId,
    readyTimeoutMs = DEFAULT_READY_TIMEOUT_MS,
    requireReady = true
  },
  user
) {
  if (!shotId) {
    throw new Error('No shot is active. Pass a shotId, from listShots.');
  }
  const sceneId = STREET.utils.getCurrentSceneId();
  // Captures are found by scene and shot, so without a scene id the picture
  // could be saved and never listed.
  if (!sceneId) {
    throw new Error(
      'The scene has never been saved, so a capture could not be tied to it. Call saveScene first. Nothing was captured.'
    );
  }
  if (!isViewOnShot(getShot(shotId))) {
    throw new Error(
      `The viewport does not show shot ${shotId}. Call activateShot to go to it, or updateShot with useCurrentView to save the user's new framing into it, then try again. Nothing was captured.`
    );
  }
  const cameraState = currentView();
  const { activeShotId } = useStore.getState();

  const requireUnchanged = () => {
    let changed = null;
    if (STREET.utils.getCurrentSceneId() !== sceneId) {
      changed = 'another scene was opened';
    } else if (!sameCameraState(cameraState, currentView())) {
      changed = 'the camera moved';
    } else if (useStore.getState().activeShotId !== activeShotId) {
      changed = 'another shot was selected';
    } else if (!isViewOnShot(getShot(shotId))) {
      changed = 'the shot was changed';
    }
    if (changed) {
      throw new Error(
        `Mismatch: ${changed} during the capture of shot ${shotId}. Nothing was saved. Check with the user, then call activateShot and try again.`
      );
    }
  };

  const readiness = await waitForMapReady({ timeoutMs: readyTimeoutMs });
  requireUnchanged();
  if (readiness.timedOut && requireReady) {
    throw new Error(
      `The map did not finish loading for this shot within ${readiness.waitedMs} ms (${readiness.visual.incomplete.join(', ')}). Nothing was saved; retry with a longer readyTimeoutMs, or pass requireReady: false to save it as it is.`
    );
  }

  const isPro = !!(user.isPro || user.isProTeam);
  const { dataUrl, width, height } = await captureScreenshotAsJpeg(isPro);
  // Encoding takes a moment, and the image element is shared with the
  // thumbnail: only a view that never changed is certainly this shot's.
  requireUnchanged();

  const { assetId, orgId } = await saveScreenshotToGallery(
    dataUrl,
    {
      source: 'screenshot',
      model: 'Editor Snapshot',
      width,
      height,
      isPro,
      shotId,
      cameraState
    },
    user
  );
  return {
    shotId,
    captureId: assetId,
    owner: orgId ? teamAssetOwner(orgId) : user.uid,
    orgId,
    dataUrl,
    width,
    height,
    cameraState,
    mapReadiness: summarizeReadiness(readiness, true)
  };
}
