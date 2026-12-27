/* global AFRAME */
/**
 * Markers of the `street-photos` data layers (docs/geo-data-layers.md): a
 * frustum where each photo was taken. Hovering one shows its picture, clicking
 * it glides the viewport to its view and shows it in the layer's panel. From
 * there the arrows on the road (StreetPhotos.jsx) and the up and down keys step
 * to the next photo along the street.
 *
 * Like the shot markers (lib/shots/shotLocations.js) they live in
 * inspector.sceneHelpers, which every capture and render path hides. There can
 * be hundreds, so each layer's are one mesh and one set of lines.
 */
import * as THREE from 'three';
import useStore from '@/store';
import Events from '../Events';
import { shouldCaptureKeyEvent } from '../keyCapture.js';
import { readOrigin } from '../../../aframe-components/geo-origin.js';
import { getDataSource } from '../../../tested/geo-data-sources.js';
import {
  distanceM,
  fovToFit,
  MAX_PHOTO_RADIUS_M,
  offsetLonLat,
  photoAhead,
  photoExtent,
  STEP_MAX_M,
  undistort
} from '../../../tested/street-photos.js';

const FRUSTUM_LENGTH_M = 2;
const COLOR = 0x05cb63;
const ACTIVE_COLOR = 0xffffff;
const FILL_OPACITY = 0.15;
const TRIANGLES_PER_MARKER = 6;
const CLICK_MAX_DRAG_PX = 5;
const PANEL_WIDTH_PX = 370;
// The view counts as the photo's while the camera is this close to it.
const AT_PHOTO_M = 0.25;
// Beyond this, the middle of the view is the horizon rather than a place.
const SEARCH_LOOK_M = 500;
const OVERLAY_SEGMENTS = 24;
const OVERLAY_DISTANCE_M = 1;
const OVERLAY_RENDER_ORDER = 1000;

// Imported on demand: each layer kind is a chunk of its own.
export const photoDetails = async (photo) => {
  const { loadPhotoDetails } =
    await import('../../../aframe-components/geo-layer-street-photos.js');
  return loadPhotoDetails(getDataSource(photo.sourceId), photo.id);
};

function placeAt(object, { position: p, rotation: r }) {
  object.position.set(p.x, p.y, p.z);
  object.rotation.set(r.x, r.y, r.z, 'XYZ');
  object.updateMatrixWorld(true);
  return object;
}

// The apex, then the far corners, in the scene.
function frustumPoints(photo) {
  const { w, h } = photo.extent;
  const pose = placeAt(new THREE.Object3D(), photo);
  return [
    [0, 0, 0],
    [-w, -h, -1],
    [w, -h, -1],
    [w, h, -1],
    [-w, h, -1]
  ].map((p) =>
    new THREE.Vector3(...p)
      .multiplyScalar(FRUSTUM_LENGTH_M)
      .applyMatrix4(pose.matrixWorld)
  );
}

const positionsOf = (points) =>
  new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      points.flatMap((p) => p.toArray()),
      3
    )
  );

function lineGeometry(photos) {
  return positionsOf(
    photos.flatMap((photo) => {
      const [apex, a, b, c, d] = frustumPoints(photo);
      return [apex, a, apex, b, apex, c, apex, d, a, b, b, c, c, d, d, a];
    })
  );
}

function fillGeometry(photos) {
  return positionsOf(
    photos.flatMap((photo) => {
      const [apex, a, b, c, d] = frustumPoints(photo);
      return [apex, a, b, apex, b, c, apex, c, d, apex, d, a, a, b, c, a, c, d];
    })
  );
}

/**
 * The picture as it fills the view from its camera. Each vertex goes where the
 * lens saw it from, so straight things line up with the scene out to the edges.
 */
