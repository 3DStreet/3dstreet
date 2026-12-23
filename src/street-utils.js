/* global AFRAME */
/* 3DStreet utils functions */
import useStore from '@/store.js';
import { clearedSceneUrl } from '@/tested/scene-url-utils.js';

/*
 * create element with provided Id, clear old element data and replace with new HTML string
 */
function checkOrCreateEntity(elementId, parentEl, layerName = null) {
  let newElement = parentEl.querySelector(`#${elementId}`);
  if (!newElement) {
    // create element
    newElement = document.createElement('a-entity');
    newElement.id = elementId;
    parentEl.appendChild(newElement);
  } else {
    // or remove all childs
    while (newElement.firstChild) {
      newElement.removeChild(newElement.lastChild);
    }
  }
  if (layerName) {
    newElement.setAttribute('data-layer-name', layerName);
  }
  return newElement;
}

/*
 * clear old scene elements and data. Create blank scene
 */
export function newScene(clearMetaData = true, clearUrlHash = true) {
  AFRAME.INSPECTOR?.selectEntity(null);
  // Forget the previous scene's asset load bookkeeping (#2009). Entity-keyed
  // entries die with their elements on the tracker's next tick, but texture
  // entries are keyed by asset id and would otherwise carry a stale error or
  // pending state into every later scene of the session. Must run before the
  // environment entity is re-created below: re-adding street-environment
  // synchronously emits texture-loading for the default sky, and a reset
  // after that would drop the entry, leaving the sky download untracked.
  AFRAME.scenes[0].systems?.['asset-load-status']?.tracker?.reset();

  let environmentEl = document.getElementById('environment');
  if (environmentEl) environmentEl.removeAttribute('street-environment');
  environmentEl = checkOrCreateEntity(
    'environment',
    AFRAME.scenes[0],
    'Environment'
  );
  environmentEl.setAttribute('street-environment', '');
  environmentEl.setAttribute('data-no-transform', '');

  let geoLayer = document.getElementById('reference-layers');
  if (geoLayer) geoLayer.removeAttribute('street-geo');
  geoLayer = checkOrCreateEntity(
    'reference-layers',
    AFRAME.scenes[0],
    'Geospatial Layers'
  );
  geoLayer.setAttribute('data-no-transform', '');
  // Data layers (#2090) are saved children of this reused entity; the map
  // layers street-geo builds go with the street-geo removal above.
  for (const child of Array.from(geoLayer.children)) {
    if (child.hasAttribute('geo-layer') || child.hasAttribute('plan-layer')) {
      child.remove();
    }
  }

  const streetContainer = checkOrCreateEntity(
    'street-container',
    AFRAME.scenes[0],
    'User Layers'
  );
  // Heal a hidden User Layers root (e.g. stamped by a legacy scene saved
  // with visible:false before load-side stripping existed): the singleton
  // element is reused across scene loads, so a stale false would blank
  // every scene loaded for the rest of the session.
  if (streetContainer.object3D && !streetContainer.object3D.visible) {
    streetContainer.setAttribute('visible', true);
  }

  // The reused container also carries the scene's shots (#2230). Cleared,
  // never removed: a load sets the next scene's shots in the same tick, and
  // A-Frame's MutationObserver would then replay the removal a microtask
  // later and wipe them. An empty value reads as no story (not converted).
  streetContainer.setAttribute('shots', '');
  useStore.setState({ activeShotId: null, shotImages: {} });

  // clear metadata
  if (clearMetaData) {
    useStore.getState().newScene();
    AFRAME.scenes[0].setAttribute('metadata', 'sceneId', '');
    AFRAME.scenes[0].setAttribute('metadata', 'authorId', '');
  }

  // clear url hash, and reset a path-form scene URL (/scenes/UUID) back to
  // root (#1970). Right away, not in a timeout: getCurrentSceneId() falls
  // back to the URL's scene id once the metadata is cleared, so a template
  // that saves on the newScene event (AI assistant, geolocation, blank) saved
  // a copy of the previous scene instead of a new one, which lost a "New
  // scene in <project>" target and landed in My Scenes. replaceState fires
  // no events.
  if (clearUrlHash) {
    window.history.replaceState(null, '', clearedSceneUrl(window.location));
  }
}

// Moved to street-entity-utils.js (store-free); re-exported here for callers
// that import them from street-utils.
export {
  getVehicleEntities,
  getStripingEntities
} from './street-entity-utils.js';
