/* global AFRAME */
/**
 * Shot thumbnails (#2230). They are drawn from each shot's saved pose and kept
 * for the session, never saved: the scene document has a size limit, and a
 * picture of the scene as it is now is what the author wants to see.
 *
 * One at a time, offscreen, with the editor view redrawn in the same task
 * (the method of geo/diagnosticCapture.js), so the viewport never moves. None
 * is drawn while a drag of the list holds the scene loop.
 */
import {
  registerCaptureCamera,
  renderPass,
  tileLayers
} from '../geo/diagnosticCapture.js';
import { isGeospatialActive } from '../geo/geoFrame.js';
import { waitForMapReady } from '../geo/mapReadiness.js';
import { cameraFor } from './shotActions.js';

export const SHOT_ASPECT = 16 / 9;
// Also the preview in the right panel, sharp on a dense screen.
const WIDTH = 640;
const HEIGHT = 360;
const MAP_WAIT_MS = 8000;

const createCanvas = (width, height) =>
  Object.assign(document.createElement('canvas'), { width, height });

async function drawThumbnail(cameraState) {
  const sceneEl = AFRAME.scenes[0];
  const { renderer } = sceneEl;
  const canvas = renderer.domElement;
  if (canvas.width < WIDTH || canvas.height < HEIGHT) return null;
  const camera = cameraFor(cameraState, SHOT_ASPECT);
  const loop = sceneEl.systems?.['render-on-demand'];
  let unregister = () => {};
  try {
    await loop?.whenRunning();
    if (isGeospatialActive()) {
      unregister = registerCaptureCamera(tileLayers(), camera, WIDTH, HEIGHT);
      // Tiles do not refine while the loop is held: wait again after a hold.
      do {
        await loop?.whenRunning();
        await waitForMapReady({ timeoutMs: MAP_WAIT_MS, camera });
      } while (loop?.isHeld());
    }
    const helpers = AFRAME.INSPECTOR?.sceneHelpers;
    const helpersVisible = helpers?.visible;
    try {
      if (helpers) helpers.visible = false;
      return renderPass({
        renderer,
        scene: sceneEl.object3D,
        camera,
        roots: {},
        hide: [],
        width: WIDTH,
        height: HEIGHT,
        createCanvas,
        mimeType: 'image/jpeg',
        quality: 0.8
      });
    } finally {
      if (helpers) helpers.visible = helpersVisible;
      renderer.render(sceneEl.object3D, sceneEl.camera);
    }
  } finally {
    unregister();
  }
}

// By value: any edit of the list re-reads every shot into new objects.
const viewKey = (shot) => JSON.stringify(shot.poses);

/**
 * The thumbnails of one mounted panel. `onChange(Map<shotId, dataUrl>)` fires
 * as pictures arrive; an outdated one stays up until its successor is drawn.
 */
export class ShotThumbnails {
  constructor(onChange, draw = drawThumbnail) {
    this.onChange = onChange;
    this.draw = draw;
    this.shots = [];
    this.images = new Map(); // shot id → { view, url }
    this.stale = new Set();
    this.running = false;
    this.disposed = false;
  }

  setShots(shots) {
    this.shots = shots;
    for (const id of this.images.keys()) {
      if (!shots.some((s) => s.id === id)) this.images.delete(id);
    }
    this.run();
  }

  /** Redraw one shot, or all of them: the scene has changed. */
  refresh(id) {
    for (const shot of this.shots) {
      if (!id || shot.id === id) this.stale.add(shot.id);
    }
    this.run();
  }

  next() {
    return this.shots.find(
      (s) => this.stale.has(s.id) || this.images.get(s.id)?.view !== viewKey(s)
    );
  }

  async run() {
    if (this.running) return;
    this.running = true;
    let shot;
    while (!this.disposed && (shot = this.next())) {
      this.stale.delete(shot.id);
      let url = null;
      try {
        url = await this.draw(shot.poses[0].cameraState);
      } catch (error) {
        console.error('could not draw a shot thumbnail:', error);
      }
      if (this.disposed) break;
      if (this.shots.some((s) => s.id === shot.id)) {
        // Recorded even when it failed, so one bad shot is not retried forever.
        const old = this.images.get(shot.id)?.url;
        this.images.set(shot.id, { view: viewKey(shot), url: url || old });
        this.onChange(
          new Map([...this.images].map(([id, image]) => [id, image.url]))
        );
      }
      // Let the editor draw and take input between pictures.
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    this.running = false;
  }

  dispose() {
    this.disposed = true;
  }
}
