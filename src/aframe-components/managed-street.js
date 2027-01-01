/* global AFRAME, THREE */
// Orientation - default model orientation is "outbound" (away from camera)
import {
  buildCenterlinePoints,
  PathSampler
} from '../tested/street-path-utils.js';
import { getVehicleEntities } from '../street-entity-utils.js';
import { GEO_SOURCES } from '@shared/constants/geoSources.js';
import { listGeneratorSlots } from '../tested/generator-slots.js';
import { levelToElevation } from '../tested/street-segment-utils';
import { isBoundarySegment } from './street-layout-utils';
import { STRIPING_OVERRIDES_CLEARED } from '../tested/street-striping.js';
import * as streetmixUtils from '../tested/streetmix-utils';
import { captureStreetmixImport } from '../streetmixAnalytics.js';

// segments-variants.js is CommonJS (shared with the mocha suite, which
// require()s it), and Vite — which runs the browser-mode component tests —
// can't import CJS source statically. It is only needed by the Streetmix URL
// loader, so load it on demand there; the json-blob import/export path never
// touches it.
let segmentVariants = null;
async function loadStreetmixParserDeps() {
  if (segmentVariants) return;
  const variantsModule = await import('../segments-variants.js');
  segmentVariants =
    variantsModule.segmentVariants ?? variantsModule.default?.segmentVariants;
}

const GENERATED_KINDS = [
  'clones',
  'stencil',
  'pedestrians',
  'striping',
  'rail'
];
// Striping auto-added between adjacent lane pairs on import (parseStreetObject)
// when a segment carries no `striping` key. Module-scope because the export
// (getManagedStreetJSON) also needs it to decide when to pin an explicit empty
// striping list. Pure function of the two Format-2 segment objects.
function getStripingFromSegments(previousSegment, currentSegment) {
  if (!previousSegment || !currentSegment) {
    return null;
  }

  // Valid lane types that should have striping
  const validLaneTypes = [
    'drive-lane',
    'bus-lane',
    'bike-lane',
    'parking-lane'
  ];

  // Divider handling mirrors the streetmix importer's getSeparatorMixinId:
  // a divider gets an edge stripe against a lane, but two adjacent dividers
  // (e.g. a multi-segment median) get no stripe between them.
  if (previousSegment.type === 'divider' || currentSegment.type === 'divider') {
    if (previousSegment.type === currentSegment.type) {
      return null;
    }
    const other =
      previousSegment.type === 'divider' ? currentSegment : previousSegment;
    return validLaneTypes.includes(other.type) ? 'solid-stripe' : null;
  }

  // Only add striping between valid lane types
  if (
    !validLaneTypes.includes(previousSegment.type) ||
    !validLaneTypes.includes(currentSegment.type)
  ) {
    return null;
  }

  // Default to solid line
  let variantString = 'solid-stripe';

  // Check for opposite directions
  if (
    previousSegment.direction !== currentSegment.direction &&
    previousSegment.direction !== 'none' &&
    currentSegment.direction !== 'none'
  ) {
    variantString = 'solid-doubleyellow';

    // Special case for bike lanes
    if (
      currentSegment.type === 'bike-lane' &&
      previousSegment.type === 'bike-lane'
    ) {
      variantString = 'short-dashed-stripe-yellow';
    }
  } else {
    // Same direction cases
    if (currentSegment.type === previousSegment.type) {
      variantString = 'dashed-stripe';
    }

    // Drive lane and turn lane combination would go here if needed
  }

  // Special case for parking lanes - use solid line between parking and drive lanes
  if (
    currentSegment.type === 'parking-lane' ||
    previousSegment.type === 'parking-lane'
  ) {
    variantString = 'solid-stripe';
  }

  return variantString;
}

/**
 * Reverse of `parseStreetObject`: walk a managed-street entity and rebuild
 * the Format-2 segment list from live DOM. Per-segment mutations
 * (SegmentAddCommand etc.) edit the DOM directly without rewriting the
 * parent `sourceValue` blob, so the cached blob is stale after edits — this
 * helper reads the authoritative state for callers that need the current
 * segment list (MCP `getManagedStreet`, the sidebar's .managed-street.json
 * download).
 *
 * Round-trip contract: importing the returned object through
 * `parseStreetObject` and exporting again must yield a deep-equal object (see
 * test/components/managed-street-json.test.js).
 */
function getManagedStreetJSON(streetEl) {
  if (!streetEl || !streetEl.components?.['managed-street']) {
    throw new Error('Element is not a managed-street');
  }
  const msData = streetEl.components['managed-street'].data;
  const segments = [];
  for (const child of streetEl.children) {
    if (
      child.nodeType !== Node.ELEMENT_NODE ||
      !child.hasAttribute('street-segment')
    ) {
      continue;
    }
    const segData = child.getAttribute('street-segment') || {};
    const segment = {
      name: child.getAttribute('data-layer-name') || `${segData.type}`,
      type: segData.type,
      width: segData.width,
      elevation: segData.elevation,
      direction: segData.direction,
      color: segData.color,
      surface: segData.surface
    };
    if (segData.variant) segment.variant = segData.variant;
    if (segData.side) segment.side = segData.side;
    if (segData.floors) segment.floors = segData.floors;
    if (segData.slope) {
      segment.slope = true;
      segment.slopeStart = segData.slopeStart;
      segment.slopeEnd = segData.slopeEnd;
    }

    const componentNames = Object.keys(child.components);
    for (const kind of GENERATED_KINDS) {
      const slots = listGeneratorSlots(componentNames, kind);
      if (slots.length === 0) continue;
      segment.generated = segment.generated || {};
      segment.generated[kind] = slots.map((compName) => {
        const data = { ...child.components[compName].data };
        // A-Frame array-type props come back as arrays; serialize with the
        // comma-joined authoring convention used in json-blobs and presets.
        if (Array.isArray(data.modelsArray)) {
          data.modelsArray = data.modelsArray.join(', ');
        }
        return data;
      });
    }
    // parseStreetObject auto-adds a stripe between adjacent lane pairs when a
    // segment carries no `striping` key. If this segment has none (e.g. the
    // user deleted it) but auto-striping would apply, pin an explicit empty
    // list so re-importing this export doesn't grow a stripe back.
    if (
      !segment.generated?.striping &&
      getStripingFromSegments(segments[segments.length - 1], segment)
    ) {
      segment.generated = segment.generated || {};
      segment.generated.striping = [];
    }
    segments.push(segment);
  }

  const layerName = streetEl.getAttribute('data-layer-name') || '';
  const name = layerName.startsWith('Managed Street • ')
    ? layerName.slice('Managed Street • '.length)
    : layerName || 'Untitled';

  return {
    name,
    width: segments.reduce((sum, seg) => sum + (seg.width || 0), 0),
    length: msData.length,
    segments
  };
}

window.STREET.utils.getManagedStreetJSON = getManagedStreetJSON;