function overlayGeometry(photo) {
  const { pictureW, pictureH } = photoExtent(photo);
  const geometry = new THREE.PlaneGeometry(
    2,
    2,
    OVERLAY_SEGMENTS,
    OVERLAY_SEGMENTS
  );
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const [x, y] = undistort(
      photo,
      position.getX(i) * pictureW,
      position.getY(i) * pictureH
    );
    position.setXYZ(
      i,
      x * OVERLAY_DISTANCE_M,
      y * OVERLAY_DISTANCE_M,
      -OVERLAY_DISTANCE_M
    );
  }
  return geometry;
}

// sceneHelpers is part of the scene that navigation probes for walls and
// floors; only photoAt picks these.
const unpickable = (object) => {
  object.raycast = () => {};
  return object;
};

function dispose(object) {
  object.traverse((node) => {
    node.geometry?.dispose();
    node.material?.map?.dispose();
    node.material?.dispose();
  });
  object.removeFromParent();
}

const isSamePose = (a, b) =>
  Math.hypot(
    a.position.x - b.position.x,
    a.position.y - b.position.y,
    a.position.z - b.position.z
  ) < 0.01;

const isShown = (el) => {
  for (let node = el; node?.object3D; node = node.parentElement) {
    if (!node.object3D.visible) return false;
  }
  return true;
};

