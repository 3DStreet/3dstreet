/* global AFRAME */
/**
 * The Console agent over the real tool dispatcher, commands and History, with
 * a scripted model in place of the proxy.
 */
import { createRequire } from 'node:module';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const model = vi.hoisted(() => ({ send: null }));
const confirm = vi.hoisted(() => vi.fn());
vi.mock('@/editor/services/aiChatProxy.js', () => ({
  sendAgentStep: (request) => model.send(request)
}));
vi.mock('@shared/dialog', () => ({ dialog: { confirm } }));
vi.mock('@/editor/lib/viewportScreenshot.js', () => ({
  captureViewportScreenshot: () => null
}));
const save = vi.hoisted(() => vi.fn());
vi.mock('@/editor/lib/SceneUtils.js', async (original) => ({
  ...(await original()),
  saveSceneWithScreenshot: save
}));
vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));

const { mountPlacementScene } = await import('../groups/_placementHarness.js');
const { useConsoleSessionStore } =
  await import('@/editor/lib/consoleSession.js');
const agent = await import('@/editor/lib/agent/consoleAgent.js');
const { isConsoleAgentEnabled } =
  await import('@/editor/lib/agent/agentFlag.js');
const require = createRequire(import.meta.url);
const {
  sanitizeTools
} = require('../../../../public/functions/ai-chat-contents.js');

const call = (name, args = {}) => ({ functionCall: { name, args } });
const turn = (...parts) => ({ content: { role: 'model', parts }, usage: {} });
const state = () => useConsoleSessionStore.getState();
const ofType = (type) => state().messages.filter((m) => m.type === type);
const ask = (text = 'go') =>
  agent.runConsoleAgent({
    text,
    currentUser: { uid: 'u' },
    conversationId: 'c'
  });

let requests;
let scene;
/** Reply n of the model; a function gets the request. */
const script = (...replies) => {
  requests = [];
  model.send = async (request) => {
    requests.push(request);
    const next = replies[requests.length - 1];
    return typeof next === 'function' ? next(request) : next;
  };
};

beforeEach(() => {
  mountPlacementScene();
  AFRAME.INSPECTOR.undo = () => AFRAME.INSPECTOR.history.undo();
  // Real scene serialization is covered elsewhere.
  Object.assign(globalThis.STREET.utils ?? (globalThis.STREET.utils = {}), {
    convertDOMElToObject: () => ({}),
    filterJSONstreet: () =>
      JSON.stringify({ data: [{ id: 'street-container' }] }),
    getElementData: () => ({}),
    getCurrentSceneId: () => scene.id,
    getAuthorId: () => scene.author
  });
  scene = { id: null, author: null };
  save.mockReset();
  save.mockImplementation(async () => {
    scene = { id: 'new-scene', author: 'u' };
    return scene.id;
  });
  useConsoleSessionStore.setState(
    useConsoleSessionStore.getInitialState(),
    true
  );
  confirm.mockReset();
});
afterEach(() => agent.resetConsoleAgent());

it('offers the full tool set, in a form the API accepts', () => {
  const tools = sanitizeTools(agent.agentTools());
  const names = tools[0].functionDeclarations.map((t) => t.name);
  expect(names).toEqual(
    expect.arrayContaining([
      'getEntities',
      'captureView',
      'entityCreateBatch',
      'undo'
    ])
  );
  expect(names).not.toContain('loadScene');
  const check = (schema, path) => {
    if (Array.isArray(schema.oneOf) || Array.isArray(schema.anyOf)) {
      for (const branch of schema.oneOf || schema.anyOf) check(branch, path);
      return;
    }
    expect(typeof schema.type, `${path} has a type`).toBe('string');
    if (schema.type === 'array') expect(schema.items, path).toBeTruthy();
    if (schema.type === 'object') {
      expect(schema.properties, `${path} has properties`).toBeTruthy();
    }
    for (const key of schema.required || []) {
      expect(schema.properties, `${path}.${key}`).toHaveProperty(key);
    }
    for (const [key, value] of Object.entries(schema.properties || {})) {
      check(value, `${path}.${key}`);
    }
    if (schema.items) check(schema.items, `${path}[]`);
  };
  for (const { name, parametersJsonSchema } of tools[0].functionDeclarations) {
    expect(name.length).toBeLessThanOrEqual(64);
    if (parametersJsonSchema) check(parametersJsonSchema, name);
  }
});

