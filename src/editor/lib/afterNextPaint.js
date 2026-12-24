/**
 * Run heavy main-thread work after the browser has drawn the current UI
 * change, so a click shows its result (a modal, a loading state) first. React
 * flushes the effects of a click before the paint, so neither a handler nor an
 * effect is late enough on its own.
 * @param {() => void} callback
 * @returns {() => void} cancels the callback if it has not run yet
 */
export function afterNextPaint(callback) {
  let timeoutId;
  const frameId = requestAnimationFrame(() => {
    timeoutId = setTimeout(callback, 0);
  });
  return () => {
    cancelAnimationFrame(frameId);
    clearTimeout(timeoutId);
  };
}
