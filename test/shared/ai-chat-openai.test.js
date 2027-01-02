/**
 * The Console agent on OpenAI: which models may be named, and the translation
 * between Gemini's transcript shape and the Responses API
 * (public/functions/ai-chat-models.js, ai-chat-openai.js).
 */
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_AGENT_MODEL } from '@/editor/lib/agent/agentModels.js';

const require = createRequire(import.meta.url);
const {
  DEFAULT_CHAT_MODEL,
  availableChatModels,
  resolveChatModel
} = require('../../public/functions/ai-chat-models.js');
const {
  MAX_REASONING_CHARS,
  sanitizeContents
} = require('../../public/functions/ai-chat-contents.js');
const {
  buildRequest,
  callOpenAI,
  fromResponse,
  toInput
} = require('../../public/functions/ai-chat-openai.js');

const ON = { OPEN_AI_API_KEY: 'sk-test\n' };
const user = (...parts) => ({ role: 'user', parts });
const sanitize = (contents) =>
  sanitizeContents(contents, { provider: 'openai' }).contents;
const reasoning = (id, encrypted = 'enc') => ({
  type: 'reasoning',
  id,
  summary: [],
  encrypted_content: encrypted
});

describe('models', () => {
  it('allows only listed ones, OpenAI only with a real key', () => {
    expect(resolveChatModel(undefined, {})).toBe(DEFAULT_CHAT_MODEL);
    expect(resolveChatModel('gpt-6.1-terra', ON).provider).toBe('openai');
    expect(resolveChatModel('gemini-3-pro-image-preview', ON)).toBeNull();
    for (const env of [{}, { OPEN_AI_API_KEY: 'off' }]) {
      expect(resolveChatModel('gpt-6.1-terra', env)).toBeNull();
      expect(availableChatModels(env)).toEqual([DEFAULT_CHAT_MODEL]);
    }
  });

  it('has the same default in the browser', () => {
    expect(DEFAULT_AGENT_MODEL).toEqual(DEFAULT_CHAT_MODEL);
  });
});

describe('a round trip', () => {
  const output = [
    reasoning('rs_1'),
    {
      type: 'message',
      phase: 'commentary',
      content: [{ type: 'output_text', text: 'Adding it.' }]
    },
    {
      type: 'function_call',
      id: 'fc_1',
      call_id: 'call_1',
      name: 'entityCreate',
      arguments: '{"mixin": "tree3"}'
    }
  ];

  it('replays the reply as it came, in order', () => {
    const { content, finishReason } = fromResponse({
      status: 'completed',
      output
    });
    expect(finishReason).toBe('STOP');
    const replayed = JSON.parse(JSON.stringify(content));
    const input = toInput(
      sanitize([
        user({ text: 'add a tree' }),
        replayed,
        user({
          functionResponse: {
            name: 'entityCreate',
            id: 'call_1',
            response: { output: 'ok' },
            parts: [{ inlineData: { mimeType: 'image/png', data: 'QUJD' } }]
          }
        })
      ]),
      'Be good.'
    );
    expect(input).toEqual([
      { role: 'developer', content: 'Be good.' },
      { role: 'user', content: [{ type: 'input_text', text: 'add a tree' }] },
      reasoning('rs_1'),
      { role: 'assistant', content: 'Adding it.', phase: 'commentary' },
      {
        type: 'function_call',
        call_id: 'call_1',
        name: 'entityCreate',
        arguments: '{"mixin": "tree3"}'
      },
      {
        type: 'function_call_output',
        call_id: 'call_1',
        output: [
          { type: 'input_text', text: 'ok' },
          {
            type: 'input_image',
            image_url: 'data:image/png;base64,QUJD',
            detail: 'auto'
          }
        ]
      }
    ]);
  });

  it('never sends OpenAI state to Gemini', () => {
    const { content } = fromResponse({ status: 'completed', output });
    const { contents } = sanitizeContents([
      user({ text: 'a' }),
      content,
      user({ text: 'b' })
    ]);
    expect(JSON.stringify(contents)).not.toMatch(/openai|encrypted/);
  });

  it('drops the oldest reasoning when there is too much', () => {
    const big = (id) =>
      fromResponse({
        output: [reasoning(id, 'x'.repeat(MAX_REASONING_CHARS / 2 + 1))]
      }).content;
    const { contents, chars } = sanitizeContents(
      [
        user({ text: 'a' }),
        big('old'),
        user({ text: 'b' }),
        big('new'),
        user({ text: 'c' })
      ],
      { provider: 'openai' }
    );
    const ids = toInput(contents)
      .filter((item) => item.type === 'reasoning')
      .map((item) => item.id);
    expect(ids).toEqual(['new']);
    expect(chars).toBeLessThan(1000);
  });
});

