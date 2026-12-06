/**
 * The install-time rule: an update closes the processes the older delivery left
 * running before the profiles move under them.
 *
 * The 1.0.1 launch failure was a 1.0.0 gateway still running after the install:
 * the application attached to it and its page's client-module revision no longer
 * matched the gateway's, so the first script failed with a 404. These cases pin
 * both the rule and the two effects.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { CliError } from '../../packages/uniterra-space/src/index.js';
import { closeOldProcesses, deliveryChanged } from './install.mjs';
import { applicationProcessIds, quitApplication } from './process.mjs';

/** This delivery's version in the cases. */
const VERSION = '1.0.2';

const ROOT = '/work/delivery';

test('a home from another version is an update', () => {
  assert.equal(
    deliveryChanged({
      recorded: { version: '1.0.1', source: ROOT },
      root: ROOT,
      version: VERSION,
      gateway: { kind: 'stopped' },
    }),
    true,
  );
});

test('a home from another tree is an update even at the same version', () => {
  assert.equal(
    deliveryChanged({
      recorded: { version: VERSION, source: '/work/other' },
      root: ROOT,
      version: VERSION,
      gateway: { kind: 'stopped' },
    }),
    true,
  );
});

test('the same delivery is not an update', () => {
  assert.equal(
    deliveryChanged({
      recorded: { version: VERSION, source: ROOT },
      root: ROOT,
      version: VERSION,
      gateway: { kind: 'stopped' },
    }),
    false,
  );
  assert.equal(
    deliveryChanged({ root: ROOT, version: VERSION, gateway: { kind: 'stopped' } }),
    false,
  );
});

test('an application published from another tree is an update', () => {
  assert.equal(
    deliveryChanged({
      recorded: { version: VERSION, source: ROOT },
      root: ROOT,
      version: VERSION,
      appRepository: '/work/other',
      gateway: { kind: 'stopped' },
    }),
    true,
  );
});

test('a running gateway of another delivery is an update even when the record is absent', () => {
  assert.equal(
    deliveryChanged({
      root: ROOT,
      version: VERSION,
      gateway: { kind: 'running', state: { version: '1.0.1' } },
    }),
    true,
  );
});

test('a running gateway of this delivery is not an update', () => {
  assert.equal(
    deliveryChanged({
      recorded: { version: VERSION, source: ROOT },
      root: ROOT,
      version: VERSION,
      gateway: { kind: 'running', state: { version: VERSION } },
    }),
    false,
  );
});

/**
 * A `closeOldProcesses` call with spies.
 * @param options.gateway - the gateway reading.
 * @param options.recordedVersion - the delivery the home names.
 * @param options.applicationRunning - whether the installed application runs.
 * @returns the spy log and the result.
 */
async function closeWith({ gateway, recorded, applicationRunning, appRepository }) {
  const calls = [];
  const lines = [];
  const result = await closeOldProcesses({
    home: '/tmp/home',
    root: ROOT,
    version: VERSION,
    recorded,
    appRepository,
    readGateway: async () => gateway,
    stopGateway: async (options) => {
      calls.push(['stop', options.home]);
    },
    runningApplication: () => applicationRunning,
    installedAppPath: () => '/tmp/uniterra.app',
    quitApplication: async (destination) => {
      calls.push(['quit', destination]);
    },
    stdout: (line) => lines.push(line),
  });
  return { calls, lines, result };
}

test('an update closes the gateway and the application', async () => {
  const { calls, lines, result } = await closeWith({
    gateway: { kind: 'running', state: { version: '1.0.1', origin: 'http://127.0.0.1:1' } },
    recorded: { version: '1.0.1', source: ROOT },
    applicationRunning: true,
  });
  assert.deepEqual(calls, [
    ['stop', '/tmp/home'],
    ['quit', '/tmp/uniterra.app'],
  ]);
  assert.equal(result.closed, true);
  assert.match(lines[0], /stopped the running gateway \(1\.0\.1\) before installing 1\.0\.2/u);
  assert.match(lines[1], /closed the running desktop application before installing 1\.0\.2/u);
});

test('a same-version install closes nothing, even while both run', async () => {
  const { calls, lines, result } = await closeWith({
    gateway: { kind: 'running', state: { version: VERSION } },
    recorded: { version: VERSION, source: ROOT },
    applicationRunning: true,
  });
  assert.deepEqual(calls, []);
  assert.deepEqual(lines, []);
  assert.equal(result.closed, false);
});

