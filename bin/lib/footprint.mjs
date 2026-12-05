/**
 * The product's footprint record: one durable, versioned measurement of what
 * this product occupies on disk, and the one authority every surface reads its
 * numbers from (REQ-A-C-1).
 *
 * Why a record and not a scan: scanning the delivered tree measured 0.81-1.85 s
 * and the home 0.19-0.56 s on the development machine (PRD K2). A look that
 * costs a scan is a look the user stops taking. So the measurement happens at
 * the moment something is written (install, package, removal) and every read is
 * a file read plus one `lstat` per entry to judge freshness.
 *
 * Three states are distinct and must never collapse into one another (I8):
 *
 *   absent    - nothing has ever been measured: a first look says so;
 *   corrupt   - a record exists but cannot be read: say so, never report 0;
 *   ok        - a measurement, with the moment it was taken.
 *
 * A record carries a schema version. A reader that does not understand the
 * version it finds refuses it and leaves the file exactly as it was: a later
 * release that changes the shape must never erase a record it does not
 * understand, because what it erases is the user's only copy.
 *
 * Writes are single-writer (I9): the lock is taken before the record is read
 * for modification, and a second writer is refused rather than queued.
 */

import {
  closeSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';

/** The record shape this module writes and reads. A different number is a different format. */
export const FOOTPRINT_SCHEMA_VERSION = 1;

/** A footprint kind, as the user is shown it. */
export const KINDS = Object.freeze([
  'in-use', 'rebuildable', 'download-cache', 'archive', 'trash',
]);

/**
 * The record's directory inside the product home.
 * @param {string} home - the product home.
 * @returns {string} the absolute directory.
 */
export function footprintDirOf(home) {
  return join(home, 'occupancy');
}

/**
 * The record's path.
 * @param {string} home - the product home.
 * @returns {string} the absolute path.
 */
export function footprintPathOf(home) {
  return join(footprintDirOf(home), 'footprint.json');
}

/**
 * The single-writer lock's path.
 * @param {string} home - the product home.
 * @returns {string} the absolute path.
 */
export function footprintLockOf(home) {
  return join(footprintDirOf(home), 'footprint.lock');
}

/**
 * Whether a value is a record this module can hand out.
 * @param {unknown} value - the parsed JSON.
 * @returns {boolean} true only for a record of this schema that carries its pieces.
 */
function isFootprint(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  if (value.schemaVersion !== FOOTPRINT_SCHEMA_VERSION) return false;
  if (typeof value.measuredAt !== 'string' || value.measuredAt === '') return false;
  if (!Array.isArray(value.entries)) return false;
  for (const entry of value.entries) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return false;
    if (typeof entry.id !== 'string' || entry.id === '') return false;
    if (typeof entry.label !== 'string') return false;
    if (typeof entry.path !== 'string' || entry.path === '') return false;
    if (!KINDS.includes(entry.kind)) return false;
    if (!Number.isSafeInteger(entry.bytes) || entry.bytes < 0) return false;
    if (!Number.isSafeInteger(entry.entries) || entry.entries < 0) return false;
    if (entry.excludes !== undefined && (!Array.isArray(entry.excludes) || entry.excludes.some(path => typeof path !== 'string'))) return false;
    if (typeof entry.measuredAt !== 'string' || entry.measuredAt === '') return false;
  }
  return true;
}

/**
 * Read the footprint record, telling "never measured" from "measured and
 * damaged" (I8).
 *
 * The arms are the whole point of this function: a caller that collapses
 * `absent` and `corrupt` into one "no numbers" hides from the user the one fact
 * that matters to them — that something is wrong with their machine's records,
 * rather than that nothing has been measured yet.
 * @param {string} home - the product home.
 * @returns {{kind: 'ok', record: object}
 *   | {kind: 'absent'}
 *   | {kind: 'corrupt', detail: string}
 *   | {kind: 'unknown-version', version: unknown, detail: string}} the reading.
 */
