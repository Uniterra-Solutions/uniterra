/**
 * What a first install owes the person running it: the cost before it starts, a
 * named stage while it runs, and a clean state if they stop it.
 *
 * The first install is the one moment a person is still deciding whether to
 * trust the product. Being surprised by a ten-minute wait when the product said
 * "a few minutes" makes it feel careless; being stopped at minute eight because
 * a compiler is missing, after downloading several gigabytes, is how an app gets
 * deleted. So:
 *
 *   - the cost is stated before the first byte is fetched (REQ-F-F1-1);
 *   - the tools are checked before the download, so a missing one costs seconds
 *     rather than minutes (REQ-F-F1-2);
 *   - the run moves through a fixed set of named stages, each with its own
 *     estimate or an honest "no estimate" (REQ-F-F1-3);
 *   - stopping says what was cleaned up and leaves no half tree behind
 *     (REQ-F-F1-4).
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** The stages a first install moves through, named the way a person thinks of them. */
export const STAGES = Object.freeze([
  { id: 'download', title: 'Downloading', estimate: 'about a minute on a fast connection' },
  { id: 'unpack', title: 'Unpacking', estimate: undefined },
  { id: 'dependencies', title: 'Installing dependencies', estimate: 'about 3 minutes' },
  { id: 'build', title: 'Building', estimate: 'about 8 minutes' },
]);

/**
 * What this install will cost, as the lines the person reads before it starts.
 *
 * The numbers are ranges on purpose: a single figure would be wrong on almost
 * every machine, and a wrong figure is worse than an honest range. The disk
 * figure is what the delivered tree plus its build output take, which is the one
 * number a person can act on ("do I have room").
 * @returns {string[]} the lines.
 */
export function costLinesOf() {
  return [
    '',
    '  Disk   about 6 GB (about 3 GB of it removable afterwards)',
    '  Time   roughly 10-20 minutes, depending on network and machine',
    '  Tools  git and a C compiler (you will be told plainly if one is missing)',
    '',
    'Press Enter to begin, Ctrl-C to cancel at any time.',
    '',
  ];
}

/**
 * The tools a build needs, in the order it meets them.
 * @returns {{command: string, probe: string[], label: string, install: string}[]} the tools.
 */
export function requiredTools() {
  return [
    {
      command: 'git',
      probe: ['--version'],
      label: 'git',
      install: 'install the Xcode Command Line Tools (`xcode-select --install`)',
    },
    {
      command: 'cc',
      probe: ['--version'],
      label: 'a C compiler',
      install: 'install the Xcode Command Line Tools (`xcode-select --install`)',
    },
  ];
}

/**
 * Check that a tool is runnable, by running it.
 * @param {{command: string, probe: string[]}} tool - the tool.
 * @param {(command: string, args: string[]) => {status: number | null, error?: Error}} run - how to run it.
 * @returns {boolean} whether it ran.
 */
function runs(tool, run) {
  const outcome = run(tool.command, tool.probe);
  return outcome.error === undefined && outcome.status === 0;
}

/**
 * What this machine is missing, checked before anything is downloaded.
 * @param {(command: string, args: string[]) => {status: number | null, error?: Error}} [run] - how to run a probe.
 * @returns {{missing: object[]}} the tools that are not there.
 */
export function missingToolsOf(
  run = (command, args) => spawnSync(command, args, { encoding: 'utf8' }),
) {
  return { missing: requiredTools().filter((tool) => !runs(tool, run)) };
}

/**
 * The refusal for a missing tool: what is missing, how to install it, and the
 * fact that nothing was downloaded (REQ-F-F1-2).
 * @param {object[]} missing - the missing tools.
 * @returns {string[]} the lines.
 */
export function missingToolLinesOf(missing) {
  const names = missing.map((tool) => tool.label).join(' and ');
  const install = missing[0].install;
  return [
    `This machine needs ${names} to build uniterra.`,
    'Nothing was downloaded.',
    `Install it (${install}), then try again.`,
  ];
}

/**
 * One stage line, as the person reading it sees it.
 * @param {number} index - the stage's position, from zero.
 * @param {object} stage - the stage.
 * @param {number} total - how many stages there are.
 * @param {string} [detail] - what is happening, when it is known.
 * @returns {string} the line.
 */
