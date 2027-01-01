import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { runAgentLoop } from '@/editor/lib/agent/agentLoop.js';
import {
  describeScene,
  fitTranscript,
  MAX_RESULT_CHARS,
  MAX_TRANSCRIPT_TURNS,
  resultPart,
  transcriptChars,
  userTurn
} from '@/editor/lib/agent/agentContents.js';

const { sanitizeContents } = createRequire(import.meta.url)(
  '../../../../public/functions/ai-chat-contents.js'
);

const call = (name, args = {}) => ({ functionCall: { name, args } });
const reply = (...parts) => ({ content: { role: 'model', parts }, usage: {} });
const say = (text) => reply({ text });

/** A model that gives these replies in turn (the last one for ever). */
function scripted(...replies) {
  const seen = [];
  const sendStep = vi.fn(async (request) => {
    seen.push(request);
    const next = replies[Math.min(seen.length, replies.length) - 1];
    return typeof next === 'function' ? next(request) : next;
  });
  return { sendStep, seen };
}
const run = (options) =>
  runAgentLoop({
    contents: [userTurn('go')],
    callTool: async () => [{ type: 'text', text: 'ok' }],
    ...options
  });

describe('runAgentLoop', () => {
  it('shows the model each result, pictures too, until it answers', async () => {
    const signed = { ...call('look'), thoughtSignature: 'sig' };
    const { sendStep, seen } = scripted(reply(signed), say('done'));
    const out = await run({
      sendStep,
      callTool: async () => [
        { type: 'text', text: 'a view' },
        { type: 'image', mimeType: 'image/jpeg', data: 'QUJD' }
      ]
    });
    expect(out).toMatchObject({ stopReason: 'done', steps: 2, toolCalls: 1 });
    const [, modelTurn, results] = seen[1].contents;
    expect(modelTurn.parts[0]).toBe(signed);
    expect(results.parts[0].functionResponse).toEqual({
      name: 'look',
      response: { output: 'a view' },
      parts: [{ inlineData: { mimeType: 'image/jpeg', data: 'QUJD' } }]
    });
  });

  it('gives a failure back to the model, which can recover', async () => {
    const { sendStep, seen } = scripted(
      reply(call('edit', { id: 'wrong' }), call('other')),
      reply(call('edit', { id: 'right' })),
      say('fixed')
    );
    const callTool = vi.fn(async ({ args }) => {
      if (args.id === 'wrong') throw new Error('no such entity');
      return [{ type: 'text', text: 'ok' }];
    });
    const out = await run({ sendStep, callTool });
    expect(out).toMatchObject({ stopReason: 'done', toolErrors: 1 });
    expect(
      seen[1].contents.at(-1).parts.map((p) => p.functionResponse.response)
    ).toEqual([{ error: 'no such entity' }, { output: 'ok' }]);
  });

  it('ends at the step limit with a summary made without tools', async () => {
    const { sendStep, seen } = scripted(({ allowTools }) =>
      allowTools ? reply(call('more')) : say('half done')
    );
    const out = await run({ sendStep, limits: { maxSteps: 3 } });
    expect(out).toMatchObject({ stopReason: 'limit', toolCalls: 3, steps: 4 });
    expect(seen.at(-1)).toMatchObject({ allowTools: false });
    expect(seen.at(-1).note).toMatch(/limit/);
    expect(out.contents.at(-1).parts[0].text).toBe('half done');
  });

  it('sums up on the last step the day has left', async () => {
    const { sendStep, seen } = scripted(({ allowTools, step }) => ({
      ...(allowTools ? reply(call('more')) : say('half done')),
      isNextLast: step === 2
    }));
    const out = await run({ sendStep });
    expect(out).toMatchObject({ stopReason: 'dailyLimit', steps: 3 });
    expect(seen.map((request) => request.step)).toEqual([1, 2, 3]);
    expect(seen.at(-1)).toMatchObject({ allowTools: false });
    expect(seen.at(-1).note).toMatch(/today/);
  });

  it('ends when tokens run out', async () => {
    const { sendStep } = scripted(({ allowTools }) => ({
      ...(allowTools ? reply(call('more')) : say('x')),
      usage: { promptTokenCount: 60 }
    }));
    const out = await run({ sendStep, limits: { maxTokens: 100 } });
    expect(out).toMatchObject({ stopReason: 'limit', toolCalls: 2 });
  });

  it('counts work against the time limit, not waiting for the user', async () => {
    let clock = 0;
    const { sendStep } = scripted(reply(call('save')), say('saved'));
    const options = { sendStep, now: () => clock, limits: { maxMs: 1000 } };
    const out = await run({
      ...options,
      approve: async () => {
        clock += 5000;
        return true;
      }
    });
    expect(out.stopReason).toBe('done');
    expect(out.workMs).toBe(0);
  });

  it('gives up on a call that keeps failing the same way', async () => {
    const { sendStep, seen } = scripted(({ allowTools }) =>
      allowTools ? reply(call('bad')) : say('could not')
    );
    const out = await run({
      sendStep,
      callTool: async () => {
        throw new Error('nope');
      }
    });
    expect(out).toMatchObject({ stopReason: 'stuck', toolErrors: 3 });
    expect(JSON.stringify(seen[2].contents.at(-1))).toMatch(/failed 2 times/);
  });

  it('does not run a declined call', async () => {
    const callTool = vi.fn();
    const { sendStep, seen } = scripted(reply(call('saveScene')), say('ok'));
    await run({ sendStep, callTool, approve: async () => false });
    expect(callTool).not.toHaveBeenCalled();
    expect(JSON.stringify(seen[1].contents.at(-1))).toMatch(/declined/);
  });

  it('stops: the running tool finishes, the rest never start, the transcript stays valid', async () => {
    const controller = new AbortController();
    const { sendStep } = scripted(reply(call('one'), call('two')));
    const callTool = vi.fn(async () => {
      controller.abort();
      return [{ type: 'text', text: 'ok' }];
    });
    const out = await run({ sendStep, callTool, signal: controller.signal });
    expect(out.stopReason).toBe('stopped');
    expect(callTool).toHaveBeenCalledTimes(1);
    expect(sendStep).toHaveBeenCalledTimes(1);
    // Both calls answered, and a model turn last.
    expect(out.contents.at(-2).parts).toHaveLength(2);
    expect(out.contents.at(-1).role).toBe('model');
  });

  it('stops while the model is thinking or a dialog is open', async () => {
    for (const pending of ['sendStep', 'approve']) {
      const controller = new AbortController();
      const never = () => {
        setTimeout(() => controller.abort());
        return new Promise(() => {});
      };
      const out = await run({
        sendStep: async () => reply(call('x')),
        signal: controller.signal,
        [pending]: never
      });
      expect(out.stopReason).toBe('stopped');
    }
  });

  it('retries one empty or malformed-call turn with feedback, then gives up', async () => {
    const recovered = scripted(
      { ...reply(), finishReason: 'MALFORMED_FUNCTION_CALL' },
      say('hello')
    );
    expect((await run(recovered)).stopReason).toBe('done');
    expect(recovered.seen[1].note).toMatch(/malformed/i);
    expect((await run(scripted(reply()))).stopReason).toBe('empty');
  });

  it('reports truncated instead of done when a text reply hits MAX_TOKENS', async () => {
    const { sendStep } = scripted({
      ...say('Halfway through...'),
      finishReason: 'MAX_TOKENS'
    });
    const out = await run({ sendStep });
    expect(out.stopReason).toBe('truncated');
    expect(out.contents.at(-1).parts[0].text).toBe('Halfway through...');
  });

  it('stops when the same tool keeps hitting the same error with tweaked args', async () => {
    let n = 0;
    const { sendStep } = scripted(({ allowTools }) =>
      allowTools ? reply(call('entityCreate', { x: ++n })) : say('giving up')
    );
    const out = await run({
      sendStep,
      callTool: async () => {
        throw new Error('unknown model "bad"');
      }
    });
    expect(out).toMatchObject({ stopReason: 'stuck', toolErrors: 4 });
  });

  it('does not trip same-error stuck on transient loading messages', async () => {
    let calls = 0;
    const { sendStep } = scripted(
      reply(call('getGeoContext', { attempt: 1 })),
      reply(call('getGeoContext', { attempt: 2 })),
      reply(call('getGeoContext', { attempt: 3 })),
      reply(call('getGeoContext', { attempt: 4 })),
      say('ready')
    );
    const out = await run({
      sendStep,
      callTool: async () => {
        if (++calls <= 4) throw new Error('geo layer is still loading');
        return [{ type: 'text', text: 'ok' }];
      }
    });
    expect(out.stopReason).toBe('done');
  });

  it('never sends a reply with more calls than the proxy accepts', async () => {
    const huge = reply(...Array.from({ length: 65 }, () => call('add')));
    const callTool = vi.fn(async () => [{ type: 'text', text: 'ok' }]);
    const recovered = scripted(huge, reply(call('addBatch')), say('done'));
    expect(await run({ ...recovered, callTool })).toMatchObject({
      stopReason: 'done',
      toolCalls: 1
    });
    expect(recovered.seen[1].note).toMatch(/none of them ran/);

    const stubborn = scripted(({ allowTools }) =>
      allowTools ? huge : say('too much at once')
    );
    const out = await run(stubborn);
    expect(out).toMatchObject({ stopReason: 'limit', toolCalls: 0 });
    for (const { contents } of [...recovered.seen, ...stubborn.seen]) {
      expect(() => sanitizeContents(contents)).not.toThrow();
    }
  });

  it('keeps a long chat within what the proxy accepts', async () => {
    let contents = [];
    for (let request = 1; request <= 12; request++) {
      const { sendStep } = scripted(({ contents: sent, allowTools }) => {
        sanitizeContents(sent); // throws as the proxy would
        return allowTools ? reply(call('more')) : say('more to do');
      });
      const out = await run({
        contents: [...contents, userTurn(`request ${request}`)],
        sendStep
      });
      expect(out.error).toBeUndefined();
      contents = fitTranscript(out.contents);
    }
    expect(contents.length).toBeLessThanOrEqual(MAX_TRANSCRIPT_TURNS);
    expect(JSON.stringify(contents)).toContain('request 12');
  });

  it('keeps finished work when a later step fails', async () => {
    const { sendStep } = scripted(reply(call('a')), () => {
      throw new Error('rate limited');
    });
    const out = await run({ sendStep });
    expect(out).toMatchObject({ stopReason: 'error', toolCalls: 1 });
    expect(out.error.message).toBe('rate limited');
    expect(out.contents.at(-1).role).toBe('model');
  });
});

