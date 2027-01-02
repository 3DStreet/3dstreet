/**
 * The Console's command language (docs/console-commands.md): plain English
 * like "add 5 trees on sidewalk", understood without AI.
 *
 * Pure. `ctx` answers what exists (sceneContext.js builds it from the editor,
 * tests from plain data), `parse` turns a line into an action object that
 * actions.js carries out, and `suggest` says what could come next. Both are
 * forgiving about names, never about what would be deleted: an unclear object
 * is a CommandProblem that offers the candidates.
 */
import { parseLength, toDisplay, toMetres } from '../lengthUnits.js';
import {
  COLORS,
  matchScore,
  parseColor,
  search,
  takeLabel,
  tokenize,
  wordsOf
} from './words.js';

const MAX_SUGGESTIONS = 40;
const MAX_CHOICES = 6;
export const MAX_COUNT = 100;

/**
 * A line that can't run as typed. `choices` are `{ label, input }` lines that
 * would; `incomplete`: nothing is wrong yet, there is just more to type;
 * `unclear`: the words weren't understood, so they may mean something else.
 */
export class CommandProblem extends Error {
  constructor(
    message,
    { choices = [], incomplete = false, unclear = false } = {}
  ) {
    super(message);
    this.name = 'CommandProblem';
    this.choices = choices.slice(0, MAX_CHOICES);
    this.incomplete = incomplete;
    this.unclear = unclear;
  }
}

const incomplete = (message) => {
  throw new CommandProblem(message, { incomplete: true });
};

// ---------------------------------------------------------------------------
// Numbers and lengths

const round = (n) => Number(n.toFixed(2));

export function formatLength(metres, units) {
  return `${round(toDisplay(metres, units))} ${units === 'imperial' ? 'ft' : 'm'}`;
}

/** Typed length in metres (a bare number is in the user's units), or null. */
function readLength(text, ctx) {
  const typed = text
    .trim()
    .replace(/\b(metres?|meters?)\b/i, 'm')
    .replace(/(\d)\s+(?=m$|cm$)/i, '$1');
  const value = parseLength(typed, ctx.units);
  return Number.isFinite(value) ? toMetres(value, ctx.units) : null;
}

/** "5 10" (across, along) or "5 0 10" (x y z), in the user's units. */
function readPoint(text, ctx) {
  const parts = text.trim().split(/[\s,]+/);
  const numbers = parts.map((part) => readLength(part, ctx));
  if (numbers.includes(null) || ![2, 3].includes(numbers.length)) return null;
  return numbers.length === 2
    ? { x: numbers[0], y: null, z: numbers[1] }
    : { x: numbers[0], y: numbers[1], z: numbers[2] };
}

const formatPoint = ({ x, y, z }, units) =>
  (y === null ? [x, z] : [x, y, z])
    .map((n) => round(toDisplay(n, units)))
    .join(', ');

const COUNT_WORDS = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  dozen: 12
};

/** How many "trees" or "a row of trees" are. */
const PLURAL = 5;

/** A leading amount ("5", "5x", "five", "a row of") and the rest. */
function takeCount(text) {
  const row = /^(?:an?\s+)?(?:row|line|bunch)\s+of\s+/i.exec(text);
  if (row) return { count: PLURAL, rest: text.slice(row[0].length) };
  // "40 ft street" is a name, not forty of something.
  const digits = /^(\d+)\s*x?\s+(?!(?:ft|foot|feet)\b)/i.exec(text);
  if (digits) {
    return { count: Number(digits[1]), rest: text.slice(digits[0].length) };
  }
  const word = /^(?:an?\s+)?([a-z]+)\s+/i.exec(text);
  const count = word && COUNT_WORDS[word[1].toLowerCase()];
  if (count) return { count, rest: text.slice(word[0].length) };
  return { count: null, rest: text };
}

// ---------------------------------------------------------------------------
// Objects in the scene

const PRONOUN = /^(?:it|this|that|them|selected|selection)(?=\s|$)/i;

const objectChoices = (objects, inputFor) =>
  objects.map((object) => ({
    label: object.label,
    input: inputFor(object.label)
  }));

/** The one object `text` names; empty text or "it" is the selected one. */
function findObject(
  text,
  ctx,
  inputFor,
  { objects = ctx.objects(), takeBest = false } = {}
) {
  const typed = text.trim();
  const selected = ctx.selected();
  if (!typed || PRONOUN.test(typed)) {
    if (selected) return selected;
    const added = objects.filter(({ kind }) => kind !== 'environment');
    throw new CommandProblem(
      added.length
        ? 'Which object? Name one, or click it in the scene first.'
        : 'The scene is empty. Add something first.',
      {
        choices: added.length
          ? objectChoices(added, inputFor)
          : [{ label: 'add Street', input: '/add 60 ft Street' }],
        incomplete: !typed
      }
    );
  }
  const exact = takeLabel(typed, objects);
  if (exact && !exact.rest) return exact.item;
  let matches = search(typed, objects);
  // What is called a sidewalk, before what merely is one by its type.
  const byName = matches.filter((object) =>
    matchScore(wordsOf(typed), { label: object.label })
  );
  if (byName.length) matches = byName;
  if (matches.length === 1) return matches[0];
  if (!matches.length) {
    throw new CommandProblem(`Nothing in the scene is called "${typed}".`, {
      unclear: true,
      choices: objectChoices(objects, inputFor)
    });
  }
  const chosen = matches.find((object) => object.id === selected?.id);
  if (chosen) return chosen;
  if (takeBest) return matches[0];
  throw new CommandProblem(
    `"${typed}" could be ${matches.length} objects. Which one?`,
    { choices: objectChoices(matches, inputFor) }
  );
}

/**
 * Split "<object> <tail>", where the tail starts with `tail` (regex source).
 * A label that the tail follows wins; otherwise the words before the tail.
 */
function splitObject(text, tail, ctx) {
  const atStart = new RegExp(`^(?:${tail})`, 'i');
  const taken = takeLabel(text, ctx.objects());
  if (taken && (!taken.rest || atStart.test(taken.rest))) {
    return { name: taken.item.label, tail: taken.rest };
  }
  if (atStart.test(text)) return { name: '', tail: text };
  const found = new RegExp(`\\s(?:${tail})`, 'i').exec(text);
  if (!found) return { name: text.trim(), tail: '' };
  return {
    name: text.slice(0, found.index).trim(),
    tail: text.slice(found.index).trim()
  };
}

// ---------------------------------------------------------------------------
// Suggestions

const objectSuggestion = (object, text, ctx) => ({
  text,
  label: object.label,
  detail:
    object.id === ctx.selected()?.id
      ? [object.detail, 'selected'].filter(Boolean).join(', ')
      : object.detail,
  kind: 'object'
});

/** Objects matching what is typed, the selected one first when nothing is. */
function suggestObjects(ctx, base, typed, objects = ctx.objects(), end = ' ') {
  const selected = ctx.selected();
  const matches = search(typed, objects);
  if (!typed.trim() && selected) {
    matches.sort(
      (a, b) => (b.id === selected.id ? 1 : 0) - (a.id === selected.id ? 1 : 0)
    );
  }
  return matches.map((object) => ({
    ...objectSuggestion(object, `${base}${object.label}${end}`, ctx),
    final: end === ''
  }));
}

