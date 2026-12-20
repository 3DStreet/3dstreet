/* global AFRAME */
/**
 * "Show shot locations" (#2230): a camera marker and frustum for each shot.
 * They live in inspector.sceneHelpers, which every capture and render path
 * hides, so they never show up in a picture.
 */
import * as THREE from 'three';
import useStore from '@/store';
import { shotCameraState } from '@/tested/shot-model.js';
import { selectStoryRow } from './shotActions.js';
import { SHOT_ASPECT } from './shotThumbnails.js';

const FRUSTUM_LENGTH_M = 3;
const COLOR = 0x8965ef;
const ACTIVE_COLOR = 0xffffff;
const CLICK_MAX_DRAG_PX = 5;
// Closer than this the viewport is (nearly) the shot: the marker would fill it.
const HIDE_WITHIN_M = 1;

function buildMarker(shot, active) {
  const { position: p, rotation: r, zoom } = shotCameraState(shot);
  const color = active ? ACTIVE_COLOR : COLOR;
  const marker = new THREE.Group();
  marker.userData.shotId = shot.id;
  marker.position.set(p.x, p.y, p.z);
  marker.rotation.set(r.x, r.y, r.z, 'XYZ');

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.4, 0.7),
    new THREE.MeshBasicMaterial({ color })
  );
  // The whole far rectangle is easier to hit than its outline.
  const h = Math.tan(THREE.MathUtils.degToRad(zoom / 2)) * FRUSTUM_LENGTH_M;
  const w = h * SHOT_ASPECT;
  const z = -FRUSTUM_LENGTH_M;
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(2 * w, 2 * h).translate(0, 0, z),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.15,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  );
  face.renderOrder = 1;
  const corners = [
    [-w, -h],
    [w, -h],
    [w, h],
    [-w, h]
  ];
  const points = corners.flatMap(([x, y], i) => {
    const [nx, ny] = corners[(i + 1) % 4];
    return [0, 0, 0, x, y, z, x, y, z, nx, ny, z];
  });
  const lines = new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.Float32BufferAttribute(points, 3)
    ),
    new THREE.LineBasicMaterial({ color })
  );
  marker.add(body, face, lines);
  // sceneHelpers is part of the scene that the navigation probes for walls and
  // floors, and raycasts ignore `visible`: going to a shot puts the camera
  // inside its marker, which must not wall it in. Only shotAt picks these.
  marker.children.forEach((node) => (node.raycast = () => {}));
  marker.updateMatrixWorld(true);
  return marker;
}

function disposeMarker(marker) {
  marker.traverse((node) => {
    node.geometry?.dispose();
    node.material?.dispose();
  });
}

/** Draw the markers until the returned function is called. */
export function showShotLocations() {
  const inspector = AFRAME.INSPECTOR;
  const { canvas } = inspector.sceneEl;
  const root = new THREE.Group();
  root.name = 'shotLocations';
  inspector.sceneHelpers.add(root);

  const cameraPosition = new THREE.Vector3();
  const hideNearby = () => {
    inspector.camera.getWorldPosition(cameraPosition);
    for (const marker of root.children) {
      marker.visible =
        marker.position.distanceTo(cameraPosition) > HIDE_WITHIN_M;
    }
  };

  const rebuild = () => {
    root.children.forEach(disposeMarker);
    root.clear();
    const { story, activeShotId } = useStore.getState();
    for (const shot of story.shots) {
      root.add(buildMarker(shot, shot.id === activeShotId));
    }
    hideNearby();
  };
  rebuild();

  const unsubscribes = [
    useStore.subscribe((s) => s.story.shots, rebuild),
    useStore.subscribe((s) => s.activeShotId, rebuild)
  ];
  const { controls } = inspector;
  controls.addEventListener('change', hideNearby);

  // Clicking a marker picks its shot and leaves the camera alone. Listening
  // on the window in the capture phase runs before the viewport's own click
  // handling, so the object behind the marker is not selected too.
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pressed = null;
  const shotAt = (event) => {
    if (event.target !== canvas || event.button !== 0) return null;
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2
    );
    raycaster.setFromCamera(pointer, inspector.camera);
    const hits = [];
    for (const marker of root.children) {
      if (!marker.visible) continue;
      for (const node of marker.children) {
        if (node.isMesh) {
          THREE.Mesh.prototype.raycast.call(node, raycaster, hits);
        }
      }
    }
    hits.sort((a, b) => a.distance - b.distance);
    return hits[0]?.object.parent.userData.shotId ?? null;
  };
  const onMouseDown = (event) => {
    const id = shotAt(event);
    pressed = id && { id, x: event.clientX, y: event.clientY };
  };
  const onMouseUp = (event) => {
    const press = pressed;
    pressed = null;
    if (!press) return;
    const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y);
    if (moved > CLICK_MAX_DRAG_PX) return;
    // The press still reaches the controls (so a drag from a marker orbits);
    // raycaster.js skips this click, and clears the flag on the next press.
    inspector.shotMarkerClick = true;
    selectStoryRow(press.id);
  };
  window.addEventListener('mousedown', onMouseDown, true);
  window.addEventListener('mouseup', onMouseUp, true);

  return () => {
    window.removeEventListener('mousedown', onMouseDown, true);
    window.removeEventListener('mouseup', onMouseUp, true);
    controls.removeEventListener('change', hideNearby);
    unsubscribes.forEach((off) => off());
    root.children.forEach(disposeMarker);
    inspector.sceneHelpers.remove(root);
  };
}
