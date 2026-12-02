#!/usr/bin/env node
/**
 * Check that the terminal entry does exactly two jobs.
 *
 * `REQ-A-C-2` (amended by A4-3): the startup shell does two things — one
 * bundled sync and one handover to a profile — and never starts the application
 * itself. `bin/uniterra` is a shell script, so counting command lines would
 * count the shebang, the comments, the self-path resolution, the refusal and
 * the closing `exit` alike. The rule is about what runs, so this check
 * tokenizes the script and judges the commands that do work:
 *
 *   - one bundled sync: `node <...>/scripts/install-uniterra.mjs`, once, and it
 *     must come before the handover on every execution path (a sync placed
 *     after the handover is never reached);
 *   - the handover: an `exec` of the harness launcher (`dsh`), exactly once per
 *     execution path, selecting a profile with `--profile <name>` or
 *     `--profile=<name>`; the name must be one that `profiles/*` actually
 *     carries, literally or through a variable assigned a literal;
 *   - the home the product owns: one `DSH_HOME=${DSH_HOME:-<dir>}` declaration,
 *     exported ahead of the sync, whose default is not `~/.dsh`. `dsh` resolves
 *     `$DSH_HOME` first, so without it every write of a run lands in the home an
 *     independently installed dsh owns (`home-isolation`);
 *   - the only environment change: exactly one assignment whose value prefixes
 *     PATH with the declared home's environment entry
 *     (`<home-variable>/runtime/bin:$PATH`), after the bundled sync and before
 *     the handover, under an `[ -x <home-variable>/runtime/bin/node ]` test on
 *     the same `if` — a prefix on a home with no environment would put a
 *     missing node first on every start (`environment-prefix`), and a prefix in
 *     the wrong place either never runs or runs too early
 *     (`environment-prefix-order`);
 *   - shell state, self-location and refusal commands (`set`, `[`, `readlink`,
 *     `cd`, `pwd`, `echo`, `exit`, ...): not a job, so they are tolerated.
 *     `command`/`builtin` are plumbing only when they wrap plumbing: their
 *     inner command is judged as if it stood alone, and `trap`'s action is
 *     judged as a command, because both run what they name.
 *
 * Anything else is a violation reported with its line number: another program
 * launched before the handover (the application itself) or any other command
 * doing a job the shell does not own. Mutually exclusive arms (`case` patterns,
 * the branches of an `if`) each count once, because only one of them runs;
 * sequential statements add up.
 *
 * The shell is the executable the manifest declares: the path is read from
 * `package.json`'s `bin.uniterra` and must be `bin/uniterra`, so repointing the
 * declaration cannot move the check off the script the launcher runs. The path
 * is resolved from this script's own location, never from the working
 * directory, so the check is independent of where the repository sits.
 * Comments, the shebang and heredoc bodies are data, not commands.
 *
 *   node scripts/check-shell-handover.mjs    # exit 0 only when the shell
 *                                            # does exactly the two jobs
 *
 * See docs/history/decisions.md (D018 — the shell syncs, then hands over).
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const launcher = 'dsh';
const installerName = 'install-uniterra.mjs';
const declaredBin = 'bin/uniterra';
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const packagePath = resolve(repoRoot, 'package.json');
const profilesPath = resolve(repoRoot, 'profiles');
const shellPath = resolve(repoRoot, declaredBin);
const displayPath = declaredBin;

// A command that only manipulates the shell or points at itself. The refusal
// line and the self-path walk live here; none of these starts anything.
const plumbingCommands = new Set([
  'set', 'unset', 'shift', 'export', 'local', 'readonly', 'declare', 'typeset',
  ':', 'true', 'false', 'test', '[', '[[', ']]',
  'echo', 'printf', 'exit', 'return', 'break', 'continue',
  'readlink', 'realpath', 'dirname', 'basename', 'cd', 'pwd',
  'command', 'builtin', 'type', 'hash', 'trap', 'umask',
]);

// Programs that start the product or a second job by themselves.
const applicationStarters = new Set([
  'npx', 'npm', 'pnpm', 'yarn', 'bun', 'deno', 'electron',
  'sh', 'bash', 'zsh', 'dash', 'python', 'python3', 'osascript', 'open',
]);

const controlKeywords = new Set([
  'if', 'then', 'elif', 'else', 'fi',
  'case', 'in', 'esac',
  'while', 'until', 'for', 'select', 'do', 'done',
  'function', 'time', '!', '{', '}',
]);

const assignmentPattern = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/;
const bareProfilePattern = /^[A-Za-z0-9][A-Za-z0-9@._/-]*$/;
const profileVariablePattern = /^\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?$/;

// The home the product owns is part of the rule, not an incidental command.
// `dsh` resolves `$DSH_HOME` first, so a shell that supplies none installs into
// and boots from `~/.dsh` — the home an independently installed dsh owns. The
// shell therefore states one home, exports it so the installer's child and the
// launcher read the same value, and leaves a caller free to override it.
const homeVariable = 'DSH_HOME';
const harnessHomeDirName = '.dsh';
const homeDefaultPattern = /^\$\{DSH_HOME:-((?:~|\$\{?HOME\}?)(?:\/([^/$]+)))}$/;
const homeDeclarations = [];
const homeExports = [];

// `REQ-A-C-2`'s other half: the home's environment reaches the launcher through
// one PATH prefix, and that prefix is the shell's only environment change. The
// entry directory is the layout the shell repeats (the runtime bundle owns it
// otherwise), so the value must be derived from the declared home variable —
// never a second hard-coded home — and it must sit behind the shell's own PATH.
const environmentBinPath = 'runtime/bin';
const environmentPrefixPattern = new RegExp(
  '^\\$(?:\\{)?' + homeVariable + '(?:\\})?/runtime/bin:\\$(?:\\{)?PATH(?:\\})?$',
);
const environmentNodePattern = new RegExp('^\\$(?:\\{)?' + homeVariable + '(?:\\})?/runtime/bin/node$');
const pathAssignments = [];
let pendingGuard = null;

/**
 * Judge the shell's home declaration against the rule above.
 * @param installers - the bundled sync calls, in source order.
 */
