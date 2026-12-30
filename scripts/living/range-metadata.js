/* global self */
// Benchmark-only lossless column metadata. Missing keys are distinct from null.
function unpackRanges(packed) {
  if (packed?.version === 2) return unpackRowRanges(packed);
  if (packed?.version !== 1 || !Number.isSafeInteger(packed.count) || packed.count < 0 || !Array.isArray(packed.columns)) {
    throw Error('Invalid packed ranges');
  }
  const rows = Array.from({ length: packed.count }, () => ({}));
  const keys = new Set();
  for (const column of packed.columns) {
    const { key, values, indices } = column;
    if (typeof key !== 'string' || keys.has(key) || !Array.isArray(values) || !Array.isArray(indices) || indices.length !== packed.count) {
      throw Error('Invalid range column');
    }
    keys.add(key);
    indices.forEach((index, i) => {
      if (!Number.isInteger(index) || index < -1 || index >= values.length) throw Error('Invalid range index');
      if (index !== -1) Object.defineProperty(rows[i], key, { value: values[index], enumerable: true, writable: true, configurable: true });
    });
  }
  return rows;
}
// Separate experiment: retain row locality, share keys only (no value dictionary).
function packRowRanges(rows) {
  const keys = [...new Set(rows.flatMap(Object.keys))];
  const missing = [];
  const values = rows.map((row, i) => keys.map((key, j) => {
    if (!Object.hasOwn(row, key)) { missing.push([i, j]); return null; }
    if (JSON.stringify(row[key]) === undefined) throw Error('Ranges must be JSON values');
    return row[key];
  }));
  return { version: 2, keys, values, missing };
}
function unpackRowRanges(packed) {
  const { keys, values, missing } = packed;
  if (!Array.isArray(keys) || keys.some((k) => typeof k !== 'string') || new Set(keys).size !== keys.length || !Array.isArray(values) || !Array.isArray(missing)) throw Error('Invalid row ranges');
  const rows = values.map((row) => {
    if (!Array.isArray(row) || row.length !== keys.length) throw Error('Invalid row width');
    return Object.fromEntries(keys.map((key, j) => [key, row[j]]));
  });
  const seen = new Set();
  for (const pair of missing) {
    if (!Array.isArray(pair) || pair.length !== 2) throw Error('Invalid missing cell');
    const [i, j] = pair;
    const token = i + ':' + j;
    if (!Number.isInteger(i) || !Number.isInteger(j) || i < 0 || i >= rows.length || j < 0 || j >= keys.length || values[i][j] !== null || seen.has(token)) throw Error('Invalid missing cell');
    seen.add(token);
    delete rows[i][keys[j]];
  }
  return rows;
}
function packRanges(rows) {
  const keys = [...new Set(rows.flatMap(Object.keys))];
  const columns = keys.map((key) => {
    const values = [];
    const lookup = new Map();
    const indices = rows.map((row) => {
      if (!Object.hasOwn(row, key)) return -1;
      const value = row[key];
      const token = JSON.stringify(value);
      if (token === undefined) throw Error('Ranges must be JSON values');
      if (!lookup.has(token)) { lookup.set(token, values.length); values.push(value); }
      return lookup.get(token);
    });
    return { key, values, indices };
  });
  return { version: 1, count: rows.length, columns };
}
if (typeof module !== 'undefined') module.exports = { packRanges, packRowRanges, unpackRanges };
else self.unpackRanges = unpackRanges;
