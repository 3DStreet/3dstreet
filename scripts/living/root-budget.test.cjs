const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { initialize, reserveRoot } = require('./root-budget.cjs');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'living-budget-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'budget.json');
}

test('persists all 20 reservations; retries cannot refund or reset the budget', (t) => {
  const file = fixture(t);
  initialize(file);
  for (let i = 1; i <= 20; i++) {
    assert.equal(reserveRoot(file), i);
    assert.equal(JSON.parse(fs.readFileSync(file)).reserved, i);
  }
  assert.throws(() => reserveRoot(file));
  assert.throws(() => initialize(file));
  assert.equal(JSON.parse(fs.readFileSync(file)).reserved, 20);
});

test('missing, corrupt, altered and locked budgets fail closed', (t) => {
  const file = fixture(t);
  assert.throws(() => reserveRoot(file));
  for (const body of ['{', '{"version":1,"limit":21,"reserved":0}',
    '{"version":1,"limit":20,"reserved":-1}']) {
    fs.writeFileSync(file, body);
    assert.throws(() => reserveRoot(file));
    assert.equal(fs.readFileSync(file, 'utf8'), body);
  }
  fs.unlinkSync(file);
  initialize(file);
  fs.writeFileSync(file + '.lock', '');
  assert.throws(() => reserveRoot(file));
  assert.equal(JSON.parse(fs.readFileSync(file)).reserved, 0);
});
