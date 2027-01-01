/* global AFRAME */
import {
  SURFACE_ASSET_IDS,
  calculateHeight,
  calculateSlopedHeights
} from '../tested/street-segment-utils';
import { assignGeneratorSlots } from '../tested/generator-slots.js';
import { STRIPING_OVERRIDES_CLEARED } from '../tested/street-striping.js';
import { getRibbonGeometryAttr, isStreetCurvePending } from './street-path.js';

/*
<a-entity street-way="source: xyz">
    <a-entity street-segment="type: drive-lane; surface: asphalt; color: white; width: 3; length: 150"></a-entity>
    <a-entity street-segment="type: bus-lane; surface: asphalt; color: red; width: 3; length: 150"></a-entity>
    <a-entity street-segment="type: bike-lane; surface: asphalt; color: green; width: 2; length: 150"></a-entity>
    <a-entity street-segment="type: sidewalk; surface: concrete; color: white; width: 6; length: 150"></a-entity>
</a-entity>
*/

const COLORS = {
  red: '#ff9393',
  blue: '#00b6b6',
  green: '#adff83',
  yellow: '#f7d117',
  lightGray: '#dddddd',
  white: '#ffffff',
  brown: '#664B00'
};
STREET.colors = COLORS;

const TYPES = {
  'drive-lane': {
    type: 'drive-lane',
    color: COLORS.white,
    surface: 'asphalt',
    elevation: 0,
    generated: {
      clones: [
        {
          mode: 'random',
          modelsArray:
            'sedan-rig, box-truck-rig, self-driving-waymo-car, suv-rig, motorbike',
          spacing: 7.3,
          count: 4
        }
      ]
    }
  },
  'bus-lane': {
    type: 'bus-lane',
    surface: 'asphalt',
    color: COLORS.red,
    elevation: 0,
    generated: {
      clones: [
        {
          mode: 'random',
          modelsArray: 'bus',
          spacing: 15,
          count: 1
        }
      ],
      stencil: [
        {
          modelsArray: 'word-only, word-taxi, word-bus',
          spacing: 40,
          padding: 10
        }
      ]
    }
  },
  'bike-lane': {
    type: 'bike-lane',
    color: COLORS.green,
    surface: 'asphalt',
    elevation: 0,
    generated: {
      stencil: [
        {
          modelsArray: 'bike-arrow',
          cycleOffset: 0.3,
          spacing: 20
        }
      ],
      clones: [
        {
          mode: 'random',
          modelsArray:
            'cyclist-cargo, cyclist1, cyclist2, cyclist3, cyclist-dutch, cyclist-kid, ElectricScooter_1',
          spacing: 2.03,
          count: 4
        }
      ]
    }
  },
  sidewalk: {
    type: 'sidewalk',
    surface: 'sidewalk',
    color: COLORS.white,
    elevation: 0.15,
    direction: 'none',
    generated: {
      pedestrians: [
        {
          density: 'normal'
        }
      ]
    }
  },
  'parking-lane': {
    surface: 'concrete',
    color: COLORS.lightGray,
    elevation: 0,
    generated: {
      clones: [
        {
          mode: 'random',
          modelsArray: 'sedan-rig, self-driving-waymo-car, suv-rig',
          spacing: 6,
          count: 6
        }
      ],
      stencil: [
        {
          modelsArray: 'parking-t',
          cycleOffset: 1,
          spacing: 6
        }
      ]
    }
  },
  divider: {
    // Hatching is a generated full-width striping treatment (#1728), not a
    // surface material — the plane crops/tiles to the segment width instead
    // of stretching a texture across it.
    surface: 'asphalt',
    color: COLORS.white,
    elevation: 0,
    generated: {
      striping: [
        {
          striping: 'hatched'
        }
      ]
    }
  },
  grass: {
    surface: 'grass',
    color: COLORS.white,
    elevation: 0
  },
  rail: {
    surface: 'asphalt',
    color: COLORS.white,
    elevation: 0,
    generated: {
      clones: [
        {
          mode: 'random',
          modelsArray: 'tram',
          spacing: 15,
          count: 2
        }
      ],
      rail: [
        {
          gauge: 1435
        }
      ]
    }
  },
  boundary: {
    // adjacent land use flanking the street (buildings, waterfront, fences,
    // parking lots, ...). Renamed from 'building'; saved scenes carrying the
    // old type are migrated at load time (see json-utils_1.1.js).
    type: 'boundary',
    surface: 'cracked-asphalt',
    color: COLORS.white,
    elevation: 0.15,
    variants: {
      brownstone: {
        modelsArray:
          'SM3D_Bld_Mixed_4fl, SM3D_Bld_Mixed_Corner_4fl, SM3D_Bld_Mixed_5fl, SM3D_Bld_Mixed_4fl_2, SM3D_Bld_Mixed_Double_5fl',
        surface: 'cracked-asphalt'
      },
      suburban: {
        modelsArray:
          'SM_Bld_House_Preset_03_1800, SM_Bld_House_Preset_08_1809, SM_Bld_House_Preset_09_1845',
        spacing: 2,
        surface: 'grass'
      },
      arcade: {
        modelsArray:
          'arched-building-01, arched-building-02, arched-building-03, arched-building-04',
        surface: 'sidewalk'
      },
      water: {
        modelsArray: 'seawall',
        surface: 'water',
        spacing: 0,
        mode: 'fit',
        positionY: 0.5
      },
      grass: {
        modelsArray: 'fence',
        surface: 'grass',
        spacing: -0.75,
        mode: 'fit'
      },
      parking: {
        modelsArray: 'fence',
        surface: 'parking-lot',
        spacing: -0.75,
        mode: 'fit'
      },
      'sp-mixeduse': {
        modelsArray:
          'sp-prop-mixeduse-2L-29ft, sp-prop-mixeduse-2L-30ft, sp-prop-mixeduse-3L-18ft, sp-prop-mixeduse-3L-22ft, sp-prop-mixeduse-3L-23ft-corner, sp-prop-mixeduse-3L-42ft, sp-prop-mixeduse-3L-78ft-corner',
        surface: 'sidewalk'
      },
      'sp-residential': {
        modelsArray:
          'sp-prop-sf-2L-64ft, sp-prop-sf-2L-62ft, sp-prop-sf-1L-62ft, sp-prop-sf-1L-41ft, sp-prop-townhouse-3L-20ft, sp-prop-townhouse-3L-23ft',
        surface: 'grass'
      },
      'sp-big-box': {
        modelsArray:
          'sp-prop-bigbox-1L-220ft, sp-prop-bigbox-1L-291ft, sp-prop-parking-3L-155ft, sp-prop-parking-3L-97ft-centered, sp-prop-gov-3L-61ft',
        surface: 'parking-lot'
      },
      custom: {
        // Custom variant - no default values, preserves user modifications
      }
    },
    generated: {
      clones: [
        {
          mode: 'fit',
          spacing: 0
        }
      ]
    }
  }
};
STREET.types = TYPES;