/**
 * Suggestions for "<object> <tail>": objects until one is typed out, then
 * whatever `suggestTail(object, typed, base)` offers.
 */
function suggestObjectThen(ctx, base, text, suggestTail, objects) {
  const taken = takeLabel(text, objects ?? ctx.objects());
  const pronoun = PRONOUN.exec(text);
  if (taken && (taken.rest || /\s$/.test(text))) {
    const followed = suggestTail(
      taken.item,
      taken.rest,
      `${base}${taken.item.label} `
    );
    if (followed.length) return followed;
  } else if (pronoun && /\s/.test(text) && ctx.selected()) {
    const typed = text.slice(pronoun[0].length).trimStart();
    return suggestTail(ctx.selected(), typed, `${base}${pronoun[0]} `);
  }
  const named = suggestObjects(ctx, base, text, objects);
  // "move l": the selected object is meant when its name is left out.
  if (ctx.selected() && text.trim()) {
    named.push(...suggestTail(ctx.selected(), text, base));
  }
  return named;
}

/** Fixed words that may come next, filtered by what is typed. */
function suggestWords(base, typed, words) {
  const query = typed.trim().toLowerCase();
  return words
    .filter(([word]) => word.toLowerCase().startsWith(query))
    .map(([word, detail, more]) => ({
      text: `${base}${word}${more ? ' ' : ''}`,
      label: word,
      detail,
      kind: 'word',
      final: !more
    }));
}

const colorSuggestions = (base, typed) =>
  Object.entries(COLORS)
    .filter(([name]) => name.includes(typed.trim().toLowerCase()))
    .map(([name, hex]) => ({
      text: `${base}${name}`,
      label: name,
      color: hex,
      kind: 'word',
      final: true
    }));

// ---------------------------------------------------------------------------
// Places: "at 5 10", "on Sidewalk", "next to Bench"

const PLACE =
  '(?:at|on|onto|in|along|to|next to|beside|near|by)(?=\\s|$)|(?:left|right) of(?=\\s|$)|(?:on the )?(?:left|right)(?: side)?$|(?:every|spaced)(?=\\s|$)';

const isLane = (object) => object?.kind === 'lane';

/** Reads a place; `inputFor(place text)` rebuilds the line for choices. */
function readPlace(text, ctx, inputFor) {
  const typed = text.trim();
  if (!typed) return null;
  if (/^(?:at\s+)?here$/i.test(typed)) return { kind: 'view' };
  const side = /^(?:(?:on|to) (?:the )?)?(left|right)(?: side)?$/i.exec(typed);
  if (side) return { kind: 'side', side: side[1].toLowerCase() };
  const match =
    /^(next to|beside|near|by|(?:to the )?left of|(?:to the )?right of|at|onto|on|in|along|to)(?:\s+(.*))?$/i.exec(
      typed
    );
  if (!match) {
    throw new CommandProblem(`I don't understand "${typed}" here.`, {
      unclear: true
    });
  }
  const word = match[1].toLowerCase();
  const rest = (match[2] ?? '').trim();
  if (!rest) incomplete(`${match[1]} … what?`);
  const point = /^(?:at|to)$/.test(word) ? readPoint(rest, ctx) : null;
  if (point) return { kind: 'point', point };
  if (word === 'at' && /^[-\d]/.test(rest)) {
    incomplete('A point is two numbers, across and along: at 5 10');
  }
  // "on sidewalk": any of them will do. The preview says which, and nothing
  // is lost if it was the other one.
  const object = findObject(
    rest,
    ctx,
    (label) => inputFor(`${word} ${label}`),
    { takeBest: true }
  );
  if (/^(?:on|onto|in|along|to)$/.test(word)) return { kind: 'on', object };
  return {
    kind: 'next',
    object,
    side: word.includes('left') ? 'left' : 'right'
  };
}

function describePlace(place, ctx) {
  switch (place?.kind) {
    case 'point':
      return ` at ${formatPoint(place.point, ctx.units)}`;
    case 'on':
      return ` on ${place.object.label}`;
    case 'next':
      return ` next to ${place.object.label}`;
    case 'side':
      return ` on the ${place.side}`;
    default:
      return '';
  }
}

const PLACE_WORDS = [
  ['on', 'on top of something, or along a lane', true],
  ['next to', 'beside an object', true],
  ['at', 'at a point: across along', true]
];

function suggestPlace(ctx, base, typed, words = PLACE_WORDS) {
  const object =
    /^(next to|beside|near|by|left of|right of|onto|on|in|along|to)\s+(.*)$/i.exec(
      typed
    );
  if (object) {
    return suggestObjects(ctx, `${base}${object[1]} `, object[2]);
  }
  return suggestWords(base, typed, words);
}

// ---------------------------------------------------------------------------
// Settings: "set 60 ft Street length 100"

const YES = /^(?:on|yes|true|show|enabled?)$/i;
const NO = /^(?:off|no|false|hide|disabled?)$/i;

function readValue(setting, text, ctx, inputFor) {
  const typed = text
    .trim()
    .replace(/^(?:to|=)\s+/i, '')
    .trim();
  if (!typed) {
    incomplete(`${setting.label} is ${describeValue(setting, ctx)} now.`);
  }
  if (setting.options) {
    const options = setting.options.map((label) => ({ label: String(label) }));
    const option =
      options.find(({ label }) => label === typed) ?? search(typed, options)[0];
    if (option) return { value: option.label, shown: option.label };
    throw new CommandProblem(`${setting.label} can't be "${typed}".`, {
      choices: options.map(({ label }) => ({ label, input: inputFor(label) }))
    });
  }
  if (setting.type === 'boolean') {
    if (YES.test(typed)) return { value: true, shown: 'on' };
    if (NO.test(typed)) return { value: false, shown: 'off' };
    throw new CommandProblem(`${setting.label} is on or off.`, {
      choices: ['on', 'off'].map((label) => ({ label, input: inputFor(label) }))
    });
  }
  if (setting.type === 'color') {
    const color = parseColor(typed);
    if (color) return { value: color.hex, shown: color.name };
    throw new CommandProblem(`"${typed}" is not a color I know.`, {
      choices: ['red', 'green', 'blue', 'white'].map((label) => ({
        label,
        input: inputFor(label)
      }))
    });
  }
  if (setting.type === 'number') {
    const number = setting.isLength
      ? readLength(typed, ctx)
      : /^-?(?:\d+\.?\d*|\.\d+)$/.test(typed)
        ? Number(typed)
        : null;
    if (number === null) {
      throw new CommandProblem(`${setting.label} is a number.`);
    }
    if (setting.min !== undefined && number < setting.min) {
      throw new CommandProblem(
        `${setting.label} can't be less than ${setting.min}.`
      );
    }
    if (setting.max !== undefined && number > setting.max) {
      throw new CommandProblem(
        `${setting.label} can't be more than ${setting.max}.`
      );
    }
    const value = Number(number.toFixed(4));
    return {
      value: setting.isInteger ? Math.round(value) : value,
      shown: setting.isLength ? formatLength(value, ctx.units) : String(value)
    };
  }
  return { value: typed, shown: `"${typed}"` };
}

