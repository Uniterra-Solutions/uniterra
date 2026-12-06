/**
 * The record of the remote machines this installation knows about.
 *
 * One file, `<DSH_HOME>/remote.json`, holds both the connection list and which
 * of those machines is `current`. Keeping them in one file is what makes
 * "remove the machine you are connected to" atomic: the entry leaves and
 * `current` clears in the same rename, so no reader can observe a `current`
 * naming a machine that is no longer in the list.
 *
 * This module is the ONLY code that parses or writes that file. The CLI and the
 * desktop both import it, so they agree by construction rather than by
 * discipline; a second parser would be a second truth, and the two would drift.
 *
 * Three rules are requirements here rather than advice:
 *
 *   - A damaged record is never deleted and never reported as an empty list.
 *     The read says `unreadable` and the file stays exactly as it was.
 *   - A record written by a newer version is refused, and refused means NOT
 *     overwritten: a user who steps back to an older version and returns must
 *     still find their machines.
 *   - A write is atomic (write a temporary file, then rename), so a reader sees
 *     either the whole old record or the whole new one.
 *
 * Credentials never appear in this file. A connection references one by name
 * (`credentialRef`); passwords and passphrases live in the system credential
 * store.
 */

import { randomBytes } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

/** The record format this module understands; another number is another format. */
export const REMOTE_SCHEMA_VERSION = 1;

/** The lowest and highest port this product will hand out or accept. */
export const PORT_RANGE = { from: 49_152, to: 65_535 };

/** The record's file name inside the product home. */
const RECORD_NAME = 'remote.json';

/** The lock file taken beside the record while one writer changes it. */
const LOCK_NAME = 'remote.lock';

/** How long a lock may be held before another writer may break it, in ms. */
const LOCK_STALE_MS = 10_000;

/** How long a writer waits for a held lock before giving up, in ms. */
const LOCK_WAIT_MS = 3_000;

/**
 * The fields of one connection.
 *
 * `remoteHome` is recorded because starting a backend on the far machine means
 * naming which installation there to start: a machine can carry more than one,
 * and starting the wrong one is a data error rather than a style choice.
 *
 * `localPort` and `remotePort` are fixed: chosen once and stored, never derived
 * again on every read or reconnect. Re-deriving them would reintroduce exactly
 * the address drift that fixed ports were adopted to remove.
 *
 * @typedef {{
 *   name: string,
 *   host: string,
 *   user: string,
 *   port: number,
 *   auth: { kind: 'key' | 'agent' | 'password', keyPath?: string, credentialRef?: string | null },
 *   localPort: number,
 *   remotePort: number,
 *   remoteHome: string,
 *   hostKeyFingerprint: string | null,
 *   addedAt: string,
 * }} RemoteEntry
 */

/**
 * The record as a whole.
 * @typedef {{ schemaVersion: number, current: string | null, connections: RemoteEntry[] }} RemoteRecord
 */

/**
 * The result of reading the record.
 * @typedef {{ kind: 'ok', record: RemoteRecord }
 *   | { kind: 'absent' }
 *   | { kind: 'unreadable', detail: string }
 *   | { kind: 'unsupported', schemaVersion: unknown }} RemoteRecordRead
 */

/**
 * Every field a subcommand may change, and the subcommands that change it.
 *
 * This table is the data the lifecycle check reads. When the desktop gains a
 * setting and the CLI does not follow, the check goes red, which is the only
 * way that rule stays true without a reviewer remembering it.
 *
 * `hostKeyFingerprint` is written by `test` and `connect` rather than by `add`:
 * at `add` time nothing has been contacted yet, so there is no key to pin.
 */
export const MUTABLE_FIELDS = [
  { field: 'name', changedBy: ['add', 'edit'] },
  { field: 'host', changedBy: ['add', 'edit'] },
  { field: 'user', changedBy: ['add', 'edit'] },
  { field: 'port', changedBy: ['add', 'edit'] },
  { field: 'auth', changedBy: ['add', 'edit'] },
  { field: 'localPort', changedBy: ['add'] },
  { field: 'remotePort', changedBy: ['connect'] },
  { field: 'remoteHome', changedBy: ['add', 'edit'] },
  { field: 'hostKeyFingerprint', changedBy: ['test', 'connect'] },
  { field: 'addedAt', changedBy: ['add'] },
  { field: 'current', changedBy: ['use'] },
  { field: 'connections', changedBy: ['add', 'remove'] },
];

