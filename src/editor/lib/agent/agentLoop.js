/**
 * The agent loop: ask the model, run the tools it calls, show it the results,
 * until it answers without calling a tool or a limit is reached.
 *
 * Knows nothing of the editor, Gemini's transport or the UI: they come in as
 * functions, so the rules here are unit tested on their own.
 */
import {
  fitTranscript,
  functionCallsOf,
  MAX_TURN_PARTS,
  modelTurn,
  resultPart,
  textOf
} from './agentContents.js';

export const DEFAULT_LIMITS = {
  // Model calls that may use tools; the closing summary comes on top.
  maxSteps: 25,
  // Time spent working. Waiting for the user to answer a dialog is not work.
  maxMs: 6 * 60 * 1000,
  // Input and output tokens over all steps.
  maxTokens: 2000000,
  // The same call with the same arguments failing this often ends the run.
  maxSameFailure: 3,
  // The same tool failing with the exact same error (even with tweaked args).
  maxSameError: 4
};

const WRAP_UP = {
  dailyLimit:
    "The user's assistant steps for today are used up and you cannot call tools now. Say briefly what is done and what is not. Do not claim anything you have not checked. The user can carry on once they have more steps.",
  limit:
    'You have reached the limit for one run and cannot call tools now. Say briefly what is done, what is not, and what you would do next. Do not claim anything you have not checked. The user can press Continue.',
  oversized:
    'You keep asking for too many tool calls in one reply, so none of the last ones ran and tools are off now. Say briefly what is done and what is not. Do not claim anything you have not checked. The user can press Continue.',
  stuck:
    'The same tool call keeps failing, so tools are off now. Say briefly what is done, what failed and with which error, and what the user could change. Do not claim anything you have not checked.'
};

const TRANSIENT_ERROR_RE = /still loading|not ready|timed out/i;