it('tells the model about a failed call', () => {
  const [item] = toInput([
    user({
      functionResponse: { name: 'f', id: 'c', response: { error: 'No.' } }
    })
  ]);
  expect(item.output).toBe('Error: No.');
});

it('keeps the tools but turns them off for the closing summary', () => {
  const request = buildRequest({
    model: 'gpt-6.1-terra',
    contents: [user({ text: 'a' })],
    tools: [{ functionDeclarations: [{ name: 'undo', description: 'd' }] }],
    allowTools: false,
    uid: 'secret-uid'
  });
  expect(request).toMatchObject({ tool_choice: 'none', store: false });
  expect(request.tools).toEqual([
    {
      type: 'function',
      name: 'undo',
      description: 'd',
      parameters: { type: 'object', properties: {} },
      strict: false
    }
  ]);
  expect(JSON.stringify(request)).not.toContain('secret-uid');
});

describe('endings', () => {
  const call = (args, status = 'completed') => ({
    type: 'function_call',
    call_id: 'c',
    name: 'f',
    arguments: args,
    status
  });

  it('asks again for a malformed call and never runs half a call', () => {
    expect(
      fromResponse({ status: 'completed', output: [call('{"a":')] })
    ).toMatchObject({
      finishReason: 'MALFORMED_FUNCTION_CALL',
      content: { parts: [] }
    });
    expect(
      fromResponse({
        status: 'incomplete',
        incomplete_details: { reason: 'max_output_tokens' },
        output: [call('{"a":', 'incomplete')]
      })
    ).toMatchObject({ finishReason: 'MAX_TOKENS', content: { parts: [] } });
  });

  it('shows a refusal and marks it', () => {
    const reply = fromResponse({
      status: 'completed',
      output: [
        { type: 'message', content: [{ type: 'refusal', refusal: 'No.' }] }
      ]
    });
    expect(reply.finishReason).toBe('REFUSAL');
    expect(reply.content.parts).toEqual([{ text: 'No.' }]);
  });

  it('counts tokens in Gemini’s terms, reasoning apart', () => {
    const { usage } = fromResponse({
      output: [],
      usage: {
        input_tokens: 100,
        input_tokens_details: { cached_tokens: 60, cache_write_tokens: 30 },
        output_tokens: 50,
        output_tokens_details: { reasoning_tokens: 40 },
        total_tokens: 150
      }
    });
    expect(usage).toEqual({
      promptTokenCount: 100,
      cachedContentTokenCount: 60,
      cacheWriteTokenCount: 30,
      candidatesTokenCount: 10,
      thoughtsTokenCount: 40,
      totalTokenCount: 150
    });
  });

  it('throws with the code OpenAI gives', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status: 429,
      json: async () => ({
        error: { code: 'insufficient_quota', message: 'm' }
      })
    }));
    await expect(
      callOpenAI({ apiKey: 'sk-k', fetchImpl, model: 'm', contents: [] })
    ).rejects.toMatchObject({ code: 'insufficient_quota' });
  });
});
