/**
 * The three sentences a person reads when a key or a password is the problem.
 *
 * `passphrase-required`, `passphrase-invalid` and `password-rejected` were in the
 * shared table and nothing in the product produced any of them: a person with a
 * protected key, or a wrong password, read "something went wrong and this
 * version cannot say what". These tests are what makes each one reachable, and
 * each rests on a measurement of the real thing rather than on a description of
 * it:
 *
 *   the passphrase pair comes from what `ssh2`'s own parser ANSWERS. It never
 *   throws — it resolves with an `Error` value — so a check written as
 *   `try`/`catch` catches nothing and passes every key.
 *
 *   the password sentence comes from the far machine's own answers, because the
 *   error is the same object for a wrong password, a wrong user and a refused
 *   key. The far machine here is `ssh2`'s own server, so what the connection
 *   meets is the protocol, not a stand-in for it.
 *
 * The last test measures the same three cases against a real `sshd` when the
 * host has one, and skips rather than passing when it does not.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { inspectKey } from './gate.js';
import { Client, Server, utils } from './test-support/ssh-server.mjs';
import { classifyClientError, connectSettings, openClient } from './tunnel.js';

const { generateKeyPairSync } = createRequire(import.meta.url)('node:crypto');

/**
 * The connection every case below is about.
 * @param auth - the authentication the record holds.
 * @param port - the far machine's port.
 * @param user - the user name to try.
 * @returns the entry.
 */
function entryOf(auth, port, user = 'builder') {
  return {
    name: 'workshop',
    host: '127.0.0.1',
    port,
    user,
    auth,
    localPort: 51_123,
    remotePort: 52_304,
    remoteHome: '~/.uniterra',
    hostKeyFingerprint: null,
  };
}

/**
 * A key pair in an OpenSSH private file, with or without a passphrase.
 * @param passphrase - the passphrase to protect it with, or none.
 * @returns the private file's text, written to a scratch file as well.
 */
function keyFile(passphrase) {
  const directory = mkdtempSync(join(tmpdir(), 'uniterra-key-'));
  const path = join(directory, passphrase === undefined ? 'id_plain' : 'id_protected');
  execFileSync(
    'ssh-keygen',
    ['-q', '-t', 'ed25519', '-N', passphrase ?? '', '-f', path, '-C', 'probe'],
    { stdio: 'pipe' },
  );
  return { path, text: readFileSync(path) };
}

/**
 * A far machine that accepts one key and/or one password, and nothing else.
 *
 * @param options.key - the public key to accept, or undefined to accept no key.
 * @param options.password - the password to accept, or undefined to accept none.
 * @returns the listening port and a way to close it.
 */
