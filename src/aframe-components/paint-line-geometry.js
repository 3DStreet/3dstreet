/* global AFRAME, THREE */

// Road paint along a street, for street-generated-striping: the triangles come
// from paint-line.js, as a drawn shape's do. Everything a straight line needs
// is in the attribute, so a line baked by Convert to Shapes keeps drawing.

import { buildPaintLine } from '../tested/paint-line.js';
import { mirrorPattern } from '../tested/street-striping.js';

AFRAME.registerGeometry('paint-line', {
  schema: {
    // One of LINE_PATTERNS, its strips left to right from -x to +x.
    pattern: { default: 'solid' },
    // One strip, not the whole line.
    width: { default: 0.16, min: 0 },
    dash: { default: 2, min: 0 },
    gap: { default: 4, min: 0 },
    dashStart: { default: 0 },
    spacing: { default: 0.12, min: 0 },
    // Straight: centered on the origin along z, measured from the +z end.
    length: { default: 1, min: 0 },
    // On a curved street, as in the street-ribbon geometry; measured from the
    // start of the path.
    streetId: { default: '', type: 'string' },
    rev: { default: 0, type: 'int' },
    lateralCenter: { default: 0 },
    originX: { default: 0 },
    originZ: { default: 0 },
    sStart: { default: 0 },
    sEnd: { default: 1 }
  },

  init: function (data) {
    const geometry = (this.geometry = new THREE.BufferGeometry());
    let points = [
      { x: 0, y: 0, z: data.length / 2 },
      { x: 0, y: 0, z: -data.length / 2 }
    ];
    let pattern = data.pattern;
    if (data.streetId) {
      const curve = document.getElementById(data.streetId)?.components?.[
        'managed-street'
      ]?.streetCurve;
      if (!curve) return; // the street was straightened; its owner redraws
      // The very stations and corner frames of the surface below, so the paint
      // stays on the edge between two segments all the way round a bend.
      const stations = curve.sampler.getRingStations(data.sStart, data.sEnd);
      // The path runs towards +z, where -x is on the right.
      pattern = mirrorPattern(pattern);
      points = (across) =>
        stations.map((st) => {
          const lateral = (data.lateralCenter - across) * (st.miterScale || 1);
          return {
            x: st.position.x + st.right.x * lateral - data.originX,
            y: st.position.y,
            z: st.position.z + st.right.z * lateral - data.originZ,
            s: st.s - data.sStart
          };
        });
    }
    const { positions, indices } = buildPaintLine(points, {
      ...data,
      pattern
    });
    const normals = new Float32Array(positions.length);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(positions, 3)
    );
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setIndex(indices);
  }
});
