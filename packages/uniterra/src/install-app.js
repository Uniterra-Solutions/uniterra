/**
 * Installing the published application where macOS launches it from.
 *
 * A published bundle in the checkout is not a desktop application the system can
 * start: it lives under the vendored tree's build output, its registration is the
 * one the build produced, and a Finder search would not find it. This module
 * copies the published bundle into the user's applications directory, registers
 * that copy with LaunchServices, and removes the development bundle an earlier
 * delivery staged there.
 *
 * A bundle at the destination that is not this product's is never replaced: the
 * product owns exactly one identifier, and anything else at that path belongs to
 * someone else. That refusal is the only thing here that can stop an install.
 *
 * A destination that is not a bundle at all is a different thing: no other
 * product can launch from it, and this product's own interrupted replacement can
 * leave exactly that. It is reported as damaged, not as foreign, so the verb can
 * put a fresh copy there instead of refusing forever.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { writeAppRecord } from './app-record.js';
import {
  APPLICATIONS_DIRECTORY_NAME,
  INSTALLED_APP_NAME,
  LEGACY_APP_NAMES,
  LEGACY_IDENTIFIER_PREFIX,
  PRODUCT_IDENTIFIER,
} from './brand.js';
import { bundleFacts } from './bundle.js';

/** Where the system keeps the tool that copies a bundle with its metadata intact. */
const DITTO = '/usr/bin/ditto';

/** Where the system keeps the LaunchServices registration tool. */
const LSREGISTER =
  '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';

/** Where the system keeps the process table search. */
const PGREP = '/usr/bin/pgrep';

/**
 * The directory this user's applications live in.
 * @param base - the user's home.
 * @returns the absolute directory.
 */
export function applicationsDirectory(base = homedir()) {
  return join(base, APPLICATIONS_DIRECTORY_NAME);
}

/**
 * The path the product's application is installed at.
 * @param base - the user's home.
 * @returns the absolute `.app` path.
 */
export function installedAppPath(base = homedir()) {
  return join(applicationsDirectory(base), INSTALLED_APP_NAME);
}

/**
 * Register one bundle with LaunchServices, so Finder and Spotlight find it.
 * @param appPath - the installed `.app` directory.
 * @returns why the registration failed, or undefined when it succeeded.
 */
function registerBundle(appPath) {
  const outcome = spawnSync(LSREGISTER, ['-f', appPath], { encoding: 'utf8' });
  if (outcome.error !== undefined) return outcome.error.message;
  if (outcome.status !== 0)
    return outcome.stderr.trim() === '' ? `exit ${String(outcome.status)}` : outcome.stderr.trim();
  return undefined;
}

/**
 * Remove one bundle's LaunchServices registration.
 * @param appPath - the `.app` directory that no longer exists.
 */
function unregisterBundle(appPath) {
  spawnSync(LSREGISTER, ['-u', appPath], { encoding: 'utf8' });
}

/**
 * Whether the identifier a bundle carries is a development bundle this product
 * staged before it packaged a real application.
 * @param identifier - the bundle's identifier.
 * @returns whether the identifier belongs to that staging.
 */
function isLegacyIdentifier(identifier) {
  return identifier.startsWith(LEGACY_IDENTIFIER_PREFIX);
}

/**
 * Whether a copy of this product's application is installed and current.
 * @param options.record - the application record, or undefined when nothing was published.
 * @param options.recordPath - where the record lives, for the refusal sentence.
 * @param options.destination - the path an installed copy would occupy.
 * @returns the verdict: whether a current copy is installed, whether the path
 *   holds another product's readable bundle, and whether what is there is not a
 *   bundle at all (a damaged copy this product may replace).
 */
export function installedAppState({ record, recordPath, destination }) {
  // The path a person reads, under a name that does not repeat a word this
  // product keeps to itself.
  const noteAt = recordPath;
  if (record === undefined)
    return {
      installed: false,
      foreign: false,
      damaged: false,
      detail: `no published application has been saved on this machine yet (this product would save that note at ${noteAt})`,
    };
  if (!existsSync(destination))
    return {
      installed: false,
      foreign: false,
      damaged: false,
      detail: `no application is installed at ${destination}`,
    };
  const read = bundleFacts(destination);
  if (!read.ok) {
    // No Info.plist means nothing can launch from the path. It might be a
    // half-removed copy of this product or an unrelated directory; either way
    // it is not another product's application, so the foreign refusal does not
    // apply and the verb may put a fresh copy in its place.
    return { installed: false, foreign: false, damaged: true, detail: read.detail };
  }
  if (read.facts.identifier !== PRODUCT_IDENTIFIER) {
    return {
      installed: false,
      foreign: true,
      damaged: false,
      detail: `the bundle at ${destination} carries ${read.facts.identifier === '' ? 'no identifier' : read.facts.identifier}, not ${PRODUCT_IDENTIFIER}`,
    };
  }
  if (record.installedPath !== destination || record.installedFrom !== record.publishedAt) {
    return {
      installed: false,
      foreign: false,
      damaged: false,
      detail: `the copy at ${destination} was installed from another publication`,
    };
  }
  return {
    installed: true,
    foreign: false,
    damaged: false,
    detail: `the application is installed at ${destination}`,
  };
}

/**
 * Copy the published application into place and register it.
 *
 * The copy is staged beside the destination; the destination is then renamed
 * aside, the staging renamed into its name, and only then is the old copy
 * removed. A failed or interrupted copy therefore leaves either the previous
 * installation in place or the complete new one — never a half-deleted
 * directory under the name the Finder opens.
 * @param options.publishedPath - the application the packaging run produced.
 * @param options.destination - the path to install at.
 * @param options.recordPath - the application record to update.
 * @param options.record - the record as published.
 * @returns the outcome; a refusal names why nothing was replaced.
 */