function judgeHome(installers) {
  const declaration = homeDeclarations[0];
  if (declaration === undefined) {
    violation(
      0,
      'home-isolation',
      'the shell sets no ' + homeVariable + ', so `dsh` would install into and boot from ~/' + harnessHomeDirName +
        ' — the home an independently installed dsh owns',
    );
    return;
  }
  const match = homeDefaultPattern.exec(declaration.value);
  if (match === null) {
    violation(
      declaration.line,
      'home-isolation',
      '`' + declaration.text + '` is not `${' + homeVariable + ':-<dir>}`, so a caller could not point the product at another home',
    );
  } else if (match[2] === harnessHomeDirName) {
    violation(
      declaration.line,
      'home-isolation',
      '`' + declaration.text + '` names ~/' + harnessHomeDirName + ' — the home an independently installed dsh owns',
    );
  }
  for (const extra of homeDeclarations.slice(1)) {
    violation(
      extra.line,
      'home-isolation',
      '`' + extra.text + '` is a second ' + homeVariable + ' declaration; the shell states its home once',
    );
  }
  if (homeExports.length === 0) {
    violation(
      declaration.line,
      'home-isolation',
      '`' + declaration.text + '` is never exported, so the installer and the launcher would keep the default home',
    );
  } else if (installers.length > 0 && homeExports[0].line > installers[0].line) {
    violation(
      homeExports[0].line,
      'home-isolation',
      '`' + homeExports[0].text + '` is exported after the bundled sync on line ' + installers[0].line +
        ', so the installer would resolve the home on its own',
    );
  }
}

/**
 * The `[ -x <home>/runtime/bin/node ]` test that a condition carries, or null.
 * The test is the whole judgement that a home carries an environment; the shell
 * must not prefix a home whose node is not executable.
 * @param words - the words between `if`/`elif`/`while` and the block.
 * @returns {{ line: number, operand: string } | null} the guard, or null.
 */
function guardOfCondition(words) {
  for (let index = 0; index < words.length - 1; index += 1) {
    if (words[index].value !== '-x') continue;
    const operand = words[index + 1].value;
    if (!environmentNodePattern.test(operand)) continue;
    return { line: words[0].line, operand };
  }
  return null;
}

/**
 * Judge the shell's one environment change against the rule above.
 * @param installers - the bundled sync calls, in source order.
 * @param handovers - the handover calls, in source order.
 */
