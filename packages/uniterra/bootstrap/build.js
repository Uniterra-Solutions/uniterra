/**
 * Turning a source tree into a runnable backend: the package manager the tree
 * declares, provisioned once into the source root, and the one build entry the
 * tree carries.
 *
 * The build is deliberately not reimplemented. `scripts/build-vendored-dsh.mjs`
 * is the repository's single entry into the vendored Harness lifecycle, and this
 * module only supplies the `pnpm` that entry expects on `PATH` — the same
 * version `packageManager` names, so a machine's older or newer pnpm cannot
 * decide what gets built.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The build entry every checkout carries, relative to its root. */
const BUILD_ENTRY = join('scripts', 'build-vendored-dsh.mjs');

/**
 * The package manager a tree declares, from its own `packageManager` field.
 * @param {string} source - the checkout.
 * @returns {{name: string, version: string}} the manager, or a refusal when the field is missing or not a pnpm pin.
 */
export function packageManagerOf(source) {
  const manifest = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
  const declared = manifest.packageManager;
  if (typeof declared !== 'string' || !declared.startsWith('pnpm@')) {
    throw new Error(
      `the checkout at ${source} declares packageManager ${JSON.stringify(declared)}, not a pnpm pin`,
    );
  }
  const version = declared.slice('pnpm@'.length);
  if (!/^\d+\.\d+\.\d+$/u.test(version)) {
    throw new Error(
      `the checkout at ${source} declares packageManager ${declared}; this installer needs an exact pnpm version`,
    );
  }
  return { name: 'pnpm', version };
}

/**
 * The executable name of the provisioned pnpm.
 * @param {string} cache - the directory pnpm was installed into.
 * @returns {string} the path.
 */
export function pnpmExecutableOf(cache) {
  return join(cache, 'node_modules', '.bin', process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm');
}

/**
 * A `PATH` with one directory first, built on the current one.
 * @param {string} directory - the directory to put first.
 * @returns {string} the value.
 */
export function pathWith(directory) {
  const current = process.env.PATH ?? '';
  return current === ''
    ? directory
    : `${directory}${process.platform === 'win32' ? ';' : ':'}${current}`;
}

/**
 * Provision the tree's declared pnpm into the source root, reusing an earlier
 * provisioning of the same version.
 *
 * `npm` is the one package manager Node ships with, so this step needs nothing
 * the machine does not already have; it is cached beside the source trees
 * because pnpm belongs to the build, not to the product home.
 * @param {{cache: string, version: string, report?: (message: string) => void}} options - where to provision and which version.
 * @returns {string} the pnpm executable path.
 */
export function ensurePnpm(options) {
  const executable = pnpmExecutableOf(options.cache);
  if (existsSync(executable)) return executable;
  mkdirSync(options.cache, { recursive: true });
  options.report?.(`provisioning pnpm ${options.version} for the build (once per source root)`);
  const result = spawnSync(
    'npm',
    ['install', '--prefix', options.cache, '--no-save', `pnpm@${options.version}`],
    {
      stdio: 'inherit',
      env: { ...process.env, npm_config_update_notifier: 'false' },
    },
  );
  if (result.error !== undefined) {
    throw new Error(`cannot run npm to provision pnpm (${result.error.message})`);
  }
  if (result.status !== 0 || !existsSync(executable)) {
    throw new Error(
      `npm could not provision pnpm ${options.version} (exit ${String(result.status)})`,
    );
  }
  return executable;
}

/**
 * The environment the checkout's build entry runs in.
 *
 * `DSH_CLIENT_COMMIT_HASH` is the browser build's provenance: the vendored
 * build otherwise reads `git rev-parse HEAD`, which an extracted archive cannot
 * answer. The published package names the commit its archive was cut from, so a
 * download builds the same way a checkout does without needing Git at all.
 * @param {{pnpmBin: string, commit?: string}} options - the manager and the named commit.
 * @returns {NodeJS.ProcessEnv} the environment.
 */
export function buildEnvironment(options) {
  return {
    ...process.env,
    PATH: pathWith(options.pnpmBin),
    ...(options.commit === undefined ? {} : { DSH_CLIENT_COMMIT_HASH: options.commit }),
  };
}

/**
 * Run the checkout's one build entry with the provisioned pnpm first on `PATH`.
 * @param {{source: string, pnpmBin: string, commit?: string, report?: (message: string) => void}} options - the checkout, the manager and the named commit.
 * @returns {number} the entry's exit code.
 */
export function buildSource(options) {
  const entry = join(options.source, BUILD_ENTRY);
  if (!existsSync(entry)) {
    throw new Error(`the checkout at ${options.source} carries no ${BUILD_ENTRY}`);
  }
  options.report?.('building the vendored backend (the slow step)');
  const result = spawnSync(process.execPath, [entry], {
    cwd: options.source,
    stdio: 'inherit',
    env: buildEnvironment(options),
  });
  if (result.error !== undefined) {
    throw new Error(`the build entry could not start (${result.error.message})`);
  }
  return result.status ?? 1;
}
