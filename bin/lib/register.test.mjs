/**
 * Registration ownership: a command this product wrote for an earlier delivery
 * is the one an upgrade replaces, and nothing else is.
 */

import assert from 'node:assert/strict';
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { register, registrationConflict } from './register.mjs';

/**
 * A directory shaped like a delivery of this product: the launcher and the
 * published package's manifest the registration reads.
 * @param {string} root - the tree.
 */
function delivery(root) {
  mkdirSync(join(root, 'bin'), { recursive: true });
  mkdirSync(join(root, 'packages', 'uniterra'), { recursive: true });
  writeFileSync(join(root, 'bin', 'uniterra'), '#!/usr/bin/env node\n');
  writeFileSync(
    join(root, 'packages', 'uniterra', 'package.json'),
    `${JSON.stringify({ name: '@uniterra-solutions/uniterra', version: '9.9.9' })}\n`,
  );
}

test('an install takes over the registration an earlier delivery wrote', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'uniterra-register-'));
  try {
    const earlier = join(scratch, 'earlier');
    const tree = join(scratch, 'tree');
    delivery(earlier);
    delivery(tree);
    const binDir = join(scratch, 'bin');
    const dataDir = join(scratch, 'data');
    mkdirSync(binDir, { recursive: true });
    symlinkSync(join(earlier, 'bin', 'uniterra'), join(binDir, 'uniterra'));

    assert.equal(registrationConflict(tree, { binDir }), undefined);
    register({ root: tree, home: join(scratch, 'home'), binDir, dataDir });

    assert.equal(readlinkSync(join(binDir, 'uniterra')), join(tree, 'bin', 'uniterra'));
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('a foreign command is refused before the home is touched', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'uniterra-register-'));
  try {
    const tree = join(scratch, 'tree');
    delivery(tree);
    const binDir = join(scratch, 'bin');
    const dataDir = join(scratch, 'data');
    mkdirSync(binDir, { recursive: true });
    writeFileSync(join(binDir, 'uniterra'), '#!/bin/sh\n');

    assert.match(registrationConflict(tree, { binDir }), /refusing to replace it/u);
    assert.throws(
      () => register({ root: tree, home: join(scratch, 'home'), binDir, dataDir }),
      /refusing to replace it/u,
    );
    assert.equal(readFileSync(join(binDir, 'uniterra'), 'utf8'), '#!/bin/sh\n');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('a link to something that is not this product is foreign', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'uniterra-register-'));
  try {
    const tree = join(scratch, 'tree');
    delivery(tree);
    const other = join(scratch, 'other');
    mkdirSync(join(other, 'bin'), { recursive: true });
    writeFileSync(join(other, 'bin', 'uniterra'), '#!/bin/sh\n');
    const binDir = join(scratch, 'bin');
    mkdirSync(binDir, { recursive: true });
    symlinkSync(join(other, 'bin', 'uniterra'), join(binDir, 'uniterra'));

    assert.match(registrationConflict(tree, { binDir }), /refusing to replace it/u);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test('a registration that already names this tree is left alone', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'uniterra-register-'));
  try {
    const tree = join(scratch, 'tree');
    delivery(tree);
    const binDir = join(scratch, 'bin');
    const dataDir = join(scratch, 'data');
    mkdirSync(binDir, { recursive: true });
    symlinkSync(join(tree, 'bin', 'uniterra'), join(binDir, 'uniterra'));
    const before = lstatSync(join(binDir, 'uniterra')).ino;

    const result = register({ root: tree, home: join(scratch, 'home'), binDir, dataDir });

    assert.equal(result.created.includes(join(binDir, 'uniterra')), false);
    assert.equal(lstatSync(join(binDir, 'uniterra')).ino, before);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