function judgeEnvironmentPrefix(installers, handovers) {
  const environmentEntries = pathAssignments.filter(assignment => assignment.value.includes(environmentBinPath));
  if (environmentEntries.length === 0) {
    violation(
      0,
      'environment-prefix',
      'the shell never puts the home environment on PATH (`<' + homeVariable +
        '>/' + environmentBinPath + ':$PATH`), so after the first start every child still runs on the machine\'s node',
    );
    return;
  }
  for (const extra of environmentEntries.slice(1)) {
    violation(
      extra.line,
      'environment-prefix',
      '`' + extra.text + '` is a second environment PATH entry; the shell makes the environment change once',
    );
  }
  for (const other of pathAssignments) {
    if (environmentEntries.includes(other)) continue;
    violation(
      other.line,
      'environment-prefix',
      '`' + other.text + '` changes PATH to something that is not the home environment\'s bin directory; the environment change is the home\'s prefix alone',
    );
  }
  const entry = environmentEntries[0];
  if (!environmentPrefixPattern.test(entry.value)) {
    violation(
      entry.line,
      'environment-prefix',
      '`' + entry.text + '` is not `<home-variable>/' + environmentBinPath + ':$PATH`, so the entry is not derived from the declared home or does not keep the shell\'s own PATH behind it',
    );
  }
  if (entry.guard === null) {
    violation(
      entry.line,
      'environment-prefix',
      '`' + entry.text + '` is not guarded; it must run only when the environment\'s node is executable (`[ -x <home-variable>/' +
        environmentBinPath + '/node ]`)',
    );
  }
  if (installers.length > 0 && entry.line < installers[0].line) {
    violation(
      entry.line,
      'environment-prefix-order',
      '`' + entry.text + '` sits before the bundled sync on line ' + installers[0].line +
        '; the first start must hand over on the node it began with',
    );
  }
  if (handovers.length > 0) {
    const firstHandover = Math.min(...handovers.map(handover => handover.line));
    if (entry.line > firstHandover) {
      violation(
        entry.line,
        'environment-prefix-order',
        '`' + entry.text + '` sits after the handover on line ' + firstHandover + ', so it never runs on that path',
      );
    }
  }
}

const commands = [];
const violations = [];
const scannedWords = new WeakSet();
const profileNames = new Map();
let existingProfiles = new Set();
const scopeStack = [];

function fail(message) {
  console.error('[shell-handover] ' + message);
  process.exit(1);
}

function violation(line, kind, message) {
  violations.push({ line, kind, message });
}

function topScope() {
  return scopeStack[scopeStack.length - 1];
}

function currentBranch() {
  const scope = topScope();
  return scope.branches[scope.currentIndex];
}

function pushEntry(entry) {
  currentBranch().push(entry);
}

function openBlock(kind, line) {
  const block = { kind, line, branches: [[]], currentIndex: 0, entries: true };
  if (pendingGuard !== null) {
    // The condition just read was an `[ -x … ]` test; the block it opens is the
    // one that may carry the environment's PATH entry.
    block.guard = pendingGuard;
    pendingGuard = null;
  }
  pushEntry(block);
  scopeStack.push(block);
}

function nextBranch() {
  const scope = topScope();
  const branch = scope.branches[scope.currentIndex];
  if (scope.kind === 'case' && branch.length === 0 && scope.currentIndex === 0) return;
  scope.branches.push([]);
  scope.currentIndex = scope.branches.length - 1;
}

function closeBlock(kind, line) {
  if (scopeStack.length === 1) {
    violation(line, 'unbalanced', '`' + kind + '` closes a block that was never opened');
    return;
  }
  const scope = topScope();
  if (scope.kind !== kind) {
    violation(line, 'unbalanced', '`' + kind + '` closes a `' + scope.kind + '` block opened on line ' + scope.line);
    scopeStack.pop();
    return;
  }
  scopeStack.pop();
}

function isLauncher(value) {
  return value === launcher || value.endsWith('/' + launcher);
}

function isInstaller(value) {
  return value === installerName || value.endsWith('/' + installerName);
}

function basename(value) {
  const segments = value.split('/');
  return segments[segments.length - 1];
}

function isAssignment(value) {
  return assignmentPattern.test(value);
}

function recordAssignment(value, line) {
  const match = assignmentPattern.exec(value);
  if (match === null) return;
  if (match[1] === homeVariable) homeDeclarations.push({ value: match[2], text: value, line });
  if (match[1] === 'PATH') {
    const scope = topScope();
    pathAssignments.push({ value: match[2], text: value, line, guard: scope.guard ?? null });
  }
  if (bareProfilePattern.test(match[2])) profileNames.set(match[1], match[2]);
}

