import { clickMoveThreshold } from '../shapeEditRules.js';
import { ZOOM_PER_WHEEL_TICK, WHEEL_ACCUM_EPS_TICKS } from './constants.js';

// A finger that travels less than this is a tap: it selects, and the camera
// does not move. The shape vertex handles use the same distance.
export const TOUCH_SLOP_PX = clickMoveThreshold('touch');

// Fingers report one at a time, so one that merely leads a two-finger drag looks
// like half a pinch. Both must have moved this far before their directions are
// compared...
const BOTH_MOVED_PX = TOUCH_SLOP_PX / 2;
// ...unless one goes this far alone: a pinch against a resting finger.
const ONE_MOVED_PX = 24;

// 'rotate' if the two fingers travel the same way, 'pinch' if they do not, null
// while it is too early to tell. Each finger is { x, y, startX, startY }.
export function twoFingerMode(a, b) {
  const [ax, ay] = [a.x - a.startX, a.y - a.startY];
  const [bx, by] = [b.x - b.startX, b.y - b.startY];
  const movedA = Math.hypot(ax, ay);
  const movedB = Math.hypot(bx, by);
  if (Math.min(movedA, movedB) >= BOTH_MOVED_PX) {
    return ax * bx + ay * by > 0 ? 'rotate' : 'pinch';
  }
  return Math.max(movedA, movedB) >= ONE_MOVED_PX ? 'pinch' : null;
}

// Zoom ticks (see dollyFactorForTicks) that scale the camera's distance to its
// anchor by prevSpread / spread, so what is between the fingers grows as fast
// as the gap between them. Negative = zoom in.
export function pinchTicks(prevSpread, spread) {
  const ratio = Math.max(spread, 1) / Math.max(prevSpread, 1);
  return Math.log(ratio) / Math.log(1 - ZOOM_PER_WHEEL_TICK);
}

// Touch navigation: one finger does what a left mouse drag does, two fingers
// pinch to zoom or drag together to orbit (a right mouse drag). A two-finger
// gesture is latched as one or the other by whether the fingers travel the same
// way (twoFingerMode), so an uneven pinch never turns the camera.
//
// WHY POINTER EVENTS. The A-Frame cursor cancels every canvas touchstart, so
// the browser sends no compatibility mouse events and the mouse handlers never
// hear a touch. Pointer events still arrive. Only `touch` is handled here: a
// pen may also send mouse events, which would move the camera twice.
//
// WHO GETS THE PRESS. Gizmos and shape handles that claim a press stop its
// pointerdown at window capture, so it never arrives here. One that grabs it
// later (the stock gizmo, the street handles) sets `controls.enabled = false`,
// which reaches interrupt(): the fingers then do nothing until all are lifted.
//
// `press` says what the latest canvas press is: 'tap', 'gesture' (it travelled,
// had a second finger, or a gizmo took it) or null (not a touch). It outlives
// the release, because the click handlers that read it run after it.
//
// The owner supplies `isInactive()`, `beginDrag(point, kind)` with kind 'pan' or
// 'rotate', `moveDrag(point)`, `endDrag()`, `beginPinch()`,
// `pinch(ticks, point)` and `settle()`, called once every finger has lifted
// after a drag. Points are `{ clientX, clientY, shiftKey }`.
export class TouchGestureController {
  constructor(domElement, handlers) {
    this._el = domElement;
    this._handlers = handlers;
    this._points = new Map(); // pointerId -> { x, y, startX, startY }
    this._mode = null; // null (within the slop) | 'pan' | 'rotate' | 'pinch'
    this._start = null; // spread and centre when the finger count last changed
    this._pinchSpread = 0;
    this._blocked = false;
    this._dragged = false;
    this.press = null;

    this._onDown = this._onDown.bind(this);
    this._onMove = this._onMove.bind(this);
    this._onUp = this._onUp.bind(this);
    domElement.addEventListener('pointerdown', this._onDown);
    // On window, like the mouse drag, so a gesture survives leaving the canvas.
    window.addEventListener('pointermove', this._onMove);
    window.addEventListener('pointerup', this._onUp);
    window.addEventListener('pointercancel', this._onUp);
    // Without this the browser scrolls or zooms the page and cancels the touch.
    if (domElement.style) domElement.style.touchAction = 'none';
  }

