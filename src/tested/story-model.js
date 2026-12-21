/**
 * The Story (#2230): a scene's shots and its play settings, as saved in the `shots` component. Pure functions: the saved format, where a
 * scene opens, and how an old scene's Starting View becomes shot 1.
 * Design: docs/shots.md. List operations on the shots: shot-model.js.
 *
 * story = { version, shots, autoStart, freeLook }
 *   autoStart  default false; freeLook default true
 */
import { DEFAULT_FOV_DEGREES } from './scene-camera-pose.js';
import {
  addShot,
  cleanShotLayers,
  normalizeCameraState,
  shotCameraState
} from './shot-model.js';

/** An unconverted scene's Starting View, shown and converted as shot 1. */
export const OPENING_SHOT_ID = 'opening-view';
const OPENING_SHOT_NAME = 'Opening view';

// Fields this version does not know stay as they are, at every level: an older
// tab must not erase what a newer version saved.
function readShot(raw, shots) {
  const { t = 0, cameraState, ...pose } = raw.poses[0];
  const [shot] = addShot(shots, {
    id: raw.id,
    name: raw.name,
    cameraState
  }).slice(-1);
  // Malformed entries are dropped, like malformed shots.
  const { layers: savedLayers, ...rest } = raw;
  const layers = cleanShotLayers(savedLayers);
  return {
    ...rest,
    ...shot,
    ...(Object.keys(layers).length && { layers }),
    poses: [
      {
        ...pose,
        t,
        cameraState: { ...cameraState, ...normalizeCameraState(cameraState) }
      },
      ...raw.poses.slice(1)
    ]
  };
}

// Scene data may be hand edited, so malformed shots are dropped.
function readShots(list) {
  return list.reduce((shots, raw) => {
    try {
      return [...shots, readShot(raw, shots)];
    } catch {
      return shots;
    }
  }, []);
}

/**
 * The saved story, or null when the scene has none, that is, when it is not
 * converted. A `shots` array marks a converted scene, even an empty one.
 */
export function parseStory(value) {
  let data = null;
  try {
    data = value ? JSON.parse(value) : null;
  } catch {
    // Unreadable: as if never saved, so it cannot fail a scene load.
  }
  if (!Array.isArray(data?.shots)) return null;
  // `captures` and `startAction` are only in scenes saved by the prototype.
  const { captures, startAction, ...rest } = data;
  return {
    version: 1,
    ...rest,
    shots: readShots(data.shots),
    autoStart: data.autoStart === true,
    freeLook: data.freeLook !== false
  };
}

/** The inverse of parseStory. Defaults are left out; `shots` never is. */
export function stringifyStory({ autoStart, freeLook, ...story }) {
  return JSON.stringify({
    ...story,
    ...(autoStart && { autoStart }),
    ...(freeLook === false && { freeLook })
  });
}

function openingShots(cameraState) {
  const { zoom } = cameraState;
  return addShot([], {
    id: OPENING_SHOT_ID,
    name: OPENING_SHOT_NAME,
    cameraState: {
      ...cameraState,
      zoom: zoom > 0 && zoom < 180 ? zoom : DEFAULT_FOV_DEGREES
    }
  });
}

/**
 * The story of any scene, converted or not, from one source or the other,
 * never a mix: the saved story, else the Starting View as shot 1.
 *
 * Reading changes nothing. An edit converts the scene by saving the edited
 * `story` and, in the same undo step, deleting the Starting View entity.
 *
 * @param {string} value the `shots` component's value
 * @param {Object|null} viewerStart the Starting View:
 *   { cameraState (world space), autoStart, freeLook }
 * @returns {{ converted: boolean, story: Object }}
 */
export function readStory(value, viewerStart = null) {
  const saved = parseStory(value);
  if (saved) return { converted: true, story: saved };
  return {
    converted: false,
    story: {
      version: 1,
      shots: viewerStart ? openingShots(viewerStart.cameraState) : [],
      autoStart: viewerStart?.autoStart === true,
      freeLook: viewerStart?.freeLook !== false
    }
  };
}

/** Where a scene opens: shot 1, else the last saved editor view, else null. */
export const openingCameraState = (story, editorCameraState = null) =>
  shotCameraState(story.shots[0]) || editorCameraState;

/**
 * What follows the last shot, or with fewer than two shots, what Start does.
 * `has`: { drive, fly } booleans. A car comes before a helicopter.
 */
export function endingFor(has) {
  if (has.drive) return 'drive';
  return has.fly ? 'fly' : 'explore';
}
