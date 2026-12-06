/**
 * The host key a machine is held to, from the command a person runs.
 *
 * Trust on first use has two halves, and only one of them was ever tested: the
 * comparison (`hostVerifierFor`) and the write that gives it something to
 * compare against. Without the write, `pinned` is always null, every connection
 * is a first contact, and a key swapped between two connections is accepted in
 * silence — the one case the mechanism exists for.
 *
 * So these tests are written from the outside: they run the real command against
 * a scratch home and read the record the command wrote. The transport is a
 * stand-in through Node's resolution hook, because the answer a real SSH server
 * gives is not the subject here; what the core does with that answer is.
 */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { fingerprintOf } from '../../uniterra/src/remote-fingerprint.js';
import { hostVerifierFor } from './commands.js';

/** The entry under test. */
const ENTRY = fileURLToPath(new URL('../../../bin/uniterra', import.meta.url));

/** The stand-in transport, redirected through the hook beside it. */
const HOOK = fileURLToPath(new URL('./test-support/stub-transport-hook.mjs', import.meta.url));

/** The fingerprint the first contact is answered with. */
const FIRST = 'SHA256:firstContact';

/** A key that is not the recorded one: what an interception presents. */
const SWAPPED = 'SHA256:swappedBySomebody';

/** The answer a `test` gives for the key it saw. */
function testOutcome(fingerprint) {
  return { ok: true, facts: { fingerprint, authenticated: true } };
}

/**
 * The answer a `tunnel` gives for the key it saw.
 *
 * A tunnel reports the fingerprint at the top level, which is the other shape
 * `commands.js` answers in; a stand-in that only knew one of the two would let a
 * test pass against a shape no command produces.
 * @param options.home - the home, for the port the connection asked for.
 * @param options.fingerprint - the key the far machine presented.
 * @returns the outcome.
 */
function tunnelOutcome({ home, fingerprint }) {
  const record = JSON.parse(readFileSync(join(home, 'remote.json'), 'utf8'));
  return {
    ok: true,
    fingerprint,
    url: `http://127.0.0.1:${String(record.connections[0].localPort)}/`,
    health: { ok: true },
  };
}

/**
 * Run the entry against a home, with the stand-in transport.
 * @param options.home - the product home.
 * @param options.args - the arguments after the program name.
 * @param options.outcome - the answer the transport gives.
 * @returns the status, stdout and stderr.
 */
function run({ home, args, outcome = testOutcome(FIRST) }) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      ['--import', HOOK, ENTRY, ...args],
      {
        env: {
          ...process.env,
          DSH_HOME: home,
          UNITERRA_TEST_TRANSPORT_OUTCOME: JSON.stringify(outcome),
        },
        encoding: 'utf8',
      },
      (error, stdout, stderr) => {
        resolve({ status: error === null ? 0 : (error.code ?? 1), stdout, stderr });
      },
    );
  });
}

/**
 * A scratch home with one recorded machine.
 * @returns the home.
 */
async function machine() {
  const home = join(mkdtempSync(join(tmpdir(), 'uniterra-remote-hostkey-')), 'home');
  const added = await run({
    home,
    args: [
      'remote',
      'add',
      '--name',
      'workshop',
      '--host',
      'w.example',
      '--user',
      'op',
      '--auth',
      'agent',
    ],
    outcome: { ok: true },
  });
  assert.equal(added.status, 0, added.stderr);
  return home;
}

/**
 * The stored fingerprint of the one recorded machine.
 * @param home - the product home.
 * @returns the fingerprint, or null when none is recorded.
 */
function pinned(home) {
  const record = JSON.parse(readFileSync(join(home, 'remote.json'), 'utf8'));
  return record.connections[0].hostKeyFingerprint;
}

test('the first connection records the key it accepted', async () => {
  // The half that was never written. Before this, `pinned` stayed null forever,
  // so "trust on first use" trusted every contact as if it were the first.
  const home = await machine();
  assert.equal(pinned(home), null, 'a machine that was never contacted already claims a key');

  const tested = await run({ home, args: ['remote', 'test', 'workshop', '--json'] });
  assert.equal(tested.status, 0, tested.stderr);
  assert.equal(pinned(home), FIRST, 'the key the connection accepted was not recorded');
});

test('the record keeps the owner-only mode the writer gives it', async () => {
  // The write goes through the record's one writer, which owns the mode and the
  // atomic rename. A second path to the same file would be a second chance to
  // get both wrong, so this holds that the fingerprint arrived the same way
  // every other change does.
  const home = await machine();
  const before = statSync(join(home, 'remote.json')).mode & 0o777;
  await run({ home, args: ['remote', 'test', 'workshop', '--json'] });
  assert.equal(statSync(join(home, 'remote.json')).mode & 0o777, before);
  assert.equal(before, 0o600);
});

