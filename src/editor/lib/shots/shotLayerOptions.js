/**
 * Which layers a shot can show or hide (docs/shots.md "Shot layers"), shared
 * by the shot's properties and the WebMCP tools: the Geospatial row, and the
 * rows of the Scene tab's Layers section with their groups' contents.
 * Generated content (clones, stencils, striping), a street's segments and
 * the World rows other than Geospatial are not: they have no lasting id, or
 * hiding them would hide the scene.
 */
import { isUserGroup } from '../groups/groupModel.js';
import { getEntityDisplayName } from '../entity.jsx';
import {
  GEO_LAYER_ID,
  canShotSetLayer,
  isLayerShownByAuthor
} from '@/aframe-components/play/shot-layers.js';

const HIDDEN_CLASSES = ['teleportRay', 'hitEntity', 'hideFromSceneGraph'];
const HIDDEN_IDS = ['dropPlane', 'previewEntity', 'batch-models-root'];

// The Scene tab's own filter (SceneGraph.includeInSceneGraph), less what a
// shot cannot keep a hold of.
function isListed(el) {
  return (
    el.isEntity &&
    !el.isInspector &&
    !el.dataset.isInspector &&
    !('aframeInspector' in el.dataset) &&
    !el.hasAttribute('viewer-start') &&
    !el.classList.contains('autocreated') &&
    !HIDDEN_CLASSES.includes(el.className) &&
    !HIDDEN_IDS.includes(el.id)
  );
}

/**
 * The layers in the order the Scene tab lists them:
 * [{ el, depth, section: 'world' | 'layers' }]. Depth counts groups.
 */
export function shotLayerOptions() {
  const options = [];
  const geo = document.getElementById(GEO_LAYER_ID);
  if (canShotSetLayer(geo)) {
    options.push({ el: geo, depth: 0, section: 'world' });
  }
  const walk = (parent, depth) => {
    for (const el of parent.children) {
      if (!isListed(el)) continue;
      options.push({ el, depth, section: 'layers' });
      if (isUserGroup(el)) walk(el, depth + 1);
    }
  };
  const root = document.getElementById('street-container');
  if (root) walk(root, 0);
  return options;
}

/** Can a shot show or hide the entity with this id? */
export function isShotLayerId(layerId) {
  const el = document.getElementById(layerId);
  return !!el && shotLayerOptions().some((o) => o.el === el);
}

export const layerName = (el) =>
  el.id === GEO_LAYER_ID ? 'Geospatial' : getEntityDisplayName(el);

/**
 * Does this shot leave the layer hidden by a group it is in, whatever it
 * sets for the layer? Returns that group, or null.
 */
export function hiddenByGroup(el, layers) {
  for (let p = el.parentElement; p && isUserGroup(p); p = p.parentElement) {
    const shown = p.id in layers ? layers[p.id] : isLayerShownByAuthor(p);
    if (!shown) return p;
  }
  return null;
}

/**
 * A shot's layers as the user sees them, in the Scene tab's order, then
 * those that no longer exist: [{ layerId, el, shown, missing }].
 */
export function describeShotLayers(layers) {
  const listed = shotLayerOptions()
    .filter(({ el }) => el.id && el.id in layers)
    .map(({ el }) => ({
      layerId: el.id,
      el,
      shown: layers[el.id],
      missing: false
    }));
  const found = new Set(listed.map((l) => l.layerId));
  const missing = Object.keys(layers)
    .filter((id) => !found.has(id))
    .map((layerId) => ({
      layerId,
      el: null,
      shown: layers[layerId],
      missing: true
    }));
  return [...listed, ...missing];
}
