/* global AFRAME, STREET */
import useStore from '../../store.js';
import { DEFAULT_FOV_DEGREES } from '../../tested/scene-camera-pose.js';
import { openingCameraState } from '../../tested/story-model.js';
import { refreshStory } from '../story-store.js';
import {
  editorCameraState,
  viewerStartCameraState
} from './viewer-start-pose.js';

/**
 * `viewer-start`, the opening view of a scene saved before shots (#2230).
 *
 * A one-per-scene entity whose position/rotation/fov is where the scene opens
 * and where Start glides. The editor no longer makes or lists one: the Story
 * tab shows it as shot 1, and the author's first Story edit turns it into one
 * and deletes it (docs/shots.md). Older scenes' default-snapshot poses are
 * still migrated into one at load. The system below serves both kinds of
 * scene: it finds the opening view and the play settings, glides there on
 * Start and Reset, and starts automatically. Stop returns an editor-origin
 * session to the pre-Start pose.
 *
 * Drive/fly own the camera for the whole session when present (they borrow
 * the rig, "drive wins"), so the glide is skipped in that case.
 */

const STREETS_POLL_MS = 100;

AFRAME.registerComponent('viewer-start', {
  schema: {
    // Vertical field of view in degrees (camera `fov`; the saved
    // cameraState shape calls it `zoom`). The default is the editor camera's
    // resting fov (one constant, src/tested/scene-camera-pose.js), so the
    // properties panel's reset returns the lens to what the editor opens
    // with. Future camera controls (a look-at target, an orbit radius) hang
    // off this schema too.
    fov: { default: DEFAULT_FOV_DEGREES },
    // Both settings are only in older scenes; the editor no longer offers them.
    // false = fixed camera while playing: visitors can only click hotspots
    // and go Back; orbit/pan/zoom/fly input is ignored (the viewer-start
    // system locks the shared controls' user input during play in `viewer`).
    freeLook: { default: true },
    // true = a viewer-origin entry (?viewer / a non-owner landing
    // in the viewer) starts Play on arrival, no click. Off by default:
    // the visitor's press is the audio-unlock gesture browsers require and
    // the de facto "everything finished loading" gate the deterministic
    // sim relies on (see docs/focus-hotspots.md). Drive/fly never
    // auto-start regardless (they take the camera).
    autoStart: { default: false }
  },

  init() {
    // One per scene, enforced here so every creation route (paste, the
    // AI tools, hand-edited JSON) is covered, not only the clone button:
    // a second instance strips itself and stays a plain entity.
    const active = this.system?.getActive();
    if (active && active !== this.el) {
      this._duplicate = true;
      STREET.notify.warningMessage('A scene has one Starting View');
      setTimeout(() => this.el.removeAttribute('viewer-start'));
      return;
    }
    // Until the scene is converted the Story shows this view as shot 1.
    this._onMoved = (evt) => {
      if (
        evt.type === 'loaded' ||
        /^(position|rotation)$/.test(evt.detail.name)
      ) {
        refreshStory();
      }
    };
    this.el.addEventListener('loaded', this._onMoved);
    this.el.addEventListener('componentchanged', this._onMoved);
    this.update();
  },

  update(oldData) {
    if (this._duplicate) return;
    this.system?.applyInputLock();
    // A fov EDIT applies to the shared editor/viewer camera at once, so the
    // author sees the lens they are setting (and Start's pre-Start snapshot
    // then already carries it, so Stop keeps it rather than reverting). The
    // first update after init passes an empty oldData: scene load and entity
    // creation leave the camera alone, since the load fly-in and the Start
    // glide own those moves. Typed, dragged, reset and undone edits all come
    // through here with the previous value.
    if (oldData?.fov !== undefined && oldData.fov !== this.data.fov) {
      this.system?.applyFov(this.data.fov);
    }
    refreshStory();
  },

  remove() {
    if (this._duplicate) return;
    this.el.removeEventListener('loaded', this._onMoved);
    this.el.removeEventListener('componentchanged', this._onMoved);
    refreshStory({ without: this.el });
    this.system?.applyInputLock();
  }
});

