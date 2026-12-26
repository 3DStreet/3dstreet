import { createUniqueId } from '../../../lib/entity.jsx';
import * as defaultStreetObjects from './defaultStreets.js';
import { VEHICLE_PRESETS } from '../../../../aframe-components/play/vehicle-presets.js';
import { encodeManifest } from '../../../../aframe-components/play/manifest-codec.js';
import { PDF_EXT } from '../../../lib/asset-upload/planFile.js';
import { uploadAndPlaceAsset } from '../../../lib/asset-upload/uploadAndPlaceAsset.js';
import {
  GLB_EXTS,
  IMAGE_EXTS,
  SPLAT_EXTS
} from '@shared/asset-upload/uploadAsset.js';
import Events from '../../../lib/Events.js';
import { BACKDROP_CLASS } from '../../../lib/groups/groupModel.js';
import {
  beginPlacement,
  executePlacedCreate
} from '../../../lib/groups/groupPlacement.js';
import { dialog } from '@shared/dialog';
import { formatSharedMessage as t } from '@shared/i18n/sharedMessages';
import {
  isHttpURL,
  promptStreetmixURL,
  promptStreetplanURL
} from '../../../lib/importPrompts.js';

// Per-kind file picker filters for the upload-backed custom layers, derived from
// the shared extension allowlists in src/shared/asset-upload/uploadAsset.js so
// each card accepts exactly what the upload pipeline accepts for that kind.
const ASSET_PICKER_ACCEPT = {
  glb: GLB_EXTS.join(','),
  image: [...IMAGE_EXTS, PDF_EXT].join(','),
  splat: SPLAT_EXTS.join(',')
};

// Opens the native file-select dialog (same flow as the File ▸ Import menu and
// drag-and-drop), then hands the chosen file to the asset upload pipeline. The
// pipeline renders a local placeholder immediately and uploads to the user's
// asset library in the background (auth + quota are enforced there).
//
// With a group open, the upload goes into the group open at the click.
function openAssetUploadPicker(position, kind) {
  const ticket = beginPlacement();
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = ASSET_PICKER_ACCEPT[kind];
  input.onchange = async (event) => {
    const file = event.target.files?.[0];
    if (file) {
      // Reveal the Assets panel so the user sees the upload begin and its
      // progress, even if the left panel was showing Layers or Geospatial.
      Events.emit('openassetspanel');
      await uploadAndPlaceAsset(file, position, undefined, ticket);
    }
  };
  input.click();
}

// Builds a position string that keeps an entity's base on the ground. `position`
// is a THREE.Vector3 when dropped onto the scene, or undefined when the card is
// clicked (entity is centered at the origin).
function groundedPositionString(position, yOffset) {
  if (position && typeof position.x === 'number') {
    return `${position.x} ${position.y + yOffset} ${position.z}`;
  }
  return `0 ${yOffset} 0`;
}

export async function createSvgExtrudedEntity(position) {
  // This component accepts a svgString and creates a new entity with geometry extruded
  // from the svg and applies the default mixin material grass.
  const svgString = await dialog.prompt({
    title: t('svgExtrudeTitle'),
    label: t('svgExtrudeLabel'),
    multiline: true,
    confirmLabel: t('dialogAdd'),
    validate: (v) => /<svg[\s>]/i.test(v) || t('svgExtrudeInvalid'),
    defaultValue: `<svg id="traffic-circle-svg" width="1562" height="1722" viewBox="0 0 1562 1722" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="747" cy="884" r="376" fill="white"/>
            <path d="M170 921C110.447 960.339 73.1658 978.46 0 1004L24 1070.5C87.6715 1053.2 126.721 1054.53 200.5 1070.5C180.691 1013.73 173.793 981.04 170 921Z" fill="white"/>
            <path d="M920.5 16.5L873 0C826.761 111.5 798.791 179.933 747 307.5C818.049 307.14 904.5 334 904.5 334C896.322 273.342 871.658 119.714 920.5 16.5Z" fill="white"/>
            <path d="M1562 797C1475.23 805.17 1419.94 800.652 1310 777C1322.14 822.934 1324.73 853.264 1326 911C1426.16 863.684 1479.82 844.12 1562 847V797Z" fill="white"/>
            <path d="M832 1467C782.879 1472.52 753.742 1472.69 697 1467C729.414 1550.35 751.819 1619.31 761 1722H803.5C806.545 1646.07 790.668 1543.99 832 1467Z" fill="white"/>
        </svg>`
  });
  if (svgString) {
    const definition = {
      element: 'a-entity',
      components: {
        position: position ?? '0 0 0',
        'svg-extruder': `svgString: ${svgString}`,
        'data-layer-name': 'SVG Path • My Custom Path'
      }
    };
    executePlacedCreate(definition);
  }
}

