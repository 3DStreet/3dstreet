import * as createFunctions from './createLayerFunctions';
import { layerCardMessages as m } from './addLayerMessages';

// Each card's canonical English `name`/`description` is derived from the shared
// i18n messages (single source of truth), while `nameId`/`descriptionId` carry
// the message descriptors used to render the localized text. The English `name`
// is what gets written to `data-layer-name` and sent to analytics, so it must
// stay locale-independent — see addLayerMessages.js.
const card = (nameMsg, descMsg, rest) => ({
  name: nameMsg.defaultMessage,
  nameId: nameMsg,
  description: descMsg.defaultMessage,
  descriptionId: descMsg,
  ...rest
});

export const streetLayersData = [
  card(m.streetmixStreetName, m.streetmixStreetDesc, {
    img: '/ui_assets/cards/streetmix.jpg',
    icon: '/ui_assets/cards/icons/streetmix24.png',
    handlerFunction: createFunctions.createManagedStreetFromStreetmixURLPrompt
  }),
  card(m.managedStreet4024Name, m.managedStreet4024Desc, {
    img: '/ui_assets/cards/street-preset-40-24.jpg',
    icon: '/ui_assets/cards/icons/3dst24.png',
    handlerFunction: createFunctions.create40ftRightOfWayManagedStreet
  }),
  card(m.managedStreet6036Name, m.managedStreet6036Desc, {
    img: '/ui_assets/cards/street-preset-60-36.jpg',
    icon: '/ui_assets/cards/icons/3dst24.png',
    handlerFunction: createFunctions.create60ftRightOfWayManagedStreet
  }),
  card(m.managedStreet8056Name, m.managedStreet8056Desc, {
    img: '/ui_assets/cards/street-preset-80-56.jpg',
    icon: '/ui_assets/cards/icons/3dst24.png',
    handlerFunction: createFunctions.create80ftRightOfWayManagedStreet
  }),
  card(m.managedStreet9470Name, m.managedStreet9470Desc, {
    img: '/ui_assets/cards/street-preset-94-70.jpg',
    icon: '/ui_assets/cards/icons/3dst24.png',
    handlerFunction: createFunctions.create94ftRightOfWayManagedStreet
  }),
  card(m.managedStreet150124Name, m.managedStreet150124Desc, {
    img: '/ui_assets/cards/street-preset-150-124.jpg',
    icon: '/ui_assets/cards/icons/3dst24.png',
    handlerFunction: createFunctions.create150ftRightOfWayManagedStreet
  }),
  card(m.buildingDemoName, m.buildingDemoDesc, {
    img: '',
    icon: '/ui_assets/cards/icons/3dst24.png',
    handlerFunction: createFunctions.createBuildingDemoManagedStreet
  }),
  card(m.managedStreetplanName, m.managedStreetplanDesc, {
    img: '',
    requiresPro: true,
    icon: '',
    handlerFunction: createFunctions.createManagedStreetFromStreetplanURLPrompt
  }),
  card(m.createIntersectionName, m.createIntersectionDesc, {
    img: '',
    icon: '/ui_assets/cards/icons/3dst24.png',
    handlerFunction: createFunctions.createIntersection
  }),
  card(m.managedIntersectionName, m.managedIntersectionDesc, {
    img: '',
    icon: '/ui_assets/cards/icons/3dst24.png',
    handlerFunction: createFunctions.createManagedIntersection
  })
].map((layer, index) => ({ ...layer, id: index + 1 }));

