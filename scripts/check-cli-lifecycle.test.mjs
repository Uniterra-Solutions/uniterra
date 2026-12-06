/**
 * The lifecycle gate must fail when the command list and the dispatch disagree,
 * in either direction.
 *
 * A gate that only checks one direction is a gate that reports green while a
 * command the help offers does not exist. That is exactly what this gate did:
 * it read a copy of the command list kept inside itself, so a command added to
 * `bin/lib/help.mjs` was never seen and the run printed `ok` — with the wrong
 * count — while `uniterra <word>` was refused as unknown.
 *
 * These tests make the gate fail on purpose, in a copy of the repository, so the
 * real tree is never written to. Each one puts back the mutation it did and the
 * teardown asserts it is gone.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));

/** The files the gate reads. A copy of these is all it needs. */
const COPIED = [
  'bin',
  'scripts/check-cli-lifecycle.mjs',
  'manifests',
  'profiles',
  'packages/uniterra-gateway/src',
  'packages/uniterra/src/remote-record.js',
  'packages/uniterra/src/remote-messages.js',
  'packages/uniterra/src/brand.js',
  'vendor/dsh-harness/apps/desktop/src/main.ts',
  'vendor/dsh-harness/apps/desktop/scripts/desktop-brand.mjs',
];

/**
 * A throwaway copy of the tree the gate reads, so a test can break it safely.
 * @returns the root of the copy.
 */
function scratchTree() {
  const root = mkdtempSync(join(tmpdir(), 'uniterra-gate-'));
  for (const relativePath of COPIED) {
    cpSync(join(repoRoot, relativePath), join(root, relativePath), { recursive: true });
  }
  return root;
}

/**
 * Run the gate in a scratch tree.
 * @param root - the scratch tree.
 * @returns the exit status and both streams.
 */
