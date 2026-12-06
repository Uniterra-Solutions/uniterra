/**
 * The delivery record a remote entry leaves in a tree it built: the reading the
 * desktop verb adopts instead of rebuilding a tree that carries no Git.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { adoptDeliveryBuild, deliveryBuildOf } from './delivery.js';

/** The two artifacts the vendored launch requires. */
const ARTIFACTS = [
  'vendor/dsh-harness/apps/desktop/lib/main.js',
  'vendor/dsh-harness/apps/desktop-host/lib/index.js',
];

/**
 * One tree with a completion record, and optionally a `.git` or its artifacts.
 * @param {{git?: boolean, record?: object | string, artifacts?: boolean}} [options] - what the tree carries.
 * @returns {{root: string, repository: object}} the tree and its repository facts.
 */
function tree(options = {}) {
  const root = mkdtempSync(join(tmpdir(), 'uniterra-delivery-'));
  if (options.git === true) mkdirSync(join(root, '.git'));
  if (options.record !== undefined) {
    const record =
      typeof options.record === 'string' ? options.record : JSON.stringify(options.record);
    writeFileSync(join(root, '.uniterra-source.json'), record);
  }
  if (options.artifacts !== false) {
    for (const artifact of ARTIFACTS) {
      mkdirSync(join(root, artifact, '..'), { recursive: true });
      writeFileSync(join(root, artifact), 'built');
    }
  }
  return {
    root,
    repository: {
      root,
      buildEntry: join(root, 'scripts', 'build-vendored-dsh.mjs'),
      artifacts: ARTIFACTS.map((artifact) => join(root, artifact)),
    },
  };
}

test('a delivered tree reports the build its record completed', () => {
  const { root } = tree({
    record: {
      version: '1.2.3',
      url: 'https://example.invalid/v1.2.3.tar.gz',
      sha256: '',
      installedAt: '2026-01-02T03:04:05.000Z',
      commit: 'abcdef0',
    },
  });
  try {
    assert.deepEqual(deliveryBuildOf(root), {
      version: '1.2.3',
      installedAt: '2026-01-02T03:04:05.000Z',
      commit: 'abcdef0',
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a checkout is not a delivered tree, even when it carries a record', () => {
  const { root } = tree({
    git: true,
    record: { version: '1.2.3', installedAt: '2026-01-02T03:04:05.000Z' },
  });
  try {
    assert.equal(deliveryBuildOf(root), undefined);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a record without a version or a build time is not trusted', () => {
  const missingVersion = tree({ record: { installedAt: '2026-01-02T03:04:05.000Z' } });
  const missingTime = tree({ record: { version: '1.2.3' } });
  const notJson = tree({ record: 'not json' });
  try {
    assert.equal(deliveryBuildOf(missingVersion.root), undefined);
    assert.equal(deliveryBuildOf(missingTime.root), undefined);
    assert.equal(deliveryBuildOf(notJson.root), undefined);
  } finally {
    for (const { root } of [missingVersion, missingTime, notJson])
      rmSync(root, { recursive: true, force: true });
  }
});

test('a record without a commit is still a completed build', () => {
  const { root } = tree({ record: { version: '1.2.3', installedAt: '2026-01-02T03:04:05.000Z' } });
  try {
    assert.deepEqual(deliveryBuildOf(root), {
      version: '1.2.3',
      installedAt: '2026-01-02T03:04:05.000Z',
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the delivery build is adopted as the home record, dated by the build', () => {
  const { root, repository } = tree({
    record: { version: '1.2.3', installedAt: '2026-01-02T03:04:05.000Z' },
  });
  const home = mkdtempSync(join(tmpdir(), 'uniterra-delivery-home-'));
  const recordPath = join(home, 'uniterra', 'desktop-build.json');
  try {
    assert.equal(adoptDeliveryBuild({ repository, recordPath }), true);
    const record = JSON.parse(readFileSync(recordPath, 'utf8'));
    assert.equal(record.repository, root);
    assert.equal(record.entry, repository.buildEntry);
    assert.equal(record.completedAt, '2026-01-02T03:04:05.000Z');
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});

test('a delivered tree whose artifacts are gone is not adopted', () => {
  const { root, repository } = tree({
    record: { version: '1.2.3', installedAt: '2026-01-02T03:04:05.000Z' },
    artifacts: false,
  });
  const home = mkdtempSync(join(tmpdir(), 'uniterra-delivery-home-'));
  const recordPath = join(home, 'uniterra', 'desktop-build.json');
  try {
    assert.equal(adoptDeliveryBuild({ repository, recordPath }), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});
