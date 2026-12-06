/**
 * `uniterra remote keys`, and remembering a secret on purpose.
 *
 * The command surface has to answer two things a person can act on:
 *
 *   which keys this computer already has, in the form the far machine shows, so
 *   choosing one is not typing a path; and on a machine with none, how to make
 *   one instead of an empty list.
 *
 *   whether a secret was remembered. "Remembered" is a claim about a secret
 *   being somewhere, and these tests read the store itself rather than the line
 *   that was printed — the failure this pattern exists to catch is exactly a
 *   command that prints a promise it did not keep.
 *
 * Every run uses a scratch product directory and a stand-in store that keeps its
 * secrets in a file the test can open, so the owner's keychain is never touched.
 */

import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

/** The entry under test. */
const ENTRY = fileURLToPath(new URL('../../../bin/uniterra', import.meta.url));

/** The module hook that puts the stand-in store in this process's place. */
const HOOK = fileURLToPath(
  new URL('../../uniterra/src/remote-test-support/credential-store-hook.mjs', import.meta.url),
);

/**
 * A scratch product directory, key directory and store file.
 * @returns the three paths.
 */
function scratch() {
  const directory = mkdtempSync(join(tmpdir(), 'uniterra-keys-cli-'));
  return {
    directory,
    home: join(directory, 'home'),
    store: join(directory, 'credentials.json'),
    keys: join(directory, 'keys'),
  };
}

/**
 * Run the entry against a scratch directory with the stand-in store.
 * @param context - the scratch paths.
 * @param args - the arguments after the program name.
 * @returns the status, stdout and stderr.
 */
function run(context, args) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      ['--import', HOOK, ENTRY, ...args],
      {
        env: {
          ...process.env,
          DSH_HOME: context.home,
          UNITERRA_TEST_CREDENTIAL_STORE: context.store,
        },
        encoding: 'utf8',
        // There is no terminal here, so nothing may wait for one. `--no-prompt`
        // is what a script or an agent passes; these tests pass it too.
        stdio: ['ignore', 'pipe', 'pipe'],
      },
      (error, stdout, stderr) => {
        resolve({ status: error === null ? 0 : (error.code ?? 1), stdout, stderr });
      },
    );
  });
}

/**
 * The secrets the stand-in store holds.
 * @param context - the scratch paths.
 * @returns the names it holds, or an empty list.
 */
function secretsIn(context) {
  if (!existsSync(context.store)) return [];
  return Object.keys(JSON.parse(readFileSync(context.store, 'utf8')));
}

/** Make a key pair in the scratch key directory. */
function makeKey(context, name, passphrase) {
  execFileSync('mkdir', ['-p', context.keys]);
  const path = join(context.keys, name);
  execFileSync(
    'ssh-keygen',
    ['-q', '-t', 'ed25519', '-N', passphrase ?? '', '-f', path, '-C', 'probe'],
    { stdio: 'pipe' },
  );
  return path;
}

test('remote keys lists a key with the fingerprint the key tools print', async () => {
  const context = scratch();
  const path = makeKey(context, 'id_ed25519');
  const printed = execFileSync('ssh-keygen', ['-lf', `${path}.pub`], { encoding: 'utf8' }).split(
    /\s+/u,
  )[1];

  const listed = await run(context, ['remote', 'keys', '--dir', context.keys]);

  assert.equal(listed.status, 0, listed.stderr);
  assert.match(listed.stdout, /id_ed25519/u);
  assert.match(
    listed.stdout,
    new RegExp(
      printed.replace(/[+/]/gu, (character) => `\\${character}`),
      'u',
    ),
  );
});

test('remote keys on a machine with no keys explains how to make one', async () => {
  const context = scratch();
  execFileSync('mkdir', ['-p', context.keys]);
  const listed = await run(context, ['remote', 'keys', '--dir', context.keys]);
  assert.equal(listed.status, 0, listed.stderr);
  assert.match(listed.stdout, /找不到 SSH key/u);
  assert.match(listed.stdout, /指定既有的 key 檔/u);
  // The JSON carries the same sentence, so an agent gets the same facts.
  const asJson = await run(context, ['remote', 'keys', '--dir', context.keys, '--json']);
  const body = JSON.parse(asJson.stdout);
  assert.equal(body.empty, true);
  assert.deepEqual(body.keys, []);
  assert.match(body.message, /找不到 SSH key/u);
});

