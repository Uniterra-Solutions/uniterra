#!/usr/bin/env node
/**
 * Check that the product's environment has exactly one owner.
 *
 * `REQ-A-C-1`: no module outside the environment bundle assembles a child
 * process's environment from the ambient one. The environment bundle
 * (`packages/uniterra-runtime/src/`) is the only code allowed to read
 * `process.env` or `process.execPath`; every other bundle must ask it for a
 * child's environment. The rule is about code that runs, so this check masks
 * comments and string literals with its own `maskSource` below: a comment or a
 * message that mentions `process.env` is
 * prose, not a read. A hit outside the environment bundle is reported with its
 * file, line and expression.
 *
 * `AMENDMENTS.md` A1 pins the other end of the same seam, on code lines with
 * comments masked (a JSDoc comment naming the service is prose):
 *
 *   - the environment bundle must provide `ctx.provide('uniterraRuntime'` and
 *     `packages/uniterra/src/index.js` must consume
 *     `ctx.get('uniterraRuntime')` — a tree where the seam exists on one side
 *     only is refused, so nobody can satisfy the first rule by deleting the
 *     consumer;
 *   - `scripts/install-uniterra.mjs` names the home layout's pieces once each
 *     (the `runtime` directory name, the record file name and the entry
 *     directory name), and builds the record path and the entry path from them
 *     once each. The `'bin'` inside `join(node.root, 'bin', 'node')` is the
 *     recorded node distribution's own bin, not the home layout, so it is not
 *     a second copy (`AMENDMENTS.md` A2).
 *
 * `AMENDMENTS.md` A2 adds the entry to the same ownership: the install step
 * must judge `<home>/runtime/bin/node` beside the record, so the entry
 * directory name is a layout literal too.
 *
 * The CLI's copy is the one `bin/lib/paths.mjs` builds: `<home>/runtime/bin/node`
 * is constructed once, guarded by an existence check, and the PATH entry every
 * child receives derives from that same resolution. A second construction, or a
 * PATH entry assembled anywhere else, is a second copy and is refused.
 *
 * The check is read-only: it resolves the repository from its own URL, prints
 * what it read, exits 0 on a clean tree and 1 on a violation, in the voice of
 * the three gates already in `scripts/`.
 *
 *   node scripts/check-runtime-environment.mjs    # exit 0 only when the
 *                                                 # environment is owned once
 *
 * See `docs/history/eras/10-the-environment-is-ours.md` (the plan is archived there; D035, D036).
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const label = '[runtime-environment]';
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const packagesRoot = resolve(repoRoot, 'packages');
const runtimeSourceDir = resolve(packagesRoot, 'uniterra-runtime', 'src');
const consumerPath = resolve(packagesRoot, 'uniterra', 'src', 'index.js');
const cliPath = resolve(repoRoot, 'bin', 'lib', 'paths.mjs');
const installerPath = resolve(repoRoot, 'scripts', 'install-uniterra.mjs');

// The service seam: the bundle provides it synchronously, the desktop verb
// consumes it through the launcher's context. The needle carries the call's
// own string argument, so it is matched with comments blanked (a message string
// cannot contain a call, and masking the argument would hide the code call too).
const providerCall = "ctx.provide('uniterraRuntime'";
const consumerCall = "ctx.get('uniterraRuntime')";

// The one layout each side is allowed to repeat; the bundle's `pin.js` owns
// every other path under the home. The CLI resolves the environment's Node
// once and derives the PATH entry from it; the install step repeats the record
// it refuses on and the entry it checks.
const runtimeDirLiteral = 'runtime';
const recordFileLiteral = 'record.json';
const binDirLiteral = 'bin';

// A read of the ambient process: the environment bundle is the only owner.
const ambientReadPattern = /\bprocess\s*\.\s*(env|execPath)\b/g;

const violations = [];

function fail(message) {
  console.error(label + ' ' + message);
  process.exit(1);
}

function violation(file, line, kind, message) {
  violations.push({ file, line, kind, message });
}

function relPath(path) {
  return relative(repoRoot, path).split('\\').join('/');
}

function readSource(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    fail('cannot read ' + relPath(path) + ': ' + error.message);
    return '';
  }
}

function lineStartsOf(source) {
  const starts = [0];
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '\n') starts.push(index + 1);
  }
  return starts;
}

function lineAt(starts, offset) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (starts[middle] <= offset) low = middle;
    else high = middle - 1;
  }
  return low + 1;
}

/**
 * Whether a `/` at this offset opens a regular expression literal rather than a
 * division. The same heuristic the bench gate uses for the same reason.
 */
