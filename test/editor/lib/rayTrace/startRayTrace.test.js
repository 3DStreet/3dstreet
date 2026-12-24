import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { job } = vi.hoisted(() => ({ job: {} }));
vi.mock('../../../../src/editor/lib/rayTrace/rayTraceRender.js', () => ({
  renderRayTraced: () => job
}));

import { startRayTrace } from '../../../../src/editor/lib/rayTrace/index.js';

describe('startRayTrace and the viewport', () => {
  let viewport;
  let endJob;
  beforeEach(() => {
    viewport = { suspend: vi.fn(), resume: vi.fn() };
    job.promise = new Promise((resolve) => (endJob = resolve));
    job.cancel = vi.fn();
    job.finish = vi.fn();
    vi.stubGlobal('AFRAME', {
      scenes: [{ canvas: {}, systems: { 'render-on-demand': viewport } }]
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('stops the viewport until the job ends', async () => {
    const render = await startRayTrace();
    expect(viewport.suspend).toHaveBeenCalledTimes(1);
    expect(viewport.resume).not.toHaveBeenCalled();
    endJob({});
    await render.promise;
    expect(viewport.resume).toHaveBeenCalledTimes(1);
  });

  it('draws again as soon as the job is cancelled, and only once', async () => {
    const render = await startRayTrace();
    render.cancel();
    expect(job.cancel).toHaveBeenCalledTimes(1);
    expect(viewport.resume).toHaveBeenCalledTimes(1);
    endJob(null);
    await render.promise;
    expect(viewport.resume).toHaveBeenCalledTimes(1);
  });
});
