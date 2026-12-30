/* Local step 0 prerequisite only: does not enable or dispatch network traffic. */
const fs = require('node:fs');
const path = require('node:path');

const ledgerPath = path.resolve('.local-living/google-root-budget.json');
const LIMIT = 20;

function durableWrite(file, value, flags) {
  const fd = fs.openSync(file, flags, 0o600);
  try {
    fs.writeFileSync(fd, JSON.stringify(value, null, 2) + '\n');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

// Call only after establishing the historical count. Never resets an existing file.
function initialize(file = ledgerPath) {
  durableWrite(file, { version: 1, limit: LIMIT, reserved: 0 }, 'wx');
}

// Reserve before dispatch, including retries. Failed dispatches are never refunded.
// A crash, concurrent writer, missing ledger or malformed ledger fails closed.
function reserveRoot(file = ledgerPath) {
  const lock = file + '.lock';
  const fd = fs.openSync(lock, 'wx', 0o600);
  try {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (state.version !== 1 || state.limit !== LIMIT ||
        !Number.isInteger(state.reserved) || state.reserved < 0 ||
        state.reserved >= LIMIT) {
      throw Error('Root request budget invalid or exhausted');
    }
    state.reserved++;
    durableWrite(file, state, 'w');
    return state.reserved;
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}

module.exports = { initialize, reserveRoot, ledgerPath, LIMIT };
