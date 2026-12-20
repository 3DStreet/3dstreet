/* global describe, it */
import assert from 'assert';
import {
  addShot,
  duplicateShot,
  moveShot,
  removeShot,
  sameCameraState,
  shotCameraState,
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

  it('rejects an unknown id', () => {
    assert.throws(() => removeShot(three(), 'nope'), /not found/);
  });
});
