/**
 * The launcher a tree resolves is the delivery's own, not the machine's
 * installation. An independent `dsh` on PATH resolves a profile's bundles from
 * its own installation first, so a copy of one of this product's bundles beside
 * that installation is loaded in place of the one the tree ships; the vendored
 * CLI this delivery built has no such neighbour. The machine's `dsh` is only
 * the fallback for a tree that carries no build yet, and `UNITERRA_DSH` stays
 * the caller's explicit choice.
 */

import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { launcherOf } from './paths.mjs';

/**
 * Run one resolution with the environment it reads restored afterwards.
 * @param {{PATH?: string, UNITERRA_DSH?: string}} environment - the values to set.
 * @param {() => void} run - the assertions.
 */
function withEnvironment(environment, run) {
  const saved = { PATH: process.env.PATH, UNITERRA_DSH: process.env.UNITERRA_DSH };
  try {
    for (const [name, value] of Object.entries(environment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    run();
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

/**
 * A tree with a built vendored CLI and a directory holding a fake `dsh`.
 * @returns {{root: string, bin: string, vendored: string}} the paths.
 */
function makeTree() {
  const root = mkdtempSync(join(tmpdir(), 'uniterra-launcher-'));
  const bin = mkdtempSync(join(tmpdir(), 'uniterra-path-'));
  const vendored = join(root, 'vendor', 'dsh-harness', 'apps', 'cli', 'lib', 'bin.js');
  mkdirSync(join(root, 'vendor', 'dsh-harness', 'apps', 'cli', 'lib'), { recursive: true });
  writeFileSync(vendored, '');
  writeFileSync(join(bin, 'dsh'), '#!/bin/sh\n');
  chmodSync(join(bin, 'dsh'), 0o755);
  return { root, bin, vendored };
}

test('the delivery launcher wins over a dsh on PATH', () => {
  const { root, bin, vendored } = makeTree();
  const home = mkdtempSync(join(tmpdir(), 'uniterra-home-'));
  try {
    withEnvironment({ PATH: bin, UNITERRA_DSH: undefined }, () => {
      const launcher = launcherOf(root, home);
      assert.deepEqual(launcher, { command: process.execPath, args: [vendored] });
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});

test('the provisioned environment node runs the delivery launcher once it exists', () => {
  const { root, bin, vendored } = makeTree();
  const home = mkdtempSync(join(tmpdir(), 'uniterra-home-'));
  const node = join(home, 'runtime', 'bin', 'node');
  try {
    mkdirSync(join(home, 'runtime', 'bin'), { recursive: true });
    writeFileSync(node, '');
    withEnvironment({ PATH: bin, UNITERRA_DSH: undefined }, () => {
      assert.deepEqual(launcherOf(root, home), { command: node, args: [vendored] });
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});

test('a tree with no build falls back to the dsh on PATH', () => {
  const root = mkdtempSync(join(tmpdir(), 'uniterra-tree-'));
  const bin = mkdtempSync(join(tmpdir(), 'uniterra-path-'));
  const home = mkdtempSync(join(tmpdir(), 'uniterra-home-'));
  try {
    writeFileSync(join(bin, 'dsh'), '#!/bin/sh\n');
    chmodSync(join(bin, 'dsh'), 0o755);
    withEnvironment({ PATH: bin, UNITERRA_DSH: undefined }, () => {
      assert.deepEqual(launcherOf(root, home), { command: join(bin, 'dsh'), args: [] });
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});

test('an explicit launcher wins over both', () => {
  const { root, bin } = makeTree();
  const home = mkdtempSync(join(tmpdir(), 'uniterra-home-'));
  try {
    withEnvironment({ PATH: bin, UNITERRA_DSH: '/x/bench-shim' }, () => {
      assert.deepEqual(launcherOf(root, home), { command: '/x/bench-shim', args: [] });
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
});
