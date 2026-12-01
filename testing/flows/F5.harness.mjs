#!/usr/bin/env node
/**
 * F5 — 使用者在終端啟動: the flow's model and the harness that takes its sample.
 *
 * The model is below as data (`terms`, `invocationClasses`, `decisions`,
 * `untestedCells`) and is transcribed from PRD §3 and §4 F5 (see
 * `testing/flows/F5.md`, which carries the same tables with the clause each row
 * quotes). The harness does two things and no third:
 *
 *   1. it generates the two arrays from the model — `F5.ptest.json`, one row per
 *      term at the invocation class that decides it, and `F5.ntest.json`, the
 *      strength-`k` covering array over the model's one factor under the
 *      negation constraint — into `testing/generated/` (generated: never
 *      committed);
 *   2. it takes one sample per invocation class through `testing/bench` — the
 *      only sampling instrument this flow may use (`REQ-A-C-3`) — and judges
 *      every generated row against the sample of its machine.
 *
 * It builds no fixture, starts no application itself, and decides no rule the
 * model does not already state. A sample the bench cannot take is a bench fault
 * and ends the run with that fault verbatim; a decision the bench cannot observe
 * is recorded as untested with its reason, never counted as a pass.
 *
 * The shell's handover is **not** sampled here. `bin/uniterra` decides which
 * profile and which inner arguments a typed word becomes; that is
 * `REQ-A-C-2`'s check (`T01`), so this model takes the `(profile, args)` pair
 * as given and judges what the application does with it. `F5.md` §2 records what
 * that leaves out of reach.
 *
 *   /opt/homebrew/bin/node testing/flows/F5.harness.mjs               # generate, sample, judge
 *   /opt/homebrew/bin/node testing/flows/F5.harness.mjs --generate-only
 *
 * `k` is 1 and must not be raised (the task's budget clause). The model has one
 * factor — the inner command line the shell hands over — and every PTEST row
 * asserts one term; strength 1 over that factor's four classes covers every
 * class, and a strength-2 array would sample the same four rows. A decision may
 * hold two terms (`D1` holds `terminal-surface-starts` and `no-desktop-start`),
 * but those are two readouts of one boot, not a conjunction across factors. See
 * `F5.md` §4.2: `k = 1` here is the complete strength for this model, not a
 * reduction of it.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BenchFault, limits, takeSample } from '../bench/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(here, '..', '..');
const generatedRoot = join(repositoryRoot, 'testing', 'generated');

/** The strength of the covering array; the model's longest conjunction is one term. */
export const k = 1;

if (k !== 1) {
  throw new Error(
    'F5 asserts one term per row over a single factor, so its covering array is strength 1; raising it samples the same four rows and would hide that',
  );
}

/**
 * The harness budget, written here at the entry point and nowhere else.
 *
 * - `maxSamples` bounds how many machines this flow takes; the model needs one
 *   per invocation class, four in all.
 * - `perSampleMs` is the bench's own per-sample budget, restated so a run of
 *   this flow cannot quietly exceed it.
 * - `flowBudgetMs` bounds the whole run of this flow.
 */
export const budget = Object.freeze({
  maxSamples: 4,
  perSampleMs: limits.sampleBudgetMs,
  flowBudgetMs: 5 * 60 * 1000,
});

/** Where the model's data surface stops and the presentation surface begins (A13). */
export const surfaces = Object.freeze({
  data: 'the boot result (`outcome`, `ready`, `exitCode`, `terminatedBy`, `failure.message` and the output lines), the profile the bench booted and its manifest declaration, and the machine\'s selected list',
  presentation: 'the terminal surface the TUI renders and takes input on, and the window the desktop application would open; the bench renders neither (A13 rows 1-2)',
});

/** The profile the shell hands the terminal entry to; the model samples no other profile. */
const terminalProfile = 'uniterra';

/** The member that makes a profile a terminal surface, and the CLI member that owns the `desktop` word. */
const tuiMember = '@deepseek-harness-tui/dsh-tui';
const cliMember = 'uniterra-cli';

/** The member only the `desktop` profile declares: its presence would mean the wrong profile was booted. */
const desktopOnlyMember = '@deepseek-ai/dsh-web-app';

/** The extra inner word the model places: it is not a verb, so the tree owns it. */
const restWord = 'extra';

/** The prefix every line of the `desktop` verb carries. */
const verbPrefix = 'uniterra-cli:';

/**
 * The verb's closing sentence on every refusal and on launching.
 *
 * It is asserted on the `desktop` rows and it is the same sentence on both
 * halves of the checkout dimension: the verb says it whether it refuses for a
 * missing checkout or for a failed build (F5.md §4.2/§4.3). The exit code and
 * the "no checkout" sentence are *not* asserted here: they are the readings of
 * the checkout dimension, which this model holds constant and V06/F6 owns.
 */
const noWindowMarker = 'No desktop window was opened';