function isRegexStart(source, index) {
  let back = index - 1;
  while (back >= 0 && /\s/.test(source[back])) back -= 1;
  if (back < 0) return true;
  if ('=(,:;[!&|?{}()+-*%^~<>'.includes(source[back])) return true;
  return /\breturn$/.test(source.slice(Math.max(0, back - 5), back + 1));
}

/**
 * The offset just past the string literal whose opening quote is at `start`.
 * The text is left as it is: the comment masker keeps strings and masks only
 * comments.
 */
function skipString(source, start) {
  const quote = source[start];
  let end = start + 1;
  while (end < source.length && source[end] !== '\n') {
    if (source[end] === '\\') {
      end += 2;
      continue;
    }
    if (source[end] === quote) {
      end += 1;
      break;
    }
    end += 1;
  }
  return end;
}

/**
 * The offset just past the regular-expression literal whose opening `/` is at
 * `start`.
 */
function skipRegex(source, start) {
  let end = start + 1;
  let inClass = false;
  while (end < source.length && source[end] !== '\n') {
    if (source[end] === '\\') {
      end += 2;
      continue;
    }
    if (source[end] === '[') inClass = true;
    else if (source[end] === ']') inClass = false;
    else if (source[end] === '/' && !inClass) {
      end += 1;
      break;
    }
    end += 1;
  }
  return end;
}

/** The offset just past the template literal whose opening backtick is at `start`. */
function skipTemplate(source, start) {
  let end = start + 1;
  while (end < source.length) {
    if (source[end] === '\\') {
      end += 2;
      continue;
    }
    if (source[end] === '`') {
      end += 1;
      break;
    }
    end += 1;
  }
  return end;
}

/**
 * Blank every comment, keeping every newline and the length of the text, so a
 * detector can match code without matching the prose that talks about it. String
 * literals stay: the seam's needle and the layout literals are code arguments,
 * and it is the comments that must not satisfy a rule.
 * @param source - the file's text.
 * @returns {string} the text with comment characters replaced by spaces.
 */
function maskComments(source) {
  const masked = source.split('');
  const blank = (from, to) => {
    for (let index = from; index < to && index < source.length; index += 1) {
      if (source[index] !== '\n' && source[index] !== '\r') masked[index] = ' ';
    }
  };
  let index = 0;
  while (index < source.length) {
    const character = source[index];
    const next = source[index + 1];
    if (character === '/' && next === '/') {
      let end = index;
      while (end < source.length && source[end] !== '\n') end += 1;
      blank(index, end);
      index = end;
      continue;
    }
    if (character === '/' && next === '*') {
      const close = source.indexOf('*/', index + 2);
      const end = close === -1 ? source.length : close + 2;
      blank(index, end);
      index = end;
      continue;
    }
    if (character === "'" || character === '"') {
      index = skipString(source, index);
      continue;
    }
    if (character === '`') {
      // A template literal is a string; its `${…}` expressions are still code,
      // but no rule here is served by reading inside a template, so the whole
      // literal is a string for this masker.
      index = skipTemplate(source, index);
      continue;
    }
    if (character === '/' && isRegexStart(source, index)) {
      index = skipRegex(source, index);
      continue;
    }
    index += 1;
  }
  return masked.join('');
}

/**
 * Blank every comment, string and regular-expression body, keeping every
 * newline and the length of the text, so a detector matches code without
 * matching prose or a message that talks about the code. Template literals are
 * blanked too, except their `${…}` expressions, which are code.
 *
 * The technique is the one the retired bench-monopoly gate used at its
 * `maskSource`; this check carries its own copy because a gate imports no
 * other gate.
 * @param source - the file's text.
 * @returns {string} the text with non-code characters replaced by spaces.
 */
