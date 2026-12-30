/* global self */
// Deliberately restricted decoder for the local position-only GLB fixture.
// Not a general glTF loader. Reject external resources and unsupported layouts.
function decodeGlb(buffer) {
  const dv = new DataView(buffer);
  if (
    dv.byteLength < 28 ||
    dv.getUint32(0, true) !== 0x46546c67 ||
    dv.getUint32(4, true) !== 2 ||
    dv.getUint32(8, true) !== buffer.byteLength
  ) {
    throw Error('Invalid GLB header');
  }
  const jsonLength = dv.getUint32(12, true);
  const binHeader = 20 + jsonLength;
  if (
    jsonLength % 4 ||
    binHeader + 8 > buffer.byteLength ||
    dv.getUint32(16, true) !== 0x4e4f534a
  ) {
    throw Error('Invalid JSON chunk');
  }
  const doc = JSON.parse(
    new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength))
  );
  if (doc.extras?.packedRanges) {
    const unpack = typeof module !== 'undefined'
      ? require('./range-metadata.js').unpackRanges
      : self.unpackRanges;
    doc.extras.ranges = unpack(doc.extras.packedRanges);
  }
  const binStart = binHeader + 8;
  const length = dv.getUint32(binHeader, true);
  if (
    dv.getUint32(binHeader + 4, true) !== 0x004e4942 ||
    binStart + length !== buffer.byteLength ||
    length % 4
  ) {
    throw Error('Invalid BIN chunk');
  }
  if (
    doc.asset.version !== '2.0' ||
    doc.buffers.length !== 1 ||
    doc.buffers[0].uri ||
    doc.buffers[0].byteLength !== length ||
    doc.images ||
    (doc.extensionsRequired &&
      JSON.stringify(doc.extensionsRequired) !== '["KHR_mesh_quantization"]') ||
    doc.meshes.length !== 1
  ) {
    throw Error('Unsupported GLB');
  }
  const quantized = doc.extensionsRequired?.includes('KHR_mesh_quantization');
  const stride = quantized ? 8 : 12;
  const node = doc.nodes?.[0];
  if (
    quantized &&
    (!node ||
      ![...node.translation, ...node.scale].every(Number.isFinite) ||
      node.scale.some((v) => v <= 0))
  ) {
    throw Error('Invalid quantization transform');
  }
  const groups = [];
  let end = 0;
  for (const primitive of doc.meshes[0].primitives) {
    const a = doc.accessors[primitive.attributes.POSITION];
    const v = doc.bufferViews[a.bufferView];
    if (
      primitive.mode !== 4 ||
      primitive.indices !== undefined ||
      Object.keys(primitive.attributes).length !== 1 ||
      a.componentType !== (quantized ? 5122 : 5126) ||
      a.type !== 'VEC3' ||
      a.sparse ||
      a.normalized ||
      a.byteOffset ||
      a.count % 3 ||
      v.buffer !== 0 ||
      (quantized ? v.byteStride !== 8 : v.byteStride) ||
      v.byteOffset !== end ||
      v.byteLength !== a.count * stride ||
      end + v.byteLength > length ||
      !doc.materials[primitive.material]
    ) {
      throw Error('Unsupported primitive');
    }
    groups.push({
      start: end / stride,
      count: a.count,
      materialIndex: primitive.material
    });
    end += v.byteLength;
  }
  if (end !== length || !Array.isArray(doc.extras?.ranges)) {
    throw Error('Incomplete geometry');
  }
  let positions = buffer.slice(binStart);
  if (quantized) {
    const local = new Int16Array(positions);
    const values = new Float32Array((local.length / 4) * 3);
    for (let v = 0; v < local.length / 4; v++) {
      for (let a = 0; a < 3; a++) {
        values[v * 3 + a] =
          local[v * 4 + a] * node.scale[a] + node.translation[a];
      }
    }
    positions = values.buffer;
  }
  if (!new Float32Array(positions).every(Number.isFinite)) {
    throw Error('Nonfinite positions');
  }
  return {
    positions,
    groups,
    materials: doc.materials.map((m) =>
      m.pbrMetallicRoughness.baseColorFactor.slice(0, 3)
    ),
    ranges: doc.extras.ranges
  };
}
if (typeof module !== 'undefined') module.exports = { decodeGlb };
else self.decodeGlb = decodeGlb;
