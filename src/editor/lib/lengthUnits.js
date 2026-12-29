// Conversions between stored metres and the user's units preference
// (Metric / Imperial), and parsing of a typed length. Values stay metres on
// disk and in every command; only what is shown and typed converts.

const M_TO_FT = 3.28084;

export const toDisplay = (m, units) => (units === 'imperial' ? m * M_TO_FT : m);
export const toMetres = (v, units) => (units === 'imperial' ? v / M_TO_FT : v);

const NUMBER = '(-?(?:\\d+\\.?\\d*|\\.\\d+))';
const FEET_INCHES = new RegExp(
  `^${NUMBER} ?(?:'|ft|feet|foot)(?: ?-? ?((?:\\d+\\.?\\d*|\\.\\d+)) ?(?:"|in|inch|inches)?)?$`
);
const WITH_UNIT = new RegExp(`^${NUMBER} ?("|in|inch|inches|mm|cm|m)?$`);

/**
 * Read a typed length in the display units of `units`. A bare number is in
 * those units; an explicit unit wins: 45', 13'6", 13 ft 6 in, 6", 10m, 90cm.
 * NaN when the text is not a length, rather than the part before the first
 * character that is not understood (13'6" must never read as 13).
 */
export function parseLength(text, units) {
  const input = String(text)
    .trim()
    .toLowerCase()
    .replace(/''|[”″“]/g, '"')
    .replace(/[’′‘]/g, "'")
    .replace(/\s+/g, ' ');

  const feet = input.match(FEET_INCHES);
  if (feet) {
    const inches = parseFloat(feet[2] ?? 0) / 12;
    const whole = parseFloat(feet[1]);
    const value = feet[1].startsWith('-') ? whole - inches : whole + inches;
    return units === 'imperial' ? value : value / M_TO_FT;
  }

  const match = input.match(WITH_UNIT);
  if (!match) return NaN;
  const value = parseFloat(match[1]);
  switch (match[2]) {
    case undefined:
      return value;
    case 'm':
      return toDisplay(value, units);
    case 'cm':
      return toDisplay(value / 100, units);
    case 'mm':
      return toDisplay(value / 1000, units);
    default:
      return units === 'imperial' ? value / 12 : value / 12 / M_TO_FT;
  }
}
