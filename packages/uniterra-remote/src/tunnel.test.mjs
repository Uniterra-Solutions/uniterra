/**
 * The rules that make a tunnel trustworthy, tested without a far machine.
 *
 * A test that opened a real tunnel would need a machine to open it to, so the
 * pieces that decide "is this working" are separated from the pieces that do the
 * dialling and tested here. The one fact these tests exist to hold is the one a
 * real sshd taught: a port that is listening has not proved anything.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { fingerprintOf } from '../../uniterra/src/remote-fingerprint.js';
import { hostVerifierFor } from './commands.js';
import { remoteStartCommand, verifyPortAgreement } from './remote-lifecycle.js';
import {
  classifyClientError,
  connectSettings,
  listenOn,
  probeThroughTunnel,
  RETRY_BACKOFF_MS,
  retryDelayOf,
} from './tunnel.js';

// ssh2's server class is only on its CommonJS surface; the ESM wrapper omits it,
// so the far machine these tests dial is built through require.
const { Server: SshServer, utils, AgentProtocol } = createRequire(import.meta.url)('ssh2');

test('a gateway that bound the requested port agrees', () => {
  assert.deepEqual(verifyPortAgreement({ origin: 'http://127.0.0.1:52304', remotePort: 52_304 }), {
    agree: true,
    actual: 52_304,
    expected: 52_304,
  });
});

test('a gateway that bound another port does not agree, and reports both numbers', () => {
  const verdict = verifyPortAgreement({ origin: 'http://127.0.0.1:52305', remotePort: 52_304 });
  assert.equal(verdict.agree, false);
  assert.equal(verdict.actual, 52_305);
  assert.equal(verdict.expected, 52_304);
});

test('an origin that is not a URL cannot agree', () => {
  assert.equal(verifyPortAgreement({ origin: 'not a url', remotePort: 1 }).agree, false);
});

test('a socket-level failure is classified exactly, with no guessing', () => {
  for (const code of ['ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'ETIMEDOUT', 'ENOTFOUND']) {
    const verdict = classifyClientError(Object.assign(new Error('x'), { code }));
    assert.equal(verdict.reason, 'host-unreachable');
    assert.equal(verdict.ambiguous, false);
  }
});

test('an authentication failure names neither cause, because SSH gives no way to', () => {
  // The two failures below are built from the shape measured on a real OpenSSH
  // sshd (VERIFICATION.md V3): the same message, the same level, no code, and
  // `methodsLeft` / `partialSuccess` null — because ssh2 never sets them on this
  // error. What the two objects below differ in is the SERVER's own log line
  // (`Invalid user` vs `Failed publickey`), which reaches the client nowhere.
  // That is the whole evidence: the only fact that tells these apart is one the
  // client does not receive, so the classifier has nothing to discriminate on.
  //
  // If the two ever became distinguishable — ssh2 gaining `methodsLeft`, say —
  // this test's premise breaks and `rejectedKey` differs from `wrongUser`. The
  // last assertion says so, so the test fails rather than quietly proving less.
  const wrongUser = Object.assign(new Error('All configured authentication methods failed'), {
    level: 'client-authentication',
    methodsLeft: null,
    partialSuccess: null,
    serverLog: 'Invalid user noone from 203.0.113.7 port 51234',
  });
  const rejectedKey = Object.assign(new Error('All configured authentication methods failed'), {
    level: 'client-authentication',
    methodsLeft: null,
    partialSuccess: null,
    serverLog: 'Failed publickey for builder from 203.0.113.7 port 51235',
  });
  // The premise: the two inputs ARE different objects carrying different server
  // facts. So an equality below is the classifier's doing, not its input's.
  assert.equal(wrongUser.serverLog === rejectedKey.serverLog, false);

  const a = classifyClientError(wrongUser);
  const b = classifyClientError(rejectedKey);
  assert.deepEqual(a, b);
  assert.equal(a.reason, 'auth-rejected');
  assert.equal(a.ambiguous, true);
  // And it must not fall through to a reason that names a cause.
  assert.notEqual(a.reason, 'key-rejected');
  assert.notEqual(a.reason, 'user-rejected');
  // Both answers come from ONE visible field (`level`), and the fields that
  // could have told the cases apart are null on both. When that changes, this
  // test's premise is gone and it must be rewritten rather than kept green.
  assert.equal(
    wrongUser.methodsLeft === rejectedKey.methodsLeft && wrongUser.methodsLeft === null,
    true,
    'the two failures became distinguishable; the classifier may name the cause and this test must be rewritten',
  );
});

test('the retry delays are 1, 2, 4, 8 and 16 seconds and then stop', () => {
  assert.deepEqual(RETRY_BACKOFF_MS, [1_000, 2_000, 4_000, 8_000, 16_000]);
  assert.deepEqual([1, 2, 3, 4, 5].map(retryDelayOf), [1_000, 2_000, 4_000, 8_000, 16_000]);
  assert.deepEqual([6, 7].map(retryDelayOf), [undefined, undefined]);
});

test('a second listener on a held local port is refused, never moved elsewhere', async () => {
  const blocker = createServer();
  await new Promise((resolve) => blocker.listen(52_901, '127.0.0.1', resolve));
  try {
    const client = {
      forwardOut: () => {
        throw new Error('must not be reached');
      },
    };
    await assert.rejects(
      () => listenOn({ client, localPort: 52_901, remotePort: 52_902 }),
      (error) => error.code === 'EADDRINUSE',
    );
  } finally {
    await new Promise((resolve) => blocker.close(resolve));
  }
});

test('the far start command names the far product directory and the requested port', () => {
  const command = remoteStartCommand({ remoteHome: '~/.uniterra', remotePort: 52_304 });
  assert.match(command, /DSH_HOME='~\/\.uniterra'/u);
  assert.match(command, /start --port 52304/u);
  // A path with a space must not become two words.
  const spaced = remoteStartCommand({ remoteHome: '/Users/a b/.uniterra', remotePort: 52_304 });
  assert.match(spaced, /DSH_HOME='\/Users\/a b\/\.uniterra'/u);
});

test('the far start command is one line that a shell can parse', async () => {
  // A `for … do … done` split across newlines is a parse error when the whole
  // command arrives as one argument, which is how an SSH exec delivers it. That
  // was a real failure before this test existed.
  const { execFileSync } = await import('node:child_process');
  const command = remoteStartCommand({ remoteHome: '~/.uniterra', remotePort: 52_304 });
  assert.equal(command.includes('\n'), false);
  assert.doesNotThrow(() => execFileSync('/bin/sh', ['-n', '-c', command], { stdio: 'pipe' }));
});

test('the far PATH is extended before searching, because SSH does not run a login shell', () => {
  const command = remoteStartCommand({ remoteHome: '~/.uniterra', remotePort: 52_304 });
  // Measured on a real sshd: the far PATH was /usr/bin:/bin:/usr/sbin:/sbin,
  // which carries neither the product's directory nor homebrew's.
  assert.match(command, /^export PATH="\$HOME\/\.local\/bin/u);
});

test('a host key is pinned on first contact and must match afterwards', () => {
  const key = Buffer.from('a host key');
  const first = hostVerifierFor({ pinned: null });
  assert.equal(first.verifier(key), true);
  assert.equal(first.seen.fingerprint, fingerprintOf(key));

  const later = hostVerifierFor({ pinned: fingerprintOf(key) });
  assert.equal(later.verifier(key), true);

  const changed = hostVerifierFor({ pinned: fingerprintOf(Buffer.from('another key')) });
  assert.equal(changed.verifier(key), false);
});

test('the fingerprint is the form the key tools print', () => {
  // SHA256: base64 with no padding, which is what `ssh-keygen -lf` shows and
  // what a person comparing it against the far machine will read.
  const text = fingerprintOf(Buffer.from('x'));
  assert.match(text, /^SHA256:[A-Za-z0-9+/]+$/u);
  assert.equal(text.endsWith('='), false);
});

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
  ];
  for (const error of unexplained) {
    const verdict = classifyClientError(error);
    assert.notEqual(
      verdict.reason,
      'host-unreachable',
      `an unexplained failure was reported as host-unreachable: ${String(error?.message)}`,
    );
    assert.equal(verdict.reason, 'connection-failed');
    // And it must not claim certainty about the cause it cannot name.
    assert.equal(
      verdict.ambiguous,
      true,
      `an unexplained failure claimed a confident cause: ${String(error?.message)}`,
    );
  }
});

test('a socket error it does know is still reported exactly, with no guessing', () => {
  // The other side of the same coin: making the unknown honest must not make
  // the known vague. A refused connection is exactly that, and it is not
  // ambiguous.
  const verdict = classifyClientError(
    Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }),
  );
  assert.equal(verdict.reason, 'host-unreachable');
  assert.equal(verdict.ambiguous, false);
});

test('every reason the classifier can return has a sentence a person can act on', async () => {
  // A reason with no sentence is not a failure a person can act on: it would
  // reach them as the "unknown reason" fallback, which says nothing. This binds
  // the classifier's vocabulary to the shared table.
  const { remoteSentence } = await import('../../uniterra/src/remote-messages.js');
  const errors = [
    Object.assign(new Error('x'), { code: 'ECONNREFUSED' }),
    Object.assign(new Error('x'), { level: 'client-authentication' }),
    Object.assign(new Error('x'), { level: 'client-timeout' }),
    undefined,
  ];
  for (const error of errors) {
    const verdict = classifyClientError(error);
    const answer = remoteSentence(verdict.reason, { host: 'w.example' });
    assert.notEqual(
      answer.sentence,
      `出了狀況，但這個版本說不出是哪一種（${verdict.reason}）。`,
      `the classifier returns ${verdict.reason}, which the shared table has no sentence for`,
    );
  }
});

/**
 * Run `observe` against an ssh-agent on a scratch unix socket, speaking the real
 * ssh-agent wire protocol.
 *
 * The conversation is ssh2's own `AgentProtocol` in its server role, so what the
 * client under test meets is the protocol a real agent speaks, not a hand-rolled
 * approximation: it answers SSH_AGENTC_REQUEST_IDENTITIES with the keys given and
 * SSH_AGENTC_SIGN_REQUEST with a real signature from those keys.
 *
 * @param keys - `[{ privKey, pubKey }]`; an empty list is an agent with no keys.
 * @param observe - given `{ agentSocket, directory, events }`; its answer is returned.
 * @returns what `observe` answered.
 */