// Streetplan Helper function to parse O-Tags string into array
function parseOTags(tags) {
  if (!tags || tags === '-') return [];
  return tags.split('", "').map((t) => t.replace(/"/g, '').trim());
}

// Streetplan Helper function to create clone configuration or return variant
function createCloneConfig(name, tags, clonesMapping) {
  if (!name || name === '-') return null;

  const generatedClonesConfig = clonesMapping[name.toLowerCase()];
  if (!generatedClonesConfig) return null;

  // if the config is an object, check for variant
  if (typeof generatedClonesConfig === 'object') {
    // if variant is present, return special marker (not a clone config)
    if (generatedClonesConfig.variant) {
      return { _isVariant: true, variant: generatedClonesConfig.variant };
    }
    return generatedClonesConfig;
  } else {
    // if it is a string, then it is a model mixin
    return {
      mode: 'fixed', // default to fixed mode
      modelsArray: generatedClonesConfig,
      spacing: 15 // default spacing
    };
  }
}

// How long a loading street waits for its path before it is built straight.
const CURVE_PENDING_TIMEOUT_MS = 5000;
// Path points closer than this (meters) count as unmoved.
const CURVE_INPUT_TOLERANCE = 1e-4;

// Whether a curve built from `input` would come out the same from these
// street-local path points and curve options.
function isSameCurveInput(input, points, options) {
  return (
    !!input &&
    input.points.length === points.length &&
    input.options.closed === options.closed &&
    input.options.curveType === options.curveType &&
    input.options.filletRadius === options.filletRadius &&
    points.every(
      (p, i) => p.distanceTo(input.points[i]) < CURVE_INPUT_TOLERANCE
    )
  );
}

AFRAME.registerComponent('managed-street', {
  schema: {
    length: {
      type: 'number',
      default: 60
    },
    sourceType: {
      type: 'string',
      oneOf: ['streetmix-url', 'streetplan-url', 'json-blob']
    },
    sourceValue: {
      type: 'string'
    },
    showBoundaries: {
      // Boundaries (adjacent land use flanking the street: buildings,
      // waterfront, fences, ...) toggle. Imports always create the boundary
      // segments when the source has boundary data; this property controls
      // whether they are shown. Toggling is realtime, non-destructive, and
      // never moves the street: boundaries are positioned outside the
      // travelled way's edges and are not part of alignment/ground/labels
      // (see street-layout-utils.js). Set false at creation time to import a
      // travelled-way-only street (e.g. the parity harness).
      type: 'boolean',
      default: true
    },
    // Content toggles migrated from the legacy `street` component prototype.
    // Like showBoundaries they are realtime and non-destructive: content is
    // always generated, the toggles only control visibility.
    showGround: {
      // the dirt slab under the street (rendered by the street-ground sibling)
      type: 'boolean',
      default: true
    },
    showStriping: {
      // lane striping planes generated by street-generated-striping
      type: 'boolean',
      default: true
    },
    showVehicles: {
      // vehicle/cyclist clones (identified by their mixin's catalog category,
      // same approach as the legacy street component)
      type: 'boolean',
      default: true
    },
    synchronize: {
      type: 'boolean',
      default: false
    },
    // Import-telemetry source (#1874). Set to 'dialog' (etc.) by the paths we
    // want to measure; left empty for template/preset streets so those don't
    // inflate the Streetmix-import funnel. When set, loadAndParseStreetmixURL
    // fires streetmix_import_completed/_failed with this as the `source`.
    importSource: {
      type: 'string',
      default: ''
    },
    // Opt-in flag for the traffic animation feature. When true and the
    // user presses Play, street-traffic spawns animated
    // entities along each lane (drive-lane, bus-lane, bike-lane,
    // sidewalk). Off by default so existing scenes don't start
    // animating on Play after this feature lands.
    playable: {
      type: 'boolean',
      default: false
    },
    // Selector ('#id') of a path entity (a drawn shape polyline carrying —
    // or auto-fitted with — the street-path component) this street follows.
    // When set, the street's centerline bends along the path's curve: every
    // segment surface, striping/rail run, and generated clone is laid out on
    // the curve, and `length` is driven by the path's arc length. The path
    // entity owns the curve controls (algorithm, fillet radius). Empty =
    // classic straight street.
    path: {
      type: 'string',
      default: ''
    }
  },
  init: function () {
    this.managedEntities = [];
    this.pendingEntities = [];
    this.actualWidth = 0;
    // Bind the method to preserve context
    this.refreshFromSource = this.refreshFromSource.bind(this);
    this.onSegmentChanged = this.onSegmentChanged.bind(this);

    // Path following (curved streets). streetCurve is null for straight
    // streets; when a path is assigned it holds { sampler, zStart, closed,
    // rev } — the shared curve every segment / generator bends through (see
    // street-path.js). Layout changes move segments' lateral offsets, so the
    // curve consumers re-run after street-align has realigned (setTimeout(0)
    // in scheduleCurveChanged runs after all synchronous listeners).
    this.streetCurve = null;
    // True from the load of a street with a path until its curve is known
    // (or known to be missing). Segments, generators and the ground build
    // nothing meanwhile, so the street never shows straight first (#2330).
    this.curvePending = !!this.data.path;
    if (this.curvePending) {
      // Never leave the street empty if its path never finishes loading.
      this._curvePendingTimer = setTimeout(() => {
        if (this.curvePending) this.scheduleCurveChanged();
      }, CURVE_PENDING_TIMEOUT_MS);
    }
    this.pathEl = null;
    this._pathSelector = undefined;
    this.rebuildPathCurve = this.rebuildPathCurve.bind(this);
    this.requestPathRebuild = this.requestPathRebuild.bind(this);
    this.onLayoutChangedForCurve = () => {
      if (this.streetCurve) this.scheduleCurveChanged();
    };
    this.el.addEventListener('segments-changed', this.onLayoutChangedForCurve);
    this.el.addEventListener('alignment-changed', this.onLayoutChangedForCurve);

    if (!this.el.hasAttribute('street-align')) {
      this.el.setAttribute('street-align', '');
    }
    if (!this.el.hasAttribute('street-ground')) {
      this.el.setAttribute('street-ground', '');
    }
    if (!this.el.hasAttribute('street-label')) {
      this.el.setAttribute('street-label', '');
    }
    // Streets flatten geospatial terrain under their footprint by default
    // Scale is blocked at the command layer: a street's size IS its segment
    // widths and its length property, and an object3D scale would desync
    // striping spacing, clone placement, labels and exports from all of them.
    // The properties panel already hid its scale row for managed streets;
    // the marker extends that to the gizmo ('s'/'l' falls back to translate),
    // the AI chat, and every other command route (see transformGuard.js).
    this.el.setAttribute('data-transform-no-scale', '');

    // (#1476): attach the geo-flatten volume component unless the scene
    // already carries one (which preserves a saved enabled:false opt-out).
    // Inert until a google3d layer with the flattening master switch exists.
    if (!this.el.hasAttribute('geo-flatten')) {
      this.el.setAttribute('geo-flatten', 'mode: auto');
    }

    // segment-changed bubbles, so a single listener on managed-street
    // catches every descendant segment without per-segment bookkeeping.
    this.el.addEventListener('segment-changed', this.onSegmentChanged);

    // Watch DOM child mutations to notify siblings (street-align,
    // street-label, street-ground) when segments are added or removed.
    this.observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.type !== 'childList') return;
        const addedSegments = Array.from(mutation.addedNodes).filter(
          (node) => node.hasAttribute && node.hasAttribute('street-segment')
        );
        const removedSegments = Array.from(mutation.removedNodes).filter(
          (node) => node.hasAttribute && node.hasAttribute('street-segment')
        );
        if (addedSegments.length || removedSegments.length) {
          this.el.emit('segments-changed', {
            changeType: 'structure',
            added: addedSegments,
            removed: removedSegments
          });
        }
      });
    });
    this.observer.observe(this.el, { childList: true });

    // Content generated after a toggle was switched off (import completing,
    // clones regenerating after a segment edit) must still respect the
    // showVehicles/showStriping state. No-op while both toggles are on (the
    // default), so it costs nothing for typical scenes. Setting the A-Frame
    // `visible` component does not mutate the DOM tree, so re-applying from
    // the observer cannot loop.
    this.contentObserver = new MutationObserver(() => {
      if (this.data.showVehicles && this.data.showStriping) return;
      this.updateContentVisibility();
    });
    this.contentObserver.observe(this.el, { childList: true, subtree: true });
  },
  /**
   * Inserts a new street segment at the specified index
   * @param {number} index - The index at which to insert the new segment
   * @param {string} type - The segment type (e.g., 'drive-lane', 'bike-lane')
   * @param {Object} [segmentObject] - Optional configuration object for the segment
   * @returns {Element} The created segment element
   */
  insertSegment: function (index, type, segmentObject = null) {
    // Validate index
    if (index < 0 || index > this.managedEntities.length) {
      console.error('[managed-street] Invalid index for insertion:', index);
      return;
    }

    // Create new segment entity
    const segmentEl = document.createElement('a-entity');

    // Get default properties for this segment type from STREET.types
    const defaultProps = window.STREET.types[type] || {};

    // Set up basic segment properties, merging defaults with any provided custom properties
    const segmentProps = {
      type: type,
      width: segmentObject?.width || defaultProps.width || 3,
      length: this.data.length,
      elevation: segmentObject?.elevation ?? defaultProps.elevation ?? 0,
      direction:
        segmentObject?.direction || defaultProps.direction || 'outbound',
      color:
        segmentObject?.color ||
        defaultProps.color ||
        window.STREET.colors.white,
      surface: segmentObject?.surface || defaultProps.surface || 'asphalt'
    };

    // Set the segment component with properties
    segmentEl.setAttribute('street-segment', segmentProps);

    // Set the layer name for the segment
    const layerName = segmentObject?.name || `${type} • default`;
    segmentEl.setAttribute('data-layer-name', layerName);

    // If custom segment object is provided, wait for segment to load then generate its components
    if (segmentObject) {
      segmentEl.addEventListener('loaded', () => {
        // Use the generateComponentsFromSegmentObject method from street-segment component
        const streetSegmentComponent = segmentEl.components['street-segment'];
        if (streetSegmentComponent) {
          streetSegmentComponent.generateComponentsFromSegmentObject(
            segmentObject
          );
        }
      });
    }

    // Insert the segment at the specified index in the DOM
    const referenceNode = this.managedEntities[index] ?? null;
    this.el.insertBefore(segmentEl, referenceNode);

    // Wait for the segment to be fully loaded
    segmentEl.addEventListener('loaded', () => {
      // Refresh the managed entities list
      this.refreshManagedEntities();

      // Update the total width
      const totalWidth = this.managedEntities.reduce((sum, segment) => {
        return sum + (segment.getAttribute('street-segment').width || 0);
      }, 0);
      this.actualWidth = totalWidth;

      // A new lane needs separator stripes against both neighbors.
      this.updateAutoStriping(segmentEl);
    });

    return segmentEl;
  },
  onSegmentChanged: function (event) {
    const { widthChanged, typeChanged, sideChanged, directionChanged } =
      event.detail;
    // A type or direction change can invalidate the separator stripes on the
    // segment's shared edges (e.g. two drive lanes need a double yellow once
    // their directions oppose) — recompute them (#1720 auto-striping). This
    // runs after street-segment's own update, so a type change has already
    // regenerated the segment's preset content.
    if (typeChanged || directionChanged) {
      this.updateAutoStriping(event.target);
    }
    // type and side changes re-layout too: type alters travelled-way
    // membership (boundary vs not), side moves a boundary to the other edge
    if (!widthChanged && !typeChanged && !sideChanged) {
      return;
    }
    this.el.emit('segments-changed', {
      changeType: 'property',
      property: widthChanged ? 'width' : typeChanged ? 'type' : 'side',
      segment: event.target,
      oldValue: event.detail.oldWidth,
      newValue: event.detail.newWidth
    });
    this.refreshManagedEntities();
  },
  // Recompute the auto separator stripes on the two edges adjacent to a
  // segment whose type or direction changed. The separator between segments
  // i-1 and i lives on segment i (side: left); full-width treatments
  // (striping: hatched) and right-side stripes are never touched.
  updateAutoStriping: function (changedEl) {
    this.refreshManagedEntities();
    const segments = this.managedEntities.filter(
      (el) => !isBoundarySegment(el)
    );
    const index = segments.indexOf(changedEl);
    if (index === -1) {
      // The changed segment became a boundary: street-align skips it, so
      // the lanes on either side are now adjacent and share a separator.
      const position = this.managedEntities.indexOf(changedEl);
      if (position === -1) {
        return;
      }
      const previous = segments.findLast(
        (el) => this.managedEntities.indexOf(el) < position
      );
      const next = segments.find(
        (el) => this.managedEntities.indexOf(el) > position
      );
      if (previous && next) {
        this.applyAutoStripingBetween(previous, next);
      }
      return;
    }
    [index, index + 1].forEach((i) => {
      if (i <= 0 || i >= segments.length) {
        return;
      }
      this.applyAutoStripingBetween(segments[i - 1], segments[i]);
    });
  },
  applyAutoStripingBetween: function (previousEl, currentEl) {
    const variant = getStripingFromSegments(
      previousEl.getAttribute('street-segment'),
      currentEl.getAttribute('street-segment')
    );
    // The separator slot is the first left-side striping component on the
    // current segment that isn't a full-width hatched treatment.
    const separatorSlot = Object.keys(currentEl.components).find((name) => {
      if (!name.startsWith('street-generated-striping')) {
        return false;
      }
      const value = currentEl.getAttribute(name);
      return value && value.striping !== 'hatched' && value.side === 'left';
    });
    if (variant) {
      if (separatorSlot) {
        // The variant as named: a color or dashes picked for the old line
        // would override it.
        currentEl.setAttribute(separatorSlot, {
          ...STRIPING_OVERRIDES_CLEARED,
          striping: variant
        });
      } else {
        currentEl.setAttribute(
          this.findFreeStripingSlot(currentEl),
          `striping: ${variant}`
        );
      }
    } else if (separatorSlot) {
      currentEl.removeAttribute(separatorSlot);
    }
  },
  // First unused street-generated-striping slot on the entity, following the
  // import convention (first instance is __1). A bare unsuffixed instance
  // takes the place of __1 (see generator-slots.js), so it blocks __1.
  findFreeStripingSlot: function (el) {
    if (
      !el.components['street-generated-striping'] &&
      !el.components['street-generated-striping__1']
    ) {
      return 'street-generated-striping__1';
    }
    let n = 2;
    while (el.components[`street-generated-striping__${n}`]) {
      n++;
    }
    return `street-generated-striping__${n}`;
  },
  update: function (oldData) {
    const data = this.data;
    const dataDiff = AFRAME.utils.diff(oldData, data);

    if (data.synchronize) {
      this.el.setAttribute('managed-street', 'synchronize', false);
      this.refreshFromSource();
    }

    const dataDiffKeys = Object.keys(dataDiff);

    if (dataDiffKeys.includes('length')) {
      this.refreshManagedEntities();
      this.applyLength();
      // Emit segments-changed event when length changes
      this.el.emit('segments-changed', {
        changeType: 'property',
        property: 'length',
        segment: null,
        oldValue: oldData.length,
        newValue: data.length
      });
    }

    if (dataDiffKeys.includes('showBoundaries')) {
      this.updateBoundaryVisibility();
    }

    if (
      dataDiffKeys.includes('showStriping') ||
      dataDiffKeys.includes('showVehicles')
    ) {
      this.updateContentVisibility();
    }

    if (dataDiffKeys.includes('showGround')) {
      // street-ground listens for segments-changed and reads showGround
      this.el.emit('segments-changed', {
        changeType: 'property',
        property: 'showGround',
        segment: null,
        oldValue: oldData.showGround,
        newValue: data.showGround
      });
    }

    if (dataDiffKeys.includes('path')) {
      this.updatePathFollowing();
    }
  },

  // --- Path following (curved streets) ---------------------------------

  updatePathFollowing: function () {
    const selector = this.data.path;
    if (this._pathSelector === selector) return;
    this._pathSelector = selector;
    this.teardownPath();
    if (!selector) {
      this.clearStreetCurve();
      return;
    }
    this._resolveAttempts = 0;
    this.resolvePathEntity(selector);
  },

  teardownPath: function () {
    if (this.pathEl && this.onPathChanged) {
      this.pathEl.removeEventListener(
        'street-path-changed',
        this.onPathChanged
      );
    }
    this.pathEl = null;
    if (this._resolveTimer) {
      clearTimeout(this._resolveTimer);
      this._resolveTimer = null;
    }
    if (this._rebuildTimer) {
      clearTimeout(this._rebuildTimer);
      this._rebuildTimer = null;
    }
    this.el.sceneEl?.systems['street-path']?.unregisterFollower(this);
  },

  clearStreetCurve: function () {
    if (!this.streetCurve && !this.curvePending) return;

    this.streetCurve = null;
    this._curveInput = null;
    // one notification so segments/ground re-mesh straight
    this.scheduleCurveChanged();
  },

  // Saved scenes can load the street before its path shape exists (or before
  // the shape has loaded), so resolution retries briefly instead of failing.
  resolvePathEntity: function (selector) {
    if (this.data.path !== selector) return; // reassigned meanwhile
    let pathEl = null;
    try {
      pathEl = document.querySelector(selector);
    } catch (e) {
      console.warn('[managed-street] invalid path selector:', selector);
      this.clearStreetCurve();
      return;
    }
    if (!pathEl) {
      // Straighten now rather than after the retry window: a deleted path
      // must not leave the street bent from a stale curve (the saved scene
      // would reload straight). The retries still re-curve it if the shape
      // comes back (undo of the delete).
      this.clearStreetCurve();
      if (this._resolveAttempts++ < 20) {
        this._resolveTimer = setTimeout(
          () => this.resolvePathEntity(selector),
          300
        );
      } else {
        console.warn('[managed-street] path entity not found:', selector);
      }
      return;
    }
    if (!pathEl.hasLoaded) {
      pathEl.addEventListener(
        'loaded',
        () => this.resolvePathEntity(selector),
        { once: true }
      );
      return;
    }
    // the PATH owns the curve controls; fit it with them if missing
    if (!pathEl.components['street-path']) {
      pathEl.setAttribute('street-path', '');
    }
    this.pathEl = pathEl;
    this.onPathChanged = this.onPathChanged || this.requestPathRebuild;
    pathEl.addEventListener('street-path-changed', this.onPathChanged);
    // the street-path system watches both transforms and calls back into
    // requestPathRebuild when either the path or this street is moved
    this.el.sceneEl?.systems['street-path']?.registerFollower(this);
    // street-ribbon geometries resolve the curve through the street's id
    if (!this.el.id) {
      this.el.id = 'street-' + Math.random().toString(36).slice(2, 10);
    }
    this.rebuildPathCurve();
  },

  // Trailing throttle: transform drags and vertex edits can request rebuilds
  // per frame; rebuilding relays the entire street, so cap the rate.
  requestPathRebuild: function () {
    if (this._rebuildTimer) return;
    this._rebuildTimer = setTimeout(() => {
      this._rebuildTimer = null;
      this.rebuildPathCurve();
    }, 250);
  },

  rebuildPathCurve: function () {
    if (this.pathEl && !this.pathEl.isConnected) {
      // The path entity was destroyed (a layer reorder, undo/redo, or any
      // other serialize-and-recreate) — typically recreated under the same
      // id, which the selector comparison in updatePathFollowing cannot
      // see. Drop the dead reference and resolve the selector again; the
      // resolver's retry loop covers the recreated entity not existing or
      // not having loaded yet.
      this._pathSelector = undefined;
      this.updatePathFollowing();
      return;
    }
    if (!this.data.path) return;
    const sp = this.pathEl?.components?.['street-path'];
    if (!sp) {
      // the shape lost its street-path role (component removed by hand):
      // nothing can feed the curve any more, so stop following
      this.clearStreetCurve();
      return;
    }
    // An entity's position applies when it loads, and a scene load can load
    // the path before its vertices: reading them now would give a path of no
    // length. Wait for them, and for this street's own transform.
    const unloaded = [this.el, ...this.pathEl.children].find(
      (el) => el.isEntity && !el.hasLoaded
    );
    if (unloaded) {
      unloaded.addEventListener('loaded', this.rebuildPathCurve, {
        once: true
      });
      return;
    }
    const worldPts = sp.getWorldPathPoints();
    if (worldPts.length < 2) {
      this.clearStreetCurve();
      return;
    }
    // the curve lives in this street's local space, so lateral offsets from
    // street-align combine with it directly
    this.el.object3D.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.el.object3D.matrixWorld).invert();
    const localPts = worldPts.map((p) => p.applyMatrix4(inv));
    const closed = sp.isClosed() && localPts.length >= 3;
    const curveOptions = { ...sp.getCurveOptions(), closed };
    // Nothing moved (the shape announces its first derive after a load, and
    // a group moves street and path together): keep the curve, because a
    // rebuild re-creates every clone of the street.
    if (
      this.streetCurve &&
      isSameCurveInput(this._curveInput, localPts, curveOptions)
    ) {
      return;
    }
    const centerline = buildCenterlinePoints(localPts, curveOptions);
    if (centerline.length < 2) {
      this.clearStreetCurve();
      return;
    }
    const sampler = new PathSampler(centerline, closed);
    const length = Math.round(sampler.totalLength * 100) / 100;
    if (length < 1) {
      this.clearStreetCurve();
      return;
    }
    this.streetCurve = {
      sampler,
      closed: sampler.closed,
      zStart: this.computeZStart(length),
      rev: (this.streetCurve?.rev || 0) + 1
    };
    this._curveInput = { points: localPts, options: curveOptions };
    // follow the path's arc length. The length change cascades through
    // applyLength/segments-changed (which realigns and regenerates); the
    // scheduled emit below covers shape-only changes at identical length.
    if (Math.abs(this.data.length - length) > 0.01) {
      this.el.setAttribute('managed-street', 'length', length);
    }
    this.scheduleCurveChanged();
  },

  // The path this street follows, in its own frame: the control points and the
  // curve options they are drawn with. Null for a straight street.
  getCurveInput: function () {
    return this.streetCurve ? this._curveInput : null;
  },

  // straight-space z of the street's start (s = z - zStart), from the length
  // alignment: segments centered at zPosition span zPosition ± length/2
  computeZStart: function (length) {
    const align = this.el.getAttribute('street-align')?.length || 'middle';
    if (align === 'middle') return -length / 2;
    if (align === 'start') return -length;
    return 0; // 'end'
  },

  // False while the street is still to be laid out along its path.
  isCurveSettled: function () {
    return !this.curvePending && !this._curveEmitPending;
  },

  scheduleCurveChanged: function () {
    if (this._curveEmitPending) return;
    this._curveEmitPending = true;
    setTimeout(() => {
      this._curveEmitPending = false;
      this.curvePending = false;
      clearTimeout(this._curvePendingTimer);
      if (this.streetCurve) {
        this.streetCurve.zStart = this.computeZStart(this.data.length);
      }
      // Bubbles: segments and street-ground/label listen on this entity, and
      // the editor viewport listens at the scene level to refresh hover/
      // selection helpers whose tracked entity just re-meshed under the
      // cursor (a hover only re-snapshots on mouseenter, so without this a
      // bend/straighten leaves a stale highlight box).
      this.el.emit('street-curve-changed', null, true);
    }, 0);
  },
  // Apply the showStriping / showVehicles toggles to generated content.
  // Runs when a toggle changes and — via the content observer in init —
  // whenever content is (re)generated while a toggle is off, so late-generated
  // clones and striping respect it too.
  updateContentVisibility: function () {
    const data = this.data;
    this.el
      .querySelectorAll('[data-layer-name^="Cloned Striping"]')
      .forEach((stripingEl) =>
        stripingEl.setAttribute('visible', data.showStriping)
      );
    getVehicleEntities(this.el).forEach((vehicleEl) =>
      vehicleEl.setAttribute('visible', data.showVehicles)
    );
  },
  // Apply the showBoundaries toggle to existing boundary segments. Pure
  // visibility: boundaries never participate in street layout (street-align
  // positions them off the travelled way's edges whether hidden or shown), so
  // no re-layout is needed and nothing moves. Non-destructive: segments stay
  // in the DOM and keep serializing with the scene.
  updateBoundaryVisibility: function () {
    const show = this.data.showBoundaries;
    Array.from(this.el.querySelectorAll('[street-segment]'))
      .filter((segmentEl) => isBoundarySegment(segmentEl))
      .forEach((segmentEl) => {
        segmentEl.setAttribute('visible', show);
      });
  },
  refreshFromSource: function () {
    const data = this.data;
    if (data.sourceType === 'streetmix-url') {
      this.loadAndParseStreetmixURL(data.sourceValue);
    } else if (data.sourceType === 'streetplan-url') {
      this.loadAndParseStreetplanURL(data.sourceValue);
    } else if (data.sourceType === 'json-blob') {
      // if data.sourceValue is a string convert string to object for parsing but keep string for saving
      if (typeof data.sourceValue === 'string') {
        const streetObjectFromBlob = JSON.parse(data.sourceValue);
        this.parseStreetObject(streetObjectFromBlob);
      } else {
        console.log(
          '[managed-street]: ERROR parsing json-blob, sourceValue must be a string'
        );
      }
    }
  },
  applyLength: function () {
    const data = this.data;
    const segmentEls = this.managedEntities;
    const streetLength = data.length;

    segmentEls.forEach((segmentEl) => {
      segmentEl.setAttribute('street-segment', 'length', streetLength);
    });
  },
  refreshManagedEntities: function () {
    // create a list again of the managed entities
    this.managedEntities = Array.from(
      this.el.querySelectorAll('[street-segment]')
    );
    // calculate actual width
    this.actualWidth = this.managedEntities.reduce((sum, segment) => {
      return sum + (segment.getAttribute('street-segment')?.width || 0);
    }, 0);
  },
  parseStreetObject: function (streetObject) {
    // reset and delete all existing entities
    this.clearManagedEntities();

    // given an object streetObject, create child entities with 'street-segment' component
    this.el.setAttribute(
      'data-layer-name',
      'Managed Street • ' + streetObject.name
    );
    this.el.setAttribute('managed-street', 'length', streetObject.length);

    for (let i = 0; i < streetObject.segments.length; i++) {
      const segment = streetObject.segments[i];
      const previousSegment = streetObject.segments[i - 1];
      const segmentEl = document.createElement('a-entity');
      this.el.appendChild(segmentEl);

      // 'building' is the deprecated pre-rename value for boundary segments
      const segmentType =
        segment.type === 'building' ? 'boundary' : segment.type;

      // Migrate the deprecated `surface: hatched` (#1728): hatching is now a
      // full-width street-generated-striping treatment that crops to the
      // segment width instead of stretching a surface texture across it.
      // A blob that authored no striping still gets the auto separator below;
      // the hatched migration must not count as authored striping.
      const hasAuthoredStriping = Boolean(segment.generated?.striping);
      if (segment.surface === 'hatched') {
        segment.surface = 'asphalt';
        segment.generated = segment.generated || {};
        segment.generated.striping = [
          ...(segment.generated.striping || []),
          { striping: 'hatched' }
        ];
      }
      segmentEl.setAttribute('street-segment', {
        type: segmentType, // this is the base type, it won't load its defaults since we are changing more than just the type value
        width: segment.width,
        length: streetObject.length,
        // legacy json-blobs carry the deprecated integer `level` instead of
        // metric `elevation` — convert on the fly (1 level == 0.15m)
        elevation: segment.elevation ?? levelToElevation(segment.level),
        direction: segment.direction,
        color: segment.color || window.STREET.types[segmentType]?.color,
        surface: segment.surface || window.STREET.types[segmentType]?.surface, // no error handling for segmentPreset not found
        variant: segment.variant,
        side: segment.side,
        ...(segment.floors !== undefined ? { floors: segment.floors } : {}),
        ...(segment.slope
          ? {
              slope: true,
              slopeStart: segment.slopeStart,
              slopeEnd: segment.slopeEnd
            }
          : {})
      });
      segmentEl.setAttribute('data-layer-name', segment.name);
      // honor the boundaries toggle for boundary segments carried in the blob
      if (segmentType === 'boundary' && !this.data.showBoundaries) {
        segmentEl.setAttribute('visible', false);
      }
      // wait for street-segment to be loaded, then generate components from segment object
      segmentEl.addEventListener('loaded', () => {
        if (!hasAuthoredStriping) {
          const stripingVariant = this.getStripingFromSegments(
            previousSegment,
            segment
          );
          if (stripingVariant) {
            // Only add striping if variant is not null; the separator goes
            // first so a migrated hatched treatment lands in __2 (matching
            // the Streetmix divider layout).
            if (!segment.generated) {
              segment.generated = {};
            }
            segment.generated.striping = [
              { striping: stripingVariant },
              ...(segment.generated.striping || [])
            ];
          }
        }
        segmentEl.components[
          'street-segment'
        ].generateComponentsFromSegmentObject(segment);
      });
    }
  },
  loadAndParseStreetplanURL: async function (streetplanURL) {
    // Lazy store import: keeps this module (and everything the json-blob
    // import/export round trip touches) loadable without the Zustand store's
    // Firebase/PostHog dependency chain — see the round-trip component test.
    const { default: useStore } = await import('../store.js');
    const currentState = useStore.getState();

    console.log(
      '[managed-street] loader',
      'sourceType: `streetplan-url`, loading from',
      streetplanURL
    );

    try {
      // Only this loader needs the mapping tables (37 KiB).
      const {
        STREETPLAN_MATERIAL_MAPPING,
        STREETPLAN_OBJECT_TO_GENERATED_CLONES_MAPPING
      } = await import('./street-mapping-streetplan.js');
      const response = await fetch(streetplanURL);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const streetplanData = await response.json();
      if (streetplanData.status === false) {
        throw new Error(`streetplan returned status: false`);
      }
      const streetName = streetplanData.project['StreetName'];
      const theStreet = streetplanData.project[streetName];
      const AlternativesIDX = theStreet['AlternativesIDX'];
      const firstAlt = AlternativesIDX['1'];
      const boulevard = theStreet[firstAlt];
      // const boulevard = streetplanData.project['My Street']['Boulevard Alt 1'];
      const streetPlanName = streetplanData.project.ProjectName;
      const streetLength =
        parseFloat(streetplanData.project[streetName].LengthMiles) *
          5280 *
          0.3048 || 100; // Convert miles to meters
      // Convert StreetPlan format to managed-street format
      const streetObject = {
        name: streetPlanName,
        width: 0, // Will be calculated from segments
        length: streetLength,
        segments: []
      };

      // Process streetplan segments
      const segments = boulevard.segments;
      for (const segmentKey in segments) {
        const segment = segments[segmentKey];

        // Skip Buildings and Setback segments
        // if (segment.Type === 'Buildings' || segment.Type === 'Setback') {
        //   continue;
        // }

        const segmentWidth = parseFloat(segment.width) * 0.3048; // Convert feet to meters
        streetObject.width += segmentWidth;

        // Convert from streetplan segment type to managed street types
        let segmentDirection = 'inbound';
        // convert from streetplan segment types to managed street presets

        const STREETPLAN_TYPE_MAPPING = {
          Buildings: { type: 'boundary', name: 'Land Use' },
          BikesPaths: { type: 'bike-lane', name: 'Bikes' },
          Walkways: { type: 'sidewalk', name: 'Walkways' },
          Transit: { type: 'bus-lane', name: 'Transit' },
          Cars: { type: 'drive-lane', name: 'Vehicles' },
          Parking: { type: 'parking-lane', name: 'Parking' },
          Median: { type: 'parking-lane', name: 'Median' },
          Buffer: { type: 'buffer-lane', name: 'Buffer' },
          Curbside: { type: 'divider', name: 'CS' },
          Gutter: { type: 'divider', name: 'GU' },
          Furniture: { type: 'sidewalk', name: 'Furniture' },
          Setback: { type: 'setback-lane', name: 'SB' }
        };

        const typeMapping = STREETPLAN_TYPE_MAPPING[segment.Type] || {
          type: 'drive-lane',
          name: 'Vehicles'
        };
        const segmentType = typeMapping.type;
        const segmentName = typeMapping.name;

        // Determine direction based on segment data
        if (segment.side === 'left') {
          segmentDirection = 'inbound';
        } else if (segment.side === 'right') {
          segmentDirection = 'outbound';
        }

        // Map the material using the STREETPLAN_MATERIAL_MAPPING, fallback to 'asphalt' if not found
        const material = segment.Material?.toLowerCase() || '';
        const mappedSurface =
          STREETPLAN_MATERIAL_MAPPING[material]?.surface || 'asphalt';
        const mappedColor = STREETPLAN_MATERIAL_MAPPING[material]?.color;

        // Map the O-Tags to clone configurations
        const generated = {};
        const clones = [];
        let segmentVariant = null;

        // Process O1, O2, O3 configurations
        ['O1', 'O2', 'O3'].forEach((prefix) => {
          const name = segment[`${prefix}-Name`];
          const tags = parseOTags(segment[`${prefix}-Tags`]);
          const cloneConfig = createCloneConfig(
            name,
            tags,
            STREETPLAN_OBJECT_TO_GENERATED_CLONES_MAPPING
          );
          if (cloneConfig) {
            // Check if this is a variant (strict variant-only mode)
            if (cloneConfig._isVariant) {
              // Use the first variant found, ignore others
              if (!segmentVariant) {
                segmentVariant = cloneConfig.variant;
              }
            } else {
              // Traditional clone config
              clones.push(cloneConfig);
            }
          }
        });
        if (clones.length > 0) {
          generated.clones = clones;
        }

        const segmentData = {
          type: segmentType,
          width: segmentWidth,
          name: segmentName,
          elevation: parseFloat(segment.MaterialH) === 0.5 ? 0.15 : 0,
          direction: segmentDirection,
          color: mappedColor || window.STREET.types[segmentType]?.color,
          surface: mappedSurface,
          generated: clones.length > 0 ? generated : undefined
        };

        // Add variant if found (takes precedence over generated clones)
        if (segmentVariant) {
          segmentData.variant = segmentVariant;
        }

        // Only add side property if it exists in StreetPlan data
        if (segment.side) {
          segmentData.side = segment.side; // 'left' or 'right'
        }

        streetObject.segments.push(segmentData);
      }

      // Parse the street object
      await this.parseStreetObject(streetObject);

      // Change Title
      if (!currentState.sceneTitle) {
        currentState.setSceneTitle('StreetPlan Import: ' + streetPlanName);
      }
      // Success Message
      STREET.notify.successMessage('Loaded from StreetPlan: ' + streetPlanName);
    } catch (error) {
      console.error('[managed-street] loader', 'Loading Error:', error);
      STREET.notify.warningMessage(
        'Error loading StreetPlan data: ' + error.message
      );
    }
  },

  getStripingFromSegments: function (previousSegment, currentSegment) {
    // moved to module scope so the export helper can reuse it
    return getStripingFromSegments(previousSegment, currentSegment);
  },
  // The import always creates the boundary segments (when the source has
  // boundary data); the component's `showBoundaries` property controls whether
  // they are shown. That keeps the toggle non-destructive and realtime: once
  // imported, boundaries are ordinary street-segment children (saved/loaded
  // via json-blob, editable and deletable like any segment) that can be
  // re-shown at any time. The optional `showBoundaries` argument is kept for
  // callers that drive the conversion directly (e.g. the import-parity
  // harness) — when passed, it is written back to the component property so
  // state stays consistent.
  loadAndParseStreetmixURL: async function (streetmixURL, showBoundaries) {
    // Lazy store import (see loadAndParseStreetplanURL).
    const { default: useStore } = await import('../store.js');
    await loadStreetmixParserDeps();
    const currentState = useStore.getState();
    if (
      showBoundaries !== undefined &&
      showBoundaries !== this.data.showBoundaries
    ) {
      this.el.setAttribute('managed-street', 'showBoundaries', showBoundaries);
    }
    const data = this.data;
    // Normally rewrite a Streetmix (or coastmix) user URL to its API endpoint. If the
    // sourceValue is some other URL (e.g. a locally served Streetmix-shaped
    // fixture under /test/parity/fixtures), fetch it directly — it is already
    // in the API response shape this loader expects.
    const streetmixAPIURL = streetmixUtils.isStreetmixURL(streetmixURL)
      ? streetmixUtils.streetmixUserToAPI(streetmixURL)
      : streetmixURL;
    console.log(
      '[managed-street] loader',
      'sourceType: `streetmix-url`, setting `streetmixAPIURL` to',
      streetmixAPIURL
    );

    try {
      console.log('[managed-street] loader', 'GET ' + streetmixAPIURL);
      const response = await fetch(streetmixAPIURL);

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const streetmixResponseObject = await response.json();
      this.refreshManagedEntities();
      this.clearManagedEntities();

      // convert units of measurement if necessary
      const streetData = streetmixUtils.convertStreetValues(
        streetmixResponseObject.data.street
      );
      const streetmixSegments = streetData.segments;

      const streetmixName = streetmixResponseObject.name;

      this.el.setAttribute('data-layer-name', 'Street • ' + streetmixName);

      // Import the Streetmix location (if the street has one) so the scene
      // carries a geospatial origin we can attribute. We set coordinates with
      // maps: 'none' so nothing auto-activates; running the elevation service
      // stays a deliberate, token-charged action via "Add Geo Layer" in the
      // Geospatial panel (which flips maps back on). Guarded so a saved scene
      // re-fetching its Streetmix source never clobbers a location it already
      // has.
      const streetmixLatLng = streetData.location?.latlng;
      const geoLayer = document.getElementById('reference-layers');
      if (streetmixLatLng && geoLayer) {
        const existingGeo = geoLayer.getAttribute('street-geo');
        const alreadyLocated =
          existingGeo &&
          (existingGeo.latitude !== 0 || existingGeo.longitude !== 0);
        if (!alreadyLocated) {
          geoLayer.setAttribute('street-geo', {
            latitude: streetmixLatLng.lat,
            longitude: streetmixLatLng.lng,
            locationString: streetData.location.label || '',
            maps: 'none',
            source: GEO_SOURCES.STREETMIX
          });
        }
      }
      // const streetWidth = streetmixSegments.reduce(
      //   (streetWidth, segmentData) => streetWidth + segmentData.width,
      //   0
      // );

      const segmentEls = parseStreetmixSegments(streetmixSegments, data.length);

      // Boundaries (Streetmix boundary edges). getBoundaryFromStreetData reads
      // the canonical schemaVersion 34+ `boundary` object first and falls back
      // to the deprecated flat leftBuildingVariant/rightBuildingVariant fields.
      // Always created; the showBoundaries property only controls visibility.
      // street-align positions boundaries off the travelled way's edges by
      // their `side`, so their DOM position is cosmetic — kept at the ends for
      // a tidy scene graph.
      const leftBoundaryEl = createStreetmixBoundaryElement(
        streetmixUtils.getBoundaryFromStreetData(streetData, 'left'),
        'left',
        data.length
      );
      const rightBoundaryEl = createStreetmixBoundaryElement(
        streetmixUtils.getBoundaryFromStreetData(streetData, 'right'),
        'right',
        data.length
      );
      [leftBoundaryEl, rightBoundaryEl].forEach((boundaryEl) => {
        if (boundaryEl && !this.data.showBoundaries) {
          boundaryEl.setAttribute('visible', false);
        }
      });
      const allEls = [
        ...(leftBoundaryEl ? [leftBoundaryEl] : []),
        ...segmentEls,
        ...(rightBoundaryEl ? [rightBoundaryEl] : [])
      ];
      this.el.append(...allEls);

      this.pendingEntities = allEls;
      // for each pending entity Listen for loaded event
      for (const entity of this.pendingEntities) {
        entity.addEventListener(
          'loaded',
          () => {
            this.onEntityLoaded(entity);
          },
          { once: true }
        );
      }

      // Set up a promise that resolves when all entities are loaded
      this.allLoadedPromise = new Promise((resolve) => {
        this.resolveAllLoaded = resolve;
      });

      // When all entities are loaded, do something with them
      this.allLoadedPromise.then(() => {
        this.refreshManagedEntities();
        AFRAME.INSPECTOR.selectEntity(this.el);
        // Change Title
        if (!currentState.sceneTitle) {
          currentState.setSceneTitle(streetmixName);
        }
        // Success Message
        STREET.notify.successMessage('Loaded from Streetmix: ' + streetmixName);
        // Bubbles to the scene so whole-scene import flows (New Scene →
        // Import from Streetmix, Streetmix URL hash) can save once the
        // street exists, not on a timer racing the fetch.
        this.el.emit('managed-street-streetmix-loaded', { streetmixName });
        // Streetmix-import telemetry (#1874). loadAndParseStreetmixURL only
        // runs on a genuine import (synchronize=true), not on saved-scene
        // reloads, so this fires once per real import — not on every load.
        captureStreetmixImport(
          'streetmix_import_completed',
          data.importSource,
          streetmixURL
        );
      });
    } catch (error) {
      console.error('[managed-street] loader', 'Loading Error:', error);
      STREET.notify.warningMessage(
        'Error loading Streetmix data: ' + error.message
      );
      captureStreetmixImport(
        'streetmix_import_failed',
        data.importSource,
        streetmixURL,
        { error: error.message }
      );
    }
  },
  onEntityLoaded: function (entity) {
    // Remove from pending set
    const index = this.pendingEntities.indexOf(entity);
    if (index > -1) {
      this.pendingEntities.splice(index, 1);
    }
    this.managedEntities.push(entity);
    // If no more pending entities, resolve the promise
    if (this.pendingEntities.length === 0) {
      this.resolveAllLoaded();
    }
  },
  clearManagedEntities: function () {
    this.managedEntities.forEach((segment) => {
      if (segment.parentNode) segment.remove();
    });
    this.managedEntities.length = 0;
  },
  remove: function () {
    if (this.observer) {
      this.observer.disconnect();
    }
    if (this.contentObserver) {
      this.contentObserver.disconnect();
    }
    this.el.removeEventListener('segment-changed', this.onSegmentChanged);
    this.el.removeEventListener(
      'segments-changed',
      this.onLayoutChangedForCurve
    );
    this.el.removeEventListener(
      'alignment-changed',
      this.onLayoutChangedForCurve
    );
    this.teardownPath();
    clearTimeout(this._curvePendingTimer);
    this.clearManagedEntities();
  }
});