function resolveProfileName(value) {
  const variable = profileVariablePattern.exec(value);
  if (variable === null) return value;
  return profileNames.get(variable[1]);
}

function isProfileName(value) {
  const resolved = resolveProfileName(value);
  return resolved !== undefined && existingProfiles.has(resolved);
}

function readExistingProfiles() {
  if (!existsSync(profilesPath)) return new Set();
  return new Set(
    readdirSync(profilesPath, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name),
  );
}

function binEntryLine(source) {
  const lines = source.split('\n');
  let inBin = false;
  for (let index = 0; index < lines.length; index += 1) {
    if (/"bin"\s*:/.test(lines[index])) inBin = true;
    if (inBin && /"uniterra"\s*:/.test(lines[index])) return index + 1;
  }
  return 0;
}

// The rule's scope is the executable, so the executable is whatever the
// manifest declares — and the declaration must name the file this check reads.
// Repointing `bin.uniterra` at a launching copy was a way to keep the check
// green while changing what `uniterra` runs.
function checkDeclaredBin() {
  let source = '';
  try {
    source = readFileSync(packagePath, 'utf8');
  } catch {
    fail('package.json is missing at ' + packagePath);
  }
  let manifest;
  try {
    manifest = JSON.parse(source);
  } catch (error) {
    fail('package.json is not valid JSON at ' + packagePath + ': ' + error.message);
  }
  const bin = manifest !== null && typeof manifest === 'object' ? manifest.bin : undefined;
  const declared = bin !== null && typeof bin === 'object' ? bin.uniterra : undefined;
  if (declared !== declaredBin) {
    const actual = typeof declared === 'string' ? '`' + declared + '`' : 'no `bin.uniterra` entry';
    const line = binEntryLine(source);
    const where = line > 0 ? 'package.json:' + line : 'package.json';
    fail(
      where +
        ': the manifest declares ' +
        actual +
        ' as the `uniterra` executable, not `' +
        declaredBin +
        '`; the shell this check reads is the executable the manifest declares',
    );
  }
}

function statementText(words) {
  return words.map(word => word.raw).join(' ');
}

function isRedirection(raw) {
  return /^\d*(?:>>?|<|<<-?|>&|&>)/.test(raw);
}

function stripRedirections(words) {
  const kept = [];
  for (let index = 0; index < words.length; index += 1) {
    if (isRedirection(words[index].raw)) {
      // A bare operator keeps its operand, which is not a command word.
      if (/^\d*(?:>>?|<|<<-?|>&|&>)$/.test(words[index].raw)) index += 1;
      continue;
    }
    kept.push(words[index]);
  }
  return kept;
}

function readSubstitution(text, start) {
  let depth = 1;
  let index = start + 2;
  let quote = null;
  let escaped = false;
  while (index < text.length) {
    const char = text[index];
    if (escaped) {
      escaped = false;
      index += 1;
      continue;
    }
    if (quote === "'") {
      if (char === "'") quote = null;
      index += 1;
      continue;
    }
    if (quote === '"') {
      if (char === '\\') {
        escaped = true;
        index += 1;
        continue;
      }
      if (char === '"') quote = null;
      index += 1;
      continue;
    }
    if (char === '\\') {
      escaped = true;
      index += 1;
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      index += 1;
      continue;
    }
    if (char === '(') {
      depth += 1;
      index += 1;
      continue;
    }
    if (char === ')') {
      depth -= 1;
      if (depth === 0) return { inner: text.slice(start + 2, index), end: index + 1 };
      index += 1;
      continue;
    }
    index += 1;
  }
  return { inner: text.slice(start + 2), end: text.length };
}

function readBackticks(text, start) {
  let index = start + 1;
  let content = '';
  while (index < text.length) {
    const char = text[index];
    if (char === '\\') {
      content += text[index + 1] ?? '';
      index += 2;
      continue;
    }
    if (char === '`') return { inner: content, end: index + 1 };
    content += char;
    index += 1;
  }
  return { inner: content, end: text.length };
}

