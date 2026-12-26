/* global VERSION */
import * as Sentry from '@sentry/react';

// Firestore aborts its own streaming fetch whenever it tears a channel down
// (idle stream, network change, reconnect) and retries by itself; the
// rejection escapes as an unhandled AbortError with only Firebase frames.
// Nothing in our code can catch or act on it. Matched on the frames, not the
// message, so an AbortError from our own code is still reported.
export function isFirebaseInternalAbort(event) {
  const exception = event.exception?.values?.[0];
  if (exception?.type !== 'AbortError') return false;
  const frames = exception.stacktrace?.frames ?? [];
  const appFrames = frames.filter(
    (frame) => !frame.filename?.includes('@sentry/')
  );
  return (
    appFrames.length > 0 &&
    appFrames.every((frame) => frame.filename?.includes('@firebase/'))
  );
}

// Outcomes the app expects and explains to the user, not faults.
const EXPECTED_CODES = new Set([
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/user-cancelled',
  'functions/unauthenticated',
  'functions/resource-exhausted' // out of tokens
]);

// captureConsoleIntegration reports every console.error, so an error a catch
// block turns into a toast still reaches Sentry. Keep those that carry a real
// Error; drop plain text (A-Frame, three.js and our own diagnostics), user
// cancellations, and refusals our functions make on purpose (details.reason).
export function isConsoleNoise(event, error) {
  if (event.logger !== 'console') return false;
  if (!(error instanceof Error)) return true;
  return (
    error.name === 'AbortError' ||
    EXPECTED_CODES.has(error.code) ||
    !!error.details?.reason
  );
}

if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    release: typeof VERSION !== 'undefined' ? VERSION : undefined,
    integrations: [
      Sentry.browserTracingIntegration({
        // GLTFLoader reads embedded textures through blob: URLs, so every
        // model load fans out into parallel blob fetches that Sentry flags as
        // an "N+1 API Call". They never touch the network; don't span them.
        shouldCreateSpanForRequest: (url) =>
          !url.startsWith('blob:') && !url.startsWith('data:')
      }),
      Sentry.captureConsoleIntegration({ levels: ['error'] })
    ],
    tracesSampleRate: 1.0,
    tracePropagationTargets: [/^https:\/\/3dstreet\.app/],
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
    beforeSend(event, hint) {
      if (isFirebaseInternalAbort(event)) return null;
      if (isConsoleNoise(event, hint?.originalException)) return null;
      // The raw console arguments can hold scene or account data.
      if (event.logger === 'console') delete event.extra?.arguments;
      return event;
    }
  });
  // Session replay is 120 KiB, so it joins once its chunk is here. An error
  // before that is still reported, without a recording.
  import('./sentryReplay.js').then(
    ({ replayIntegration }) => Sentry.addIntegration(replayIntegration()),
    (error) => console.warn('[Sentry] Session replay did not load:', error)
  );
  console.debug('[Sentry] Initialized – error reporting enabled.');

  // index.html shows a message instead of starting the scene when WebGL is
  // unavailable; report it once, grouped, so the count stays visible.
  window.addEventListener('webglunavailable', (event) => {
    Sentry.captureMessage('WebGL unavailable', {
      level: 'warning',
      fingerprint: ['webgl-unavailable'],
      extra: { reason: event.detail }
    });
  });

  // A user ran out of the day's assistant steps (consoleAgent.js). Not a
  // fault: we want the email. One issue per user and limit day, as Sentry
  // mails about new issues, not about repeats of one.
  window.addEventListener('assistantdailylimit', ({ detail }) => {
    Sentry.captureMessage(`Assistant daily limit reached (${detail.tier})`, {
      level: 'error',
      fingerprint: [
        'agent-daily-limit',
        String(detail.uid),
        String(detail.resetAt)
      ],
      user: { id: detail.uid },
      tags: { plan: detail.tier, membership: detail.membership }
    });
  });
} else {
  console.debug('[Sentry] DSN not set – error reporting disabled.');
}