// Helper functions for Streetmix to A-Frame conversion

function getSeparatorMixinId(previousSegment, currentSegment) {
  if (previousSegment === undefined || currentSegment === undefined) {
    return null;
  }
  // Helper function to check if a segment type is "lane-ish"
  function isLaneIsh(typeString) {
    return (
      typeString.slice(typeString.length - 4) === 'lane' ||
      typeString === 'light-rail' ||
      typeString === 'streetcar' ||
      typeString === 'flex-zone'
    );
  }

  // If either segment is not lane-ish and not a divider, return null
  if (
    (!isLaneIsh(previousSegment.type) && previousSegment.type !== 'divider') ||
    (!isLaneIsh(currentSegment.type) && currentSegment.type !== 'divider')
  ) {
    return null;
  }

  // Default to solid line
  let variantString = 'solid-stripe';

  // Handle divider cases: a divider gets an edge stripe against a lane, but two
  // adjacent dividers (e.g. a multi-segment grass median) get no stripe between
  // them.
  if (previousSegment.type === 'divider' && currentSegment.type === 'divider') {
    return null;
  }
  if (previousSegment.type === 'divider' || currentSegment.type === 'divider') {
    return variantString;
  }

  // Get directions from variant strings
  const prevDirection = previousSegment.variantString.split('|')[0];
  const currDirection = currentSegment.variantString.split('|')[0];

  // Check for opposite directions
  if (prevDirection !== currDirection) {
    variantString = 'solid-doubleyellow';

    // Special case for bike lanes
    if (
      currentSegment.type === 'bike-lane' &&
      previousSegment.type === 'bike-lane'
    ) {
      variantString = 'short-dashed-stripe-yellow';
    }

    // Special case for flex zones
    if (
      currentSegment.type === 'flex-zone' ||
      previousSegment.type === 'flex-zone'
    ) {
      variantString = 'solid-stripe';
    }
  } else {
    // Same direction cases
    if (currentSegment.type === previousSegment.type) {
      variantString = 'dashed-stripe';
    }

    // Drive lane and turn lane combination
    if (
      (currentSegment.type === 'drive-lane' &&
        previousSegment.type === 'turn-lane') ||
      (previousSegment.type === 'drive-lane' &&
        currentSegment.type === 'turn-lane')
    ) {
      variantString = 'dashed-stripe';
    }
  }

  // Special cases for shared turn lanes
  const prevVariant = previousSegment.variantString.split('|')[1];
  const currVariant = currentSegment.variantString.split('|')[1];

  if (currentSegment.type === 'turn-lane' && currVariant === 'shared') {
    variantString = 'solid-dashed-yellow';
  } else if (previousSegment.type === 'turn-lane' && prevVariant === 'shared') {
    variantString = 'solid-dashed-yellow';
  }

  // Special case for parking lanes
  if (
    currentSegment.type === 'parking-lane' ||
    previousSegment.type === 'parking-lane'
  ) {
    variantString = 'solid-stripe';
  }

  return variantString;
}

