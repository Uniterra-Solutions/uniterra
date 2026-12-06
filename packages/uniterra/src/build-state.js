/**
 * Whether this checkout has a desktop build that can be launched.
 *
 * The build entry returns zero only after it has produced the whole
 * application, and an interrupted run leaves artifacts behind without ever
 * returning. So the artifacts alone cannot answer "built": a completion record,
 * written after the entry returned zero, is what separates a finished build from
 * a half-written one. An interrupted run records nothing, so the next run builds
 * again.
 *
 * The record lives in the Harness home rather than in the checkout: the checkout
 * holds the repository's own files and the vendored tree, which the product does
 * not write to. It names the checkout it describes, so a second checkout with a
 * build of its own is not mistaken for this one.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** The record format this reader understands; another number is another format. */
const RECORD_SCHEMA_VERSION = 1;

/** The directory a home keeps this product's own records in. */
const RECORD_DIRECTORY = 'uniterra';

/**
 * The completion record of one checkout's desktop build.
 * @typedef {{
 *   schemaVersion: number,
 *   repository: string,
 *   entry: string,
 *   completedAt: string,
 * }} BuildRecord
 */

/**
 * The result of reading the completion record.
 * @typedef {{ kind: 'absent' }
 *   | { kind: 'unreadable', detail: string }
 *   | { kind: 'ok', record: BuildRecord }} BuildRecordRead
 */

/**
 * The verdict on this checkout's build.
 * @typedef {{ built: boolean, detail: string }} BuildState
 */

/**
 * Whether a value is a plain JSON object.
 * @param value - the value.
 * @returns whether it is a non-null, non-array object.
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * A non-empty string at a named field of the record.
 * @param record - the parsed record.
 * @param field - the field name, for the failure message.
 * @returns the string.
 * @throws when the field is not a non-empty string.
 */
function requireString(record, field) {
  const value = record[field];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`"${field}" must be a non-empty string, got ${JSON.stringify(value)}`);
  }
  return value;
}

/**
 * Where a home keeps the desktop build's completion record.
 * @param home - the Harness home (`$DSH_HOME`, resolved by the launcher).
 * @returns the record's absolute path.
 */
export function buildRecordPath(home) {
  return join(home, RECORD_DIRECTORY, 'desktop-build.json');
}

/**
 * Read the completion record.
 * @param path - the record's absolute path.
 * @returns the read result; a torn or foreign file is unreadable, never trusted.
 */
export function readBuildRecord(path) {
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
  try {
    if (!isPlainObject(parsed)) throw new Error('the saved build note is not a JSON object');
    if (parsed.schemaVersion !== RECORD_SCHEMA_VERSION) {
      throw new Error(
        `schemaVersion must be ${String(RECORD_SCHEMA_VERSION)}, got ${JSON.stringify(parsed.schemaVersion)}`,
      );
    }
    return {
      kind: 'ok',
      record: {
        schemaVersion: RECORD_SCHEMA_VERSION,
        repository: requireString(parsed, 'repository'),
        entry: requireString(parsed, 'entry'),
        completedAt: requireString(parsed, 'completedAt'),
      },
    };
  } catch (error) {
    return { kind: 'unreadable', detail: `${path} is not a usable note about the desktop build: ${error.message}` };
  }
}

/**
 * Record that one checkout's build completed, atomically: a torn write would be
 * read back as an unusable record, which is a rebuild, but the rename leaves
 * either the old record or the new one and never a partial one.
 * @param path - the record's absolute path.
 * @param build - the facts the record keeps: the checkout root, the entry that
 *   built it, and when it finished.
 * @throws when the record cannot be written; a temporary file this call created
 *   is removed first.
 */
export function writeBuildRecord(path, build) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${String(process.pid)}.tmp`;
  try {
    writeFileSync(
      temporary,
      `${JSON.stringify({ schemaVersion: RECORD_SCHEMA_VERSION, ...build }, null, 2)}\n`,
    );
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

/**
 * Decide whether this checkout has a desktop build that can be launched.
 * @param options.recordPath - where the completion record lives.
 * @param options.repository - the checkout root a record must name.
 * @param options.artifacts - the files the launch entry requires.
 * @returns the verdict and the sentence the verb prints for it.
 */
export function judgeBuildState({ recordPath, repository, artifacts }) {
  // The path a person reads, under a name that does not repeat a word this
  // product keeps to itself.
  const noteAt = recordPath;
  const read = readBuildRecord(recordPath);
  if (read.kind === 'absent')
    return {
      built: false,
      detail: `no completed desktop build has been saved on this machine yet (this product would save that note at ${noteAt})`,
    };
  if (read.kind === 'unreadable')
    return { built: false, detail: `the note about the desktop build cannot be used (${read.detail})` };
  if (read.record.repository !== repository) {
    const savedRepository = read.record.repository;
    return {
      built: false,
      detail: `the note at ${noteAt} belongs to ${savedRepository}, not to this copy of the project (${repository})`,
    };
  }
  const missing = artifacts.filter((path) => !existsSync(path));
  if (missing.length > 0) {
    return {
      built: false,
      detail: `the desktop build this note at ${noteAt} describes is no longer on disk; missing ${missing.join(', ')}`,
    };
  }
  return { built: true, detail: `the desktop build this note at ${noteAt} describes is present` };
}
