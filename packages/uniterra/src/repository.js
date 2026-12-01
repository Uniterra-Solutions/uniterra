/**
 * The checkout a desktop build reads and writes.
 *
 * The build entry, the vendored tree it installs, and the application it builds
 * all sit in one directory: the repository this bundle was installed from. It is
 * found the way `uniterra-startup-check` finds the bundled manifest — the
 * nearest ancestor of this package, then of the installation anchor, that
 * carries the entry — so a profile whose bundle is a copy rather than a link
 * still resolves the checkout the launcher runs from.
 */

import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** This package's own directory; the first ancestor search start. */
const HERE = dirname(fileURLToPath(import.meta.url))

/** The repository's one entry point into the vendored tree's install and build. */
const BUILD_ENTRY = join('scripts', 'build-vendored-dsh.mjs')

/** The vendored upstream monorepo the desktop application is built from. */
const VENDORED_TREE = join('vendor', 'dsh-harness')

/**
 * What a completed build leaves behind, in the order the upstream launch entry
 * checks it: `apps/desktop/scripts/dev.ts` refuses to start Electron without
 * these two files, so a launch cannot be promised without them.
 */
const LAUNCH_ARTIFACTS = [
  join(VENDORED_TREE, 'apps', 'desktop', 'lib', 'main.js'),
  join(VENDORED_TREE, 'apps', 'desktop-host', 'lib', 'index.js'),
]

/**
 * The upstream command that starts a desktop which is already built: the
 * vendored root's `start:desktop`, which runs the desktop application's own
 * launcher script with its build step skipped.
 */
const LAUNCH_SCRIPT = 'start:desktop'

/**
 * One checkout's build and launch paths.
 * @typedef {{
 *   root: string,
 *   buildEntry: string,
 *   vendoredRoot: string,
 *   artifacts: string[],
 *   launchScript: string,
 * }} Repository
 */

/**
 * Describe the checkout rooted at a directory.
 * @param root - the absolute repository root.
 * @returns its absolute build and launch paths.
 */
function repositoryAt(root) {
  return {
    root,
    buildEntry: join(root, BUILD_ENTRY),
    vendoredRoot: join(root, VENDORED_TREE),
    artifacts: LAUNCH_ARTIFACTS.map(relative => join(root, relative)),
    launchScript: LAUNCH_SCRIPT,
  }
}

/**
 * Find the checkout this bundle runs from: a repository root carries both the
 * build entry and the vendored tree that entry installs.
 * @param installAnchor - absolute path of the installation's package.json.
 * @returns the checkout, or undefined when neither ancestor carries one.
 */
export function locateRepository(installAnchor) {
  for (const start of [HERE, dirname(installAnchor)]) {
    let dir = start
    for (;;) {
      if (existsSync(join(dir, BUILD_ENTRY)) && existsSync(join(dir, VENDORED_TREE, 'package.json'))) return repositoryAt(dir)
      const parent = dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  }
  return undefined
}
