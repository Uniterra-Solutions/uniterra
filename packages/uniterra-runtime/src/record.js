/**
 * The environment record: `<home>/runtime/record.json`.
 *
 * The record is the only claim that the environment is configured, so this
 * module does exactly four things with it: read it, validate its shape, write
 * it atomically, and delete it. It never decides whether the environment works
 * — the pieces named here are checked by `provision.js`, which is also the only
 * writer: the record is deleted before the first provisioning step and written
 * after the last one.
 *
 * The write is a temporary in the same directory and a rename, the way
 * `scripts/build-bundled.mjs` writes a profile: a reader sees the previous
 * record or the next one, never a half-written file.
 */

import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import { NODE_VERSION, PNPM_VERSION, recordPath } from './pin.js';

/** The record's schema version; a record with another number is not this record. */
export const SCHEMA_VERSION = 1;

/**
 * Read the record without deciding what it means.
 * @param home - the product home.
 * @returns `{ absent: true }`, `{ invalid: reason }`, or `{ record }` when the
 *   file exists and has the record's shape.
 */
export function read(home) {
  const path = recordPath(home);
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return { absent: true };
    return { invalid: `cannot read ${path}: ${error.message}` };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { invalid: `${path} is not JSON: ${error.message}` };
  }
  const reason = validate(parsed);
  if (reason !== undefined) return { invalid: `${path} is not a usable note about the environment: ${reason}` };
  return { record: parsed };
}

/**
 * Check the record's shape, never its truth: a record naming a piece that is
 * missing is still a well-formed record, and the refusal for it is the
 * environment's, not the file's.
 * @param value - the parsed JSON value.
 * @returns the reason the value is not a record, or `undefined` when it is.
 */
function validate(value) {
  if (isPlainObject(value) === false) return 'the file does not hold a JSON object';
  if (value.schemaVersion !== SCHEMA_VERSION)
    return `schemaVersion is ${JSON.stringify(value.schemaVersion)}, not ${SCHEMA_VERSION}`;
  if (isPlainObject(value.node) === false) return 'node is not an object';
  if (nonEmptyString(value.node.version) === false) return 'node.version is not a non-empty string';
  if (isAbsolutePath(value.node.root) === false) return 'node.root is not an absolute path';
  if (isPlainObject(value.packageManager) === false) return 'packageManager is not an object';
  if (nonEmptyString(value.packageManager.name) === false)
    return 'packageManager.name is not a non-empty string';
  if (nonEmptyString(value.packageManager.version) === false)
    return 'packageManager.version is not a non-empty string';
  if (isAbsolutePath(value.packageManager.command) === false)
    return 'packageManager.command is not an absolute path';
  if (nonEmptyString(value.completedAt) === false) return 'completedAt is not a non-empty string';
  return undefined;
}

/**
 * Does the record name the versions the product pins? A record for another
 * version is not a broken environment: the version the product pins changed,
 * and the start provisions the pinned one (`PRD.md` §4 F1 boundary).
 * @param record - a record returned by `read`.
 * @returns true when both versions are the pinned ones.
 */
export function matchesPins(record) {
  return (
    record.node.version === NODE_VERSION &&
    record.packageManager.name === 'pnpm' &&
    record.packageManager.version === PNPM_VERSION
  );
}

/**
 * Write the record atomically: a per-run temporary in the same directory, then
 * a rename. This is the provisioning's last step and its only claim.
 * @param home - the product home.
 * @param record - the complete record.
 */
export function write(home, record) {
  const path = recordPath(home);
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}-${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify(record, undefined, 2) + '\n', { mode: 0o600 });
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

/**
 * Delete the record. The provisioning calls this before its first step, so a
 * failed provisioning leaves no record claiming configured-ness.
 * @param home - the product home.
 */
export function remove(home) {
  rmSync(recordPath(home), { force: true });
}

/** @param value - the value. @returns true for a non-null, non-array object. */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && Array.isArray(value) === false;
}

/** @param value - the value. @returns true for a non-empty string. */
function nonEmptyString(value) {
  return typeof value === 'string' && value !== '';
}

/** @param value - the value. @returns true for a non-empty absolute path string. */
function isAbsolutePath(value) {
  return nonEmptyString(value) && isAbsolute(value);
}