/**
 * The lines that say the `desktop` verb ran on this boot.
 *
 * A terminal-entry boot may carry none of them: that is the data face of
 * "the terminal entry never starts the desktop application". The `desktop` rows
 * prove the markers are observable when the verb does run, so the terminal rows
 * are not passing by an instrument that could never see them.
 */
function verbLines(boot) {
  return [...boot.stdout, ...boot.stderr].filter(
    line => line.startsWith(verbPrefix) || line.includes('launching the desktop application') || line.includes(noWindowMarker),
  );
}

/**
 * The model's terms: one atomic claim each, with the clause it comes from and
 * the checks that decide it.
 *
 * A term is what a PTEST row asserts. The arrays are generated from this list,
 * so a term added here is a row added there, and a term deleted here is a
 * decision the model no longer makes. `checks` names the small observations the
 * term is made of; a term with two checks is still one claim ("the extra word
 * did not divert the entry") whose evidence has two readouts from one boot.
 */
export const terms = Object.freeze([
  {
    id: 'terminal-surface-starts',
    claim:
      '終端入口（`uniterra`，無內層參數）的 boot 進入 `started`：樹掛載且到達 ready，啟動的是終端 profile（宣告與選取都含 TUI 成員），並由 bench 結束而不是它自己結束。',
    surface: 'data',
    clause: 'PRD §3「使用者執行 uniterra」列（apply）；§4 F5 正常路徑「命令被接受 → 進入 TUI」；REQ-F-F5-1 的前半',
    checks: ['started'],
    cell: 'bare',
  },
  {
    id: 'no-desktop-start',
    claim: '同一個 boot 的輸出沒有任何 desktop 動詞的行（沒有 `uniterra-cli:` 前綴、沒有 `launching the desktop application`、沒有 `No desktop window was opened`）。',
    surface: 'data',
    clause: 'PRD §4 F5 必須永不發生「終端入口不得啟動桌面應用」；REQ-F-F5-1 的後半（資料面）',
    checks: ['no-desktop-verb'],
    cell: 'bare',
  },
  {
    id: 'extra-args-do-not-divert',
    claim:
      '終端入口帶一個非動詞的額外內層詞時，boot 仍 `started`、啟動的仍是終端 profile，且輸出仍沒有 desktop 動詞的行：額外參數沒有把入口帶去桌面。',
    surface: 'data',
    clause: 'PRD §4 F5 邊界行為「帶額外參數（交由其後的啟動目標自行解釋）」；任務檔 Flow「`uniterra` × {無額外參數, 帶額外參數} → 進入文字介面」',
    checks: ['started', 'no-desktop-verb'],
    cell: 'bare-with-rest',
  },
  {
    id: 'desktop-word-reaches-the-verb',
    claim:
      '第一個內層詞是 `desktop` 時，該詞到達終端 profile 的 CLI 動詞：boot 不進入 started，以動詞自己的拒絕結束，最後一行是動詞的 `uniterra-cli:` 診斷與「沒有開任何桌面視窗」。exit code 與「沒有 checkout」那一句是 checkout 維度的讀數，不由本模型判（`F5.md` §4.2／§4.3；已建置的機器由 `V06`／F6 承擔）。',
    surface: 'data',
    clause: 'PRD §4 F5 必須永不發生「`uniterra` 與 `uniterra desktop` 的行為互相混淆」的判別面；§3「使用者執行 uniterra desktop」列（建置與啟動的結果屬 F6）',
    checks: ['desktop-verb'],
    cell: 'desktop',
  },
  {
    id: 'desktop-word-carries-the-rest',
    claim:
      '`desktop` 後面還有額外的詞時，它仍以同一個動詞到達，且動詞明確說出它忽略了其餘參數（`the desktop verb takes no arguments; ignoring ["extra"]`）：其餘參數原樣到達動詞，沒有變成新的命令或被吞掉。',
    surface: 'data',
    clause: 'PRD §4 F5 邊界行為「帶額外參數（交由其後的啟動目標自行解釋）」在 desktop 一側；§5「其餘原樣轉交」',
    checks: ['desktop-verb-with-rest'],
    cell: 'desktop-with-rest',
  },
]);

/**
 * The model's one factor: the inner command line the shell hands over, in the
 * four classes it can take. `word` and `rest` are descriptive axes, not
 * independent factors — the rest's meaning is fixed by the word — so the
 * covering array runs over this class list, not over their product.
 */
export const invocationClasses = Object.freeze([
  {
    id: 'bare',
    word: 'none',
    rest: 'none',
    args: [],
    why: '`uniterra`：第一個詞是空的，殼層把 `uniterra` profile 交給 launcher，不帶任何內層參數',
  },
  {
    id: 'bare-with-rest',
    word: 'none',
    rest: 'rest',
    args: [restWord],
    why: '終端 profile 收到一個非動詞的內層詞，其餘參數原樣交給啟動後的樹',
  },
  {
    id: 'desktop',
    word: 'desktop',
    rest: 'none',
    args: ['desktop'],
    why: '`uniterra desktop`：同一個 profile，`desktop` 是第一個內層詞',
  },
  {
    id: 'desktop-with-rest',
    word: 'desktop',
    rest: 'rest',
    args: ['desktop', restWord],
    why: '`uniterra desktop <word>`：`desktop` 與其餘參數一起原樣轉交',
  },
]);

