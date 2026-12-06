/**
 * The far machine's backend, and the line that must not be crossed.
 *
 * "Connect" is not a deployment. These tests hold that line: without an explicit
 * approval, not one command reaches the other machine. The client used here is a
 * stand-in that records every call, so "nothing ran there" is checked rather than
 * asserted.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  execRemote,
  readRemoteState,
  remoteStateCommand,
  requestRemoteStart,
} from './remote-lifecycle.js';

/**
 * A client that records what it was asked to run.
 * @param options.exec - how `exec` answers, per command.
 * @returns the stand-in and its calls.
 */
function fakeClient({ exec = () => ({ status: 0, stdout: '', stderr: '' }) } = {}) {
  const calls = [];
  return {
    calls,
    client: {
      exec(command, _options, callback) {
        calls.push(command);
        const result = exec(command);
        // The real client emits data and stderr before close, so the stand-in
        // queues `close` until the caller has attached its handlers; otherwise a
        // test would lose the very output it is checking.
        let onClose;
        const stream = {
          stderr: {
            on(event, handler) {
              if (event === 'data' && result.stderr !== '') handler(Buffer.from(result.stderr));
            },
          },
          on(event, handler) {
            if (event === 'data' && result.stdout !== '') handler(Buffer.from(result.stdout));
            if (event === 'close') {
              onClose = handler;
              setImmediate(() => handler(result.status));
            }
            return stream;
          },
          close() {
            if (onClose !== undefined) onClose(1);
          },
        };
        callback(undefined, stream);
      },
    },
  };
}

/** One recorded connection. */
const ENTRY = {
  name: 'workshop',
  host: 'w.example',
  user: 'operator',
  port: 22,
  auth: { kind: 'key', keyPath: null, credentialRef: null },
  localPort: 52_000,
  remotePort: 52_001,
  remoteHome: '~/.uniterra',
  hostKeyFingerprint: null,
  addedAt: '2026-12-06T00:00:00.000Z',
};

test('without approval, nothing at all runs on the far machine', async () => {
  const { calls, client } = fakeClient();
  const outcome = await requestRemoteStart({ client, entry: ENTRY, approveRemoteStart: false });
  assert.equal(outcome.ok, false);
  assert.equal(outcome.kind, 'needs-approval');
  assert.equal(outcome.reason, 'remote-backend-down');
  // The point of the rule: the refusal happens before any command is sent.
  assert.deepEqual(calls, []);
});

test('with approval, the far machine is asked to start its own backend', async () => {
  const { calls, client } = fakeClient({
    exec: (command) =>
      command.startsWith('cat ')
        ? { status: 0, stdout: JSON.stringify({ origin: 'http://127.0.0.1:52001' }), stderr: '' }
        : { status: 0, stdout: 'started', stderr: '' },
  });
  const outcome = await requestRemoteStart({ client, entry: ENTRY, approveRemoteStart: true });
  assert.equal(outcome.ok, true);
  // The far product directory and the requested port are both named...
  assert.match(calls[0], /DSH_HOME='~\/\.uniterra'/u);
  assert.match(calls[0], /start --port 52001/u);
  // ...and the CLI is searched rather than assumed to be on the PATH, because an
  // SSH command does not run a login shell.
  assert.match(calls[0], /command -v "\$candidate"/u);
  // ...and the PATH is extended first, because an SSH command does not run a
  // login shell and the product lives outside the default PATH.
  assert.match(calls[0], /export PATH="\$HOME\/\.local\/bin/u);
});

test('a far machine that has no uniterra says so instead of "failed"', async () => {
  const { client } = fakeClient({
    exec: (command) =>
      command.startsWith('cat ')
        ? { status: 0, stdout: '', stderr: '' }
        : { status: 127, stdout: '', stderr: 'sh: uniterra: command not found' },
  });
  const outcome = await requestRemoteStart({ client, entry: ENTRY, approveRemoteStart: true });
  assert.equal(outcome.ok, false);
  // Not installing anything there is part of the promise, so the sentence says
  // what to do rather than what the product will do.
  assert.equal(outcome.reason, 'remote-not-installed');
});

test('a far backend that bound a different port is a configuration failure', async () => {
  const { client } = fakeClient({
    exec: (command) =>
      command.startsWith('cat ')
        ? { status: 0, stdout: JSON.stringify({ origin: 'http://127.0.0.1:52009' }), stderr: '' }
        : { status: 0, stdout: '', stderr: '' },
  });
  const outcome = await requestRemoteStart({ client, entry: ENTRY, approveRemoteStart: true });
  assert.equal(outcome.ok, false);
  assert.equal(outcome.reason, 'remote-port-mismatch');
  assert.equal(outcome.facts.actual, 52_009);
  assert.equal(outcome.facts.expected, 52_001);
});

test('the far record is read from the named far directory', async () => {
  assert.equal(
    remoteStateCommand({ remoteHome: '/srv/p/.uniterra' }),
    "cat '/srv/p/.uniterra'/gateway/state.json 2>/dev/null",
  );
  const { client } = fakeClient({ exec: () => ({ status: 1, stdout: '', stderr: '' }) });
  const read = await readRemoteState({ client, remoteHome: '~/.uniterra' });
  assert.equal(read.kind, 'absent');
});

test('a far record that is not usable is not read as a running backend', async () => {
  const { client } = fakeClient({ exec: () => ({ status: 0, stdout: 'not json', stderr: '' }) });
  const read = await readRemoteState({ client, remoteHome: '~/.uniterra' });
  assert.equal(read.kind, 'unreadable');
});

test('a remote command that never finishes is given up on', async () => {
  const client = {
    exec(_command, _options, callback) {
      callback(undefined, {
        stderr: { on() {} },
        on() {},
        close() {},
      });
    },
  };
  await assert.rejects(
    () => execRemote({ client, command: 'sleep 999', timeoutMs: 50 }),
    (error) => error.reason === 'remote-cli-failed',
  );
});

test('a far machine with no uniterra there is not the same as one that fails to start', async () => {
  const notThere = fakeClient({
    exec: (command) =>
      command.startsWith('cat ')
        ? { status: 0, stdout: '', stderr: '' }
        : {
            status: 127,
            stdout: '',
            stderr: 'uniterra: no uniterra command is available on that machine',
          },
  });
  const missing = await requestRemoteStart({
    client: notThere.client,
    entry: ENTRY,
    approveRemoteStart: true,
  });
  assert.equal(missing.reason, 'remote-not-installed');

  const broken = fakeClient({
    exec: (command) =>
      command.startsWith('cat ')
        ? { status: 0, stdout: '', stderr: '' }
        : { status: 1, stdout: '', stderr: 'uniterra: could not prepare its own folder' },
  });
  const failed = await requestRemoteStart({
    client: broken.client,
    entry: ENTRY,
    approveRemoteStart: true,
  });
  assert.equal(failed.reason, 'remote-cli-failed');
});
