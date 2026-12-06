/**
 * Every module this repository's CLI loads must actually resolve.
 *
 * This file exists because of a specific outage: `measure` moved out of
 * `footprint.mjs` into `walk.mjs`, and `bin/uniterra` kept importing it from
 * where it used to live. The entry then could not be loaded at all — the product
 * did not start — and 346 unit tests stayed green, because every one of them
 * imports `bin/lib/*` directly and not one of them ever loads the entry.
 *
 * So this checks the thing the rest of the suite structurally could not: for
 * every module under `bin/`, every static import names a module that exists and
 * an export that module really has.
 *
 * It does not `import()` the entry, because the entry's top level runs the CLI.
 * A syntax check would not do either: `node --check` parses a file but does not
 * resolve its imports, so it passes on exactly the bug this file is for. Reading
 * the sources and resolving the names is the only form that both sees the links
 * and executes nothing.
 */

import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

/** The repository root, from this file's location. */
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * Every module file the CLI ships, under `bin/`.
 * @returns {string[]} the absolute paths.
 */
function cliFiles() {
  const files = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      if (entry.name.endsWith('.mjs') || entry.name.endsWith('.js') || entry.name === 'uniterra') {
        files.push(path);
      }
    }
  };
  walk(join(repoRoot, 'bin'));
  return files;
}

/**
 * The names a module exports, read from its source.
 *
 * Declarations and `export { … }` lists are both read; a re-export through a
 * namespace is not, and none is used here.
 * @param {string} path - the module.
 * @returns {Set<string>} the exported names.
 */
function exportsOf(path) {
  const source = readFileSync(path, 'utf8');
  const names = new Set();
  for (const match of source.matchAll(/^export\s+(?:async\s+)?function\s+([A-Za-z0-9_$]+)/gmu))
    names.add(match[1]);
  for (const match of source.matchAll(/^export\s+(?:const|let|var|class)\s+([A-Za-z0-9_$]+)/gmu))
    names.add(match[1]);
  for (const match of source.matchAll(/^export\s*\{([^}]+)\}/gmu)) {
    for (const part of match[1].split(',')) {
      const name = part
        .trim()
        .split(/\s+as\s+/u)
        .pop()
        ?.trim();
      if (name !== undefined && name !== '') names.add(name);
    }
  }
  return names;
}

/**
 * The static imports of a module: `{ names, from }` for each named import.
 * @param {string} path - the module.
 * @returns {{names: string[], from: string}[]} the imports.
 */
function namedImportsOf(path) {
  const source = readFileSync(path, 'utf8');
  const imports = [];
  for (const match of source.matchAll(/^\s*import\s*\{([^}]+)\}\s*from\s*['"](\.[^'"]+)['"]/gmu)) {
    const names = match[1]
      .split(',')
      .map((part) =>
        part
          .trim()
          .split(/\s+as\s+/u)[0]
          ?.trim(),
      )
      .filter((name) => name !== undefined && name !== '' && name !== 'type');
    imports.push({ names, from: match[2] });
  }
  return imports;
}

describe('every module the CLI loads resolves', () => {
  it('finds the entry and the library it loads', () => {
    // A walk that found nothing would pass every assertion below vacuously.
    const files = cliFiles();
    assert.ok(files.length > 20, `only ${String(files.length)} modules found under bin/`);
    assert.equal(
      files.some((path) => path.endsWith('/bin/uniterra')),
      true,
    );
  });

  it('every static import names a module that exists', () => {
    const problems = [];
    for (const file of cliFiles()) {
      for (const { from } of namedImportsOf(file)) {
        const target = resolve(dirname(file), from);
        if (!existsSync(target)) problems.push(`${file}: cannot find ${from}`);
      }
    }
    assert.deepEqual(problems, []);
  });

  it('every named import is an export the target module really has', () => {
    const problems = [];
    for (const file of cliFiles()) {
      for (const { names, from } of namedImportsOf(file)) {
        const target = resolve(dirname(file), from);
        if (!existsSync(target)) continue;
        const have = exportsOf(target);
        for (const name of names) {
          if (!have.has(name))
            problems.push(`${file}: ${name} is imported from ${from}, which does not export it`);
        }
      }
    }
    assert.deepEqual(problems, [], problems.join('\n'));
  });

  it('the entry itself loads as a module without running the CLI', async () => {
    // The static walk above is the primary instrument; this is the second one,
    // and it is the one that would have shouted on the day: a real module
    // instantiation. The entry's top level dispatches a command, so this gives
    // it `help`, which writes to stdout, sets an exit code and returns without
    // touching a home, a gateway or a launcher.
    const { spawnSync } = await import('node:child_process');
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const scratch = mkdtempSync(join(tmpdir(), 'uniterra-entry-'));
    try {
      const outcome = spawnSync(process.execPath, [join(repoRoot, 'bin', 'uniterra'), 'help'], {
        encoding: 'utf8',
        // An isolated home, so even a mistake here cannot reach the real one.
        env: { ...process.env, HOME: scratch, DSH_HOME: join(scratch, '.uniterra') },
        timeout: 30_000,
      });
      assert.equal(outcome.error, undefined, String(outcome.error));
      assert.doesNotMatch(
        outcome.stderr,
        /SyntaxError|does not provide an export/u,
        outcome.stderr,
      );
      assert.equal(outcome.status, 0, outcome.stderr);
      assert.match(outcome.stdout, /uniterra — run the product/u);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  });
});