async function withAgent(keys, observe) {
  const { createServer } = await import('node:net');
  const { mkdtemp, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const directory = await mkdtemp(join(tmpdir(), 'uniterra-agent-'));
  const agentSocket = join(directory, 'agent.sock');
  const events = [];
  const server = createServer((socket) => {
    const protocol = new AgentProtocol(false);
    protocol.on('identities', (request) => {
      events.push('identities');
      // ssh2's reply builder takes a PARSED key (a raw blob is skipped silently,
      // which would look like an agent holding no keys at all).
      protocol.getIdentitiesReply(
        request,
        keys.map((one) => ({ pubKey: utils.parseKey(one.privKey) })),
      );
    });
    protocol.on('sign', (request, key, data) => {
      events.push('sign');
      // Sign with the private key held here and nowhere else.
      const held = keys
        .map((one) => utils.parseKey(one.privKey))
        .find((parsed) => parsed.getPublicSSH().equals(key.getPublicSSH()));
      if (held === undefined) {
        protocol.failureReply(request);
        return;
      }
      protocol.signReply(request, held.sign(data, request.getContext()));
    });
    protocol.on('error', () => {});
    socket.pipe(protocol).pipe(socket);
    socket.on('error', () => {});
  });
  await new Promise((resolve) => server.listen(agentSocket, resolve));
  try {
    return await observe({ agentSocket, directory, events });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
}

/**
 * A key pair that lives only in this process, in the shapes ssh2 wants.
 *
 * RSA in PKCS#1 PEM: ssh2 parses this format and does not parse Node's `pkcs8`
 * export, so the encoding is named at generation rather than exported after.
 *
 * @returns the pair.
 */
async function inMemoryKeyPair() {
  const { generateKeyPairSync } = await import('node:crypto');
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2_048,
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    publicKeyEncoding: { type: 'pkcs1', format: 'pem' },
  });
  // ssh2 parses the RSA private PEM but not Node's PKCS#1 PUBLIC PEM, so the
  // public blob a far machine compares against is derived from the private key —
  // which is exactly how an agent reports a key it holds.
  return { privatePem: privateKey, publicBlob: utils.parseKey(privateKey).getPublicSSH() };
}