function maskSource(source) {
  const masked = source.split('');
  const blank = (from, to) => {
    for (let index = from; index < to && index < source.length; index += 1) {
      if (source[index] !== '\n' && source[index] !== '\r') masked[index] = ' ';
    }
  };
  const modes = [{ kind: 'code', braces: 0 }];
  let index = 0;
  while (index < source.length) {
    const mode = modes[modes.length - 1];
    const character = source[index];
    const next = source[index + 1];
    if (mode.kind === 'template') {
      if (character === '\\') {
        blank(index, index + 2);
        index += 2;
        continue;
      }
      if (character === '`') {
        blank(index, index + 1);
        modes.pop();
        index += 1;
        continue;
      }
      if (character === '$' && next === '{') {
        blank(index, index + 2);
        modes.push({ kind: 'expression', braces: 0 });
        index += 2;
        continue;
      }
      blank(index, index + 1);
      index += 1;
      continue;
    }
    if (mode.kind === 'expression') {
      if (character === '{') {
        mode.braces += 1;
        index += 1;
        continue;
      }
      if (character === '}') {
        if (mode.braces === 0) {
          blank(index, index + 1);
          modes.pop();
          index += 1;
          continue;
        }
        mode.braces -= 1;
        index += 1;
        continue;
      }
    }
    if (character === '/' && next === '/') {
      let end = index;
      while (end < source.length && source[end] !== '\n') end += 1;
      blank(index, end);
      index = end;
      continue;
    }
    if (character === '/' && next === '*') {
      const close = source.indexOf('*/', index + 2);
      const end = close === -1 ? source.length : close + 2;
      blank(index, end);
      index = end;
      continue;
    }
    if (character === "'" || character === '"') {
      let end = index + 1;
      while (end < source.length && source[end] !== '\n') {
        if (source[end] === '\\') {
          end += 2;
          continue;
        }
        if (source[end] === character) {
          end += 1;
          break;
        }
        end += 1;
      }
      blank(index, end);
      index = end;
      continue;
    }
    if (character === '`') {
      blank(index, index + 1);
      modes.push({ kind: 'template' });
      index += 1;
      continue;
    }
    if (character === '/' && isRegexStart(source, index)) {
      let end = index + 1;
      let inClass = false;
      while (end < source.length && source[end] !== '\n') {
        if (source[end] === '\\') {
          end += 2;
          continue;
        }
        if (source[end] === '[') inClass = true;
        else if (source[end] === ']') inClass = false;
        else if (source[end] === '/' && !inClass) {
          end += 1;
          break;
        }
        end += 1;
      }
      blank(index, end);
      index = end;
      continue;
    }
    index += 1;
  }
  return masked.join('');
}

/**
 * Blank a shell comment, keeping the line's length and its quotes intact. A
 * `#` opens a comment only at the start of a word, so `$#`, `a#b` and the
 * inside of a quoted string stay code.
 * @param text - one physical line.
 * @returns {string} the line with its comment blanked.
 */
function maskShellComment(text) {
  let quote = null;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quote === "'") {
      if (character === "'") quote = null;
      continue;
    }
    if (quote === '"') {
      if (character === '\\') {
        escaped = true;
        continue;
      }
      if (character === '"') quote = null;
      continue;
    }
    if (character === '\\') {
      escaped = true;
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }
    if (character === '#' && (index === 0 || /\s/.test(text[index - 1]))) {
      return text.slice(0, index) + ' '.repeat(text.length - index);
    }
  }
  return text;
}

/** Every regular file under `dir` whose name ends with `.js`, sorted. */
function walkJs(dir) {
  if (!existsSync(dir)) return [];
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...walkJs(path));
      continue;
    }
    if (entry.isFile() && entry.name.endsWith('.js')) found.push(path);
  }
  return found.sort();
}

