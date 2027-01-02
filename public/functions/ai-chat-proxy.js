/**
 * Editor AI chat proxy — the server-side gate for the Editor "AI Assistant".
 *
 * Why this exists: the client used to call Firebase AI Logic
 * (firebasevertexai.googleapis.com) directly via the public web API key. That
 * endpoint lets the *browser* choose the model, so anyone replaying the public
 * key could request an expensive image model (gemini-3-pro-image-preview) on our
 * bill — which is exactly what triggered the 2026-06-19 billing incident. App
 * Check can't stop a logged-in browser from picking a model, and referrer locks
 * are spoofable, so the durable fix is to stop exposing model selection to the
 * client at all.
 *
 * This callable is now the ONLY path to the model. It:
 *   - requires Firebase Auth (every call is attributable to a uid)
 *   - runs only the models in ai-chat-models.js (text only): the agent's client
 *     may name one of them, the one-shot assistant always gets the default
 *   - rate-limits per uid (caps a single compromised/abusive account)
 *   - clamps output tokens and rejects oversized inputs
 *
 * Prompt text, tool declarations and chat history are still built client-side
 * and passed through — they aren't the cost-attack surface once the model is
 * locked and calls are authenticated + rate-limited. Tool *execution* stays in
 * the browser (it mutates the live A-Frame scene); this only proxies the model
 * round-trip.
 *
 * Two request shapes share the callable:
 *   - one-shot: `message` + text-only `history` (older clients, `?agent=off`);
 *   - agent: `mode: 'agent'` + `contents`, the whole Gemini transcript with
 *     function calls, their results and images. The browser runs the loop and
 *     calls once per step; the reply carries the model's `content` verbatim,
 *     because its thought signatures must come back unchanged on the next step.
 * `mode: 'usage'` only returns the day's agent steps (`dailyUsage`, which every
 * agent reply carries too) and the models on offer; it calls no model and
 * counts nothing.
 *
 * Two providers: Gemini below, OpenAI (agent only) in ai-chat-openai.js. Both
 * answer in Gemini's terms, so the browser knows one transcript shape.
 *
 * SDK: @google/genai with the Vertex backend, pointed at the `global` location
 * (works for GA Gemini models and avoids regional 404s on new releases). (The
 * older @google-cloud/vertexai SDK is deprecated and was scheduled for removal
 * 2026-06-24.)
 */

const functions = require('firebase-functions/v1');
const admin = require('firebase-admin');
const { FieldValue } = require('firebase-admin/firestore');
const { assertAppCheck } = require('./app-check.js');
const { resolvePlanForUser } = require('./asset-quota.js');
const { AGENT_GRACE_STEPS, agentStepsPerDay, agentLimitDetails, agentLimitMessage } = require('./ai-chat-limits.js');
const {
  DEFAULT_CHAT_MODEL,
  availableChatModels,
  openAIKey,
  resolveChatModel
} = require('./ai-chat-models.js');
const { callOpenAI } = require('./ai-chat-openai.js');
const { GoogleGenAI } = require('@google/genai');
const {
  sanitizeContents,
  sanitizeImage,
  sanitizeTools
} = require('./ai-chat-contents.js');

const LOCATION = 'global';

// Gemini 3.x "thinking" tokens count against maxOutputTokens. With the old
// 4096 cap and default (dynamic) thinking, a large scene + screenshot + tool
// list could spend the whole budget thinking and return no candidate at all
// (finishReason MAX_TOKENS, empty text, no function calls), which the panel
// rendered as "No response available" (Oct-Nov 2026, ~12-20% of turns). The
// Editor's tool-calling turns don't benefit from deep reasoning, so pin
// thinking LOW and leave headroom for the visible answer.
const MAX_OUTPUT_TOKENS = 8192;
const THINKING_LEVEL = 'LOW';
// Agent runs do multi-step 3D geometry, unit conversion, coordinate-frame math
// and visual verification across screenshots — MEDIUM thinking plus extra
// output headroom keeps thinking from starving visible replies or tool calls.
const AGENT_MAX_OUTPUT_TOKENS = 16384;
const AGENT_THINKING_LEVEL = 'MEDIUM';
// Guard against a single giant prompt running up input tokens. The legit prompt
// (scene JSON + mixin catalog + history) is well under this; it only bounds abuse.
const MAX_INPUT_CHARS = 300000;

