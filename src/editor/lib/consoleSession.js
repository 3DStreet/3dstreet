/**
 * What the Console tab holds for this browser session: command pills, the AI
 * conversation, and the agents' tool-call feed and settings (#2281).
 *
 * It lives outside React because entering the viewer (View, Play) unmounts the
 * whole right panel, while the undo history the pills stand for survives. A
 * reply that arrives during play also lands here instead of being lost.
 * Nothing is persisted. AIChatPanel clears it when a scene loads.
 */
import { useCallback } from 'react';
import { create } from 'zustand';

export const useConsoleSessionStore = create(() => ({
  messages: [],
  input: '',
  isLoading: false,
  latestResponseId: null,
  // The Console agent's transcript (Gemini `contents`) and its `/log` entries.
  agentContents: [],
  agentLog: [],
  // The model that transcript is from; another one gets only its words.
  agentContentsModel: null,
  // The models on offer, and the user's pick (agentModels.js).
  agentModels: [],
  pickedModel: null,
  // The day's assistant steps as the server last said (AssistantUsageRing.jsx).
  agentUsage: null,
  mcpReadOnly: false,
  mcpVisible: false,
  mcpTranscript: [],
  webmcpTranscript: []
}));

/** `useState` for one key of the console session. */
export function useConsoleSession(key) {
  const value = useConsoleSessionStore((state) => state[key]);
  const setValue = useCallback(
    (next) =>
      useConsoleSessionStore.setState((state) => ({
        [key]: typeof next === 'function' ? next(state[key]) : next
      })),
    [key]
  );
  return [value, setValue];
}
