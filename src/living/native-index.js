// The upstream bake records a calendar date, with no time or zone.
// Missing or malformed provenance must not stop a map from opening.
export function cityBuildDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
    ? value
    : null;
}

// Some bakes list a few edge tiles without the coarse tile they refine.
// Nothing could show them, so they are left out here and in `cityCoverage`.
//
// The whole archive is indexed once. Separate 4 km regions let the
// renderer cull the other neighbourhoods before traversing their children.
export function nativeIndex(meta) {
  const medium = new Set(meta.tiles.m?.map(([x, y]) => x + '_' + y));
  const coarse = new Set(meta.tiles.f?.map(([x, y]) => x + '_' + y));
  const tiles = [];
  let max = 0;
  for (const kind of ['f', 'l', 'm', 'g', 'b', 't']) {
    const far = kind === 'f' || kind === 'l';
    const size = far ? 4000 : 1000;
    for (const [x, y] of meta.tiles[kind] ?? []) {
      if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) {
        throw Error('Invalid tile coordinates');
      }
      const cell = x + '_' + y;
      const rx = far ? x : Math.floor(x / 4);
      const ry = far ? y : Math.floor(y / 4);
      const region = rx + '_' + ry;
      let parent = null;
      if (kind === 'b') {
        // A few coastal cells have buildings but no medium mesh. A single
        // detailed tile can stand alone without changing every other LOD.
        if (medium.has(cell)) parent = 'm/' + cell + '.bin';
        else if (!medium.size) parent = 'l/' + region + '.bin';
      }
      if (kind === 'g' || kind === 't') {
        if (!coarse.has(region)) continue;
        parent = 'f/' + region + '.bin';
      }
      const boundsEastSouthM = [
        x * size,
        -(y + 1) * size,
        (x + 1) * size,
        -y * size
      ];
      max = Math.max(max, ...boundsEastSouthM.map(Math.abs));
      tiles.push({
        uri: kind + '/' + cell + '.bin',
        region,
        coarse: !parent,
        skylineOnly: kind === 'l' && medium.size > 0,
        parent,
        boundsEastSouthM
      });
    }
  }
  return {
    tiles,
    extentKm: (2 * max) / 1000,
    framePolicy: {
      axes: 'north,up,east',
      origin: { longitude: meta.lon0, latitude: meta.lat0 }
    }
  };
}

// Keep the same number of active regions as the downtown preview, moving
// by one coarse tile at a time. A small deadband avoids flipping back and
// forth while zooming near the midpoint of a block.
export function viewWindow(east, north, last) {
  const snap = (value, prior) =>
    Math.abs(value - prior) < 2100 ? prior : Math.round(value / 4000) * 4000;
  east = snap(east, last?.east);
  north = snap(north, last?.north);
  return last && last.east === east && last.north === north
    ? last
    : { east, north };
}

export function regionDistance(region, view) {
  return Math.max(
    Math.abs(region.east - view.east),
    Math.abs(region.north - view.north)
  );
}
