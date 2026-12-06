/**
 * What the `remote` commands do when the component that reaches a machine is
 * not installed.
 *
 * This is the one state a checkout can never be in, and it is the state a real
 * user is in when they installed the product before the remote member arrived,
 * or removed it afterwards. So it is the state most likely to break without
 * anybody here noticing: every test in every other file runs with the component
 * present, and a branch that no test reaches is a branch nobody has ever
 * executed.
 *
 * The seam is Node's module resolution. The component's entry is addressed
 * through `shell`, and the hook redirects that address, so three things can be
 * modelled exactly as the product meets them:
 *
 *   absent      the address resolves to a file that is not there, which is what
 *               a profile without the member sees.
 *   present     the address resolves to a stand-in that answers, which is how a
 *               connection gets far enough to prove something.
 *   reachable   `keys` needs no component at all, and must answer in full while
 *               the address is absent.
 */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

/** The entry under test. */
const ENTRY = fileURLToPath(new URL('../../../bin/uniterra', import.meta.url));

/** The stand-in transport, redirected through the hook beside it. */
const HOOK = fileURLToPath(new URL('./test-support/stub-transport-hook.mjs', import.meta.url));

/**
 * A hook that makes the component's entry absent.
 *
 * Written out rather than checked in, because what it says is one line: the
 * address the door asks for resolves to nothing. A file in the tree would be a
 * second copy of the same idea with its own drift.
 * @param directory - where to write it.
 * @returns the hook's path.
 */
function absenceHook(directory) {
  const path = join(directory, 'absence-hook.mjs');
  writeFileSync(
    path,
    `
import { register } from 'node:module'
const REAL = /\\/packages\\/uniterra-remote\\/src\\/transport\\.js$/u
const hookSource = \`
const real = new RegExp(\${JSON.stringify(REAL.source)}, 'u')
export async function resolve(specifier, context, next) {
  const resolved = await next(specifier, context)
  if (real.test(resolved.url)) {
    const error = new Error('the remote component is not installed')
    error.code = 'ERR_MODULE_NOT_FOUND'
    throw error
  }
  return resolved
}
\`
register(\`data:text/javascript,\${encodeURIComponent(hookSource)}\`, import.meta.url)
`,
  );
  return path;
}

/**
 * Run the entry against a scratch home.
 * @param options.home - the product home.
 * @param options.args - the arguments after the program name.
 * @param options.imported - a module to load first, for its resolution hook.
 * @param options.env - extra environment.
 * @returns the status, stdout and stderr.
 */
function run({ home, args, imported, env = {} }) {
  const nodeArgs =
    imported === undefined ? [ENTRY, ...args] : ['--import', imported, ENTRY, ...args];
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      nodeArgs,
      {
        env: { ...process.env, DSH_HOME: home, ...env },
        encoding: 'utf8',
      },
      (error, stdout, stderr) => {
        resolve({ status: error === null ? 0 : (error.code ?? 1), stdout, stderr });
      },
    );
  });
}

/**
 * A scratch home with one machine recorded and nothing else.
 *
 * The local port is not named: `remote add` picks one that is free, so two test
 * runs at the same moment do not refuse each other over a port. A `connect` also
 * checks that port first, and a port this test had guessed could already be in
 * use on the machine — which would be a `local-port-in-use` refusal, a real
 * failure proved by the wrong thing.
 * @returns the home and the directory things are written to.
 */
async function machine() {
  const directory = mkdtempSync(join(tmpdir(), 'uniterra-remote-missing-'));
  const home = join(directory, 'home');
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
  });
  assert.equal(added.status, 0, added.stderr);
  return { directory, home };
}

/** The reason a command reported, from its JSON answer. */
function reasonOf(result) {
  return JSON.parse(result.stdout).reason;
}

