import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getStyleSentence } from '@shared/constants/renderStyles.js';

// #2231: agent render requests end to end in the editor, against a mocked
// provider that behaves like the image callables: a request_id is the job id,
// a retry of it returns that job, and only a new job charges tokens.

const server = {
  jobs: new Map(),
  charges: 0,
  balance: 10,
  // Queue of failures for the next submit calls: a transport error thrown
  // AFTER the job was made (the callable's answer was lost) or BEFORE.
  failNext: [],
  outcome: 'succeeded',
  statusReads: 0
};

vi.mock('firebase/functions', () => ({
  getFunctions: vi.fn(),
  httpsCallable: vi.fn((_functions, name) => async (data) => {
    if (name === 'generateReplicateImage' || name === 'generateFalImage') {
      const failure = server.failNext.shift();
      if (failure === 'before') {
        throw Object.assign(new Error('unavailable'), {
          code: 'functions/unavailable'
        });
      }
      let job = server.jobs.get(data.request_id);
      if (!job && failure === 'charge') {
        // The job is made, then the charge is refused: failed, uncharged.
        server.jobs.set(data.request_id, {
          jobId: data.request_id,
          data,
          status: 'failed'
        });
        throw Object.assign(new Error('Not enough generation tokens.'), {
          code: 'functions/resource-exhausted'
        });
      }
      const duplicate = !!job;
      if (!job) {
        server.charges += 1;
        server.balance -= data.resolution === '4K' ? 5 : 3;
        job = { jobId: data.request_id, data, status: 'running' };
        server.jobs.set(data.request_id, job);
      }
      if (failure === 'after') {
        throw Object.assign(new Error('deadline'), {
          code: 'functions/deadline-exceeded'
        });
      }
      return {
        data: {
          success: true,
          jobId: job.jobId,
          status: job.status,
          ...(duplicate
            ? { duplicate: true }
            : { remainingTokens: server.balance })
        }
      };
    }
    if (name === 'getGenerationJobStatus') {
      const job = server.jobs.get(data.jobId);
      server.statusReads += 1;
      return {
        data:
          job?.status === 'succeeded'
            ? {
                status: 'succeeded',
                image_url: `https://example.test/${data.jobId}.jpg`,
                assetId: `asset-${data.jobId}`
              }
            : { status: job?.status || 'queued' }
      };
    }
    throw new Error(`unexpected callable ${name}`);
  })
}));

vi.mock('@shared/utils/generationJobs', () => ({
  forceJobNotifyEmail: vi.fn(async () => true),
  pollGenerationJob: vi.fn((jobId) => ({
    cancel: vi.fn(),
    promise: (async () => {
      await Promise.resolve();
      if (server.outcome === 'slow') {
        // The tab's poll gives up; the job keeps running server-side.
        throw Object.assign(new Error('taking longer'), { timedOut: true });
      }
      if (
        server.outcome === 'failed' ||
        server.jobs.get(jobId).data.prompt === 'FAIL'
      ) {
        // The server refunds a provider failure.
        server.balance += 3;
        throw Object.assign(new Error('provider error'), {
          jobStatus: 'failed'
        });
      }
      const job = server.jobs.get(jobId);
      if (job.status === 'failed') {
        throw Object.assign(new Error('job failed'), { jobStatus: 'failed' });
      }
      job.status = 'succeeded';
      job.assetId = `asset-${jobId}`;
      return {
        status: 'succeeded',
        image_url: `https://example.test/${jobId}.jpg`,
        assetId: job.assetId
      };
    })()
  }))
}));

vi.mock('@shared/utils/tokens', () => ({
  getTokenProfile: vi.fn(async () => ({ genToken: server.balance })),
  canUseImageFeature: vi.fn(async () => true),
  isTokenExhaustedError: vi.fn(
    (error) => error?.code === 'functions/resource-exhausted'
  )
}));

