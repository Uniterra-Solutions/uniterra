/** The product version a packaged application presents, kept apart from its shell build. */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** The packaged manifest key the packaging run writes. */
const PRODUCT_VERSION_KEY = 'dshProductVersion'

/**
 * Read the product version from the packaged application's own manifest.
 *
 * An application bundle also declares a version, but that one identifies the
 * vendored shell the updater compares; the About panel should name the delivery
 * the person installed. A manifest without the key (an older package, or a
 * development run) falls back to the bundle version instead of inventing one.
 * @param appPath - the application directory whose `package.json` to read.
 * @param fallback - the bundle version to use when the key is absent.
 * @returns the product version, or the fallback.
 */
export function readProductVersion(appPath: string, fallback: string): string {
  try {
    const manifest = JSON.parse(readFileSync(join(appPath, 'package.json'), 'utf8')) as { [PRODUCT_VERSION_KEY]?: unknown }
    const version = manifest[PRODUCT_VERSION_KEY]
    return typeof version === 'string' && version !== '' ? version : fallback
  } catch {
    return fallback
  }
}
