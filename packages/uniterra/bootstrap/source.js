/**
 * The source tree the installer builds: where it is kept, how it is fetched,
 * and how a tree is proven to be the version this package promises.
 *
 * The remote entry runs before any checkout exists, so this module is the one
 * place that knows the archive's address and the shape a usable tree has. It
 * never builds or registers anything; `main.js` owns the order.
 */

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** The repository the source archives belong to. */
export const REPOSITORY = 'Uniterra-Solutions/uniterra';

/** The record the remote entry leaves in a source tree once it is complete. */
export const SOURCE_RECORD = '.uniterra-source.json';

/**
 * The tag archive of one version.
 * @param {string} version - the product version, without the leading `v`.
 * @returns {string} the URL.
 */
export function archiveUrlOf(version) {
  return `https://github.com/${REPOSITORY}/archive/refs/tags/v${version}.tar.gz`;
}

/**
 * The directory the source trees are kept in: the user's data directory, so the
 * Harness home stays the place the product's sessions, credentials and records
 * live. `UNITERRA_SOURCE_DIR` overrides it for a caller that owns a scratch
 * directory, and `bin/lib/paths.mjs` reads the same variable for `doctor` and
 * `uninstall --purge`.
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
 * One byte count as whole megabytes.
 * @param {number} bytes - the count.
 * @returns {string} the text.
 */
function megabytes(bytes) {
  return `${String(Math.round(bytes / (1024 * 1024)))} MB`;
}

/**
 * Download one URL to a file, hashing what was written.
 *
 * Progress is one rewriting line on stderr, written only when stderr is a
 * terminal: a piped install log gets the start and end lines, not carriage
 * returns. A server that sends no length still gets byte reports, just without
 * a percentage.
 * @param {string} url - the archive.
 * @param {string} target - the file to write.
 * @param {{report?: (message: string) => void, interactive?: boolean}} [io] - where progress goes.
 * @returns {Promise<{bytes: number, sha256: string}>} what was written and its digest.
 */
export async function downloadTo(url, target, io = {}) {
  const response = await fetch(url, { redirect: 'follow' });
  if (!response.ok || response.body === null) {
    throw new Error(`the download of ${url} answered HTTP ${String(response.status)}`);
  }
  const total = Number(response.headers.get('content-length') ?? 0);
  const hash = createHash('sha256');
  let bytes = 0;
  let nextReport = 5;
  const body = Readable.fromWeb(response.body);
  body.on('data', (chunk) => {
    hash.update(chunk);
    bytes += chunk.length;
    if (total === 0) return;
    const percent = Math.floor((bytes / total) * 100);
    if (percent < nextReport) return;
    nextReport = Math.min(100, Math.ceil((percent + 1) / 5) * 5);
    if (percent < 100)
      io.report?.(`downloading ${String(percent)}% (${megabytes(bytes)} of ${megabytes(total)})`);
  });
  await pipeline(body, createWriteStream(target));
  io.report?.(`downloaded ${megabytes(bytes)}`);
  return { bytes, sha256: hash.digest('hex') };
}

/**
 * Extract a `.tar.gz` with the machine's own `tar`.
 *
 * The product carries no archive dependency: `tar` is present on macOS, on
 * Linux and on Windows 10+, and a missing one is named here rather than
 * replaced by a dependency the installer would have to install first.
 * @param {string} archive - the file.
 * @param {string} directory - where the tree is written.
 */
export function extract(archive, directory) {
  mkdirSync(directory, { recursive: true });
  const result = spawnSync('tar', ['-xzf', archive, '-C', directory], { encoding: 'utf8' });
  if (result.error !== undefined) {
    throw new Error(
      `cannot extract the archive with the machine's tar (${result.error.message}); install tar and run again`,
    );
  }
  if (result.status !== 0) {
    throw new Error(
      `tar could not extract the archive (exit ${String(result.status)}): ${(result.stderr ?? '').trim()}`,
    );
  }
}