export function readFootprint(home) {
  const path = footprintPathOf(home);
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return { kind: 'absent' };
    return { kind: 'corrupt', detail: `the footprint record at ${path} cannot be read: ${error?.message ?? String(error)}` };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { kind: 'corrupt', detail: `the footprint record at ${path} is not readable JSON (${error?.message ?? String(error)})` };
  }
  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
    && parsed.schemaVersion !== FOOTPRINT_SCHEMA_VERSION) {
    // A record from another release. It is not damaged and it is not ours to
    // discard: refuse it and leave it exactly as it is (I8, REQ-F-F2-6).
    return {
      kind: 'unknown-version',
      version: parsed.schemaVersion,
      detail: `the footprint record at ${path} is schema ${JSON.stringify(parsed.schemaVersion)}, and this version reads schema ${String(FOOTPRINT_SCHEMA_VERSION)}`,
    };
  }
  if (!isFootprint(parsed)) {
    return { kind: 'corrupt', detail: `the footprint record at ${path} is not a schema-${String(FOOTPRINT_SCHEMA_VERSION)} footprint` };
  }
  return { kind: 'ok', record: parsed };
}

/**
 * Write the record atomically: a reader sees the old record or the new one,
 * never a torn one.
 * @param {string} home - the product home.
 * @param {{measuredAt: string, entries: object[]}} record - the measurement.
 */
export function writeFootprint(home, record) {
  const directory = footprintDirOf(home);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = footprintPathOf(home);
  const temporary = `${path}.${String(process.pid)}.tmp`;
  const body = { schemaVersion: FOOTPRINT_SCHEMA_VERSION, measuredAt: record.measuredAt, entries: record.entries };
  try {
    writeFileSync(temporary, `${JSON.stringify(body, null, 2)}\n`, { mode: 0o600 });
    renameSync(temporary, path);
  } catch (error) {
    try { rmSync(temporary, { force: true }); } catch { /* the failure below is the one to report */ }
    throw error;
  }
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
 * Take the single writer's lock (I9).
 *
 * A second writer is refused rather than queued: two writers that both proceed
 * produce a record that is valid-looking and interleaved, and every removal
 * decision taken from it is a decision about something neither writer knows.
 * A lock whose process is gone is stale and replaced.
 * @param {string} home - the product home.
 * @returns {() => void} the release.
 */
export function acquireFootprintLock(home) {
  const directory = footprintDirOf(home);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = footprintLockOf(home);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fd = openSync(path, 'wx', 0o600);
      writeFileSync(fd, String(process.pid));
      closeSync(fd);
      return () => { try { rmSync(path, { force: true }); } catch { /* released elsewhere */ } };
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      let holder;
      try {
        holder = Number(readFileSync(path, 'utf8').trim());
      } catch {
        holder = Number.NaN;
      }
      if (Number.isSafeInteger(holder) && isAlive(holder)) {
        const busy = new Error(`process ${String(holder)} is already changing the footprint record`);
        busy.code = 'busy';
        busy.holder = holder;
        throw busy;
      }
      rmSync(path, { force: true });
    }
  }
  const busy = new Error('another process is already changing the footprint record');
  busy.code = 'busy';
  throw busy;
}

/**
 * One directory's size, measured now.
 *
 * This is the measurement a writer takes at the moment it writes; it is never
 * called from a read path (REQ-A-C-1). A path that is gone measures zero, and a
 * path this user may not enter is counted as zero entries rather than failing
 * the whole measurement.
 * @param {string} path - the directory or file.
 * @param {{excludes?: string[]}} [options] - paths inside it that another entry counts.
 * @returns {{bytes: number, entries: number, measuredAt: string}} the measurement.
 */
