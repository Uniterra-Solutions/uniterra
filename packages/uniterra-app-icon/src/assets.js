/**
 * The artwork a packaging run brands the application with.
 *
 * The product's mark is this bundle's asset, and the packaging path takes it as a
 * file path rather than reading a copy: `electron-builder` converts the `.icns`
 * for the macOS bundle and the PNG for the picture the About panel and the
 * Windows shell use. The product's own icon no longer has to be patched into a
 * development bundle after the fact, which is what an earlier delivery did; a
 * packaged application is born with it.
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** This package's own directory: the artwork sits beside it. */
const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * The artwork files, as absolute paths.
 * @returns {{ macIcon: string, smallIcon: string }} the macOS bundle icon and the small PNG.
 */
export function packagingAssets() {
  return {
    macIcon: join(HERE, '..', 'assets', 'uniterra.icns'),
    smallIcon: join(HERE, '..', 'assets', 'icon.png'),
  };
}
