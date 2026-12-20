// Idempotent image submits (#2231).
//
// The editor's agent render flow (and the Screenshot modal) send a
// `request_id` with generateReplicateImage / generateFalImage. It becomes the
// job's Firestore doc id, so a retried submit (a dropped connection, a
// timed-out callable, a second click that raced the first) finds the job the
// first attempt made and returns it instead of charging again. The job doc
// also records a fingerprint of what was asked for: the same id with a
// different model, prompt, tier or source image is refused, never silently
// treated as the earlier request.
//
// Without a request_id the submits behave exactly as before (a fresh uuid).
const crypto = require('crypto');

// URL-safe (the id travels in webhook query strings) and long enough to be
// unguessable per user. Doc ids under users/{uid}/generationJobs.
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{16,100}$/;

/**
 * The request id to use as the job id, null when none was sent.
 * @returns {{ ok: true, requestId: string|null } | { ok: false, reason: string }}
 */
function parseRequestId(raw) {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, requestId: null };
  }
  if (typeof raw !== 'string' || !REQUEST_ID_PATTERN.test(raw)) {
    return {
      ok: false,
      reason:
        'request_id must be 16 to 100 letters, digits, "-" or "_".'
    };
  }
  return { ok: true, requestId: raw };
}

const sha256 = (text) =>
  crypto.createHash('sha256').update(String(text)).digest('hex');

/**
 * What a request asked for, as one hash: the model, the prompt, the output
 * tier and the exact source image (the data URL or URL as sent).
 */
function requestFingerprint({ modelId, prompt, resolution, inputImage }) {
  return sha256(
    JSON.stringify([
      modelId || null,
      prompt || '',
      resolution || null,
      inputImage ? sha256(inputImage) : null
    ])
  );
}

/**
 * The callable's answer for a job an earlier attempt of this request made,
 * or a refusal when the id was used for something else.
 * @returns {{ duplicate: true, response: object } | { conflict: true }}
 */
function existingRequestOutcome(jobId, job, fingerprint) {
  if (job.requestFingerprint !== fingerprint) return { conflict: true };
  return {
    duplicate: true,
    response: {
      success: true,
      jobId,
      status: job.status || 'queued',
      duplicate: true
    }
  };
}

const CONFLICT_MESSAGE =
  'This request_id was already used for a different render. Send a new request_id.';

/**
 * Read the job of an earlier attempt: its callable answer, null when there is
 * none yet. Throws `already-exists` (an HttpsError) when the id was used for
 * a different request.
 */
async function readExistingRequest(jobRef, fingerprint, HttpsError) {
  const snap = await jobRef.get();
  if (!snap.exists) return null;
  const outcome = existingRequestOutcome(jobRef.id, snap.data(), fingerprint);
  if (outcome.conflict) throw new HttpsError('already-exists', CONFLICT_MESSAGE);
  return outcome.response;
}

/** Firestore's create() on a doc that exists (gRPC ALREADY_EXISTS). */
const isAlreadyExistsError = (error) =>
  error?.code === 6 ||
  error?.code === 'already-exists' ||
  /already exists/i.test(error?.message || '');

module.exports = {
  REQUEST_ID_PATTERN,
  parseRequestId,
  requestFingerprint,
  existingRequestOutcome,
  readExistingRequest,
  isAlreadyExistsError
};
