/** What the tutorials read off the live scene. */
import useStore from '@/store';
import { canCopyScene, sceneSaveMode } from '@/editor/lib/sceneAccess';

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
    hasLanes: !!container()?.querySelector('[managed-street]'),
    hasLocation: !!geo?.components?.['street-geo']?.isGeospatialActivated?.(),
    geoSelected: !!geo && AFRAME.INSPECTOR?.selectedEntity === geo,
    modal: useStore.getState().modal
  };
}

/**
 * What it takes to keep this scene: 'signIn', 'save', or null when it is saved
 * (or not the user's to save). Until then there is no link to share.
 */
export function saveNeeded(currentUser) {
  if (!currentUser) return 'signIn';
  return ['new', 'copy'].includes(sceneSaveMode(currentUser)) &&
    canCopyScene(currentUser)
    ? 'save'
    : null;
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
  const {
    modal,
    leftPanelVisible,
    leftPanelTab,
    rightPanelVisible,
    rightPanelTab,
    catalogCategory
  } = useStore.getState();
  return {
    modal,
    leftPanelVisible,
    leftPanelTab,
    rightPanelVisible,
    rightPanelTab,
    catalogCategory,
    isSignedIn,
    isRayTraced: !!document.querySelector('[data-ray-traced]'),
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

const controlOf = (target) =>
  document.querySelector(`[data-tutorial="${target}"]`);

/** What contains `el` and can hide part of it, nearest first. */
function clippingAncestors(el) {
  const found = [];
  // Inside an absolute element, only a positioned ancestor clips; outside a
  // fixed one, nothing does.
  let needsPositioned = false;
  for (let node = el; node && node !== document.body; ) {
    const { position, overflowY } = getComputedStyle(node);
    if (!needsPositioned || position !== 'static') {
      if (node !== el && overflowY !== 'visible') found.push(node);
      if (position === 'fixed') break;
      needsPositioned = position === 'absolute';
    }
    node = node.parentElement;
  }
  return found;
}

/**
 * Scrolls a panel so its control shows. False while the control isn't there.
 */
export function revealTarget(target) {
  const el = controlOf(target);
  const rect = el?.getBoundingClientRect();
  if (!rect?.height) return false;
  const scroller = clippingAncestors(el).find(
    (node) =>
      node.scrollHeight > node.clientHeight &&
      /auto|scroll/.test(getComputedStyle(node).overflowY)
  );
  if (scroller) {
    const margin = 8;
    const area = scroller.getBoundingClientRect();
    const above = rect.top - margin - area.top;
    const below = rect.bottom + margin - area.bottom;
    if (above < 0) scroller.scrollTop += above;
    // Never past its top, for one taller than the panel.
    else if (below > 0) scroller.scrollTop += Math.min(below, above);
  }
  return true;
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
  const el = controlOf(target);
  const rect = el?.getBoundingClientRect();
  if (!rect?.width || !rect.height) return null;
  // Only the part that shows, or the outline lies over something else.
  let top = Math.max(rect.top, 0);
  let bottom = Math.min(rect.bottom, window.innerHeight);
  for (const node of clippingAncestors(el)) {
    const area = node.getBoundingClientRect();
    top = Math.max(top, area.top);
    bottom = Math.min(bottom, area.bottom);
  }
  if (bottom - top < Math.min(rect.height, 16)) return null;
  const pad = 4;
  return {
    left: rect.left - pad,
    top: top - pad,
    width: rect.width + pad * 2,
    height: bottom - top + pad * 2,
    round: false
  };
}
