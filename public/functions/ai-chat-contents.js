/**
 * Input rules for the Editor AI chat proxy (ai-chat-proxy.js): what a client
 * may send to the model. Pure, so it is unit tested without Firebase.
 *
 * The agent loop (src/editor/lib/agent/) runs in the browser, because the
 * tools act on the live scene. The browser therefore holds the transcript and
 * sends it back whole on every step. It is untrusted: parts are rebuilt from a
 * whitelist. `fileData` in particular must never pass, since it would have
 * our service account read any Cloud Storage URI the caller names.
 */

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp'
]);
// One downscaled JPEG is ~50-150KB of base64; 400k chars is ~300KB decoded.
const MAX_IMAGE_CHARS = 400000;
const MAX_IMAGES = 6;
const MAX_CONTENTS = 400;
const MAX_PARTS = 64;
// Encrypted reasoning is opaque and OpenAI refuses what it did not write, so it
// is not counted as characters; over this, the oldest is left out.
const MAX_REASONING_CHARS = 400000;

const isObject = (value) =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** `{ mimeType, data }` if it is an image we accept, else null. */
function sanitizeImage(image) {
  if (!isObject(image)) return null;
  const { mimeType, data } = image;
  if (
    !ALLOWED_IMAGE_MIME_TYPES.has(mimeType) ||
    typeof data !== 'string' ||
    !data ||
    data.length > MAX_IMAGE_CHARS ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(data)
  ) {
    return null;
  }
  return { mimeType, data };
}

// The JSON Schema subset passed through in `parametersJsonSchema`. Vertex AI
// accepts standard JSON Schema here (unlike legacy OpenAPI `parameters`, which
// rejects empty `properties: {}` on OBJECT, `oneOf`, and non-string `enum`).
const ALLOWED_SCHEMA_KEYS = new Set([
  'type',
  'description',
  'properties',
  'required',
  'items',
  'enum',
  'format',
  'nullable',
  'oneOf',
  'anyOf',
  'minItems',
  'maxItems',
  'minimum',
  'maximum',
  'additionalProperties'
]);

/**
 * Rebuild a tool parameter schema from our allowed JSON Schema subset:
 *   - `optionalProperties` (older Firebase AI Logic clients) becomes `required`;
 *   - `oneOf` / `anyOf` branches, `properties` and `items` are sanitized
 *     recursively, preserving unions, non-string enums and empty objects.
 */
function sanitizeSchema(schema) {
  if (!schema || typeof schema !== 'object') return schema;

  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (ALLOWED_SCHEMA_KEYS.has(k)) out[k] = v;
  }

  for (const unionKey of ['oneOf', 'anyOf']) {
    if (Array.isArray(out[unionKey])) {
      out[unionKey] = out[unionKey].map((branch) => sanitizeSchema(branch));
    }
  }

  if (out.properties && typeof out.properties === 'object') {
    const props = {};
    for (const [k, v] of Object.entries(out.properties)) {
      props[k] = sanitizeSchema(v);
    }
    out.properties = props;

    // If the source used `optionalProperties` instead of `required`, derive
    // `required` from it (unless the schema already specified required).
    if (!out.required && Array.isArray(schema.optionalProperties)) {
      const optional = new Set(schema.optionalProperties);
      const required = Object.keys(props).filter((k) => !optional.has(k));
      if (required.length) out.required = required;
    }
  }

  if (out.items) out.items = sanitizeSchema(out.items);
  return out;
}

/** Function declarations only: no search, retrieval or other billed tool. */
function sanitizeTools(tools) {
  if (!Array.isArray(tools)) return undefined;
  const sanitized = tools
    .map((tool) => ({
      functionDeclarations: (tool?.functionDeclarations || []).map((fd) => {
        const rawSchema = fd.parametersJsonSchema || fd.parameters;
        return {
          name: fd.name,
          description: fd.description,
          ...(rawSchema ? { parametersJsonSchema: sanitizeSchema(rawSchema) } : {})
        };
      })
    }))
    .filter((tool) => tool.functionDeclarations.length);
  return sanitized.length ? sanitized : undefined;
}

/** What an OpenAI turn carries beside Gemini's shape (ai-chat-openai.js). */
function sanitizeOpenAI(openai, takeReasoning) {
  if (!isObject(openai)) return null;
  const { reasoning, phase, arguments: args } = openai;
  if (isObject(reasoning)) {
    const { id, encrypted_content } = reasoning;
    return typeof id === 'string' &&
      typeof encrypted_content === 'string' &&
      takeReasoning(encrypted_content)
      ? { reasoning: { id, encrypted_content } }
      : null;
  }
  if (phase === 'commentary' || phase === 'final_answer') return { phase };
  return typeof args === 'string' ? { arguments: args } : null;
}

