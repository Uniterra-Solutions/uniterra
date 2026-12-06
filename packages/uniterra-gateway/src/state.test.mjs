/**
 * The state record is the one thing the CLI trusts about a running gateway.
 * These tests pin its two properties: a record that is not complete is not a
 * running gateway, and a record that a later gateway owns survives an earlier
 * one's disposal.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { isGatewayState, readState, removeStateOf, statePathOf, writeState } from './state.js';

function scratch() {
  return mkdtempSync(join(tmpdir(), 'uniterra-gateway-test-'));
}

function record(overrides = {}) {
  return {
    schemaVersion: 1,
    pid: 1234,
    home: '/tmp/home',
    origin: 'http://127.0.0.1:3080',
    url: 'http://127.0.0.1:3080/?token=secret',
    injections: [{ kind: 'global', name: 'x', value: 1 }],
    startedAt: '2026-12-03T00:00:00.000Z',
    version: '0.22.0',
    ...overrides,
  };
}

test('an absent record is absent, not unreadable', () => {
  const home = scratch();
  try {
    assert.deepEqual(readState(statePathOf(home)), { kind: 'absent' });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('a written record is readable and owner-only', () => {
  const home = scratch();
  try {
    const path = statePathOf(home);
    writeState(path, record());
    const read = readState(path);
    assert.equal(read.kind, 'ok');
    assert.equal(read.state.origin, 'http://127.0.0.1:3080');
    assert.equal(statSync(path).mode & 0o777, 0o600);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('a torn file is unreadable, never a running gateway', () => {
  const home = scratch();
  try {
    const path = statePathOf(home);
    writeState(path, record());
    writeFileSync(path, '{"schemaVersion":1');
    assert.equal(readState(path).kind, 'unreadable');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('a complete record of another schema or a missing field is not a gateway', () => {
  assert.equal(isGatewayState(record({ schemaVersion: 2 })), false);
  assert.equal(isGatewayState(record({ pid: 0 })), false);
  assert.equal(isGatewayState(record({ injections: undefined })), false);
  assert.equal(isGatewayState({ ...record(), url: '' }), false);
  assert.equal(isGatewayState(record()), true);
});

test('disposal removes only the caller’s own record', () => {
  const home = scratch();
  try {
    const path = statePathOf(home);
    writeState(path, record({ pid: 111 }));
    assert.equal(removeStateOf(path, 222), false);
    assert.equal(readState(path).kind, 'ok');
    assert.equal(removeStateOf(path, 111), true);
    assert.equal(readState(path).kind, 'absent');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('the written bytes stay valid JSON a human can inspect', () => {
  const home = scratch();
  try {
    const path = statePathOf(home);
    writeState(path, record());
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    assert.equal(parsed.pid, 1234);
    assert.equal(parsed.injections.length, 1);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

/**
 * A pid that no process holds, found by asking the operating system instead of
 * assuming one. `removeStateOf` and `writeState` both consult this question, so
 * the test must not guess its answer.
 * @returns {number} a pid `kill(pid, 0)` reports as gone.
 */
function deadPid() {
  for (let candidate = 999_999; candidate > 999_000; candidate -= 1) {
    try {
      process.kill(candidate, 0);
    } catch (error) {
      if (error?.code === 'ESRCH') return candidate;
    }
  }
  throw new Error('found no dead pid to test with');
}

test('an empty slot takes the record, and says it wrote', () => {
  const home = scratch();
  try {
    const path = statePathOf(home);
    assert.deepEqual(writeState(path, record({ pid: 555 })), { written: true });
    assert.equal(readState(path).state.pid, 555);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('a record held by another live pid is not overwritten, and the file is unchanged', () => {
  const home = scratch();
  try {
    const path = statePathOf(home);
    // This test's own process is certainly alive, which is what the check asks.
    const holder = record({ pid: process.pid, url: 'http://127.0.0.1:3080/?token=holder' });
    const before = JSON.stringify(holder, null, 2) + '\n';
    // Written by hand rather than through `writeState`, so the fixture is the
    // exact bytes a previous gateway left behind.
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(path, before, { mode: 0o600 });

    const result = writeState(path, record({ pid: process.pid + 1, origin: 'http://127.0.0.1:3999' }));
    assert.deepEqual(result, { written: false, heldBy: process.pid });
    assert.equal(readFileSync(path, 'utf8'), before);
    assert.equal(readState(path).state.url, 'http://127.0.0.1:3080/?token=holder');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('a record whose pid is gone is stale, and the next gateway may take the home', () => {
  const home = scratch();
  try {
    const path = statePathOf(home);
    writeState(path, record({ pid: deadPid() }));
    assert.deepEqual(writeState(path, record({ pid: 777 })), { written: true });
    assert.equal(readState(path).state.pid, 777);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('the holder of a home may rewrite its own record', () => {
  const home = scratch();
  try {
    const path = statePathOf(home);
    writeState(path, record({ pid: process.pid, origin: 'http://127.0.0.1:3080' }));
    assert.deepEqual(
      writeState(path, record({ pid: process.pid, origin: 'http://127.0.0.1:3081' })),
      { written: true },
    );
    assert.equal(readState(path).state.origin, 'http://127.0.0.1:3081');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
