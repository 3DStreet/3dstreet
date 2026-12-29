/* global AFRAME, THREE */
/**
 * The scene side of aligning a plan (PlanAlignPanel): picks points on the
 * ground, marks the ones placed, and previews where the plan would lie.
 *
 * Everything drawn lives in the inspector's own helper scene, so nothing
 * here is an entity, can be selected or is ever saved.
 */
import Events from './Events.js';
import { ProbeTargets } from './nav-experimental/probeTargets.js';
import { pickSurfaceOrNull } from './pickSurface.js';
import { CLICK_MOVE_THRESHOLD } from './shapeEditRules.js';

export const POINT_COLORS = ['#ff5a5f', '#2fa8ff'];
const MARKER_SIZE = 0.045; // share of the view height, at any distance
const PREVIEW_OPACITY = 0.7;

// The camera controls cast rays at the whole scene, helpers included, and a
// sprite throws for a raycaster without a camera.
const noRaycast = () => {};

function markerTexture(index) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.beginPath();
  ctx.arc(32, 32, 28, 0, Math.PI * 2);
  ctx.fillStyle = POINT_COLORS[index];
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(index + 1), 32, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createMarker(index) {
  const marker = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: markerTexture(index),
      depthTest: false,
      sizeAttenuation: false,
      toneMapped: false
    })
  );
  marker.scale.setScalar(MARKER_SIZE);
  marker.renderOrder = 1000;
  marker.visible = false;
  marker.raycast = noRaycast;
  return marker;
}

export class PlanAlignViewport {
  /**
   * @param {Element} entity - the plan, out of sight until this is disposed
   * @param {(point: {x, y, z}) => void} onPick - a click on the ground
   */
  constructor(entity, onPick) {
    // Clears the selection and stops clicks in the scene from selecting.
    Events.emit('hidecursor');
    // On the object3D, not the component: `visible` would be saved with the
    // scene if it saved now. (Image planes are never batched.)
    this.entity = entity;
    // A-Frame reads the attribute off the object3D, so remember it here.
    this.wasVisible = entity.object3D.visible;
    entity.object3D.visible = false;

    this.sceneEl = AFRAME.scenes[0];
    this.canvas = this.sceneEl.canvas;
    this.probeTargets = new ProbeTargets(this.sceneEl);
    this.picking = false;
    this.group = new THREE.Group();
    this.markers = POINT_COLORS.map((_, index) => createMarker(index));
    this.group.add(...this.markers);
    AFRAME.INSPECTOR.sceneHelpers.add(this.group);

    let down = null;
    this.onPointerDown = (event) => {
      down = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
    };
    this.onPointerUp = (event) => {
      if (!down) return;
      const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
      down = null;
      if (moved > CLICK_MOVE_THRESHOLD) return; // an orbit or a pan
      if (AFRAME.INSPECTOR.controls?.touchPress === 'gesture') return;
      // Not a click on empty space for the selection code to act on.
      AFRAME.INSPECTOR.gizmoCapturedPress = true;
      if (!this.picking) return;
      const point = pickSurfaceOrNull(
        event.clientX,
        event.clientY,
        this.probeTargets
      );
      if (point) onPick({ x: point.x, y: point.y, z: point.z });
    };
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
  }

  redraw() {
    this.sceneEl.systems['render-on-demand']?.invalidate();
  }

  setPicking(picking) {
    this.picking = picking;
    this.canvas.style.cursor = picking ? 'crosshair' : '';
  }

  /** @param {Array<{x, y, z} | undefined>} points */
  setPoints(points) {
    this.markers.forEach((marker, index) => {
      const point = points[index];
      marker.visible = !!point;
      if (point) marker.position.set(point.x, point.y, point.z);
    });
    this.redraw();
  }

  /** Show the plan at `pose` (alignPlan), or take the preview away. */
  setPreview(pose, imageUrl) {
    if (this.preview) {
      this.group.remove(this.preview);
      this.preview.geometry.dispose();
      this.preview.material.map?.dispose();
      this.preview.material.dispose();
      this.preview = null;
    }
    if (pose) {
      const map = new THREE.TextureLoader()
        .setCrossOrigin('anonymous')
        .load(imageUrl, () => this.redraw());
      map.colorSpace = THREE.SRGBColorSpace;
      this.preview = new THREE.Mesh(
        new THREE.PlaneGeometry(pose.width, pose.height),
        new THREE.MeshBasicMaterial({
          map,
          transparent: true,
          opacity: PREVIEW_OPACITY,
          side: THREE.DoubleSide,
          toneMapped: false
        })
      );
      this.preview.raycast = noRaycast;
      this.preview.renderOrder = 999;
      this.preview.position.set(pose.x, pose.y, pose.z);
      this.preview.rotation.set(
        -Math.PI / 2,
        THREE.MathUtils.degToRad(pose.yaw),
        0,
        'YXZ'
      );
      this.group.add(this.preview);
    }
    this.redraw();
  }

  dispose() {
    this.setPreview(null);
    this.setPicking(false);
    for (const { material } of this.markers) {
      material.map.dispose();
      material.dispose();
    }
    this.group.removeFromParent();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.probeTargets.dispose();
    this.entity.object3D.visible = this.wasVisible;
    const { INSPECTOR } = AFRAME;
    INSPECTOR.cursor.setAttribute('raycaster', 'enabled', true);
    // Closing the editor (play) has paused it, and it must stay so.
    if (INSPECTOR.opened) INSPECTOR.cursor.play();
    this.redraw();
  }
}
