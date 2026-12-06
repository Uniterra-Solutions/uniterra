/**
 * A bundle must be able to exist without this repository.
 *
 * `install-uniterra.mjs` links `packages/<bundle>` into a profile's
 * `node_modules`, and from inside the repository that link still reaches the
 * tree above it — so a `../../../bin/lib/…` import resolves, the bundle loads,
 * and nothing fails. The failure is held for the moment the bundle is delivered
 * as a bundle: copied out of the repository (or published from `files`), the same
 * import is `ERR_MODULE_NOT_FOUND` at load time, and that is a bundle that cannot
 * start on any machine that did not also ship the CLI's source tree.
 *
 * The gateway had exactly that import once — `recordSession` reached into
 * `bin/lib/sessions.mjs` — and these tests are what keeps it from returning. The
 * rule is checked on the source rather than at runtime because the runtime
 * failure only appears on a machine that no test runs on.
 *
 * The second test is the other half of the same move: the path and shape of
 * `sessions.json` are spelled twice, necessarily (see `tracePathOf`), so a test
 * fails when the two spellings disagree instead of leaving it to the reader.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const srcDirectory = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(srcDirectory, '..');
const repoRoot = resolve(packageRoot, '..', '..');

const scratch = mkdtempSync(join(tmpdir(), 'uniterra-gateway-nobin-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

/**
 * Every module under a directory, tests included.
 *
 * Tests are walked on purpose: a test that reaches into `bin/` is the same
 * defect with a later failure, and a bundle ships no test that can reach it.
 * @param {string} directory - the directory to walk.
 * @returns {string[]} absolute file paths.
 */
function modulesUnder(directory) {
  const found = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...modulesUnder(path));
    else if (/\.m?js$/u.test(entry.name)) found.push(path);
  }
  return found.sort();
}

/**
 * Every module specifier in a source file, static or dynamic.
 *
 * The pattern is deliberately loose — one quoted string per `from`, one per
 * `import(` — because the rule is "no specifier is allowed to point into `bin/`",
 * and a pattern that understood import syntax would be a filter that could miss
 * the case it exists for.
 * @param {string} source - the file's text.
 * @returns {string[]} the specifiers.
 */
function specifiersOf(source) {
  const specifiers = [];
  for (const match of source.matchAll(/\bfrom\s*['"]([^'"]+)['"]/gu)) specifiers.push(match[1]);
  for (const match of source.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]/gu))
    specifiers.push(match[1]);
  return specifiers;
}

/**
 * Whether a specifier resolves into the CLI's `bin/` directory.
 *
 * `../` segments are collapsed before the test, so `./a/../../bin/x.js` is
 * caught as well as the literal `../../../bin/lib/sessions.mjs`. A specifier that
 * merely contains the word "bin" (`.bin`, a Windows `bin\\`) is not this rule.
 * @param {string} specifier - the import specifier as written.
 * @returns {boolean} true when it points into `bin/`.
 */
function pointsIntoBin(specifier) {
  if (/^(node:|[a-z][a-z0-9+.-]*:)/iu.test(specifier)) return false;
  const segments = [];
  for (const segment of specifier.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') segments.pop();
    else segments.push(segment);
  }
  return segments.includes('bin');
}

describe('the gateway bundle does not reach into the CLI', () => {
  it('no module under src/ imports anything from bin/', () => {
    const offenders = [];
    for (const path of modulesUnder(srcDirectory)) {
      const source = readFileSync(path, 'utf8');
      for (const specifier of specifiersOf(source)) {
        if (pointsIntoBin(specifier)) {
          offenders.push(`${path.slice(repoRoot.length + 1)} imports '${specifier}'`);
        }
      }
    }
    assert.deepEqual(offenders, [], `the gateway bundle imports the CLI's source:\n${offenders.join('\n')}`);
  });

  it('the rule itself catches the import this test exists for', () => {
    // A negative control: without it, a pattern that matched nothing would pass
    // the test above on every tree, including the tree with the defect.
    assert.equal(pointsIntoBin('../../../bin/lib/sessions.mjs'), true);
    assert.equal(pointsIntoBin('./x/../../../bin/lib/sessions.mjs'), true);
    assert.equal(pointsIntoBin('../../bin/lib/process.mjs'), true);
    assert.equal(pointsIntoBin('./state.js'), false);
    assert.equal(pointsIntoBin('node:fs'), false);
    assert.equal(pointsIntoBin('../node_modules/.bin/x'), false);
  });

  it('the bundle reads no trace: reading one is the CLI\u2019s job, and would need this file to import it', async () => {
    const module = await import('./session-trace.js');
    assert.deepEqual(Object.keys(module).sort(), ['forgetSession', 'recordSession', 'tracePathOf']);
  });
});

describe('the sessions record has one spelling on both sides of the boundary', () => {
  it('the CLI asks the bundle where the file is, so the two cannot drift', async () => {
    const cli = await import(join(repoRoot, 'bin', 'lib', 'sessions.mjs'));
    const bundle = await import('./session-trace.js');
    const home = join(scratch, 'home');
    mkdirSync(home, { recursive: true });
    assert.equal(cli.sessionsPathOf(home), bundle.tracePathOf(home));
    assert.equal(cli.sessionsPathOf(home), join(home, 'occupancy', 'sessions.json'));
  });

  it('a trace the bundle writes is one the CLI reads, field for field', async () => {
    const cli = await import(join(repoRoot, 'bin', 'lib', 'sessions.mjs'));
    const bundle = await import('./session-trace.js');
    const home = join(scratch, 'roundtrip');
    mkdirSync(home, { recursive: true });
    bundle.recordSession(home, {
      pid: process.pid,
      startedBy: 'desktop',
      origin: 'http://127.0.0.1:3080',
      version: '1.1.1',
    });
    const read = cli.readSessions(home);
    assert.equal(read.length, 1);
    assert.deepEqual(
      { pid: read[0].pid, startedBy: read[0].startedBy, origin: read[0].origin },
      { pid: process.pid, startedBy: 'desktop', origin: 'http://127.0.0.1:3080' },
    );
    bundle.forgetSession(home, process.pid);
    assert.deepEqual(cli.readSessions(home), []);
  });
});
