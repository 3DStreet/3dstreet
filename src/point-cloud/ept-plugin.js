/**
 * 3d-tiles-renderer plugin for Entwine Point Tiles (#2263), modeled on the
 * library's PotreePlugin.
 *
 * It presents the EPT octree as an additive 3D Tiles tileset whose geometric
 * error is each level's point spacing. The library does the rest, as it does
 * for Google 3D Tiles: which nodes the camera needs, download order, the
 * memory-limited cache and unloading, and (PointCloudEffectsPlugin) drawing
 * the points, each sized by the finest node loaded around it.
 *
 * Tiles are added as soon as a hierarchy file lists them, several levels at a
 * time, so the library can go straight for the detail a camera needs. Files
 * for deeper branches are read when the camera gets there.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Matrix4,
  Points,
  PointsMaterial,
  Vector3
} from 'three';
import { PointCloudEffectsPlugin } from '3d-tiles-renderer/plugins';
import {
  createToScene,
  EptHierarchy,
  keyName,
  nodeBox,
  octantPath,
  parseEptMetadata,
  parseKey
} from '../tested/ept.js';
import { createSceneFrame } from '../tested/geo-reference.js';
import { EptDecoder } from './ept-decoder.js';

const EXTENSION = 'ept';
const _matrix = new Matrix4();

const keyFromUri = (uri) => parseKey(uri.split('/').pop().split('.')[0]);
const length = (v) => Math.hypot(v[0], v[1], v[2]);

export class EptPlugin extends PointCloudEffectsPlugin {
  /**
   * @param {object} options PointCloudEffectsPlugin options, plus:
   * @param {string} options.crs the CRS the data must be in
   * @param {object} options.origin createSceneFrame argument
   * @param {number} options.geoidHeight added to the source's heights
   * @param {(node, center) => Uint8Array} options.colorize vertex colours of a
   *   decoded node
   * @param {(ground) => void} [options.onGround] told the ground point nearest
   *   the origin in each decoded node
   */
  constructor({ crs, origin, geoidHeight, colorize, onGround, ...options }) {
    super({ adaptivePointSize: true, ...options });
    this.name = 'EPT_PLUGIN';
    // Before the default handlers of `fetchData` and `loadRootTileset`.
    this.priority = -1000;
    this.crs = crs;
    this.toScene = createToScene(crs, createSceneFrame(origin), geoidHeight);
    this.colorize = colorize;
    this.onGround = onGround;
    this.decoder = new EptDecoder({ crs, origin, geoidHeight });
    this.meta = null;
    this.hierarchy = null;
    // Tiles whose branch is listed in a file not read yet, by node name.
    this.splitTiles = new Map();
    this.baseUrl = '';
  }

  dispose() {
    super.dispose();
    this.decoder.dispose();
  }

  async fetchOk(path, options) {
    const url = this.baseUrl + path;
    const response = await fetch(url, options ?? this.tiles.fetchOptions);
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
    return response;
  }

  async loadRootTileset() {
    const { tiles } = this;
    const url = new URL(tiles.rootURL, window.location.href).href;
    this.baseUrl = url.slice(0, url.lastIndexOf('/') + 1);
    this.meta = parseEptMetadata(await (await this.fetchOk('ept.json')).json());
    if (this.meta.crs !== this.crs) {
      throw new Error(`Expected ${this.crs}, the data is ${this.meta.crs}`);
    }
    this.hierarchy = new EptHierarchy(async (key) =>
      (await this.fetchOk(`ept-hierarchy/${key}.json`)).json()
    );
    const rootKey = { d: 0, x: 0, y: 0, z: 0 };
    await this.hierarchy.loadFile(keyName(rootKey));

    const { halfAxes } = nodeBox(this.meta, rootKey, this.toScene);
    const spacing = (2 * length(halfAxes[0])) / this.meta.span;
    const tileset = {
      asset: { version: '1.1' },
      geometricError: Infinity,
      root: this.createTile(rootKey, spacing)
    };
    await tiles.preprocessTileset(tileset, url);
    return tileset;
  }

  createTile(key, geometricError) {
    const { center, halfAxes } = nodeBox(this.meta, key, this.toScene);
    const tile = {
      refine: 'ADD',
      geometricError,
      boundingVolume: { box: [...center, ...halfAxes.flat()] },
      content: { uri: `${keyName(key)}.${EXTENSION}` },
      children: []
    };
    if (this.hierarchy.isSplit(keyName(key))) {
      this.splitTiles.set(keyName(key), tile);
    } else {
      this.addChildren(tile, key);
    }
    return tile;
  }

  addChildren(tile, key) {
    for (const child of this.hierarchy.children(key)) {
      tile.children.push(this.createTile(child, tile.geometricError / 2));
    }
  }

  fetchData(uri, options) {
    if (!uri.endsWith(`.${EXTENSION}`)) return null;
    return this.fetchNode(keyName(keyFromUri(uri)), options);
  }

  async fetchNode(name, options) {
    // A node with no points of its own has no file, but can have children.
    const count = await this.hierarchy.count(name);
    const splitTile = this.splitTiles.get(name);
    if (splitTile) {
      this.splitTiles.delete(name);
      this.addChildren(splitTile, parseKey(name));
    }
    if (!count) return new ArrayBuffer(4);
    const response = await this.fetchOk(`ept-data/${name}.laz`, options);
    return response.arrayBuffer();
  }

  parseToMesh(buffer, tile, extension, uri) {
    return extension === EXTENSION
      ? this.buildPoints(buffer, tile, keyFromUri(uri))
      : null;
  }

  async buildPoints(buffer, tile, key) {
    const center = tile.boundingVolume.box.slice(0, 3);
    const node =
      buffer.byteLength > 4
        ? await this.decoder.decode(buffer, center)
        : {
            count: 0,
            positions: new Float32Array(0),
            intensities: new Uint16Array(0),
            classes: new Uint8Array(0),
            ground: null
          };
    if (node.ground) this.onGround?.(node.ground);

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(node.positions, 3));
    // The base class swaps in its own point material.
    const points = new Points(
      geometry,
      new PointsMaterial({ vertexColors: true, size: tile.geometricError })
    );
    points.name = keyName(key);
    points.position.fromArray(center);
    points.userData.eptNode = node;
    // Millions of points: never test them against a pointer or a ground ray.
    points.raycast = () => {};
    this.recolorPoints(points);

    return points;
  }

  recolorPoints(points) {
    const colors = this.colorize(points.userData.eptNode, points.position);
    points.geometry.setAttribute('color', new BufferAttribute(colors, 3, true));
  }

  /** Colour every loaded node again, after `colorize` changed its mind. */
  recolor() {
    this.tiles?.forEachLoadedModel((points) => this.recolorPoints(points));
  }

  processTileModel(points, tile) {
    super.processTileModel(points, tile);
    // Where a point is in the octree, which its size is looked up by. The base
    // class derives it from the root's box; the node's own box stays exact
    // across a whole city (see nodeBox).
    const { d, x, y, z } = keyFromUri(tile.content.uri);
    const axes = [3, 6, 9].map((i) =>
      new Vector3().fromArray(tile.boundingVolume.box, i)
    );
    const size = 1 / 2 ** d;
    points.material.nodeTransform
      .makeScale(size / 2, size / 2, size / 2)
      .setPosition((x + 0.5) * size, (y + 0.5) * size, (z + 0.5) * size)
      .multiply(_matrix.makeBasis(...axes).invert());
  }

  getAdaptiveSizeRoot(tile) {
    return tile.content?.uri?.endsWith(`.${EXTENSION}`)
      ? this.tiles.root
      : null;
  }

  getAdaptiveSizeOctant(tile) {
    return tile.content ? octantPath(keyFromUri(tile.content.uri)) : null;
  }
}
