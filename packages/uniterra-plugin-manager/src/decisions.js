/**
 * The manager's own record: which disablement the user has already answered.
 *
 * The startup check's record (`uniterra.startupCheck`) is the only place a
 * plugin's class and its disablement live, and it must not change when the
 * user answers a dialog — answering "keep" leaves the plugin disabled, and the
 * check re-enables it only when its requirements are met again. So the answer
 * needs a home of its own: this file, next to the profile manifest, keyed by
 * the plugin name and the `disabledAt` stamp of the disablement it answers.
 *
 * A new disablement carries a new stamp, so it is a new question; an answered
 * one is not asked again. Nothing here classifies a plugin, and nothing here
 * can enable or disable one: it is the manager remembering an answer, not a
 * second copy of the plugin state.
 *
 * The file is written atomically — a reader sees the previous file or the new
 * one — and only when the answer is new.
 */

import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The file format this module writes; another number is another format. */
const ANSWER_SCHEMA_VERSION = 1;

/** The file's name inside the profile directory. */
const ANSWER_FILENAME = 'uniterra-plugin-manager.json';

/**
 * One answered disablement.
 * @typedef {{ name: string, disabledAt: string }} Answer
 */

/**
 * The read result: usable (`ok`), not written yet (`absent`), or unusable
 * (`unreadable`, with the named reason).
 * @typedef {{ kind: 'ok', answers: Answer[] }
 *   | { kind: 'absent' }
 *   | { kind: 'unreadable', detail: string }} AnswersRead
 */

/**
 * Whether a value is a plain JSON object.
 * @param value - the value.
 * @returns whether it is a non-null, non-array object.
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Whether a value is an answered disablement.
 * @param value - the value.
 * @returns whether it is an answer.
 */
function isAnswer(value) {
  return (
    isPlainObject(value) &&
    typeof value.name === 'string' &&
    value.name !== '' &&
    typeof value.disabledAt === 'string' &&
    value.disabledAt !== ''
  );
}

/**
 * The absolute path of the answer file.
 * @param profileDir - the absolute profile directory.
 * @returns the path.
 */
function answerPathOf(profileDir) {
  return join(profileDir, ANSWER_FILENAME);
}

/**
 * Read the answers this profile already holds.
 * @param profileDir - the absolute profile directory.
 * @returns the read result. A file that exists but cannot be used is reported,
 * never treated as empty: writing over it would silently drop earlier answers.
 */
export function readAnswers(profileDir) {
  const path = answerPathOf(profileDir);
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return { kind: 'absent' };
    return { kind: 'unreadable', detail: `${path} cannot be read (${String(error)})` };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return { kind: 'unreadable', detail: `${path} is not valid JSON (${String(error)})` };
  }
  if (!isPlainObject(parsed))
    return { kind: 'unreadable', detail: `${path} must hold a JSON object` };
  if (parsed.schemaVersion !== ANSWER_SCHEMA_VERSION) {
    return {
      kind: 'unreadable',
      detail: `${path} declares schemaVersion ${JSON.stringify(parsed.schemaVersion)} instead of ${String(ANSWER_SCHEMA_VERSION)}`,
    };
  }
  if (!Array.isArray(parsed.answers) || !parsed.answers.every(isAnswer)) {
    return {
      kind: 'unreadable',
      detail: `${path} must hold an "answers" list of { name, disabledAt } entries`,
    };
  }
  return { kind: 'ok', answers: parsed.answers };
}

/**
 * The `disabledAt` stamp the user already answered for a plugin.
 * @param answers - the answers read from the profile.
 * @param name - the package name.
 * @returns the stamp, or undefined when this disablement is unanswered.
 */
export function answeredStampOf(answers, name) {
  return answers.find((answer) => answer.name === name)?.disabledAt;
}

/**
 * Record one answer, replacing any earlier answer for the same plugin.
 * @param profileDir - the absolute profile directory.
 * @param answer - the plugin and the disablement stamp it answers.
 * @returns whether the file changed, or the reason it could not be written.
 */
export function writeAnswer(profileDir, answer) {
  const current = readAnswers(profileDir);
  if (current.kind === 'unreadable') {
    // The path a person reads, under a name that does not repeat a word this
    // product keeps to itself.
    const answersAt = answerPathOf(profileDir);
    return {
      kind: 'failed',
      detail: `the answers already saved in ${answersAt} cannot be read, so this answer was not written over them: ${current.detail}`,
    };
  }
  const answers = current.kind === 'ok' ? current.answers : [];
  const existing = answers.find((candidate) => candidate.name === answer.name);
  if (existing !== undefined && existing.disabledAt === answer.disabledAt)
    return { kind: 'unchanged' };
  const next = [
    ...answers.filter((candidate) => candidate.name !== answer.name),
    { name: answer.name, disabledAt: answer.disabledAt },
  ].sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
  const path = answerPathOf(profileDir);
  const mode = existsSync(path) ? statSync(path).mode & 0o777 : 0o600;
  const temporary = `${path}.uniterra-plugin-manager.tmp`;
  try {
    writeFileSync(
      temporary,
      `${JSON.stringify({ schemaVersion: ANSWER_SCHEMA_VERSION, answers: next }, undefined, 2)}\n`,
      { mode },
    );
    renameSync(temporary, path);
  } catch (error) {
    return { kind: 'failed', detail: `${path} cannot be written (${String(error)})` };
  }
  return { kind: 'written' };
}