describe('the transcript budget', () => {
  const round = (n, size, picture) => [
    { role: 'model', parts: [{ ...call(`t${n}`), thoughtSignature: `s${n}` }] },
    {
      role: 'user',
      parts: [
        resultPart(
          { name: `t${n}` },
          {
            blocks: [
              { type: 'text', text: 'x'.repeat(size) },
              ...(picture
                ? [{ type: 'image', mimeType: 'image/png', data: `P${n}` }]
                : [])
            ]
          }
        )
      ]
    }
  ];

  it('keeps the newest pictures and says that others went', () => {
    const contents = [
      userTurn('go'),
      ...[1, 2, 3].flatMap((n) => round(n, 5, true))
    ];
    const json = JSON.stringify(fitTranscript(contents, { maxImages: 2 }));
    expect(json).not.toContain('"P1"');
    expect(json).toContain('"P2"');
    expect(json).toContain('Older picture removed');
  });

  it('cuts old results first and never touches model turns or the request', () => {
    const contents = [
      userTurn('go'),
      ...[1, 2, 3, 4].flatMap((n) => round(n, 5000))
    ];
    const before = JSON.stringify(contents);
    const fitted = fitTranscript(contents, { maxChars: 12000 });
    expect(transcriptChars(fitted)).toBeLessThanOrEqual(12000);
    expect(fitted).toHaveLength(contents.length);
    expect(fitted[0]).toEqual(contents[0]);
    expect(fitted[1]).toBe(contents[1]);
    expect(fitted.at(-1)).toEqual(contents.at(-1));
    expect(JSON.stringify(contents)).toBe(before);
  });

  it('drops whole earlier requests last, never the current one', () => {
    const done = { role: 'model', parts: [{ text: 'done' }] };
    const contents = [
      userTurn('old'.repeat(1000)),
      done,
      userTurn('new'),
      ...round(1, 100)
    ];
    const fitted = fitTranscript(contents, { maxChars: 1000 });
    expect(fitted[0]).toEqual(userTurn('new'));
    expect(fitted).toHaveLength(3);
  });

  it('trims stale initial scene and huge parallel results within a single run', () => {
    const contents = [
      userTurn(`Scene now:\n${'s'.repeat(4000)}\n\nUser request: check it`),
      {
        role: 'model',
        parts: [call('getScene'), call('listMixins')]
      },
      {
        role: 'user',
        parts: [
          resultPart(
            { name: 'getScene' },
            { blocks: [{ type: 'text', text: 'a'.repeat(5000) }] }
          ),
          resultPart(
            { name: 'listMixins' },
            { blocks: [{ type: 'text', text: 'b'.repeat(5000) }] }
          )
        ]
      }
    ];
    const fitted = fitTranscript(contents, { maxChars: 4000 });
    expect(transcriptChars(fitted)).toBeLessThanOrEqual(4000);
    expect(fitted[0].parts[0].text).toContain('User request: check it');
    expect(fitted[0].parts[0].text).toContain('omitted');
  });

  it('cuts one huge result and says how to get the rest', () => {
    const { functionResponse } = resultPart(
      { name: 'getScene' },
      { blocks: [{ type: 'text', text: 'x'.repeat(MAX_RESULT_CHARS * 2) }] }
    );
    expect(functionResponse.response.output).toMatch(/\[cut: 120000/);
  });

  it('outlines a scene too large to send', () => {
    const child = {
      id: 'c',
      components: { position: '1 0 2', note: 'y'.repeat(300) }
    };
    const small = [{ id: 'street', children: [child] }];
    expect(describeScene(small)).toBe(JSON.stringify(small));
    const large = [{ id: 'street', children: Array(500).fill(child) }];
    const outline = describeScene(large);
    expect(outline).toMatch(/501 entities/);
    expect(outline.length).toBeLessThan(30000);
  });
});
