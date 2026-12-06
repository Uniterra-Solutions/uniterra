/**
 * Reading an application bundle's own declaration of what it is.
 *
 * A packaged application answers "which product are you" from its `Info.plist`:
 * the identifier LaunchServices registers, the name the Finder shows, the
 * version a record carries. The product verifies the bundle it packaged and the
 * copy it installed with the same reader, so neither can pass by being merely
 * present on disk.
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Where the system keeps the property-list reader. */
const PLUTIL = '/usr/bin/plutil';

/**
 * What a bundle declares about itself.
 * @typedef {{
 *   identifier: string,
 *   name: string,
 *   displayName: string,
 *   version: string,
 *   executable: string,
 * }} BundleFacts
 */

/**
 * Read one application bundle's `Info.plist`.
 * @param appPath - the `.app` directory.
 * @returns the facts, or why the bundle could not be read.
 */
export function bundleFacts(appPath) {
  const info = join(appPath, 'Contents', 'Info.plist');
  if (!existsSync(info)) return { ok: false, detail: `no Info.plist at ${info}` };
  const outcome = spawnSync(PLUTIL, ['-convert', 'json', '-o', '-', info], { encoding: 'utf8' });
  if (outcome.error !== undefined) {
    return {
      ok: false,
      detail: `the bundle at ${appPath} could not be read (${outcome.error.message})`,
    };
  }
  if (outcome.status !== 0) {
    return {
      ok: false,
      detail: `the bundle at ${appPath} has an unreadable Info.plist (${outcome.stderr.trim()})`,
    };
  }
  let parsed;
  try {
    parsed = JSON.parse(outcome.stdout);
  } catch (error) {
    return {
      ok: false,
      detail: `the bundle at ${appPath} has an Info.plist that is not JSON (${String(error)})`,
    };
  }
  const text = (field) => (typeof parsed[field] === 'string' ? parsed[field] : '');
  return {
    ok: true,
    facts: {
      identifier: text('CFBundleIdentifier'),
      name: text('CFBundleName'),
      displayName: text('CFBundleDisplayName'),
      version: text('CFBundleShortVersionString'),
      executable: text('CFBundleExecutable'),
    },
  };
}

/**
 * The executable a bundle's own declaration names.
 * @param appPath - the `.app` directory.
 * @param facts - the bundle's facts.
 * @returns the absolute executable path.
 */
export function bundleExecutablePath(appPath, facts) {
  return join(appPath, 'Contents', 'MacOS', facts.executable);
}

/**
 * A digest of the shell bundle a packaging run would package.
 *
 * The application is a compiled artifact of this checkout, so a shell change that
 * keeps the same version still has to be repackaged. Hash the entry the launch
 * loads: it changes whenever the shell does.
 * @param repository - the checkout.
 * @returns the digest, or an empty string when the shell has not been built.
 */
export function shellDigest(repository) {
  try {
    return createHash('sha256').update(readFileSync(repository.artifacts[0])).digest('hex');
  } catch {
    return '';
  }
}

/** Where an Electron packaging run writes the app-side update feed it found. */
const UPDATE_FEED = join('Contents', 'Resources', 'app-update.yml');

/**
 * Whether a packaged bundle carries an app-side update feed.
 *
 * electron-builder writes `app-update.yml` only when the packaging run was given a
 * publish source; the shell it feeds can then check and install updates without
 * this product's CLI. The product is the only update owner, so a bundle that
 * carries the file is refused at publication rather than installed.
 * @param appPath - the `.app` directory.
 * @returns true when the feed file exists.
 */
export function hasUpdateFeed(appPath) {
  return existsSync(join(appPath, UPDATE_FEED));
}