/** The `.js` files of every bundle's `src/` and `client/` directory. */
function bundleSources() {
  if (!existsSync(packagesRoot)) return [];
  const files = [];
  for (const entry of readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    files.push(...walkJs(join(packagesRoot, entry.name, 'src')));
    files.push(...walkJs(join(packagesRoot, entry.name, 'client')));
  }
  return files.sort();
}

function isRuntimeSource(path) {
  const rel = relative(runtimeSourceDir, path);
  return rel !== '' && !rel.startsWith('..') && !rel.split('\\').join('/').includes('../');
}

/**
 * The first offset in `masked` that contains `needle`, or undefined. Called on
 * comment-masked text, so a JSDoc comment naming the seam is not the seam.
 */
function firstOffsetContaining(masked, needle) {
  const at = masked.indexOf(needle);
  if (at === -1) return undefined;
  const starts = lineStartsOf(masked);
  return { line: lineAt(starts, at) };
}

/**
 * The first rule: every read of the ambient process, in the masked code of
 * every bundle, belongs to the environment bundle.
 */
function checkAmbientReads() {
  const files = bundleSources();
  const reads = [];
  for (const path of files) {
    const masked = maskSource(readSource(path));
    const starts = lineStartsOf(masked);
    const regex = new RegExp(ambientReadPattern.source, ambientReadPattern.flags);
    let match = regex.exec(masked);
    while (match !== null) {
      reads.push({ path, line: lineAt(starts, match.index), expression: 'process.' + match[1] });
      match = regex.exec(masked);
    }
  }
  for (const read of reads) {
    if (isRuntimeSource(read.path)) continue;
    violation(
      relPath(read.path),
      read.line,
      'ambient-environment',
      'reads `' +
        read.expression +
        '` from the ambient process; only the environment bundle ' +
        '(packages/uniterra-runtime/src/) assembles a child environment, so ask its `uniterraRuntime` service instead',
    );
  }
  return { files, reads };
}

/**
 * The positive half (A1): the runtime bundle provides the service and the
 * desktop bundle consumes it, on code lines with comments masked. One side
 * alone is refused.
 */
function checkServiceSeam() {
  if (!existsSync(consumerPath)) {
    violation(
      relPath(consumerPath),
      0,
      'runtime-consume',
      'the desktop bundle carries no `src/index.js`, so nothing consumes the `uniterraRuntime` service',
    );
    return undefined;
  }
  const providers = [];
  for (const path of walkJs(runtimeSourceDir)) {
    const found = firstOffsetContaining(maskComments(readSource(path)), providerCall);
    if (found !== undefined) providers.push({ path, line: found.line });
  }
  const consumer = firstOffsetContaining(maskComments(readSource(consumerPath)), consumerCall);
  if (providers.length === 0) {
    violation(
      relPath(runtimeSourceDir),
      0,
      'runtime-provide',
      'no code line provides `uniterraRuntime`; the environment bundle must expose the seam to the rest of the profile',
    );
  }
  for (const extra of providers.slice(1)) {
    violation(
      relPath(extra.path),
      extra.line,
      'runtime-provide',
      "is a second `ctx.provide('uniterraRuntime'`; the seam is provided once",
    );
  }
  if (consumer === undefined) {
    violation(
      relPath(consumerPath),
      0,
      'runtime-consume',
      'does not read `uniterraRuntime` on a code line; the bundle that consumes the environment must keep doing so, or the seam exists on one side only',
    );
  }
  return { provider: providers[0], consumer };
}

/**
 * The CLI's copy of the layout. `bin/lib/paths.mjs` builds
 * `<home>/runtime/bin/node` exactly once, guards it with an existence check,
 * and derives the PATH entry from that same resolution. A second construction,
 * or a PATH entry assembled somewhere else, is a second owner.
 */
