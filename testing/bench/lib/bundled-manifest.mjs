/**
 * The repository the bench samples: `manifests/bundled.json` (the authority for
 * which bundles are bundled, at which version, for which profile and in which
 * order), the two generated profiles, the packages this tree carries, and the
 * installer.
 *
 * Everything here is read-only input. The bench never writes into the
 * repository: a sample is a machine made under the operating system's temporary
 * directory, and these files are what it is made from.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fault } from './fault.mjs';

/** `testing/bench`, the bench's own directory. */
export const benchDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The repository root: three levels above `testing/bench/lib`. */
export const repoRoot = resolve(benchDir, '..', '..');

/** The workspace members an own bundle is copied or stood in for from. */
export const packagesRoot = join(repoRoot, 'packages');

/** The app's own install path: the one entry point into a Harness home. */
export const installerPath = join(repoRoot, 'scripts', 'install-uniterra.mjs');

/** The single authority for the bundled set. */
export const bundledManifestPath = join(repoRoot, 'manifests', 'bundled.json');

/** The members whose `origin` is `own`, read by the installer from the same manifest. */
const memberOrigins = ['own', 'third-party', 'installation'];

/** One read per process: the tree is read-only while a sample is being taken. */
let cached;

/**
 * Whether a value is a plain JSON object.
 * @param value - the value.
 * @returns whether it is a non-null, non-array object.
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Read and validate the bundled manifest far enough for the bench to place a
 * machine from it. The generator and the check validate it in full; the bench
 * only refuses a manifest it cannot act on.
 * @returns {{ profiles: string[], startupCheck: string, members: {
 *   id: string, bundle: string, version: string, origin: string, order: number, profiles: string[],
 * }[] }} the declared profiles and members.
 * @throws {import('./fault.mjs').BenchFault} when the manifest cannot be read or does not
 *   describe a profile and a member set the bench could place.
 */
export function readBundledManifest() {
  if (cached !== undefined) return cached;
  if (!existsSync(bundledManifestPath)) {
    throw fault('manifest-unusable', 'the bundled manifest is absent: ' + bundledManifestPath + '; no machine can be composed from it');
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(bundledManifestPath, 'utf8'));
  } catch (error) {
    throw fault('manifest-unusable', 'the bundled manifest is not valid JSON: ' + bundledManifestPath, {
      message: error.message,
    });
  }
  if (!isPlainObject(parsed)) {
    throw fault('manifest-unusable', 'the bundled manifest must be a JSON object: ' + bundledManifestPath);
  }
  if (!Array.isArray(parsed.profiles) || parsed.profiles.length === 0 || !parsed.profiles.every(name => typeof name === 'string' && name !== '')) {
    throw fault('manifest-unusable', 'the bundled manifest declares no usable "profiles" list: ' + bundledManifestPath);
  }
  if (typeof parsed.startupCheck !== 'string' || parsed.startupCheck === '') {
    throw fault('manifest-unusable', 'the bundled manifest declares no "startupCheck" member id: ' + bundledManifestPath);
  }
  if (!Array.isArray(parsed.members) || parsed.members.length === 0) {
    throw fault('manifest-unusable', 'the bundled manifest declares no "members": ' + bundledManifestPath);
  }
  const members = parsed.members.map((entry, index) => {
    const at = 'members[' + String(index) + ']';
    if (!isPlainObject(entry)) throw fault('manifest-unusable', 'the bundled manifest ' + at + ' is not an object');
    for (const field of ['id', 'bundle', 'version', 'origin', 'order']) {
      if (typeof entry[field] === 'undefined') {
        throw fault('manifest-unusable', 'the bundled manifest ' + at + ' carries no "' + field + '"');
      }
    }
    if (!memberOrigins.includes(entry.origin)) {
      throw fault('manifest-unusable', 'the bundled manifest ' + at + ' names an origin the bench cannot place: ' + JSON.stringify(entry.origin));
    }
    if (!Number.isInteger(entry.order)) {
      throw fault('manifest-unusable', 'the bundled manifest ' + at + ' has a non-integer "order"');
    }
    if (!Array.isArray(entry.profiles) || entry.profiles.length === 0) {
      throw fault('manifest-unusable', 'the bundled manifest ' + at + ' lists no profiles');
    }
    return {
      id: entry.id,
      bundle: entry.bundle,
      version: entry.version,
      origin: entry.origin,
      // The install spec a third-party member is fetched by when it is not
      // published: `machine.mjs` writes it into the profile it composes, so the
      // sample carries the same dependency string the generator writes.
      spec: entry.spec,
      order: entry.order,
      profiles: [...entry.profiles],
    };
  });
  cached = { profiles: [...parsed.profiles], startupCheck: parsed.startupCheck, members };
  return cached;
}

/**
 * The members of one profile, in load order (the same order the generator and
 * the check use).
 * @param manifest - the read manifest.
 * @param profile - the profile name.
 * @returns the profile's members, ascending by `order`.
 */
export function membersOf(manifest, profile) {
  return manifest.members
    .filter(member => member.profiles.includes(profile))
    .sort((left, right) => left.order - right.order);
}

/**
 * The workspace directory a package of this tree lives at.
 *
 * Resolved by the name the package declares, which is the rule the installer
 * (`ownPackageDirs`) and the generator (`treePackages`) already use: a
 * directory need not be spelled like the package inside it. The published
 * bundle is `@uniterra-solutions/uniterra` and lives at `packages/uniterra`, so
 * a path spelled from the bundle name would find nothing — and a member the
 * bench cannot find is silently stood in for, which is a different machine.
 *
 * @param bundle - the package name, possibly scoped.
 * @returns the absolute directory, or `undefined` when this tree does not carry it.
 */
export function ownPackageDir(bundle) {
  if (!existsSync(packagesRoot)) return undefined;
  for (const entry of readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(packagesRoot, entry.name);
    let name;
    try {
      name = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))?.name;
    } catch {
      continue;
    }
    if (name === bundle) return dir;
  }
  return undefined;
}
