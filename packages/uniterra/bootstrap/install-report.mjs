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
export function missingToolsOf(run = (command, args) => spawnSync(command, args, { encoding: 'utf8' })) {
  return { missing: requiredTools().filter(tool => !runs(tool, run)) };
}

/**
 * The refusal for a missing tool: what is missing, how to install it, and the
 * fact that nothing was downloaded (REQ-F-F1-2).
 * @param {object[]} missing - the missing tools.
 * @returns {string[]} the lines.
 */
export function missingToolLinesOf(missing) {
  const names = missing.map(tool => tool.label).join(' and ');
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
  const tail = detail ?? (stage.estimate === undefined ? 'no estimate for this step' : stage.estimate);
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
export function stageReporter({ interactive = process.stderr.isTTY === true, write = text => process.stderr.write(text) } = {}) {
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
