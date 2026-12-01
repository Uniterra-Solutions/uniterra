#!/usr/bin/env node
/**
 * F6 — 使用者建置並啟動桌面應用: the flow's decision model and the harness that
 * takes the sample it can take.
 *
 * The model is below as data (`terms`, `stateClasses`, `resultClasses`,
 * `decisions`, `unreachableCells`, `untestedCells`, `structuralClaims`) and is
 * transcribed from PRD §3 and §4 F6, with each row carrying the clause it
 * quotes (see `testing/flows/F6.md`, which holds the same tables and the
 * verbatim seam quotes). The harness does two things and no third:
 *
 *   1. it generates the two arrays from the model — `F6.ptest.json`, one row
 *      per term, and `F6.ntest.json`, a strength-`k` covering array over the
 *      reachable cells under the negation constraint — into
 *      `testing/generated/` (generated: never committed);
 *   2. it takes the one sample this flow's machine can be sampled through
 *      `testing/bench` — the only sampling instrument this flow may use
 *      (`REQ-A-C-3`) — judges every generated row it can judge against it, and
 *      reports the rest as untested with their reasons.
 *
 * A benched machine carries no checkout: its own bundles are copies under the
 * scratch home (only the startup check is linked from this tree), and the
 * installation anchor is the installed `dsh`, so `locateRepository` answers
 * `undefined` before the build state is even read (`src/desktop.js:112–119`).
 * The one machine this flow can place is therefore `no-checkout`, and the one
 * cell it can walk is the verb's refusal. The already-built cell and the three
 * build results are named `untested` with the seam that decides each, never
 * counted as passes; a real build is not simulated by a stand-in here, because
 * a stand-in would not pass through `T05`'s own branches.
 *
 * The desktop profile cannot be booted through the CLI — the launcher reserves
 * the name for the Electron application (`apps/cli/src/args.ts:83–85`) — so the
 * window the verb launches is judged structurally: the profile the Electron
 * application boots (`apps/desktop/src/paths.ts:19`) must carry the manifest's
 * members for `desktop`, read through the bench's own manifest reader rather
 * than parsed a seventh time.
 *
 *   node testing/flows/F6.harness.mjs               # generate, sample, judge
 *   node testing/flows/F6.harness.mjs --generate-only
 *
 * `k` is 2 and must not be lowered (the task's budget clause): the longest
 * conjunction this flow states is the cell itself — the build state
 * (`已建置` / `未建置` / the bench's `no-checkout`) ∧ the build result
 * (`建置成功` / `建置失敗` / `建置中斷` / no build run).
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BenchFault, limits, takeSample } from '../bench/index.mjs';
import { membersOf, readBundledManifest } from '../bench/lib/bundled-manifest.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(here, '..', '..');
const generatedRoot = join(repositoryRoot, 'testing', 'generated');

/** The strength of the covering array; the longest conjunction in this model is a pair. */
export const k = 2;

// `k` must not be lowered (the task's budget clause); a model whose strength is
// reduced is a different model, and the rows it would stop generating are the
// cells this flow exists to check.
if (k < 2) throw new Error('F6 models a conjunction of two classes (build state ∧ build result), so the covering array cannot be weaker than k = 2');

/**
 * The harness budget, written here at the entry point and nowhere else.
 *
 * - `maxSamples` is 1: the flow's grid has five reachable cells and the bench
 *   can carry exactly one of them (`no-checkout`), so a second sample would be
 *   a second copy of the same machine.
 * - `perSampleMs` is the bench's own per-sample budget, restated so a run of
 *   this flow cannot quietly exceed it.
 * - `flowBudgetMs` bounds the whole run of this flow.
 */
export const budget = Object.freeze({
  maxSamples: 1,
  perSampleMs: limits.sampleBudgetMs,
  flowBudgetMs: 5 * 60 * 1000,
});

/** Where the model's surfaces stop: the boot/terminal output, the profile file, the window (A13). */
export const surfaces = Object.freeze({
  data: 'the boot result and the verb\'s own lines: whether the launcher exited before ready, with what code, and what the verb printed to stdout and stderr',
  structural: 'the generated profile the Electron application boots (`profiles/desktop/package.json`) against the bundled manifest, read through the bench\'s own manifest reader',
  presentation: 'the desktop window itself: whether one opened, and what it drew; the bench renders no window (A13 row 1)',
});

/**
 * The model's terms: one atomic claim each, with the clause it comes from.
 *
 * Every term is a claim about the one cell the bench can carry — the verb
 * arriving on a machine with no checkout. The claims the model makes about the
 * already-built and not-built states are the decisions below, not terms: a term
 * is a row the arrays can judge, and those rows have no machine here (they are
 * `untestedCells`).
 */