/**
 * The decisions: one row per invocation class, holding the terms the model says
 * that class decides.
 *
 * `expect.kind` is `terminal` (the entry reaches the terminal surface and runs
 * no desktop verb) or `verb` (the word reaches the desktop verb); `ignoresRest`
 * says whether the verb must also state that it ignored the rest.
 */
export const decisions = Object.freeze([
  {
    id: 'D1',
    machine: 'bare',
    terms: ['terminal-surface-starts', 'no-desktop-start'],
    expect: { kind: 'terminal' },
    clause: 'PRD §3「使用者執行 uniterra」apply；§4 F5 正常路徑與必須永不發生',
  },
  {
    id: 'D2',
    machine: 'bare-with-rest',
    terms: ['extra-args-do-not-divert'],
    expect: { kind: 'terminal' },
    clause: 'PRD §4 F5 邊界行為「帶額外參數（交由其後的啟動目標自行解釋）」',
  },
  {
    id: 'D3',
    machine: 'desktop',
    terms: ['desktop-word-reaches-the-verb'],
    expect: { kind: 'verb', ignoresRest: false },
    clause: 'PRD §3「使用者執行 uniterra desktop」；§4 F5 必須永不發生（兩者不得混淆）',
  },
  {
    id: 'D4',
    machine: 'desktop-with-rest',
    terms: ['desktop-word-carries-the-rest'],
    expect: { kind: 'verb', ignoresRest: true },
    clause: 'PRD §4 F5 邊界行為；§5「其餘原樣轉交」',
  },
]);

/**
 * The decisions this model declares but cannot decide, each with its reason.
 *
 * These are reported on every run: a run that skipped them silently would read
 * as a pass over the terminal surface and over the shell layer that this model
 * takes as given.
 */
export const untestedCells = Object.freeze([
  {
    id: 'U1',
    cell: '終端表面真的被畫出來、真的收鍵盤輸入（`REQ-F-F5-1` 的呈現面）',
    surface: 'presentation',
    why: 'the bench renders no terminal, and the `uniterra` profile\'s TUI member is a stand-in on a benched machine (`placedFrom: "synthetic"`, which contributes no plugin rows — testing/bench/README.md), so the tree can reach ready without a terminal surface existing. The model judges "the boot mounted the profile that declares and selects the TUI member and reached ready"; the drawing and input belong to the TUI bundle and are outside this flow.',
  },
  {
    id: 'U2',
    cell: '`uniterra <其他第一個詞>`：殼層把它原樣交給 launcher（`uniterra plugin …`、`uniterra extra`、`uniterra --flag`）',
    surface: 'data',
    why: 'the bench always spawns `dsh --profile <profile> --patch … <args>` (testing/bench/lib/boot.mjs:156), so a launcher invocation that carries no `--profile` is not expressible as a sample; and that handover is `REQ-A-C-2`\'s check (`T01`), not this model. What a code read of the seam shows is recorded in `F5.md` §7 D1: `uniterra extra` becomes `dsh extra` → `--profile extra` (unknown profile, refused) and `uniterra --resume abc` becomes `dsh --resume abc` (`--profile <name> is required`), so PRD §4 F5\'s "帶額外參數" does not reach the terminal interface on this spelling.',
  },
  {
    id: 'U3',
    cell: '`uniterra` × 本機尚未建置 → `refuse:啟動失敗` 並提示先建置（F5 拒絕路徑）',
    surface: 'data',
    why: 'the bench\'s `impossible-placement`: the home is always made by the app\'s own installer and the installation member cannot be absent, so "not built" is not a machine the bench can carry. F1 records the same class as its `U4`; the build itself is `T05`/F6.',
  },
  {
    id: 'U4',
    cell: '同時開兩個 `uniterra`（各自獨立）',
    surface: 'data',
    why: 'the bench takes one disposable machine per sample and boots it once at a time (testing/bench/index.mjs `takeSample`); it has no route to two live instances on one home, and a second sample is a second machine, which is not the state the PRD\'s boundary behaviour names.',
  },
  {
    id: 'U5',
    cell: '`uniterra desktop` 真的建置（或建置失敗）並啟動桌面應用',
    surface: 'data',
    why: 'F6\'s scope (`V06`) and A13\'s last row: a benched machine carries no checkout, so the verb refuses before building. Here the refusal is the evidence that the word arrived; the build, its failure and the launched window are not judged by this flow.',
  },
  {
    id: 'U6',
    cell: '「沒有任何桌面視窗被開啟」本身',
    surface: 'presentation',
    why: 'the bench reads no window list and a benched machine carries no desktop application to open one. What is judged is the data face: the terminal-entry boot\'s output carries none of the verb\'s lines, and the boot is ended by the bench rather than by the verb. A window opened by some other path would not be visible to this instrument — the inference, not the observation, is what the model has.',
  },
]);

