/**
 * The gateway lifecycle as the CLI performs it: prepare the home, refuse a
 * second gateway, start one behind a log, wait for its published record, stop it
 * by signal, and read what is actually running.
 *
 * The gateway itself owns the record; this module starts the process that writes
 * it and removes a stale record only after the process it named is gone. It
 * never invents a record for a gateway that did not reach ready.
 */

import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { readState, removeStateOf } from '../../packages/uniterra-gateway/src/state.js';
import { CliError } from './errors.mjs';
import { childEnvironment, launcherOf, logPathOf, statePathOf } from './paths.mjs';
import {
  commandOf,
  isAlive,
  readTail,
  runInherit,
  sleep,
  spawnDetached,
  waitFor,
} from './process.mjs';

/** The directory the gateway owns inside the home. */
function gatewayDirOf(home) {
  return `${home}/gateway`;
}

/**
 * Whether a command line is the gateway profile's launcher rather than an
 * unrelated process that inherited a reused pid.
 * @param {string | undefined} command - the command line.
 * @returns {boolean} true only for the gateway profile.
 */
export function isGatewayCommand(command) {
  if (command === undefined) return false;
  return /(?:^|\s)--profile(?:=|\s+)gateway(?:\s|$)/u.test(command);
}

/**
 * Ask the gateway itself whether the record still describes it. The health
 * route reveals only what the owner-only record already holds, so it can be
 * unauthenticated; a reused pid cannot answer it.
 * @param {object} state - the record.
 * @returns {Promise<boolean | undefined>} true when the gateway answered for
 *   this record, false when another process owns the port, undefined when the
 *   answer could not be read at all.
 */
async function probeGateway(state) {
  let response;
  try {
    response = await fetch(`${state.origin}/uniterra/gateway/health`, {
      signal: AbortSignal.timeout(1_500),
      headers: { accept: 'application/json' },
    });
  } catch {
    return undefined;
  }
  // A gateway from before the health route answers 404: the command line is
  // then the only evidence, not a verdict that the process is foreign.
  if (response.status === 404) return undefined;
  if (!response.ok) return false;
  try {
    const body = await response.json();
    return body.pid === state.pid && body.startedAt === state.startedAt;
  } catch {
    return false;
  }
}

/**
 * Take the one start lock for a home, so two `start` commands cannot both
 * decide the home is idle. A lock whose process is gone is stale and replaced.
 * @param {string} home - the product home.
 * @returns {() => void} the release.
 */
function acquireStartLock(home) {
  const directory = gatewayDirOf(home);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, 'start.lock');
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fd = openSync(path, 'wx', 0o600);
      writeFileSync(fd, String(process.pid));
      closeSync(fd);
      return () => rmSync(path, { force: true });
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      const holder = Number(readFileSync(path, 'utf8').trim());
      if (Number.isSafeInteger(holder) && isAlive(holder)) {
        throw new CliError(
          'start-in-progress',
          'another uniterra command is already starting the background service',
        );
      }
      rmSync(path, { force: true });
    }
  }
  throw new CliError(
    'start-in-progress',
    'another uniterra command is already starting the background service',
  );
}

/**
 * Read what the home says about its gateway, and whether that is still true.
 * @param {string} home - the product home.
 * @returns {Promise<{kind: 'running', state: object} | {kind: 'stopped', stale: boolean, detail?: string} | {kind: 'unreadable', detail: string} | {kind: 'unverified', detail: string}>} the reading.
 */
export async function readGateway(home) {
  const read = readState(statePathOf(home));
  if (read.kind === 'absent') return { kind: 'stopped', stale: false };
  if (read.kind === 'unreadable') return { kind: 'unreadable', detail: read.detail };
  const state = read.state;
  if (state.home !== home)
    return {
      kind: 'stopped',
      stale: true,
      detail: 'the background service belongs to a different installation',
    };
  if (!isAlive(state.pid))
    return { kind: 'stopped', stale: true, detail: 'the background service is no longer running' };
  const answered = await probeGateway(state);
  if (answered === true) return { kind: 'running', state };
  if (answered === false) {
    return { kind: 'stopped', stale: true, detail: 'the background service stopped answering' };
  }
  if (isGatewayCommand(commandOf(state.pid))) return { kind: 'running', state };
  return {
    kind: 'unverified',
    detail: 'uniterra cannot read the state of its background service.',
  };
}