AFRAME.registerComponent('street-segment', {
  schema: {
    type: {
      type: 'string', // value not used by component, used in React app instead
      oneOf: [
        'drive-lane',
        'bus-lane',
        'bike-lane',
        'sidewalk',
        'parking-lane',
        'divider',
        'grass',
        'rail',
        'boundary'
      ]
    },
    width: {
      type: 'number',
      min: 0
    },
    length: {
      type: 'number'
    },
    elevation: {
      // vertical offset of the segment surface in meters (matches Streetmix
      // schema 33+ units): 0 = road level, 0.15 = curb/sidewalk height.
      // Replaces the deprecated integer `level` (1 level == 0.15m); legacy
      // saved scenes are migrated at load time (see json-utils_1.1.js).
      // Negative elevations (below road level) are intentionally unsupported
      // for now — calculateHeight clamps to the base surface depth anyway.
      type: 'number',
      min: 0,
      default: 0
    },
    floors: {
      // boundary building height in floors, carried over from the imported
      // source (Streetmix boundary object). Metadata only for now — it does
      // not yet drive the generated building model height. 0 = unspecified.
      type: 'int',
      default: 0
    },
    slope: {
      // tilt the segment surface between two elevations across its width
      // (coastmix schema v34 `slope: { on, values }`). When true, the surface
      // interpolates from slopeStart (start/-x edge) to slopeEnd (end/+x edge)
      // and `elevation` is ignored; generated content sits at the mean
      // elevation for now.
      type: 'boolean',
      default: false
    },
    slopeStart: {
      // elevation in meters at the segment's start edge (local -x, toward the
      // previous segment) when slope is on. Negative values unsupported, like
      // `elevation`.
      type: 'number',
      min: 0,
      default: 0
    },
    slopeEnd: {
      // elevation in meters at the segment's end edge (local +x) when slope is
      // on. Negative values unsupported, like `elevation`.
      type: 'number',
      min: 0,
      default: 0
    },
    direction: {
      type: 'string',
      default: 'none',
      oneOf: ['none', 'inbound', 'outbound']
    },
    surface: {
      type: 'string',
      default: 'asphalt',
      // 'hatched' is deprecated as a surface (#1728): hatching is now a
      // street-generated-striping treatment (striping: hatched). The value is
      // kept out of the pickable list but still renders (see textureMaps) so
      // un-migrated content doesn't break; saved scenes and json-blob imports
      // are migrated to the generator at load time.
      oneOf: [
        'asphalt',
        'concrete',
        'grass',
        'sidewalk',
        'gravel',
        'sand',
        'cracked-asphalt',
        'parking-lot',
        'water',
        'none',
        'solid'
      ]
    },
    color: {
      type: 'color'
    },
    variant: {
      type: 'string',
      default: 'custom',
      oneOf: [
        'brownstone',
        'suburban',
        'arcade',
        'water',
        'grass',
        'parking',
        'sp-mixeduse',
        'sp-residential',
        'sp-big-box',
        'custom'
      ]
    },
    side: {
      type: 'string',
      default: 'right',
      oneOf: ['left', 'right']
    }
  },
  init: function () {
    this.height = 0.2; // default height of segment surface box
    this.generatedComponents = [];
    this.types = TYPES; // default segment types

    // Curved streets: the parent managed-street emits street-curve-changed
    // (after street-align has realigned) whenever its path curve is built,
    // rebuilt, or cleared — re-mesh and regenerate content each time so
    // surfaces and placements bend through the current curve. The listener
    // lives on the parent and deliberately survives this.remove(), which
    // doubles as the type-change reset; it self-detaches once the segment
    // leaves the DOM or that parent (see regenerateForCurve).
    this.curveEventTarget = this.el.parentElement;
    this.onStreetCurveChanged = () => this.regenerateForCurve();
    this.curveEventTarget?.addEventListener(
      'street-curve-changed',
      this.onStreetCurveChanged
    );
  },
  regenerateForCurve: function () {
    // Gone from the DOM, or moved under a different parent (a direct
    // appendChild reparent keeps this component instance alive): the old
    // street's curve no longer applies, and the listener would otherwise
    // outlive it.
    if (
      !this.el.isConnected ||
      this.el.parentElement !== this.curveEventTarget
    ) {
      this.curveEventTarget?.removeEventListener(
        'street-curve-changed',
        this.onStreetCurveChanged
      );
      return;
    }
    this.clearMesh();
    this.generateMesh(this.data);
    this.updateGeneratedComponentsList();
    this.generatedComponents.forEach((componentName) => {
      this.el.components[componentName]?.update();
    });
  },
  generateComponentsFromSegmentObject: function (segmentObject) {
    // use global preset data to create the generated components for a given segment type
    if (!segmentObject) {
      console.error(
        '[street-segment]',
        'segmentObject is undefined! this.data.type:',
        this.data.type
      );
      console.error(
        '[street-segment]',
        'Available types:',
        Object.keys(this.types)
      );
      return;
    }

    // Skip if no generated config (valid for streetplan imports with no objects)
    if (!segmentObject.generated) {
      return;
    }

    let componentsToGenerate = segmentObject.generated;

    // if segment has variants and a variant is specified, override the generated config
    // Skip variant processing for 'custom' variant to preserve existing values
    if (
      segmentObject.variants &&
      this.data.variant &&
      this.data.variant !== 'custom'
    ) {
      const variantConfig = segmentObject.variants[this.data.variant];
      if (variantConfig) {
        componentsToGenerate = JSON.parse(JSON.stringify(componentsToGenerate));
        if (
          componentsToGenerate?.clones?.length > 0 &&
          variantConfig.modelsArray &&
          variantConfig.modelsArray.trim() !== ''
        ) {
          componentsToGenerate.clones[0].modelsArray =
            variantConfig.modelsArray;
          if (variantConfig.spacing !== undefined) {
            componentsToGenerate.clones[0].spacing = variantConfig.spacing;
          }
          if (variantConfig.mode !== undefined) {
            componentsToGenerate.clones[0].mode = variantConfig.mode;
          }
          if (variantConfig.positionY !== undefined) {
            componentsToGenerate.clones[0].positionY = variantConfig.positionY;
          }
        }
      }
    }

    // calculate facing for boundary segments based on side
    if (
      this.data.type === 'boundary' &&
      this.data.side &&
      componentsToGenerate?.clones?.length > 0
    ) {
      const sideRotation = this.data.side === 'left' ? 90 : 270;
      componentsToGenerate.clones[0].facing = sideRotation;
    }

    // Copy every schema-known property from a generated entry so an entry
    // that came from getManagedStreetJSON (full component data: seed,
    // cycleOffset, facing, positionX/Y, stencilHeight, ...) survives the
    // import round trip. Unknown keys (e.g. preset-only `variants` metadata)
    // are dropped rather than passed to setAttribute, and unset keys keep
    // their schema defaults. `overrides` carries the segment-derived
    // fallbacks that predate this passthrough.
    const buildGeneratedAttributes = (componentName, entry, overrides = {}) => {
      const schema = AFRAME.components[componentName].schema;
      const attributes = {};
      for (const key in entry) {
        if (key in schema && entry[key] !== undefined) {
          attributes[key] = entry[key];
        }
      }
      return Object.assign(attributes, overrides);
    };

    // Entry N updates the segment's Nth existing generator of that kind,
    // whatever its name, so an update never lands beside it (#2303).
    const slotsFor = (kind) =>
      assignGeneratorSlots(
        Object.keys(this.el.components),
        kind,
        componentsToGenerate[kind].length
      );

    // for each of clones, stencils, rail, pedestrians, etc.
    if (componentsToGenerate?.clones?.length > 0) {
      const slots = slotsFor('clones');
      componentsToGenerate.clones.forEach((clone, index) => {
        // modelsArray may be an authored string or a re-imported array
        const models = Array.isArray(clone.modelsArray)
          ? clone.modelsArray.join(', ')
          : clone.modelsArray;
        // Skip clones with empty modelsArray
        if (!models || models.trim() === '') {
          return;
        }

        // Calculate justifyWidth based on segment side for fit mode
        let justifyWidth = clone.justifyWidth;
        if (clone.mode === 'fit' && !justifyWidth) {
          justifyWidth = this.data.side === 'right' ? 'left' : 'right';
        }

        this.el.setAttribute(
          slots[index],
          buildGeneratedAttributes('street-generated-clones', clone, {
            modelsArray: models,
            // entries without an explicit direction follow the segment
            direction: clone.direction ?? this.data.direction,
            ...(justifyWidth !== undefined ? { justifyWidth } : {})
          })
        );
      });
    }

    if (componentsToGenerate?.stencil?.length > 0) {
      const slots = slotsFor('stencil');
      componentsToGenerate.stencil.forEach((stencil, index) => {
        this.el.setAttribute(
          slots[index],
          buildGeneratedAttributes('street-generated-stencil', stencil, {
            direction: stencil.direction ?? this.data.direction
          })
        );
      });
    }

    if (componentsToGenerate?.pedestrians?.length > 0) {
      const slots = slotsFor('pedestrians');
      componentsToGenerate.pedestrians.forEach((pedestrian, index) => {
        this.el.setAttribute(
          slots[index],
          // pedestrians read the segment direction themselves (no own field)
          buildGeneratedAttributes('street-generated-pedestrians', pedestrian)
        );
      });
    }

    if (componentsToGenerate?.striping?.length > 0) {
      const slots = slotsFor('striping');
      componentsToGenerate.striping.forEach((stripe, index) => {
        // Setting attributes merges, so a new style must clear the overrides
        // the slot's old one had.
        const current = this.el.components[slots[index]]?.data.striping;
        const restyled =
          current !== undefined &&
          stripe.striping !== undefined &&
          stripe.striping !== current;
        this.el.setAttribute(slots[index], {
          ...(restyled && STRIPING_OVERRIDES_CLEARED),
          ...buildGeneratedAttributes('street-generated-striping', stripe)
        });
      });
    }

    if (componentsToGenerate?.rail?.length > 0) {
      const slots = slotsFor('rail');
      componentsToGenerate.rail.forEach((rail, index) => {
        this.el.setAttribute(
          slots[index],
          buildGeneratedAttributes('street-generated-rail', rail)
        );
      });
    }
  },
  updateSurfaceFromType: function (typeObject) {
    // update color, surface, elevation from segment type preset
    let surface = typeObject.surface;

    // if segment has variants and a variant is specified, override surface if variant has one
    // Skip variant processing for 'custom' variant to preserve existing values
    if (
      typeObject.variants &&
      this.data.variant &&
      this.data.variant !== 'custom'
    ) {
      const variantConfig = typeObject.variants[this.data.variant];
      if (variantConfig && variantConfig.surface) {
        surface = variantConfig.surface;
      }
    }

    this.el.setAttribute(
      'street-segment',
      `surface: ${surface}; color: ${typeObject.color}; elevation: ${typeObject.elevation};`
    ); // to do: this should be more elegant to check for undefined and set default values
  },
  updateGeneratedComponentsList: function () {
    // get all components on entity with prefix 'street-generated'
    let generatedComponentList = [];
    const components = this.el.components;
    for (const componentName in components) {
      if (componentName.startsWith('street-generated')) {
        generatedComponentList.push(componentName);
      }
    }
    this.generatedComponents = generatedComponentList;
  },
  update: function (oldData) {
    const data = this.data;
    const dataDiff = AFRAME.utils.diff(oldData, data);
    const changedProps = Object.keys(dataDiff);

    // regenerate components if only type has changed
    if (changedProps.length === 1 && changedProps.includes('type')) {
      let typeObject = this.types[this.data.type];
      this.updateGeneratedComponentsList(); // if components were created through streetmix or streetplan import
      this.remove();
      this.generateComponentsFromSegmentObject(typeObject); // add components for this type
      this.updateSurfaceFromType(typeObject); // update surface color, surface, elevation
    }
    // propagate change of direction to generated components is solo changed
    if (changedProps.includes('direction')) {
      this.updateGeneratedComponentsList(); // if components were created through streetmix or streetplan import
      for (const componentName of this.generatedComponents) {
        // Only travel-direction-following components (those set to 'inbound' or
        // 'outbound') track the segment direction. Components with 'none' (the
        // default) are absolutely oriented via `facing` — e.g. side-oriented
        // lamps/benches and sideways/angled parked cars — and must not flip.
        const current = this.el.getAttribute(componentName);
        // Components without a direction property (pedestrians) read the
        // segment direction directly and regenerate on segment-changed.
        if (!current || !current.direction || current.direction === 'none') {
          continue;
        }
        this.el.setAttribute(componentName, 'direction', this.data.direction);
      }
    }
    // regenerate components if variant has changed (only relevant for boundary segments)
    if (changedProps.includes('variant')) {
      // Only process variant changes for boundary segments
      if (this.data.type === 'boundary') {
        let typeObject = this.types[this.data.type];
        this.updateGeneratedComponentsList();

        // Skip regeneration for 'custom' variant to preserve existing components and surface
        if (this.data.variant !== 'custom') {
          this.remove();
          this.generateComponentsFromSegmentObject(typeObject);
          this.updateSurfaceFromType(typeObject); // update surface based on variant
        }
      }
    }
    // regenerate components if side has changed (only for boundary segments and only if it's an actual change, not initial load)
    if (changedProps.includes('side')) {
      // Only regenerate if:
      // 1. This is a boundary segment that actually uses the 'side' property
      // 2. AND it's not the initial load (oldData.side exists, meaning side actually changed)
      if (this.data.type === 'boundary' && oldData.side !== undefined) {
        let typeObject = this.types[this.data.type];
        this.updateGeneratedComponentsList();
        this.remove();
        this.generateComponentsFromSegmentObject(typeObject);
      }
    }
    this.clearMesh();
    if (data.slope) {
      // sloped surface: entity sits at the mean height, the mesh top face is
      // tilted between the two edge heights (see generateMesh)
      const sloped = calculateSlopedHeights(data.slopeStart, data.slopeEnd);
      this.height = sloped.height;
      this.slopeDeltas = { start: sloped.startDelta, end: sloped.endDelta };
    } else {
      this.height = this.calculateHeight(data.elevation);
      this.slopeDeltas = null;
    }
    this.tempXPosition = this.el.getAttribute('position').x;
    this.tempZPosition = this.el.getAttribute('position').z;
    this.el.setAttribute('position', {
      x: this.tempXPosition,
      y: this.height,
      z: this.tempZPosition
    });
    this.generateMesh(data);
    // notify children and managed-street of layout-relevant changes in a
    // single event. type and side changes must also trigger a street re-layout
    // (they alter travelled-way membership / which edge a boundary flanks);
    // direction changes only feed the managed-street auto-striping recompute
    // (a double yellow between opposing lanes must follow a direction flip);
    // the generated-content listeners self-guard on width/length so the extra
    // emits don't cause spurious clone regeneration.
    const widthChanged = changedProps.includes('width');
    const lengthChanged = changedProps.includes('length');
    const typeChanged =
      oldData.type !== undefined && changedProps.includes('type');
    const sideChanged =
      oldData.side !== undefined && changedProps.includes('side');
    const directionChanged =
      oldData.direction !== undefined && changedProps.includes('direction');
    if (
      widthChanged ||
      lengthChanged ||
      typeChanged ||
      sideChanged ||
      directionChanged
    ) {
      this.el.emit('segment-changed', {
        widthChanged,
        lengthChanged,
        typeChanged,
        sideChanged,
        directionChanged,
        oldWidth: oldData.width,
        newWidth: data.width,
        oldLength: oldData.length,
        newLength: data.length
      });
    }
  },
  calculateHeight: calculateHeight,
  clearMesh: function () {
    // remove the geometry from the entity
    this.el.removeAttribute('geometry');
    this.el.removeAttribute('material');
  },
  remove: function () {
    this.clearMesh();

    this.generatedComponents.forEach((componentName) => {
      this.el.removeAttribute(componentName);
    });
    this.generatedComponents.length = 0;
  },
  generateMesh: function (data) {
    if (isStreetCurvePending(this.el)) return;
    // Curved street: extrude the surface along the parent street's path
    // curve at this segment's lateral offset instead of the straight
    // below-box. Slope segments tilt the ribbon's top face across its width
    // exactly like below-box tilts between its -x and +x edges.
    const ribbonAttr = getRibbonGeometryAttr(this.el, {
      lateralOffset: 0,
      width: data.width,
      height: this.height,
      sEnd: data.length,
      slopeLeftDelta: this.slopeDeltas?.start ?? 0,
      slopeRightDelta: this.slopeDeltas?.end ?? 0
    });
    if (ribbonAttr) {
      this.el.setAttribute('geometry', ribbonAttr);
    } else {
      // create geometry; slope deltas tilt the top face between the segment's
      // start (-x) and end (+x) edges
      this.el.setAttribute(
        'geometry',
        `primitive: below-box;
          height: ${this.height};
          depth: ${data.length};
          width: ${data.width};
          slopeStartDelta: ${this.slopeDeltas?.start ?? 0};
          slopeEndDelta: ${this.slopeDeltas?.end ?? 0};`
      );
    }

    // create a lookup table to convert UI shortname into A-Frame img id's
    const textureMaps = {
      ...SURFACE_ASSET_IDS,
      hatched: 'hatched-base', // deprecated alias (#1728) — kept so un-migrated `surface: hatched` still renders
      none: 'none',
      solid: ''
    };
    let textureSourceId = textureMaps[data.surface];

    // calculate the repeatCount for the material
    let [repeatX, repeatY, offsetX] = this.calculateTextureRepeat(
      data.length,
      data.width,
      textureSourceId
    );

    // Special handling for water surface
    if (data.surface === 'water') {
      this.el.setAttribute(
        'material',
        `shader: standard;
         color: #8ab39f;
         metalness: 1;
         roughness: 0.2;
         normalMap: url(https://assets.3dstreet.app/materials/waternormals.jpg);
         normalTextureRepeat: ${repeatX} ${repeatY};
         normalTextureOffset: 0 0;
         normalScale: 0.5 0.5;
         opacity: 0.8;
         transparent: true`
      );

      // Add water animation components
      this.el.setAttribute('wobble-normal', '');
      this.el.setAttribute('wobble-geometry-box', {
        amplitude: 0.05,
        amplitudeVariance: 0.1,
        speed: 0.1,
        speedVariance: 1
      });
    } else {
      this.el.setAttribute(
        'material',
        `src: #${textureMaps[data.surface]};
          roughness: 0.8;
          repeat: ${repeatX} ${repeatY};
          offset: ${offsetX} 0;
          color: ${data.color}`
      );
    }

    this.el.setAttribute('shadow', '');

    this.el.setAttribute(
      'material',
      'visible',
      textureMaps[data.surface] !== 'none'
    );

    return;
  },
  calculateTextureRepeat: function (length, width, textureSourceId) {
    // calculate the repeatCount for the material
    let repeatX = 0.3; // drive-lane, bus-lane, bike-lane
    let repeatY = length / 6;
    let offsetX = 0.55; // we could get rid of this using cropped texture for asphalt
    if (textureSourceId === 'seamless-bright-road') {
      repeatX = width / 8;
      repeatY = length / 8;
      offsetX = 0;
    } else if (textureSourceId === 'seamless-sandy-road') {
      repeatX = width / 30;
      repeatY = length / 30;
      offsetX = 0;
    } else if (textureSourceId === 'seamless-sidewalk') {
      repeatX = width / 2;
      repeatY = length / 2;
      offsetX = 0;
    } else if (textureSourceId === 'grass-texture') {
      repeatX = width / 4;
      repeatY = length / 6;
      offsetX = 0;
    } else if (textureSourceId === 'asphalt-texture') {
      repeatX = width / 8;
      repeatY = length / 8;
      offsetX = 0;
    } else if (textureSourceId === 'parking-lot-texture') {
      repeatX = width / 80;
      repeatY = length / 40;
      offsetX = 0;
    } else if (textureSourceId === 'water-texture') {
      // Water surface with appropriate tiling for realistic appearance
      repeatX = width / 5; // Moderate repeat for water normals
      repeatY = length / 5;
      offsetX = 0;
    } else if (textureSourceId === 'hatched-base') {
      repeatX = 1;
      repeatY = length / 4;
      offsetX = 0;
    }
    return [repeatX, repeatY, offsetX];
  }
});

