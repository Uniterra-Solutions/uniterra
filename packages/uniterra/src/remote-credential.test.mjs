/**
 * `--forget-credential` means the secret is gone, and these tests are what makes
 * that sentence mean it.
 *
 * The failure these exist to catch was real: the flag selected which sentence to
 * print and nothing called `deleteCredential` at all, so the command said
 * "the stored credential was removed too" while the secret sat where it was. A
 * test that asserts on the printed line cannot see that — the line was right and
 * the file was wrong. So every assertion here reads the store itself, through a
 * stand-in that keeps its secrets in a file the test can open afterwards.
 */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

/** The entry under test. */
const ENTRY = fileURLToPath(new URL('../../../bin/uniterra', import.meta.url));

/** The module hook that puts the stand-in store in this process's place. */
const HOOK = fileURLToPath(
  new URL('./remote-test-support/credential-store-hook.mjs', import.meta.url),
);

/**
 * A scratch product home and the file its credential store keeps secrets in.
 * @returns the two paths.
 */
function scratch() {
  const directory = mkdtempSync(join(tmpdir(), 'uniterra-credential-'));
  return { home: join(directory, 'home'), store: join(directory, 'credentials.json') };
}

/**
 * Run the entry against a scratch home, with the stand-in store.
 * @param context - the scratch paths.
 * @param args - the arguments after the program name.
 * @param env - extra environment variables.
 * @returns the status, stdout and stderr.
 */
function run(context, args, env = {}) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      ['--import', HOOK, ENTRY, ...args],
      {
        env: {
          ...process.env,
          DSH_HOME: context.home,
          UNITERRA_TEST_CREDENTIAL_STORE: context.store,
          ...env,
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
 * The secrets the store holds, read from the file the store writes.
 * @param context - the scratch paths.
 * @returns the secret names it holds.
 */
function secretsIn(context) {
  if (!existsSync(context.store)) return [];
  return Object.keys(JSON.parse(readFileSync(context.store, 'utf8')));
}

/**
 * Put a secret in the store, as an earlier `remote add` and a password prompt
 * would have.
 * @param context - the scratch paths.
 * @param pairs - the name and secret pairs to hold.
 */
function seedStore(context, pairs) {
  const held = Object.fromEntries(pairs);
  writeFileSync(context.store, JSON.stringify(held));
}

/** Add one machine that refers to a stored credential. */
async function addMachine(context, name, credentialRef) {
  const added = await run(context, [
    'remote',
    'add',
    '--name',
    name,
    '--host',
    'w.example',
    '--user',
    'op',
    '--auth',
    'password',
    '--credential',
    credentialRef,
  ]);
  assert.equal(added.status, 0, `adding ${name} failed: ${added.stderr}`);
}

test('the flag deletes the stored secret, and the store really no longer holds it', async () => {
  const context = scratch();
  await addMachine(context, 'workshop', 'workshop-secret');
  seedStore(context, [['workshop-secret', 'hunter2']]);
  assert.deepEqual(secretsIn(context), ['workshop-secret']);

  const removed = await run(context, ['remote', 'remove', 'workshop', '--forget-credential']);

  assert.equal(removed.status, 0, removed.stderr);
  // The line a person reads…
  assert.match(removed.stdout, /the stored credential was deleted too/u);
  // …and the fact it promised. Without this line the flag could print the
  // sentence and delete nothing, which is exactly what the command used to do.
  assert.deepEqual(secretsIn(context), [], 'the secret survived the flag that says it was deleted');
});

test('the machine leaves the list and says so, without claiming a deletion that did not happen', async () => {
  const context = scratch();
  await addMachine(context, 'workshop', 'workshop-secret');
  seedStore(context, [['workshop-secret', 'hunter2']]);

  const removed = await run(context, ['remote', 'remove', 'workshop']);

  assert.equal(removed.status, 0, removed.stderr);
  assert.match(removed.stdout, /any stored credential was kept/u);
  // Without the flag the secret stays, and that is said rather than done.
  assert.deepEqual(secretsIn(context), ['workshop-secret']);
  const listed = await run(context, ['remote', 'list', '--json']);
  assert.deepEqual(JSON.parse(listed.stdout).connections, []);
});

test('a deletion the system refuses is reported as a failure, and the secret stays', async () => {
  const context = scratch();
  await addMachine(context, 'workshop', 'workshop-secret');
  seedStore(context, [['workshop-secret', 'hunter2']]);

  const removed = await run(
    context,
    ['remote', 'remove', 'workshop', '--forget-credential', '--json'],
    {
      UNITERRA_TEST_CREDENTIAL_DELETE_FAILS: '1',
    },
  );

  // The status is the point: a deletion that did not happen must not exit 0.
  assert.equal(removed.status, 1);
  const body = JSON.parse(removed.stdout);
  assert.equal(body.ok, false);
  assert.equal(body.reason, 'credential-delete-failed');
  // The half that did work is still reported as having worked.
  assert.equal(body.forgotMachine, true);
  assert.equal(body.removed, 'workshop');
  // The sentence must not claim the secret is gone.
  // The deletion is not claimed either way: what it says is that the secret is still there.
  assert.match(body.message, /沒有刪掉/u);
  assert.deepEqual(
    secretsIn(context),
    ['workshop-secret'],
    'the refusal must not have deleted the secret',
  );
});

test('a machine whose secret the store says it never held says nothing was deleted', async () => {
  const context = scratch();
  await addMachine(context, 'workshop', 'workshop-secret');
  // The record names a credential the store has no record of: a keychain entry
  // someone already removed by hand.
  seedStore(context, []);

  const removed = await run(context, ['remote', 'remove', 'workshop', '--forget-credential']);

  assert.equal(removed.status, 0, removed.stderr);
  assert.match(removed.stdout, /nothing had to be deleted/u);
  assert.doesNotMatch(removed.stdout, /was deleted too/u);
});

test('a machine that used no stored credential has nothing to forget, and says so', async () => {
  const context = scratch();
  const added = await run(context, [
    'remote',
    'add',
    '--name',
    'plain',
    '--host',
    'w.example',
    '--user',
    'op',
    '--auth',
    'agent',
  ]);
  assert.equal(added.status, 0, added.stderr);

  const removed = await run(context, ['remote', 'remove', 'plain', '--forget-credential']);

  assert.equal(removed.status, 0, removed.stderr);
  assert.match(removed.stdout, /no credential was stored/u);
  assert.doesNotMatch(removed.stdout, /was deleted too/u);
});

test('a password never reaches the command line', async () => {
  // A command line is readable by every process on the machine, so a secret in
  // one is a secret published. `credential-store.js` is the only place that
  // could do it, and its comment says it does not; this reads the source rather
  // than trusting the comment.
  const source = readFileSync(
    fileURLToPath(new URL('../../uniterra-remote/src/credential-store.js', import.meta.url)),
    'utf8',
  );
  for (const args of source.matchAll(/args: \[([^\]]*)\]/gu)) {
    const literal = args[1];
    // The secret itself must never be an argument. On macOS `-w -` means "read
    // it from standard input"; on Linux the value is the `input:` option, never
    // an argument. A `secret` or `input` in the list is the failure.
    assert.doesNotMatch(
      literal,
      /secret|input/u,
      `a secret may be on the command line: ${literal}`,
    );
  }
  // The one macOS write is `-w -`, which means "read the secret from stdin".
  assert.match(source, /'add-generic-password', '-U', '-a', ref, '-s', SERVICE, '-w', '-'/u);
  // The one Linux write names the label and the attributes, never the value.
  assert.match(source, /input: secret/u);
});
