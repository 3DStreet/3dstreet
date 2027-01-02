import { httpsCallable } from 'firebase/functions';
import { functions } from '@shared/services/firebase.js';

/**
 * Client transport for the Editor AI Assistant.
 *
 * Replaces the old direct Firebase AI Logic call (getGenerativeModel + startChat)
 * with a call to the `generateEditorChat` Cloud Function. The browser no longer
 * selects the model or talks to Vertex directly — see public/functions/
 * ai-chat-proxy.js for why (the 2026-06-19 image-model billing abuse).
 *
 * It mirrors the small slice of the Firebase AI Logic chat surface that
 * AIChatPanel actually used, so call sites only swap the constructor:
 *
 *   const chat = createProxyChat({ tools: [entityTools] });
 *   const result = await chat.sendMessage(prompt, { history, systemPrompt });
 *   result.response.text();            // string
 *   result.response.functionCalls();   // [{ name, args }]
 *   result.response.usageMetadata;     // { promptTokenCount, candidatesTokenCount }
 *
 * Tool *execution* is unchanged — it still happens in the browser against the
 * live A-Frame scene. This only proxies the model round-trip.
 */
export function createProxyChat({ tools } = {}) {
  const generateEditorChat = httpsCallable(functions, 'generateEditorChat');

  return {
    async sendMessage(
      message,
      {
        history = [],
        systemPrompt = '',
        screenshot = null,
        includeTools = true
      } = {}
    ) {
      // screenshot: optional { mimeType, data } (bare base64) of the current
      // viewport, attached to this turn only — history stays text-only.
      // includeTools: false omits the tool declarations entirely, so the model
      // structurally cannot return function calls (used by the verification
      // step to make an agentic loop impossible rather than merely prompted
      // against).
      const { data } = await generateEditorChat({
        message,
        history,
        systemInstruction: systemPrompt,
        ...(includeTools ? { tools } : {}),
        ...(screenshot ? { screenshot } : {})
      });

      const text = data?.text || '';
      const functionCalls = Array.isArray(data?.functionCalls)
        ? data.functionCalls
        : [];
      const usageMetadata = data?.usageMetadata || {};
      const finishReason = data?.finishReason || null;

      // Adapt to the Firebase AI Logic response shape the panel expects.
      return {
        response: {
          text: () => text,
          functionCalls: () => functionCalls,
          usageMetadata,
          finishReason
        }
      };
    }
  };
}

// The function itself may take up to 120 s; the SDK would give up after 70.
const AGENT_STEP_TIMEOUT_MS = 125000;

/**
 * One step of the Console agent (`src/editor/lib/agent/`): the whole
 * transcript in, the model's next turn out. `content` has Gemini's shape with
 * every provider and must be put back in the transcript unchanged: it carries
 * the model's reasoning state. `model` is an id from `getAgentUsage`. `runStep` counts from 1 in each run: a run under
 * way may go a little over the daily limit. `dailyUsage` is the day's steps so
 * far: { used, limit, grace, resetAt, tier, membership, nextLimit }.
 */
export async function sendAgentStep({
  model,
  contents,
  systemPrompt,
  tools,
  allowTools = true,
  runStep = 1
}) {
  const generateEditorChat = httpsCallable(functions, 'generateEditorChat', {
    timeout: AGENT_STEP_TIMEOUT_MS
  });
  const { data } = await generateEditorChat({
    mode: 'agent',
    model,
    contents,
    systemInstruction: systemPrompt,
    tools,
    allowTools,
    runStep
  });
  return {
    content: data?.content || null,
    usage: data?.usageMetadata || {},
    finishReason: data?.finishReason || null,
    dailyUsage: data?.dailyUsage || null
  };
}

/** The day's agent steps so far, without using one, and the models on offer. */
export async function getAgentUsage() {
  const { data } = await httpsCallable(
    functions,
    'generateEditorChat'
  )({ mode: 'usage' });
  return { usage: data?.dailyUsage || null, models: data?.models || [] };
}