/** Show the markers of the scene's photo layers until the returned function is called. */
export function showStreetPhotos() {
  const inspector = AFRAME.INSPECTOR;
  const { sceneEl, controls } = inspector;
  const { canvas } = sceneEl;
  const root = new THREE.Group();
  root.name = 'streetPhotos';
  inspector.sceneHelpers.add(root);

  // One { group, fill, photos, el } per layer.
  let layers = [];
  const highlight = unpickable(
    new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: ACTIVE_COLOR })
    )
  );
  // Rebuilt in place far from where it was first drawn.
  highlight.frustumCulled = false;
  root.add(highlight);
  let overlay = null;
  // The lens before the first photo was looked through, and the photo's.
  let lens = null;

  const getSelected = () => useStore.getState().streetPhoto;
  const getHovered = () => useStore.getState().hoveredStreetPhoto?.photo;

  const isAtPhoto = (photo) => {
    const { x, y, z } = photo.position;
    const camera = inspector.camera.getWorldPosition(new THREE.Vector3());
    return camera.distanceTo(new THREE.Vector3(x, y, z)) < AT_PHOTO_M;
  };

  // The photos ahead of and behind the selected one.
  let steps = null;
  // Gliding from one photo to the next: the view stays a photo's all the way.
  let isStepping = false;

  // From a photo's own camera, the other markers would be in the way.
  const updateVisibility = () => {
    const selected = getSelected();
    const isThere = !!selected && isAtPhoto(selected);
    if (isThere || !selected) isStepping = false;
    const looking = isThere || isStepping;
    const shownSteps = looking ? steps : null;
    if (useStore.getState().streetPhotoSteps !== shownSteps) {
      useStore.setState({ streetPhotoSteps: shownSteps });
    }
    for (const layer of layers) {
      layer.group.visible = !looking && isShown(layer.el);
    }
    if (overlay) overlay.visible = looking && overlay.material.opacity > 0;
  };

  const updateHighlight = () => {
    const photos = [getSelected(), getHovered()].filter(Boolean);
    highlight.geometry.dispose();
    highlight.geometry = lineGeometry(photos);
    highlight.visible = photos.length > 0;
  };

  const rebuild = () => {
    layers.forEach((layer) => dispose(layer.group));
    layers = [];
    for (const el of sceneEl.querySelectorAll('[geo-layer]')) {
      const component = el.components?.['geo-layer'];
      const found = el.getObject3D?.('mesh')?.userData.photos;
      if (!found?.length) continue;
      const opacity = component.data.opacity / 100;
      const photos = found.map((photo) => ({
        ...photo,
        sourceId: component.data.source
      }));
      const group = new THREE.Group();
      const fill = unpickable(
        new THREE.Mesh(
          fillGeometry(photos),
          new THREE.MeshBasicMaterial({
            color: COLOR,
            transparent: true,
            opacity: FILL_OPACITY * opacity,
            depthWrite: false,
            side: THREE.DoubleSide
          })
        )
      );
      fill.renderOrder = 1;
      const lines = unpickable(
        new THREE.LineSegments(
          lineGeometry(photos),
          new THREE.LineBasicMaterial({
            color: COLOR,
            transparent: opacity < 1,
            opacity
          })
        )
      );
      group.add(fill, lines);
      root.add(group);
      layers.push({ el, group, fill, photos });
    }
    const selected = getSelected();
    if (selected) {
      // The scene's origin may have moved the photo, or left it behind.
      const now = layers
        .flatMap((layer) => layer.photos)
        .find((p) => p.id === selected.id);
      if (now && isSamePose(now, selected)) {
        updateSteps();
      } else {
        // New neighbours can correct its altitude: stay with it.
        const isLooking = !!now && !!useStore.getState().streetPhotoSteps;
        isStepping = isLooking;
        useStore.setState({ streetPhoto: now ?? null });
        if (isLooking) lookFrom(now);
      }
    }
    useStore.setState({ hoveredStreetPhoto: null });
    updateVisibility();
  };

  const updateOverlay = () => {
    if (overlay) {
      dispose(overlay);
      overlay = null;
    }
    const photo = getSelected();
    if (!photo) return;
    const mesh = unpickable(
      new THREE.Mesh(
        overlayGeometry(photo),
        new THREE.MeshBasicMaterial({
          transparent: true,
          opacity: 0,
          depthTest: false,
          depthWrite: false,
          toneMapped: false
        })
      )
    );
    mesh.renderOrder = OVERLAY_RENDER_ORDER;
    mesh.visible = false;
    placeAt(mesh, photo);
    root.add(mesh);
    overlay = mesh;
    photoDetails(photo)
      .then((details) => new THREE.TextureLoader().loadAsync(details.large))
      .then((texture) => {
        if (overlay !== mesh) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        mesh.material.map = texture;
        mesh.material.needsUpdate = true;
        updateOverlayOpacity();
      })
      .catch((err) => console.warn('street photo: no picture', err));
  };

  const updateOverlayOpacity = () => {
    if (!overlay?.material.map) return;
    overlay.material.opacity = useStore.getState().streetPhotoOverlay / 100;
    updateVisibility();
  };

  // The side panels lie over the canvas: fit the photo between them.
  const visibleAspect = () => {
    const { width, height } = canvas.getBoundingClientRect();
    // The view stays centred on the canvas, so one open panel narrows the
    // photo as much as two.
    const { leftPanelVisible, rightPanelVisible } = useStore.getState();
    const covered =
      leftPanelVisible || rightPanelVisible ? 2 * PANEL_WIDTH_PX : 0;
    return Math.max(width - covered, width / 3) / height;
  };

  const lookFrom = (photo) => {
    // The controls ignore poses while an orthographic view is up.
    if (!inspector.camera?.isPerspectiveCamera) {
      Events.emit('cameraperspectivetoggle');
    }
    const { camera } = inspector;
    const zoom = fovToFit(photo.extent, visibleAspect());
    lens = { before: lens?.before ?? camera.fov, photo: zoom };
    controls.focusCameraState({
      position: photo.position,
      rotation: photo.rotation,
      zoom
    });
  };

  // Where a search was made is `center`; without one, at the scene's location.
  const searchedAt = ({ center, builtOrigin }) => center ?? builtOrigin;

  // No photo a step away may only mean that the search ended there: search
  // again around this one, so that one can keep going down the street.
  const searchPastEdge = (layer, photo) => {
    const component = layer?.el.components['geo-layer'];
    const at = component && searchedAt(component);
    if (!at) return;
    const { longitude, latitude, id } = photo;
    const radius = Math.min(component.data.radius, MAX_PHOTO_RADIUS_M);
    const fromCenter = distanceM(photo, at.longitude, at.latitude);
    if (fromCenter <= radius - STEP_MAX_M || at.keepId === id) return;
    component.searchAround({ longitude, latitude, keepId: id });
  };

  // The panel's Search this area: around the ground in the middle of the view,
  // or the camera when that is far off.
  const searchHere = (el) => {
    const component = el?.components?.['geo-layer'];
    const origin = component && readOrigin(component.geoEl);
    if (!origin) return;
    const { camera } = inspector;
    const position = camera.getWorldPosition(new THREE.Vector3());
    const ray = new THREE.Ray(
      position,
      camera.getWorldDirection(new THREE.Vector3())
    );
    const ground = ray.intersectPlane(
      new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
      new THREE.Vector3()
    );
    const isNear = ground?.distanceTo(position) < SEARCH_LOOK_M;
    const { x, z } = isNear ? ground : position;
    // Scene axes: +X north, +Z east.
    component.searchAround(offsetLonLat(origin, { north: x, east: z }));
  };

  const updateSteps = () => {
    const selected = getSelected();
    const layer = layers.find((l) =>
      l.photos.some((p) => p.id === selected?.id)
    );
    const photos = layer?.photos ?? [];
    steps = selected && {
      ahead: photoAhead(photos, selected, 1),
      behind: photoAhead(photos, selected, -1)
    };
    if (steps && !(steps.ahead && steps.behind)) {
      searchPastEdge(layer, selected);
    }
    // Fetch their pictures now, so a step arrives at one.
    for (const photo of Object.values(steps ?? {})) {
      if (!photo) continue;
      photoDetails(photo)
        .then((details) => {
          const picture = new Image();
          picture.crossOrigin = 'anonymous';
          picture.src = details.large;
        })
        .catch(() => {}); // Reported if the photo is stepped to.
    }
  };

  const step = (name) => {
    const photo = useStore.getState().streetPhotoSteps?.[name];
    if (!photo) return;
    isStepping = true;
    useStore.setState({ streetPhoto: photo, hoveredStreetPhoto: null });
    lookFrom(photo);
  };

  // While looking from a photo these keys step, also at a dead end, rather
  // than fly the camera out of it.
  const onKeyDown = (event) => {
    const name = { ArrowUp: 'ahead', ArrowDown: 'behind' }[event.code];
    if (!name || !useStore.getState().streetPhotoSteps) return;
    if (!inspector.opened || !shouldCaptureKeyEvent(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) step(name);
  };

  // Taking the camera over ends a step midway.
  const onWheel = (event) => {
    if (event.target === canvas) isStepping = false;
  };

  // Nothing else restores the lens: it would stay on the camera, and be saved.
  const restoreLens = () => {
    const { camera } = inspector;
    if (lens && Math.abs(camera.fov - lens.photo) < 0.01) {
      camera.fov = lens.before;
      camera.updateProjectionMatrix();
    }
    lens = null;
  };

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const photoAt = (event) => {
    if (event.target !== canvas) return null;
    const rect = canvas.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2
    );
    raycaster.setFromCamera(pointer, inspector.camera);
    let nearest = null;
    for (const { el, group, fill, photos } of layers) {
      if (!group.visible) continue;
      const hits = [];
      THREE.Mesh.prototype.raycast.call(fill, raycaster, hits);
      for (const hit of hits) {
        if (nearest && nearest.distance <= hit.distance) continue;
        const index = Math.floor(hit.faceIndex / TRIANGLES_PER_MARKER);
        nearest = { distance: hit.distance, photo: photos[index], el };
      }
    }
    return nearest;
  };

  const onMouseMove = (event) => {
    const hit = event.buttons === 0 ? photoAt(event) : null;
    if (!hit && !getHovered()) return;
    useStore.setState({
      hoveredStreetPhoto: hit && {
        photo: hit.photo,
        x: event.clientX,
        y: event.clientY
      }
    });
  };

  // As for the shot markers: the window's capture phase runs before the
  // viewport's own click handling, and the flag makes that skip this click.
  let pressed = null;
  const onMouseDown = (event) => {
    // A-Frame's cursor echoes each press as an event of its own.
    if (event instanceof CustomEvent) return;
    if (event.target === canvas) isStepping = false;
    const hit = event.button === 0 ? photoAt(event) : null;
    pressed = hit && { ...hit, x: event.clientX, y: event.clientY };
  };
  const onMouseUp = (event) => {
    if (event instanceof CustomEvent) return;
    const press = pressed;
    pressed = null;
    if (!press) return;
    const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y);
    if (moved > CLICK_MAX_DRAG_PX) return;
    inspector.shotMarkerClick = true;
    inspector.selectEntity(press.el);
    useStore.getState().setRightPanelTab('properties');
    useStore.setState({ streetPhoto: press.photo, hoveredStreetPhoto: null });
    lookFrom(press.photo);
  };

  const onEntitySelect = (el) => {
    const selected = getSelected();
    if (selected && !el?.hasAttribute?.('geo-layer')) {
      useStore.setState({ streetPhoto: null });
    }
  };
  const onEntityUpdate = ({ component }) => {
    if (component === 'visible') updateVisibility();
    if (component === 'geo-layer') rebuild();
  };
  const onLookFrom = () => getSelected() && lookFrom(getSelected());

  const listeners = [
    [window, 'mousemove', onMouseMove],
    [window, 'mousedown', onMouseDown],
    [window, 'mouseup', onMouseUp],
    [window, 'keydown', onKeyDown],
    [window, 'wheel', onWheel]
  ];
  listeners.forEach(([target, name, fn]) =>
    target.addEventListener(name, fn, true)
  );
  const sceneEvents = [
    'geo-layer-built',
    'geo-layer-cleared',
    'child-detached'
  ];
  const onSceneEvent = (event) => {
    if (
      event.type !== 'child-detached' ||
      event.detail.el?.hasAttribute?.('geo-layer')
    ) {
      rebuild();
    }
  };
  sceneEvents.forEach((name) => sceneEl.addEventListener(name, onSceneEvent));
  controls.addEventListener('change', updateVisibility);
  Events.on('entityselect', onEntitySelect);
  Events.on('entityupdate', onEntityUpdate);
  Events.on('streetphotolook', onLookFrom);
  Events.on('streetphotostep', step);
  Events.on('streetphotosearch', searchHere);
  const unsubscribes = [
    useStore.subscribe(
      (s) => s.streetPhoto,
      (photo) => {
        updateSteps();
        updateOverlay();
        updateHighlight();
        updateVisibility();
        if (!photo) restoreLens();
      }
    ),
    useStore.subscribe((s) => s.hoveredStreetPhoto?.photo, updateHighlight),
    useStore.subscribe((s) => s.streetPhotoOverlay, updateOverlayOpacity)
  ];
  rebuild();
  updateHighlight();

  return () => {
    useStore.setState({
      streetPhoto: null,
      hoveredStreetPhoto: null,
      streetPhotoSteps: null
    });
    unsubscribes.forEach((off) => off());
    listeners.forEach(([target, name, fn]) =>
      target.removeEventListener(name, fn, true)
    );
    sceneEvents.forEach((name) =>
      sceneEl.removeEventListener(name, onSceneEvent)
    );
    controls.removeEventListener('change', updateVisibility);
    Events.off('entityselect', onEntitySelect);
    Events.off('entityupdate', onEntityUpdate);
    Events.off('streetphotolook', onLookFrom);
    Events.off('streetphotostep', step);
    Events.off('streetphotosearch', searchHere);
    dispose(root);
  };
}
