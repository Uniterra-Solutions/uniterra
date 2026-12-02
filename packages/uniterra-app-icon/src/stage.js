/**
 * Staging the product's app icon into the desktop application the verb is about
 * to launch.
 *
 * The launcher creates its development application bundle by copying the
 * installed Electron package's `Electron.app` and signing the copy. That copy is
 * where the platform reads the application's icon from, so this module stages
 * the product's mark into two places, before the launcher runs:
 *
 *   1. the installed template's icon file — so every bundle the launcher creates
 *      from now on is born with the product's icon, including the first one this
 *      build ever launches;
 *   2. a development application bundle already on disk that carries another
 *      icon — removed, because the launcher only recreates that bundle when its
 *      identity record is missing, and only a fresh copy picks up the patched
 *      template. The launcher recreates it, signs it and registers it itself.
 *
 * The icon file's *name* is read from each bundle's `Info.plist` rather than
 * assumed, so an Electron release that renames its icon is followed instead of
 * silently missed. Nothing is written when the bytes already match, and no file
 * outside the two paths above is touched: the vendored tree's tracked files stay
 * as the pin left them.
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** This package's own directory: the icon sits beside it. */
const HERE = dirname(fileURLToPath(import.meta.url))

/** The icon this bundle ships. */
const ICON_PATH = join(HERE, '..', 'assets', 'uniterra.icns')

/** The vendored tree inside a checkout. */
const VENDORED = join('vendor', 'dsh-harness')

/** The vendored desktop package whose installed `electron` is the template. */
const DESKTOP = join('apps', 'desktop')

/** The development application bundle the launcher creates from that template. */
const DEVELOPMENT = join('.desktop-build', 'development', 'Harness Dev.app')

/**
 * Describe a thrown value as one line, without a stack.
 * @param error - the thrown value.
 * @returns its message.
 */
function describe(error) {
  if (error instanceof Error) return error.message
  return String(error)
}

/**
 * A byte string's SHA-256.
 * @param bytes - the file's contents.
 * @returns its hex digest.
 */
function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

/**
 * The icon file name an application bundle names in its `Info.plist`.
 *
 * `CFBundleIconFile` may omit the `.icns` suffix; macOS appends it, so this does
 * too. A plist without the key is a refusal: without it the bundle does not say
 * which file its icon is, and guessing would stage the icon where nothing reads
 * it.
 * @param plistPath - the bundle's absolute `Contents/Info.plist`.
 * @returns the file name inside `Contents/Resources`.
 */
function iconFileNameOf(plistPath) {
  let name
  try {
    name = execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleIconFile', 'raw', '-o', '-', plistPath], { encoding: 'utf8' }).trim()
  } catch (error) {
    throw new Error(`cannot read CFBundleIconFile from ${plistPath} (${describe(error)})`)
  }
  if (name === '') throw new Error(`the application bundle at ${plistPath} names no icon file`)
  return name.endsWith('.icns') ? name : `${name}.icns`
}

/**
 * The Electron template a checkout's launcher copies its application bundle from.
 *
 * The vendored launcher resolves the installed `electron` package's executable
 * and takes the `.app` around it, so this resolves the same way: the package's
 * own module is asked for the executable path, and the bundle is its enclosing
 * directory. A checkout whose vendored desktop is absent, uninstalled or not an
 * application bundle is refused by name.
 * @param vendoredRoot - absolute path of the checkout's `vendor/dsh-harness`.
 * @returns the template's absolute path.
 */
function templateAppOf(vendoredRoot) {
  const desktopManifest = join(vendoredRoot, DESKTOP, 'package.json')
  if (!existsSync(desktopManifest)) {
    throw new Error(`the checkout carries no vendored desktop at ${desktopManifest}`)
  }
  let executable
  try {
    executable = createRequire(desktopManifest)('electron')
  } catch (error) {
    throw new Error(`the vendored desktop's electron package is not installed, resolved from ${desktopManifest} (${describe(error)})`)
  }
  if (typeof executable !== 'string' || executable === '') {
    throw new Error(`the electron package resolved from ${desktopManifest} did not name an executable`)
  }
  const template = dirname(dirname(dirname(executable)))
  const plist = join(template, 'Contents', 'Info.plist')
  if (!existsSync(plist)) {
    throw new Error(`the Electron template resolved from ${desktopManifest} is not an application bundle (no ${plist})`)
  }
  return template
}

/**
 * Whether an application bundle's icon file carries these bytes.
 *
 * A bundle that names no readable icon file is reported as not carrying them, so
 * it is recreated rather than left alone; the caller owns what to do about it.
 * @param bundle - the bundle's absolute path.
 * @param bytes - the icon bytes to compare against.
 * @returns whether the bundle's own icon file is byte-identical.
 */
function carriesIcon(bundle, bytes) {
  try {
    const plist = join(bundle, 'Contents', 'Info.plist')
    const file = join(bundle, 'Contents', 'Resources', iconFileNameOf(plist))
    return existsSync(file) && digest(readFileSync(file)) === digest(bytes)
  } catch {
    return false
  }
}

/**
 * Stage the product's icon for the checkout the verb is about to launch.
 * @param options - the staging request.
 * @param options.repositoryRoot - absolute path of the checkout whose desktop is
 *   about to be launched.
 * @returns `{ changed, detail }` — whether anything was written or removed, and
 *   the one-line description of what the leave-behind is.
 */
export function stage({ repositoryRoot } = {}) {
  if (typeof repositoryRoot !== 'string' || repositoryRoot === '') {
    throw new Error('stage needs the absolute path of the checkout whose desktop is about to be launched')
  }
  if (process.platform !== 'darwin') {
    throw new Error(`this platform (${process.platform}) launches the desktop from a bare Electron executable, so there is no application bundle to stage an icon into`)
  }
  let icon
  try {
    icon = readFileSync(ICON_PATH)
  } catch (error) {
    throw new Error(`this bundle's icon is missing at ${ICON_PATH} (${describe(error)})`)
  }

  const vendoredRoot = join(repositoryRoot, VENDORED)
  const template = templateAppOf(vendoredRoot)
  const templateIcon = join(template, 'Contents', 'Resources', iconFileNameOf(join(template, 'Contents', 'Info.plist')))
  const changes = []

  if (!carriesIcon(template, icon)) {
    try {
      // Unlink first: the installed package's files are shared with the package
      // store, and writing through the link would change the store's copy too.
      rmSync(templateIcon, { force: true })
      writeFileSync(templateIcon, icon)
    } catch (error) {
      throw new Error(`cannot write the icon into the Electron template at ${templateIcon} (${describe(error)})`)
    }
    changes.push(`patched the Electron template at ${templateIcon}`)
  }

  const development = join(vendoredRoot, DESKTOP, DEVELOPMENT)
  if (existsSync(development) && !carriesIcon(development, icon)) {
    try {
      rmSync(development, { recursive: true, force: true })
    } catch (error) {
      throw new Error(`cannot remove the development application bundle at ${development} so the launcher recreates it with this bundle's icon (${describe(error)})`)
    }
    changes.push(`removed the development application bundle at ${development}`)
  }

  if (changes.length === 0) {
    return {
      changed: false,
      detail: `the desktop application already carries this bundle's icon (template ${template})`,
    }
  }
  return { changed: true, detail: changes.join('; ') }
}
