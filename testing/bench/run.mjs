#!/usr/bin/env node
/**
 * Take one sample from the command line and print its result as JSON.
 *
 *   node testing/bench/run.mjs testing/bench/samples/first-start.json
 *   node testing/bench/run.mjs <sample.json> --keep    # keep the scratch machine
 *
 * The exit status separates the two things a reader must not confuse:
 *
 *   0   the sample was taken. Whether the application started, exited, or
 *       failed is in the result, under `boots[].outcome`; that is the
 *       application's business, not the runner's.
 *   1   the bench could not take the sample at all. The fault's code and its
 *       evidence are printed to stderr, and no result is printed: a broken
 *       instrument never looks like a boot result.
 *
 * The launcher is `dsh` from `PATH`; set `UNITERRA_BENCH_DSH` to another one.
 */

import { BenchFault, readSampleFile, takeSample } from './index.mjs';

/**
 * What a human needs from the launcher, printed once so a run is reproducible.
 * @param options - the parsed command line.
 * @returns the note.
 */
function header(options) {
  return {
    file: options.path,
    launcher: process.env.UNITERRA_BENCH_DSH ?? 'dsh',
  };
}

const argv = process.argv.slice(2);
const keep = argv.includes('--keep');
const paths = argv.filter(argument => !argument.startsWith('--'));
if (paths.length !== 1) {
  process.stderr.write('usage: node testing/bench/run.mjs <sample.json> [--keep]\n');
  process.exit(1);
}

const options = { path: paths[0], keep };
try {
  const sample = readSampleFile(options.path);
  const result = await takeSample(sample, { keep });
  process.stdout.write(JSON.stringify({ ...header(options), ...result }, undefined, 2) + '\n');
} catch (error) {
  if (error instanceof BenchFault) {
    process.stderr.write(
      JSON.stringify(
        {
          ...header(options),
          benchFault: { code: error.code, message: error.message, detail: error.detail },
        },
        undefined,
        2,
      ) + '\n',
    );
    process.exit(1);
  }
  throw error;
}