function tokenize(text) {
  const tokens = [];
  let word = null;
  const startWord = () => {
    if (word === null) word = { type: 'word', raw: '', value: '', subs: [] };
  };
  const endWord = () => {
    if (word !== null) {
      tokens.push(word);
      word = null;
    }
  };
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === '\\') {
      startWord();
      const next = text[index + 1];
      if (next === undefined) {
        word.raw += char;
        word.value += char;
        index += 1;
        continue;
      }
      word.raw += char + next;
      word.value += next;
      index += 2;
      continue;
    }
    if (char === "'") {
      startWord();
      let cursor = index + 1;
      let content = '';
      while (cursor < text.length && text[cursor] !== "'") {
        content += text[cursor];
        cursor += 1;
      }
      word.raw += "'" + content + "'";
      word.value += content;
      index = cursor < text.length ? cursor + 1 : cursor;
      continue;
    }
    if (char === '"') {
      startWord();
      let cursor = index + 1;
      const start = cursor;
      while (cursor < text.length) {
        const inner = text[cursor];
        if (inner === '\\') {
          const next = text[cursor + 1];
          if (next === '\\' || next === '"' || next === '$' || next === '`') {
            word.value += next;
            cursor += 2;
            continue;
          }
          word.value += inner;
          cursor += 1;
          continue;
        }
        if (inner === '"') {
          cursor += 1;
          break;
        }
        if (inner === '`') {
          const substitution = readBackticks(text, cursor);
          word.subs.push(substitution.inner);
          word.value += text.slice(cursor, substitution.end);
          cursor = substitution.end;
          continue;
        }
        if (inner === '$' && text[cursor + 1] === '(') {
          const substitution = readSubstitution(text, cursor);
          word.subs.push(substitution.inner);
          word.value += text.slice(cursor, substitution.end);
          cursor = substitution.end;
          continue;
        }
        word.value += inner;
        cursor += 1;
      }
      word.raw += text.slice(start - 1, cursor);
      index = cursor;
      continue;
    }
    if (char === '`') {
      startWord();
      const substitution = readBackticks(text, index);
      word.subs.push(substitution.inner);
      word.raw += text.slice(index, substitution.end);
      word.value += text.slice(index, substitution.end);
      index = substitution.end;
      continue;
    }
    if (char === '$' && text[index + 1] === '(') {
      startWord();
      const substitution = readSubstitution(text, index);
      word.subs.push(substitution.inner);
      word.raw += text.slice(index, substitution.end);
      word.value += text.slice(index, substitution.end);
      index = substitution.end;
      continue;
    }
    if (char === ' ' || char === '\t' || char === '\r' || char === '\n') {
      endWord();
      index += 1;
      continue;
    }
    if (char === '&' && ((word !== null && /[<>]$/.test(word.raw)) || text[index + 1] === '>')) {
      // `>&2` and `&>file` are redirections, not a background or a pipeline.
      startWord();
      word.raw += char;
      word.value += char;
      index += 1;
      continue;
    }
    if (char === ';' || char === '|' || char === '&') {
      endWord();
      const operator = char === ';' ? ';' : char === '|' ? '|' : '&';
      const next = text[index + 1];
      if ((operator === '|' || operator === '&') && next === operator) {
        tokens.push({ type: 'op', value: operator + operator, line: 0 });
        index += 2;
        continue;
      }
      tokens.push({ type: 'op', value: operator, line: 0 });
      index += 1;
      continue;
    }
    startWord();
    word.raw += char;
    word.value += char;
    index += 1;
  }
  endWord();
  return tokens;
}

function recordInstaller(line, text) {
  commands.push({ kind: 'installer', line, text });
  pushEntry({ kind: 'installer', line, text });
}

function recordHandover(line, text) {
  commands.push({ kind: 'handover', line, text });
  pushEntry({ kind: 'handover', line, text });
}

function recordPlumbing(line, text) {
  commands.push({ kind: 'plumbing', line, text });
}

// `trap` stores an action that the shell runs later, so the action is judged
// as a command. A lone operand is a signal to reset, not an action.
function trapAction(argv) {
  const operands = [];
  let endOfOptions = false;
  for (let index = 1; index < argv.length; index += 1) {
    const value = argv[index].value;
    if (!endOfOptions && value === '--') {
      endOfOptions = true;
      continue;
    }
    if (!endOfOptions && (value === '-' || value === '-l' || value === '-p')) return null;
    operands.push(argv[index]);
  }
  if (operands.length < 2) return null;
  return operands[0];
}

