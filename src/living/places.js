// Ranking and zoom thresholds adapted from Living Boston main.ts (MIT).
// See LIVING-BOSTON-LICENSE.txt. Filter the regional gazetteer in the worker.
const landmark =
  /museum|attraction|stadium|university|library|monument|lighthouse|theatre|park|fort|ship|castle|terminal|zoo|aquarium|college/;
// The Boston app filters the many local squares to major destinations.
const square =
  /^(Kenmore|Copley|Harvard|Central|Inman|Kendall|Davis|Union|Porter|Nubian|Post Office|Maverick|Day|Andrew|Edward Everett|Teele|Ball|Magoun|Cleveland|Coolidge|Bowdoin|Scollay|Park Street|Powder House|Winter Hill|Bell)\b/;

export function cityPlaces(
  { places, poi, streets },
  hoods,
  view = { east: 0, north: 0 }
) {
  const labels = [];
  const inside = ({ x, y, n }) =>
    typeof n === 'string' &&
    n.length &&
    n.length < 80 &&
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    Math.max(Math.abs(x - view.east), Math.abs(y - view.north)) <= 4000;
  function add(point, kind, rank, lo, hi, pad = 0) {
    if (!inside(point)) return;
    labels.push({
      name: point.n,
      east: point.x,
      north: point.y,
      kind,
      rank,
      lo,
      hi,
      pad
    });
  }
  const names = new Set();
  for (const place of hoods) {
    names.add(place.n);
    add(place, 'hood', 20 - Math.min(9, place.a / 1200000), 0.9, 13, 20);
  }
  for (const p of places) {
    if (p.n === 'Boston') add(p, 'city', 0, 13, 400);
    else if (p.k === 'city') add(p, 'city', 4, 3, 90);
    else if (p.k === 'town') add(p, 'town', 8, 3, 46);
    else if (p.k === 'island' || p.k === 'islet') add(p, 'island', 26, 0.6, 11);
    else if (
      !names.has(p.n) &&
      (['suburb', 'neighbourhood', 'village', 'quarter'].includes(p.k) ||
        (p.k === 'square' && square.test(p.n)))
    ) {
      add(
        p,
        'district',
        p.k === 'suburb' ? 24 : 34,
        0.6,
        p.k === 'suburb' ? 9 : 4.2
      );
    }
  }
  const top = poi
    .filter((p) => inside(p) && p.w && landmark.test(p.k))
    .sort((a, b) => b.a - a.a);
  const seen = new Set();
  for (const p of top) {
    if (seen.has(p.n) || p.n.length > 34) continue;
    seen.add(p.n);
    add(p, 'landmark', 40, 0, p.a > 60000 ? 4 : p.a > 6000 ? 2.2 : 1.1, 14);
  }
  for (const [n, x, y] of streets) {
    if (typeof n === 'string' && n.length < 26) {
      add({ n, x, y }, 'street', 70, 0, 0.75);
    }
  }
  return labels.sort((a, b) => a.rank - b.rank);
}
