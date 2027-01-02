import * as T from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

// Use the editor's CSS2D renderer so model transforms, visibility, input and
// the inspector UI keep their normal behavior. Only the visible names have DOM.
const fonts = {
  city: '500 17px "Living Newsreader",Georgia,serif',
  town: '500 14px "Living Newsreader",Georgia,serif',
  island: 'italic 12.5px "Living Newsreader",Georgia,serif',
  hood: '500 13.5px "Living Newsreader",Georgia,serif',
  district: '12px "Living Newsreader",Georgia,serif',
  landmark: '500 11.5px "Living Instrument Sans",system-ui,sans-serif',
  street: '11px "Living Instrument Sans",system-ui,sans-serif'
};

// Keep map typefaces out of startup. Missing fonts can fall back without
// taking the place names or the rest of the map offline.
export async function loadLabelFonts() {
  try {
    await import('./labels.css');
    if (document.fonts) {
      await Promise.all(
        [fonts.hood, fonts.island, fonts.district, fonts.landmark].map((font) =>
          document.fonts.load(font)
        )
      );
    }
  } catch (error) {
    console.warn('Living Cities label fonts unavailable', error);
  }
}

function label() {
  const el = document.createElement('span');
  el.className = 'living-place';
  el.setAttribute('aria-hidden', 'true');
  Object.assign(el.style, {
    pointerEvents: 'none',
    userSelect: 'none',
    whiteSpace: 'nowrap',
    webkitFontSmoothing: 'antialiased',
    textShadow: '0 0 3px #1a1c1ee0, 0 0 8px #1a1c1eb0, 0 1px 2px #1a1c1e'
  });
  const object = new CSS2DObject(el);
  object.renderOrder = -1;
  return object;
}

export class CityLabels {
  nodes = [];
  set(features, heightAt) {
    this.measure =
      document.fonts && document.createElement('canvas').getContext('2d');
    this.places = features.map((p) => ({
      ...p,
      position: new T.Vector3(
        p.north,
        Math.max(0, heightAt(p.east, -p.north) ?? 0) + p.pad,
        p.east
      )
    }));
    this.key = null;
  }
  update(group, camera, canvas, distance, opacity) {
    if (!this.places?.length) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const key = [
      width,
      height,
      distance,
      opacity,
      ...camera.projectionMatrix.elements,
      ...camera.matrixWorld.elements,
      ...group.matrixWorld.elements
    ].join(',');
    if (key === this.key) return;
    this.key = key;
    const mpp = (2 * distance) / (height * camera.projectionMatrix.elements[5]);
    const eye = new T.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const v = new T.Vector3();
    const taken = [];
    // Native priority and collision rule, with no forced DOM layout reads.
    for (const p of this.places) {
      if (mpp < p.lo || mpp > p.hi) continue;
      v.copy(p.position).applyMatrix4(group.matrixWorld);
      if (v.distanceTo(eye) > distance * 2.1) continue;
      v.project(camera);
      if (v.z < -1 || v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) {
        continue;
      }
      const x = (v.x * width) / 2;
      const y = (v.y * height) / 2;
      if (p.width === undefined) {
        if (this.measure) {
          this.measure.font = fonts[p.kind];
          p.width = this.measure.measureText(p.name).width;
        } else p.width = p.name.length * 7;
      }
      const half = p.width / 2 + 12;
      if (
        taken.some(
          (t) => Math.abs(t.y - y) < 22 && Math.abs(t.x - x) < half + t.half
        )
      ) {
        continue;
      }
      let obj = this.nodes[taken.length];
      if (!obj) {
        obj = label();
        this.nodes.push(obj);
        group.add(obj);
      }
      if (obj.element.textContent !== p.name) obj.element.textContent = p.name;
      obj.element.style.font = fonts[p.kind];
      obj.element.style.letterSpacing = p.kind === 'hood' ? '.01em' : 'normal';
      obj.element.style.color =
        p.kind === 'street'
          ? '#fffdf6b8'
          : p.kind === 'landmark'
            ? '#fff8e8'
            : p.kind === 'district'
              ? '#fffdf6dd'
              : '#fffdf6';
      obj.element.style.opacity = String(0.95 * opacity);
      obj.position.copy(p.position);
      obj.updateWorldMatrix(true, false);
      taken.push({ x, y, half });
      if (taken.length >= 45) break;
    }
    this.trim(taken.length);
  }
  clear() {
    this.key = null;
    this.trim(0);
  }
  trim(count) {
    while (this.nodes.length > count) this.nodes.pop().removeFromParent();
  }
}
