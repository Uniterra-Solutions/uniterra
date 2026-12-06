/**
 * Process and file facts the lifecycle commands share: whether a pid is alive,
 * what command it carries, how a child is run at the terminal, how a wait
 * ends, and how the tail of a log is read.
 *
 * Nothing here decides a lifecycle rule; it reports what the operating system
 * says and lets the command name the refusal.
 */

import { spawn, spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync } from 'node:fs';
import { delimiter, isAbsolute, join } from 'node:path';

/**
 * Wait one turn.
 * @param {number} milliseconds - the delay.
 * @returns {Promise<void>} completion.
 */
export function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/**
 * Whether a pid names a live process.
 * @param {number} pid - the process id.
 * @returns {boolean} true when the process exists (including a process this user may not signal).
 */
export function isAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

/**
 * The pids that run from one installed application bundle.
 *
 * The search is by executable path, so a development launch from a checkout is
 * not this application.
 * @param {string} destination - the installed `.app` path.
 * @returns {number[]} the live pids, empty when the application is not running.
 */
export function applicationProcessIds(destination) {
  const prefix = join(destination, 'Contents', 'MacOS');
  // `pgrep -f` takes a regular expression, and a bundle path is not one: an
  // idiomatic `.app` is already a wildcard, and a report directory holding
  // brackets matches nothing. Both the listing and the comparison below use the
  // path literally.
  const literal = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const finder = spawnSync('pgrep', ['-f', literal], { encoding: 'utf8' });
  const listed = (finder.stdout ?? '')
    .split('\n')
    .map((line) => Number(line.trim()))
    .filter((pid) => Number.isSafeInteger(pid) && pid > 0);
  // `pgrep` matches its own pattern against every command line, and a process
  // whose argv is this search carries the installation path too. Its own pid is
  // whichever caller is running the search; every other pid whose command line
  // runs from the application's executable directory is the application.
  return listed.filter((pid) => {
    if (pid === process.pid) return false;
    const command = commandOf(pid);
    return command !== undefined && command.includes(prefix);
  });
}

/**
 * Close one installed application, gracefully first.
 *
 * An update relinks the profiles under the application, so an application of
 * the older delivery must not stay open across it. SIGTERM lets Electron quit;
 * a process that outlives the grace period is terminated.
 * @param {string} destination - the installed `.app` path.
 * @param {{graceMs?: number, killMs?: number}} [options] - the deadlines.
 * @returns {Promise<boolean>} whether any process was closed.
 */
export async function quitApplication(destination, { graceMs = 5000, killMs = 3000 } = {}) {
  const pids = applicationProcessIds(destination);
  if (pids.length === 0) return false;
  for (const pid of pids) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      /* already gone */
    }
  }
  const deadline = Date.now() + graceMs;
  while (Date.now() < deadline && applicationProcessIds(destination).length > 0) await sleep(100);
  const survivors = applicationProcessIds(destination);
  for (const pid of survivors) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      /* already gone */
    }
  }
  const killDeadline = Date.now() + killMs;
  while (Date.now() < killDeadline && applicationProcessIds(destination).length > 0)
    await sleep(100);
  return true;
}

/**
 * The command line a pid carries, when the platform exposes it.
 * @param {number} pid - the process id.
 * @returns {string | undefined} the command line joined with spaces, or undefined when unreadable.
 */
export function commandOf(pid) {
  if (!isAlive(pid)) return undefined;
  if (process.platform === 'linux') {
    try {
      const raw = readFileSync(`/proc/${String(pid)}/cmdline`, 'utf8');
      const parts = raw.split('\0').filter((part) => part !== '');
      return parts.length === 0 ? undefined : parts.join(' ');
    } catch {
      return undefined;
    }
  }
  try {
    const result = spawnSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' });
    if (result.status !== 0) return undefined;
    const text = (result.stdout ?? '').trim();
    return text === '' ? undefined : text;
  } catch {
    return undefined;
  }
}

/**
 * Wait until a predicate holds or the deadline passes.
 * @param {() => boolean} predicate - the condition.
 * @param {number} timeoutMs - the budget.
 * @param {number} intervalMs - the poll interval.
 * @returns {Promise<boolean>} whether the predicate held.
 */
export async function waitFor(predicate, timeoutMs, intervalMs = 100) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (predicate()) return true;
    if (Date.now() >= deadline) return false;
    await sleep(intervalMs);
  }
}

/**
 * Run one command at this terminal and wait for it.
 * @param {string} command - the executable.
 * @param {string[]} args - its arguments.
 * @param {{cwd?: string, env?: NodeJS.ProcessEnv}} [options] - working directory and environment.
 * @returns {{status: number | null, signal: string | null, error?: Error}} the ending.
 */
export function runInherit(command, args, options = {}) {
  return spawnSync(command, args, {
    cwd: options.cwd,
    env: options.env,
    stdio: 'inherit',
  });
}

/**
 * Start one detached child that writes to an already-open log descriptor.
 * @param {string} command - the executable.
 * @param {string[]} args - its arguments.
 * @param {{cwd: string, env: NodeJS.ProcessEnv, fd: number}} options - the launch facts.
 * @returns {import('node:child_process').ChildProcess} the child, already unref'd.
 */
export function spawnDetached(command, args, options) {
  const child = spawn(command, args, {
    cwd: options.cwd,
    env: options.env,
    detached: true,
    stdio: ['ignore', options.fd, options.fd],
  });
  child.unref();
  return child;
}

/**
 * Find one executable on PATH.
 * @param {string} command - the name to find.
 * @param {string | undefined} path - the PATH to search.
 * @returns {string | undefined} the absolute executable, or undefined.
 */
export function which(command, path = process.env.PATH ?? '') {
  if (isAbsolute(command)) {
    try {
      accessSync(command, constants.X_OK);
      return command;
    } catch {
      return undefined;
    }
  }
  const extensions =
    process.platform === 'win32' ? (process.env.PATHEXT ?? '.EXE;.CMD;.BAT;.COM').split(';') : [''];
  for (const directory of path.split(delimiter)) {
    if (directory === '') continue;
    for (const extension of extensions) {
      const candidate = join(directory, command + extension);
      try {
        accessSync(candidate, constants.X_OK);
        return candidate;
      } catch {
        // keep looking
      }
    }
  }
  return undefined;
}

/**
 * The last lines of a file, when it exists.
 * @param {string} path - the file.
 * @param {number} count - how many lines to keep.
 * @returns {{kind: 'ok', lines: string[]} | {kind: 'absent'} | {kind: 'unreadable', detail: string}} the reading.
 */
export function readTail(path, count) {
  if (!existsSync(path)) return { kind: 'absent' };
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    return { kind: 'unreadable', detail: error?.message ?? String(error) };
  }
  const lines = text.split(/\r?\n/u);
  if (lines.length > 0 && lines.at(-1) === '') lines.pop();
  return { kind: 'ok', lines: lines.slice(-count) };
}
