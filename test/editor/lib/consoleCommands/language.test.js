import { describe, expect, it } from 'vitest';
import {
  COMMANDS,
  CommandProblem,
  parse,
  preview,
  suggest
} from '../../../../src/editor/lib/consoleCommands/language.js';
import {
  alsoCalled,
  numberDuplicates
} from '../../../../src/editor/lib/consoleCommands/words.js';

const model = (label, group = 'models') => ({
  label,
  name: label,
  id: label.toLowerCase().replaceAll(' ', '-'),
  kind: 'model',
  group,
  also: alsoCalled(label, '', group)
});

const THINGS = [
  {
    label: '40 ft Street',
    name: '40 ft Street',
    id: 's40',
    kind: 'street',
    group: 'streets',
    also: 'road foot feet',
    priority: 0.5
  },
  {
    label: '60 ft Street',
    name: '60 ft Street',
    id: 's60',
    kind: 'street',
    group: 'streets',
    also: 'road foot feet',
    priority: 0.6
  },
  {
    label: 'Bike Lane',
    name: 'Bike Lane',
    id: 'bike-lane',
    kind: 'lane',
    group: 'lanes',
    also: 'bicycle cycle',
    width: 1.8,
    priority: 0.1
  },
  {
    label: 'Row of Shops',
    name: 'Row of Shops',
    id: 'boundary',
    kind: 'lane',
    variant: 'brownstone',
    group: 'lanes',
    also: 'buildings',
    width: 20,
    priority: 0.1
  },
  { ...model('Box', 'shapes'), kind: 'shape' },
  model('Tree'),
  model('Palm Tree'),
  model('Bench'),
  model('Bus', 'transit'),
  model('Bus Stop'),
  model('Sedan', 'vehicles'),
  model('Street Lamp')
];

const COLOR = {
  label: 'color',
  property: 'color',
  componentName: 'street-segment',
  component: 'street segment',
  type: 'color',
  value: '#ffffff'
};
const SETTINGS = {
  street: [
    {
      label: 'length',
      property: 'length',
      componentName: 'managed-street',
      component: 'managed street',
      type: 'number',
      isLength: true,
      value: 60
    },
    {
      label: 'show vehicles',
      property: 'showVehicles',
      componentName: 'managed-street',
      component: 'managed street',
      type: 'boolean',
      value: true
    }
  ],
  lane: [
    {
      label: 'width',
      property: 'width',
      componentName: 'street-segment',
      component: 'street segment',
      type: 'number',
      isLength: true,
      value: 1.8
    },
    {
      label: 'direction',
      property: 'direction',
      componentName: 'street-segment',
      component: 'street segment',
      type: 'string',
      options: ['none', 'inbound', 'outbound'],
      value: 'none'
    },
    COLOR
  ]
};

const STREET = { id: 'st', kind: 'street', label: '60 ft Street' };
const SIDEWALK = {
  id: 'sw',
  kind: 'lane',
  label: 'Sidewalk',
  streetId: 'st'
};
const BIKE = { id: 'bl', kind: 'lane', label: 'Bike Lane', streetId: 'st' };
const SIDEWALK2 = { ...SIDEWALK, id: 'sw2' };
const BENCH = { id: 'be', kind: 'model', label: 'Bench' };
const BENCH2 = { id: 'be2', kind: 'model', label: 'Bench' };
const TREE = { id: 'tr', kind: 'model', label: 'Tree' };
const SKY = {
  id: 'environment',
  kind: 'environment',
  label: 'Environment',
  also: 'sky'
};

function context({
  objects = [STREET, SIDEWALK, BIKE, SIDEWALK2, BENCH, TREE, SKY],
  selected = null,
  units = 'metric'
} = {}) {
  const items = numberDuplicates(objects.map((object) => ({ ...object })));
  return {
    units,
    things: () => THINGS,
    objects: () => items,
    selected: () => items.find(({ id }) => id === selected) ?? null,
    settings: ({ kind }) => SETTINGS[kind] ?? [],
    skies: () => ['day', 'night', 'sunny-morning', 'cloudy', 'foggy']
  };
}

const read = (line, options) => parse(line, context(options));
const problem = (line, options) => {
  try {
    read(line, options);
  } catch (error) {
    expect(error).toBeInstanceOf(CommandProblem);
    return error;
  }
  throw new Error(`"${line}" was understood`);
};
const labels = (line, options) =>
  suggest(line, context(options)).map(({ label }) => label);

