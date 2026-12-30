// Worker side. A triangle lives in just one cell (its centroid), even when it
// spans several. Test the actual 3D bounds of the cell's triangles, so long
// bridges, slopes and tile seams are neither clipped nor double-counted.
// Use the same signed 1/16 m coordinates and indices as the GPU.
const CELLS = 32;
export function indexGround(positions, indices, size) {
  if (
    !(positions instanceof Int16Array) ||
    positions.length % 4 ||
    !(indices instanceof Uint16Array || indices instanceof Uint32Array) ||
    indices.length % 3
  ) {
    throw Error('Invalid ground mesh');
  }
  const grid = new Array(CELLS * CELLS);
  const cell = (sum) =>
    Math.max(
      0,
      Math.min(CELLS - 1, Math.floor(CELLS * (0.5 + sum / (3 * 16 * size))))
    );
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 4;
    const b = indices[i + 1] * 4;
    const c = indices[i + 2] * 4;
    if (Math.max(a, b, c) >= positions.length) {
      throw Error('Invalid ground index');
    }
    const x = cell(positions[a] + positions[b] + positions[c]);
    const z = cell(positions[a + 2] + positions[b + 2] + positions[c + 2]);
    const bucket = (grid[z * CELLS + x] ??= []);
    bucket.push(i);
  }
  // Packed blocks: inclusive xyz bounds, number of faces, index offsets.
  const buckets = grid.filter(Boolean);
  const blocks = new Int32Array(buckets.length * 7 + indices.length / 3);
  let offset = 0;
  for (const bucket of buckets) {
    for (let axis = 0; axis < 3; axis++) {
      let min = Infinity;
      let max = -Infinity;
      for (const start of bucket) {
        for (let k = start; k < start + 3; k++) {
          const v = positions[indices[k] * 4 + axis];
          min = Math.min(min, v);
          max = Math.max(max, v);
        }
      }
      blocks[offset + axis] = min;
      blocks[offset + axis + 3] = max;
    }
    blocks[offset + 6] = bucket.length;
    blocks.set(bucket, offset + 7);
    offset += bucket.length + 7;
  }
  return blocks;
}