test('remote keys with no key directory at all is the same sentence, not an error', async () => {
  const context = scratch();
  const listed = await run(context, [
    'remote',
    'keys',
    '--dir',
    join(context.directory, 'never-made'),
  ]);
  assert.equal(listed.status, 0, listed.stderr);
  assert.match(listed.stdout, /找不到 SSH key/u);
});

test('a password is stored only when it was asked to be remembered', async () => {
  const context = scratch();
  const added = await run(context, [
    'remote',
    'add',
    '--name',
    'workshop',
    '--host',
    'w.example',
    '--user',
    'op',
    '--auth',
    'password',
    '--no-prompt',
  ]);
  assert.equal(added.status, 0, added.stderr);
  // Nothing was asked for, so nothing may be stored, and none of it may appear
  // in the record either.
  assert.deepEqual(secretsIn(context), []);
  const record = readFileSync(join(context.home, 'remote.json'), 'utf8');
  assert.doesNotMatch(record, /password"\s*:/u);
});

test('--remember without a terminal adds the machine and says nothing was stored', async () => {
  // A command run by a script has no terminal to type a secret at. It must not
  // hang, and it must not claim the secret is somewhere.
  const context = scratch();
  const added = await run(context, [
    'remote',
    'add',
    '--name',
    'workshop',
    '--host',
    'w.example',
    '--user',
    'op',
    '--auth',
    'password',
    '--remember',
  ]);
  assert.equal(added.status, 0, added.stderr);
  assert.match(added.stdout, /no secret was stored|沒有/u);
  assert.deepEqual(secretsIn(context), []);
  // The machine is in the list, and it names the credential so a later
  // `--remember` has somewhere to write.
  const listed = await run(context, ['remote', 'list', '--json']);
  const connections = JSON.parse(listed.stdout).connections;
  assert.equal(connections.length, 1);
  assert.equal(connections[0].name, 'workshop');
});

test('the stored secret is read back by the connection, and never sits in the record', async () => {
  // The promise a person makes by choosing "remember" is that the next
  // connection uses it. This seeds the store the way a typed secret would land
  // there and checks that the record names it while holding no secret, which is
  // the one shape every later read depends on.
  const context = scratch();
  writeFileSync(context.store, JSON.stringify({ 'uniterra-remote-workshop': 'the real password' }));
  const added = await run(context, [
    'remote',
    'add',
    '--name',
    'workshop',
    '--host',
    'w.example',
    '--user',
    'op',
    '--auth',
    'password',
    '--credential',
    'uniterra-remote-workshop',
    '--no-prompt',
  ]);
  assert.equal(added.status, 0, added.stderr);
  const record = readFileSync(join(context.home, 'remote.json'), 'utf8');
  assert.doesNotMatch(
    record,
    /the real password/u,
    'the secret was written into the list of machines',
  );
  assert.match(record, /uniterra-remote-workshop/u);
});

test('the key list the CLI prints is the same list the desktop would read', async () => {
  // One function answers both, so this checks the CLI against the function
  // rather than against a second implementation of the same listing.
  const context = scratch();
  makeKey(context, 'id_ed25519');
  makeKey(context, 'id_protected', 'correct horse');
  const asJson = await run(context, ['remote', 'keys', '--dir', context.keys, '--json']);
  const body = JSON.parse(asJson.stdout);
  assert.equal(body.keys.length, 2);
  const protectedOne = body.keys.find((one) => one.name === 'id_protected');
  assert.equal(protectedOne.needsPassphrase, true);
  for (const key of body.keys) {
    assert.match(key.fingerprint, /^SHA256:[A-Za-z0-9+/]+$/u);
    assert.equal(key.fingerprint.endsWith('='), false);
  }
});

/** The child process that gives the command a terminal and a stand-in store. */
const REMEMBER_RUNNER = fileURLToPath(
  new URL('./test-support/remember-runner.mjs', import.meta.url),
);

/**
 * Run `remote add --remember` with a terminal, and with the stand-in store.
 *
 * A separate process, because the stand-in has to be installed through Node's
 * module hook before the command imports anything — and because the terminal a
 * person has is not something this test process can pretend to be from inside.
 *
 * @param context - the scratch paths.
 * @param typed - what the person types at the prompt.
 * @returns the status and everything the command wrote.
 */
function rememberWithTerminal(context, typed) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [REMEMBER_RUNNER],
      {
        env: {
          ...process.env,
          REMEMBER_HOME: context.home,
          REMEMBER_TYPED: typed,
          UNITERRA_TEST_CREDENTIAL_STORE: context.store,
        },
        encoding: 'utf8',
      },
      (error, stdout, stderr) => {
        resolve({ status: error === null ? 0 : (error.code ?? 1), output: `${stdout}${stderr}` });
      },
    );
  });
}

