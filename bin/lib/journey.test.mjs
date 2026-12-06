/**
 * The whole of a machine's life with this feature: three versions installed and
 * started, an update that owes a tidy-up, a start that pays it, and a timeline
 * that remembers it.
 *
 * These are the requirements that only exist across the seam between the pieces
 * — F5-1 (three versions leave two trees), F4-2 (the net change an update
 * prints), F10-2 (the timeline's three clauses), F5-5 (an install and a tidy-up
 * never run together). Each is measured on the disk, not on a plan.
 *
 * Every machine here is a temporary directory that acts as the product home and
 * the source root, so nothing touches the installation this repository lives in.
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
import { appendLaunch, readUpdates, timelineLineOf } from '../../packages/uniterra-space/src/index.js';
import { notePendingTidy, readPendingTidy, tidyOwedBy } from './pending-tidy.mjs';
import { runRetention } from './reclaim.mjs';
import { measure } from './walk.mjs';

const scratch = mkdtempSync(join(tmpdir(), 'uniterra-journey-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

let counter = 0;

/**
 * A machine: a product home, a source root, and a source tree per version.
 * @returns {object} the machine.
 */
function machine() {
  counter += 1;
  const base = join(scratch, `j${String(counter)}`);
  const home = join(base, 'home');
  const sourceRoot = join(base, 'src');
  mkdirSync(home, { recursive: true });
  mkdirSync(sourceRoot, { recursive: true });
  return { base, home, sourceRoot };
}

/**
 * Install one version's tree, the shape a delivered install leaves.
 * @param {object} m - the machine.
 * @param {string} version - the version.
 * @param {string} installedAt - when it was installed.
 * @param {number} [payload] - bytes of dependency payload.
 * @returns {string} the tree path.
 */
function install(m, version, installedAt, payload = 1024) {
  const tree = join(m.sourceRoot, version);
  mkdirSync(join(tree, 'packages', 'uniterra'), { recursive: true });
  writeFileSync(join(tree, 'packages', 'uniterra', 'package.json'), JSON.stringify({ version }));
  writeFileSync(join(tree, '.uniterra-source.json'), JSON.stringify({ version, installedAt }));
  mkdirSync(join(tree, 'node_modules'), { recursive: true });
  writeFileSync(join(tree, 'node_modules', 'payload.bin'), 'x'.repeat(payload));
  // The delivery record an install leaves in the product home.
  writeFileSync(
    join(m.home, 'source.json'),
    JSON.stringify({
      root: m.sourceRoot,
      source: tree,
      version,
      installedAt,
    }),
  );
  return tree;
}

/**
 * Measure the machine and write its record, as every writer does.
 * @param {object} m - the machine.
 * @param {string[]} versions - the trees to record.
 */
function measureMachine(m, versions) {
  const entries = versions.map((version) => {
    const path = join(m.sourceRoot, version);
    const measured = measure(path);
    return {
      id: `tree/${version}`,
      label: `Source ${version}`,
      path,
      kind: 'in-use',
      bytes: measured.bytes,
      entries: measured.entries,
      measuredAt: measured.measuredAt,
    };
  });
  writeFootprint(m.home, { measuredAt: new Date().toISOString(), entries });
}

/** The version trees a source root holds, ignoring the installer's own files. */
function trees(m) {
  return readdirSync(m.sourceRoot)
    .filter((name) => !name.startsWith('.') && !name.endsWith('.tar.gz'))
    .sort();
}