export function createShapeEntity(position) {
  // An editable polyline: a `shape` parent whose `shape-vertex` children carry
  // the point positions (the sole geometry truth). Created with its vertices in
  // one atomic, undoable command. Vertices are hidden from the scene graph and
  // hold no mesh of their own; the `shape` component derives the line.
  const base =
    position && typeof position.x === 'number'
      ? position
      : { x: 0, y: 0, z: 0 };
  // Place the shape entity at the vertices' centroid, vertices relative to it,
  // so the entity origin sits on the shape — the transform gizmo then attaches
  // on it and rotates/scales about its centre (matches the draw tool + other
  // scene elements).
  const offsets = [
    [0, 0],
    [4, 0],
    [4, 4]
  ];
  const cx = offsets.reduce((s, o) => s + o[0], 0) / offsets.length;
  const cz = offsets.reduce((s, o) => s + o[1], 0) / offsets.length;
  const vertex = (dx, dz) => ({
    element: 'a-entity',
    class: 'hideFromSceneGraph',
    components: {
      'shape-vertex': '',
      position: `${dx - cx} 0 ${dz - cz}`
    }
  });
  executePlacedCreate({
    element: 'a-entity',
    components: {
      shape: '',
      position: `${base.x + cx} ${base.y} ${base.z + cz}`,
      'data-layer-name': 'Shape • Polyline'
    },
    children: offsets.map((o) => vertex(o[0], o[1]))
  });
}

export async function createManagedStreetFromStreetmixURLPrompt(
  position,
  hideBuildings
) {
  // This creates a new Managed Street. In-app dialog, not window.prompt: the
  // native one throws in chat-app in-app browsers (#2192). Null on cancel.
  const streetmixURL = await promptStreetmixURL();

  if (streetmixURL) {
    const definition = {
      id: createUniqueId(),
      components: {
        position: position ?? '0 0 0',
        'managed-street': {
          sourceType: 'streetmix-url',
          sourceValue: streetmixURL,
          showBoundaries: !hideBuildings,
          showVehicles: true,
          showStriping: true,
          synchronize: true,
          // Tag the in-app "Managed Streetmix" import dialog so the loader
          // fires streetmix_import_completed/_failed with source 'dialog'
          // (#1874).
          importSource: 'dialog'
        }
      }
    };

    executePlacedCreate(definition);
  }
}

export async function createManagedStreetFromStreetplanURLPrompt(position) {
  // This creates a new Managed Street
  const streetplanURL = await promptStreetplanURL();

  if (streetplanURL) {
    const definition = {
      id: createUniqueId(),
      components: {
        position: position ?? '0 0 0',
        'managed-street': {
          sourceType: 'streetplan-url',
          sourceValue: streetplanURL,
          showVehicles: true,
          showStriping: true,
          synchronize: true
        }
      }
    };

    executePlacedCreate(definition);
  }
}

export function createManagedStreetFromStreetObject(position, streetObject) {
  // This creates a new Managed Street
  if (streetObject && streetObject !== '') {
    const definition = {
      id: createUniqueId(),
      components: {
        position: position ?? '0 0 0',
        'managed-street': {
          sourceType: 'json-blob',
          sourceValue: JSON.stringify(streetObject),
          showVehicles: true,
          showStriping: true,
          synchronize: true
        }
      }
    };

    executePlacedCreate(definition);
  }
}

export function create60ftRightOfWayManagedStreet(position) {
  console.log(
    'create60ftRightOfWayManagedStreet',
    defaultStreetObjects.stroad60ftROW
  );
  createManagedStreetFromStreetObject(
    position,
    defaultStreetObjects.stroad60ftROW
  );
}

export function create40ftRightOfWayManagedStreet(position) {
  console.log(
    'create40ftRightOfWayManagedStreet',
    defaultStreetObjects.stroad40ftROW
  );
  createManagedStreetFromStreetObject(
    position,
    defaultStreetObjects.stroad40ftROW
  );
}