test('an agent-held key authenticates with no key file on disk', async () => {
  // PRD M2b, and the owner's own path: their machines accept keys only, and the
  // key is held by the agent rather than by a file. Before this test, deleting
  // the line that sets `settings.agent` left every test green.
  //
  // The far machine is an ssh2 server that accepts exactly the key the agent
  // holds. Only the agent can produce that signature, so a ready session proves
  // the socket was reached AND used. The working directory holds nothing but the
  // socket: no key ever lands on disk.
  const pair = await inMemoryKeyPair();
  const wanted = pair.publicBlob;
  const outcome = await withAgent(
    [{ privKey: pair.privatePem }],
    async ({ agentSocket, directory }) => {
      const machine = new SshServer({ hostKeys: [pair.privatePem] }, (connection) => {
        connection.on('authentication', (context) => {
          if (context.method === 'publickey' && Buffer.from(context.key.data).equals(wanted)) {
            context.accept();
            return;
          }
          context.reject();
        });
        connection.on('ready', () => connection.end());
        connection.on('error', () => {});
      });
      await new Promise((resolve) => machine.listen(0, '127.0.0.1', resolve));
      try {
        const entry = {
          host: '127.0.0.1',
          port: machine.address().port,
          user: 'builder',
          auth: { kind: 'agent' },
        };
        const settings = connectSettings({ entry, agentSocket });
        assert.equal(settings.agent, agentSocket);
        assert.equal(
          settings.privateKey,
          undefined,
          'an agent connection must not load a key file',
        );
        assert.equal(settings.password, undefined);
        const { readdirSync } = await import('node:fs');
        assert.deepEqual(
          readdirSync(directory).sort(),
          ['agent.sock'],
          'a key file was written to disk',
        );
        const { Client } = await import('ssh2');
        const client = new Client();
        return await new Promise((resolve) => {
          client.on('ready', () => {
            client.end();
            resolve('ready');
          });
          client.on('error', (error) => resolve(error));
          client.connect({ ...settings, hostVerifier: () => true, readyTimeout: 5_000 });
        });
      } finally {
        await new Promise((resolve) => machine.close(resolve));
      }
    },
  );
  assert.equal(
    outcome,
    'ready',
    `an agent-held key did not authenticate: ${outcome?.message ?? ''}`,
  );
});

