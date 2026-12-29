/* global AFRAME */
import useStore from '../../store.js';
import Events from '../../editor/lib/Events.js';
import { shotCameraState } from '../../tested/shot-model.js';
import { motionOf } from '../../tested/shot-motion.js';

const prefersReducedMotion = () =>
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Shows a scene's shots during a play session whose action is `shots` (#2230,
 * docs/shots.md): glide to a shot, make its slow move if it has one (#2328),
 * then wait there for Next. The scene is live
 * meanwhile, and stays as it is (running or paused) when the shot changes.
 *
 * The camera is the author's: visitors cannot move it (the viewer-start system
 * locks the controls). With a car or helicopter, Next on the last shot hands
 * over to it. Mirrored into the store as `shotTour`: null | { index, count, name, ending }.
 */
AFRAME.registerSystem('shot-player', {
  init() {
    this.shots = null;
    this.sceneEl.addEventListener('play-mode-start', () => {
      const { shotIndex, keepCamera } = this.sceneEl.systems['play-mode'];
      this.begin(shotIndex, keepCamera);
    });
    this.sceneEl.addEventListener('play-mode-reset', () => this.begin());
    this.sceneEl.addEventListener('play-mode-handover', () => this.end());
    this.sceneEl.addEventListener('play-mode-stop', () => this.end());
    const register = () => {
      const manager = this.sceneEl.systems['mode-manager'];
      // One shot alone, made by Set as thumbnail say, gives Start nothing to
      // go through.
      manager?.registerPlayableCheck(
        'shots',
        () => useStore.getState().story.shots.length > 1
      );
    };
    if (this.sceneEl.hasLoaded) register();
    else this.sceneEl.addEventListener('loaded', register, { once: true });
  },

  /** `keepCamera`: the scene is still flying in to this shot. */
  begin(index = 0, keepCamera = false) {
    this.end();
    if (this.sceneEl.systems['play-mode'].action !== 'shots') return;
    const { shots } = useStore.getState().story;
    if (!shots[index]) return;
    this.shots = shots;
    this.show(index);
    // The flight in ends on the framed view; a shot with motion goes on from
    // there once it has landed.
    if (keepCamera && !this.motionAt(index)) return;
    this.awaitsFlyIn = keepCamera;
    // The controls ignore poses while an orthographic view is up.
    if (!window.AFRAME.INSPECTOR?.camera?.isPerspectiveCamera) {
      Events.emit('cameraperspectivetoggle');
    }
    // From the first tick: other play-mode-start listeners (the viewer-start
    // system remembers the editor's pose) still need the camera where it is.
    this.glideOnTick = true;
  },

  end() {
    this.shots = null;
    this.glideOnTick = false;
    useStore.setState({ shotTour: null });
  },

  show(index) {
    this.index = index;
    useStore.setState({
      shotTour: {
        index,
        count: this.shots.length,
        name: this.shots[index].name,
        ending: this.sceneEl.systems['mode-manager'].getEnding()
      }
    });
  },

  /** The shot's motion, or null for a still. */
  motionAt(index) {
    return prefersReducedMotion() ? null : motionOf(this.shots[index]);
  },

  /** Glide to a shot: the bar's buttons and keys. */
  goTo(index) {
    if (!this.shots?.[index]) return;
    this.glideOnTick = false;
    this.sceneEl.systems['focus-hotspot']?.clearFocus();
    this.show(index);
    const { controls } = window.AFRAME.INSPECTOR;
    const cameraState = shotCameraState(this.shots[index]);
    const motion = this.motionAt(index);
    if (motion) controls.playShotMotion(cameraState, motion);
    else controls.focusCameraState(cameraState);
  },

  /** The framed view of the shot being shown, or null. */
  currentView() {
    return this.shots ? shotCameraState(this.shots[this.index]) : null;
  },

  /** The next shot, or after the last one the scene's vehicle. */
  next() {
    if (!this.shots) return;
    if (this.index < this.shots.length - 1) this.goTo(this.index + 1);
    else this.sceneEl.systems['play-mode'].handOver();
  },

  previous() {
    this.goTo(this.index - 1);
  },

  // Also while paused: the camera is not part of what Pause stops.
  tick() {
    if (!this.glideOnTick) return;
    if (this.awaitsFlyIn && window.AFRAME.INSPECTOR.controls.isGliding) return;
    this.goTo(this.index);
  }
});
