#!/usr/bin/env node
/**
 * `REQ-A-C-3` — every flow model samples through the shared bench; no harness
 * builds its own fixture.
 *
 *   node scripts/check-bench-monopoly.mjs
 *
 * What it reads: every `testing/flows/*.harness.*` file, the flow specs beside
 * them (`F*.md`, one per flow, so a harness the run cannot find is reported
 * rather than silently skipped), and the bench entry `testing/bench/index.mjs`
 * for the name of the sampling function a harness must call. Nothing under
 * test is imported or executed: the bench's exported names are read from its
 * source, so this check builds no machine and has no side effect of its own.
 *
 * A harness fails when it
 *
 *   1. creates a scratch directory of its own (`mkdtemp*`, `createScratch`, or
 *      a `mkdir` under the temporary directory or a home);
 *   2. starts or stops the application itself (`child_process`, `spawn*`,
 *      `exec*`, `fork`, the bench's own `bootProfile`, `.kill`, `SIGTERM`);
 *   3. fabricates a plugin set of its own — a write or a directory creation
 *      whose destination is a machine path (a profile, a manifest, a
 *      `package.json`, a `node_modules` tree, a fixture, a home or a temporary
 *      root);
 *   4. does not import the bench entry's sampling function (`takeSample`), or
 *      imports it and never calls it.
 *
 * What is **not** a violation, and how this check tells it apart:
 *
 *   - **naming a set in a sample description.** `takeSample({ set: { … } })` is
 *     the bench's input language: the bench owns the machine the description
 *     becomes. The check looks at what a file *does* (creates, starts, writes),
 *     never at the description it hands over, so a harness may name any set.
 *   - **reading a retained machine after `keep: true`.** V02 and V07 take their
 *     sample with `keep: true` and read the profile manifest off
 *     `result.machine`, because the bench's result does not carry
 *     `dependencies` / `dsh.profile.bundles` yet (AMENDMENTS A18, a recorded
 *     instrument gap in `T07`'s files, not a model defect). A read is not a
 *     build: reads are not in any detector, and `machine.root` / `machine.home`
 *     references are counted as accepted evidence. V02/V07 then remove the root
 *     the bench itself reported, behind the bench's own prefix guard; a `rm` of
 *     a reported root is cleanup, not fixture construction.
 *   - **generating the ptest/ntest arrays under `testing/generated`.** That is
 *     the model's artifact, not a machine; `mkdir`/`write` fail only when their
 *     destination names a machine path.
 *   - **importing `testing/bench/lib/bundled-manifest.mjs`** (F06 does): the
 *     manifest is a declaration the model reads, not something it places.
 *
 * Exit codes: 0 every harness was read, routes its sampling through the bench,
 * and builds no fixture; 1 any violation, any harness the run could not read,
 * or fewer harnesses than the seven flows the contract names.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const label = '[bench-monopoly]';

const here = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(here, '..');
const flowsDirectory = join(repositoryRoot, 'testing', 'flows');
const benchEntryPath = join(repositoryRoot, 'testing', 'bench', 'index.mjs');

/**
 * The one function the bench exports for taking a sample. The name is checked
 * against the entry's own `export` list at run time: a renamed or removed
 * sampling entry turns this check red instead of silently matching nothing.
 */
const SAMPLING_FUNCTION = 'takeSample';

/** The seven flows `REQ-A-C-3` covers; fewer harnesses than this is a missed read. */
const FLOW_COUNT = 7;

/** Calls that create a directory outright, whatever their argument. */
const SCRATCH_CALLS = [
  'mkdtemp',
  'mkdtempSync',
  'createScratch',
  'createTemporaryRoot',
  'makeScratchDir',
  'makeTemporaryRoot',
];

/** Calls that create a directory, and are a violation only on a machine or temporary path. */
const DIRECTORY_CALLS = ['mkdir', 'mkdirSync', 'mkdirp', 'mkdirpSync', 'ensureDir', 'ensureDirSync'];

/** Calls that start or stop an application process, matched as bare calls only. */
const PROCESS_CALLS = [
  'spawn',
  'spawnSync',
  'exec',
  'execSync',
  'execFile',
  'execFileSync',
  'fork',
  'bootProfile',
  'startApplication',
  'stopApplication',
  'startApp',
  'stopApp',
  'terminateApplication',
  'killApplication',
  'killProcess',
  'killTree',
  'kill',
];

/** Calls that write a file; a violation only when the destination is a machine path. */
const WRITE_CALLS = [
  'writeFileSync',
  'writeFile',
  'appendFileSync',
  'appendFile',
  'createWriteStream',
  'copyFileSync',
  'cpSync',
];

