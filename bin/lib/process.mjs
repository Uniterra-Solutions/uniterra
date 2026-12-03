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
  return new Promise(resolve => setTimeout(resolve, milliseconds));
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
 * The command line a pid carries, when the platform exposes it.
 * @param {number} pid - the process id.
 * @returns {string | undefined} the command line joined with spaces, or undefined when unreadable.
 */
export function commandOf(pid) {
  if (!isAlive(pid)) return undefined;
  if (process.platform === 'linux') {
    try {
      const raw = readFileSync(`/proc/${String(pid)}/cmdline`, 'utf8');
      const parts = raw.split('\0').filter(part => part !== '');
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
    try { accessSync(command, constants.X_OK); return command; } catch { return undefined; }
  }
  const extensions = process.platform === 'win32'
    ? (process.env.PATHEXT ?? '.EXE;.CMD;.BAT;.COM').split(';')
    : [''];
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
