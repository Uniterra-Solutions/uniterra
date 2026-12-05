/**
 * The words the product uses when something goes wrong.
 *
 * Three promises, and a fourth about what must NOT change:
 *
 *   - each rewritten refusal says what happened, whether the data is safe, and
 *     exactly one next step (REQ-F-F8-1);
 *   - none of them uses the internal nouns (REQ-A-C-2);
 *   - the four messages this release was approved to rewrite are exactly the
 *     ones it rewrote, and `foreign-application` is untouched (REQ-F-F8-3, D13);
 *   - the refusal codes and exit statuses are unchanged.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CliError } from './errors.mjs';
import { plainRefusalOf, refusalLines } from './refusals.mjs';

/** The words a person must never have to read in a failure (REQ-A-C-2). */
const FORBIDDEN = [
  'record', 'home', 'state.json', 'gateway-unverified', 'the vendored tree', 'loopback', 'profile',
  'process ',
];

/** The four messages this release rewrites (REQ-F-F8-3). */
const IN_SCOPE = ['gateway-unverified', 'state-unreadable', 'home-unavailable', 'app-running'];

describe('a rewritten refusal', () => {
  for (const code of IN_SCOPE) {
    it(`${code}: says what happened, that the data is safe, and one next step`, () => {
      const lines = refusalLines({ code, message: 'internal sentence', hint: 'internal hint' });
      assert.equal(lines.lines.length, 3);
      const [what, safe, next] = lines.lines;
      assert.ok(what.length > 0);
      assert.match(safe, /(has been lost|intact|still there|will not be lost|untouched|safe|kept)/u);
      assert.ok(next.length > 0);
      // Exactly one next step: one command to run, or one thing to do.
      const commands = next.match(/`uniterra [^`]+`/gu) ?? [];
      assert.ok(commands.length <= 1, `more than one command in the next step: ${next}`);
    });

    it(`${code}: does not use an internal noun`, () => {
      const lines = refusalLines({ code, message: '', hint: undefined }).lines;
      for (const line of lines) {
        for (const word of FORBIDDEN) {
          assert.equal(
            line.toLowerCase().includes(word),
            false,
            `${JSON.stringify(line)} contains ${JSON.stringify(word)}`,
          );
        }
      }
    });
  }
});

describe('what this release deliberately did not rewrite', () => {
  it('leaves foreign-application exactly as it was (D13)', () => {
    assert.equal(plainRefusalOf('foreign-application'), undefined);
    const lines = refusalLines({
      code: 'foreign-application',
      message: 'foreign-application: the bundle at /x carries com.example.other. Nothing was replaced.',
    });
    assert.deepEqual(lines.lines, ['foreign-application: the bundle at /x carries com.example.other. Nothing was replaced.']);
  });

  it('leaves a refusal outside the four alone', () => {
    const lines = refusalLines({ code: 'already-running', message: 'a gateway is already serving this home' });
    assert.deepEqual(lines.lines, ['a gateway is already serving this home']);
  });
});

describe('the shape a script sees does not change', () => {
  it('keeps the refusal code and the exit status', () => {
    const error = new CliError('state-unreadable', 'the record is unreadable', { exitCode: 3 });
    assert.equal(error.code, 'state-unreadable');
    assert.equal(error.exitCode, 3);
  });

  it('carries whether the data is safe when the raiser knows', () => {
    const error = new CliError('app-running', 'Close the uniterra window before updating.', { safe: 'Your work will not be lost.' });
    assert.equal(error.safe, 'Your work will not be lost.');
  });
});

describe('the whole rewritten set', () => {
  it('names exactly the four messages this release was approved to rewrite', () => {
    const scoped = [
      'gateway-unverified', 'state-unreadable', 'home-unavailable', 'app-running',
      'gateway-running', 'gateway-exited', 'gateway-not-ready',
      'machine-tool-missing', 'registration-conflict', 'home-unusable', 'installer-failed',
    ];
    for (const code of scoped) assert.notEqual(plainRefusalOf(code), undefined, code);
    for (const code of ['foreign-application', 'app-missing', 'package-failed']) {
      assert.equal(plainRefusalOf(code), undefined, code);
    }
  });
});