function describeValue(setting, ctx) {
  const { value } = setting;
  if (value === undefined || value === null || value === '') return 'not set';
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  if (typeof value === 'number') {
    return setting.isLength
      ? formatLength(value, ctx.units)
      : `${round(value)}`;
  }
  return String(value).slice(0, 40);
}

/** "length 100" against one object's settings: `{ setting, rest }`. */
function takeSetting(object, text, ctx, prefix) {
  const settings = ctx.settings(object);
  if (!settings.length) {
    throw new CommandProblem(`${object.label} has no settings to change.`);
  }
  const choices = (items) =>
    items.map(({ label }) => ({ label, input: `${prefix}${label} ` }));
  const typed = text.trim();
  if (!typed) {
    throw new CommandProblem(`Which setting of ${object.label}?`, {
      choices: choices(settings),
      incomplete: true
    });
  }
  const exact = takeLabel(typed, settings);
  if (exact) return { setting: exact.item, rest: exact.rest };
  // Not its full name: the longest run of words that finds a setting.
  const tokens = tokenize(typed);
  for (let length = tokens.length; length > 0; length--) {
    const matches = search(typed.slice(0, tokens[length - 1].end), settings);
    if (matches.length) {
      return {
        setting: matches[0],
        rest: typed.slice(tokens[length - 1].end).trim()
      };
    }
  }
  throw new CommandProblem(
    `${object.label} has no setting called "${tokens[0]?.norm ?? typed}".`,
    { choices: choices(settings) }
  );
}

/** The object at the start of "set …": its text may be left out. */
function takeSetObject(text, ctx) {
  const taken = takeLabel(text, ctx.objects());
  if (taken) return { object: taken.item, rest: taken.rest };
  const selected = ctx.selected();
  const pronoun = PRONOUN.exec(text);
  if (pronoun && selected) {
    return { object: selected, rest: text.slice(pronoun[0].length).trim() };
  }
  if (selected && takeLabel(text, ctx.settings(selected))) {
    return { object: selected, rest: text };
  }
  const tokens = tokenize(text);
  for (let length = tokens.length; length > 0; length--) {
    const matches = search(
      text.slice(0, tokens[length - 1].end),
      ctx.objects()
    );
    if (matches.length === 1) {
      return {
        object: matches[0],
        rest: text.slice(tokens[length - 1].end).trim()
      };
    }
  }
  return {
    object: findObject(
      tokens[0] ? text.slice(0, tokens[0].end) : '',
      ctx,
      (l) => `/set ${l} `
    ),
    rest: tokens[0] ? text.slice(tokens[0].end).trim() : ''
  };
}

// ---------------------------------------------------------------------------
// Movement

const DIRECTIONS = {
  left: 'left',
  right: 'right',
  forward: 'forward',
  forwards: 'forward',
  away: 'forward',
  back: 'back',
  backward: 'back',
  backwards: 'back',
  closer: 'back',
  up: 'up',
  down: 'down'
};
const DIRECTION = `(?:${Object.keys(DIRECTIONS).join('|')})(?=\\s|$)`;
const MOVE_TAIL = `(?:by\\s+)?-?[\\d.]+[^\\s]*\\s*(?:m|ft|feet|foot|cm|in|meters?|metres?)?\\s*(?:to the\\s+)?${DIRECTION}|(?:to the\\s+)?${DIRECTION}|${PLACE}|here$`;

const LANE_CANT_MOVE =
  'Lanes are laid out by their street, so they can’t be moved by hand. Change a width with "set", or add and delete lanes.';

const SIZES = {
  tall: 'height',
  high: 'height',
  wide: 'width',
  long: 'depth',
  deep: 'depth'
};

const countLabel = (count, label) =>
  count > 1 ? `${count} × ${label}` : label;

/** "12" → 12 within limits, default 1. */
function readTimes(text, what) {
  const typed = text.trim();
  if (!typed) return 1;
  const times = Number(/^(\d+)(?:\s*(?:x|times))?$/i.exec(typed)?.[1]);
  if (!times || times > MAX_COUNT) {
    throw new CommandProblem(`${what} takes a number from 1 to ${MAX_COUNT}.`);
  }
  return times;
}

// ---------------------------------------------------------------------------
// The commands

const SKY_ALSO = {
  day: 'daytime default clear',
  night: 'dark evening',
  'sunny-morning': 'sunrise dawn',
  'sunny-afternoon': 'sunset golden',
  'sunny-noon': 'midday',
  cloudy: 'overcast gray',
  foggy: 'fog mist',
  'cloudy-afternoon': 'overcast'
};
const skyItems = (ctx) =>
  ctx.skies().map((label) => ({ label, also: SKY_ALSO[label] ?? '' }));

function toggleCommand(name, aliases, summary, visible) {
  return {
    name,
    aliases,
    group: 'Change',
    summary,
    usage: `${name} <object>`,
    examples: [`${name} Bench`],
    parse: (text, ctx) => {
      const object = findObject(text, ctx, (label) => `/${name} ${label}`);
      return {
        type: 'visible',
        object,
        visible,
        preview: `${visible ? 'Show' : 'Hide'} ${object.label}`
      };
    },
    suggest: (text, ctx, base) =>
      suggestObjects(ctx, base, text, ctx.objects(), '')
  };
}

const simple = (name, aliases, group, summary, preview) => ({
  name,
  aliases,
  group,
  summary,
  usage: name,
  examples: [name],
  parse: () => ({ type: name, preview }),
  suggest: () => []
});

