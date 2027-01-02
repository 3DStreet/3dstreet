/**
 * Words: how typed text is compared with the names of things. Pure, so the
 * whole command language can be tested without an editor.
 */

/** Lowercase, without accents or punctuation that carries no meaning. */
export function normalize(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[’′‘`]/g, "'")
    .replace(/[^\p{L}\p{N}#.%+'-]/gu, '')
    .replace(/^[-'.](?!\d)|['.-]$/g, '');
}

/**
 * The words of `text`: `{ norm, start, end }`, where start and end are offsets
 * in `text`, so the untouched original can be read back. Pieces that are only
 * punctuation (the "•" in layer names) are left out.
 */
export function tokenize(text) {
  const tokens = [];
  for (const match of String(text ?? '').matchAll(/[^\s_/]+/g)) {
    const norm = normalize(match[0]);
    if (norm) {
      tokens.push({
        norm,
        start: match.index,
        end: match.index + match[0].length
      });
    }
  }
  return tokens;
}

export const wordsOf = (text) => tokenize(text).map((token) => token.norm);

const FILLER = new Set(['a', 'an', 'the', 'some', 'my', 'of', 'row', 'line']);

/** Singular readings of an English word: "benches" → bench, "buses" → bus. */
function variants(word) {
  const out = [word];
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) {
    out.push(word.slice(0, -1));
    if (/(ch|sh|s|x|z)es$/.test(word)) out.push(word.slice(0, -2));
    if (word.endsWith('ies')) out.push(`${word.slice(0, -3)}y`);
  }
  return out;
}

/** Is `a` one typo (a wrong, missing, extra or swapped letter) from `b`? */
function oneTypoApart(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const restA = a.slice(i);
  const restB = b.slice(i);
  return (
    restA.slice(1) === restB.slice(1) ||
    restA.slice(1) === restB ||
    restA === restB.slice(1) ||
    (restA.length > 1 &&
      restA[0] === restB[1] &&
      restA[1] === restB[0] &&
      restA.slice(2) === restB.slice(2))
  );
}

function wordScore(typed, word) {
  let best = 0;
  for (const form of variants(typed)) {
    if (form === word) return 4;
    if (word.startsWith(form)) best = Math.max(best, 2 + form.length / 20);
    else if (form.length >= 3 && word.includes(form)) best = Math.max(best, 1);
    else if (
      form.length >= 4 &&
      word.length >= 4 &&
      (oneTypoApart(form, word) ||
        oneTypoApart(form, word.slice(0, form.length)))
    ) {
      best = Math.max(best, 0.6);
    }
  }
  return best;
}

/**
 * How well `query` (normalized words) names an item with a `label` and
 * optional `also` (other words people use for it). 0: it doesn't. Every typed
 * word has to match something.
 */
export function matchScore(query, item) {
  const words = query.filter((word) => !FILLER.has(word));
  if (!words.length) return query.length ? 0 : 1;
  const own = (item.ownWords ??= wordsOf(item.label));
  const also = (item.alsoWords ??= wordsOf(item.also ?? ''));
  let total = 0;
  for (const typed of words) {
    let best = 0;
    for (const word of own) best = Math.max(best, wordScore(typed, word));
    for (const word of also) {
      best = Math.max(best, wordScore(typed, word) * 0.9);
    }
    if (!best) return 0;
    total += best;
  }
  // Of equal matches, the shorter name is the plainer thing.
  const startsWithIt = own[0]?.startsWith(variants(words[0]).at(-1)) ? 0.5 : 0;
  return total / words.length + startsWithIt - own.length * 0.03;
}

/** The items `text` may mean, best first. Empty text: all, as they come. */
export function search(text, items, limit = Infinity) {
  const query = wordsOf(text);
  if (!query.length) return items.slice(0, limit);
  return items
    .map((item, index) => ({
      item,
      index,
      score: matchScore(query, item) + (item.priority ?? 0)
    }))
    .filter(({ item, score }) => score > (item.priority ?? 0))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map(({ item }) => item);
}

/**
 * The item whose full label `text` starts with, and the text after it. The
 * longest label wins, so "Bus Stop" is never read as "Bus".
 */
export function takeLabel(text, items) {
  const tokens = tokenize(text);
  let found = null;
  for (const item of items) {
    const own = (item.ownWords ??= wordsOf(item.label));
    if (!own.length || own.length > tokens.length) continue;
    if (found && own.length <= found.length) continue;
    if (own.every((word, i) => word === tokens[i].norm)) {
      found = { item, length: own.length };
    }
  }
  if (!found) return null;
  return {
    item: found.item,
    rest: text.slice(tokens[found.length - 1].end).trimStart()
  };
}

/** Gives items that share a label a number: "Bench", "Bench #2". In place. */
export function numberDuplicates(items) {
  const seen = new Map();
  for (const item of items) {
    const key = wordsOf(item.label).join(' ');
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count > 1) item.label = `${item.label} #${count}`;
  }
  return items;
}