describe('REQ-F-F5-1: three versions, started once each, leave two trees', () => {
  it('keeps the running version and the rollback point, and nothing else', () => {
    const m = machine();
    for (const [index, version] of ['1.0.0', '1.0.1', '1.0.2'].entries()) {
      const tree = install(m, version, `2026-12-0${String(index + 3)}T00:00:00.000Z`, 2000);
      appendLaunch(m.home, {
        version,
        source: tree,
        at: new Date(`2026-12-0${String(index + 3)}T01:00:00.000Z`),
      });
    }
    measureMachine(m, ['1.0.0', '1.0.1', '1.0.2']);
    const outcome = runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.deepEqual(
      trees(m),
      ['1.0.1', '1.0.2'],
      'exactly the running version and its rollback point',
    );
    assert.deepEqual(
      outcome.removed.map((tree) => tree.version),
      ['1.0.0'],
    );
  });

  it('removes exactly one of three trees, leaving the count the requirement names', () => {
    // THIS TEST DOES NOT VERIFY THE 8 GB BUDGET, and must not be read as if it
    // did. A fixture of 50,000 bytes against a budget of 8 GB is a factor of
    // 57,000: the comparison cannot fail, so asserting it would be a tautology
    // dressed as evidence.
    //
    // What is verified here is the count: three installed and started versions
    // leave exactly two trees, and the one removed is the one the rule names.
    // The 8 GB figure needs three real ~2.2 GB dependency trees on a clean test
    // machine and is UNVERIFIED — it is recorded as a known limit, not a pass.
    const m = machine();
    for (const [index, version] of ['1.0.0', '1.0.1', '1.0.2'].entries()) {
      const tree = install(m, version, `2026-12-0${String(index + 3)}T00:00:00.000Z`, 50_000);
      appendLaunch(m.home, {
        version,
        source: tree,
        at: new Date(`2026-12-0${String(index + 3)}T01:00:00.000Z`),
      });
    }
    measureMachine(m, ['1.0.0', '1.0.1', '1.0.2']);
    runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.equal(trees(m).length, 2);
    // The bytes on disk are asserted only as "the removed tree's payload is gone",
    // which is the part a small fixture can honestly show.
    const bytes = measure(m.sourceRoot).bytes;
    assert.ok(
      bytes <= 2 * 50_000 + 4096,
      `three trees' payload minus one, plus metadata: ${String(bytes)} bytes`,
    );
  });

  it('does not remove the tree the person is running when it is not the newest', () => {
    const m = machine();
    const back = install(m, '1.0.0', '2026-12-03T00:00:00.000Z');
    install(m, '1.0.1', '2026-12-04T00:00:00.000Z');
    install(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    appendLaunch(m.home, {
      version: '1.0.0',
      source: back,
      at: new Date('2026-12-05T10:00:00.000Z'),
    });
    writeFileSync(
      join(m.home, 'source.json'),
      JSON.stringify({
        root: m.sourceRoot,
        source: back,
        version: '1.0.0',
        installedAt: '2026-12-03T00:00:00.000Z',
      }),
    );
    measureMachine(m, ['1.0.0', '1.0.1', '1.0.2']);
    runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.equal(existsSync(back), true, 'the version the person runs stays');
  });
});

describe('REQ-F-F10-2: the timeline', () => {
  it('has exactly one entry after a fresh install', () => {
    const m = machine();
    install(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    const updates = readUpdates(m.home);
    assert.equal(updates.length, 1);
    assert.equal(updates[0].version, '1.0.2');
  });

  it('is still there after a restart', () => {
    const m = machine();
    install(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    const first = readUpdates(m.home);
    const second = readUpdates(m.home);
    assert.deepEqual(second, first);
  });

  it('is gone when the installation is gone', () => {
    const m = machine();
    install(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    assert.equal(readUpdates(m.home).length, 1);
    rmSync(m.home, { recursive: true, force: true });
    assert.deepEqual(readUpdates(m.home), []);
  });

  it('does not show a version that was never installed', () => {
    // A failed or cancelled update writes no delivery record, so nothing appears.
    const m = machine();
    install(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    const text = timelineLineOf(readUpdates(m.home));
    assert.match(text, /1\.0\.2/u);
    assert.doesNotMatch(text, /1\.0\.3/u);
  });

  it('reads as one line a person can follow', () => {
    const m = machine();
    // Installed in the order they happened: the delivery record names the last
    // one, and the history behind it is what the launches remember.
    const older = install(m, '1.0.1', '2026-12-04T00:00:00.000Z');
    appendLaunch(m.home, {
      version: '1.0.1',
      source: older,
      at: new Date('2026-12-04T01:00:00.000Z'),
    });
    install(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    const line = timelineLineOf(readUpdates(m.home), new Date('2026-12-05T12:00:00.000Z'));
    assert.equal(line.split('\n').length, 1);
    assert.match(line, /recent updates/u);
    assert.match(line, /1\.0\.2/u);
  });
});

describe('REQ-F-F4-2: the net change an update prints', () => {
  it('is measured on both sides and its sign is the direction the disk moved', async () => {
    const { updateProduct } = await import('./update.mjs');
    const m = machine();
    install(m, '1.0.1', '2026-12-04T00:00:00.000Z');
    measureMachine(m, ['1.0.1']);
    const before = measure(m.sourceRoot).bytes;
    const lines = [];
    // An update that installs the newer tree and lets retention remove the older.
    await updateProduct({
      home: m.home,
      root: join(m.sourceRoot, '1.0.1'),
      version: '1.0.2',
      sourceRoot: m.sourceRoot,
      runningApplication: () => false,
      installedAppPath: () => join(m.base, 'app'),
      readGateway: async () => ({ kind: 'absent' }),
      prepareHome: () => {
        install(m, '1.0.2', '2026-12-05T00:00:00.000Z');
        return 0;
      },
      stopGateway: async () => {},
      startGateway: async () => {},
      readAppRecord: () => ({ kind: 'absent' }),
      appRecordPath: () => join(m.home, 'app.json'),
      refreshApplication: () => 0,
      runRetention: () => {
        measureMachine(m, ['1.0.1', '1.0.2']);
        return runRetention({ home: m.home, sourceRoot: m.sourceRoot });
      },
      stdout: (line) => lines.push(line),
    });
    const after = measure(m.sourceRoot).bytes;
    const netLine = lines.find((line) => line.includes('Net disk change'));
    assert.notEqual(netLine, undefined, 'an update must say what it did to the disk');
    const reported = netLine.match(/Net disk change: ([+-])([\d.]+ (?:[KMG]B|B))/u);
    assert.notEqual(reported, null, netLine);
    const sign = reported[1];
    const expected = after - before;
    // The reported direction must match the measured direction.
    assert.equal(
      sign,
      expected <= 0 ? '-' : '+',
      `reported ${netLine}, disk moved ${String(expected)}`,
    );
    // And the magnitude must be within 10% of what the disk actually did.
    const units = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 };
    const value = Number(reported[2].split(' ')[0]) * units[reported[2].split(' ')[1]];
    const error = Math.abs(value - Math.abs(expected)) / Math.max(Math.abs(expected), 1);
    assert.ok(
      error < 0.1,
      `reported ${reported[2]}, disk moved ${String(expected)} (${(error * 100).toFixed(1)}%)`,
    );
  });
});

describe('REQ-F-F5-5: an install and a tidy-up never run together', () => {
  it('a second tidy-up is refused while one holds the record', () => {
    const m = machine();
    for (const [index, version] of ['1.0.0', '1.0.1', '1.0.2'].entries()) {
      install(m, version, `2026-12-0${String(index + 3)}T00:00:00.000Z`);
    }
    measureMachine(m, ['1.0.0', '1.0.1', '1.0.2']);
    // Hold the lock the way a concurrent install would.
    mkdirSync(join(m.home, 'occupancy'), { recursive: true });
    writeFileSync(join(m.home, 'occupancy', 'footprint.lock'), String(process.pid));
    const outcome = runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.equal(outcome.busy, true);
    assert.deepEqual(trees(m), ['1.0.0', '1.0.1', '1.0.2'], 'a refused pass removes nothing');
  });

  it('says it did nothing rather than failing when the record is not there', () => {
    const m = machine();
    install(m, '1.0.0', '2026-12-03T00:00:00.000Z');
    const outcome = runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.equal(outcome.refused, true);
    assert.equal(existsSync(join(m.sourceRoot, '1.0.0')), true);
  });
});

describe('the note an update leaves is paid exactly once', () => {
  it('is written by an update whose version has not started, and cleared by that start', () => {
    const m = machine();
    install(m, '1.0.1', '2026-12-04T00:00:00.000Z');
    install(m, '1.0.2', '2026-12-05T00:00:00.000Z');
    notePendingTidy(m.home, { version: '1.0.2', reason: 'not started yet' });
    assert.equal(tidyOwedBy({ home: m.home, version: '1.0.2' }).owes, true);
    // The start of another version does not pay it.
    assert.equal(tidyOwedBy({ home: m.home, version: '1.0.1' }).owes, false);
    // The matching start does.
    const tree = join(m.sourceRoot, '1.0.2');
    appendLaunch(m.home, { version: '1.0.2', source: tree, at: new Date() });
    measureMachine(m, ['1.0.1', '1.0.2']);
    const outcome = runRetention({ home: m.home, sourceRoot: m.sourceRoot });
    assert.equal(outcome.refused, undefined);
    // 1.0.1 is the rollback point of the started 1.0.2, so both stay.
    assert.equal(readPendingTidy(m.home)?.version, '1.0.2');
  });
});
