/* global AFRAME, STREET */
import { createRNG } from '../lib/rng';
import { getCurvedPlacement, isStreetCurvePending } from './street-path.js';
import {
  CLONE_INDEX_ATTR,
  CLONE_KEY_ATTR,
  createSlotCounter
} from '../tested/clone-slots.js';
import {
  isModelUrl,
  readMixinIds,
  unknownCloneModels
} from '../tested/clone-models.js';

// A modelsArray entry that names no mixin makes an empty, invisible clone
// (#2238). The AI tools reject such writes; a scene saved with one still
// loads, so say so once per value instead of failing silently.
const warnedUnknownModels = new Set();
function warnUnknownModels(modelsArray, attrName) {
  const mixinIds = readMixinIds();
  if (!mixinIds) return; // mixins not injected yet: nothing to judge
  for (const name of unknownCloneModels(modelsArray, mixinIds)) {
    if (warnedUnknownModels.has(name)) continue;
    warnedUnknownModels.add(name);
    console.warn(
      `[street-generated-clones] ${attrName}: model '${name}' is not a known model id, so its clones render nothing.` +
        (isModelUrl(name)
          ? ' Uploaded models cannot be repeated along a lane yet; place copies of the model instead.'
          : '')
    );
  }
}

// Helper function to get base rotation from catalog
function getBaseRotationFromCatalog(mixinId) {
  // Find the model in the catalog
  const catalogEntry = STREET.catalog?.find((entry) => entry.id === mixinId);
  // Return baseRotation if found, otherwise default to 0
  return catalogEntry?.baseRotation || 0;
}