function getRandomIntInclusive(min, max) {
  min = Math.ceil(min);
  max = Math.floor(max);
  return Math.floor(Math.random() * (max - min + 1) + min);
}

function getSegmentColor(variant) {
  if (variant === 'red' || variant === 'colored') {
    return window.STREET.colors.red;
  }
  if (variant === 'blue') {
    return window.STREET.colors.blue;
  }
  if (variant === 'green' || variant === 'grass') {
    return window.STREET.colors.green;
  }
  return window.STREET.colors.white;
}

// show warning message if segment or variantString are not supported
function supportCheck(segmentType, segmentVariantString) {
  if (segmentType === 'separator') return;
  // variants supported in 3DStreet
  const supportedVariants = segmentVariants[segmentType];
  if (!supportedVariants) {
    STREET.notify.warningMessage(
      `The '${segmentType}' segment type is not yet supported in 3DStreet`
    );
    console.log(
      `The '${segmentType}' segment type is not yet supported in 3DStreet`
    );
  } else if (!supportedVariants.includes(segmentVariantString)) {
    STREET.notify.warningMessage(
      `The '${segmentVariantString}' variant of segment '${segmentType}' is not yet supported in 3DStreet`
    );
    console.log(
      `The '${segmentVariantString}' variant of segment '${segmentType}' is not yet supported in 3DStreet`
    );
  }
}

