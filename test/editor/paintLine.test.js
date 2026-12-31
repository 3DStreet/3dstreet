import { describe, expect, it } from 'vitest';
import { buildPaintLine, splitDashes } from '@/tested/paint-line.js';

const p = (x, z, y = 0) => ({ x, y, z });

const triangles = ({ positions, indices }) => {
  const at = (i) => positions.slice(i * 3, i * 3 + 3);
  const out = [];
  for (let i = 0; i < indices.length; i += 3) {
    out.push([at(indices[i]), at(indices[i + 1]), at(indices[i + 2])]);
  }
  return out;
};

// Twice the signed plan area; positive faces up.
const up = ([a, b, c]) =>
  (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);

const area = (geometry) =>
  triangles(geometry).reduce((sum, t) => sum + up(t) / 2, 0);

const extent = ({ positions }, axis) => {
  const values = positions.filter((_, i) => i % 3 === axis);
  return [Math.min(...values), Math.max(...values)];
};

describe('splitDashes', () => {
  const lengths = (dashes) =>
    dashes.map((d) => d.map((q) => Math.round(q.x * 1000) / 1000));

  it('cuts dashes of the real length, starting at the first point', () => {
    expect(lengths(splitDashes([p(0, 0), p(14, 0)], 2, 4))).toEqual([
      [0, 2],
      [6, 8],
      [12, 14]
    ]);
  });

  it('cuts the last dash at the end of the line', () => {
    expect(lengths(splitDashes([p(0, 0), p(7, 0)], 2, 4))).toEqual([
      [0, 2],
      [6, 7]
    ]);
  });

  it('draws nothing extra when the line ends with a gap', () => {
    expect(splitDashes([p(0, 0), p(6, 0)], 2, 4)).toHaveLength(1);
  });

  it('is not affected by points along the line', () => {
    const dense = Array.from({ length: 15 }, (_, i) => p(i, 0));
    const ends = splitDashes(dense, 2, 4).map((d) => [d[0].x, d.at(-1).x]);
    expect(ends).toEqual([
      [0, 2],
      [6, 8],
      [12, 14]
    ]);
  });

  it('keeps the corner a dash runs through', () => {
    const [dash] = splitDashes([p(0, 0), p(1, 0), p(1, 5)], 2, 100);
    expect(dash).toEqual([p(0, 0), p(1, 0), p(1, 1)]);
  });
});

describe('buildPaintLine', () => {
  it('is as wide as asked and lies flat', () => {
    const line = buildPaintLine([p(0, 0, 3), p(10, 0, 3)], { width: 0.2 });
    expect(area(line)).toBeCloseTo(2);
    expect(extent(line, 2)).toEqual([-0.1, 0.1]);
    expect(extent(line, 1)).toEqual([3, 3]);
  });

  it('paints only the dashes', () => {
    const line = buildPaintLine([p(0, 0), p(12, 0)], {
      width: 0.2,
      pattern: 'dashed',
      dash: 2,
      gap: 4
    });
    expect(area(line)).toBeCloseTo(0.8);
  });

  it('fills the outside of a corner, both ways round, facing up', () => {
    for (const z of [5, -5]) {
      const line = buildPaintLine([p(0, 0), p(5, 0), p(5, z)], { width: 0.2 });
      expect(extent(line, 0)[1]).toBeCloseTo(5.1);
      const [lo, hi] = extent(line, 2);
      expect(z > 0 ? lo : hi).toBeCloseTo(z > 0 ? -0.1 : 0.1);
      const tip = triangles(line).some((t) =>
        t.some(
          ([x, , cz]) =>
            Math.abs(x - 5.1) < 1e-9 && Math.abs(Math.abs(cz) - 0.1) < 1e-9
        )
      );
      expect(tip).toBe(true);
      for (const t of triangles(line)) expect(up(t)).toBeGreaterThan(0);
    }
  });

  it('cuts off a very sharp corner instead of spiking', () => {
    const line = buildPaintLine([p(0, 0), p(10, 0), p(0, 0.2)], { width: 0.2 });
    expect(extent(line, 0)[1]).toBeLessThan(10.2);
  });

  it('joins every corner of a closed ring', () => {
    const line = buildPaintLine([p(0, 0), p(4, 0), p(4, 4), p(0, 4)], {
      width: 0.2,
      closed: true
    });
    expect(extent(line, 0)).toEqual([-0.1, 4.1]);
    expect(extent(line, 2)).toEqual([-0.1, 4.1]);
    // 4 sides and 4 corners of two triangles each.
    expect(triangles(line)).toHaveLength(16);
  });

  it('draws nothing without a width or a length', () => {
    expect(buildPaintLine([p(0, 0), p(1, 0)], { width: 0 }).indices).toEqual(
      []
    );
    expect(buildPaintLine([p(1, 1), p(1, 1)], { width: 1 }).indices).toEqual(
      []
    );
    expect(buildPaintLine([], { width: 1 }).indices).toEqual([]);
  });

  it('survives unusable dash lengths', () => {
    const line = buildPaintLine([p(0, 0), p(1, 0)], {
      width: 0.2,
      pattern: 'dashed',
      dash: 0,
      gap: NaN
    });
    expect(line.indices.length).toBeGreaterThan(0);
  });
});
