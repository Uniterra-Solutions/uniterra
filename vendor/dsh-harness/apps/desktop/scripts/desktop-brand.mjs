/** The published application identity, read from the packaging environment. */

import { statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * Upstream identity. A packaging run that sets no brand variable publishes the
 * same application the upstream release does, so this module changes who the
 * application is only when a caller says so.
 */
export const UPSTREAM_BRAND = Object.freeze({
  productName: 'DeepSeek Harness',
  appId: 'com.deepseek.harness',
  protocolName: 'DeepSeek Harness',
  schemes: Object.freeze(['dsh']),
})

/** Environment variable that names the published application and its bundle. */
export const BRAND_PRODUCT_NAME_ENV = 'DSH_DESKTOP_BRAND_PRODUCT_NAME'

/** Environment variable that supplies the bundle identifier the unsigned local preset uses. */
export const BRAND_APP_ID_ENV = 'DSH_DESKTOP_BRAND_APP_ID'

/** Environment variable that lists the URL schemes the application registers, comma separated. */
export const BRAND_SCHEMES_ENV = 'DSH_DESKTOP_BRAND_SCHEMES'

/** Environment variable that names the protocol handler in the bundle's registration. */
export const BRAND_PROTOCOL_NAME_ENV = 'DSH_DESKTOP_BRAND_PROTOCOL_NAME'

/** Environment variable that names the macOS application icon, a `.icns` or `.png` file. */
export const BRAND_ICON_ENV = 'DSH_DESKTOP_BRAND_ICON'

/** Environment variable that names the small PNG used for About, Windows and tray artwork. */
export const BRAND_SMALL_ICON_ENV = 'DSH_DESKTOP_BRAND_SMALL_ICON'

/** Environment variable that carries the product version the application presents. */
export const BRAND_PRODUCT_VERSION_ENV = 'DSH_DESKTOP_BRAND_PRODUCT_VERSION'

const RESOURCES = new URL('../resources/', import.meta.url)
const SCHEME = /^[a-z][a-z0-9+.-]*$/u
/** A product name reaches a bundle file name and a LaunchServices registration, so it stays a single path segment. */
const UNSAFE_PRODUCT_NAME = /[/\\:\0]/u

/**
 * Read one optional variable, treating blank as absent.
 * @param {NodeJS.ProcessEnv} environment - Packaging environment.
 * @param {string} name - Variable name.
 * @returns {string | undefined} Trimmed value, or undefined when absent or blank.
 */
function optional(environment, name) {
  const value = environment[name]?.trim()
  return value === undefined || value === '' ? undefined : value
}

/**
 * Read one icon variable and require a readable file, so a branding typo fails the run it belongs to.
 * @param {NodeJS.ProcessEnv} environment - Packaging environment.
 * @param {string} name - Variable name.
 * @param {URL} fallback - Upstream resource the variable replaces.
 * @returns {string} Absolute icon path.
 */
function iconPath(environment, name, fallback) {
  const configured = optional(environment, name)
  const path = configured === undefined ? fileURLToPath(fallback) : configured
  try {
    if (!statSync(path).isFile()) throw new Error('not a file')
  } catch {
    throw new Error(`desktop package: ${name} must identify a readable icon file`)
  }
  return path
}

/**
 * Resolve the application identity one packaging run publishes.
 *
 * Nothing here has a release-only default: an unset variable keeps upstream's
 * value, so a maintainer packaging from this tree is not silently re-branded.
 * @param {NodeJS.ProcessEnv} environment - Packaging environment.
 * @returns {{ productName: string, appId: string, protocolName: string, schemes: readonly string[], macIcon: string, smallIcon: string, productVersion: string | undefined }} Published identity.
 */
export function desktopBrand(environment = process.env) {
  const productName = optional(environment, BRAND_PRODUCT_NAME_ENV) ?? UPSTREAM_BRAND.productName
  if (UNSAFE_PRODUCT_NAME.test(productName)) {
    throw new Error(`desktop package: ${BRAND_PRODUCT_NAME_ENV} must not contain a path separator or colon`)
  }
  const configuredSchemes = optional(environment, BRAND_SCHEMES_ENV)
  const schemes = configuredSchemes === undefined
    ? [...UPSTREAM_BRAND.schemes]
    : configuredSchemes.split(',').map(scheme => scheme.trim()).filter(scheme => scheme !== '')
  if (schemes.length === 0) {
    throw new Error(`desktop package: ${BRAND_SCHEMES_ENV} must list at least one URL scheme`)
  }
  for (const scheme of schemes) {
    if (!SCHEME.test(scheme)) throw new Error(`desktop package: ${BRAND_SCHEMES_ENV} names an invalid URL scheme ${JSON.stringify(scheme)}`)
  }
  return {
    productName,
    // The release identifier stays DSH_DESKTOP_APP_ID's, which a signed release already validates; the
    // brand variable is what the unsigned local preset substitutes for it.
    appId: optional(environment, BRAND_APP_ID_ENV) ?? optional(environment, 'DSH_DESKTOP_APP_ID') ?? UPSTREAM_BRAND.appId,
    protocolName: optional(environment, BRAND_PROTOCOL_NAME_ENV) ?? productName,
    schemes,
    macIcon: iconPath(environment, BRAND_ICON_ENV, new URL('icon-macos.png', RESOURCES)),
    smallIcon: iconPath(environment, BRAND_SMALL_ICON_ENV, new URL('icon-windows.png', RESOURCES)),
    // The version the product presents; the bundle's own version stays the shell
    // build the updater compares, so the About panel can name the delivery instead.
    productVersion: optional(environment, BRAND_PRODUCT_VERSION_ENV),
  }
}

/**
 * The name a packaged application's bundle carries.
 * @param {string} productName - Published application name.
 * @returns {string} Bundle directory name.
 */
export function desktopBundleName(productName) {
  return `${productName}.app`
}
