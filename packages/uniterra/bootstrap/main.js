/**
 * The remote entry: `npx @uniterra-solutions/uniterra` installs this version of
 * the product, then hands every other command to the product CLI.
 *
 * It exists for exactly one reason: the command surface ships as a checkout, and
 * a machine that has never had one cannot run it. So this module fetches the
 * version's source, builds the vendored backend, and then does what any
 * checkout does — `<source>/bin/uniterra install` — which is the only step that
 * prepares the home and registers the command. The lifecycle stays in
 * `bin/uniterra`; this is the delivery of it, not a second owner.
 *
 * The source trees live under the user's data directory (see
 * `bootstrap/source.js`), so the Harness home keeps holding data and the trees
 * can be removed by `uniterra uninstall --purge`.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { INSTALL, parseArguments, supports, USAGE } from './cli.js';
import { archiveUrlOf, downloadTo, extract, onlyEntryOf, remove as removeTree, reusable, sourceRootOf, verifies, writeRecord } from './source.js';
import { buildSource, ensurePnpm, packageManagerOf, pathWith } from './build.js';
import {
  costLinesOf, missingToolLinesOf, missingToolsOf, STAGES, stageReporter,
} from './install-report.mjs';

/** The package's own directory: the npm tarball, not a checkout. */
const PACKAGE_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

/** The package this entry ships in, read for the version it promises. */
const PACKAGE = JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8'));

/** The version this package installs; the tag and the source tree must agree. */
const VERSION = PACKAGE.version;

/** The Node the vendored Harness refuses to build below. */
const MINIMUM_NODE = '24.9.0';

/** One diagnostic prefix, as everywhere else in the product. */
const LABEL = 'uniterra: ';

/** The record that tells the CLI where the delivery came from. */
const HOME_RECORD = 'source.json';

/**
 * Run one invocation.
 * @param {string[]} argv - the arguments after the program name.
 * @returns {Promise<number>} the exit code.
 */
export async function main(argv) {
  const decision = parseArguments(argv);
  if (decision.kind === 'help') {
    process.stdout.write(USAGE);
    return 0;
  }
  if (decision.kind === 'version') {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }
  if (decision.kind === 'error') {
    process.stderr.write(`${LABEL}${decision.message}\n\n${USAGE}`);
    return 2;
  }
  const outcome = await install(decision.options, { announce: decision.kind === 'install' });
  if (outcome.code !== 0) return outcome.code;
  if (decision.kind === 'run') return runInstalled(outcome.source, decision.forwarded, outcome.home);
  return 0;
}

/**
 * Install this version: source, build, home, registration.
 * @param {object} options - the parsed options.
 * @param {{announce: boolean}} [io] - whether to print the next step (an install does; a forwarded command prints its own).
 * @returns {Promise<{code: number, source?: string, home?: string}>} the exit code and the tree it used.
 */
