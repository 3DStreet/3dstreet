/* global AFRAME */
/**
 * What the command language can name right now: the library, the objects in
 * the scene and their settings, read from the editor.
 */
import useStore from '@/store';
import { getGroupedMixinOptions } from '../mixinUtils.js';
import { ensureId, getEntityDisplayName } from '../entity.jsx';
import { isUserGroup } from '../groups/groupModel.js';
import { shapeLayersData } from '../../components/elements/AddLayerPanel/layersData.js';
import {
  createDriveableTaxi,
  createFlyableHelicopter,
  createManagedIntersection
} from '../../components/elements/AddLayerPanel/createLayerFunctions.js';
import { alsoCalled, numberDuplicates, wordsOf } from './words.js';

const GROUP_NAMES = {
  dividers: 'traffic control',
  'vehicles-rigged': 'vehicles',
  'vehicles-transit': 'transit',
  cyclists: 'bicycles'
};

// Sizes as the editor's own street presets have them, in metres.
const LANES = [
  ['Drive Lane', 'drive-lane', 3, 'car traffic road travel'],
  ['Bike Lane', 'bike-lane', 1.8, 'bicycle cycle path'],
  ['Bus Lane', 'bus-lane', 3.3, 'transit brt'],
  ['Sidewalk', 'sidewalk', 3, 'pavement footpath walk pedestrian'],
  ['Parking Lane', 'parking-lane', 2.4, 'parked cars'],
  ['Divider', 'divider', 1, 'median buffer'],
  ['Grass Strip', 'grass', 1.8, 'lawn verge green planting'],
  ['Rail Track', 'rail', 3, 'train tram streetcar light'],
  ['Row of Shops', 'boundary', 20, 'buildings building', 'brownstone'],
  ['Row of Houses', 'boundary', 20, 'buildings building homes', 'suburban'],
  ['Waterfront', 'boundary', 20, 'water sea river', 'water']
];

const STREETS = [
  ['40 ft Street', 'stroad40ftROW', 'small narrow residential'],
  ['60 ft Street', 'stroad60ftROW', 'medium parking'],
  ['80 ft Street', 'stroad80ftROW', 'large avenue'],
  ['94 ft Street', 'stroad94ftROW', 'large avenue boulevard'],
  ['150 ft Street', 'stroad150ftROW', 'huge highway stroad arterial']
];

const SPECIALS = [
  ['Intersection', 'streets', 'crossing junction', createManagedIntersection],
  ['Driveable Taxi', 'vehicles', 'car play drive', createDriveableTaxi],
  ['Flyable Helicopter', 'vehicles', 'play fly', createFlyableHelicopter]
];

let things = null;
let thingsFrom = 0;

/** Everything `add` can add. Built once, and again if models were added. */
function readThings() {
  const mixinCount = document.querySelectorAll('a-mixin').length;
  if (things && mixinCount === thingsFrom) return things;
  const models = getGroupedMixinOptions(true).flatMap(({ label, options }) =>
    options.map((option) => ({
      label: option.name,
      kind: 'model',
      id: option.mixinId,
      name: option.name,
      img: option.img,
      group: GROUP_NAMES[label] ?? label.replaceAll('-', ' '),
      also: alsoCalled(option.name, option.mixinId, label)
    }))
  );
  const streets = STREETS.map(([label, preset, also]) => ({
    label,
    kind: 'street',
    id: preset,
    name: label,
    group: 'streets',
    also: `${also} road foot feet`,
    // "street" alone is a street, not a street lamp; 60 ft is the usual one.
    priority: preset === 'stroad60ftROW' ? 0.6 : 0.5
  }));
  const lanes = LANES.map(([label, type, width, also, variant]) => ({
    label,
    kind: 'lane',
    id: type,
    name: label,
    group: 'lanes',
    also,
    width,
    variant,
    // "bike lane" and "sidewalk" before anything that mentions them.
    priority: 0.1
  }));
  const shapes = shapeLayersData.map((card) => ({
    label: card.name,
    kind: 'shape',
    id: card.name,
    name: card.name,
    img: card.img,
    group: 'shapes',
    also: alsoCalled(card.name, '', 'shapes'),
    create: card.handlerFunction
  }));
  const specials = SPECIALS.map(([label, group, also, create]) => ({
    label,
    kind: 'shape',
    id: label,
    name: label,
    group,
    also,
    create
  }));
  things = numberDuplicates([
    ...streets,
    ...lanes,
    ...shapes,
    ...models,
    ...specials
  ]);
  thingsFrom = mixinCount;
  return things;
}

const isItem = (el) =>
  el.isEntity &&
  !el.classList.contains('autocreated') &&
  !el.classList.contains('hideFromSceneGraph');

function kindOf(el) {
  if (el.hasAttribute('managed-street')) return 'street';
  if (el.hasAttribute('street-segment')) return 'lane';
  if (isUserGroup(el)) return 'group';
  if (el.hasAttribute('mixin')) return 'model';
  if (el.hasAttribute('geometry') || el.hasAttribute('shape')) return 'shape';
  return 'object';
}