export function stageLineOf(index, stage, total, detail) {
  const counter = `[${String(index + 1)}/${String(total)}]`;
  const title = `${stage.title}`.padEnd(23);
  const tail =
    detail ?? (stage.estimate === undefined ? 'no estimate for this step' : stage.estimate);
  return `${counter} ${title} ${tail}`;
}

/**
 * A stage's completion line, which stays in the scrollback.
 * @param {number} index - the stage's position, from zero.
 * @param {object} stage - the stage.
 * @param {number} total - how many stages there are.
 * @returns {string} the line.
 */
export function stageDoneLineOf(index, stage, total) {
  return `[${String(index + 1)}/${String(total)}] ${`${stage.title}`.padEnd(23)} done`;
}

/**
 * A reporter that shows named stages.
 *
 * A terminal gets one line per stage when it finishes, so a failure leaves a
 * readable history above it; a pipe gets one plain line per stage and no cursor
 * rewriting at all (REQ-F-F1-3).
 * @param {{interactive?: boolean, write?: (text: string) => void}} [io] - the destination.
 * @returns {{stage: (index: number, detail?: string) => void, done: (index: number) => void, note: (text: string) => void}} the reporter.
 */
export function stageReporter({
  interactive = process.stderr.isTTY === true,
  write = (text) => process.stderr.write(text),
} = {}) {
  let current;
  return {
    stage(index, detail) {
      current = index;
      const line = stageLineOf(index, STAGES[index], STAGES.length, detail);
      write(interactive ? `${line}\n` : `${line}\n`);
    },
    done(index) {
      current = undefined;
      write(`${stageDoneLineOf(index, STAGES[index], STAGES.length)}\n`);
    },
    note(text) {
      void current;
      write(`${text}\n`);
    },
  };
}

/**
 * Remove what an interrupted install left in the source root.
 *
 * A stopped run must not leave a directory that a later run reads as a tree, nor
 * an archive half downloaded that nobody owns (REQ-F-F1-4). Only the two shapes
 * this installer writes mid-run are touched: a `.staging-*` directory and a
 * `*.tmp` file. A completed tree and a completed archive are someone's, and are
 * left alone.
 * @param {string} sourceRoot - where the trees are kept.
 * @returns {string[]} what was removed, for the sentence the user reads.
 */
export function cleanPartialInstall(sourceRoot) {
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
      // A file this run could not remove stays, and the sentence the caller
      // prints says what was cleaned rather than claiming more.
    }
  }
  return cleaned;
}

/** How large the archive cache may grow before the oldest entries go. */
export const ARCHIVE_CACHE_LIMIT = 256 * 1024 * 1024;

/**
 * Where unpacked archives are kept.
 * @param {string} sourceRoot - where the trees are kept.
 * @returns {string} the cache directory.
 */
export function archiveCacheOf(sourceRoot) {
  return join(sourceRoot, '.archives');
}

/**
 * Move an unpacked archive into one bounded cache.
 *
 * The delivery archive used to sit beside every version tree forever: one extra
 * file per version, never used again, that the user cannot recognise. Moving it
 * into one bounded place fixes the pipe rather than sweeping up after it on every
 * cleanup (REQ-F-F1-5, K10).
 * @param {string} archive - the archive file.
 * @param {string} sourceRoot - where the archive sits now.
 * @returns {{parked: boolean, target?: string, dropped?: string[]}} what happened.
 */
export function parkArchive(archive, sourceRoot) {
  const cache = archiveCacheOf(sourceRoot);
  const dropped = [];
  try {
    mkdirSync(cache, { recursive: true });
    const target = join(cache, archive.slice(archive.lastIndexOf('/') + 1));
    renameSync(archive, target);
    const kept = readdirSync(cache)
      .map((name) => {
        const path = join(cache, name);
        try {
          const stats = statSync(path);
          return { name, path, size: stats.size, mtime: stats.mtimeMs };
        } catch {
          return { name, path, size: 0, mtime: 0 };
        }
      })
      .sort((left, right) => right.mtime - left.mtime);
    let total = 0;
    for (const entry of kept) {
      total += entry.size;
      if (total > ARCHIVE_CACHE_LIMIT) {
        try {
          rmSync(entry.path, { force: true });
          dropped.push(entry.name);
        } catch {
          // The next run sweeps again.
        }
      }
    }
    return { parked: true, target, dropped };
  } catch {
    // Parking is tidiness, not correctness: a tree that is already complete is
    // still complete with the archive beside it.
    return { parked: false, dropped };
  }
}