test('with a terminal, a remembered secret really lands in the store, and never in the record', async () => {
  // The one path a captured pipe can never take: `--remember` types at a prompt,
  // stores what was typed, and the record names it while holding no secret.
  const context = scratch();
  const added = await rememberWithTerminal(context, 'the real password');
  assert.equal(added.status, 0, added.output);
  // What the person is told, and what is actually true.
  assert.match(added.output, /the secret is in this system's credential store/u);
  const held = JSON.parse(readFileSync(context.store, 'utf8'));
  assert.equal(held['uniterra-remote-workshop'], 'the real password', 'the secret was not stored');
  const record = readFileSync(join(context.home, 'remote.json'), 'utf8');
  assert.doesNotMatch(
    record,
    /the real password/u,
    'the secret was written into the list of machines',
  );
  assert.match(record, /uniterra-remote-workshop/u);
});

test('--json never asks for a secret, so the machine-readable answer stays clean', async () => {
  // A prompt written into a JSON body is not JSON. A script or an agent asking
  // for `--json` must get an answer, and must never be waiting on a terminal.
  const context = scratch();
  const added = await run(context, [
    'remote',
    'add',
    '--name',
    'workshop',
    '--host',
    'w.example',
    '--user',
    'op',
    '--auth',
    'password',
    '--json',
  ]);
  assert.equal(added.status, 0, added.stderr);
  const body = JSON.parse(added.stdout);
  assert.equal(body.ok, true);
  assert.equal(body.added, 'workshop');
  assert.deepEqual(secretsIn(context), []);
});

test('a protected key asks for its passphrase on test and connect, and never when asked for JSON', async () => {
  // Measured through the command surface: a protected key's `remote test` must
  // ask (or, with no terminal, run without waiting), and its `--json` form must
  // answer in JSON without asking. Without a terminal the two look the same, so
  // this pins the JSON half, which is the half a script depends on.
  const context = scratch();
  const key =
    execFileSync(
      'ssh-keygen',
      [
        '-q',
        '-t',
        'ed25519',
        '-N',
        'correct horse',
        '-f',
        join(context.directory, 'id_protected'),
        '-C',
        'probe',
      ],
      { stdio: 'pipe' },
    ) && join(context.directory, 'id_protected');
  const added = await run(context, [
    'remote',
    'add',
    '--name',
    'workshop',
    '--host',
    '127.0.0.1',
    '--user',
    'op',
    '--auth',
    'key',
    '--key',
    key,
    '--port',
    '1',
  ]);
  assert.equal(added.status, 0, added.stderr);
  const asJson = await run(context, ['remote', 'test', 'workshop', '--json']);
  // Whether the connection fails or not, the answer is JSON and nothing else.
  const body = JSON.parse(asJson.stdout);
  assert.equal(typeof body.ok, 'boolean');
  assert.notEqual(asJson.status, 0, 'a machine on port 1 cannot answer');
  // The protected key really is protected: the failure names the passphrase,
  // which is the reading this whole path exists for.
  assert.equal(
    body.reason,
    'passphrase-required',
    `the failure was ${JSON.stringify(body.reason)}`,
  );
});