function stableStringify(value) {
  if (!value || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.keys(value)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`);
  return `{${entries.join(',')}}`;
}

class AbortedError extends Error {}

/** Settle with `promise`, or throw at once when the user stops the run. */
function orAborted(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new AbortedError());
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new AbortedError());
    signal.addEventListener('abort', onAbort, { once: true });
    promise
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/**
 * @param {object} options
 * @param {object[]} options.contents   Transcript ending in the user's request.
 * @param {(step: { contents, allowTools, note, step }) => Promise<{ content, usage, finishReason, isNextLast? }>} options.sendStep
 *   `step` counts from 1. `isNextLast`: only one more will be answered, so the
 *   loop uses it for the closing summary.
 * @param {(call, opts: { signal }) => Promise<object[]>} options.callTool  Returns MCP content blocks; throws on failure.
 * @param {(call) => Promise<boolean>} [options.approve]  Ask the user before a call; false declines it.
 * @param {(event) => void} [options.onEvent]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<{ contents, stopReason, steps, toolCalls, toolErrors, tokens, workMs, error? }>}
 *   `stopReason`: done | limit | dailyLimit | stuck | empty | truncated | stopped | error.
 *   `contents` always ends in a model turn, so the next request can follow it.
 */
export async function runAgentLoop({
  contents: initial,
  sendStep,
  callTool,
  approve = async () => true,
  onEvent = () => {},
  signal,
  limits: customLimits = {},
  now = () => Date.now()
}) {
  const limits = { ...DEFAULT_LIMITS, ...customLimits };
  const contents = [...initial];
  const failures = new Map();
  const errorCounts = new Map();
  const startedAt = now();
  let waitedMs = 0;
  let steps = 0;
  let toolCalls = 0;
  let toolErrors = 0;
  let tokens = 0;
  let emptyTurns = 0;
  let oversizedTurns = 0;
  let retryNote = '';
  let isNextLast = false;

  const workMs = () => now() - startedAt - waitedMs;
  const finish = (stopReason, extra = {}) => {
    if (contents[contents.length - 1]?.role !== 'model') {
      contents.push(modelTurn(`[The run ended here: ${stopReason}.]`));
    }
    return {
      contents,
      stopReason,
      steps,
      toolCalls,
      toolErrors,
      tokens,
      workMs: workMs(),
      ...extra
    };
  };

  const step = async ({ allowTools, note = '' }) => {
    const stepStartedAt = now();
    const reply = await orAborted(
      sendStep({
        contents: fitTranscript(contents),
        allowTools,
        note,
        step: steps + 1
      }),
      signal
    );
    steps++;
    isNextLast = !!reply.isNextLast;
    const usage = reply.usage || {};
    tokens +=
      (usage.promptTokenCount || 0) +
      (usage.candidatesTokenCount || 0) +
      (usage.thoughtsTokenCount || 0);
    const calls = allowTools ? functionCallsOf(reply.content) : [];
    const text = textOf(reply.content);
    onEvent({
      type: 'step',
      step: steps,
      text,
      calls,
      usage,
      finishReason: reply.finishReason,
      ms: now() - stepStartedAt
    });
    return {
      content: reply.content,
      calls,
      text,
      finishReason: reply.finishReason
    };
  };

  const wrapUp = async (stopReason, note = WRAP_UP[stopReason]) => {
    try {
      const { content, text } = await step({
        allowTools: false,
        note
      });
      if (text) contents.push(content);
    } catch (error) {
      if (error instanceof AbortedError) return finish('stopped');
      // The work is done and shown; only the summary is missing.
      console.error('agent: closing summary failed:', error);
    }
    return finish(stopReason);
  };

  /** Run one call; returns its result part and whether the run is stuck. */
  const runCall = async (call) => {
    const startedCallAt = now();
    const key = `${call.name}:${stableStringify(call.args || {})}`;
    toolCalls++;
    onEvent({ type: 'toolStart', call });
    try {
      const askedAt = now();
      let approved;
      try {
        approved = await orAborted(approve(call), signal);
      } finally {
        waitedMs += now() - askedAt;
      }
      if (!approved) {
        throw new Error(
          'The user declined this. Do not try it again unless they ask for it.'
        );
      }
      // Not raced against the abort: a tool that has begun changing the scene
      // is let finish, so the undo history is whole. `signal` lets pre-flight
      // waits (like waiting for models to load) stop promptly before mutating.
      const blocks = await callTool(call, { signal });
      failures.delete(key);
      for (const errKey of errorCounts.keys()) {
        if (errKey.startsWith(`${call.name}:`)) errorCounts.delete(errKey);
      }
      onEvent({
        type: 'toolEnd',
        call,
        ok: true,
        blocks,
        ms: now() - startedCallAt
      });
      return { part: resultPart(call, { blocks }), stuck: false };
    } catch (error) {
      const aborted =
        error instanceof AbortedError ||
        (!!signal?.aborted && error?.name === 'AbortError');
      const rawMessage = error?.message || String(error);
      let message = aborted ? 'Not run: the user stopped the run.' : rawMessage;
      let stuck = false;
      if (!aborted) {
        toolErrors++;
        const count = (failures.get(key) || 0) + 1;
        failures.set(key, count);
        const errKey = `${call.name}:${rawMessage.slice(0, 200)}`;
        const sameErrorCount = TRANSIENT_ERROR_RE.test(rawMessage)
          ? 0
          : (errorCounts.get(errKey) || 0) + 1;
        if (sameErrorCount) errorCounts.set(errKey, sameErrorCount);
        onEvent({
          type: 'toolEnd',
          call,
          ok: false,
          error: message,
          ms: now() - startedCallAt
        });
        if (count > 1) {
          message += `\n(This exact call has now failed ${count} times. Change the arguments or the approach.)`;
        } else if (sameErrorCount > 1) {
          message += `\n(${call.name} has failed ${sameErrorCount} times with this same error. Check the schema or change approach.)`;
        }
        stuck =
          count >= limits.maxSameFailure ||
          sameErrorCount >= limits.maxSameError;
      } else {
        onEvent({
          type: 'toolEnd',
          call,
          ok: false,
          error: message,
          ms: now() - startedCallAt
        });
      }
      return { part: resultPart(call, { error: message }), stuck };
    }
  };

  try {
    for (;;) {
      if (signal?.aborted) return finish('stopped');
      if (isNextLast) return await wrapUp('dailyLimit');
      if (
        steps >= limits.maxSteps ||
        workMs() >= limits.maxMs ||
        tokens >= limits.maxTokens
      ) {
        return await wrapUp('limit');
      }
      const { content, calls, text, finishReason } = await step({
        allowTools: true,
        note: retryNote
      });
      retryNote = '';

      if (!calls.length && !text) {
        // Gemini sometimes spends its output on thinking, or malforms a call.
        if (++emptyTurns > 1) return finish('empty');
        retryNote =
          finishReason === 'MALFORMED_FUNCTION_CALL'
            ? 'Your previous tool call was malformed and could not be parsed. Retry with valid JSON arguments matching the tool schema, or answer in text.'
            : 'Your previous reply was empty. Either call a tool to continue or give a short text answer.';
        continue;
      }
      emptyTurns = 0;
      // The proxy refuses such a turn, and model turns cannot be trimmed, so it
      // must not enter the transcript. Nothing ran yet: ask for less.
      if (content.parts.length > MAX_TURN_PARTS) {
        if (++oversizedTurns > 1) {
          return await wrapUp('limit', WRAP_UP.oversized);
        }
        retryNote = `Your previous reply had ${calls.length} tool calls and none of them ran: the most in one reply is ${MAX_TURN_PARTS - 14}. Use the batch tools (entityCreateBatch, entityUpdateBatch) or fewer calls at a time.`;
        continue;
      }
      oversizedTurns = 0;
      contents.push(content);
      if (!calls.length) {
        return finish(finishReason === 'MAX_TOKENS' ? 'truncated' : 'done');
      }

      const parts = [];
      let stuck = false;
      for (const call of calls) {
        if (signal?.aborted || stuck) {
          parts.push(
            resultPart(call, { error: 'Not run: the run was ended first.' })
          );
          continue;
        }
        const outcome = await runCall(call);
        parts.push(outcome.part);
        stuck = outcome.stuck;
      }
      contents.push({ role: 'user', parts });
      if (stuck && !signal?.aborted) return await wrapUp('stuck');
    }
  } catch (error) {
    if (error instanceof AbortedError) return finish('stopped');
    return finish('error', { error });
  }
}
