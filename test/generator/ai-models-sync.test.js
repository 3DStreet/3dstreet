/**
 * Drift guard for the team settings' AI model list (#2370).
 *
 * AI_MODEL_USES (src/shared/constants/aiModels.js) is what a team can turn
 * off; the server checks the same ids. A model missing here could never be
 * allowed by a team with a list, and one with another id never refused.
 */
import { createRequire } from 'module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  AI_MODEL_USES,
  ALL_AI_MODEL_IDS,
  CONSOLE_MODEL_ID
} from '../../src/shared/constants/aiModels.js';
import {
  REPLICATE_MODELS as IMAGE_MODELS,
  VIDEO_MODELS
} from '../../src/shared/constants/replicateModels.js';
import { MODEL3D_MODELS } from '../../src/generator/model3d-models.js';

const require = createRequire(import.meta.url);
const {
  REPLICATE_MODELS
} = require('../../public/functions/replicate-models.js');
const {
  isValidAllowedAiModels
} = require('../../public/functions/org-utils.js');

const source = (path) =>
  readFileSync(resolve(__dirname, '../..', path), 'utf8');
const idsOf = (use) =>
  AI_MODEL_USES.find((entry) => entry.use === use).models.map(({ id }) => id);
const backendIds = (type) => [
  ...new Set(
    Object.entries(REPLICATE_MODELS)
      .filter(([, model]) => model.type === type)
      .map(([id, model]) => model.policyId || id)
  )
];

describe('the AI models a team can turn off', () => {
  it('are all that the pickers offer', () => {
    expect(idsOf('image')).toEqual(Object.keys(IMAGE_MODELS));
    expect(idsOf('video')).toEqual(Object.keys(VIDEO_MODELS));
    expect(idsOf('mesh').sort()).toEqual(
      MODEL3D_MODELS.map((m) => m.id).sort()
    );
  });

  it('have the ids the server checks', () => {
    expect(idsOf('mesh').sort()).toEqual(backendIds('fal-3d').sort());
    expect(idsOf('splat').sort()).toEqual(backendIds('splat').sort());
    const policy = source('public/functions/ai-model-policy.js');
    expect(policy).toContain(`CONSOLE_MODEL = { id: '${CONSOLE_MODEL_ID}'`);
    const replicate = source('public/functions/replicate.js');
    const supported = replicate.match(
      /SUPPORTED_VIDEO_MODELS = \{([\s\S]*?)\}/
    )[1];
    for (const id of idsOf('video')) expect(supported).toContain(`'${id}'`);
  });

  it('each have a name and a maker, and one id', () => {
    for (const { models } of AI_MODEL_USES) {
      for (const model of models) {
        expect(model.name, model.id).toBeTruthy();
        expect(model.maker, model.id).toBeTruthy();
      }
    }
    expect(new Set(ALL_AI_MODEL_IDS).size).toBe(ALL_AI_MODEL_IDS.length);
  });

  it('can be saved', () => {
    expect(isValidAllowedAiModels(ALL_AI_MODEL_IDS)).toBe(true);
    expect(isValidAllowedAiModels([])).toBe(true);
    for (const junk of [null, 'x', [1], [''], ['a b'], Array(201).fill('a')]) {
      expect(isValidAllowedAiModels(junk)).toBe(false);
    }
  });
});