test('the second connection compares against the recorded key, and passes when it matches', async () => {
  const home = await machine();
  assert.equal((await run({ home, args: ['remote', 'test', 'workshop', '--json'] })).status, 0);

  // The stand-in is told what the record now holds, which is what a real
  // connection to the same machine would present.
  const second = await run({
    home,
    args: ['remote', 'test', 'workshop', '--json'],
    outcome: { ok: true, facts: { fingerprint: pinned(home) } },
  });
  assert.equal(second.status, 0, second.stderr);
  assert.equal(JSON.parse(second.stdout).ok, true);
  assert.equal(pinned(home), FIRST, 'a matching connection changed the recorded key');
});

test('a key that changed is refused, and the refusal leaves the recorded key alone', async () => {
  // An interception is exactly this: the machine answers, and the key it
  // answers with is not the one this product remembered. The connection must not
  // happen, and the record must not be quietly updated to the new key either —
  // that would lap the attacker's key as the new truth.
  const home = await machine();
  assert.equal((await run({ home, args: ['remote', 'test', 'workshop', '--json'] })).status, 0);

  const swappedTest = await run({
    home,
    args: ['remote', 'test', 'workshop', '--json'],
    outcome: testOutcome(SWAPPED),
  });
  assert.equal(swappedTest.status, 1, 'a changed host key was accepted by `test`');

  const swappedTunnel = await run({
    home,
    args: ['remote', 'connect', 'workshop', '--json'],
    outcome: tunnelOutcome({ home, fingerprint: SWAPPED }),
  });
  assert.equal(swappedTunnel.status, 1, 'a changed host key was accepted by `connect`');

  assert.equal(pinned(home), FIRST, 'the refused connection replaced the remembered key');
});

test('a connection through a tunnel records the key it accepted', async () => {
  // The other arm: `connect` reports the key at the top level of its answer, and
  // that is the value the record must hold. A writer that read the wrong field
  // would leave this connection a first contact too.
  const home = await machine();
  const connected = await run({
    home,
    args: ['remote', 'connect', 'workshop', '--json'],
    outcome: tunnelOutcome({ home, fingerprint: FIRST }),
  });
  assert.equal(connected.status, 0, connected.stderr);
  assert.equal(pinned(home), FIRST, 'the key a tunnel accepted was not recorded');
});

test('a connection that could not record its key is not reported as connected', async () => {
  // "Connected, but I forgot which machine" is the state that makes the next
  // attempt a first contact. It is reported as the half that did not happen.
  const home = await machine();
  // A home the record cannot be written to: the write fails after the machine
  // has already answered, which is the ordering this test exists for.
  const readOnly = join(home, '..', 'locked');
  mkdirSync(readOnly, { recursive: true });
  const lockedHome = join(readOnly, 'home');
  mkdirSync(lockedHome, { recursive: true });
  assert.equal(
    (
      await run({
        home: lockedHome,
        args: [
          'remote',
          'add',
          '--name',
          'workshop',
          '--host',
          'w.example',
          '--user',
          'op',
          '--auth',
          'agent',
        ],
        outcome: { ok: true },
      })
    ).status,
    0,
  );
  const { chmodSync } = await import('node:fs');
  chmodSync(lockedHome, 0o500);
  try {
    const tested = await run({ home: lockedHome, args: ['remote', 'test', 'workshop', '--json'] });
    assert.equal(
      tested.status,
      1,
      'a connection whose key was not recorded was reported as a connection',
    );
    assert.equal(JSON.parse(tested.stdout).reason, 'host-key-not-recorded');
  } finally {
    chmodSync(lockedHome, 0o700);
  }
});

test('the verifier accepts the pinned key and refuses another', () => {
  // The decision under the command, held directly: first contact accepts, and
  // afterwards only the same key is accepted. The fingerprint is the one
  // `ssh-keygen -l` prints, because that is what a person can compare against
  // what the far machine shows them.
  const keyA = Buffer.from('the bytes of one host key');
  const keyB = Buffer.from('the bytes of another host key');
  const recorded = fingerprintOf(keyA);
  assert.match(recorded, /^SHA256:[A-Za-z0-9+/]+$/u);

  const first = hostVerifierFor({ pinned: null });
  assert.equal(first.verifier(keyA), true, 'a first contact was refused');
  assert.equal(first.seen.fingerprint, recorded);

  const later = hostVerifierFor({ pinned: recorded });
  assert.equal(later.verifier(keyA), true, 'the pinned key was refused');
  assert.equal(later.verifier(keyB), false, 'a different key was accepted against a pinned one');
  assert.equal(
    later.seen.fingerprint,
    fingerprintOf(keyB),
    'the refused key was not the one reported as seen',
  );
});
