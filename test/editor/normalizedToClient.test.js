import { describe, expect, it } from 'vitest';
import {
  clientXFromNormalized,
  clientYFromNormalized
} from '@/editor/lib/normalizedToClient.js';

const rect = { left: 10, top: 20, width: 200, height: 100 };

describe('normalizedToClient', () => {
  it('maps the middle of the canvas to its middle in client pixels', () => {
    expect(clientXFromNormalized(rect, 0)).toBe(110);
    expect(clientYFromNormalized(rect, 0)).toBe(70);
  });

  it('maps the edges of the canvas to its edges', () => {
    expect(clientXFromNormalized(rect, -1)).toBe(10);
    expect(clientXFromNormalized(rect, 1)).toBe(210);
    // Normalized y counts up, client y counts down.
    expect(clientYFromNormalized(rect, 1)).toBe(20);
    expect(clientYFromNormalized(rect, -1)).toBe(120);
  });

  it('keeps a point below the middle below it', () => {
    expect(clientYFromNormalized(rect, -0.1)).toBe(75);
  });
});