AFRAME.registerSystem('viewer-start', {
  init() {
    this._restoreState = null;
    this._onPlayStart = this._onPlayStart.bind(this);
    this._onPlayStop = this._onPlayStop.bind(this);
    this._onPlayReset = this._onPlayReset.bind(this);
    // Auto-start arms per scene load and fires once the scene is presented
    // (control mode viewer, editor closed). Both orders happen: ?viewer=
    // sets viewer mode before the scene loads; a non-owner is switched to
    // the viewer after auth resolves, i.e. after newScene.
    this._autoStartPending = false;
    this.sceneEl.addEventListener('newScene', (evt) => {
      this._autoStartPending = true;
      this._openedAtLink = !!evt.detail?.urlCameraState;
      setTimeout(() => this._tryAutoStart(), 0);
    });
    this.sceneEl.addEventListener('mode-changed', (evt) => {
      if (evt.detail.to === 'viewer') setTimeout(() => this._tryAutoStart(), 0);
    });
    this.sceneEl.addEventListener('play-mode-start', this._onPlayStart);
    this.sceneEl.addEventListener('play-mode-stop', this._onPlayStop);
    this.sceneEl.addEventListener('play-mode-reset', this._onPlayReset);
    // The fixed-camera lock is a Play feature: re-evaluated on every play
    // boundary and on mode changes (an editor reopen mid-play unlocks), and
    // when the shots hand over to Drive or Fly (the action is no longer shots).
    const relock = () => this.applyInputLock();
    this.sceneEl.addEventListener('play-mode-start', relock);
    this.sceneEl.addEventListener('play-mode-handover', relock);
    this.sceneEl.addEventListener('play-mode-stop', relock);
    this.sceneEl.addEventListener('mode-changed', relock);

    // Deliberately NOT a playable capability: set-thumbnail creates a
    // Starting View implicitly, so counting it would give every scene with
    // a thumbnail a Start button that does nothing visible. Hotspots,
    // traffic and vehicles surface Start; when they do, Start still glides
    // here.
  },

  // The scene's Viewer Start (one per scene by design; first in DOM order
  // if a hand-edited scene carries more). Deleting it is the off switch.
  getActive() {
    return this.sceneEl.querySelector('[viewer-start]');
  },

  // The scene's { autoStart, freeLook }: the story's once the scene is
  // converted, else the Starting View's. Null with neither.
  getSettings() {
    const { story, storyConverted } = useStore.getState();
    if (storyConverted) return story;
    return this.getActive()?.components?.['viewer-start']?.data || null;
  },

  // Fixed camera: lock the shared controls' user input while a play
  // session is active in control mode `viewer` and either the scene is going
  // through its shots or, in an older scene, says freeLook: false. Idle viewer mode and the editor are always unlocked.
  // Idempotent; also re-run on any viewer-start update/removal.
  applyInputLock() {
    const controls = window.AFRAME?.INSPECTOR?.controls;
    if (!controls) return;
    const playMode = this.sceneEl.systems['play-mode'];
    const fixed =
      !!playMode?.isPlaying &&
      this.sceneEl.systems['mode-manager']?.getMode() === 'viewer' &&
      (playMode.action === 'shots' || this.getSettings()?.freeLook === false);
    // Nor while it flies to the car or helicopter (vehicle-approach.js).
    const { approaching } = this.sceneEl.systems['mode-manager'] || {};
    controls.inputLocked = fixed || !!approaching;
  },

  // Run `cb` once the Starting View entity (if any) has loaded, so its
  // transform is real. On scene load the newScene event fires right after
  // the entities are appended, before A-Frame has applied their
  // position/rotation; reading the pose then yields the origin (the
  // "camera at 0 0 0 facing -Z" bug). Synchronous when there is nothing
  // to wait for.
  whenReady(cb) {
    const el = this.getActive();
    if (el && !el.hasLoaded && !useStore.getState().storyConverted) {
      el.addEventListener('loaded', () => cb(), { once: true });
      return;
    }
    cb();
  },

  // The scene's start pose: shot 1, or in an unconverted scene the Starting
  // View entity's (docs/shots.md), or null. One accessor for the load fly-in,
  // Start and Reset. (Legacy default-snapshot poses are migrated into an
  // entity at load.)
  getStartCameraState() {
    const { story, storyConverted } = useStore.getState();
    if (storyConverted) return openingCameraState(story);
    const el = this.getActive();
    return el ? viewerStartCameraState(el) : null;
  },

  // Set the shared editor/viewer camera's lens right away (no glide): the
  // same two writes focusCameraState's commitPose makes. Called for a fov
  // edit on the Starting View; a bad value is ignored rather than clamped.
  applyFov(fov) {
    const camera = window.AFRAME?.INSPECTOR?.camera;
    if (!camera || !Number.isFinite(fov) || fov <= 0) return false;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    return true;
  },

  // Glide the shared camera to the start pose. Public so the sidebar's
  // Preview button and Play share one path.
  goToStart(el = null) {
    const controls = window.AFRAME?.INSPECTOR?.controls;
    if (!controls?.focusCameraState) return false;
    const state = el ? viewerStartCameraState(el) : this.getStartCameraState();
    if (!state) return false;
    controls.focusCameraState(state);
    return true;
  },

  // What the current session does, or the next one would, with the camera
  // (mode-manager.getStartAction).
  _startAction() {
    const playMode = this.sceneEl.systems['play-mode'];
    return playMode?.isPlaying
      ? playMode.action
      : this.sceneEl.systems['mode-manager']?.getStartAction();
  },

  // Drive/fly borrow the rig camera for the whole session; the start
  // vantage only applies to sessions that keep the shared viewer camera.
  _sessionKeepsViewerCamera() {
    return !['drive', 'fly'].includes(this._startAction());
  },

  _streetsReady() {
    const streets = [...this.sceneEl.querySelectorAll('[managed-street]')];
    // A street still to be bent along its path re-creates its clones then.
    if (
      streets.some(
        (el) => el.components?.['managed-street']?.isCurveSettled?.() === false
      )
    ) {
      return false;
    }
    return [
      ...this.sceneEl.querySelectorAll(
        '[managed-street], [managed-street] [street-segment]'
      )
    ].every((el) => el.hasLoaded);
  },

  // A scene with shots is live from the start, on shot 1, with Next ready. Not
  // from a ?camera= link: that is for one view, and Start leads to shot 1.
  // An older setting starts other scenes.
  _tryAutoStart() {
    if (!this._autoStartPending) return;
    const starts =
      this._startAction() === 'shots'
        ? !this._openedAtLink
        : this.getSettings()?.autoStart;
    if (!starts) return;
    const playMode = this.sceneEl.systems['play-mode'];
    if (!playMode || playMode.isPlaying) return;
    if (this.sceneEl.systems['mode-manager']?.getMode() !== 'viewer') return;
    if (useStore.getState().isInspectorEnabled) return;
    if (!this._sessionKeepsViewerCamera()) return; // never into a vehicle
    // Traffic is made from the streets' vehicles and pedestrians, so they
    // have to be there.
    if (!this._streetsReady()) {
      setTimeout(() => this._tryAutoStart(), STREETS_POLL_MS);
      return;
    }
    // The scene-load fly-in is already heading to the opening view, or to a
    // ?camera= link's view, and should finish on its own.
    playMode.start({ origin: 'viewer', keepCamera: true });
  },

  _onPlayStart() {
    this._restoreState = null;
    // Any Start (manual or auto) consumes the arm for this scene load.
    this._autoStartPending = false;
    if (this.sceneEl.systems['play-mode'].keepCamera) return;
    if (!this._sessionKeepsViewerCamera()) return;
    // Playing the shots moves the camera itself (shot-player), from its first
    // tick; only the way back is kept here.
    const playsShots = this._startAction() === 'shots';
    if (!playsShots && !this.getStartCameraState()) return;
    const origin = useStore.getState().playEntryOrigin;
    if (origin === 'editor') this._restoreState = editorCameraState();
    if (!playsShots) this.goToStart();
  },

  // Reset = a fresh run from the start pose (the same "put actors back at
  // spawn" contract vehicles honor). The hotspot system clears its own
  // focus/overview state on the same event; this only moves the camera.
  _onPlayReset() {
    if (!this._sessionKeepsViewerCamera()) return;
    if (this._startAction() === 'shots') return;
    this.goToStart();
  },

  _onPlayStop() {
    const state = this._restoreState;
    this._restoreState = null;
    if (!state) return;
    const controls = window.AFRAME?.INSPECTOR?.controls;
    controls?.focusCameraState?.(state);
  }
});
