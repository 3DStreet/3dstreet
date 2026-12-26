/* global VERSION */
/**
 * The Console's Gemini assistant as an agent: runs `agentLoop.js` over the
 * same tools and executor as WebMCP and writes what happens to the console
 * session. Lives outside React, because the panel unmounts in the viewer while
 * a run goes on. Design and limits: docs/console-agent.md.
 */
import posthog from 'posthog-js';
import useStore from '@/store';
import { dialog } from '@shared/dialog';
import { sendAgentStep } from '../../services/aiChatProxy.js';
import { useConsoleSessionStore } from '../consoleSession.js';
import {
  callToolAsMCPContent,
  getWebMCPAnnotations,
  listMCPTools
} from '../mcp/dispatch.js';
import { RENDER_TOOL_NAMES } from '../mcp/renderTools.js';
import { captureViewportScreenshot } from '../viewportScreenshot.js';
import { waitForSceneAssets } from './agentAssets.js';
import { describeScene, fitTranscript, userTurn } from './agentContents.js';
import { shrinkImageBlocks } from './agentImages.js';
import { runAgentLoop } from './agentLoop.js';
import { getAgentSystemPrompt } from './agentPrompt.js';

// Loading a scene ends the console session, this run included.
const EXCLUDED_TOOLS = new Set(['loadScene']);
// Their pictures are shown in the chat.
const SNAPSHOT_TOOLS = new Set(['takeSnapshot', 'captureView', 'captureShot']);
const MAX_LOG_ENTRIES = 1000;
const MAX_LOG_RESULT_CHARS = 2000;

const STOP_NOTES = {
  empty:
    'The assistant returned no answer. Try again, or rephrase the request.',
  stopped: 'Stopped.'
};

let activeRun = null;

const session = () => useConsoleSessionStore.getState();
const patchSession = (patch) => useConsoleSessionStore.setState(patch);
const uid = () => `${Date.now()}${Math.random().toString(16).slice(2)}`;
const textOfBlocks = (blocks) =>
  blocks
    .map((block) => (block.type === 'image' ? '[picture]' : block.text))
    .filter(Boolean)
    .join('\n');

const undoStack = () => AFRAME.INSPECTOR?.history?.undos || [];
const lastUndoId = () => undoStack().at(-1)?.id ?? 0;

export function agentTools() {
  return [
    {
      functionDeclarations: listMCPTools()
        .filter((tool) => !EXCLUDED_TOOLS.has(tool.name))
        .map(({ name, description, inputSchema }) => ({
          name,
          description,
          parameters: inputSchema
        }))
    }
  ];
}

function logEntry(entry) {
  patchSession((state) => ({
    agentLog: [
      ...state.agentLog,
      { at: new Date().toISOString(), ...entry }
    ].slice(-MAX_LOG_ENTRIES)
  }));
}

function describeRequest(text) {
  const container = document.getElementById('street-container');
  const scene = JSON.parse(
    STREET.utils.filterJSONstreet(STREET.utils.convertDOMElToObject(container))
  ).data;
  const selected = AFRAME.INSPECTOR?.selectedEntity;
  let selection = 'none';
  if (selected) {
    const data = JSON.stringify(STREET.utils.getElementData(selected) || {});
    selection =
      data.length <= 10000
        ? data
        : `id ${selected.id} (large; read it with getEntity)`;
  }
  return `Scene now:
${describeScene(scene)}

Scene title: ${useStore.getState().sceneTitle || 'Untitled'}
Selected entity: ${selection}

User request: ${text}`;
}

/**
 * Tools whose effect undo cannot take back need the user's yes. Render
 * requests have their own approval, with the cost, in the editor (#2231).
 */
async function approve(call) {
  if (
    RENDER_TOOL_NAMES.includes(call.name) ||
    !getWebMCPAnnotations(call.name).consequentialHint
  ) {
    return true;
  }
  return dialog.confirm({
    title: 'Allow the assistant to save?',
    message:
      call.name === 'saveScene'
        ? 'The assistant wants to save this scene to your account.'
        : `The assistant wants to run ${call.name}, which writes to your account and cannot be undone.`,
    confirmLabel: 'Allow',
    cancelLabel: 'Not now'
  });
}

/** Stop the run in progress, if any. A tool that has begun finishes first. */
export function stopConsoleAgent() {
  activeRun?.controller.abort();
}