/**
 * The invocation class with one id.
 * @param id - the class id.
 * @returns the class.
 */
function invocationOf(id) {
  const invocation = invocationClasses.find(candidate => candidate.id === id);
  if (invocation === undefined) throw new Error('the model names no invocation class ' + JSON.stringify(id));
  return invocation;
}

/**
 * The decision that owns one invocation class.
 * @param id - the class id.
 * @returns the decision.
 */
function decisionOf(id) {
  const decision = decisions.find(candidate => candidate.machine === id);
  if (decision === undefined) throw new Error('the model has no decision for invocation class ' + JSON.stringify(id));
  return decision;
}

/**
 * The model's term objects for one decision.
 * @param decision - the model row.
 * @returns the terms the row holds.
 */
function termsOf(decision) {
  return decision.terms.map(id => {
    const term = terms.find(candidate => candidate.id === id);
    if (term === undefined) throw new Error('decision ' + decision.id + ' names no term ' + JSON.stringify(id));
    return term;
  });
}

/**
 * The terms one invocation class holds, by the model's own cells.
 * @param machine - the invocation class id.
 * @returns the term ids.
 */
function termsHeld(machine) {
  return decisions.find(decision => decision.machine === machine)?.terms ?? [];
}

/**
 * The bench sample one invocation class needs: the terminal profile and the
 * inner arguments the class stands for. The set is the declared one on every
 * sample — set deviations are F1/F4's, and the update is F3's.
 * @param id - the invocation class id.
 * @returns the bench sample description.
 */
export function sampleOf(id) {
  const invocation = invocationOf(id);
  return {
    id: 'f5-' + id,
    note: 'F5 invocation class ' + id + ': ' + invocation.why + '; the machine carries the declared set, so the only factor is the inner command line.',
    profile: terminalProfile,
    args: [...invocation.args],
  };
}

/**
 * Push a message when one expectation does not hold.
 * @param problems - the problem list.
 * @param condition - whether the expectation holds.
 * @param message - what failed.
 */
function require_(problems, condition, message) {
  if (!condition) problems.push(message);
}

/**
 * The checks a term is made of; each pushes its own problems.
 *
 * They are separate so a term can name the observations it needs and the judge
 * runs each check once, whether the term is asserted alone (a PTEST row) or
 * together with its neighbours (a decision cell or an NTEST row).
 */
const checkRuns = Object.freeze({
  /** The terminal surface: the boot reached ready on the profile that declares and selects the TUI member. */
  started(boot, result, problems) {
    require_(
      problems,
      boot.outcome === 'started',
      'the entry did not reach the terminal surface: outcome ' + JSON.stringify(boot.outcome) +
        (boot.failure === null ? '' : ' (' + boot.failure.message + ')'),
    );
    require_(problems, boot.ready === true, 'the boot reported ready ' + JSON.stringify(boot.ready));
    require_(
      problems,
      boot.terminatedBy === 'bench-sigterm',
      'the boot ended itself (' + String(boot.terminatedBy) + ') instead of being ended by the bench, so nothing stayed up to be a terminal surface',
    );
    require_(problems, result.profile === terminalProfile, 'the bench booted profile ' + JSON.stringify(result.profile) + ', not ' + JSON.stringify(terminalProfile));
    const declared = result.declared.map(member => member.bundle);
    require_(problems, declared.includes(tuiMember), 'the booted profile\'s declaration does not carry the TUI member ' + JSON.stringify(tuiMember) + ': ' + JSON.stringify(declared));
    require_(problems, declared.includes(cliMember), 'the booted profile\'s declaration does not carry the CLI member ' + JSON.stringify(cliMember));
    require_(
      problems,
      !declared.includes(desktopOnlyMember),
      'the booted profile declares the desktop-only member ' + JSON.stringify(desktopOnlyMember) + ', so it is not the terminal profile',
    );
    const selected = result.sets[0]?.selected ?? [];
    require_(problems, selected.includes(tuiMember), 'the machine does not select the TUI member ' + JSON.stringify(tuiMember) + ', so the terminal surface was never part of the set: ' + JSON.stringify(selected));
  },

  /** The invariant's data face: the desktop verb ran on no boot of this entry. */
  'no-desktop-verb'(boot, result, problems) {
    const lines = verbLines(boot);
    require_(problems, lines.length === 0, 'the terminal-entry boot carries the desktop verb\'s own lines: ' + JSON.stringify(lines));
    require_(problems, boot.outcome === 'started', 'the terminal-entry boot ended in ' + JSON.stringify(boot.outcome) + ', so it is not a terminal-entry start at all');
  },

  /**
   * The word arrived at the desktop verb, which refused before opening a window.
   *
   * The terms that hold on both halves of the checkout dimension: the boot did
   * not reach the terminal surface, the verb ended it, the refusal is the verb's
   * own `uniterra-cli:` diagnosis, and it states that no window was opened.
   * `exitCode` is not asserted and neither is the "no checkout" sentence: the
   * verb exits 1 when no checkout exists and 7 when a checkout's build fails,
   * so both belong to the checkout dimension (F5.md §4.2/§4.3, R-F7).
   */
  'desktop-verb'(boot, result, problems) {
    const message = boot.failure === null ? '' : boot.failure.message;
    require_(problems, boot.outcome === 'failed', 'the desktop word reached ' + JSON.stringify(boot.outcome) + ' instead of the verb\'s refusal');
    require_(problems, boot.terminatedBy === 'itself', 'the boot was ended by ' + String(boot.terminatedBy) + ', so the verb did not end the start itself');
    require_(problems, message.includes(verbPrefix), 'the last diagnostic does not come from the desktop verb (' + JSON.stringify(verbPrefix) + '): ' + JSON.stringify(message));
    require_(problems, message.includes(noWindowMarker), 'the refusal does not state that no window was opened ' + JSON.stringify(noWindowMarker) + ': ' + JSON.stringify(message));
  },

  /** The word and its rest arrived together at the same verb. */
  'desktop-verb-with-rest'(boot, result, problems) {
    checkRuns['desktop-verb'](boot, result, problems);
    const wanted = verbPrefix + ' the desktop verb takes no arguments; ignoring ' + JSON.stringify([restWord]);
    const lines = [...boot.stdout, ...boot.stderr];
    require_(problems, lines.includes(wanted), 'the verb never said it ignored the rest: expected ' + JSON.stringify(wanted) + ', got ' + JSON.stringify(lines));
  },
});