AFRAME.registerComponent('street-generated-clones', {
  multiple: true,
  schema: {
    // Common properties
    modelsArray: { type: 'array' }, // For random selection from multiple models
    positionX: { default: 0, type: 'number' },
    positionY: { default: 0, type: 'number' },
    facing: { default: 0, type: 'number' }, // Y Rotation in degrees
    seed: { default: 0, type: 'int' }, // random seed for random and randomFacing mode
    randomFacing: { default: false, type: 'boolean' },
    // 'none' = absolute orientation via `facing`; 'inbound'/'outbound' make the
    // clone follow the segment's travel direction (see createClone)
    direction: {
      type: 'string',
      default: 'none',
      oneOf: ['none', 'inbound', 'outbound']
    },

    // Straight-space placements ("x z" keys) left empty by a per-object
    // detach (#2011): a clone that would land there is not created, and a
    // plain entity the user owns stands in its place. A layout change that
    // puts nothing there any more simply forgets the hole — see
    // docs/per-object-detach.md.
    skip: { type: 'array', default: [] },

    // Mode-specific properties
    mode: { default: 'fixed', oneOf: ['fixed', 'random', 'single', 'fit'] },

    // Spacing for fixed, random and fit modes
    spacing: {
      default: 15,
      type: 'number',
      if: { mode: ['fixed', 'random', 'fit'] }
    }, // minimum distance between objects

    // Fixed mode properties
    cycleOffset: { default: 0.5, type: 'number', if: { mode: ['fixed'] } }, // offset as a fraction of spacing, only for fixed

    // Random mode properties
    count: { default: 1, type: 'number', if: { mode: ['random'] } },

    // Single mode properties
    justify: {
      default: 'middle',
      oneOf: ['start', 'middle', 'end'],
      if: { mode: ['single'] }
    },
    padding: { default: 4, type: 'number', if: { mode: ['single'] } },

    // Fit mode properties
    justifyWidth: {
      default: 'center',
      oneOf: ['left', 'center', 'right'],
      if: { mode: ['fit'] }
    }
  },

  init: function () {
    this.createdEntities = [];
    this.onSegmentChanged = () => {
      const segment = this.el.components['street-segment']?.data;
      if (!segment) return;
      // Clones depend on length and width. Skip when both are unchanged since
      // our last run: the segment's first-init emit during scene load carries
      // the same dimensions we already generated with, so regenerating would
      // tear the clones down and recreate them identically (#1759).
      if (segment.length === this.length && segment.width === this.width) {
        return;
      }
      this.update();
    };
    this.el.addEventListener('segment-changed', this.onSegmentChanged);
  },

  clearEntities: function () {
    // Only detach entities still connected to the DOM. An entity may already
    // be detached (parentNode === null) during event-driven re-renders; calling
    // remove() on it throws in AEntity.remove and aborts this loop, which both
    // crashes and leaves later entities ghost-retained until reload. See #1493.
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
    warnUnknownModels(this.data.modelsArray, this.attrName);
    // If mode is random or randomFacing and seed is 0, generate a random seed and return,
    // the update will be called again because of the setAttribute.
    if (this.data.mode === 'random' || this.data.randomFacing) {
      if (this.data.seed === 0) {
        const newSeed = Math.floor(Math.random() * 1000000) + 1; // Add 1 to avoid seed 0
        this.el.setAttribute(this.attrName, 'seed', newSeed);
        return;
      }
      // Always recreate RNG when update is called to be sure we end of with the same clones positions for a given seed
      this.rng = createRNG(this.data.seed);
    }

    // Clear existing entities
    this.clearEntities();
    // One slot per clone the mode below would create, in creation order;
    // a clone whose placement is a detached hole (skip) is counted but not
    // created.
    this.slots = createSlotCounter(this.data.skip);

    // Generate new entities based on mode
    switch (this.data.mode) {
      case 'fixed':
        this.generateFixed();
        break;
      case 'random':
        this.generateRandom();
        break;
      case 'single':
        this.generateSingle();
        break;
      case 'fit':
        this.generateFit();
        break;
    }
  },

  generateFixed: function () {
    const data = this.data;
    const correctedSpacing = Math.max(1, data.spacing);
    const numClones = Math.floor(this.length / correctedSpacing);

    for (let i = 0; i < numClones; i++) {
      const positionZ =
        this.length / 2 - (i + data.cycleOffset) * correctedSpacing;
      this.createClone(positionZ);
    }
  },

  generateRandom: function () {
    const data = this.data;
    const positions = this.randPlacedElements(
      this.length,
      data.spacing,
      data.count
    );

    positions.forEach((positionZ) => {
      this.createClone(positionZ);
    });
  },

  generateSingle: function () {
    const data = this.data;
    let positionZ = 0;

    if (data.justify === 'start') {
      positionZ = this.length / 2 - data.padding;
    } else if (data.justify === 'end') {
      positionZ = -this.length / 2 + data.padding;
    }

    this.createClone(positionZ);
  },

  generateFit: function () {
    const data = this.data;
    const models = data.modelsArray;
    let cumulativeZ = this.length / 2;
    let modelIndex = 0;

    // measure of the building model along the street's z axis
    const buildingWidths = {
      SM3D_Bld_Mixed_4fl: 5.251,
      SM3D_Bld_Mixed_Double_5fl: 10.9041,
      SM3D_Bld_Mixed_4fl_2: 5.309,
      SM3D_Bld_Mixed_5fl: 5.903,
      SM3D_Bld_Mixed_Corner_4fl: 5.644,
      SM_Bld_House_Preset_03_1800: 20,
      SM_Bld_House_Preset_08_1809: 20,
      SM_Bld_House_Preset_09_1845: 20,
      'arched-building-01': 9.191,
      'arched-building-02': 11.19,
      'arched-building-03': 13.191,
      'arched-building-04': 15.191,
      seawall: 15,
      'sp-prop-mixeduse-2L-29ft': 8.84, // ~29ft converted to meters
      'sp-prop-mixeduse-2L-30ft': 9.14, // ~30ft converted to meters
      'sp-prop-mixeduse-3L-18ft': 5.49, // ~18ft converted to meters
      'sp-prop-mixeduse-3L-22ft': 6.71, // ~22ft converted to meters
      'sp-prop-mixeduse-3L-23ft-corner': 7.01, // ~23ft converted to meters
      'sp-prop-mixeduse-3L-42ft': 12.8, // ~42ft converted to meters
      'sp-prop-mixeduse-3L-78ft-corner': 23.77, // ~78ft converted to meters
      'sp-prop-sf-2L-64ft': 19.5,
      'sp-prop-sf-2L-62ft': 18.9,
      'sp-prop-sf-1L-62ft': 18.9,
      'sp-prop-sf-1L-41ft': 12.5,
      'sp-prop-townhouse-3L-20ft': 6.1,
      'sp-prop-townhouse-3L-23ft': 7.01,
      'sp-prop-bigbox-1L-220ft': 67, // ~220ft converted to meters
      'sp-prop-bigbox-1L-291ft': 88.7, // ~291ft converted to meters
      'sp-prop-parking-3L-155ft': 47.2, // ~155ft converted to meters
      'sp-prop-parking-3L-97ft-centered': 29.6, // ~97ft converted to meters
      'sp-prop-gov-3L-61ft': 18.6 // ~61ft converted to meters
    };

    // These are approximate depths for how far buildings extend from their placement point
    // measure of the building model along the street's x axis
    const buildingDepths = {
      SM3D_Bld_Mixed_4fl: 6,
      SM3D_Bld_Mixed_Double_5fl: 6,
      SM3D_Bld_Mixed_4fl_2: 6,
      SM3D_Bld_Mixed_5fl: 6,
      SM3D_Bld_Mixed_Corner_4fl: 6,
      SM_Bld_House_Preset_03_1800: 20,
      SM_Bld_House_Preset_08_1809: 20,
      SM_Bld_House_Preset_09_1845: 20,
      'arched-building-01': 10,
      'arched-building-02': 10,
      'arched-building-03': 10,
      'arched-building-04': 10,
      'sp-prop-mixeduse-2L-29ft': 16, // Typical mixed-use depth
      'sp-prop-mixeduse-2L-30ft': 16,
      'sp-prop-mixeduse-3L-18ft': 8,
      'sp-prop-mixeduse-3L-22ft': 7.2,
      'sp-prop-mixeduse-3L-23ft-corner': 7.09, // Corner buildings slightly deeper
      'sp-prop-mixeduse-3L-42ft': 16.42,
      'sp-prop-mixeduse-3L-78ft-corner': 27.3, // Corner buildings slightly deeper
      'sp-prop-sf-2L-64ft': 15.22,
      'sp-prop-sf-2L-62ft': 18.36,
      'sp-prop-sf-1L-62ft': 24.27,
      'sp-prop-sf-1L-41ft': 10.15,
      'sp-prop-townhouse-3L-20ft': 10.22,
      'sp-prop-townhouse-3L-23ft': 10.22,
      'sp-prop-bigbox-1L-220ft': 44.79,
      'sp-prop-bigbox-1L-291ft': 79,
      'sp-prop-parking-3L-155ft': 43.14,
      'sp-prop-parking-3L-97ft-centered': 43.14,
      'sp-prop-gov-3L-61ft': 16.23
    };

    // Use stored segment width to calculate justified X position
    const segmentWidth = this.width;

    while (cumulativeZ > -this.length / 2) {
      const mixinId = models[modelIndex % models.length];
      const buildingWidth = buildingWidths[mixinId] || 10;
      const buildingDepth = buildingDepths[mixinId] || 0;

      if (cumulativeZ - buildingWidth < -this.length / 2) {
        break;
      }

      // Calculate X position based on justifyWidth
      let positionX = data.positionX;
      if (data.justifyWidth === 'left') {
        // Left justify: place building so its right edge aligns with left edge of segment
        positionX = data.positionX - segmentWidth / 2 + buildingDepth / 2;
      } else if (data.justifyWidth === 'right') {
        // Right justify: place building so its left edge aligns with right edge of segment
        positionX = data.positionX + segmentWidth / 2 - buildingDepth / 2;
      }
      // Center is default, uses data.positionX as is

      this.createClone(cumulativeZ - buildingWidth / 2, mixinId, positionX);

      cumulativeZ -= buildingWidth + data.spacing;
      modelIndex++;
    }
  },

  createClone: function (positionZ, mixinId, positionX) {
    const data = this.data;
    if (!mixinId) {
      mixinId = this.getModelMixin();
    }

    // Get base rotation from catalog
    const baseRotation = getBaseRotationFromCatalog(mixinId);

    let rotationY = data.facing + baseRotation;
    if (data.direction === 'inbound') {
      rotationY = 0 + data.facing + baseRotation;
    }
    if (data.direction === 'outbound') {
      rotationY = 180 - data.facing + baseRotation;
    }
    if (data.randomFacing) {
      rotationY = this.rng() * 360 + baseRotation;
    }

    // straight segment-local placement, bent onto the parent street's path
    // curve when one is active (position remapped, yaw follows the tangent)
    let x = positionX !== undefined ? positionX : data.positionX;
    let y = data.positionY;
    let z = positionZ;

    // Every seeded draw for this clone (model pick, random facing) happens
    // above, so a detached placement consumes the same RNG calls it would
    // have and the clones after it keep their layout (#2011). The hole is
    // keyed by the straight-space placement, before any bending.
    const slot = this.slots.next(x, z);
    if (slot.skipped) return;

    const clone = document.createElement('a-entity');

    clone.setAttribute('mixin', mixinId);
    let curveYaw = 0;
    const bent = getCurvedPlacement(this.el, x, z);
    if (bent) {
      // stamp the straight-space pose so consumers that animate along the
      // lane (street-traffic) can advance in straight space and re-bend
      clone.dataset.straightX = x;
      clone.dataset.straightY = y;
      clone.dataset.straightZ = z;
      x = bent.x;
      y += bent.y;
      z = bent.z;
      curveYaw = bent.yawDeg;
    }
    clone.setAttribute('position', { x, y, z });

    if (bent) {
      clone.dataset.straightRotY = rotationY;
    }
    clone.setAttribute('rotation', `0 ${rotationY + curveYaw} 0`);

    // Add common attributes
    clone.classList.add('autocreated');
    clone.setAttribute('data-layer-name', 'Cloned Model • ' + mixinId);
    clone.setAttribute('data-parent-component', this.attrName);
    clone.setAttribute(CLONE_INDEX_ATTR, slot.index);
    clone.setAttribute(CLONE_KEY_ATTR, slot.key);

    this.el.appendChild(clone);
    this.createdEntities.push(clone);
  },

  getModelMixin: function () {
    const data = this.data;
    if (!this.rng) return data.modelsArray[0]; // this is a hack but it works for now
    return data.modelsArray[Math.floor(this.rng() * data.modelsArray.length)];
  },

  randPlacedElements: function (streetLength, spacing, count) {
    const correctedSpacing = Math.max(1, spacing);
    const start = -streetLength / 2 + correctedSpacing / 2;
    const end = streetLength / 2 - correctedSpacing / 2;

    // Calculate positions with offset
    const len = Math.floor((end - start) / correctedSpacing) + 1;
    const positions = Array(len)
      .fill()
      .map((_, idx) => {
        // Apply the offset similar to fixed mode
        return start + idx * correctedSpacing;
      });
    // Use seeded random for shuffling
    for (let i = positions.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [positions[i], positions[j]] = [positions[j], positions[i]];
    }

    return positions.slice(0, count);
  }
});
