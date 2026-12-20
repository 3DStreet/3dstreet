/* global AFRAME */
import useStore from '../../store.js';
import Events from '../../editor/lib/Events.js';
import {
  normalizeCameraState,
  sameCameraState,
  shotCameraState
} from '../../tested/shot-model.js';
import { editorCameraState } from './viewer-start-pose.js';

/**
 * Plays a scene's shots during a play session whose start action is `shots`
 * (#2230): glide to a shot, hold it, go on to the next. The scene is live
 * meanwhile. Timed by scene-timer.simulationTime, so pausing the simulation
 * pauses the shots.
 *
 * Whatever else moves the camera (a drag, a hotspot, the compass) takes over:
 * the shots stop where they are and can be resumed. After the last shot the
 * camera is the visitor's. Mirrored into the store as `shotTour`:
 * null | { status: 'playing' | 'stopped' | 'ended', index, count, name }.
 */

// Defaults until shots carry their own timing (docs/shots.md).
export const HOLD_MS = 4000;
// The controls' glide takes 1 s (focusCameraState). Not there by now: the
// visitor has interrupted it.
export const ARRIVE_WITHIN_MS = 1500;

AFRAME.registerSystem('shot-player', {
  init() {
    this.shots = null;
    this.sceneEl.addEventListener('play-mode-start', () =>
      this.begin(this.sceneEl.systems['play-mode'].shotIndex)
    );
    this.sceneEl.addEventListener('play-mode-reset', () => this.begin());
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

  simTime() {
    return this.sceneEl.components['scene-timer']?.simulationTime || 0;
  },

  begin(index = 0) {
    this.end();
    if (this.sceneEl.systems['play-mode'].action !== 'shots') return;
    const { shots } = useStore.getState().story;
    if (!shots[index]) return;
    // The controls ignore poses while an orthographic view is up.
    if (!window.AFRAME.INSPECTOR?.camera?.isPerspectiveCamera) {
      Events.emit('cameraperspectivetoggle');
    }
    this.shots = shots;
    this.index = index;
    // From the first tick: other play-mode-start listeners (the Starting View
    // remembers the editor's pose) still need the camera where it is.
    this.status = 'starting';
  },

  end() {
    this.shots = null;
    useStore.setState({ shotTour: null });
  },

  setStatus(status) {
    this.status = status;
    useStore.setState({
      shotTour: {
        status,
        index: this.index,
        count: this.shots.length,
        name: this.shots[this.index].name
      }
    });
  },

  /** Play on from a shot: the previous / next buttons and Resume. */
  goTo(index) {
    if (!this.shots?.[index]) return;
    this.sceneEl.systems['focus-hotspot']?.clearFocus();
    this.index = index;
    this.pose = shotCameraState(this.shots[index]);
    this.arriveBy = this.simTime() + ARRIVE_WITHIN_MS;
    this.holdUntil = null;
    window.AFRAME.INSPECTOR.controls.focusCameraState(this.pose);
    this.setStatus('playing');
  },

  tick() {
    if (!this.shots || this.sceneEl.systems['play-mode'].isPaused) return;
    if (this.status === 'starting') this.goTo(this.index);
    if (this.status !== 'playing') return;
    const now = this.simTime();
    const onShot = sameCameraState(
      this.pose,
      normalizeCameraState(editorCameraState())
    );
    if (this.holdUntil === null) {
      if (onShot) this.holdUntil = now + HOLD_MS;
      else if (now > this.arriveBy) this.setStatus('stopped');
    } else if (!onShot) {
      this.setStatus('stopped');
    } else if (now >= this.holdUntil) {
      if (this.index === this.shots.length - 1) this.setStatus('ended');
      else this.goTo(this.index + 1);
    }
  }
});