export const terms = Object.freeze([
  {
    id: 'no-checkout-refused',
    claim: '在沒有 checkout 的機器上，`desktop` 動詞拒絕：啟動失敗，動詞自己的句子說沒有任何可建置的 checkout。',
    surface: 'data',
    clause: 'PRD §3「使用者執行 `uniterra desktop`」列；§4 F6 拒絕路徑「建置失敗時不啟動，使用者看到失敗原因」的第一個前提（沒有原始碼可建）；`src/desktop.js:112–116`',
  },
  {
    id: 'non-zero-exit',
    claim: '這次拒絕以非零退出碼結束（`FAILED_EXIT_CODE = 1`），不是 0 也不是訊號。',
    surface: 'data',
    clause: 'task Flow「無視窗且非零退出」；`src/desktop.js:26–27`、`112–116`',
  },
  {
    id: 'refusal-says-why',
    claim: '拒絕的句子說出原因：它點名要找的建置入口（`scripts/build-vendored-dsh.mjs`）與它搜尋的起點（bundle 與 installation 的 anchor），不是一句泛用的失敗。',
    surface: 'data',
    clause: 'REQ-F-F6-2「並顯示失敗原因」；§8「建置失敗與原因」；`src/desktop.js:114`',
  },
  {
    id: 'refusal-claims-no-window',
    claim: '動詞自己說「No desktop window was opened.」——產品的句子把「沒有視窗」講出來，而不是默默結束。',
    surface: 'data',
    clause: '§4 F6 必須永不發生「建置失敗後留下一個可被誤認為成功啟動的視窗」；`src/desktop.js:114`',
  },
  {
    id: 'nothing-built',
    claim: '這次啟動沒有執行建置：stdout 沒有 `building it from this checkout first` 與 `running <entry>` 這兩行，所以建置入口一個都沒有被呼叫。',
    surface: 'data',
    clause: '§4 F6 正常路徑「若尚未建置則先…建置」的反面：沒有原始碼就沒有建置；`src/desktop.js:122–125`',
  },
  {
    id: 'nothing-launched',
    claim: '這次啟動沒有執行啟動：stdout 沒有 `launching the desktop application` 這一行，所以啟動命令一個都沒有被呼叫。',
    surface: 'data',
    clause: '§4 F6 必須永不發生；`src/desktop.js:146–148`',
  },
  {
    id: 'check-ran-before-the-verb',
    claim: '拒絕發生在校驗之後：這一 boot 留下了校驗者寫的紀錄（`uniterra.startupCheck`），且失敗句是 CLI 自己的 `uniterra-cli: …`，所以這個失敗不是 F4 的啟動失敗。',
    surface: 'data',
    clause: 'REQ-A-J-2（校驗在載入順序最前）；§4 F6 邊界「建置成功但校驗不通過（走 F4）」的反面：這裡是校驗通過而動詞拒絕；`manifests/bundled.json` 的成員順序',
  },
]);

/** The build-state classes: what the verb's two questions can answer before it builds. */
export const stateClasses = Object.freeze(['built', 'not-built', 'no-checkout']);

/**
 * The build-result classes: how the run's build step ends.
 *
 * `not-run` is a real class, not a missing value: a built machine runs no
 * build, and a machine with no checkout cannot run one. Merging the two into
 * "no build" would hide that the verb refuses before the build on one of them.
 */
export const resultClasses = Object.freeze(['not-run', 'build-succeeded', 'build-failed', 'build-interrupted']);

/**
 * The machines the bench cannot carry, and why. The bench's own sample schema
 * accepts only `id`, `note`, `profile`, `args`, `set`, `advance` and
 * `userAction`; there is no field for a checkout, and the build record lives
 * outside the profile (`<home>/uniterra/desktop-build.json`), which the bench
 * never writes (its README: the only profile fields it writes are
 * `dependencies` and `dsh.profile.bundles`).
 */
export const unplaceableClasses = Object.freeze([
  {
    dimension: 'state',
    class: 'built',
    why: 'a benched machine carries no checkout: its own bundles are copies under the scratch home (only the startup check is linked from this tree) and the installation anchor is the installed dsh, so locateRepository returns undefined at src/desktop.js:112–114 before judgeBuildState reads the record. The record it would read is <home>/uniterra/desktop-build.json (src/build-state.js:77–79), and no sample field can place a file in the home.',
  },
  {
    dimension: 'state',
    class: 'not-built',
    why: 'a benched machine carries no checkout, so a build state of `not-built` cannot be placed: a checkout is what a build would run in, and carrying one would mean letting the real build run, which A13 excludes offline (its row 6: `desktop` 真的建置 is not samplable offline).',
  },
  {
    dimension: 'result',
    class: 'build-succeeded',
    why: 'a build result exists only where a build ran, and no machine the bench can carry has a checkout to build from; a stand-in would not pass through T05\'s own decision branches, so the harness simulates no build (see F6.md §7).',
  },
  {
    dimension: 'result',
    class: 'build-failed',
    why: 'the same reason; a build that exits non-zero also needs the real entry to run, which A13 excludes.',
  },
  {
    dimension: 'result',
    class: 'build-interrupted',
    why: 'the same reason; an interrupted build is a signal to the real entry, which no sample description can cause.',
  },
]);

/**
 * The decisions: one row per reachable (build state × build result) cell, with
 * the expectation the PRD states for it.
 *
 * `expect` is `{ kind: 'launch', withBuild }` — the verb reaches the launch and
 * ends with the application's code, after a build when `withBuild` — or
 * `{ kind: 'refuse', includes, excludes }`, where `includes` are substrings of
 * the verb's own refusal message that must be present and `excludes` are
 * substrings that must not be.
 *
 * Every cell expects the startup check's record to be present: the check is
 * selected before this verb's row (REQ-A-J-2), so a refusal here is the verb's,
 * not the check's.
 */
