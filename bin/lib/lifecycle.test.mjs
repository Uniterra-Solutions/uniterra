/**
 * The CLI's shared readings: a home is the product's, a pid is alive, a log tail
 * is a tail, and a command line is the gateway's only when it names the gateway
 * profile. False positives here are the ones that would signal an unrelated
 * process.
 */

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { isGatewayCommand } from './gateway.mjs';
import { childEnvironment, homeOf, statePathOf } from './paths.mjs';
import { commandOf, isAlive, readTail, sleep } from './process.mjs';

test('an explicit DSH_HOME wins; without one the home belongs to the product', () => {
  assert.equal(homeOf({ DSH_HOME: '/tmp/x' }), '/tmp/x');
  assert.match(homeOf({}), /[\\/]\.uniterra$/u);
});

test('the child environment names the home and puts a provisioned runtime first', () => {
  const home = mkdtempSync(join(tmpdir(), 'uniterra-paths-'));
  try {
    const first = childEnvironment(home, { EXTRA: '1' });
    assert.equal(first.DSH_HOME, home);
    assert.equal(first.EXTRA, '1');
    assert.ok(first.PATH.includes(process.env.PATH ?? ''));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test('the state record lives under the home it belongs to', () => {
  assert.equal(statePathOf('/tmp/h'), '/tmp/h/gateway/state.json');
});

test('a live pid is alive and its command is readable; a dead one is neither', async () => {
  assert.equal(isAlive(process.pid), true);
  const own = commandOf(process.pid);
  assert.ok(own === undefined || own.includes('node'), String(own));
  const child = (await import('node:child_process')).spawn(process.execPath, [
    '-e',
    'setTimeout(() => {}, 5000)',
  ]);
  await sleep(100);
  assert.equal(isAlive(child.pid), true);
  const childCommand = commandOf(child.pid);
  assert.ok(childCommand === undefined || childCommand.includes('node'), String(childCommand));
  child.kill('SIGKILL');
  await new Promise((resolve) => child.once('exit', resolve));
  assert.equal(isAlive(child.pid), false);
});

test('a gateway command line is recognized only with the gateway profile', () => {
  assert.equal(isGatewayCommand('node /x/bin.js --profile gateway --no-open'), true);
  assert.equal(isGatewayCommand('node /x/bin.js --profile=gateway --no-open'), true);
  assert.equal(isGatewayCommand('node /x/bin.js --profile desktop --no-open'), false);
  assert.equal(isGatewayCommand('node /x/gateway/server.js'), false);
  assert.equal(isGatewayCommand(undefined), false);
});

test('the log tail is the last N lines, and an absent log is not an error', () => {
  const dir = mkdtempSync(join(tmpdir(), 'uniterra-log-'));
  try {
    const path = join(dir, 'gateway.log');
    assert.deepEqual(readTail(path, 10), { kind: 'absent' });
    writeFileSync(path, 'one\ntwo\nthree\n');
    assert.deepEqual(readTail(path, 2), { kind: 'ok', lines: ['two', 'three'] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
