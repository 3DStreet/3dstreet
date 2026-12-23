import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import {
  callToolAsMCPContent,
  getWebMCPAnnotations,
  listMCPTools
} from '@/editor/lib/mcp/dispatch.js';
import { useWebMCP } from '@/editor/lib/mcp/useWebMCP.js';

const SPEC_NAME = /^[A-Za-z0-9_.-]{1,128}$/;

describe('WebMCP annotations (spec draft 2026-12-10)', () => {
  it('every tool name is valid under the spec, so none is skipped at registration', () => {
    const names = listMCPTools().map((t) => t.name);
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(name).toMatch(SPEC_NAME);
  });

  it('marks reads readOnly and scene changes not, and save/load and renders as consequential', () => {
    expect(getWebMCPAnnotations('getScene')).toEqual({
      readOnlyHint: true,
      consequentialHint: false
    });
    expect(getWebMCPAnnotations('managedStreetCreate')).toEqual({
      readOnlyHint: false,
      consequentialHint: false
    });
    for (const name of ['undo', 'redo']) {
      expect(getWebMCPAnnotations(name).readOnlyHint).toBe(false);
    }
    const consequential = listMCPTools()
      .map((t) => t.name)
      .filter((name) => getWebMCPAnnotations(name).consequentialHint);
    // The render requests spend the user's tokens (#2231); captureShot saves
    // a picture to their gallery (#2275).
    expect(consequential.sort()).toEqual([
      'captureShot',
      'loadScene',
      'requestRender',
      'requestRenderBatch',
      'retryRender',
      'saveScene',
      'updateRenderRequest'
    ]);
  });

  it('readOnlyHint agrees with the read-only gate for every tool (fails if a tool advertised as read-only would be blocked)', async () => {
    for (const { name } of listMCPTools()) {
      if (getWebMCPAnnotations(name).readOnlyHint) continue;
      await expect(
        callToolAsMCPContent(name, {}, { readOnly: true })
      ).rejects.toThrow(`Read-only mode: ${name} blocked`);
    }
  });

  it('returns no annotations for an unknown tool', () => {
    expect(getWebMCPAnnotations('noSuchTool')).toEqual({});
  });
});

describe('useWebMCP registration', () => {
  afterEach(() => {
    delete document.modelContext;
  });

  function fakeModelContext({ reject = [] } = {}) {
    const registered = new Map();
    const listeners = new Map();
    return {
      registered,
      listeners,
      registerTool: vi.fn(async (tool, options) => {
        if (reject.includes(tool.name)) throw new TypeError('rejected');
        registered.set(tool.name, { tool, options });
        options?.signal?.addEventListener('abort', () =>
          registered.delete(tool.name)
        );
      }),
      addEventListener: vi.fn((type, fn) => listeners.set(type, fn)),
      removeEventListener: vi.fn((type) => listeners.delete(type))
    };
  }

  it('registers every tool with annotations and a signal, and unregisters by abort on unmount (spec has no unregisterTool)', async () => {
    const mc = fakeModelContext();
    document.modelContext = mc;
    const { result, unmount } = renderHook(() =>
      useWebMCP({ currentUser: null, readOnly: false })
    );
    await waitFor(() => expect(result.current.status).toBe('registered'));
    const total = listMCPTools().length;
    expect(result.current.toolCount).toBe(total);
    const save = mc.registered.get('saveScene');
    expect(save.tool.annotations).toEqual({
      readOnlyHint: false,
      consequentialHint: true
    });
    expect(save.options.signal).toBeInstanceOf(AbortSignal);
    expect(mc.listeners.has('toolcancel')).toBe(true);

    unmount();
    expect(mc.registered.size).toBe(0);
    expect(mc.listeners.has('toolcancel')).toBe(false);
  });

  it('keeps the other tools when the host rejects one (fails if one rejection wedges the bar in error)', async () => {
    const mc = fakeModelContext({ reject: ['getScene'] });
    document.modelContext = mc;
    const { result } = renderHook(() =>
      useWebMCP({ currentUser: null, readOnly: false })
    );
    await waitFor(() => expect(result.current.status).toBe('registered'));
    expect(result.current.toolCount).toBe(listMCPTools().length - 1);
    expect(mc.registered.has('getScene')).toBe(false);
  });

  it('reports error only when no tool registers', async () => {
    const mc = fakeModelContext({
      reject: listMCPTools().map((t) => t.name)
    });
    document.modelContext = mc;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { result } = renderHook(() =>
      useWebMCP({ currentUser: null, readOnly: false })
    );
    await waitFor(() => expect(result.current.status).toBe('error'));
    warn.mockRestore();
  });
});
