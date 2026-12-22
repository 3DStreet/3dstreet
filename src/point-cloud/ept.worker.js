/**
 * Web Worker for EPT point-cloud layers (#2263): walks the octree, downloads
 * and decodes LAZ nodes, and hands the main thread points already in scene
 * space. One worker per built layer; terminating it cancels the load.
 *
 * IMPORTANT: nothing in this worker graph may import 'three' (it is
 * externalized to the page's A-Frame global, which a worker does not have).
 *
 * Message in:   { baseUrl, crs, longitude, latitude, radius, budget,
 *                 frameEllipsoidalHeight, geoidHeight }
 * Messages out: { type: 'node', key, count, positions, intensities, classes,
 *                 ground }
 *               { type: 'done', nodes, failed }
 *               { type: 'error', message }
 */
import { createLazPerf } from 'laz-perf/lib/worker/index.js';
import { createSceneFrame } from '../tested/geo-reference.js';
import {
  decodeLazNode,
  parseEptMetadata,
  planNodes,
  projectedCircle
} from '../tested/ept.js';

const WASM_URL = new URL('laz-perf/lib/worker/laz-perf.wasm', import.meta.url)
  .href;
const MAX_DOWNLOADS = 6;
const ATTEMPTS = 3;

async function fetchOk(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
      const error = new Error(`HTTP ${response.status} for ${url}`);
      // Only a busy server is worth asking again.
      error.permanent = response.status < 500 && response.status !== 429;
      throw error;
    } catch (err) {
      if (err.permanent || attempt >= ATTEMPTS) throw err;
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }
}

async function load(options) {
  const { baseUrl, longitude, latitude, radius, budget, geoidHeight } = options;
  const json = async (path) => (await fetchOk(baseUrl + path)).json();
  const [metadata, lazPerf] = await Promise.all([
    json('ept.json').then(parseEptMetadata),
    createLazPerf({ locateFile: () => WASM_URL })
  ]);
  if (metadata.crs !== options.crs) {
    throw new Error(`Expected ${options.crs}, the data is ${metadata.crs}`);
  }
  const circle = projectedCircle(metadata.crs, longitude, latitude, radius);
  const place = {
    crs: metadata.crs,
    circle,
    geoidHeight,
    frame: createSceneFrame({
      longitude,
      latitude,
      ellipsoidalHeight: options.frameEllipsoidalHeight
    })
  };

  let nodes = 0;
  let failed = 0;
  let lastError = null;
  const active = new Set();
  const loadNode = async ({ key }) => {
    try {
      const response = await fetchOk(`${baseUrl}ept-data/${key}.laz`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const node = decodeLazNode(lazPerf, bytes, place);
      nodes++;
      if (!node.count) return;
      self.postMessage({ type: 'node', key, ...node }, [
        node.positions.buffer,
        node.intensities.buffer,
        node.classes.buffer
      ]);
    } catch (err) {
      // Levels are additive: a missing node only leaves its area coarser.
      failed++;
      lastError = err;
    }
  };

  const plan = planNodes(metadata, circle, budget, (key) =>
    json(`ept-hierarchy/${key}.json`)
  );
  for await (const batch of plan) {
    for (const node of batch) {
      const task = loadNode(node).finally(() => active.delete(task));
      active.add(task);
      if (active.size >= MAX_DOWNLOADS) await Promise.race(active);
    }
  }
  await Promise.all(active);
  if (failed && !nodes) throw lastError;
  self.postMessage({
    type: 'done',
    nodes,
    failed,
    message: lastError?.message
  });
}

self.onmessage = ({ data }) => {
  load(data).catch((err) => {
    self.postMessage({ type: 'error', message: err.message });
  });
};
