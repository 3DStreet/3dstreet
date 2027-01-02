/* global self */
import { decodeTile, decodeHeight } from './native/codec.js';
import { cityPlaces } from './places.js';
import { indexGround } from './ground-index.js';
import { decodeLbt2 } from './decode.js';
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
// Match Three's box-center sphere using decoded Float32 coordinates.
function bounds(positions) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const axis = i % 3;
    min[axis] = Math.min(min[axis], positions[i]);
    max[axis] = Math.max(max[axis], positions[i]);
  }
  const center = min.map((v, i) => (v + max[i]) / 2);
  let radiusSquared = 0;
  for (let i = 0; i < positions.length; i += 3) {
    radiusSquared = Math.max(
      radiusSquared,
      (positions[i] - center[0]) ** 2 +
        (positions[i + 1] - center[1]) ** 2 +
        (positions[i + 2] - center[2]) ** 2
    );
  }
  return { center, radius: Math.sqrt(radiusSquared), min, max };
}
// One worker per layer. Reuse the parsed gazetteer across neighbourhoods.
let gazetteer;
self.onmessage = ({ data: { id, buffer, native } }) => {
  try {
    if (native) {
      if (native.hoods) {
        if (buffer) gazetteer = JSON.parse(new TextDecoder().decode(buffer));
        self.postMessage({
          id,
          places: cityPlaces(gazetteer, native.hoods, native.view, native.city)
        });
        return;
      }
      if (native.gw) {
        const { gw, gh } = native;
        const h = decodeHeight(buffer, gw, gh);
        const heights = new Float32Array(gw * gh);
        for (let row = 0; row < gh; row++) {
          for (let col = 0; col < gw; col++) {
            heights[(gh - row - 1) * gw + col] = h[row * gw + col] / 16;
          }
        }
        self.postMessage({ id, heights }, [heights.buffer]);
      } else {
        const { s } = decodeTile(buffer);
        // Living Okanagan adds the kind of tree, times 1000, to its height.
        if (s.t) for (let i = 3; i < s.t.length; i += 4) s.t[i] %= 1000;
        if (native.groundSize) {
          for (const key of ['b', 'o', 's']) {
            if (s[key + 'p']) {
              s[key + 'ground'] = indexGround(
                s[key + 'p'],
                s[key + 'i'],
                native.groundSize
              );
            }
          }
        }
        self.postMessage(
          { id, s },
          Object.values(s).map((a) => a.buffer)
        );
      }
      return;
    }
    const decoded = decodeLbt2(buffer);
    const positions = new Float32Array(decoded.positions);
    const normals = prepare(positions);
    // One material per tile. The renderer tracks a single disposable material
    // per mesh, and the original groups are disjoint triangle ranges.
    const colors = new Uint8Array(positions.length);
    for (const { start, count, materialIndex } of decoded.groups) {
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(count) ||
        start < 0 ||
        count < 0 ||
        start + count > positions.length / 3
      ) {
        throw Error('Invalid triangle group');
      }
      const rgb = decoded.materials[materialIndex].map((v) =>
        Math.round(255 * v)
      );
      for (let i = start * 3; i < (start + count) * 3; i += 3) {
        colors[i] = rgb[0];
        colors[i + 1] = rgb[1];
        colors[i + 2] = rgb[2];
      }
    }
    self.postMessage(
      {
        id,
        positions: decoded.positions,
        colors,
        normals,
        bounds: bounds(positions)
      },
      [positions.buffer, normals.buffer, colors.buffer]
    );
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
