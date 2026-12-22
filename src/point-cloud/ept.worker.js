/**
 * Web Worker that decodes EPT point-cloud nodes (#2263): LAZ to points in
 * scene space, off the main thread.
 *
 * IMPORTANT: nothing in this worker graph may import 'three' (it is
 * externalized to the page's A-Frame global, which a worker does not have).
 *
 * Messages in:  { type: 'init', crs, origin, geoidHeight } once, then
 *               { type: 'decode', id, buffer, center }
 * Messages out: { id, node } or { id, message }
 */
import { createLazPerf } from 'laz-perf/lib/worker/index.js';
import { createSceneFrame } from '../tested/geo-reference.js';
import { createToScene, decodeLazNode } from '../tested/ept.js';

const WASM_URL = new URL('laz-perf/lib/worker/laz-perf.wasm', import.meta.url)
  .href;

const lazPerfReady = createLazPerf({ locateFile: () => WASM_URL });
let toScene = null;

self.onmessage = async ({ data }) => {
  if (data.type === 'init') {
    toScene = createToScene(
      data.crs,
      createSceneFrame(data.origin),
      data.geoidHeight
    );
    return;
  }
  const { id, buffer, center } = data;
  try {
    const node = decodeLazNode(
      await lazPerfReady,
      new Uint8Array(buffer),
      toScene,
      center
    );
    self.postMessage({ id, node }, [
      node.positions.buffer,
      node.intensities.buffer,
      node.classes.buffer
    ]);
  } catch (err) {
    self.postMessage({ id, message: err.message });
  }
};