/**
 * Whether a value is a plain JSON object.
 * @param value - the value.
 * @returns whether it is a non-null, non-array object.
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * A non-empty string at a named field.
 * @param value - the value.
 * @param field - the field name, for the failure message.
 * @returns the string.
 * @throws when the value is not a non-empty string.
 */
function requireString(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`"${field}" must be a non-empty string, got ${JSON.stringify(value)}`);
  }
  return value;
}

/**
 * Whether a number is an integer inside the product's port range.
 * @param value - the value.
 * @returns whether it is usable as a port here.
 */
export function isPortInRange(value) {
  return Number.isSafeInteger(value) && value >= PORT_RANGE.from && value <= PORT_RANGE.to;
}

/**
 * Read one connection, refusing anything that would make the rest of the code
 * guess. A credential is a name, never a secret, and a secret in place of a
 * name is refused here rather than captured and asked about later.
 * @param value - the parsed entry.
 * @returns the entry.
 * @throws when the entry is not usable.
 */
/**
 * Every connection in a list, refusing a duplicate name.
 *
 * A name identifies a machine everywhere else — `current`, `use`, `remove` — so
 * two entries sharing one would make those commands act on an ambiguous list.
 * @param list - the parsed connections.
 * @returns the entries.
 * @throws when a name appears twice.
 */
function readEntries(list) {
  const entries = (list ?? []).map(readEntry);
  const seen = new Set();
  for (const entry of entries) {
    if (seen.has(entry.name))
      throw new Error(`two connections are named ${JSON.stringify(entry.name)}`);
    seen.add(entry.name);
  }
  return entries;
}

/**
 * Read one connection, refusing anything that would make the rest of the code
 * guess. A credential is a name, never a secret, and a secret in place of a
 * name is refused here rather than captured and asked about later.
 * @param value - the parsed entry.
 * @returns the entry.
 * @throws when the entry is not usable.
 */
function readEntry(value) {
  if (!isPlainObject(value)) throw new Error('a connection must be an object');
  const auth = value.auth;
  if (!isPlainObject(auth)) throw new Error('"auth" must be an object');
  const kind = auth.kind;
  if (kind !== 'key' && kind !== 'agent' && kind !== 'password') {
    throw new Error(`"auth.kind" must be key, agent or password, got ${JSON.stringify(kind)}`);
  }
  // A secret is never a credential reference. The system credential store is the
  // only place a password or passphrase may live, and this refusal is the point
  // at which a mistake about that becomes visible instead of shipped.
  if (auth.password !== undefined || auth.passphrase !== undefined) {
    throw new Error('a credential is referenced by name only; a secret must not be written here');
  }
  const credentialRef = auth.credentialRef ?? null;
  if (
    credentialRef !== null &&
    (typeof credentialRef !== 'string' || credentialRef.trim() === '')
  ) {
    throw new Error('"auth.credentialRef" must be a name or null');
  }
  const keyPath = auth.keyPath ?? null;
  if (keyPath !== null && typeof keyPath !== 'string') {
    throw new Error('"auth.keyPath" must be a path or null');
  }
  const localPort = value.localPort;
  const remotePort = value.remotePort;
  if (!isPortInRange(localPort)) {
    throw new Error(
      `"localPort" must be an integer from ${String(PORT_RANGE.from)} to ${String(PORT_RANGE.to)}, got ${JSON.stringify(localPort)}`,
    );
  }
  if (!isPortInRange(remotePort)) {
    throw new Error(
      `"remotePort" must be an integer from ${String(PORT_RANGE.from)} to ${String(PORT_RANGE.to)}, got ${JSON.stringify(remotePort)}`,
    );
  }
  const port = value.port ?? 22;
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`"port" must be an integer from 1 to 65535, got ${JSON.stringify(port)}`);
  }
  const hostKeyFingerprint = value.hostKeyFingerprint ?? null;
  if (hostKeyFingerprint !== null && typeof hostKeyFingerprint !== 'string') {
    throw new Error('"hostKeyFingerprint" must be a string or null');
  }
  return {
    name: requireString(value.name, 'name'),
    host: requireString(value.host, 'host'),
    user: requireString(value.user, 'user'),
    port,
    auth: { kind, keyPath, credentialRef },
    localPort,
    remotePort,
    remoteHome: requireString(value.remoteHome ?? '~/.uniterra', 'remoteHome'),
    hostKeyFingerprint,
    addedAt: requireString(value.addedAt, 'addedAt'),
  };
}

/**
 * Where a home keeps the record of remote machines.
 * @param home - the product home (`$DSH_HOME`, resolved by the launcher).
 * @returns the record's absolute path.
 */