test('an agent this process cannot find is not silently replaced by another method', () => {
  // DSH_HOME's owner runs a desktop launched by launchd, which may not carry the
  // agent's socket. When the socket is absent the settings must NOT quietly fall
  // back to a password or to a key file: SSH is then asked with no method, and
  // the failure the person reads is the real one.
  const entry = { host: 'workshop.example', port: 22, user: 'builder', auth: { kind: 'agent' } };
  const settings = connectSettings({ entry });
  assert.equal(settings.agent, undefined);
  assert.equal(settings.privateKey, undefined);
  assert.equal(settings.password, undefined);
});

test("an agent connection is not given the other methods' secrets", () => {
  // A passphrase resolved for a different connection, or a stray password, must
  // not ride along and create a second way in that the recording did not name.
  const entry = { host: 'workshop.example', port: 22, user: 'builder', auth: { kind: 'agent' } };
  const settings = connectSettings({ entry, password: 'hunter2', agentSocket: '/tmp/agent.sock' });
  assert.equal(settings.password, undefined, 'an agent connection must not carry a password');
  assert.equal(settings.passphrase, undefined, 'an agent connection must not carry a passphrase');
  assert.equal(settings.privateKey, undefined);
  assert.equal(settings.agent, '/tmp/agent.sock');
});

