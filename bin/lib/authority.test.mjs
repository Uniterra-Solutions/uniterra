/**
 * A presenting surface reads the record, and never adds up the disk itself.
 *
 * This file exists because of a specific finding: a violation that made the
 * reading path walk the tree — a direct breach of REQ-A-C-1 — left all the
 * command-line tests green. Nothing was watching what a surface does, so "reads
 * the record" was never actually asserted.
 *
 * The instrument is a behavioural witness, not a spy. Change the disk and leave
 * the record alone: if the presentation changes, the presentation was reading
 * the disk. Two cases do exactly that (a stranger tree appears, a known tree
 * disappears), and a third asserts that a machine with no record names no
 * covered range at all.
 *
 * A file system spy was tried first and does not work here: `locations.mjs`
 * imports `readdirSync` as a named binding captured at module load, so patching
 * `fs.readdirSync` from outside replaces nothing and the check would have been
 * green while watching for a call that could never be seen. That is the same
 * class of failure this file exists to catch, so it is recorded rather than
 * quietly replaced.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { writeFootprint } from '../../packages/uniterra-space/src/index.js';
import { commandSpace } from '../../packages/uniterra-space/src/index.js';

const scratch = mkdtempSync(join(tmpdir(), 'uniterra-a-c-1-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

let counter = 0;
function machine() {
  counter += 1;
  const base = join(scratch, `m${String(counter)}`);
  const home = join(base, 'home');
  const sourceRoot = join(base, 'src');
  mkdirSync(home, { recursive: true });
  mkdirSync(sourceRoot, { recursive: true });
  return {
    base,
    home,
    sourceRoot,
    env: { UNITERRA_SOURCE_DIR: sourceRoot },
    applicationPath: join(base, 'app'),
  };
}

/** A record that names one location with a size the disk does not have. */
function recordOf(home, entries) {
  writeFootprint(home, { measuredAt: '2026-12-05T00:00:00.000Z', entries });
}

/** One entry for a record. */
function entryOf(path, kind, bytes) {
  return {
    id: `e/${kind}`,
    label: kind,
    path,
    kind,
    bytes,
    entries: 1,
    measuredAt: '2026-12-05T00:00:00.000Z',
  };
}