export const decisions = Object.freeze([
  {
    id: 'D1',
    state: 'built',
    result: 'not-run',
    expect: { kind: 'launch', withBuild: false },
    clause: 'REQ-F-F6-1「已建置 → 直接啟動」；§4 F6 邊界行為「已建置過再次執行（不重建，直接啟動）」；`src/desktop.js:120–121`',
  },
  {
    id: 'D2',
    state: 'not-built',
    result: 'build-succeeded',
    expect: { kind: 'launch', withBuild: true },
    clause: 'REQ-F-F6-1「若尚未建置則先在本機建置，建置成功後才啟動桌面應用」；§4 F6 正常路徑；`src/desktop.js:122–144`',
  },
  {
    id: 'D3',
    state: 'not-built',
    result: 'build-failed',
    expect: {
      kind: 'refuse',
      includes: ['the desktop build failed (exit', 'No desktop window was opened', 'the next run builds again'],
      excludes: ['launching the desktop application'],
    },
    clause: 'REQ-F-F6-2「建置失敗時不啟動，並顯示失敗原因」；§4 F6 拒絕路徑與必須永不發生；`src/desktop.js:130–133`',
  },
  {
    id: 'D4',
    state: 'not-built',
    result: 'build-interrupted',
    expect: {
      kind: 'refuse',
      includes: ['the desktop build failed (signal', 'No desktop window was opened', 'the next run builds again'],
      excludes: ['launching the desktop application'],
    },
    clause: '§4 F6 邊界行為「建置中斷（下次執行重新建置）」＋ task Flow 的不變式；`src/desktop.js:53–56`、`130–133`；`src/build-state.js:5–10`',
  },
  {
    id: 'D5',
    state: 'no-checkout',
    result: 'not-run',
    expect: {
      kind: 'refuse',
      includes: [
        'no checkout carrying scripts/build-vendored-dsh.mjs was found',
        'there is nothing to build the desktop from',
        'No desktop window was opened.',
      ],
      excludes: ['the desktop build failed', 'launching the desktop application'],
    },
    clause: '§4 F6 的正常路徑與拒絕路徑都要求「有原始碼可建」；`src/desktop.js:112–116`；本格是 bench 唯一能帶的機器',
  },
]);

/**
 * The (state × result) combinations the code makes empty, so the model states
 * them as empty rather than as untested: no machine can be in one, and a row
 * for one would be a machine the product cannot make.
 *
 * This is also where the task file's flow is re-projected: it pairs 已建置 with
 * 建置成功／失敗／中斷, but a machine the verb judges built never runs a build
 * (`src/desktop.js:120–121`), so 已建置 ∧ 建置成功 is D1 — the recorded build
 * stands — and 已建置 ∧ {建置失敗, 建置中斷} do not exist.
 */
export const unreachableCells = Object.freeze([
  {
    state: 'built',
    result: 'build-failed',
    why: 'when the build state is built the verb does not spawn the build at all: it says the recorded build is present and launches it (`src/desktop.js:120–121`). A built machine therefore has no build result for this run.',
  },
  {
    state: 'built',
    result: 'build-interrupted',
    why: 'the same reason: no build runs, so no signal can end one.',
  },
  {
    state: 'not-built',
    result: 'not-run',
    why: 'a not-built state always enters the build (`src/desktop.js:122–144`); there is no "not built and no attempt" state in the verb.',
  },
  {
    state: 'no-checkout',
    result: 'build-succeeded',
    why: 'the refusal precedes any build (`src/desktop.js:112–116`), so a machine with no checkout cannot have a build result.',
  },
  {
    state: 'no-checkout',
    result: 'build-failed',
    why: 'the same reason: there is nothing to build the desktop from, so nothing can fail a build.',
  },
  {
    state: 'no-checkout',
    result: 'build-interrupted',
    why: 'the same reason: no build runs, so no signal can end one.',
  },
]);

/**
 * The decisions this model states but cannot decide, each with its reason.
 *
 * These are reported on every run: a run that skipped them silently would read
 * as a pass over both requirements, while three of the five reachable cells
 * would be missing.
 */