/** Rebuild one part; null if there is nothing in it we pass on. */
function sanitizePart(part, takeImage, isModel, takeReasoning) {
  if (!isObject(part)) return null;
  const out = {};
  if (isModel && takeReasoning) {
    const openai = sanitizeOpenAI(part.openai, takeReasoning);
    if (openai) out.openai = openai;
  }
  if (typeof part.text === 'string') {
    out.text = part.text;
    if (isModel && part.thought === true) out.thought = true;
  } else if (isObject(part.functionCall)) {
    const { name, args, id } = part.functionCall;
    if (typeof name !== 'string' || !name) return null;
    out.functionCall = { name, args: isObject(args) ? args : {} };
    if (typeof id === 'string' && id) out.functionCall.id = id;
  } else if (isObject(part.functionResponse)) {
    const { name, response, id, parts } = part.functionResponse;
    if (typeof name !== 'string' || !name) return null;
    out.functionResponse = {
      name,
      response: isObject(response) ? response : {}
    };
    if (typeof id === 'string' && id) out.functionResponse.id = id;
    const images = (Array.isArray(parts) ? parts : [])
      .map((p) => takeImage(p?.inlineData))
      .filter(Boolean)
      .map((inlineData) => ({ inlineData }));
    if (images.length) out.functionResponse.parts = images;
  } else if (part.inlineData) {
    const inlineData = takeImage(part.inlineData);
    if (!inlineData) return null;
    out.inlineData = inlineData;
  }
  // Must go back byte for byte: Gemini 3 answers 400 to a function call whose
  // signature is missing or changed. Never mutate the part by inventing text.
  if (
    isModel &&
    !takeReasoning &&
    typeof part.thoughtSignature === 'string' &&
    part.thoughtSignature
  ) {
    out.thoughtSignature = part.thoughtSignature;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * The agent's transcript, rebuilt. Returns `{ contents, chars, images }`,
 * where `chars` excludes images; throws an Error with a user-safe message
 * when it is not a transcript we can send. The newest images win when there
 * are more than MAX_IMAGES. `provider` decides whose reasoning state is kept:
 * Gemini's thought signatures or OpenAI's `openai` fields, never both.
 */
function sanitizeContents(input, { provider = 'vertexai' } = {}) {
  if (!Array.isArray(input) || !input.length) {
    throw new Error('Conversation is required.');
  }
  if (input.length > MAX_CONTENTS) {
    throw new Error('Conversation is too long for the AI assistant.');
  }
  let images = 0;
  const takeImage = (candidate) => {
    if (images >= MAX_IMAGES) return null;
    const image = sanitizeImage(candidate);
    if (image) images++;
    return image;
  };
  let reasoningChars = 0;
  const takeReasoning =
    provider === 'openai'
      ? (encrypted) =>
          (reasoningChars += encrypted.length) <= MAX_REASONING_CHARS
      : null;
  const contents = [];
  // Newest first, so the budgets go to the latest pictures and reasoning.
  for (let i = input.length - 1; i >= 0; i--) {
    const content = input[i];
    if (!isObject(content) || !Array.isArray(content.parts)) continue;
    if (content.role !== 'user' && content.role !== 'model') continue;
    if (content.parts.length > MAX_PARTS) {
      throw new Error('Conversation is too long for the AI assistant.');
    }
    const isModel = content.role === 'model';
    const parts = content.parts
      .map((part) => sanitizePart(part, takeImage, isModel, takeReasoning))
      .filter(Boolean);
    if (parts.length) contents.unshift({ role: content.role, parts });
  }
  if (contents[0]?.role !== 'user') {
    throw new Error('Conversation must start with a user message.');
  }
  if (contents[contents.length - 1].role !== 'user') {
    throw new Error('Conversation must end with a user message.');
  }
  const chars = JSON.stringify(contents, (key, value) =>
    key === 'inlineData' || key === 'encrypted_content' ? undefined : value
  ).length;
  return { contents, chars, images };
}

module.exports = {
  MAX_IMAGES,
  MAX_IMAGE_CHARS,
  MAX_REASONING_CHARS,
  sanitizeContents,
  sanitizeImage,
  sanitizeSchema,
  sanitizeTools
};
