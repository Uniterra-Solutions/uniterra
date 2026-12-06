/**
 * The environment's pins, and the one module that names the layout under the
 * product home.
 *
 * Nothing else in the bundle writes a version, a download location or a path
 * under `runtime/`: `provision.js` builds the environment from these values,
 * `record.js` writes them into the record, and `environment.js` puts the
 * environment's bin directory first on a child's path. The shell repeats only
 * the `runtime/bin` prefix, because it must find the path entry without
 * loading the bundle (REQ-A-C-2).
 *
 * The Node pin is the version the repository builds with (`.nvmrc:1`); the
 * package-manager pin is the repository's own `packageManager` (`package.json:6`).
 */

import { join } from 'node:path';

/** The Node runtime the product pins: the version the repository builds with (`.nvmrc:1`). */
export const NODE_VERSION = '24.21.0';

/** The package manager the product pins: the repository's own `packageManager` (`package.json:6`). */
export const PNPM_VERSION = '11.28.5';

/** The Node distribution platform key this machine needs, in Node's own naming. */
export const NODE_PLATFORM = `${process.platform}-${process.arch}`;

/**
 * The platforms whose Node distribution the product can provision. The shell
 * and the desktop are POSIX (`PRD.md` §9, N2), so the product has nothing to
 * install on a Windows machine and refuses by name there.
 */
export const NODE_PLATFORMS = ['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64'];

/** Where the pinned Node distribution's archives and their digest list are published. */
export const NODE_DIST_URL = `https://nodejs.org/dist/v${NODE_VERSION}`;

/** This platform's Node distribution archive, as Node publishes it. */
export const NODE_ARCHIVE = `node-v${NODE_VERSION}-${NODE_PLATFORM}.tar.gz`;

/** The directory the archive unpacks to, before it is moved into the layout. */
export const NODE_ARCHIVE_DIR = NODE_ARCHIVE.slice(0, -'.tar.gz'.length);

/** The registry document of the pinned package manager: it names the tarball and its integrity. */
export const PNPM_REGISTRY_URL = `https://registry.npmjs.org/pnpm/${PNPM_VERSION}/`;

/** The environment's root inside the product home. */
export function runtimeRoot(home) {
  return join(home, 'runtime');
}

/** The PATH entry: the one directory a child's path is headed with. */
export function binDir(home) {
  return join(runtimeRoot(home), 'bin');
}

/** The record: the only claim that the environment is configured. */
export function recordPath(home) {
  return join(runtimeRoot(home), 'record.json');
}

/** The provisioning lock: its existence means a provisioning is running. */
export function lockPath(home) {
  return join(runtimeRoot(home), 'lock');
}

/** The package store the package manager is told to use. */
export function storeDir(home) {
  return join(runtimeRoot(home), 'store');
}

/** The cache the package manager is told to use. */
export function cacheDir(home) {
  return join(runtimeRoot(home), 'cache');
}

/** Download and unpack scratch, under the home and emptied after use. */
export function tmpDir(home) {
  return join(runtimeRoot(home), 'tmp');
}

/** The unpacked pinned Node distribution's root. */
export function nodeRoot(home) {
  return join(runtimeRoot(home), 'node', NODE_VERSION);
}

/** The pinned Node binary inside the distribution. */
export function nodeBinary(home) {
  return join(nodeRoot(home), 'bin', 'node');
}

/** The npm prefix that holds the pinned package manager. */
export function pnpmRoot(home) {
  return join(runtimeRoot(home), 'pnpm');
}

/** The unpacked package manager's own directory inside that prefix. */
export function pnpmPackageDir(home) {
  return join(pnpmRoot(home), 'lib', 'node_modules', 'pnpm');
}

/** The `sh` shim the prefix's bin directory carries: the environment's `pnpm` command. */
export function pnpmShim(home) {
  return join(pnpmRoot(home), 'bin', 'pnpm');
}