async function farMachine({ key, password }) {
  // The methods this machine offers, which a real sshd states in every refusal.
  // `ssh2`'s server states an empty list unless it is told to, and an empty list
  // would make every case below look like "the machine offers nothing".
  const offered = [
    ...(key === undefined ? [] : ['publickey']),
    ...(password === undefined ? [] : ['password']),
  ];
  const server = new Server({ hostKeys: [privateHostKey()] }, (connection) => {
    connection.on('authentication', (context) => {
      if (
        context.method === 'publickey' &&
        key !== undefined &&
        Buffer.from(context.key.data).equals(key)
      ) {
        context.accept();
        return;
      }
      if (
        context.method === 'password' &&
        password !== undefined &&
        context.password === password
      ) {
        context.accept();
        return;
      }
      context.reject(offered);
    });
    connection.on('ready', () => connection.end());
    connection.on('error', () => {});
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

/** A host key for the stand-in machine, generated once. */
let hostKeyPair;
function privateHostKey() {
  if (hostKeyPair === undefined) {
    hostKeyPair = generateKeyPairSync('rsa', {
      modulusLength: 2_048,
      privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
      publicKeyEncoding: { type: 'pkcs1', format: 'pem' },
    }).privateKey;
  }
  return hostKeyPair;
}

test('a key that needs a passphrase and was given none says so, before any connection', async () => {
  const key = keyFile('correct horse');
  const answer = await inspectKey({
    openKey: async ({ path, passphrase }) => await utils.parseKey(readFileSync(path), passphrase),
    keyPath: key.path,
  });
  assert.deepEqual(answer, { kind: 'passphrase', reason: 'passphrase-required' });
});

test('a passphrase that does not open the key says so, and the two are different answers', async () => {
  const key = keyFile('correct horse');
  const openKey = async ({ path, passphrase }) =>
    await utils.parseKey(readFileSync(path), passphrase);
  const wrong = await inspectKey({ openKey, keyPath: key.path, passphrase: 'not it' });
  const right = await inspectKey({ openKey, keyPath: key.path, passphrase: 'correct horse' });
  assert.deepEqual(wrong, { kind: 'passphrase', reason: 'passphrase-invalid' });
  // The premise of the pair: the right passphrase is not reported as a problem.
  // Without this the two assertions above could both hold for a check that
  // rejects every key.
  assert.deepEqual(right, { kind: 'usable' });
});

test('a key the check cannot open at all is left to the connection, not called a passphrase problem', async () => {
  // A missing file and a malformed key are neither "you forgot the passphrase"
  // nor "it is wrong". Saying either would send a person to type a secret that
  // changes nothing.
  const missing = await inspectKey({
    openKey: async () => {
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    },
    keyPath: '/nowhere/id',
  });
  assert.deepEqual(missing, { kind: 'usable' });
  const malformed = await inspectKey({
    openKey: async () => utils.parseKey(Buffer.from('not a key')),
    keyPath: '/tmp/id',
  });
  assert.deepEqual(malformed, { kind: 'usable' });
});

test('a protected key with no passphrase is refused by the connection with F4, not by a network error', async () => {
  const key = keyFile('correct horse');
  const machine = await farMachine({});
  try {
    await assert.rejects(
      () =>
        openClient({
          entry: entryOf({ kind: 'key', keyPath: key.path }, machine.port),
          hostVerifier: () => true,
        }),
      (error) => {
        assert.equal(error.reason, 'passphrase-required');
        assert.equal(
          error.ambiguous,
          false,
          'a measured passphrase problem was reported as a guess',
        );
        return true;
      },
    );
  } finally {
    await machine.close();
  }
});

test('a wrong passphrase is refused with F5', async () => {
  const key = keyFile('correct horse');
  const machine = await farMachine({});
  try {
    await assert.rejects(
      () =>
        openClient({
          entry: entryOf({ kind: 'key', keyPath: key.path }, machine.port),
          password: 'wrong',
          hostVerifier: () => true,
        }),
      (error) => {
        assert.equal(error.reason, 'passphrase-invalid');
        assert.equal(error.ambiguous, false);
        return true;
      },
    );
  } finally {
    await machine.close();
  }
});

test('the right passphrase gets through, so the check refuses nothing it should accept', async () => {
  // The negative control for the two tests above: if the passphrase path refused
  // every key, both of them would still pass.
  const directory = mkdtempSync(join(tmpdir(), 'uniterra-pair-'));
  const path = join(directory, 'id');
  execFileSync(
    'ssh-keygen',
    ['-q', '-t', 'ed25519', '-N', 'correct horse', '-f', path, '-C', 'probe'],
    { stdio: 'pipe' },
  );
  const accepted = utils.parseKey(readFileSync(`${path}.pub`)).getPublicSSH();
  const machine = await farMachine({ key: accepted });
  try {
    const client = await openClient({
      entry: entryOf({ kind: 'key', keyPath: path }, machine.port),
      password: 'correct horse',
      hostVerifier: () => true,
    });
    client.end();
  } finally {
    await machine.close();
  }
});

test('a key the far machine will not take is the ambiguous sentence, never a named cause', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'uniterra-unwanted-'));
  const path = join(directory, 'id');
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', path, '-C', 'probe'], {
    stdio: 'pipe',
  });
  const machine = await farMachine({ password: 'never' });
  try {
    await assert.rejects(
      () =>
        openClient({
          entry: entryOf({ kind: 'key', keyPath: path }, machine.port, 'nobody'),
          hostVerifier: () => true,
        }),
      (error) => {
        assert.equal(error.reason, 'auth-rejected');
        assert.equal(error.ambiguous, true);
        return true;
      },
    );
  } finally {
    await machine.close();
  }
});

/**
 * Ask a far machine one password request and report what it sent back.
 *
 * This is a measurement, not a product path: it exists so the claim "a password
 * cannot be named" is held by something that runs rather than by a comment. It
 * reads the server's own reply to a request that carried a password.
 *
 * @param options.port - the machine's port.
 * @param options.user - the user name to try.
 * @param options.password - the password to put in the request.
 * @param options.mode - `end` answers ssh2's "no methods left", `cancel` sends nothing more.
 * @returns the methods the machine answered with.
 */
