/**
 * Which AI models a user's teams let them use (#2370): the client's rule
 * (src/shared/utils/aiModelPolicy.js) must match the server's
 * (public/functions/org-utils.js), or a picker would offer a model the
 * server refuses, or hide an allowed one.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import {
  allowedAiModelsOf,
  isAiModelRefusal,
  mixed4xModels,
  pickAllowedModel
} from '@shared/utils/aiModelPolicy.js';
import { REPLICATE_MODELS } from '@shared/constants/replicateModels.js';

const require = createRequire(import.meta.url);
const server = require('../../public/functions/org-utils.js');

const team = (allowedAiModels, org = {}) => ({
  orgId: 'a',
  role: 'member',
  status: 'active',
  isStaff: false,
  allowedAiModels,
  ...org
});

/** The rule's answer, the same on both sides. */
const allowed = (orgs, activeOrgId = null) => {
  const client = allowedAiModelsOf({ orgs, activeOrgId });
  expect(client).toEqual(server.allowedAiModelsOf(orgs, activeOrgId));
  return client;
};

describe('the AI models a user may use', () => {
  it('are all of them without a team, or in teams without a list', () => {
    expect(allowed([])).toBe(null);
    expect(allowed([team(null), team(undefined)])).toBe(null);
    expect(allowedAiModelsOf(null)).toBe(null);
  });

  it('are the list of a team where the user holds a seat', () => {
    for (const role of ['owner', 'admin', 'member']) {
      expect(allowed([team(['x'], { role })])).toEqual(['x']);
    }
    expect(allowed([team([])])).toEqual([]);
  });

  it('do not depend on the team the user works in', () => {
    const orgs = [team(['x']), team(null, { orgId: 'b' })];
    for (const active of ['a', 'b', null]) {
      expect(allowed(orgs, active)).toEqual(['x']);
    }
  });

  it('are what every team allows, with seats in several', () => {
    expect(
      allowed([team(['x', 'y']), team(['y', 'z'], { orgId: 'b' })])
    ).toEqual(['y']);
  });

  it('are not limited by a viewer role or an inactive team', () => {
    expect(allowed([team([], { role: 'viewer' })])).toBe(null);
    expect(allowed([team([], { status: 'inactive' })])).toBe(null);
  });

  it('follow a team joined as staff only while it is the active one', () => {
    const orgs = [team(['x'], { isStaff: true })];
    expect(allowed(orgs)).toBe(null);
    expect(allowed(orgs, 'a')).toEqual(['x']);
  });
});

describe('picking among allowed models', () => {
  it('keeps the preferred model, else takes the first allowed', () => {
    expect(pickAllowedModel(null, ['a', 'b'], 'b')).toBe('b');
    expect(pickAllowedModel(['b', 'c'], ['a', 'b', 'c'], 'c')).toBe('c');
    expect(pickAllowedModel(['b', 'c'], ['a', 'b', 'c'], 'a')).toBe('b');
    expect(pickAllowedModel([], ['a'], 'a')).toBe(null);
  });

  it('always fills a mixed 4x render, with allowed models only', () => {
    const made4x = Object.keys(REPLICATE_MODELS).filter(
      (id) => REPLICATE_MODELS[id].includeIn4x
    );
    const other = Object.keys(REPLICATE_MODELS).find(
      (id) => !REPLICATE_MODELS[id].includeIn4x
    );
    expect(mixed4xModels(null)).toEqual(made4x);
    const [a, b] = made4x;
    expect(mixed4xModels([a, b, other])).toEqual([a, b, a, b]);
    expect(mixed4xModels([other])).toEqual([other, other, other, other]);
    expect(mixed4xModels(['gemini-flash'])).toEqual([]);
  });

  it('tells a refusal from other errors', () => {
    const refusal = { details: { reason: 'ai-model-not-allowed' } };
    expect(isAiModelRefusal(refusal)).toBe(true);
    expect(isAiModelRefusal({ code: 'functions/permission-denied' })).toBe(
      false
    );
  });
});
