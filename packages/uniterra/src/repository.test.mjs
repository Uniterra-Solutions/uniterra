/**
 * The checkout a desktop build reads: which directory it is, and which commit a
 * tree that carries no Git can name.
 *
 * The second question is why this file exists at all: `npx` delivers a source
 * archive, the packaging entry records the commit it packaged, and an archive
 * has no `.git` to ask. A tree that cannot name one would be packaged with no
 * provenance — or, as 1.0.0 did, not packaged at all.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { recordedCommitOf } from './repository.js';

/** The release commit the delivery record names. */
const COMMIT = '24aa3979e3d1e80dba503ef508ddb7aad1cef274';

/**
 * A directory that looks like a tree the remote entry delivered.
 * @param record - what `.uniterra-source.json` holds.
 * @returns the directory.
 */
function treeWithRecord(record) {
  const directory = mkdtempSync(join(tmpdir(), 'uniterra-source-'));
  writeFileSync(
    join(directory, '.uniterra-source.json'),
    `${JSON.stringify({ version: '1.0.0', installedAt: '2026-12-05T00:00:00.000Z', ...record }, null, 2)}\n`,
  );
  return directory;
}

test('a delivered tree names the commit it was installed from', () => {
  const directory = treeWithRecord({ commit: COMMIT });
  try {
    assert.equal(recordedCommitOf(directory), COMMIT);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a checkout ignores a record beside it: its own Git is the authority', () => {
  const directory = treeWithRecord({ commit: COMMIT });
  try {
    mkdirSync(join(directory, '.git'));
    assert.equal(recordedCommitOf(directory), undefined);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('a record that names no usable commit names none', () => {
  for (const record of [
    {},
    { commit: '' },
    { commit: '24aa3979' },
    { commit: 24 },
    { commit: undefined },
  ]) {
    const directory = treeWithRecord(record);
    try {
      assert.equal(recordedCommitOf(directory), undefined);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }
});

test('a tree with no completion record names none', () => {
  const directory = mkdtempSync(join(tmpdir(), 'uniterra-source-'));
  try {
    assert.equal(recordedCommitOf(directory), undefined);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