// Maps a Streetmix boundary variant to a managed `boundary` street-segment.
// `variant` is the street-segment boundary variant (see TYPES.boundary.variants
// in street-segment.js); `width` is the cross-street footprint depth in meters
// (Streetmix does not provide a boundary width). Variants render via the
// boundary type's generated clones (mode: fit, facing derived from side).
const STREETMIX_BOUNDARY_VARIANT_MAP = {
  narrow: { variant: 'brownstone', width: 12 },
  wide: { variant: 'brownstone', width: 12 },
  residential: { variant: 'suburban', width: 18 },
  arcade: { variant: 'arcade', width: 12 },
  waterfront: { variant: 'water', width: 10 },
  grass: { variant: 'grass', width: 4 },
  fence: { variant: 'grass', width: 4 },
  'parking-lot': { variant: 'parking', width: 8 },
  // No dedicated managed variant yet; seawall is the closest existing model.
  'compound-wall': { variant: 'water', width: 6 }
};

// Build a `boundary` street-segment element for a Streetmix boundary
// ({ variant, floors, elevation } from getBoundaryFromStreetData). Returns null
// when the street has no boundary on that side or the variant is unsupported
// (caller skips it). street-align positions it off the travelled way's edge by
// its `side` property.
function createStreetmixBoundaryElement(boundary, side, length) {
  const streetmixVariant = boundary?.variant;
  const mapping = STREETMIX_BOUNDARY_VARIANT_MAP[streetmixVariant];
  if (!mapping) {
    if (streetmixVariant && streetmixVariant !== 'none') {
      console.warn(
        '[managed-street] loader',
        `Streetmix boundary variant '${streetmixVariant}' is not yet supported`
      );
    }
    return null;
  }

  const boundaryType = window.STREET.types.boundary;
  const variantConfig = boundaryType.variants[mapping.variant] || {};
  const segmentObject = {
    type: 'boundary',
    width: mapping.width,
    length: length,
    // boundary elevation is meters (same unit as segment elevation); older
    // payloads have no boundary elevation, so fall back to the type preset
    elevation:
      typeof boundary.elevation === 'number'
        ? boundary.elevation
        : boundaryType.elevation,
    direction: 'outbound',
    surface: variantConfig.surface || boundaryType.surface,
    variant: mapping.variant,
    side: side,
    // generateComponentsFromSegmentObject resolves the model list by looking up
    // `variants[variant].modelsArray`, so both must be passed through.
    generated: boundaryType.generated,
    variants: boundaryType.variants
  };

  const segmentEl = document.createElement('a-entity');
  segmentEl.setAttribute('street-segment', {
    type: segmentObject.type,
    width: segmentObject.width,
    length: segmentObject.length,
    elevation: segmentObject.elevation,
    direction: segmentObject.direction,
    color: boundaryType.color || window.STREET.colors.white,
    surface: segmentObject.surface,
    variant: segmentObject.variant,
    side: segmentObject.side,
    // floors is persisted as metadata so the imported building height survives
    // save/load; it does not drive the generated model height yet
    ...(typeof boundary.floors === 'number' ? { floors: boundary.floors } : {})
  });
  segmentEl.setAttribute(
    'data-layer-name',
    `Boundary • ${streetmixVariant} (${side})`
  );
  // Generate the building clones once the street-segment component is ready
  // (mirrors parseStreetObject's streetplan path).
  segmentEl.addEventListener('loaded', () => {
    segmentEl.components['street-segment']?.generateComponentsFromSegmentObject(
      segmentObject
    );
  });
  return segmentEl;
}

