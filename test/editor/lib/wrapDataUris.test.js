import { describe, expect, it } from 'vitest';
import { wrapDataUris } from '../../../src/tested/wrap-data-uris.js';

const URI = 'data:image/png;base64,iVBORw0+/A==';

describe('wrapDataUris', () => {
  it('wraps a bare image wherever it is in the string', () => {
    expect(wrapDataUris(`src: ${URI}`)).toBe(`src: url(${URI})`);
    expect(wrapDataUris(`side: double; src: ${URI}; repeat: 2 2`)).toBe(
      `side: double; src: url(${URI}); repeat: 2 2`
    );
    expect(wrapDataUris(`src: ${URI}; normalMap: ${URI}`)).toBe(
      `src: url(${URI}); normalMap: url(${URI})`
    );
  });

  it('leaves everything else alone', () => {
    for (const value of [
      `src: url(${URI})`,
      'src: #asphalt; repeat: 2 2',
      `{"src":"${URI}"}`,
      { src: URI },
      null
    ]) {
      expect(wrapDataUris(value)).toBe(value);
    }
  });
});
