/* global describe, it */
import assert from 'node:assert/strict';
import { Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { depthMaterial } from '../../src/living/native/buildings.js';
import { CityOcclusion } from '../../src/living/occlusion.js';
import {
  treeInstances,
  treeDepth,
  treeMaterial
} from '../../src/living/native/trees.js';

describe('Living Cities contact shading', () => {
  it('warms both linear shader passes and restores the editor target on failure', () => {
    const ao = new CityOcclusion(depthMaterial);
    const previous = {};
    let target = previous;
    const materials = [];
    const renderer = {
      getRenderTarget: () => target,
      setRenderTarget: (value) => (target = value),
      compile(mesh) {
        assert.equal(target, ao.raw);
        return new Set([mesh.material]);
      }
    };
    ao.prepare(renderer, (list) => materials.push(...list));
    assert.deepEqual(materials, [ao.sample, ao.blur]);
    assert.equal(target, previous);
    renderer.compile = () => {
      throw Error('interrupted');
    };
    assert.throws(() => ao.prepare(renderer), /interrupted/);
    assert.equal(target, previous);
    ao.dispose();
  });

  it('uses the canopy depth shader and drops hidden trees', () => {
    const group = new Group();
    const mesh = new Mesh(treeInstances(new Int16Array(4)), treeMaterial);
    mesh.userData.cityCaster = 'tree';
    group.add(mesh);
    const ao = new CityOcclusion(depthMaterial, treeDepth);
    ao.collect([group]);
    assert.equal(ao.scene.children[0].material, treeDepth);
    assert.equal(ao.scene.children[0].geometry, mesh.geometry);
    mesh.visible = false;
    ao.collect([group]);
    assert.equal(ao.scene.children.length, 0);
    ao.dispose();
    mesh.geometry.dispose();
  });

  it('uses the world pose of a parented editor camera and restores the active target', () => {
    const parent = new Group();
    const camera = new PerspectiveCamera(20, 1.6, 0.01, 20000);
    parent.position.set(10, 0, -25);
    parent.rotation.y = 0.4;
    parent.add(camera);
    camera.position.set(0, 1771, 2427);
    camera.rotation.x = -Math.PI / 5;
    parent.updateMatrixWorld(true);
    const view = camera.matrixWorldInverse.clone();
    const projection = camera.projectionMatrix.clone();
    const original = {};
    let target = original;
    let passes = 0;
    const renderer = {
      domElement: { width: 1440, height: 900 },
      getRenderTarget: () => target,
      setRenderTarget: (next) => {
        target = next;
      },
      clear() {},
      render() {
        passes++;
      }
    };
    const ao = new CityOcclusion(depthMaterial);
    ao.update(renderer, camera, [], false, 3000);
    assert.equal(passes, 3);
    assert.equal(target, original);
    assert(ao.camera.matrixWorldInverse.equals(view));
    assert(camera.projectionMatrix.equals(projection));
    assert.equal(camera.near, 0.01);
    assert.equal(ao.filtered.width, 720);
    ao.update(renderer, camera, [], false, 3000);
    assert.equal(passes, 3);
    parent.position.x += 15;
    parent.updateMatrixWorld(true);
    ao.update(renderer, camera, [], false, 3000);
    assert.equal(passes, 6);
    assert(ao.camera.matrixWorldInverse.equals(camera.matrixWorldInverse));
    const point = new Vector3().setFromMatrixPosition(ao.camera.matrixWorld);
    assert.equal(point.x, camera.getWorldPosition(new Vector3()).x);
    ao.update(renderer, camera, [], true, 3000);
    assert.equal(passes, 9);
    renderer.render = () => {
      throw Error('interrupted pass');
    };
    assert.throws(
      () => ao.update(renderer, camera, [], true, 3000),
      /interrupted/
    );
    assert.equal(target, original);
    ao.dispose();
  });
});