/**
 * Run a term's checks once each.
 * @param term - the term.
 * @param boot - the bench's boot result.
 * @param result - the bench's sample result.
 * @returns the problems found; empty means the term held.
 */
function judgeTerm(term, boot, result) {
  const problems = [];
  for (const id of term.checks) {
    const run = checkRuns[id];
    if (run === undefined) throw new Error('the model names no check ' + JSON.stringify(id));
    run(boot, result, problems);
  }
  return problems;
}

/**
 * Run a decision's checks once each, in the order its terms name them.
 * @param decision - the model row.
 * @param boot - the bench's boot result.
 * @param result - the bench's sample result.
 * @returns the problems found; empty means the cell held.
 */
function judgeDecision(decision, boot, result) {
  const problems = [];
  const seen = new Set();
  for (const term of termsOf(decision)) {
    for (const id of term.checks) {
      if (seen.has(id)) continue;
      seen.add(id);
      checkRuns[id](boot, result, problems);
    }
  }
  return problems;
}

/**
 * The boot a row is judged on: every sample in this flow has exactly one boot.
 * @param result - the bench's sample result.
 * @returns the boot, or undefined when the sample carries none.
 */
function bootOf(result) {
  return result.boots[0];
}

/**
 * The compact expectation written into a generated row.
 * @param decision - the model row.
 * @returns a JSON-serialisable expectation.
 */
function expectationSummary(decision) {
  const invocation = invocationOf(decision.machine);
  return {
    profile: terminalProfile,
    args: invocation.args,
    outcome: decision.expect.kind === 'terminal' ? 'started' : 'failed',
    selectedMember: tuiMember,
    verbLines: decision.expect.kind === 'terminal' ? 'none' : 'the uniterra-cli refusal (the word reached the verb), no window opened',
    ...(decision.expect.kind === 'verb' ? { ignoresRest: decision.expect.ignoresRest } : {}),
  };
}

/**
 * Build one generated row.
 * @param options - the row's identity.
 * @param options.array - `ptest` or `ntest`.
 * @param options.index - the 1-based row number within its array.
 * @param options.machine - the invocation class id.
 * @param options.term - the asserted term, for a PTEST row.
 * @returns the generated row.
 */
function rowOf({ array, index, machine, term }) {
  const decision = decisionOf(machine);
  const invocation = invocationOf(machine);
  const held = termsHeld(machine);
  const asserted = term === undefined ? held : [term.id];
  return {
    array,
    row: index,
    ...(term === undefined ? {} : { term: term.id }),
    decision: decision.id,
    machine,
    word: invocation.word,
    rest: invocation.rest,
    invocation: invocation.why,
    sample: sampleOf(machine),
    expect: expectationSummary(decision),
    ...(term === undefined
      ? {}
      : { asserts: term.claim, surface: term.surface, clause: term.clause }),
    held: held
      .filter(id => !asserted.includes(id))
      .map(id => ({ term: id, why: '與被斷言的詞同在一次取樣：同一個 boot 的兩個讀數不能互相取反' })),
    negated: terms.filter(candidate => !asserted.includes(candidate.id) && !held.includes(candidate.id)).map(candidate => candidate.id),
    ...(term === undefined ? { clause: decision.clause } : {}),
  };
}