export const COMMANDS = [
  {
    name: 'add',
    aliases: ['place', 'put', 'create', 'insert', 'new', 'build', 'make'],
    group: 'Build',
    summary: 'Add a street, a lane, or anything from the library',
    usage: 'add [number] <thing> [on | next to <object>] [every 3 m]',
    examples: [
      'add 60 ft Street',
      'add Bike Lane',
      'add 5 trees on sidewalk',
      'add Bench next to Bus Stop'
    ],
    parse(text, ctx) {
      if (!text.trim()) incomplete('Add what? Try street, tree, bench or bus.');
      const things = ctx.things();
      let count = null;
      let rest = text.trim();
      if (!takeLabel(rest, things)) ({ count, rest } = takeCount(rest));
      if (count !== null && (count < 1 || count > MAX_COUNT)) {
        throw new CommandProblem(`You can add 1 to ${MAX_COUNT} at a time.`);
      }
      const { name, tail } = splitThing(rest, things);
      if (!name) incomplete('Add what? Try street, tree, bench or bus.');
      const thing =
        takeLabel(name, things)?.rest === ''
          ? takeLabel(name, things).item
          : search(name, things)[0];
      if (!thing) {
        throw new CommandProblem(`The library has nothing called "${name}".`, {
          unclear: true,
          choices: ['Street', 'Tree', 'Bench', 'Person', 'Car'].map(
            (label) => ({
              label: `add ${label}`,
              input: `/add ${label}`
            })
          )
        });
      }
      // "trees" are more than one.
      if (
        count === null &&
        thing.kind === 'model' &&
        /[^s]s$/i.test(name) &&
        !/s$/i.test(thing.name)
      ) {
        count = PLURAL;
      }
      const amount = count > 1 ? `${count} ` : '';
      let placeText = tail;
      let spacing = null;
      const every = /(?:^|\s)(?:every|spaced)(?:\s+(.*))?$/i.exec(tail);
      if (every) {
        placeText = tail.slice(0, every.index).trim();
        if (!every[1]) incomplete('every … how far? For example: every 3 m');
        spacing = readLength(every[1], ctx);
        if (!(spacing > 0)) {
          throw new CommandProblem(`"${every[1]}" is not a distance.`);
        }
      }
      const place = readPlace(
        placeText,
        ctx,
        (where) => `/add ${amount}${thing.label} ${where}`
      );
      if (thing.kind === 'lane') {
        return parseAddLane(thing, place, count ?? 1, ctx);
      }
      if (place?.kind === 'side') {
        throw new CommandProblem(
          `Left or right of what? Try: next to, or on a lane.`
        );
      }
      if (thing.kind === 'street' && count > 1) {
        throw new CommandProblem('Streets are added one at a time.', {
          choices: [
            { label: `add ${thing.label}`, input: `/add ${thing.label}` }
          ]
        });
      }
      return {
        type: 'add',
        thing,
        count: count ?? 1,
        place: place ?? { kind: 'view' },
        spacing,
        preview: `Add ${countLabel(count ?? 1, thing.label)}${describePlace(place, ctx)}${
          spacing ? `, every ${formatLength(spacing, ctx.units)}` : ''
        }`
      };
    },
    suggest(text, ctx, base) {
      const things = ctx.things();
      let prefix = base;
      let typed = text;
      if (!takeLabel(typed, things)) {
        const taken = takeCount(typed);
        prefix += typed.slice(0, typed.length - taken.rest.length);
        typed = taken.rest;
      }
      const taken = takeLabel(typed, things);
      if (taken && (taken.rest || /\s$/.test(typed))) {
        const after = `${prefix}${taken.item.label} `;
        if (taken.item.kind === 'lane') {
          const street = /^to\s+(.*)$/i.exec(taken.rest);
          if (street) {
            return suggestObjects(
              ctx,
              `${after}to `,
              street[1],
              ctx.objects().filter((object) => object.kind === 'street'),
              ''
            );
          }
          return suggestPlace(ctx, after, taken.rest, [
            ['left', 'on the left side of the street'],
            ['right', 'on the right side of the street'],
            ['next to', 'beside another lane', true],
            ['to', 'to a certain street', true]
          ]);
        }
        const followed = suggestPlace(ctx, after, taken.rest);
        if (followed.length) return followed;
      }
      return search(typed, things).map((thing) => ({
        text: `${prefix}${thing.label} `,
        label: thing.label,
        detail: thing.group,
        img: thing.img,
        kind: 'thing'
      }));
    }
  },
  {
    name: 'delete',
    aliases: ['remove', 'erase', 'del', 'get rid of'],
    group: 'Change',
    summary: 'Delete an object or a lane',
    usage: 'delete <object>',
    examples: ['delete Bench', 'delete it'],
    parse(text, ctx) {
      const object = findObject(text, ctx, (label) => `/delete ${label}`);
      if (object.kind === 'environment') {
        throw new CommandProblem(`${object.label} can't be deleted.`);
      }
      return { type: 'delete', object, preview: `Delete ${object.label}` };
    },
    suggest: (text, ctx, base) =>
      suggestObjects(
        ctx,
        base,
        text,
        ctx.objects().filter((object) => object.kind !== 'environment'),
        ''
      )
  },
  {
    name: 'move',
    aliases: ['shift', 'slide', 'nudge', 'push'],
    group: 'Change',
    summary: 'Move an object: left, right, forward, back, up or down',
    usage: 'move <object> <direction> [distance]',
    examples: ['move Bench left 2', 'move it next to Bus Stop'],
    parse(text, ctx) {
      const { name, tail } = splitObject(text, MOVE_TAIL, ctx);
      const object = findObject(name, ctx, (label) =>
        `/move ${label} ${tail}`.trimEnd()
      );
      if (isLane(object)) throw new CommandProblem(LANE_CANT_MOVE);
      if (!tail) incomplete(`Move ${object.label} where? left, right, up …`);
      const step = new RegExp(
        `^(?:by\\s+)?(-?[\\d.].*?)?\\s*(?:to the\\s+)?(${Object.keys(DIRECTIONS).join('|')})(?:\\s+(?:by\\s+)?(.+))?$`,
        'i'
      ).exec(tail);
      if (step && !(step[1] && step[3])) {
        const typed = step[1] ?? step[3];
        const distance = typed
          ? readLength(typed, ctx)
          : ctx.units === 'imperial'
            ? toMetres(3, ctx.units)
            : 1;
        if (distance === null) {
          throw new CommandProblem(`"${typed}" is not a distance.`);
        }
        const direction = DIRECTIONS[step[2].toLowerCase()];
        return {
          type: 'moveBy',
          object,
          direction,
          distance,
          preview: `Move ${object.label} ${formatLength(distance, ctx.units)} ${direction}`
        };
      }
      const place = readPlace(
        tail,
        ctx,
        (where) => `/move ${object.label} ${where}`
      );
      if (place?.object?.id === object.id) {
        throw new CommandProblem(`${object.label} can't be next to itself.`);
      }
      return {
        type: 'moveTo',
        object,
        place,
        preview: `Move ${object.label}${describePlace(place, ctx) || ' to the middle of the view'}`
      };
    },
    suggest: (text, ctx, base) =>
      suggestObjectThen(
        ctx,
        base,
        text,
        (object, typed, after) =>
          isLane(object)
            ? []
            : suggestPlace(ctx, after, typed, [
                ['left', 'as you see it, then a distance', true],
                ['right', 'as you see it, then a distance', true],
                ['forward', 'away from you', true],
                ['back', 'towards you', true],
                ['up', '', true],
                ['down', '', true],
                ['next to', 'beside an object', true],
                ['on', 'on top of something, or on a lane', true],
                ['to', 'to a point: across along', true],
                ['here', 'to the middle of the view']
              ]),
        ctx.objects().filter((object) => !isLane(object))
      )
  },
  {
    name: 'turn',
    aliases: ['rotate', 'spin', 'face'],
    group: 'Change',
    summary: 'Turn an object left, right or around',
    usage: 'turn <object> <left | right | around> [degrees]',
    examples: ['turn Bench 90', 'turn it around'],
    parse(text, ctx) {
      const { name, tail } = splitObject(
        text,
        '(?:to (?:the )?|by )?(?:left|right|around|-?[\\d.]+)',
        ctx
      );
      const object = findObject(name, ctx, (label) =>
        `/turn ${label} ${tail}`.trimEnd()
      );
      if (isLane(object)) throw new CommandProblem(LANE_CANT_MOVE);
      if (!tail) incomplete(`Turn ${object.label} how far? 90, left, around …`);
      const typed = tail
        .toLowerCase()
        .replace(/(?:°|\s*deg(?:rees)?)/g, '')
        .trim();
      let degrees;
      if (typed === 'around') degrees = 180;
      else {
        const match =
          /^(?:to the |to |by )?(?:(left|right)(?: (?:by )?([\d.]+))?|(-?[\d.]+)(?: (?:to the )?(left|right))?)$/.exec(
            typed
          );
        const amount = Number(match?.[2] ?? match?.[3] ?? 90);
        if (!match || !Number.isFinite(amount)) {
          throw new CommandProblem(`"${tail}" is not a turn. Try: 90, left.`);
        }
        const side = match[1] ?? match[4];
        degrees = side === 'right' ? -amount : amount;
      }
      return {
        type: 'turn',
        object,
        degrees,
        preview: `Turn ${object.label} ${Math.abs(degrees)}° ${
          Math.abs(degrees) === 180 ? 'around' : degrees < 0 ? 'right' : 'left'
        }`
      };
    },
    suggest: (text, ctx, base) =>
      suggestObjectThen(
        ctx,
        base,
        text,
        (object, typed, after) =>
          isLane(object)
            ? []
            : suggestWords(after, typed, [
                ['left', '90° left'],
                ['right', '90° right'],
                ['around', '180°'],
                ['45', 'degrees left']
              ]),
        ctx.objects().filter((object) => !isLane(object))
      )
  },
  {
    name: 'resize',
    aliases: ['scale', 'size', 'grow', 'shrink'],
    group: 'Change',
    summary: 'Make an object bigger or smaller',
    usage: 'resize <object> <bigger | smaller | 2x | 3 m tall>',
    examples: ['resize Tree bigger', 'resize Box 3 m tall'],
    parse(text, ctx, verb) {
      const { name, tail } = splitObject(
        text,
        '(?:to\\s+)?(?:bigger|larger|smaller|double|half|[\\d.]+)',
        ctx
      );
      const object = findObject(name, ctx, (label) =>
        `/resize ${label} ${tail}`.trimEnd()
      );
      if (isLane(object) || object.kind === 'street') {
        throw new CommandProblem(
          `Set the width or length of ${object.label} instead.`,
          {
            choices: [
              {
                label: isLane(object) ? 'set width' : 'set length',
                input: `/set ${object.label} ${isLane(object) ? 'width' : 'length'} `
              }
            ]
          }
        );
      }
      const typed = tail
        .toLowerCase()
        .replace(/^to\s+/, '')
        .trim();
      const size = /^(.+?)\s*(tall|high|wide|long|deep)$/.exec(typed);
      if (size) {
        const target = readLength(size[1], ctx);
        if (!(target > 0)) {
          throw new CommandProblem(`"${size[1]}" is not a size.`);
        }
        return {
          type: 'resizeTo',
          object,
          dimension: SIZES[size[2]],
          target,
          preview: `Make ${object.label} ${formatLength(target, ctx.units)} ${size[2]}`
        };
      }
      const words = {
        bigger: 1.25,
        larger: 1.25,
        smaller: 0.8,
        double: 2,
        half: 0.5
      };
      const number = /^([\d.]+)\s*(%|x|times)?$/.exec(typed);
      let factor = words[typed];
      if (number) factor = Number(number[1]) / (number[2] === '%' ? 100 : 1);
      if (!typed && verb === 'grow') factor = words.bigger;
      if (!typed && verb === 'shrink') factor = words.smaller;
      if (!typed && !factor) {
        incomplete(`Resize ${object.label} how? bigger, smaller, 2x …`);
      }
      if (!(factor > 0) || factor > 1000) {
        throw new CommandProblem(`"${tail}" is not a size. Try: 2x, 50%.`);
      }
      return {
        type: 'resize',
        object,
        factor,
        preview: `Make ${object.label} ${round(factor)}× its size`
      };
    },
    suggest: (text, ctx, base) =>
      suggestObjectThen(
        ctx,
        base,
        text,
        (object, typed, after) =>
          suggestWords(after, typed, [
            ['bigger', 'a quarter more'],
            ['smaller', 'a fifth less'],
            ['double', 'twice the size'],
            ['half', 'half the size'],
            ['2 m tall', 'a real height']
          ]),
        ctx
          .objects()
          .filter((object) => !isLane(object) && object.kind !== 'street')
      )
  },
  {
    name: 'color',
    aliases: ['colour', 'paint'],
    group: 'Change',
    summary: 'Color a lane or a shape',
    usage: 'color <object> <color>',
    examples: ['color Bike Lane green', 'color Box red'],
    parse(text, ctx) {
      const words = Object.keys(COLORS)
        .sort((a, b) => b.length - a.length)
        .join('|');
      const { name, tail } = splitObject(
        text,
        `(?:${words}|(?:light |dark )?grey|#[0-9a-f]+|[0-9a-f]{6})$`,
        ctx
      );
      const object = findObject(name, ctx, (label) =>
        `/color ${label} ${tail}`.trimEnd()
      );
      const setting = ctx
        .settings(object)
        .find((item) => item.type === 'color' && item.property === 'color');
      if (!setting) {
        throw new CommandProblem(
          `${object.label} has its own look and can't be recolored. Lanes and plain shapes can.`
        );
      }
      if (!tail) incomplete(`What color should ${object.label} be?`);
      const { value, shown } = readValue(
        setting,
        tail,
        ctx,
        (color) => `/color ${object.label} ${color}`
      );
      return {
        type: 'set',
        object,
        setting,
        value,
        preview: `Color ${object.label} ${shown}`
      };
    },
    suggest: (text, ctx, base) =>
      suggestObjectThen(
        ctx,
        base,
        text,
        (object, typed, after) => colorSuggestions(after, typed),
        ctx
          .objects()
          .filter((object) => object.kind === 'lane' || object.kind === 'shape')
      )
  },
  {
    name: 'set',
    aliases: ['change', 'adjust', 'edit'],
    group: 'Change',
    summary: 'Change any setting of an object',
    usage: 'set <object> <setting> <value>',
    examples: ['set 60 ft Street length 100', 'set Bike Lane width 2'],
    parse(text, ctx) {
      if (!text.trim()) incomplete('Set what? Name an object first.');
      const sky = /^(?:the\s+)?(?:sky|weather)(?:\s+to)?\s+(.+)$/i.exec(text);
      if (sky) return findCommand('sky').command.parse(sky[1], ctx);
      const { object, rest } = takeSetObject(text, ctx);
      const prefix = `/set ${object.label} `;
      const taken = takeSetting(object, rest, ctx, prefix);
      const { value, shown } = readValue(
        taken.setting,
        taken.rest,
        ctx,
        (option) => `${prefix}${taken.setting.label} ${option}`
      );
      return {
        type: 'set',
        object,
        setting: taken.setting,
        value,
        preview: `Set ${taken.setting.label} of ${object.label} to ${shown}`
      };
    },
    suggest: (text, ctx, base) =>
      suggestObjectThen(ctx, base, text, (object, typed, after) => {
        const settings = ctx.settings(object);
        const taken = takeLabel(typed, settings);
        if (taken && (taken.rest || /\s$/.test(text))) {
          const { item: setting } = taken;
          const before = `${after}${setting.label} `;
          const value = taken.rest.replace(/^(?:to|=)\s*/i, '');
          const now = `now ${describeValue(setting, ctx)}`;
          if (setting.type === 'color') return colorSuggestions(before, value);
          const words =
            setting.options ??
            (setting.type === 'boolean' ? ['on', 'off'] : []);
          if (words.length) {
            return suggestWords(
              before,
              value,
              words.map((word) => [String(word), ''])
            );
          }
          return value
            ? []
            : [
                {
                  text: before,
                  label: setting.isLength ? '<length>' : '<value>',
                  detail: now,
                  kind: 'hint'
                }
              ];
        }
        return search(typed, settings).map((setting) => ({
          text: `${after}${setting.label} `,
          label: setting.label,
          detail: `${describeValue(setting, ctx)} · ${setting.component}`,
          kind: 'setting'
        }));
      })
  },
  {
    name: 'copy',
    aliases: ['duplicate', 'clone', 'repeat'],
    group: 'Change',
    summary: 'Copy an object, beside the original',
    usage: 'copy <object> [times]',
    examples: ['copy Bench', 'copy Bench 3'],
    parse(text, ctx) {
      const { name, tail } = splitObject(
        text,
        '\\d+(?:\\s*(?:x|times))?$',
        ctx
      );
      const object = findObject(name, ctx, (label) =>
        `/copy ${label} ${tail}`.trimEnd()
      );
      if (object.kind === 'environment') {
        throw new CommandProblem(`${object.label} can't be copied.`);
      }
      const times = readTimes(tail, 'copy');
      return {
        type: 'copy',
        object,
        times,
        preview: `Copy ${object.label}${times > 1 ? ` ${times} times` : ''}`
      };
    },
    suggest: (text, ctx, base) =>
      suggestObjects(
        ctx,
        base,
        text,
        ctx.objects().filter((object) => object.kind !== 'environment'),
        ''
      )
  },
  {
    name: 'replace',
    aliases: ['swap'],
    group: 'Change',
    summary: 'Swap an object for another model, or a lane for another type',
    usage: 'replace <object> with <thing>',
    examples: ['replace Tree with Palm Tree'],
    parse(text, ctx) {
      const { name, tail } = splitObject(text, '(?:with|by|for)(?=\\s|$)', ctx);
      const object = findObject(name, ctx, (label) =>
        `/replace ${label} ${tail || 'with'} `.replace(/ {2}$/, ' ')
      );
      const wanted = tail.replace(/^(?:with|by|for)\s*/i, '').trim();
      if (!wanted) incomplete(`Replace ${object.label} with what?`);
      const things = replacementsFor(object, ctx);
      if (!things.length) {
        throw new CommandProblem(
          `${object.label} can't be swapped. Delete it and add something else.`
        );
      }
      const thing = search(wanted, things)[0];
      if (!thing) {
        throw new CommandProblem(
          `Nothing called "${wanted}" can take its place.`
        );
      }
      return {
        type: 'replace',
        object,
        thing,
        preview: `Replace ${object.label} with ${thing.label}`
      };
    },
    suggest: (text, ctx, base) =>
      suggestObjectThen(
        ctx,
        base,
        text,
        (object, typed, after) => {
          const wanted = /^with\s+(.*)$/i.exec(typed);
          if (!wanted) return suggestWords(after, typed, [['with', '', true]]);
          return search(wanted[1], replacementsFor(object, ctx)).map(
            (thing) => ({
              text: `${after}with ${thing.label}`,
              label: thing.label,
              detail: thing.group,
              img: thing.img,
              kind: 'thing',
              final: true
            })
          );
        },
        ctx.objects().filter((object) => replacementsFor(object, ctx).length)
      )
  },
  {
    name: 'rename',
    aliases: ['name', 'call'],
    group: 'Change',
    summary: 'Give an object another name',
    usage: 'rename <object> to <name>',
    examples: ['rename Bench to Reading corner'],
    parse(text, ctx) {
      const { name, tail } = splitObject(text, '(?:to|as)(?=\\s|$)', ctx);
      const object = findObject(
        name,
        ctx,
        (label) => `/rename ${label} ${tail || 'to '}`
      );
      if (object.kind === 'environment') {
        throw new CommandProblem(`${object.label} can't be renamed.`);
      }
      const value = tail.replace(/^(?:to|as)\s*/i, '').trim();
      if (!value) incomplete(`Rename ${object.label} to what?`);
      return {
        type: 'rename',
        object,
        name: value,
        preview: `Rename ${object.label} to ${value}`
      };
    },
    suggest: (text, ctx, base) =>
      suggestObjectThen(ctx, base, text, (object, typed, after) =>
        suggestWords(after, typed, [['to', 'then the new name', true]])
      )
  },
  toggleCommand('hide', [], 'Hide an object without deleting it', false),
  toggleCommand('show', ['unhide'], 'Show a hidden object again', true),
  {
    name: 'select',
    aliases: ['pick', 'choose', 'click'],
    group: 'Look around',
    summary: 'Select an object, so that “it” means this one',
    usage: 'select <object>',
    examples: ['select Bench'],
    parse(text, ctx) {
      const object = findObject(text, ctx, (label) => `/select ${label}`);
      return { type: 'select', object, preview: `Select ${object.label}` };
    },
    suggest: (text, ctx, base) =>
      suggestObjects(ctx, base, text, ctx.objects(), '')
  },
  {
    name: 'look',
    aliases: [
      'look at',
      'focus',
      'focus on',
      'zoom to',
      'go to',
      'find',
      'view'
    ],
    group: 'Look around',
    summary: 'Move the camera to an object, or above the scene',
    usage: 'look at <object> | look from above',
    examples: ['look at Bench', 'look from above'],
    parse(text, ctx) {
      const typed = text.trim();
      if (/^(?:from )?(?:the )?(?:above|top|plan|map)$/i.test(typed)) {
        return { type: 'lookFromAbove', preview: 'Look from above' };
      }
      if (/^from\b/i.test(typed)) incomplete('Try: look from above');
      const object = findObject(
        typed.replace(/^at(?=\s|$)/i, ''),
        ctx,
        (label) => `/look at ${label}`
      );
      return { type: 'look', object, preview: `Look at ${object.label}` };
    },
    suggest(text, ctx, base) {
      const at = /^at\s+/i.exec(text);
      const objects = suggestObjects(
        ctx,
        `${base}${/at $/.test(base) ? '' : 'at '}`,
        at ? text.slice(at[0].length) : text,
        ctx.objects().filter((object) => object.kind !== 'environment'),
        ''
      );
      return at
        ? objects
        : [
            ...suggestWords(base, text, [
              ['from above', 'the whole scene from the top']
            ]),
            ...objects
          ];
    }
  },
  {
    name: 'sky',
    aliases: ['weather', 'lighting'],
    group: 'Scene',
    summary: 'Change the sky and the light',
    usage: 'sky <day | night | cloudy | …>',
    examples: ['sky night', 'sky foggy'],
    parse(text, ctx) {
      const skies = skyItems(ctx);
      const choices = skies.map(({ label }) => ({
        label,
        input: `/sky ${label}`
      }));
      const typed = text.trim().replace(/^to\s+/i, '');
      if (!typed) {
        throw new CommandProblem('Which sky?', { choices, incomplete: true });
      }
      const sky =
        skies.find(({ label }) => label === typed.toLowerCase()) ??
        search(typed.replaceAll('-', ' '), spaced(skies))[0];
      if (!sky) {
        throw new CommandProblem(`There is no "${typed}" sky.`, { choices });
      }
      const preset = sky.preset ?? sky.label;
      return { type: 'sky', preset, preview: `Change the sky to ${preset}` };
    },
    suggest: (text, ctx, base) =>
      search(text.replaceAll('-', ' '), spaced(skyItems(ctx))).map((sky) => ({
        text: `${base}${sky.preset}`,
        label: sky.preset,
        kind: 'word',
        final: true
      }))
  },
  {
    name: 'location',
    aliases: ['locate', 'map', 'city', 'set location'],
    group: 'Scene',
    summary: 'Put the scene on the map, with its real surroundings',
    usage: 'location',
    examples: ['location'],
    // The location window is where a place is searched for and paid for, so
    // whatever follows is left to it.
    parse: () => ({
      type: 'location',
      preview: 'Choose a location on the map'
    }),
    suggest: () => []
  },
  {
    name: 'title',
    aliases: ['scene title', 'name scene'],
    group: 'Scene',
    summary: 'Name the scene',
    usage: 'title <name>',
    examples: ['title Market Street redesign'],
    parse(text) {
      const title = text.trim();
      if (!title) incomplete('What should the scene be called?');
      return { type: 'title', title, preview: `Name the scene “${title}”` };
    },
    suggest: () => []
  },
  {
    name: 'undo',
    aliases: ['oops'],
    group: 'Scene',
    summary: 'Take back the last change, or several',
    usage: 'undo [times]',
    examples: ['undo', 'undo 3'],
    parse(text) {
      const times = readTimes(text, 'undo');
      return {
        type: 'undo',
        times,
        preview: `Undo ${times > 1 ? `${times} changes` : 'the last change'}`
      };
    },
    suggest: () => []
  },
  {
    name: 'redo',
    aliases: [],
    group: 'Scene',
    summary: 'Bring back what you undid',
    usage: 'redo [times]',
    examples: ['redo'],
    parse(text) {
      const times = readTimes(text, 'redo');
      return {
        type: 'redo',
        times,
        preview: `Redo ${times > 1 ? `${times} changes` : 'the last change'}`
      };
    },
    suggest: () => []
  },
  {
    name: 'list',
    aliases: ['ls'],
    group: 'Look around',
    summary: 'List what is in the scene, or what the library has',
    usage: 'list [thing]',
    examples: ['list', 'list trees'],
    parse(text, ctx) {
      const typed = text.trim();
      if (!typed || /^(?:objects|scene|layers)$/i.test(typed)) {
        return {
          type: 'list',
          items: ctx.objects(),
          preview: 'List the scene'
        };
      }
      const things = /^(?:things|library|models|everything)$/i.test(typed)
        ? ctx.things()
        : search(typed, ctx.things());
      return {
        type: 'listThings',
        items: things,
        name: typed,
        preview: `List ${typed} in the library`
      };
    },
    suggest: (text, ctx, base) =>
      [...new Set(ctx.things().map((thing) => thing.group))]
        .filter((group) =>
          group.toLowerCase().includes(text.trim().toLowerCase())
        )
        .map((group) => ({
          text: `${base}${group}`,
          label: group,
          detail: 'in the library',
          kind: 'word',
          final: true
        }))
  },
  simple(
    'photo',
    ['snapshot', 'screenshot', 'picture'],
    'Scene',
    'Take a picture of the current view',
    'Take a picture of the view'
  ),
  simple('play', ['start', 'run'], 'Scene', 'Play the scene', 'Play the scene'),
  simple(
    'save',
    [],
    'Scene',
    'Save the scene to your account',
    'Save the scene'
  ),
  {
    name: 'assistant',
    aliases: ['ai'],
    group: 'Console',
    summary: 'Turn the AI assistant on or off on this device',
    usage: 'assistant <on | off>',
    examples: ['assistant off'],
    parse(text) {
      const typed = text.trim();
      if (!YES.test(typed) && !NO.test(typed)) {
        incomplete('Turn the assistant on or off?');
      }
      const on = YES.test(typed);
      return {
        type: 'assistant',
        on,
        preview: `Turn the assistant ${on ? 'on' : 'off'}`
      };
    },
    suggest: (text, ctx, base) =>
      suggestWords(base, text, [
        ['on', 'plain sentences go to the assistant'],
        ['off', 'everything you type is a command']
      ])
  },
  {
    name: 'help',
    aliases: ['?', 'commands'],
    group: 'Console',
    summary: 'Show what you can type',
    usage: 'help [command]',
    examples: ['help', 'help add'],
    parse(text) {
      const command = text.trim() ? findCommand(text.trim())?.command : null;
      return {
        type: 'help',
        command: command ?? null,
        preview: command ? `How to use ${command.name}` : 'Show help'
      };
    },
    suggest: (text, ctx, base) =>
      COMMANDS.filter(({ name }) => name.startsWith(text.trim())).map(
        ({ name, summary }) => ({
          text: `${base}${name}`,
          label: name,
          detail: summary,
          kind: 'command',
          final: true
        })
      )
  },
  simple(
    'mcp',
    [],
    'Console',
    'Connect an AI agent over WebMCP or the MCP relay',
    'Show how to connect an AI agent'
  ),
  simple(
    'log',
    [],
    'Console',
    'Download what the assistant did in this session',
    'Download the assistant log'
  )
];

