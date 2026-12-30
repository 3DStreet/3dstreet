"""Offline bounded Overture fixture preparation; not a municipal model bake."""
import collections
import hashlib
import importlib.metadata
import json
import math
import os
from pathlib import Path
from shapely.geometry import shape, box, mapping

ROOT = Path(os.environ.get('LIVING_FIXTURE_DIR', '.local-living/fixtures'))
raw = (ROOT / 'boston-buildings.geojson').read_bytes()
lock = json.loads(Path(os.environ.get('LIVING_BUILDING_LOCK', 'scripts/living/boston-overture-lock.json')).read_text())
assert hashlib.sha256(raw).hexdigest() == lock['sourceSha256'], 'Pinned source bytes changed'
state = json.loads((ROOT / 'boston-buildings.geojson.state').read_text())
assert state['last_release'] == '2026-12-16.0'
bounds = lock['bounds']
assert list(state['bbox'].values()) == lock.get('queryBounds', bounds)
features = json.loads(raw)['features']
ids, output = set(), []
counts = collections.Counter()
sources = collections.Counter()
licenses = collections.Counter()
heights = []
for feature in features:
    fid = feature['id']
    assert fid and fid not in ids
    ids.add(fid)
    geom = shape(feature['geometry'])
    assert geom.is_valid, fid
    clipped = geom.intersection(box(*bounds))
    if clipped.is_empty:
        counts['outside'] += 1
        continue
    if not clipped.equals(geom):
        counts['clipped'] += 1
    props = feature['properties']
    for source in props.get('sources', []):
        sources[source['dataset']] += 1
        licenses[source.get('license')] += 1
    h = props.get('height')
    observed = isinstance(h, (float, int)) and math.isfinite(h) and h > 0
    if observed:
        heights.append(h)
    else:
        h = 8.0
    counts['sourceHeight' if observed else 'inferredHeight8m'] += 1
    polygons = [clipped] if clipped.geom_type == 'Polygon' else list(clipped.geoms)
    assert all(p.geom_type == 'Polygon' for p in polygons)
    for fragment, polygon in enumerate(polygons):
        output.append({'id': 'overture:building:' + fid, 'version': props.get('version'),
                       'fragment': fragment, 'geometry': mapping(polygon), 'height': h,
                       'heightBasis': 'source' if observed else 'inferred-8m',
                       'sources': props.get('sources', [])})
report = {'release': state['last_release'], 'client': importlib.metadata.version('overturemaps'),
          'sourceSha256': hashlib.sha256(raw).hexdigest(), 'sourceBytes': len(raw),
          'inputFeatures': len(features), 'uniqueIds': len(ids), 'fragments': len(output),
          'bounds': bounds, 'counts': dict(counts), 'sourceOccurrences': dict(sources),
          'licenseOccurrences': dict(licenses), 'heightRangeM': [min(heights), max(heights)],
          'verticalDatum': 'unresolved; zero base elevation, relative heights only',
          'attribution': '© OpenStreetMap contributors, Overture Maps Foundation; Microsoft Global ML Building Footprints; Esri Community Maps contributors (CC BY 4.0); USGS 3DEP (public domain)',
          'license': 'ODbL-1.0', 'licenseUrl': 'https://docs.overturemaps.org/attribution/',
          'scope': 'Real buildings-only intermediate fixture, not a complete Living base or original Boston'}
(ROOT / 'boston-canonical.json').write_text(json.dumps({'report': report, 'features': output}, separators=(',', ':')))
out = Path(os.environ.get('LIVING_BUILDING_EVIDENCE', '.local-living/evidence/geometry-first'))
out.mkdir(parents=True, exist_ok=True)
(out / 'source-audit.json').write_text(json.dumps(report, indent=2) + '\n')
print(json.dumps(report, indent=2))
