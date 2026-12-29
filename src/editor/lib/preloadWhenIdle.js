const START_DELAY_MS = 3000;

/**
 * Download code the user is likely to need soon, one piece at a time, once the
 * page has had a few seconds for the scene's own downloads. A failure is
 * silent: whatever needs the code asks for it again and reports then.
 *
 * @param {Array<() => Promise>} loads
 * @returns {() => void} cancel
 */
export function preloadWhenIdle(loads) {
  let cancelled = false;
  const timer = setTimeout(async () => {
    for (const load of loads) {
      await new Promise((resolve) =>
        // Not in Safari.
        window.requestIdleCallback
          ? window.requestIdleCallback(resolve, { timeout: 5000 })
          : setTimeout(resolve, 200)
      );
      if (cancelled) return;
      await load().catch(() => {});
    }
  }, START_DELAY_MS);
  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}
