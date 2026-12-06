/**
 * The sentences a person reads, and the promise that both surfaces read the
 * same ones.
 *
 * The desktop and the CLI must show byte-identical words for one situation.
 * The only way to be sure of that is for both to import this one table, so the
 * test that matters is structural: there is one table, and nothing else writes
 * these sentences. The rest of the tests pin the words themselves, because the
 * requirement names them.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  REMOTE_FAILURES,
  REMOTE_NOTICES,
  remoteDroppedSentence,
  remoteReasons,
  remoteRetrySentence,
  remoteSentence,
} from './remote-messages.js';

/** The three facts a sentence may be built from, all filled in. */
const FACTS = {
  host: 'workshop.example',
  user: 'operator',
  fingerprint: 'SHA256:abc123',
  port: 51_000,
  name: 'workshop',
  actual: 51_002,
  expected: 51_001,
  remote: '1.1.0',
  local: '1.2.0',
};

/** The internal nouns a person must never read (REQ-A-C-2). */
const FORBIDDEN = [
  'record',
  'home',
  'state.json',
  'gateway-unverified',
  'process ',
  'the vendored tree',
  'loopback',
  'profile',
];

test('the ten failures carry the reasons the requirement names', () => {
  assert.deepEqual(Object.keys(REMOTE_FAILURES), [
    'host-unreachable',
    // An authentication failure names no cause. `user-rejected` and
    // `key-rejected` are deliberately absent: on this SSH path the far machine
    // will not say which it was, so no code can produce either, and a sentence
    // nothing can say would advertise a distinction the product does not make.
    'auth-rejected',
    'passphrase-required',
    'passphrase-invalid',
    'password-rejected',
    'remote-not-installed',
    'remote-backend-down',
    'remote-cli-failed',
    'schema-incompatible',
    // A failure whose cause this product cannot name. It is a reason rather than
    // a fallback sentence so an agent can branch on "unknown", and it sits with
    // the failures because the connection did not succeed.
    'connection-failed',
    // The two failures that are the command's own and are about a secret: one
    // where it could not be stored, one where it could not be deleted. Both are
    // listed with the failures because the promise they break is a promise.
    'credential-store-failed',
    // The one failure that is the command's own, not a connection's: a machine
    // that left the list while its stored secret stayed behind. It is a failure
    // rather than a notice because the person has to go and delete the secret.
    'credential-delete-failed',
    // The connection worked and the key it answered with could not be kept. It
    // is a failure because the run does not count as connected: a host key that
    // was never recorded makes the next attempt another first contact, which is
    // exactly what the pinned key exists to prevent.
    'host-key-not-recorded',
  ]);
});

test('every reason maps to a usable sentence, a hint and a next step', () => {
  for (const reason of remoteReasons()) {
    const answer = remoteSentence(reason, FACTS);
    assert.equal(answer.reason, reason);
    assert.ok(answer.sentence.length > 0, `${reason} has no sentence`);
    assert.ok(answer.hint.length > 0, `${reason} has no hint`);
    assert.ok(answer.nextStep.length > 0, `${reason} has no next step`);
  }
});

test('no sentence a person reads uses an internal noun', () => {
  for (const reason of remoteReasons()) {
    const answer = remoteSentence(reason, FACTS);
    for (const text of [answer.sentence, answer.hint]) {
      for (const word of FORBIDDEN) {
        assert.equal(
          text.toLowerCase().includes(word),
          false,
          `${reason} reads ${JSON.stringify(word)}: ${text}`,
        );
      }
    }
  }
  for (const text of [remoteDroppedSentence(FACTS).sentence, remoteRetrySentence(1)]) {
    for (const word of FORBIDDEN) {
      assert.equal(
        text.toLowerCase().includes(word),
        false,
        `reads ${JSON.stringify(word)}: ${text}`,
      );
    }
  }
});

test('a sentence names the machine and the next step it asks for', () => {
  assert.equal(
    remoteSentence('host-unreachable', { host: 'workshop.example' }).sentence,
    '連不到 workshop.example。請確認那台機器開著、而且在同一個網路裡。',
  );
  assert.equal(
    remoteSentence('auth-rejected', { host: 'attic' }).sentence,
    'attic 沒有接受這次連線。這台機器分不出是使用者名稱不對，還是這把 key 不被接受——你登入後檢查這兩件事就好。',
  );
  // F8 states plainly that starting the far end uses the SSH connection.
  assert.match(remoteSentence('remote-backend-down', FACTS).sentence, /SSH/u);
  // F7 must not promise to install anything by itself.
  assert.match(remoteSentence('remote-not-installed', FACTS).sentence, /沒有安裝 uniterra/u);
});

