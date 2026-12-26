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
  it('takes the first form of a oneOf and drops non-string enums', () => {
    expect(
      sanitizeSchema({
        description: 'where',
        oneOf: [{ type: 'string' }, { type: 'array' }]
      })
    ).toEqual({ type: 'string', description: 'where' });
    expect(sanitizeSchema({ type: 'boolean', enum: [false] })).toEqual({
      type: 'boolean'
    });
  });

  it('lets only function declarations through (no billed search tools)', () => {
    expect(sanitizeTools([{ googleSearch: {} }])).toBeUndefined();
  });
});