export const untestedCells = Object.freeze([
  {
    id: 'U1',
    cell: 'D1 已建置 × 不建置 → 直接啟動',
    surface: 'data',
    why: 'a benched machine carries no checkout (its own bundles are copies under the scratch home; the installation anchor is the installed dsh), so `locateRepository` is undefined at `src/desktop.js:112–114` and the build-state record is never read. That record is `<home>/uniterra/desktop-build.json` (`src/build-state.js:77–79`), and no sample field places a checkout or a file in the home. The launch itself also blocks the tree before the bench\'s readiness marker, so the bench would report `boot-not-observable`, not "a window opened".',
  },
  {
    id: 'U2',
    cell: 'D2 未建置 × 建置成功 → 建置後啟動',
    surface: 'data',
    why: 'a real build cannot be sampled offline (A13 row 6): it needs the checkout and the whole vendored install/build entry (`scripts/build-vendored-dsh.mjs`), and the launch owns the terminal (`spawnSync`, `src/process.js:30–32`) so the CLI row blocks the boot before `appReady`; the bench\'s readiness instrument cannot see a window. Not sampled, and no stand-in is used in its place: a stand-in would not go through `T05`\'s own branches (`src/desktop.js:122–144`).',
  },
  {
    id: 'U3',
    cell: 'D3 未建置 × 建置失敗 → 無視窗且非零退出',
    surface: 'data',
    why: 'the same machine as U2 (a checkout) plus a build that exits non-zero; no sample field expresses either, and running the real build is out of scope (A13). The refusal branch itself is `src/desktop.js:130–133`.',
  },
  {
    id: 'U4',
    cell: 'D4 未建置 × 建置中斷 → 無視窗且非零退出，下次重新建置',
    surface: 'data',
    why: 'the same machine as U3 plus a signal to the build child; no sample description can cause one. The branch is `src/desktop.js:53–56` (`endedAs`) and `130–133`; the record is written only after a zero exit and the artifacts (`src/desktop.js:134–143`), so an interrupted run records nothing (`src/build-state.js:5–10`).',
  },
  {
    id: 'U5',
    cell: '「已建置」的判定本身：紀錄在，但屬於別的 checkout／壞掉／產物已不在 → 重新建置',
    surface: 'data',
    why: '`judgeBuildState` has four not-built answers — record absent, unreadable, belonging to another checkout, or its artifacts missing (`src/build-state.js:148–159`) — and each is reachable on a real machine. None is placeable here: the record lives under `<home>/uniterra/` and no sample writes there. This is the state the task file calls 已建置, read as the verb\'s judgement rather than as a file on disk.',
  },
  {
    id: 'U6',
    cell: '啟動半步：啟動命令起不來／應用非零退出 → 動詞報告並回傳該碼',
    surface: 'data',
    why: 'it needs a launch (see U1/U2). The branches are `src/desktop.js:146–154`; the bench would see the launcher\'s blocking row rather than the application\'s exit code.',
  },
  {
    id: 'U7',
    cell: '視窗真的開了（flow 的「視窗開啟」那一半）',
    surface: 'presentation',
    why: 'the bench renders no window (A13 row 1) and observes the launcher process, not a renderer. What is observable, and is asserted, is the verb\'s own launch line and its absence on a refusal; a rendered window is a UI fact.',
  },
  {
    id: 'U8',
    cell: '被啟動的桌面應用自己 boot `desktop` profile 後，那個 profile 的啟動校驗通過',
    surface: 'structural',
    why: 'the launcher reserves the profile name for the Electron application (`vendor/dsh-harness/apps/cli/src/args.ts:83–85`: `error: profile "desktop" is managed exclusively by the Electron application`), so the CLI cannot boot it and no sample can. The profile\'s bundle list is judged structurally instead (S1); the desktop-side boot is not sampled.',
  },
]);

/**
 * The claims the model makes about the launch target without a machine: the
 * profile the Electron application boots, read from the generated profile and
 * the bundled manifest.
 */
export const structuralClaims = Object.freeze([
  {
    id: 'S1',
    claim: '電子應用 boot 的 profile 是 `desktop`，而它選取的 bundle 清單恰好等於清單為 `desktop` 宣告的成員、且順序相同（所以啟動校驗排在它所判定的成員之前）。',
    clause: 'A12（桌面那條路的 profile 改名為 `desktop`）；`vendor/dsh-harness/apps/desktop/src/paths.ts:19`；REQ-F-F6-1 的「啟動桌面應用 → 校驗 → 介面出現」；REQ-A-J-2 的順序',
    file: 'profiles/desktop/package.json',
  },
  {
    id: 'S2',
    claim: '`desktop` profile 不選殼層的動詞插件（`uniterra-cli`）：桌面的入口是應用本身，不是殼層（A10）。',
    clause: 'A10（`uniterra-desktop` 沒有殼層呼叫者；桌面的入口是應用）；`manifests/bundled.json` 的 `cli` 成員只列 `uniterra`',
    file: 'manifests/bundled.json',
  },
]);

/**
 * The one machine class the bench can carry for this flow: a machine whose own
 * bundles resolve to no checkout.
 */
export const sampledMachine = 'no-checkout/not-run';

/** The sample the one sampled machine is taken from. */
const sampleDescription = Object.freeze({
  id: 'f6-no-checkout',
  note:
    'F6: the desktop verb arriving on a machine that carries no checkout. A benched machine has none — its own bundles are copies under the scratch home and the installation anchor is the installed dsh — so the verb refuses at locateRepository before it reads any build state. This is the only cell in F6 whose machine the bench can carry.',
  profile: 'uniterra',
  args: ['desktop'],
});

/**
 * The sample for one machine class, or null when the bench cannot carry it.
 * @param machine - the machine class id, `state/result`.
 * @returns the bench sample description, or null.
 */
export function sampleOf(machine) {
  if (machine !== sampledMachine) return null;
  return { ...sampleDescription };
}

/** The machine a decision is judged on. */
function machineOf(decision) {
  return decision.state + '/' + decision.result;
}

/**
 * The decision on one reachable cell.
 * @param machine - the machine class id.
 * @returns the decision.
 */
function decisionOf(machine) {
  const [state, result] = machine.split('/');
  const decision = decisions.find(row => row.state === state && row.result === result);
  if (decision === undefined) throw new Error('the model has no decision for ' + machine);
  return decision;
}

/**
 * The cells the model reaches: the decisions. The grid has twelve combinations;
 * `unreachableCells` lists the six the code makes empty, and they are not part
 * of this list because no machine can be in one.
 * @returns the reachable cells, as decisions.
 */
function reachableCells() {
  return decisions;
}

/**
 * Every class pair one cell contributes, as `dimension=value|dimension=value`.
 * @param cell - one cell.
 * @returns the pairs.
 */
function pairsOf(cell) {
  return ['state=' + cell.state + '|result=' + cell.result];
}

/**
 * A greedy strength-2 covering array over the reachable cells.
 * @returns the cells of the array, in generation order.
 */
function coveringArray() {
  const candidates = reachableCells();
  const uncovered = new Set(candidates.flatMap(pairsOf));
  const rows = [];
  while (uncovered.size > 0) {
    let best = candidates[0];
    let bestGain = -1;
    for (const candidate of candidates) {
      const gain = pairsOf(candidate).filter(pair => uncovered.has(pair)).length;
      if (gain > bestGain) {
        best = candidate;
        bestGain = gain;
      }
    }
    rows.push(best);
    for (const pair of pairsOf(best)) uncovered.delete(pair);
  }
  return rows;
}

