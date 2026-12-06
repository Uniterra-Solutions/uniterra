/**
 * The vendored packaging entry's commit reader, which this product depends on.
 *
 * `uniterra desktop` packages a tree the remote entry downloaded, and that tree
 * is a tag archive with no `.git`. The product passes the commit the delivery
 * recorded; the vendored reader must use it instead of asking Git — the 1.0.0
 * delivery crashed here before it packaged anything. These cases exercise the
 * reader directly (the entry itself needs the Electron toolchain), so removing
 * the fallback turns them red.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  DESKTOP_BUILD_COMMIT_ENV,
  DESKTOP_BUILD_DIRTY_ENV,
  readDesktopBuildCommit,
} from '../../../vendor/dsh-harness/apps/desktop/scripts/desktop-build-commit.mjs';

/** The commit a delivery record carries. */
const COMMIT = '24aa3979e3d1e80dba503ef508ddb7aad1cef274';

/** A different commit, for the checkout-precedence case. */
const OTHER = '0123456789abcdef0123456789abcdef01234567';

/**
 * A directory that is not a Git checkout.
 * @returns its path.
 */
function deliveredTree() {
  return mkdtempSync(join(tmpdir(), 'uniterra-packaging-'));
}

/**
 * A checkout with one commit and one untracked file.
 * @returns its path and HEAD's commit.
 */
function checkout() {
  const directory = mkdtempSync(join(tmpdir(), 'uniterra-packaging-git-'));
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
      cwd: directory,
      encoding: 'utf8',
    }).trim();
  git('init', '--quiet');
  writeFileSync(join(directory, 'file.txt'), 'one\n');
  git('add', 'file.txt');
  git('commit', '--quiet', '-m', 'one');
  writeFileSync(join(directory, 'untracked.txt'), 'later\n');
  return { directory, commit: git('rev-parse', 'HEAD') };
}

test('a delivered tree is stamped with the commit it recorded', () => {
  const directory = deliveredTree();
  try {
    const read = readDesktopBuildCommit(directory, { [DESKTOP_BUILD_COMMIT_ENV]: COMMIT });
    assert.deepEqual(read, { commit: COMMIT, dirty: false });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('the recorded dirty flag is read too', () => {
  const directory = deliveredTree();
  try {
    const read = readDesktopBuildCommit(directory, {
      [DESKTOP_BUILD_COMMIT_ENV]: COMMIT,
      [DESKTOP_BUILD_DIRTY_ENV]: '1',
    });
    assert.deepEqual(read, { commit: COMMIT, dirty: true });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a tree that names no recorded commit is refused by the Git error', () => {
  const directory = deliveredTree();
  try {
    assert.throws(
      () => readDesktopBuildCommit(directory, {}),
      /not a git repository|git rev-parse/iu,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a malformed recorded commit is refused by name', () => {
  const directory = deliveredTree();
  try {
    assert.throws(
      () => readDesktopBuildCommit(directory, { [DESKTOP_BUILD_COMMIT_ENV]: 'not-a-commit' }),
      /DSH_DESKTOP_BUILD_COMMIT must be a commit hash/u,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a checkout keeps its own commit and uncommitted state', () => {
  const { directory, commit } = checkout();
  try {
    const read = readDesktopBuildCommit(directory, { [DESKTOP_BUILD_COMMIT_ENV]: OTHER });
    assert.deepEqual(read, { commit, dirty: true });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a checkout is not evidence of a delivered tree', () => {
  const { directory } = checkout();
  try {
    const read = readDesktopBuildCommit(directory);
    assert.equal(read.dirty, true);
    assert.notEqual(read.commit, OTHER);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
