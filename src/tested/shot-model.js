/**
 * Shots (#2230): an ordered list of saved camera views. Pure list operations,
 * shared by the editor UI and the WebMCP tools; each returns a new list.
 * Design and storage: docs/shots.md.
 *
 * shot = { id, name, poses: [{ t, cameraState }] }
 * `cameraState` is the shape snapshots and gallery assets already store:
 * { position, rotation (radians, XYZ), zoom (vertical fov, degrees) }.
 * A still has one pose at t = 0; timed poses can follow later.
 */
import { DEFAULT_FOV_DEGREES } from './scene-camera-pose.js';

import { START_ACTIONS } from './start-action.js';

const AXES = ['x', 'y', 'z'];

function vec3(value, name) {
  const out = {};
  for (const axis of AXES) {
    const n = value?.[axis];
    if (!Number.isFinite(n)) {
      throw new Error(`${name}.${axis} must be a finite number`);
    }
    out[axis] = n;
  }
  return out;
}

export function normalizeCameraState(state) {
  const zoom = state?.zoom ?? DEFAULT_FOV_DEGREES;
  if (!Number.isFinite(zoom) || zoom <= 0 || zoom >= 180) {
    throw new Error('zoom (vertical fov) must be between 0 and 180 degrees');
  }
  return {
    position: vec3(state?.position, 'position'),
    rotation: vec3(state?.rotation, 'rotation'),
    zoom
  };
}

/** The camera state of a still: its first pose. */
export const shotCameraState = (shot) => shot?.poses?.[0]?.cameraState || null;

// [x, y, z, w] of an XYZ Euler rotation, as THREE.Quaternion.setFromEuler.
function quaternionOf({ x, y, z }) {
  const [c1, c2, c3] = [x, y, z].map((v) => Math.cos(v / 2));
  const [s1, s2, s3] = [x, y, z].map((v) => Math.sin(v / 2));
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3
  ];
}

/**
 * Do two camera states frame the same view (1 mm, about 0.1°, 0.01° fov)?
 * Orientations are compared as quaternions: near straight down, one view has
 * many Euler spellings, and a trip through an entity's degrees picks another
 * one and loses a few hundredths of a degree.
 */
export function sameCameraState(a, b) {
  if (!a || !b) return false;
  const qa = quaternionOf(a.rotation);
  const qb = quaternionOf(b.rotation);
  const sign = qa.reduce((sum, v, i) => sum + v * qb[i], 0) < 0 ? -1 : 1;
  return (
    AXES.every((k) => Math.abs(a.position[k] - b.position[k]) <= 1e-3) &&
    Math.hypot(...qa.map((v, i) => v - sign * qb[i])) <= 1e-3 &&
    Math.abs(a.zoom - b.zoom) <= 0.01
  );
}

function indexOfShot(shots, id) {
  const index = shots.findIndex((s) => s.id === id);
  if (index === -1) throw new Error(`Shot ${id} not found`);
  return index;
}

/** The first "Shot N" no shot uses. */
export function nextShotName(shots) {
  const used = new Set(shots.map((s) => s.name));
  let n = shots.length + 1;
  while (used.has(`Shot ${n}`)) n++;
  return `Shot ${n}`;
}

export function addShot(shots, { id, name, cameraState }, index) {
  if (!id) throw new Error('A shot needs an id');
  if (shots.some((s) => s.id === id)) {
    throw new Error(`Shot ${id} already exists`);
  }
  const shot = {
    id,
    name: String(name ?? '').trim() || nextShotName(shots),
    poses: [{ t: 0, cameraState: normalizeCameraState(cameraState) }]
  };
  return shots.toSpliced(index ?? shots.length, 0, shot);
}

/** Change a shot's name and / or pose. A blank name keeps the old one. */
export function updateShot(shots, id, { name, cameraState }) {
  const index = indexOfShot(shots, id);
  const shot = { ...shots[index] };
  if (name !== undefined) shot.name = String(name).trim() || shot.name;
  if (cameraState !== undefined) {
    shot.poses = [{ t: 0, cameraState: normalizeCameraState(cameraState) }];
  }
  return shots.with(index, shot);
}

/** The copy goes right after its source. */
export function duplicateShot(shots, id, newId) {
  const index = indexOfShot(shots, id);
  const { name, poses } = shots[index];
  if (!newId || shots.some((s) => s.id === newId)) {
    throw new Error('The copy needs a new id');
  }
  return shots.toSpliced(index + 1, 0, {
    id: newId,
    name: `${name} copy`,
    poses: structuredClone(poses)
  });
}

export function removeShot(shots, id) {
  return shots.toSpliced(indexOfShot(shots, id), 1);
}

/** Move a shot so it ends up at `toIndex` (clamped) in the new order. */
export function moveShot(shots, id, toIndex) {
  if (!Number.isInteger(toIndex)) throw new Error('toIndex must be an integer');
  const from = indexOfShot(shots, id);
  const to = Math.min(Math.max(0, toIndex), shots.length - 1);
  return shots.toSpliced(from, 1).toSpliced(to, 0, shots[from]);
}

/** A saved list; scene data may be hand edited, so malformed shots are dropped. */
function readShots(list) {
  if (!Array.isArray(list)) return [];
  return list.reduce((shots, raw) => {
    try {
      return addShot(shots, {
        id: raw?.id,
        name: raw?.name,
        cameraState: shotCameraState(raw)
      });
    } catch {
      return shots;
    }
  }, []);
}

export const MAX_CAPTURES_PER_SHOT = 20;

/**
 * Link a gallery asset to a shot, newest first. `cameraState` is the pose it
 * was taken from, so it stays true when the shot is edited later.
 */
export function addCapture(captures, shotId, capture) {
  const list = (captures[shotId] || []).filter(
    (c) => c.assetId !== capture.assetId
  );
  return {
    ...captures,
    [shotId]: [capture, ...list].slice(0, MAX_CAPTURES_PER_SHOT)
  };
}

/**
 * The `shots` component's value: JSON of `{ shots, captures, startAction }`,
 * where `captures` maps a shot id to its linked assets and `startAction` is
 * what Start does (src/tested/start-action.js), '' when not chosen. Anything unreadable is
 * empty rather than an error, so it cannot fail a scene load.
 */
export function parseStoryboard(value) {
  let data = null;
  try {
    data = value ? JSON.parse(value) : null;
  } catch {
    // Unreadable: no shots.
  }
  const captures = {};
  for (const [id, list] of Object.entries(data?.captures || {})) {
    const valid = Array.isArray(list) ? list.filter((c) => c?.assetId) : [];
    if (valid.length) captures[id] = valid;
  }
  return {
    shots: readShots(data?.shots),
    captures,
    startAction: START_ACTIONS.includes(data?.startAction)
      ? data.startAction
      : ''
  };
}

/** The inverse of parseStoryboard; '' when there is nothing to save. */
export function stringifyStoryboard({ shots, captures, startAction }) {
  if (!shots.length && !Object.keys(captures).length && !startAction) return '';
  return JSON.stringify({
    shots,
    captures,
    ...(startAction && { startAction })
  });
}

/** `captures` without those of shots that no longer exist. */
export function pruneCaptures({ shots, captures }) {
  const ids = new Set(shots.map((s) => s.id));
  return Object.fromEntries(
    Object.entries(captures).filter(([id]) => ids.has(id))
  );
}