function checkHandover(argv, line, text) {
  for (let index = 1; index < argv.length; index += 1) {
    const word = argv[index];
    if (word.value === '--profile') {
      const operand = argv[index + 1];
      if (operand === undefined || !isProfileName(operand.value)) {
        const shown = '--profile' + (operand === undefined ? '' : ' ' + operand.raw);
        violation(
          line,
          'profile-target',
          '`' + shown + '` in `' + text + '` does not name a profile; the handover may only select a profile',
        );
      }
      index += 1;
      continue;
    }
    if (word.value.startsWith('--profile=')) {
      const value = word.value.slice('--profile='.length);
      if (value === '' || !isProfileName(value)) {
        violation(
          line,
          'profile-target',
          '`' + word.raw + '` in `' + text + '` does not name a profile; the handover may only select a profile',
        );
      }
    }
  }
  recordHandover(line, text);
}

function runSubstitutions(words) {
  for (const word of words) {
    if (scannedWords.has(word)) continue;
    scannedWords.add(word);
    for (const inner of word.subs) {
      parseTokens(tokenize(inner), word.line);
    }
  }
}

function classify(words, line) {
  let rest = words;
  while (rest.length > 0) {
    const head = rest[0].value;
    if (head === 'exec') break;
    if (controlKeywords.has(head)) {
      switch (head) {
        case 'if':
          pendingGuard = guardOfCondition(rest.slice(1));
          classify(rest.slice(1), line);
          openBlock('if', line);
          return;
        case 'elif':
          nextBranch();
          classify(rest.slice(1), line);
          return;
        case 'else':
          nextBranch();
          rest = rest.slice(1);
          continue;
        case 'while':
        case 'until':
          classify(rest.slice(1), line);
          openBlock('loop', line);
          return;
        case 'for':
        case 'select':
          runSubstitutions(rest);
          openBlock('loop', line);
          return;
        case 'case':
          runSubstitutions(rest);
          openBlock('case', line);
          return;
        case 'fi':
          closeBlock('if', line);
          rest = rest.slice(1);
          continue;
        case 'done':
          closeBlock('loop', line);
          rest = rest.slice(1);
          continue;
        case 'esac':
          closeBlock('case', line);
          rest = rest.slice(1);
          continue;
        default:
          rest = rest.slice(1);
          continue;
      }
    }
    if (isAssignment(head)) {
      recordAssignment(head, line);
      rest = rest.slice(1);
      continue;
    }
    break;
  }
  runSubstitutions(words);
  if (rest.length === 0) return;
  const argv = stripRedirections(rest);
  if (argv.length === 0) return;
  const text = statementText(rest);
  let index = 0;
  if (argv[0].value === 'exec') {
    index = 1;
    if (argv.length <= index) return;
    const target = argv[index];
    if (isLauncher(target.value)) {
      checkHandover(argv.slice(index), line, text);
      return;
    }
    violation(
      line,
      'handover-not-launcher',
      '`exec ' + target.value + '` replaces the shell with `' + target.value + '`, not the launcher `' + launcher + '`',
    );
    return;
  }
  const program = argv[index];
  const programName = basename(program.value);
  if (isLauncher(program.value)) {
    violation(
      line,
      'handover-not-exec',
      'the handover `' + text + '` is not an `exec`; the booted profile must own stdin, signals and the exit code',
    );
    return;
  }
  if ((programName === 'command' || programName === 'builtin')) {
    let inner = index + 1;
    let query = false;
    while (inner < argv.length && argv[inner].value.startsWith('-')) {
      if (argv[inner].value === '-v' || argv[inner].value === '-V') query = true;
      inner += 1;
    }
    if (query || inner >= argv.length) {
      recordPlumbing(line, text);
      return;
    }
    // `command node …` runs node, so the inner command is judged as if it
    // stood alone instead of being tolerated with the shell builtin.
    classify(argv.slice(inner), line);
    return;
  }
  if (programName === 'trap') {
    const action = trapAction(argv.slice(index));
    if (action !== null && action.value.trim() !== '') {
      parseTokens(tokenize(action.value), line);
    }
    recordPlumbing(line, text);
    return;
  }
  if (programName === 'node') {
    const operand = argv.slice(index + 1).find(word => !word.value.startsWith('-'));
    if (operand !== undefined && isInstaller(operand.value)) {
      recordInstaller(line, text);
      return;
    }
    violation(
      line,
      'application-launch',
      '`' + text + '` starts the application itself; the only script the shell may run is `scripts/' + installerName + '`',
    );
    return;
  }
  if (applicationStarters.has(programName)) {
    violation(
      line,
      'application-launch',
      '`' + text + '` starts the application itself; the shell hands over to the launcher instead',
    );
    return;
  }
  if (programName === 'export') {
    for (const word of argv.slice(index + 1)) {
      if (word.value.split('=')[0] === homeVariable) homeExports.push({ text, line });
    }
  }
  if (plumbingCommands.has(program.value)) {
    recordPlumbing(line, text);
    return;
  }
  violation(
    line,
    'third-command',
    '`' + text + '` is a third working command; the shell does only the bundled sync and the handover',
  );
}

