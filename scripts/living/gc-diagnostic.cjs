/* global startupProof */
// Diagnostic intervention only. Never use forced-GC samples as a runtime budget.
module.exports = async function collect({ page, cdp, iteration }) {
  const sample = async () => ({
    time: await page.evaluate(() => performance.now()),
    ...(await cdp.send('Runtime.getHeapUsage'))
  });
  const before = await sample();
  await cdp.send('HeapProfiler.collectGarbage');
  const withProof = await sample();
  // The caller has already copied the complete round to Node. Keep global
  // frame/task/sample instrumentation intact to expose its retained overhead.
  await page.evaluate(() => {
    delete startupProof.replacement;
  });
  await cdp.send('HeapProfiler.collectGarbage');
  const withoutProof = await sample();
  return {
    iteration,
    before,
    withProof,
    withoutProof,
    caveat:
      'Two forced collections outside active rendering: first retains the round proof, second drops it. App and global instrumentation remain. Diagnostic only; not fixed-memory or performance acceptance.'
  };
};
