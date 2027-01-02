/**
 * The Console agent on OpenAI's Responses API (ai-chat-proxy.js).
 *
 * The browser keeps one transcript shape, Gemini's `contents`, for every
 * provider; this translates it on the way out and the reply on the way back.
 * What Gemini's shape has no place for rides in a part's `openai` field, which
 * the browser returns unchanged like a thought signature:
 *   - `{ openai: { reasoning: { id, encrypted_content } } }`, a part of its own;
 *   - `openai.phase` on a text part;
 *   - `openai.arguments` on a function call whose JSON we would not write the
 *     same way, so the replayed prefix stays identical (prompt cache).
 *
 * Requests are stateless (`store: false`): OpenAI keeps no conversation.
 */
const crypto = require('crypto');

const RESPONSES_URL = 'https://api.openai.com/v1/responses';
// Reasoning counts as output. OpenAI advises room for at least 25,000.
const MAX_OUTPUT_TOKENS = 25000;
const REASONING_EFFORT = 'medium';
// Give up before the function does (120 s), so the user's step is refunded.
const TIMEOUT_MS = 110000;

const imageItem = ({ mimeType, data }) => ({
  type: 'input_image',
  image_url: `data:${mimeType};base64,${data}`,
  detail: 'auto'
});

/** A tool result as text, or text and pictures. */
function toolOutput({ response = {}, parts = [] }) {
  const { output, error, note, ...rest } = response;
  const text =
    [
      error && `Error: ${error}`,
      output,
      note,
      Object.keys(rest).length && JSON.stringify(rest)
    ]
      .filter(Boolean)
      .map((line) => (typeof line === 'string' ? line : JSON.stringify(line)))
      .join('\n') || 'done';
  if (!parts.length) return text;
  return [
    { type: 'input_text', text },
    ...parts.map(({ inlineData }) => imageItem(inlineData))
  ];
}

/** Sanitized `contents` (ai-chat-contents.js) as Responses `input` items. */
function toInput(contents, systemInstruction) {
  // Not `instructions`: from GPT-6.2 on those are never billed as cached.
  const input = systemInstruction
    ? [{ role: 'developer', content: systemInstruction }]
    : [];
  for (const { role, parts } of contents) {
    if (role === 'user') {
      const message = [];
      for (const part of parts) {
        if (part.functionResponse) {
          input.push({
            type: 'function_call_output',
            call_id: part.functionResponse.id,
            output: toolOutput(part.functionResponse)
          });
        } else if (part.inlineData) {
          message.push(imageItem(part.inlineData));
        } else if (part.text) {
          message.push({ type: 'input_text', text: part.text });
        }
      }
      if (message.length) input.push({ role: 'user', content: message });
      continue;
    }
    for (const { text, functionCall, openai = {} } of parts) {
      if (openai.reasoning) {
        input.push({ type: 'reasoning', summary: [], ...openai.reasoning });
      } else if (functionCall) {
        // No item `id`: with one, OpenAI insists on the reasoning before it,
        // which ai-chat-contents.js may have dropped for size.
        input.push({
          type: 'function_call',
          call_id: functionCall.id,
          name: functionCall.name,
          arguments: openai.arguments ?? JSON.stringify(functionCall.args)
        });
      } else if (text) {
        input.push({
          role: 'assistant',
          content: text,
          ...(openai.phase ? { phase: openai.phase } : {})
        });
      }
    }
  }
  return input;
}

/** `sanitizeTools` output as Responses function tools. */
const toTools = (tools) =>
  (tools || [])
    .flatMap((tool) => tool.functionDeclarations)
    .map(({ name, description, parametersJsonSchema }) => ({
      type: 'function',
      name,
      description,
      parameters: parametersJsonSchema || { type: 'object', properties: {} },
      // Strict mode would make every optional argument required.
      strict: false
    }));

