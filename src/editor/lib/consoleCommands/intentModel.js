/**
 * The small intent model behind "did you mean": which goal a sentence is
 * after ("my grandma needs to rest" → seating). Pure and instant, no network
 * and no AI service; scripts/console-intent/train.mjs trains it.
 */
import { wordsOf } from './words.js';

const bytes = (base64) =>
  Int8Array.from(atob(base64), (char) => (char.charCodeAt(0) << 24) >> 24);

/** Word vectors, four bits a number, back at length 1. */
function unpackVectors(base64, dims) {
  const packed = bytes(base64);
  const vectors = new Float32Array(packed.length * 2);
  for (let start = 0; start < vectors.length; start += dims) {
    let length = 0;
    for (let i = start; i < start + dims; i++) {
      const byte = packed[i >> 1];
      vectors[i] = i % 2 ? byte >> 4 : (byte << 28) >> 28;
      length += vectors[i] ** 2;
    }
    length = Math.sqrt(length) || 1;
    for (let i = start; i < start + dims; i++) vectors[i] /= length;
  }
  return vectors;
}

/** The packed JSON as something to compute with. */
export function unpack(packed) {
  const words = packed.words.split(' ');
  const weights = new Uint8Array(bytes(packed.weights).buffer);
  return {
    goals: packed.goals,
    dims: packed.dims,
    ownCount: packed.ownCount,
    words,
    index: new Map(words.map((word, i) => [word, i])),
    vectors: unpackVectors(packed.vectors, packed.dims),
    weights,
    matrix: packed.matrix ? bytes(packed.matrix) : null,
    scale: packed.scale ?? 1
  };
}

/** Edits between two words, a swap of neighbours counting as one; > max: stop. */
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before = [];
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(
        previous[j] + 1,
        row[j - 1] + 1,
        previous[j - 1] + same
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], before[j - 2] + 1);
      }
    }
    if (Math.min(...row) > max) return max + 1;
    before = previous;
    previous = row;
  }
  return previous[b.length];
}

/** The index of a typed word, of its plain form, or of what it misspells. */
function indexOf(word, model) {
  const { index, words } = model;
  const bare = word.replace(/'(s|ll|d|re|ve|m)$/, '');
  for (const form of [
    word,
    bare,
    bare.replace(/s$/, ''),
    word.replace(/'/g, '')
  ]) {
    if (index.has(form)) return index.get(form);
  }
  if (bare.length < 4 || /\d/.test(bare)) return -1;
  const max = bare.length > 6 ? 2 : 1;
  let best = -1;
  let least = max + 1;
  for (let i = 0; i < words.length; i++) {
    const edits = editDistance(bare, words[i], max);
    // Same first letter on a tie: few people misspell that one. Taught words
    // are first in the list and win the rest.
    const cost = edits + (words[i][0] === bare[0] ? 0 : 0.5);
    if (edits <= max && cost < least) {
      least = cost;
      best = i;
    }
  }
  return best;
}

/** What the model sees of a text: its average word, and the words it knows. */
export function encode(text, model) {
  const { dims, vectors, weights, ownCount } = model;
  const mean = new Float64Array(dims);
  const own = new Set();
  for (const word of wordsOf(text)) {
    const i = indexOf(word, model);
    if (i < 0) continue;
    for (let d = 0; d < dims; d++) {
      mean[d] += (vectors[i * dims + d] * weights[i]) / 255;
    }
    if (i < ownCount) own.add(i);
  }
  const length = Math.hypot(...mean);
  if (length) for (let d = 0; d < dims; d++) mean[d] *= 3 / length;
  return { mean, own: [...own], isEmpty: !length };
}

/** Goals with their probability, likeliest first; [] for no known word. */
export function predict(text, model) {
  const { goals, dims, ownCount, matrix, scale } = model;
  const { mean, own, isEmpty } = encode(text, model);
  if (isEmpty) return [];
  const width = dims + ownCount + 1;
  const scores = goals.map((_, c) => {
    const at = c * width;
    let score = matrix[at + width - 1];
    for (let d = 0; d < dims; d++) score += matrix[at + d] * mean[d];
    for (const k of own) score += matrix[at + dims + k];
    return score * scale;
  });
  const top = Math.max(...scores);
  const powers = scores.map((score) => Math.exp(score - top));
  const total = powers.reduce((sum, power) => sum + power, 0);
  return goals
    .map((goal, c) => ({ goal, score: powers[c] / total }))
    .sort((a, b) => b.score - a.score);
}