export function create80ftRightOfWayManagedStreet(position) {
  console.log(
    'create80ftRightOfWayManagedStreet',
    defaultStreetObjects.stroad80ftROW
  );
  createManagedStreetFromStreetObject(
    position,
    defaultStreetObjects.stroad80ftROW
  );
}

export function create94ftRightOfWayManagedStreet(position) {
  console.log(
    'create94ftRightOfWayManagedStreet',
    defaultStreetObjects.stroad94ftROW
  );
  createManagedStreetFromStreetObject(
    position,
    defaultStreetObjects.stroad94ftROW
  );
}

export function create150ftRightOfWayManagedStreet(position) {
  console.log(
    'create150ftRightOfWayManagedStreet',
    defaultStreetObjects.stroad150ftROW
  );
  createManagedStreetFromStreetObject(
    position,
    defaultStreetObjects.stroad150ftROW
  );
}

export function createBuildingDemoManagedStreet(position) {
  console.log(
    'createBuildingDemoManagedStreet',
    defaultStreetObjects.buildingDemo
  );
  createManagedStreetFromStreetObject(
    position,
    defaultStreetObjects.buildingDemo
  );
}

export function createCustomModel(position) {
  // Upload a glTF/GLB model from the user's device. The chosen file is rendered
  // locally and stored in the user's asset library via the upload pipeline.
  openAssetUploadPicker(position, 'glb');
}

// The plain shapes of the Shapes folder: one neutral look, on their base.
const createBasicShape = (name, geometry) => (position) =>
  executePlacedCreate({
    components: {
      position: groundedPositionString(position, 0),
      'base-anchor': '',
      geometry,
      material: 'color: #d5d9e0; roughness: 0.7;',
      'data-layer-name': name,
      shadow: 'receive: true; cast: true;'
    }
  });

export const createBasicBox = createBasicShape(
  'Box',
  'primitive: box; width: 2; height: 2; depth: 2'
);
export const createBasicSphere = createBasicShape(
  'Sphere',
  'primitive: sphere; radius: 1'
);
export const createBasicPill = createBasicShape(
  'Pill',
  'primitive: capsule; radius: 0.25; height: 1.75'
);
export const createBasicCone = createBasicShape(
  'Cone',
  'primitive: cone; radiusBottom: 1; radiusTop: 0; height: 2'
);
export const createBasicCylinder = createBasicShape(
  'Cylinder',
  'primitive: cylinder; radius: 1; height: 2'
);
export const createBasicPyramid = createBasicShape(
  'Pyramid',
  'primitive: pyramid; width: 2; height: 2; depth: 2'
);
export const createBasicDome = createBasicShape(
  'Dome',
  'primitive: sphere; radius: 1; thetaLength: 90'
);

export function createBuildingBox(position) {
  // A simple massing block roughly the size of a 3-story building (~10m tall),
  // sitting on the ground in a bright primary blue. Meant as an easy placeholder
  // for non-technical users to block out buildings.
  const height = 10; // ~3 stories
  const definition = {
    components: {
      position: groundedPositionString(position, 0),
      // The origin is at the base, so height grows up from the ground (#2205).
      'base-anchor': '',
      geometry: `primitive: box; width: 10; height: ${height}; depth: 10;`,
      material: 'color: #2962ff; roughness: 0.8;',
      'data-layer-name': 'Building Box • 3 Stories',
      shadow: 'receive: true; cast: true;'
    }
  };
  executePlacedCreate(definition);
}

export function createGrassBox(position) {
  // A large, thin green slab (4x the building box footprint, 0.5m thick) to act
  // as a ground/lawn for non-street scenes that don't already have terrain.
  // Offset down by half its thickness so its top surface sits exactly at y=0 and
  // objects placed on the ground rest flush on top of it.
  //
  // The box ships with the street-generated-grass generator attached as a live
  // demo of the host-primitive + generator pattern: the box's geometry/material
  // and the grass options (density, blade height, …) all surface as first-class
  // controls in the properties sidebar. The animated blades are autocreated
  // children regenerated from config, so saving the scene stores only the box +
  // the grass config, not the blades. See docs/host-generator-pattern.md.
  const thickness = 0.5;
  const definition = {
    components: {
      position: groundedPositionString(position, -thickness / 2),
      geometry: `primitive: box; width: 40; height: ${thickness}; depth: 40;`,
      material: 'color: #4c9a2a; roughness: 1;',
      'street-generated-grass': '',
      'data-layer-name': 'Grass Box • Ground',
      shadow: 'receive: true;'
    }
  };
  executePlacedCreate(definition);
}

