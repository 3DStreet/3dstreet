/* global describe, it */
import assert from 'node:assert/strict';
import {
  bostonInstant,
  bostonTime,
  sunAtTime
} from '../../src/living/solar.js';

describe('Boston solar time', () => {
  it('matches the offline native view without depending on the editor time zone', () => {
    const ms = bostonInstant('2026-12-30T12:52');
    assert.equal(ms, Date.parse('2026-12-30T17:52:00Z'));
    const sun = sunAtTime(ms, 42.3554, -71.0605);
    assert(Math.abs(sun.azimuth - 196.24814874) < 1e-7);
    assert(Math.abs(sun.elevation - 22.81105415) < 1e-7);
  });
  it('handles summer, skipped and repeated hours and invalid input', () => {
    assert.equal(
      bostonTime(Date.parse('2026-07-02T04:00:00Z')),
      '2026-07-02T00:00'
    );
    assert.equal(
      bostonInstant('2026-07-02T12:00'),
      Date.parse('2026-07-02T16:00:00Z')
    );
    assert.equal(bostonInstant('2026-03-08T02:15'), null);
    assert.equal(
      bostonInstant('2026-11-01T01:15'),
      Date.parse('2026-11-01T05:15:00Z')
    );
    assert.equal(bostonInstant('2026-02-30T12:00'), null);
    assert.equal(bostonInstant(''), null);
  });
});
