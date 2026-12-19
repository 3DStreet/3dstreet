import { describe, expect, it, vi } from 'vitest';
import {
  externalizeInlineImages,
  findInlineImages
} from '../../../src/editor/lib/inlineImages.js';

const image = (char, length = 5000) =>
  `data:image/png;base64,${char.repeat(length)}`;
const scene = (...uris) => [
  {
    id: 'street-container',
    children: uris.map((uri) => ({
      components: { material: `repeat: 2 2; src: ${uri}; side: double` }
    }))
  }
];
const URL_A = 'https://storage.example/a.png?alt=media&token=t';

describe('externalizeInlineImages', () => {
  it('uploads each distinct image once and replaces every use', async () => {
    const upload = vi.fn().mockResolvedValue(URL_A);
    const uri = image('A');
    const data = scene(uri, uri);
    const saved = await externalizeInlineImages(data, { upload });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(saved).toEqual(scene(URL_A, URL_A));
    // The input (the live scene's serialization) is left as it was.
    expect(data).toEqual(scene(uri, uri));
    // The next save reuses the upload; a team's library gets its own copy.
    await externalizeInlineImages(data, { upload });
    expect(upload).toHaveBeenCalledTimes(1);
    await externalizeInlineImages(data, { upload, orgId: 'o1' });
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it('keeps an image it cannot upload, and waits before retrying', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const upload = vi.fn().mockRejectedValue(new Error('Storage full'));
    const data = scene(image('B'));
    expect(await externalizeInlineImages(data, { upload })).toEqual(data);
    await externalizeInlineImages(data, { upload });
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('leaves small images and URLs alone', async () => {
    const upload = vi.fn();
    const data = scene(image('C', 100), URL_A);
    expect(await externalizeInlineImages(data, { upload })).toBe(data);
    expect(upload).not.toHaveBeenCalled();
  });

  it('counts repeats of a small image, and skips SVG', () => {
    const small = image('D', 1000);
    expect(findInlineImages(small.concat(' ').repeat(5))).toEqual([small]);
    expect(
      findInlineImages(`data:image/svg+xml;base64,${'E'.repeat(9000)}`)
    ).toEqual([]);
  });
});
