#!/usr/bin/env node
/**
 * Check that no user-facing failure speaks in this product's internal nouns.
 *
 * The point of the rule is that a person meeting a failure is frightened and
 * out of patience, and the words this product used to print described its own
 * internals. The rule is only worth anything if a new message cannot quietly
 * bring those words back, so this file enumerates the messages a person can
 * actually read and fails when one of them uses the wrong vocabulary
 * (REQ-A-C-2).
 *
 * The list of forbidden words is short and exact. It is not a style rule: each
 * of these appears when a message leaks a name the person has no way to know,
 * and every one of them was seen on a real failure path before this release.
 *
 *   node scripts/check-user-messages.mjs
 *
 * The baseline is measured, not assumed: the check prints how many
 * user-facing messages it read, so a shrinking number is visible and a growing
 * one is not silently absorbed.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const label = '[user-messages]';
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The words a person must never have to read in a failure. Each is a name this
 * product uses internally, and none of them is needed to tell someone what
 * happened or what to do.
 */
const FORBIDDEN = [
  // Every word here is on the PRD's list (REQ-A-C-2), and the list is checked
  // against the PRD below, because a gate that scans a shorter list than the
  // requirement states is a gate that reports green and means nothing.
  'record',
  'home',
  'state.json',
  'gateway-unverified',
  'process ',
  'the vendored tree',
  'loopback',
  'profile',
];

/**
 * The words the requirement names, transcribed from PRD REQ-A-C-2.
 *
 * Kept as a literal so a change to `FORBIDDEN` is caught by the test that
 * compares the two, rather than passing unnoticed.
 */
export const PRD_FORBIDDEN = [
  'record',
  'home',
  'state.json',
  'gateway-unverified',
  'process <pid>',
  'the vendored tree',
  'loopback',
  'profile',
];

/**
 * The files that carry messages a person reads. A failure printed by any of
 * these lands in front of a user; anything else in the tree is internal.
 */
const SOURCES = [
  // The entry itself: it prints user-facing lines of its own, and a gate that
  // skips the file a person actually runs proves the wrong thing.
  'bin/uniterra',
  'bin/lib/refusals.mjs',
  'bin/lib/update.mjs',
  'bin/lib/gateway.mjs',
  'bin/lib/uninstall.mjs',
  // The space rules moved into the bundle that serves them, and they print
  // sentences a person reads there too (`uniterra space` shows them), so the
  // scan follows the words rather than the directory they used to live in.
  'packages/uniterra-space/src/errors.js',
  'packages/uniterra-space/src/space.js',
  'packages/uniterra-space/src/overview.js',
  'packages/uniterra-space/src/banner.js',
  'packages/uniterra-space/src/footprint.js',
  'packages/uniterra-space/src/reclaim-space.js',
  'packages/uniterra-space/src/launches.js',
  'bin/lib/status.mjs',
  'bin/lib/sessions.mjs',
  // The remote feature prints sentences a person reads on failure. Its words are
  // the product's, so they are held to the product's vocabulary like the rest.
  // The feature is a directory now; every file in it that can print is listed,
  // and a test holds the list against the directory so a new file cannot be
  // added without being scanned.
  'bin/lib/remote/index.mjs',
  'bin/lib/remote/credential.mjs',
  'bin/lib/remote/arguments.mjs',
  'bin/lib/remote/machines.mjs',
  'bin/lib/remote/keys.mjs',
  'bin/lib/remote/secret.mjs',
  'bin/lib/remote/seek.mjs',
  'bin/lib/remote/test.mjs',
  'bin/lib/remote/tunnel.mjs',
  'bin/lib/remote/transport.mjs',
  'packages/uniterra/src/remote-messages.js',
  // The line a first start prints about the retired messaging bridge.
  'bin/lib/retired-im.mjs',
  'packages/uniterra/bootstrap/install-report.mjs',
  'packages/uniterra/bootstrap/main.js',
];

