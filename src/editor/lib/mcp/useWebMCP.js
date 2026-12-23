/**
 * WebMCP registration hook (`document.modelContext`).
 *
 * The relay path (useMCPClient.js) makes this tab an MCP server for an
 * external client over a localhost WebSocket. WebMCP inverts the
 * transport: the page registers its tools directly with the *browser*,
 * and an agent driving that browser (Gemini in Chrome, ChatGPT's desktop
 * browser) calls them in-process. No relay, no pairing, no port — the
 * agent operates the user's own signed-in session, so registration is
 * automatic whenever the browser exposes the API.
 *
 * Registers the exact tool surface the relay serves (registry commands +
 * MCP read tools) through the shared executor in dispatch.js, so the two
 * transports stay behavior-identical, including the read-only gate.
 *
 * API status (WebMCP Community Group draft, 2026-12-10; Chrome origin
 * trial renewed through 2027-03-29, or chrome://flags/#enable-webmcp-testing;
 * ChatGPT's desktop browser is our reference host):
 *   - Getter is `document.modelContext`. `navigator.modelContext` (pre-150
 *     Chrome) and bulk `provideContext({ tools })` are no longer in the
 *     spec; both stay as feature-detected fallbacks because other hosts
 *     may still implement the older surface.
 *   - `registerTool(tool, { signal })`; aborting the signal is the only
 *     unregistration the spec defines (`unregisterTool` was dropped, and is
 *     used only where a host still has it).
 *   - Each tool carries `annotations` (readOnlyHint, consequentialHint) from
 *     getWebMCPAnnotations so hosts can skip confirmation for safe calls.
 *   - Tool names must match [A-Za-z0-9_.-]{1,128}; any other name is
 *     skipped with a warning instead of failing the whole registration.
 *   - `toolcancel` (host cancelled an in-flight call) marks the transcript.
 * On browsers without WebMCP the hook is a no-op reporting
 * `available: false`.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  callToolAsMCPContent,
  getWebMCPAnnotations,
  listMCPTools
} from './dispatch.js';
import { useConsoleSession } from '../consoleSession.js';

const MAX_TRANSCRIPT = 200;

// WebMCP spec: tool names are 1–128 ASCII alphanumerics, "_", "-" or ".".
const VALID_TOOL_NAME = /^[A-Za-z0-9_.-]{1,128}$/;

const getModelContext = () => {
  if (typeof document !== 'undefined' && document.modelContext) {
    return document.modelContext;
  }
  if (typeof navigator !== 'undefined' && navigator.modelContext) {
    return navigator.modelContext;
  }
  return null;
};

export function useWebMCP({ currentUser, readOnly }) {
  const [status, setStatus] = useState(() =>
    getModelContext() ? 'registering' : 'unavailable'
  );
  const [toolCount, setToolCount] = useState(0);
  const [transcript, setTranscript] = useConsoleSession('webmcpTranscript');

  // Refs so execute closures see live values without re-registering the
  // tool set on every auth/read-only flip.
  const userRef = useRef(currentUser);
  const readOnlyRef = useRef(!!readOnly);
  useEffect(() => {
    userRef.current = currentUser;
  }, [currentUser]);
  useEffect(() => {
    readOnlyRef.current = !!readOnly;
  }, [readOnly]);

  const appendTranscript = useCallback(
    (entry) => {
      setTranscript((prev) => {
        const next = prev.concat(entry);
        if (next.length <= MAX_TRANSCRIPT) return next;
        return next.slice(next.length - MAX_TRANSCRIPT);
      });
    },
    [setTranscript]
  );

  const updateTranscript = useCallback(
    (id, patch) => {
      setTranscript((prev) =>
        prev.map((e) => (e.id === id ? { ...e, ...patch } : e))
      );
    },
    [setTranscript]
  );

  useEffect(() => {
    const mc = getModelContext();
    if (!mc) return;

    let cancelled = false;
    // Current explainer scopes a registration's lifetime to an AbortSignal.
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    let usedProvideContext = false;

    // Every call funnels through the same executor the WS relay uses, and
    // lands in the panel transcript so the user watches the agent work.
    const makeExecute = (toolName) => async (args) => {
      const id = `webmcp_${Date.now()}_${Math.random().toString(16).slice(2)}`;
      appendTranscript({
        id,
        channel: 'webmcp',
        method: 'tools/call',
        name: toolName,
        args,
        status: 'pending',
        result: null,
        timestamp: new Date()
      });
      try {
        const content = await callToolAsMCPContent(toolName, args || {}, {
          currentUser: userRef.current,
          readOnly: readOnlyRef.current
        });
        updateTranscript(id, { status: 'success', result: content });
        return { content };
      } catch (err) {
        const message = err?.message || String(err);
        updateTranscript(id, { status: 'error', result: { message } });
        // MCP-style tool error: readable by the model, not a protocol fault.
        return {
          content: [{ type: 'text', text: `Error: ${message}` }],
          isError: true
        };
      }
    };

    const tools = listMCPTools()
      .filter((def) => {
        if (VALID_TOOL_NAME.test(def.name)) return true;
        console.warn(`[webmcp] skipping tool with invalid name: ${def.name}`);
        return false;
      })
      .map((def) => ({
        name: def.name,
        description: def.description,
        inputSchema: def.inputSchema,
        annotations: getWebMCPAnnotations(def.name),
        execute: makeExecute(def.name)
      }));

    // Host cancelled an in-flight call (spec `toolcancel`). The execute
    // promise may still settle later; this just tells the user why the
    // agent moved on. Marks the newest pending entry for that tool.
    const onToolCancel = (event) => {
      const toolName = event?.toolName;
      if (!toolName) return;
      setTranscript((prev) => {
        for (let i = prev.length - 1; i >= 0; i--) {
          const e = prev[i];
          if (e.name === toolName && e.status === 'pending') {
            const next = prev.slice();
            next[i] = {
              ...e,
              status: 'error',
              result: { message: 'Cancelled by the browser agent' }
            };
            return next;
          }
        }
        return prev;
      });
    };
    const canListen = typeof mc.addEventListener === 'function';
    if (canListen) mc.addEventListener('toolcancel', onToolCancel);

    (async () => {
      try {
        if (typeof mc.registerTool === 'function') {
          // Primary path per the current explainer: one registerTool per
          // tool, lifetime scoped to the AbortSignal. (Older builds ignore
          // the options bag; extra args are harmless.)
          //
          // This effect re-runs whenever the panel remounts (Play/Stop
          // toggles the inspector). On builds that ignore the abort signal
          // the previous registrations survive, so a bare registerTool
          // would throw on the duplicate name and wedge the bar in
          // 'error' for the session — unregister first, and the stale
          // execute closure (old hook instance's refs) goes with it.
          //
          // Each tool registers independently: one rejected tool (a host
          // stricter about a schema, say) must not take the rest down.
          const canUnregister = typeof mc.unregisterTool === 'function';
          let registered = 0;
          for (const tool of tools) {
            if (cancelled) return;
            if (canUnregister) {
              try {
                mc.unregisterTool(tool.name);
              } catch (_) {
                // Not registered — fine.
              }
            }
            try {
              await mc.registerTool(
                tool,
                controller ? { signal: controller.signal } : undefined
              );
              registered++;
            } catch (err) {
              if (cancelled) return;
              console.warn(`[webmcp] could not register ${tool.name}:`, err);
            }
          }
          if (registered === 0) {
            throw new Error('no tools could be registered');
          }
          if (!cancelled) {
            setToolCount(registered);
            setStatus('registered');
          }
          return;
        } else if (typeof mc.provideContext === 'function') {
          // Legacy bulk surface from earlier Chrome builds.
          usedProvideContext = true;
          await mc.provideContext({ tools });
        } else {
          throw new Error(
            'modelContext exposes neither registerTool nor provideContext'
          );
        }
        if (!cancelled) {
          setToolCount(tools.length);
          setStatus('registered');
        }
      } catch (err) {
        console.warn('[webmcp] tool registration failed:', err);
        if (!cancelled) setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      if (canListen) mc.removeEventListener('toolcancel', onToolCancel);
      try {
        if (controller) controller.abort();
        if (usedProvideContext) {
          mc.provideContext({ tools: [] });
        } else if (typeof mc.unregisterTool === 'function') {
          for (const tool of tools) mc.unregisterTool(tool.name);
        }
      } catch (err) {
        console.warn('[webmcp] cleanup failed:', err);
      }
    };
  }, [appendTranscript, setTranscript, updateTranscript]);

  return {
    available: status !== 'unavailable',
    status,
    toolCount,
    transcript
  };
}