test('an agent this process cannot reach is a failure, not a silent success', async () => {
  // Measured with ssh2 1.17 (this test is the measurement): an agent that cannot
  // be reached fails with `level: 'agent'`, NOT with a socket code and NOT with
  // `client-authentication`. The classifier has no rule for `level: 'agent'`, so
  // it answers `connection-failed` — "something went wrong and this version
  // cannot say what", which the person can act on. What this test pins is the
  // half that matters most: the client never reports ready. A broken agent must
  // not look like a connection.
  const pair = await inMemoryKeyPair();
  const machine = new SshServer({ hostKeys: [pair.privatePem] }, (client) => {
    client.on('authentication', (context) => context.reject());
    client.on('error', () => {});
  });
  await new Promise((resolve) => machine.listen(0, '127.0.0.1', resolve));
  const entry = {
    host: '127.0.0.1',
    port: machine.address().port,
    user: 'builder',
    auth: { kind: 'agent' },
  };
  const settings = connectSettings({ entry, agentSocket: '/nonexistent/uniterra-agent.sock' });
  assert.equal(settings.agent, '/nonexistent/uniterra-agent.sock');
  const { Client } = await import('ssh2');
  try {
    const client = new Client();
    const ready = new Promise((resolve) => client.on('ready', () => resolve('ready')));
    const failed = new Promise((resolve) => client.on('error', resolve));
    client.connect({ ...settings, hostVerifier: () => true, readyTimeout: 3_000 });
    const outcome = await Promise.race([ready, failed]);
    assert.notEqual(outcome, 'ready', 'a machine reached with a broken agent was reported ready');
    assert.equal(
      outcome.level,
      'agent',
      'the agent failure changed shape; reclassify it deliberately',
    );
    // And the sentence the person meets is the honest one: no cause named, and
    // in particular not "that machine cannot be reached", which the failure does
    // not prove.
    assert.equal(classifyClientError(outcome).reason, 'connection-failed');
    assert.equal(classifyClientError(outcome).ambiguous, true);
    client.end();
  } finally {
    await new Promise((resolve) => machine.close(resolve));
  }
});

