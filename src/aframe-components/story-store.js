import useStore from '../store.js';
import { readStory } from '../tested/story-model.js';
import { viewerStartCameraState } from './play/viewer-start-pose.js';

const savedValue = () =>
  document.getElementById('street-container')?.getAttribute('shots') || '';

/**
 * Mirror the scene's story (#2230, docs/shots.md) into the store: the `shots`
 * component's, else the old Starting View as shot 1. Run whenever either
 * changes. Only reads the scene.
 *
 * @param {string} [value] the `shots` value, when the attribute is not current
 * @param {Element} [without] a Starting View that is being removed
 */
export function refreshStory({ value = savedValue(), without = null } = {}) {
  const el = [...document.querySelectorAll('[viewer-start]')].find(
    (e) => e !== without
  );
  const { converted, story } = readStory(
    value,
    el?.hasLoaded && el.components?.['viewer-start']
      ? {
          cameraState: viewerStartCameraState(el),
          autoStart: el.components['viewer-start'].data.autoStart,
          freeLook: el.components['viewer-start'].data.freeLook
        }
      : null
  );
  // Its pose is real only once it has loaded, which refreshes again.
  if (!converted && el && !el.hasLoaded) return;
  useStore.setState({ story, storyConverted: converted });
}
