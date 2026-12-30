// Restricted LBT2 int16-local decoder adapted from Living Boston codec.ts (MIT).
// See LIVING-BOSTON-LICENSE.txt. No Three imports or remote resources.
export function decodeLbt2(buffer) {
  const dv = new DataView(buffer);
  if (dv.byteLength < 8 || dv.getUint32(0) !== 0x4c425432) {
    throw Error('Invalid LBT2 header');
  }
  const length = dv.getUint32(4, true);
  if (length % 4 || length + 8 > buffer.byteLength) {
    throw Error('Invalid LBT2 metadata');
  }
  const head = JSON.parse(
    new TextDecoder().decode(new Uint8Array(buffer, 8, length))
  );
  const [offset, count, type, width] = head.s.positions;
  if (head.layout === 'int16-local') {
    if (
      offset !== 0 ||
      type !== 'i2' ||
      width !== 4 ||
      !Number.isSafeInteger(count) ||
      count <= 0 ||
      count % 12 ||
      8 + length + count * 2 !== buffer.byteLength ||
      head.translation?.length !== 3 ||
      head.scale?.length !== 3 ||
      ![...head.translation, ...head.scale].every(Number.isFinite) ||
      head.scale.some((v) => v <= 0)
    ) {
      throw Error('Invalid integer layout');
    }
    const vertices = count / 4;
    const input = new Uint8Array(buffer, 8 + length);
    const positions = new Float32Array(vertices * 3);
    for (let lane = 0; lane < 4; lane++) {
      let value = 0;
      for (let v = 0; v < vertices; v++) {
        const zigzag =
          input[lane * vertices * 2 + v] |
          (input[lane * vertices * 2 + vertices + v] << 8);
        value = ((value + ((zigzag >>> 1) ^ -(zigzag & 1))) << 16) >> 16;
        if (lane < 3) {
          positions[v * 3 + lane] =
            value * head.scale[lane] + head.translation[lane];
        }
      }
    }
    return {
      positions: positions.buffer,
      groups: head.groups,
      materials: head.materials
    };
  }
  throw Error('Unsupported LBT2 layout');
}
