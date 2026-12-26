/* global AFRAME, THREE */
/**
 * Primitives A-Frame does not have, for the catalog's Shapes folder. Their
 * dimensions are overall sizes, centered on the origin like A-Frame's own, so
 * a typed height or width is what the shape measures (src/editor/lib/realSize.js).
 */

// A pill. `height` is the total, round ends included, unlike three's `length`.
AFRAME.registerGeometry('capsule', {
  schema: {
    height: { default: 1.75, min: 0 },
    radius: { default: 0.25, min: 0 },
    segmentsCap: { default: 12, min: 1, type: 'int' },
    segmentsRadial: { default: 32, min: 3, type: 'int' }
  },

  init: function (data) {
    // Shorter than it is wide, a pill is a sphere pressed to that height, so
    // both dimensions stay true.
    const middle = Math.max(0, data.height - 2 * data.radius);
    this.geometry = new THREE.CapsuleGeometry(
      data.radius,
      middle,
      data.segmentsCap,
      data.segmentsRadial
    );
    if (middle === 0 && data.radius > 0) {
      this.geometry.scale(1, data.height / (2 * data.radius), 1);
    }
  }
});

// Four sides on a rectangular base.
AFRAME.registerGeometry('pyramid', {
  schema: {
    depth: { default: 1, min: 0 },
    height: { default: 1, min: 0 },
    width: { default: 1, min: 0 }
  },

  init: function (data) {
    const { width, height, depth } = data;
    // A four-sided cone turned square to the axes; flat faces need their own
    // vertices.
    const cone = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4);
    cone.rotateY(Math.PI / 4);
    this.geometry = cone.toNonIndexed();
    cone.dispose();
    this.geometry.scale(width, height, depth);
    this.geometry.computeVertexNormals();
  }
});
