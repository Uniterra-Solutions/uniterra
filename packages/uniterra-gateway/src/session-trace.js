/**
 * What this backend says about itself while it is alive.
 *
 * `status` answers "how many of these are on this machine, and who started
 * them", and a count of starts cannot answer it: a count says how often
 * something was asked for, not what is alive now. So each backend leaves a trace
 * while it is alive, and the reader (in the CLI's `bin/lib/sessions.mjs`) asks the
 * operating system whether each pid behind a trace still exists (D11).
 *
 * The writer lives here, next to the one caller that is a bundle, because the
 * bundle cannot reach into the CLI. It used to: this plugin imported
 * `bin/lib/sessions.mjs` across the bundle boundary, and a bundle is loaded from
 * a profile — by `install-uniterra.mjs`, which links `packages/<bundle>` into the
 * profile's `node_modules`. Inside the repository the link still resolves, so the
 * import looked harmless; a bundle copied out of the repository fails at import
 * time with `ERR_MODULE_NOT_FOUND`, which is a bundle that cannot exist without
 * its source tree.
 *
 * What is written here is the whole of this package's business: the file's path,
 * its shape, and the one write that adds or removes this process's trace. The
 * reading is not, because only the CLI reads traces to answer `status`, and the
 * CLI may not be present on the machine that serves the window. That asymmetry is
 * deliberate and is pinned by a test: the bundle has no export that reads a trace.
 *
 * The record's shape is unchanged by this move (it is D082's subject, not this
 * file's): `sessions.json` stays
 *
 *   { schemaVersion: 1, sessions: [{ at, pid, startedBy, origin?, version? }] }
 *
 * Pruning on write is what keeps the file from growing for the life of the
 * installation without a scheduler: the only writer runs when a backend comes up.
 */

import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The sessions file's name inside the product home. */
const SESSIONS = 'sessions.json';

/**
 * The sessions file's path.
 *
 * The CLI computes the same path in `bin/lib/sessions.mjs`. That duplication
 * cannot be removed by an import in either direction — the bundle may not reach
 * into the CLI, and the CLI must not make a published bundle depend on itself —
 * so it is made visible instead: `packages/uniterra-gateway/src/no-bin.test.mjs`
 * fails if the two spellings ever disagree.
 * @param {string} home - the product home.
 * @returns {string} the absolute path.
 */
export function tracePathOf(home) {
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
 * Read the traces already on disk, keeping only the well-formed ones.
 *
 * An unreadable or torn file reads as no traces rather than throwing: the next
 * write replaces it, and a backend that cannot read the file still has to record
 * that it is running.
 * @param {string} home - the product home.
 * @returns {{at: string, pid: number, startedBy: string, origin?: string, version?: string}[]} the traces.
 */
function readTraces(home) {
  let text;
  try {
    text = readFileSync(tracePathOf(home), 'utf8');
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
 * @param {string} home - the product home.
 * @param {{at: string, pid: number, startedBy: string, origin?: string, version?: string}[]} sessions - the traces to keep.
 */
function writeTraces(home, sessions) {
  const directory = join(home, 'occupancy');
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = tracePathOf(home);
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
  const kept = readTraces(home).filter((session) => session.pid !== pid);
  kept.push({
    at,
    pid,
    startedBy: facts.startedBy,
    ...(facts.origin === undefined ? {} : { origin: facts.origin }),
    ...(facts.version === undefined ? {} : { version: facts.version }),
  });
  writeTraces(home, kept);
}

/**
 * Drop this process's trace, on the way out.
 * @param {string} home - the product home.
 * @param {number} [pid] - the process, this one by default.
 */
export function forgetSession(home, pid = process.pid) {
  const kept = readTraces(home).filter((session) => session.pid !== pid);
  writeTraces(home, kept);
}
