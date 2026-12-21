/* global describe, it */
import assert from 'assert';
import {
  addShot,
  duplicateShot,
  moveShot,
  removeShot,
  sameCameraState,
  shotCameraState,
  shotLayers,
  updateShot
} from '../../src/tested/shot-model.js';

const view = (x) => ({
  position: { x, y: 1.5, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  zoom: 50
});
const three = () =>
  ['a', 'b', 'c'].reduce(
    (shots, id, i) => addShot(shots, { id, cameraState: view(i) }),
    []
  );
const ids = (shots) => shots.map((s) => s.id).join('');

describe('shot-model', () => {
  it('adds in order with unique default names', () => {
    const shots = removeShot(three(), 'a');
    const next = addShot(shots, { id: 'd', cameraState: view(3) });
    assert.deepStrictEqual(
      next.map((s) => s.name),
      ['Shot 2', 'Shot 3', 'Shot 4']
    );
  });

  it('moves a shot to its final index, clamped', () => {
    assert.strictEqual(ids(moveShot(three(), 'a', 1)), 'bac');
    assert.strictEqual(ids(moveShot(three(), 'a', 99)), 'bca');
    assert.strictEqual(ids(moveShot(three(), 'c', 0)), 'cab');
  });

  it('updates and duplicates without touching the source list', () => {
    const shots = three();
    const copied = duplicateShot(shots, 'a', 'z');
    const edited = updateShot(copied, 'a', { cameraState: view(9) });
    assert.strictEqual(ids(edited), 'azbc');
    assert.strictEqual(shotCameraState(edited[0]).position.x, 9);
    assert.strictEqual(shotCameraState(edited[1]).position.x, 0);
    assert.deepStrictEqual(shots, three());
  });

  it('keeps what a newer version saved with the pose when the view changes', () => {
    const shots = three();
    shots[0].poses = [{ ...shots[0].poses[0], hold: 4 }, { t: 2 }];
    const [first] = updateShot(shots, 'a', { cameraState: view(9) });
    assert.deepStrictEqual(first.poses, [
      { t: 0, hold: 4, cameraState: view(9) },
      { t: 2 }
    ]);
  });

  it('compares views with wrapped angles', () => {
    const turned = view(0);
    turned.rotation.y = 2 * Math.PI;
    assert.ok(sameCameraState(view(0), turned));
    assert.ok(!sameCameraState(view(0), view(0.01)));
  });

  it('shows, hides and stops setting layers, leaving the field out when empty', () => {
    let shots = updateShot(three(), 'a', {
      layers: { tiles: true, splat: false }
    });
    assert.deepStrictEqual(shotLayers(shots[0]), { tiles: true, splat: false });
    shots = updateShot(shots, 'a', { layers: { splat: true } });
    assert.deepStrictEqual(shotLayers(shots[0]), { tiles: true, splat: true });
    shots = updateShot(shots, 'a', { layers: { tiles: null, splat: null } });
    assert.ok(!('layers' in shots[0]));
    assert.deepStrictEqual(shotLayers(shots[1]), {});
  });

  it('copies layers with the shot, and keeps them through a view change', () => {
    const shots = updateShot(three(), 'a', { layers: { splat: false } });
    const copied = duplicateShot(shots, 'a', 'z');
    assert.deepStrictEqual(shotLayers(copied[1]), { splat: false });
    const moved = updateShot(copied, 'z', { cameraState: view(5) });
    assert.deepStrictEqual(shotLayers(moved[1]), { splat: false });
  });

  it('refuses a layer value other than true, false or null', () => {
    assert.throws(
      () => updateShot(three(), 'a', { layers: { splat: 'off' } }),
      /true, false or null/
    );
    assert.throws(() => updateShot(three(), 'a', { layers: [] }), /object/);
  });

  it('rejects an unknown id', () => {
    assert.throws(() => removeShot(three(), 'nope'), /not found/);
  });
});
