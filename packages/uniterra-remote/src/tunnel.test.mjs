/**
 * The rules that make a tunnel trustworthy, tested without a far machine.
 *
 * A test that opened a real tunnel would need a machine to open it to, so the
 * pieces that decide "is this working" are separated from the pieces that do the
 * dialling and tested here. The one fact these tests exist to hold is the one a
 * real sshd taught: a port that is listening has not proved anything.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'

import { classifyClientError, retryDelayOf, RETRY_BACKOFF_MS, listenOn } from './tunnel.js'
import { remoteStartCommand, verifyPortAgreement } from './remote-lifecycle.js'
import { fingerprintOf, hostVerifierFor } from './commands.js'

test('a gateway that bound the requested port agrees', () => {
  assert.deepEqual(
    verifyPortAgreement({ origin: 'http://127.0.0.1:52304', remotePort: 52_304 }),
    { agree: true, actual: 52_304, expected: 52_304 },
  )
})

test('a gateway that bound another port does not agree, and reports both numbers', () => {
  const verdict = verifyPortAgreement({ origin: 'http://127.0.0.1:52305', remotePort: 52_304 })
  assert.equal(verdict.agree, false)
  assert.equal(verdict.actual, 52_305)
  assert.equal(verdict.expected, 52_304)
})

test('an origin that is not a URL cannot agree', () => {
  assert.equal(verifyPortAgreement({ origin: 'not a url', remotePort: 1 }).agree, false)
})

test('a socket-level failure is classified exactly, with no guessing', () => {
  for (const code of ['ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'ETIMEDOUT', 'ENOTFOUND']) {
    const verdict = classifyClientError(Object.assign(new Error('x'), { code }))
    assert.equal(verdict.reason, 'host-unreachable')
    assert.equal(verdict.ambiguous, false)
  }
})

test('an authentication failure names neither cause, because SSH gives no way to', () => {
  // Measured on a real OpenSSH sshd: a wrong user and a rejected key return the
  // same message, the same level and no code, and `methodsLeft` /
  // `partialSuccess` are null in both. The protocol refuses to say which.
  //
  // So the reason must not name one of them. `key-rejected` would pick the
  // commoner cause and be wrong for every wrong user name, which sends the
  // person to fix a key that was never the problem.
  const wrongUser = Object.assign(new Error('All configured authentication methods failed'), { level: 'client-authentication' })
  const rejectedKey = Object.assign(new Error('All configured authentication methods failed'), { level: 'client-authentication' })
  assert.deepEqual(classifyClientError(wrongUser), classifyClientError(rejectedKey))
  assert.equal(classifyClientError(wrongUser).reason, 'auth-rejected')
  assert.equal(classifyClientError(wrongUser).ambiguous, true)
  // And it must not fall through to the reason that does name a cause.
  assert.notEqual(classifyClientError(wrongUser).reason, 'key-rejected')
  assert.notEqual(classifyClientError(wrongUser).reason, 'user-rejected')
})

test('the retry delays are 1, 2, 4, 8 and 16 seconds and then stop', () => {
  assert.deepEqual(RETRY_BACKOFF_MS, [1_000, 2_000, 4_000, 8_000, 16_000])
  assert.deepEqual([1, 2, 3, 4, 5].map(retryDelayOf), [1_000, 2_000, 4_000, 8_000, 16_000])
  assert.deepEqual([6, 7].map(retryDelayOf), [undefined, undefined])
})

test('a second listener on a held local port is refused, never moved elsewhere', async () => {
  const blocker = createServer()
  await new Promise(resolve => blocker.listen(52_901, '127.0.0.1', resolve))
  try {
    const client = { forwardOut: () => { throw new Error('must not be reached') } }
    await assert.rejects(
      () => listenOn({ client, localPort: 52_901, remotePort: 52_902 }),
      (error) => error.code === 'EADDRINUSE',
    )
  } finally {
    await new Promise(resolve => blocker.close(resolve))
  }
})

test('the far start command names the far product directory and the requested port', () => {
  const command = remoteStartCommand({ remoteHome: '~/.uniterra', remotePort: 52_304 })
  assert.match(command, /DSH_HOME='~\/\.uniterra'/u)
  assert.match(command, /start --port 52304/u)
  // A path with a space must not become two words.
  const spaced = remoteStartCommand({ remoteHome: '/Users/a b/.uniterra', remotePort: 52_304 })
  assert.match(spaced, /DSH_HOME='\/Users\/a b\/\.uniterra'/u)
})

test('the far start command is one line that a shell can parse', async () => {
  // A `for … do … done` split across newlines is a parse error when the whole
  // command arrives as one argument, which is how an SSH exec delivers it. That
  // was a real failure before this test existed.
  const { execFileSync } = await import('node:child_process')
  const command = remoteStartCommand({ remoteHome: '~/.uniterra', remotePort: 52_304 })
  assert.equal(command.includes('\n'), false)
  assert.doesNotThrow(() => execFileSync('/bin/sh', ['-n', '-c', command], { stdio: 'pipe' }))
})

test('the far PATH is extended before searching, because SSH does not run a login shell', () => {
  const command = remoteStartCommand({ remoteHome: '~/.uniterra', remotePort: 52_304 })
  // Measured on a real sshd: the far PATH was /usr/bin:/bin:/usr/sbin:/sbin,
  // which carries neither the product's directory nor homebrew's.
  assert.match(command, /^export PATH="\$HOME\/\.local\/bin/u)
})

test('a host key is pinned on first contact and must match afterwards', () => {
  const key = Buffer.from('a host key')
  const first = hostVerifierFor({ pinned: null })
  assert.equal(first.verifier(key), true)
  assert.equal(first.seen.fingerprint, fingerprintOf(key))

  const later = hostVerifierFor({ pinned: fingerprintOf(key) })
  assert.equal(later.verifier(key), true)

  const changed = hostVerifierFor({ pinned: fingerprintOf(Buffer.from('another key')) })
  assert.equal(changed.verifier(key), false)
})

test('the fingerprint is the form the key tools print', () => {
  // SHA256: base64 with no padding, which is what `ssh-keygen -lf` shows and
  // what a person comparing it against the far machine will read.
  const text = fingerprintOf(Buffer.from('x'))
  assert.match(text, /^SHA256:[A-Za-z0-9+/]+$/u)
  assert.equal(text.endsWith('='), false)
})

test('a failure this cannot explain does not claim the machine is unreachable', () => {
  // The ones below are all failures that are NOT "the other machine cannot be
  // reached", and each of them used to be reported as exactly that, with the
  // confidence of an exact socket error:
  //
  //   a key file that is not there (a local ENOENT)
  //   a private key that cannot be parsed
  //   an error object with nothing in it at all
  //
  // Naming a cause the product does not know sends a person to check a network
  // that is fine, so the reason says what is actually known and `ambiguous`
  // records that the cause is unsettled.
  const unexplained = [
    undefined,
    {},
    new Error('something'),
    Object.assign(new Error('no such file or directory'), { code: 'ENOENT' }),
    Object.assign(new Error('Cannot parse privateKey'), { code: 'EACCES' }),
  ]
  for (const error of unexplained) {
    const verdict = classifyClientError(error)
    assert.notEqual(verdict.reason, 'host-unreachable',
      `an unexplained failure was reported as host-unreachable: ${String(error?.message)}`)
    assert.equal(verdict.reason, 'connection-failed')
    // And it must not claim certainty about the cause it cannot name.
    assert.equal(verdict.ambiguous, true,
      `an unexplained failure claimed a confident cause: ${String(error?.message)}`)
  }
})

test('a socket error it does know is still reported exactly, with no guessing', () => {
  // The other side of the same coin: making the unknown honest must not make
  // the known vague. A refused connection is exactly that, and it is not
  // ambiguous.
  const verdict = classifyClientError(Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }))
  assert.equal(verdict.reason, 'host-unreachable')
  assert.equal(verdict.ambiguous, false)
})

test('every reason the classifier can return has a sentence a person can act on', async () => {
  // A reason with no sentence is not a failure a person can act on: it would
  // reach them as the "unknown reason" fallback, which says nothing. This binds
  // the classifier's vocabulary to the shared table.
  const { remoteSentence } = await import('../../uniterra/src/remote-messages.js')
  const errors = [
    Object.assign(new Error('x'), { code: 'ECONNREFUSED' }),
    Object.assign(new Error('x'), { level: 'client-authentication' }),
    Object.assign(new Error('x'), { level: 'client-timeout' }),
    undefined,
  ]
  for (const error of errors) {
    const verdict = classifyClientError(error)
    const answer = remoteSentence(verdict.reason, { host: 'w.example' })
    assert.notEqual(answer.sentence, `出了狀況，但這個版本說不出是哪一種（${verdict.reason}）。`,
      `the classifier returns ${verdict.reason}, which the shared table has no sentence for`)
  }
})