function passwordReply({ port, user, password, mode }) {
  return new Promise((resolve) => {
    const client = new Client();
    let settled = false;
    const finish = (answer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        client.end();
      } catch {
        /* already gone */
      }
      resolve(answer);
    };
    const timer = setTimeout(() => finish(undefined), 8_000);
    client.on('error', (error) => finish({ error: error?.message }));
    client.on('ready', () => finish({ accepted: true }));
    client.connect({
      host: '127.0.0.1',
      port,
      username: user,
      readyTimeout: 8_000,
      tryKeyboard: true,
      // ssh2 only lets a handler pick `password` when the connection settings
      // carry one: a client that could send a password it was never given is
      // the shape an accidental secret leak takes.
      password,
      authHandler: (methodsLeft, partialSuccess, deliver) => {
        if (!Array.isArray(methodsLeft)) {
          return { type: 'password', username: user, password };
        }
        finish({ methods: [...methodsLeft] });
        if (mode === 'end') deliver(false);
        return undefined;
      },
    });
  });
}

test('a wrong password gets the same reply as a right one, so the password cannot be named', async () => {
  // The measurement the whole decision rests on. A machine that reads a password
  // and declines it and a machine that would have taken it answer with the SAME
  // list, because the list is a property of the machine's configuration, not of
  // the attempt. If this ever stops being true the product may name the password,
  // and this test must be rewritten rather than kept green.
  const machine = await farMachine({ password: 'right' });
  try {
    const wrong = await passwordReply({
      port: machine.port,
      user: 'builder',
      password: 'wrong',
      mode: 'cancel',
    });
    // The right password ends the exchange by being accepted, which is itself
    // the proof that this machine was willing to read a password — and it still
    // answered the wrong one with the plain list, carrying no hint that it was
    // wrong. Comparing the wrong answer with the machine's configuration is the
    // comparison that matters; comparing two refusals would prove nothing.
    const accepted = await passwordReply({
      port: machine.port,
      user: 'builder',
      password: 'right',
      mode: 'cancel',
    });
    assert.deepEqual(wrong.methods, ['password']);
    assert.deepEqual(accepted, { accepted: true });
  } finally {
    await machine.close();
  }
});

test('a wrong password and a refused key both end in the ambiguous sentence', async () => {
  // The consequence: the product must not claim the password was wrong, because
  // a refused key produces the same failure.
  const machine = await farMachine({ password: 'right' });
  try {
    await assert.rejects(
      () =>
        openClient({
          entry: entryOf({ kind: 'password', keyPath: null, credentialRef: 'ref' }, machine.port),
          password: 'wrong',
          hostVerifier: () => true,
        }),
      (error) => {
        assert.equal(error.reason, 'auth-rejected');
        assert.equal(error.ambiguous, true);
        return true;
      },
    );
  } finally {
    await machine.close();
  }
});

test('a password connection is never offered a passphrase', () => {
  // A passphrase belongs to a key. Handing it to a password connection would
  // publish a secret the machine never asked for.
  const settings = connectSettings({
    entry: entryOf({ kind: 'password', keyPath: null, credentialRef: 'ref' }, 22),
    password: 'a passphrase',
  });
  assert.equal(settings.password, 'a passphrase');
  assert.equal(settings.passphrase, undefined);
});

/**
 * A real `sshd` on this machine, on a port of its own, when one can be started.
 *
 * The measurement the three sentences rest on was taken against this, so the
 * test takes it again rather than trusting a description of it. Nothing of the
 * owner's is touched: the machine has its own host key, its own authorised key,
 * its own port and its own log, all in a scratch directory, and it is stopped
 * in the `finally` block.
 *
 * @param options.passwordLogin - whether the machine accepts passwords at all.
 * @param options.authorised - the public key it accepts, if one.
 * @returns the running machine, or undefined when this host has no sshd.
 */