const spaced = (skies) =>
  skies.map(({ label, also }) => ({
    label: label.replaceAll('-', ' '),
    also,
    preset: label
  }));

/** "<thing> <place>": a full library name wins over words in the place. */
function splitThing(text, things) {
  const taken = takeLabel(text, things);
  const atStart = new RegExp(`^(?:${PLACE})`, 'i');
  if (taken && (!taken.rest || atStart.test(taken.rest))) {
    return { name: taken.item.label, tail: taken.rest };
  }
  const found = new RegExp(`\\s(?:${PLACE})`, 'i').exec(text);
  if (!found) return { name: text.trim(), tail: '' };
  return {
    name: text.slice(0, found.index).trim(),
    tail: text.slice(found.index).trim()
  };
}

/** A lane needs a street: the one named, the selected one, or the only one. */
function parseAddLane(thing, place, count, ctx) {
  if (count > 10) {
    throw new CommandProblem('You can add 1 to 10 lanes at a time.');
  }
  const streets = ctx.objects().filter((object) => object.kind === 'street');
  const selected = ctx.selected();
  const streetOf = (object) =>
    streets.find((street) => street.id === (object?.streetId ?? object?.id));
  if (place && !['on', 'next', 'side'].includes(place.kind)) {
    throw new CommandProblem(
      'A lane goes into a street: try left, right, or next to another lane.'
    );
  }
  if (place?.object && !streetOf(place.object)) {
    throw new CommandProblem(`${place.object.label} is not a street.`, {
      choices: streets.map(({ label }) => ({
        label,
        input: `/add ${thing.label} to ${label}`
      }))
    });
  }
  if (!streets.length) {
    throw new CommandProblem('There is no street yet. Add one first.', {
      choices: [{ label: 'add 60 ft Street', input: '/add 60 ft Street' }]
    });
  }
  const street =
    streetOf(place?.object) ??
    streetOf(selected) ??
    (streets.length === 1 ? streets[0] : null);
  if (!street) {
    throw new CommandProblem('Which street?', {
      choices: streets.map(({ label }) => ({
        label,
        input: `/add ${thing.label} to ${label}`
      }))
    });
  }
  const beside = isLane(place?.object) ? place.object : null;
  const side = place?.side ?? 'right';
  return {
    type: 'addLane',
    thing,
    street,
    beside,
    side,
    count,
    preview: `Add ${countLabel(count, thing.label)} to ${street.label}${
      beside ? `, next to ${beside.label}` : `, on the ${side}`
    }`
  };
}