export function remoteRecordPath(home) {
  return join(home, RECORD_NAME);
}

/**
 * The path of the lock taken beside the record.
 * @param home - the product home.
 * @returns the lock's absolute path.
 */
function lockPathOf(home) {
  return join(home, LOCK_NAME);
}

/**
 * Read the record.
 *
 * The four outcomes are kept distinct on purpose. In particular `unreadable` is
 * never turned into an empty list: "you have no machines" and "your list cannot
 * be read" are different facts, and only the second one is alarming.
 *
 * @param options.home - the product home.
 * @returns the read result; a torn, foreign or newer file is never trusted.
 */
export function readRemoteRecord({ home }) {
  const path = remoteRecordPath(home);
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return { kind: 'absent' };
    return { kind: 'unreadable', detail: `${path} cannot be read (${String(error)})` };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return { kind: 'unreadable', detail: `${path} is not valid JSON (${String(error)})` };
  }
  if (!isPlainObject(parsed)) {
    return { kind: 'unreadable', detail: `${path} must hold a JSON object` };
  }
  // A newer format is refused BEFORE any field is inspected: its fields are
  // whatever that version chose, and guessing at them is how data is lost.
  if (parsed.schemaVersion !== REMOTE_SCHEMA_VERSION) {
    return { kind: 'unsupported', schemaVersion: parsed.schemaVersion };
  }
  try {
    const connections = parsed.connections ?? [];
    if (!Array.isArray(connections)) throw new Error('"connections" must be an array');
    const entries = readEntries(connections);
    const seen = new Set(entries.map((entry) => entry.name));
    const current = parsed.current ?? null;
    if (current !== null && typeof current !== 'string')
      throw new Error('"current" must be a name or null');
    if (current !== null && !seen.has(current)) {
      // Not a read failure: a record whose current names a machine that is gone
      // is repaired by the next write rather than held hostage.
      return {
        kind: 'ok',
        record: { schemaVersion: REMOTE_SCHEMA_VERSION, current: null, connections: entries },
      };
    }
    return {
      kind: 'ok',
      record: { schemaVersion: REMOTE_SCHEMA_VERSION, current, connections: entries },
    };
  } catch (error) {
    return {
      kind: 'unreadable',
      detail: `${path} is not a usable list of machines: ${error.message}`,
    };
  }
}

/**
 * Whether a process named by a lock file is still alive.
 * @param pid - the process id.
 * @returns whether the process exists.
 */
function processAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

/**
 * Take the record's write lock, waiting briefly for a writer that is finishing.
 *
 * The lock is what keeps two writers from each reading, changing one thing and
 * writing the whole record back: without it, `add` and `use` running together
 * lose one of the two changes. It is a file beside the record, created
 * exclusively, carrying the writer's pid so a crashed writer's lock can be
 * recognised as stale rather than blocking the user forever.
 *
 * @param home - the product home.
 * @returns a function that releases the lock.
 * @throws when the lock cannot be taken within the wait.
 */