async function install(options, { announce = true } = {}) {
  if (!supports(process.versions.node, MINIMUM_NODE)) {
    process.stderr.write(
      `${LABEL}this product builds on Node >= ${MINIMUM_NODE}, but this process runs ${process.versions.node}.\n` +
        `${LABEL}switch Node (see .nvmrc) and run the same command again.\n`,
    );
    return { code: 1 };
  }
  const home = options.home === undefined ? process.env.DSH_HOME ?? join(homedir(), '.uniterra') : resolve(options.home);
  const sourceRoot = options.sourceDir === undefined ? sourceRootOf() : resolve(options.sourceDir);
  // What this costs, before the first byte moves (REQ-F-F1-1), and whether this
  // machine can build it at all (REQ-F-F1-2). A missing tool stops the run in
  // seconds instead of at minute eight.
  if (announce) {
    for (const line of costLinesOf()) process.stderr.write(`${line}\n`);
    if (process.stdin.isTTY === true) await new Promise(doContinue => {
      const done = () => { process.stdin.pause(); doContinue(); };
      process.stdin.once('data', done);
      process.stdin.resume();
    });
  }
  const { missing } = missingToolsOf();
  if (missing.length > 0) {
    for (const line of missingToolLinesOf(missing)) process.stderr.write(`${LABEL}${line}\n`);
    return { code: 1 };
  }
  const io = reporter();
  let stage = 0;
  const stages = stageReporter({ interactive: process.stderr.isTTY === true });
  try {
    if (options.from === undefined) stages.stage(stage = 0);
    const source = options.from === undefined
      ? await fetchSource(sourceRoot, options, io)
      : localSource(options.from);
    io.end();
    if (options.from === undefined) {
      stages.done(0);
      stages.done(1);
      stage = 2;
      stages.stage(2);
    }
    const manager = packageManagerOf(source);
    const cache = join(sourceRoot, '.pnpm', manager.version);
    const pnpm = options.build || options.register
      ? ensurePnpm({ cache, version: manager.version, report: io.report })
      : undefined;
    io.end();
    if (options.build) {
      stages.done(2);
      stage = 3;
      stages.stage(3);
    }
    if (options.build && !reusable(source, VERSION).reusable) {
      const commit = typeof PACKAGE.uniterra?.source?.commit === 'string' ? PACKAGE.uniterra.source.commit : undefined;
      if (commit === undefined && !existsSync(join(source, '.git'))) {
        throw new Error(
          `this package names no source commit and ${source} carries no Git metadata, so the browser build cannot be stamped. ` +
            'Use a released package, or build from a checkout with --from.',
        );
      }
      const status = buildSource({ source, pnpmBin: dirname(pnpm), ...(commit === undefined ? {} : { commit }), report: io.report });
      io.end();
      stages.done(3);
      if (status !== 0) {
        process.stderr.write(`${LABEL}the vendored build failed (exit ${String(status)}); nothing was registered.\n`);
        return { code: 1, source };
      }
      if (options.from === undefined) {
        writeRecord(source, { version: VERSION, url: archiveUrlOf(VERSION), sha256: '', installedAt: new Date().toISOString(), ...(commit === undefined ? {} : { commit }) });
      }
    } else if (!existsSync(join(source, 'vendor', 'dsh-harness', 'apps', 'cli', 'lib', 'bin.js'))) {
      process.stderr.write(
        `${LABEL}--no-build was given but ${join(source, 'vendor', 'dsh-harness', 'apps', 'cli', 'lib', 'bin.js')} is missing.\n`,
      );
      return { code: 1, source };
    }
    if (!options.register) {
      process.stdout.write(`${LABEL}source ready at ${source} (no home was prepared and no command was registered)\n`);
      return { code: 0, source, home };
    }
    const registered = register({ source, sourceRoot, home, pnpmBin: dirname(pnpm), options });
    if (registered !== 0) return { code: registered, source, home };
    try {
      writeHomeRecord(home, { root: sourceRoot, source, version: VERSION, installedAt: new Date().toISOString() });
    } catch (error) {
      process.stderr.write(`${LABEL}installed, but the delivery could not be recorded in ${home} (${describe(error)}); ` +
        '`uninstall --purge` will not know where the source tree is.\n');
    }
    if (announce) process.stdout.write(`${LABEL}${VERSION} is installed at ${source}\n`);
    return { code: 0, source, home };
  } catch (error) {
    io.end();
    // A stop says what was cleaned up and leaves nothing half-written
    // (REQ-F-F1-4): a partial tree would be counted as an install by nothing,
    // but it would sit there taking up a gigabyte that nobody owns.
    const cleaned = cleanPartialInstall(sourceRoot);
    if (cleaned.length > 0) process.stderr.write(`${LABEL}stopped; removed ${cleaned.join(', ')} and nothing else was written\n`);
    process.stderr.write(`${LABEL}${error instanceof Error ? error.message : String(error)}\n`);
    return { code: 1 };
  }
}

/**
 * Remove what an interrupted install left in the source root: a staging
 * directory, and an archive the run was still fetching.
 * @param {string} sourceRoot - where the trees are kept.
 * @returns {string[]} what was removed, for the sentence the user reads.
 */
function cleanPartialInstall(sourceRoot) {
  const cleaned = [];
  let names;
  try {
    names = readdirSync(sourceRoot);
  } catch {
    return cleaned;
  }
  for (const name of names) {
    if (!name.startsWith('.staging-') && !name.endsWith('.tmp')) continue;
    try {
      rmSync(join(sourceRoot, name), { recursive: true, force: true });
      cleaned.push(name);
    } catch {
      // A file this run could not remove is named by the sentence above as
      // still present, rather than claimed as cleaned.
    }
  }
  return cleaned;
}

