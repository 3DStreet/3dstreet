import { beforeEach, describe, expect, it, vi } from 'vitest';

// #2230: the play-mode system's handover from the shots to a car. Race times
// count from it, while the simulation clock, which traffic follows, runs on.
let definition;
vi.stubGlobal('AFRAME', { registerSystem: (_, def) => (definition = def) });
await import('@/aframe-components/play/play-mode.js');
const { default: useStore } = await import('@/store');

let playMode;
let timer;
let ending;
let events;
const physics = { deactivate: vi.fn() };
const emit = (name, detail) =>
  playMode.sceneEl.dispatchEvent(new CustomEvent(name, { detail }));

beforeEach(() => {
  ending = 'drive';
  events = [];
  timer = {
    simulationTime: 0,
    resetSimulation() {
      this.simulationTime = 0;
    }
  };
  const sceneEl = document.createElement('div');
  sceneEl.emit = (name) => events.push(name);
  sceneEl.components = { 'scene-timer': timer };
  sceneEl.systems = {
    'mode-manager': { getStartAction: () => 'shots', getEnding: () => ending },
    'play-mode-physics': physics
  };
  playMode = Object.assign(Object.create(definition), { sceneEl });
  playMode.init();
  playMode.start();
});

describe('play-mode.handOver', () => {
  it('times the race from the handover, without touching the clock', () => {
    timer.simulationTime = 60000;
    playMode.pause();
    playMode.handOver();
    expect(playMode).toMatchObject({ action: 'drive', isPaused: false });
    expect(events).toContain('play-mode-handover');
    expect(timer.simulationTime).toBe(60000);
    expect(playMode.runTime()).toBe(0);
    timer.simulationTime = 65000;
    emit('play-mode-collision', { simulationTime: 63000 });
    expect(useStore.getState().playOutcomeTimeMs).toBe(3000);
    emit('race-finish', { simulationTime: 65000 });
    expect(useStore.getState().playFinish).toMatchObject({
      simMs: 5000,
      finalMs: 6000
    });
  });

  it('holds race time at 0 until the camera has reached the vehicle', () => {
    timer.simulationTime = 60000;
    playMode.handOver();
    playMode.holdRun();
    timer.simulationTime = 64000;
    expect(playMode.runTime()).toBe(0);
    playMode.beginRun();
    timer.simulationTime = 65000;
    expect(playMode.runTime()).toBe(1000);
  });

  it('Reset restarts the race, not the shots', () => {
    timer.simulationTime = 60000;
    playMode.handOver();
    playMode.reset();
    expect(playMode.action).toBe('drive');
    timer.simulationTime = 2000;
    expect(playMode.runTime()).toBe(2000);
  });

  it('is nothing without a vehicle, or a second time', () => {
    ending = 'explore';
    playMode.handOver();
    expect(playMode.action).toBe('shots');
    ending = 'drive';
    playMode.handOver();
    playMode.handOver();
    expect(events.filter((e) => e === 'play-mode-handover')).toHaveLength(1);
  });

  it('Stop during the shots shuts down the physics traffic started', () => {
    physics.deactivate.mockClear();
    playMode.stop();
    expect(physics.deactivate).toHaveBeenCalled();
  });
});