const restoreView = vi.fn();
const gallery = [];
vi.mock('@/editor/api/snapshot', () => ({
  captureScreenshotAsJpeg: vi.fn(async () => ({
    dataUrl: 'data:image/jpeg;base64,VIEW',
    pngSrc: 'data:image/png;base64,VIEW',
    width: 2400,
    height: 1350
  })),
  saveScreenshotToGallery: vi.fn(async (dataUrl, metadata) => {
    gallery.push({ dataUrl, metadata });
    return { assetId: `capture-${gallery.length}`, orgId: null };
  })
}));

vi.mock('@/editor/lib/cameraUtils', () => ({
  getCurrentCameraState: vi.fn(() => ({
    position: { x: 1, y: 1.2, z: 8 },
    rotation: { x: 0, y: 0, z: 0 },
    zoom: 50
  }))
}));

vi.mock('@/editor/lib/shots/shotActions.js', () => ({
  activateShot: vi.fn(async () => true),
  getShot: vi.fn((id) =>
    /^shot-\d$/.test(id)
      ? { id, name: id === 'shot-1' ? 'Driver eye' : `View ${id}` }
      : null
  ),
  holdView: vi.fn(() => restoreView),
  isViewOnShot: vi.fn(() => true),
  shotIdOfCurrentView: vi.fn(() => null)
}));

vi.mock(
  '@/editor/lib/aiRender/submitImageRender.js',
  async (importOriginal) => ({
    ...(await importOriginal()),
    // jsdom has no 2D canvas: the bytes pass through unchanged.
    prepareRenderInput: vi.fn(async (dataUrl) => dataUrl)
  })
);

const { activateShot, isViewOnShot } =
  await import('@/editor/lib/shots/shotActions.js');
const { default: useStore } = await import('@/store');
const requests = await import('@/editor/lib/aiRender/renderRequests.js');
const { submitImageRender, prepareRenderInput } =
  await import('@/editor/lib/aiRender/submitImageRender.js');
const { mcpRenderTools } = await import('@/editor/lib/mcp/renderTools.js');
const { getWebMCPAnnotations, callToolAsMCPContent } =
  await import('@/editor/lib/mcp/dispatch.js');

const user = { uid: 'u1', isPro: true, orgs: [] };
const tool = (name, args = {}) =>
  mcpRenderTools.find((t) => t.name === name).handler(args, user);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const state = (id) => requests.useRenderRequests.getState().requests[id];

async function untilState(id, wanted) {
  for (let i = 0; i < 50 && state(id).state !== wanted; i++) await settle();
  expect(state(id).state).toBe(wanted);
}

class LoadingImage {
  set src(value) {
    this._src = value;
    this.naturalWidth = 2400;
    this.naturalHeight = 1350;
    setTimeout(() => this.onload?.(), 0);
  }
  get src() {
    return this._src;
  }
}

beforeEach(() => {
  server.jobs.clear();
  server.charges = 0;
  server.balance = 10;
  server.failNext = [];
  server.outcome = 'succeeded';
  server.statusReads = 0;
  gallery.length = 0;
  restoreView.mockClear();
  requests.resetRenderRequests();
  useStore.setState({ modal: null, sceneTitle: 'Los Ranchos' });
  globalThis.Image = LoadingImage;
  // jsdom has no 2D canvas: record the size an agent image is encoded at.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn()
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(
    function (type) {
      return `data:${type};base64,${this.width}x${this.height}`;
    }
  );
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => ({
    ok: true,
    blob: async () => new Blob(['jpeg'], { type: 'image/jpeg' })
  }));
  globalThis.STREET = {
    utils: { getCurrentSceneId: () => 'scene-1' },
    notify: { successMessage: vi.fn(), errorMessage: vi.fn() }
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  delete globalThis.STREET;
});

