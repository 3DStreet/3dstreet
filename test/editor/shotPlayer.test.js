import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// #2230: the shot-player system with controls that only record where they
// were sent.
let definition;
vi.stubGlobal('THREE', THREE);
vi.stubGlobal('AFRAME', { registerSystem: (_, def) => (definition = def) });
await import('@/aframe-components/play/shot-player.js');
const { default: useStore } = await import('@/store');
const { addShot } = await import('@/tested/shot-model.js');

let player;
let playMode;
let camera;
let target;
let ending;
let checks;
let lock;

const tour = () => useStore.getState().shotTour;
const at = () => target?.position.x;
const emit = (name) => player.sceneEl.dispatchEvent(new Event(name));

beforeEach(() => {
  camera = new THREE.PerspectiveCamera(50);
  camera.position.set(-5, 2, 0);
  const focusCameraState = vi.fn((state) => (target = state));
  vi.stubGlobal('AFRAME', {
    INSPECTOR: { camera, controls: { focusCameraState } }
  });
  let shots = [];
  for (const [i, name] of ['A', 'B', 'C'].entries()) {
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
  ending = 'explore';
  target = null;
  lock = { applyInputLock: vi.fn() };
  playMode = { action: 'shots', handOver: vi.fn() };
  const sceneEl = document.createElement('div');
  sceneEl.hasLoaded = true;
  checks = {};
  sceneEl.systems = {
    'play-mode': playMode,
    'viewer-start': lock,
    'mode-manager': {
      getEnding: () => ending,
      registerPlayableCheck: (name, check) => (checks[name] = check)
    }
  };
  player = Object.assign(Object.create(definition), { sceneEl });
  player.init();
  sceneEl.dispatchEvent(new Event('play-mode-start'));
});

afterEach(() => useStore.setState({ shotTour: null }));

describe('shot-player', () => {
  it('waits on each shot for Next, and Reset goes back to the first', () => {
    // Not before the first tick: others still read the camera on start.
    expect(at()).toBe(undefined);
    player.tick();
    expect(at()).toBe(0);
    expect(tour()).toMatchObject({ index: 0, name: 'A', count: 3 });
    player.next();
    expect(at()).toBe(10);
    player.next();
    player.previous();
    expect(tour().index).toBe(1);
    player.next();
    expect(tour()).toMatchObject({ index: 2, ending: 'explore' });
    emit('play-mode-reset');
    player.tick();
    expect(at()).toBe(0);
  });

  it('frees the camera on the last shot, to explore only', () => {
    expect(player.isCameraFree()).toBe(false);
    player.next();
    expect(player.isCameraFree()).toBe(false);
    lock.applyInputLock.mockImplementation(() => {
      expect(player.isCameraFree()).toBe(true);
    });
    lock.applyInputLock.mockClear();
    player.next();
    expect(lock.applyInputLock).toHaveBeenCalled();
    lock.applyInputLock.mockReset();
    ending = 'drive';
    expect(player.isCameraFree()).toBe(false);
    ending = 'explore';
    player.goTo(0);
    expect(player.isCameraFree()).toBe(false);
  });

  it('leaves the fly-in of a scene that starts by itself alone', () => {
    playMode.keepCamera = true;
    emit('play-mode-start');
    player.tick();
    expect(tour().index).toBe(0);
    expect(target).toBe(null);
  });

  it('asks for the ending after the last shot, and is done once it begins', () => {
    ending = 'drive';
    playMode.shotIndex = 2;
    emit('play-mode-start');
    player.tick();
    expect(tour()).toMatchObject({ index: 2, name: 'C', ending: 'drive' });
    expect(playMode.handOver).not.toHaveBeenCalled();
    player.next();
    expect(playMode.handOver).toHaveBeenCalledTimes(1);
    emit('play-mode-handover');
    expect(tour()).toBe(null);
    playMode.action = 'drive';
    emit('play-mode-reset');
    player.tick();
    expect(tour()).toBe(null);
  });

  it('shows Start for two shots, not for one', () => {
    const { story } = useStore.getState();
    useStore.setState({ story: { ...story, shots: story.shots.slice(0, 2) } });
    expect(checks.shots()).toBe(true);
    useStore.setState({ story: { ...story, shots: story.shots.slice(0, 1) } });
    expect(checks.shots()).toBe(false);
  });

  it('does nothing in a session with another action', () => {
    emit('play-mode-stop');
    playMode.action = 'drive';
    emit('play-mode-start');
    player.tick();
    player.next();
    expect(tour()).toBe(null);
  });
});
