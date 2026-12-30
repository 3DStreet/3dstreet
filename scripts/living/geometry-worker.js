/* global self, importScripts */
// Benchmark-only flat triangle preparation; optional local GLB decoder import.
function prepare(positions) {
  if (!(positions instanceof Float32Array) || positions.length % 9) {
    throw Error('Expected complete Float32 triangles');
  }
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 9) {
    const ax = positions[i + 6] - positions[i + 3];
    const ay = positions[i + 7] - positions[i + 4];
    const az = positions[i + 8] - positions[i + 5];
    const bx = positions[i] - positions[i + 3];
    const by = positions[i + 1] - positions[i + 4];
    const bz = positions[i + 2] - positions[i + 5];
    const x = Math.fround(ay * bz - az * by);
    const y = Math.fround(az * bx - ax * bz);
    const z = Math.fround(ax * by - ay * bx);
    const length = Math.sqrt(x * x + y * y + z * z) || 1;
    for (let j = 0; j < 9; j += 3) {
      normals[i + j] = x / length;
      normals[i + j + 1] = y / length;
      normals[i + j + 2] = z / length;
    }
  }
  return normals;
}
if (typeof module !== 'undefined') module.exports = { prepare };
else {
  self.onmessage = ({ data }) => {
    const start = performance.now();
    try {
      if (data?.format === 'glb' && !self.decodeGlb) {
        importScripts('/bench/glb-payload.js');
      }
      if (data?.format === 'lbt2' && !self.decodeLbt2) {
        importScripts('/bench/lbt2-payload.js');
      }
      const computeStart = performance.now();
      const glb =
        data?.format === 'glb'
          ? self.decodeGlb(data.buffer)
          : data?.format === 'lbt2'
            ? self.decodeLbt2(data.buffer)
            : null;
      const positions = new Float32Array(glb ? glb.positions : data);
      const normals = prepare(positions);
      self.postMessage(
        {
          positions: positions.buffer,
          normals: normals.buffer,
          prepareMs: performance.now() - start,
          computeMs: performance.now() - computeStart,
          decoderLoadMs: computeStart - start,
          groups: glb?.groups,
          materials: glb?.materials,
          featureRanges: glb?.ranges.length
        },
        [positions.buffer, normals.buffer]
      );
    } catch {
      self.postMessage({ error: 'Invalid geometry buffer' });
    }
  };
}
