/**
 * The one profile manifest a machine carries: `<home>/profiles/<name>/package.json`.
 *
 * Two readers share this file. The host composes the profile from
 * `dsh.profile.bundles` and installs the packages listed in `dependencies`; the
 * startup check writes `uniterra.startupCheck` into it and the plugin manager
 * reads that record as its only inventory. The bench therefore reads the same
 * file back after a boot — it never writes a plugin's disabled state, because
 * only a boot may produce one.
 *
 * What the bench does write here is the machine's own composition: which members
 * are installed (`dependencies`) and which are selected (`dsh.profile.bundles`).
 * That is what placing a plugin on a machine means, and it is the same pair of
 * writes the installer and the market perform when they install or remove one.
 * `uniterra.startupCheck` is never written by the bench.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fault } from './fault.mjs';

/** The directory holding every profile (app-boot's `PROFILES_DIR`). */
const profilesDirName = 'profiles';

/** The profile manifest filename (app-boot's profile reader). */
const profileManifestFilename = 'package.json';

/**
 * Whether a value is a plain JSON object.
 * @param value - the value.
 * @returns whether it is a non-null, non-array object.
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * One profile's directory inside a home.
 * @param home - the absolute Harness home.
 * @param profile - the profile name.
 * @returns the absolute profile directory.
 */
export function profileDir(home, profile) {
  return join(home, profilesDirName, profile);
}

/**
 * One profile's manifest path.
 * @param home - the absolute Harness home.
 * @param profile - the profile name.
 * @returns the absolute path of `<home>/profiles/<name>/package.json`.
 */
export function profileManifestPath(home, profile) {
  return join(profileDir(home, profile), profileManifestFilename);
}

/**
 * Read one profile manifest as text, for before/after comparison.
 * @param path - the manifest's absolute path.
 * @returns the file's text.
 */
export function readProfileManifestText(path) {
  return readFileSync(path, 'utf8');
}

/**
 * Read one profile manifest.
 * @param path - the manifest's absolute path.
 * @returns the parsed manifest.
 * @throws {import('./fault.mjs').BenchFault} when the manifest is absent or not a JSON object.
 */
export function readProfileManifest(path) {
  if (!existsSync(path)) {
    throw fault('profile-manifest-absent', 'the machine carries no profile manifest at ' + path + ', so no member can be placed on it', {
      path,
    });
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw fault('profile-manifest-unreadable', 'the profile manifest is not valid JSON: ' + path, {
      message: error.message,
    });
  }
  if (!isPlainObject(parsed)) {
    throw fault('profile-manifest-unreadable', 'the profile manifest is not a JSON object: ' + path);
  }
  return parsed;
}

/**
 * Write one profile manifest back.
 * @param path - the manifest's absolute path.
 * @param manifest - the manifest to write.
 */
export function writeProfileManifest(path, manifest) {
  writeFileSync(path, JSON.stringify(manifest, undefined, 2) + '\n');
}

/**
 * The bundle names a profile selects, in load order.
 * @param manifest - the profile manifest.
 * @returns a copy of `dsh.profile.bundles`.
 * @throws {import('./fault.mjs').BenchFault} when the field is not a list of names.
 */
export function selectedBundles(manifest) {
  const bundles = manifest?.dsh?.profile?.bundles;
  if (!Array.isArray(bundles) || !bundles.every(name => typeof name === 'string' && name !== '')) {
    throw fault('profile-manifest-unreadable', 'the profile manifest declares no usable "dsh.profile.bundles" list');
  }
  return [...bundles];
}

/**
 * Replace the bundle names a profile selects.
 * @param manifest - the profile manifest to mutate.
 * @param bundles - the names to select, in load order.
 */
export function selectBundles(manifest, bundles) {
  manifest.dsh = { ...manifest.dsh, profile: { ...manifest.dsh?.profile, bundles: [...bundles] } };
}

/**
 * The dependency map of a profile, as a mutable copy.
 * @param manifest - the profile manifest.
 * @returns the declared dependencies (an empty object when the field is absent).
 * @throws {import('./fault.mjs').BenchFault} when the field is not an object.
 */
export function readDependencies(manifest) {
  if (manifest.dependencies === undefined) return {};
  if (!isPlainObject(manifest.dependencies)) {
    throw fault('profile-manifest-unreadable', 'the profile manifest declares "dependencies" as ' + JSON.stringify(manifest.dependencies));
  }
  return { ...manifest.dependencies };
}

/**
 * Replace the dependency map of a profile.
 * @param manifest - the profile manifest to mutate.
 * @param dependencies - the dependency map to write.
 */
export function writeDependencies(manifest, dependencies) {
  manifest.dependencies = { ...dependencies };
}

/**
 * The versions the generator recorded for the members this tree carries, when the
 * profile manifest carries them (`uniterra.ownVersions`, the field
 * `uniterra-startup-check` compares an own member's installed version against).
 * @param manifest - the profile manifest.
 * @returns the map, or `null` when the field is absent.
 * @throws {import('./fault.mjs').BenchFault} when the field is present and is not
 *   a map from bundle name to version: a reader must not report a shape it did not find.
 */
export function ownVersionsOf(manifest) {
  const ownVersions = manifest?.uniterra?.ownVersions;
  if (ownVersions === undefined) return null;
  if (!isPlainObject(ownVersions) || Object.values(ownVersions).some(version => typeof version !== 'string' || version === '')) {
    throw fault(
      'profile-manifest-unreadable',
      'the profile manifest declares "uniterra.ownVersions" as something other than a map from bundle name to version: ' + JSON.stringify(ownVersions),
    );
  }
  return { ...ownVersions };
}

/**
 * The profile manifest as the machine holds it after one boot: the two fields a
 * plugin's installation and selection live in, plus the own-version record when
 * the generator wrote one.
 *
 * This is the read a flow needed the retained machine for: `dsh.profile.bundles`
 * (what the profile selects, in load order) and `dependencies` (what it declares
 * as installed) are what an installation, a removal and a disablement change, and
 * they are read here after the boot rather than re-read by every model.
 * @param options - what to read and where from.
 * @param options.path - the profile manifest's absolute path.
 * @param options.profile - the profile name.
 * @param options.phase - the boot the read follows.
 * @param options.manifest - the already-parsed manifest (the boot's after-state).
 * @returns {{ file: string, source: string, bundles: string[], dependencies: object, ownVersions: object | null }}
 *   the installed profile's declaration.
 * @throws {import('./fault.mjs').BenchFault} when the manifest carries no usable
 *   `dsh.profile.bundles` or `dependencies`: the bench reports what it found, never a default.
 */
export function installedProfileOf({ path, profile, phase, manifest }) {
  return {
    file: path,
    source: 'profiles/' + profile + '/package.json · dsh.profile.bundles, dependencies and uniterra.ownVersions, read after boot ' + phase,
    bundles: selectedBundles(manifest),
    dependencies: readDependencies(manifest),
    ownVersions: ownVersionsOf(manifest),
  };
}