/**
 * The scene's objects as the layer panel shows them: top-level items, what is
 * in groups, and streets' lanes. Same-named ones are numbered.
 */
function readObjects() {
  const objects = [];
  const visit = (parent, detail) => {
    for (const el of parent?.children ?? []) {
      if (!isItem(el)) continue;
      const kind = kindOf(el);
      const label = getEntityDisplayName(el)
        // "Managed Street • 60 ft Street" is long to type and to read.
        .replace(kind === 'street' ? /^.*•\s*(?=\S)/ : '', '')
        .replace(/\s+/g, ' ')
        .trim();
      const object = {
        // The lanes a street makes of itself have none yet.
        id: ensureId(el),
        kind,
        label: wordsOf(label).length ? label : el.id,
        detail: detail ?? (kind === 'model' ? '' : kind),
        // A lane renamed "Trees" is still found as a sidewalk.
        also:
          kind === 'lane'
            ? `${el.getAttribute('street-segment')?.type ?? ''} lane`.replace(
                '-',
                ' '
              )
            : kind === 'model'
              ? alsoCalled(label, el.getAttribute('mixin') ?? '')
              : kind
      };
      if (kind === 'lane') object.streetId = ensureId(parent);
      objects.push(object);
      if (kind === 'street') visit(el, `lane of ${label}`);
      if (kind === 'group') visit(el, `in ${label}`);
    }
  };
  visit(document.getElementById('street-container'));
  if (document.getElementById('environment')) {
    objects.push({
      id: 'environment',
      kind: 'environment',
      label: 'Environment',
      detail: 'sky and light',
      also: 'sky light sun'
    });
  }
  return numberDuplicates(objects);
}

// The components whose settings are worth offering, and the settings of them
// that are plumbing.
const SETTING_COMPONENTS =
  /^(?:managed-street|street-segment|street-environment|geometry|material|shape|focus-hotspot|geo-flatten|light|text|street-generated-.+)$/;
const NOT_SETTINGS = {
  'managed-street': [
    'sourceType',
    'sourceValue',
    'synchronize',
    'importSource',
    'path'
  ],
  // `replace` changes a lane's type; length follows the street.
  'street-segment': ['length', 'floors', 'type'],
  geometry: ['primitive', 'skipCache', 'buffer'],
  material: [
    'src',
    'shader',
    'envMap',
    'npot',
    'vertexColors',
    'vertexColorsEnabled',
    'blending',
    'depthTest',
    'depthWrite',
    'dithering',
    'alphaTest',
    'toneMapped',
    'fog',
    'combine',
    'offset',
    'repeat'
  ]
};
const LENGTHS =
  /^(?:length|width|height|depth|elevation|slopeStart|slopeEnd|spacing|padding|radius.*|segmentWidth|positionX|positionY|.*Width|.*Height|filletRadius)$/;
const SETTING_TYPES = ['number', 'int', 'boolean', 'color', 'string'];

const words = (name) =>
  name
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replaceAll('-', ' ')
    .toLowerCase();

function readSettings(object) {
  const el = document.getElementById(object.id);
  const settings = [];
  for (const [name, component] of Object.entries(el?.components ?? {})) {
    if (!SETTING_COMPONENTS.test(name) || component.isSingleProperty) continue;
    for (const [property, schema] of Object.entries(component.schema ?? {})) {
      if (NOT_SETTINGS[name]?.includes(property)) continue;
      if (!SETTING_TYPES.includes(schema.type)) continue;
      // Options the property panel hides for this state ("if") stay hidden.
      if (
        schema.if &&
        !Object.entries(schema.if).every(([key, values]) =>
          [].concat(values).includes(component.data[key])
        )
      ) {
        continue;
      }
      settings.push({
        label: words(property),
        componentName: name,
        component: words(name.replace('street-generated-', '').split('__')[0]),
        property,
        type: schema.type === 'int' ? 'number' : schema.type,
        isInteger: schema.type === 'int',
        isLength: schema.type === 'number' && LENGTHS.test(property),
        options: schema.oneOf?.length ? schema.oneOf : null,
        min: schema.min,
        max: schema.max,
        value: component.data?.[property]
      });
    }
  }
  // "width" is the lane's; a second one says whose it is.
  const seen = new Set();
  for (const setting of settings) {
    if (seen.has(setting.label)) {
      setting.label = `${setting.component} ${setting.label}`;
    }
    seen.add(setting.label);
  }
  return numberDuplicates(settings);
}

/** One reading of the editor; each answer is worked out at most once. */
export function createSceneContext() {
  let objects = null;
  const settings = new Map();
  const context = {
    units: useStore.getState().unitsPreference ?? 'metric',
    things: readThings,
    objects: () => (objects ??= readObjects()),
    selected() {
      const el = AFRAME.INSPECTOR?.selectedEntity;
      if (!el) return null;
      return context.objects().find((object) => object.id === el.id) ?? null;
    },
    settings(object) {
      if (!settings.has(object.id)) {
        settings.set(object.id, readSettings(object));
      }
      return settings.get(object.id);
    },
    skies: () =>
      AFRAME.components['street-environment']?.schema?.preset?.oneOf ?? []
  };
  return context;
}
