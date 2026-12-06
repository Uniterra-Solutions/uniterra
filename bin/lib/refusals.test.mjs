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

import { CliError } from '../../packages/uniterra-space/src/index.js';
import { OUT_OF_SCOPE, plainRefusalOf, refusalLines } from './refusals.mjs';

/**
 * The steps a next-step line asks for.
 *
 * A step boundary is a sentence end, a semicolon, or a "then": "Run doctor, then
 * quit and reopen" is two things to do however it is punctuated.
 * @param {string} text - the next-step line.
 * @returns {string[]} the steps.
 */
function stepsOf(text) {
  return text
    .split(/;|\.\s+|,\s*then\s+|\s+then\s+/iu)
    .map((part) => part.trim())
    .filter((part) => part !== '');
}

/** The words a person must never have to read in a failure (REQ-A-C-2). */
const FORBIDDEN = [
  'record',
  'home',
  'state.json',
  'gateway-unverified',
  'the vendored tree',
  'loopback',
  'profile',
  'process ',
];

/** The four messages this release rewrites (REQ-F-F8-3). */
// REQ-F-F8-3: five messages. `gateway-running` was outside the original four and
// was approved into the scope by the chairman on 2026-12-05, recorded in the PRD.
const IN_SCOPE = [
  'gateway-unverified',
  'state-unreadable',
  'home-unavailable',
  'app-running',
  'gateway-running',
];

describe('a rewritten refusal', () => {
  for (const code of IN_SCOPE) {
    it(`${code}: says what happened, that the data is safe, and one next step`, () => {
      const lines = refusalLines({ code, message: 'internal sentence', hint: 'internal hint' });
      assert.equal(lines.lines.length, 3);
      const [what, safe, next] = lines.lines;
      assert.ok(what.length > 0);
      assert.match(
        safe,
        /(has been lost|intact|still there|will not be lost|untouched|safe|kept)/u,
      );
      assert.ok(next.length > 0);
      // Exactly one next step. `<= 1` would let a message with no next step at
      // all pass, and counting only backticked commands measured the wrong
      // object: "Run doctor; then quit and reopen" is two steps and one command.
      const steps = stepsOf(next);
      assert.equal(
        steps.length,
        1,
        `exactly one next step, got ${String(steps.length)}: ${JSON.stringify(next)}`,
      );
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
      message:
        'foreign-application: the bundle at /x carries com.example.other. Nothing was replaced.',
    });
    assert.deepEqual(lines.lines, [
      'foreign-application: the bundle at /x carries com.example.other. Nothing was replaced.',
    ]);
  });

  it('leaves a refusal outside the four alone', () => {
    const lines = refusalLines({
      code: 'already-running',
      message: 'a gateway is already serving this home',
    });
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
    const error = new CliError('app-running', 'Close the uniterra window before updating.', {
      safe: 'Your work will not be lost.',
    });
    assert.equal(error.safe, 'Your work will not be lost.');
  });
});

describe('the whole rewritten set', () => {
  it('is exactly the five messages this release was approved to rewrite', () => {
    // REQ-F-F8-3 names five and forbids widening further. A test that required
    // eleven would be asserting a widening the requirement forbids.
    const approved = [...IN_SCOPE];
    for (const code of approved) assert.notEqual(plainRefusalOf(code), undefined, code);
    const rewritten = [...new Set([...approved, ...OUT_OF_SCOPE])].filter(
      (code) => plainRefusalOf(code) !== undefined,
    );
    assert.deepEqual(rewritten.sort(), [...approved].sort());
  });

  it('leaves every out-of-scope refusal with the sentence its own code path wrote', () => {
    for (const code of OUT_OF_SCOPE) {
      assert.equal(plainRefusalOf(code), undefined, code);
      const lines = refusalLines({
        code,
        message: `the original ${code} sentence`,
        hint: 'the original hint',
      });
      assert.deepEqual(lines.lines, [`the original ${code} sentence`, 'the original hint']);
    }
  });
});

describe('the first line is a sentence a person can read', () => {
  it('carries no file path, errno or refusal code as a prefix', () => {
    // "Human words" has no formal definition in the requirement, so this asserts
    // the shapes that are unambiguously not it: a lowercase refusal code, a
    // module path, an errno. Anything stricter would be this file inventing a
    // rule the requirement never states.
    for (const code of IN_SCOPE) {
      const [what] = refusalLines({ code, message: 'x' }).lines;
      assert.doesNotMatch(what, /\.(mjs|js|ts|json)\b/u, what);
      assert.doesNotMatch(what, /\bE[A-Z]{4}\b/u, what);
      assert.doesNotMatch(what, /^[a-z]+-[a-z-]+:/u, what);
      // The product names itself in lower case on purpose, so the rule is not
      // "starts with a capital" but "does not start with its internals".
      assert.match(what, /^(uniterra|The|This|Close)/u, what);
    }
  });

  it('does not ask for two things at once', () => {
    for (const code of IN_SCOPE) {
      const next = refusalLines({ code, message: 'x' }).lines[2];
      assert.equal(stepsOf(next).length, 1, next);
    }
  });
});
