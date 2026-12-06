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
 */

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The sessions file's name inside the product home. */
const SESSIONS = 'sessions.json';

/**
 * The sessions file's path.
 * @param {string} home - the product home.
 * @returns {string} the absolute path.
 */
export function sessionsPathOf(home) {
  return join(home, 'occupancy', SESSIONS);
}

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
 * Write the traces atomically, keeping only the ones whose process is alive.
 *
 * Pruning on write keeps the file from growing for the life of the installation
 * without ever needing a scheduler: the only writer runs when a backend comes up.
 * @param {string} home - the product home.
 * @param {{at: string, pid: number, startedBy: string, origin?: string, version?: string}[]} sessions - the traces to keep.
 */
export function writeSessions(home, sessions) {
  const directory = join(home, 'occupancy');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = sessionsPathOf(home);
  const temporary = `${path}.${String(process.pid)}.tmp`;
  const body = { schemaVersion: 1, sessions: sessions.filter((session) => isAlive(session.pid)) };
  try {
    writeFileSync(temporary, `${JSON.stringify(body, null, 2)}\n`, { mode: 0o600 });
    renameSync(temporary, path);
  } catch (error) {
    try {
      rmSync(temporary, { force: true });
    } catch {
      /* the failure below is the one to report */
    }
    throw error;
  }
}

/**
 * Record that this process is now serving a home.
 *
 * Called by the backend itself, on the activation that made it ready — the same
 * moment it publishes its state record — so the trace and the record cannot
 * disagree about whether a service exists.
 * @param {string} home - the product home.
 * @param {{pid?: number, startedBy: string, origin?: string, version?: string, at?: Date}} facts - what this process is.
 */
export function recordSession(home, facts) {
  const pid = facts.pid ?? process.pid;
  const at = (facts.at ?? new Date()).toISOString();
  const kept = readSessions(home).filter((session) => session.pid !== pid);
  kept.push({
    at,
    pid,
    startedBy: facts.startedBy,
    ...(facts.origin === undefined ? {} : { origin: facts.origin }),
    ...(facts.version === undefined ? {} : { version: facts.version }),
  });
  writeSessions(home, kept);
}

/**
 * Drop this process's trace, on the way out.
 * @param {string} home - the product home.
 * @param {number} [pid] - the process, this one by default.
 */
export function forgetSession(home, pid = process.pid) {
  const kept = readSessions(home).filter((session) => session.pid !== pid);
  writeSessions(home, kept);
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
      reason: 'the background service is running but left no start record this product can read',
    });
  }
  return { services, unseen, count: services.length };
}
