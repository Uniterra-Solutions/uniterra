#!/usr/bin/env node
/**
 * `REQ-A-C-3` — every flow model samples through the shared bench; no harness
 * builds its own fixture.
 *
 *   node scripts/check-bench-monopoly.mjs
 *
 * What it reads: every `testing/flows/*.harness.*` file, the flow specs beside
 * them (`F*.md`), and the bench entry `testing/bench/index.mjs` for the name of
 * the sampling function a harness must call. Nothing under test is imported or
 * executed: the bench's exported names are read from its source, so this check
 * builds no machine and has no side effect of its own.
 *
 * A harness fails when it
 *
 *   1. creates a scratch directory of its own (`mkdtemp*`, `createScratch`, or a
 *      `mkdir` whose resolved destination is the temporary directory, a home or
 *      an environment path);
 *   2. starts or stops the application itself (`child_process` in any import
 *      form, `getBuiltinModule`/`createRequire` of it, a `spawn`/`exec`/`fork`/
 *      `kill` call, or a signal);
 *   3. fabricates a plugin set — a write, directory creation or removal whose
 *      destination does not resolve to `testing/generated/**` or to the scratch
 *      root the bench's `takeSample` returned;
 *   4. imports a bench-internal module other than `lib/bundled-manifest.mjs`;
 *   5. does not import the bench entry's sampling function (`takeSample`), or
 *      imports it and never calls it.
 *
 * Destinations are **resolved, not matched**. The first argument of a write,
 * `mkdir` or `rm` is evaluated through the file's own constant bindings
 * (`join`, `resolve`, `dirname`, `fileURLToPath`, `tmpdir`, `homedir`), through
 * the import binding that names the call (an alias such as
 * `mkdtempSync as makeTemp` is judged as `mkdtempSync`), and through a
 * function's parameters where a call site passes a value the bench returned. A
 * destination the check cannot resolve to one of the two permitted roots is a
 * violation and its message names the expression and what it resolved to. Each
 * permitted destination is printed as its own check with the call's file and
 * line, the resolved path and the reason it is permitted.
 *
 * Reads are not detectors: a harness may read the machine a `keep: true` sample
 * retains (AMENDMENTS A18, an instrument gap in the bench's result, not a model
 * defect). `testing/generated/**` is the model's own artifact. The seven
 * identities the contract names (`F1`–`F7`) must each be read; a count is not
 * enough.
 *
 * Exit codes: 0 every harness was read, each of the seven flows was read, its
 * sampling goes through the bench, and it builds no fixture; 1 any violation, a
 * harness the run could not read, or one of the seven identities missing.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const label = '[bench-monopoly]';

const here = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(here, '..');
const flowsDirectory = join(repositoryRoot, 'testing', 'flows');
const benchEntryPath = join(repositoryRoot, 'testing', 'bench', 'index.mjs');
const benchDirectory = join(repositoryRoot, 'testing', 'bench');
const bundledManifestPath = join(benchDirectory, 'lib', 'bundled-manifest.mjs');
const generatedDirectory = join(repositoryRoot, 'testing', 'generated');
const generatedParts = generatedDirectory.split(sep);

/**
 * The one function the bench exports for taking a sample. The name is checked
 * against the entry's own `export` list at run time: a renamed or removed
 * sampling entry turns this check red instead of silently matching nothing.
 */
const SAMPLING_FUNCTION = 'takeSample';

/**
 * The seven flows `REQ-A-C-3` names. Each identity must be read; the check does
 * not accept a count in place of a missing flow.
 */
const FLOW_IDS = Object.freeze(['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7']);

/** Calls that create a directory outright, whatever their argument. */
const SCRATCH_CALLS = [
  'mkdtemp',
  'mkdtempSync',
  'createScratch',
  'createTemporaryRoot',
  'makeScratchDir',
  'makeTemporaryRoot',
];

/** Calls that create a directory; judged by where the directory resolves to. */
const DIRECTORY_CALLS = ['mkdir', 'mkdirSync', 'mkdirp', 'mkdirpSync', 'ensureDir', 'ensureDirSync'];

/** Calls that start or stop an application process. */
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

/**
 * Calls whose receiver form is ambiguous: `RegExp.prototype.exec` is not a
 * process. A receiver-form `exec` is a violation only when the receiver came
 * from `child_process`; bare `exec(…)` is always one.
 */
const EXEC_CALLS = new Set(['exec', 'execSync']);

/** Calls that write a file; judged by where the destination resolves to. */
const WRITE_CALLS = [
  'writeFileSync',
  'writeFile',
  'appendFileSync',
  'appendFile',
  'createWriteStream',
  'copyFileSync',
  'cpSync',
];

/** Calls that remove a path; permitted only on the scratch root the bench returned. */
const DELETE_CALLS = ['rm', 'rmSync', 'rmdir', 'rmdirSync', 'unlink', 'unlinkSync'];

/** Modules whose imported names may be aliased and must still be judged by name. */
const ALIASED_MODULES = new Set(['fs', 'os', 'path', 'url', 'module', 'child_process']);

/** Markers for a path whose root is known but whose absolute value is not. */
const UNKNOWN_PART = Object.freeze({ unknown: true });
const unknownValue = Object.freeze({ kind: 'unknown' });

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
 * The offset of the `}` that closes the `{` at `open`.
 * @param masked - the code-only text.
 * @param open - the offset of the `{`.
 * @returns {number} the offset of the matching `}`, or -1.
 */
