/**
 * Putting one declared member on a machine, exactly as the sample describes it.
 *
 * A member is placed from one of three sources:
 *
 *   installation  the installed DeepSeek Harness carries it; nothing is placed.
 *   tree          this repository carries the package: it is copied into the
 *                 profile's `node_modules`, so a sample can remove a file from it
 *                 without touching the repository.
 *   synthetic     neither carries it: a stand-in package is written with the
 *                 declared name and version and a bundle patch with no rows. A
 *                 stand-in can be judged (presence, version, declarations) but it
 *                 contributes no plugins, so it is never the real plugin.
 *
 * After placement a sample may change one member's declared requirements (the
 * conflict the check judges) and remove files from it (the missing file the flow
 * observes). The bench touches nothing outside the machine.
 */

import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ownPackageDir } from './bundled-manifest.mjs';
import { fault } from './fault.mjs';

/** The directory a profile resolves its declared packages from. */
const modulesDirName = 'node_modules';

/** The bundle patch a stand-in contributes: no rows, so it adds no plugin. */
const emptyBundlePatch = '[]\n';

/**
 * The path one bundle must be reachable from inside a profile.
 * @param profileDir - the absolute profile directory.
 * @param bundle - the bundle package name, possibly scoped.
 * @returns the absolute package path under the profile's `node_modules`.
 */
export function packagePath(profileDir, bundle) {
  return join(profileDir, modulesDirName, ...bundle.split('/'));
}

/**
 * Remove one member from a machine: its package path only.
 * @param profileDir - the absolute profile directory.
 * @param bundle - the bundle package name.
 * @returns whether a path was removed.
 */
export function removeMember(profileDir, bundle) {
  const path = packagePath(profileDir, bundle);
  if (lstatSync(path, { throwIfNoEntry: false }) === undefined) return false;
  // `rmSync` unlinks a symlink itself and removes the link, not the package it
  // pointed at; a copied directory is removed whole.
  rmSync(path, { recursive: true, force: true });
  return true;
}

/**
 * Write the stand-in package a member gets when neither the installation nor
 * this tree carries it.
 * @param dir - the absolute package directory to create.
 * @param entry - the normalised member entry.
 */
function writeStandInPackage(dir, entry) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'cordis.patch.yml'), emptyBundlePatch);
  writeFileSync(join(dir, 'index.js'), 'export const name = ' + JSON.stringify(entry.bundle) + '\n');
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify(
      {
        name: entry.bundle,
        version: entry.version,
        private: true,
        type: 'module',
        main: 'index.js',
        dsh: { bundle: { patch: './cordis.patch.yml' } },
      },
      undefined,
      2,
    ) + '\n',
  );
}

/**
 * The `package.json` of a placed package.
 * @param dir - the absolute package directory.
 * @returns the parsed manifest.
 */
function readPlacedPackage(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  } catch (error) {
    throw fault('placement-unreadable', 'the placed package at ' + dir + ' has no readable package.json', {
      message: error.message,
    });
  }
}

/**
 * Write the `package.json` of a placed package back.
 * @param dir - the absolute package directory.
 * @param manifest - the manifest to write.
 */
function writePlacedPackage(dir, manifest) {
  writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest, undefined, 2) + '\n');
}

/**
 * Place one member on a machine.
 * @param profileDir - the absolute profile directory.
 * @param entry - the normalised member entry.
 * @returns {{ bundle: string, origin: string, placedFrom: string, version: string | null,
 *   present: boolean, composed: boolean, removedFiles: string[], declares: object,
 *   note?: string }} what the machine now holds for this member.
 */