export function createConcreteCylinder(position) {
  // A gray concrete cylinder roughly the size of an interstate highway support
  // pillar (~1.2m diameter, ~8m tall), sitting on the ground. A quick placeholder
  // for elevated-roadway columns.
  const height = 8;
  const definition = {
    components: {
      position: groundedPositionString(position, 0),
      'base-anchor': '',
      geometry: `primitive: cylinder; radius: 0.6; height: ${height};`,
      material: 'color: #9e9e9e; roughness: 0.9;',
      'data-layer-name': 'Concrete Cylinder • Highway Pillar',
      shadow: 'receive: true; cast: true;'
    }
  };
  executePlacedCreate(definition);
}

export function createTorusKnot(position) {
  // A polished metallic torus knot — a decorative primitive that shows off the
  // geometry + material featured controls (metalness/roughness). Lifted off the
  // ground so the full knot is visible. Geometry and material are editable in
  // the properties panel.
  const definition = {
    components: {
      position: groundedPositionString(position, 3),
      geometry: 'primitive: torusKnot; radius: 2.33; radiusTubular: 0.43;',
      material: 'color: #a6a6a6; metalness: 0.75; roughness: 0.23;',
      'data-layer-name': 'Torus Knot',
      shadow: 'receive: true; cast: true;'
    }
  };
  executePlacedCreate(definition);
}

export function createHighlightRing(position) {
  // A bright red ring laid flat on the ground, large enough to circle and
  // highlight a real-world street element (vehicle, tree, lane area, etc.).
  // Uses the flat shader so it stays vivid regardless of scene lighting.
  const definition = {
    components: {
      position: groundedPositionString(position, 0.1),
      rotation: '-90 0 0',
      geometry: 'primitive: torus; radius: 3; radiusTubular: 0.15;',
      material: 'shader: flat; color: #ff0000; side: double;',
      'data-layer-name': 'Highlight Ring • Red'
    }
  };
  executePlacedCreate(definition);
}

export function createFocusHotspot(position) {
  // A clickable ghost block for the viewer: a semitransparent massing box
  // (building-box footprint) carrying the focus-hotspot component. In view
  // mode it pulses to invite a click; clicking flies the camera in and opens
  // the author's info panel. Semitransparency is plain geometry+material, so
  // the block can be re-styled (or swapped for any mesh) in the properties
  // panel. See docs/focus-hotspots.md.
  const height = 12;
  const definition = {
    components: {
      position: groundedPositionString(position, height / 2),
      geometry: `primitive: box; width: 10; height: ${height}; depth: 10;`,
      material:
        'color: #4fc3f7; transparent: true; opacity: 0.35; roughness: 0.6;',
      'focus-hotspot': '',
      // The layer name doubles as the viewer info panel's title.
      'data-layer-name': 'Point of Interest'
    }
  };
  executePlacedCreate(definition);
}

/**
 * Spawn a flyable-helicopter entity (see play-mode-helicopter.js).
 * The visual is the procedural `helicopter-mesh` (MH-65 Dolphin-class
 * silhouette, real scale); `fly-controls` carries
 * the flight tunables and marks the entity as the play-mode spawn
 * point. The transparent box keeps the entity clickable in the editor
 * viewport, matching the driveable-vehicle pattern.
 */
export function createFlyableHelicopter(position) {
  const definition = {
    'data-layer-name': 'Flyable Helicopter',
    components: {
      position: position ?? '0 1 0',
      'fly-controls': '',
      'helicopter-mesh': '',
      geometry: 'primitive: box; width: 2.2; height: 3.6; depth: 12',
      material: 'color: #f4551f; opacity: 0.0; transparent: true',
      shadow: 'cast: false; receive: false'
    }
  };
  executePlacedCreate(definition);
}

