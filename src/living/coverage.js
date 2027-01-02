// Converting an exact grid corner to degrees and back can land a fraction
// of a nanometre inside the wrong cell. Snap only that round-off so the
// picker and the terrain sampler agree at shared edges.
function gridMetres(value) {
  const nearest = Math.round(value);
  return Math.abs(nearest - value) < 1e-8 ? nearest : value;
}

// The native bake uses a flat east/north grid with constant metres per
// degree. Projecting the pin onto an ECEF tangent plane instead moves it
// into the wrong street (or tile) near the edge of the region.
export function cityOffset({ lon0, lat0, mLon, mLat }, longitude, latitude) {
  return {
    east: gridMetres((longitude - lon0) * mLon),
    north: gridMetres((latitude - lat0) * mLat)
  };
}

// Compact row runs for the picker. Only cells with a real ground tile and
// preview can open. No map request is needed to check a pin in a coastal gap.
export function cityCoverage({ lon0, lat0, mLon, mLat, tile, tiles }) {
  if (
    tile !== 1000 ||
    ![lon0, lat0, mLon, mLat].every(Number.isFinite) ||
    mLon <= 0 ||
    mLat <= 0
  ) {
    throw Error('Invalid Living Cities grid');
  }
  const parents = new Set(tiles.f.map(([x, y]) => x + '_' + y));
  const rows = {};
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const [x, y] of tiles.g) {
    if (
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      !parents.has(Math.floor(x / 4) + '_' + Math.floor(y / 4))
    ) {
      continue;
    }
    (rows[y] ??= []).push(x);
    west = Math.min(west, x);
    south = Math.min(south, y);
    east = Math.max(east, x + 1);
    north = Math.max(north, y + 1);
  }
  if (!Number.isFinite(west)) throw Error('No Living Cities terrain');
  for (const [key, columns] of Object.entries(rows)) {
    const runs = [];
    for (const x of columns.sort((a, b) => a - b)) {
      const last = runs.at(-1);
      if (last && last[1] === x) last[1]++;
      else runs.push([x, x + 1]);
    }
    rows[key] = runs;
  }
  return {
    west: lon0 + (west * tile) / mLon,
    south: lat0 + (south * tile) / mLat,
    east: lon0 + (east * tile) / mLon,
    north: lat0 + (north * tile) / mLat,
    grid: { lon0, lat0, mLon, mLat, tile, rows }
  };
}

export function coversCell(grid, longitude, latitude) {
  const { east, north } = cityOffset(grid, longitude, latitude);
  const x = Math.floor(east / grid.tile);
  const y = Math.floor(north / grid.tile);
  return grid.rows[y]?.some(([lo, hi]) => lo <= x && x < hi) ?? false;
}
