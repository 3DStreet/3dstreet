"""Check triangulation preserves each clipped polygon's area, holes and bounds."""
import json
import math
import os
from pathlib import Path
import numpy as np
from shapely.geometry import shape
from shapely import transform

root = Path(os.environ.get('LIVING_FIXTURE_DIR', '.local-living/fixtures'))
bound = int(os.environ.get('LIVING_BOUND_M', '1000'))
assert bound in (1000, 4000)
report = json.loads((root / 'boston-surface-mesh.json').read_text())
features = json.loads((root / 'boston-ground-canonical.json').read_text())['features']
by_id = {(f['id'], f['fragment']): f for f in features}
a = np.frombuffer((root / 'boston-surface-positions.bin').read_bytes(), dtype='<f4').reshape(-1, 3)
assert np.isfinite(a).all() and len(a) == report['vertices']
p = math.radians(42.3554)
mlat = 111132.954 - 559.822 * math.cos(2*p) + 1.175 * math.cos(4*p)
mlon = 111412.84 * math.cos(p) - 93.5 * math.cos(3*p) + .118 * math.cos(5*p)
errors = []
previous = 0
for r in report['ranges']:
    assert r['firstVertex'] == previous and r['vertexCount'] % 3 == 0
    previous += r['vertexCount']
    if 'kind' not in r:
        continue
    f = by_id[(r['id'], r['fragment'])]
    polygon = transform(shape(f['geometry']), lambda xy: (xy + [71.0605, -42.3554]) * [mlon, mlat])
    tri = a[r['firstVertex']:previous].astype('float64').reshape(-1,3,3)
    cross = np.cross(tri[:,1]-tri[:,0], tri[:,2]-tri[:,0])
    assert (cross[:,1] >= -1e-7).all(), 'Down-facing surface'
    area = np.linalg.norm(cross,axis=1).sum()/2
    error = abs(area-polygon.area)
    assert error <= max(.03, polygon.area*1e-4), (r['id'], error, polygon.area)
    errors.append(error)
assert previous == len(a)
assert np.abs(a[:,[0,2]]).max() <= bound + .001
result = {'checkedSurfaceFragments':len(errors),'maxAbsoluteAreaErrorM2':max(errors),
          'vertices':len(a),'triangles':len(a)//3,'finite':True,'contiguousRanges':True,
          'boundsWithinM':bound,'upwardWinding':True,
          'note':'Triangulation check only; not geographic accuracy or terrain verification'}
Path(os.environ.get('LIVING_TRIANGULATION_EVIDENCE', '.local-living/evidence/ground-first/triangulation.json')).write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps(result))
