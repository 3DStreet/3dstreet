import { describe, expect, it } from 'vitest';
import {
  isConsoleNoise,
  isFirebaseInternalAbort
} from '../../../src/editor/instrument.js';

const event = (type, filenames) => ({
  exception: {
    values: [
      {
        type,
        stacktrace: { frames: filenames.map((filename) => ({ filename })) }
      }
    ]
  }
});

const SENTRY = './node_modules/@sentry/browser/build/npm/esm/prod/helpers.js';
const WEBCHANNEL =
  './node_modules/@firebase/webchannel-wrapper/dist/webchannel-blob/esm/webchannel_blob_es2018.js';
const FIRESTORE = './node_modules/@firebase/firestore/dist/common.esm.js';

describe('isFirebaseInternalAbort', () => {
  it('drops an AbortError thrown entirely inside Firebase', () => {
    expect(
      isFirebaseInternalAbort(
        event('AbortError', [SENTRY, FIRESTORE, WEBCHANNEL])
      )
    ).toBe(true);
  });

  it('keeps an AbortError with a frame from our own code', () => {
    expect(
      isFirebaseInternalAbort(
        event('AbortError', [WEBCHANNEL, './src/editor/api/scene.js'])
      )
    ).toBe(false);
  });

  it('keeps an AbortError with no stack to judge by', () => {
    expect(isFirebaseInternalAbort(event('AbortError', []))).toBe(false);
  });

  it('keeps other errors from Firebase', () => {
    expect(isFirebaseInternalAbort(event('TypeError', [WEBCHANNEL]))).toBe(
      false
    );
  });

  it('keeps events without an exception', () => {
    expect(isFirebaseInternalAbort({ message: 'hi' })).toBe(false);
  });
});

describe('isConsoleNoise', () => {
  const fromConsole = { logger: 'console' };
  const withFields = (fields) => Object.assign(new Error('x'), fields);

  it('keeps a caught error logged with console.error', () => {
    expect(
      isConsoleNoise(fromConsole, withFields({ code: 'permission-denied' }))
    ).toBe(false);
  });

  it('drops plain text', () => {
    expect(isConsoleNoise(fromConsole, undefined)).toBe(true);
    expect(isConsoleNoise(fromConsole, 'text')).toBe(true);
  });

  it('drops cancellations and refusals made on purpose', () => {
    for (const fields of [
      { name: 'AbortError' },
      { code: 'auth/popup-closed-by-user' },
      { code: 'functions/resource-exhausted' },
      {
        code: 'functions/permission-denied',
        details: { reason: 'org-inactive' }
      }
    ]) {
      expect(isConsoleNoise(fromConsole, withFields(fields))).toBe(true);
    }
  });

  it('never touches events that did not come from the console', () => {
    expect(isConsoleNoise({}, undefined)).toBe(false);
  });
});