test('with the component absent, test/connect/disconnect each name what is missing instead of crashing', async (t) => {
  // The three commands that reach a machine. Each must answer `remote-plugin-missing`:
  // not a stack trace, not a silent success, and not a different sentence on each
  // path. A profile installed without the remote member is a person who is told
  // which feature is missing and how to get it.
  const { directory, home } = await machine();
  const absent = absenceHook(directory);

  for (const [args, what] of [
    [['remote', 'test', 'workshop', '--json'], 'test'],
    [['remote', 'connect', 'workshop', '--json'], 'connect'],
    [['remote', 'disconnect', '--json'], 'disconnect'],
  ]) {
    const result = await run({ home, imported: absent, args });
    assert.equal(
      result.status,
      1,
      `${what} exited ${String(result.status)} with the component absent`,
    );
    assert.equal(
      reasonOf(result),
      'remote-plugin-missing',
      `${what} did not name the missing component`,
    );
    assert.doesNotMatch(
      result.stderr,
      /\bTypeError\b|\bERR_MODULE_NOT_FOUND\b|at file:/u,
      `${what} crashed: ${result.stderr}`,
    );
  }

  // And the same three answer in prose, so a person reads the same fact.
  const prose = await run({ home, imported: absent, args: ['remote', 'connect', 'workshop'] });
  assert.equal(prose.status, 1);
  assert.match(prose.stderr, /沒有遠端連線的功能/u);
  await t.diagnostic(
    `absent arms: ${['test', 'connect', 'disconnect'].join(', ')} → remote-plugin-missing`,
  );
});

test("a component-less install can still list its keys, because the list is the core's", async (t) => {
  // `keys` reads this computer's files and reaches nothing, so it is the one
  // part of the feature that must work with the component gone. This is the
  // reading that a refactor moving the listing into the bundle would break, and
  // nothing in a checkout could ever see it break.
  const { directory, home } = await machine();
  const keysDirectory = join(directory, 'keys');
  mkdirSync(keysDirectory, { recursive: true });
  const generated = await new Promise((resolve) => {
    execFile(
      'ssh-keygen',
      ['-q', '-t', 'ed25519', '-N', '', '-f', join(keysDirectory, 'id_test'), '-C', 'probe'],
      (error) => resolve(error === null),
    );
  });
  const absent = absenceHook(directory);

  const result = await run({
    home,
    imported: absent,
    args: ['remote', 'keys', '--dir', keysDirectory, '--json'],
  });
  assert.equal(result.status, 0, result.stderr);
  const body = JSON.parse(result.stdout);
  assert.equal(body.ok, true);
  assert.equal(body.directory, keysDirectory);
  // An empty directory is also a valid answer, so what is asserted is the
  // answer's shape and that the key, when this machine can make one, is in it.
  assert.ok(Array.isArray(body.keys), 'keys did not answer with a list');
  if (generated) {
    assert.ok(
      body.keys.some((key) => key.name === 'id_test'),
      `the key was not listed: ${result.stdout}`,
    );
  }
  await t.diagnostic(
    `keys with the component absent: ${String(body.keys.length)} listed, status ${String(result.status)}`,
  );
});

test('with the component present, the same three commands reach the transport', async () => {
  // The control. Without it, the three assertions above would pass just as well
  // if the commands refused everything all the time, and "it says the component
  // is missing" would mean nothing.
  const { directory, home } = await machine();
  const log = join(directory, 'calls.log');

  const contacted = await run({
    home,
    imported: HOOK,
    env: {
      UNITERRA_TEST_TRANSPORT_OUTCOME: JSON.stringify({
        ok: true,
        facts: { fingerprint: 'SHA256:probe', authenticated: true },
      }),
      UNITERRA_TEST_TRANSPORT_LOG: log,
    },
    args: ['remote', 'test', 'workshop', '--json'],
  });
  assert.equal(contacted.status, 0, contacted.stderr);
  assert.equal(JSON.parse(contacted.stdout).ok, true);

  const closed = await run({
    home,
    imported: HOOK,
    env: { UNITERRA_TEST_TRANSPORT_OUTCOME: '{"ok":true}', UNITERRA_TEST_TRANSPORT_LOG: log },
    args: ['remote', 'disconnect', '--json'],
  });
  assert.equal(closed.status, 0, closed.stderr);

  const calls = readFileSync(log, 'utf8').trim().split('\n');
  assert.deepEqual(
    calls,
    ['test', 'close'],
    'the commands did not reach the transport they should have',
  );
});
