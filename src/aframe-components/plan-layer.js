/* global AFRAME */
/**
 * `plan-layer`: pins a flat image (a PDF page, a Figma export) to the map
 * (#2278, docs/plan-layers.md).
 *
 * It sits on the uploaded image's own entity, moved under
 * `#reference-layers`. The image, its size in metres (`geometry`) and its
 * opacity (`material`) are what they were, so uploads, Replace and team
 * copies work on it unchanged. This component only owns the pose: it derives
 * position and rotation from the saved latitude, longitude and heading, again
 * whenever the scene's origin changes.
 */
import { readOrigin } from './geo-origin.js';
import { scenePlacement } from '../tested/plan-georeference.js';
import {
  applyReferenceLayerOpacity,
  setReferenceOpacity
} from '../tested/transparent-layering.js';
import { NO_SCALE, NO_REPARENT } from '../tested/transform-kinds.js';

AFRAME.registerComponent('plan-layer', {
  schema: {
    // The center of the image.
    latitude: { type: 'number', default: 0 },
    longitude: { type: 'number', default: 0 },
    // Compass bearing of the image's top edge.
    heading: { type: 'number', default: 0 },
    // Metres above the ground at the scene's origin.
    elevation: { type: 'number', default: 0 },
    // The origin's ellipsoidal height when the plan was aligned, if known.
    originHeight: { type: 'number', default: null }
  },

  init: function () {
    const el = this.el;
    el.setAttribute(NO_SCALE, '');
    el.setAttribute(NO_REPARENT, '');
    // UI gate: no gizmo and no transform rows.
    el.setAttribute('data-no-transform', '');

    this.geoEl = el.parentEl?.hasAttribute('street-geo')
      ? el.parentEl
      : el.closest('#reference-layers');
    this.onGeoChanged = (event) => {
      if (event.target !== this.geoEl) return;
      if (event.detail?.name === 'street-geo') this.place();
    };
    this.geoEl?.addEventListener('componentchanged', this.onGeoChanged);
    this.geoEl?.addEventListener('componentinitialized', this.onGeoChanged);

    this.syncOpacity = this.syncOpacity.bind(this);
    this.onOwnChange = (event) => {
      if (event.target === el && event.detail?.name === 'material') {
        this.syncOpacity();
      }
    };
    el.addEventListener('componentchanged', this.onOwnChange);
    el.addEventListener('object3dset', this.syncOpacity);
    el.addEventListener('loaded', this.syncOpacity);
  },

  update: function () {
    this.place();
  },

  remove: function () {
    const el = this.el;
    this.geoEl?.removeEventListener('componentchanged', this.onGeoChanged);
    this.geoEl?.removeEventListener('componentinitialized', this.onGeoChanged);
    el.removeEventListener('componentchanged', this.onOwnChange);
    el.removeEventListener('object3dset', this.syncOpacity);
    el.removeEventListener('loaded', this.syncOpacity);
    setReferenceOpacity(this, null);
  },

  /** Without a location the saved position is all there is, so it stays. */
  place: function () {
    const origin = readOrigin(this.geoEl);
    if (!origin) return;
    const { x, y, z, yaw } = scenePlacement(this.data, origin);
    this.el.setAttribute('position', { x, y, z });
    this.el.setAttribute('rotation', { x: -90, y: yaw, z: 0 });
  },

  /** Layer a translucent plan as the base map is (transparent-layering.js). */
  syncOpacity: function () {
    const mesh = this.el.getObject3D('mesh');
    const data = this.el.components.material?.data;
    if (!mesh || !data) return;
    const opacity = data.opacity ?? 1;
    applyReferenceLayerOpacity(mesh, opacity);
    // At full opacity a PNG's clear areas must still be clear.
    if (data.transparent && !mesh.material.transparent) {
      mesh.material.transparent = true;
      mesh.material.needsUpdate = true;
    }
    setReferenceOpacity(this, opacity);
  }
});