/**
 * Run the installer that makes the home usable. Every command that needs a
 * profile runs it first; `help`, `status` and `logs` never do.
 * @param {string} root - the installation root.
 * @param {string} home - the product home.
 * @returns {number} the installer's status.
 */
export function prepareHome(root, home) {
  // The installer delegates a profile's dependency install to the launcher, so
  // it must be the very launcher this run will boot. Naming it explicitly keeps
  // the installer and the start on one installation even when PATH also carries
  // an independent `dsh` — the installer never gets to prefer a different one
  // than the process that will run the profiles (`launcherOf` in paths.mjs).
  const launcher = launcherOf(root, home);
  const explicit = { UNITERRA_DSH: launcher.args.length > 0 ? launcher.args[0] : launcher.command };
  const result = runInherit(process.execPath, [`${root}/scripts/install-uniterra.mjs`], {
    cwd: root,
    env: childEnvironment(home, explicit),
  });
  if (result.error !== undefined) {
    throw new CliError('installer-failed', 'uniterra could not prepare its own folder.');
  }
  return result.status ?? 1;
}

/**
 * Start one gateway and wait for its record.
 * @param {object} options - the launch facts.
 * @param {string} options.root - the installation root.
 * @param {string} options.home - the product home.
 * @param {string} options.version - the product version recorded in the state.
 * @param {string} [options.host] - the bind address; loopback by default.
 * @param {number} [options.port] - the port; zero lets the OS choose.
 * @param {boolean} [options.foreground] - run in this terminal instead of detaching.
 * @param {'cli' | 'desktop' | 'unknown'} [options.startedBy] - what asked for this start, for `status` to report.
 * @param {number} [options.timeoutMs] - how long a detached start waits for readiness.
 * @returns {Promise<{kind: 'running', state: object} | {kind: 'exited', status: number}>} the outcome.
 */
export async function startGateway(options) {
  const {
    root,
    home,
    version,
    host = '127.0.0.1',
    port = 0,
    foreground = false,
    timeoutMs = 300_000,
  } = options;
  const current = await readGateway(home);
  if (current.kind === 'running') {
    throw new CliError('already-running', 'uniterra is already running a background service.', {
      hint: 'run `uniterra status` to inspect it, or `uniterra restart` to replace it',
    });
  }
  if (current.kind === 'unverified') {
    throw new CliError('gateway-unverified', current.detail);
  }
  if (current.kind === 'unreadable') {
    throw new CliError('state-unreadable', current.detail, {
      hint: 'run `uniterra stop`, then start again',
    });
  }
  const directory = gatewayDirOf(home);
  const release = acquireStartLock(home);
  try {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const log = logPathOf(home);
    const target = statePathOf(home);
    // The bundle reads this one launch fact and removes it; the record itself is
    // the gateway's to write, never the CLI's.
    // `startedBy` is what lets `status` answer "who opened this one": the gateway
    // is the only process that knows it was started at all, so the fact travels
    // with the one launch file it already reads (D11, REQ-F-F9-1).
    writeFileSync(
      join(directory, 'launch.json'),
      JSON.stringify({
        schemaVersion: 1,
        version,
        startedBy: options.startedBy ?? 'unknown',
      }) + '\n',
      { mode: 0o600 },
    );
    const env = childEnvironment(home);
    const launcher = launcherOf(root, home);
    const args = [
      ...launcher.args,
      '--profile',
      'gateway',
      '--no-open',
      '--host',
      host,
      '--port',
      String(port),
    ];
    if (foreground) {
      const result = runInherit(launcher.command, args, { cwd: root, env });
      return { kind: 'exited', status: result.status ?? 1 };
    }
    const fd = openSync(log, 'a', 0o600);
    let child;
    try {
      child = spawnDetached(launcher.command, args, { cwd: root, env, fd });
    } finally {
      closeSync(fd);
    }
    const ready = await waitFor(
      () => {
        const read = readState(target);
        return read.kind === 'ok' && read.state.pid === child.pid && isAlive(child.pid);
      },
      timeoutMs,
      150,
    );
    if (ready) {
      const read = readState(target);
      if (read.kind === 'ok') return { kind: 'running', state: read.state };
    }
    const exited = !isAlive(child.pid);
    if (!exited) {
      try {
        process.kill(child.pid, 'SIGTERM');
      } catch {
        /* already gone */
      }
      await sleep(1_000);
      if (isAlive(child.pid)) {
        try {
          process.kill(child.pid, 'SIGKILL');
        } catch {
          /* already gone */
        }
      }
    }
    removeStateOf(target, child.pid);
    const tail = readTail(log, 20);
    const detail =
      tail.kind === 'ok' && tail.lines.length > 0
        ? tail.lines.join('\n')
        : tail.kind === 'unreadable'
          ? tail.detail
          : undefined;
    throw new CliError(
      exited ? 'gateway-exited' : 'gateway-not-ready',
      exited
        ? 'the gateway exited before it published an address'
        : `the gateway did not publish an address within ${String(Math.round(timeoutMs / 1000))}s`,
      detail === undefined ? {} : { detail },
    );
  } finally {
    release();
  }
}

