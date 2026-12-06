/**
 * The gateway state decision, one branch per test.
 *
 * `stateOf` takes every reading it depends on as an argument, so each branch is
 * reached by passing the facts that reach it — no temporary home, no spawned
 * process, no port, no waiting. These tests are the pure half of the gateway
 * lifecycle: milliseconds each, and they pin the exact sentences a person reads.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stateOf } from './state-of.mjs';

const HOME = '/tmp/uniterra-home';
const STATE = Object.freeze({
  schemaVersion: 1,
  pid: 4321,
  home: HOME,
  origin: 'http://127.0.0.1:3080',
  url: 'http://127.0.0.1:3080/?token=secret',
  startedAt: '2026-12-06T00:00:00.000Z',
  version: '0.22.0',
  injections: [],
});

/** The readings of a healthy running gateway, before any one test changes one. */
function facts(overrides = {}) {
  return {
    record: { kind: 'ok', state: STATE },
    home: HOME,
    pidAlive: true,
    probe: true,
    commandIsGateway: true,
    ...overrides,
  };
}

test('1. an absent record is stopped and not stale', () => {
  assert.deepEqual(stateOf(facts({ record: { kind: 'absent' } })), {
    kind: 'stopped',
    stale: false,
  });
});

test('2. an unreadable record is unreadable and carries the reader\'s detail', () => {
  const detail = '/tmp/uniterra-home/gateway/state.json is not JSON: Unexpected token';
  assert.deepEqual(stateOf(facts({ record: { kind: 'unreadable', detail } })), {
    kind: 'unreadable',
    detail,
  });
});

test('3. a record of another home is stopped, stale, and says so', () => {
  const state = { ...STATE, home: '/tmp/other-home' };
  assert.deepEqual(stateOf(facts({ record: { kind: 'ok', state } })), {
    kind: 'stopped',
    stale: true,
    detail: 'the background service belongs to a different installation',
  });
});

test('4. a dead pid is stopped, stale, and says it is no longer running', () => {
  assert.deepEqual(stateOf(facts({ pidAlive: false })), {
    kind: 'stopped',
    stale: true,
    detail: 'the background service is no longer running',
  });
});

test('5. a gateway that answered for its own record is running', () => {
  assert.deepEqual(stateOf(facts({ probe: true })), { kind: 'running', state: STATE });
});

test(
  '6. a live pid whose gateway answered for another process is stopped and stale',
  () => {
    assert.deepEqual(stateOf(facts({ probe: false })), {
      kind: 'stopped',
      stale: true,
      detail: 'the background service stopped answering',
    });
  },
);

test('7a. an unconfirmable probe with a gateway command line is running', () => {
  assert.deepEqual(stateOf(facts({ probe: undefined, commandIsGateway: true })), {
    kind: 'running',
    state: STATE,
  });
});

test('7b. an unconfirmable probe with any other command line is unverified', () => {
  assert.deepEqual(stateOf(facts({ probe: undefined, commandIsGateway: false })), {
    kind: 'unverified',
    detail: 'uniterra cannot read the state of its background service.',
  });
});

test('the running answer hands back the record itself, not a copy that could drift', () => {
  assert.equal(stateOf(facts()).state, STATE);
});
