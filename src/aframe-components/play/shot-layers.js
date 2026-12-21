/* global AFRAME */
/**
 * Shot layers: the layers a shot shows or hides while the shots play (a
 * shot's `layers`, docs/shots.md "Shot layers"). The shot player applies them
 * as each shot shows and clears them when the shots end, so they live only in
 * a play session, which persists nothing.
 *
 * Applying is not an edit: no command, no undo step, no autosave. Each layer's
 * own value (what the author left in the editor) is remembered the first time
 * a shot changes it and put back when no shot sets it any more, and the scene
 * serializer saves that own value (`savedComponentsOf`), so a save during play
 * never writes a shot's look into the scene.
 *
 * How a layer is shown or hidden depends on what it is:
 * - Geospatial (`#reference-layers`): its `street-geo` opacity, 0 when hidden,
 *   which also pauses downloading metered map tiles. Shown puts back the
 *   author's opacity, or 100 if theirs is 0.
 * - Anything else: `visible`, never raw object3D.visible (mesh batching).
 */

export const GEO_LAYER_ID = 'reference-layers';
const FULL_OPACITY = 100;

// entity id -> { el, own }: `own` is the author's opacity (geospatial) or
// `visible` (anything else).
const overrides = new Map();

const isGeo = (el) => el.id === GEO_LAYER_ID;

/** Can a shot show or hide this element? */
export function canShotSetLayer(el) {
  if (!el?.isEntity) return false;
  return isGeo(el) ? el.hasAttribute('street-geo') : true;
}

function readOwn(el) {
  if (isGeo(el)) {
    const opacity = el.getAttribute('street-geo')?.opacity;
    return Number.isFinite(opacity) ? opacity : FULL_OPACITY;
  }
  return el.getAttribute('visible') !== false;
}

function write(el, value) {
  if (isGeo(el)) el.setAttribute('street-geo', 'opacity', value);
  else el.setAttribute('visible', value);
}

function setShown(el, shown, own) {
  if (isGeo(el)) {
    write(el, shown ? (own > 0 ? own : FULL_OPACITY) : 0);
  } else {
    write(el, shown);
  }
}

/** Is a layer shown in the editor, before any shot changes it? */
export function isLayerShownByAuthor(el) {
  const entry = overrides.get(el.id);
  const own = entry && entry.el === el ? entry.own : readOwn(el);
  return isGeo(el) ? own > 0 : own;
}

/**
 * Show the layers of one shot: `layers` is { [entityId]: shown }. Layers an
 * earlier shot changed and this one does not go back to their own value.
 * Synchronous, so nothing renders or saves halfway.
 */
export function applyShotLayers(layers = {}) {
  for (const [id, { el, own }] of overrides) {
    const current = document.getElementById(id);
    if (!(id in layers) || current !== el) {
      if (el.isConnected) write(el, own);
      overrides.delete(id);
    }
  }
  for (const [id, shown] of Object.entries(layers)) {
    const el = document.getElementById(id);
    if (typeof shown !== 'boolean' || !canShotSetLayer(el)) continue;
    let entry = overrides.get(id);
    if (!entry) {
      entry = { el, own: readOwn(el) };
      overrides.set(id, entry);
    }
    setShown(el, shown, entry.own);
  }
}

/** Put every layer a shot changed back as the author left it. */
export const clearShotLayers = () => applyShotLayers({});

/** Is any shot's look on screen now? */
export const hasShotLayers = () => overrides.size > 0;

/**
 * The saved components of an element whose look a shot changed: the
 * serializer's `components`, with the author's own value in place of the
 * shot's. Others are returned as they are.
 */
export function savedComponentsOf(el, components) {
  const entry = overrides.get(el.id);
  if (!entry || entry.el !== el || !components) return components;
  const saved = { ...components };
  if (isGeo(el)) {
    const raw = saved['street-geo'];
    if (typeof raw !== 'string') return components;
    const parsed = AFRAME.utils.styleParser.parse(raw) || {};
    if (entry.own === FULL_OPACITY) delete parsed.opacity;
    else parsed.opacity = String(entry.own);
    saved['street-geo'] = AFRAME.utils.styleParser.stringify(parsed);
  } else if (entry.own) {
    delete saved.visible;
  } else {
    saved.visible = 'false';
  }
  return saved;
}
