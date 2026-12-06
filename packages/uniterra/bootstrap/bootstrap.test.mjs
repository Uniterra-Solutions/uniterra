/**
 * The remote entry's readings that can be proved without a machine: the
 * argument surface, the Node floor, the archive address, and the shape a tree
 * must have before it is built.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildEnvironment } from './build.js';
import { parseArguments, supports, USAGE } from './cli.js';
import { archiveUrlOf, onlyEntryOf, verifies } from './source.js';

test('no arguments install', () => {
  assert.equal(parseArguments([]).kind, 'install');
});

test('the installer options parse, and a bare install is the default command', () => {
  const decision = parseArguments([
    'install',
    '--from',
    '/tmp/tree',
    '--force',
    '--no-build',
    '--bin-dir',
    '/tmp/bin',
  ]);
  assert.equal(decision.kind, 'install');
  assert.equal(decision.options.from, '/tmp/tree');
  assert.equal(decision.options.force, true);
  assert.equal(decision.options.build, false);
  assert.equal(decision.options.binDir, '/tmp/bin');
});

test('every other first word is forwarded untouched, flags and all', () => {
  const forwarded = ['start', '--port', '1234'];
  const decision = parseArguments(forwarded);
  assert.equal(decision.kind, 'run');
  assert.deepEqual(decision.forwarded, forwarded);
  assert.equal(parseArguments(['desktop']).kind, 'run');
});

test('a malformed installer option is a usage error, not a forwarded command', () => {
  const missing = parseArguments(['install', '--from']);
  assert.equal(missing.kind, 'error');
  assert.match(missing.message, /--from needs a value/u);
  const unknown = parseArguments(['install', '--nonsense']);
  assert.equal(unknown.kind, 'error');
  assert.match(unknown.message, /unknown option --nonsense/u);
});

test('help and version answer before any install', () => {
  assert.equal(parseArguments(['--help']).kind, 'help');
  assert.equal(parseArguments(['version']).kind, 'version');
  assert.match(USAGE, /npx|install this version/u);
});

test('the Node floor is inclusive and compares major, minor and patch', () => {
  assert.equal(supports('24.9.0', '24.9.0'), true);
  assert.equal(supports('24.8.9', '24.9.0'), false);
  assert.equal(supports('25.0.0', '24.9.0'), true);
  assert.equal(supports('26.1.0', '24.9.0'), true);
});

test('the archive of a version is that tag archive', () => {
  assert.equal(
    archiveUrlOf('0.23.0'),
    'https://github.com/Uniterra-Solutions/uniterra/archive/refs/tags/v0.23.0.tar.gz',
  );
});

test('a tree is this version only when its manifest agrees and its entries exist', () => {
  const root = mkdtempSync(join(tmpdir(), 'uniterra-verify-'));
  try {
    mkdirSync(join(root, 'bin'));
    mkdirSync(join(root, 'manifests'));
    mkdirSync(join(root, 'scripts'));
    mkdirSync(join(root, 'packages', 'uniterra'), { recursive: true });
    writeFileSync(join(root, 'bin', 'uniterra'), '');
    writeFileSync(join(root, 'manifests', 'bundled.json'), '{}\n');
    writeFileSync(join(root, 'scripts', 'build-vendored-dsh.mjs'), '');
    writeFileSync(join(root, 'packages', 'uniterra', 'package.json'), '{"version":"0.23.0"}\n');
    assert.deepEqual(verifies(root, '0.23.0'), { ok: true });
    const wrong = verifies(root, '0.24.0');
    assert.equal(wrong.ok, false);
    assert.match(wrong.reason, /declares 0\.23\.0, not 0\.24\.0/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the build names the released commit, and stays quiet when the checkout has Git', () => {
  const commit = 'a'.repeat(40);
  const named = buildEnvironment({ pnpmBin: '/tmp/pnpm-bin', commit });
  assert.equal(named.DSH_CLIENT_COMMIT_HASH, commit);
  assert.match(named.PATH, /^\/tmp\/pnpm-bin[:;]/u);
  const local = buildEnvironment({ pnpmBin: '/tmp/pnpm-bin' });
  assert.equal('DSH_CLIENT_COMMIT_HASH' in local, false);
});

test('an archive with more than one top-level entry is refused rather than guessed', () => {
  const root = mkdtempSync(join(tmpdir(), 'uniterra-entry-'));
  try {
    mkdirSync(join(root, 'one'));
    assert.equal(onlyEntryOf(root), join(root, 'one'));
    mkdirSync(join(root, 'two'));
    assert.throws(() => onlyEntryOf(root), /2 top-level entries/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