export function measure(path, { excludes = [] } = {}) {
  const measuredAt = new Date().toISOString();
  let stats;
  try {
    stats = statSync(path);
  } catch {
    return { bytes: 0, entries: 0, measuredAt };
  }
  if (!stats.isDirectory()) return { bytes: stats.size, entries: 1, measuredAt };
  // A path inside `path` that another entry already counts is skipped here, so
  // no byte is counted twice and the total stays a partition of the disk
  // (I1, REQ-F-F2-2).
  const skipped = new Set(excludes.map(excluded => resolve(excluded)));
  let bytes = 0;
  let entries = 0;
  const pending = [path];
  while (pending.length > 0) {
    const current = pending.pop();
    let dirents;
    try {
      dirents = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const dirent of dirents) {
      const child = join(current, dirent.name);
      if (skipped.has(resolve(child))) continue;
      entries += 1;
      if (dirent.isDirectory()) { pending.push(child); continue; }
      if (!dirent.isFile()) continue;
      let childStats;
      try {
        childStats = lstatSync(child);
      } catch {
        continue;
      }
      bytes += childStats.size;
    }
  }
  return { bytes, entries, measuredAt };
}

/**
 * Whether the thing a record names still looks like the thing that was
 * measured, judged without walking it.
 *
 * Freshness is a cheap question (REQ-F-F2-1): has anything under this location
 * been written since the moment it was measured? A modification time later than
 * the measurement means the number is stale; an entry count that disagrees with
 * the measurement means the same thing. Either way the number is not wrong — it
 * was right when it was taken — and the reading says which (I3).
 *
 * Touching a directory before the measurement (which every write does) must not
 * read as stale, or a record would be born stale and the sentence would always
 * say so.
 * @param {object} entry - a record entry.
 * @returns {{fresh: boolean, detail: string}} the verdict and the sentence to show.
 */
export function freshnessOf(entry) {
  let stats;
  try {
    stats = statSync(entry.path);
  } catch {
    return { fresh: false, detail: 'the measured location is no longer there' };
  }
  // A file system stamps whole seconds, so a write in the same second as the
  // measurement is indistinguishable from one before it by time alone. Truncate
  // the boundary to the second rather than comparing milliseconds: a record
  // measured at 12:00:00.900 must not be called stale by a write at 12:00:00.100.
  const boundary = Math.floor(Date.parse(entry.measuredAt) / 1000);
  const written = Math.floor(stats.mtimeMs / 1000);
  if (stats.isDirectory()) {
    return written <= boundary
      ? { fresh: true, detail: 'unchanged since it was measured' }
      : { fresh: false, detail: 'changed since it was measured' };
  }
  return written <= boundary && stats.size === entry.bytes
    ? { fresh: true, detail: 'unchanged since it was measured' }
    : { fresh: false, detail: 'changed since it was measured' };
}

/**
 * A byte count as the sentence a person reads.
 * @param {number} bytes - the count.
 * @returns {string} the text.
 */
export function sizeText(bytes) {
  const units = [
    { limit: 1024 ** 4, suffix: 'TB' },
    { limit: 1024 ** 3, suffix: 'GB' },
    { limit: 1024 ** 2, suffix: 'MB' },
    { limit: 1024, suffix: 'KB' },
  ];
  for (const unit of units) {
    if (bytes >= unit.limit) return `${(bytes / unit.limit).toFixed(1)} ${unit.suffix}`;
  }
  return `${String(bytes)} B`;
}

/**
 * How long ago a moment was, in the words a person uses.
 * @param {string} measuredAt - the ISO moment.
 * @param {Date} [now] - the clock.
 * @returns {string} the text.
 */
export function ageText(measuredAt, now = new Date()) {
  const then = Date.parse(measuredAt);
  if (!Number.isFinite(then)) return 'at an unknown time';
  const seconds = Math.max(0, Math.round((now.getTime() - then) / 1000));
  if (seconds < 90) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `${String(minutes)} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return `${String(hours)} hours ago`;
  const days = Math.round(hours / 24);
  return `${String(days)} days ago`;
}

/**
 * Whether the product home exists at all, for the first-look sentence.
 * @param {string} home - the product home.
 * @returns {boolean} whether it exists.
 */
export function homeExists(home) {
  return existsSync(home);
}
