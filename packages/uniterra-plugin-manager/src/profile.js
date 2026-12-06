/**
 * The profile manifest and the startup check's record, read the way the check
 * wrote them.
 *
 * `uniterra-startup-check/src/profile-manifest.js` owns this file's format: it
 * writes the record atomically, validates it on every read, and keeps the
 * generator's `uniterra.bundled` field intact beside it. This module repeats
 * that shape instead of importing it — the check's package exports only its
 * plugin entry, and a graph edge between two bundles would tie their load order
 * to each other — so the schema number, the record field and the field names
 * below are the check's, not this package's. A format change there is a format
 * change here.
 *
 * `uniterra.bundled` is the single field that separates the two classes:
 * §3 of the plan fixes "the members named by `uniterra.bundled`" as ours and
 * everything else as the user's. The record's per-row `source` repeats that
 * split, and {@link ./view.js} refuses a record where the two disagree rather
 * than choosing one.
 *
 * Nothing in this module writes the manifest.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The record format `uniterra-startup-check` writes; another number is another format. */
const RECORD_SCHEMA_VERSION = 1;

/** Where the check's record lives, under the profile manifest's `uniterra` field. */
const RECORD_FIELD = 'startupCheck';

/**
 * One plugin row of the record, as the check writes it.
 * @typedef {{
 *   name: string,
 *   version: string,
 *   source: 'bundled' | 'user',
 *   enabled: boolean,
 *   reason?: string,
 * }} PluginRow
 */

/**
 * One plugin the check disabled, with the requirement that failed.
 * @typedef {{
 *   name: string,
 *   version: string,
 *   reason: string,
 *   disabledAt: string,
 * }} DisabledEntry
 */

/**
 * One judgement the check could not make.
 * @typedef {{ subject: string, reason: string, detail: string }} UnsupportedEntry
 */

/**
 * The record the check persisted.
 * @typedef {{
 *   schemaVersion: number,
 *   profile: string,
 *   plugins: PluginRow[],
 *   disabled: DisabledEntry[],
 *   unsupported: UnsupportedEntry[],
 * }} StartupCheckRecord
 */

/**
 * One read profile manifest: readable (`ok`), absent (`missing`), or unusable
 * (`unreadable`, with the named reason).
 * @typedef {{ kind: 'ok', manifest: Record<string, unknown> }
 *   | { kind: 'missing' }
 *   | { kind: 'unreadable', detail: string }} ProfileManifestRead
 */

/**
 * The record's read result: usable (`ok`), not written yet (`absent`), or
 * unusable (`invalid`, with the named reason).
 * @typedef {{ kind: 'ok', record: StartupCheckRecord }
 *   | { kind: 'absent' }
 *   | { kind: 'invalid', detail: string }} RecordRead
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
 * Read a profile directory's manifest.
 * @param profileDir - the absolute profile directory.
 * @returns the read result; every rejection names the file and the fault.
 */
export function readProfileManifest(profileDir) {
  const path = join(profileDir, 'package.json');
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return { kind: 'missing' };
    return { kind: 'unreadable', detail: `${path} cannot be read (${String(error)})` };
  }
  let manifest;
  try {
    manifest = JSON.parse(raw);
  } catch (error) {
    return { kind: 'unreadable', detail: `${path} is not valid JSON (${String(error)})` };
  }
  if (!isPlainObject(manifest))
    return { kind: 'unreadable', detail: `${path} must hold a JSON object` };
  return { kind: 'ok', manifest };
}

/**
 * Whether a value is a plugin row of the record.
 * @param value - the value.
 * @returns whether it is a plugin row.
 */
function isPluginRow(value) {
  return (
    isPlainObject(value) &&
    typeof value.name === 'string' &&
    value.name !== '' &&
    typeof value.version === 'string' &&
    (value.source === 'bundled' || value.source === 'user') &&
    typeof value.enabled === 'boolean' &&
    (value.reason === undefined || typeof value.reason === 'string')
  );
}

/**
 * Whether a value is a disabled entry of the record.
 * @param value - the value.
 * @returns whether it is a disabled entry.
 */
