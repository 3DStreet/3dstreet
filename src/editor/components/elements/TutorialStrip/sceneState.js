/** What the tutorials read off the live scene. */
import useStore from '@/store';

const STREET_SELECTOR =
  '[managed-street], [managed-intersection], [intersection], [street]';

const container = () => document.getElementById('street-container');

const firstStreet = () => container()?.querySelector(STREET_SELECTOR);

/** The lane to redesign: a parking lane if there is one, else a drive lane. */
function suggestedLane() {
  const lanes = [...(container()?.querySelectorAll('[street-segment]') || [])];
  const ofType = (type) =>
    lanes.find((el) => el.getAttribute('street-segment')?.type === type);
  return ofType('parking-lane') || ofType('drive-lane') || lanes[0];
}

/** `ctx` of definitions.js. */
export function readContext() {
  const geo = document.getElementById('reference-layers');
  return {
    hasStreet: !!firstStreet(),
    hasLocation: !!geo?.components?.['street-geo']?.isGeospatialActivated?.(),
    geoSelected: !!geo && AFRAME.INSPECTOR?.selectedEntity === geo,
    modal: useStore.getState().modal
  };
}

function selectedKind() {
  const el = AFRAME.INSPECTOR?.selectedEntity;
  if (!el || el.isScene) return null;
  if (el.id === 'reference-layers') return 'geospatial';
  if (el.matches(STREET_SELECTOR)) return 'street';
  if (el.hasAttribute('street-segment')) return 'lane';
  return el.id === 'environment' ? null : 'object';
}

/** `editor` of guidance.js. */
export function readEditor(isSignedIn) {
  const { modal, leftPanelTab, catalogCategory } = useStore.getState();
  return {
    modal,
    leftPanelTab,
    catalogCategory,
    isSignedIn,
    selected: selectedKind(),
    hasParkingLane:
      suggestedLane()?.getAttribute('street-segment')?.type === 'parking-lane',
    fromStreetmix:
      firstStreet()?.getAttribute('managed-street')?.sourceType ===
      'streetmix-url'
  };
}

/** Where a point of the scene is on screen, or null when it is out of view. */
function screenPointOf(el) {
  const camera = AFRAME.INSPECTOR?.camera;
  const canvas = AFRAME.scenes[0]?.canvas;
  if (!el?.object3D || !camera || !canvas) return null;
  const point = el.object3D.getWorldPosition(new THREE.Vector3());
  point.project(camera);
  if (point.z > 1 || Math.abs(point.x) > 1 || Math.abs(point.y) > 1) {
    return null;
  }
  const rect = canvas.getBoundingClientRect();
  return {
    x: rect.left + ((point.x + 1) / 2) * rect.width,
    y: rect.top + ((1 - point.y) / 2) * rect.height
  };
}

/**
 * The box to mark on screen for a guidance `target`, or null:
 * { left, top, width, height, round }.
 */
export function targetBox(target) {
  if (!target) return null;
  if (target.startsWith('scene:')) {
    const point = screenPointOf(
      target === 'scene:lane' ? suggestedLane() : firstStreet()
    );
    // Under a panel it can't be clicked.
    const under = point && document.elementFromPoint(point.x, point.y);
    if (!under || under !== AFRAME.scenes[0].canvas) return null;
    const size = 36;
    return {
      left: point.x - size / 2,
      top: point.y - size / 2,
      width: size,
      height: size,
      round: true
    };
  }
  const el = document.querySelector(`[data-tutorial="${target}"]`);
  const rect = el?.getBoundingClientRect();
  if (!rect?.width || !rect.height) return null;
  const pad = 4;
  return {
    left: rect.left - pad,
    top: rect.top - pad,
    width: rect.width + pad * 2,
    height: rect.height + pad * 2,
    round: false
  };
}
