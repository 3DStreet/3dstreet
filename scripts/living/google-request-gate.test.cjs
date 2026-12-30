const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { initialize } = require('./root-budget.cjs');
const { classify, createGate } = require('./google-request-gate.cjs');
const origin = 'http://127.0.0.1:12345';
const root = 'https://tile.googleapis.com/v1/3dtiles/root.json?key=TEST';
const child =
  'https://tile.googleapis.com/v1/3dtiles/datasets/test/files/a.glb?key=TEST&session=TEST';
function setup(t, dispatch) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'living-gate-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'budget.json');
  initialize(file);
  return { file, gate: createGate({ localOrigin: origin, file, dispatch }) };
}
function route(url, status = 200) {
  const calls = [];
  return {
    calls,
    request: () => ({ url: () => url, method: () => 'GET' }),
    continue: async () => calls.push('continue'),
    abort: async () => calls.push('abort'),
    fulfill: async () => calls.push('fulfill'),
    fetch: async (options) => {
      calls.push(options);
      return { status: () => status, dispose: async () => {} };
    }
  };
}
test('allowlist rejects other services, malformed paths, methods and credentials', () => {
  assert.equal(classify(root), 'root');
  assert.equal(classify(child), 'child');
  for (const url of [
    root.replace('https:', 'http:'),
    root.replace('.com/', '.com.evil/'),
    root.replace('/3dtiles/', '/2dtiles/'),
    root + '&key=OTHER',
    root + '&callback=x',
    root.replace('root.json', '%72oot.json'),
    root + '#x',
    root.replace('tile.googleapis.com', 'user@tile.googleapis.com'),
    child.replace('session=TEST', 'unknown=TEST'),
    'invalid'
  ]) {
    assert.equal(classify(url), 'blocked');
  }
  assert.equal(classify(root, 'POST'), 'blocked');
});
test('reserves durably before every dispatch; blocks 21st across recreated gates', async (t) => {
  let sent = 0;
  const { file, gate } = setup(t, async () => {
    assert.equal(JSON.parse(fs.readFileSync(file)).reserved, ++sent);
    return { status: () => 200 };
  });
  for (let i = 0; i < 19; i++) await gate.handle(route(root));
  const restarted = createGate({
    localOrigin: origin,
    file,
    dispatch: async () => {
      assert.equal(JSON.parse(fs.readFileSync(file)).reserved, ++sent);
      return { status: () => 200 };
    }
  });
  await restarted.handle(route(root));
  const denied = route(root);
  await restarted.handle(denied);
  assert.deepEqual(denied.calls, ['abort']);
  assert.equal(sent, 20);
  assert.equal(restarted.snapshot().reservedUpperBoundUsd, 5);
});
test('default dispatch disables retries and redirects; failures consume budget', async (t) => {
  const { file, gate } = setup(t);
  for (const status of [302, 429, 503, 200]) {
    const request = route(root, status);
    await gate.handle(request);
    assert.deepEqual(request.calls[0], {
      maxRedirects: 0,
      maxRetries: 0,
      timeout: 20000
    });
    assert.equal(request.calls[1], status === 200 ? 'fulfill' : 'abort');
  }
  assert.equal(JSON.parse(fs.readFileSync(file)).reserved, 4);
  assert.equal(gate.snapshot().redirects, 1);
});
test('children require successful root; other services never dispatch; missing ledger fails closed', async (t) => {
  const { file, gate } = setup(t);
  const before = route(child);
  await gate.handle(before);
  assert.deepEqual(before.calls, ['abort']);
  await gate.handle(route(root));
  const after = route(child);
  await gate.handle(after);
  assert.equal(after.calls.at(-1), 'fulfill');
  const other = route(
    'https://maps.googleapis.com/maps/api/elevation/json?key=TEST'
  );
  await gate.handle(other);
  assert.deepEqual(other.calls, ['abort']);
  fs.unlinkSync(file);
  const missing = route(root);
  await gate.handle(missing);
  assert.deepEqual(missing.calls, ['abort']);
});