describe('agent render requests (#2231)', () => {
  it('lists the shared registry models with tiers, costs and the default', async () => {
    const list = await tool('listRenderModels');
    const pro = list.models.find((m) => m.modelId === 'nano-banana-pro');
    expect(list.defaultModelId).toBe('nano-banana-pro');
    expect(pro.isDefault).toBe(true);
    expect(pro.outputTiers).toEqual([
      { resolution: '2K', tokenCost: 3, default: true },
      { resolution: '4K', tokenCost: 5, default: false }
    ]);
    expect(list.account.signedIn).toBe(true);
  });

  it('offers and accepts only the models the team allows (#2370)', async () => {
    const member = (allowedAiModels) => ({
      ...user,
      orgs: [{ orgId: 'o1', role: 'member', status: 'active', allowedAiModels }]
    });
    const call = (name, args, as) =>
      mcpRenderTools.find((t) => t.name === name).handler(args, as);
    const some = member(['seedream-5-pro', 'nano-banana-2']);

    const list = await call('listRenderModels', {}, some);
    expect(list.models.length).toBeGreaterThan(0);
    expect(list.models.map((m) => m.modelId)).not.toContain('nano-banana-pro');
    expect(list.models.map((m) => m.modelId)).toContain(list.defaultModelId);
    await expect(
      call(
        'requestRender',
        {
          source: { type: 'viewport' },
          model: 'nano-banana-pro',
          prompt: 'Photoreal.'
        },
        some
      )
    ).rejects.toThrow(/not available/);
    expect(useStore.getState().modal).toBe(null);

    const none = await call('listRenderModels', {}, member([]));
    expect(none.models).toEqual([]);
    expect(none.defaultModelId).toBe(null);
    expect(none.turnedOff).toBeTruthy();
  });

  it('previews the exact image and cost, and a cancel spends nothing', async () => {
    const result = await tool('requestRender', {
      source: { type: 'viewport' },
      model: 'nano-banana-pro',
      prompt: 'Photoreal; add nothing that is not in the scene.'
    });
    const { requestId } = result.metadata;
    expect(result.imageData).toBe('data:image/png;base64,VIEW');
    expect(result.metadata).toMatchObject({
      state: 'awaiting-approval',
      tokenCost: 3,
      resolution: '2K',
      tokensSpent: 0
    });
    expect(useStore.getState().modal).toBe(requests.RENDER_MODAL);

    const cancelled = await tool('cancelRenderRequest', { requestId });
    expect(cancelled.state).toBe('cancelled');
    expect(cancelled.tokensSpent).toBe(0);
    expect(server.charges).toBe(0);
    expect(gallery).toHaveLength(0);
    await expect(
      requests.approveRenderRequest(
        requestId,
        state(requestId).fingerprint,
        user
      )
    ).resolves.toMatchObject({ state: 'cancelled' });
    expect(server.charges).toBe(0);
  });

  it('never substitutes a model or tier it was not asked for', async () => {
    await expect(
      tool('requestRender', { model: 'midjourney' })
    ).rejects.toThrow(/not available.*No other model/);
    await expect(
      tool('requestRender', { model: 'nano-banana-2', resolution: '4K' })
    ).rejects.toThrow(/renders at 2K, not 4K/);
    expect(server.charges).toBe(0);
  });

  it('binds approval to what was shown and reconfirms changes', async () => {
    const { metadata } = await tool('requestRender', {
      model: 'nano-banana-pro'
    });
    const shown = state(metadata.requestId).fingerprint;
    const updated = await tool('updateRenderRequest', {
      requestId: metadata.requestId,
      resolution: '4K'
    });
    expect(updated.metadata).toMatchObject({
      tokenCost: 5,
      changedSinceShown: ['resolution']
    });
    await expect(
      requests.approveRenderRequest(metadata.requestId, shown, user)
    ).rejects.toThrow(/changed/);
    expect(server.charges).toBe(0);
  });

  it('an agent update racing the approval never changes what is sent', async () => {
    const { metadata } = await tool('requestRender', {
      model: 'nano-banana-pro'
    });
    const id = metadata.requestId;
    const shown = state(id).fingerprint;
    // The model change re-encodes the input; hold it until after approval.
    let release;
    vi.mocked(prepareRenderInput).mockImplementationOnce(
      (dataUrl) => new Promise((resolve) => (release = () => resolve(dataUrl)))
    );
    const updating = requests.updateRenderRequest(id, {
      model: 'nano-banana-2'
    });
    await settle();
    await requests.approveRenderRequest(id, shown, user);
    release();
    await expect(updating).rejects.toThrow(/changed while this update/);
    await untilState(id, 'succeeded');
    expect(server.jobs.get(`${id}_1`).data.model_id).toBe('nano-banana-pro');
    expect(server.charges).toBe(1);
  });

  it('a refused charge is retried as a new attempt once tokens are there', async () => {
    server.failNext = ['charge'];
    const { metadata } = await tool('requestRender', {
      model: 'nano-banana-pro'
    });
    const id = metadata.requestId;
    await requests.approveRenderRequest(id, state(id).fingerprint, user);
    await untilState(id, 'failed');
    expect(state(id).error.code).toBe('insufficient-tokens');
    expect(server.charges).toBe(0);

    const retried = await tool('retryRender', { requestId: id });
    expect(retried).toMatchObject({ state: 'awaiting-approval', attempt: 2 });
    await requests.approveRenderRequest(id, state(id).fingerprint, user);
    await untilState(id, 'succeeded');
    expect(server.jobs.get(`${id}_2`).status).toBe('succeeded');
    expect(server.charges).toBe(1);
  });

  it('succeeds once, with one render in the gallery carrying its framing', async () => {
    const { metadata } = await tool('requestRender', {
      source: { type: 'shot', shotId: 'shot-1' },
      model: 'nano-banana-pro',
      resolution: '4K'
    });
    const id = metadata.requestId;
    const fingerprint = state(id).fingerprint;
    // A double click approves once.
    await Promise.all([
      requests.approveRenderRequest(id, fingerprint, user),
      requests.approveRenderRequest(id, fingerprint, user)
    ]);
    await untilState(id, 'succeeded');
    expect(server.charges).toBe(1);
    expect(server.balance).toBe(5);
    const job = server.jobs.get(`${id}_1`);
    expect(job.data).toMatchObject({
      model_id: 'nano-banana-pro',
      resolution: '4K',
      input_image: 'data:image/png;base64,VIEW'
    });
    expect(job.data.gallery_metadata).toMatchObject({
      source: 'ai-render',
      modelKey: 'nano-banana-pro',
      shotId: 'shot-1',
      sourceType: 'shot',
      sourceCaptureId: 'capture-1',
      renderRequestId: id,
      cameraState: { position: { x: 1, y: 1.2, z: 8 } }
    });
    // The source capture is saved with the pose it was taken from.
    expect(gallery).toHaveLength(1);
    expect(gallery[0].metadata).toMatchObject({ shotId: 'shot-1' });
    const status = await tool('getRenderStatus', { requestId: id });
    expect(status.images.map((image) => image.label)).toEqual([
      'source (what the model got)',
      'render'
    ]);
    expect(status.metadata).toMatchObject({
      state: 'succeeded',
      assetId: `asset-${id}_1`,
      jobId: `${id}_1`,
      tokensSpent: 5
    });
  });

  it('retries a lost submit answer with the same id: no duplicate debit', async () => {
    // The first answer is lost after the server made (and charged) the job.
    server.failNext = ['after'];
    const { metadata } = await tool('requestRender', {
      model: 'nano-banana-pro'
    });
    const id = metadata.requestId;
    await requests.approveRenderRequest(id, state(id).fingerprint, user);
    // submitImageRender resends after its first back-off (1.5 s).
    for (let i = 0; i < 400 && state(id).state !== 'succeeded'; i++) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(state(id).state).toBe('succeeded');
    expect(state(id).duplicateSubmit).toBe(true);
    expect(server.charges).toBe(1);
  }, 15000);

  it('a refunded provider failure is retried as a new, approved attempt', async () => {
    server.outcome = 'failed';
    const { metadata } = await tool('requestRender', {
      model: 'nano-banana-pro'
    });
    const id = metadata.requestId;
    await requests.approveRenderRequest(id, state(id).fingerprint, user);
    await untilState(id, 'failed');
    const failed = await tool('getRenderStatus', { requestId: id });
    expect(failed.error.code).toBe('render-failed');
    expect(failed.tokensSpent).toBe(0);
    expect(server.balance).toBe(10);

    server.outcome = 'succeeded';
    const retried = await tool('retryRender', { requestId: id });
    expect(retried).toMatchObject({ state: 'awaiting-approval', attempt: 2 });
    // Nothing is sent until the user approves again.
    expect(server.charges).toBe(1);
    await requests.approveRenderRequest(id, state(id).fingerprint, user);
    await untilState(id, 'succeeded');
    expect(server.jobs.has(`${id}_2`)).toBe(true);
    expect(server.charges).toBe(2);
    expect(server.balance).toBe(7);
  });

  it('getRenderStatus waits for the user decision', async () => {
    const { metadata } = await tool('requestRender', {
      model: 'nano-banana-pro'
    });
    const waiting = tool('getRenderStatus', {
      requestId: metadata.requestId,
      waitMs: 5000
    });
    requests.cancelRenderRequest(metadata.requestId, 'cancelled by the user');
    await expect(waiting).resolves.toMatchObject({ state: 'cancelled' });
  });

  it('is consequential and blocked by the read-only gate', async () => {
    expect(getWebMCPAnnotations('requestRender')).toEqual({
      readOnlyHint: false,
      consequentialHint: true
    });
    expect(getWebMCPAnnotations('getRenderStatus').readOnlyHint).toBe(true);
    await expect(
      callToolAsMCPContent(
        'requestRender',
        { model: 'nano-banana-pro' },
        { currentUser: user, readOnly: true }
      )
    ).rejects.toThrow(/Read-only/);
  });
});