function checkCliLayout() {
  if (!existsSync(cliPath)) {
    violation(
      relPath(cliPath),
      0,
      'layout-cli',
      "the CLI path module is missing, so it cannot name the environment's Node",
    );
    return { construction: undefined, guarded: false, derived: false };
  }
  const source = maskComments(readSource(cliPath));
  const lines = source.split('\n');
  const constructions = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (/join\(\s*home\s*,\s*'runtime'\s*,\s*'bin'\s*,\s*'node'\s*\)/u.test(lines[index])) {
      constructions.push({ line: index + 1, text: lines[index].trim() });
    }
  }
  if (constructions.length !== 1) {
    violation(
      relPath(cliPath),
      constructions[1]?.line ?? 0,
      'layout-cli',
      'builds `<home>/runtime/bin/node` ' +
        constructions.length +
        ' time' +
        (constructions.length === 1 ? '' : 's') +
        "; the environment's Node is resolved once and every PATH entry derives from it",
    );
  }
  const nodeFunction = /function\s+runtimeNodeOf[\s\S]*?\n\}/u.exec(source);
  const guarded = nodeFunction !== null && /existsSync\(\s*candidate\s*\)/u.test(nodeFunction[0]);
  if (!guarded) {
    violation(
      relPath(cliPath),
      constructions[0]?.line ?? 0,
      'layout-cli',
      'the resolved Node is not guarded by an existence check, so a first start would name a binary it does not have',
    );
  }
  const derived =
    /function\s+runtimeBinOf[\s\S]*?runtimeNodeOf\(\s*home\s*\)/u.test(source) &&
    /function\s+childEnvironment[\s\S]*?runtimeBinOf\(\s*home\s*\)/u.test(source);
  if (!derived) {
    violation(
      relPath(cliPath),
      0,
      'layout-cli',
      'the PATH entry does not derive from the one Node resolution; the CLI assembled a second environment path',
    );
  }
  return { construction: constructions[0], guarded, derived };
}

/**
 * The install step's copy of the layout. The home layout is named once: the
 * `runtime` directory name, the record file name and the entry directory name
 * are each declared once, and the record path and the entry path are each
 * built from them once. The `'bin'` in `join(node.root, 'bin', 'node')` is the
 * recorded node distribution's own bin, not the home layout, so it is not a
 * second copy (A2).
 */