describe('add', () => {
  it.each([
    ['add a tree', 'Tree', 1],
    ['/add tree', 'Tree', 1],
    ['put 3 trees', 'Tree', 3],
    ['add three palm trees', 'Palm Tree', 3],
    ['add trees', 'Tree', 5],
    ['add a row of trees', 'Tree', 5],
    ['add bus stop', 'Bus Stop', 1],
    ['add 2 buses', 'Bus', 2],
    ['add bnech', 'Bench', 1],
    ['add a car', 'Sedan', 1],
    ['add street', '60 ft Street', 1],
    ['add 40 ft street', '40 ft Street', 1],
    ['add street lamp', 'Street Lamp', 1],
    ['add a cube', 'Box', 1]
  ])('%s', (line, label, count) => {
    const action = read(line);
    expect(action.type).toBe('add');
    expect(action.thing.label).toBe(label);
    expect(action.count).toBe(count);
  });

  it('reads places', () => {
    expect(read('add bench at 5 10').place).toEqual({
      kind: 'point',
      point: { x: 5, y: null, z: 10 }
    });
    expect(read('add 5 trees on sidewalk #2 every 3 m')).toMatchObject({
      count: 5,
      spacing: 3,
      place: { kind: 'on', object: { id: 'sw2' } }
    });
    expect(read('add bench next to tree').place).toMatchObject({
      kind: 'next',
      object: { id: 'tr' }
    });
    expect(read('add bus stop to the left of the bench').place).toMatchObject({
      kind: 'next',
      side: 'left',
      object: { id: 'be' }
    });
  });

  it('reads bare numbers in the user’s units', () => {
    const { place } = read('add bench at 10 20', { units: 'imperial' });
    expect(place.point.x).toBeCloseTo(3.048);
  });

  it('places on the best match, and asks before changing one of several', () => {
    expect(read('add 3 trees on sidewalks').place.object.id).toBe('sw');
    expect(problem('hide sidewalks').choices).toEqual([
      { label: 'Sidewalk', input: '/hide Sidewalk' },
      { label: 'Sidewalk #2', input: '/hide Sidewalk #2' }
    ]);
  });

  it('puts a lane in the street', () => {
    expect(read('add bike lane')).toMatchObject({
      type: 'addLane',
      street: { id: 'st' },
      side: 'right',
      count: 1
    });
    expect(read('add a bike lane on the left').side).toBe('left');
    expect(read('add bike lane next to sidewalk #2')).toMatchObject({
      beside: { id: 'sw2' },
      street: { id: 'st' }
    });
    expect(problem('add bike lane', { objects: [SKY] }).choices[0].input).toBe(
      '/add 60 ft Street'
    );
    expect(read('add row of shops').thing.variant).toBe('brownstone');
  });

  it('refuses what it does not have', () => {
    expect(problem('add unicorn').choices.length).toBeGreaterThan(0);
    expect(problem('add 1000 trees').message).toMatch(/1 to 100/);
    expect(problem('add 2 streets').message).toMatch(/one at a time/);
  });
});