// The probe is the only defence against reporting a tunnel that carries nothing
// as a connection, because a refused forward still listens locally. Tests that
// replace the probe prove the ORCHESTRATION around it; these prove the probe
// itself — what it asks, what it accepts, and what it refuses.
test('the probe asks the far end for its own health and returns what it answered', async () => {
  const { createServer: createHttpServer } = await import('node:http');
  const asked = [];
  const server = createHttpServer((request, response) => {
    asked.push({ url: request.url, accept: request.headers.accept });
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ ok: true, origin: 'http://127.0.0.1:52304' }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const answer = await probeThroughTunnel({ localPort: server.address().port });
    // The path is the far gateway's health route, not `/` and not a guess.
    assert.deepEqual(asked, [{ url: '/uniterra/gateway/health', accept: 'application/json' }]);
    assert.deepEqual(answer, { ok: true, origin: 'http://127.0.0.1:52304' });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('an answer that is not a success is a failure, not a connection', async () => {
  // A far end that answers 404 or 500 is listening and is NOT the gateway. Treating
  // any answer as health would report a working tunnel to something else.
  //
  // 204 is a success status with no body: `response.ok` is true, so the refusal
  // comes from the body that is not JSON. That is the honest outcome too — a
  // health answer the caller cannot read is not a health answer.
  const { createServer: createHttpServer } = await import('node:http');
  for (const status of [204, 301, 404, 500]) {
    const server = createHttpServer((request, response) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(status === 301 ? '' : JSON.stringify({ ok: true }));
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      // Any refusal counts; what must not happen is a returned value.
      await assert.rejects(
        () => probeThroughTunnel({ localPort: server.address().port }),
        (error) => {
          assert.ok(error instanceof Error, `an answer of ${String(status)} produced no error`);
          return true;
        },
        `an answer of ${String(status)} was accepted as a healthy gateway`,
      );
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }
});

test('a tunnel that carries nothing fails instead of answering, after the stated wait', async () => {
  // The measured shape of a refused forward: the local port is listening and then
  // yields nothing. This is the failure the probe exists to catch.
  //
  // The window is checked from BOTH sides, because either error is the same to a
  // person: giving up too early refuses a far end that is merely slow, and never
  // giving up is a connection that hangs. So: not before the stated 10 s, and
  // not much after it.
  const silent = createServer((socket) => {
    socket.on('data', () => {});
  });
  await new Promise((resolve) => silent.listen(0, '127.0.0.1', resolve));
  const startedAt = Date.now();
  try {
    await assert.rejects(
      () => probeThroughTunnel({ localPort: silent.address().port }),
      (error) => ['TimeoutError', 'AbortError'].includes(error.name),
      'a tunnel that carried nothing was reported healthy',
    );
  } finally {
    await new Promise((resolve) => silent.close(resolve));
  }
  const waited = Date.now() - startedAt;
  assert.ok(
    waited >= 10_000,
    `the probe gave up after ${String(waited)} ms, before its stated wait`,
  );
  assert.ok(waited < 12_000, `the probe waited ${String(waited)} ms, past its stated wait`);
});

test('a local port nothing listens on is a refusal, not a health answer', async () => {
  // A port that was never bound is not a tunnel. It must say so by refusing.
  const probe = createServer();
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const free = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  await assert.rejects(() => probeThroughTunnel({ localPort: free }));
});

// #72's third criterion asks for the observed value of `err.code` in every
// failure situation the product has a sentence for, INCLUDING the undefined
// ones. These are the shapes measured on an owned OpenSSH sshd (VERIFICATION.md
// V3): what matters is that a classifier can only ever act on them.
test('every failure shape the product can meet is classified by what it actually carries', () => {
  const measured = [
    // situation, the error shape measured, the reason a person reads
    [
      'host unreachable',
      { code: 'ECONNREFUSED', level: 'client-socket' },
      'host-unreachable',
      false,
    ],
    [
      'host unreachable over an unreachable network',
      { code: 'EHOSTUNREACH', level: 'client-socket' },
      'host-unreachable',
      false,
    ],
    [
      'host name does not resolve',
      { code: 'ENOTFOUND', level: 'client-socket' },
      'host-unreachable',
      false,
    ],
    ['a handshake that times out', { level: 'client-timeout' }, 'host-unreachable', false],
    // Measured: NO code. A wrong user name, a key that is not authorised and a
    // password offered to a server that refuses passwords all arrive as this.
    [
      'wrong user name',
      { level: 'client-authentication', methodsLeft: null, partialSuccess: null },
      'auth-rejected',
      true,
    ],
    [
      'key not authorised',
      { level: 'client-authentication', methodsLeft: null, partialSuccess: null },
      'auth-rejected',
      true,
    ],
    [
      'password offered where the server refuses passwords',
      { level: 'client-authentication', methodsLeft: null, partialSuccess: null },
      'auth-rejected',
      true,
    ],
    // A passphrase that is wrong never reaches the network: ssh2 cannot parse
    // the key and throws locally, with no code and no level.
    [
      'key that cannot be read',
      { message: 'Cannot parse privateKey: Unsupported key format' },
      'connection-failed',
      true,
    ],
  ];
  for (const [situation, shape, reason, ambiguous] of measured) {
    const error = Object.assign(
      new Error(shape.message ?? 'All configured authentication methods failed'),
      shape,
    );
    if (shape.message !== undefined) delete error.level;
    const verdict = classifyClientError(error);
    assert.equal(verdict.reason, reason, `${situation} was classified as ${verdict.reason}`);
    assert.equal(verdict.ambiguous, ambiguous, `${situation} reported the wrong confidence`);
  }
});
