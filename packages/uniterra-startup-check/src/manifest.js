/**
 * The bundled manifest, `manifests/bundled.json`: the single authority for
 * which bundles are bundled, at which version, for which profile and in which
 * order (written by `scripts/build-bundled.mjs`, which also generates both
 * profiles from it).
 *
 * The check reads the fields it judges and rejects structural damage it cannot
 * judge around; it does not re-police the generator's rules (unknown fields,
 * origin accounting, ordering), which belong to the generator that writes the
 * file.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** The manifest format this reader understands; another number is another format. */
const MANIFEST_SCHEMA_VERSION = 2;

/**
 * One bundled member.
 * @typedef {{
 *   id: string,
 *   bundle: string,
 *   version: string,
 *   origin: 'own' | 'third-party' | 'installation',
 *   order: number,
 *   profiles: string[],
 * }} BundledMember
 */

/**
 * The fields of the manifest this check reads.
 * @typedef {{ profiles: string[], startupCheck: string, members: BundledMember[] }} BundledManifest
 */

/**
 * The result of reading the bundled manifest.
 * @typedef {{ kind: 'ok', manifest: BundledManifest }
 *   | { kind: 'unavailable', detail: string }} BundledManifestRead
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
 * A non-empty string at a named location.
 * @param value - the value.
 * @param where - the location, for the failure message.
 * @returns the string.
 * @throws when the value is not a non-empty string.
 */
function requireString(value, where) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${where} must be a non-empty string, got ${JSON.stringify(value)}`);
  }
  return value;
}

/**
 * Read the bundled manifest.
 * @param path - the manifest's absolute path.
 * @returns the read result; every rejection names the field that caused it.
 */
export function readBundledManifest(path) {
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (error) {
    return { kind: 'unavailable', detail: `${path} cannot be read (${String(error)})` };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return { kind: 'unavailable', detail: `${path} is not valid JSON (${String(error)})` };
  }
  try {
    if (!isPlainObject(parsed)) throw new Error('the manifest must be a JSON object');
    if (parsed.schemaVersion !== MANIFEST_SCHEMA_VERSION) {
      throw new Error(
        `schemaVersion must be ${String(MANIFEST_SCHEMA_VERSION)}, got ${JSON.stringify(parsed.schemaVersion)}`,
      );
    }
    if (!Array.isArray(parsed.profiles) || parsed.profiles.length === 0) {
      throw new Error('"profiles" must list at least one name of a part of this product');
    }
    const profiles = parsed.profiles.map((name, index) =>
      requireString(name, `profiles[${String(index)}]`),
    );
    const startupCheck = requireString(parsed.startupCheck, '"startupCheck"');
    if (!Array.isArray(parsed.members) || parsed.members.length === 0) {
      throw new Error('"members" must be a non-empty list');
    }
    const seenIds = new Set();
    const seenBundles = new Set();
    const seenOrders = new Set();
    const members = parsed.members.map((entry, index) => {
      const at = `members[${String(index)}]`;
      if (!isPlainObject(entry)) throw new Error(`${at} must be a JSON object`);
      const id = requireString(entry.id, `${at}.id`);
      const bundle = requireString(entry.bundle, `${at}.bundle`);
      const version = requireString(entry.version, `${at}.version`);
      if (
        entry.origin !== 'own' &&
        entry.origin !== 'third-party' &&
        entry.origin !== 'installation'
      ) {
        throw new Error(
          `${at}.origin must be "own", "third-party" or "installation", got ${JSON.stringify(entry.origin)}`,
        );
      }
      if (!Number.isInteger(entry.order))
        throw new Error(`${at}.order must be an integer, got ${JSON.stringify(entry.order)}`);
      if (!Array.isArray(entry.profiles) || entry.profiles.length === 0) {
        throw new Error(`${at}.profiles must list at least one name of a part of this product`);
      }
      const memberProfiles = entry.profiles.map((name, position) => {
        if (!profiles.includes(name)) {
          throw new Error(
            `${at}.profiles[${String(position)}] ${JSON.stringify(name)} is not one of the names listed under "profiles"`,
          );
        }
        return name;
      });
      if (seenIds.has(id)) throw new Error(`duplicate member id ${JSON.stringify(id)}`);
      if (seenBundles.has(bundle)) throw new Error(`duplicate bundle ${JSON.stringify(bundle)}`);
      if (seenOrders.has(entry.order))
        throw new Error(`duplicate load order ${String(entry.order)}`);
      seenIds.add(id);
      seenBundles.add(bundle);
      seenOrders.add(entry.order);
      return {
        id,
        bundle,
        version,
        origin: entry.origin,
        order: entry.order,
        profiles: memberProfiles,
      };
    });
    if (!members.some((member) => member.id === startupCheck)) {
      throw new Error(`"startupCheck" ${JSON.stringify(startupCheck)} names no member`);
    }
    return { kind: 'ok', manifest: { profiles, startupCheck, members } };
  } catch (error) {
    return {
      kind: 'unavailable',
      detail: `${path} is not a usable bundled manifest: ${error.message}`,
    };
  }
}

/**
 * Find the nearest `manifests/bundled.json` above a directory.
 * @param startDirs - directories to search upward from, highest precedence first.
 * @returns the manifest path, or undefined when no ancestor carries one.
 */
export function locateBundledManifest(startDirs) {
  for (const start of startDirs) {
    let dir = start;
    for (;;) {
      const candidate = join(dir, 'manifests', 'bundled.json');
      if (existsSync(candidate)) return candidate;
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return undefined;
}