it('uses the id a tool returned in its next step, then undoes the whole run', async () => {
  scene = { id: 'mine', author: 'u' };
  let id;
  script(
    turn(call('entityCreate', { mixin: 'tree3', position: '1 0 2' })),
    ({ contents }) => {
      const { output } = contents.at(-1).parts[0].functionResponse.response;
      id = /"entityId": "([^"]+)"/.exec(output)?.[1];
      return turn(
        call('entityUpdate', {
          entityId: id,
          component: 'position',
          property: 'x',
          value: '5'
        })
      );
    },
    turn({ text: 'Moved it.' })
  );
  await ask();
  expect(id).toBeTruthy();
  expect(ofType('functionCall').map((m) => m.status)).toEqual([
    'success',
    'success'
  ]);
  expect(state().isLoading).toBe(false);
  // No save nudge: autosave has the user's own scene.
  expect(JSON.stringify(requests.map((r) => r.contents))).not.toContain(
    'persistence:'
  );

  const [run] = ofType('agentRun');
  expect(run).toMatchObject({ steps: 3, toolCalls: 2, stopReason: 'done' });
  expect(agent.undoableEdits(run)).toBe(2);
  expect(agent.undoRun(run)).toBe(2);
  expect(document.getElementById(id)).toBeNull();
  expect(agent.undoableEdits(run)).toBe(0);
});

const create = () => call('entityCreate', { mixin: 'tree3' });
const lastResult = (request) => JSON.stringify(request.contents.at(-1));

it('saves a new scene without asking, and reminds the model until then', async () => {
  script(
    turn(create()),
    turn(call('saveScene', { title: 'Trees' })),
    turn(create()),
    turn({ text: 'Done.' })
  );
  await ask();
  expect(JSON.stringify(requests[0].contents)).toMatch(/not saved yet/);
  expect(lastResult(requests[1])).toMatch(/Call saveScene now/);
  expect(confirm).not.toHaveBeenCalled();
  expect(save).toHaveBeenCalledTimes(1);
  expect(lastResult(requests[3])).not.toMatch(/saveScene/);
});

it('does not nag about a save that failed', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  save.mockRejectedValue(new Error('offline'));
  script(turn(call('saveScene')), turn(create()), turn({ text: 'Not saved.' }));
  await ask();
  expect(lastResult(requests[1])).toMatch(/offline/);
  expect(lastResult(requests[2])).not.toMatch(/saveScene/);
});

it('asks before copying, and tells the model when the user says no', async () => {
  scene = { id: 'theirs', author: 'someone' };
  confirm.mockResolvedValue(false);
  script(turn(call('saveScene')), turn({ text: 'Not saved.' }));
  await ask();
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(ofType('functionCall')[0]).toMatchObject({ status: 'error' });
  expect(save).not.toHaveBeenCalled();
  expect(JSON.stringify(requests[1].contents.at(-1))).toMatch(/declined/);
});

it('waits for models before a picture, and says how many are still loading', async () => {
  const { waitForSceneAssets } =
    await import('@/editor/lib/agent/agentAssets.js');
  const { AssetLoadTracker, LOAD_STATUS } =
    await import('@/asset-load-tracker.js');
  const tracker = new AssetLoadTracker({ isAlive: () => true });
  AFRAME.scenes[0].systems = {
    ...AFRAME.scenes[0].systems,
    'asset-load-status': { tracker }
  };
  tracker.begin('car', { kind: 'model' });
  expect(await waitForSceneAssets({ timeoutMs: 200 })).toBe(1);
  // Aborting stops waiting immediately instead of hanging until timeoutMs.
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 30);
  const abortStart = Date.now();
  await waitForSceneAssets({ timeoutMs: 5000, signal: ac.signal });
  expect(Date.now() - abortStart).toBeLessThan(500);
  setTimeout(() => tracker.settle('car', LOAD_STATUS.LOADED), 300);
  const startedAt = Date.now();
  expect(await waitForSceneAssets()).toBe(0);
  expect(Date.now() - startedAt).toBeGreaterThanOrEqual(290);
});

it('honours read-only mode', async () => {
  useConsoleSessionStore.setState({ mcpReadOnly: true });
  script(turn(call('entityCreate', { mixin: 'tree3' })), turn({ text: 'ok' }));
  await ask();
  expect(ofType('functionCall')[0].result).toMatch(/Read-only mode/);
});

it('carries the conversation over without the old scene', async () => {
  script(turn({ text: 'first' }));
  await ask('one');
  script(turn({ text: 'second' }));
  await ask('two');
  const [old, , current] = requests[0].contents;
  expect(old.parts).toEqual([{ text: 'one' }]);
  expect(current.parts.at(-1).text).toMatch(
    /Scene now:[\s\S]*User request: two/
  );
});

it('writes nothing to a console that was reset during the run', async () => {
  script(() => {
    agent.resetConsoleAgent();
    useConsoleSessionStore.setState({ messages: [] });
    return turn(call('entityCreate', { mixin: 'tree3' }));
  });
  await ask();
  expect(state()).toMatchObject({
    messages: [],
    agentContents: [],
    isLoading: false
  });
});