/**
 * The checks that carry the `verb` expectation: the word arrived at the desktop
 * verb, with or without the rest it ignores (`desktop-verb-with-rest` runs
 * `desktop-verb` first).
 */
const verbFamily = Object.freeze(['desktop-verb', 'desktop-verb-with-rest']);

/**
 * The expectation a decision's terms actually judge.
 *
 * Each decision carries its expectation twice — `expect.kind`, which the
 * generated row writes down, and the checks its terms run. The two must agree:
 * `terminal` is the `started` readout and `verb` is the `desktop-verb` family.
 * `generateArrays` refuses a decision whose declaration and judge disagree, so a
 * generated row cannot state the opposite of what was judged (R-F10).
 *
 * @param decision - the model row.
 * @returns `terminal` or `verb`, the one expectation the row's checks judge.
 */
function judgedExpectation(decision) {
  const checks = new Set(termsOf(decision).flatMap(term => term.checks));
  const terminal = checks.has('started');
  const verb = verbFamily.some(id => checks.has(id));
  if (terminal === verb) {
    throw new Error(
      'decision ' + decision.id + ' judges ' + JSON.stringify([...checks]) + ', which is ' +
        (terminal ? 'both a terminal start and a desktop-verb arrival' : 'neither a terminal start nor a desktop-verb arrival') +
        '; a decision judges exactly one expectation',
    );
  }
  return terminal ? 'terminal' : 'verb';
}

/**
 * Whether one invocation class is an NTEST row under the negation constraint
 * `F5.md` §6.2 states: a row must be a negative row — its decision expects a
 * refusal, or its machine carries a deviation.
 *
 * The second disjunct never holds in this model: every sample carries the
 * declared set (`sampleOf` above), and set deviations are F1/F4's. So the
 * predicate is decided by the decision's declared expectation — not by a row id
 * (R-F14).
 *
 * @param id - the invocation class id.
 * @returns whether the class may appear in NTEST.
 */
function isNegativeRow(id) {
  const decision = decisionOf(id);
  // §6.2's "or its machine carries a deviation": no F5 sample does.
  const machineCarriesDeviation = false;
  return decision.expect.kind === 'verb' || machineCarriesDeviation;
}

/**
 * Generate both arrays from the model.
 *
 * The NTEST array is the strength-1 covering array over the model's one factor:
 * every invocation class once, less the classes the negation constraint keeps
 * out. The constraint is §6.2's predicate — a row must be a negative row, one
 * whose decision expects a refusal (or whose machine deviates, which none here
 * does) — so `bare` and `bare-with-rest`, both fully positive starts, stay in
 * PTEST and are recorded in `excludedByConstraint`.
 * @returns {{ ptest: object[], ntest: object[], ntestExcluded: object[] }} the
 *   arrays and the classes the constraint kept out.
 */
export function generateArrays() {
  for (const term of terms) {
    const owners = decisions.filter(decision => decision.terms.includes(term.id));
    if (owners.length !== 1) {
      throw new Error('term ' + term.id + ' is held by ' + String(owners.length) + ' decisions; the model requires exactly one');
    }
    if (owners[0].machine !== term.cell) {
      throw new Error('term ' + term.id + ' names cell ' + JSON.stringify(term.cell) + ' but its decision is ' + owners[0].machine);
    }
  }

  for (const decision of decisions) {
    const judged = judgedExpectation(decision);
    if (judged !== decision.expect.kind) {
      throw new Error(
        'decision ' + decision.id + ' declares expect.kind ' + JSON.stringify(decision.expect.kind) +
          ' but its terms judge ' + JSON.stringify(judged) + ' (checks ' +
          JSON.stringify(termsOf(decision).flatMap(term => term.checks)) +
          '); the generated row would declare the opposite of what is judged',
      );
    }
  }

  const ptest = terms.map((term, index) => rowOf({ array: 'ptest', index: index + 1, machine: term.cell, term }));

  const ntest = [];
  const ntestExcluded = [];
  for (const invocation of invocationClasses) {
    if (!isNegativeRow(invocation.id)) {
      const decision = decisionOf(invocation.id);
      ntestExcluded.push({
        machine: invocation.id,
        decision: decision.id,
        why:
          'negation constraint (§6.2): an NTEST row must be a negative row — its decision expects a refusal, or its machine carries a deviation. ' +
          decision.id + ' for ' + JSON.stringify(invocation.args) + ' expects the terminal surface (a fully positive start) on a machine that carries the declared set, ' +
          'so the PTEST rows already hold it; an NTEST row would repeat a passing start instead of adding a refusal',
      });
      continue;
    }
    ntest.push(rowOf({ array: 'ntest', index: ntest.length + 1, machine: invocation.id }));
  }
  return { ptest, ntest, ntestExcluded };
}