// Tool declarations are counted apart: the full editor tool set is ~85k chars.
const MAX_TOOLS_CHARS = 200000;

// Per-uid sliding-window caps. The Editor chat is interactive — a human sends a
// handful of messages a minute — so these are generous for real use while
// capping a scripted account hard.
const RATE_PER_MIN = 20;
const RATE_PER_DAY = 300;

// An agent run makes one call per step, so it has its own windows. Its daily
// cap depends on the plan (ai-chat-limits.js). The step is what bounds our cost (how many steps
// make a run is the client's word), so steps are what is counted.
const RATE_LIMITS = {
  chat: {
    perMin: RATE_PER_MIN,
    perDay: RATE_PER_DAY,
    fields: ['minStart', 'minCount', 'dayStart', 'dayCount']
  },
  agent: {
    perMin: 40,
    fields: [
      'agentMinStart',
      'agentMinCount',
      'agentDayStart',
      'agentDayCount'
    ]
  }
};

const DAY_MS = 24 * 60 * 60 * 1000;

const rateRef = (uid) =>
  admin
    .firestore()
    .collection('users')
    .doc(uid)
    .collection('meta')
    .doc('aiChatRate');

/** The day's agent steps so far; `resetAt` is null when none are counted. */
async function readAgentUsage(uid) {
  const d = (await rateRef(uid).get()).data() || {};
  const isCurrent = Date.now() - (d.agentDayStart || 0) < DAY_MS;
  const used = isCurrent ? d.agentDayCount || 0 : 0;
  return { used, resetAt: used ? d.agentDayStart + DAY_MS : null };
}

let genaiClient = null;
function getClient() {
  if (!genaiClient) {
    genaiClient = new GoogleGenAI({
      vertexai: true,
      project: process.env.GCLOUD_PROJECT,
      location: LOCATION
    });
  }
  return genaiClient;
}

/**
 * Sliding-window rate limit per uid, stored at users/{uid}/meta/aiChatRate.
 * Throws resource-exhausted when either window is exceeded. Best-effort fail
 * is NOT used here — if the limiter can't run we'd rather block than risk an
 * uncapped account, so a transaction error propagates.
 * Returns the day's count with this call, and when it starts over.
 */
async function enforceRateLimit(
  uid,
  kind = 'chat',
  {
    perDay = RATE_LIMITS[kind].perDay,
    dayMessage = 'Daily AI assistant limit reached. Try again tomorrow.',
    dayDetails = {}
  } = {}
) {
  const { perMin, fields } = RATE_LIMITS[kind];
  const [minStartKey, minCountKey, dayStartKey, dayCountKey] = fields;
  const ref = rateRef(uid);

  return admin.firestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const now = Date.now();
    const d = snap.exists ? snap.data() : {};

    const minStart = d[minStartKey] || 0;
    const dayStart = d[dayStartKey] || 0;
    let minCount = d[minCountKey] || 0;
    let dayCount = d[dayCountKey] || 0;

    const nextMinStart = now - minStart >= 60 * 1000 ? now : minStart;
    if (nextMinStart === now) minCount = 0;
    const nextDayStart = now - dayStart >= DAY_MS ? now : dayStart;
    if (nextDayStart === now) dayCount = 0;

    if (minCount >= perMin) {
      throw new functions.https.HttpsError(
        'resource-exhausted',
        'Too many requests — please wait a moment and try again.'
      );
    }
    if (dayCount >= perDay) {
      throw new functions.https.HttpsError(
        'resource-exhausted',
        dayMessage,
        { ...dayDetails, used: dayCount, resetAt: nextDayStart + DAY_MS }
      );
    }

    tx.set(
      ref,
      {
        [minStartKey]: nextMinStart,
        [minCountKey]: minCount + 1,
        [dayStartKey]: nextDayStart,
        [dayCountKey]: dayCount + 1,
        lastRequestAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );
    return { used: dayCount + 1, resetAt: nextDayStart + DAY_MS };
  });
}