it('logs requests, calls and outcomes for /log, without pictures', async () => {
  script(
    {
      ...turn(call('getEntity', { entityId: 'nope' })),
      usage: { promptTokenCount: 900, cachedContentTokenCount: 700 }
    },
    turn({ text: 'gone' })
  );
  await ask('find it');
  const { entries } = agent.buildAgentLog();
  expect(entries.map((e) => e.type)).toEqual([
    'request',
    'step',
    'tool',
    'step',
    'end'
  ]);
  expect(entries[1]).toMatchObject({ promptTokens: 900, cachedTokens: 700 });
  expect(entries[2]).toMatchObject({ name: 'getEntity', ok: false });
});

it('shows the limit card, not an error, when the day is used up', async () => {
  const details = {
    reason: 'agent-daily-limit',
    tier: 'FREE',
    limit: 50,
    resetAt: 123
  };
  const reported = vi.fn();
  window.addEventListener('assistantdailylimit', reported);
  const refuse = () => {
    throw Object.assign(new Error('used up'), { details });
  };
  script(turn(call('entityCreate', { mixin: 'tree3' })), refuse);
  await ask();
  expect(ofType('agentLimit')[0].limit).toEqual(details);
  // The work done before it can still be undone.
  expect(ofType('agentRun')[0]).toMatchObject({
    stopReason: 'dailyLimit',
    steps: 1
  });
  expect(ofType('rating')).toHaveLength(0);
  expect(JSON.stringify(state().messages)).not.toContain('hit an error');

  script(refuse);
  await ask('again');
  expect(ofType('agentLimit')).toHaveLength(2);
  expect(ofType('agentRun')).toHaveLength(1);
  window.removeEventListener('assistantdailylimit', reported);
  // For Sentry (instrument.js); uid and resetAt make retries one issue.
  expect(reported.mock.calls.map(([event]) => event.detail)).toEqual([
    { uid: 'u', ...details },
    { uid: 'u', ...details }
  ]);
});

it('finishes a request that crosses the daily limit, then shows the card', async () => {
  const day = { tier: 'FREE', limit: 50, grace: 10, resetAt: 123 };
  const withUsage = (reply, used) => ({
    ...reply,
    dailyUsage: { ...day, used }
  });
  script(
    withUsage(turn(call('entityCreate', { mixin: 'tree3' })), 50),
    withUsage(turn({ text: 'Done.' }), 51)
  );
  await ask();
  expect(requests.map((request) => request.runStep)).toEqual([1, 2]);
  expect(state().agentUsage.used).toBe(51);
  expect(ofType('agentRun')[0]).toMatchObject({ stopReason: 'done', steps: 2 });
  expect(ofType('rating')).toHaveLength(1);
  expect(ofType('agentLimit')[0].limit).toMatchObject(day);
});

it('uses the last extra step for a summary', async () => {
  const usage = (used) => ({
    dailyUsage: { tier: 'FREE', limit: 50, grace: 10, resetAt: 123, used }
  });
  script(
    { ...turn(call('entityCreate', { mixin: 'tree3' })), ...usage(59) },
    { ...turn({ text: 'Half done.' }), ...usage(60) }
  );
  await ask();
  expect(requests[1].allowTools).toBe(false);
  expect(ofType('agentRun')[0].stopReason).toBe('dailyLimit');
  expect(ofType('agentLimit')).toHaveLength(1);
});

it('shows no card while there are steps left', async () => {
  script({
    ...turn({ text: 'Hi.' }),
    dailyUsage: { limit: 50, grace: 10, used: 49 }
  });
  await ask();
  expect(ofType('agentLimit')).toHaveLength(0);
});

it('is on unless the URL says otherwise', () => {
  expect(isConsoleAgentEnabled('')).toBe(true);
  expect(isConsoleAgentEnabled('?agent=on')).toBe(true);
  expect(isConsoleAgentEnabled('?agent=off')).toBe(false);
});

it('keeps one model for a run and gives another only the words', async () => {
  const [gemini, terra] = [
    { id: 'gemini-3.8-flash', provider: 'vertexai' },
    { id: 'gpt-6.1-terra', provider: 'openai' }
  ];
  useConsoleSessionStore.setState({
    agentModels: [gemini, terra],
    pickedModel: gemini.id
  });
  script(
    () => {
      useConsoleSessionStore.setState({ pickedModel: terra.id });
      return turn({
        ...call('getEntity', { entityId: 'nope' }),
        thoughtSignature: 'c2ln'
      });
    },
    turn({ text: 'Not there.' }),
    turn({ text: 'Hello.' })
  );
  await ask('first');
  await ask('second');
  expect(requests.map((r) => r.model)).toEqual([
    gemini.id,
    gemini.id,
    terra.id
  ]);
  const { contents } = requests[2];
  expect(contents.slice(0, -1)).toEqual([
    { role: 'user', parts: [{ text: 'first' }] },
    { role: 'model', parts: [{ text: 'Not there.' }] }
  ]);
});
