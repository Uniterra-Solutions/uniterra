/**
 * The one action that deletes, proved where it can safely be proved.
 *
 * The point of these cases is the pair of promises that make a "free up space"
 * button usable at all: everything is listed before anything goes, and nothing
 * goes that could not be proven removable from the record.
 */

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import { footprintPathOf, readFootprint, writeFootprint } from '../../packages/uniterra-space/src/index.js';
import { measureFootprint } from './footprint-write.mjs';
import {
  RECLAIM_WORD,
  reclaimListingOf,
  reclaimPlanOf,
  reclaimRefusalLinesOf,
  reclaimVerdictOf,
} from '../../packages/uniterra-space/src/index.js';
import { reclaimItems, reclaimItems as reclaimItemsWrite } from './reclaim-space-write.mjs';
import { commandSpace } from '../../packages/uniterra-space/src/index.js';

const MB = 1024 ** 2;
const scratch = mkdtempSync(join(tmpdir(), 'uniterra-reclaim-space-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

let counter = 0;
function machine() {
  counter += 1;
  const base = join(scratch, `r${String(counter)}`);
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

/**
 * A machine with one version tree that carries build output, measured.
 * @param {object} m - the machine.
 * @returns {{tree: string, build: string, store: string}} the paths.
 */
function measuredMachine(m) {
  const tree = join(m.sourceRoot, '1.0.2');
  const build = join(tree, 'vendor', 'dsh-harness', 'apps', 'desktop', '.desktop-build');
  const store = join(build, 'pnpm-store');
  const downloads = join(build, 'downloads');
  for (const path of [build, store, downloads]) mkdirSync(path, { recursive: true });
  mkdirSync(join(tree, 'packages', 'uniterra'), { recursive: true });
  writeFileSync(
    join(tree, 'packages', 'uniterra', 'package.json'),
    JSON.stringify({ version: '1.0.2' }),
  );
  writeFileSync(join(tree, '.uniterra-source.json'), JSON.stringify({ version: '1.0.2' }));
  writeFileSync(join(store, 'a.bin'), 'x'.repeat(MB));
  writeFileSync(join(downloads, 'b.bin'), 'x'.repeat(MB));
  writeFileSync(join(build, 'c.bin'), 'x'.repeat(MB));
  writeFileSync(join(tree, 'd.bin'), 'x'.repeat(MB));
  writeFootprint(m.home, {
    measuredAt: '2026-12-05T00:00:00.000Z',
    entries: [
      {
        id: 'build-output/1.0.2',
        label: 'Build output',
        path: join(build, 'pnpm-store'),
        kind: 'download-cache',
        bytes: MB,
        entries: 1,
        measuredAt: '2026-12-05T00:00:00.000Z',
      },
      {
        id: 'download-cache/1.0.2',
        label: 'Download cache',
        path: downloads,
        kind: 'download-cache',
        bytes: MB,
        entries: 1,
        measuredAt: '2026-12-05T00:00:00.000Z',
      },
      {
        id: 'tree/1.0.2',
        label: 'Source 1.0.2',
        path: tree,
        kind: 'in-use',
        excludes: [join(build, 'pnpm-store'), downloads],
        bytes: 2 * MB,
        entries: 3,
        measuredAt: '2026-12-05T00:00:00.000Z',
      },
    ],
  });
  return { tree, build, store, downloads };
}

describe('the plan comes from the record', () => {
  it('offers the removable entries and never the ones in use', () => {
    const m = machine();
    measuredMachine(m);
    const plan = reclaimPlanOf({ home: m.home });
    assert.equal(plan.ok, true);
    assert.deepEqual(plan.items.map((item) => item.id).sort(), [
      'build-output/1.0.2',
      'download-cache/1.0.2',
    ]);
    assert.equal(
      plan.items.some((item) => item.id === 'tree/1.0.2'),
      false,
    );
  });

  it('takes only the download cache when asked for it (D3)', () => {
    const m = machine();
    measuredMachine(m);
    const plan = reclaimPlanOf({ home: m.home, what: 'download' });
    assert.deepEqual(plan.items.map((item) => item.id).sort(), [
      'build-output/1.0.2',
      'download-cache/1.0.2',
    ]);
  });

  it('refuses when nothing has ever been measured', () => {
    const m = machine();
    const plan = reclaimPlanOf({ home: m.home });
    assert.equal(plan.ok, false);
    assert.deepEqual(plan.items, []);
  });

  it('refuses when the record is damaged', () => {
    const m = machine();
    measuredMachine(m);
    writeFileSync(footprintPathOf(m.home), '{"schemaVersion":1,"entries":[');
    assert.equal(reclaimPlanOf({ home: m.home }).ok, false);
  });
});

describe('the listing before anything goes', () => {
  it('names every path with its size and what it costs afterwards', () => {
    const m = machine();
    measuredMachine(m);
    const plan = reclaimPlanOf({ home: m.home });
    const text = reclaimListingOf(plan.items, (bytes) => `${String(bytes / MB)} MB`).join('\n');
    for (const item of plan.items) assert.equal(text.includes(item.path), true);
    assert.match(text, /2 MB/u);
    assert.match(text, /no download is needed|234 MB/u);
    assert.match(text, /Nothing you are using is in this list/u);
  });
});

describe('who may remove', () => {
  it('refuses without the word in a terminal', () => {
    assert.deepEqual(reclaimVerdictOf({ terminal: true, confirmedFlag: false, answer: '' }), {
      proceed: false,
      reason: 'cancelled',
    });
  });

  it('refuses a wrong word', () => {
    assert.deepEqual(reclaimVerdictOf({ terminal: true, confirmedFlag: false, answer: 'remove' }), {
      proceed: false,
      reason: 'cancelled',
    });
  });

  it('proceeds on the exact word', () => {
    assert.deepEqual(
      reclaimVerdictOf({ terminal: true, confirmedFlag: false, answer: `${RECLAIM_WORD}\n` }),
      { proceed: true },
    );
  });

  it('refuses with no terminal and no flag', () => {
    assert.deepEqual(reclaimVerdictOf({ terminal: false, confirmedFlag: false }), {
      proceed: false,
      reason: 'needs-confirmation',
    });
  });

  it('says nothing was deleted in both refusal arms', () => {
    for (const reason of ['cancelled', 'needs-confirmation']) {
      assert.match(reclaimRefusalLinesOf(reason, []).join('\n'), /Nothing was deleted/u);
    }
  });
});

describe('removing', () => {
  it('removes exactly what the listing showed and nothing else', () => {
    const m = machine();
    const paths = measuredMachine(m);
    const plan = reclaimPlanOf({ home: m.home });
    const outcome = reclaimItems({ home: m.home, items: plan.items });
    assert.equal(outcome.removed.length, 2);
    assert.equal(existsSync(paths.store), false);
    assert.equal(existsSync(paths.downloads), false);
    // The tree itself, which is in use, is untouched.
    assert.equal(existsSync(paths.tree), true);
    assert.equal(existsSync(join(paths.tree, 'packages')), true);
  });

  it('rewrites the record so it no longer counts what it deleted', () => {
    const m = machine();
    measuredMachine(m);
    const plan = reclaimPlanOf({ home: m.home });
    reclaimItems({ home: m.home, items: plan.items });
    const reading = readFootprint(m.home);
    assert.equal(reading.kind, 'ok');
    assert.equal(
      reading.record.entries.some((entry) => entry.kind === 'download-cache'),
      false,
    );
    assert.equal(
      reading.record.entries.some((entry) => entry.id === 'tree/1.0.2'),
      true,
    );
  });

  it('removes nothing when the record stopped being usable', () => {
    const m = machine();
    const paths = measuredMachine(m);
    const plan = reclaimPlanOf({ home: m.home });
    rmSync(footprintPathOf(m.home));
    const outcome = reclaimItems({ home: m.home, items: plan.items });
    assert.equal(outcome.refused, true);
    assert.deepEqual(outcome.removed, []);
    assert.equal(existsSync(paths.store), true);
  });

  it('refuses to remove an item the record no longer calls removable', () => {
    const m = machine();
    const paths = measuredMachine(m);
    const plan = reclaimPlanOf({ home: m.home });
    // The record changes between the listing and the removal: the tree is now
    // the only entry and nothing is removable.
    writeFootprint(m.home, {
      measuredAt: '2026-12-05T00:00:00.000Z',
      entries: [
        {
          id: 'tree/1.0.2',
          label: 'Source 1.0.2',
          path: paths.tree,
          kind: 'in-use',
          bytes: MB,
          entries: 1,
          measuredAt: '2026-12-05T00:00:00.000Z',
        },
      ],
    });
    const outcome = reclaimItems({ home: m.home, items: plan.items });
    assert.deepEqual(outcome.removed, []);
    assert.equal(outcome.kept.length, 2);
    assert.equal(existsSync(paths.store), true);
  });
});

describe('the command a person actually runs', () => {
  it('lists and refuses without a confirmation, and deletes nothing', () => {
    const m = machine();
    const paths = measuredMachine(m);
    const out = [];
    const err = [];
    const outcome = commandSpace({
      measure: measureFootprint,
      reclaimItems: reclaimItemsWrite,
      args: ['--reclaim'],
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
      stdout: (text) => out.push(text),
      stderr: (text) => err.push(text),
    });
    assert.equal(outcome.status, 1);
    assert.match(err.join(''), /Nothing was deleted/u);
    assert.equal(existsSync(paths.store), true);
  });

  it('removes with the explicit flag', () => {
    const m = machine();
    const paths = measuredMachine(m);
    const out = [];
    const outcome = commandSpace({
      measure: measureFootprint,
      reclaimItems: reclaimItemsWrite,
      args: ['--reclaim', 'all', '--yes'],
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
      stdout: (text) => out.push(text),
      stderr: () => {},
    });
    assert.equal(outcome.status, 0);
    assert.match(out.join(''), /removed 2\.0 MB/u);
    assert.equal(existsSync(paths.store), false);
    assert.equal(existsSync(paths.tree), true);
  });

  it('reports what it kept and why', () => {
    const m = machine();
    measuredMachine(m);
    const out = [];
    commandSpace({
      measure: measureFootprint,
      reclaimItems: reclaimItemsWrite,
      args: ['--reclaim', 'all', '--yes'],
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
      stdout: (text) => out.push(text),
      stderr: () => {},
    });
    assert.match(out.join(''), /nothing you are using was changed/u);
  });

  it('refuses an unknown target', () => {
    const m = machine();
    assert.throws(
      () =>
        commandSpace({
          measure: measureFootprint,
          reclaimItems: reclaimItemsWrite,
          args: ['--reclaim', 'everything'],
          home: m.home,
          env: m.env,
          stdout: () => {},
          stderr: () => {},
        }),
      /rebuildable or download/u,
    );
  });

  it('says why it refuses when the machine was never measured', () => {
    const m = machine();
    const err = [];
    const outcome = commandSpace({
      measure: measureFootprint,
      reclaimItems: reclaimItemsWrite,
      args: ['--reclaim', '--yes'],
      home: m.home,
      env: m.env,
      applicationPath: m.applicationPath,
      stdout: () => {},
      stderr: (text) => err.push(text),
    });
    assert.equal(outcome.status, 1);
    assert.match(err.join(''), /nothing has been measured/u);
    assert.match(err.join(''), /Nothing was deleted/u);
  });
});
