/* global AFRAME */

// a-frame component to generate cloned models along a street
// striping logic, originally ported from the retired legacy Streetmix parser

import {
  MARKING_ALPHA_TEST,
  MARKING_SURFACE_OFFSET
} from '../tested/street-segment-utils';
import { getRibbonGeometryAttr, isStreetCurvePending } from './street-path.js';

// lane-marking yellow shared by every *-yellow striping variant
const STRIPE_YELLOW = '#f7d117';

AFRAME.registerComponent('street-generated-striping', {
  multiple: true,
  schema: {
    striping: {
      type: 'string',
      oneOf: [
        'none',
        'solid-stripe',
        'solid-stripe-yellow',
        'dashed-stripe',
        'short-dashed-stripe',
        'short-dashed-stripe-yellow',
        'solid-doubleyellow',
        'solid-dashed',
        'solid-dashed-yellow',
        'solid-dashed-yellow-mirror',
        'hatched'
      ]
    },
    side: {
      default: 'left',
      oneOf: ['left', 'right']
    },
    facing: {
      default: 0, // this is a Y Rotation value in degrees -- UI could offer a dropdown with options for 0, 90, 180, 270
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
    const { stripingTextureId, repeatX, repeatY, color, stripingWidth } =
      this.calculateStripingMaterial(data.striping, this.length, this.width);
    // Edge stripes sit on the segment's left/right edge; the full-width
    // hatched treatment is centered on the segment instead.
    const isHatched = data.striping === 'hatched';
    const positionX = isHatched
      ? 0
      : ((data.side === 'left' ? -1 : 1) * this.width) / 2;
    // On a curved street the stripe is a flat ribbon following the path at
    // this segment's edge (top face only, UV v along the run so the same
    // repeat math applies); straight streets keep the rotated plane.
    const ribbonAttr = getRibbonGeometryAttr(this.el, {
      lateralOffset: positionX,
      width: stripingWidth,
      height: 0,
      sEnd: this.length
    });
    // `facing: 180` on the straight plane is a half-turn about Y, which
    // mirrors the texture across the stripe (solid/dashed sides swap; that is
    // how managed-street orients striping-solid-dashed). The ribbon's u
    // always runs left→right along the path, so mirror the texture instead.
    const facingMirrored =
      Math.abs((((data.facing % 360) + 360) % 360) - 180) < 1e-6;
    // For the full-width hatch, `side` picks the bar angle: hatching on the
    // two sides of a road conventionally slopes in opposite directions, so
    // side: right mirrors the texture across the segment (the plane itself is
    // already centered and full width).
    const hatchMirrored = isHatched && data.side === 'right';
    // ribbonAttr is null on a straight street, so coerce before comparing.
    const mirrored = Boolean(ribbonAttr && facingMirrored) !== hatchMirrored;
    const repeatXFinal = mirrored ? -repeatX : repeatX;
    const offset = mirrored ? 'offset: 1 0; ' : '';
    if (ribbonAttr) {
      clone.setAttribute('position', { x: 0, y: data.positionY, z: 0 });
    } else {
      clone.setAttribute('position', {
        x: positionX,
        y: data.positionY,
        z: 0
      });
      clone.setAttribute('rotation', {
        x: -90,
        y: data.facing,
        z: 0
      });
    }
    clone.setAttribute(
      'material',
      `src: #${stripingTextureId}; alphaTest: ${MARKING_ALPHA_TEST}; transparent:true; ${offset}repeat:${repeatXFinal} ${repeatY}; color: ${color}`
    );
    clone.setAttribute(
      'geometry',
      ribbonAttr ||
        `primitive: plane; width: ${stripingWidth}; height: ${this.length}; skipCache: true;`
    );
    clone.classList.add('autocreated');
    // clone.setAttribute('data-ignore-raycaster', ''); // i still like clicking to zoom to individual clones, but instead this should show the generated-fixed clone settings
    clone.setAttribute('data-no-transform', '');
    clone.setAttribute(
      'data-layer-name',
      'Cloned Striping • ' + stripingTextureId
    );
    // Hatch sits between the surface and the edge stripes (which overlap its
    // outer half) so neither pair z-fights.
    clone.setAttribute('polygon-offset', {
      factor: isHatched ? -1 : -2,
      units: isHatched ? -1 : -2
    });

    this.el.appendChild(clone);
    this.createdEntities.push(clone);
  },
  calculateStripingMaterial: function (stripingName, length, width) {
    // calculate the repeatCount for the material
    let stripingTextureId = 'striping-solid-stripe'; // drive-lane, bus-lane, bike-lane
    let repeatX = 1;
    let repeatY = length / 6;
    let color = '#ffffff';
    let stripingWidth = 0.2;
    if (stripingName === 'solid-stripe') {
      stripingTextureId = 'striping-solid-stripe';
    } else if (stripingName === 'solid-stripe-yellow') {
      stripingTextureId = 'striping-solid-stripe';
      color = STRIPE_YELLOW;
    } else if (stripingName === 'dashed-stripe') {
      stripingTextureId = 'striping-dashed-stripe';
    } else if (stripingName === 'short-dashed-stripe') {
      stripingTextureId = 'striping-dashed-stripe';
      repeatY = length / 3;
    } else if (stripingName === 'short-dashed-stripe-yellow') {
      stripingTextureId = 'striping-dashed-stripe';
      repeatY = length / 3;
      color = STRIPE_YELLOW;
    } else if (stripingName === 'solid-doubleyellow') {
      stripingTextureId = 'striping-solid-double';
      stripingWidth = 0.5;
      color = STRIPE_YELLOW;
    } else if (stripingName === 'solid-dashed') {
      stripingTextureId = 'striping-solid-dashed';
      stripingWidth = 0.4;
    } else if (stripingName === 'solid-dashed-yellow') {
      stripingTextureId = 'striping-solid-dashed';
      color = STRIPE_YELLOW;
      stripingWidth = 0.4;
    } else if (stripingName === 'solid-dashed-yellow-mirror') {
      stripingTextureId = 'striping-solid-dashed-mirror';
      color = STRIPE_YELLOW;
      stripingWidth = 0.4;
    } else if (stripingName === 'hatched') {
      // Full-width hatch treatment (#1728): the plane spans the segment width
      // and the square seamless texture tiles at a fixed 4m period in both
      // axes, so the diagonal bars keep their natural angle and density and
      // crop to the segment width instead of stretching across it (the old
      // `surface: hatched` behavior).
      stripingTextureId = 'hatched-base';
      stripingWidth = width;
      repeatX = width / 4;
      repeatY = length / 4;
    }
    return { stripingTextureId, repeatX, repeatY, color, stripingWidth };
  }
});
