import { beforeAll, describe, expect, it } from 'vitest';
import {
  guess,
  loadModel
} from '../../../../src/editor/lib/consoleCommands/intents.js';
import {
  unpack,
  predict
} from '../../../../src/editor/lib/consoleCommands/intentModel.js';
import packed from '../../../../src/editor/lib/consoleCommands/intentModel.json';
import { HELDOUT } from '../../../../scripts/console-intent/heldout.mjs';

const thing = (label, kind = 'model') => ({
  label,
  name: label,
  id: label,
  kind,
  group: kind
});
const OBJECTS = [
  { id: 'st', kind: 'street', label: '60 ft Street' },
  { id: 'sw', kind: 'lane', label: 'Sidewalk', streetId: 'st' },
  { id: 'be', kind: 'model', label: 'Bench' },
  { id: 'tr', kind: 'model', label: 'Tree' }
];
const ctx = (selected = null, objects = OBJECTS) => ({
  units: 'metric',
  things: () => [
    thing('60 ft Street', 'street'),
    thing('Grass Strip', 'lane'),
    thing('Bike Lane', 'lane'),
    thing('Tree'),
    thing('Bench'),
    thing('Statue')
  ],
  objects: () => objects,
  selected: () => objects.find(({ id }) => id === selected) ?? null,
  settings: () => [],
  skies: () => ['day', 'night', 'sunny-noon', 'sunny-morning', 'cloudy']
});
const labels = (line, context = ctx()) =>
  guess(line, context).map(({ label }) => label);

describe('did you mean', () => {
  beforeAll(loadModel);

  it('turns a wish into lines that run', () => {
    expect(labels('make it feel greener')).toContain('add 5 Tree on Sidewalk');
    expect(labels('my grandma needs to rest her legs')).toContain(
      'add Bench on Sidewalk'
    );
    expect(labels('what does it look like at nighttime')).toContain(
      'sky night'
    );
    for (const { final, text } of guess('make it feel greener', ctx())) {
      expect(final).toBe(true);
      expect(text.startsWith('/')).toBe(true);
    }
  });

  it('is about the object that is named, or else the selected one', () => {
    expect(labels('get that bench out of here')[0]).toBe('delete Bench');
    expect(labels('this is way too big', ctx('tr'))).toContain(
      'resize Tree smaller'
    );
    expect(labels('get it out of here', ctx(null, []))).not.toContain(
      'delete Bench'
    );
  });

  it('offers nothing for small talk', () => {
    expect(labels('tell me a joke')).toEqual([]);
    expect(labels('xkqzv')).toEqual([]);
  });

  it('only offers what can be done', () => {
    // No street: nowhere to put a lane.
    expect(labels('cyclists need more space', ctx(null, []))).not.toContain(
      'add Bike Lane'
    );
  });
});

it('still understands requests it was not trained on', () => {
  const model = unpack(packed);
  let right = 0;
  let count = 0;
  for (const [goal, phrases] of Object.entries(HELDOUT)) {
    for (const phrase of phrases.split('|')) {
      count++;
      const top = predict(phrase, model).slice(0, 3);
      if (top.some((found) => found.goal === goal)) right++;
    }
  }
  expect(right / count).toBeGreaterThan(0.8);
});