/** A destination that belongs to a machine (or to a fabricated fixture), not to the model's arrays. */
const MACHINE_TARGET =
  /package\.json|\bprofiles\b|\bmanifests?\b|bundled\.json|node_modules|startupCheck|uniterra-plugin-manager|dsh\.profile|\bfixtures?\b|tmpdir\s*\(|getTempDir|homedir\s*\(|DSH_HOME|process\.env\.HOME|\/tmp\/|\bvar\/folders\b/;

/** A destination under a temporary root: a scratch directory in the making. */
const TEMPORARY_TARGET = /tmpdir\s*\(|getTempDir|mkdtemp|\/tmp\/|\bvar\/folders\b|DSH_HOME|homedir\s*\(/;

/**
 * Report a path the way the task files and the harnesses write it.
 * @param path - an absolute path.
 * @returns the path relative to this repository, with forward slashes.
 */
function relPath(path) {
  return relative(repositoryRoot, path).split(sep).join('/');
}

/**
 * Whether a path exists and is a regular file.
 * @param path - the candidate path.
 * @returns {boolean} true when it is a file.
 */
function isFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * The first offset of every line, for turning an offset into a line number.
 * @param source - the file's text.
 * @returns {number[]} the offsets of the line starts.
 */
function lineStartsOf(source) {
  const starts = [0];
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '\n') starts.push(index + 1);
  }
  return starts;
}

/**
 * The 1-based line that holds an offset.
 * @param starts - the line starts from `lineStartsOf`.
 * @param offset - the offset to locate.
 * @returns {number} the line number.
 */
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
 * division. A heuristic on the preceding token, which is enough for the source
 * this check reads: an expression may start after an operator, an opening
 * bracket, a comma or a `return`.
 * @param source - the file's text.
 * @param index - the offset of the `/`.
 * @returns {boolean} true when the `/` opens a literal.
 */
function isRegexStart(source, index) {
  let back = index - 1;
  while (back >= 0 && /\s/.test(source[back])) back -= 1;
  if (back < 0) return true;
  if ('=(,:;[!&|?{}()+-*%^~<>'.includes(source[back])) return true;
  return /\breturn$/.test(source.slice(Math.max(0, back - 5), back + 1));
}

/**
 * Blank every comment, string and regular-expression body, keeping every
 * newline and the length of the text, so a detector can match code without
 * matching the prose that talks about it (`spawn` in a comment, `SIGTERM` in a
 * message). Template literals are blanked too, except their `${…}` expressions,
 * which are code.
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
 * The pattern for one call name.
 * @param name - the function or method name.
 * @param withReceiver - allow `object.name(` as well as `name(`.
 * @returns {RegExp} a global pattern that ends at the opening parenthesis.
 */
function callPattern(name, withReceiver) {
  const prefix = withReceiver ? '(?<![\\w$.])(?:[\\w$]+\\s*\\.\\s*)?' : '(?<![\\w$.])';
  return new RegExp(prefix + name + '\\s*\\(', 'g');
}

/**
 * Whether a call match is the name in a `function`/`class` declaration.
 * @param masked - the code-only text.
 * @param index - the match offset.
 * @returns {boolean} true for a declaration.
 */
function isDeclaration(masked, index) {
  const before = masked.slice(Math.max(0, index - 24), index);
  return /(?:^|[^\w$])(?:async\s+)?function\s+$/.test(before) || /(?:^|[^\w$])class\s+$/.test(before);
}

/**
 * The offset of the `)` that closes the `(` at `open`.
 * @param masked - the code-only text.
 * @param open - the offset of the `(`.
 * @returns {number} the offset of the matching `)`, or -1.
 */
function matchingParen(masked, open) {
  let depth = 0;
  for (let index = open; index < masked.length; index += 1) {
    if (masked[index] === '(') depth += 1;
    else if (masked[index] === ')') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

/**
 * Every call to a pattern, with the offsets of its argument list.
 * @param masked - the code-only text.
 * @param pattern - a global pattern from `callPattern`.
 * @returns {{index: number, open: number, close: number}[]} the call sites.
 */
function callSites(masked, pattern) {
  const sites = [];
  const regex = new RegExp(pattern.source, pattern.flags);
  let match = regex.exec(masked);
  while (match !== null) {
    if (!isDeclaration(masked, match.index)) {
      const open = match.index + match[0].lastIndexOf('(');
      const close = matchingParen(masked, open);
      if (close !== -1) sites.push({ index: match.index, open, close });
    }
    match = regex.exec(masked);
  }
  return sites;
}

/**
 * The span of a call's first argument: up to the first top-level comma.
 * @param masked - the code-only text.
 * @param open - the offset of the opening parenthesis.
 * @param close - the offset of the closing parenthesis.
 * @returns {{start: number, end: number}} the span, end exclusive.
 */
function firstArgument(masked, open, close) {
  let depth = 0;
  for (let index = open + 1; index < close; index += 1) {
    const character = masked[index];
    if (character === '(' || character === '[' || character === '{') depth += 1;
    else if (character === ')' || character === ']' || character === '}') depth -= 1;
    else if (character === ',' && depth === 0) return { start: open + 1, end: index };
  }
  return { start: open + 1, end: close };
}

/**
 * The call as one short line of evidence.
 * @param source - the file's text.
 * @param site - the call site from `callSites`.
 * @returns {string} the call, whitespace collapsed and capped.
 */
function callText(source, site) {
  const text = source.slice(site.index, site.close + 1).replace(/\s+/g, ' ');
  return text.length > 140 ? text.slice(0, 137) + '...' : text;
}

/**
 * The names the bench entry exports as functions, read from its source so the
 * check never imports (or runs) the tree it is checking.
 * @param source - the bench entry's text.
 * @returns {string[]} the exported function names.
 */
function readFunctionExports(source) {
  const names = [];
  const pattern = /^[ \t]*export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm;
  let match = pattern.exec(source);
  while (match !== null) {
    names.push(match[1]);
    match = pattern.exec(source);
  }
  return names;
}

/**
 * The names the bench entry exports as values (constants, classes, and the
 * names in `export { … }`), for the run's evidence line only.
 * @param source - the bench entry's text.
 * @returns {string[]} the exported value names.
 */
function readValueExports(source) {
  const names = [];
  const declaration = /^[ \t]*export\s+(?:const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm;
  let match = declaration.exec(source);
  while (match !== null) {
    names.push(match[1]);
    match = declaration.exec(source);
  }
  const list = /^[ \t]*export\s*\{([^}]*)\}/gm;
  match = list.exec(source);
  while (match !== null) {
    for (const part of match[1].split(',')) {
      const trimmed = part.trim();
      if (trimmed === '') continue;
      names.push(trimmed.split(/\s+as\s+/).pop().trim());
    }
    match = list.exec(source);
  }
  return names;
}

/**
 * Every `import … from '…'` binding in a file. The statements are read from the
 * original text (a specifier is a string, blanked in the code-only text) and
 * each one is checked against the code-only text so a commented-out import does
 * not count.
 * @param source - the file's text.
 * @param masked - the file's code-only text.
 * @param filePath - the file's path, for resolving its specifiers.
 * @returns {{local: string, imported: string, specifier: string, resolved: string|null, offset: number}[]} the bindings.
 */
function readImports(source, masked, filePath) {
  const bindings = [];
  const pattern = /^[ \t]*import\s+([\s\S]*?)\s+from\s+(['"])([^'"\n]+)\2[ \t]*;?/gm;
  let match = pattern.exec(source);
  while (match !== null) {
    const statementStart = match.index + match[0].indexOf('import');
    if (masked[statementStart] === 'i') {
      const clause = match[1].trim();
      const specifier = match[3];
      const resolved = resolveSpecifier(filePath, specifier);
      if (clause.startsWith('{')) {
        const inner = clause.slice(clause.indexOf('{') + 1, clause.lastIndexOf('}'));
        for (const part of inner.split(',')) {
          const trimmed = part.trim();
          if (trimmed === '') continue;
          const alias = /\bas\s+([A-Za-z_$][\w$]*)$/.exec(trimmed);
          bindings.push({
            local: alias === null ? trimmed : alias[1],
            imported: alias === null ? trimmed : trimmed.split(/\s+as\s+/)[0].trim(),
            specifier,
            resolved,
            offset: statementStart,
          });
        }
      } else if (clause.startsWith('*')) {
        const alias = /\bas\s+([A-Za-z_$][\w$]*)/.exec(clause);
        if (alias !== null) {
          bindings.push({ local: alias[1], imported: '*', specifier, resolved, offset: statementStart });
        }
      } else {
        bindings.push({ local: clause, imported: 'default', specifier, resolved, offset: statementStart });
      }
    }
    match = pattern.exec(source);
  }
  return bindings;
}

/**
 * Resolve a relative import specifier to the file it names.
 * @param fromFile - the importing file's path.
 * @param specifier - the specifier as written.
 * @returns {string|null} the resolved path, or null for a bare specifier.
 */
function resolveSpecifier(fromFile, specifier) {
  if (!specifier.startsWith('.')) return null;
  const base = resolve(dirname(fromFile), specifier);
  for (const candidate of [base, base + '.mjs', base + '.js']) {
    if (isFile(candidate)) return candidate;
  }
  return base;
}

/**
 * Inspect one harness: every call that would build a fixture of its own, and
 * whether its sampling goes through the bench entry.
 * @param filePath - the harness's absolute path.
 * @param samplingName - the bench's exported sampling function name.
 * @returns {object} the file's record: violations, accepted signals, calls.
 */
function inspectHarness(filePath, samplingName) {
  const source = readFileSync(filePath, 'utf8');
  const masked = maskSource(source);
  const starts = lineStartsOf(source);
  const file = relPath(filePath);
  const violations = [];
  const accepted = { keepTrue: 0, machineReads: 0, writes: 0 };
  const record = { file, lines: 0, violations, accepted, samplingCalls: 0 };
  record.lines = source.endsWith('\n') ? source.split('\n').length - 1 : source.split('\n').length;

  const add = (offset, message) => {
    violations.push({ file, line: lineAt(starts, offset), message });
  };

  const imports = readImports(source, masked, filePath);
  for (const binding of imports) {
    if (/^(?:node:)?child_process$/.test(binding.specifier)) {
      add(binding.offset, 'imports ' + JSON.stringify(binding.specifier) + ' to start or stop the application itself');
    }
  }
  const dynamicImport = /(?:import|require)\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g;
  let dynamicMatch = dynamicImport.exec(source);
  while (dynamicMatch !== null) {
    const start = dynamicMatch.index;
    if (masked[start] !== ' ') {
      if (/^(?:node:)?child_process$/.test(dynamicMatch[2])) {
        add(start, 'loads ' + JSON.stringify(dynamicMatch[2]) + ' to start or stop the application itself');
      }
    }
    dynamicMatch = dynamicImport.exec(source);
  }

  // A harness may name the sampling function directly or alias it; a namespace
  // import is the same call reached as `bench.takeSample(…)`, so both count.
  const namedSampling = imports.filter(binding => binding.resolved === benchEntryPath && binding.imported === samplingName);
  const namespaces = imports.filter(binding => binding.resolved === benchEntryPath && binding.imported === '*');
  for (const binding of namedSampling) {
    record.samplingCalls += callSites(masked, callPattern(binding.local, false)).length;
  }
  for (const binding of namespaces) {
    const pattern = new RegExp('(?<![\\w$])' + binding.local + '\\s*\\.\\s*' + samplingName + '\\s*\\(', 'g');
    record.samplingCalls += callSites(masked, pattern).length;
  }
  if (namedSampling.length === 0 && namespaces.length === 0) {
    add(0, 'does not import ' + samplingName + ' from testing/bench/index.mjs, so its sampling does not go through the bench');
  } else if (record.samplingCalls === 0) {
    const offset = (namedSampling[0] ?? namespaces[0]).offset;
    add(offset, 'imports ' + samplingName + ' from the bench entry but never calls it');
  }

  accepted.keepTrue = (masked.match(/\bkeep\s*:\s*true\b/g) ?? []).length;
  accepted.machineReads = (masked.match(/\bmachine\s*\.\s*(?:root|home)\b/g) ?? []).length;

  for (const name of SCRATCH_CALLS) {
    for (const site of callSites(masked, callPattern(name, true))) {
      add(site.index, 'creates a scratch directory: ' + callText(source, site));
    }
  }

  for (const name of DIRECTORY_CALLS) {
    for (const site of callSites(masked, callPattern(name, true))) {
      const argument = firstArgument(masked, site.open, site.close);
      const destination = source.slice(argument.start, argument.end);
      if (TEMPORARY_TARGET.test(destination)) {
        add(site.index, 'creates a scratch directory: ' + callText(source, site));
      } else if (MACHINE_TARGET.test(destination)) {
        add(site.index, 'fabricates a plugin set: ' + callText(source, site));
      } else {
        accepted.writes += 1;
      }
    }
  }

  for (const name of PROCESS_CALLS) {
    for (const site of callSites(masked, callPattern(name, false))) {
      add(site.index, 'starts or stops the application: ' + callText(source, site));
    }
  }
  for (const site of callSites(masked, callPattern('kill', true))) {
    add(site.index, 'stops the application: ' + callText(source, site));
  }
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    const match = new RegExp('(?<![\\w$])' + signal + '(?![\\w$])').exec(masked);
    if (match !== null) add(match.index, 'signals the application: ' + signal);
  }

  for (const name of WRITE_CALLS) {
    for (const site of callSites(masked, callPattern(name, true))) {
      const argument = firstArgument(masked, site.open, site.close);
      const destination = source.slice(argument.start, argument.end);
      if (MACHINE_TARGET.test(destination)) {
        add(site.index, 'fabricates a plugin set: ' + callText(source, site));
      } else {
        accepted.writes += 1;
      }
    }
  }

  violations.sort((left, right) => left.line - right.line || left.message.localeCompare(right.message));
  return record;
}

/**
 * Run the check: read the bench entry's sampling name, read every harness, and
 * report each file's verdict with the violation's file and line.
 */
function main() {
  if (process.argv.length > 2) {
    console.error(label + ' takes no options; got ' + JSON.stringify(process.argv.slice(2)));
    process.exitCode = 1;
    return;
  }

  const benchSource = readFileSync(benchEntryPath, 'utf8');
  const samplingNames = readFunctionExports(benchSource);
  if (!samplingNames.includes(SAMPLING_FUNCTION)) {
    console.error(
      label + ' the bench entry ' + relPath(benchEntryPath) + ' does not export ' + SAMPLING_FUNCTION +
        '; its exported functions are: ' + (samplingNames.length === 0 ? '(none)' : samplingNames.join(', ')),
    );
    process.exitCode = 1;
    return;
  }

  const entries = readdirSync(flowsDirectory).sort();
  const specIds = entries.filter(name => /^F\d+\.md$/.test(name)).map(name => name.replace(/\.md$/, ''));
  const harnessNames = entries.filter(name => /\.harness\.[^.]+$/.test(name));

  const records = [];
  const violations = [];
  for (const name of harnessNames) {
    const filePath = join(flowsDirectory, name);
    try {
      const record = inspectHarness(filePath, SAMPLING_FUNCTION);
      records.push(record);
      violations.push(...record.violations);
    } catch (error) {
      violations.push({
        file: relPath(filePath),
        line: 1,
        message: 'could not be read, so its sampling was not checked: ' + (error instanceof Error ? error.message : String(error)),
      });
    }
  }

  for (const id of specIds) {
    if (!harnessNames.some(name => name.startsWith(id + '.harness.'))) {
      violations.push({
        file: relPath(join(flowsDirectory, id + '.md')),
        line: 1,
        message: 'names a flow whose ' + id + '.harness.* is missing, so no harness was read for it',
      });
    }
  }

  if (records.length < FLOW_COUNT) {
    violations.push({
      file: relPath(flowsDirectory),
      line: 1,
      message: 'read ' + String(records.length) + ' harnesses; the contract names ' + String(FLOW_COUNT) + ' flows, so at least one harness was not read',
    });
  }

  console.log(label + ' REQ-A-C-3 - every flow model samples through the shared bench; no harness builds its own fixture');
  console.log(
    label + ' bench entry ' + relPath(benchEntryPath) + ' exports the sampling function ' + SAMPLING_FUNCTION +
      '; its other exports are: ' + (readValueExports(benchSource).join(', ') || '(none)'),
  );
  console.log(
    label + ' accepted, and not a violation: a set named in a sample description; a read of a retained machine after ' +
      'keep: true (A18 instrument gap); the generated arrays under testing/generated; removing the scratch root the bench reported',
  );
  for (const record of records) {
    if (record.violations.length > 0) continue;
    const accepted = [];
    if (record.accepted.keepTrue > 0) accepted.push('keep:true x' + String(record.accepted.keepTrue));
    if (record.accepted.machineReads > 0) accepted.push('machine reads x' + String(record.accepted.machineReads));
    if (record.accepted.writes > 0) accepted.push('non-machine writes x' + String(record.accepted.writes));
    console.log(
      '  ok    ' + record.file + '  ' + String(record.lines) + ' lines  ' + SAMPLING_FUNCTION + ' calls: ' +
        String(record.samplingCalls) + (accepted.length === 0 ? '' : '  accepted: ' + accepted.join(', ')),
    );
  }
  for (const violation of violations) {
    console.log('  FAIL  ' + violation.file + ':' + String(violation.line) + '  ' + violation.message);
  }

  const failing = new Set(violations.map(violation => violation.file)).size;
  console.log(
    label + ' read ' + String(records.length) + ' harnesses: ' + (records.map(record => record.file.replace(/^.*\//, '')).join(', ') || '(none)'),
  );
  console.log(label + ' violations: ' + String(violations.length) + ' in ' + String(failing) + ' file(s)');
  console.log(label + ' RESULT: ' + (violations.length === 0 ? 'PASS' : 'FAIL'));
  if (violations.length > 0) process.exitCode = 1;
}

try {
  main();
} catch (error) {
  console.error(label + ' cannot run: ' + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}