function runGate(root) {
  const result = spawnSync(process.execPath, [join(root, 'scripts', 'check-cli-lifecycle.mjs')], {
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/**
 * Replace text in a file of the scratch tree.
 * @param root - the scratch tree.
 * @param relativePath - the file.
 * @param from - what to replace.
 * @param to - what to put there.
 */
function edit(root, relativePath, from, to) {
  const path = join(root, relativePath);
  const source = readFileSync(path, 'utf8');
  assert.ok(source.includes(from), `${relativePath} does not contain ${from}`);
  writeFileSync(path, source.replace(from, to));
}

test('the gate passes on an unmodified copy of the tree', () => {
  // The precondition for everything below: a failure has to mean the mutation,
  // not the copy. If this fails, the other tests prove nothing.
  const root = scratchTree();
  try {
    const result = runGate(root);
    assert.equal(result.status, 0, `the gate refused an unmodified tree:\n${result.stderr}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a command the help offers but the entry does not dispatch is refused', () => {
  // The mutation that exposed the gate's own copy of the list: `help` says the
  // word exists, and `uniterra <word>` would be refused as an unknown command.
  const root = scratchTree();
  try {
    edit(
      root,
      'bin/lib/help.mjs',
      // The last entry of the list, whatever the formatter made of the rest.
      "  'version',\n];",
      "  'version',\n  'phantom',\n];",
    );
    const result = runGate(root);
    assert.equal(result.status, 1, 'the gate accepted a command that is listed but not dispatched');
    assert.match(result.stderr, /command-dispatch/u);
    assert.match(result.stderr, /phantom/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a command the entry dispatches but the help does not offer is refused', () => {
  // The other direction: a command that works and is invisible to everyone who
  // reads the help. A gate checking only one direction misses this one.
  const root = scratchTree();
  try {
    edit(
      root,
      'bin/uniterra',
      "    case 'remote': return commandRemote(rest, { home });",
      "    case 'remote': return commandRemote(rest, { home });\n    case 'phantom': return 0;",
    );
    const result = runGate(root);
    assert.equal(result.status, 1, 'the gate accepted a command that is dispatched but not listed');
    assert.match(result.stderr, /command-undocumented/u);
    assert.match(result.stderr, /phantom/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the gate refuses a tree whose help module cannot be read', () => {
  // The list is imported, not copied. A module that cannot be imported must be
  // a refusal, never an empty list that quietly satisfies both directions.
  const root = scratchTree();
  try {
    writeFileSync(join(root, 'bin/lib/help.mjs'), 'export const COMMANDS = [\n');
    const result = runGate(root);
    assert.equal(result.status, 1, 'the gate passed a tree whose help module is broken');
    assert.match(result.stderr, /command-list/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a mutable field of the record that no subcommand changes is refused', () => {
  // #74's own acceptance criterion, made re-runnable. It used to be a manual
  // injection done once: a new field could be added to the record, changed by the
  // desktop, and never by the CLI, and nothing would say so. Both halves of the
  // rule are checked — a field with no owner at all, and a field that names a
  // subcommand the command module does not implement.
  const root = scratchTree();
  try {
    edit(
      root,
      'packages/uniterra/src/remote-record.js',
      "  { field: 'host', changedBy: ['add', 'edit'] },",
      "  { field: 'host', changedBy: ['add', 'edit'] },\n  { field: 'nickname', changedBy: [] },",
    );
    const result = runGate(root);
    assert.equal(result.status, 1, 'the gate accepted a field no subcommand can change');
    assert.match(result.stderr, /remote-fields/u);
    assert.match(result.stderr, /nickname/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a field said to be changed by a subcommand that does not exist is refused', () => {
  const root = scratchTree();
  try {
    edit(
      root,
      'packages/uniterra/src/remote-record.js',
      "  { field: 'host', changedBy: ['add', 'edit'] },",
      "  { field: 'host', changedBy: ['add', 'nickname'] },",
    );
    const result = runGate(root);
    assert.equal(
      result.status,
      1,
      'the gate accepted a field owned by a subcommand that is not implemented',
    );
    assert.match(result.stderr, /remote-fields/u);
    assert.match(result.stderr, /nickname/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a remote feature that stops reading the record, or the shared sentences, is refused by name', () => {
  // The feature is a directory, and the gate reads every module of it as one
  // body of source. Two rules over that body — the record is read from its one
  // owner, and the sentences come from the shared table — used to be reported
  // through an object instead of a path, so the first tree that broke either
  // one crashed the gate (`relative()` was handed `{ file, line }`) rather than
  // failing it. A gate that crashes instead of refusing is a gate whose red is
  // indistinguishable from its own bug.
  const root = scratchTree();
  try {
    const modules = readdirSync(join(root, 'bin/lib/remote')).filter((name) =>
      name.endsWith('.mjs'),
    );
    assert.ok(modules.length > 1, 'the remote feature should be more than one module');
    for (const name of modules) {
      const path = join(root, 'bin/lib/remote', name);
      const source = readFileSync(path, 'utf8');
      const stripped = source.replace(
        /(\bfrom\s+')\.\.\/\.\.\/\.\.\/packages\/uniterra\/src\/(?:remote-record|remote-messages)\.js'/gu,
        "$1./removed.js'",
      );
      if (stripped !== source) writeFileSync(path, stripped);
    }
    const result = runGate(root);
    assert.equal(
      result.status,
      1,
      'the gate did not refuse a remote feature that reads neither owner',
    );
    assert.doesNotMatch(
      result.stderr,
      /TypeError|ERR_INVALID_ARG_TYPE/u,
      `the gate crashed instead of reporting:\n${result.stderr}`,
    );
    assert.match(result.stderr, /remote-owner/u);
    assert.match(result.stderr, /remote-sentences/u);
    assert.match(
      result.stderr,
      /bin\/lib\/remote\/[a-z-]+\.mjs:\d+/u,
      'the refusal does not name the module it read',
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the gate reports the count it actually read, not a number it carries', () => {
  // The old gate printed its own array's length, which is why it said 17 while
  // the tree had 18. The count in the pass line must come from the module.
  const root = scratchTree();
  try {
    const result = runGate(root);
    assert.equal(result.status, 0);
    const help = readFileSync(join(root, 'bin/lib/help.mjs'), 'utf8');
    const match = /export const COMMANDS = \[([\s\S]*?)\]/u.exec(help);
    const declared = [...match[1].matchAll(/'[a-z][a-z-]*'/gu)].length;
    assert.match(
      result.stdout,
      new RegExp(`\\b${String(declared)} commands\\b`, 'u'),
      `the gate did not report the ${String(declared)} commands the help declares:\n${result.stdout}`,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