/**
 * Whether a cell is the fully positive one: the machine is already built, and
 * the run launches it. That cell is left to PTEST; every other reachable cell
 * either carries a deviation from the built state or expects a refusal.
 * @param decision - the cell.
 * @returns whether the cell is fully positive.
 */
function isFullyPositive(decision) {
  return decision.expect.kind === 'launch' && decision.state === 'built';
}

/**
 * Build one generated row: what it asserts, the cell it needs, and the sample
 * when the bench can carry that cell.
 * @param options - the row's identity and cell.
 * @param options.array - `ptest` or `ntest`.
 * @param options.index - the row's 1-based index within its array.
 * @param options.decision - the cell's decision.
 * @param options.term - the asserted term, for a PTEST row.
 * @returns the generated row.
 */
function rowOf({ array, index, decision, term }) {
  const machine = machineOf(decision);
  const sample = sampleOf(machine);
  const unplaceable = sample === null
    ? unplaceableClasses.find(entry => entry.class === decision.state || entry.class === decision.result)
    : undefined;
  return {
    array,
    row: index,
    ...(term === undefined ? {} : { term }),
    machine,
    decision: decision.id,
    sample,
    ...(unplaceable === undefined ? {} : { unplaceable: unplaceable.why }),
    expect: decision.expect,
    // The model says none of the terms is false on the one cell it can read, so
    // a row carries no negation; a row on an unplaceable cell carries none
    // either, because the sample never read it. `held` records what the same
    // boot also settles.
    negated: [],
    ...(term === undefined
      ? {}
      : { held: terms.filter(candidate => candidate.id !== term).map(candidate => ({ term: candidate.id, why: '與被斷言的詞同在一次取樣：同一個 boot 的讀數不能互相取反' })) }),
    clause: decision.clause,
  };
}

/**
 * Generate both arrays from the model.
 * @returns {{ ptest: object[], ntest: object[], ntestExcluded: object[] }} the
 *   arrays and the cells the negation constraint kept out.
 */
export function generateArrays() {
  const ptest = terms.map((term, index) =>
    rowOf({ array: 'ptest', index: index + 1, term: term.id, decision: decisionOf(sampledMachine) }),
  );

  const ntest = [];
  const ntestExcluded = [];
  for (const cell of coveringArray()) {
    const row = rowOf({ array: 'ntest', index: ntest.length + 1, decision: cell });
    if (isFullyPositive(cell)) {
      ntestExcluded.push({
        ...row,
        why: 'negation constraint: this row asserts the fully positive cell (already built → launched), which the PTEST array and the structural claim S1 already carry, so it adds no refusal coverage',
      });
      continue;
    }
    ntest.push(row);
  }
  return { ptest, ntest, ntestExcluded };
}

/** The failure message of a boot, or the empty string. */
function messageOf(boot) {
  return boot.failure === null ? '' : boot.failure.message;
}

/** Whether one stdout line starts with a prefix. */
function stdoutSays(boot, prefix) {
  return boot.stdout.some(line => line.startsWith(prefix));
}

/**
 * The judges for the model's terms, one per term. A judge returns the problems
 * it found; empty means the claim held on the boot.
 */
const termJudges = Object.freeze({
  'no-checkout-refused': boot => {
    const problems = [];
    if (boot.outcome !== 'failed') problems.push('the run reached ' + JSON.stringify(boot.outcome) + ' instead of failing the start');
    const message = messageOf(boot);
    if (!message.includes('no checkout carrying scripts/build-vendored-dsh.mjs was found')) {
      problems.push('the failure does not name the missing checkout: ' + JSON.stringify(message));
    }
    if (!message.startsWith('uniterra-cli: ')) problems.push('the failure is not the verb\'s own line: ' + JSON.stringify(message));
    return problems;
  },
  'non-zero-exit': boot => {
    if (typeof boot.exitCode !== 'number') return ['the boot ended with ' + JSON.stringify(boot.exitCode) + ' instead of an exit code'];
    if (boot.exitCode === 0) return ['the verb ended with exit code 0 instead of a non-zero code'];
    return [];
  },
  'refusal-says-why': boot => {
    const message = messageOf(boot);
    const problems = [];
    if (!message.includes('no checkout carrying scripts/build-vendored-dsh.mjs was found')) {
      problems.push('the refusal does not name the entry it looked for: ' + JSON.stringify(message));
    }
    if (!/above this bundle or the installation \(\/.+\)/.test(message)) {
      problems.push('the refusal does not name the anchor it searched from: ' + JSON.stringify(message));
    }
    if (!message.includes('there is nothing to build the desktop from')) {
      problems.push('the refusal does not say why there is nothing to build: ' + JSON.stringify(message));
    }
    return problems;
  },
  'refusal-claims-no-window': boot => {
    const message = messageOf(boot);
    if (!message.includes('No desktop window was opened.')) {
      return ['the refusal does not say no window was opened: ' + JSON.stringify(message)];
    }
    return [];
  },
  'nothing-built': boot => {
    const problems = [];
    if (stdoutSays(boot, 'uniterra-cli: building it from this checkout first')) {
      problems.push('the verb entered the build (stdout: ' + JSON.stringify(boot.stdout) + ')');
    }
    if (stdoutSays(boot, 'uniterra-cli: running ')) {
      problems.push('the verb spawned the build entry (stdout: ' + JSON.stringify(boot.stdout) + ')');
    }
    return problems;
  },
  'nothing-launched': boot => {
    if (stdoutSays(boot, 'uniterra-cli: launching the desktop application')) {
      return ['the verb reached the launch (stdout: ' + JSON.stringify(boot.stdout) + ')'];
    }
    return [];
  },
  'check-ran-before-the-verb': (boot, sample) => {
    const problems = [];
    if (boot.manager.kind !== 'record') {
      problems.push('the boot left no startup-check record, so the failure may be the check\'s: ' + JSON.stringify(boot.manager.why ?? boot.manager.kind));
    } else if (boot.manager.bundled.length !== sample.declared.length) {
      problems.push('the record names ' + String(boot.manager.bundled.length) + ' members but the manifest declares ' + String(sample.declared.length));
    }
    if (!messageOf(boot).startsWith('uniterra-cli: ')) {
      problems.push('the failure line is not the CLI verb\'s: ' + JSON.stringify(messageOf(boot)));
    }
    return problems;
  },
});

