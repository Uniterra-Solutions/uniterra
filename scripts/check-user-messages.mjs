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

import { existsSync, readdirSync, readFileSync } from 'node:fs';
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
 *
 * The list is kept by hand, which is how it fell sixty-four files behind the
 * tree: a module that printed a sentence was never added, so its words were
 * never read. Each entry therefore carries the reason it is here — a reader
 * deciding whether a new file belongs should be able to decide by comparison.
 * A file is left out when everything it returns is a value a program branches
 * on (an `ok`/`absent` verdict, a path, a pid) rather than a sentence a person
 * prints, and `check-user-messages.test` holds the excluded ones against the
 * directory so a file cannot drift from one class to the other unnoticed.
 */
const SOURCES = [
  // --- The entry and the CLI's own modules -------------------------------
  // The entry itself: it prints user-facing lines of its own, and a gate that
  // skips the file a person actually runs proves the wrong thing.
  'bin/uniterra',
  'bin/lib/help.mjs',
  'bin/lib/refusals.mjs',
  'bin/lib/help.mjs',
  'bin/lib/register.mjs',
  'bin/lib/locations.mjs',
  'bin/lib/update.mjs',
  'bin/lib/gateway.mjs',
  // The verdict `status` prints beside "running" or "stopped": its `detail` is
  // the sentence a person reads when the saved status and the machine disagree.
  'bin/lib/gateway/state-of.mjs',
  'bin/lib/uninstall.mjs',
  'bin/lib/install.mjs',
  'bin/lib/status.mjs',
  'bin/lib/sessions.mjs',
  // The line a first start prints about the retired messaging bridge.
  'bin/lib/retired-im.mjs',
  // The first start's own report: it is the first thing a person reads.
  'packages/uniterra/bootstrap/main.js',
  'packages/uniterra/bootstrap/source.js',
  'packages/uniterra/bootstrap/install-report.mjs',

  // --- The space feature -------------------------------------------------
  // The space rules moved into the bundle that serves them, and they print
  // sentences a person reads there too (`uniterra space` shows them), so the
  // scan follows the words rather than the directory they used to live in.
  'packages/uniterra-space/src/errors.js',
  'packages/uniterra-space/src/index.js',
  'packages/uniterra-space/src/space.js',
  'packages/uniterra-space/src/overview.js',
  'packages/uniterra-space/src/banner.js',
  'packages/uniterra-space/src/footprint.js',
  'packages/uniterra-space/src/reclaim-space.js',
  'packages/uniterra-space/src/launches.js',
  // The CLI still carries the writers: `space --refresh` and `--reclaim` run
  // them, and every reason one returns is printed above the list of what was
  // kept, so each one is a sentence a person reads.
  'bin/lib/footprint.mjs',
  'bin/lib/footprint-write.mjs',
  'bin/lib/overview.mjs',
  'bin/lib/reclaim.mjs',
  'bin/lib/reclaim-space.mjs',
  'bin/lib/reclaim-space-write.mjs',
  'bin/lib/launches.mjs',
  'bin/lib/banner.mjs',
  'bin/lib/pending-tidy.mjs',

  // --- The remote feature ------------------------------------------------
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
  'bin/lib/remote/probe.mjs',
  'packages/uniterra/src/remote-messages.js',
  'packages/uniterra/src/remote-record.js',
  'packages/uniterra/src/remote-keys.js',
  'packages/uniterra-remote/src/index.js',
  'packages/uniterra-remote/src/transport.js',
  'packages/uniterra-remote/src/commands.js',
  'packages/uniterra-remote/src/credentials.js',
  'packages/uniterra-remote/src/credential-store.js',
  'packages/uniterra-remote/src/gate.js',
  'packages/uniterra-remote/src/remote-lifecycle.js',
  'packages/uniterra-remote/src/tunnel.js',

  // --- The desktop verb and the application it publishes -----------------
  // Every sentence here is printed by `uniterra desktop` or shown by
  // `uniterra doctor`, and several are the reason a person was told to look.
  'packages/uniterra/src/index.js',
  'packages/uniterra/src/desktop.js',
  'packages/uniterra/src/app-record.js',
  'packages/uniterra/src/build-state.js',
  'packages/uniterra/src/install-app.js',
  'packages/uniterra/src/publish.js',
  'packages/uniterra/src/delivery.js',
  'packages/uniterra/src/repository.js',
  'packages/uniterra/src/brand.js',
  'packages/uniterra/src/bundle.js',

  // --- The environment the product provisions ----------------------------
  // A failed provisioning is printed to the terminal a person started the
  // product in; the `uniterra-runtime:` lines are that start's diagnostics.
  'packages/uniterra-runtime/src/index.js',
  'packages/uniterra-runtime/src/provision.js',
  'packages/uniterra-runtime/src/record.js',
  'packages/uniterra-runtime/src/environment.js',
  'packages/uniterra-runtime/src/pin.js',

  // --- The gateway and the check that guards every start ------------------
  'packages/uniterra-gateway/src/index.js',
  'packages/uniterra-gateway/src/state.js',
  'packages/uniterra-gateway/src/session-trace.js',
  'packages/uniterra-startup-check/src/index.js',
  'packages/uniterra-startup-check/src/startup-check.js',
  'packages/uniterra-startup-check/src/manifest.js',
  'packages/uniterra-startup-check/src/profile-manifest.js',
  // The package readings the check holds a start to: their `detail` is spliced
  // into the failure sentence a person reads.
  'packages/uniterra-startup-check/src/packages.js',
  'packages/uniterra-startup-check/src/compatibility.js',

  // --- The plugin manager page -------------------------------------------
  // `detail` is rendered into the page a person reads, so it is held to the
  // same vocabulary as a sentence on stderr.
  'packages/uniterra-plugin-manager/src/index.js',
  'packages/uniterra-plugin-manager/src/profile.js',
  'packages/uniterra-plugin-manager/src/view.js',
  'packages/uniterra-plugin-manager/src/decisions.js',

  // --- The small bundles whose failures still reach a person --------------
  'packages/uniterra-app-icon/src/index.js',
];

