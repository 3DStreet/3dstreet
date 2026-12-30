// Benchmark-only convex clipping in the pinned Boston east/up/south frame.
// Half-open ownership applies to surfaces lying wholly on internal upper edges.
function clipTriangle(triangle, bounds) {
  let polygon = [
    triangle.slice(0, 3),
    triangle.slice(3, 6),
    triangle.slice(6, 9)
  ];
  for (const [axis, low, high] of [
    [0, bounds[0], bounds[2]],
    [2, bounds[1], bounds[3]]
  ]) {
    if (high === 0 && polygon.every((p) => p[axis] === high)) return [];
    for (const [edge, sign] of [
      [low, 1],
      [high, -1]
    ]) {
      const output = [];
      for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i];
        const b = polygon[(i + 1) % polygon.length];
        const insideA = sign * (a[axis] - edge) >= 0;
        const insideB = sign * (b[axis] - edge) >= 0;
        if (insideA) output.push(a);
        if (insideA !== insideB) {
          const t = (edge - a[axis]) / (b[axis] - a[axis]);
          const p = a.map((v, j) => v + t * (b[j] - v));
          p[axis] = edge;
          output.push(p);
        }
      }
      polygon = output;
    }
  }
  const result = [];
  for (let i = 1; i + 1 < polygon.length; i++) {
    result.push([...polygon[0], ...polygon[i], ...polygon[i + 1]]);
  }
  return result;
}
module.exports = { clipTriangle };
