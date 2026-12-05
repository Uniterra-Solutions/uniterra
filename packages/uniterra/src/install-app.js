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
 */

import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  APPLICATIONS_DIRECTORY_NAME, INSTALLED_APP_NAME, LEGACY_APP_NAMES, LEGACY_IDENTIFIER_PREFIX, PRODUCT_IDENTIFIER,
} from './brand.js'
import { bundleFacts } from './bundle.js'
import { writeAppRecord } from './app-record.js'

/** Where the system keeps the tool that copies a bundle with its metadata intact. */
const DITTO = '/usr/bin/ditto'

/** Where the system keeps the LaunchServices registration tool. */
const LSREGISTER = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister'

/** Where the system keeps the process table search. */
const PGREP = '/usr/bin/pgrep'

/**
 * The directory this user's applications live in.
 * @param base - the user's home.
 * @returns the absolute directory.
 */
export function applicationsDirectory(base = homedir()) {
  return join(base, APPLICATIONS_DIRECTORY_NAME)
}

/**
 * The path the product's application is installed at.
 * @param base - the user's home.
 * @returns the absolute `.app` path.
 */
export function installedAppPath(base = homedir()) {
  return join(applicationsDirectory(base), INSTALLED_APP_NAME)
}

/**
 * Register one bundle with LaunchServices, so Finder and Spotlight find it.
 * @param appPath - the installed `.app` directory.
 * @returns why the registration failed, or undefined when it succeeded.
 */
function registerBundle(appPath) {
  const outcome = spawnSync(LSREGISTER, ['-f', appPath], { encoding: 'utf8' })
  if (outcome.error !== undefined) return outcome.error.message
  if (outcome.status !== 0) return outcome.stderr.trim() === '' ? `exit ${String(outcome.status)}` : outcome.stderr.trim()
  return undefined
}

/**
 * Remove one bundle's LaunchServices registration.
 * @param appPath - the `.app` directory that no longer exists.
 */
function unregisterBundle(appPath) {
  spawnSync(LSREGISTER, ['-u', appPath], { encoding: 'utf8' })
}

/**
 * Whether the identifier a bundle carries is a development bundle this product
 * staged before it packaged a real application.
 * @param identifier - the bundle's identifier.
 * @returns whether the identifier belongs to that staging.
 */
function isLegacyIdentifier(identifier) {
  return identifier.startsWith(LEGACY_IDENTIFIER_PREFIX)
}

/**
 * Whether a copy of this product's application is installed and current.
 * @param options.record - the application record, or undefined when nothing was published.
 * @param options.recordPath - where the record lives, for the refusal sentence.
 * @param options.destination - the path an installed copy would occupy.
 * @returns the verdict, and whether the path holds another product's bundle.
 */
export function installedAppState({ record, recordPath, destination }) {
  if (record === undefined) return { installed: false, foreign: false, detail: `no published application is recorded at ${recordPath}` }
  if (!existsSync(destination)) return { installed: false, foreign: false, detail: `no application is installed at ${destination}` }
  const read = bundleFacts(destination)
  if (!read.ok) return { installed: false, foreign: true, detail: read.detail }
  if (read.facts.identifier !== PRODUCT_IDENTIFIER) {
    return { installed: false, foreign: true, detail: `the bundle at ${destination} carries ${read.facts.identifier === '' ? 'no identifier' : read.facts.identifier}, not ${PRODUCT_IDENTIFIER}` }
  }
  if (record.installedPath !== destination || record.installedFrom !== record.publishedAt) {
    return { installed: false, foreign: false, detail: `the copy at ${destination} was installed from another publication` }
  }
  return { installed: true, foreign: false, detail: `the application is installed at ${destination}` }
}

/**
 * Copy the published application into place and register it.
 *
 * The copy is staged beside the destination and renamed into it, so a failed or
 * interrupted copy leaves the previous installation in place instead of a partial
 * one under the name the Finder opens.
 * @param options.publishedPath - the application the packaging run produced.
 * @param options.destination - the path to install at.
 * @param options.recordPath - the application record to update.
 * @param options.record - the record as published.
 * @returns the outcome; a refusal names why nothing was replaced.
 */
export function installApplication({ publishedPath, destination, recordPath, record }) {
  mkdirSync(dirname(destination), { recursive: true })
  const staging = `${destination}.installing`
  rmSync(staging, { recursive: true, force: true })
  const copy = spawnSync(DITTO, [publishedPath, staging], { encoding: 'utf8' })
  if (copy.error !== undefined || copy.status !== 0) {
    rmSync(staging, { recursive: true, force: true })
    const detail = copy.error !== undefined ? copy.error.message : copy.stderr.trim()
    return { ok: false, reason: 'app-missing', detail: `the application could not be copied to ${staging}${detail === '' ? '' : ` (${detail})`}` }
  }
  try {
    rmSync(destination, { recursive: true, force: true })
    renameSync(staging, destination)
  } catch (error) {
    rmSync(staging, { recursive: true, force: true })
    return { ok: false, reason: 'app-missing', detail: `the application could not be moved into ${destination} (${error?.message ?? String(error)})` }
  }
  const unregistered = registerBundle(destination)
  try {
    writeAppRecord(recordPath, { ...record, installedPath: destination, installedFrom: record.publishedAt })
  } catch (error) {
    return { ok: false, reason: 'app-missing', detail: `the application was installed at ${destination} but its record could not be updated (${error?.message ?? String(error)})` }
  }
  return {
    ok: true,
    detail: `installed ${destination}${unregistered === undefined ? '' : ` (LaunchServices reported: ${unregistered})`}`,
  }
}

/**
 * Remove the installed application and its registration.
 * @param options.destination - the installed `.app` path.
 * @returns whether a copy was removed, and any refusal.
 */
export function removeApplication({ destination }) {
  if (!existsSync(destination)) return { ok: true, removed: false, detail: `no application is installed at ${destination}` }
  const read = bundleFacts(destination)
  if (!read.ok) return { ok: false, removed: false, reason: 'foreign-application', detail: read.detail }
  if (read.facts.identifier !== PRODUCT_IDENTIFIER) {
    return {
      ok: false,
      removed: false,
      reason: 'foreign-application',
      detail: `the bundle at ${destination} carries ${read.facts.identifier === '' ? 'no identifier' : read.facts.identifier}, not ${PRODUCT_IDENTIFIER}; it was left alone`,
    }
  }
  rmSync(destination, { recursive: true, force: true })
  unregisterBundle(destination)
  return { ok: true, removed: true, detail: `removed ${destination}` }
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
  const notes = []
  for (const name of LEGACY_APP_NAMES) {
    const path = join(applicationsDirectory(base), name)
    if (!existsSync(path)) continue
    const read = bundleFacts(path)
    if (!read.ok) {
      notes.push({ removed: false, detail: `left ${path} alone: ${read.detail}` })
      continue
    }
    if (!isLegacyIdentifier(read.facts.identifier)) {
      notes.push({ removed: false, detail: `left ${path} alone: it is ${read.facts.identifier === '' ? 'not a bundle this product staged' : read.facts.identifier}` })
      continue
    }
    rmSync(path, { recursive: true, force: true })
    unregisterBundle(path)
    notes.push({ removed: true, detail: `removed the development bundle ${path}` })
  }
  return notes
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
  const pattern = `${join(destination, 'Contents', 'MacOS')}/`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const outcome = spawnSync(PGREP, ['-f', pattern], { encoding: 'utf8' })
  return outcome.status === 0 && outcome.stdout.trim() !== ''
}
