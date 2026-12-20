/**
 * The Story (#2230): a scene's shots, what follows them, and its play settings,
 * as saved in the `shots` component. Pure functions: the saved format, where a
 * scene opens, and how an old scene's Starting View becomes shot 1.
 * Design: docs/shots.md. List operations on the shots: shot-model.js.
 *
 * story = { version, shots, ending, autoStart, freeLook }
 *   ending     'explore' | 'drive' | 'fly', or '' when the author picked none
 *   autoStart  default false; freeLook default true
 */
import { DEFAULT_FOV_DEGREES } from './scene-camera-pose.js';
import {
  addShot,
  normalizeCameraState,
  shotCameraState
} from './shot-model.js';

export const ENDINGS = ['explore', 'drive', 'fly'];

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
  return {
    ...raw,
    ...shot,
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
    ending: data.ending || endingOfStartAction(startAction),
    autoStart: data.autoStart === true,
    freeLook: data.freeLook !== false
  };
}

function endingOfStartAction(startAction) {
  if (!startAction) return '';
  return ENDINGS.includes(startAction) ? startAction : 'explore';
}

/** The inverse of parseStory. Defaults are left out; `shots` never is. */
export function stringifyStory({ ending, autoStart, freeLook, ...story }) {
  return JSON.stringify({
    ...story,
    ...(ending && { ending }),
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
      ending: '',
      autoStart: viewerStart?.autoStart === true,
      freeLook: viewerStart?.freeLook !== false
    }
  };
}

/** Where a scene opens: shot 1, else the last saved editor view, else null. */
export const openingCameraState = (story, editorCameraState = null) =>
  shotCameraState(story.shots[0]) || editorCameraState;

/** The endings a scene supports. `has`: { drive, fly } booleans. */
export const endingOptions = (has) =>
  ENDINGS.filter((ending) => ending === 'explore' || has[ending]);

/**
 * What follows the last shot. Without a choice, or with one the scene does not
 * support (its car was deleted), the rule from before the choice existed.
 */
export function resolveEnding(ending, has) {
  if (endingOptions(has).includes(ending)) return ending;
  if (has.drive) return 'drive';
  return has.fly ? 'fly' : 'explore';
}
