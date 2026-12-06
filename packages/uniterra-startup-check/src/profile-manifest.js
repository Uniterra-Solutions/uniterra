/**
 * The profile manifest (`$DSH_HOME/profiles/<name>/package.json`) as both the
 * host and this check read it.
 *
 * The host reads three of its fields: `dependencies` names the packages the
 * profile installs, `dsh.profile.bundles` is the ordered selection it composes,
 * and an installed dependency that is not selected is an installed bundle the
 * profile does not load
 * (`@deepseek-ai/dsh-app-boot`'s `readProfilePlugins`). Disabling a bundle is
 * therefore expressed the way the host expresses it — the name stays in
 * `dependencies` and leaves `dsh.profile.bundles`; enabling appends it back.
 *
 * The check's own record lives in `uniterra.startupCheck`, next to the
 * generator's `uniterra.bundled` field and its `uniterra.ownVersions` record of
 * the version each own member's package declared. app-boot reads none of them,
 * and the generator preserves the sibling fields when it rewrites the manifest.
 */

import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The record format this check reads and writes; another number is another format. */
const RECORD_SCHEMA_VERSION = 1;

/** Where the check's record lives, under the profile manifest's `uniterra` field. */
const RECORD_FIELD = 'startupCheck';

/** Where the generator records the version each own member's package declared. */
const OWN_VERSIONS_FIELD = 'ownVersions';

/**
 * One plugin row of the record, as the plugin manager presents it.
 * @typedef {{
 *   name: string,
 *   version: string,
 *   source: 'bundled' | 'user',
 *   enabled: boolean,
 *   reason?: string,
 * }} PluginRow
 */

/**
 * One plugin this check disabled. The record is why a plugin that is installed
 * but not selected may be selected again once its requirements are met: a
 * plugin the user disabled itself is never in this list.
 * @typedef {{
 *   name: string,
 *   version: string,
 *   reason: string,
 *   disabledAt: string,
 * }} DisabledEntry
 */

/**
 * A judgement the check could not make, with the named reason.
 * @typedef {{
 *   subject: string,
 *   reason: string,
 *   detail: string,
 * }} UnsupportedEntry
 */

/**
 * The persisted record.
 * @typedef {{
 *   schemaVersion: number,
 *   profile: string,
 *   plugins: PluginRow[],
 *   disabled: DisabledEntry[],
 *   unsupported: UnsupportedEntry[],
 * }} StartupCheckRecord
 */

/**
 * One read profile manifest: a readable manifest (`ok`), no manifest at that
 * directory (`missing`), or one that cannot be read or parsed (`unreadable`).
 * @typedef {{ kind: 'ok', manifest: Record<string, unknown> }
 *   | { kind: 'missing' }
 *   | { kind: 'unreadable', detail: string }} ProfileManifestRead
 */

/**
 * The record's read result: a valid record (`ok`), no record yet (`absent`), or
 * a record that cannot be used (`invalid`, with the named reason).
 * @typedef {{ kind: 'ok', record: StartupCheckRecord }
 *   | { kind: 'absent' }
 *   | { kind: 'invalid', detail: string }} RecordRead
 */

/**
 * The generator's own-version record as read: the version each own member's
 * package declared when the profile was generated (`ok`), no record at all
 * (`absent`), or one that cannot be used (`invalid`, with the named reason).
 * @typedef {{ kind: 'ok', versions: Record<string, string> }
 *   | { kind: 'absent' }
 *   | { kind: 'invalid', detail: string }} OwnVersionsRead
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
 * @returns the read result.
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
 * Write a profile manifest atomically: a reader sees the previous file or the
 * new one, never a partial write. The file's mode is preserved.
 * @param profileDir - the absolute profile directory.
 * @param manifest - the manifest value to persist.
 */
export function writeProfileManifest(profileDir, manifest) {
  const path = join(profileDir, 'package.json');
  const mode = existsSync(path) ? statSync(path).mode & 0o777 : 0o600;
  const temporary = `${path}.uniterra-startup-check.tmp`;
  writeFileSync(temporary, `${JSON.stringify(manifest, undefined, 2)}\n`, { mode });
  renameSync(temporary, path);
}

/**
 * The profile's ordered bundle selection.
 * @param manifest - the profile manifest.
 * @returns the selected bundle names; empty when the field is absent or malformed.
 */
export function selectionOf(manifest) {
  const bundles = manifest.dsh?.profile?.bundles;
  return Array.isArray(bundles) ? bundles.filter((name) => typeof name === 'string') : [];
}

/**
 * The profile manifest with a replaced selection, preserving every other field.
 * @param manifest - the profile manifest.
 * @param bundles - the ordered selection.
 * @returns the updated manifest.
 */
export function withSelection(manifest, bundles) {
  const dsh = isPlainObject(manifest.dsh) ? manifest.dsh : {};
  const profile = isPlainObject(dsh.profile) ? dsh.profile : {};
  return { ...manifest, dsh: { ...dsh, profile: { ...profile, bundles: [...bundles] } } };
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
 * Read the generator's record of the own members' versions, without trusting its
 * fields. A member the record does not name is the not-built state: the
 * generator leaves an own member out when this tree carries no package for it,
 * and such a member is also absent from disk, which the presence check already
 * refuses. It is not read as a version mismatch here.
 * @param manifest - the profile manifest.
 * @returns the own-version read result.
 */
export function ownVersionsOf(manifest) {
  const uniterra = manifest.uniterra;
  if (!isPlainObject(uniterra) || uniterra[OWN_VERSIONS_FIELD] === undefined)
    return { kind: 'absent' };
  const declared = uniterra[OWN_VERSIONS_FIELD];
  if (!isPlainObject(declared)) {
    return {
      kind: 'invalid',
      detail: `uniterra.${OWN_VERSIONS_FIELD} must be a JSON object mapping an own member's bundle name to the version its package declared`,
    };
  }
  /** @type {Record<string, string>} */
  const versions = {};
  for (const [bundle, version] of Object.entries(declared)) {
    if (typeof version !== 'string' || version.trim() === '') {
      return {
        kind: 'invalid',
        detail: `uniterra.${OWN_VERSIONS_FIELD}[${JSON.stringify(bundle)}] must be a non-empty version string, got ${JSON.stringify(version)}`,
      };
    }
    versions[bundle] = version;
  }
  return { kind: 'ok', versions };
}

/**
 * Read the check's record from a profile manifest without trusting its fields.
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
      detail: `uniterra.${RECORD_FIELD}.schemaVersion must be ${String(RECORD_SCHEMA_VERSION)}, not ${foundVersion}: the saved settings were written by a different version of this product`,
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
 * The profile manifest with the check's record replaced, preserving the rest of
 * the `uniterra` metadata the profile generator wrote.
 * @param manifest - the profile manifest.
 * @param record - the record to persist.
 * @returns the updated manifest.
 */
export function withRecord(manifest, record) {
  const uniterra = isPlainObject(manifest.uniterra) ? manifest.uniterra : {};
  return { ...manifest, uniterra: { ...uniterra, [RECORD_FIELD]: record } };
}