describe('changing things', () => {
  it('moves', () => {
    expect(read('move bench left 2')).toMatchObject({
      type: 'moveBy',
      direction: 'left',
      distance: 2
    });
    expect(read('move the bench 2 m to the left').distance).toBe(2);
    expect(read('move it up', { selected: 'be' })).toMatchObject({
      object: { id: 'be' },
      direction: 'up',
      distance: 1
    });
    expect(read('move left 3 ft', { selected: 'be' }).distance).toBeCloseTo(
      0.9144
    );
    expect(read('move bench to 5 10')).toMatchObject({
      type: 'moveTo',
      place: { kind: 'point' }
    });
    expect(read('move bench next to tree').place.object.id).toBe('tr');
    expect(problem('move bike lane left').message).toMatch(/laid out/);
  });

  it('turns and resizes', () => {
    expect(read('turn bench 90').degrees).toBe(90);
    expect(read('turn bench right 45').degrees).toBe(-45);
    expect(read('turn bench around').degrees).toBe(180);
    expect(read('resize tree 2x').factor).toBe(2);
    expect(read('shrink tree').factor).toBe(0.8);
    expect(read('resize tree 3 m tall')).toMatchObject({
      type: 'resizeTo',
      dimension: 'height',
      target: 3
    });
    expect(problem('resize 60 ft street 2x').choices[0].input).toBe(
      '/set 60 ft Street length '
    );
  });

  it('colors and sets', () => {
    expect(read('color bike lane green')).toMatchObject({
      type: 'set',
      value: '#43a047'
    });
    expect(read('paint bike lane dark gray').value).toBe('#444444');
    expect(problem('color bench red').message).toMatch(/own look/);
    expect(read('set 60 ft street length 100')).toMatchObject({
      type: 'set',
      value: 100,
      setting: { property: 'length' }
    });
    expect(read('set bike lane width to 6 ft').value).toBeCloseTo(1.8288);
    expect(read('set 60 ft street show vehicles off').value).toBe(false);
    expect(read('set length 80', { selected: 'st' }).value).toBe(80);
    expect(problem('set bike lane direction sideways').choices).toHaveLength(3);
    expect(read('change the sky to night')).toMatchObject({
      type: 'sky',
      preset: 'night'
    });
  });

  it('never guesses what to delete', () => {
    const objects = [BENCH, BENCH2, SKY];
    expect(read('delete bench', { objects }).object.id).toBe('be');
    expect(read('remove bench #2', { objects }).object.id).toBe('be2');
    expect(problem('delete benches', { objects }).choices).toHaveLength(2);
    expect(read('delete it', { objects, selected: 'be2' }).object.id).toBe(
      'be2'
    );
    expect(problem('delete it', { objects }).choices).toHaveLength(2);
    expect(problem('delete environment').message).toMatch(/can't be deleted/);
  });

  it('copies, replaces, renames and hides', () => {
    expect(read('copy bench 3').times).toBe(3);
    expect(read('replace tree with palm').thing.label).toBe('Palm Tree');
    expect(read('rename bench to Reading Corner').name).toBe('Reading Corner');
    expect(read('hide bench').visible).toBe(false);
    expect(read('unhide bench').visible).toBe(true);
  });
});

describe('the scene', () => {
  it.each([
    ['sky sunrise', { type: 'sky', preset: 'sunny-morning' }],
    ['location', { type: 'location' }],
    ['location oakland', { type: 'location' }],
    ['title Market Street', { type: 'title', title: 'Market Street' }],
    ['undo', { type: 'undo', times: 1 }],
    ['undo 3', { times: 3 }],
    ['look from above', { type: 'lookFromAbove' }],
    ['look at bench', { type: 'look', object: { id: 'be' } }],
    ['list trees', { type: 'listThings' }],
    ['ai off', { type: 'assistant', on: false }],
    ['help add', { type: 'help', command: { name: 'add' } }]
  ])('%s', (line, expected) => {
    expect(read(line)).toMatchObject(expected);
  });
});

describe('suggestions', () => {
  it('starts with the commands', () => {
    expect(labels('')).toEqual(COMMANDS.map(({ name }) => name));
    expect(labels('/')).toHaveLength(COMMANDS.length);
    expect(labels('/de')[0]).toBe('delete');
  });

  it('offers things, then places, then objects', () => {
    expect(labels('/add be')[0]).toBe('Bench');
    expect(labels('/add 3 palm')).toEqual(['Palm Tree']);
    expect(labels('/add Bench ')).toEqual(['on', 'next to', 'at']);
    expect(labels('/add Bench on side')).toEqual(['Sidewalk', 'Sidewalk #2']);
    expect(labels('/add Bike Lane ')).toContain('left');
  });

  it('offers objects, settings and values', () => {
    expect(labels('/move ', { selected: 'tr' })[0]).toBe('Tree');
    expect(labels('/move Bench ')).toContain('left');
    expect(labels('/set Bike Lane ')).toEqual(['width', 'direction', 'color']);
    expect(labels('/set Bike Lane direction ')).toEqual([
      'none',
      'inbound',
      'outbound'
    ]);
    expect(labels('/color Bike Lane gr')).toContain('green');
  });

  it('turns a plain word into something to do with it', () => {
    expect(labels('bench')).toEqual(['add Bench', 'select Bench']);
    expect(problem('bench').choices.length).toBeGreaterThan(0);
  });

  it('leads to lines that run, by accepting alone', () => {
    const ctx = context();
    for (const { text, final } of suggest('/', ctx)) {
      if (final) expect(preview(text, ctx).ready).toBe(true);
    }
    for (const line of ['/delete ', '/color Bike Lane ', '/sky ', '/hide ']) {
      for (const { text } of suggest(line, ctx)) {
        expect(preview(text, ctx)).toMatchObject({ ready: true });
      }
    }
  });
});

it('understands its own examples and survives any half-typed line', () => {
  const ctx = context({
    objects: [
      STREET,
      SIDEWALK,
      BIKE,
      BENCH,
      TREE,
      SKY,
      { id: 'bs', kind: 'model', label: 'Bus Stop' },
      { id: 'bx', kind: 'lane', label: 'Box' }
    ],
    selected: 'be'
  });
  for (const { examples } of COMMANDS) {
    for (const example of examples) {
      if (!/Box/.test(example)) {
        expect(preview(example, ctx), example).toMatchObject({ ready: true });
      }
      for (let end = 0; end <= example.length; end++) {
        const typed = `/${example.slice(0, end)}`;
        expect(Array.isArray(suggest(typed, ctx))).toBe(true);
        expect(preview(typed, ctx).text, typed).toBeTruthy();
      }
    }
  }
});