function replacementsFor(object, ctx) {
  if (object.kind === 'lane') {
    // A building row's look is its own setting, not a lane type.
    return ctx
      .things()
      .filter((thing) => thing.kind === 'lane' && !thing.variant);
  }
  if (object.kind === 'model') {
    return ctx.things().filter((thing) => thing.kind === 'model');
  }
  return [];
}

// ---------------------------------------------------------------------------
// The line

// Longest first, so "look at" is read before "look".
const VERBS = COMMANDS.flatMap((command) =>
  [command.name, ...command.aliases].map((verb) => ({ verb, command }))
).sort((a, b) => b.verb.length - a.verb.length);

/** The command a line starts with: `{ command, verb, rest }`, or null. */
function findCommand(line) {
  const typed = line.toLowerCase();
  const found = VERBS.find(
    ({ verb }) =>
      typed.startsWith(verb) &&
      (typed.length === verb.length || /\s/.test(typed[verb.length]))
  );
  if (!found) return null;
  return { ...found, rest: line.slice(found.verb.length) };
}

const unslash = (line) => line.replace(/^\s*\/?\s*/, '');

/** Is this line meant for the command language whatever the assistant does? */
export const isCommandLine = (line) => /^\s*\//.test(line);

/** The command a line names, for what has to be loaded before parsing it. */
export const commandOf = (line) => findCommand(unslash(line))?.command ?? null;

