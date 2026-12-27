/* global AFRAME */
import { getRibbonGeometryAttr, isStreetCurvePending } from './street-path.js';

AFRAME.registerComponent('street-generated-rail', {
  multiple: true,
  schema: {
    gauge: {
      // spacing in millimeters between rails
      type: 'int',
      default: 1435, // standard gauge in mm
      oneOf: [1435, 1067]
    }
  },
  init: function () {
    this.createdEntities = [];
    this.onSegmentChanged = () => {
      const segment = this.el.components['street-segment']?.data;
      if (!segment) return;
      // Rails depend only on length. Skip when it is unchanged since our last
      // run: the segment's first-init emit during scene load carries the same
      // length we already generated with, so regenerating would tear the rails
      // down and recreate them identically (#1759).
      if (segment.length === this.length) return;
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
    if (!segment?.length) {
      return;
    }
    if (isStreetCurvePending(this.el)) return;
    this.length = segment.length;
    // Clean up old entities
    this.clearEntities();

    const clone = document.createElement('a-entity');
    clone.setAttribute('data-layer-name', 'Cloned Railroad Tracks');
    // curved streets bake the rail elevation into the ribbon (yTop), so the
    // wrapper stays at the segment origin there
    this.curved = !!getRibbonGeometryAttr(this.el, {});
    clone.setAttribute('position', this.curved ? '0 0 0' : '0 -0.2 0');
    const railsPosX = this.data.gauge / 2 / 1000;
    clone.append(this.createRailsElement(this.length, railsPosX));
    clone.append(this.createRailsElement(this.length, -railsPosX));
    clone.setAttribute('data-no-transform', '');
    clone.setAttribute('data-ignore-raycaster', '');
    clone.setAttribute('shadow', '');
    clone.classList.add('autocreated');

    this.el.appendChild(clone);
    this.createdEntities.push(clone);
  },
  createRailsElement: function (length, railsPosX) {
    const placedObjectEl = document.createElement('a-entity');
    const railsGeometry = {
      primitive: 'box',
      depth: length,
      width: 0.1,
      height: 0.2
    };
    const railsMaterial = {
      // TODO: Add environment map for reflection on metal rails
      color: '#8f8f8f',
      metalness: 0.8,
      emissive: '#828282',
      emissiveIntensity: 0.2,
      roughness: 0.1
    };
    // each rail becomes its own ribbon along the path curve when active
    const ribbonAttr = getRibbonGeometryAttr(this.el, {
      lateralOffset: railsPosX,
      width: 0.1,
      height: 0.2,
      yTop: 0.1, // rail top sits 0.1 above the segment surface, as straight
      sEnd: length
    });
    placedObjectEl.setAttribute('geometry', ribbonAttr || railsGeometry);
    placedObjectEl.setAttribute('material', railsMaterial);
    placedObjectEl.setAttribute('data-layer-name', 'Rail');
    placedObjectEl.setAttribute('data-no-transform', '');
    placedObjectEl.setAttribute('data-ignore-raycaster', '');
    placedObjectEl.setAttribute(
      'position',
      ribbonAttr ? '0 0 0' : railsPosX + ' 0.2 0'
    ); // position="1.043 0.100 -3.463"
    placedObjectEl.classList.add('autocreated');

    return placedObjectEl;
  }
});