describe('finished and long-running renders', () => {
  it('returns the source and the render as images to compare', async () => {
    const { metadata } = await tool('requestRender', {
      model: 'nano-banana-pro'
    });
    const id = metadata.requestId;
    await requests.approveRenderRequest(id, state(id).fingerprint, user);
    await untilState(id, 'succeeded');
    const content = await callToolAsMCPContent(
      'getRenderStatus',
      { requestId: id },
      { currentUser: user }
    );
    expect(content.map((c) => c.type)).toEqual([
      'text',
      'image',
      'text',
      'image',
      'text'
    ]);
    // Downscaled to the takeSnapshot width (the stub source is 2400 wide).
    expect(content[1]).toMatchObject({
      mimeType: 'image/jpeg',
      data: '1280x720'
    });
    expect(JSON.parse(content[4].text)).toMatchObject({
      state: 'succeeded',
      assetId: `asset-${id}_1`
    });
    // Encoded once: a second call does not download again.
    const downloads = fetch.mock.calls.length;
    await tool('getRenderStatus', { requestId: id });
    expect(fetch.mock.calls.length).toBe(downloads);
    const light = await tool('getRenderStatus', {
      requestId: id,
      includeImages: false
    });
    expect(light.images).toBeUndefined();
  });

  it('keeps a slow render rendering and finds it finished on the server', async () => {
    server.outcome = 'slow';
    const { metadata } = await tool('requestRender', {
      model: 'nano-banana-pro'
    });
    const id = metadata.requestId;
    await requests.approveRenderRequest(id, state(id).fingerprint, user);
    for (let i = 0; i < 50 && !state(id).longRunning; i++) await settle();
    const still = await tool('getRenderStatus', { requestId: id });
    expect(still).toMatchObject({
      state: 'rendering',
      longRunning: true,
      tokensSpent: 3
    });
    expect(still.nextStep).toMatch(/Still rendering server-side/);
    expect(server.statusReads).toBe(1);

    // The job finishes server-side; the next status call notices it.
    server.jobs.get(`${id}_1`).status = 'succeeded';
    const done = await tool('getRenderStatus', {
      requestId: id,
      includeImages: false
    });
    expect(done).toMatchObject({
      state: 'succeeded',
      assetId: `asset-${id}_1`,
      imageUrl: `https://example.test/${id}_1.jpg`
    });
    expect(server.charges).toBe(1);
  });

  it('after a reload, a job id gives the status and the render image', async () => {
    server.jobs.set('render_reloaded_job_1', { status: 'succeeded' });
    const content = await callToolAsMCPContent(
      'getRenderStatus',
      { jobId: 'render_reloaded_job_1' },
      { currentUser: user }
    );
    expect(content.map((c) => c.type)).toEqual(['text', 'image', 'text']);
    expect(JSON.parse(content[2].text)).toMatchObject({
      status: 'succeeded',
      assetId: 'asset-render_reloaded_job_1'
    });
  });
});

