/**
 * The retention rule, proven on trees a test can afford to lose.
 *
 * Every assertion here is about an irreversible action, so each one is a
 * promise the product makes to somebody's machine:
 *
 *   - the version in use and the rollback point are never removed (D6,
 *     REQ-F-F5-4);
 *   - a tree this product cannot prove anything about is not removed (I7,
 *     REQ-A-C-3);
 *   - an interrupted removal leaves something that says it is garbage
 *     (REQ-F-F5-3);
 *   - each removal writes exactly one line, naming the size and what was kept
 *     (REQ-F-F5-2);
 *   - two removals at once do not both proceed (I9, REQ-F-F5-6).
 */

import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { footprintPathOf, writeFootprint } from '../../packages/uniterra-space/src/index.js';
import { appendLaunch } from '../../packages/uniterra-space/src/index.js';
import { TRASH_PREFIX } from './locations.mjs';
import {
  DEFAULT_KEEP_VERSIONS,
  planRetention,
  removalLogPathOf,
  runRetention,
  tooDangerousToRemove,
} from './reclaim.mjs';

const scratch = mkdtempSync(join(tmpdir(), 'uniterra-reclaim-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

let counter = 0;
function machine() {
  counter += 1;
  const base = join(scratch, `r${String(counter)}`);
  const home = join(base, 'home');
  const sourceRoot = join(base, 'src');
  mkdirSync(home, { recursive: true });
  mkdirSync(sourceRoot, { recursive: true });
  return { base, home, sourceRoot };
}

/**
 * A delivered version tree that carries its own record and manifest.
 * @param {object} m - the machine.
 * @param {string} version - the version.
 * @param {string} installedAt - when it was installed, for the newest-first order.
 * @param {number} [bytes] - how much payload it holds.
 */
function deliver(m, version, installedAt, bytes = 100) {
  const tree = join(m.sourceRoot, version);
  mkdirSync(join(tree, 'packages', 'uniterra'), { recursive: true });
  writeFileSync(
    join(tree, 'packages', 'uniterra', 'package.json'),
    JSON.stringify({ name: '@uniterra-solutions/uniterra', version }),
  );
  writeFileSync(
    join(tree, '.uniterra-source.json'),
    JSON.stringify({ version, url: 'u', sha256: '', installedAt }),
  );
  writeFileSync(join(tree, 'payload.bin'), 'x'.repeat(bytes));
  return tree;
}

/** Record one successful start of a tree. */
function start(m, version, tree, at) {
  appendLaunch(m.home, { version, source: tree, at: new Date(at) });
}

/**
 * A complete footprint record for whatever trees the machine now carries.
 *
 * A removal needs a record it can read (I7), so every case that expects one to
 * happen has to leave the machine in the state a real install would: measured.
 * @param {object} m - the machine.
 * @param {string[]} versions - the versions present.
 */
function measured(m, versions) {
  mkdirSync(join(m.home, 'occupancy'), { recursive: true });
  writeFootprint(m.home, {
    measuredAt: '2026-12-05T00:00:00.000Z',
    entries: versions.map((version) => ({
      id: `tree/${version}`,
      label: `Source ${version}`,
      path: join(m.sourceRoot, version),
      kind: 'in-use',
      bytes: 100,
      entries: 1,
      measuredAt: '2026-12-05T00:00:00.000Z',
    })),
  });
}

describe('choosing what to remove', () => {
  it('keeps two trees by default and removes the third', () => {
    const m = machine();
    const old = deliver(m, '1.0.0', '2026-12-01T00:00:00.000Z');
    const mid = deliver(m, '1.0.1', '2026-12-03T00:00:00.000Z');
    const now = deliver(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    const plan = planRetention({
      home: m.home,
      sourceRoot: m.sourceRoot,
      delivery: { version: '1.0.2', source: now },
    });
    assert.equal(DEFAULT_KEEP_VERSIONS, 2);
    assert.deepEqual(
      plan.remove.map((tree) => tree.version),
      ['1.0.0'],
    );
    assert.deepEqual(plan.keep.map((tree) => tree.version).sort(), ['1.0.1', '1.0.2']);
    assert.equal(existsSync(old), true, 'planning removes nothing');
    assert.equal(existsSync(mid), true);
  });

  it('keeps the tree the user is running even when it is not the newest', () => {
    const m = machine();
    const back = deliver(m, '1.0.0', '2026-12-01T00:00:00.000Z');
    deliver(m, '1.0.1', '2026-12-03T00:00:00.000Z');
    deliver(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    // The user deliberately went back to 1.0.0.
    start(m, '1.0.0', back, '2026-12-05T10:00:00.000Z');
    const plan = planRetention({
      home: m.home,
      sourceRoot: m.sourceRoot,
      delivery: { version: '1.0.0', source: back },
    });
    assert.equal(
      plan.remove.some((tree) => tree.version === '1.0.0'),
      false,
    );
    assert.equal(
      plan.keep.some(
        (tree) => tree.version === '1.0.0' && tree.reason === 'in use or the rollback point',
      ),
      true,
    );
  });

  it('keeps the rollback point, which is the last start of a different version', () => {
    const m = machine();
    const rollback = deliver(m, '1.0.0', '2026-12-01T00:00:00.000Z');
    const current = deliver(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    deliver(m, '1.0.1', '2026-12-03T00:00:00.000Z');
    start(m, '1.0.0', rollback, '2026-12-04T09:00:00.000Z');
    start(m, '1.0.2', current, '2026-12-05T09:00:00.000Z');
    const plan = planRetention({
      home: m.home,
      sourceRoot: m.sourceRoot,
      delivery: { version: '1.0.2', source: current },
    });
    assert.equal(
      plan.remove.some((tree) => tree.version === '1.0.0'),
      false,
    );
    assert.equal(
      plan.remove.some((tree) => tree.version === '1.0.2'),
      false,
    );
  });

  it('does not treat two starts of one version as a rollback point', () => {
    const m = machine();
    deliver(m, '1.0.0', '2026-12-01T00:00:00.000Z');
    const current = deliver(m, '1.0.1', '2026-12-03T00:00:00.000Z');
    deliver(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    start(m, '1.0.1', current, '2026-12-05T09:00:00.000Z');
    start(m, '1.0.1', current, '2026-12-05T09:05:00.000Z');
    const plan = planRetention({
      home: m.home,
      sourceRoot: m.sourceRoot,
      delivery: { version: '1.0.1', source: current },
    });
    // 1.0.1 is in use; the other two are candidates, newest first keeps 1.0.2.
    assert.equal(
      plan.remove.some((tree) => tree.version === '1.0.1'),
      false,
    );
    assert.deepEqual(
      plan.remove.map((tree) => tree.version),
      ['1.0.0'],
    );
  });

  it('never removes a tree whose own record disagrees with its manifest', () => {
    const m = machine();
    deliver(m, '1.0.0', '2026-12-01T00:00:00.000Z');
    deliver(m, '1.0.1', '2026-12-03T00:00:00.000Z');
    deliver(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    const liar = join(m.sourceRoot, '1.0.0');
    writeFileSync(
      join(liar, '.uniterra-source.json'),
      JSON.stringify({ version: '9.9.9', installedAt: '2026-12-01T00:00:00.000Z' }),
    );
    const plan = planRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.equal(
      plan.remove.some((tree) => tree.version === '1.0.0'),
      false,
    );
    assert.equal(plan.skipped.length, 1);
    assert.match(plan.skipped[0].reason, /cannot be proven/u);
    assert.equal(existsSync(liar), true);
  });

  it('never removes a tree that carries no record at all', () => {
    const m = machine();
    for (const version of ['1.0.0', '1.0.1', '1.0.2'])
      deliver(m, version, `2026-12-0${String(Number(version.at(-1)) + 1)}T00:00:00.000Z`);
    rmSync(join(m.sourceRoot, '1.0.0', '.uniterra-source.json'));
    const plan = planRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.equal(
      plan.remove.some((tree) => tree.version === '1.0.0'),
      false,
    );
    assert.equal(
      plan.skipped.some((tree) => tree.version === '1.0.0'),
      true,
    );
  });

  it('keeps more when the user asks for more', () => {
    const m = machine();
    for (const version of ['1.0.0', '1.0.1', '1.0.2'])
      deliver(m, version, `2026-12-0${String(Number(version.at(-1)) + 1)}T00:00:00.000Z`);
    const plan = planRetention({ home: m.home, sourceRoot: m.sourceRoot, keepVersions: 3 });
    assert.deepEqual(plan.remove, []);
  });

  it('removes nothing when there is only one tree', () => {
    const m = machine();
    deliver(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    const plan = planRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.deepEqual(plan.remove, []);
  });
});

describe('removing a tree', () => {
  it('removes the tree and leaves the others', () => {
    const m = machine();
    deliver(m, '1.0.0', '2026-12-01T00:00:00.000Z');
    deliver(m, '1.0.1', '2026-12-03T00:00:00.000Z');
    deliver(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    measured(m, ['1.0.0', '1.0.1', '1.0.2']);
    const outcome = runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.equal(outcome.busy, false);
    assert.deepEqual(
      outcome.removed.map((tree) => tree.version),
      ['1.0.0'],
    );
    assert.equal(outcome.removed[0].removed, true);
    assert.equal(existsSync(join(m.sourceRoot, '1.0.0')), false);
    assert.equal(existsSync(join(m.sourceRoot, '1.0.1')), true);
    assert.equal(existsSync(join(m.sourceRoot, '1.0.2')), true);
  });

  it('writes exactly one line, naming the version, the size and what was kept', () => {
    const m = machine();
    deliver(m, '1.0.0', '2026-12-01T00:00:00.000Z', 4 * 1024 ** 2);
    deliver(m, '1.0.1', '2026-12-03T00:00:00.000Z');
    deliver(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    measured(m, ['1.0.0', '1.0.1', '1.0.2']);
    runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    const lines = readFileSync(removalLogPathOf(m.home), 'utf8')
      .trim()
      .split('\n')
      .filter((line) => line.includes('removed 1.0.0'));
    assert.equal(lines.length, 1);
    // Kept trees are named newest first, the order the plan keeps them in.
    assert.match(lines[0], /removed 1\.0\.0 \(4 MB\) — not in use; kept 1\.0\.2, 1\.0\.1/u);
    assert.match(lines[0], /runId=/u);
  });

  it('writes nothing to the log when there is nothing to remove', () => {
    const m = machine();
    deliver(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.equal(existsSync(removalLogPathOf(m.home)), false);
  });

  it('finishes a removal an earlier run left behind, and says so once', () => {
    const m = machine();
    deliver(m, '1.0.0', '2026-12-01T00:00:00.000Z');
    deliver(m, '1.0.1', '2026-12-03T00:00:00.000Z');
    measured(m, ['1.0.0', '1.0.1']);
    const half = join(m.sourceRoot, `${TRASH_PREFIX}1.0.0-2026-12-04T00-00-00-000Z-99`);
    mkdirSync(half, { recursive: true });
    writeFileSync(join(half, 'left.bin'), 'x');
    const outcome = runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.equal(existsSync(half), false);
    assert.match(outcome.log.join('\n'), /interrupted removal/u);
  });

  it('leaves a tree named as garbage when the removal is interrupted', () => {
    const m = machine();
    const tree = deliver(m, '1.0.0', '2026-12-01T00:00:00.000Z');
    const trash = join(m.sourceRoot, `${TRASH_PREFIX}1.0.0-run`);
    // Simulate the state an interrupted removal leaves: renamed, not deleted.
    const { renameSync } = process.getBuiltinModule('node:fs');
    renameSync(tree, trash);
    assert.equal(existsSync(tree), false);
    assert.equal(existsSync(trash), true);
    // Nothing that looks for versions picks it up.
    const plan = planRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.deepEqual(plan.keep, []);
    assert.deepEqual(plan.remove, []);
    const names = readdirSync(m.sourceRoot);
    assert.equal(names.filter((name) => !name.startsWith('.')).length, 0);
  });
});

describe('one writer at a time', () => {
  it('refuses a second pass while one holds the record', () => {
    const m = machine();
    deliver(m, '1.0.0', '2026-12-01T00:00:00.000Z');
    deliver(m, '1.0.1', '2026-12-03T00:00:00.000Z');
    deliver(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    measured(m, ['1.0.0', '1.0.1', '1.0.2']);
    const { acquireFootprintLock } = process.getBuiltinModule('node:fs');
    // Hold the lock the way the measurement half would.
    const footprint = process.getBuiltinModule('node:fs');
    void footprint;
    const lockPath = join(m.home, 'occupancy', 'footprint.lock');
    mkdirSync(join(m.home, 'occupancy'), { recursive: true });
    writeFileSync(lockPath, String(process.pid));
    void acquireFootprintLock;
    const outcome = runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.equal(outcome.busy, true);
    assert.equal(existsSync(join(m.sourceRoot, '1.0.0')), true, 'a refused pass removed nothing');
    rmSync(lockPath, { force: true });
  });
});

describe('paths this must never touch', () => {
  it('refuses the filesystem root', () => {
    assert.equal(tooDangerousToRemove('/', '/Users/x/.uniterra'), true);
  });

  it('refuses the user home', () => {
    assert.equal(tooDangerousToRemove('/Users/x', '/Users/x/.uniterra'), true);
  });

  it('refuses the product home itself', () => {
    assert.equal(tooDangerousToRemove('/Users/x/.uniterra', '/Users/x/.uniterra'), true);
  });

  it('allows a version tree below a source root', () => {
    assert.equal(
      tooDangerousToRemove('/Users/x/.local/share/uniterra/source/1.0.0', '/Users/x/.uniterra'),
      false,
    );
  });
});

// --- I7 / REQ-A-C-3: a removal needs a record it can use ---------------

describe('a machine this product cannot account for', () => {
  /**
   * A machine with two trees past the keep count, so a working record would
   * remove one — which is what makes "removed nothing" a real observation.
   */
  function threeTrees() {
    const m = machine();
    deliver(m, '1.0.0', '2026-12-01T00:00:00.000Z');
    deliver(m, '1.0.1', '2026-12-03T00:00:00.000Z');
    deliver(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    return m;
  }

  /** A complete footprint record for a machine, as the writer would leave it. */
  function recordFor(m) {
    mkdirSync(join(m.home, 'occupancy'), { recursive: true });
    writeFootprint(m.home, {
      measuredAt: '2026-12-05T00:00:00.000Z',
      entries: ['1.0.0', '1.0.1', '1.0.2'].map((version) => ({
        id: `tree/${version}`,
        label: `Source ${version}`,
        path: join(m.sourceRoot, version),
        kind: 'in-use',
        bytes: 100,
        entries: 1,
        measuredAt: '2026-12-05T00:00:00.000Z',
      })),
    });
  }

  it('removes nothing when nothing has ever been measured', () => {
    const m = threeTrees();
    const outcome = runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.equal(outcome.refused, true);
    assert.deepEqual(outcome.removed, []);
    assert.deepEqual(readdirSync(m.sourceRoot).sort(), ['1.0.0', '1.0.1', '1.0.2']);
    assert.match(outcome.log.join('\n'), /removed nothing/u);
  });

  it('removes nothing when the record is damaged', () => {
    const m = threeTrees();
    recordFor(m);
    writeFileSync(footprintPathOf(m.home), '{"schemaVersion":1,"entries":[{"id"');
    const outcome = runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.equal(outcome.refused, true);
    assert.deepEqual(readdirSync(m.sourceRoot).sort(), ['1.0.0', '1.0.1', '1.0.2']);
  });

  it('removes nothing when the record comes from a version it cannot read', () => {
    const m = threeTrees();
    mkdirSync(join(m.home, 'occupancy'), { recursive: true });
    const body = '{"schemaVersion":42,"measuredAt":"2030-01-01T00:00:00.000Z","entries":[]}';
    writeFileSync(footprintPathOf(m.home), body);
    const outcome = runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.equal(outcome.refused, true);
    assert.deepEqual(readdirSync(m.sourceRoot).sort(), ['1.0.0', '1.0.1', '1.0.2']);
    assert.equal(readFileSync(footprintPathOf(m.home), 'utf8'), body);
  });

  it('removes the old tree once a usable record exists', () => {
    // The control: the same machine, with a record it can read.
    const m = threeTrees();
    recordFor(m);
    const outcome = runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.notEqual(outcome.refused, true);
    assert.deepEqual(
      outcome.removed.map((tree) => tree.version),
      ['1.0.0'],
    );
    assert.deepEqual(readdirSync(m.sourceRoot).sort(), ['1.0.1', '1.0.2']);
  });

  it('does not finish an interrupted removal either when it cannot account for the machine', () => {
    const m = threeTrees();
    const half = join(m.sourceRoot, `${TRASH_PREFIX}1.0.0-old`);
    mkdirSync(half, { recursive: true });
    writeFileSync(join(half, 'left.bin'), 'x');
    const outcome = runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.equal(outcome.refused, true);
    assert.equal(existsSync(half), true, 'an interrupted removal waits for a usable record too');
  });
});
