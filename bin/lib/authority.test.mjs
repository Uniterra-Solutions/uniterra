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

import { writeFootprint } from './footprint.mjs';
import { commandSpace } from './space.mjs';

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
  return { base, home, sourceRoot, env: { UNITERRA_SOURCE_DIR: sourceRoot }, applicationPath: join(base, 'app') };
}

/** A record that names one location with a size the disk does not have. */
function recordOf(home, entries) {
  writeFootprint(home, { measuredAt: '2026-12-05T00:00:00.000Z', entries });
}

/** One entry for a record. */
function entryOf(path, kind, bytes) {
  return {
    id: `e/${kind}`, label: kind, path, kind, bytes, entries: 1, measuredAt: '2026-12-05T00:00:00.000Z',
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
      args: ['--json'], home: m.home, env: m.env, applicationPath: m.applicationPath,
      stdout: text => out.push(text), stderr: () => {},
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
        args: ['--json'], home: m.home, env: m.env, applicationPath: m.applicationPath,
        stdout: text => out.push(text), stderr: () => {},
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
    const withoutVolume = body => ({ ...body, volume: undefined });
    assert.deepEqual(withoutVolume(after), withoutVolume(before), 'the presentation changed when only the disk changed');
  });

  it('is unaffected by a tree disappearing from disk', () => {
    const m = machine();
    const known = join(m.sourceRoot, '1.0.2');
    mkdirSync(join(known, 'packages', 'uniterra'), { recursive: true });
    recordOf(m.home, [entryOf(known, 'in-use', 100)]);
    const readOnce = () => {
      const out = [];
      commandSpace({
        args: ['--json'], home: m.home, env: m.env, applicationPath: m.applicationPath,
        stdout: text => out.push(text), stderr: () => {},
      });
      return JSON.parse(out.join(''));
    };
    const before = readOnce();
    rmSync(known, { recursive: true, force: true });
    const withoutVolume = body => ({ ...body, volume: undefined });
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
      args: ['--json'], home: m.home, env: m.env, applicationPath: m.applicationPath,
      stdout: text => out.push(text), stderr: () => {},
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
      args: [], home: m.home, env: m.env, applicationPath: m.applicationPath,
      stdout: text => out.push(text), stderr: () => {},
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