/**
 * The source tree this version uses: reused when complete, otherwise taken from
 * the caller's archive or downloaded and verified.
 * @param {string} sourceRoot - where the trees are kept.
 * @param {object} options - the parsed options.
 * @param {{report: (message: string) => void, end: () => void}} io - progress.
 * @returns {Promise<string>} the tree.
 */
async function fetchSource(sourceRoot, options, io) {
  const source = join(sourceRoot, VERSION);
  if (!options.force) {
    const verdict = reusable(source, VERSION);
    if (verdict.reusable) {
      process.stdout.write(`${LABEL}using the source already installed at ${source}\n`);
      return source;
    }
  } else {
    removeTree(source);
  }
  mkdirSync(sourceRoot, { recursive: true });
  if (options.archive !== undefined) {
    const archive = resolve(options.archive);
    if (!existsSync(archive)) throw new Error(`there is no archive at ${archive}`);
    return extractAndPlace(archive, sourceRoot, source, io);
  }
  const cached = join(sourceRoot, `uniterra-${VERSION}.tar.gz`);
  if (existsSync(cached)) return extractAndPlace(cached, sourceRoot, source, io);
  const url = archiveUrlOf(VERSION);
  io.report(`downloading ${url}`);
  return await downloadAndExtract(url, cached, sourceRoot, source, io);
}

/**
 * Where unpacked archives are kept, and the size that place is allowed to reach.
 *
 * The delivery archive used to sit beside every version tree forever: one extra
 * file per version that is never used again and that the user cannot recognise.
 * Moving it into one bounded place fixes the pipe rather than sweeping up after
 * it on every cleanup (REQ-F-F1-5).
 */
function archiveCacheOf(sourceRoot) {
  return join(sourceRoot, '.archives');
}

/** How large the archive cache may grow before the oldest entries go. */
const ARCHIVE_CACHE_LIMIT = 256 * 1024 * 1024;

/**
 * Move an unpacked archive into the bounded cache, dropping the oldest entries
 * when the cache is over its size.
 * @param {string} archive - the archive file.
 * @param {string} sourceRoot - where the archive sits now.
 */
function parkArchive(archive, sourceRoot) {
  const cache = archiveCacheOf(sourceRoot);
  try {
    mkdirSync(cache, { recursive: true });
    const target = join(cache, archive.slice(archive.lastIndexOf('/') + 1));
    renameSync(archive, target);
    const kept = readdirSync(cache)
      .map(name => {
        const path = join(cache, name);
        try {
          return { name, path, size: statSync(path).size, mtime: statSync(path).mtimeMs };
        } catch {
          return { name, path, size: 0, mtime: 0 };
        }
      })
      .sort((left, right) => right.mtime - left.mtime);
    let total = 0;
    for (const entry of kept) {
      total += entry.size;
      if (total > ARCHIVE_CACHE_LIMIT) {
        try { rmSync(entry.path, { force: true }); } catch { /* the next run sweeps again */ }
      }
    }
  } catch {
    // Parking is tidiness, not correctness: a tree that is already complete is
    // still complete with the archive beside it, and the next measurement counts
    // it as reclaimable either way.
  }
}

/**
 * Download one version's archive into the source root, then place it.
 * @param {string} url - the archive.
 * @param {string} archive - the file to write.
 * @param {string} sourceRoot - the directory the tree belongs to.
 * @param {string} source - the tree's final path.
 * @param {{report: (message: string) => void}} io - progress.
 * @returns {string} the tree.
 */
async function downloadAndExtract(url, archive, sourceRoot, source, io) {
  const partial = `${archive}.${String(process.pid)}.tmp`;
  let sha256;
  try {
    ({ sha256 } = await downloadTo(url, partial, { report: io.report }));
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }
  renameSync(partial, archive);
  const declared = PACKAGE.uniterra?.source?.sha256;
  if (typeof declared === 'string' && declared !== '' && declared !== sha256) {
    throw new Error(
      `the archive's sha256 is ${sha256}, but this package declares ${declared}; refusing to build an archive that does not match its release`,
    );
  }
  return extractAndPlace(archive, sourceRoot, source, io);
}

/**
 * Extract an archive and move its single tree into place, verifying it before
 * the move so an incomplete tree never becomes the source this version reuses.
 * @param {string} archive - the archive.
 * @param {string} sourceRoot - the directory the tree belongs to.
 * @param {string} source - the tree's final path.
 * @param {{report: (message: string) => void}} io - progress.
 * @returns {string} the tree.
 */
