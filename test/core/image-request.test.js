/* global describe, it */

/**
 * Idempotent image submits (#2231): a request_id is the job id, a retry
 * returns the first attempt's job, and the same id for a different request is
 * refused.
 */

const assert = require('assert');
const {
  parseRequestId,
  requestFingerprint,
  existingRequestOutcome,
  readExistingRequest,
  isAlreadyExistsError
} = require('../../public/functions/image-request.js');

class FakeHttpsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const base = {
  modelId: 'nano-banana-pro',
  prompt: 'Photoreal street',
  resolution: '2K',
  inputImage: 'data:image/jpeg;base64,AAAA'
};

describe('image request idempotency', () => {
  it('accepts no request id (old clients) and a well-formed one', () => {
    assert.deepStrictEqual(parseRequestId(undefined), {
      ok: true,
      requestId: null
    });
    assert.deepStrictEqual(parseRequestId(''), { ok: true, requestId: null });
    const id = 'render_3f2a9c1e-77b0-4d1e-9c55-0a1b2c3d4e5f_1';
    assert.deepStrictEqual(parseRequestId(id), { ok: true, requestId: id });
  });

  it('refuses ids that could not be doc ids or URL parameters', () => {
    for (const bad of ['short', 'a/b/c/d/e/f/g/h/i/j', 'x'.repeat(101), 42]) {
      assert.strictEqual(parseRequestId(bad).ok, false, String(bad));
    }
  });

  it('fingerprints every material field, the source image included', () => {
    const same = requestFingerprint({ ...base });
    assert.strictEqual(requestFingerprint(base), same);
    for (const change of [
      { modelId: 'nano-banana-2' },
      { prompt: 'Watercolor' },
      { resolution: '4K' },
      { inputImage: 'data:image/jpeg;base64,BBBB' }
    ]) {
      assert.notStrictEqual(
        requestFingerprint({ ...base, ...change }),
        same,
        JSON.stringify(change)
      );
    }
  });

  it("returns the first attempt's job for a retry, without charging", () => {
    const fingerprint = requestFingerprint(base);
    const outcome = existingRequestOutcome(
      'render_abcdefghijklmnop_1',
      { status: 'running', requestFingerprint: fingerprint, tokenCost: 3 },
      fingerprint
    );
    assert.deepStrictEqual(outcome.response, {
      success: true,
      jobId: 'render_abcdefghijklmnop_1',
      status: 'running',
      duplicate: true
    });
    // No remainingTokens: nothing was charged by this call.
    assert.strictEqual('remainingTokens' in outcome.response, false);
  });

  it('refuses the same id for a different request', async () => {
    const jobRef = {
      id: 'render_abcdefghijklmnop_1',
      get: async () => ({
        exists: true,
        data: () => ({
          status: 'succeeded',
          requestFingerprint: requestFingerprint(base)
        })
      })
    };
    await assert.rejects(
      readExistingRequest(
        jobRef,
        requestFingerprint({ ...base, prompt: 'other' }),
        FakeHttpsError
      ),
      (error) => error.code === 'already-exists'
    );
    const missing = { id: 'x', get: async () => ({ exists: false }) };
    assert.strictEqual(
      await readExistingRequest(missing, 'f', FakeHttpsError),
      null
    );
  });

  it("recognises Firestore's create() conflict", () => {
    assert.ok(isAlreadyExistsError({ code: 6 }));
    assert.ok(
      isAlreadyExistsError({
        message: '6 ALREADY_EXISTS: Document already exists'
      })
    );
    assert.ok(!isAlreadyExistsError({ code: 5 }));
  });
});