describe('a surface with a record reads it', () => {
  it('reports the record bytes even though the disk holds something else', () => {
    // The record says 1234; the disk holds 20 x 4096. A surface that measured
    // would report the disk.
    const m = machine();
    const tree = join(m.sourceRoot, '9.9.9');
    mkdirSync(join(tree, 'packages', 'uniterra'), { recursive: true });
    for (let index = 0; index < 20; index += 1) {
      writeFileSync(join(tree, `f${String(index)}.bin`), 'x'.repeat(4096));
    }
    recordOf(m.home, [entryOf(tree, 'in-use', 1234)]);
    const out = [];
    commandSpace({
      args: ['--json'],
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
      stdout: (text) => out.push(text),
      stderr: () => {},
    });
    const parsed = JSON.parse(out.join(''));
    assert.equal(parsed.totalBytes, 1234);
    assert.notEqual(parsed.totalBytes, 20 * 4096);
  });

  it('is unaffected by a tree on disk that the record never measured', () => {
    // The witness: change the disk, leave the record alone, and see whether the
    // presentation changes. If it does, the presentation is reading the disk.
    const m = machine();
    const known = join(m.sourceRoot, '1.0.2');
    mkdirSync(join(known, 'packages', 'uniterra'), { recursive: true });
    recordOf(m.home, [entryOf(known, 'in-use', 100)]);
    const readOnce = () => {
      const out = [];
      commandSpace({
        args: ['--json'],
        home: m.home,
        env: m.env,
        applicationPath: m.applicationPath,
        stdout: (text) => out.push(text),
        stderr: () => {},
      });
      return JSON.parse(out.join(''));
    };
    const before = readOnce();
    // A stranger appears on the disk; the record knows nothing about it.
    const stranger = join(m.sourceRoot, '9.9.9');
    mkdirSync(join(stranger, 'packages', 'uniterra'), { recursive: true });
    writeFileSync(join(stranger, 'big.bin'), 'x'.repeat(100_000));
    const after = readOnce();
    // `volume` is the free-space reading, which is one `statfs` call and changes
    // between any two calls; it is not a measurement of the product's own size.
    const withoutVolume = (body) => ({ ...body, volume: undefined });
    assert.deepEqual(
      withoutVolume(after),
      withoutVolume(before),
      'the presentation changed when only the disk changed',
    );
  });

  it('is unaffected by a tree disappearing from disk', () => {
    const m = machine();
    const known = join(m.sourceRoot, '1.0.2');
    mkdirSync(join(known, 'packages', 'uniterra'), { recursive: true });
    recordOf(m.home, [entryOf(known, 'in-use', 100)]);
    const readOnce = () => {
      const out = [];
      commandSpace({
        args: ['--json'],
        home: m.home,
        env: m.env,
        applicationPath: m.applicationPath,
        stdout: (text) => out.push(text),
        stderr: () => {},
      });
      return JSON.parse(out.join(''));
    };
    const before = readOnce();
    rmSync(known, { recursive: true, force: true });
    const withoutVolume = (body) => ({ ...body, volume: undefined });
    assert.deepEqual(withoutVolume(readOnce()), withoutVolume(before));
  });

  it('names no covered path at all when nothing was measured', () => {
    // A machine that was never measured has no measured range. Listing the disk
    // to describe one would make the look cost what REQ-F-F2-4 says it does not.
    const m = machine();
    const tree = join(m.sourceRoot, '1.0.2');
    mkdirSync(join(tree, 'packages', 'uniterra'), { recursive: true });
    const out = [];
    commandSpace({
      args: ['--json'],
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
      stdout: (text) => out.push(text),
      stderr: () => {},
    });
    const parsed = JSON.parse(out.join(''));
    assert.deepEqual(parsed.covers, []);
    assert.equal(parsed.state, 'absent');
  });

  it('the footnote names the locations the record covers', () => {
    const m = machine();
    const tree = join(m.sourceRoot, '1.0.2');
    mkdirSync(join(tree, 'packages', 'uniterra'), { recursive: true });
    // A tree the record does not know about: it must not appear in the footnote.
    const stranger = join(m.sourceRoot, '9.9.9');
    mkdirSync(join(stranger, 'packages', 'uniterra'), { recursive: true });
    recordOf(m.home, [entryOf(tree, 'in-use', 100)]);
    const out = [];
    commandSpace({
      args: [],
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
      stdout: (text) => out.push(text),
      stderr: () => {},
    });
    const text = out.join('');
    assert.equal(text.includes(tree), true);
    assert.equal(
      text.includes(stranger),
      false,
      'a tree the record never measured must not be described as covered',
    );
  });
});

// --- the structural half: the presenting module cannot reach a walker ------

/**
 * The modules a file imports, transitively, resolved from its import statements.
 *
 * Static imports only: a dynamic `import()` inside a branch would still be a
 * reachable walker, so it is rejected by name rather than ignored.
 * @param {string} entry - the absolute path of the module to start from.
 * @returns {Set<string>} every module it can reach, entry included.
 */
