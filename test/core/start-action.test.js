/* global describe, it */
const assert = require('assert');
const {
  resolveStartAction,
  startActionOptions
} = require('../../src/tested/start-action.js');

describe('start-action', () => {
  const all = { shots: true, drive: true, fly: true };

  it('keeps the old rules, and ignores shots, when nothing was chosen', () => {
    assert.strictEqual(resolveStartAction('', all), 'drive');
    assert.strictEqual(resolveStartAction('', { fly: true }), 'fly');
    assert.strictEqual(resolveStartAction('', { shots: true }), 'explore');
    assert.strictEqual(resolveStartAction(undefined, {}), 'explore');
  });

  it('follows the choice while the scene supports it', () => {
    for (const action of ['explore', 'shots', 'drive', 'fly']) {
      assert.strictEqual(resolveStartAction(action, all), action);
    }
    assert.strictEqual(resolveStartAction('shots', { drive: true }), 'drive');
    assert.strictEqual(resolveStartAction('fly', {}), 'explore');
    assert.deepStrictEqual(startActionOptions({ fly: true }), [
      'explore',
      'fly'
    ]);
  });
});
