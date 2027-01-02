/**
 * The Console agent's transcript, in Gemini's `contents` shape with every
 * provider (public/functions/ai-chat-openai.js translates it for OpenAI).
 *
 * The transcript is sent whole on every step, so it is kept within a budget
 * here. Rules the API holds us to:
 *   - a model turn goes back exactly as it came (its reasoning state);
 *   - every function call is answered, all in the next user turn, in order.
 * So only our own turns (tool results, earlier requests) are ever trimmed.
 */

export const MAX_RESULT_CHARS = 60000;
export const MAX_TRANSCRIPT_CHARS = 200000;
export const MAX_TRANSCRIPT_IMAGES = 4;
// The proxy refuses a transcript over 400 turns, or a turn over 64 parts
// (public/functions/ai-chat-contents.js). Stay below both: a refused
// transcript is refused again on every later request.
export const MAX_TRANSCRIPT_TURNS = 300;
export const MAX_TURN_PARTS = 64;
const STUB_OVER_CHARS = 600;
const KEEP_RECENT_RESULTS = 2;

export const userTurn = (text, image = null) => ({
  role: 'user',
  parts: [...(image ? [{ inlineData: image }] : []), { text }]
});

export const modelTurn = (text) => ({ role: 'model', parts: [{ text }] });

export const functionCallsOf = (content) =>
  (content?.parts || []).map((part) => part.functionCall).filter(Boolean);

export const textOf = (content) =>
  (content?.parts || [])
    .filter((part) => typeof part.text === 'string' && !part.thought)
    .map((part) => part.text)
    .join('')
    .trim();

const isResultTurn = (content) =>
  content.role === 'user' && content.parts.some((p) => p.functionResponse);

/**
 * The conversation as words only, for carrying on with another model: one
 * model's calls and reasoning state mean nothing to the next, or are refused.
 * Each request brings the current scene, so no result is missed.
 */
export function wordsOnly(contents) {
  const out = [];
  for (const content of contents) {
    const text = textOf(content);
    if (!text) continue;
    const last = out.at(-1);
    if (last?.role === content.role) last.parts[0].text += `\n\n${text}`;
    else out.push({ role: content.role, parts: [{ text }] });
  }
  return out;
}

/**
 * The answer to one function call. `blocks` is what `callToolAsMCPContent`
 * returned (MCP text and image blocks), or null with `error` set.
 */
export function resultPart(call, { blocks = [], error = null }) {
  let text = blocks
    .filter((block) => block.type === 'text' && block.text)
    .map((block) => block.text)
    .join('\n');
  if (text.length > MAX_RESULT_CHARS) {
    text = `${text.slice(0, MAX_RESULT_CHARS)}\n[cut: ${text.length} characters in all. Ask for less: getEntity or getEntities with the ids you need.]`;
  }
  const images = blocks
    .filter((block) => block.type === 'image')
    .map(({ mimeType, data }) => ({ inlineData: { mimeType, data } }));
  return {
    functionResponse: {
      name: call.name,
      ...(call.id ? { id: call.id } : {}),
      response: error ? { error } : { output: text || 'done' },
      ...(images.length ? { parts: images } : {})
    }
  };
}

const withoutImages = (value) =>
  JSON.stringify(value, (key, v) =>
    key === 'inlineData' || key === 'encrypted_content' ? undefined : v
  );

/** Characters the transcript costs, as the server counts: no images and no
 * encrypted reasoning. */
export const transcriptChars = (contents) => withoutImages(contents).length;

function trimImages(contents, maxImages) {
  let left = maxImages;
  const out = [];
  for (let i = contents.length - 1; i >= 0; i--) {
    const content = contents[i];
    if (content.role !== 'user') {
      out.unshift(content);
      continue;
    }
    const parts = content.parts.map((part) => {
      if (part.inlineData) {
        return left-- > 0 ? part : { text: '[earlier picture removed]' };
      }
      const { functionResponse } = part;
      if (!functionResponse?.parts) return part;
      const kept = functionResponse.parts.filter(() => left-- > 0);
      if (kept.length === functionResponse.parts.length) return part;
      const { parts: _images, ...rest } = functionResponse;
      return {
        ...part,
        functionResponse: {
          ...rest,
          response: {
            ...functionResponse.response,
            note: 'Older picture removed. Capture again if you need to see it.'
          },
          ...(kept.length ? { parts: kept } : {})
        }
      };
    });
    out.unshift({ ...content, parts });
  }
  return out;
}

const stubResults = (content, maxOutput = 200) => ({
  ...content,
  parts: content.parts.map((part) => {
    const { functionResponse } = part;
    const output = functionResponse?.response?.output;
    if (typeof output !== 'string' || output.length <= STUB_OVER_CHARS) {
      return part;
    }
    return {
      ...part,
      functionResponse: {
        ...functionResponse,
        response: {
          output: `${output.slice(0, maxOutput)}… [older result cut to save space; call the tool again if you need it]`
        }
      }
    };
  })
});

/** Remove the oldest request and its answer; false if only one is left. */
function dropOldestRequest(contents) {
  const next = contents.findIndex(
    (content, index) =>
      index > 0 && content.role === 'user' && !isResultTurn(content)
  );
  if (next === -1) return false;
  contents.splice(0, next);
  return true;
}

