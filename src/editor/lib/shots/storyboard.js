import useStore from '@/store';
import { stringifyStoryboard } from '@/tested/shot-model.js';

/**
 * Change the scene's shots, their captures or the start action in the `shots`
 * component (src/aframe-components/shots.js), which mirrors them into the
 * store. What is not passed stays as it is.
 */
export function writeStoryboard(changes) {
  const el = document.getElementById('street-container');
  if (!el) return;
  const { shots, shotCaptures, startAction } = useStore.getState();
  const value = stringifyStoryboard({
    shots,
    captures: shotCaptures,
    startAction,
    ...changes
  });
  if (value) el.setAttribute('shots', value);
  else el.removeAttribute('shots');
}