function reachableFrom(entry) {
  const { readFileSync } = process.getBuiltinModule('node:fs');
  const { dirname, resolve } = process.getBuiltinModule('node:path');
  const seen = new Set();
  const pending = [resolve(entry)];
  while (pending.length > 0) {
    const current = pending.pop();
    if (seen.has(current)) continue;
    seen.add(current);
    let source;
    try {
      source = readFileSync(current, 'utf8');
    } catch {
      continue;
    }
    for (const match of source.matchAll(/^\s*import\s[^'"]*from\s+['"](\.[^'"]+)['"]/gmu)) {
      pending.push(resolve(dirname(current), match[1]));
    }
    for (const match of source.matchAll(/^\s*import\s+['"](\.[^'"]+)['"]/gmu)) {
      pending.push(resolve(dirname(current), match[1]));
    }
  }
  return seen;
}

describe('the presenting module cannot reach anything that measures', () => {
  const here = process
    .getBuiltinModule('node:path')
    .dirname(process.getBuiltinModule('node:url').fileURLToPath(import.meta.url));
  // The presenting module lives in the bundle now (`packages/uniterra-space`,
  // beside the route that serves the same decision), so the walk starts there.
  // The rule is unchanged: whatever every surface goes through must not be able
  // to reach a walker.
  const presenting = process
    .getBuiltinModule('node:path')
    .join(here, '..', '..', 'packages', 'uniterra-space', 'src', 'space.js');

  it('does not import the measuring module, directly or transitively', () => {
    // The behavioural witness above proves the presentation does not go stale
    // when the disk changes. It cannot see a walk whose result is thrown away —
    // that changes no output at all. This is the half that can: the module every
    // surface goes through must not be able to reach a walker.
    const reachable = reachableFrom(presenting);
    const names = [...reachable].map((path) => path.split('/').at(-1));
    assert.equal(
      names.includes('footprint-write.mjs'),
      false,
      'space.mjs reaches the measuring module, so a presenting path could measure',
    );
    assert.equal(
      names.includes('locations.mjs'),
      false,
      'space.mjs reaches the module that lists the disk',
    );
    assert.equal(
      names.includes('walk.mjs'),
      false,
      'space.mjs reaches the module that walks a tree to add up its size',
    );
    assert.equal(
      names.includes('reclaim-space-write.mjs'),
      false,
      'space.mjs reaches the module that deletes and re-measures',
    );
  });

  it('does not use a measuring function even if it could import one', () => {
    const source = process
      .getBuiltinModule('node:fs')
      .readFileSync(presenting, 'utf8');
    // A dynamic import would be a reachable walker that the static walk cannot see.
    assert.equal(/import\s*\(/u.test(source), false, 'space.mjs uses a dynamic import');
    // And the functions themselves must not be called here.
    // `measure` and `reclaimItems` may appear here as an injected parameter — a
    // caller hands the writer in — so the rule is about reaching the modules,
    // not about the words. The imports are checked by the walk above.
    for (const forbidden of ['boundLocationsOf(', 'acquireFootprintLock(', 'writeFootprint(']) {
      assert.equal(source.includes(forbidden), false, `space.mjs calls ${forbidden}`);
    }
    for (const forbidden of [
      "from './walk.mjs'",
      "from './footprint-write.mjs'",
      "from './reclaim-space-write.mjs'",
      "from './locations.mjs'",
    ]) {
      assert.equal(source.includes(forbidden), false, `space.mjs imports ${forbidden}`);
    }
  });

  it('the walker itself is reachable only from the writer and the entry', () => {
    // Not "nobody may measure" — a refresh has to. This asserts the walker is
    // named in exactly the places that are allowed to.
    const { readFileSync, readdirSync } = process.getBuiltinModule('node:fs');
    const { join: joinPath, dirname: dirnameOf } = process.getBuiltinModule('node:path');
    // Still the command's own directory: the rule this half states is about
    // `bin/lib`, where the entry's siblings live and where a stray wiring would
    // be invisible.
    const lib = here;
    const inLib = readdirSync(lib)
      .filter((name) => name.endsWith('.mjs') && !name.endsWith('.test.mjs'))
      .filter((name) =>
        readFileSync(joinPath(lib, name), 'utf8').includes("from './footprint-write.mjs'"),
      );
    assert.deepEqual(
      inLib,
      [],
      'no module inside bin/lib may wire the writer in; the entry does it',
    );
    const entry = joinPath(dirnameOf(lib), 'uniterra');
    assert.equal(
      readFileSync(entry, 'utf8').includes("from './lib/footprint-write.mjs'"),
      true,
      'the entry is where the writer is wired in',
    );
  });
});