const INITIAL_SCENE_MARKER = '\n\nUser request: ';

/** Drop the stale initial scene dump on `contents[0]` if we are tight on space. */
function trimInitialScene(content) {
  let changed = false;
  const parts = content.parts.map((part) => {
    if (
      typeof part.text !== 'string' ||
      !part.text.startsWith('Scene now:\n')
    ) {
      return part;
    }
    const idx = part.text.indexOf(INITIAL_SCENE_MARKER);
    if (idx === -1 || idx < 2000) return part;
    changed = true;
    return {
      text: `[Initial scene snapshot omitted to fit context; use read tools for current state.]${part.text.slice(idx)}`
    };
  });
  return changed ? { ...content, parts } : content;
}

/** Trim oversized outputs inside a single result turn so it fits `budget`. */
function shrinkResultTurn(content, budget) {
  const outputs = content.parts.filter(
    (part) => typeof part.functionResponse?.response?.output === 'string'
  );
  if (!outputs.length) return content;
  const perPart = Math.max(400, Math.floor(budget / outputs.length));
  return {
    ...content,
    parts: content.parts.map((part) => {
      const { functionResponse } = part;
      const output = functionResponse?.response?.output;
      if (typeof output !== 'string' || output.length <= perPart) return part;
      return {
        ...part,
        functionResponse: {
          ...functionResponse,
          response: {
            output: `${output.slice(0, perPart)}\n[cut to fit context: ${output.length} characters in all. Ask for fewer entities or smaller reads.]`
          }
        }
      };
    })
  };
}

/**
 * A copy of the transcript that fits the budget. In order: older pictures go,
 * then whole earlier requests while there are too many turns, then the text of
 * older tool results, then more whole earlier requests, and finally (within a
 * single huge run) the stale initial scene snapshot and oversized recent tool
 * results.
 */
export function fitTranscript(
  contents,
  {
    maxChars = MAX_TRANSCRIPT_CHARS,
    maxImages = MAX_TRANSCRIPT_IMAGES,
    maxTurns = MAX_TRANSCRIPT_TURNS
  } = {}
) {
  const out = trimImages(contents, maxImages);
  while (out.length > maxTurns && dropOldestRequest(out));
  let chars = transcriptChars(out);
  const allResults = out
    .map((content, index) => (isResultTurn(content) ? index : -1))
    .filter((index) => index >= 0);
  const olderResults = allResults.slice(0, -KEEP_RECENT_RESULTS);
  for (const index of olderResults) {
    if (chars <= maxChars) return out;
    const before = transcriptChars(out[index]);
    out[index] = stubResults(out[index]);
    chars -= before - transcriptChars(out[index]);
  }
  while (chars > maxChars) {
    if (!dropOldestRequest(out)) break;
    chars = transcriptChars(out);
  }
  // Single-run overflow: drop the stale initial scene dump once tools have run,
  // then stub earlier kept results, and finally trim the latest result turn.
  if (chars > maxChars && out.length > 1) {
    out[0] = trimInitialScene(out[0]);
    chars = transcriptChars(out);
  }
  if (chars > maxChars) {
    const recentResults = out
      .map((content, index) => (isResultTurn(content) ? index : -1))
      .filter((index) => index >= 0);
    for (const index of recentResults.slice(0, -1)) {
      if (chars <= maxChars) return out;
      const before = transcriptChars(out[index]);
      out[index] = stubResults(out[index]);
      chars -= before - transcriptChars(out[index]);
    }
    const lastResult = recentResults.at(-1);
    if (chars > maxChars && lastResult !== undefined) {
      const otherChars = chars - transcriptChars(out[lastResult]);
      const budget = Math.max(1000, maxChars - otherChars - 1000);
      out[lastResult] = shrinkResultTurn(out[lastResult], budget);
    }
  }
  return out;
}

const OUTLINE_MAX_ENTITIES = 150;
export const MAX_SCENE_CHARS = 60000;

/**
 * The scene for the first turn: whole when it is small enough, else an
 * outline the agent can look into with its read tools.
 */
export function describeScene(data) {
  const json = JSON.stringify(data);
  if (json.length <= MAX_SCENE_CHARS) return json;
  const lines = [];
  let total = 0;
  const visit = (node, depth) => {
    if (!node || typeof node !== 'object') return;
    total++;
    if (lines.length < OUTLINE_MAX_ENTITIES && depth <= 2) {
      const components = node.components || {};
      lines.push(
        JSON.stringify({
          id: node.id,
          name: node['data-layer-name'],
          depth,
          mixin: node.mixin,
          position: components.position,
          components: Object.keys(components).slice(0, 8),
          children: node.children?.length || undefined
        })
      );
    }
    (node.children || []).forEach((child) => visit(child, depth + 1));
  };
  (Array.isArray(data) ? data : [data]).forEach((node) => visit(node, 0));
  return `The scene is large (${total} entities), so this is an outline (${lines.length} listed). Read details with getEntity, getEntities or getManagedStreet.\n${lines.join('\n')}`;
}
