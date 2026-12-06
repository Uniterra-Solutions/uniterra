/**
 * Who is running, answered by the processes that are running.
 *
 * "How many of these are on this machine, and who started them" cannot be
 * answered by counting starts: a count of starts says how often something was
 * asked for, not what is alive now. So each backend leaves its own trace while it
 * is alive, and `status` reads the traces and asks the operating system whether
 * each process behind one still exists (D11).
 *
 * Two facts are kept separate on purpose:
 *
 *   the trace    what a backend said about itself when it came up — its pid,
 *                when it started, and what asked for it;
 *   the reading  whether that pid is still there now, which only the OS knows.
 *
 * A pid that is gone is not reported as a service, and a process whose trace
 * cannot be inspected is reported as exactly that rather than silently dropped
 * (I5, REQ-F-F9-2): a clean zero is a lie when something is running, and the
 * agent acting on that lie makes every later decision wrongly.
 *
 * `status` never signals anything it reads (REQ-F-F9-3).
 *
 * The module is split by direction, and the split is the bundle boundary:
 *
 *   writing  who leaves a trace — the backend, which is `uniterra-gateway`, so
 *            `recordSession`/`forgetSession` are re-exported from
 *            `packages/uniterra-gateway/src/session-trace.js`. The bundle may
 *            not import into `bin/`, so the writer is the one side that must
 *            live beside the bundle;
 *   reading  who reads a trace — the CLI, on the machine that runs it, so
 *            `readSessions`/`servicesOf` stay here. A bundle has no business
 *            reading them, and would then require this file at import time.
 *
 * The file's path and shape are the writer's, and stay one spelling: see
 * `tracePathOf` in the module this file re-exports.
 */

import { readFileSync } from 'node:fs';
import {
  forgetSession,
  recordSession,
  tracePathOf,
} from '../../packages/uniterra-gateway/src/session-trace.js';

/**
 * The sessions file's path, spelled once, in the module that writes it.
 * @param {string} home - the product home.
 * @returns {string} the absolute path.
 */
export const sessionsPathOf = tracePathOf;

export { forgetSession, recordSession };

/**
 * Whether a pid names a live process, without signalling it.
 * @param {number} pid - the process id.
 * @returns {boolean} true when it exists.
 */
function isAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

/**
 * Read the traces a backend left behind.
 * @param {string} home - the product home.
 * @returns {{at: string, pid: number, startedBy: string, origin?: string, version?: string}[]} the traces.
 */
export function readSessions(home) {
  let text;
  try {
    text = readFileSync(sessionsPathOf(home), 'utf8');
  } catch {
    return [];
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed?.sessions)) return [];
  return parsed.sessions.filter(
    (session) =>
      typeof session?.at === 'string' &&
      Number.isSafeInteger(session?.pid) &&
      session.pid > 0 &&
      typeof session?.startedBy === 'string',
  );
}

/**
 * What `status` reports: one entry per service the product can see, and an
 * explicit count of the ones it cannot inspect (I5, REQ-F-F9-2).
 * @param {object} options - the reading's facts.
 * @param {string} options.home - the product home.
 * @param {{pid?: number, origin?: string, startedAt?: string, version?: string} | undefined} [options.recorded] - the backend record, when there is one.
 * @param {(pid: number) => boolean} [options.alive] - whether a pid is alive.
 * @return {{services: object[], unseen: object[], count: number}} the reading.
 */
export function servicesOf({ home, recorded, alive = isAlive }) {
  const services = [];
  const unseen = [];
  const seen = new Set();
  for (const session of readSessions(home)) {
    if (seen.has(session.pid)) continue;
    if (!alive(session.pid)) continue;
    seen.add(session.pid);
    services.push({
      pid: session.pid,
      startedAt: session.at,
      startedBy: session.startedBy,
      ...(session.origin === undefined ? {} : { origin: session.origin }),
      ...(session.version === undefined ? {} : { version: session.version }),
    });
  }
  // The record names a backend. When that backend left no trace, the product
  // knows it exists and cannot place it: saying so beats reporting one fewer.
  if (recorded !== undefined && Number.isSafeInteger(recorded.pid) && !seen.has(recorded.pid)) {
    unseen.push({
      pid: recorded.pid,
      reason: 'the background service is running but left no note of when it started that this product can read',
    });
  }
  return { services, unseen, count: services.length };
}
