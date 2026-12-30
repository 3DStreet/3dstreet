/* global self */
// Benchmark-only lossless column metadata. Missing keys are distinct from null.
function unpackRanges(packed) {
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
if (typeof module !== 'undefined') module.exports = { packRanges, unpackRanges };
else self.unpackRanges = unpackRanges;
