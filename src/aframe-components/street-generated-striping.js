/* global AFRAME */

// Lane lines and hatching on a street segment. Lines are road paint, drawn as
// the Shape Tool draws them (paint-line.js); what each style name paints is in
// street-striping.js. Hatching is a texture across the whole segment.

import {
  MARKING_ALPHA_TEST,
  MARKING_SURFACE_OFFSET
} from '../tested/street-segment-utils';
import { LINE_SPACING_DEFAULT } from '../tested/paint-line.js';
import {
  HATCHED,
  STRIPE_WIDTH_DEFAULT,
  STRIPING_STYLES,
  resolveStriping
} from '../tested/street-striping.js';
import { getRibbonGeometryAttr, isStreetCurvePending } from './street-path.js';
import './paint-line-geometry.js';

// Lines over the hatching and stencils that share their height. Together with
// MARKING_SURFACE_OFFSET this must stay below the 1 cm it warns about.
const LINE_LIFT_M = 0.002;

AFRAME.registerComponent('street-generated-striping', {
  multiple: true,
  schema: {
    striping: {
      type: 'string',
      oneOf: STRIPING_STYLES
    },
    side: {
      default: 'left',
      oneOf: ['left', 'right']
    },
    // Empty or 0: the style's own.
    color: { type: 'color', default: '' },
    dash: { default: 0, min: 0 },
    gap: { default: 0, min: 0 },
    // One strip, and the clear distance between two.
    width: { default: STRIPE_WIDTH_DEFAULT, min: 0 },
    spacing: { default: LINE_SPACING_DEFAULT, min: 0 },
    facing: {
      // 180 swaps the two sides of a line; other angles do nothing
      default: 0,
      type: 'number'
    },
    positionY: {
      // y position of clones along the length
      default: MARKING_SURFACE_OFFSET,
      type: 'number'
    }
  },
  init: function () {
    this.createdEntities = [];
    this.onSegmentChanged = () => {
      const segment = this.el.components['street-segment']?.data;
      if (!segment) return;
      // Striping depends on length and width. Skip when both are unchanged
      // since our last run: the segment's first-init emit during scene load
      // carries the same dimensions we already generated with, so regenerating
      // would tear the striping down and recreate it identically (#1759).
      if (segment.length === this.length && segment.width === this.width) {
        return;
      }
      this.update();
    };
    this.el.addEventListener('segment-changed', this.onSegmentChanged);
  },
  clearEntities: function () {
    // Only detach entities still connected to the DOM (see #1493).
    this.createdEntities.forEach((entity) => {
      if (entity.parentNode) entity.remove();
    });
    this.createdEntities.length = 0;
  },
  remove: function () {
    this.el.removeEventListener('segment-changed', this.onSegmentChanged);
    this.clearEntities();
  },
  update: function (oldData) {
    const segment = this.el.components['street-segment']?.data;
    if (!segment?.length || !segment?.width) {
      return;
    }
    if (isStreetCurvePending(this.el)) return;
    this.length = segment.length;
    this.width = segment.width;
    const data = this.data;

    // Clean up old entities
    this.clearEntities();

    if (!data.striping || data.striping === 'none') {
      return;
    }
    const clone = document.createElement('a-entity');
    const line = resolveStriping(data);
    if (line) {
      this.paintLine(clone, line);
    } else if (data.striping === HATCHED) {
      this.paintHatching(clone);
    } else {
      return;
    }
    clone.classList.add('autocreated');
    // clone.setAttribute('data-ignore-raycaster', ''); // i still like clicking to zoom to individual clones, but instead this should show the generated-fixed clone settings
    clone.setAttribute('data-no-transform', '');
    clone.setAttribute('data-parent-component', this.attrName);
    clone.setAttribute('data-layer-name', 'Cloned Striping • ' + data.striping);

    this.el.appendChild(clone);
    this.createdEntities.push(clone);
  },
  // A line on the segment's left or right edge, bent along the street's path
  // when it has one.
  paintLine: function (clone, line) {
    const data = this.data;
    const edge = ((data.side === 'left' ? -1 : 1) * this.width) / 2;
    const ribbon = getRibbonGeometryAttr(this.el, {
      lateralOffset: edge,
      sEnd: this.length
    });
    const geometry = {
      primitive: 'paint-line',
      skipCache: true,
      pattern: line.pattern,
      width: line.width,
      spacing: line.spacing
    };
    if (line.dash) {
      geometry.dash = line.dash;
      geometry.gap = line.gap;
      geometry.dashStart = line.dashStart;
    }
    if (ribbon) {
      for (const key of [
        'streetId',
        'rev',
        'lateralCenter',
        'originX',
        'originZ',
        'sStart',
        'sEnd'
      ]) {
        geometry[key] = ribbon[key];
      }
    } else {
      geometry.length = this.length;
    }
    clone.setAttribute('position', {
      x: ribbon ? 0 : edge,
      y: data.positionY + LINE_LIFT_M,
      z: 0
    });
    clone.setAttribute('geometry', geometry);
    clone.setAttribute('material', { color: line.color, roughness: 0.8 });
    // Under shadows like the road it is on, and casting none of its own.
    clone.setAttribute('shadow', { cast: false, receive: true });
  },
  // Diagonal bars across the whole segment (#1728). The square seamless
  // texture tiles at a fixed 4 m in both axes, so the bars keep their angle
  // and density and are cropped by the segment's width.
  paintHatching: function (clone) {
    const data = this.data;
    const ribbon = getRibbonGeometryAttr(this.el, {
      width: this.width,
      height: 0,
      sEnd: this.length
    });
    clone.setAttribute('position', { x: 0, y: data.positionY, z: 0 });
    if (!ribbon) {
      clone.setAttribute('rotation', { x: -90, y: data.facing, z: 0 });
    }
    // Hatching on the two sides of a road slopes in opposite directions by
    // convention, so side: right mirrors it.
    const repeatX = this.width / 4;
    const mirrored = data.side === 'right';
    clone.setAttribute('material', {
      src: '#hatched-base',
      alphaTest: MARKING_ALPHA_TEST,
      transparent: true,
      offset: { x: mirrored ? 1 : 0, y: 0 },
      repeat: { x: mirrored ? -repeatX : repeatX, y: this.length / 4 },
      color: data.color || '#ffffff'
    });
    clone.setAttribute(
      'geometry',
      ribbon || {
        primitive: 'plane',
        width: this.width,
        height: this.length,
        skipCache: true
      }
    );
  }
});