function matchingBrace(masked, open) {
  let depth = 0;
  for (let index = open; index < masked.length; index += 1) {
    if (masked[index] === '{') depth += 1;
    else if (masked[index] === '}') {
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
 * The receiver of a call site: the identifier before the last `.`, or '' for a
 * bare call. `site.index` begins the whole match, which includes the call name
 * when a receiver is present.
 * @param masked - the code-only text.
 * @param site - the call site from `callSites`.
 * @returns {string} the receiver name, whitespace removed.
 */
function receiverOf(masked, site) {
  const text = masked.slice(site.index, site.open).replace(/\s+/g, '');
  const dot = text.lastIndexOf('.');
  return dot === -1 ? '' : text.slice(0, dot);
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
 * Whether a resolved import names a module inside the bench, other than the two
 * a flow harness may import: the entry (for `takeSample`) and the bundled
 * manifest (the declared set a model reads).
 * @param path - a resolved import path.
 * @returns {boolean} true when the import is a bench-internal module.
 */
function isForbiddenBenchImport(path) {
  const relation = relative(benchDirectory, path);
  if (relation === '' || relation.startsWith('..') || isAbsolute(relation)) return false;
  return path !== benchEntryPath && path !== bundledManifestPath;
}

/**
 * The alias map an import list gives: a local binding name to the name its
 * module exports. Only the modules whose exported names are detectors are
 * recorded, so a package's own `join` is not judged as `node:path`'s.
 * @param imports - the bindings from `readImports`.
 * @returns {Map<string, string>} local name to imported name.
 */
function importAliases(imports) {
  const aliases = new Map();
  for (const binding of imports) {
    const specifier = binding.specifier.replace(/^node:/, '');
    if (!ALIASED_MODULES.has(specifier)) continue;
    if (binding.imported === '*' || binding.imported === 'default') continue;
    aliases.set(binding.local, binding.imported);
  }
  return aliases;
}

/**
 * A detector list expanded through the import aliases: every local name that
 * the file's own imports bind to one of these names is a detector too.
 * @param callNames - the canonical detector names.
 * @param aliases - the map from `importAliases`.
 * @returns {{name: string, canonical: string}[]} the names to search for.
 */
function expandedNames(callNames, aliases) {
  const entries = callNames.map(name => ({ name, canonical: name }));
  const seen = new Set(callNames);
  for (const [local, imported] of aliases) {
    if (!callNames.includes(imported) || seen.has(local)) continue;
    seen.add(local);
    entries.push({ name: local, canonical: imported });
  }
  return entries;
}

/**
 * Evaluate a string literal that is the whole expression.
 * @param text - the expression text.
 * @returns {string|null} the literal's value, or null when it is not a literal.
 */
function readWholeString(text) {
  if (text.length < 2) return null;
  const quote = text[0];
  if (quote !== "'" && quote !== '"') return null;
  let value = '';
  for (let index = 1; index < text.length; index += 1) {
    const character = text[index];
    if (character === '\\') {
      const next = text[index + 1];
      value += next === undefined ? '' : next;
      index += 1;
      continue;
    }
    if (character === quote) return index === text.length - 1 ? value : null;
    value += character;
  }
  return null;
}

/**
 * The index of the first needle at bracket depth 0 and outside a string.
 * @param text - the expression text.
 * @param needles - the operators or tokens to find.
 * @returns {{index: number, needle: string}|null} the first match, or null.
 */
function topLevelIndex(text, needles) {
  let depth = 0;
  let quote = null;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quote !== null) {
      if (character === '\\') {
        index += 1;
        continue;
      }
      if (character === quote) quote = null;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
      continue;
    }
    if (character === '(' || character === '[' || character === '{') {
      depth += 1;
      continue;
    }
    if (character === ')' || character === ']' || character === '}') {
      depth -= 1;
      continue;
    }
    if (depth !== 0) continue;
    for (const needle of needles) {
      if (text.startsWith(needle, index)) return { index, needle };
    }
  }
  return null;
}

/**
 * Split a call's argument list at top-level commas, respecting nested brackets
 * and strings.
 * @param text - the text between the call's parentheses.
 * @returns {string[]} the trimmed arguments.
 */
function splitArguments(text) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quote !== null) {
      if (character === '\\') {
        index += 1;
        continue;
      }
      if (character === quote) quote = null;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
      continue;
    }
    if (character === '(' || character === '[' || character === '{') {
      depth += 1;
      continue;
    }
    if (character === ')' || character === ']' || character === '}') {
      depth -= 1;
      continue;
    }
    if (character === ',' && depth === 0) {
      parts.push(text.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts.filter(part => part !== '');
}

/**
 * The `(` that opens the call whose `)` closes the expression.
 * @param text - an expression that ends in `)`.
 * @returns {number} the offset of the opening parenthesis, or -1.
 */
function openParenOfFinalClose(text) {
  const stack = [];
  let quote = null;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quote !== null) {
      if (character === '\\') {
        index += 1;
        continue;
      }
      if (character === quote) quote = null;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
      continue;
    }
    if (character === '(') stack.push(index);
    else if (character === ')') {
      const open = stack.pop();
      if (index === text.length - 1) return open === undefined ? -1 : open;
    }
  }
  return -1;
}

/**
 * Strip parentheses that wrap the whole expression.
 * @param text - the expression text.
 * @returns {string} the inner expression when it was wholly wrapped.
 */
