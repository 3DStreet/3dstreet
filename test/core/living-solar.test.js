/* global describe, it */
import assert from 'node:assert/strict';
import {
  cityInstant,
  cityTime,
  foliageAtDate,
  sunAtTime
} from '../../src/living/solar.js';

const zone = 'America/New_York';

describe('Living Cities solar time', () => {
  it('follows the clock of each city', () => {
    const noon = '2026-07-02T12:00';
    assert.equal(
      cityInstant(noon, 'Europe/Prague'),
      Date.parse('2026-07-02T10:00:00Z')
    );
    assert.equal(
      cityInstant(noon, 'America/Los_Angeles'),
      Date.parse('2026-07-02T19:00:00Z')
    );
  });
  it('matches the offline native view without depending on the editor time zone', () => {
    const ms = cityInstant('2026-12-30T12:52', zone);
    assert.equal(ms, Date.parse('2026-12-30T17:52:00Z'));
    const sun = sunAtTime(ms, 42.3554, -71.0605);
    assert(Math.abs(sun.azimuth - 196.24814874) < 1e-7);
    assert(Math.abs(sun.elevation - 22.81105415) < 1e-7);
  });
  it('handles summer, skipped and repeated hours and invalid input', () => {
    assert.equal(
      cityTime(Date.parse('2026-07-02T04:00:00Z'), zone),
      '2026-07-02T00:00'
    );
    assert.equal(
      cityInstant('2026-07-02T12:00', zone),
      Date.parse('2026-07-02T16:00:00Z')
    );
    assert.equal(cityInstant('2026-03-08T02:15', zone), null);
    assert.equal(
      cityInstant('2026-11-01T01:15', zone),
      Date.parse('2026-11-01T05:15:00Z')
    );
    assert.equal(cityInstant('2026-02-30T12:00', zone), null);
    assert.equal(cityInstant('', zone), null);
  });
  it('tracks the native moon and suppresses it below the horizon', () => {
    const at = (local) =>
      sunAtTime(cityInstant(local, zone), 42.3554, -71.0605);
    const { moon } = at('2026-12-30T19:32');
    assert.equal(moon.intensity, 0);
    assert(Math.abs(moon.direction[1] + 0.73399686) < 1e-7);
    assert(at('2026-12-24T20:00').moon.intensity > 0.98);
    assert.equal(at('2026-12-24T12:00').moon.intensity, 0);
  });
  it('varies foliage gradually through the Boston calendar year', () => {
    assert.deepEqual(foliageAtDate('2026-07-01T12:15'), [1, 0, 0, 1]);
    const spring = foliageAtDate('2026-05-01T23:55');
    assert.deepEqual(spring, foliageAtDate('2026-05-01T00:05'));
    assert(spring[0] > 0 && spring[0] < 1 && spring[2] === 1);
    assert(foliageAtDate('2026-10-20')[1] === 1);
    assert(foliageAtDate('2026-12-30')[0] === 0);
  });
});
