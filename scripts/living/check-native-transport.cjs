/* Step 0 loopback-only CDP transport experiment. No paid traffic or credentials. */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { initialize, reserveRoot, ledgerPath } = require('./root-budget.cjs');
const out = path.resolve(
  '.local-living/evidence',
  `native-transport-${Date.now()}`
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
  const reserved = JSON.parse(fs.readFileSync(file)).reserved;
  receipts.push({ path: url.pathname, reserved });
  if (url.pathname === '/root') {
    res.writeHead(reserved === 1 ? 302 : reserved === 2 ? 503 : 200, {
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
          !['/', '/root', '/probe'].includes(url.pathname)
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
    const roots = await page.evaluate(async () => {
      const results = [];
      for (let i = 0; i < 21; i++) {
        try {
          results.push((await fetch('/root')).status);
        } catch {
          results.push('blocked');
        }
      }
      return results;
    });
    assert.deepEqual(roots, [
      'blocked',
      'blocked',
      ...Array(18).fill(200),
      'blocked'
    ]);
    assert.deepEqual(
      receipts.filter((r) => r.path === '/root').map((r) => r.reserved),
      Array.from({ length: 20 }, (_, i) => i + 1)
    );
    assert.equal(
      receipts.some((r) => r.path === '/forbidden'),
      false
    );
    const samples = [];
    for (const kind of ['direct', 'native', 'native', 'direct']) {
      if (kind === 'direct') {
        await cdp.send('Fetch.disable');
      } else {
        await cdp.send('Fetch.enable', {
          patterns: [
            { urlPattern: '*', requestStage: 'Request' },
            { urlPattern: '*', requestStage: 'Response' }
          ]
        });
      }
      const sample = await page.evaluate(async () => {
        const start = performance.now();
        const bytes = (await (await fetch('/probe')).arrayBuffer()).byteLength;
        return { bytes, elapsedMs: performance.now() - start };
      });
      assert.equal(sample.bytes, 1000000);
      samples.push({ kind, ...sample });
    }
    assert.deepEqual(fs.readFileSync(ledgerPath), before);
    const report = {
      browser: browser.version(),
      mockOnly: true,
      paidRequests: 0,
      roots,
      receipts,
      samples,
      network: { mbps: 20, latencyMs: 40 },
      errors,
      actualGoogleLedgerUnmodified: true,
      limitation:
        'Page-session experiment only. Worker/popup coverage and live dispatch are not certified.'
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
