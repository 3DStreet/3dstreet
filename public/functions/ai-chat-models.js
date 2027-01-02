/**
 * The models the Editor AI assistant may run on. The client can name one of
 * these and nothing else: a client that could name any model caused the
 * 2026-06-19 billing incident (ai-chat-proxy.js). Text output only; never add
 * an image model here. The first entry is the default.
 */
const CHAT_MODELS = [
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', provider: 'vertexai' },
  { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra', provider: 'openai' },
  { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', provider: 'openai' }
];
const DEFAULT_CHAT_MODEL = CHAT_MODELS[0];

/**
 * The OpenAI key, or null. A function cannot be deployed without its secrets,
 * so a project that should not offer OpenAI sets the secret to a word such as
 * "off": only a real key turns the models on.
 */
function openAIKey(env = process.env) {
  const key = (env.OPEN_AI_API_KEY || '').trim();
  return key.startsWith('sk-') ? key : null;
}

const availableChatModels = (env = process.env) =>
  CHAT_MODELS.filter(
    ({ provider }) => provider !== 'openai' || openAIKey(env) !== null
  );

/** The model for a request: the default when none is named, null if refused. */
function resolveChatModel(id, env = process.env) {
  if (id === undefined || id === null) return DEFAULT_CHAT_MODEL;
  return availableChatModels(env).find((model) => model.id === id) || null;
}

module.exports = {
  CHAT_MODELS,
  DEFAULT_CHAT_MODEL,
  availableChatModels,
  openAIKey,
  resolveChatModel
};
