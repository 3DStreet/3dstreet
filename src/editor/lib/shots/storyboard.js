import { stringifyStoryboard } from '@/tested/shot-model.js';

/**
 * Write the scene's shots and their captures to the `shots` component
 * (src/aframe-components/shots.js), which mirrors them into the store.
 */
export function writeStoryboard(board) {
  const el = document.getElementById('street-container');
  if (!el) return;
  const value = stringifyStoryboard(board);
  if (value) el.setAttribute('shots', value);
  else el.removeAttribute('shots');
}
