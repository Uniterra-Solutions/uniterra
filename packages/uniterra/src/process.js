/**
 * Running one child process on this terminal.
 *
 * The desktop verb hands the terminal to the build and to the desktop
 * application: both write where the user can see them while they run, and both
 * report how they ended through the exit status. Nothing is captured, filtered,
 * or replayed, so a long build's progress arrives as it happens.
 */

import { spawnSync } from 'node:child_process';

/**
 * How a child process ended.
 * @typedef {{
 *   status: number | null,
 *   signal: string | null,
 *   error: Error | undefined,
 * }} ProcessOutcome
 */

/**
 * Run a command with this terminal as its standard streams, and wait for it.
 * @param command - the executable.
 * @param args - its arguments.
 * @param options.cwd - its working directory.
 * @param options.env - its whole environment; the parent's is not added.
 * @returns how it ended; `status` is null when a signal ended it, and `error` is
 *   set only when it could not be started at all.
 */
export function runOnTerminal(command, args, { cwd, env }) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  return { status: result.status, signal: result.signal, error: result.error };
}
