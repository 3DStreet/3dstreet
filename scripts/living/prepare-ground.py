"""Offline, source-pinned polygon ground diagnostic; no elevation is inferred."""
import collections
import hashlib
import json
import os
from pathlib import Path
from shapely.geometry import shape, box, mapping
from shapely.ops import unary_union

ROOT = Path(os.environ.get('LIVING_FIXTURE_DIR', '.local-living/fixtures'))
lock = json.loads(Path(os.environ.get('LIVING_GROUND_LOCK', 'scripts/living/boston-ground-lock.json')).read_text())
window = box(*lock['bounds'])
features, summaries, surfaces = [], {}, []
for kind, expected in lock['files'].items():
    raw = (ROOT / f'boston-{kind}.geojson').read_bytes()
    assert hashlib.sha256(raw).hexdigest() == expected['sha256'], 'Source changed'
    state = json.loads((ROOT / f'boston-{kind}.geojson.state').read_text())
    assert state['last_release'] == lock['release']
    assert list(state['bbox'].values()) == lock['bounds']
    source = json.loads(raw)['features']
    counts, ids = collections.Counter(), set()
    coverage = []
    for f in source:
        fid = f['id']
        assert fid and fid not in ids
        ids.add(fid)
        geom = shape(f['geometry'])
        props = f['properties']
        assert all(s['license'] == 'ODbL-1.0' and s['dataset'] == 'OpenStreetMap'
                   for s in props.get('sources', [])), 'Review unexpected source'
        if geom.geom_type not in ('Polygon', 'MultiPolygon'):
            counts['nonSurfaceSkipped'] += 1
            continue
        assert geom.is_valid, f'Invalid source polygon {fid}'
        clipped = geom.intersection(window)
        if clipped.is_empty or clipped.area == 0:
            counts['outside'] += 1
            continue
        counts['retainedFeatures'] += 1
        counts['clipped'] += not clipped.equals(geom)
        polygons = [clipped] if clipped.geom_type == 'Polygon' else list(clipped.geoms)
        for fragment, polygon in enumerate(polygons):
            if polygon.geom_type != 'Polygon':
                continue
            assert polygon.is_valid and window.covers(polygon)
            coverage.append(polygon)
            if kind in ('land', 'water'):
                surfaces.append(polygon)
            features.append({'id': f'overture:{kind}:{fid}', 'kind': kind,
                             'fragment': fragment, 'version': props.get('version'),
                             'geometry': mapping(polygon), 'sources': props['sources'],
                             'class': props.get('class'), 'subtype': props.get('subtype')})
            counts['fragments'] += 1
    summaries[kind] = {'inputFeatures': len(source), 'sourceBytes': len(raw),
                       'counts': dict(counts),
                       'coverageFractionAngularArea': unary_union(coverage).area / window.area}
report = {'release': lock['release'], 'bounds': lock['bounds'], 'sources': summaries,
          'fragments': len(features),
          'landWaterCoverageFractionAngularArea': unary_union(surfaces).area / window.area,
          'attribution': '© OpenStreetMap contributors, Overture Maps Foundation',
          'license': 'ODbL-1.0', 'licenseUrl': lock['licenseUrl'],
          'verticalPolicy': 'Flat diagnostic only: land -0.1 m, land_use -0.05 m, water -0.02 m; not terrain elevations or a resolved datum',
          'scope': 'Real clipped polygon surfaces; not complete terrain, either candidate, or original Boston'}
(ROOT / 'boston-ground-canonical.json').write_text(json.dumps({'report': report, 'features': features}, separators=(',', ':')))
out = Path(os.environ.get('LIVING_GROUND_EVIDENCE', '.local-living/evidence/ground-first'))
out.mkdir(parents=True, exist_ok=True)
(out / 'source-audit.json').write_text(json.dumps(report, indent=2) + '\n')
print(json.dumps(report, indent=2))
