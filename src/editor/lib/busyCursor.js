// Show the working cursor while something slow happens on the page.

const BUSY_CLASS = 'is-busy';
// Never leave the cursor busy for a download that hangs.
const MAX_BUSY_MS = 10000;

let running = 0;

// Resolves after the browser has painted what is on the page now.
const painted = () =>
  new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
  });

/**
 * Run `work` with the working cursor showing from before it starts until it
 * has finished and its result is on screen.
 * @param {() => (void|Promise<void>)} work
 */
export async function withBusyCursor(work) {
  running++;
  document.body.classList.add(BUSY_CLASS);
  let timer;
  try {
    await painted();
    await Promise.race([
      work(),
      new Promise((resolve) => {
        timer = setTimeout(resolve, MAX_BUSY_MS);
      })
    ]);
    await painted();
  } finally {
    clearTimeout(timer);
    running--;
    if (running === 0) document.body.classList.remove(BUSY_CLASS);
  }
}
