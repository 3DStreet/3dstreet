/* global describe, it */
import assert from 'assert';
import {
  addShot,
  duplicateShot,
  moveShot,
  addCapture,
  parseStoryboard,
  pruneCaptures,
  stringifyStoryboard,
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

  it('round-trips through JSON and drops malformed shots', () => {
    const shots = three();
    const captures = addCapture({}, 'a', { assetId: 'x' });
    const board = { shots, captures, startAction: 'shots' };
    assert.deepStrictEqual(parseStoryboard(stringifyStoryboard(board)), board);
    assert.strictEqual(
      ids(
        parseStoryboard(
          JSON.stringify({ shots: [shots[0], { id: 'bad' }, shots[0], null] })
        ).shots
      ),
      'a'
    );
    const empty = { shots: [], captures: {}, startAction: '' };
    assert.deepStrictEqual(parseStoryboard('{oops'), empty);
    assert.deepStrictEqual(parseStoryboard(undefined), empty);
    assert.strictEqual(stringifyStoryboard(empty), '');
    assert.deepStrictEqual(
      parseStoryboard(stringifyStoryboard({ ...empty, startAction: 'drive' })),
      { ...empty, startAction: 'drive' }
    );
    assert.strictEqual(parseStoryboard('{"startAction":"x"}').startAction, '');
  });

  it('keeps captures newest first, once each, and prunes deleted shots', () => {
    let captures = addCapture({}, 'a', { assetId: '1' });
    captures = addCapture(captures, 'a', { assetId: '2' });
    captures = addCapture(captures, 'a', { assetId: '1' });
    assert.deepStrictEqual(
      captures.a.map((c) => c.assetId),
      ['1', '2']
    );
    assert.deepStrictEqual(
      pruneCaptures({ shots: removeShot(three(), 'a'), captures }),
      {}
    );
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