export function acquireRemoteLock(home) {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const path = lockPathOf(home);
  const started = Date.now();
  for (;;) {
    try {
      const fd = openSync(path, 'wx', 0o600);
      writeFileSync(fd, String(process.pid));
      closeSync(fd);
      return () => {
        try {
          unlinkSync(path);
        } catch {
          /* already gone */
        }
      };
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      let holder;
      try {
        holder = Number(readFileSync(path, 'utf8').trim());
      } catch {
        holder = Number.NaN;
      }
      let age = Number.POSITIVE_INFINITY;
      try {
        age = Date.now() - statSync(path).mtimeMs;
      } catch {
        /* vanished; retry */
      }
      if (!processAlive(holder) || age > LOCK_STALE_MS) {
        // The holder is gone, or has held it far longer than any write needs.
        rmSync(path, { force: true });
        continue;
      }
      if (Date.now() - started > LOCK_WAIT_MS) {
        throw new Error(`another change to the list of machines is in progress (${path})`);
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
}

/**
 * Write the record atomically, under the write lock, and owner-only on disk.
 *
 * A record written by a newer version is refused rather than replaced: this
 * function reads what is on disk first, so an older program cannot silently
 * destroy a newer program's data.
 *
 * @param options.home - the product home.
 * @param options.record - the whole record to write.
 * @throws when the record is not writable, or when what is on disk is newer.
 */
export function writeRemoteRecord({ home, record }) {
  const release = acquireRemoteLock(home);
  try {
    const path = remoteRecordPath(home);
    if (existsSync(path)) {
      const existing = readRemoteRecord({ home });
      if (existing.kind === 'unsupported') {
        throw new Error(
          `the list of machines at ${path} was written by a newer version (format ${String(existing.schemaVersion)}) and was left untouched`,
        );
      }
    }
    const connections = readEntries(record.connections);
    const current = record.current ?? null;
    if (current !== null && !connections.some((entry) => entry.name === current)) {
      throw new Error(`"current" names ${JSON.stringify(current)}, which is not in the list`);
    }
    const body = { schemaVersion: REMOTE_SCHEMA_VERSION, current, connections };
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    const temporary = `${path}.${String(process.pid)}.${randomBytes(4).toString('hex')}.tmp`;
    try {
      writeFileSync(temporary, `${JSON.stringify(body, null, 2)}\n`, { mode: 0o600 });
      renameSync(temporary, path);
    } catch (error) {
      rmSync(temporary, { force: true });
      throw error;
    }
  } finally {
    release();
  }
}

/**
 * Read, change and write the record in one step, holding the write lock across
 * all three so a change is never computed from a record another writer replaced
 * underneath it.
 *
 * The changer is given the current record (or an empty one) and returns the
 * record to store. It may throw, and then nothing is written.
 *
 * @param options.home - the product home.
 * @param options.change - computes the new record from the current one.
 * @returns what the changer returned.
 * @throws when the record cannot be read, or the change or write fails.
 */
export function updateRemoteRecord({ home, change }) {
  const release = acquireRemoteLock(home);
  try {
    const read = readRemoteRecord({ home });
    if (read.kind === 'unreadable') throw new Error(read.detail);
    if (read.kind === 'unsupported') {
      throw new Error(
        `the list of machines was written by a newer version (format ${String(read.schemaVersion)}) and was left untouched`,
      );
    }
    const base =
      read.kind === 'ok'
        ? read.record
        : { schemaVersion: REMOTE_SCHEMA_VERSION, current: null, connections: [] };
    const next = change(base);
    const path = remoteRecordPath(home);
    const connections = readEntries(next.connections);
    const current = next.current ?? null;
    if (current !== null && !connections.some((entry) => entry.name === current)) {
      throw new Error(`"current" names ${JSON.stringify(current)}, which is not in the list`);
    }
    const body = { schemaVersion: REMOTE_SCHEMA_VERSION, current, connections };
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    const temporary = `${path}.${String(process.pid)}.${randomBytes(4).toString('hex')}.tmp`;
    try {
      writeFileSync(temporary, `${JSON.stringify(body, null, 2)}\n`, { mode: 0o600 });
      renameSync(temporary, path);
    } catch (error) {
      rmSync(temporary, { force: true });
      throw error;
    }
    return next;
  } finally {
    release();
  }
}

/**
 * The file mode of the record, for the test and for `doctor`.
 * @param home - the product home.
 * @returns the permission bits, or undefined when there is no record.
 */
export function remoteRecordMode(home) {
  try {
    return statSync(remoteRecordPath(home)).mode & 0o777;
  } catch {
    return undefined;
  }
}

/**
 * Find a local port to hold for a new connection, inside the product's range.
 *
 * The range starts above every port an ordinary development server is given, so
 * the reserved ports are excluded by the range itself and no blacklist is
 * needed. A port is only returned once it has actually been bound and released,
 * which is the only evidence that the port is free.
 *
 * @param options.from - the first port to try.
 * @param options.to - the last port to try.
 * @param options.taken - ports already handed to other connections.
 * @returns the port.
 * @throws when no port in the range is free.
 */
export async function pickFreeLocalPort({
  from = PORT_RANGE.from,
  to = PORT_RANGE.to,
  taken = new Set(),
} = {}) {
  const { createServer } = await import('node:net');
  for (let port = from; port <= to; port += 1) {
    if (taken.has(port)) continue;
    const free = await new Promise((resolve) => {
      const server = createServer();
      server.once('error', () => resolve(false));
      server.listen(port, '127.0.0.1', () => {
        server.close(() => resolve(true));
      });
    });
    if (free) return port;
  }
  throw new Error(`no free local port is available between ${String(from)} and ${String(to)}`);
}

/**
 * Whether a local port can be bound right now.
 *
 * Used when the record already names a port: the stored port is reused rather
 * than re-derived, and this answers whether it is still usable.
 *
 * @param port - the port.
 * @returns whether it could be bound.
 */
export async function isLocalPortFree(port) {
  const { createServer } = await import('node:net');
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}
