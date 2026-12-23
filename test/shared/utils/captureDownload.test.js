import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CAPTURE_KINDS,
  captureFilename,
  downloadUrl
} from '../../../src/shared/utils/captureDownload.js';
import { assetDownloadName } from '../../../src/shared/assets/assetDownloadName.js';

// Built from local parts, so the expectations hold in any time zone.
const capturedAt = new Date(2026, 11, 21, 22, 5, 2);
const STAMP = '2026-12-21_22-05-02';

describe('captureFilename', () => {
  const name = (parts) =>
    captureFilename({
      kind: CAPTURE_KINDS.AI_RENDER,
      extension: 'jpg',
      capturedAt,
      ...parts
    });

  it('names app, scene, kind, model and local time', () => {
    expect(
      name({ sceneTitle: 'Market Street', model: 'Nano Banana Pro' })
    ).toBe(`3DStreet_Market-Street_AI-Render_Nano-Banana-Pro_${STAMP}.jpg`);
  });

  it('leaves out an unknown or untitled scene and model', () => {
    expect(name({})).toBe(`3DStreet_AI-Render_${STAMP}.jpg`);
    expect(name({ sceneTitle: 'Untitled' })).toBe(
      `3DStreet_AI-Render_${STAMP}.jpg`
    );
  });

  it('strips unsafe characters but keeps other scripts', () => {
    expect(name({ sceneTitle: '../a_b: "São/東京"? ' })).toBe(
      `3DStreet_a-b-São-東京_AI-Render_${STAMP}.jpg`
    );
  });

  it('caps a long title', () => {
    expect(name({ sceneTitle: 'x'.repeat(500) }).length).toBeLessThan(120);
  });

  it('shortens provider ids and drops model descriptions', () => {
    expect(name({ model: 'google/veo-3.1-fast' })).toContain('_veo-3.1-fast_');
    expect(name({ model: 'SHARP (Image to Splat)' })).toContain('_SHARP_');
  });

  it('falls back to now for an unparseable date', () => {
    expect(name({ capturedAt: 'nope' })).toMatch(
      /_\d{4}-\d\d-\d\d_[\d-]+\.jpg$/
    );
  });
});

describe('assetDownloadName', () => {
  const metadata = { sceneTitle: 'Main St', timestamp: capturedAt };

  it('names an AI render, preferring the real extension', () => {
    const item = {
      type: 'image',
      category: 'ai-render',
      originalFilename: 'ai-image-x.jpg',
      metadata: { ...metadata, model: 'Flux 3', output_format: 'jpg' }
    };
    expect(assetDownloadName(item, 'webp')).toBe(
      `3DStreet_Main-St_AI-Render_Flux-3_${STAMP}.webp`
    );
    expect(assetDownloadName(item, '')).toMatch(/\.jpg$/);
  });

  it('does not present a snapshot surface as an AI model', () => {
    const item = {
      type: 'image',
      category: 'screenshot',
      metadata: { ...metadata, model: 'Editor Snapshot' }
    };
    expect(assetDownloadName(item, 'jpg')).toBe(
      `3DStreet_Main-St_Snapshot_${STAMP}.jpg`
    );
  });

  it('keeps the 3D extension of generated splats and meshes', () => {
    expect(
      assetDownloadName(
        {
          type: 'splat',
          category: 'splat-output',
          originalFilename: 'sharp.ply',
          metadata: {
            timestamp: capturedAt,
            model: 'apple/sharp-ml',
            model_name: 'SHARP (Image to Splat)'
          }
        },
        ''
      )
    ).toBe(`3DStreet_AI-Splat_SHARP_${STAMP}.ply`);
    expect(
      assetDownloadName({ type: 'mesh', category: 'ai-render' }, '')
    ).toMatch(/^3DStreet_AI-3D-Model_.*\.glb$/);
  });

  it('keeps the name of an uploaded file', () => {
    expect(
      assetDownloadName(
        { type: 'splat', category: 'upload', originalFilename: 'My scan.spz' },
        ''
      )
    ).toBe('My scan.spz');
    expect(
      assetDownloadName(
        { type: 'image', category: 'upload', originalFilename: 'plan.v2.png' },
        'png'
      )
    ).toBe('plan.v2.png');
  });
});

describe('downloadUrl', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const spyClick = () => {
    const clicked = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
      function () {
        clicked.push({ href: this.href, download: this.download });
      }
    );
    return clicked;
  };

  it('fetches a remote file so its name is honored', async () => {
    const clicked = spyClick();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        blob: async () => new Blob(['x'], { type: 'image/png' })
      }))
    );
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    await downloadUrl('https://storage.example/a', (ext) => `a.${ext}`);
    expect(clicked).toEqual([{ href: 'blob:x', download: 'a.png' }]);
  });

  it('names a data URL after its real type, without fetching', async () => {
    const clicked = spyClick();
    await downloadUrl('data:image/png;base64,AA==', (ext) => `a.${ext}`);
    expect(clicked[0].download).toBe('a.png');
  });

  it('throws on an HTTP error instead of saving the error page', async () => {
    const clicked = spyClick();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 403 }))
    );
    await expect(downloadUrl('https://x/a', () => 'a')).rejects.toThrow('403');
    expect(clicked).toEqual([]);
  });
});
