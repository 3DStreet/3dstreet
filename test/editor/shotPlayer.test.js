import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// #2230: the shot-player system over a hand-driven simulation clock, with
// controls whose glide lands when the test says so.
let definition;
vi.stubGlobal('THREE', THREE);
vi.stubGlobal('AFRAME', { registerSystem: (_, def) => (definition = def) });
const { HOLD_MS, ARRIVE_WITHIN_MS } =
  await import('@/aframe-components/play/shot-player.js');
const { default: useStore } = await import('@/store');
const { addShot } = await import('@/tested/shot-model.js');

let player;
let playMode;
let camera;
let timer;
let target;

const tour = () => useStore.getState().shotTour;
const land = () => camera.position.copy(target.position);
const after = (ms) => {
  timer.simulationTime += ms;
  player.tick();
};

beforeEach(() => {
  camera = new THREE.PerspectiveCamera(50);
  camera.position.set(-5, 2, 0);
  const focusCameraState = vi.fn((state) => (target = state));
  vi.stubGlobal('AFRAME', {
    INSPECTOR: { camera, controls: { focusCameraState } }
  });
  let shots = [];
  for (const [i, name] of ['A', 'B'].entries()) {
    shots = addShot(shots, {
      id: name,
      name,
      cameraState: {
        position: { x: i * 10, y: 2, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        zoom: 50
      }
    });
  }
  const { story } = useStore.getState();
  useStore.setState({ story: { ...story, shots }, shotTour: null });
  timer = { simulationTime: 0 };
  playMode = { action: 'shots', isPaused: false };
  const sceneEl = document.createElement('div');
  sceneEl.hasLoaded = true;
  sceneEl.components = { 'scene-timer': timer };
  sceneEl.systems = { 'play-mode': playMode };
  player = Object.assign(Object.create(definition), { sceneEl });
  player.init();
  sceneEl.dispatchEvent(new Event('play-mode-start'));
});

afterEach(() => useStore.setState({ shotTour: null }));

describe('shot-player', () => {
  it('holds each shot in order, then leaves the camera to the visitor', () => {
    player.tick();
    expect(tour()).toMatchObject({ status: 'playing', index: 0, name: 'A' });
    land();
    after(1000);
    after(HOLD_MS - 1);
    expect(tour().index).toBe(0);
    after(1);
    expect(tour()).toMatchObject({ status: 'playing', index: 1, count: 2 });
    land();
    after(1000);
    after(HOLD_MS);
    expect(tour().status).toBe('ended');
    camera.position.x = 99;
    after(HOLD_MS);
    expect(tour().status).toBe('ended');
    player.sceneEl.dispatchEvent(new Event('play-mode-reset'));
    after(16);
    expect(tour()).toMatchObject({ status: 'playing', index: 0 });
  });

  it('stops when something else moves the camera, and resumes on that shot', () => {
    player.tick();
    land();
    after(1000);
    camera.position.x += 1;
    after(16);
    expect(tour().status).toBe('stopped');
    after(HOLD_MS * 2);
    expect(tour()).toMatchObject({ status: 'stopped', index: 0 });
    player.goTo(0);
    land();
    after(1000);
    after(HOLD_MS);
    expect(tour().index).toBe(1);
    // Interrupted on the way there.
    after(ARRIVE_WITHIN_MS + 1);
    expect(tour().status).toBe('stopped');
  });

  it('waits while the simulation is paused', () => {
    player.tick();
    land();
    after(1000);
    playMode.isPaused = true;
    after(HOLD_MS * 2);
    expect(tour().index).toBe(0);
  });

  it('shows Start for two shots, not for one', () => {
    const checks = {};
    player.sceneEl.systems['mode-manager'] = {
      registerPlayableCheck: (name, check) => (checks[name] = check)
    };
    player.init();
    expect(checks.shots()).toBe(true);
    const { story } = useStore.getState();
    useStore.setState({ story: { ...story, shots: story.shots.slice(1) } });
    expect(checks.shots()).toBe(false);
  });

  it('can begin at a later shot; Reset goes back to the first', () => {
    playMode.shotIndex = 1;
    player.sceneEl.dispatchEvent(new Event('play-mode-start'));
    player.tick();
    expect(tour()).toMatchObject({ index: 1, name: 'B' });
    player.sceneEl.dispatchEvent(new Event('play-mode-reset'));
    player.tick();
    expect(tour().index).toBe(0);
  });

  it('does nothing in a session with another start action', () => {
    player.sceneEl.dispatchEvent(new Event('play-mode-stop'));
    playMode.action = 'drive';
    player.sceneEl.dispatchEvent(new Event('play-mode-start'));
    after(16);
    expect(tour()).toBe(null);
  });
});
