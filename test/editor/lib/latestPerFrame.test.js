import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { latestPerFrame } from '@/editor/lib/latestPerFrame.js';

let frames;
const nextFrame = () => frames.splice(0).forEach((callback) => callback());

beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (callback) => frames.push(callback));
});
afterEach(() => vi.unstubAllGlobals());

it('runs once per frame however many calls arrive, on the newest', () => {
  const fn = vi.fn();
  const call = latestPerFrame(fn);
  for (let i = 0; i < 20; i++) call(i);
  expect(fn.mock.calls).toEqual([[0]]);
  nextFrame();
  expect(fn.mock.calls).toEqual([[0], [19]]);
  nextFrame();
  nextFrame();
  expect(fn).toHaveBeenCalledTimes(2);
  call('later');
  expect(fn).toHaveBeenLastCalledWith('later');
});