/**
 * The lines that are user-facing sentences rather than code.
 *
 * A message is a string literal that a person will read: the `message` and
 * `hint` of a refusal, a line written to stderr, and the sentences a report
 * module hands back. This finds them by shape, because matching on the code that
 * prints them would miss the messages a helper returns.
 * @param {string} source - a file's text.
 * @returns {{line: number, text: string}[]} the sentences.
 */
function sentencesOf(source) {
  const sentences = [];
  const lines = source.split('\n');
  lines.forEach((text, index) => {
    const trimmed = text.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
    // A quoted string that reads like a sentence: it carries a space and enough
    // letters to be prose rather than an identifier.
    for (const match of text.matchAll(
      /'([^'\\]*(?:\\.[^'\\]*)*)'|`([^`\\]*(?:\\.[^`\\]*)*)`|"([^"\\]*(?:\\.[^"\\]*)*)"/gu,
    )) {
      const value = match[1] ?? match[2] ?? match[3] ?? '';
      if (!/\s/u.test(value)) continue;
      if (!/[a-z]{3}/iu.test(value)) continue;
      sentences.push({ line: index + 1, text: value });
    }
  });
  return sentences;
}

/**
 * Whether a sentence is prose a person reads, as opposed to a shell command or
 * a path handed to a program.
 * @param {string} text - the sentence.
 * @returns {boolean} whether it is prose.
 */
function isProse(text) {
  const trimmed = text.trim();
  if (trimmed === '') return false;
  if (/^[`$]/u.test(trimmed)) return false;
  if (/^[./~]/u.test(trimmed)) return false;
  // A shell command handed to a program is not a sentence a person reads, but
  // "uniterra cannot read ..." is: the product's own name opens most of the
  // sentences it prints, so a prefix rule would have skipped nearly all of them.
  // A command is recognisable by having no sentence punctuation and no capital
  // letter after the command name.
  if (/^[a-z-]+(?:\s+[a-z-]+)*$/u.test(trimmed)) return false;
  return true;
}

const violations = [];
let sentences = 0;
for (const relativePath of SOURCES) {
  const path = join(repoRoot, relativePath);
  if (!existsSync(path)) {
    violations.push({
      file: relativePath,
      line: 0,
      rule: 'missing-source',
      message: 'a file this check reads does not exist',
    });
    continue;
  }
  const source = readFileSync(path, 'utf8');
  for (const sentence of sentencesOf(source)) {
    if (!isProse(sentence.text)) continue;
    sentences += 1;
    for (const word of FORBIDDEN) {
      // An environment variable is a name the person may have to type, and
      // `DSH_HOME` is not the internal noun "home" — matching inside an
      // upper-case name would make the gate cry wolf about a string the user
      // legitimately needs.
      const haystack = sentence.text.replace(/\b[A-Z][A-Z0-9_]{2,}\b/gu, '');
      if (!haystack.toLowerCase().includes(word)) continue;
      violations.push({
        file: relativePath,
        line: sentence.line,
        rule: 'internal-noun',
        message: `a sentence a person reads contains ${JSON.stringify(word)}: ${JSON.stringify(sentence.text)}`,
      });
    }
  }
}

if (sentences === 0) {
  violations.push({
    file: SOURCES[0],
    line: 0,
    rule: 'empty-scan',
    message: 'this check found no user-facing sentence at all, so it proves nothing',
  });
}

if (violations.length > 0) {
  for (const violation of violations) {
    console.error(
      `${label} ${violation.file}:${String(violation.line)}: ${violation.rule}: ${violation.message}`,
    );
  }
  console.error(
    `${label} FAIL (${String(violations.length)} violation${violations.length === 1 ? '' : 's'})`,
  );
  process.exit(1);
}

console.log(
  `${label} read ${String(SOURCES.length)} files and ${String(sentences)} user-facing sentences`,
);
console.log(
  `${label} ok — no user-facing sentence uses ${FORBIDDEN.map((word) => JSON.stringify(word)).join(', ')}`,
);
