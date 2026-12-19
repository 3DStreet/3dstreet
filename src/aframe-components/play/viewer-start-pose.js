/* global THREE */
import { DEFAULT_FOV_DEGREES } from '../../tested/scene-camera-pose.js';

/**
 * World-space camera state ({ position, rotation, zoom } in the snapshot
 * cameraState shape ExperimentalControls.focusCameraState consumes) for a
 * viewer-start entity: the entity's world transform, camera looking down
 * its local -Z. Only meaningful once the entity has loaded: until then
 * A-Frame's default position/rotation components report zeros (callers on
 * the scene-load path go through the system's `whenReady`).
 */
export function viewerStartCameraState(el) {
  const obj = el.object3D;
  obj.updateMatrixWorld(true);
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  obj.matrixWorld.decompose(position, quaternion, scale);
  const rotation = new THREE.Euler().setFromQuaternion(quaternion, 'XYZ');
  return {
    position: { x: position.x, y: position.y, z: position.z },
    rotation: { x: rotation.x, y: rotation.y, z: rotation.z },
    zoom: el.components?.['viewer-start']?.data?.fov || DEFAULT_FOV_DEGREES
  };
}

/** The shared editor/viewer camera's pose, as a cameraState; null without one. */
export function editorCameraState() {
  const camera = window.AFRAME?.INSPECTOR?.camera;
  if (!camera) return null;
  camera.updateMatrixWorld();
  const position = new THREE.Vector3();
  camera.getWorldPosition(position);
  const rotation = new THREE.Euler().setFromRotationMatrix(
    camera.matrixWorld,
    'XYZ'
  );
  return {
    position: { x: position.x, y: position.y, z: position.z },
    rotation: { x: rotation.x, y: rotation.y, z: rotation.z },
    zoom: camera.fov
  };
}
