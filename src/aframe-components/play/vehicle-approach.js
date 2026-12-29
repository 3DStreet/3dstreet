/* global AFRAME */
/**
 * Drive and Fly: the viewer's camera flies to the parked vehicle right
 * away, while physics loads, and waits there. The vehicle's own camera then
 * takes over at the same spot, so the switch cannot be seen.
 * Path and views: src/tested/vehicle-approach.js.
 */
import { createApproach } from '../../tested/vehicle-approach.js';

const prefersReducedMotion = () =>
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Put the rig's #camera where `camera` is, in world space. */
function placeSceneCameraAt(camera) {
  const object = document.getElementById('camera')?.object3D;
  if (!object) return;
  camera.updateMatrixWorld();
  object.parent.updateWorldMatrix(true, false);
  new THREE.Matrix4()
    .copy(object.parent.matrixWorld)
    .invert()
    .multiply(camera.matrixWorld)
    .decompose(object.position, object.quaternion, new THREE.Vector3());
}

/**
 * @param {Object} view where the vehicle's camera will start (chaseView,
 *   topDownView)
 * @returns {{ arrived: Promise, handOver: Function, cancel: Function }}
 *   `handOver` gives the picture to the rig's camera; call it once `arrived`
 *   and the vehicle can be built. `cancel` is for Stop, before or after.
 */
export function approachVehicle(sceneEl, view) {
  const manager = sceneEl.systems['mode-manager'];
  const lock = (on) => {
    manager.approaching = on;
    sceneEl.systems['viewer-start']?.applyInputLock();
  };
  const { camera, controls } = AFRAME.INSPECTOR || {};
  // Race times and the clock on screen start when the visitor has control.
  sceneEl.systems['play-mode'].holdRun();

  if (
    !controls?.glideAlong ||
    !camera?.isPerspectiveCamera ||
    prefersReducedMotion()
  ) {
    manager.activateSceneCamera();
    return {
      arrived: Promise.resolve(),
      handOver() {},
      cancel() {}
    };
  }

  lock(true);
  const before = {
    position: camera.position.clone(),
    quaternion: camera.quaternion.clone(),
    fov: camera.fov
  };
  const rigCamera = document.getElementById('camera')?.getObject3D('camera');
  const { ms, pose } = createApproach(camera, {
    ...view,
    fov: rigCamera?.fov ?? camera.fov
  });
  let glide;
  let timer;
  const arrived = new Promise((resolve) => {
    glide = controls.glideAlong(pose, ms, view.lookAt, resolve);
    // Never wait forever, whatever else took the camera.
    timer = setTimeout(resolve, ms + 1000);
  });
  return {
    arrived,
    handOver() {
      clearTimeout(timer);
      glide.cancel();
      placeSceneCameraAt(camera);
      manager.activateSceneCamera();
      // Stop returns to the viewer's camera: back where the visitor left it.
      camera.position.copy(before.position);
      camera.quaternion.copy(before.quaternion);
      camera.fov = before.fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      lock(false);
    },
    cancel() {
      clearTimeout(timer);
      glide.cancel();
      lock(false);
    }
  };
}
