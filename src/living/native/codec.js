// Adapted from RealMithrandir/living-boston web/src/engine/codec.ts
// Copyright 2026 Living Boston contributors (MIT). See ../LIVING-BOSTON-LICENSE.txt.
const unI2 = (src, o, n, c) => {
  const out = new Int16Array(n * c);
  for (let j = 0; j < c; j++) {
    const lo = o + j * 2 * n;
    const hi = lo + n;
    let v = 0;
    for (let i = 0, k = j; i < n; i++, k += c) {
      const z = src[lo + i] | (src[hi + i] << 8);
      v = (v + ((z >>> 1) ^ -(z & 1))) | 0;
      out[k] = v;
    }
  }
  return out;
};
const unU1 = (src, o, n, c) => {
  const out = new Uint8Array(n * c);
  for (let j = 0; j < c; j++) {
    let v = 0;
    let p = o + j * n;
    for (let i = 0, k = j; i < n; i++, k += c) {
      v = (v + src[p++]) & 255;
      out[k] = v;
    }
  }
  return out;
};
const unU2 = (src, o, n) => {
  const out = new Uint16Array(n);
  let v = 0;
  for (let i = 0; i < n; i++) {
    const z = src[o + i] | (src[o + n + i] << 8);
    v = (v + ((z >>> 1) ^ -(z & 1))) & 65535;
    out[i] = v;
  }
  return out;
};
const unU4 = (src, o, n) => {
  const out = new Uint32Array(n);
  let v = 0;
  for (let i = 0; i < n; i++) {
    const z =
      (src[o + i] |
        (src[o + n + i] << 8) |
        (src[o + 2 * n + i] << 16) |
        (src[o + 3 * n + i] << 24)) >>>
      0;
    v = (v + ((z >>> 1) ^ -(z & 1))) | 0;
    out[i] = v;
  }
  return out;
};
export function decodeTile(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0) !== 0x4c425432) throw new Error('unknown tile format'); // "LBT2"
  const hl = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)));
  const src = new Uint8Array(buf);
  const o = 8 + hl;
  const s = {};
  for (const [k, [off, n, t, c]] of Object.entries(head.s)) {
    if (!/^(?:[bows]?[pai]|[tl])$/.test(k)) continue;
    const width = { i2: 2, u1: 1, u2: 2, u4: 4 }[t];
    if (
      !width ||
      !Number.isSafeInteger(off) ||
      off < 0 ||
      !Number.isSafeInteger(n) ||
      n < 0 ||
      ![1, 4].includes(c) ||
      n % c ||
      o + off + n * width > src.length
    ) {
      throw Error('Invalid native tile section');
    }
    s[k] =
      t === 'i2'
        ? unI2(src, o + off, n / c, c)
        : t === 'u1'
          ? unU1(src, o + off, n / c, c)
          : t === 'u2'
            ? unU2(src, o + off, n)
            : unU4(src, o + off, n);
  }
  delete head.s;
  return { head, s };
}
// LBH3, from the December 2026 bakes: each height less a plane through its left,
// lower and lower-left neighbours, in steps of `step` sixteenths of a metre.
function decodePlanes(src, at, w, h, step) {
  const n = w * h;
  const out = new Int16Array(n);
  for (let r = 0, i = 0; r < h; r++) {
    for (let c = 0, left = 0, corner = 0; c < w; c++, i++) {
      const z = src[at + i] | (src[at + n + i] << 8);
      const below = r ? out[i - w] : 0;
      left = out[i] = below + left - corner + ((z >>> 1) ^ -(z & 1));
      corner = below;
    }
  }
  if (step > 1) for (let i = 0; i < n; i++) out[i] *= step;
  return out;
}
export function decodeHeight(buf, w, h) {
  const src = new Uint8Array(buf);
  const view = new DataView(buf);
  const magic = view.getUint32(0);
  if (magic === 0x4c424833 && buf.byteLength === w * h * 2 + 8) {
    const step = view.getUint32(4, true);
    if (step < 1 || step > 16) throw Error('Invalid terrain payload');
    return decodePlanes(src, 8, w, h, step);
  }
  const packed = magic === 0x4c424832; // LBH2
  if (buf.byteLength !== w * h * 2 + (packed ? 4 : 0)) {
    throw Error('Invalid terrain payload');
  }
  if (!packed) return new Int16Array(buf);
  const d = unI2(src, 4, w * h, 1);
  for (let r = 0; r < h; r++) {
    let v = 0;
    for (let i = r * w, e = i + w; i < e; i++) {
      v = (v + d[i]) | 0;
      d[i] = v;
    }
  }
  return d;
}