export function createRaceTarget(position) {
  const definition = {
    'data-layer-name': 'Race Target',
    components: {
      position: position ?? '0 0 0',
      'race-target': 'width: 6; height: 4; color: #2196f3'
    }
  };
  executePlacedCreate(definition);
}

export function createPrimitiveGeometry(position) {
  const definition = {
    'data-layer-name': 'Geometry • Circle Asphalt',
    components: {
      position: position ?? '0 0 0',
      geometry: 'primitive: circle; radius: 15;',
      rotation: '-90 -90 0',
      material: 'src: #asphalt-texture; repeat: 5 5;',
      shadow: ''
    }
  };
  executePlacedCreate(definition);
}

/**
 * Spawn a driveable-vehicle entity from a named preset
 * (`tuk-tuk`, `delivery-bot`, `taxi`). The preset bundle in
 * `vehicle-presets.js` drives chassis size, engine/brake/steer
 * tuning, wheel dimensions, AND the mesh — either a catalog mixin
 * or a registered procedural component.
 *
 * Switching preset later in the property panel re-applies the
 * whole bundle via drive-controls' update() hook, so users aren't
 * locked into whichever preset they spawned with.
 */
function createDriveableFromPreset(presetName, layerName, position) {
  const p = VEHICLE_PRESETS[presetName];
  if (!p) {
    console.error('createDriveableFromPreset: unknown preset', presetName);
    return;
  }
  // Build the drive-controls attribute string from the preset.
  // `preset: ...` is included so the schema field reflects the
  // current choice in the property panel.
  const driveControlsStr = [
    `preset: ${presetName}`,
    `vehicleSize: ${p.vehicleSize.x} ${p.vehicleSize.y} ${p.vehicleSize.z}`,
    `accelerateForce: ${p.accelerateForce}`,
    `brakeForce: ${p.brakeForce}`,
    `steerAngle: ${p.steerAngle}`,
    `wheelRadius: ${p.wheelRadius}`,
    `wheelWidth: ${p.wheelWidth}`,
    `wheelLayout: ${p.wheelLayout || 'four-wheel'}`,
    `meshYOffset: ${p.meshYOffset || 0}`
  ].join('; ');

  // Mesh-slot child: catalog mixin OR procedural component. The
  // 180° editor-rotation trick aligns the mesh's +Z forward with
  // the entity's -Z forward marker.
  const meshSlotComponents = {
    'vehicle-mesh-slot': '',
    rotation: '0 180 0',
    shadow: 'cast: true; receive: true'
  };
  if (p.meshComponent) {
    meshSlotComponents[p.meshComponent] = '';
  } else if (p.meshMixin) {
    meshSlotComponents.mixin = p.meshMixin;
  }

  const definition = {
    'data-layer-name': layerName,
    components: {
      position: position ?? '0 1 0',
      'drive-controls': driveControlsStr,
      geometry: `primitive: box; width: ${p.vehicleSize.x}; height: ${p.vehicleSize.y}; depth: ${p.vehicleSize.z}`,
      material: `color: ${p.placeholderColor}; opacity: 0.0; transparent: true`,
      shadow: 'cast: false; receive: false'
    },
    children: [
      {
        'data-layer-name': 'Vehicle Mesh',
        components: meshSlotComponents
      }
    ]
  };
  executePlacedCreate(definition);
}

export function createDriveableTukTuk(position) {
  createDriveableFromPreset('tuk-tuk', 'Driveable Tuk-tuk', position);
}

export function createDriveableDeliveryRobot(position) {
  createDriveableFromPreset(
    'delivery-bot',
    'Driveable Delivery Robot',
    position
  );
}

export function createDriveableTaxi(position) {
  createDriveableFromPreset('taxi', 'Driveable Taxi', position);
}

// Backwards compat: old layersData entries that referenced
// `createDriveableVehicle` keep working and now point at the
// Delivery Robot preset.
export const createDriveableVehicle = createDriveableDeliveryRobot;

export function createImageEntity(position) {
  // Upload an image (sign, reference photo, custom map, etc.) from the user's
  // device. The upload pipeline sizes the image plane and stores it in the
  // user's asset library.
  openAssetUploadPicker(position, 'image');
}

export function createIntersection(position) {
  const definition = {
    'data-layer-name': 'Street • Intersection 90º',
    components: {
      position: position ?? '0 0 0',
      intersection: '',
      rotation: '-90 -90 0'
    }
  };
  executePlacedCreate(definition);
}