AFRAME.registerGeometry('below-box', {
  schema: {
    depth: { default: 1, min: 0 },
    height: { default: 1, min: 0 },
    width: { default: 1, min: 0 },
    segmentsHeight: { default: 1, min: 1, max: 20, type: 'int' },
    segmentsWidth: { default: 1, min: 1, max: 20, type: 'int' },
    segmentsDepth: { default: 1, min: 1, max: 20, type: 'int' },
    // vertical displacement (meters) applied to the top face at the -x edge
    // (slopeStartDelta) and +x edge (slopeEndDelta) — tilts the surface for
    // sloped street segments while the bottom stays at the dirt layer
    slopeStartDelta: { default: 0 },
    slopeEndDelta: { default: 0 }
  },

  init: function (data) {
    this.geometry = new THREE.BoxGeometry(
      data.width,
      data.height,
      data.depth,
      data.segmentsWidth,
      data.segmentsHeight,
      data.segmentsDepth
    );
    this.geometry.translate(0, -data.height / 2, 0);
    if (data.slopeStartDelta !== 0 || data.slopeEndDelta !== 0) {
      // After the translate the top-face vertices sit at y=0 (everything else
      // is below). Displace them by the edge delta their x-side belongs to;
      // side-face top edges follow along so the box stays watertight.
      const position = this.geometry.attributes.position;
      for (let i = 0; i < position.count; i++) {
        if (position.getY(i) > -data.height / 2) {
          position.setY(
            i,
            position.getY(i) +
              (position.getX(i) < 0 ? data.slopeStartDelta : data.slopeEndDelta)
          );
        }
      }
      position.needsUpdate = true;
      this.geometry.computeVertexNormals();
    }
  }
});
