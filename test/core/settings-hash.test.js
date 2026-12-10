/* global describe, it */

import assert from 'assert';
import {
  parseSettingsHash,
  settingsHash
} from '../../src/tested/settings-hash.js';

describe('settings-hash', function () {
  it('opens Account, Profile or a team', function () {
    assert.deepStrictEqual(parseSettingsHash('#/modal/settings/account'), {
      id: 'account'
    });
    assert.deepStrictEqual(parseSettingsHash('#/modal/settings/profile'), {
      id: 'profile'
    });
    assert.deepStrictEqual(
      parseSettingsHash('#/modal/settings/team/example-team'),
      { id: 'team', orgId: 'example-team' }
    );
  });

  it('sends older and unknown links to Account or the team page', function () {
    assert.deepStrictEqual(
      parseSettingsHash('#/modal/settings/billing/example-team'),
      { id: 'team', orgId: 'example-team' }
    );
    for (const hash of [
      '#/modal/settings',
      '#/modal/settings/billing',
      '#/modal/settings/billing?session=1',
      '#/modal/settings/nope',
      '#/modal/settings/team',
      '#/modal/settings/teams',
      '#/modal/profile'
    ]) {
      assert.deepStrictEqual(parseSettingsHash(hash), { id: 'account' });
    }
  });

  it('ignores other hashes', function () {
    assert.strictEqual(parseSettingsHash(''), null);
    assert.strictEqual(parseSettingsHash('#/scenes/abc'), null);
    assert.strictEqual(parseSettingsHash('#/modal/settingsx'), null);
  });

  it('round-trips', function () {
    for (const section of [
      { id: 'account' },
      { id: 'profile' },
      { id: 'team', orgId: 'org 1/2' }
    ]) {
      assert.deepStrictEqual(parseSettingsHash(settingsHash(section)), section);
    }
    assert.strictEqual(
      settingsHash({ id: 'billing', orgId: 'x' }),
      '#/modal/settings/team/x'
    );
    assert.strictEqual(
      settingsHash({ id: 'billing' }),
      '#/modal/settings/account'
    );
  });
});
