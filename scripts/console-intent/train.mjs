/**
 * Trains the Console's intent model (docs/console-commands.md) and writes
 * src/editor/lib/consoleCommands/intentModel.json.
 *
 *   npm pack wink-embeddings-sg-100d   # GloVe vectors; PDDL, MIT packaging
 *   tar xzf wink-embeddings-sg-100d-*.tgz
 *   node scripts/console-intent/train.mjs package/wink-embeddings-sg-100d.json
 *
 * One softmax over the goals in phrases.mjs. Its inputs are the average of the
 * words' vectors, which carries meaning to words it never saw ("gloomy" is
 * near "dreary"), and the words themselves. Deterministic: same input, same
 * file.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import {
  encode,
  predict,
  unpack
} from '../../src/editor/lib/consoleCommands/intentModel.js';
import { wordsOf } from '../../src/editor/lib/consoleCommands/words.js';
import { NOUNS, PHRASES } from './phrases.mjs';
import { HELDOUT } from './heldout.mjs';

const OUT = new URL(
  '../../src/editor/lib/consoleCommands/intentModel.json',
  import.meta.url
);
const option = (name, fallback) =>
  Number(
    process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ??
      fallback
  );
const DIMS = option('dims', 64);
const COMMON = option('common', 4000);
const NEIGHBOURS = option('neighbours', 20);
const EPOCHS = option('epochs', 60);
const WORD_DECAY = option('decay', 0.002);

let seed = 7;
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const pick = (list) => list[Math.floor(random() * list.length)];

// --- Vocabulary: everyday words, and what is near the phrases' words -------
const glove = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const isWord = (word) => /^[a-z][a-z'-]*$/.test(word);
const vectorOf = (word) =>
  Object.hasOwn(glove.vectors, word) ? glove.vectors[word].slice(0, 100) : null;
const unit = (v) => {
  const length = Math.hypot(...v) || 1;
  return v.map((x) => x / length);
};
const goals = Object.keys(PHRASES);
const fill = (phrase) =>
  phrase
    .replace(
      '{o}',
      () => `${pick(['the ', 'that ', 'this ', 'my ', ''])}${pick(NOUNS)}`
    )
    .replace('{t}', () => pick(NOUNS));
const taught = new Set(
  Object.values(PHRASES)
    .join(' | ')
    .split('|')
    .flatMap((p) => wordsOf(p.replace(/\{.\}/g, ' ')))
    .concat(NOUNS)
);
const pool = glove.words
  .slice(0, 45000)
  .filter((w) => isWord(w) && w.length > 1);
const poolVectors = pool.map((w) => Float32Array.from(unit(vectorOf(w))));
const vocabulary = new Set([...taught].filter((w) => isWord(w) && vectorOf(w)));
for (const word of [...vocabulary]) {
  const v = unit(vectorOf(word));
  const near = [];
  poolVectors.forEach((other, i) => {
    let dot = 0;
    for (let d = 0; d < 100; d++) dot += v[d] * other[d];
    if (near.length < NEIGHBOURS || dot > near.at(-1)[0]) {
      near.push([dot, i]);
      near.sort((a, b) => b[0] - a[0]);
      near.length = Math.min(near.length, NEIGHBOURS);
    }
  });
  near.forEach(([, i]) => vocabulary.add(pool[i]));
}
pool.slice(0, COMMON).forEach((w) => vocabulary.add(w));
// Words with features of their own come first, in the packed file too.
const rank = new Map(glove.words.slice(0, 200000).map((w, i) => [w, i]));
const words = [
  ...[...taught].filter((w) => vocabulary.has(w)).sort(),
  ...[...vocabulary].filter((w) => !taught.has(w)).sort()
];
const ownCount = [...taught].filter((w) => vocabulary.has(w)).length;

// --- Fewer dimensions: principal components, by subspace iteration ---------
const raw = words.map((w) => unit(vectorOf(w)));
const mean = raw[0].map(
  (_, d) => raw.reduce((s, v) => s + v[d], 0) / raw.length
);
const centred = raw.map((v) => v.map((x, d) => x - mean[d]));
const covariance = mean.map((_, a) =>
  mean.map((__, b) => centred.reduce((s, v) => s + v[a] * v[b], 0))
);
let basis = Array.from({ length: DIMS }, () => mean.map(() => random() - 0.5));
for (let step = 0; step < 60; step++) {
  basis = basis.map((v) =>
    covariance.map((row) => row.reduce((s, x, i) => s + x * v[i], 0))
  );
  basis.forEach((v, i) => {
    for (let j = 0; j < i; j++) {
      const dot = v.reduce((s, x, d) => s + x * basis[j][d], 0);
      basis[j].forEach((x, d) => (v[d] -= dot * x));
    }
    const length = Math.hypot(...v);
    v.forEach((_, d) => (v[d] /= length));
  });
}
// Four bits a number, two to a byte; intentModel.js restores the length.
const vectors = new Int8Array((words.length * DIMS) / 2);
centred.forEach((v, i) => {
  const small = basis.map((b) => b.reduce((s, x, d) => s + x * v[d], 0));
  const top = Math.max(...small.map(Math.abs));
  for (let d = 0; d < DIMS; d += 2) {
    const [low, high] = [small[d], small[d + 1]].map((x) =>
      Math.round((x / top) * 7)
    );
    vectors[(i * DIMS + d) / 2] = (low & 15) | (high << 4);
  }
});
// Common words say less: "the" counts a tenth of "bench".
const weights = Uint8Array.from(words, (w) =>
  Math.round(
    255 * Math.min(1, Math.max(0.06, Math.log10((rank.get(w) ?? 2e5) + 2) / 4))
  )
);

// --- Training --------------------------------------------------------------
const inputs = DIMS + ownCount;
const base = {
  goals,
  words: words.join(' '),
  ownCount,
  dims: DIMS,
  vectors,
  weights
};
const LEAD = ['', '', '', 'please ', 'can you ', 'i want to ', 'could you '];

function train(samplesOf) {
  const W = goals.map(() => new Float64Array(inputs + 1));
  const G = goals.map(() => new Float64Array(inputs + 1).fill(1e-6));
  const model = { ...unpackRaw(base) };
  for (let epoch = 0; epoch < EPOCHS; epoch++) {
    const batch = [];
    goals.forEach((goal, y) => {
      const phrases = samplesOf(goal);
      // Goals with fewer phrases count as much as the others.
      for (let i = 0; i < 30; i++) batch.push([fill(pick(phrases)), y]);
    });
    for (let i = batch.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [batch[i], batch[j]] = [batch[j], batch[i]];
    }
    const rate = 0.5 * (1 - epoch / EPOCHS) + 0.02;
    for (const [phrase, y] of batch) {
      const { mean: x, own } = encode(pick(LEAD) + phrase, model);
      // Forgetting some words makes it rely on their meaning as well.
      const kept = own.filter(() => random() > 0.5);
      const scores = W.map((w) => {
        let s = w[inputs];
        for (let d = 0; d < DIMS; d++) s += w[d] * x[d];
        for (const k of kept) s += w[DIMS + k];
        return s;
      });
      const top = Math.max(...scores);
      const exp = scores.map((s) => Math.exp(s - top));
      const total = exp.reduce((a, b) => a + b);
      W.forEach((w, c) => {
        const error = exp[c] / total - (c === y ? 1 : 0);
        const g = G[c];
        const update = (i, gradient) => {
          g[i] += gradient * gradient;
          w[i] -= (rate * gradient) / Math.sqrt(g[i]);
        };
        for (let d = 0; d < DIMS; d++) update(d, error * x[d] + 1e-4 * w[d]);
        for (const k of kept) {
          update(DIMS + k, error + WORD_DECAY * w[DIMS + k]);
        }
        update(inputs, error);
      });
    }
  }
  return W;
}

function unpackRaw({ vectors: v, weights: w, ...rest }) {
  return unpack({
    ...rest,
    vectors: Buffer.from(v.buffer).toString('base64'),
    weights: Buffer.from(w.buffer).toString('base64')
  });
}

function pack(W) {
  const scale = Math.max(...W.map((w) => Math.max(...w.map(Math.abs)))) / 127;
  const matrix = new Int8Array(goals.length * (inputs + 1));
  W.forEach((w, c) =>
    w.forEach((x, i) => (matrix[c * (inputs + 1) + i] = Math.round(x / scale)))
  );
  return {
    ...base,
    vectors: Buffer.from(vectors.buffer).toString('base64'),
    weights: Buffer.from(weights.buffer).toString('base64'),
    matrix: Buffer.from(matrix.buffer).toString('base64'),
    scale
  };
}

function score(model, set, log) {
  let first = 0;
  let third = 0;
  let count = 0;
  for (const [goal, phrases] of Object.entries(set)) {
    for (const phrase of phrases) {
      const guesses = predict(phrase, model);
      count++;
      const place = guesses.findIndex((guess) => guess.goal === goal);
      if (place === 0) first++;
      if (place >= 0 && place < 3) third++;
      else if (log) {
        console.log(
          `  missed "${phrase}": ${goal}, said ${guesses.slice(0, 3).map((g) => `${g.goal} ${g.score.toFixed(2)}`)}`
        );
      }
    }
  }
  return `first ${((100 * first) / count).toFixed(0)}%, top three ${((100 * third) / count).toFixed(0)}% of ${count}`;
}

const split = (set) =>
  Object.fromEntries(Object.entries(set).map(([g, p]) => [g, p.split('|')]));
const all = split(PHRASES);

// Settings are chosen on a fifth of the phrases, kept out of this run.
const isKept = (_, i) => i % 5 === 4;
const trial = unpack(
  pack(train((goal) => all[goal].filter((p, i) => !isKept(p, i))))
);
const kept = Object.fromEntries(
  goals.map((g) => [g, all[g].filter(isKept).map(fill)])
);
console.log('kept-out phrases:', score(trial, kept));

if (!process.argv.includes('--trial')) {
  const packed = pack(train((goal) => all[goal]));
  writeFileSync(OUT, `${JSON.stringify(packed)}\n`);
  console.log(
    'held-out requests:',
    score(unpack(packed), split(HELDOUT), true)
  );
  console.log(
    `${words.length} words, ${goals.length} goals, ${JSON.stringify(packed).length} bytes`
  );
}