// A-Frame geometry primitives — host shapes that surface first-class geometry +
// material controls in the properties sidebar (the host-primitive pattern). Every card has
// a thumbnail of itself, rendered by scripts/assets/render-shape-thumbnails.mjs.
export const shapeLayersData = [
  card(m.basicBoxName, m.basicBoxDesc, {
    img: '/ui_assets/cards/shapes/box.jpg',
    icon: '',
    requiresPro: false,
    handlerFunction: createFunctions.createBasicBox
  }),
  card(m.basicSphereName, m.basicSphereDesc, {
    img: '/ui_assets/cards/shapes/sphere.jpg',
    icon: '',
    requiresPro: false,
    handlerFunction: createFunctions.createBasicSphere
  }),
  card(m.basicPillName, m.basicPillDesc, {
    img: '/ui_assets/cards/shapes/pill.jpg',
    icon: '',
    requiresPro: false,
    handlerFunction: createFunctions.createBasicPill
  }),
  card(m.basicConeName, m.basicConeDesc, {
    img: '/ui_assets/cards/shapes/cone.jpg',
    icon: '',
    requiresPro: false,
    handlerFunction: createFunctions.createBasicCone
  }),
  card(m.basicCylinderName, m.basicCylinderDesc, {
    img: '/ui_assets/cards/shapes/cylinder.jpg',
    icon: '',
    requiresPro: false,
    handlerFunction: createFunctions.createBasicCylinder
  }),
  card(m.basicPyramidName, m.basicPyramidDesc, {
    img: '/ui_assets/cards/shapes/pyramid.jpg',
    icon: '',
    requiresPro: false,
    handlerFunction: createFunctions.createBasicPyramid
  }),
  card(m.basicDomeName, m.basicDomeDesc, {
    img: '/ui_assets/cards/shapes/dome.jpg',
    icon: '',
    requiresPro: false,
    handlerFunction: createFunctions.createBasicDome
  }),
  card(m.buildingBoxName, m.buildingBoxDesc, {
    img: '/ui_assets/cards/shapes/building-box.jpg',
    icon: '',
    requiresPro: false,
    handlerFunction: createFunctions.createBuildingBox
  }),
  card(m.asphaltCircleName, m.asphaltCircleDesc, {
    img: '/ui_assets/cards/shapes/asphalt-circle.jpg',
    icon: '',
    requiresPro: false,
    handlerFunction: createFunctions.createPrimitiveGeometry
  }),
  card(m.grassBoxName, m.grassBoxDesc, {
    img: '/ui_assets/cards/shapes/grass-box.jpg',
    icon: '',
    requiresPro: false,
    handlerFunction: createFunctions.createGrassBox
  }),
  card(m.concreteCylinderName, m.concreteCylinderDesc, {
    img: '/ui_assets/cards/shapes/concrete-cylinder.jpg',
    icon: '',
    requiresPro: false,
    handlerFunction: createFunctions.createConcreteCylinder
  }),
  card(m.torusKnotName, m.torusKnotDesc, {
    img: '/ui_assets/cards/shapes/torus-knot.jpg',
    icon: '',
    requiresPro: false,
    handlerFunction: createFunctions.createTorusKnot
  }),
  card(m.highlightRingName, m.highlightRingDesc, {
    img: '/ui_assets/cards/shapes/highlight-ring.jpg',
    icon: '',
    requiresPro: false,
    handlerFunction: createFunctions.createHighlightRing
  }),
  card(m.shapePolylineName, m.shapePolylineDesc, {
    img: '/ui_assets/cards/shapes/shape.jpg',
    icon: '',
    requiresPro: false,
    handlerFunction: createFunctions.createShapeEntity
  })
].map((layer, index) => ({ ...layer, id: index + 1 }));

export const customLayersData = [
  card(m.uploadImageName, m.uploadImageDesc, {
    img: '',
    requiresPro: false,
    icon: '/ui_assets/cards/icons/gallery24.png',
    handlerFunction: createFunctions.createImageEntity
  }),
  card(m.uploadModelName, m.uploadModelDesc, {
    img: '',
    requiresPro: false,
    icon: '',
    handlerFunction: createFunctions.createCustomModel
  }),
  card(m.driveableTukTukName, m.driveableTukTukDesc, {
    img: '',
    requiresPro: false,
    icon: '',
    handlerFunction: createFunctions.createDriveableTukTuk
  }),
  card(m.driveableDeliveryRobotName, m.driveableDeliveryRobotDesc, {
    img: '',
    requiresPro: false,
    icon: '',
    handlerFunction: createFunctions.createDriveableDeliveryRobot
  }),
  // Driveable Taxi card intentionally not surfaced yet (model/handling
  // not ready) — the 'taxi' preset, createDriveableTaxi handler, and
  // i18n messages all exist, so restoring it is one card() entry here.
  card(m.flyableHelicopterName, m.flyableHelicopterDesc, {
    img: '',
    requiresPro: false,
    icon: '',
    handlerFunction: createFunctions.createFlyableHelicopter
  }),
  card(m.focusHotspotName, m.focusHotspotDesc, {
    img: '',
    requiresPro: false,
    icon: '',
    handlerFunction: createFunctions.createFocusHotspot
  }),
  card(m.raceTargetName, m.raceTargetDesc, {
    img: '',
    requiresPro: false,
    icon: '',
    handlerFunction: createFunctions.createRaceTarget
  }),
  card(m.trafficReplayName, m.trafficReplayDesc, {
    img: '',
    requiresPro: false,
    icon: '/ui_assets/cards/icons/3dst24.png',
    handlerFunction: createFunctions.createTrafficReplay
  }),
  card(m.uploadSplatName, m.uploadSplatDesc, {
    img: '',
    requiresPro: false,
    icon: '',
    handlerFunction: createFunctions.createSplatObject
  }),
  card(m.panoramaSphereName, m.panoramaSphereDesc, {
    img: '',
    requiresPro: false,
    icon: '',
    handlerFunction: createFunctions.createPanoramaSphere
  }),
  card(m.svgExtrudedName, m.svgExtrudedDesc, {
    img: '',
    icon: '',
    requiresPro: false,
    handlerFunction: createFunctions.createSvgExtrudedEntity
  })
].map((layer, index) => ({ ...layer, id: index + 1 }));