/** Forget the conversation (reset, or another scene), ending any run. */
export function resetConsoleAgent() {
  const wasRunning = !!activeRun;
  activeRun?.controller.abort();
  activeRun = null;
  patchSession({
    agentContents: [],
    ...(wasRunning ? { isLoading: false } : {})
  });
}

export async function runConsoleAgent({
  text,
  currentUser,
  conversationId,
  modelId
}) {
  if (activeRun || session().isLoading) return;
  const run = { controller: new AbortController() };
  activeRun = run;
  const runId = uid();
  // After a reset this run writes nothing more to the (new) session.
  const isCurrent = () => activeRun === run;
  const addMessage = (message) => {
    if (!isCurrent()) return;
    patchSession((state) => ({
      messages: [
        ...state.messages,
        { responseId: runId, timestamp: new Date(), ...message }
      ]
    }));
  };
  const updateMessage = (id, patch) => {
    if (!isCurrent()) return;
    patchSession((state) => ({
      messages: state.messages.map((m) =>
        m.id === id ? { ...m, ...patch } : m
      )
    }));
  };

  patchSession({ isLoading: true, latestResponseId: runId });
  addMessage({ role: 'user', content: text, responseId: undefined });
  logEntry({ type: 'request', runId, text });

  const undoIdBefore = lastUndoId();
  const history = session().agentContents;
  let messageId = null;

  const onEvent = (event) => {
    if (!isCurrent()) return;
    if (event.type === 'step') {
      const { step, calls, usage, finishReason, ms } = event;
      if (event.text) addMessage({ role: 'assistant', content: event.text });
      logEntry({
        type: 'step',
        runId,
        step,
        ms,
        finishReason,
        promptTokens: usage.promptTokenCount,
        outputTokens: usage.candidatesTokenCount,
        thoughtsTokens: usage.thoughtsTokenCount,
        calls: calls.map((call) => call.name),
        text: event.text
      });
      const empty = !event.text && !calls.length;
      posthog.capture('$ai_generation', {
        $ai_model: modelId,
        $ai_provider: 'vertexai',
        $ai_trace_id: conversationId,
        $ai_input: [
          { role: 'user', content: step === 1 ? text : `[agent step ${step}]` }
        ],
        $ai_input_tokens: usage.promptTokenCount,
        $ai_output_choices: [{ role: 'assistant', content: event.text }],
        $ai_output_tokens: usage.candidatesTokenCount,
        $ai_is_error: empty,
        ai_outcome: empty ? 'empty' : calls.length ? 'tool_calls' : 'text',
        ai_finish_reason: finishReason,
        ai_step: 'agent',
        ai_run_id: runId
      });
    } else if (event.type === 'toolStart') {
      messageId = uid();
      addMessage({
        type: 'functionCall',
        id: messageId,
        name: event.call.name,
        args: event.call.args || {},
        status: 'pending',
        result: null
      });
    } else if (event.type === 'toolEnd') {
      const { call, ok, ms } = event;
      const result = ok ? textOfBlocks(event.blocks) : event.error;
      updateMessage(messageId, { status: ok ? 'success' : 'error', result });
      if (ok && SNAPSHOT_TOOLS.has(call.name)) {
        for (const block of event.blocks) {
          if (block.type !== 'image') continue;
          addMessage({
            type: 'snapshot',
            id: uid(),
            caption: call.args?.caption || call.name,
            imageData: `data:${block.mimeType};base64,${block.data}`
          });
        }
      }
      logEntry({
        type: 'tool',
        runId,
        name: call.name,
        args: call.args || {},
        ok,
        ms,
        result: result.slice(0, MAX_LOG_RESULT_CHARS)
      });
      posthog.capture('ai_function_call', {
        $ai_trace_id: conversationId,
        ai_function_name: call.name,
        ai_function_args: JSON.stringify(call.args || {}),
        ai_function_status: ok ? 'success' : 'error',
        ai_function_result: result.slice(0, 2000),
        ai_response_id: runId,
        ai_run_id: runId,
        ai_user_prompt: text
      });
    }
  };

  try {
    const systemPrompt = getAgentSystemPrompt();
    const tools = agentTools();
    const allowed = new Set(tools[0].functionDeclarations.map((t) => t.name));
    const outcome = await runAgentLoop({
      contents: [
        ...history,
        userTurn(describeRequest(text), captureViewportScreenshot())
      ],
      signal: run.controller.signal,
      approve,
      onEvent,
      sendStep: ({ contents, allowTools, note }) =>
        sendAgentStep({
          contents,
          tools,
          allowTools,
          systemPrompt: note
            ? `${systemPrompt}\n\n## Now\n${note}`
            : systemPrompt
        }),
      callTool: async (call) => {
        if (!allowed.has(call.name)) {
          throw new Error(`Unknown tool: ${call.name}`);
        }
        const loading = SNAPSHOT_TOOLS.has(call.name)
          ? await waitForSceneAssets()
          : 0;
        const blocks = await callToolAsMCPContent(call.name, call.args || {}, {
          currentUser,
          readOnly: session().mcpReadOnly,
          omitPersistence: true
        });
        if (loading) {
          blocks.push({
            type: 'text',
            text: `${loading} models or textures were still loading: grey outline boxes in the picture are models on their way, not missing ones.`
          });
        }
        return shrinkImageBlocks(blocks);
      }
    });
    if (!isCurrent()) return;

    const { stopReason, steps, toolCalls, toolErrors, tokens, workMs, error } =
      outcome;
    // The next request brings its own scene and picture: keep only the words
    // of this one, so an old scene never contradicts the current one.
    const kept = [...outcome.contents];
    kept[history.length] = userTurn(text);
    patchSession({ agentContents: fitTranscript(kept, { maxImages: 1 }) });

    if (error) {
      console.error('Console agent step failed:', error);
      const reason =
        error.message && error.message.toLowerCase() !== 'internal'
          ? error.message
          : 'the assistant could not be reached.';
      addMessage({
        role: 'assistant',
        content: `Sorry, I hit an error: ${reason}`,
        isRecoverable: true
      });
      posthog.capture('$ai_generation', {
        $ai_model: modelId,
        $ai_provider: 'vertexai',
        $ai_trace_id: conversationId,
        $ai_input: [{ role: 'user', content: text }],
        $ai_is_error: true,
        $ai_error: error.code || error.name || 'unknown',
        ai_outcome: 'error',
        ai_step: 'agent',
        ai_run_id: runId
      });
    } else if (STOP_NOTES[stopReason]) {
      addMessage({ role: 'assistant', content: STOP_NOTES[stopReason] });
    }

    const summary = {
      steps,
      toolCalls,
      toolErrors,
      stopReason,
      workMs,
      undoIdBefore,
      undoIdAfter: lastUndoId()
    };
    addMessage({ type: 'agentRun', id: uid(), ...summary });
    addMessage({ type: 'rating', id: uid(), isRated: false });
    logEntry({
      type: 'end',
      runId,
      ...summary,
      tokens,
      ...(error ? { error: error.message || String(error) } : {})
    });
    posthog.capture('ai_agent_run', {
      $ai_trace_id: conversationId,
      ai_run_id: runId,
      ai_stop_reason: stopReason,
      ai_steps: steps,
      ai_tool_calls: toolCalls,
      ai_tool_errors: toolErrors,
      ai_tokens: tokens,
      ai_work_ms: workMs,
      ai_user_prompt: text
    });
  } catch (error) {
    // Setting the run up failed (reading the scene, building the prompt).
    console.error('Console agent failed:', error);
    addMessage({
      role: 'assistant',
      content: 'Sorry, I encountered an error. Please try again.',
      isRecoverable: true
    });
  } finally {
    if (isCurrent()) {
      activeRun = null;
      patchSession({ isLoading: false });
    }
  }
}

/** How many edits "Undo all" would take back; 0 once the user has gone on. */
export function undoableEdits(run) {
  const undos = undoStack();
  const top = undos.at(-1)?.id ?? 0;
  if (top <= run.undoIdBefore || top > run.undoIdAfter) return 0;
  return undos.filter((cmd) => cmd.id > run.undoIdBefore).length;
}

/** Take back everything since the run started. */
export function undoRun(run) {
  if (!undoableEdits(run)) return 0;
  let steps = 0;
  while (lastUndoId() > run.undoIdBefore) {
    const before = undoStack().length;
    AFRAME.INSPECTOR.undo();
    // Undo is refused while playing.
    if (undoStack().length === before) break;
    steps++;
  }
  return steps;
}

/** What `/log` downloads: requests, steps, tool calls and how runs ended. */
export function buildAgentLog() {
  return {
    build: typeof VERSION !== 'undefined' ? VERSION : null,
    exportedAt: new Date().toISOString(),
    entries: session().agentLog
  };
}