/**
 * The compact observation a report keeps for one sample.
 * @param result - the bench's sample result.
 * @returns the boot's outcome and the lines that decide the rows.
 */
function observedOf(result) {
  const boot = bootOf(result);
  return {
    sample: result.sample,
    profile: result.profile,
    args: result.args,
    declared: result.declared.length,
    selected: result.sets[0]?.selected?.length ?? null,
    ...(boot === undefined
      ? { boot: null }
      : {
          phase: boot.phase,
          outcome: boot.outcome,
          ready: boot.ready,
          exitCode: boot.exitCode,
          terminatedBy: boot.terminatedBy,
          diagnostic: boot.failure === null ? null : boot.failure.message,
          verbLines: verbLines(boot),
        }),
  };
}

/**
 * Write one array to `testing/generated/`.
 * @param name - the file's base name.
 * @param body - the array's body.
 * @returns the path written.
 */
function writeArray(name, body) {
  mkdirSync(generatedRoot, { recursive: true });
  const path = join(generatedRoot, name);
  writeFileSync(path, JSON.stringify(body, undefined, 2) + '\n');
  return path;
}

/**
 * Take the machines the generated arrays need, at most `maxSamples`.
 * @param rows - every generated row.
 * @param deadline - the flow's deadline, in epoch milliseconds.
 * @returns the samples by invocation class, and the classes the budget left unsampled.
 */
async function takeMachines(rows, deadline) {
  const wanted = [...new Set(rows.map(row => row.machine))];
  const samples = new Map();
  const skipped = [];
  for (const machine of wanted) {
    if (samples.size >= budget.maxSamples) {
      skipped.push({ machine, why: 'the flow budget allows ' + String(budget.maxSamples) + ' samples and the model needs more' });
      continue;
    }
    if (Date.now() >= deadline) {
      skipped.push({ machine, why: 'the flow\'s ' + String(budget.flowBudgetMs) + 'ms budget was used up before this machine could be sampled' });
      continue;
    }
    samples.set(machine, await takeSample(sampleOf(machine)));
  }
  return { samples, skipped };
}

/**
 * Judge the generated rows of one array.
 * @param rows - the generated rows.
 * @param samples - the samples by invocation class.
 * @param skipped - the classes the budget left unsampled.
 * @returns the judged rows with their verdicts.
 */
function judgeRows(rows, samples, skipped) {
  return rows.map(row => {
    const unsampled = skipped.find(entry => entry.machine === row.machine);
    if (unsampled !== undefined) return { ...row, status: 'untested', why: unsampled.why };
    const result = samples.get(row.machine);
    const boot = bootOf(result);
    if (boot === undefined) return { ...row, status: 'untested', why: 'the sample carries no boot' };
    const problems = row.term === undefined
      ? judgeDecision(decisionOf(row.machine), boot, result)
      : judgeTerm(terms.find(term => term.id === row.term), boot, result);
    return {
      ...row,
      status: problems.length === 0 ? 'pass' : 'fail',
      ...(problems.length === 0 ? {} : { problems }),
      observed: observedOf(result),
    };
  });
}

/**
 * Take the flow's sample, judge the generated arrays, and print the report.
 * @param options - the run's options.
 * @param options.generateOnly - generate the arrays without sampling.
 * @returns the run's summary, with `exitCode` 1 when a row failed.
 */
