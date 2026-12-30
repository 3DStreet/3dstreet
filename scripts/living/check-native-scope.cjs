/* Step 0 loopback-only CDP transport experiment. No paid traffic or credentials. */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { initialize, reserveRoot, ledgerPath } = require('./root-budget.cjs');
const out = path.resolve(
  '.local-living/evidence',
  `native-scope-${Date.now()}`
);
fs.mkdirSync(out, { recursive: true });
const file = path.join(out, 'MOCK-budget.json');
initialize(file);
const before = fs.readFileSync(ledgerPath);
const receipts = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end('<h1>Local native transport calibration</h1><pre></pre>');
  }
  if (url.pathname === '/worker.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript' });
    return res.end(
      `async function probe(){const r=[];for(const p of ['/root','/redirect','/forbidden']){try{r.push((await fetch(p)).status)}catch{r.push('blocked')}}return r} if('onconnect' in self){onconnect=e=>{const p=e.ports[0];p.onmessage=async()=>p.postMessage(await probe());p.start()}}else{onmessage=async()=>postMessage(await probe())}`
    );
  }
  const reserved = JSON.parse(fs.readFileSync(file)).reserved;
  receipts.push({ path: url.pathname, reserved });
  if (url.pathname === '/root' || url.pathname === '/redirect') {
    res.writeHead(url.pathname === '/redirect' ? 302 : 200, {
      Location: '/forbidden',
      'Cache-Control': 'no-store'
    });
    return res.end('{}');
  }
  if (url.pathname === '/probe') {
    res.writeHead(200, {
      'Content-Length': 1000000,
      'Cache-Control': 'no-store'
    });
    return res.end(Buffer.alloc(1000000, 65));
  }
  res.writeHead(500).end();
});
async function main() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const endpoint = process.env.LIVING_BROWSER_ENDPOINT_FILE;
  const browser = endpoint
    ? await chromium.connect(fs.readFileSync(endpoint, 'utf8'))
    : await chromium.launch({ headless: true, chromiumSandbox: true });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    const errors = [];
    cdp.on('Fetch.requestPaused', async (event) => {
      const fail = () =>
        cdp.send('Fetch.failRequest', {
          requestId: event.requestId,
          errorReason: 'BlockedByClient'
        });
      try {
        const url = new URL(event.request.url);
        if (
          url.origin !== origin ||
          !['/', '/root', '/redirect', '/worker.js'].includes(url.pathname)
        ) {
          await fail();
        } else if (event.responseStatusCode !== undefined) {
          if (
            event.responseStatusCode < 200 ||
            event.responseStatusCode >= 300
          ) {
            await fail();
          } else {
            await cdp.send('Fetch.continueResponse', {
              requestId: event.requestId
            });
          }
        } else {
          if (url.pathname === '/root') {
            reserveRoot(file);
          }
          await cdp.send('Fetch.continueRequest', {
            requestId: event.requestId
          });
        }
      } catch {
        errors.push('request rejected');
        await fail().catch(() => {});
      }
    });
    await cdp.send('Fetch.enable', {
      patterns: [
        { urlPattern: '*', requestStage: 'Request' },
        { urlPattern: '*', requestStage: 'Response' }
      ]
    });
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 40,
      downloadThroughput: 20e6 / 8,
      uploadThroughput: 20e6 / 8
    });
    await page.goto(origin);
    const results = {};
    results.page = await page.evaluate(async () => {
      const r = [];
      for (const p of ['/root', '/redirect', '/forbidden']) {
        try {
          r.push((await fetch(p)).status);
        } catch {
          r.push('blocked');
        }
      }
      return r;
    });
    for (const shared of [false, true]) {
      results[shared ? 'shared' : 'dedicated'] = await page.evaluate(
        (shared) =>
          new Promise((resolve) => {
            const worker = shared
              ? new SharedWorker('/worker.js')
              : new Worker('/worker.js');
            const channel = shared ? worker.port : worker;
            const finish = (value) => {
              clearTimeout(timer);
              if (shared) {
                channel.close();
              } else {
                worker.terminate();
              }
              resolve(value);
            };
            const timer = setTimeout(() => finish('timeout'), 5000);
            channel.onmessage = (e) => finish(e.data);
            if (shared) {
              channel.start();
            }
            channel.postMessage('probe');
          }),
        shared
      );
    }
    const popupPromise = context.waitForEvent('page', { timeout: 5000 });
    await page.evaluate(() => {
      window.open('/');
    });
    const popup = await popupPromise;
    await popup.waitForLoadState('load', { timeout: 5000 });
    results.popup = await popup.evaluate(async () => {
      const r = [];
      for (const p of ['/root', '/redirect', '/forbidden']) {
        try {
          r.push((await fetch(p)).status);
        } catch {
          r.push('blocked');
        }
      }
      return r;
    });
    await popup.close();
    assert.deepEqual(fs.readFileSync(ledgerPath), before);
    const report = {
      browser: browser.version(),
      mockOnly: true,
      paidRequests: 0,
      results,
      receipts,
      reservationCount: JSON.parse(fs.readFileSync(file)).reserved,
      network: { mbps: 20, latencyMs: 40 },
      errors,
      actualGoogleLedgerUnmodified: true,
      limitation:
        'Diagnostic only: missing interception is reported, never accepted for paid traffic.'
    };
    fs.writeFileSync(
      path.join(out, 'result.json'),
      JSON.stringify(report, null, 2)
    );
    await page.evaluate((value) => {
      document.querySelector('pre').textContent = JSON.stringify(
        value,
        null,
        2
      );
    }, report);
    assert.deepEqual(results.page, [200, 'blocked', 'blocked']);
    await page.screenshot({
      path: path.join(out, 'calibration.png'),
      fullPage: true
    });
  } finally {
    await context.close();
    await browser.close();
    server.close();
  }
  console.log(path.relative(process.cwd(), out));
}
main().catch(() => {
  server.close();
  console.error(
    'Native local transport experiment failed; details suppressed.'
  );
  process.exitCode = 1;
});