test('an update closes a running application when no gateway is running', async () => {
  const { calls, lines } = await closeWith({
    gateway: { kind: 'stopped', stale: false },
    recorded: { version: '1.0.1', source: ROOT },
    applicationRunning: true,
  });
  assert.deepEqual(calls, [['quit', '/tmp/uniterra.app']]);
  assert.equal(lines.length, 1);
});

test('an unverified gateway is refused before anything is relinked', async () => {
  await assert.rejects(
    closeWith({
      gateway: { kind: 'unverified', detail: 'pid 7 could not be asked' },
      recorded: { version: '1.0.1', source: ROOT },
      applicationRunning: false,
    }),
    (error) => error instanceof CliError && error.code === 'gateway-unverified',
  );
});

/**
 * A path longer than a symlink target may be, chosen so `pgrep`, which matches a
 * command line against the regex it is given, can never make it out of that
 * handful of bytes: it carries braces, brackets, parentheses, a dot, a plus and
 * a question mark, and the application lives under it.
 * @returns {string} a `.app` path that is a pattern as well as a path.
 */
function patternShapedBundle() {
  let base = tmpdir();
  while (join(base, 'uniterra.app').length < 200) {
    base = join(base, '(x)[a].+?.{30}', String(base.length).padEnd(40, 'x'));
  }
  return join(base, 'uniterra.app');
}

/**
 * Start a process whose command line carries an installed-application path.
 *
 * The bundle is real: its executable exists and runs from that directory, which
 * is what the application search filters on. It is a copy rather than a symlink
 * to `/bin/sleep` because the path below is a pseudofile name on the systems
 * this runs on, so a symlink to it cannot be opened.
 * @returns the bundle directory and a cleanup.
 */
async function fakeApplication() {
  const destination = patternShapedBundle();
  const executable = join(destination, 'Contents', 'MacOS', 'uniterra');
  mkdirSync(join(destination, 'Contents', 'MacOS'), { recursive: true });
  copyFileSync(process.execPath, executable);
  utimesSync(executable, new Date(), new Date());
  const child = spawn(executable, ['-e', 'setTimeout(() => {}, 30_000)'], {
    stdio: 'ignore',
    detached: true,
  });
  await once(child, 'spawn');
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && applicationProcessIds(destination).length === 0) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(
    applicationProcessIds(destination).length,
    1,
    'the bundled application never started, so the test would prove nothing',
  );
  return {
    destination,
    cleanup: () => {
      for (const pid of applicationProcessIds(destination)) {
        try {
          process.kill(pid, 'SIGKILL');
        } catch {
          /* gone */
        }
      }
      rmSync(dirname(destination), { recursive: true, force: true });
    },
  };
}

test('quitApplication closes the process that runs from the bundle', async () => {
  const { destination, cleanup } = await fakeApplication();
  try {
    assert.equal(applicationProcessIds(destination).length, 1);
    assert.equal(await quitApplication(destination, { graceMs: 2000, killMs: 1000 }), true);
    assert.deepEqual(applicationProcessIds(destination), []);
  } finally {
    cleanup();
  }
});

test('quitApplication terminates an application that ignores SIGTERM', async () => {
  const root = mkdtempSync(join(tmpdir(), 'uniterra-app-'));
  const destination = join(root, 'uniterra.app');
  const executable = join(destination, 'Contents', 'MacOS', 'uniterra');
  mkdirSync(join(destination, 'Contents', 'MacOS'), { recursive: true });
  writeFileSync(executable, '#!/bin/sh\ntrap "" TERM\nsleep 30\n', { mode: 0o755 });
  const child = spawn('sh', ['-c', `"${executable}" &`], { stdio: 'ignore' });
  try {
    await once(child, 'exit');
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline && applicationProcessIds(destination).length === 0) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(applicationProcessIds(destination).length, 1);
    assert.equal(await quitApplication(destination, { graceMs: 300, killMs: 2000 }), true);
    assert.deepEqual(applicationProcessIds(destination), []);
  } finally {
    for (const pid of applicationProcessIds(destination)) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        /* gone */
      }
    }
    rmSync(root, { recursive: true, force: true });
  }
});

test('quitApplication leaves a stopped application alone', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'uniterra-app-'));
  try {
    assert.equal(await quitApplication(directory), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
