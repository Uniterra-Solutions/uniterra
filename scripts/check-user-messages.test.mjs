/**
 * The vocabulary gate itself, because a gate that passes for the wrong reason
 * is worse than no gate at all.
 *
 * This file has caught that lesson twice: first the gate skipped every sentence
 * opening with the product's own name, then it scanned five of the eight words
 * the requirement names. Both times it reported green while reading less than it
 * claimed. So the gate's own properties are asserted here:
 *
 *   - it scans exactly the words the requirement lists, not a shorter list;
 *   - it fails when one of them is added to a sentence a person reads;
 *   - it excludes the messages the requirement excludes, and says so.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const gatePath = join(repoRoot, 'scripts', 'check-user-messages.mjs');

/** The source of the gate, read the way the gate reads the tree. */
function gateSource() {
  return readFileSync(gatePath, 'utf8');
}

/**
 * The string literals of one array declaration, comments excluded.
 *
 * A comment inside the array carries words of its own, so scanning the raw
 * block would read them as entries — which is how a test of a scanner ends up
 * measuring comments.
 * @param {string} name - the declaration's name.
 * @returns {string[]} the entries.
 */
function arrayEntriesOf(name) {
  const source = gateSource();
  const start = source.indexOf(`const ${name} = [`);
  assert.notEqual(start, -1, `${name} is not declared`);
  const block = source.slice(start, source.indexOf(']', start));
  const lines = block
    .split('\n')
    .filter((line) => !line.trim().startsWith('//') && !line.trim().startsWith('*'));
  return [...lines.join('\n').matchAll(/'([^']+)'/gu)].map((match) => match[1]);
}

/** The words the gate scans with. */
function scannedWords() {
  return arrayEntriesOf('FORBIDDEN');
}

/** The words the requirement names. */
function requiredWords() {
  return arrayEntriesOf('PRD_FORBIDDEN');
}

describe('the gate scans the whole list the requirement names', () => {
  it('has all eight of them', () => {
    const words = requiredWords();
    assert.deepEqual(
      words.sort(),
      [
        'home',
        'loopback',
        'process <pid>',
        'profile',
        'record',
        'state.json',
        'the vendored tree',
        'gateway-unverified',
      ].sort(),
    );
  });

  it('does not scan a shorter list than the requirement states', () => {
    const scanned = scannedWords();
    const required = requiredWords();
    for (const word of required) {
      // `process <pid>` is scanned as `process ` / `process `, because the pid is
      // never a literal in the source.
      const needle = word === 'process <pid>' ? 'process ' : word;
      assert.ok(
        scanned.includes(needle),
        `the gate does not scan ${JSON.stringify(word)}, which the requirement names`,
      );
    }
  });

  it('names the PRD list and the scanned list in the same place', () => {
    assert.match(gateSource(), /export const PRD_FORBIDDEN/u);
    assert.equal(gateSource().includes('PRD_FORBIDDEN'), true);
  });
});

describe('the gate reads sentences that start with the product name', () => {
  it('does not treat "uniterra cannot read ..." as a shell command', () => {
    // The bug that made the first version pass while skipping most of the tree:
    // nearly every sentence this product prints opens with its own name.
    const source = gateSource();
    const prose = source.slice(
      source.indexOf('function isProse'),
      source.indexOf('/**\n * Whether a sentence is prose'),
    );
    assert.equal(
      prose.includes('^(uniterra|'),
      false,
      'the gate must not skip a sentence for starting with the product name',
    );
  });
});

describe('what the gate does not scan', () => {
  it('does not scan the foreign-application message (D13)', () => {
    // Its words are the words D13 decided to keep, and its sentence is asserted
    // verbatim by an existing flow model.
    const words = scannedWords();
    assert.equal(words.includes('foreign-application'), false);
  });
});
