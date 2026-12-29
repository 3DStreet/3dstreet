/**
 * Wraps `fn` to run at most once per frame, always ending on the newest
 * arguments: at once when idle, then on the next frame if called again
 * meanwhile. A mouse reports faster than frames, and a scene raycast per event
 * queues them up, so a drag preview trails the cursor.
 */
export function latestPerFrame(fn) {
  let waiting = false;
  let latest = null;
  const run = () => {
    const args = latest;
    latest = null;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      if (latest) run();
    });
    fn(...args);
  };
  return (...args) => {
    latest = args;
    if (!waiting) run();
  };
}
