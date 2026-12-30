/* Step 0 benchmark-only gate. No credentials, automatic retry, or logging. */
const { reserveRoot, ledgerPath, LIMIT } = require('./root-budget.cjs');

// Conservative authorization envelope, not the published unit price or an invoice.
const ROOT_RESERVE_USD = 0.25;
const TOTAL_USD = 5;

function classify(raw, method = 'GET') {
  try {
    const url = new URL(raw);
    if (
      method !== 'GET' ||
      url.origin !== 'https://tile.googleapis.com' ||
      url.username ||
      url.password ||
      url.hash ||
      !url.searchParams.get('key')
    ) {
      return 'blocked';
    }
    const names = [...url.searchParams.keys()];
    if (
      new Set(names).size !== names.length ||
      names.some((name) => !['key', 'session'].includes(name))
    ) {
      return 'blocked';
    }
    if (url.pathname === '/v1/3dtiles/root.json') return 'root';
    if (
      /^\/v1\/3dtiles\/datasets\/[A-Za-z0-9_./-]+\.(json|glb)$/.test(
        url.pathname
      ) &&
      !url.pathname.includes('..') &&
      url.searchParams.get('session')
    ) {
      return 'child';
    }
  } catch {
    /* Malformed input fails closed without exposing the URL. */
  }
  return 'blocked';
}

function createGate({ localOrigin, file = ledgerPath, dispatch } = {}) {
  const local = new URL(localOrigin);
  if (
    local.protocol !== 'http:' ||
    local.hostname !== '127.0.0.1' ||
    local.origin !== localOrigin ||
    LIMIT * ROOT_RESERVE_USD > TOTAL_USD
  ) {
    throw Error('Invalid local gate configuration');
  }
  // route.fetch explicitly disables its retry and redirect mechanisms. A redirect
  // response is aborted, never followed or fulfilled to the browser.
  const send =
    dispatch ||
    ((route) =>
      route.fetch({
        maxRedirects: 0,
        maxRetries: 0,
        timeout: 20000
      }));
  const counts = {
    local: 0,
    blocked: 0,
    roots: 0,
    children: 0,
    failed: 0,
    redirects: 0,
    lastCumulativeRoot: null
  };
  let rootSucceeded = false;
  async function handle(route) {
    let response;
    try {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === localOrigin) {
        counts.local++;
        return await route.continue();
      }
      const kind = classify(request.url(), request.method());
      if (kind === 'blocked' || (kind === 'child' && !rootSucceeded)) {
        counts.blocked++;
        return await route.abort();
      }
      if (kind === 'root') {
        // Synchronous fsync completes before dispatch, including failed attempts.
        counts.lastCumulativeRoot = reserveRoot(file);
        counts.roots++;
      } else {
        counts.children++;
      }
      response = await send(route);
      const status = response.status();
      if (status >= 300 && status < 400) {
        counts.redirects++;
        return await route.abort();
      }
      if (status < 200 || status >= 300) {
        counts.failed++;
        return await route.abort();
      }
      if (kind === 'root') rootSucceeded = true;
      await route.fulfill({ response });
    } catch {
      counts.failed++;
      await route.abort().catch(() => {});
    } finally {
      if (response?.dispose) await response.dispose().catch(() => {});
    }
  }
  return {
    handle,
    snapshot: () => ({
      ...counts,
      reservedUpperBoundUsd:
        counts.lastCumulativeRoot === null
          ? null
          : counts.lastCumulativeRoot * ROOT_RESERVE_USD,
      rootLimit: LIMIT,
      totalAuthorizedUsd: TOTAL_USD
    })
  };
}
module.exports = { classify, createGate, ROOT_RESERVE_USD, TOTAL_USD };