function stripOuterParens(text) {
  let expression = text;
  while (expression.length >= 2 && expression[0] === '(' && openParenOfFinalClose(expression) === 0) {
    expression = expression.slice(1, -1).trim();
  }
  return expression;
}

/**
 * Normalise path parts: drop `.`, resolve `..` against a preceding segment, and
 * keep a symbolic root only in the first position.
 * @param parts - the path parts, strings or symbolic roots.
 * @returns {Array<string|object>} the normalised parts.
 */
function normalizeParts(parts) {
  const result = [];
  for (const part of parts) {
    if (part === '.') continue;
    if (part === '..') {
      const last = result[result.length - 1];
      if (last === '') continue;
      if (typeof last === 'string') {
        result.pop();
        continue;
      }
      if (last !== undefined) {
        result[result.length - 1] = UNKNOWN_PART;
        continue;
      }
      continue;
    }
    if (part !== null && typeof part === 'object') {
      if (result.length === 0) result.push(part);
      else result.push(UNKNOWN_PART);
      continue;
    }
    if (part === '') {
      if (result.length === 0) result.push('');
      continue;
    }
    result.push(part);
  }
  return result;
}

/**
 * Split an absolute or relative path string into parts.
 * @param text - the path text.
 * @returns {string[]} the parts, with '' first for an absolute path.
 */
function splitSegments(text) {
  const segments = [];
  let rest = text;
  if (rest.startsWith('/')) {
    segments.push('');
    rest = rest.slice(1);
  }
  if (rest !== '') segments.push(...rest.split('/'));
  return segments;
}

/**
 * A path value.
 * @param parts - the parts to normalise.
 * @returns {{kind: string, parts: Array<string|object>}} the value.
 */
function pathValue(parts) {
  return { kind: 'path', parts: normalizeParts(parts) };
}

/**
 * A string value.
 * @param value - the string.
 * @returns {{kind: string, value: string}} the value.
 */
function stringValue(value) {
  return { kind: 'string', value };
}

/**
 * A symbolic path root: the temporary directory, a home, an environment path or
 * a scratch root the bench returned.
 * @param sym - the root's symbol.
 * @param of - for a scratch root, which of the bench machine's paths.
 * @returns {{kind: string, parts: object[]}} the value.
 */
function symbolValue(sym, of) {
  return { kind: 'path', parts: [{ sym, ...(of === undefined ? {} : { of }) }] };
}

/**
 * The value of `left + right` for destination evaluation. Concatenating text
 * onto a path keeps the path's root; anything ending in an unresolvable part is
 * itself unresolvable, so a write is never accepted on a guess.
 * @param left - the left value.
 * @param right - the right value.
 * @returns {object} the concatenated value.
 */
function concatenate(left, right) {
  if (left.kind === 'string' && right.kind === 'string') return stringValue(left.value + right.value);
  if (left.kind === 'path' && right.kind === 'string') {
    if (right.value === '' || right.value === '/') return left;
    const parts = [...left.parts];
    if (parts.length === 0) return pathValue(splitSegments(right.value));
    const last = parts[parts.length - 1];
    if (typeof last === 'string') parts[parts.length - 1] = last + right.value;
    else parts.push(right.value);
    return pathValue(parts);
  }
  return unknownValue;
}

/**
 * The value of `join(…)`.
 * @param values - the evaluated arguments.
 * @returns {object} the joined path.
 */
function joinValues(values) {
  const parts = [];
  for (const value of values) {
    if (value.kind === 'string') parts.push(...splitSegments(value.value));
    else if (value.kind === 'path') parts.push(...value.parts);
    else parts.push(UNKNOWN_PART);
  }
  return pathValue(parts);
}

/**
 * The value of `resolve(…)`: the last absolute argument, with the later ones
 * appended. A relative-only `resolve` depends on the working directory, which
 * this check does not know.
 * @param values - the evaluated arguments.
 * @returns {object} the resolved path or unknown.
 */
function resolveValues(values) {
  let parts = null;
  for (const value of values) {
    if (parts === null) {
      if (value.kind === 'path' && value.parts.length > 0 && value.parts[0] === '') {
        parts = [...value.parts];
        continue;
      }
      if (value.kind === 'string' && value.value.startsWith('/')) {
        parts = splitSegments(value.value);
        continue;
      }
      return unknownValue;
    }
    if (value.kind === 'string') parts.push(...splitSegments(value.value));
    else if (value.kind === 'path') parts.push(...value.parts);
    else parts.push(UNKNOWN_PART);
  }
  return parts === null ? unknownValue : pathValue(parts);
}

/**
 * The value of `dirname(…)`.
 * @param value - the evaluated argument.
 * @returns {object} the parent path or unknown.
 */
function dirnameValue(value) {
  if (value.kind !== 'path' || value.parts.length === 0) return unknownValue;
  const parts = value.parts.slice(0, -1);
  if (parts.length === 0) return unknownValue;
  return pathValue(parts);
}

/**
 * The value of `fileURLToPath(…)`.
 * @param value - the evaluated argument.
 * @returns {object} the path or unknown.
 */
function fileUrlValue(value) {
  if (value.kind !== 'string' || !value.value.startsWith('file:')) return unknownValue;
  try {
    return pathValue(splitSegments(fileURLToPath(value.value)));
  } catch {
    return unknownValue;
  }
}

/**
 * Building blocks of a harness: its function declarations, its constant
 * bindings, and the values its parameters receive at their call sites.
 * @param masked - the file's code-only text.
 * @returns {{name: string, params: string[], bodyStart: number, bodyEnd: number}[]} the functions.
 */