/**
 * What `line` asks for, as `{ type, preview, ... }`. Throws a CommandProblem,
 * with lines that would work, when it can't be carried out.
 */
export function parse(line, ctx) {
  const typed = unslash(line).trimEnd();
  if (!typed) incomplete('Type a command.');
  const found = findCommand(typed);
  if (found) return found.command.parse(found.rest.trim(), ctx, found.verb);

  const first = typed.split(/\s/)[0].toLowerCase();
  const started = COMMANDS.filter(({ name }) => name.startsWith(first));
  // "del bench", "res tree 2x": the start of one command only.
  if (started.length === 1 && first.length >= 2) {
    return started[0].parse(typed.slice(first.length).trim(), ctx, first);
  }
  const choices = suggestUnknown(typed, ctx).map(({ text }) => ({
    label: text.slice(1).trim(),
    input: text
  }));
  throw new CommandProblem(
    choices.length
      ? `"${typed}" is not a command. Did you mean one of these?`
      : `I don't know how to "${typed}". Type /help for what you can do.`,
    {
      choices,
      incomplete: started.length > 1 && first === typed,
      unclear: !choices.length
    }
  );
}

/** No command yet: commands by name, then things and objects by theirs. */
function suggestUnknown(typed, ctx) {
  const commands = search(
    typed,
    COMMANDS.map((command) => ({
      label: command.name,
      also: command.aliases.join(' '),
      command
    }))
  ).map(({ command }) => commandSuggestion(command));
  if (typed.length < 2) return commands;
  const things = search(typed, ctx.things(), 5).map((thing) => ({
    text: `/add ${thing.label} `,
    label: `add ${thing.label}`,
    detail: thing.group,
    img: thing.img,
    kind: 'thing'
  }));
  const objects = search(typed, ctx.objects(), 3).map((object) => ({
    ...objectSuggestion(object, `/select ${object.label}`, ctx),
    label: `select ${object.label}`,
    final: true
  }));
  return [...commands, ...things, ...objects];
}