describe('submitImageRender', () => {
  it('resends a transient failure only with a request id', async () => {
    const sleep = vi.fn(async () => {});
    server.failNext = ['before'];
    await expect(
      submitImageRender({
        modelId: 'nano-banana-pro',
        prompt: 'p',
        inputImage: 'data:image/jpeg;base64,X',
        galleryMetadata: {},
        sceneId: null,
        libraryOrgId: null,
        sleep
      })
    ).rejects.toMatchObject({ code: 'functions/unavailable' });

    server.failNext = ['after'];
    const data = await submitImageRender({
      modelId: 'nano-banana-pro',
      prompt: 'p',
      inputImage: 'data:image/jpeg;base64,X',
      galleryMetadata: {},
      sceneId: null,
      libraryOrgId: null,
      requestId: 'render_abcdefghijklmnop_1',
      sleep
    });
    expect(data).toMatchObject({
      jobId: 'render_abcdefghijklmnop_1',
      duplicate: true
    });
    expect(server.charges).toBe(1);
  });
});

describe('render batches (#2267)', () => {
  const batch = (prompts, extra = {}) =>
    tool('requestRenderBatch', {
      model: 'nano-banana-pro',
      resolution: '2K',
      renders: prompts.map((prompt, i) => ({
        shotId: `shot-${i + 1}`,
        prompt
      })),
      ...extra
    });
  const shown = (metadata) =>
    metadata.renders.map(({ requestId }) => ({
      requestId,
      fingerprint: state(requestId).fingerprint
    }));
  const status = (batchId, waitMs) =>
    tool('getRenderBatchStatus', { batchId, waitMs });
  async function untilDone(batchId) {
    for (let i = 0; i < 100; i++) {
      const now = await status(batchId);
      if (!['awaiting-approval', 'generating'].includes(now.state)) return now;
      await settle();
    }
    throw new Error('the batch did not finish');
  }

  it('renders six shots after one approval, each under its own shot', async () => {
    server.balance = 30;
    const prompts = ['a', 'b', 'c', 'd', 'e', 'f'];
    const { metadata, images } = await batch(prompts);
    expect(images).toHaveLength(6);
    expect(metadata).toMatchObject({
      state: 'awaiting-approval',
      totalTokenCost: 18,
      tokensSpent: 0
    });
    expect(server.charges).toBe(0);
    // The user's own view is back before the review opens.
    expect(restoreView).toHaveBeenCalledTimes(1);
    expect(useStore.getState().modal).toBe(requests.RENDER_MODAL);

    const items = shown(metadata);
    // A double click approves once.
    await Promise.all([
      requests.approveRenderBatch(metadata.batchId, items, user),
      requests.approveRenderBatch(metadata.batchId, items, user)
    ]);
    expect(useStore.getState().modal).toBeNull();
    const done = await untilDone(metadata.batchId);
    expect(done).toMatchObject({ state: 'succeeded', tokensSpent: 18 });
    expect(server.charges).toBe(6);
    expect(server.balance).toBe(12);
    metadata.renders.forEach(({ requestId }, i) => {
      const { data } = server.jobs.get(`${requestId}_1`);
      expect(data.prompt).toBe(prompts[i]);
      expect(data.gallery_metadata).toMatchObject({
        shotId: `shot-${i + 1}`,
        renderBatchId: metadata.batchId,
        requestedBy: 'agent'
      });
      // One completion email for the whole approval.
      expect(data.notify).toEqual({
        email: true,
        batchId: `${metadata.batchId}_1`,
        batchTotal: 6
      });
    });
    expect(globalThis.STREET.notify.successMessage).toHaveBeenCalledTimes(1);
    const one = await tool('getRenderStatus', {
      requestId: metadata.renders[2].requestId
    });
    expect(one.images).toHaveLength(2);
  });

  it('sends only the selected renders', async () => {
    const { metadata } = await batch(['a', 'b', 'c']);
    const [first, , third] = shown(metadata);
    await requests.approveRenderBatch(metadata.batchId, [first, third], user);
    const done = await untilDone(metadata.batchId);
    expect(done).toMatchObject({
      state: 'succeeded',
      tokensSpent: 6,
      counts: { succeeded: 2, cancelled: 1 }
    });
    expect(server.charges).toBe(2);
  });

  it('checks a free user for the combined cost and sends none if short', async () => {
    server.balance = 5;
    const free = { uid: 'u1', orgs: [] };
    const { metadata } = await batch(['a', 'b']);
    await requests.approveRenderBatch(metadata.batchId, shown(metadata), free);
    expect((await status(metadata.batchId)).renders[0]).toMatchObject({
      state: 'awaiting-approval',
      blocked: 'insufficient-tokens'
    });
    expect(server.charges).toBe(0);
  });

  it('refuses an approval of a batch that changed since it was shown', async () => {
    const { metadata } = await batch(['a', 'b']);
    const items = shown(metadata);
    await tool('updateRenderRequest', {
      requestId: metadata.renders[1].requestId,
      prompt: 'something else'
    });
    await expect(
      requests.approveRenderBatch(metadata.batchId, items, user)
    ).rejects.toThrow(/changed/);
    expect(server.charges).toBe(0);
  });

  it('a failure leaves the others alone, and its retry is approved again', async () => {
    server.balance = 30;
    const { metadata } = await batch(['a', 'FAIL', 'FAIL', 'd']);
    const { batchId } = metadata;
    await requests.approveRenderBatch(batchId, shown(metadata), user);
    expect(await untilDone(batchId)).toMatchObject({
      state: 'partly-failed',
      counts: { succeeded: 2, failed: 2 },
      tokensSpent: 6
    });
    expect(globalThis.STREET.notify.errorMessage).toHaveBeenCalledTimes(1);

    // Both failed ones come back in one review; retrying the second does not
    // cancel the first.
    const retried = await tool('retryRender', { batchId });
    expect(retried.counts).toMatchObject({ 'awaiting-approval': 2 });
    expect(server.charges).toBe(4);
    const waiting = retried.renders.filter(
      (r) => r.state === 'awaiting-approval'
    );
    waiting.forEach((r) => requests.setReviewPrompt([r.requestId], 'better'));
    await requests.approveRenderBatch(
      batchId,
      shown({ renders: waiting }),
      user
    );
    expect(await untilDone(batchId)).toMatchObject({ state: 'succeeded' });
    expect(server.charges).toBe(6);
  });

  it('waits for news, and not when a batch is over', async () => {
    const { metadata } = await batch(['a']);
    const waiting = status(metadata.batchId, 5000);
    await settle();
    await tool('cancelRenderRequest', { batchId: metadata.batchId });
    await expect(waiting).resolves.toMatchObject({ state: 'cancelled' });
    const start = Date.now();
    await status(metadata.batchId, 5000);
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it('makes no batch from a bad entry or a shot that was not captured', async () => {
    await expect(
      batch(['a'], { renders: [{ shotId: 'nope', prompt: 'a' }] })
    ).rejects.toThrow(/renders\[0\].*No shot nope/);
    await expect(batch([])).rejects.toThrow(/at least one/);
    await expect(
      batch(['a'], { renders: Array(17).fill({ shotId: 'shot-1' }) })
    ).rejects.toThrow(/up to 16/);
    vi.mocked(activateShot)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    await expect(batch(['a', 'b'])).rejects.toThrow(/did not settle/);
    vi.mocked(isViewOnShot).mockReturnValueOnce(false);
    await expect(batch(['a'])).rejects.toThrow(/camera left/);
    expect(requests.useRenderRequests.getState().batches).toEqual({});
  });

  it('a queued render can still be cancelled for free', async () => {
    server.balance = 30;
    const { metadata } = await batch(['a', 'b', 'c', 'd']);
    // Three are sent at once; the fourth waits.
    const approval = requests.approveRenderBatch(
      metadata.batchId,
      shown(metadata),
      user
    );
    const last = metadata.renders[3].requestId;
    for (let i = 0; i < 50 && state(last).state !== 'queued'; i++) {
      await Promise.resolve();
    }
    requests.cancelRenderRequest(last);
    await approval;
    expect(await untilDone(metadata.batchId)).toMatchObject({
      counts: { succeeded: 3, cancelled: 1 }
    });
    expect(server.charges).toBe(3);
  });

  it('the user edits the model and prompts of their own batch', async () => {
    const { batchId } = await requests.createRenderBatch(
      {
        model: 'nano-banana-pro',
        renders: [{ shotId: 'shot-1' }, { shotId: 'shot-2' }]
      },
      user,
      'user'
    );
    const idsOf = requests
      .batchRequests(requests.useRenderRequests.getState(), batchId)
      .map((r) => r.requestId);
    await requests.setReviewModel(idsOf, {
      model: 'nano-banana-pro',
      resolution: '4K'
    });
    const members = requests.batchRequests(
      requests.useRenderRequests.getState(),
      batchId
    );
    expect(members.map((r) => [r.tokenCost, r.changes])).toEqual([
      [5, []],
      [5, []]
    ]);
    requests.setReviewPrompt([members[0].requestId], '  ');
    await expect(
      requests.approveRenderBatch(batchId, shown({ renders: members }), user)
    ).rejects.toThrow(/prompt is empty/);
    requests.setReviewPrompt([members[0].requestId], 'mine');
    await requests.approveRenderBatch(
      batchId,
      shown({ renders: members }),
      user
    );
    await untilDone(batchId);
    expect(server.jobs.get(`${members[0].requestId}_1`).data).toMatchObject({
      prompt: 'mine',
      resolution: '4K',
      gallery_metadata: { requestedBy: 'user' }
    });
  });

  it('tells the agent what the user edited in its request', async () => {
    const { metadata } = await batch(['Aerial view', 'Look left.']);
    const ids = metadata.renders.map((r) => r.requestId);
    expect(metadata.renders[0].editedByUser).toBeUndefined();
    requests.setReviewStyle(ids, 'watercolor');
    requests.setReviewStyle(ids, 'photorealistic');
    const now = await status(metadata.batchId);
    expect(now.renders[0]).toMatchObject({
      editedByUser: ['prompt'],
      prompt: `Aerial view. ${getStyleSentence('photorealistic')}`
    });
    // Not the agent's change, so the user is not asked to look again.
    expect(state(ids[0]).changes).toEqual([]);
    // Back to what the agent asked for: nothing to report.
    requests.setReviewPrompt([ids[1]], 'Look left.');
    // The agent's own change is not the user's edit.
    await tool('updateRenderRequest', { requestId: ids[1], prompt: 'Right.' });
    expect(
      (await status(metadata.batchId)).renders[1].editedByUser
    ).toBeUndefined();
    await requests.approveRenderBatch(metadata.batchId, shown(metadata), user);
    await untilDone(metadata.batchId);
    expect(server.jobs.get(`${ids[0]}_1`).data.prompt).toMatch(/photoreal/);
  });
});
