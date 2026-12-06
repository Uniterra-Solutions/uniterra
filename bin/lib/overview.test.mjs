/**
 * What the user is shown, proven against the identity it has to keep.
 *
 * Three promises are tested here, and each is the sort that fails silently
 * unless something asserts it:
 *
 *   - I1: "in use" + "reclaimable" + "trash" equals the total, and every entry
 *     appears in exactly one group;
 *   - D1: the application bundle is in use and is never offered for removal;
 *   - REQ-F-F2-3: merely looking writes nothing.
 */

import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { footprintPathOf, readFootprint, writeFootprint } from '../../packages/uniterra-space/src/index.js';
import { measureFootprint } from './footprint-write.mjs';
import { boundLocationsOf, coveredPathsOf, TRASH_PREFIX, treesOf } from './locations.mjs';
import {
  footnoteOf,
  footprintBytesOf,
  groupsOf,
  offersOf,
  overviewTextOf,
  reclaimableBytesOf,
  unmeasuredTextOf,
} from '../../packages/uniterra-space/src/index.js';
import { reclaimItems } from './reclaim-space-write.mjs';
import { commandSpace, spaceModelOf } from '../../packages/uniterra-space/src/index.js';
import { measure } from './walk.mjs';

const scratch = mkdtempSync(join(tmpdir(), 'uniterra-overview-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

let counter = 0;
function machine() {
  counter += 1;
  const base = join(scratch, `m${String(counter)}`);
  const home = join(base, 'home');
  const sourceRoot = join(base, 'src');
  const userHome = join(base, 'user');
  mkdirSync(home, { recursive: true });
  mkdirSync(sourceRoot, { recursive: true });
  mkdirSync(userHome, { recursive: true });
  // The environment names this machine's source root, so a test never reads or
  // measures the developer's own installation.
  return {
    base,
    home,
    sourceRoot,
    userHome,
    env: { UNITERRA_SOURCE_DIR: sourceRoot },
    applicationPath: join(base, 'uniterra.app'),
  };
}

/** A delivered version tree with a build output, under a source root. */
function deliver(m, version, bytes, trash = false) {
  const name = trash ? `${TRASH_PREFIX}${version}-run1` : version;
  const tree = join(m.sourceRoot, name);
  mkdirSync(join(tree, 'packages', 'uniterra'), { recursive: true });
  writeFileSync(
    join(tree, 'packages', 'uniterra', 'package.json'),
    JSON.stringify({ name: '@uniterra-solutions/uniterra', version }),
  );
  const targets = join(
    tree,
    'vendor',
    'dsh-harness',
    'apps',
    'desktop',
    '.desktop-build',
    'targets',
  );
  mkdirSync(targets, { recursive: true });
  writeFileSync(join(targets, 'payload.bin'), 'x'.repeat(bytes));
  return tree;
}

/** An entry of each kind, for the grouping rules. */
function record(entries) {
  return { measuredAt: '2026-12-05T00:00:00.000Z', entries };
}

function entry(id, kind, bytes) {
  return {
    id,
    label: id,
    path: `/tmp/${id}`,
    kind,
    bytes,
    entries: 1,
    measuredAt: '2026-12-05T00:00:00.000Z',
  };
}

describe('the three groups', () => {
  it('keeps the identity: every byte is in exactly one group', () => {
    const made = record([
      entry('a', 'in-use', 100),
      entry('b', 'in-use', 50),
      entry('c', 'rebuildable', 30),
      entry('d', 'download-cache', 20),
      entry('e', 'archive', 10),
      entry('f', 'trash', 5),
    ]);
    const groups = groupsOf(made);
    const summed = groups.reduce((sum, group) => sum + group.bytes, 0);
    assert.equal(summed, footprintBytesOf(made));
    assert.equal(summed, 215);
    const placed = groups
      .flatMap((group) => group.entries)
      .map((item) => item.id)
      .sort();
    assert.deepEqual(placed, ['a', 'b', 'c', 'd', 'e', 'f']);
  });

  it('always returns all three groups, so a surface never has to invent one', () => {
    const groups = groupsOf(record([]));
    assert.deepEqual(
      groups.map((group) => group.key),
      ['in-use', 'reclaimable', 'trash'],
    );
    assert.equal(
      groups.every((group) => group.bytes === 0),
      true,
    );
  });

  it('counts rebuildable, download cache and archives as reclaimable', () => {
    const made = record([
      entry('a', 'in-use', 100),
      entry('b', 'rebuildable', 30),
      entry('c', 'download-cache', 20),
      entry('d', 'archive', 10),
    ]);
    assert.equal(reclaimableBytesOf(made), 60);
  });

  it('never offers the application for removal', () => {
    const made = record([entry('application', 'in-use', 1075), entry('b', 'rebuildable', 30)]);
    const offers = offersOf(made);
    const offered = [...offers.rebuildable, ...offers.download, ...offers.archive].map(
      (item) => item.id,
    );
    assert.deepEqual(offered, ['b']);
    assert.equal(offered.includes('application'), false);
  });

  it('offers rebuildable output and download cache separately (D3)', () => {
    const made = record([entry('build', 'rebuildable', 30), entry('store', 'download-cache', 20)]);
    const offers = offersOf(made);
    assert.deepEqual(
      offers.rebuildable.map((item) => item.id),
      ['build'],
    );
    assert.deepEqual(
      offers.download.map((item) => item.id),
      ['store'],
    );
  });
});

describe('what an unreadable record says', () => {
  it('says never measured for an absent record, and gives no number', () => {
    const text = unmeasuredTextOf({ kind: 'absent' });
    assert.match(text.heading, /not measured/u);
    assert.doesNotMatch(text.heading, /\b0\b/u);
    assert.equal(text.command, 'uniterra space --refresh');
  });

  it('says damaged for a corrupt record, and gives no number', () => {
    const text = unmeasuredTextOf({ kind: 'corrupt', detail: 'the record is not JSON' });
    assert.match(text.heading, /cannot read/u);
    assert.match(text.detail, /damaged/u);
    assert.doesNotMatch(text.detail, /\b0 B\b/u);
  });
});

describe('the footnote', () => {
  it('names every covered path and says other homes are not counted', () => {
    const lines = footnoteOf({ paths: ['/a', '/b'], home: '/h' });
    assert.equal(
      lines.some((line) => line.includes('/a')),
      true,
    );
    assert.equal(
      lines.some((line) => line.includes('/b')),
      true,
    );
    assert.equal(
      lines.some((line) => line.includes('not counted')),
      true,
    );
    assert.equal(
      lines.some((line) => line.includes('never offered for removal')),
      true,
    );
  });
});

describe('a real machine, measured and read', () => {
  it('measures what the product owns and keeps the identity', () => {
    const m = machine();
    deliver(m, '1.0.2', 5000);
    mkdirSync(join(m.home, 'profiles', 'uniterra'), { recursive: true });
    writeFileSync(join(m.home, 'profiles', 'uniterra', 'package.json'), '{}'.repeat(100));
    const outcome = measureFootprint({
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
    });
    assert.equal(outcome.written, true);
    const model = spaceModelOf({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    assert.equal(model.reading.kind, 'ok');
    const summed = model.groups.reduce((sum, group) => sum + group.bytes, 0);
    assert.equal(summed, model.totalBytes);
    assert.ok(model.totalBytes > 5000);
    assert.equal(model.readable, undefined);
  });

  it('says the reading is fresh right after measuring', () => {
    const m = machine();
    deliver(m, '1.0.2', 1000);
    measureFootprint({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const model = spaceModelOf({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    assert.equal(model.anyStale, false);
  });

  it('calls the reading stale after a tree it measured grows', () => {
    const m = machine();
    const tree = deliver(m, '1.0.2', 1000);
    measureFootprint({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    // A file system stamps whole seconds; a write inside the measurement's own
    // second is indistinguishable from one before it, by design. Move the tree
    // forward a second so the test asserts the rule rather than the clock.
    const ahead = new Date(Date.now() + 2000);
    writeFileSync(join(tree, 'later.bin'), 'x'.repeat(4096));
    utimesSync(tree, ahead, ahead);
    const model = spaceModelOf({
      home: m.home,
      env: m.env,
      now: new Date(ahead.getTime() + 60_000),
      applicationPath: m.applicationPath,
    });
    assert.equal(model.anyStale, true);
  });

  it('does not call a record stale merely because it was measured seconds ago', () => {
    const m = machine();
    deliver(m, '1.0.2', 1000);
    measureFootprint({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const model = spaceModelOf({
      home: m.home,
      env: m.env,
      now: new Date(Date.now() + 5_000),
      applicationPath: m.applicationPath,
    });
    assert.equal(model.anyStale, false);
  });

  it('lists one version tree and does not count a tree already marked for removal as a version', () => {
    const m = machine();
    deliver(m, '1.0.1', 500, true);
    deliver(m, '1.0.2', 500);
    const found = treesOf(m.sourceRoot);
    assert.deepEqual(
      found.versions.map((tree) => tree.version),
      ['1.0.2'],
    );
    assert.equal(found.trash.length, 1);
  });

  it('puts a tree already marked for removal in the trash group, never in use', () => {
    const m = machine();
    deliver(m, '1.0.1', 500, true);
    const locations = boundLocationsOf(m);
    const trash = locations.filter((location) => location.kind === 'trash');
    assert.equal(trash.length, 1);
    assert.equal(
      locations
        .filter((location) => location.kind === 'in-use')
        .some((l) => l.id.includes('1.0.1')),
      false,
    );
  });

  it('lists the application as in use', () => {
    const m = machine();
    const locations = boundLocationsOf(m);
    const app = locations.find((location) => location.id === 'application');
    assert.equal(app.kind, 'in-use');
  });

  it('covers no path twice, so no byte is counted twice', () => {
    const m = machine();
    deliver(m, '1.0.2', 100);
    const covered = coveredPathsOf(m);
    assert.equal(new Set(covered).size, covered.length);
  });
});

describe('looking writes nothing (REQ-F-F2-3)', () => {
  /** Every file under a directory, with its size and modification time. */
  function fingerprint(dir) {
    const out = [];
    const pending = [dir];
    while (pending.length > 0) {
      const current = pending.pop();
      let names;
      try {
        names = readdirSync(current);
      } catch {
        continue;
      }
      for (const name of names) {
        const child = join(current, name);
        const stats = statSync(child);
        out.push(`${child}:${String(stats.size)}:${String(stats.mtimeMs)}`);
        if (stats.isDirectory()) pending.push(child);
      }
    }
    return out.sort().join('\n');
  }

  it('leaves the home exactly as it was', () => {
    const m = machine();
    deliver(m, '1.0.2', 1000);
    measureFootprint({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const before = fingerprint(m.home);
    const lines = [];
    const outcome = commandSpace({
      measure: measureFootprint,
      reclaimItems,
      args: [],
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
      stdout: (text) => lines.push(text),
      stderr: () => {},
    });
    assert.equal(outcome.status, 0);
    assert.equal(fingerprint(m.home), before);
    assert.match(lines.join(''), /uniterra uses/u);
  });

  it('leaves the home exactly as it was even when nothing was measured', () => {
    const m = machine();
    const before = fingerprint(m.home);
    const lines = [];
    commandSpace({
      measure: measureFootprint,
      reclaimItems,
      args: [],
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
      stdout: (text) => lines.push(text),
      stderr: () => {},
    });
    assert.equal(fingerprint(m.home), before);
    assert.match(lines.join(''), /has not measured/u);
  });

  it('refuses an option it does not have', () => {
    const m = machine();
    assert.throws(
      () =>
        commandSpace({
          measure: measureFootprint,
          reclaimItems,
          args: ['--nonsense'],
          home: m.home,
          env: m.env,
          applicationPath: m.applicationPath,
          stdout: () => {},
          stderr: () => {},
        }),
      /does not take/u,
    );
  });
});

describe('the machine-readable form', () => {
  it('carries the same figures as the text, with an explicit state', () => {
    const m = machine();
    deliver(m, '1.0.2', 4000);
    measureFootprint({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const model = spaceModelOf({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const lines = [];
    commandSpace({
      measure: measureFootprint,
      reclaimItems,
      args: ['--json'],
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
      stdout: (text) => lines.push(text),
      stderr: () => {},
    });
    const parsed = JSON.parse(lines.join(''));
    assert.equal(parsed.state, 'ok');
    assert.equal(parsed.totalBytes, model.totalBytes);
    assert.equal(parsed.reclaimableBytes, model.reclaimableBytes);
    assert.equal(parsed.categories.length, 3);
    assert.equal(parsed.measuredAt, model.record.measuredAt);
  });

  it('says null rather than zero when nothing was measured', () => {
    const m = machine();
    const lines = [];
    const outcome = commandSpace({
      measure: measureFootprint,
      reclaimItems,
      args: ['--json'],
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
      stdout: (text) => lines.push(text),
      stderr: () => {},
    });
    const parsed = JSON.parse(lines.join(''));
    assert.equal(outcome.status, 1);
    assert.equal(parsed.state, 'absent');
    assert.equal(parsed.totalBytes, null);
    assert.equal(parsed.reclaimableBytes, null);
    assert.equal(parsed.next, 'uniterra space --refresh');
  });
});

describe('the text a person reads', () => {
  it('shows the total, the groups and the measurement time', () => {
    const m = machine();
    deliver(m, '1.0.2', 4000);
    measureFootprint({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const model = spaceModelOf({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const text = overviewTextOf(model);
    assert.match(text, /uniterra uses/u);
    assert.match(text, /In use/u);
    assert.match(text, /Reclaimable/u);
    assert.match(text, /Measured/u);
  });

  it('does not show an empty trash group', () => {
    const m = machine();
    deliver(m, '1.0.2', 100);
    measureFootprint({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const text = overviewTextOf(
      spaceModelOf({ home: m.home, env: m.env, applicationPath: m.applicationPath }),
    );
    assert.doesNotMatch(text, /Left over from a removal/u);
  });

  it('shows the trash group once something is left over', () => {
    const m = machine();
    deliver(m, '1.0.1', 100, true);
    deliver(m, '1.0.2', 100);
    measureFootprint({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const text = overviewTextOf(
      spaceModelOf({ home: m.home, env: m.env, applicationPath: m.applicationPath }),
    );
    assert.match(text, /Left over from a removal/u);
  });
});

describe('a record from another release', () => {
  it('is refused and left exactly as it was, and measuring does not overwrite it', () => {
    const m = machine();
    deliver(m, '1.0.2', 100);
    mkdirSync(join(m.home, 'occupancy'), { recursive: true });
    const body = '{"schemaVersion":42,"measuredAt":"2030-01-01T00:00:00.000Z","entries":[]}';
    writeFileSync(footprintPathOf(m.home), body);
    const lines = [];
    const outcome = commandSpace({
      measure: measureFootprint,
      reclaimItems,
      args: [],
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
      stdout: (text) => lines.push(text),
      stderr: () => {},
    });
    assert.equal(outcome.status, 1);
    assert.match(lines.join(''), /cannot read the note it saved about how much disk it uses/u);
    assert.equal(readFileSync(footprintPathOf(m.home), 'utf8'), body);
    const measured = measureFootprint({
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
    });
    assert.equal(measured.written, false);
    assert.match(measured.reason, /format 42/u);
    assert.equal(readFileSync(footprintPathOf(m.home), 'utf8'), body);
  });
});

// --- I1 against the disk itself, not just against itself ---------------

describe('the footprint is what is on disk, counted once', () => {
  /**
   * The true size of a set of paths, measured independently of the record.
   *
   * This is the oracle the identity actually needs: not "the three groups add up
   * to the number we printed" (that only says our arithmetic is consistent) but
   * "the number we printed is what is on the disk".
   * @param {string[]} paths - the paths the footnote says are covered.
   * @returns {number} the bytes.
   */
  function trueBytesOf(paths) {
    let total = 0;
    const seen = new Set();
    for (const path of paths) {
      const pending = [path];
      while (pending.length > 0) {
        const current = pending.pop();
        let stats;
        try {
          stats = statSync(current);
        } catch {
          continue;
        }
        if (!stats.isDirectory()) {
          const real = `${current}:${String(stats.ino)}`;
          if (seen.has(real)) continue;
          seen.add(real);
          total += stats.size;
          continue;
        }
        let names;
        try {
          names = readdirSync(current);
        } catch {
          continue;
        }
        for (const name of names) pending.push(join(current, name));
      }
    }
    return total;
  }

  it('counts a tree with build output once, not twice', () => {
    // The case that was missing: a delivered tree that actually carries the
    // build output a real install produces.
    const m = machine();
    const tree = deliver(m, '1.0.2', 4000);
    mkdirSync(join(tree, '.archives'), { recursive: true });
    measureFootprint({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const model = spaceModelOf({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const true_bytes = trueBytesOf(model.paths);
    const error = Math.abs(model.totalBytes - true_bytes) / true_bytes;
    assert.ok(
      error < 0.05,
      `reported ${String(model.totalBytes)} against ${String(true_bytes)} on disk (${(error * 100).toFixed(1)}% error)`,
    );
  });

  it('puts every byte of a tree in exactly one group', () => {
    const m = machine();
    deliver(m, '1.0.2', 4000);
    measureFootprint({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const model = spaceModelOf({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const ids = model.record.entries.map((entry) => entry.id);
    assert.equal(new Set(ids).size, ids.length);
    const treeEntry = model.record.entries.find((entry) => entry.id === 'tree/1.0.2');
    const buildEntry = model.record.entries.find((entry) => entry.id === 'build-output/1.0.2');
    assert.ok(buildEntry.bytes > 0);
    // The two entries must partition the tree: their sum is the tree on disk,
    // which is false the moment the tree entry also counts what is inside it.
    assert.ok(buildEntry.bytes > 0);
    const combined = treeEntry.bytes + buildEntry.bytes;
    const whole = (() => {
      let total = 0;
      const pending = [join(m.sourceRoot, '1.0.2')];
      while (pending.length > 0) {
        const current = pending.pop();
        const stats = statSync(current);
        if (!stats.isDirectory()) {
          total += stats.size;
          continue;
        }
        for (const name of readdirSync(current)) pending.push(join(current, name));
      }
      return total;
    })();
    assert.equal(combined, whole, 'the two pieces must add up to the tree on disk');
  });

  it('counts a real machine the way du does', () => {
    const m = machine();
    const tree = deliver(m, '1.0.2', 8000);
    mkdirSync(join(m.home, 'profiles', 'uniterra'), { recursive: true });
    writeFileSync(join(m.home, 'profiles', 'uniterra', 'package.json'), '{}'.repeat(500));
    writeFileSync(join(tree, 'uniterra-1.0.2.tar.gz'), 'x'.repeat(3000));
    mkdirSync(join(m.sourceRoot, '.archives'), { recursive: true });
    writeFileSync(join(m.sourceRoot, '.archives', 'uniterra-1.0.1.tar.gz'), 'x'.repeat(2000));
    measureFootprint({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const model = spaceModelOf({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const true_bytes = trueBytesOf(model.paths);
    const error = Math.abs(model.totalBytes - true_bytes) / true_bytes;
    assert.ok(error < 0.05, `error ${(error * 100).toFixed(1)}%`);
  });
});

describe('the record remembers what an entry does not count', () => {
  it('keeps the excluded paths, so measuring again does not double count', () => {
    const m = machine();
    deliver(m, '1.0.2', 4000);
    measureFootprint({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const reading = readFootprint(m.home);
    assert.equal(reading.kind, 'ok');
    const tree = reading.record.entries.find((entry) => entry.id === 'tree/1.0.2');
    assert.ok(
      Array.isArray(tree.excludes),
      'the tree entry must record what it leaves to other entries',
    );
    assert.ok(tree.excludes.length > 0);
  });

  it('measures the same total twice in a row', () => {
    const m = machine();
    deliver(m, '1.0.2', 4000);
    measureFootprint({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const first = spaceModelOf({
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
    }).totalBytes;
    measureFootprint({ home: m.home, env: m.env, applicationPath: m.applicationPath });
    const second = spaceModelOf({
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
    }).totalBytes;
    assert.equal(second, first);
  });
});
