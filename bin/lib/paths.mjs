/**
 * The facts every CLI command starts from: where the installation lives, which
 * product home this run owns, which launcher carries the profiles, and which
 * Node and package manager the home's environment provides.
 *
 * This module reads and resolves; it does not write, start or stop anything.
 */

import { accessSync, constants, existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

/** The installation root: the directory above `bin/`, with every symlink followed. */
export function installationRootOf(entry) {
  return resolve(dirname(resolve(entry)), '..');
}

/**
 * The product version: the version the manifest pins for the published CLI
 * package, which is the version this tree delivers.
 * @param {string} root - the installation root.
 * @returns {string} the version, or `0.0.0` when the package is not readable.
 */
export function productVersionOf(root) {
  try {
    const manifest = JSON.parse(
      readFileSync(join(root, 'packages', 'uniterra', 'package.json'), 'utf8'),
    );
    return typeof manifest.version === 'string' && manifest.version !== ''
      ? manifest.version
      : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

/**
 * The product's home. An explicit `DSH_HOME` wins — it is how a caller points
 * the product at a scratch home — otherwise the home belongs to the product.
 * @param {NodeJS.ProcessEnv} env - the process environment.
 * @returns {string} the home.
 */
export function homeOf(env) {
  const explicit = env.DSH_HOME;
  if (typeof explicit === 'string' && explicit !== '') return resolve(explicit);
  return join(homedir(), '.uniterra');
}

/**
 * Where the remote entry keeps the source trees it installs from: the user's
 * data directory, beside the completions, so the product home stays the place
 * data lives. `UNITERRA_SOURCE_DIR` wins, and the remote entry
 * (`packages/uniterra/bootstrap/source.js`) resolves the same variable the same
 * way — this reading exists so `doctor` can report the trees and
 * `uninstall --purge` can remove them.
 * @param {NodeJS.ProcessEnv} [env] - the environment.
 * @returns {string} the absolute directory.
 */
export function sourceRootOf(env = process.env) {
  const explicit = env.UNITERRA_SOURCE_DIR;
  if (typeof explicit === 'string' && explicit !== '') return resolve(explicit);
  const data = env.XDG_DATA_HOME;
  const base =
    typeof data === 'string' && data !== '' ? resolve(data) : join(homedir(), '.local', 'share');
  return join(base, 'uniterra', 'source');
}

/**
 * The environment's Node, when the home carries one.
 * @param {string} home - the product home.
 * @returns {string | undefined} the provisioned Node, or undefined on a first start.
 */
export function runtimeNodeOf(home) {
  const candidate = join(home, 'runtime', 'bin', 'node');
  return existsSync(candidate) ? candidate : undefined;
}

/**
 * The environment's bin directory, when the home carries one.
 * @param {string} home - the product home.
 * @returns {string | undefined} the directory, or undefined.
 */
export function runtimeBinOf(home) {
  const node = runtimeNodeOf(home);
  return node === undefined ? undefined : dirname(node);
}

/**
 * The first executable named `command` on PATH.
 * @param {string} command - the name.
 * @returns {string | undefined} the absolute path, or undefined.
 */
function onPath(command) {
  for (const directory of (process.env.PATH ?? '').split(
    process.platform === 'win32' ? ';' : ':',
  )) {
    if (directory === '') continue;
    const candidate = join(directory, command);
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // keep looking
    }
  }
  return undefined;
}

/**
 * The launcher this tree uses: an explicit `UNITERRA_DSH` wins, then the
 * vendored CLI this delivery built, and only a tree that carries no build falls
 * back to a `dsh` on PATH.
 *
 * The tree's own launcher goes first because a `dsh` from PATH is an
 * installation of its own: it resolves a profile's bundles from *its* install
 * directory before the profile, so an unrelated copy of one of this product's
 * bundles sitting beside that installation is loaded in place of the one the
 * tree ships. That is how a machine's stale global install shadowed a fresh
 * `npx` delivery (2026-12-03). The vendored CLI has no such neighbour: its
 * installation is this tree.
 *
 * The `dsh` on PATH stays the last arm because the first start on a machine
 * whose `node` predates the vendored tree's floor still has to boot something,
 * and `UNITERRA_DSH` stays the first because the bench's readiness shim and a
 * caller-named launcher are explicit facts, not machine defaults.
 * @param {string} root - the installation root.
 * @param {string} home - the product home.
 * @returns {{command: string, args: string[]}} the command and the arguments that precede an invocation.
 */
export function launcherOf(root, home) {
  const explicit = process.env.UNITERRA_DSH;
  if (typeof explicit === 'string' && explicit !== '') return { command: explicit, args: [] };
  const vendored = join(root, 'vendor', 'dsh-harness', 'apps', 'cli', 'lib', 'bin.js');
  if (existsSync(vendored))
    return { command: runtimeNodeOf(home) ?? process.execPath, args: [vendored] };
  const installed = onPath('dsh');
  if (installed !== undefined) return { command: installed, args: [] };
  return { command: 'dsh', args: [] };
}

/**
 * The child environment every launcher, installer and gateway gets: the home is
 * named before anything starts, and the environment's bin precedes the
 * machine's when the home carries one.
 * @param {string} home - the product home.
 * @param {Record<string, string | undefined>} [extra] - caller additions, merged last.
 * @returns {NodeJS.ProcessEnv} the environment.
 */
export function childEnvironment(home, extra = {}) {
  const bin = runtimeBinOf(home);
  return {
    ...process.env,
    DSH_HOME: home,
    ...(bin === undefined
      ? {}
      : { PATH: `${bin}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH ?? ''}` }),
    ...extra,
  };
}

/**
 * The state record's path, duplicated here so the CLI can name it before the
 * gateway package is resolvable from the profile.
 * @param {string} home - the product home.
 * @returns {string} the record path.
 */
export function statePathOf(home) {
  return join(home, 'gateway', 'state.json');
}

/**
 * The delivery a home was last installed from, as `<home>/source.json` records it.
 *
 * The remote entry writes this record when it registers a tree; a checkout
 * install writes none. The version and the tree are both part of the identity:
 * a same-version install from another tree still moves the home.
 * @param {string} home - the product home.
 * @returns {{version?: string, source?: string}} the recorded version and tree.
 */
export function deliveryOf(home) {
  try {
    const record = JSON.parse(readFileSync(join(home, 'source.json'), 'utf8'));
    return {
      version:
        typeof record?.version === 'string' && record.version !== '' ? record.version : undefined,
      source:
        typeof record?.source === 'string' && record.source !== '' ? record.source : undefined,
    };
  } catch {
    return {};
  }
}

/**
 * The gateway log's path.
 * @param {string} home - the product home.
 * @returns {string} the log path.
 */
export function logPathOf(home) {
  return join(home, 'gateway', 'gateway.log');
}