function extractAndPlace(archive, sourceRoot, source, io) {
  const staging = join(sourceRoot, `.staging-${String(process.pid)}`);
  rmSync(staging, { recursive: true, force: true });
  try {
    io.report('extracting the source archive');
    extract(archive, staging);
    const top = onlyEntryOf(staging);
    const verified = verifies(top, VERSION);
    if (!verified.ok) throw new Error(`the archive is not the product: ${verified.reason}`);
    removeTree(source);
    renameSync(top, source);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  parkArchive(archive, sourceRoot);
  return source;
}

/**
 * A checkout the caller already has: verified, never recorded, because a record
 * inside someone's working tree would be untracked clutter.
 * @param {string} from - the checkout.
 * @returns {string} the absolute tree.
 */
function localSource(from) {
  const source = resolve(from);
  const verified = verifies(source, VERSION);
  if (!verified.ok) {
    throw new Error(`${source} is not this version's checkout: ${verified.reason}`);
  }
  return source;
}

/**
 * Hand the tree to the CLI, which prepares the home and registers the command.
 * The vendored launcher is named explicitly so the install does not depend on a
 * `dsh` picked up from the machine's `PATH`; the provisioned pnpm is first on
 * `PATH` because the installer's desktop profile installs with it.
 * @param {{source: string, sourceRoot: string, home: string, pnpmBin: string, options: object}} options - what to install.
 * @returns {number} the installer's exit code.
 */
function register(options) {
  const launcher = join(options.source, 'vendor', 'dsh-harness', 'apps', 'cli', 'lib', 'bin.js');
  const args = [join(options.source, 'bin', 'uniterra'), INSTALL];
  if (options.options.binDir !== undefined) args.push('--bin-dir', options.options.binDir);
  if (options.options.dataDir !== undefined) args.push('--data-dir', options.options.dataDir);
  const result = spawnSync(process.execPath, args, {
    stdio: 'inherit',
    env: {
      ...process.env,
      DSH_HOME: options.home,
      UNITERRA_SOURCE_DIR: options.sourceRoot,
      PATH: pathWith(options.pnpmBin),
      ...(existsSync(launcher) ? { UNITERRA_DSH: launcher } : {}),
    },
  });
  if (result.error !== undefined) {
    process.stderr.write(`${LABEL}the product CLI could not start (${result.error.message})\n`);
    return 1;
  }
  return result.status ?? 1;
}

/**
 * Run one product command against the tree that was just ensured.
 * @param {string} source - the tree.
 * @param {string[]} argv - the forwarded command line.
 * @returns {number} the command's exit code.
 */
function runInstalled(source, argv, home) {
  const result = spawnSync(process.execPath, [join(source, 'bin', 'uniterra'), ...argv], {
    stdio: 'inherit',
    env: { ...process.env, DSH_HOME: home },
  });
  if (result.error !== undefined) {
    process.stderr.write(`${LABEL}the product CLI could not start (${result.error.message})\n`);
    return 1;
  }
  return result.status ?? 1;
}

/**
 * One sentence for a thrown value.
 * @param {unknown} error - the value.
 * @returns {string} the sentence.
 */
function describe(error) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Record where the delivery came from, so `doctor` can report it and
 * `uninstall --purge` can remove the trees. Written after a successful
 * registration, atomically.
 * @param {string} home - the product home.
 * @param {{root: string, source: string, version: string, installedAt: string}} record - the delivery.
 */
function writeHomeRecord(home, record) {
  mkdirSync(home, { recursive: true });
  const path = join(home, HOME_RECORD);
  const temporary = `${path}.${String(process.pid)}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(record, null, 2)}\n`);
  renameSync(temporary, path);
}

/**
 * One rewriting progress line while stderr is a terminal; one line per message
 * otherwise, so a piped log stays readable.
 * @returns {{report: (message: string) => void, end: () => void}} the reporter.
 */
function reporter() {
  const interactive = process.stderr.isTTY === true;
  let open = false;
  return {
    report(message) {
      if (!interactive) {
        process.stderr.write(`${LABEL}${message}\n`);
        return;
      }
      process.stderr.write(`\r${LABEL}${message}`);
      open = true;
    },
    end() {
      if (open) process.stderr.write('\n');
      open = false;
    },
  };
}
