/**
 * The `remote` command as a person and as an agent meet it.
 *
 * These run the real entry against a scratch product home, because the promise
 * being tested is about what the command prints and what status it gives, and a
 * unit test of the helpers would not see either.
 *
 * The JSON half is as important as the prose half: an agent that has to parse a
 * sentence to learn that something failed is an agent that will one day misread
 * one.
 */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

/** The entry under test. */
const ENTRY = fileURLToPath(new URL('../../../bin/uniterra', import.meta.url));

/**
 * Run the entry against a home.
 * @param home - the product home.
 * @param args - the arguments after the program name.
 * @returns the status, stdout and stderr.
 */
function run(home, args) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [ENTRY, ...args],
      {
        env: { ...process.env, DSH_HOME: home },
        encoding: 'utf8',
      },
      (error, stdout, stderr) => {
        resolve({ status: error === null ? 0 : (error.code ?? 1), stdout, stderr });
      },
    );
  });
}

/**
 * A scratch product home.
 * @returns the path.
 */
function scratchHome() {
  return join(mkdtempSync(join(tmpdir(), 'uniterra-remote-cli-')), 'home');
}

test('help lists remote, from the same list the lifecycle check reads', async () => {
  const home = scratchHome();
  const { status, stdout } = await run(home, ['help']);
  assert.equal(status, 0);
  assert.match(stdout, /remote\s+manage the other machines/u);
});

test('help remote lists every subcommand and the exit codes', async () => {
  const { status, stdout } = await run(scratchHome(), ['help', 'remote']);
  assert.equal(status, 0);
  for (const subcommand of [
    'list',
    'add',
    'edit',
    'test',
    'use',
    'current',
    'connect',
    'disconnect',
    'remove',
  ]) {
    assert.match(stdout, new RegExp(`\\b${subcommand}\\b`, 'u'), `help omits ${subcommand}`);
  }
  assert.match(stdout, /Exit codes:/u);
});

test('an empty machine list is an ordinary state, not a failure', async () => {
  const { status, stdout } = await run(scratchHome(), ['remote', 'current']);
  assert.equal(status, 0);
  assert.match(stdout, /this computer/u);
});

test('add, list, use and remove keep the list and the current machine in step', async () => {
  const home = scratchHome();
  assert.equal(
    (
      await run(home, [
        'remote',
        'add',
        '--name',
        'workshop',
        '--host',
        'w.example',
        '--user',
        'op',
        '--auth',
        'key',
      ])
    ).status,
    0,
  );
  assert.equal(
    (
      await run(home, [
        'remote',
        'add',
        '--name',
        'attic',
        '--host',
        'a.example',
        '--user',
        'b',
        '--auth',
        'password',
      ])
    ).status,
    0,
  );

  const used = await run(home, ['remote', 'use', 'workshop']);
  assert.equal(used.status, 0);
  assert.equal(
    JSON.parse((await run(home, ['remote', 'current', '--json'])).stdout).current,
    'workshop',
  );

  // Removing the machine in use clears `current` in the same write.
  assert.equal((await run(home, ['remote', 'remove', 'workshop'])).status, 0);
  const after = JSON.parse((await run(home, ['remote', 'current', '--json'])).stdout);
  assert.equal(after.current, null);
  assert.equal(after.local, true);
});

test('every subcommand answers with JSON an agent can parse', async () => {
  const home = scratchHome();
  await run(home, [
    'remote',
    'add',
    '--name',
    'workshop',
    '--host',
    'w.example',
    '--user',
    'op',
    '--auth',
    'key',
  ]);
  for (const args of [['list'], ['current'], ['use', 'workshop'], ['use', '--local']]) {
    const result = await run(home, ['remote', ...args, '--json']);
    assert.equal(result.status, 0, `${args.join(' ')} failed`);
    assert.doesNotThrow(() => JSON.parse(result.stdout), `${args.join(' ')} did not print JSON`);
  }
});

test('a failing subcommand still answers with JSON carrying a reason and a non-zero status', async () => {
  const home = scratchHome();
  await run(home, [
    'remote',
    'add',
    '--name',
    'workshop',
    '--host',
    'w.example',
    '--user',
    'op',
    '--auth',
    'key',
  ]);
  const result = await run(home, ['remote', 'use', 'nope', '--json']);
  assert.equal(result.status, 1);
  const body = JSON.parse(result.stdout);
  assert.equal(body.ok, false);
  assert.equal(body.reason, 'not-found');
  // The sentence is the shared one, not a second spelling of it.
  assert.match(body.message, /清單裡沒有叫 nope 的機器/u);
  assert.equal(result.stderr, '');
});

test('a machine that cannot be reached is reported as a named failure, not a crash', async () => {
  // The name resolves nowhere, so the connect attempt fails at the socket. What
  // matters here is that the failure comes back as a reason an agent can branch
  // on, in JSON, with a non-zero status.
  const home = scratchHome();
  await run(home, [
    'remote',
    'add',
    '--name',
    'workshop',
    '--host',
    'w.invalid',
    '--user',
    'op',
    '--auth',
    'key',
  ]);
  const result = await run(home, ['remote', 'test', 'workshop', '--json']);
  assert.equal(result.status, 1);
  const body = JSON.parse(result.stdout);
  assert.equal(body.ok, false);
  assert.equal(body.reason, 'host-unreachable');
  assert.match(body.message, /連不到/u);
});

test('when the remote bundle is genuinely absent, loading it is an ordinary state', async () => {
  // The record and the command surface are the core's; only reaching a machine
  // needs the bundle. A profile installed without the remote member must get
  // "not installed", not a crash with a stack trace.
  // The specifier is relative to the module that imports, so it is written the
  // way the door writes its own: from `bin/lib/remote/`.
  const { loadModuleFrom } = await import('../../../bin/lib/remote/transport.mjs');
  assert.equal(
    await loadModuleFrom('../../../packages/uniterra-remote/src/does-not-exist.js'),
    undefined,
  );
  assert.notEqual(
    await loadModuleFrom('../../../packages/uniterra-remote/src/commands.js'),
    undefined,
  );
});
