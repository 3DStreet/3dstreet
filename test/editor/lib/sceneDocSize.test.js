import { describe, expect, it } from 'vitest';
import {
  MAX_SCENE_BYTES,
  SceneTooLargeError,
  firestoreBytes,
  isTooLargeError,
  largestLayers,
  sceneDocBytes
} from '../../../src/editor/lib/sceneDocSize.js';

describe('sceneDocSize', () => {
  it('measures values the way Firestore does', () => {
    expect(firestoreBytes('é')).toBe(3); // 2 UTF-8 bytes + 1
    expect(firestoreBytes({ a: 1, b: [true, null] })).toBe(2 + 8 + 2 + 2);
  });

  it('counts content, memory and title', () => {
    const empty = sceneDocBytes({ data: [], memory: {}, title: '' });
    const bytes = sceneDocBytes({
      data: [{ id: 'x'.repeat(MAX_SCENE_BYTES) }],
      memory: {},
      title: 'T'
    });
    expect(empty).toBeLessThan(5000);
    expect(bytes).toBeGreaterThan(MAX_SCENE_BYTES);
  });

  it('names the largest layers, nested content included', () => {
    const layers = largestLayers(
      [
        {
          id: 'street-container',
          children: [
            { id: 'a', components: {} },
            {
              id: 'b',
              'data-layer-name': 'Group',
              children: [{ id: 'c', components: { material: 'x'.repeat(500) } }]
            }
          ]
        },
        { id: 'environment' }
      ],
      1
    );
    expect(layers).toEqual([{ name: 'Group', bytes: expect.any(Number) }]);
  });

  it('leaves out layers that are tiny next to the largest', () => {
    const layer = (id, size) => ({ id, components: { x: 'y'.repeat(size) } });
    const children = [layer('a', 10), layer('b', 5000), layer('c', 4000)];
    expect(
      largestLayers([{ id: 'street-container', children }]).map((l) => l.name)
    ).toEqual(['b', 'c']);
    expect(largestLayers([{ id: 'street-container' }])).toEqual([]);
  });

  it("recognizes our own refusal and Firestore's", () => {
    expect(isTooLargeError(new SceneTooLargeError(2e6, []))).toBe(true);
    const refused = new Error('its size exceeds the maximum allowed size of');
    expect(isTooLargeError(new Error('x', { cause: refused }))).toBe(true);
    expect(isTooLargeError(new Error('permission-denied'))).toBe(false);
  });
});
