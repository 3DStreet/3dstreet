/**
 * "Did you mean": lines to offer for a sentence the command language can't
 * read. The model (intentModel.js) says what the sentence is after, and this
 * turns that into commands about what is really in the scene and the library.
 * They are only ever offered, never run: a guess may be wrong.
 */
import { preview } from './language.js';
import { predict, unpack } from './intentModel.js';
import { matchScore, search, wordsOf } from './words.js';

const MAX_GUESSES = 5;
const MIN_SCORE = 0.08;

let model = null;
let loading = null;
export const isModelLoaded = () => model !== null;
export function loadModel() {
  loading ??= import(
    /* webpackChunkName: "console-intent-model" */ './intentModel.json'
  ).then(
    (module) => {
      model = unpack(module.default ?? module);
    },
    (error) => {
      loading = null;
      throw error;
    }
  );
  return loading;
}

// For goals about an object: what follows its name. A trailing space: there
// is more to type.
const ABOUT_OBJECT = {
  delete: ['delete {o}', 'hide {o}'],
  move: ['move {o} left', 'move {o} right', 'move {o} '],
  turn: ['turn {o} around', 'turn {o} left'],
  bigger: ['resize {o} bigger', 'resize {o} double'],
  smaller: ['resize {o} smaller', 'resize {o} half'],
  color: ['color {o} '],
  copy: ['copy {o}'],
  replace: ['replace {o} with '],
  rename: ['rename {o} to '],
  hide: ['hide {o}'],
  show: ['show {o}', 'look at {o}'],
  look: ['look at {o}'],
  select: ['select {o}'],
  settings: ['set {o} ']
};

// {sidewalk}: " on Sidewalk" where the scene has one.
const LINES = {
  above: ['look from above'],
  greenery: [
    'add 5 Tree{sidewalk}',
    'add Grass Strip',
    'add 3 Flowers{sidewalk}',
    'add 5 Bush{sidewalk}'
  ],
  seating: ['add Bench{sidewalk}', 'add Picnic Table', 'add Parklet'],
  people: ['add 5 people{sidewalk}', 'add Food cart with people'],
  cars: ['add Sedan{drive}', 'add Box Truck{drive}', 'add Driveable Taxi'],
  bikes: ['add Bike Lane', 'add Bike Rack{sidewalk}', 'add Cyclist 1{bike}'],
  transit: ['add Bus Lane', 'add Bus Stop{sidewalk}', 'add Rail Track'],
  calming: ['add Speed Hump', 'add 5 Bollard', 'add Bike Lane'],
  crossing: ['add Crosswalk Zebra Box', 'add Stop Sign', 'add Intersection'],
  walking: ['add Sidewalk', 'add Bench{sidewalk}'],
  lighting: ['add 4 Lamp Modern{sidewalk}', 'add 4 Lamp Traditional{sidewalk}'],
  shops: ['add Row of Shops', 'add Food cart with people'],
  houses: ['add Row of Houses', 'add Suburban House 1'],
  water: ['add Waterfront'],
  parking: ['add Parking Lane', 'add Parking Structure'],
  trash: ['add Trash Can{sidewalk}'],
  street: ['add 60 ft Street', 'add 40 ft Street', 'add 80 ft Street'],
  night: ['sky night'],
  day: ['sky day', 'sky sunny-noon'],
  sunset: ['sky sunny-afternoon', 'sky sunny-morning'],
  gray: ['sky cloudy', 'sky foggy'],
  location: ['location'],
  title: ['title '],
  undo: ['undo'],
  redo: ['redo'],
  list: ['list', 'list everything'],
  photo: ['photo'],
  play: ['play', 'add Driveable Taxi'],
  save: ['save'],
  help: ['help', 'add 60 ft Street']
};
// A wrong size or look is often one setting away for a street or a lane.
const LANE_WORDS = /\b(?:street|road|lane|sidewalk|pavement|avenue)s?\b/i;

const CLOSE = 3.5; // a whole word, or its plural

/** The items a sentence mentions, by any of its words; best first. */
function mentioned(text, items) {
  const found = new Map();
  for (const word of wordsOf(text)) {
    if (word.length < 3) continue;
    for (const item of items) {
      const score = matchScore([word], item);
      if (score >= CLOSE) found.set(item, (found.get(item) ?? 0) + score);
    }
  }
  return [...found].sort((a, b) => b[1] - a[1]).map(([item]) => item);
}

function linesFor(goal, text, ctx) {
  const objects = ctx.objects().filter(({ kind }) => kind !== 'environment');
  const lane = (name) => {
    const found = search(name, objects).find(({ kind }) => kind === 'lane');
    return found ? ` on ${found.label}` : '';
  };
  if (goal === 'add') {
    return mentioned(text, ctx.things())
      .slice(0, 3)
      .map(({ label }) => `add ${label}`);
  }
  if (ABOUT_OBJECT[goal]) {
    const named = mentioned(text, objects);
    const selected = ctx.selected();
    const about = named.length ? named : selected ? [selected] : [];
    // One object: all there is to do with it. Several: the first for each.
    const lines = ABOUT_OBJECT[goal];
    return about
      .slice(0, 3)
      .flatMap(({ label }) =>
        (about.length > 1 ? lines.slice(0, 1) : lines).map((line) =>
          line.replace('{o}', () => label)
        )
      );
  }
  return (LINES[goal] ?? []).map((line) =>
    line
      .replace('{sidewalk}', () => lane('sidewalk'))
      .replace('{drive}', () => lane('drive lane'))
      .replace('{bike}', () => lane('bike lane'))
  );
}

/** Suggestions for what `line` may mean; [] when the model has no idea. */
export function guess(line, ctx) {
  const text = line.replace(/^\s*\//, '');
  if (!model || text.trim().length < 3) return [];
  let goals = predict(text, model);
  if (!goals.length || goals[0].goal === 'none') return [];
  goals = goals
    .slice(0, 3)
    .filter(({ goal, score }) => goal !== 'none' && score >= MIN_SCORE);
  const perGoal = goals.map(({ goal }) => linesFor(goal, text, ctx));
  if (
    LANE_WORDS.test(text) &&
    goals.some(({ goal }) => /^(?:bigger|smaller)$/.test(goal))
  ) {
    perGoal.unshift(linesFor('settings', text, ctx));
  }
  // The likeliest goal's lines first, but something of every goal.
  const lines = [
    ...perGoal.flatMap((list) => list.slice(0, 1)),
    ...perGoal.flatMap((list) => list.slice(1))
  ];
  const guesses = [];
  for (const typed of new Set(lines)) {
    const final = !/\s$/.test(typed);
    const { ready } = preview(`/${typed}`, ctx);
    if (final && !ready) continue;
    guesses.push({
      text: `/${typed}`,
      label: typed.trim(),
      kind: 'guess',
      final
    });
  }
  return guesses.slice(0, MAX_GUESSES);
}
