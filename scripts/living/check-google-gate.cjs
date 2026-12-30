/* Real browser, exclusively loopback mock transport. Never sends Google traffic. */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { initialize, ledgerPath } = require('./root-budget.cjs');
const realLedgerBefore = fs.readFileSync(ledgerPath);
const { createGate } = require('./google-request-gate.cjs');
const out = path.resolve('.local-living/evidence', `google-gate-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
const file = path.join(out, 'MOCK-budget.json');
initialize(file);
const receipts = [];
const server = http.createServer((req, res) => {
  if (req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(
      '<h1>Step 0 request gate: local mock only</h1><pre id="result">Running</pre>'
    );
    return;
  }
  if (req.url === '/probe.bin') {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream',
      'Content-Length': 1000000, 'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*' });
    res.end(Buffer.alloc(1000000, 65));
    return;
  }
  if (req.url === '/mock-root' || req.url === '/mock-child') {
    const reserved = JSON.parse(fs.readFileSync(file)).reserved;
    receipts.push({ kind: req.url, reservedBeforeReceipt: reserved });
    const status =
      req.url === '/mock-root' && reserved === 1
        ? 302
        : req.url === '/mock-root' && reserved === 2
          ? 503
          : 200;
    res.writeHead(status, {
      'Access-Control-Allow-Origin': '*',
      'Content-Type': 'application/json',
      ...(status === 302 ? { Location: '/redirect-must-not-dispatch' } : {})
    });
    res.end('{}');
    return;
  }
  receipts.push({ kind: 'unexpected-local-request' });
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
    const gate = createGate({ localOrigin: origin, file });
    // The only transport maps every allowed remote request onto this local server.
    // Keep the gate's real default redirect/retry options; no credential is read.
    await context.route('**/*', (actual) =>
      gate.handle({
        request: () => actual.request(),
        continue: () => actual.continue(),
        abort: () => actual.abort(),
        fulfill: (value) => actual.fulfill(value),
        fetch: (options) =>
          actual.fetch({
            ...options,
            url:
              origin +
              (new URL(actual.request().url()).pathname.endsWith('root.json')
                ? '/mock-root'
                : new URL(actual.request().url()).pathname.endsWith('probe.glb')
                  ? '/probe.bin' : '/mock-child')
          })
      })
    );
    const page = await context.newPage();
    await page.goto(origin);
    const results = await page.evaluate(async () => {
      const root = 'https://tile.googleapis.com/v1/3dtiles/root.json?key=TEST';
      const child =
        'https://tile.googleapis.com/v1/3dtiles/datasets/test/files/a.glb?key=TEST&session=TEST';
      const request = async (url) => {
        try {
          return (await fetch(url)).status;
        } catch {
          return 'blocked';
        }
      };
      const beforeRoot = await request(child);
      const roots = [];
      for (let i = 0; i < 21; i++) roots.push(await request(root));
      const afterRoot = await request(child);
      const otherServices = [];
      for (const url of [
        'https://tile.googleapis.com/v1/2dtiles/0/0/0?key=TEST',
        'https://maps.googleapis.com/maps/api/elevation/json?key=TEST',
        'https://example.com/'
      ])
        {otherServices.push(await request(url));}
      return { beforeRoot, roots, afterRoot, otherServices };
    });
    assert.equal(results.beforeRoot, 'blocked');
    assert.deepEqual(results.roots, [
      'blocked',
      'blocked',
      ...Array(18).fill(200),
      'blocked'
    ]);
    assert.equal(results.afterRoot, 200);
    assert.deepEqual(results.otherServices, Array(3).fill('blocked'));
    assert.equal(receipts.filter((r) => r.kind === '/mock-root').length, 20);
    assert.deepEqual(
      receipts
        .filter((r) => r.kind === '/mock-root')
        .map((r) => r.reservedBeforeReceipt),
      Array.from({ length: 20 }, (_, i) => i + 1)
    );
    assert.equal(
      receipts.some((r) => r.kind === 'unexpected-local-request'),
      false
    );
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', { offline: false,
      latency: 40, downloadThroughput: 20e6 / 8, uploadThroughput: 20e6 / 8 });
    const transportProbe = await page.evaluate(async () => {
      const samples = [];
      for (const kind of ['direct', 'gated', 'gated', 'direct']) {
        const url = kind === 'direct' ? '/probe.bin' :
          'https://tile.googleapis.com/v1/3dtiles/datasets/test/files/probe.glb?key=TEST&session=TEST';
        const start = performance.now();
        const bytes = (await (await fetch(url)).arrayBuffer()).byteLength;
        samples.push({ kind, bytes, elapsedMs: performance.now() - start });
      }
      return { network: { mbps: 20, latencyMs: 40 }, samples,
        caveat: 'Loopback payload calibration only; not city performance.' };
    });
    for (const sample of transportProbe.samples) { assert.equal(sample.bytes, 1000000); }
    assert.deepEqual(fs.readFileSync(ledgerPath), realLedgerBefore);
    const report = {
      browser: browser.version(),
      mockOnly: true,
      paidRequests: 0,
      results,
      transportProbe,
      receipts,
      gate: gate.snapshot(),
      actualGoogleLedgerUnmodified: true
    };
    fs.writeFileSync(
      path.join(out, 'result.json'),
      JSON.stringify(report, null, 2)
    );
    await page.evaluate((value) => {
      document.querySelector('#result').textContent = JSON.stringify(
        value,
        null,
        2
      );
    }, report);
    await page.screenshot({ path: path.join(out, 'gate.png'), fullPage: true });
  } finally {
    await context.close();
    await browser.close();
    server.close();
  }
  console.log(path.relative(process.cwd(), out));
}
main().catch(() => {
  server.close();
  console.error('Local gate check failed; private details suppressed.');
  process.exitCode = 1;
});