export function installApplication({ publishedPath, destination, recordPath, record }) {
  mkdirSync(dirname(destination), { recursive: true });
  const staging = `${destination}.installing`;
  const previous = `${destination}.previous-${String(process.pid)}`;
  rmSync(staging, { recursive: true, force: true });
  rmSync(previous, { recursive: true, force: true });
  const copy = spawnSync(DITTO, [publishedPath, staging], { encoding: 'utf8' });
  if (copy.error !== undefined || copy.status !== 0) {
    rmSync(staging, { recursive: true, force: true });
    const detail = copy.error !== undefined ? copy.error.message : copy.stderr.trim();
    return {
      ok: false,
      reason: 'app-missing',
      detail: `the application could not be copied to ${staging}${detail === '' ? '' : ` (${detail})`}`,
    };
  }
  // Move the old copy aside instead of deleting it in place. The old name and
  // the new copy never coexist as a partial tree: a deletion that fails or is
  // interrupted cannot consume the installation before its replacement exists.
  let moved = false;
  if (existsSync(destination)) {
    try {
      renameSync(destination, previous);
      moved = true;
    } catch (error) {
      rmSync(staging, { recursive: true, force: true });
      return {
        ok: false,
        reason: 'app-missing',
        detail: `the application at ${destination} could not be moved aside, so it was left in place (${error?.message ?? String(error)})`,
      };
    }
  }
  try {
    renameSync(staging, destination);
  } catch (error) {
    if (moved) {
      try {
        renameSync(previous, destination);
      } catch {
        // The old copy keeps its aside name; the refusal below still says that
        // nothing was installed, and the path is not a half-deleted application.
      }
    }
    rmSync(staging, { recursive: true, force: true });
    return {
      ok: false,
      reason: 'app-missing',
      detail: `the application could not be moved into ${destination} (${error?.message ?? String(error)})`,
    };
  }
  if (moved) {
    try {
      rmSync(previous, { recursive: true, force: true });
    } catch {
      // The copy is installed; a leftover aside directory is harmless and its
      // name says what it is.
    }
  }
  const unregistered = registerBundle(destination);
  try {
    writeAppRecord(recordPath, {
      ...record,
      installedPath: destination,
      installedFrom: record.publishedAt,
    });
  } catch (error) {
    return {
      ok: false,
      reason: 'app-missing',
      detail: `the application was installed at ${destination} but the note saying so could not be updated (${error?.message ?? String(error)})`,
    };
  }
  return {
    ok: true,
    detail: `installed ${destination}${unregistered === undefined ? '' : ` (LaunchServices reported: ${unregistered})`}`,
  };
}

/**
 * Remove the installed application and its registration.
 * @param options.destination - the installed `.app` path.
 * @returns whether a copy was removed, and any refusal.
 */
export function removeApplication({ destination }) {
  if (!existsSync(destination))
    return { ok: true, removed: false, detail: `no application is installed at ${destination}` };
  const read = bundleFacts(destination);
  if (!read.ok)
    return { ok: false, removed: false, reason: 'foreign-application', detail: read.detail };
  if (read.facts.identifier !== PRODUCT_IDENTIFIER) {
    return {
      ok: false,
      removed: false,
      reason: 'foreign-application',
      detail: `the bundle at ${destination} carries ${read.facts.identifier === '' ? 'no identifier' : read.facts.identifier}, not ${PRODUCT_IDENTIFIER}; it was left alone`,
    };
  }
  rmSync(destination, { recursive: true, force: true });
  unregisterBundle(destination);
  return { ok: true, removed: true, detail: `removed ${destination}` };
}

/**
 * Remove the development bundles an earlier delivery staged here.
 *
 * Only a bundle whose identifier is that staging is removed: everything else in
 * the applications directory belongs to the user, including another application
 * the same vendor published.
 * @param options.base - the user's home.
 * @returns one line per path it kept and per path it could not remove.
 */
export function removeLegacyApplications({ base = homedir() } = {}) {
  const notes = [];
  for (const name of LEGACY_APP_NAMES) {
    const path = join(applicationsDirectory(base), name);
    if (!existsSync(path)) continue;
    const read = bundleFacts(path);
    if (!read.ok) {
      notes.push({ removed: false, detail: `left ${path} alone: ${read.detail}` });
      continue;
    }
    if (!isLegacyIdentifier(read.facts.identifier)) {
      notes.push({
        removed: false,
        detail: `left ${path} alone: it is ${read.facts.identifier === '' ? 'not a bundle this product staged' : read.facts.identifier}`,
      });
      continue;
    }
    rmSync(path, { recursive: true, force: true });
    unregisterBundle(path);
    notes.push({ removed: true, detail: `removed the development bundle ${path}` });
  }
  return notes;
}

/**
 * Whether this product's installed application is running.
 *
 * The search is by executable path, so it answers for the installed copy only;
 * a development launch from a checkout has a different executable and is not
 * evidence that the product is open.
 * @param destination - the installed `.app` path.
 * @returns whether a process runs from that bundle.
 */
export function runningApplication(destination) {
  const pattern = `${join(destination, 'Contents', 'MacOS')}/`.replace(
    /[.*+?^${}()|[\]\\]/g,
    '\\$&',
  );
  const outcome = spawnSync(PGREP, ['-f', pattern], { encoding: 'utf8' });
  return outcome.status === 0 && outcome.stdout.trim() !== '';
}
