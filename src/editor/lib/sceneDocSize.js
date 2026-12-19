/**
 * A scene is one Firestore document, which holds at most 1 MiB. These
 * helpers measure a scene before it is written, so a save that can't succeed
 * says why instead of surfacing Firestore's raw refusal.
 */
export const MAX_SCENE_BYTES = 1048576;
/** Ordinary scenes stay well below this; past it, tell the user early. */
export const WARN_SCENE_BYTES = 700 * 1000;
// The document's name, author, lock, sharing and timestamp fields.
const DOC_OVERHEAD_BYTES = 2048;

export const SCENE_TOO_LARGE = 'scene-too-large';

const encoder = new TextEncoder();
const stringBytes = (value) => encoder.encode(value).length + 1;

/** Bytes a value takes in Firestore (firebase.google.com/docs/firestore/storage-size). */
export function firestoreBytes(value) {
  if (value === undefined) return 0;
  if (value === null || typeof value === 'boolean') return 1;
  if (typeof value === 'number') return 8;
  if (typeof value === 'string') return stringBytes(value);
  if (Array.isArray(value)) {
    return value.reduce((sum, item) => sum + firestoreBytes(item), 0);
  }
  return Object.entries(value).reduce(
    (sum, [key, item]) => sum + stringBytes(key) + firestoreBytes(item),
    0
  );
}

/** Estimated size of the scene document for this content. */
export const sceneDocBytes = ({ data, memory, title }) =>
  DOC_OVERHEAD_BYTES +
  firestoreBytes({ data, memory: memory ?? null, title: title ?? null });

/**
 * The layers (as the scene graph lists them) that take the most space,
 * leaving out those too small to be worth removing.
 */
export function largestLayers(data, count = 3) {
  const root = (data || []).find((entity) => entity.id === 'street-container');
  const layers = (root?.children || [])
    .map((layer) => ({
      name: layer['data-layer-name'] || layer.id || layer.element || 'entity',
      bytes: firestoreBytes(layer)
    }))
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, count);
  return layers.filter(({ bytes }) => bytes >= layers[0].bytes / 10);
}

export class SceneTooLargeError extends Error {
  constructor(bytes, layers) {
    super(
      `Scene is too large to save: ${bytes} bytes, the limit is ${MAX_SCENE_BYTES}. ` +
        `Largest layers: ${layers.map((l) => `${l.name} (${l.bytes})`).join(', ')}`
    );
    this.name = 'SceneTooLargeError';
    this.code = SCENE_TOO_LARGE;
    this.bytes = bytes;
    this.layers = layers;
  }
}

/** Refused for its size, by our own check or (a borderline one) by Firestore. */
export const isTooLargeError = (error) =>
  error?.code === SCENE_TOO_LARGE ||
  /exceeds the maximum allowed size/.test(
    `${error?.message} ${error?.cause?.message}`
  );
