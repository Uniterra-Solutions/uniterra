/**
 * What a first install owes the person running it.
 *
 * Every assertion here is about the first impression the product makes: the
 * cost stated before the download, the missing tool found before it, a stage
 * list a person can act on, and no half tree left behind when they stop.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  costLinesOf,
  missingToolLinesOf,
  missingToolsOf,
  requiredTools,
  STAGES,
  stageDoneLineOf,
  stageLineOf,
  stageReporter,
} from './install-report.mjs';

describe('the cost before anything is downloaded', () => {
  it('names disk, time and tools', () => {
    const text = costLinesOf().join('\n');
    assert.match(text, /Disk/u);
    assert.match(text, /GB/u);
    assert.match(text, /Time/u);
    assert.match(text, /minutes/u);
    assert.match(text, /Tools/u);
  });

  it('says how to stop, and that nothing has happened yet', () => {
    const text = costLinesOf().join('\n');
    assert.match(text, /Ctrl-C/u);
    assert.match(text, /Enter/u);
  });

  it('uses a range rather than a single figure it cannot know', () => {
    const text = costLinesOf().join('\n');
    assert.match(text, /10-20 minutes/u);
  });
});

describe('the tools a build needs', () => {
  it('checks git and a C compiler', () => {
    assert.deepEqual(
      requiredTools().map((tool) => tool.command),
      ['git', 'cc'],
    );
  });

  it('reports nothing missing on a machine that has both', () => {
    const { missing } = missingToolsOf(() => ({ status: 0 }));
    assert.deepEqual(missing, []);
  });

  it('names the missing tool, how to install it, and that nothing was downloaded', () => {
    const { missing } = missingToolsOf((command) =>
      command === 'cc' ? { status: null, error: new Error('ENOENT') } : { status: 0 },
    );
    assert.equal(missing.length, 1);
    assert.equal(missing[0].command, 'cc');
    const text = missingToolLinesOf(missing).join('\n');
    assert.match(text, /needs a C compiler/u);
    assert.match(text, /Nothing was downloaded/u);
    assert.match(text, /xcode-select --install/u);
  });

  it('treats a tool that fails to run as missing', () => {
    const { missing } = missingToolsOf(() => ({ status: 127 }));
    assert.equal(missing.length, 2);
  });
});

describe('the stages a person watches', () => {
  it('has a fixed, small number of named stages', () => {
    assert.equal(STAGES.length, 4);
    assert.deepEqual(
      STAGES.map((stage) => stage.id),
      ['download', 'unpack', 'dependencies', 'build'],
    );
  });

  it('puts n of N on every stage', () => {
    for (let index = 0; index < STAGES.length; index += 1) {
      assert.match(
        stageLineOf(index, STAGES[index], STAGES.length),
        new RegExp(`^\\[${String(index + 1)}/4\\]`),
      );
      assert.match(
        stageDoneLineOf(index, STAGES[index], STAGES.length),
        new RegExp(`^\\[${String(index + 1)}/4\\]`),
      );
    }
  });

  it('states an estimate where there is one and says so where there is not', () => {
    const withEstimate = stageLineOf(0, STAGES[0], STAGES.length);
    assert.match(withEstimate, /about a minute/u);
    const withoutEstimate = stageLineOf(1, STAGES[1], STAGES.length);
    assert.match(withoutEstimate, /no estimate/u);
  });

  it('keeps build-tool jargon out of the stage names', () => {
    for (const stage of STAGES) {
      for (const word of ['pnpm', 'node_modules', 'vendor']) {
        assert.equal(stage.title.toLowerCase().includes(word), false);
      }
    }
  });

  it('leaves one line per finished stage in the scrollback', () => {
    const written = [];
    const reporter = stageReporter({ interactive: true, write: (text) => written.push(text) });
    reporter.stage(0);
    reporter.done(0);
    reporter.stage(1);
    reporter.done(1);
    assert.equal(written.filter((line) => line.trimEnd().endsWith('done')).length, 2);
    assert.equal(
      written.every((line) => line.endsWith('\n')),
      true,
    );
    assert.equal(
      written.some((line) => line.includes('\r')),
      false,
    );
  });

  it('writes one plain line per stage to a pipe, with no cursor rewriting', () => {
    const written = [];
    const reporter = stageReporter({ interactive: false, write: (text) => written.push(text) });
    reporter.stage(0);
    reporter.stage(3);
    assert.equal(written.length, 2);
    assert.equal(
      written.some((line) => line.includes('\r')),
      false,
    );
  });
});

// --- REQ-F-F1-4 and REQ-F-F1-5: the clean-up and the pipe ----------------

describe('stopping an install cleans what it wrote and nothing else', () => {
  it('removes a staging directory and a half-written download', async () => {
    const { cleanPartialInstall } = await import('./install-report.mjs');
    const { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } =
      process.getBuiltinModule('node:fs');
    const { tmpdir } = process.getBuiltinModule('node:os');
    const { join } = process.getBuiltinModule('node:path');
    const root = mkdtempSync(join(tmpdir(), 'uniterra-partial-'));
    try {
      mkdirSync(join(root, '.staging-123'));
      writeFileSync(join(root, '.staging-123', 'half.bin'), 'x');
      writeFileSync(join(root, 'uniterra-1.0.3.tar.gz.tmp'), 'x');
      const cleaned = cleanPartialInstall(root);
      assert.deepEqual(cleaned.sort(), ['.staging-123', 'uniterra-1.0.3.tar.gz.tmp']);
      assert.equal(existsSync(join(root, '.staging-123')), false);
      assert.equal(existsSync(join(root, 'uniterra-1.0.3.tar.gz.tmp')), false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('leaves a completed tree, a completed archive and the cache alone', async () => {
    const { cleanPartialInstall } = await import('./install-report.mjs');
    const { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } =
      process.getBuiltinModule('node:fs');
    const { tmpdir } = process.getBuiltinModule('node:os');
    const { join } = process.getBuiltinModule('node:path');
    const root = mkdtempSync(join(tmpdir(), 'uniterra-partial-'));
    try {
      mkdirSync(join(root, '1.0.2'));
      mkdirSync(join(root, '.archives'));
      writeFileSync(join(root, 'uniterra-1.0.2.tar.gz'), 'x');
      const cleaned = cleanPartialInstall(root);
      assert.deepEqual(cleaned, []);
      assert.equal(existsSync(join(root, '1.0.2')), true);
      assert.equal(existsSync(join(root, '.archives')), true);
      assert.equal(existsSync(join(root, 'uniterra-1.0.2.tar.gz')), true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('says nothing was cleaned when there was nothing to clean', async () => {
    const { cleanPartialInstall } = await import('./install-report.mjs');
    const { mkdtempSync, rmSync } = process.getBuiltinModule('node:fs');
    const { tmpdir } = process.getBuiltinModule('node:os');
    const { join } = process.getBuiltinModule('node:path');
    const root = mkdtempSync(join(tmpdir(), 'uniterra-partial-'));
    try {
      assert.deepEqual(cleanPartialInstall(root), []);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('an unpacked archive goes into one bounded cache', () => {
  it('moves the archive out of the tree beside the versions', async () => {
    const { parkArchive, archiveCacheOf } = await import('./install-report.mjs');
    const { mkdtempSync, writeFileSync, existsSync, rmSync } = process.getBuiltinModule('node:fs');
    const { tmpdir } = process.getBuiltinModule('node:os');
    const { join } = process.getBuiltinModule('node:path');
    const root = mkdtempSync(join(tmpdir(), 'uniterra-park-'));
    try {
      const archive = join(root, 'uniterra-1.0.2.tar.gz');
      writeFileSync(archive, 'x'.repeat(1000));
      const outcome = parkArchive(archive, root);
      assert.equal(outcome.parked, true);
      assert.equal(existsSync(archive), false, 'the archive must not stay beside the tree');
      assert.equal(existsSync(join(archiveCacheOf(root), 'uniterra-1.0.2.tar.gz')), true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('drops the oldest entries once the cache is over its limit', async () => {
    const { parkArchive, archiveCacheOf, ARCHIVE_CACHE_LIMIT } = await import(
      './install-report.mjs'
    );
    const { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } =
      process.getBuiltinModule('node:fs');
    const { tmpdir } = process.getBuiltinModule('node:os');
    const { join } = process.getBuiltinModule('node:path');
    const root = mkdtempSync(join(tmpdir(), 'uniterra-park-'));
    try {
      // Two entries that together exceed the limit, then one more.
      const cache = archiveCacheOf(root);
      mkdirSync(cache, { recursive: true });
      const half = Math.floor(ARCHIVE_CACHE_LIMIT * 0.6);
      writeFileSync(join(cache, 'old-1.tar.gz'), 'x'.repeat(half));
      writeFileSync(join(cache, 'old-2.tar.gz'), 'x'.repeat(half));
      const archive = join(root, 'uniterra-9.9.9.tar.gz');
      writeFileSync(archive, 'x'.repeat(half));
      const outcome = parkArchive(archive, root);
      assert.equal(outcome.parked, true);
      assert.ok(outcome.dropped.length > 0, 'the cache must drop entries to stay bounded');
      const { readdirSync, statSync } = process.getBuiltinModule('node:fs');
      const total = readdirSync(cache).reduce(
        (sum, name) => sum + statSync(join(cache, name)).size,
        0,
      );
      assert.ok(
        total <= ARCHIVE_CACHE_LIMIT,
        `cache holds ${String(total)}, over ${String(ARCHIVE_CACHE_LIMIT)}`,
      );
      assert.equal(
        existsSync(join(cache, 'uniterra-9.9.9.tar.gz')),
        true,
        'the newest entry stays',
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('three installs leave no archive beside the trees', async () => {
    const { parkArchive, archiveCacheOf } = await import('./install-report.mjs');
    const { mkdtempSync, writeFileSync, readdirSync, rmSync } = process.getBuiltinModule('node:fs');
    const { tmpdir } = process.getBuiltinModule('node:os');
    const { join } = process.getBuiltinModule('node:path');
    const root = mkdtempSync(join(tmpdir(), 'uniterra-park-'));
    try {
      for (const version of ['1.0.0', '1.0.1', '1.0.2']) {
        const archive = join(root, `uniterra-${version}.tar.gz`);
        writeFileSync(archive, 'x'.repeat(100));
        parkArchive(archive, root);
      }
      const beside = readdirSync(root).filter((name) => name.endsWith('.tar.gz'));
      assert.deepEqual(beside, [], 'no archive may sit beside the version trees');
      assert.equal(readdirSync(archiveCacheOf(root)).length, 3);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