/**
 * Compensating decrement for enforceRateLimit. We increment a slot BEFORE the
 * model call (so concurrent requests can't race past the cap), then refund it
 * if the call never produced an answer — a run of upstream 5xx/timeouts
 * shouldn't burn the user's daily budget. Best-effort: a failed refund just
 * leaves the slot consumed, never blocks the response path. Clamped at 0 and
 * only applied while the same window is still current, so a window that rolled
 * over during a slow call isn't wrongly decremented.
 */
async function refundRateLimit(uid, kind = 'chat') {
  const [minStartKey, minCountKey, dayStartKey, dayCountKey] =
    RATE_LIMITS[kind].fields;
  try {
    const ref = rateRef(uid);

    await admin.firestore().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const d = snap.data();
      const now = Date.now();
      const update = {};
      if (now - (d[minStartKey] || 0) < 60 * 1000 && (d[minCountKey] || 0) > 0) {
        update[minCountKey] = d[minCountKey] - 1;
      }
      if (
        now - (d[dayStartKey] || 0) < DAY_MS &&
        (d[dayCountKey] || 0) > 0
      ) {
        update[dayCountKey] = d[dayCountKey] - 1;
      }
      if (Object.keys(update).length) tx.set(ref, update, { merge: true });
    });
  } catch (err) {
    console.error(`[ai-chat-proxy] rate-limit refund failed uid=${uid}:`, err);
  }
}

// Convert the client's lightweight history ({ role: 'user'|'assistant',
// content: string }) into Gen AI `contents`. 'assistant' maps to the 'model'
// role; everything becomes a single text part.
function historyToContents(history) {
  if (!Array.isArray(history)) return [];
  const mapped = history
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && m.content)
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content) }]
    }));
  // Vertex/Gen AI requires `contents` to begin with a `user` turn. UI-only
  // assistant messages (e.g. the MCP pair-success banner, error fallbacks) can
  // leave a leading `model` turn, which the API rejects — drop any until the
  // first user turn.
  let start = 0;
  while (start < mapped.length && mapped[start].role !== 'user') start++;
  return mapped.slice(start);
}

// Validate the optional { mimeType, data } screenshot. Invalid or oversized
// input is dropped (logged server-side), never fatal — the request degrades to
// text-only rather than failing the user's message.
function sanitizeScreenshot(screenshot, uid) {
  if (!screenshot || typeof screenshot !== 'object') return null;
  const image = sanitizeImage(screenshot);
  if (!image) {
    const { mimeType, data } = screenshot;
    console.warn(
      `[ai-chat-proxy] dropped invalid screenshot uid=${uid} mime=${mimeType} chars=${typeof data === 'string' ? data.length : 'n/a'}`
    );
  }
  return image;
}

/** One Gemini call, as `{ content, usage, finishReason, text, functionCalls }`. */
async function callGemini({
  model,
  contents,
  systemInstruction,
  tools,
  allowTools,
  isAgent
}) {
  const config = {
    maxOutputTokens: isAgent ? AGENT_MAX_OUTPUT_TOKENS : MAX_OUTPUT_TOKENS,
    thinkingConfig: {
      thinkingLevel: isAgent ? AGENT_THINKING_LEVEL : THINKING_LEVEL
    }
  };
  if (systemInstruction) config.systemInstruction = systemInstruction;
  if (tools && tools.length) {
    config.tools = tools;
    // The agent's closing summary: the declarations stay (the transcript
    // refers to them), but the model cannot call one.
    if (isAgent && !allowTools) {
      config.toolConfig = { functionCallingConfig: { mode: 'NONE' } };
    }
  }
  const response = await getClient().models.generateContent({
    model,
    contents,
    config
  });
  const candidate = response?.candidates?.[0];
  return {
    // Getters on the response; both can be undefined (text-only or call-only).
    text: response?.text || '',
    functionCalls: response?.functionCalls || [],
    content: candidate?.content || null,
    usage: response?.usageMetadata || null,
    finishReason:
      candidate?.finishReason ||
      response?.promptFeedback?.blockReason ||
      'NO_CANDIDATE'
  };
}