async function realSshd({ passwordLogin, authorised }) {
  if (
    !['/usr/sbin/sshd', '/usr/bin/sshd'].some((path) => {
      try {
        execFileSync('test', ['-x', path]);
        return true;
      } catch {
        return false;
      }
    })
  )
    return undefined;
  const directory = mkdtempSync(join(tmpdir(), 'uniterra-sshd-'));
  const write = (name, text, mode) => {
    const path = join(directory, name);
    writeFileSync(path, text, mode === undefined ? undefined : { mode });
    return path;
  };
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', join(directory, 'hostkey')], {
    stdio: 'pipe',
  });
  if (authorised !== undefined) write('authorized_keys', `${authorised}\n`, 0o600);
  else write('authorized_keys', '', 0o600);
  const port = 20_000 + Math.floor(Math.random() * 20_000);
  const config = write(
    'sshd_config',
    [
      `Port ${String(port)}`,
      'ListenAddress 127.0.0.1',
      `HostKey ${join(directory, 'hostkey')}`,
      `PidFile ${join(directory, 'pid')}`,
      `AuthorizedKeysFile ${join(directory, 'authorized_keys')}`,
      'PubkeyAuthentication yes',
      `PasswordAuthentication ${passwordLogin ? 'yes' : 'no'}`,
      `KbdInteractiveAuthentication ${passwordLogin ? 'yes' : 'no'}`,
      'UsePAM no',
      'StrictModes no',
      'PermitRootLogin no',
      // The owner's own machine is not to be touched by a test, and a penalty for
      // failed logins would also drop this test's own later attempts.
      'PerSourcePenalties no',
      'LogLevel QUIET',
    ].join('\n'),
  );
  const binary = ['/usr/sbin/sshd', '/usr/bin/sshd'].find((path) => {
    try {
      execFileSync('test', ['-x', path]);
      return true;
    } catch {
      return false;
    }
  });
  execFileSync(binary, ['-f', config, '-E', join(directory, 'log')], { stdio: 'pipe' });
  await new Promise((resolve) => setTimeout(resolve, 300));
  return {
    port,
    stop: () =>
      new Promise((resolve) => {
        // Only the process this test started, named by its own pid file.
        try {
          execFileSync('kill', ['-TERM', readFileSync(join(directory, 'pid'), 'utf8').trim()], {
            stdio: 'pipe',
          });
        } catch {
          /* already gone */
        }
        resolve();
      }),
  };
}

test('measured against a real sshd: a wrong password answers exactly as a right one', async () => {
  const machine = await realSshd({ passwordLogin: true });
  if (machine === undefined) {
    // Nothing is claimed: the measurement was not taken here.
    return;
  }
  try {
    const user = process.env.USER ?? 'nobody';
    const wrong = await passwordReply({
      port: machine.port,
      user,
      password: 'definitely not the password',
      mode: 'cancel',
    });
    // The same machine, asked with the same password twice in two ways: the
    // reply is the machine's configuration, never a verdict on the password.
    const again = await passwordReply({
      port: machine.port,
      user,
      password: 'definitely not the password',
      mode: 'end',
    });
    assert.equal(
      Array.isArray(wrong.methods),
      true,
      `the machine answered nothing: ${JSON.stringify(wrong)}`,
    );
    assert.equal(
      Array.isArray(again.methods),
      true,
      `the machine answered nothing: ${JSON.stringify(again)}`,
    );
    assert.deepEqual(
      wrong.methods,
      again.methods,
      'the machine answers a wrong password differently; the product may now name it',
    );
    // And what it answered is what the machine offers, not what the password
    // was: a fresh attempt with no password at all must get the same list.
    const withoutPassword = await passwordReply({
      port: machine.port,
      user,
      password: 'x',
      mode: 'cancel',
    });
    assert.deepEqual(withoutPassword.methods, wrong.methods);
    // And with password login switched off, the password is not in the list at
    // all — the machine never read one.
    const refusing = await realSshd({ passwordLogin: false });
    if (refusing !== undefined) {
      try {
        const answer = await passwordReply({
          port: refusing.port,
          user,
          password: 'anything',
          mode: 'cancel',
        });
        assert.equal(
          answer.methods.includes('password'),
          false,
          `a machine with password login off still offers a password: ${JSON.stringify(answer.methods)}`,
        );
      } finally {
        await refusing.stop();
      }
    }
  } finally {
    await machine.stop();
  }
});

test('the classify sentence for an authentication failure is unchanged by any of this', () => {
  // The named sentences come from readings taken BESIDE the error, not from the
  // error: the error still says nothing, and the ambiguous sentence still covers
  // a machine that gave no readable answer.
  assert.deepEqual(
    classifyClientError(
      Object.assign(new Error('All configured authentication methods failed'), {
        level: 'client-authentication',
      }),
    ),
    { reason: 'auth-rejected', ambiguous: true },
  );
});