function checkInstallerLayout() {
  if (!existsSync(installerPath)) {
    violation(
      relPath(installerPath),
      0,
      'layout-install',
      "the install step is missing, so it cannot judge the home's record",
    );
    return [];
  }
  const source = maskComments(readSource(installerPath));
  const lines = source.split('\n');
  const declarations = [
    {
      kind: 'runtime',
      pattern: new RegExp('\\bconst\\s+runtimeDirName\\s*=\\s*([\'"])' + runtimeDirLiteral + '\\1'),
    },
    {
      kind: 'record',
      pattern: new RegExp(
        '\\bconst\\s+environmentRecordFilename\\s*=\\s*([\'"])' +
          recordFileLiteral.replace('.', '\\.') +
          '\\1',
      ),
    },
    {
      kind: 'entry',
      pattern: new RegExp(
        '\\bconst\\s+environmentBinDirName\\s*=\\s*([\'"])' + binDirLiteral + '\\1',
      ),
    },
  ];
  const found = new Map(declarations.map((declaration) => [declaration.kind, []]));
  for (let index = 0; index < lines.length; index += 1) {
    for (const declaration of declarations) {
      if (!declaration.pattern.test(lines[index])) continue;
      found.get(declaration.kind).push({ line: index + 1, text: lines[index].trim() });
    }
  }
  for (const declaration of declarations) {
    const sites = found.get(declaration.kind);
    const name =
      declaration.kind === 'runtime'
        ? runtimeDirLiteral
        : declaration.kind === 'record'
          ? recordFileLiteral
          : binDirLiteral;
    if (sites.length === 0) {
      violation(
        relPath(installerPath),
        0,
        'layout-install',
        'declares no `' +
          name +
          '` layout literal; the install step must name the home layout once',
      );
      continue;
    }
    for (const extra of sites.slice(1)) {
      violation(
        relPath(installerPath),
        extra.line,
        'layout-install',
        '`' +
          extra.text +
          '` is a second `' +
          name +
          '` layout literal; the install step names it once',
      );
    }
  }

  const constructions = [
    {
      kind: 'record',
      pattern: /\bjoin\(\s*home\s*,\s*runtimeDirName\s*,\s*environmentRecordFilename\s*\)/,
    },
    {
      kind: 'entry',
      pattern: /\bjoin\(\s*home\s*,\s*runtimeDirName\s*,\s*environmentBinDirName\b/,
    },
  ];
  const built = new Map(constructions.map((construction) => [construction.kind, []]));
  for (let index = 0; index < lines.length; index += 1) {
    for (const construction of constructions) {
      if (!construction.pattern.test(lines[index])) continue;
      built.get(construction.kind).push({ line: index + 1, text: lines[index].trim() });
    }
  }
  for (const construction of constructions) {
    const sites = built.get(construction.kind);
    if (sites.length === 0) {
      violation(
        relPath(installerPath),
        0,
        'layout-install',
        'builds no `join(home, runtimeDirName, …)` ' +
          construction.kind +
          ' path; the install step must derive the layout from the home once',
      );
      continue;
    }
    for (const extra of sites.slice(1)) {
      violation(
        relPath(installerPath),
        extra.line,
        'layout-install',
        '`' +
          extra.text +
          '` is a second ' +
          construction.kind +
          ' path built from the home layout; the install step derives it once',
      );
    }
  }
  return { declarations, found, constructions, built };
}

function main() {
  const ambient = checkAmbientReads();
  const seam = checkServiceSeam();
  const cli = checkCliLayout();
  const installer = checkInstallerLayout();

  if (violations.length > 0) {
    for (const entry of violations) {
      const where = entry.line > 0 ? entry.file + ':' + entry.line : entry.file;
      console.error(label + ' ' + where + ': ' + entry.message);
    }
    console.error(
      label +
        ' FAIL ' +
        violations.length +
        ' violation' +
        (violations.length === 1 ? '' : 's') +
        ' in ' +
        (relPath(repoRoot) || '.'),
    );
    process.exit(1);
  }

  console.log(
    label +
      ' read ' +
      ambient.files.length +
      ' files under packages/*/src/ and packages/*/client/ (comments and string literals masked)',
  );
  console.log(
    label +
      '   ' +
      ambient.reads.length +
      ' ambient read' +
      (ambient.reads.length === 1 ? '' : 's') +
      ' (`process.env`, `process.execPath`), all in ' +
      relPath(runtimeSourceDir) +
      '/',
  );
  if (seam.provider !== undefined) {
    console.log(
      label +
        '   ' +
        relPath(seam.provider.path) +
        ':' +
        seam.provider.line +
        "  provides  ctx.provide('uniterraRuntime', …)",
    );
  }
  if (seam.consumer !== undefined) {
    console.log(
      label +
        '   ' +
        relPath(consumerPath) +
        ':' +
        seam.consumer.line +
        "  consumes  ctx.get('uniterraRuntime')",
    );
  }
  if (cli.construction !== undefined) {
    console.log(
      label +
        '   ' +
        relPath(cliPath) +
        ':' +
        cli.construction.line +
        '  env-node ' +
        cli.construction.text,
    );
  }
  for (const declaration of installer.declarations) {
    for (const site of installer.found.get(declaration.kind)) {
      const name =
        declaration.kind === 'runtime'
          ? runtimeDirLiteral
          : declaration.kind === 'record'
            ? recordFileLiteral
            : binDirLiteral;
      console.log(
        label +
          '   ' +
          relPath(installerPath) +
          ':' +
          site.line +
          '  layout   `' +
          name +
          '` declared once',
      );
    }
  }
  for (const construction of installer.constructions) {
    for (const site of installer.built.get(construction.kind)) {
      console.log(
        label +
          '   ' +
          relPath(installerPath) +
          ':' +
          site.line +
          '  layout   `' +
          construction.kind +
          '` path derived once',
      );
    }
  }
  console.log(
    label +
      ' ok — the environment is owned once: ' +
      ambient.files.length +
      ' bundle files read, ' +
      'ambient reads only in the environment bundle, one provider, one consumer, one CLI layout, one install layout',
  );
}

main();