const generateEditorChat = functions
  .runWith({
    timeoutSeconds: 120,
    memory: '256MB',
    // The first is read by resolvePlanForUser for team-domain Pro.
    secrets: ['ALLOWED_PRO_TEAM_DOMAINS', 'OPEN_AI_API_KEY']
  })
  .https.onCall(async (data, context) => {
    // App Check first: a valid client token is required before spending a
    // (paid) model call. No-op until APP_CHECK_ENFORCE (see app-check.js).
    assertAppCheck(context);
    if (!context.auth) {
      throw new functions.https.HttpsError(
        'unauthenticated',
        'You must be signed in to use the AI assistant.'
      );
    }
    const uid = context.auth.uid;
    if (data?.mode === 'usage') {
      const [plan, usage] = await Promise.all([
        resolvePlanForUser(uid),
        readAgentUsage(uid)
      ]);
      return {
        dailyUsage: { ...agentLimitDetails(plan), ...usage },
        models: availableChatModels()
      };
    }
    const isAgent = data?.mode === 'agent';
    const model = isAgent ? resolveChatModel(data.model) : DEFAULT_CHAT_MODEL;
    if (!model) {
      throw new functions.https.HttpsError(
        'invalid-argument',
        'This AI model is not available. Pick another one and try again.'
      );
    }
    const kind = isAgent ? 'agent' : 'chat';

    const message = typeof data?.message === 'string' ? data.message : '';
    if (!isAgent && !message.trim()) {
      throw new functions.https.HttpsError(
        'invalid-argument',
        'Message is required.'
      );
    }

    const systemInstruction =
      typeof data?.systemInstruction === 'string' ? data.systemInstruction : '';
    // Tool declarations. Shape: [{ functionDeclarations: [...] }]. Sanitized to
    // the OpenAPI subset the Vertex API accepts. Execution happens in the browser.
    const tools = sanitizeTools(data?.tools);
    const history = data?.history;
    const screenshot = sanitizeScreenshot(data?.screenshot, uid);

    let agent = null;
    if (isAgent) {
      try {
        agent = sanitizeContents(data.contents, {
          provider: model.provider
        });
      } catch (error) {
        throw new functions.https.HttpsError('invalid-argument', error.message);
      }
    }

    // Cheap input ceiling before we spend a model call.
    const approxChars =
      systemInstruction.length +
      (agent
        ? agent.chars
        : message.length + JSON.stringify(history || '').length);
    if (
      approxChars > MAX_INPUT_CHARS ||
      JSON.stringify(tools || '').length > MAX_TOOLS_CHARS
    ) {
      throw new functions.https.HttpsError(
        'invalid-argument',
        'Request too large for the AI assistant.'
      );
    }

    let dailyUsage = null;
    if (isAgent) {
      const plan = await resolvePlanForUser(uid);
      const details = agentLimitDetails(plan);
      // `runStep` is the client's word, but a false one gains only the grace
      // steps, once a day.
      const isUnderWay = Number.isInteger(data.runStep) && data.runStep > 1;
      dailyUsage = {
        ...details,
        ...(await enforceRateLimit(uid, kind, {
          perDay:
            agentStepsPerDay(plan.tier) + (isUnderWay ? AGENT_GRACE_STEPS : 0),
          dayMessage: agentLimitMessage(plan.tier),
          dayDetails: details
        }))
      };
    } else {
      await enforceRateLimit(uid, kind);
    }

    // Screenshot (when present) rides on the current user turn only — history
    // stays text-only so payload growth stays bounded across a conversation.
    const userParts = [];
    if (screenshot) {
      userParts.push({
        inlineData: { mimeType: screenshot.mimeType, data: screenshot.data }
      });
    }
    userParts.push({ text: message });

    const contents = agent
      ? agent.contents
      : [...historyToContents(history), { role: 'user', parts: userParts }];

    const startedAt = Date.now();
    const request = {
      model: model.id,
      contents,
      systemInstruction,
      tools,
      allowTools: data.allowTools !== false
    };
    let reply;
    try {
      reply =
        model.provider === 'openai'
          ? await callOpenAI({ ...request, apiKey: openAIKey(), uid })
          : await callGemini({ ...request, isAgent });
    } catch (err) {
      logOutcome({
        model: model.id,
        provider: model.provider,
        uid,
        kind,
        outcome: 'error',
        latencyMs: Date.now() - startedAt,
        error: String(err?.status || err?.code || err?.name || 'unknown')
      });
      // The slot was reserved before the call; the call produced no answer, so
      // give it back (transient upstream failures shouldn't burn the budget).
      await refundRateLimit(uid, kind);
      // Full provider error to the server log only — provider messages can
      // embed project ids, endpoint urls and quota metadata we don't want to
      // hand to the browser. The client gets a generic, safe line.
      console.error(`[ai-chat-proxy] ${model.provider} error uid=${uid}:`, err);
      throw new functions.https.HttpsError(
        'internal',
        'The AI assistant is temporarily unavailable. Please try again in a moment.'
      );
    }

    const { content, usage, finishReason } = reply;
    const parts = content?.parts || [];
    const text =
      reply.text ?? parts.map((part) => part.text || '').join('');
    const functionCalls =
      reply.functionCalls ??
      parts.map((part) => part.functionCall).filter(Boolean);
    const empty = !text.trim() && functionCalls.length === 0;

    logOutcome({
      model: model.id,
      provider: model.provider,
      uid,
      kind,
      outcome: empty ? 'empty' : functionCalls.length ? 'tool_calls' : 'text',
      finishReason,
      latencyMs: Date.now() - startedAt,
      promptTokens: usage?.promptTokenCount ?? null,
      // Part of promptTokens, billed at about a tenth of the input price.
      cachedTokens: usage?.cachedContentTokenCount ?? null,
      // OpenAI only, also part of promptTokens, billed above the input price.
      cacheWriteTokens: usage?.cacheWriteTokenCount ?? null,
      outputTokens: usage?.candidatesTokenCount ?? null,
      thoughtsTokens: usage?.thoughtsTokenCount ?? null,
      functionCallCount: functionCalls.length,
      hasScreenshot: agent ? agent.images > 0 : !!screenshot,
      // Who reaches the limit: the weekly check-in lists them.
      ...(dailyUsage && {
        tier: dailyUsage.tier,
        stepsToday: dailyUsage.used,
        dailyLimit: dailyUsage.limit
      })
    });

    // Empty turns are NOT refunded: they still bill input + thinking tokens, so
    // a refund would let a crafted prompt bypass the rate limit.

    return {
      text,
      functionCalls,
      usageMetadata: usage,
      finishReason,
      ...(isAgent ? { content, dailyUsage } : {})
    };
  });

/**
 * One structured log line per model round-trip (jsonPayload in Cloud Logging,
 * filter: jsonPayload.message="ai_chat_outcome"). This is the server-side
 * source of truth the Tuesday SRE check (3dstreet-private scripts/sre-check.js
 * section 7) reads: outcome ∈ text | tool_calls | empty | error, plus
 * finishReason and token counts. No prompt or response content is logged.
 */
function logOutcome(fields) {
  functions.logger.info('ai_chat_outcome', fields);
}

module.exports = { generateEditorChat };
