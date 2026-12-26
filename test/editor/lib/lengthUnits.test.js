import { describe, expect, it } from 'vitest';
import { parseLength } from '@/editor/lib/lengthUnits.js';

describe('parseLength', () => {
  it.each([
    ['45', 45],
    ["45'", 45],
    ['45 ft', 45],
    ['13\'6"', 13.5],
    ["13' 6", 13.5],
    ['13’-6”', 13.5],
    ['13 ft 6 in', 13.5],
    ['6"', 0.5],
    ['-2\'6"', -2.5],
    ['10m', 32.8084]
  ])('reads %s as feet', (text, feet) => {
    expect(parseLength(text, 'imperial')).toBeCloseTo(feet, 6);
  });

  it.each([
    ['10', 10],
    ['.5', 0.5],
    ['90 cm', 0.9],
    ['45ft', 13.716]
  ])('reads %s as metres', (text, metres) => {
    expect(parseLength(text, 'metric')).toBeCloseTo(metres, 4);
  });

  it.each(['', 'tall', '1,000', '13\'6"x', '5 6'])(
    'refuses %s instead of reading its first digits',
    (text) => expect(parseLength(text, 'imperial')).toBeNaN()
  );
});
