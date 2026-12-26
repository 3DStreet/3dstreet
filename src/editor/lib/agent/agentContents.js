/**
 * The Console agent's transcript, in Gemini's `contents` shape.
 *
 * The transcript is sent whole on every step, so it is kept within a budget
 * here. Rules the API holds us to:
 *   - a model turn goes back exactly as it came (thought signatures);
 *   - every function call is answered, all in the next user turn, in order.
 * So only our own turns (tool results, earlier requests) are ever trimmed.
 */

export const MAX_RESULT_CHARS = 60000;
export const MAX_TRANSCRIPT_CHARS = 200000;
export const MAX_TRANSCRIPT_IMAGES = 4;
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
  JSON.stringify(value, (key, v) => (key === 'inlineData' ? undefined : v));

/** Characters the transcript costs, images apart (as the server counts). */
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

const stubResults = (content) => ({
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
          output: `${output.slice(0, 200)}… [older result cut to save space; call the tool again if you need it]`
        }
      }
    };
  })
});

/**
 * A copy of the transcript that fits the budget. In order: older pictures go,
 * then the text of older tool results, then whole earlier requests. The
 * current request and the last results always stay.
 */
export function fitTranscript(
  contents,
  { maxChars = MAX_TRANSCRIPT_CHARS, maxImages = MAX_TRANSCRIPT_IMAGES } = {}
) {
  const out = trimImages(contents, maxImages);
  let chars = transcriptChars(out);
  const results = out
    .map((content, index) => (isResultTurn(content) ? index : -1))
    .filter((index) => index >= 0)
    .slice(0, -KEEP_RECENT_RESULTS);
  for (const index of results) {
    if (chars <= maxChars) return out;
    const before = transcriptChars(out[index]);
    out[index] = stubResults(out[index]);
    chars -= before - transcriptChars(out[index]);
  }
  while (chars > maxChars) {
    const next = out.findIndex(
      (content, index) =>
        index > 0 && content.role === 'user' && !isResultTurn(content)
    );
    if (next === -1) break;
    out.splice(0, next);
    chars = transcriptChars(out);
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
