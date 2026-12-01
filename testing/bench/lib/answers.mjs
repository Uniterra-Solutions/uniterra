/**
 * The plugin manager's own answer file, read back off the machine.
 *
 * The manager keeps no second copy of the plugin state. What it remembers is
 * which disablement the user has already answered: one file beside the profile
 * manifest, keyed by the plugin name and the `disabledAt` stamp of the
 * disablement it answers (`packages/uniterra-plugin-manager/src/decisions.js`).
 * A new disablement carries a new stamp, so it is a new question; an answered one
 * is not asked again.
 *
 * That file is **not plugin state**. Whether a plugin is disabled is in the
 * startup check's record (`uniterra.startupCheck`), written by a boot; this file
 * only says whether the user answered the question the boot raised. The bench
 * therefore reads it after every boot and reports it, and it writes it only when
 * the sample makes the user keep a disablement — the user action, performed the
 * way the product performs it.
 *
 * The format is the manager's, not a second one: `schemaVersion` 1 and an
 * `answers` list of `{ name, disabledAt }`. {@link writeManagerAnswer} calls the
 * manager's own `writeAnswer` when that module can be imported from this tree;
 * when it cannot, the bench writes the same file itself, mirroring the manager
 * exactly — the same refusal to write over answers it cannot read, the same
 * order, the same atomic replace — and the result says which route was taken.
 */

import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from './bundled-manifest.mjs';
import { fault } from './fault.mjs';
import { profileDir } from './profile-manifest.mjs';

/** The answer file's name inside a profile directory (the manager's `ANSWER_FILENAME`). */
const answerFilename = 'uniterra-plugin-manager.json';

/** The format this module understands (the manager's `ANSWER_SCHEMA_VERSION`). */
const answerSchemaVersion = 1;

/** The manager module that owns this file's format and its one write. */
const managerDecisionsPath = join(repoRoot, 'packages', 'uniterra-plugin-manager', 'src', 'decisions.js');

/**
 * Whether a value is a plain JSON object.
 * @param value - the value.
 * @returns whether it is a non-null, non-array object.
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Whether a value is one answered disablement.
 * @param value - the value.
 * @returns whether it is an answer.
 */
function isAnswer(value) {
  return isPlainObject(value)
    && typeof value.name === 'string' && value.name !== ''
    && typeof value.disabledAt === 'string' && value.disabledAt !== '';
}

/**
 * The answer file of one profile.
 * @param home - the absolute Harness home.
 * @param profile - the profile name.
 * @returns the absolute path of `<home>/profiles/<name>/uniterra-plugin-manager.json`.
 */
export function answerFilePath(home, profile) {
  return join(profileDir(home, profile), answerFilename);
}

/**
 * Read the answers one profile already holds.
 * @param options - the machine.
 * @param options.home - the absolute Harness home.
 * @param options.profile - the profile name.
 * @returns {{ kind: 'absent' | 'ok' | 'unreadable', file: string, entries: object[], why?: string }}
 *   the answers, or why there are none to read. A file that exists but cannot be
 *   used is reported, never treated as empty.
 */