function handleStatement(words) {
  const line = words[0].line;
  const scope = topScope();
  if (scope.kind === 'case' && words[0].raw.endsWith(')') && words[0].raw !== ')') {
    nextBranch();
    const arm = words.slice(1);
    if (arm.length === 0) return;
    classify(arm, line);
    return;
  }
  classify(words, line);
}

function parseTokens(tokens, line) {
  let words = [];
  const flush = () => {
    if (words.length > 0) {
      for (const word of words) word.line = line;
      handleStatement(words);
    }
    words = [];
  };
  for (const token of tokens) {
    if (token.type === 'op') {
      flush();
      continue;
    }
    words.push(token);
  }
  flush();
}

function countHandoversOnOneRun(entries) {
  let count = 0;
  for (const entry of entries) {
    if (entry.kind === 'handover') {
      count += 1;
      continue;
    }
    if (entry.entries === true) {
      let widest = 0;
      for (const branch of entry.branches) widest = Math.max(widest, countHandoversOnOneRun(branch));
      count += widest;
    }
  }
  return count;
}

// Order, not just count: a sync moved after the handover (for example after
// `esac`, where an `exec` arm has already left) never runs, yet the count
// still reads "one bundled sync". Every handover path must have passed a sync.
function checkSyncBeforeHandover(entries, seen, installerLine) {
  let synced = seen;
  for (const entry of entries) {
    if (entry.kind === 'installer') {
      synced += 1;
      continue;
    }
    if (entry.kind === 'handover') {
      if (synced === 0) {
        const sync = installerLine > 0 ? ' (the sync on line ' + installerLine + ')' : '';
        violation(
          entry.line,
          'installer-order',
          '`' +
            entry.text +
            '` hands over before the bundled sync' +
            sync +
            '; every path must run the sync first, so that sync is never reached',
        );
      }
      continue;
    }
    if (entry.entries === true) {
      for (const branch of entry.branches) checkSyncBeforeHandover(branch, synced, installerLine);
    }
  }
}

function stripComment(text) {
  let quote = null;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quote === "'") {
      if (char === "'") quote = null;
      continue;
    }
    if (quote === '"') {
      if (char === '\\') {
        escaped = true;
        continue;
      }
      if (char === '"') quote = null;
      continue;
    }
    if (char === '\\') {
      escaped = true;
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      continue;
    }
    if (char === '#' && (index === 0 || /\s/.test(text[index - 1]))) {
      return text.slice(0, index);
    }
  }
  return text;
}

function heredocDelimiters(text) {
  const delimiters = [];
  const pattern = /(?:^|[^<])<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/g;
  let match = pattern.exec(text);
  while (match !== null) {
    delimiters.push({ delimiter: match[2], stripTabs: /<<-/.test(match[0]) });
    match = pattern.exec(text);
  }
  return delimiters;
}

function logicalLines(source) {
  const physical = source.split('\n');
  const lines = [];
  let pending = '';
  let start = 0;
  let queuedHeredocs = [];
  let inBody = null;
  for (let index = 0; index < physical.length; index += 1) {
    const number = index + 1;
    const raw = physical[index];
    if (inBody !== null) {
      const candidate = inBody.stripTabs ? raw.replace(/^\t+/, '') : raw;
      if (candidate === inBody.delimiter) inBody = queuedHeredocs.length > 0 ? queuedHeredocs.shift() : null;
      continue;
    }
    if (pending === '' && raw.trim() === '') continue;
    if (pending === '') start = number;
    let text = stripComment(raw).replace(/\s+$/, '');
    const trailing = /(\\+)$/.exec(text);
    if (trailing !== null && trailing[1].length % 2 === 1) {
      pending += text.slice(0, -1);
      continue;
    }
    text = pending + text;
    pending = '';
    lines.push({ number: start, text });
    queuedHeredocs = heredocDelimiters(text);
    inBody = queuedHeredocs.length > 0 ? queuedHeredocs.shift() : null;
  }
  if (pending !== '') lines.push({ number: start, text: pending });
  const physicalCount = physical[physical.length - 1] === '' ? physical.length - 1 : physical.length;
  return { lines, physicalCount };
}

