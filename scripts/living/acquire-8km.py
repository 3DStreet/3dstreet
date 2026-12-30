"""One bounded public Overture snapshot per theme; never repeats existing files."""
import hashlib
import json
from pathlib import Path
import subprocess
import time

root = Path('.local-living/fixtures/8km')
root.mkdir(exist_ok=True)
evidence = Path('.local-living/evidence/cycle34-8km-acquisition')
evidence.mkdir(exist_ok=True)
# Exact inverse of the pinned 8 km footprint, computed by footprints.cjs.
bounds = [-71.10905069104142, 42.319389979729564,
          -71.01194930895859, 42.39141002027044]
records = {}
for kind, name in [('building', 'buildings'), ('land', 'land'),
                   ('water', 'water'), ('land_use', 'land_use')]:
    target = root / f'boston-{name}.geojson'
    building_lock = json.loads(Path('scripts/living/boston-8km-overture-lock.json').read_text())
    ground_lock = json.loads(Path('scripts/living/boston-8km-ground-lock.json').read_text())
    query_bounds = building_lock['queryBounds'] if kind == 'building' else bounds
    expected_hash = building_lock['sourceSha256'] if kind == 'building' else ground_lock['files'][kind]['sha256']
    if not target.exists():
        command = ['.local-living/ovenv/bin/overturemaps', 'download',
                   '--bbox=' + ','.join(map(str, query_bounds)), '-r', '2026-12-16.0',
                   '-f', 'geojson', '--type=' + kind, '-o', str(target)]
        with (evidence / f'{kind}.log').open('w') as log:
            subprocess.run(command, stdout=log, stderr=log, check=True, timeout=180)
    state = json.loads(Path(str(target) + '.state').read_text())
    assert state['last_release'] == '2026-12-16.0'
    assert list(state['bbox'].values()) == query_bounds
    raw = target.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == expected_hash, 'Pinned bytes changed; review required'
    records[name] = {'sha256': hashlib.sha256(raw).hexdigest(), 'bytes': len(raw),
                     'queryBounds': list(state['bbox'].values()),
                     'inputFeatures': len(json.loads(raw)['features'])}
    (evidence / 'sources.json').write_text(json.dumps({
        'release': '2026-12-16.0', 'bounds': bounds, 'files': records,
        'observedUnixSeconds': time.time()}, indent=2) + '\n')
    print(kind, records[name]['inputFeatures'], len(raw), flush=True)