function isDisabledEntry(value) {
  return (
    isPlainObject(value) &&
    typeof value.name === 'string' &&
    value.name !== '' &&
    typeof value.version === 'string' &&
    typeof value.reason === 'string' &&
    typeof value.disabledAt === 'string'
  );
}

/**
 * Whether a value is an unsupported entry of the record.
 * @param value - the value.
 * @returns whether it is an unsupported entry.
 */
function isUnsupportedEntry(value) {
  return (
    isPlainObject(value) &&
    typeof value.subject === 'string' &&
    typeof value.reason === 'string' &&
    typeof value.detail === 'string'
  );
}

/**
 * Read the check's record from a profile manifest, validating every field the
 * check validates and none it does not.
 * @param manifest - the profile manifest.
 * @returns the record read result.
 */
export function recordOf(manifest) {
  const uniterra = manifest.uniterra;
  if (!isPlainObject(uniterra) || uniterra[RECORD_FIELD] === undefined) return { kind: 'absent' };
  const record = uniterra[RECORD_FIELD];
  if (!isPlainObject(record))
    return { kind: 'invalid', detail: `uniterra.${RECORD_FIELD} must be a JSON object` };
  if (record.schemaVersion !== RECORD_SCHEMA_VERSION) {
    const foundVersion = JSON.stringify(record.schemaVersion);
    return {
      kind: 'invalid',
      detail: `uniterra.${RECORD_FIELD}.schemaVersion must be ${String(RECORD_SCHEMA_VERSION)}, not ${foundVersion}: these saved settings were written by a different version of this product`,
    };
  }
  if (typeof record.profile !== 'string' || record.profile === '') {
    return {
      kind: 'invalid',
      detail: `uniterra.${RECORD_FIELD}.profile must name the part of this product these saved settings belong to`,
    };
  }
  if (!Array.isArray(record.plugins) || !record.plugins.every(isPluginRow)) {
    return {
      kind: 'invalid',
      detail: `uniterra.${RECORD_FIELD}.plugins must be a list of plugin rows`,
    };
  }
  if (!Array.isArray(record.disabled) || !record.disabled.every(isDisabledEntry)) {
    return {
      kind: 'invalid',
      detail: `uniterra.${RECORD_FIELD}.disabled must be a list of disabled entries`,
    };
  }
  if (!Array.isArray(record.unsupported) || !record.unsupported.every(isUnsupportedEntry)) {
    return {
      kind: 'invalid',
      detail: `uniterra.${RECORD_FIELD}.unsupported must be a list of unsupported entries`,
    };
  }
  return { kind: 'ok', record };
}

/**
 * The bundles the profile generator marked as ours.
 * @param manifest - the profile manifest.
 * @returns the names, or the reason the field cannot be used.
 */
export function bundledOf(manifest) {
  const uniterra = manifest.uniterra;
  const bundled = isPlainObject(uniterra) ? uniterra.bundled : undefined;
  if (!Array.isArray(bundled) || bundled.length === 0) {
    return {
      kind: 'invalid',
      detail:
        'this installation carries no list of the plugins it brings (uniterra.bundled), so no plugin can be classed as brought by Uniterra',
    };
  }
  const names = [];
  for (const [index, name] of bundled.entries()) {
    if (typeof name !== 'string' || name === '') {
      return {
        kind: 'invalid',
        detail: `uniterra.bundled[${String(index)}] must be a package name, got ${JSON.stringify(name)}`,
      };
    }
    names.push(name);
  }
  return { kind: 'ok', names };
}

/**
 * The packages the profile declares as installed.
 * @param manifest - the profile manifest.
 * @returns the dependency table, or the reason it cannot be used.
 */
export function dependenciesOf(manifest) {
  const dependencies = Object.hasOwn(manifest, 'dependencies') ? manifest.dependencies : {};
  if (!isPlainObject(dependencies)) {
    return {
      kind: 'invalid',
      detail: `the installed package list ("dependencies") reads as ${JSON.stringify(dependencies)} instead of a list of packages`,
    };
  }
  return { kind: 'ok', dependencies };
}