// OLD: takes a street's `segments` (array) from streetmix and a `streetElementId` (string) and places objects to make up a street with all segments
// NEW: takes a `segments` (array) from streetmix and return an element and its children which represent the 3D street scene
function parseStreetmixSegments(segments, length) {
  // create and center offset to center the street around global x position of 0
  const segmentEls = [];

  let cumulativeWidthInMeters = 0;
  for (let i = 0; i < segments.length; i++) {
    let segmentColor = null;
    const segmentParentEl = document.createElement('a-entity');
    segmentParentEl.classList.add('segment-parent-' + i);

    const segmentWidthInMeters = segments[i].width;
    // console.log('Type: ' + segments[i].type + '; Width: ' + segmentWidthInFeet + 'ft / ' + segmentWidthInMeters + 'm');

    cumulativeWidthInMeters = cumulativeWidthInMeters + segmentWidthInMeters;
    const segmentPositionX =
      cumulativeWidthInMeters - 0.5 * segmentWidthInMeters;

    // get variantString
    const variantList = segments[i].variantString
      ? segments[i].variantString.split('|')
      : '';

    // show warning message if segment or variantString are not supported
    supportCheck(segments[i].type, segments[i].variantString);

    // elevation property from streetmix segment, in meters
    // (convertStreetValues normalizes older integer-level payloads to meters)
    const elevation = segments[i].elevation;

    // slope between two elevations across the segment width (coastmix v34);
    // null for flat segments
    const slope = streetmixUtils.getSegmentSlope(segments[i]);

    // Sidewalks are directionless: their pedestrians walk in the segment
    // direction, and `none` mixes the crowd (the sidewalk preset default).
    const direction =
      segments[i].type === 'sidewalk'
        ? 'none'
        : variantList[0] === 'inbound' || variantList[1] === 'inbound'
          ? 'inbound'
          : 'outbound';

    // the A-Frame mixin ID is often identical to the corresponding streetmix segment "type" by design, let's start with that
    let segmentPreset = segments[i].type;

    // look at segment type and variant(s) to determine specific cases
    if (segments[i].type === 'drive-lane' && variantList[1] === 'sharrow') {
      segmentParentEl.setAttribute(
        'street-generated-stencil',
        `modelsArray: sharrow; cycleOffset: 0.2; spacing: 15; direction: ${direction}`
      );
    } else if (
      segments[i].type === 'bike-lane' ||
      segments[i].type === 'scooter'
    ) {
      segmentPreset = 'bike-lane'; // use bike lane road material
      // get the mixin id for a bike lane
      segmentColor = getSegmentColor(variantList[1]);
      segmentParentEl.setAttribute(
        'street-generated-stencil',
        `modelsArray: bike-arrow; cycleOffset: 0.3; spacing: 20; direction: ${direction};`
      );
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `mode: random;
        modelsArray: cyclist-cargo, cyclist1, cyclist2, cyclist3, cyclist-dutch, cyclist-kid${segments[i].type === 'scooter' ? ', ElectricScooter_1' : ''};
        spacing: 2.03;
        direction: ${direction};
        count: ${getRandomIntInclusive(2, 5)};`
      );
    } else if (
      segments[i].type === 'light-rail' ||
      segments[i].type === 'streetcar'
    ) {
      segmentPreset = 'rail';
      // get the color for a bus lane
      segmentColor = getSegmentColor(variantList[1]);
      // get the mixin id for the vehicle (is it a trolley or a tram?)
      const objectMixinId =
        segments[i].type === 'streetcar' ? 'trolley' : 'tram';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `mode: random; modelsArray: ${objectMixinId}; spacing: 20; direction: ${direction}; count: 1;`
      );
      segmentParentEl.setAttribute(
        'street-generated-rail',
        `gauge: ${segments[i].type === 'streetcar' ? 1067 : 1435};`
      );
    } else if (segments[i].type === 'turn-lane') {
      segmentPreset = 'drive-lane'; // use normal drive lane road material
      if (variantList[1] !== 'shared') {
        segmentParentEl.setAttribute(
          'street-generated-clones',
          `mode: random;
           modelsArray: sedan-rig, box-truck-rig, self-driving-waymo-car, suv-rig, motorbike;
            spacing: 7.3;
            direction: ${direction};
            count: ${getRandomIntInclusive(2, 4)};`
        );
      }
      let markerMixinId = variantList[1]; // set the mixin of the road markings to match the current variant name
      // Fix streetmix inbound turn lane orientation (change left to right) per: https://github.com/streetmix/streetmix/issues/683
      if (variantList[0] === 'inbound') {
        markerMixinId = markerMixinId.replace(/left|right/g, function (m) {
          return m === 'left' ? 'right' : 'left';
        });
      }
      if (variantList[1] === 'shared') {
        markerMixinId = 'left';
      }
      if (variantList[1] === 'left-right-straight') {
        markerMixinId = 'all';
      }
      segmentParentEl.setAttribute(
        'street-generated-stencil',
        `modelsArray: ${markerMixinId}; cycleOffset: 0.4; spacing: 20; direction: ${direction};`
      );
      if (variantList[1] === 'shared') {
        segmentParentEl.setAttribute(
          'street-generated-stencil__2',
          `modelsArray: ${markerMixinId}; cycleOffset: 0.6; spacing: 20; direction: ${direction}; facing: 180;`
        );
      }
    } else if (segments[i].type === 'divider' && variantList[0] === 'bollard') {
      segmentPreset = 'divider';
      // make some bollards
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: bollard; spacing: 4`
      );
    } else if (segments[i].type === 'divider' && variantList[0] === 'flowers') {
      segmentPreset = 'grass';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: dividers-flowers; spacing: 2.25`
      );
    } else if (
      segments[i].type === 'divider' &&
      variantList[0] === 'planting-strip'
    ) {
      segmentPreset = 'grass';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: dividers-planting-strip; spacing: 2.25`
      );
    } else if (
      segments[i].type === 'divider' &&
      variantList[0] === 'planter-box'
    ) {
      segmentPreset = 'grass';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: dividers-planter-box; spacing: 2.45`
      );
    } else if (
      segments[i].type === 'divider' &&
      variantList[0] === 'palm-tree'
    ) {
      segmentPreset = 'grass';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: palm-tree`
      );
    } else if (
      segments[i].type === 'divider' &&
      variantList[0] === 'big-tree'
    ) {
      segmentPreset = 'grass';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: tree3`
      );
    } else if (segments[i].type === 'divider' && variantList[0] === 'bush') {
      segmentPreset = 'grass';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: dividers-bush; spacing: 2.25`
      );
    } else if (segments[i].type === 'divider' && variantList[0] === 'dome') {
      segmentPreset = 'divider';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: dividers-dome; spacing: 2.25`
      );
    } else if (segments[i].type === 'divider') {
      segmentPreset = 'divider';
    } else if (
      segments[i].type === 'temporary' &&
      variantList[0] === 'barricade'
    ) {
      segmentPreset = 'drive-lane';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: temporary-barricade; spacing: 2.25`
      );
    } else if (
      segments[i].type === 'temporary' &&
      variantList[0] === 'traffic-cone'
    ) {
      segmentPreset = 'drive-lane';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: temporary-traffic-cone; spacing: 2.25`
      );
    } else if (
      segments[i].type === 'temporary' &&
      variantList[0] === 'jersey-barrier-plastic'
    ) {
      segmentPreset = 'drive-lane';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: temporary-jersey-barrier-plastic; spacing: 2.25`
      );
    } else if (
      segments[i].type === 'temporary' &&
      variantList[0] === 'jersey-barrier-concrete'
    ) {
      segmentPreset = 'drive-lane';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: temporary-jersey-barrier-concrete; spacing: 2.93`
      );
    } else if (
      segments[i].type === 'bus-lane' ||
      segments[i].type === 'brt-lane'
    ) {
      segmentPreset = 'bus-lane';
      // get the color for a bus lane
      segmentColor = getSegmentColor(variantList[1]);
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `mode: random; modelsArray: bus; spacing: 15; direction: ${direction}; count: 1;`
      );
      segmentParentEl.setAttribute(
        'street-generated-stencil',
        `modelsArray: word-only, word-taxi, word-bus; spacing: 40; padding: 10; direction: ${direction}`
      );
    } else if (segments[i].type === 'drive-lane') {
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `mode: random;
          modelsArray: sedan-rig, box-truck-rig, self-driving-waymo-car, suv-rig, motorbike;
          spacing: 7.3;
          direction: ${direction};
          count: ${getRandomIntInclusive(2, 4)};`
      );
    } else if (segments[i].type === 'food-truck') {
      segmentPreset = 'drive-lane';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `mode: random; modelsArray: food-trailer-rig; spacing: 7; direction: ${direction}; count: 2;`
      );
    } else if (segments[i].type === 'flex-zone') {
      segmentPreset = 'parking-lane';
      const objectMixinId =
        variantList[0] === 'taxi' ? 'sedan-taxi-rig' : 'sedan-rig';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `mode: random; modelsArray: ${objectMixinId}; spacing: 6; direction: ${direction}; count: 4;`
      );
      segmentParentEl.setAttribute(
        'street-generated-stencil',
        `modelsArray: word-loading-small, word-only-small; spacing: 40; padding: 10; direction: ${direction}`
      );
    } else if (segments[i].type === 'sidewalk' && variantList[0] !== 'empty') {
      segmentParentEl.setAttribute(
        'street-generated-pedestrians',
        `density: ${variantList[0]};`
      );
    } else if (segments[i].type === 'sidewalk-wayfinding') {
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `mode: single; modelsArray: wayfinding;`
      );
    } else if (segments[i].type === 'sidewalk-bench') {
      const rotationCloneY = variantList[0] === 'right' ? -90 : 90;
      if (variantList[0] === 'center') {
        segmentParentEl.setAttribute(
          'street-generated-clones',
          `modelsArray: bench_orientation_center; facing: ${rotationCloneY}; spacing: 30; cycleOffset: 0.1;`
        );
      } else {
        // `right` or `left` bench
        segmentParentEl.setAttribute(
          'street-generated-clones',
          `modelsArray: bench; facing: ${rotationCloneY}; spacing: 30; cycleOffset: 0.1;`
        );
      }
    } else if (segments[i].type === 'sidewalk-bike-rack') {
      const rotationCloneY = variantList[1] === 'sidewalk-parallel' ? 90 : 0;
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: bikerack; facing: ${rotationCloneY}; spacing: 25; cycleOffset: 0.2;`
      );
    } else if (segments[i].type === 'magic-carpet') {
      segmentPreset = 'drive-lane';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `mode: single; modelsArray: magic-carpet;
        positionY: 1.2;`
      );
      segmentParentEl.setAttribute(
        'street-generated-clones__2',
        `mode: single; modelsArray: Character_1_M;
        positionY: 1.2;`
      );
    } else if (segments[i].type === 'outdoor-dining') {
      segmentPreset = variantList[1] === 'road' ? 'drive-lane' : 'sidewalk';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `mode: random; modelsArray: outdoor_dining; spacing: 3; count: 5;`
      );
    } else if (segments[i].type === 'parklet') {
      segmentPreset = 'drive-lane';
      const rotationCloneY = variantList[0] === 'left' ? 90 : 270;
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `mode: random; modelsArray: parklet; spacing: 5.5; count: 3; facing: ${rotationCloneY}; positionY: 0.02;`
      );
    } else if (segments[i].type === 'bikeshare') {
      const rotationCloneY = variantList[0] === 'left' ? 90 : 270;
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `mode: single; modelsArray: bikeshare; facing: ${rotationCloneY}; justify: middle;`
      );
    } else if (segments[i].type === 'utilities') {
      const rotationCloneY = variantList[0] === 'right' ? 180 : 0;
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: utility_pole; spacing: 22; cycleOffset: 0.25; facing: ${rotationCloneY}`
      );
    } else if (segments[i].type === 'sidewalk-tree') {
      const objectMixinId =
        variantList[0] === 'palm-tree' ? 'palm-tree' : 'tree3';
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: ${objectMixinId}; spacing: 12; randomFacing: true;`
      );
    } else if (
      segments[i].type === 'sidewalk-lamp' &&
      (variantList[1] === 'modern' || variantList[1] === 'pride')
    ) {
      if (variantList[0] === 'both') {
        segmentParentEl.setAttribute(
          'street-generated-clones',
          `modelsArray: lamp-modern-double; spacing: 20; cycleOffset: 0.4;`
        );
      } else {
        const rotationCloneY = variantList[0] === 'right' ? 0 : 180;
        segmentParentEl.setAttribute(
          'street-generated-clones',
          `modelsArray: lamp-modern; facing: ${rotationCloneY}; spacing: 20; cycleOffset: 0.4;`
        );
      }
      // Add the pride flags to the lamp posts
      if (
        variantList[1] === 'pride' &&
        (variantList[0] === 'right' || variantList[0] === 'both')
      ) {
        segmentParentEl.setAttribute(
          'street-generated-clones__2',
          `modelsArray: pride-flag; cycleOffset: 0.4; positionX: 0.409; positionY: 5;`
        );
      }
      if (
        variantList[1] === 'pride' &&
        (variantList[0] === 'left' || variantList[0] === 'both')
      ) {
        segmentParentEl.setAttribute(
          'street-generated-clones__2',
          `modelsArray: pride-flag; facing: 180; cycleOffset: 0.4; positionX: -0.409; positionY: 5;`
        );
      }
    } else if (
      segments[i].type === 'sidewalk-lamp' &&
      variantList[1] === 'traditional'
    ) {
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `modelsArray: lamp-traditional; spacing: 15;`
      );
    } else if (segments[i].type === 'transit-shelter') {
      const rotationBusStopY = variantList[0] === 'left' ? 90 : 270;
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `mode: single; modelsArray: bus-stop; facing: ${rotationBusStopY};`
      );
    } else if (segments[i].type === 'brt-station') {
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `mode: single; modelsArray: brt-station;`
      );
    } else if (segments[i].type === 'parking-lane') {
      segmentPreset = 'parking-lane';
      let parkingMixin = 'stencils parking-t';
      let carStep = 6;

      const rotationVars = {
        // markings rotation
        outbound: 90,
        inbound: 90,
        sideways: 0,
        'angled-front-left': 30,
        'angled-front-right': -30,
        'angled-rear-left': -30,
        'angled-rear-right': 30
      };
      // Defensive defaults: malformed parking-lane data can have an empty
      // variantString. Without these, the lookups below yield undefined/NaN and
      // `parkingDirection.includes('angled')` throws, aborting the whole street
      // load. 'outbound'/'left' mirror the legacy importer's parallel fallback.
      const parkingDirection = variantList[0] || 'outbound';
      const parkingSide = variantList[1] || 'left';
      const isParallel =
        parkingDirection === 'inbound' || parkingDirection === 'outbound';
      const isSidewaysOrAngled =
        parkingDirection === 'sideways' || parkingDirection.includes('angled');

      let markingsRotZ = rotationVars[parkingDirection];
      let markingLength;

      // Parked-car Y rotation, mirroring the legacy importer
      // (createDriveLaneElement). Parallel parking faces the segment's travel
      // direction (like a drive lane) so it stays correct if the user flips the
      // segment direction. Sideways/angled parking has a fixed orientation that
      // does not follow travel direction, so it sets an absolute facing with
      // direction: none.
      const angledCarFacing = {
        'angled-front-left': -60,
        'angled-front-right': 60,
        'angled-rear-left': -120,
        'angled-rear-right': 120
      };
      let carFacing;
      let carDirection;
      if (isParallel) {
        carFacing = 0;
        carDirection = direction; // parallel: follow travel direction
      } else if (parkingDirection === 'sideways') {
        carFacing = parkingSide === 'right' ? 90 : -90;
        carDirection = 'none';
      } else {
        carFacing = angledCarFacing[parkingDirection];
        carDirection = 'none';
      }

      // calculate position X and rotation Z for T-markings
      let markingPosX = segmentWidthInMeters / 2;
      if (markingsRotZ === 90 && parkingSide === 'right') {
        markingsRotZ = -90;
        markingPosX = -markingPosX + 0.75;
      } else {
        markingPosX = markingPosX - 0.75;
      }

      if (isSidewaysOrAngled) {
        carStep = 3;
        markingLength = segmentWidthInMeters;
        markingPosX = 0;
        parkingMixin = 'solid-stripe';
        if (parkingSide === 'right') {
          // mirror the stencil markings on the right side (car facing is
          // handled separately via carFacing)
          markingsRotZ = markingsRotZ + 180;
        }
      }

      // Stencil rotation/direction, set exactly once per parking style.
      // Parallel parking-T orientation depends only on which side the lane is on,
      // not on travel direction: the asymmetric glyph is a long bar (parallel to
      // travel) with one stem that must point toward the curb. So parallel uses
      // an absolute, side-only facing and opts out of direction-based rotation;
      // otherwise both sides land at the same rotationY and the stem points the
      // wrong way on one side. Sideways/angled derive facing from the (possibly
      // mirrored) markings rotation with an absolute facing (direction: none).
      let stencilFacing;
      let stencilDirection;
      if (isParallel) {
        // left lane: curb is -X, stem -X -> facing 180; right lane: curb +X -> 0
        stencilFacing = parkingSide === 'right' ? 0 : 180;
        stencilDirection = 'none';
      } else {
        // Sideways/angled stripes use an absolute facing, exactly like the
        // parked cars (carDirection: 'none'). Routing them through
        // direction-based rotation instead makes street-generated-stencil
        // negate the angle for outbound segments (rotationY = 0 - facing),
        // which flips the stripe to the opposite angle from the car it borders.
        stencilFacing = markingsRotZ + 90;
        stencilDirection = 'none';
      }
      segmentParentEl.setAttribute(
        'street-generated-clones',
        `mode: random;
         modelsArray: sedan-rig, self-driving-waymo-car, suv-rig;
          spacing: ${carStep};
          count: ${getRandomIntInclusive(6, 8)};
          facing: ${carFacing};
          direction: ${carDirection};`
      );
      // markingLength is only defined for sideways/angled parking; parallel
      // parking leaves stencilHeight unset (component defaults to 0 = no override)
      const stencilHeightStr =
        markingLength !== undefined ? ` stencilHeight: ${markingLength};` : '';
      segmentParentEl.setAttribute(
        'street-generated-stencil',
        `modelsArray: ${parkingMixin}; cycleOffset: 1; spacing: ${carStep}; positionX: ${markingPosX}; facing: ${stencilFacing}; direction: ${stencilDirection};${stencilHeightStr}`
      );
    }

    // if this thing is a sidewalk, make segmentPreset sidewalk
    if (streetmixUtils.isSidewalk(segments[i].type)) {
      segmentPreset = 'sidewalk';
    }

    // add new object - use single setAttribute call with object to avoid multiple update triggers
    // Note: Do NOT set variant or side for Streetmix imports as Streetmix doesn't provide this data
    // These properties have defaults in the street-segment schema and should only be set when explicitly provided
    segmentParentEl.setAttribute('street-segment', {
      type: segmentPreset,
      width: segmentWidthInMeters,
      length: length,
      elevation: elevation,
      ...(slope
        ? { slope: true, slopeStart: slope.start, slopeEnd: slope.end }
        : {}),
      direction: direction,
      color: segmentColor ?? window.STREET.types[segmentPreset]?.color, // find default color for segmentPreset
      surface: window.STREET.types[segmentPreset]?.surface // find default surface type for segmentPreset
    });

    // Divider-preset segments render their hatching as a generated full-width
    // striping treatment (#1728). __2 keeps clear of the bare separator stripe
    // below, which exports at the same index as __1.
    if (segmentPreset === 'divider') {
      segmentParentEl.setAttribute(
        'street-generated-striping__2',
        'striping: hatched'
      );
    }

    let currentSegment = segments[i];
    let previousSegment = segments[i - 1];
    let separatorMixinId = getSeparatorMixinId(previousSegment, currentSegment);

    if (separatorMixinId) {
      segmentParentEl.setAttribute(
        'street-generated-striping',
        `striping: ${separatorMixinId};`
      );
      // if previous segment is turn lane and shared, then facing should be 180
      if (
        previousSegment &&
        previousSegment.type === 'turn-lane' &&
        previousSegment.variantString.split('|')[1] === 'shared'
      ) {
        segmentParentEl.setAttribute(
          'street-generated-striping',
          'facing',
          180
        );
      }
    }
    segmentParentEl.setAttribute('position', segmentPositionX + ' 0 0');
    segmentParentEl.setAttribute(
      'data-layer-name',
      '' + segments[i].type + ' • ' + variantList[0]
    );
    segmentEls.push(segmentParentEl);
  }
  return segmentEls;
}