export function createManagedIntersection(position) {
  // Y-up prototype (#1029): instantiates at rotation 0 0 0 and derives its
  // geometry from the managed-street endpoint nodes within its snap radius.
  const definition = {
    'data-layer-name': 'Managed Intersection',
    components: {
      position: position ?? '0 0 0',
      'managed-intersection': ''
    }
  };
  executePlacedCreate(definition);
}

export function createSplatObject(position) {
  // Upload a Gaussian Splat (.splat, .ply, .spz, .rad) from the user's device.
  // The upload pipeline renders it locally and stores it in the user's asset
  // library (and queues RAD/LOD conversion where applicable).
  openAssetUploadPicker(position, 'splat');
}

// --- Traffic Replay ---------------------------------------------------------
// Ingest an anonymized replay manifest (see scripts/tmd-replay/) and add it as
// a standalone "Traffic Replay" layer (a street-traffic-replay entity). The
// layer is linked to a managed-street and tuned in its own sidebar. v1 takes a
// pre-converted JSON manifest; .sqlite-in-browser conversion is a fast-follow.

function notifyError(msg) {
  if (window.STREET?.notify?.errorMessage) {
    window.STREET.notify.errorMessage(msg);
  } else console.error('[traffic-replay]', msg);
}
function notifySuccess(msg) {
  if (window.STREET?.notify?.successMessage) {
    window.STREET.notify.successMessage(msg);
  } else console.log('[traffic-replay]', msg);
}

// Human-readable one-liner of a manifest's mode mix. Exported so the sidebar
// can reuse it.
export function summarizeManifest(manifest) {
  const counts =
    manifest.meta?.countsByMode ||
    manifest.agents.reduce((acc, a) => {
      acc[a.mode] = (acc[a.mode] || 0) + 1;
      return acc;
    }, {});
  const parts = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k} ${v}`)
    .join(', ');
  return `${manifest.agents.length} agents (${parts})`;
}

// Create a standalone Traffic Replay layer carrying the manifest. The
// entitycreate command selects it, so its sidebar opens for linking a street.
export function createReplayEntityFromManifest(manifest) {
  const definition = {
    id: createUniqueId(),
    'data-layer-name': 'Traffic Replay',
    components: {
      'street-traffic-replay': {
        manifestData: encodeManifest(manifest),
        timeScale: 1,
        loop: true
      }
    }
  };
  AFRAME.INSPECTOR.execute('entitycreate', definition);
  notifySuccess(
    `Traffic Replay layer added — ${summarizeManifest(manifest)}. ` +
      'Link a street in its panel, then press Play.'
  );
}

export function createTrafficReplay() {
  // v1: pick a pre-converted JSON manifest from disk.
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    let manifest;
    try {
      manifest = JSON.parse(await file.text());
    } catch {
      notifyError('Could not parse that file as JSON.');
      return;
    }
    if (
      !manifest ||
      !Array.isArray(manifest.agents) ||
      !manifest.agents.length
    ) {
      notifyError('That JSON is not a replay manifest (no "agents" array).');
      return;
    }
    createReplayEntityFromManifest(manifest);
  });
  input.click();
}

export async function createPanoramaSphere() {
  // Create a sphere with panorama texture for AR/VR experiences
  const panoramaUrl = await dialog.prompt({
    title: t('panoramaTitle'),
    label: t('panoramaLabel'),
    defaultValue:
      'https://kfarr.github.io/ar-tour-assets/panoramic/world_b5da22ec-c745-40b3-ac6b-01247b8c212b_skybox.png',
    confirmLabel: t('dialogAdd'),
    validate: (v) => isHttpURL(v) || t('dialogInvalidUrl')
  });

  if (panoramaUrl) {
    const definition = {
      element: 'a-entity',
      // A backdrop around the whole scene rather than an item in it, so it
      // never goes into a group (see groupModel.js).
      class: BACKDROP_CLASS,
      components: {
        geometry:
          'primitive: sphere; radius: 100; segmentsWidth: 64; segmentsHeight: 32',
        material: `shader: flat; side: back; src: ${panoramaUrl}`,
        scale: '-1 1 1',
        'data-layer-name': 'Sphere Geometry • 360° Panorama'
      }
    };
    executePlacedCreate(definition);
  }
}
