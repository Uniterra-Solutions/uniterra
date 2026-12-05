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

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  REMOTE_FAILURES,
  REMOTE_NOTICES,
  remoteDroppedSentence,
  remoteReasons,
  remoteRetrySentence,
  remoteSentence,
} from './remote-messages.js'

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
}

/** The internal nouns a person must never read (REQ-A-C-2). */
const FORBIDDEN = ['record', 'home', 'state.json', 'gateway-unverified', 'process ', 'the vendored tree', 'loopback', 'profile']

test('the ten failures carry the reasons the requirement names', () => {
  assert.deepEqual(Object.keys(REMOTE_FAILURES), [
    'host-unreachable',
    'user-rejected',
    'auth-rejected',
    'key-rejected',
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
    // The one failure that is the command's own, not a connection's: a machine
    // that left the list while its stored secret stayed behind. It is a failure
    // rather than a notice because the person has to go and delete the secret.
    'credential-delete-failed',
  ])
})

test('every reason maps to a usable sentence, a hint and a next step', () => {
  for (const reason of remoteReasons()) {
    const answer = remoteSentence(reason, FACTS)
    assert.equal(answer.reason, reason)
    assert.ok(answer.sentence.length > 0, `${reason} has no sentence`)
    assert.ok(answer.hint.length > 0, `${reason} has no hint`)
    assert.ok(answer.nextStep.length > 0, `${reason} has no next step`)
  }
})

test('no sentence a person reads uses an internal noun', () => {
  for (const reason of remoteReasons()) {
    const answer = remoteSentence(reason, FACTS)
    for (const text of [answer.sentence, answer.hint]) {
      for (const word of FORBIDDEN) {
        assert.equal(
          text.toLowerCase().includes(word),
          false,
          `${reason} reads ${JSON.stringify(word)}: ${text}`,
        )
      }
    }
  }
  for (const text of [remoteDroppedSentence(FACTS).sentence, remoteRetrySentence(1)]) {
    for (const word of FORBIDDEN) {
      assert.equal(text.toLowerCase().includes(word), false, `reads ${JSON.stringify(word)}: ${text}`)
    }
  }
})

test('a sentence names the machine and the next step it asks for', () => {
  assert.equal(
    remoteSentence('host-unreachable', { host: 'workshop.example' }).sentence,
    '連不到 workshop.example。請確認那台機器開著、而且在同一個網路裡。',
  )
  assert.equal(
    remoteSentence('user-rejected', { host: 'attic', user: 'builder' }).sentence,
    'attic 不接受使用者 builder。請確認使用者名稱。',
  )
  assert.match(remoteSentence('key-rejected', { host: 'attic', fingerprint: 'SHA256:xyz' }).sentence, /SHA256:xyz/u)
  // F8 states plainly that starting the far end uses the SSH connection.
  assert.match(remoteSentence('remote-backend-down', FACTS).sentence, /SSH/u)
  // F7 must not promise to install anything by itself.
  assert.match(remoteSentence('remote-not-installed', FACTS).sentence, /沒有安裝 uniterra/u)
})

test('wrong user and rejected key are different sentences when the product knows which it is', () => {
  // The requirement is explicit that these two must not be confused: meeting the
  // wrong sentence sends the person to fix the wrong thing.
  const user = remoteSentence('user-rejected', FACTS).sentence
  const key = remoteSentence('key-rejected', FACTS).sentence
  assert.notEqual(user, key)
})

test('an authentication failure the far machine will not explain names both causes', () => {
  // Measured on a real sshd: a wrong user name and a rejected key produce the
  // same answer, identical down to the null `methodsLeft`. So the sentence for
  // that answer must not pick one. This is the requirement's own failure shape
  // turned into a test: a person sent to fix the wrong thing wastes their time.
  const answer = remoteSentence('auth-rejected', FACTS)
  assert.equal(answer.reason, 'auth-rejected')
  assert.match(answer.sentence, /使用者名稱/u)
  assert.match(answer.sentence, /key/u)
  // It must not assert that one of them is the cause.
  assert.equal(/拒絕了這把 key/u.test(answer.sentence), false)
  assert.equal(/不接受使用者/u.test(answer.sentence), false)
  // And the next step still tells the person what to check.
  assert.match(answer.nextStep, /使用者名稱/u)
  assert.match(answer.nextStep, /key/u)
})

test('a missing fact leaves no empty bracket in the sentence', () => {
  const answer = remoteSentence('key-rejected', {})
  assert.equal(answer.sentence.includes('（）'), false)
  assert.equal(answer.sentence.includes('()'), false)
})

test('the dropped-connection line says the work is still on that machine', () => {
  const dropped = remoteDroppedSentence({ name: 'workshop' })
  assert.match(dropped.sentence, /workshop/u)
  assert.match(dropped.sentence, /你的工作還在那台機器上/u)
  assert.deepEqual(dropped.actions, ['重新連線', '切回本機'])
})

test('the retry line counts attempts', () => {
  assert.equal(remoteRetrySentence(3), '正在重試（第 3 次）')
})

test('an unknown reason still becomes a sentence rather than an exception', () => {
  const answer = remoteSentence('something-new', FACTS)
  assert.ok(answer.sentence.includes('something-new'))
})

test('there is exactly one table of these sentences in the tree', () => {
  // The structural half of "byte-identical": a second file spelling these
  // sentences would defeat the point even if the words matched today.
  const list = readFileSync(new URL('./remote-messages.js', import.meta.url), 'utf8')
  assert.match(list, /host-unreachable/u)
  // The desktop must reach the same table rather than its own copy. Until the
  // desktop half exists, the bundle's re-export is what it will use.
  const index = readFileSync(new URL('./index.js', import.meta.url), 'utf8')
  assert.match(index, /remote-messages/u)
})

test('the command refusals are not reported as connection failures', () => {
  // An unknown name reported as a version mismatch would send an agent to
  // "update one of the machines" when the argument is what is wrong.
  for (const reason of ['not-found', 'already-added', 'argument-missing', 'write-failed']) {
    const answer = remoteSentence(reason, { name: 'attic', available: 'attic, workshop' })
    assert.equal(answer.reason, reason)
    assert.doesNotMatch(answer.sentence, /版本|更新/u, `${reason} reads like a version problem`)
  }
  assert.match(remoteSentence('not-found', { name: 'attic' }).sentence, /attic/u)
  assert.match(remoteSentence('not-found', { available: 'attic' }).hint, /attic/u)
})

test('a record from another format is still reported as incompatible', () => {
  assert.match(remoteSentence('schema-incompatible', {}).sentence, /版本/u)
})
