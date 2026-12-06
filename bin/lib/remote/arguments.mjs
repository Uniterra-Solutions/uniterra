/**
 * What a subcommand was asked, and what happened to it.
 *
 * Answering "does the remote feature still exist without this file?" — no, every
 * subcommand builds its answer with these, and every failure a person reads is
 * printed by them.
 *
 * Four small readings and two prints. They are here, apart from the subcommands,
 * because a hundred lines of flag parsing in front of the first sentence a person
 * reads is how a file stops being readable; the parsing is decided once and the
 * printing is decided once, and both are complete on their own.
 *
 * The printing rule the whole feature rests on is here too: `--json` is answered
 * on failure as well as on success. The entry's own failure path prints prose,
 * which an agent cannot parse, so a failure printed for a caller that asked for
 * JSON carries the reason, the sentence, the hint and the facts, and exits
 * non-zero. An agent must never have to read a sentence to learn that something
 * failed.
 */

import { remoteSentence } from '../../../packages/uniterra/src/remote-messages.js';
import { readRemoteRecord } from '../../../packages/uniterra/src/remote-record.js';

/** Exit status for a refused subcommand. */
export const FAILED = 1;

/**
 * Whether the arguments ask for JSON.
 * @param args - the arguments after the subcommand.
 * @returns whether `--json` was given.
 */
export function wantsJson(args) {
  return args.includes('--json');
}

/**
 * The value of `--name value` or `--name=value`.
 * @param args - the arguments.
 * @param name - the flag name without dashes.
 * @returns the value, or undefined.
 */
export function optionValue(args, name) {
  for (let index = 0; index < args.length; index += 1) {
    const one = args[index];
    if (one === `--${name}`) return args[index + 1];
    if (one.startsWith(`--${name}=`)) return one.slice(name.length + 3);
  }
  return undefined;
}

/**
 * Whether a flag is present.
 * @param args - the arguments.
 * @param name - the flag name without dashes.
 * @returns whether it is there.
 */
export function hasFlag(args, name) {
  return args.includes(`--${name}`);
}

/**
 * The arguments that are not flags and not the value of a value-taking flag.
 * @param args - the arguments.
 * @param valueFlags - the flag names that take a value.
 * @returns the positionals, in order.
 */
export function positionalsOf(args, valueFlags) {
  const values = [];
  for (let index = 0; index < args.length; index += 1) {
    const one = args[index];
    if (one.startsWith('--')) {
      if (!one.includes('=') && valueFlags.includes(one.slice(2))) index += 1;
      continue;
    }
    values.push(one);
  }
  return values;
}

/**
 * Print one subcommand's result, as JSON or as prose.
 * @param args - the arguments.
 * @param body - the facts to print.
 * @param lines - the prose lines when JSON was not asked for.
 */
export function printResult(args, body, lines) {
  if (wantsJson(args)) {
    process.stdout.write(`${JSON.stringify(body, null, 2)}\n`);
    return;
  }
  for (const line of lines) process.stdout.write(`${line}\n`);
}

/**
 * Report a failure, in the shape the caller asked for, and give the status.
 *
 * The sentence itself comes from the shared table, so a person reading the CLI
 * and a person reading the desktop window see the same words.
 *
 * @param args - the arguments.
 * @param reason - the reason name.
 * @param facts - the facts the sentence needs.
 * @param extra - more fields for the JSON body.
 * @returns the exit status.
 */
export function fail(args, reason, facts, extra = {}) {
  const answer = remoteSentence(reason, facts);
  if (wantsJson(args)) {
    process.stdout.write(
      `${JSON.stringify({ ok: false, ...extra, reason, message: answer.sentence, hint: answer.hint }, null, 2)}\n`,
    );
  } else {
    process.stderr.write(`uniterra: ${answer.sentence}\n`);
    process.stderr.write(`uniterra: ${answer.hint}\n`);
    if (typeof extra.detail === 'string' && extra.detail !== '')
      process.stderr.write(`uniterra: ${extra.detail}\n`);
  }
  return FAILED;
}

/**
 * Read the record, turning its two bad outcomes into the shared sentences.
 * @param home - the product home.
 * @param args - the arguments, for the output shape.
 * @returns the connections and current, or undefined when a failure was printed.
 */
export function readOrReport(home, args) {
  const read = readRemoteRecord({ home });
  if (read.kind === 'unreadable') {
    fail(args, 'settings-unreadable', {}, { detail: read.detail });
    return undefined;
  }
  if (read.kind === 'unsupported') {
    fail(args, 'schema-incompatible', {}, { detail: `format ${String(read.schemaVersion)}` });
    return undefined;
  }
  if (read.kind === 'absent') return { current: null, connections: [] };
  return read.record;
}