/**
 * Stop the gateway this home records, escalating only when grace runs out.
 * @param {object} options - the stop facts.
 * @param {string} options.home - the product home.
 * @param {number} [options.graceMs] - the graceful deadline.
 * @param {number} [options.killMs] - the deadline after SIGKILL.
 * @returns {Promise<{kind: 'stopped'} | {kind: 'forced'} | {kind: 'absent'} | {kind: 'stale', detail: string}>} the outcome.
 */
export async function stopGateway(options) {
  const { home, graceMs = 12_000, killMs = 5_000 } = options;
  const current = await readGateway(home);
  if (current.kind === 'unverified') {
    throw new CliError('gateway-unverified', current.detail);
  }
  if (current.kind === 'stopped') {
    const path = statePathOf(home);
    const record = readState(path);
    if (record.kind === 'ok') removeStateOf(path, record.state.pid);
    return current.stale ? { kind: 'stale', detail: current.detail } : { kind: 'absent' };
  }
  if (current.kind === 'unreadable') {
    // The gateway writes atomically, so an unreadable record cannot belong to a
    // running gateway; no pid in it can be trusted anyway. Clear it and say so.
    rmSync(statePathOf(home), { force: true });
    return { kind: 'stale', detail: current.detail };
  }
  const { pid } = current.state;
  try {
    process.kill(pid, 'SIGTERM');
  } catch (error) {
    if (error?.code !== 'ESRCH') {
      throw new CliError(
        'stop-refused',
        `cannot signal the gateway (pid ${String(pid)}): ${error?.message ?? String(error)}`,
      );
    }
  }
  if (await waitFor(() => !isAlive(pid), graceMs, 100)) {
    removeStateOf(statePathOf(home), pid);
    return { kind: 'stopped' };
  }
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    /* already gone */
  }
  await waitFor(() => !isAlive(pid), killMs, 100);
  removeStateOf(statePathOf(home), pid);
  return { kind: 'forced' };
}

/**
 * Restart: stop what is recorded, then start one fresh gateway.
 * @param {object} options - the same launch facts `startGateway` takes.
 * @returns {Promise<object>} the start outcome.
 */
export async function restartGateway(options) {
  await stopGateway({ home: options.home });
  return startGateway(options);
}

/**
 * A status line a script can read, without writing anything.
 * @param {string} home - the product home.
 * @returns {object} the status.
 */
export async function gatewayStatus(home) {
  const read = await readGateway(home);
  if (read.kind === 'running') {
    return {
      state: 'running',
      pid: read.state.pid,
      origin: read.state.origin,
      url: read.state.url,
      startedAt: read.state.startedAt,
      version: read.state.version,
      home: read.state.home,
    };
  }
  if (read.kind === 'unreadable') return { state: 'unreadable', detail: read.detail };
  if (read.kind === 'unverified') return { state: 'unverified', detail: read.detail };
  return { state: 'stopped', ...(read.stale ? { stale: true, detail: read.detail } : {}) };
}

/**
 * Whether the home has a log at all, for the log command's two arms.
 * @param {string} home - the product home.
 * @returns {boolean} whether the file exists.
 */
export function hasLog(home) {
  return existsSync(logPathOf(home));
}