  dispose() {
    this._el.removeEventListener('pointerdown', this._onDown);
    window.removeEventListener('pointermove', this._onMove);
    window.removeEventListener('pointerup', this._onUp);
    window.removeEventListener('pointercancel', this._onUp);
  }

  // Something else took the camera or the press: stop, and ignore the fingers
  // now down until all of them have lifted.
  interrupt() {
    if (this._points.size === 0) return;
    this._stop();
    this._blocked = true;
    this._dragged = false;
    this.press = 'gesture';
  }

  _onDown(event) {
    if (event.pointerType !== 'touch') {
      this.press = null;
      return;
    }
    // A primary touch is the only one down. Any other still recorded lost its
    // release, and would turn this finger into half a pinch.
    if (event.isPrimary !== false) {
      this._stop();
      this._points.clear();
      this._blocked = false;
      this._dragged = false;
      this.press = 'tap';
    } else {
      this.press = 'gesture';
    }
    this._points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this._rearm(); // first: it ends our own drag, which would read as busy
    if (this._handlers.isInactive()) this._blocked = true;
  }

  _onMove(event) {
    const point = this._points.get(event.pointerId);
    if (!point) return;
    point.x = event.clientX;
    point.y = event.clientY;
    const now = this._measure();
    const travel = Math.hypot(now.x - this._start.x, now.y - this._start.y);
    const stretch = Math.abs(now.spread - this._start.spread);
    if (Math.max(travel, stretch) >= TOUCH_SLOP_PX) this.press = 'gesture';
    if (this._blocked || this._points.size > 2) return;

    const at = {
      clientX: now.x,
      clientY: now.y,
      shiftKey: !!event.shiftKey
    };
    if (!this._mode) {
      if (Math.max(travel, stretch) < TOUCH_SLOP_PX) return;
      // Starts from here rather than from the press, so nothing jumps.
      this._mode =
        this._points.size === 1
          ? 'pan'
          : twoFingerMode(...this._points.values());
      if (!this._mode) return;
      if (this._mode === 'pinch') {
        this._pinchSpread = now.spread;
        this._handlers.beginPinch();
      } else {
        this._dragged = true;
        this._handlers.beginDrag(at, this._mode);
      }
      return;
    }
    if (this._mode !== 'pinch') {
      this._handlers.moveDrag(at);
      return;
    }
    const ticks = pinchTicks(this._pinchSpread, now.spread);
    // The zoom drops steps below this; keep them until they add up.
    if (Math.abs(ticks) < WHEEL_ACCUM_EPS_TICKS) return;
    this._pinchSpread = now.spread;
    this._handlers.pinch(ticks, at);
  }

  _onUp(event) {
    if (!this._points.delete(event.pointerId)) return;
    this._rearm();
    if (this._points.size > 0) return;
    const settle = this._dragged && !this._blocked;
    this._blocked = false;
    this._dragged = false;
    if (settle) this._handlers.settle();
  }

  // The number of fingers changed: whatever they do next is a new gesture,
  // measured from where they are now.
  _rearm() {
    this._stop();
    for (const point of this._points.values()) {
      point.startX = point.x;
      point.startY = point.y;
    }
    this._start = this._measure();
  }

  _stop() {
    const mode = this._mode;
    this._mode = null;
    if (mode === 'pan' || mode === 'rotate') this._handlers.endDrag();
  }

  _measure() {
    const [a, b] = this._points.values();
    if (!a) return null;
    if (!b) return { x: a.x, y: a.y, spread: 0 };
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      spread: Math.hypot(a.x - b.x, a.y - b.y)
    };
  }
}