/**
 * Judge one launch expectation against a boot.
 *
 * Not ran in this flow — no machine with a checkout can be placed — but written
 * so a future instrument that can observe a launch is judged by the same model
 * rather than by a second one.
 * @param expect - the decision's expectation.
 * @param boot - the bench's boot result.
 * @returns the problems found.
 */
function judgeLaunch(expect, boot) {
  const problems = [];
  if (!stdoutSays(boot, 'uniterra-cli: launching the desktop application')) {
    problems.push('the verb did not reach the launch: no "launching the desktop application" line on stdout');
  }
  if (expect.withBuild && !stdoutSays(boot, 'uniterra-cli: building it from this checkout first')) {
    problems.push('the verb launched without building a checkout it had not built');
  }
  if (!expect.withBuild && stdoutSays(boot, 'uniterra-cli: building it from this checkout first')) {
    problems.push('the verb built a checkout it had already built');
  }
  if (boot.failure !== null && /the desktop (application|build) (could not start|failed)/.test(boot.failure.message)) {
    problems.push('the launch was not reached: ' + JSON.stringify(boot.failure.message));
  }
  if (typeof boot.exitCode !== 'number') {
    problems.push('the launcher ended with ' + JSON.stringify(boot.exitCode) + ' instead of the application\'s code');
  }
  if (boot.manager.kind !== 'record') {
    problems.push('the launch did not leave the startup check\'s record: ' + JSON.stringify(boot.manager.why ?? boot.manager.kind));
  }
  return problems;
}

/**
 * Judge one refusal expectation against a boot.
 * @param expect - the decision's expectation.
 * @param boot - the bench's boot result.
 * @returns the problems found.
 */
function judgeRefusal(expect, boot) {
  const problems = [];
  if (boot.outcome !== 'failed') problems.push('the run reached ' + JSON.stringify(boot.outcome) + ' instead of failing the start');
  if (typeof boot.exitCode !== 'number' || boot.exitCode === 0) {
    problems.push('the refusal did not end the start with a non-zero exit code: ' + JSON.stringify(boot.exitCode));
  }
  const message = messageOf(boot);
  for (const marker of expect.includes ?? []) {
    if (!message.includes(marker)) problems.push('the refusal does not name ' + JSON.stringify(marker) + ': ' + JSON.stringify(message));
  }
  for (const marker of expect.excludes ?? []) {
    if (message.includes(marker)) problems.push('the refusal still names ' + JSON.stringify(marker) + ': ' + JSON.stringify(message));
  }
  if (boot.manager.kind !== 'record') {
    problems.push('the startup check left no record, so this refusal is not the desktop verb\'s: ' + JSON.stringify(boot.manager.why ?? boot.manager.kind));
  }
  return problems;
}

/**
 * Judge one decision against one boot.
 * @param decision - the cell's decision.
 * @param boot - the bench's boot result.
 * @returns the problems found; empty means the expectation held.
 */
function judgeDecision(decision, boot) {
  if (decision.expect.kind === 'launch') return judgeLaunch(decision.expect, boot);
  return judgeRefusal(decision.expect, boot);
}

/**
 * Judge the one structural claim about the launch target: the profile the
 * Electron application boots carries the manifest's members for `desktop`, in
 * the manifest's order, and does not select the shell's verb plugin.
 * @returns the rows with their verdicts.
 */
