/**
 * What the Editor AI proxy lets a client send to the model
 * (public/functions/ai-chat-contents.js).
 */
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  MAX_IMAGES,
  MAX_IMAGE_CHARS,
  sanitizeContents,
  sanitizeSchema,
  sanitizeTools
} = require('../../public/functions/ai-chat-contents.js');

const user = (...parts) => ({ role: 'user', parts });
const model = (...parts) => ({ role: 'model', parts });
const image = (data = 'QUJD') => ({
  inlineData: { mimeType: 'image/jpeg', data }
});

describe('sanitizeContents', () => {
  it('passes a tool round trip through, signatures and ids untouched', () => {
    const contents = [
      user({ text: 'add a tree' }),
      model({
        functionCall: {
          name: 'entityCreate',
          args: { mixin: 'tree' },
          id: 'a'
        },
        thoughtSignature: 'c2ln+/=='
      }),
      user({
        functionResponse: {
          name: 'entityCreate',
          id: 'a',
          response: { output: 'ok' },
          parts: [image()]
        }
      })
    ];
    expect(sanitizeContents(contents)).toMatchObject({ contents, images: 1 });
  });

  it('never passes fileData, which would read Cloud Storage as us', () => {
    const fileData = { fileUri: 'gs://private/x', mimeType: 'image/png' };
    const { contents } = sanitizeContents([
      user({ text: 'hi' }, { fileData }),
      model({ functionCall: { name: 'f', args: {} } }),
      user({
        functionResponse: { name: 'f', response: {}, parts: [{ fileData }] }
      })
    ]);
    expect(JSON.stringify(contents)).not.toContain('gs://');
  });

  it('keeps the newest images within the budget and drops bad ones', () => {
    const many = Array.from({ length: MAX_IMAGES + 2 }, (_, i) =>
      user({ text: `t${i}` }, image())
    );
    const { contents, images } = sanitizeContents(many);
    expect(images).toBe(MAX_IMAGES);
    expect(contents[0].parts).toHaveLength(1);
    expect(contents.at(-1).parts).toHaveLength(2);
    const big = image('A'.repeat(MAX_IMAGE_CHARS + 1));
    expect(sanitizeContents([user({ text: 'x' }, big)]).images).toBe(0);
  });

  it('does not count images as characters', () => {
    const a = sanitizeContents([user({ text: 'x' })]).chars;
    const b = sanitizeContents([
      user({ text: 'x' }, image('A'.repeat(4000)))
    ]).chars;
    expect(b - a).toBeLessThan(10);
  });

  it('keeps thoughtSignature untouched without inventing text, and drops it on user turns', () => {
    const contents = [
      user({ text: 'hi', thoughtSignature: 'spoofed' }),
      model({ thoughtSignature: 'c2ln+/==' }),
      user({ text: 'ok' })
    ];
    const { contents: out } = sanitizeContents(contents);
    expect(out[0].parts[0]).toEqual({ text: 'hi' });
    expect(out[1].parts[0]).toEqual({ thoughtSignature: 'c2ln+/==' });
  });

  it.each([
    [undefined],
    [[]],
    [[model({ text: 'hi' })]],
    [[user({ text: 'hi' }), model({ text: 'hi' })]]
  ])('refuses %j', (input) => {
    expect(() => sanitizeContents(input)).toThrow(/Conversation/);
  });
});

describe('sanitizeTools', () => {
  it('preserves oneOf unions, non-string enums and empty object schemas in parametersJsonSchema', () => {
    expect(
      sanitizeSchema({
        description: 'where',
        oneOf: [
          { type: 'string' },
          { type: 'array', minItems: 3, maxItems: 3 }
        ],
        unknownKey: 'dropped'
      })
    ).toEqual({
      description: 'where',
      oneOf: [{ type: 'string' }, { type: 'array', minItems: 3, maxItems: 3 }]
    });
    expect(sanitizeSchema({ type: 'boolean', enum: [false] })).toEqual({
      type: 'boolean',
      enum: [false]
    });
    const tools = sanitizeTools([
      {
        functionDeclarations: [
          {
            name: 'getScene',
            description: 'Read scene',
            parameters: { type: 'object', properties: {}, required: [] }
          }
        ]
      }
    ]);
    expect(tools[0].functionDeclarations[0]).toEqual({
      name: 'getScene',
      description: 'Read scene',
      parametersJsonSchema: { type: 'object', properties: {}, required: [] }
    });
  });

  it('lets only function declarations through (no billed search tools)', () => {
    expect(sanitizeTools([{ googleSearch: {} }])).toBeUndefined();
  });
});