function main() {
  checkDeclaredBin();
  existingProfiles = readExistingProfiles();
  if (!existsSync(shellPath)) {
    fail(displayPath + ' is missing at ' + shellPath);
  }
  const source = readFileSync(shellPath, 'utf8');
  const { lines, physicalCount } = logicalLines(source);
  const root = { kind: 'root', line: 0, branches: [[]], currentIndex: 0, entries: true };
  scopeStack.push(root);
  for (const line of lines) {
    parseTokens(tokenize(line.text), line.number);
  }
  while (scopeStack.length > 1) {
    const scope = topScope();
    violation(scope.line, 'unbalanced', 'the `' + scope.kind + '` block opened on line ' + scope.line + ' is never closed');
    scopeStack.pop();
  }

  const installers = commands.filter(command => command.kind === 'installer');
  const handovers = commands.filter(command => command.kind === 'handover');
  const plumbing = commands.filter(command => command.kind === 'plumbing');
  const handoversPerRun = countHandoversOnOneRun(root.branches[0]);

  if (installers.length === 0) {
    violation(0, 'installer-count', 'the shell makes no bundled sync call; it must run `scripts/' + installerName + '` once before the handover');
  }
  for (const extra of installers.slice(1)) {
    violation(extra.line, 'installer-count', '`' + extra.text + '` is a second bundled sync call; the shell makes exactly one');
  }
  if (installers.length > 0) {
    checkSyncBeforeHandover(root.branches[0], 0, installers.length === 1 ? installers[0].line : 0);
  }
  if (handoversPerRun !== 1) {
    if (handovers.length === 0) {
      violation(0, 'handover-count', 'the shell never hands over to the launcher with `exec`');
    } else {
      violation(
        handovers[handovers.length - 1].line,
        'handover-count',
        'the shell hands over ' + handoversPerRun + ' times on one execution path; exactly one handover is allowed',
      );
    }
  }
  judgeHome(installers);
  judgeEnvironmentPrefix(installers, handovers);

  if (violations.length > 0) {
    for (const entry of violations) {
      const where = entry.line > 0 ? displayPath + ':' + entry.line : displayPath;
      console.error('[shell-handover] ' + where + ': ' + entry.kind + ': ' + entry.message);
    }
    console.error('[shell-handover] FAIL ' + violations.length + ' violation' + (violations.length === 1 ? '' : 's') + ' in ' + displayPath);
    process.exit(1);
  }

  console.log('[shell-handover] read ' + displayPath + ' (' + physicalCount + ' physical lines)');
  for (const installer of installers) {
    console.log('[shell-handover]   line ' + String(installer.line).padEnd(4) + ' bundled sync  ' + installer.text);
  }
  for (const declaration of homeDeclarations) {
    console.log('[shell-handover]   line ' + String(declaration.line).padEnd(4) + ' home          ' + declaration.text);
  }
  for (const assignment of pathAssignments) {
    const guard = assignment.guard === null ? '' : ' (guarded on line ' + assignment.guard.line + ')';
    console.log('[shell-handover]   line ' + String(assignment.line).padEnd(4) + ' environment   ' + assignment.text + guard);
  }
  for (const handover of handovers) {
    console.log('[shell-handover]   line ' + String(handover.line).padEnd(4) + ' handover      ' + handover.text);
  }
  console.log(
    '[shell-handover] tolerated ' +
      plumbing.length +
      ' shell-state, self-location and refusal commands (set, [, readlink, cd, pwd, echo, exit, ...)',
  );
  console.log(
    '[shell-handover] ok ' +
      displayPath +
      ' — one bundled sync (line ' +
      installers[0].line +
      '), one handover per run (' +
      handoversPerRun +
      ' of ' +
      handovers.length +
      ' mutually exclusive arms), no application launch',
  );
}

main();