export function judgeStructural() {
  const manifest = readBundledManifest();
  const wanted = membersOf(manifest, 'desktop');
  const wantedNames = wanted.map(member => member.bundle);
  const path = join(repositoryRoot, 'profiles', 'desktop', 'package.json');
  const rows = [];

  let parsed;
  let problems = [];
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    problems.push('the generated desktop profile cannot be read: ' + path + ' (' + String(error.message) + ')');
  }
  if (problems.length === 0) {
    const selected = parsed?.dsh?.profile?.bundles;
    if (!Array.isArray(selected)) {
      problems.push('the generated desktop profile selects no bundle list at dsh.profile.bundles: ' + path);
    } else if (JSON.stringify(selected) !== JSON.stringify(wantedNames)) {
      const missing = wantedNames.filter(name => !selected.includes(name));
      const extra = selected.filter(name => !wantedNames.includes(name));
      const outOfOrder = wantedNames.every(name => selected.includes(name)) && JSON.stringify(selected) !== JSON.stringify(wantedNames);
      problems.push(
        'the desktop profile is not the manifest\'s list: missing ' + JSON.stringify(missing) +
          ', unexpected ' + JSON.stringify(extra) + (outOfOrder ? ', order differs' : ''),
      );
    }
    rows.push({
      claim: structuralClaims[0],
      status: problems.length === 0 ? 'pass' : 'fail',
      ...(problems.length === 0 ? {} : { problems }),
      observed: {
        file: path,
        selected: Array.isArray(selected) ? selected : null,
        declared: wantedNames,
      },
    });
  } else {
    rows.push({ claim: structuralClaims[0], status: 'fail', problems, observed: { file: path, selected: null, declared: wantedNames } });
  }

  const cliDeclared = wantedNames.includes('uniterra-cli');
  const manifestCli = membersOf(manifest, 'uniterra').some(member => member.bundle === 'uniterra-cli');
  const secondProblems = [];
  if (cliDeclared) {
    secondProblems.push('the manifest lists the shell\'s verb plugin (uniterra-cli) as a member of the desktop profile, so the launched window would run the shell again (A10)');
  }
  if (!manifestCli) {
    secondProblems.push('the manifest does not list uniterra-cli for the uniterra profile, so the shell has no verb plugin at all (A12/A2-12)');
  }
  rows.push({
    claim: structuralClaims[1],
    status: secondProblems.length === 0 ? 'pass' : 'fail',
    ...(secondProblems.length === 0 ? {} : { problems: secondProblems }),
    observed: { declaredForDesktop: wantedNames, declaredForShell: membersOf(manifest, 'uniterra').map(member => member.bundle) },
  });
  return rows;
}

/**
 * Take the flow's one machine, at most `maxSamples`.
 * @param deadline - the flow's deadline, in epoch milliseconds.
 * @returns the sample, and the machines the budget left unsampled.
 */
async function takeMachines(deadline) {
  const skipped = [];
  if (Date.now() >= deadline) {
    skipped.push({ machine: sampledMachine, why: 'the flow\'s ' + String(budget.flowBudgetMs) + 'ms budget was used up before this machine could be sampled' });
    return { sample: null, skipped };
  }
  if (budget.maxSamples < 1) {
    skipped.push({ machine: sampledMachine, why: 'the flow budget allows ' + String(budget.maxSamples) + ' samples and the model needs one' });
    return { sample: null, skipped };
  }
  return { sample: await takeSample(sampleDescription), skipped };
}

/**
 * Collect the rows judged on the one boot and print the verdicts.
 * @param rows - the generated rows of one array.
 * @param sample - the bench's sample, or null when it could not be taken.
 * @param skipped - the machines the budget left unsampled.
 * @returns the judged rows with their verdicts.
 */
