/**
 * The record of the application this product published.
 *
 * Packaging leaves the application in the vendored tree's build output; this
 * record is what says that output is finished, which product it is, and where the
 * installed copy went. The build record beside it (`desktop-build.json`) answers a
 * different question — whether the vendored tree must be built — so the two are
 * never substituted for each other: a tree can be built without an application
 * having been packaged, and a packaged application can outlive a rebuilt tree.
 *
 * The record lives in the product's home, never in the checkout: the payload is a
 * build artefact, and the home is the one place the product owns.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** The record format this reader understands; another number is another format. */
const RECORD_SCHEMA_VERSION = 1;

/** The directory a home keeps this product's own records in. */
const RECORD_DIRECTORY = 'uniterra';

/**
 * The record of one published application.
 * @typedef {{
 *   schemaVersion: number,
 *   productName: string,
 *   identifier: string,
 *   version: string,
 *   shellDigest: string,
 *   repository: string,
 *   appPath: string,
 *   publishedAt: string,
 *   installedPath: string,
 *   installedFrom: string,
 * }} AppRecord
 */

/**
 * The result of reading the record.
 * @typedef {{ kind: 'absent' }
 *   | { kind: 'unreadable', detail: string }
 *   | { kind: 'ok', record: AppRecord }} AppRecordRead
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
 * A string at a named field of the record, empty when the field is absent.
 * @param record - the parsed record.
 * @param field - the field name.
 * @returns the string.
 * @throws when the field is present and is not a string.
 */
function optionalString(record, field) {
  const value = record[field];
  if (value === undefined) return '';
  if (typeof value !== 'string')
    throw new Error(`"${field}" must be a string, got ${JSON.stringify(value)}`);
  return value;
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
 * Where a home keeps the published application's record.
 * @param home - the product home (`$DSH_HOME`, resolved by the launcher).
 * @returns the record's absolute path.
 */
export function appRecordPath(home) {
  return join(home, RECORD_DIRECTORY, 'desktop-app.json');
}

/**
 * Read the record.
 * @param path - the record's absolute path.
 * @returns the read result; a torn or foreign file is unreadable, never trusted.
 */
export function readAppRecord(path) {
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
    if (!isPlainObject(parsed)) throw new Error('the saved application note is not a JSON object');
    if (parsed.schemaVersion !== RECORD_SCHEMA_VERSION) {
      throw new Error(
        `schemaVersion must be ${String(RECORD_SCHEMA_VERSION)}, got ${JSON.stringify(parsed.schemaVersion)}`,
      );
    }
    return {
      kind: 'ok',
      record: {
        schemaVersion: RECORD_SCHEMA_VERSION,
        productName: requireString(parsed, 'productName'),
        identifier: requireString(parsed, 'identifier'),
        version: requireString(parsed, 'version'),
        shellDigest: requireString(parsed, 'shellDigest'),
        repository: requireString(parsed, 'repository'),
        appPath: requireString(parsed, 'appPath'),
        publishedAt: requireString(parsed, 'publishedAt'),
        installedPath: optionalString(parsed, 'installedPath'),
        installedFrom: optionalString(parsed, 'installedFrom'),
      },
    };
  } catch (error) {
    return {
      kind: 'unreadable',
      detail: `${path} is not a usable note about the published application: ${error.message}`,
    };
  }
}

/**
 * Record one published application, atomically: a torn write would be read back
 * as unusable, which is a republish, but the rename leaves either the old record
 * or the new one and never a partial one.
 * @param path - the record's absolute path.
 * @param record - the facts the record keeps, without its schema version.
 * @throws when the record cannot be written; a temporary file this call created
 *   is removed first.
 */
export function writeAppRecord(path, record) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${String(process.pid)}.tmp`;
  try {
    writeFileSync(
      temporary,
      `${JSON.stringify({ schemaVersion: RECORD_SCHEMA_VERSION, ...record }, null, 2)}\n`,
    );
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

/**
 * Remove the record, so a removal that moved the application cannot leave a
 * record naming a path that is gone.
 * @param path - the record's absolute path.
 */
export function removeAppRecord(path) {
  rmSync(path, { force: true });
}

/**
 * Decide whether the recorded application can be opened as this product's.
 * @param options.recordPath - where the record lives.
 * @param options.repository - the checkout root a record must name.
 * @param options.appPath - the application the record must name.
 * @param options.productName - the product the record must describe.
 * @param options.identifier - the identifier the record must carry.
 * @param options.shellDigest - the digest of the shell this checkout would package.
 * @returns the verdict and the sentence the verb prints for it.
 */
export function judgeAppState({
  recordPath,
  repository,
  appPath,
  productName,
  identifier,
  shellDigest,
}) {
  // The path and the saved fields a person reads, under names that do not
  // repeat a word this product keeps to itself: the sentence has to be the
  // sentence a person reads, not a variable name they cannot know.
  const noteAt = recordPath;
  const read = readAppRecord(recordPath);
  if (read.kind === 'absent')
    return {
      published: false,
      detail: `no published application has been saved on this machine yet (this product would save that note at ${noteAt})`,
    };
  if (read.kind === 'unreadable')
    return { published: false, detail: `the note about the published application cannot be used (${read.detail})` };
  const saved = read.record;
  if (saved.productName !== productName || saved.identifier !== identifier) {
    return {
      published: false,
      detail: `the note at ${noteAt} describes ${saved.productName} (${saved.identifier}), not this product (${productName}, ${identifier})`,
    };
  }
  if (saved.repository !== repository) {
    return {
      published: false,
      detail: `the note at ${noteAt} belongs to ${saved.repository}, not to this copy of the project (${repository})`,
    };
  }
  if (saved.shellDigest !== shellDigest) {
    return {
      published: false,
      detail: `the application this note at ${noteAt} describes was packaged from a different build of this product`,
    };
  }
  if (saved.appPath !== appPath) {
    return {
      published: false,
      detail: `the note at ${noteAt} names ${saved.appPath}, not ${appPath}`,
    };
  }
  if (!existsSync(appPath)) {
    return {
      published: false,
      detail: `the application this note at ${noteAt} describes is no longer on disk (${appPath})`,
    };
  }
  return {
    published: true,
    detail: `the application this note at ${noteAt} describes is present (${saved.version})`,
  };
}