/**
 * The one directory an archive extracted, refusing an archive that has none or
 * more than one: a tree whose shape is unexpected is not a tree this installer
 * can name.
 * @param {string} directory - the extraction directory.
 * @returns {string} the absolute path of the single entry.
 */
export function onlyEntryOf(directory) {
  const entries = readdirSync(directory);
  if (entries.length !== 1) {
    throw new Error(
      `the archive extracted ${String(entries.length)} top-level entries, not one; refusing to guess which tree is the product`,
    );
  }
  return join(directory, entries[0]);
}

/**
 * Read a tree's own version, from the package the product publishes.
 * @param {string} root - the tree.
 * @returns {string | undefined} the version, or undefined when the manifest is absent or unreadable.
 */
export function versionOf(root) {
  try {
    const manifest = JSON.parse(
      readFileSync(join(root, 'packages', 'uniterra', 'package.json'), 'utf8'),
    );
    return typeof manifest.version === 'string' ? manifest.version : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Whether a tree is the version this package promises: the version agrees and
 * every path the installer goes on to use is present.
 * @param {string} root - the tree.
 * @param {string} version - the promised version.
 * @returns {{ok: true} | {ok: false, reason: string}} the verdict.
 */
export function verifies(root, version) {
  if (!existsSync(join(root, 'bin', 'uniterra')))
    return { ok: false, reason: 'it carries no bin/uniterra' };
  if (!existsSync(join(root, 'manifests', 'bundled.json')))
    return { ok: false, reason: 'it carries no manifests/bundled.json' };
  if (!existsSync(join(root, 'scripts', 'build-vendored-dsh.mjs')))
    return { ok: false, reason: 'it carries no scripts/build-vendored-dsh.mjs' };
  const declared = versionOf(root);
  if (declared !== version)
    return {
      ok: false,
      reason: `its packages/uniterra/package.json declares ${String(declared)}, not ${version}`,
    };
  return { ok: true };
}

/**
 * Read the completion record of a source tree.
 * @param {string} root - the tree.
 * @returns {object | undefined} the record, or undefined when absent or unreadable.
 */
export function readRecord(root) {
  try {
    const record = JSON.parse(readFileSync(join(root, SOURCE_RECORD), 'utf8'));
    return record !== null && typeof record === 'object' ? record : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Write the completion record atomically, so a reader sees the old record or
 * the new one, never a half-written one. The optional `commit` is the release
 * commit the build was stamped with; a later build of this tree (the desktop
 * verb's) has no Git to read it from.
 * @param {string} root - the tree.
 * @param {{version: string, url: string, sha256: string, installedAt: string, commit?: string}} record - what was installed.
 */
export function writeRecord(root, record) {
  const path = join(root, SOURCE_RECORD);
  const temporary = `${path}.${String(process.pid)}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(record, null, 2)}\n`);
  renameSync(temporary, path);
}

/**
 * Whether a tree is complete enough to reuse: the record exists, the tree
 * agrees with the version, and the vendored backend the install needs is built.
 * @param {string} root - the tree.
 * @param {string} version - the promised version.
 * @returns {{reusable: true} | {reusable: false, reason: string}} the verdict.
 */
export function reusable(root, version) {
  if (!existsSync(root)) return { reusable: false, reason: 'the source tree is absent' };
  if (readRecord(root) === undefined)
    return { reusable: false, reason: 'the source tree has no note saying its build finished' };
  const verified = verifies(root, version);
  if (!verified.ok) return { reusable: false, reason: verified.reason };
  if (!existsSync(join(root, 'vendor', 'dsh-harness', 'apps', 'cli', 'lib', 'bin.js'))) {
    return { reusable: false, reason: 'the vendored backend is not built' };
  }
  return { reusable: true };
}

/**
 * Remove a tree, and only a tree: the caller has already checked the path is
 * the one it owns.
 * @param {string} root - the tree.
 */
export function remove(root) {
  rmSync(root, { recursive: true, force: true });
}