/**
 * Every `.mjs` under `bin/lib` and every `.js` under a bundle's `src`, except
 * the tests and the fixtures beside them.
 * @param {string} root - the repository root.
 * @returns {string[]} the paths the scan could have read, relative to the root.
 */
export function scannableFiles(root) {
  const found = [];
  /** @param {string} directory - the directory to walk. */
  const walk = (directory) => {
    for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
      const relativePath = `${directory}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules') continue;
        walk(relativePath);
        continue;
      }
      found.push(relativePath);
    }
  };
  walk('bin/lib');
  for (const bundle of readdirSync(join(root, 'packages'), { withFileTypes: true })) {
    if (!bundle.isDirectory()) continue;
    const src = join(root, 'packages', bundle.name, 'src');
    if (!existsSync(src)) continue;
    walk(`packages/${bundle.name}/src`);
  }
  return found
    .filter((path) => /\.m?js$/u.test(path))
    .filter((path) => !/\.test\.\.?m?js$/u.test(path))
    .filter((path) => !/test-support/u.test(path))
    .sort();
}

/** The files this check reads, so a test can hold the list against the tree. */
export const SCANNED_SOURCES = Object.freeze([...SOURCES]);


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
  // The scan reads the whole file, not one line at a time: a template literal
  // that spans lines is one sentence a person reads, and the per-line version
  // saw only its fragments — which is how `help.mjs` carried 26 banned words
  // while this gate reported green. The newline is allowed inside every
  // alternative now, and the reported line is the one the string starts on.
  const commentRanges = commentRangesOf(source);
  // Only a template literal may span lines. A quoted string that appears to is
  // two strings whose quotes were paired across the code between them, which
  // would report a whole function as one "sentence".
  for (const match of source.matchAll(
    /`((?:[^`\\]|\\[\s\S])*)`|'([^'\\\n]*(?:\\.[^'\\\n]*)*)'|"([^"\\\n]*(?:\\.[^"\\\n]*)*)"/gu,
  )) {
    const start = match.index ?? 0;
    if (commentRanges.some(([from, to]) => start >= from && start < to)) continue;
    const value = match[1] ?? match[2] ?? match[3] ?? '';
    // A quoted string that reads like a sentence: it carries a space and enough
    // letters to be prose rather than an identifier.
    if (!/\s/u.test(value)) continue;
    if (!/[a-z]{3}/iu.test(value)) continue;
    // A nested template or a quote inside the text means the match ran past the
    // literal's own end into the code around it — `shellQuote` builds one by
    // wrapping a value whose replacement text is another quoted string, and the
    // opener of that inner string is not a closing backtick.
    if (value.includes('${') && /`/.test(value)) continue;
    if (/^\s*[})\];,]/.test(value)) continue;
    sentences.push({ line: source.slice(0, start).split('\n').length, text: value });
  }
  return sentences;
}

/**
 * The byte ranges a comment occupies, so a sentence quoted inside one is not
 * mistaken for a message. Comments are blanked rather than skipped so the
 * offsets of every other match stay where they are.
 * @param {string} source - a file's text.
 * @returns {[number, number][]} the start (inclusive) and end (exclusive) of each comment.
 */
function commentRangesOf(source) {
  const ranges = [];
  for (const match of source.matchAll(/\/\*[\s\S]*?\*\/|(^|[^:\\])\/\/[^\n]*/gmu)) {
    const start = match.index ?? 0;
    const body = match[1] === undefined ? start : start + match[1].length;
    ranges.push([body, start + match[0].length]);
  }
  return ranges;
}

/**
 * The sentences this check deliberately does not hold to the vocabulary, each
 * with the reason. An exemption is a decision, and the decision has to be
 * readable here or the gate can be made green by widening it.
 *
 * The rule they share: the requirement forbids a word that "describes this
 * product's internals" when a person would understand nothing from it. These
 * four name a key of a settings file the person can open and find, so removing
 * the word would remove the only way to act on the message.
 */
const EXEMPT = [
  {
    file: 'packages/uniterra-startup-check/src/manifest.js',
    contains: '"profiles" must list at least one name',
    reason:
      '"profiles" is a key of manifests/bundled.json; a person repairing the file needs the key spelled the way the file spells it.',
  },
  {
    file: 'packages/uniterra-startup-check/src/profile-manifest.js',
    contains: `uniterra.\${RECORD_FIELD}.profile must name`,
    reason:
      'uniterra.startupCheck.profile is a key of the profile manifest; the sentence exists so a person can find the key that is wrong.',
  },
  {
    file: 'packages/uniterra-plugin-manager/src/profile.js',
    contains: `uniterra.\${RECORD_FIELD}.profile must name`,
    reason:
      'the same key, read by the plugin page: the key is what the person has to change.',
  },
  {
    file: 'packages/uniterra-runtime/src/environment.js',
    contains: 'a process that believes it is Electron',
    reason:
      'a field of the scrub table that names what a variable breaks. Nothing reads it and nothing prints it; it is never a sentence a person meets, and the word "process" is the operating system`s here.',
  },
];

/**
 * Whether one sentence is covered by an exemption.
 * @param {string} file - the file the sentence was read from.
 * @param {string} text - the sentence.
 * @returns {boolean} whether it is exempt.
 */
function isExempt(file, text) {
  return EXEMPT.some((exemption) => exemption.file === file && text.includes(exemption.contains));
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
  // A shell programme run on another machine is not a sentence either: it is
  // handed to `sh` and its output is read by this product, not by a person. The
  // shapes it is written in are recognizable — an `export`, a `for … do`, a
  // `then … fi`, or a bare pipeline — and each carries `$HOME` or `state.json`
  // because those are the paths a shell needs, not words someone chose.
  if (/^(?:export|for|if|while|then|case|unset)\s/u.test(trimmed)) return false;
  if (/\b(?:fi|done)\b\s*$/u.test(trimmed) && /[;$]\s*$/u.test(trimmed)) return false;
  if (/^(?:cat|ls|test|exec|command|cd|echo)\s/u.test(trimmed) && !/\b(?:cannot|could not|is not|are not)\b/u.test(trimmed)) {
    return false;
  }
  // A plist written for `launchd` is a document handed to the system, not a
  // sentence: the `DSH_HOME` in it is a variable name the launcher reads.
  if (/^\s*<[?!]/u.test(trimmed)) return false;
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
    if (isExempt(relativePath, sentence.text)) continue;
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
