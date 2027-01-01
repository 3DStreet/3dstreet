/**
 * What each `striping` style of a street segment (street-generated-striping)
 * paints. Lines share their patterns and renderer with the Shape Tool's paint
 * (paint-line.js); `hatched` is the one style that is a texture.
 *
 * Style names are saved in scenes: never rename or drop one. A color, a dash or
 * a gap that differs from the style's own is kept beside the name, so a style
 * only needs a name of its own for its pattern.
 *
 * Pure module: no three, no DOM.
 */
import {
  LINE_DASH_DEFAULT,
  LINE_GAP_DEFAULT,
  LINE_PRESETS,
  LINE_SPACING_DEFAULT,
  ROAD_WHITE,
  ROAD_YELLOW,
  patternHasDashes,
  patternIsDouble
} from './paint-line.js';

// Paint width of the textures these lines replaced.
export const STRIPE_WIDTH_DEFAULT = 0.16;

// `line` is one of LINE_PRESETS, its strips named left to right across the
// segment (from -x to +x).
const STYLES = {
  'solid-stripe': { line: 'solid' },
  'solid-stripe-yellow': { line: 'solid', yellow: true },
  'dashed-stripe': { line: 'dashed' },
  'short-dashed-stripe': { line: 'short-dashed' },
  'short-dashed-stripe-yellow': { line: 'short-dashed', yellow: true },
  'solid-double': { line: 'double' },
  'solid-doubleyellow': { line: 'double', yellow: true },
  'solid-dashed': { line: 'solid-dashed' },
  'solid-dashed-yellow': { line: 'solid-dashed', yellow: true },
  'solid-dashed-mirror': { line: 'dashed-solid' },
  'solid-dashed-yellow-mirror': { line: 'dashed-solid', yellow: true },
  'double-dashed': { line: 'double-dashed' }
};

// Written by the Streetmix importer beside a flex zone until 2027, and saved in
// scenes. Read as the style it meant, never written or offered.
const LEGACY_NAMES = { solid: 'solid-stripe' };
const styleOf = (striping) => STYLES[LEGACY_NAMES[striping] || striping];

export const HATCHED = 'hatched';
export const STRIPING_STYLES = ['none', ...Object.keys(STYLES), HATCHED];

/** What to write with a new style name, so the old line's look does not stay. */
export const STRIPING_OVERRIDES_CLEARED = Object.freeze({
  color: '',
  dash: 0,
  gap: 0,
  facing: 0
});

const MIRRORED = {
  'solid-dashed': 'dashed-solid',
  'dashed-solid': 'solid-dashed'
};
export const mirrorPattern = (pattern) => MIRRORED[pattern] || pattern;

const isHalfTurn = (degrees) =>
  Math.abs(((((degrees || 0) % 360) + 360) % 360) - 180) < 1e-6;

/** The style's own color, before any override. */
export const stripingBaseColor = (striping) =>
  styleOf(striping)?.yellow ? ROAD_YELLOW : ROAD_WHITE;

/**
 * The line a striping component paints, or null when its style is not a line
 * (none, hatched, unknown). `facing: 180` swaps the two sides of a line.
 */
export function resolveStriping(data) {
  const style = styleOf(data.striping);
  if (!style) return null;
  const line = isHalfTurn(data.facing) ? mirrorPattern(style.line) : style.line;
  const preset = LINE_PRESETS[line];
  const resolved = {
    line,
    pattern: preset.linePattern,
    width: data.width,
    spacing: data.spacing,
    color: data.color || stripingBaseColor(data.striping),
    custom: false
  };
  if (preset.lineDash) {
    resolved.dash = data.dash > 0 ? data.dash : preset.lineDash;
    resolved.gap = data.gap > 0 ? data.gap : preset.lineGap;
    // Half a gap, a dash, half a gap: where the textures had their dashes.
    resolved.dashStart = resolved.gap / 2;
    // Whether the lengths differ from the style's own.
    resolved.custom =
      resolved.dash !== preset.lineDash || resolved.gap !== preset.lineGap;
  }
  return resolved;
}

/**
 * The properties to write for a picked line and color. Uses the style name
 * that has the color built in where there is one, so an override is only kept
 * when it says something the name does not.
 */
export function stripingFor(line, color) {
  const wanted = (color || ROAD_WHITE).toLowerCase();
  const names = Object.keys(STYLES).filter((n) => STYLES[n].line === line);
  const exact = names.find((n) => stripingBaseColor(n) === wanted);
  return exact
    ? { striping: exact, color: '' }
    : { striping: names[0], color: wanted };
}

/**
 * The `shape` component that draws the same line as a stripe's `paint-line`
 * geometry, along vertices in the order the geometry is measured: from +z on a
 * straight street, along the path on a curved one (`streetId`). There the
 * vertices are the path's own and the line sits beside them, which keeps every
 * dash where it is round a bend.
 */
export function paintLineShape(geometry, color) {
  const curved = !!geometry.streetId;
  const pattern = geometry.pattern || 'solid';
  const shape = {
    lineType: 'paint',
    linePattern: curved ? mirrorPattern(pattern) : pattern,
    lineWidth: geometry.width ?? STRIPE_WIDTH_DEFAULT,
    lineColor: color || ROAD_WHITE
  };
  if (patternIsDouble(pattern)) {
    shape.lineSpacing = geometry.spacing ?? LINE_SPACING_DEFAULT;
  }
  if (patternHasDashes(pattern)) {
    shape.lineDash = geometry.dash ?? LINE_DASH_DEFAULT;
    shape.lineGap = geometry.gap ?? LINE_GAP_DEFAULT;
    shape.lineDashStart = geometry.dashStart ?? 0;
  }
  // +x is on the left of a path, which runs towards +z.
  if (curved) shape.lineOffset = -(geometry.lateralCenter || 0);
  return shape;
}
