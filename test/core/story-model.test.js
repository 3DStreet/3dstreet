/* global describe, it */
import assert from 'assert';
import {
  OPENING_SHOT_ID,
  endingFor,
  openingCameraState,
  parseStory,
  readStory,
  stringifyStory
} from '../../src/tested/story-model.js';
import {
  addShot,
  duplicateShot,
  moveShot,
  removeShot,
  updateShot
} from '../../src/tested/shot-model.js';

const view = (x, zoom = 50) => ({
  position: { x, y: 1.5, z: 0 },
  rotation: { x: 0, y: 0, z: 0 },
  zoom
});
const shot = (id, x = 0) => ({
  id,
  name: `Name ${id}`,
  poses: [{ t: 0, cameraState: view(x) }]
});
const viewerStart = {
  cameraState: view(7, 35),
  autoStart: true,
  freeLook: false
};
const saved = (story) => JSON.parse(stringifyStory(story));

describe('story-model: saved format', () => {
  it('saves only what differs from the defaults', () => {
    const value = JSON.stringify({ version: 1, shots: [shot('a')] });
    assert.strictEqual(stringifyStory(parseStory(value)), value);
    const full = {
      version: 1,
      shots: [shot('a')],
      autoStart: true,
      freeLook: false
    };
    assert.deepStrictEqual(saved(parseStory(JSON.stringify(full))), full);
  });

  it('keeps settings without shots, and an empty list', () => {
    const { story } = readStory('');
    assert.deepStrictEqual(saved(story), { version: 1, shots: [] });
    assert.deepStrictEqual(saved({ ...story, autoStart: true }), {
      version: 1,
      shots: [],
      autoStart: true
    });
  });

  it('keeps fields it does not know, through edits too', () => {
    const future = {
      version: 2,
      shots: [
        {
          ...shot('a'),
          hold: 5,
          caption: { headline: 'x' },
          poses: [
            { t: 0, ease: 'in', cameraState: { ...view(0), roll: 1 } },
            { t: 4, cameraState: view(9) }
          ]
        },
        shot('b')
      ],
      ending: 'swim',
      chapters: [1]
    };
    const story = parseStory(JSON.stringify(future));
    assert.deepStrictEqual(saved(story), future);

    let shots = updateShot(story.shots, 'a', { name: 'New' });
    shots = moveShot(duplicateShot(shots, 'a', 'c'), 'b', 0);
    assert.deepStrictEqual(shots[1], { ...future.shots[0], name: 'New' });
    assert.deepStrictEqual(shots[2], {
      ...future.shots[0],
      id: 'c',
      name: 'New copy'
    });
  });

  it('reads shot layers, dropping malformed entries', () => {
    const saved = JSON.stringify({
      shots: [
        { ...shot('a'), layers: { tiles: true, splat: false, bad: 'yes' } },
        { ...shot('b'), layers: { bad: 1 } },
        { ...shot('c'), layers: 'nope' }
      ]
    });
    const { shots } = parseStory(saved);
    assert.deepStrictEqual(shots[0].layers, { tiles: true, splat: false });
    assert.ok(!('layers' in shots[1]));
    assert.ok(!('layers' in shots[2]));
    const again = parseStory(stringifyStory(parseStory(saved)));
    assert.deepStrictEqual(again.shots, shots);
  });

  it('drops malformed and repeated shots', () => {
    const bad = [null, {}, { id: 'x' }, { id: 'y', poses: [] }, shot('a')];
    const value = JSON.stringify({ shots: [shot('a'), ...bad] });
    assert.deepStrictEqual(parseStory(value).shots, [shot('a')]);
  });

  it('drops what only the prototype saved', () => {
    const value = JSON.stringify({
      shots: [],
      captures: {},
      startAction: 'drive'
    });
    assert.deepStrictEqual(saved(parseStory(value)), { version: 1, shots: [] });
  });
});

describe('story-model: old scenes', () => {
  it('shows the Starting View as shot 1, with its settings', () => {
    for (const value of ['', undefined, '{oops', '{}', '{"shots":1}']) {
      const { converted, story } = readStory(value, viewerStart);
      assert.strictEqual(converted, false);
      assert.deepStrictEqual(
        story.shots.map((s) => s.id),
        [OPENING_SHOT_ID]
      );
      assert.deepStrictEqual(openingCameraState(story, view(1)), view(7, 35));
      assert.strictEqual(story.autoStart, true);
      assert.strictEqual(story.freeLook, false);
    }
  });

  it('opens at the last editor view without a Starting View', () => {
    const { converted, story } = readStory('');
    assert.strictEqual(converted, false);
    assert.deepStrictEqual(openingCameraState(story, view(1)), view(1));
    assert.strictEqual(openingCameraState(story), null);
  });

  it('converts by saving the edited story, under the same shot id', () => {
    const { story } = readStory('', viewerStart);
    const shots = addShot(story.shots, { id: 'b', cameraState: view(2) });
    // The entity is passed again, as if it had been left in the scene.
    const after = readStory(stringifyStory({ ...story, shots }), viewerStart);
    assert.strictEqual(after.converted, true);
    assert.deepStrictEqual(after.story, { ...story, shots });
    assert.strictEqual(after.story.shots[0].id, OPENING_SHOT_ID);
  });

  it('does not bring back a deleted opening view or its settings', () => {
    const { story } = readStory('', viewerStart);
    const value = stringifyStory({
      ...story,
      shots: removeShot(story.shots, OPENING_SHOT_ID),
      autoStart: false,
      freeLook: true
    });
    const after = readStory(value, viewerStart);
    assert.strictEqual(after.converted, true);
    assert.deepStrictEqual(openingCameraState(after.story, view(1)), view(1));
    assert.strictEqual(after.story.autoStart, false);
    assert.strictEqual(after.story.freeLook, true);
  });

  it('replaces a field of view no camera can have', () => {
    const { story } = readStory('', { cameraState: view(7, 180) });
    assert.deepStrictEqual(openingCameraState(story), view(7, 50));
  });
});

describe('story-model: ending', () => {
  it('is the car, else the helicopter, else nothing', () => {
    assert.strictEqual(endingFor({ drive: true, fly: true }), 'drive');
    assert.strictEqual(endingFor({ drive: false, fly: true }), 'fly');
    assert.strictEqual(endingFor({ drive: false, fly: false }), 'explore');
  });
});