/** Color names people type, as the editor stores colors. */
export const COLORS = {
  red: '#e53935',
  orange: '#fb8c00',
  yellow: '#fdd835',
  green: '#43a047',
  teal: '#00897b',
  cyan: '#00bcd4',
  blue: '#2962ff',
  navy: '#1a237e',
  purple: '#8e24aa',
  magenta: '#d81bb0',
  pink: '#f48fb1',
  brown: '#6d4c41',
  tan: '#d2b48c',
  white: '#ffffff',
  'light gray': '#dddddd',
  gray: '#888888',
  'dark gray': '#444444',
  black: '#000000'
};

/** A typed color as `{ name, hex }`, or null. */
export function parseColor(text) {
  const typed = String(text ?? '')
    .trim()
    .toLowerCase()
    .replace(/grey/g, 'gray');
  if (COLORS[typed]) return { name: typed, hex: COLORS[typed] };
  const hex = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/.exec(typed)?.[1];
  // "add" and "bad" are hex digits too: three letters need the #.
  if (!hex || (hex.length === 3 && !typed.startsWith('#'))) return null;
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  return { name: `#${full}`, hex: `#${full}` };
}

// What people call things, by what the catalog calls them: a pattern over
// "name id category", and the words it also answers to.
const ALSO_CALLED = [
  [/sedan|suv|hatchback|cruise|waymo/, 'car cars auto automobile vehicle'],
  [/truck|trailer/, 'lorry vehicle'],
  [/fire/, 'emergency engine'],
  [/motorbike/, 'motorcycle moped vehicle'],
  [/tuk/, 'rickshaw vehicle'],
  [/\bbus\b(?! stop)|minibus/, 'transit coach vehicle'],
  [/\btram\b|trolley/, 'streetcar train light rail transit vehicle'],
  [/character|\bchar\d/, 'person people pedestrian human man woman walker'],
  [/cyclist/, 'bike bicycle rider person biker'],
  [/\bbike\b|bicycle/, 'bike bicycle cycle'],
  [/scooter/, 'escooter'],
  [/lamp|light pole/, 'light streetlight street light lamppost post'],
  [/utility pole/, 'power telephone electric'],
  [/trash (bin|can)/, 'garbage rubbish litter waste can bin'],
  [/tree|palm/, 'tree plant'],
  [/bush/, 'shrub hedge plant'],
  [/flower|planter|urn|potted|cactus/, 'plant pot garden'],
  [/suburban house|single family|townhouse/, 'house home residential'],
  [/buildings/, 'building'],
  [/mixed/, 'shop store apartment apartments'],
  [/big box/, 'store supermarket mall shop'],
  [/parking structure/, 'garage'],
  [/bus stop|busstop/, 'shelter transit'],
  [/cone/, 'pylon'],
  [/barricade|barrier/, 'barrier construction roadblock'],
  [/bollard|safehit/, 'post pole delineator'],
  [/signal/, 'traffic light stoplight'],
  [/crosswalk/, 'zebra crossing'],
  [/speed hump|bumps/, 'speed bump'],
  [/bench/, 'seat'],
  [/mailbox/, 'post box letterbox'],
  [/seating|dining|picnic/, 'table cafe chairs restaurant'],
  [/tent|food ?cart/, 'market stall vendor'],
  [/sign/, 'sign'],
  [/wayfinding/, 'map sign kiosk'],
  [/box|sphere|cone|cylinder|pyramid|dome|pill/, 'shape'],
  [/\bbox\b/, 'cube block'],
  [/sphere/, 'ball'],
  [/pill/, 'capsule']
];

/** Other words for a catalog item, from its name, id and category. */
export function alsoCalled(name, id = '', category = '') {
  const text = `${name} ${id} ${category}`.toLowerCase().replaceAll('_', ' ');
  return ALSO_CALLED.filter(([pattern]) => pattern.test(text))
    .map(([, words]) => words)
    .concat(category)
    .join(' ');
}