export async function run(options = {}) {
  const startedAt = Date.now();
  const deadline = startedAt + budget.flowBudgetMs;
  const generated = generateArrays();
  const ptestPath = writeArray('F5.ptest.json', {
    flow: 'F5',
    model: 'testing/flows/F5.md',
    harness: 'testing/flows/F5.harness.mjs',
    k,
    generated: 'from `terms` in the harness: one row per term at the invocation class that decides it; the other terms are listed under `negated` (or `held` when the same boot decides them)',
    size: generated.ptest.length,
    budget,
    rows: generated.ptest,
  });
  const ntestPath = writeArray('F5.ntest.json', {
    flow: 'F5',
    model: 'testing/flows/F5.md',
    harness: 'testing/flows/F5.harness.mjs',
    k,
    generated: 'strength-1 covering array over the model\'s one factor (the inner command line\'s four classes) under the negation constraint (the fully positive class is left to PTEST)',
    size: generated.ntest.length,
    excludedByConstraint: generated.ntestExcluded,
    budget,
    rows: generated.ntest,
  });

  const summary = {
    flow: 'F5',
    k,
    budget,
    surfaces,
    terms: terms.map(term => ({ id: term.id, surface: term.surface, clause: term.clause, checks: term.checks })),
    arrays: {
      ptest: { size: generated.ptest.length, path: ptestPath },
      ntest: { size: generated.ntest.length, path: ntestPath, excludedByConstraint: generated.ntestExcluded.length },
    },
    untestedCells,
    samples: [],
    judged: { ptest: [], ntest: [] },
    cells: [],
    cellsReached: 0,
    failingRows: [],
    untestedRows: [],
    exitCode: 0,
  };
  if (options.generateOnly === true) {
    summary.generatedOnly = true;
    process.stdout.write(JSON.stringify(summary, undefined, 2) + '\n');
    return summary;
  }

  const { samples, skipped } = await takeMachines([...generated.ptest, ...generated.ntest], deadline);
  for (const [machine, result] of samples) {
    summary.samples.push({ machine, ...observedOf(result) });
  }
  summary.unsampledMachines = skipped;

  summary.judged.ptest = judgeRows(generated.ptest, samples, skipped);
  summary.judged.ntest = judgeRows(generated.ntest, samples, skipped);

  summary.cells = decisions.map(decision => {
    const result = samples.get(decision.machine);
    if (result === undefined) {
      const unsampled = skipped.find(entry => entry.machine === decision.machine);
      return {
        decision: decision.id,
        machine: decision.machine,
        expect: decision.expect.kind,
        status: 'untested',
        why: unsampled === undefined ? 'the machine was not sampled' : unsampled.why,
      };
    }
    const boot = bootOf(result);
    if (boot === undefined) return { decision: decision.id, machine: decision.machine, expect: decision.expect.kind, status: 'untested', why: 'the sample carries no boot' };
    const problems = judgeDecision(decision, boot, result);
    return {
      decision: decision.id,
      machine: decision.machine,
      expect: decision.expect.kind,
      terms: decision.terms,
      status: problems.length === 0 ? 'pass' : 'fail',
      ...(problems.length === 0 ? {} : { problems, diagnostic: boot.failure === null ? null : boot.failure.message }),
      observed: observedOf(result),
    };
  });
  const allJudged = [...summary.judged.ptest, ...summary.judged.ntest];
  summary.cellsReached = summary.cells.filter(cell => cell.status !== 'untested').length;
  summary.failingRows = [...allJudged, ...summary.cells].filter(row => row.status === 'fail');
  summary.untestedRows = allJudged.filter(row => row.status === 'untested');
  summary.exitCode = summary.failingRows.length === 0 ? 0 : 1;
  summary.elapsedMs = Date.now() - startedAt;
  process.stdout.write(JSON.stringify(summary, undefined, 2) + '\n');
  return summary;
}

/** Section heading for the readable report. */
function heading(text) {
  process.stderr.write('\n' + text + '\n');
}

/** The run, when this file is the process's entry point. */
const isEntryPoint = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntryPoint) {
  const args = new Set(process.argv.slice(2));
  if (args.has('--help') || args.has('-h')) {
    process.stderr.write('usage: node testing/flows/F5.harness.mjs [--generate-only]\n');
    process.exit(0);
  }
  heading('F5 — 使用者在終端啟動');
  try {
    const summary = await run({ generateOnly: args.has('--generate-only') });
    heading('k = ' + String(summary.k) + '；PTEST ' + String(summary.arrays.ptest.size) + ' 列；NTEST ' + String(summary.arrays.ntest.size) + ' 列（排除 ' + String(summary.arrays.ntest.excludedByConstraint) + '）');
    for (const [array, rows] of Object.entries(summary.judged)) {
      for (const row of rows) {
        process.stderr.write(
          '  [' + array + ' ' + row.decision + ' ' + row.machine + (row.term === undefined ? '' : ' · ' + row.term) + '] ' + row.status +
            (row.status === 'fail' ? ' — ' + row.problems.join(' | ') : '') + '\n',
        );
      }
    }
    if (summary.generatedOnly !== true) {
      heading('決策格：' + String(summary.cellsReached) + ' / ' + String(summary.cells.length) + ' 格走過');
      for (const cell of summary.cells) {
        process.stderr.write(
          '  [' + cell.decision + ' ' + cell.machine + ' → ' + cell.expect + '] ' + cell.status +
            (cell.status === 'fail' ? ' — ' + cell.problems.join(' | ') : '') + '\n',
        );
      }
      for (const row of summary.failingRows) {
        process.stderr.write('\nfailing row:\n' + JSON.stringify(row, undefined, 2) + '\n');
      }
      for (const row of summary.untestedRows) {
        process.stderr.write('\nuntested row: ' + row.decision + ' ' + row.machine + ' — ' + row.why + '\n');
      }
    }
    process.exit(summary.exitCode);
  } catch (error) {
    if (error instanceof BenchFault) {
      process.stderr.write(JSON.stringify({ flow: 'F5', benchFault: { code: error.code, message: error.message, detail: error.detail } }, undefined, 2) + '\n');
      process.exit(1);
    }
    throw error;
  }
}
