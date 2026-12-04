/**
 * The checkout a desktop build reads and writes.
 *
 * The build entry, the vendored tree it installs, the packaging entry that turns
 * that tree into an application, and the application it leaves behind all sit in
 * one directory: the repository this bundle was installed from. It is found the
 * way `uniterra-startup-check` finds the bundled manifest — the nearest ancestor
 * of this package, then of the installation anchor, that carries the entry — so a
 * profile whose bundle is a copy rather than a link still resolves the checkout
 * the launcher runs from.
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
 * What a completed build leaves behind, in the order the upstream launcher
 * checks it: `apps/desktop/scripts/dev.ts` refuses to start Electron without
 * these two files, so a build cannot be called finished without them.
 */
const LAUNCH_ARTIFACTS = [
  join(VENDORED_TREE, 'apps', 'desktop', 'lib', 'main.js'),
  join(VENDORED_TREE, 'apps', 'desktop-host', 'lib', 'index.js'),
]

/**
 * The vendored entry that packages the built application, relative to the desktop
 * package: the packaging command runs `pnpm --filter` and `exec` starts in that
 * package's directory, not in the workspace root.
 */
const PACKAGING_SCRIPT = join('scripts', 'package-target.ts')

/** The target this product packages: an Apple Silicon macOS application, unless the host is Intel. */
function packagingTargetOf(arch) {
  return arch === 'x64' ? 'mac-x64' : 'mac-arm64'
}

/**
 * Where the unsigned packaging run leaves the application it built.
 * @param target - the packaging target name.
 * @returns the path relative to the repository root.
 */
function packagingOutputOf(target) {
  return join(VENDORED_TREE, 'apps', 'desktop', '.desktop-build', 'targets', target, 'unsigned-artifacts', target)
}

/**
 * One checkout's build, packaging and application paths.
 * @typedef {{
 *   root: string,
 *   buildEntry: string,
 *   vendoredRoot: string,
 *   artifacts: string[],
 *   packagingScript: string,
 *   packagingTarget: string,
 *   packagingOutput: string,
 * }} Repository
 */

/**
 * Describe the checkout rooted at a directory.
 * @param root - the absolute repository root.
 * @param arch - the build host's architecture, which selects the packaging target.
 * @returns its absolute build and packaging paths.
 */
function repositoryAt(root, arch) {
  const packagingTarget = packagingTargetOf(arch)
  return {
    root,
    buildEntry: join(root, BUILD_ENTRY),
    vendoredRoot: join(root, VENDORED_TREE),
    artifacts: LAUNCH_ARTIFACTS.map(relative => join(root, relative)),
    packagingScript: PACKAGING_SCRIPT,
    packagingTarget,
    packagingOutput: join(root, packagingOutputOf(packagingTarget)),
  }
}

/**
 * The application a packaging run of this checkout produces.
 * @param repository - the checkout.
 * @param productName - the published application name.
 * @returns the `.app` path the packaging output holds.
 */
export function packagedAppPath(repository, productName) {
  return join(repository.packagingOutput, `${productName}.app`)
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
      if (existsSync(join(dir, BUILD_ENTRY)) && existsSync(join(dir, VENDORED_TREE, 'package.json'))) return repositoryAt(dir, process.arch)
      const parent = dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  }
  return undefined
}
