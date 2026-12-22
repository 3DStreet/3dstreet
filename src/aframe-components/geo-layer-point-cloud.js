/* global AFRAME */
/**
 * `point-cloud` layer kind for `geo-layer` (#2263): a lidar survey published
 * as Entwine Point Tiles, streamed coarse to fine around the street-geo origin
 * by src/point-cloud/ept.worker.js.
 *
 * What loads is a circle around the origin with a point budget, not what the
 * camera sees: the detail is fixed once loaded. View-dependent streaming is a
 * follow-up (docs/geo-data-layers.md).
 */
import { colorPoints, DETAIL_POINT_BUDGETS } from '../tested/ept.js';
import { resolveVerticalAnchor } from '../tested/terrain-grid.js';
import { sourceCovers } from '../tested/geo-data-sources.js';
import { applyReferenceLayerOpacity } from '../tested/transparent-layering.js';

const THREE = AFRAME.THREE;

export function buildPointCloud(source, geo, options) {
  if (!sourceCovers(source, geo.longitude, geo.latitude)) {
    return { object: null, info: { status: 'outside' } };
  }
  const anchor = resolveVerticalAnchor(geo);
  let settings = { ...options };
  // Without an elevation, the survey's own ground at the origin goes to y = 0,
  // refined as nearer ground points arrive.
  let ground = null;

  const group = new THREE.Group();
  group.name = 'geo-layer point-cloud';
  const material = new THREE.PointsMaterial({
    size: settings.pointSize,
    vertexColors: true
  });

  const recolor = (points) => {
    points.geometry.setAttribute(
      'color',
      new THREE.BufferAttribute(
        colorPoints(points.userData.node, settings.colorBy, group.position.y),
        3,
        true
      )
    );
  };

  const addNode = ({ key, positions, intensities, classes, ground: near }) => {
    if (
      anchor.mode === 'self' &&
      near &&
      !(near.distance >= ground?.distance)
    ) {
      const moved = !ground || Math.abs(near.height - ground.height) > 0.5;
      ground = near;
      group.position.y = -near.height;
      if (moved) group.children.forEach(recolor);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.computeBoundingSphere();
    const points = new THREE.Points(geometry, material);
    points.name = key;
    points.userData.node = { positions, intensities, classes };
    // Millions of points: never test them against a pointer or a ground ray.
    points.raycast = () => {};
    recolor(points);
    if (settings.opacity > 0) {
      applyReferenceLayerOpacity(points, settings.opacity / 100);
    }
    group.add(points);
  };

  const worker = new Worker(
    new URL('../point-cloud/ept.worker.js', import.meta.url)
  );
  let settle;
  const ready = new Promise((resolve, reject) => {
    settle = resolve;
    worker.onmessage = ({ data }) => {
      if (data.type === 'node') addNode(data);
      else if (data.type === 'done') {
        if (data.failed) {
          console.warn(
            `geo-layer: ${data.failed} parts of ${source.id} did not load`,
            data.message
          );
        }
        resolve({ nodes: data.nodes, failed: data.failed });
      } else reject(new Error(data.message));
    };
    worker.onerror = (event) =>
      reject(new Error(event.message || 'point cloud worker error'));
  }).finally(() => worker.terminate());

  worker.postMessage({
    baseUrl: source.baseUrl,
    crs: source.crs,
    longitude: geo.longitude,
    latitude: geo.latitude,
    radius: settings.radius,
    budget:
      DETAIL_POINT_BUDGETS[settings.detail] || DETAIL_POINT_BUDGETS.medium,
    frameEllipsoidalHeight: anchor.frameEllipsoidalHeight,
    geoidHeight: anchor.geoidHeight
  });

  return {
    object: group,
    info: { status: 'ok', anchor: anchor.mode },
    ready,
    restyle(data) {
      const colorChanged = data.colorBy !== settings.colorBy;
      settings = { ...data };
      material.size = settings.pointSize;
      if (colorChanged) group.children.forEach(recolor);
    },
    cancel() {
      worker.terminate();
      settle({ cancelled: true });
    }
  };
}

export const pointCloudKind = {
  load: async (source) => source,
  build: buildPointCloud
};