const commandSuggestion = ({ name, summary, usage }) => {
  // "undo [times]" can run as it is; "add <thing>" can't.
  const final = /^\w+(?: \[[^\]]*\])?$/.test(usage);
  return {
    text: final ? `/${name}` : `/${name} `,
    label: name,
    detail: summary,
    kind: 'command',
    final
  };
};

/**
 * What could come next: `[{ text, label, detail, kind, img, color, final }]`.
 * `text` is the whole new line; `final` lines are ready to run.
 */
export function suggest(line, ctx) {
  const typed = unslash(line);
  if (!typed) return COMMANDS.map(commandSuggestion);
  const found = findCommand(typed);
  let suggestions;
  if (!found || (!found.rest && found.verb !== typed.toLowerCase())) {
    suggestions = suggestUnknown(typed.trim(), ctx);
  } else if (!found.rest) {
    // The word is complete but may still grow: "add" shows add itself.
    suggestions = suggestUnknown(typed, ctx);
  } else {
    const text = found.rest.trimStart();
    suggestions = found.command.suggest(text, ctx, `/${found.verb} `);
  }
  const seen = new Set();
  const current = line.trimStart().toLowerCase();
  return suggestions
    .filter(({ text, kind }) => {
      if (seen.has(text)) return false;
      seen.add(text);
      // Nothing to gain from a suggestion that is already typed.
      return kind === 'hint' || text.toLowerCase() !== current;
    })
    .slice(0, MAX_SUGGESTIONS);
}

/**
 * What pressing Enter would do now, for the line under the input:
 * `{ ready, text }`.
 */
export function preview(line, ctx) {
  try {
    return { ready: true, text: parse(line, ctx).preview };
  } catch (error) {
    if (!(error instanceof CommandProblem)) throw error;
    const command = commandOf(line);
    return {
      ready: false,
      text: error.message,
      unclear: error.unclear,
      usage: command ? `/${command.usage}` : null
    };
  }
}