export function placeMember(profileDir, entry) {
  const path = packagePath(profileDir, entry.bundle);
  if (!entry.present) {
    const removed = removeMember(profileDir, entry.bundle);
    return {
      bundle: entry.bundle,
      origin: entry.origin,
      placedFrom: 'absent',
      version: entry.version ?? null,
      present: false,
      composed: entry.composed,
      removedFiles: [],
      declares: {},
      note: removed ? 'removed from the profile' : 'was not on the machine',
    };
  }
  if (entry.source === 'installation') {
    return {
      bundle: entry.bundle,
      origin: entry.origin,
      placedFrom: 'installation',
      version: entry.version ?? null,
      present: true,
      composed: entry.composed,
      removedFiles: [],
      declares: {},
      note: 'carried by the installed DeepSeek Harness; nothing is placed',
    };
  }
  if (entry.linked) {
    // The judge is linked from the tree, never copied: it finds the bundled
    // manifest by searching above its own module directory, and a copy would
    // move that search into the scratch machine and lose the authority.
    const from = ownPackageDir(entry.bundle);
    if (entry.source !== 'tree' || from === undefined) {
      throw fault('impossible-placement', 'the member that judges the start (' + JSON.stringify(entry.bundle) + ') is carried by this tree and is linked from it; a stand-in cannot judge');
    }
    if (entry.removeFiles.length > 0 || Object.keys(entry.declares).length > 0) {
      throw fault(
        'impossible-placement',
        'the sample changes the files or the declared requirements of ' + JSON.stringify(entry.bundle) + ', which is the member that judges the start: it is linked from this tree so the bundled manifest it reads stays the application\'s, and a mutated copy would judge a different tree. Name its whole absence instead (set.absent)',
        { bundle: entry.bundle },
      );
    }
    if (entry.version !== undefined) {
      throw fault('impossible-placement', 'the sample names a version for ' + JSON.stringify(entry.bundle) + ', which is linked from this tree and carries its own version');
    }
    removeMember(profileDir, entry.bundle);
    mkdirSync(dirname(path), { recursive: true });
    symlinkSync(from, path);
    const linked = readPlacedPackage(from);
    return {
      bundle: entry.bundle,
      origin: entry.origin,
      placedFrom: 'tree-link',
      version: typeof linked.version === 'string' ? linked.version : null,
      present: true,
      composed: entry.composed,
      removedFiles: [],
      declares: {},
      note: 'linked from this tree, as the installer links it, so the bundled manifest it reads stays the application\'s',
    };
  }
  if (entry.source === 'tree') {
    const from = ownPackageDir(entry.bundle);
    if (from === undefined) {
      throw fault('impossible-placement', 'this tree does not carry ' + JSON.stringify(entry.bundle) + ', so it cannot be placed from the tree');
    }
    removeMember(profileDir, entry.bundle);
    mkdirSync(dirname(path), { recursive: true });
    cpSync(from, path, { recursive: true });
  } else {
    if (!existsSync(path)) mkdirSync(path, { recursive: true });
    writeStandInPackage(path, entry);
  }
  const note = entry.source === 'synthetic'
    ? (entry.origin === 'own'
      ? 'this tree does not carry the package; the stand-in declares its name and version and contributes no plugin rows'
      : 'the pinned package is not in this tree; the stand-in declares the pinned name and version and contributes no plugin rows')
    : undefined;
  if (entry.version !== undefined) {
    const manifest = readPlacedPackage(path);
    manifest.version = entry.version;
    writePlacedPackage(path, manifest);
  }
  for (const [field, requirements] of Object.entries(entry.declares)) {
    const manifest = readPlacedPackage(path);
    manifest[field] = { ...(typeof manifest[field] === 'object' && manifest[field] !== null ? manifest[field] : {}), ...requirements };
    writePlacedPackage(path, manifest);
  }
  for (const file of entry.removeFiles) {
    const target = join(path, file);
    if (!existsSync(target)) {
      throw fault(
        'impossible-placement',
        'the sample removes ' + JSON.stringify(file) + ' from ' + JSON.stringify(entry.bundle) + ', but the placed package does not hold it',
        { bundle: entry.bundle, file, path },
      );
    }
    rmSync(target, { recursive: true, force: true });
  }
  const placed = readPlacedPackage(path);
  return {
    bundle: entry.bundle,
    origin: entry.origin,
    placedFrom: entry.source,
    version: typeof placed.version === 'string' ? placed.version : null,
    present: true,
    composed: entry.composed,
    removedFiles: [...entry.removeFiles],
    declares: entry.declares,
    ...(note === undefined ? {} : { note }),
  };
}