export function readManagerAnswers({ home, profile }) {
  const file = answerFilePath(home, profile);
  let raw;
  try {
    raw = readFileSync(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return { kind: 'absent', file, entries: [] };
    return { kind: 'unreadable', file, entries: [], why: 'the answer file cannot be read: ' + String(error) };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return { kind: 'unreadable', file, entries: [], why: 'the answer file is not valid JSON: ' + error.message };
  }
  if (!isPlainObject(parsed)) {
    return { kind: 'unreadable', file, entries: [], why: 'the answer file must hold a JSON object' };
  }
  if (parsed.schemaVersion !== answerSchemaVersion) {
    return {
      kind: 'unreadable',
      file,
      entries: [],
      why: 'the answer file declares schemaVersion ' + JSON.stringify(parsed.schemaVersion) + ' instead of ' + String(answerSchemaVersion),
    };
  }
  if (!Array.isArray(parsed.answers) || !parsed.answers.every(isAnswer)) {
    return { kind: 'unreadable', file, entries: [], why: 'the answer file must hold an "answers" list of { name, disabledAt } entries' };
  }
  return { kind: 'ok', file, entries: parsed.answers.map(entry => ({ name: entry.name, disabledAt: entry.disabledAt })) };
}

/**
 * Write one answer with the bench's own mirror of the manager's writer. This is
 * the fallback path; {@link writeManagerAnswer} prefers the manager's own code.
 * @param options - the machine and the answer.
 * @param options.home - the absolute Harness home.
 * @param options.profile - the profile name.
 * @param options.name - the plugin the answer names.
 * @param options.disabledAt - the stamp of the disablement it answers.
 * @returns {{ kind: 'written' | 'unchanged', file: string }} whether the file changed.
 * @throws {import('./fault.mjs').BenchFault} when the answer cannot be recorded
 *   over the answers already on the machine.
 */
function writeAnswerWithMirror({ home, profile, name, disabledAt }) {
  const file = answerFilePath(home, profile);
  const current = readManagerAnswers({ home, profile });
  if (current.kind === 'unreadable') {
    throw fault(
      'answer-unwritable',
      'the answers already in ' + file + ' cannot be read, so this answer was not written over them: ' + current.why,
      { file },
    );
  }
  const existing = current.entries.find(entry => entry.name === name);
  if (existing !== undefined && existing.disabledAt === disabledAt) return { kind: 'unchanged', file };
  const answers = [...current.entries.filter(entry => entry.name !== name), { name, disabledAt }]
    .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
  const mode = existsSync(file) ? statSync(file).mode & 0o777 : 0o600;
  const temporary = file + '.uniterra-plugin-manager.tmp';
  try {
    writeFileSync(temporary, JSON.stringify({ schemaVersion: answerSchemaVersion, answers }, undefined, 2) + '\n', { mode });
    renameSync(temporary, file);
  } catch (error) {
    throw fault('answer-unwritable', 'the answer could not be recorded at ' + file, { file, message: error.message });
  }
  return { kind: 'written', file };
}

/**
 * Record one answer the way the product records it: through the plugin manager's
 * own `writeAnswer` when that module is importable from this tree, else by
 * writing the same file with the same shape here.
 * @param options - the machine and the answer.
 * @param options.home - the absolute Harness home.
 * @param options.profile - the profile name.
 * @param options.name - the plugin the answer names.
 * @param options.disabledAt - the stamp of the disablement it answers.
 * @returns {Promise<{ kind: 'written' | 'unchanged', via: 'manager' | 'bench', file: string, why?: string }>}
 *   whether the file changed, and which code wrote it.
 * @throws {import('./fault.mjs').BenchFault} when the answer cannot be recorded.
 */
export async function writeManagerAnswer({ home, profile, name, disabledAt }) {
  const file = answerFilePath(home, profile);
  let manager;
  let why;
  try {
    manager = await import(pathToFileURL(managerDecisionsPath).href);
  } catch (error) {
    why = 'the manager\'s own write path (' + managerDecisionsPath + ') cannot be imported: ' + String(error?.message ?? error)
      + '; the bench wrote the same file itself';
  }
  if (manager !== undefined && typeof manager.writeAnswer !== 'function') {
    why = 'the manager module ' + managerDecisionsPath + ' exports no writeAnswer; the bench wrote the same file itself';
    manager = undefined;
  }
  if (manager === undefined) {
    const written = writeAnswerWithMirror({ home, profile, name, disabledAt });
    return { ...written, via: 'bench', why };
  }
  let outcome;
  try {
    outcome = manager.writeAnswer(profileDir(home, profile), { name, disabledAt });
  } catch (error) {
    // The manager's writer reports a failure by returning it, but a throw is
    // still possible; either way the answer was not recorded, and the bench
    // reports that as its own fault rather than as a result.
    throw fault('answer-unwritable', 'the plugin manager failed to record the answer at ' + file, {
      file,
      message: String(error?.message ?? error),
    });
  }
  if (outcome.kind === 'failed') {
    throw fault('answer-unwritable', 'the plugin manager refused to record the answer at ' + file + ': ' + outcome.detail, { file });
  }
  return { kind: outcome.kind === 'unchanged' ? 'unchanged' : 'written', via: 'manager', file };
}