function functionDeclarations(masked) {
  const functions = [];
  const pattern = /(?<![\w$])(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*\{/g;
  let match = pattern.exec(masked);
  while (match !== null) {
    const bodyStart = match.index + match[0].lastIndexOf('{');
    const bodyEnd = matchingBrace(masked, bodyStart);
    if (bodyEnd !== -1) {
      functions.push({ name: match[1], params: parameterNames(match[2]), bodyStart, bodyEnd });
    }
    match = pattern.exec(masked);
  }
  return functions;
}

/**
 * The identifier parameter names in a function's parameter list.
 * @param text - the text between the declaration's parentheses.
 * @returns {string[]} the parameter names, destructuring and defaults skipped.
 */
function parameterNames(text) {
  return splitArguments(text)
    .map(part => {
      const equals = topLevelIndex(part, ['=']);
      const bare = (equals === null ? part : part.slice(0, equals.index)).trim();
      return /^[A-Za-z_$][\w$]*$/.test(bare) ? bare : null;
    })
    .filter(name => name !== null);
}

/**
 * The functions that contain an offset, innermost first.
 * @param functions - the declarations from `functionDeclarations`.
 * @param offset - the offset to locate.
 * @returns {number[]} the indices into `functions`.
 */
function functionChain(functions, offset) {
  return functions
    .map((fn, index) => ({ fn, index }))
    .filter(({ fn }) => fn.bodyStart < offset && offset <= fn.bodyEnd)
    .sort((left, right) => right.fn.bodyStart - left.fn.bodyStart)
    .map(({ index }) => index);
}

/**
 * The end of the expression that starts at `start`: the first top-level `;` or
 * newline. Strings are blanked in the masked text, so a `;` inside one is not
 * seen.
 * @param masked - the file's code-only text.
 * @param start - the offset the expression starts at.
 * @returns {number} the offset the expression ends at.
 */
function expressionEnd(masked, start) {
  let depth = 0;
  for (let index = start; index < masked.length; index += 1) {
    const character = masked[index];
    if (character === '(' || character === '[' || character === '{') depth += 1;
    else if (character === ')' || character === ']' || character === '}') {
      if (depth === 0) return index;
      depth -= 1;
    } else if (depth === 0 && (character === ';' || character === '\n')) return index;
  }
  return masked.length;
}

/**
 * The file's `const`/`let`/`var` bindings that name a single identifier.
 * @param source - the file's text.
 * @param masked - the file's code-only text.
 * @param functions - the declarations from `functionDeclarations`.
 * @returns {{name: string, index: number, rhsStart: number, rhsEnd: number, text: string, scope: number}[]} the bindings.
 */
function readDeclarations(source, masked, functions) {
  const declarations = [];
  const pattern = /(?<![\w$.])(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*/g;
  let match = pattern.exec(masked);
  while (match !== null) {
    const rhsStart = match.index + match[0].length;
    const rhsEnd = expressionEnd(masked, rhsStart);
    const chain = functionChain(functions, match.index);
    declarations.push({
      name: match[1],
      index: match.index,
      rhsStart,
      rhsEnd,
      text: source.slice(rhsStart, rhsEnd),
      scope: chain.length === 0 ? -1 : chain[0],
    });
    match = pattern.exec(masked);
  }
  return declarations;
}

/**
 * The last binding of `name` in a scope before an offset.
 * @param declarations - the bindings from `readDeclarations`.
 * @param name - the identifier to find.
 * @param scope - the function index, or -1 for module scope.
 * @param before - the offset the use is at.
 * @returns {object|null} the binding, or null.
 */
function lastDeclaration(declarations, name, scope, before) {
  let found = null;
  for (const declaration of declarations) {
    if (declaration.name !== name || declaration.scope !== scope || declaration.index >= before) continue;
    if (found === null || declaration.index > found.index) found = declaration;
  }
  return found;
}

/**
 * The property value of a member expression.
 * @param value - the value of the object expression.
 * @param property - the property name.
 * @returns {object} the property's value.
 */
function memberValue(value, property) {
  if (value.kind === 'bench' && property === 'machine') return { kind: 'machine' };
  if (value.kind === 'machine' && property === 'root') return symbolValue('scratch', 'root');
  if (value.kind === 'machine' && property === 'home') return symbolValue('scratch', 'home');
  return unknownValue;
}

/**
 * The value of an identifier: a parameter, a constant binding, or a known
 * member such as `process`.
 * @param name - the identifier.
 * @param context - the evaluation context.
 * @returns {object} the value.
 */
function evaluateIdentifier(name, context) {
  if (name === 'sep') return stringValue('/');
  if (name === 'delimiter') return stringValue(':');
  if (name === 'process') return { kind: 'process' };
  if (name === 'undefined' || name === 'null' || name === 'NaN') return unknownValue;
  const chain = functionChain(context.functions, context.offset);
  for (const scopeIndex of chain) {
    const fn = context.functions[scopeIndex];
    if (!fn.params.includes(name)) continue;
    const key = String(scopeIndex) + ':' + name;
    return context.paramValues.has(key) ? context.paramValues.get(key) : unknownValue;
  }
  for (const scope of [...chain, -1]) {
    const declaration = lastDeclaration(context.declarations, name, scope, context.offset);
    if (declaration === null) continue;
    if (context.stack.has(declaration.rhsStart)) return unknownValue;
    context.stack.add(declaration.rhsStart);
    const value = evaluateExpression(declaration.text, { ...context, offset: declaration.index });
    context.stack.delete(declaration.rhsStart);
    return value;
  }
  return unknownValue;
}

/**
 * The value of a member expression.
 * @param chain - the identifier chain, e.g. `['result', 'machine', 'root']`.
 * @param context - the evaluation context.
 * @returns {object} the value.
 */
function evaluateMember(chain, context) {
  if (chain[0] === 'process' && chain[1] === 'env' && chain.length === 3) return symbolValue('env');
  let value = evaluateIdentifier(chain[0], context);
  for (let index = 1; index < chain.length; index += 1) value = memberValue(value, chain[index]);
  return value;
}

/**
 * The value of a function call, for the functions a destination is written
 * with. An unknown callee is unknown: the check never guesses a destination.
 * @param callee - the callee expression.
 * @param argumentTexts - the argument expressions, as written.
 * @param context - the evaluation context.
 * @returns {object} the call's value.
 */
function evaluateCall(callee, argumentTexts, context) {
  const localName = (callee.includes('.') ? callee.split('.').pop() : callee).trim();
  const name = callee.includes('.') ? localName : (context.aliases.get(localName) ?? localName);
  const values = () => argumentTexts.map(text => evaluateExpression(text, context));
  switch (name) {
    case 'join':
      return joinValues(values());
    case 'resolve':
      return resolveValues(values());
    case 'dirname':
      return dirnameValue(values()[0] ?? unknownValue);
    case 'basename':
      return unknownValue;
    case 'fileURLToPath':
      return fileUrlValue(values()[0] ?? unknownValue);
    case 'tmpdir':
      return symbolValue('temp');
    case 'homedir':
      return symbolValue('home');
    case SAMPLING_FUNCTION:
      return { kind: 'bench' };
    default:
      return unknownValue;
  }
}

/**
 * The value of an expression, restricted to the shapes a destination is
 * written in. Anything else is unknown rather than assumed safe.
 * @param text - the expression text.
 * @param context - the evaluation context.
 * @returns {object} the expression's value.
 */
function evaluateExpression(text, context) {
  let expression = text.trim();
  if (expression === '') return unknownValue;
  expression = stripOuterParens(expression);
  if (expression === '') return unknownValue;
  if (topLevelIndex(expression, ['?']) !== null) return unknownValue;
  if (topLevelIndex(expression, ['||', '&&']) !== null) return unknownValue;
  const plus = topLevelIndex(expression, ['+']);
  if (plus !== null) {
    return concatenate(
      evaluateExpression(expression.slice(0, plus.index), context),
      evaluateExpression(expression.slice(plus.index + 1), context),
    );
  }
  if (/^await\b/.test(expression)) return evaluateExpression(expression.slice(5), context);
  const literal = readWholeString(expression);
  if (literal !== null) return stringValue(literal);
  if (expression.startsWith('`')) return templateValue(expression);
  if (expression === 'import.meta.url') return stringValue(pathToFileURL(context.filePath).href);
  if (expression === 'import.meta.filename') return stringValue(context.filePath);
  if (expression === 'import.meta.dirname') return pathValue(splitSegments(dirname(context.filePath)));
  if (expression.endsWith(')')) {
    const open = openParenOfFinalClose(expression);
    if (open > 0) {
      const callee = expression.slice(0, open).trim();
      if (/^[A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)*$/.test(callee)) {
        return evaluateCall(callee, splitArguments(expression.slice(open + 1, -1)), context);
      }
    }
  }
  if (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(expression)) {
    return evaluateMember(expression.split('.'), context);
  }
  return unknownValue;
}

/**
 * The value of a template literal with no substitution.
 * @param text - the template text.
 * @returns {object} the string value or unknown.
 */
function templateValue(text) {
  if (!text.startsWith('`') || !text.endsWith('`')) return unknownValue;
  const inner = text.slice(1, -1);
  if (inner.includes('${')) return unknownValue;
  return stringValue(inner);
}

/**
 * Merge the values one parameter received at its call sites. One distinct value
 * is used; more than one is unknown, because the check will not pick one.
 * @param values - the values the call sites passed.
 * @returns {object|null} the merged value, or null when there were no calls.
 */
function mergeValues(values) {
  if (values.length === 0) return null;
  const distinct = new Map();
  for (const value of values) distinct.set(JSON.stringify(value), value);
  if (distinct.size === 1) return distinct.values().next().value;
  return unknownValue;
}

/**
 * The values a function's parameters receive, computed from the file's own call
 * sites. This is what lets `function discard(machine) { rmSync(machine.root) }`
 * be judged at `discard(result.machine)`.
 * @param source - the file's text.
 * @param masked - the file's code-only text.
 * @param functions - the declarations from `functionDeclarations`.
 * @param declarations - the bindings from `readDeclarations`.
 * @param aliases - the map from `importAliases`.
 * @param filePath - the file's path.
 * @returns {Map<string, object>} `functionIndex:paramName` to its value.
 */
function computeParamValues(source, masked, functions, declarations, aliases, filePath) {
  const paramValues = new Map();
  for (let pass = 0; pass < 4; pass += 1) {
    for (let index = 0; index < functions.length; index += 1) {
      const fn = functions[index];
      if (fn.params.length === 0) continue;
      const collected = fn.params.map(() => []);
      for (const site of callSites(masked, callPattern(fn.name, false))) {
        const argumentTexts = splitArguments(source.slice(site.open + 1, site.close));
        for (let parameter = 0; parameter < fn.params.length && parameter < argumentTexts.length; parameter += 1) {
          const context = {
            filePath,
            source,
            masked,
            offset: site.open,
            functions,
            declarations,
            paramValues,
            aliases,
            stack: new Set(),
          };
          collected[parameter].push(evaluateExpression(argumentTexts[parameter], context));
        }
      }
      for (let parameter = 0; parameter < fn.params.length; parameter += 1) {
        const merged = mergeValues(collected[parameter]);
        if (merged !== null) paramValues.set(String(index) + ':' + fn.params[parameter], merged);
      }
    }
  }
  return paramValues;
}

/**
 * The child_process loaders a file uses without an import statement.
 * @param source - the file's text.
 * @param masked - the file's code-only text.
 * @param imports - the bindings from `readImports`.
 * @param declarations - the bindings from `readDeclarations`.
 * @returns {{offset: number, how: string, specifier: string}[]} the loaders of child_process.
 */
function readProcessLoaders(source, masked, imports, declarations) {
  const loaders = [];
  const seen = new Set();
  const record = (offset, how, specifier) => {
    if (seen.has(offset)) return;
    seen.add(offset);
    loaders.push({ offset, how, specifier });
  };
  const builtinPattern = /(?<![\w$])(?:[A-Za-z_$][\w$]*\s*\.\s*)?getBuiltinModule\s*\(\s*(['"])([^'"\n]+)\1/g;
  let match = builtinPattern.exec(source);
  while (match !== null) {
    if (masked[match.index] !== ' ') record(match.index, 'getBuiltinModule', match[2]);
    match = builtinPattern.exec(source);
  }
  const requireLike = new Set(['require']);
  for (const binding of imports) {
    if (binding.imported === 'createRequire' || binding.imported === 'require') requireLike.add(binding.local);
  }
  // A local assigned from a require-like call is require-like too:
  // `const load = createRequire(import.meta.url); const cp = load('node:child_process')`.
  let extended = true;
  while (extended) {
    extended = false;
    for (const declaration of declarations) {
      if (requireLike.has(declaration.name)) continue;
      const callee = /^\s*([A-Za-z_$][\w$]*)\s*\(/.exec(declaration.text);
      if (callee === null || !requireLike.has(callee[1])) continue;
      requireLike.add(declaration.name);
      extended = true;
    }
  }
  const requirePattern = new RegExp(
    '(?<![\\w$.])(?:' + [...requireLike].map(escapeRegExp).join('|') + ')\\s*\\(\\s*([\'"])([^\'"\\n]+)\\1\\s*\\)',
    'g',
  );
  match = requirePattern.exec(source);
  while (match !== null) {
    if (masked[match.index] !== ' ') record(match.index, 'require', match[2]);
    match = requirePattern.exec(source);
  }
  const chainedPattern = /(?<![\w$.])createRequire\s*\([^)]*\)\s*\(\s*(['"])([^'"\n]+)\1/g;
  match = chainedPattern.exec(source);
  while (match !== null) {
    if (masked[match.index] !== ' ') record(match.index, 'createRequire', match[2]);
    match = chainedPattern.exec(source);
  }
  return loaders.filter(loader => /^(?:node:)?child_process$/.test(loader.specifier));
}

/**
 * Escape a string for use in a regular expression.
 * @param text - the literal text.
 * @returns {string} the escaped text.
 */
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The local names a file binds to a child_process module, so a receiver-form
 * call on one of them is a process call: a namespace import, or a binding whose
 * initializer loads `child_process`.
 * @param source - the file's text.
 * @param imports - the bindings from `readImports`.
 * @param declarations - the bindings from `readDeclarations`.
 * @returns {Set<string>} the receiver names.
 */
function readProcessReceivers(source, imports, declarations) {
  const receivers = new Set();
  for (const binding of imports) {
    if (/^(?:node:)?child_process$/.test(binding.specifier) && binding.imported === '*') receivers.add(binding.local);
  }
  for (const declaration of declarations) {
    const text = source.slice(declaration.rhsStart, declaration.rhsEnd);
    if (/['"](?:node:)?child_process['"]/.test(text)) receivers.add(declaration.name);
  }
  return receivers;
}

/**
 * Where a destination resolves to, and whether that is permitted.
 * @param value - the evaluated destination.
 * @param purpose - `write` (a file or directory the model creates) or `delete`.
 * @returns {{ok: boolean, category: string, resolved: string, why: string, reason: string}} the verdict.
 */
function classifyDestination(value, purpose) {
  const resolved = displayPath(value);
  if (value.kind !== 'path' || value.parts.length === 0) {
    return { ok: false, category: 'unresolved', resolved, why: 'not an expression this check can resolve', reason: '' };
  }
  const head = value.parts[0];
  if (head !== null && typeof head === 'object') {
    if (head.sym === 'scratch') {
      return { ok: true, category: 'scratch', resolved, why: '', reason: 'the scratch root takeSample returned' };
    }
    if (head.sym === 'temp') {
      return { ok: false, category: 'temporary', resolved, why: 'under the temporary directory', reason: '' };
    }
    if (head.sym === 'home') {
      return { ok: false, category: 'home', resolved, why: "under the user's home", reason: '' };
    }
    if (head.sym === 'env') {
      return { ok: false, category: 'environment', resolved, why: 'an environment-provided path', reason: '' };
    }
    return { ok: false, category: 'unresolved', resolved, why: 'not an expression this check can resolve', reason: '' };
  }
  if (head === '') {
    if (hasPrefix(value.parts, generatedParts)) {
      if (purpose === 'delete') {
        return { ok: false, category: 'generated', resolved, why: 'under testing/generated, which no harness owns to remove', reason: '' };
      }
      return { ok: true, category: 'generated', resolved, why: '', reason: "under testing/generated, the model's own artifact" };
    }
    return { ok: false, category: 'outside', resolved, why: 'outside testing/generated and outside the scratch root takeSample returned', reason: '' };
  }
  return { ok: false, category: 'relative', resolved, why: 'a relative path, not testing/generated or the scratch root takeSample returned', reason: '' };
}

/**
 * Whether a path's parts start with the given parts.
 * @param parts - the path's parts.
 * @param prefix - the required prefix.
 * @returns {boolean} true when the prefix matches and the path is not shorter.
 */
function hasPrefix(parts, prefix) {
  if (parts.length < prefix.length) return false;
  for (let index = 0; index < prefix.length; index += 1) {
    if (parts[index] !== prefix[index]) return false;
  }
  return true;
}

/**
 * Render a destination for a message: a resolved absolute or repository
 * relative path, a symbolic root, or `*` for a part the check could not resolve.
 * @param value - the evaluated destination.
 * @returns {string} the rendered destination.
 */
function displayPath(value) {
  if (value.kind !== 'path' || value.parts.length === 0) return 'the expression this check cannot resolve';
  const render = parts => parts.map(part => (part !== null && typeof part === 'object' ? '*' : part)).join('/');
  const head = value.parts[0];
  if (head !== null && typeof head === 'object') {
    const suffix = value.parts.length === 1 ? '' : '/' + render(value.parts.slice(1));
    if (head.sym === 'scratch') return (head.of === 'home' ? 'machine.home' : 'machine.root') + suffix;
    if (head.sym === 'temp') return '$TMPDIR' + suffix;
    if (head.sym === 'home') return '~' + suffix;
    if (head.sym === 'env') return '$ENV' + suffix;
    return '*' + suffix;
  }
  const text = render(value.parts);
  if (head === '') {
    if (text === repositoryRoot) return '.';
    if (text.startsWith(repositoryRoot + '/')) return text.slice(repositoryRoot.length + 1);
  }
  return text;
}

/**
 * Inspect one harness: every call that would build a fixture of its own, every
 * import of a bench-internal module, and whether its sampling goes through the
 * bench entry.
 * @param filePath - the harness's absolute path.
 * @param samplingName - the bench's exported sampling function name.
 * @returns {object} the file's record: violations, checked destinations, calls.
 */
function inspectHarness(filePath, samplingName) {
  const source = readFileSync(filePath, 'utf8');
  const masked = maskSource(source);
  const starts = lineStartsOf(source);
  const file = relPath(filePath);
  const violations = [];
  const destinationChecks = [];
  const record = { file, lines: 0, violations, destinationChecks, samplingCalls: 0 };
  record.lines = source.endsWith('\n') ? source.split('\n').length - 1 : source.split('\n').length;

  const add = (offset, message) => {
    violations.push({ file, line: lineAt(starts, offset), message });
  };

  const imports = readImports(source, masked, filePath);
  const aliases = importAliases(imports);
  const functions = functionDeclarations(masked);
  const declarations = readDeclarations(source, masked, functions);
  const paramValues = computeParamValues(source, masked, functions, declarations, aliases, filePath);
  const processReceivers = readProcessReceivers(source, imports, declarations);

  const evaluation = {
    filePath,
    source,
    masked,
    offset: 0,
    functions,
    declarations,
    paramValues,
    aliases,
    stack: new Set(),
  };

  for (const binding of imports) {
    if (/^(?:node:)?child_process$/.test(binding.specifier)) {
      add(binding.offset, 'imports ' + JSON.stringify(binding.specifier) + ' to start or stop the application itself');
    }
    if (binding.resolved !== null && isForbiddenBenchImport(binding.resolved)) {
      add(
        binding.offset,
        'imports ' + relPath(binding.resolved) + ' directly; a flow harness may import only ' + samplingName +
          ' from testing/bench/index.mjs (and lib/bundled-manifest.mjs for the declared set)',
      );
    }
  }
  const dynamicImport = /(?:import|require)\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g;
  let dynamicMatch = dynamicImport.exec(source);
  while (dynamicMatch !== null) {
    const start = dynamicMatch.index;
    const specifier = dynamicMatch[2];
    if (masked[start] !== ' ') {
      if (/^(?:node:)?child_process$/.test(specifier)) {
        add(start, 'loads ' + JSON.stringify(specifier) + ' to start or stop the application itself');
      }
      const resolved = resolveSpecifier(filePath, specifier);
      if (resolved !== null && isForbiddenBenchImport(resolved)) {
        add(
          start,
          'imports ' + relPath(resolved) + ' directly; a flow harness may import only ' + samplingName +
            ' from testing/bench/index.mjs (and lib/bundled-manifest.mjs for the declared set)',
        );
      }
    }
    dynamicMatch = dynamicImport.exec(source);
  }
  for (const loader of readProcessLoaders(source, masked, imports, declarations)) {
    add(
      loader.offset,
      'loads ' + JSON.stringify(loader.specifier) + ' through ' + loader.how +
        ' instead of an import, then starts or stops the application itself',
    );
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

  for (const entry of expandedNames(SCRATCH_CALLS, aliases)) {
    for (const site of callSites(masked, callPattern(entry.name, true))) {
      add(site.index, 'creates a scratch directory: ' + callText(source, site));
    }
  }

  for (const entry of expandedNames(DIRECTORY_CALLS, aliases)) {
    for (const site of callSites(masked, callPattern(entry.name, true))) {
      const argument = firstArgument(masked, site.open, site.close);
      const value = evaluateExpression(source.slice(argument.start, argument.end), { ...evaluation, offset: site.index });
      const verdict = classifyDestination(value, 'write');
      if (verdict.ok) {
        destinationChecks.push({
          line: lineAt(starts, site.index),
          kind: 'mkdir',
          call: callText(source, site),
          resolved: verdict.resolved,
          reason: verdict.reason,
        });
        continue;
      }
      const what = verdict.category === 'temporary' ? 'creates a scratch directory' : 'fabricates a plugin set';
      add(site.index, what + ': ' + callText(source, site) + ' (destination ' + verdict.resolved + ' is ' + verdict.why + ')');
    }
  }

  for (const entry of expandedNames(PROCESS_CALLS, aliases)) {
    for (const site of callSites(masked, callPattern(entry.name, true))) {
      const receiver = receiverOf(masked, site);
      if (receiver !== '' && EXEC_CALLS.has(entry.canonical) && !processReceivers.has(receiver)) continue;
      add(site.index, 'starts or stops the application: ' + callText(source, site));
    }
  }
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    const match = new RegExp('(?<![\\w$])' + signal + '(?![\\w$])').exec(masked);
    if (match !== null) add(match.index, 'signals the application: ' + signal);
  }

  for (const entry of expandedNames(WRITE_CALLS, aliases)) {
    for (const site of callSites(masked, callPattern(entry.name, true))) {
      const argument = firstArgument(masked, site.open, site.close);
      const value = evaluateExpression(source.slice(argument.start, argument.end), { ...evaluation, offset: site.index });
      const verdict = classifyDestination(value, 'write');
      if (verdict.ok) {
        destinationChecks.push({
          line: lineAt(starts, site.index),
          kind: 'write',
          call: callText(source, site),
          resolved: verdict.resolved,
          reason: verdict.reason,
        });
        continue;
      }
      add(site.index, 'fabricates a plugin set: ' + callText(source, site) + ' (destination ' + verdict.resolved + ' is ' + verdict.why + ')');
    }
  }

  for (const entry of expandedNames(DELETE_CALLS, aliases)) {
    for (const site of callSites(masked, callPattern(entry.name, true))) {
      const argument = firstArgument(masked, site.open, site.close);
      const value = evaluateExpression(source.slice(argument.start, argument.end), { ...evaluation, offset: site.index });
      const verdict = classifyDestination(value, 'delete');
      if (verdict.ok) {
        destinationChecks.push({
          line: lineAt(starts, site.index),
          kind: 'rm',
          call: callText(source, site),
          resolved: verdict.resolved,
          reason: verdict.reason,
        });
        continue;
      }
      add(
        site.index,
        'removes a path outside the scratch root takeSample returned: ' + callText(source, site) +
          ' (destination ' + verdict.resolved + ' is ' + verdict.why + ')',
      );
    }
  }

  destinationChecks.sort((left, right) => left.line - right.line || left.kind.localeCompare(right.kind));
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

  for (const id of FLOW_IDS) {
    const harness = new RegExp('^' + id + '\\.harness\\.[^.]+$');
    if (records.some(record => harness.test(record.file.split('/').pop()))) continue;
    violations.push({
      file: relPath(flowsDirectory),
      line: 1,
      message: 'the contract names flow ' + id + ', but no ' + id + '.harness.* was read: the seven identities are ' +
        FLOW_IDS.join(', ') + ', not a count',
    });
  }

  console.log(label + ' REQ-A-C-3 - every flow model samples through the shared bench; no harness builds its own fixture');
  console.log(
    label + ' bench entry ' + relPath(benchEntryPath) + ' exports the sampling function ' + SAMPLING_FUNCTION +
      '; its other exports are: ' + (readValueExports(benchSource).join(', ') || '(none)'),
  );
  console.log(
    label + ' the contract names seven flows: ' + FLOW_IDS.join(', ') +
      '; a destination is judged by where it resolves, not by what it is called',
  );
  for (const record of records) {
    if (record.violations.length > 0) continue;
    console.log(
      '  ok    ' + record.file + '  ' + String(record.lines) + ' lines  ' + SAMPLING_FUNCTION + ' calls: ' +
        String(record.samplingCalls) + '  destinations checked: ' + String(record.destinationChecks.length),
    );
    for (const check of record.destinationChecks) {
      console.log(
        '        checked  ' + record.file + ':' + String(check.line) + '  ' + check.kind + '  ' +
          check.resolved + '  (' + check.reason + ')',
      );
    }
  }
  for (const violation of violations) {
    console.log('  FAIL  ' + violation.file + ':' + String(violation.line) + '  ' + violation.message);
  }

  const failing = new Set(violations.map(violation => violation.file)).size;
  console.log(
    label + ' read ' + String(records.length) + ' harnesses: ' +
      (records.map(record => record.file.replace(/^.*\//, '')).join(', ') || '(none)'),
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
