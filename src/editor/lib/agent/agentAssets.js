/* global AFRAME */
/**
 * Wait, bounded, for models and textures before the agent takes a picture.
 * Until its file lands a model is drawn as a ghost box, and an agent that sees
 * one concludes the model is missing and "fixes" it.
 */
const POLL_MS = 150;
// A model starts loading a moment after its entity is created.
const QUIET_POLLS = 3;

const wait = (ms, signal) =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

/** Assets still loading when it gives up (0 = the scene is complete). */
export async function waitForSceneAssets({ timeoutMs = 10000, signal } = {}) {
  if (signal?.aborted) return 0;
  const tracker =
    AFRAME.scenes?.[0]?.systems?.['asset-load-status']?.tracker ?? null;
  if (!tracker) return 0;
  const loading = () => tracker.getSummary().pending;
  const deadline = Date.now() + timeoutMs;
  let quiet = 0;
  while (Date.now() < deadline && !signal?.aborted) {
    quiet = loading() ? 0 : quiet + 1;
    if (quiet >= QUIET_POLLS) return 0;
    await wait(POLL_MS, signal);
  }
  return loading();
}