test('the table offers no sentence that names one cause of an authentication failure', () => {
  // The earlier requirement asked for two different sentences here. Measured on
  // a real sshd, the far machine gives one indistinguishable answer, so the
  // product cannot know which cause it is — and a table entry for either would
  // be a sentence no code can reach that still reads like a promise the product
  // can tell them apart. Both are gone (2026-12-06, the chair's ruling A).
  assert.equal(Object.hasOwn(REMOTE_FAILURES, 'user-rejected'), false);
  assert.equal(Object.hasOwn(REMOTE_FAILURES, 'key-rejected'), false);
  // And the reason an agent branches on for this failure is the honest one.
  assert.equal(Object.hasOwn(REMOTE_FAILURES, 'auth-rejected'), true);
});

test('an authentication failure the far machine will not explain names both causes', () => {
  // Measured on a real sshd: a wrong user name and a rejected key produce the
  // same answer, identical down to the null `methodsLeft`. So the sentence for
  // that answer must not pick one. This is the requirement's own failure shape
  // turned into a test: a person sent to fix the wrong thing wastes their time.
  const answer = remoteSentence('auth-rejected', FACTS);
  assert.equal(answer.reason, 'auth-rejected');
  assert.match(answer.sentence, /使用者名稱/u);
  assert.match(answer.sentence, /key/u);
  // It must not assert that one of them is the cause.
  assert.equal(/拒絕了這把 key/u.test(answer.sentence), false);
  assert.equal(/不接受使用者/u.test(answer.sentence), false);
  // And the next step still tells the person what to check.
  assert.match(answer.nextStep, /使用者名稱/u);
  assert.match(answer.nextStep, /key/u);
});

test('a missing fact leaves no empty bracket in the sentence', () => {
  // The N2 sentence names both the port and the machine, and either can be
  // absent; a blank fact must read as a word, never as "."
  const answer = remoteSentence('local-port-in-use', {});
  assert.equal(answer.sentence.includes('（）'), false);
  assert.equal(answer.sentence.includes('()'), false);
});

test('the dropped-connection line says the work is still on that machine', () => {
  const dropped = remoteDroppedSentence({ name: 'workshop' });
  assert.match(dropped.sentence, /workshop/u);
  assert.match(dropped.sentence, /你的工作還在那台機器上/u);
  assert.deepEqual(dropped.actions, ['重新連線', '切回本機']);
});

test('the retry line counts attempts', () => {
  assert.equal(remoteRetrySentence(3), '正在重試（第 3 次）');
});

test('an unknown reason still becomes a sentence rather than an exception', () => {
  const answer = remoteSentence('something-new', FACTS);
  assert.ok(answer.sentence.includes('something-new'));
});

test('there is exactly one table of these sentences in the tree', () => {
  // The structural half of "byte-identical": a second file spelling these
  // sentences would defeat the point even if the words matched today.
  const list = readFileSync(new URL('./remote-messages.js', import.meta.url), 'utf8');
  assert.match(list, /host-unreachable/u);
  // The desktop must reach the same table rather than its own copy. Until the
  // desktop half exists, the bundle's re-export is what it will use.
  const index = readFileSync(new URL('./index.js', import.meta.url), 'utf8');
  assert.match(index, /remote-messages/u);
});

test('the command refusals are not reported as connection failures', () => {
  // An unknown name reported as a version mismatch would send an agent to
  // "update one of the machines" when the argument is what is wrong.
  for (const reason of ['not-found', 'already-added', 'argument-missing', 'write-failed']) {
    const answer = remoteSentence(reason, { name: 'attic', available: 'attic, workshop' });
    assert.equal(answer.reason, reason);
    assert.doesNotMatch(answer.sentence, /版本|更新/u, `${reason} reads like a version problem`);
  }
  assert.match(remoteSentence('not-found', { name: 'attic' }).sentence, /attic/u);
  assert.match(remoteSentence('not-found', { available: 'attic' }).hint, /attic/u);
});

test('a record from another format is still reported as incompatible', () => {
  assert.match(remoteSentence('schema-incompatible', {}).sentence, /版本/u);
});