function judgeRows(rows, sample, skipped) {
  const judged = [];
  for (const row of rows) {
    if (row.sample === null || sample === null) {
      const why = row.sample === null
        ? (row.unplaceable ?? 'the bench carries no machine for this cell')
        : (skipped.find(entry => entry.machine === row.machine)?.why ?? 'the sample was not taken');
      judged.push({ ...row, status: 'untested', why });
      continue;
    }
    const boot = sample.boots[0];
    if (boot === undefined) {
      judged.push({ ...row, status: 'untested', why: 'the sample carries no boot' });
      continue;
    }
    const problems = row.term === undefined
      ? judgeDecision(decisionOf(row.machine), boot)
      : termJudges[row.term](boot, sample);
    judged.push({
      ...row,
      status: problems.length === 0 ? 'pass' : 'fail',
      ...(problems.length === 0 ? {} : { problems }),
      observed: {
        phase: boot.phase,
        outcome: boot.outcome,
        exitCode: boot.exitCode,
        failure: boot.failure === null ? null : boot.failure.message,
        manager: boot.manager.kind,
        ...(boot.manager.kind === 'record' ? { bundled: boot.manager.bundled.length } : {}),
        stdout: boot.stdout,
      },
    });
  }
  return judged;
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
  const ptestBody = {
    flow: 'F6',
    model: 'testing/flows/F6.md',
    harness: 'testing/flows/F6.harness.mjs',
    k,
    generated: 'from `terms` and `decisions` in the harness: one row per term, on the one cell the bench can carry',
    size: generated.ptest.length,
    budget,
    rows: generated.ptest,
  };
  const ntestBody = {
    flow: 'F6',
    model: 'testing/flows/F6.md',
    harness: 'testing/flows/F6.harness.mjs',
    k,
    generated: 'strength-2 covering array over the reachable (build state × build result) cells, under the negation constraint (the fully positive cell is left to PTEST)',
    size: generated.ntest.length,
    excludedByConstraint: generated.ntestExcluded,
    budget,
    rows: generated.ntest,
  };
  mkdirSync(generatedRoot, { recursive: true });
  const ptestPath = join(generatedRoot, 'F6.ptest.json');
  const ntestPath = join(generatedRoot, 'F6.ntest.json');
  writeFileSync(ptestPath, JSON.stringify(ptestBody, undefined, 2) + '\n');
  writeFileSync(ntestPath, JSON.stringify(ntestBody, undefined, 2) + '\n');

  const summary = {
    flow: 'F6',
    k,
    budget,
    surfaces,
    terms: terms.map(term => ({ id: term.id, surface: term.surface, clause: term.clause })),
    arrays: {
      ptest: { size: generated.ptest.length, path: ptestPath },
      ntest: { size: generated.ntest.length, path: ntestPath, excludedByConstraint: generated.ntestExcluded.length },
    },
    unplaceableClasses,
    unreachableCells,
    untestedCells,
    structuralClaims,
    samples: [],
    judged: { ptest: [], ntest: [] },
    failingRows: [],
    exitCode: 0,
  };
  summary.structural = judgeStructural();
  if (options.generateOnly === true) {
    summary.generatedOnly = true;
    process.stdout.write(JSON.stringify(summary, undefined, 2) + '\n');
    return summary;
  }

  const { sample, skipped } = await takeMachines(deadline);
  summary.unsampledMachines = skipped;
  if (sample !== null) {
    summary.samples.push({
      machine: sampledMachine,
      sample: sample.sample,
      args: sample.args,
      declared: sample.declared,
      boots: sample.boots.map(boot => ({
        phase: boot.phase,
        after: boot.after,
        outcome: boot.outcome,
        exitCode: boot.exitCode,
        signal: boot.signal,
        elapsedMs: boot.elapsedMs,
        manager: boot.manager.kind,
        failure: boot.failure === null ? null : boot.failure.message,
        stdout: boot.stdout,
      })),
      discarded: sample.machine.discarded,
    });
  }

  const rows = [...generated.ptest, ...generated.ntest];
  summary.judged.ptest = judgeRows(generated.ptest, sample, skipped);
  summary.judged.ntest = judgeRows(generated.ntest, sample, skipped);
  // The decision table itself: every reachable cell, so the report can say
  // which (build state × result) cells this run actually walked.
  summary.cells = decisions.map(decision => {
    const machine = machineOf(decision);
    if (machine !== sampledMachine || sample === null) {
      const untested = untestedCells.find(cell => cell.cell.startsWith(decision.id + ' ') || cell.cell.startsWith(decision.id + '　'));
      const why = untested !== undefined
        ? untested.why
        : machine !== sampledMachine
          ? 'the bench carries no machine for ' + machine
          : (skipped.find(entry => entry.machine === machine)?.why ?? 'the sample was not taken');
      return {
        decision: decision.id,
        machine,
        expect: decision.expect.kind,
        status: 'untested',
        why,
      };
    }
    const boot = sample.boots[0];
    const problems = judgeDecision(decision, boot);
    return {
      decision: decision.id,
      machine,
      expect: decision.expect.kind,
      status: problems.length === 0 ? 'pass' : 'fail',
      ...(problems.length === 0 ? {} : { problems, failure: boot.failure === null ? null : boot.failure.message }),
      observed: {
        phase: boot.phase,
        outcome: boot.outcome,
        exitCode: boot.exitCode,
        manager: boot.manager.kind,
        ...(boot.manager.kind === 'record' ? { bundled: boot.manager.bundled.length } : {}),
      },
    };
  });
  const failureRows = [...summary.judged.ptest, ...summary.judged.ntest, ...summary.cells, ...summary.structural];
  summary.cellsReached = summary.cells.filter(cell => cell.status !== 'untested').length;
  summary.failingRows = failureRows.filter(row => row.status === 'fail');
  // The array rows the bench could not observe, so the report names them; the
  // untested decision cells are printed in the cells section and are not repeated here.
  summary.untestedRows = [...summary.judged.ptest, ...summary.judged.ntest].filter(row => row.status === 'untested');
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
    process.stderr.write('usage: node testing/flows/F6.harness.mjs [--generate-only]\n');
    process.exit(0);
  }
  heading('F6 — 使用者建置並啟動桌面應用');
  try {
    const summary = await run({ generateOnly: args.has('--generate-only') });
    heading('k = ' + String(summary.k) + '；PTEST ' + String(summary.arrays.ptest.size) + ' 列；NTEST ' + String(summary.arrays.ntest.size) + ' 列');
    for (const [array, rows] of Object.entries(summary.judged)) {
      for (const row of rows) {
        process.stderr.write(
          '  [' + array + ' ' + row.decision + ' ' + row.machine + (row.term === undefined ? '' : ' · ' + row.term) + '] ' + row.status +
            (row.status === 'fail' ? ' — ' + row.problems.join(' | ') : '') + '\n',
        );
      }
    }
    if (summary.cells !== undefined) {
      heading('決策格：' + String(summary.cellsReached) + ' / ' + String(summary.cells.length) + ' 格走過');
      for (const cell of summary.cells) {
        process.stderr.write(
          '  [' + cell.decision + ' ' + cell.machine + ' → ' + cell.expect + '] ' + cell.status +
            (cell.status === 'fail' ? ' — ' + cell.problems.join(' | ') : '') + (cell.status === 'untested' ? ' — ' + cell.why : '') + '\n',
        );
      }
    }
    heading('結構判讀：' + summary.structural.map(row => row.claim.id + ' ' + row.status).join('；'));
    for (const row of summary.structural) {
      process.stderr.write('  [' + row.claim.id + '] ' + row.status + (row.status === 'fail' ? ' — ' + row.problems.join(' | ') : '') + '\n');
    }
    for (const row of summary.failingRows) {
      process.stderr.write('\nfailing row:\n' + JSON.stringify(row, undefined, 2) + '\n');
    }
    for (const row of summary.untestedRows ?? []) {
      process.stderr.write('\nuntested row: ' + row.decision + ' ' + (row.machine ?? '') + ' — ' + (row.why ?? '') + '\n');
    }
    process.exit(summary.exitCode);
  } catch (error) {
    if (error instanceof BenchFault) {
      process.stderr.write(JSON.stringify({ benchFault: { code: error.code, message: error.message, detail: error.detail } }, undefined, 2) + '\n');
      process.exit(1);
    }
    throw error;
  }
}