function buildRequest({
  model,
  contents,
  systemInstruction,
  tools,
  allowTools = true,
  uid
}) {
  const functionTools = toTools(tools);
  return {
    model,
    input: toInput(contents, systemInstruction),
    ...(functionTools.length
      ? {
          tools: functionTools,
          // Off by choice, not by leaving them out: they are cached.
          tool_choice: allowTools ? 'auto' : 'none'
        }
      : {}),
    reasoning: { effort: REASONING_EFFORT },
    max_output_tokens: MAX_OUTPUT_TOKENS,
    store: false,
    // Lets OpenAI point out an abusive account to us, without saying who it is.
    safety_identifier: crypto
      .createHash('sha256')
      .update(`3dstreet:${uid}`)
      .digest('hex')
  };
}

const INCOMPLETE_REASONS = {
  max_output_tokens: 'MAX_TOKENS',
  content_filter: 'SAFETY'
};

/** A Responses reply as `{ content, usage, finishReason }` in Gemini's terms. */
function fromResponse(response) {
  const parts = [];
  let isMalformed = false;
  let isRefusal = false;
  for (const item of response.output || []) {
    if (item.type === 'reasoning') {
      if (!item.encrypted_content) continue;
      const { id, encrypted_content } = item;
      parts.push({ openai: { reasoning: { id, encrypted_content } } });
    } else if (item.type === 'message') {
      const text = (item.content || [])
        .map((c) => (c.type === 'refusal' ? c.refusal : c.text) || '')
        .join('');
      if ((item.content || []).some((c) => c.type === 'refusal')) {
        isRefusal = true;
      }
      if (!text) continue;
      parts.push({
        text,
        ...(item.phase ? { openai: { phase: item.phase } } : {})
      });
    } else if (item.type === 'function_call') {
      // Cut off by the output limit: never run half a call.
      if (item.status === 'incomplete') continue;
      let args;
      try {
        args = JSON.parse(item.arguments || '{}');
      } catch {
        args = null;
      }
      if (!args || typeof args !== 'object' || Array.isArray(args)) {
        isMalformed = true;
        continue;
      }
      parts.push({
        functionCall: { name: item.name, args, id: item.call_id },
        ...(JSON.stringify(args) === item.arguments
          ? {}
          : { openai: { arguments: item.arguments || '{}' } })
      });
    }
  }

  const reason = response.incomplete_details?.reason;
  let finishReason = 'STOP';
  if (response.status === 'incomplete') {
    finishReason =
      INCOMPLETE_REASONS[reason] || String(reason || 'OTHER').toUpperCase();
  } else if (isMalformed) {
    finishReason = 'MALFORMED_FUNCTION_CALL';
  } else if (isRefusal) {
    finishReason = 'REFUSAL';
  }

  const usage = response.usage;
  const reasoningTokens = usage?.output_tokens_details?.reasoning_tokens || 0;
  return {
    // One bad call spoils the turn: the loop asks the model for it again.
    content: { role: 'model', parts: isMalformed ? [] : parts },
    finishReason,
    usage: usage
      ? {
          promptTokenCount: usage.input_tokens,
          cachedContentTokenCount:
            usage.input_tokens_details?.cached_tokens || 0,
          // Part of promptTokenCount too, billed above the input price.
          cacheWriteTokenCount:
            usage.input_tokens_details?.cache_write_tokens || 0,
          candidatesTokenCount: usage.output_tokens - reasoningTokens,
          thoughtsTokenCount: reasoningTokens,
          totalTokenCount: usage.total_tokens
        }
      : null
  };
}

/** One model call. Throws with `code` set when OpenAI gives no answer. */
async function callOpenAI({ apiKey, fetchImpl = fetch, ...request }) {
  const reply = await fetchImpl(RESPONSES_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(buildRequest(request)),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const body = await reply.json().catch(() => null);
  if (!reply.ok || !body || body.error || body.status === 'failed') {
    const error = new Error(
      body?.error?.message || `OpenAI answered HTTP ${reply.status}`
    );
    error.code = body?.error?.code || body?.error?.type || reply.status;
    throw error;
  }
  return fromResponse(body);
}

module.exports = { buildRequest, callOpenAI, fromResponse, toInput };
