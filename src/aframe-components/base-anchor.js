/* global AFRAME */
/**
 * `base-anchor`: puts a primitive's origin at the bottom of its geometry
 * instead of its center (#2205), so the entity's position is where it stands
 * and a height change, a scale or a typed dimension grows it upward.
 *
 * Only the mesh's offset inside the entity changes: the geometry itself is
 * shared through A-Frame's cache and must not be translated. The offset is
 * derived, never saved; the component's presence is what a scene stores.
 *
 * It does not depend on `geometry`: A-Frame would then add a default box to an
 * entity without one.
 *
 * The offset has to be right as soon as a geometry write returns, since the
 * gizmo and the panel measure the entity at once. `componentchanged` is
 * throttled to 200 ms, so this hooks the geometry component's own update.
 */
AFRAME.registerComponent('base-anchor', {
  schema: {},

  init: function () {
    this.apply = this.apply.bind(this);
    this.onComponentInitialized = (evt) => {
      if (evt.target === this.el && evt.detail.name === 'geometry') {
        this.hookGeometry();
      }
    };
    this.onObject3DSet = (evt) => {
      if (evt.target === this.el && evt.detail.type === 'mesh') this.apply();
    };
    this.el.addEventListener(
      'componentinitialized',
      this.onComponentInitialized
    );
    this.el.addEventListener('object3dset', this.onObject3DSet);
    this.hookGeometry();
  },

  hookGeometry: function () {
    const geometry = this.el.components.geometry;
    if (geometry && geometry !== this.hooked) {
      this.unhookGeometry();
      const { apply } = this;
      const update = geometry.update;
      geometry.update = function (oldData) {
        update.call(this, oldData);
        apply();
      };
      this.hooked = geometry;
    }
    this.apply();
  },

  unhookGeometry: function () {
    // The hook is an own property over the prototype's update.
    if (this.hooked) delete this.hooked.update;
    this.hooked = null;
  },

  apply: function () {
    const mesh = this.el.getObject3D('mesh');
    const geometry = mesh?.geometry;
    if (!this.el.components.geometry || !geometry?.attributes?.position) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const minY = geometry.boundingBox.min.y;
    this.offsetMesh(mesh, Number.isFinite(minY) ? -minY : 0);
  },

  // Generators that build on the mesh (street-generated-grass) follow it.
  offsetMesh: function (mesh, y) {
    if (mesh.position.y === y) return;
    mesh.position.y = y;
    this.el.emit('base-anchor-changed', null, false);
  },

  remove: function () {
    this.el.removeEventListener(
      'componentinitialized',
      this.onComponentInitialized
    );
    this.el.removeEventListener('object3dset', this.onObject3DSet);
    this.unhookGeometry();
    const mesh = this.el.getObject3D('mesh');
    if (mesh) this.offsetMesh(mesh, 0);
  }
});
