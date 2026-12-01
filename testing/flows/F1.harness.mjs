#!/usr/bin/env node
/**
 * F1 — 第一次把應用裝起來: the flow's reference model and the harness that takes
 * its sample.
 *
 * The model is below as data (`terms`, `setClasses`, `selectionClasses`,
 * `operationClasses`, `decisions`, `untestedCells`) and is transcribed from
 * PRD §3 and §4 F1 (see `testing/flows/F1.md`, which carries the same tables
 * with the clause each row quotes). The harness does two things and no third:
 *
 *   1. it generates the two arrays from the model — `F1.ptest.json`, one row
 *      per term with the other terms negated, and `F1.ntest.json`, a
 *      strength-`k` covering array over the model's classes under the negation
 *      constraint — into `testing/generated/` (generated: never committed);
 *   2. it takes one sample per machine class through `testing/bench` — the only
 *      sampling instrument this flow may use (`REQ-A-C-3`) — and judges every
 *      generated row against the sample of its machine.
 *
 * It builds no fixture, starts no application itself, and decides no rule the
 * model does not already state. A sample that the bench cannot take is a bench
 * fault and ends the run with that fault verbatim; a row the bench cannot
 * observe is recorded as untested with its reason, never counted as a pass.
 *
 *   node testing/flows/F1.harness.mjs               # generate, sample, judge
 *   node testing/flows/F1.harness.mjs --generate-only
 *
 * `k` is 2 and must not be lowered (the task's budget clause): the longest
 * conjunction this flow states is "the bundled set is present" ∧ "its versions
 * are the manifest's".
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BenchFault, limits, takeSample } from '../bench/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(here, '..', '..');
const generatedRoot = join(repositoryRoot, 'testing', 'generated');

/** The strength of the covering array; the longest conjunction in this model is a pair. */
export const k = 2;

// `k` must not be lowered (the task's budget clause); a model whose strength is
// reduced is a different model, and the rows it would stop generating are the
// rows this flow exists to check.
if (k < 2) throw new Error('F1 models a conjunction of two terms, so the covering array cannot be weaker than k = 2');

/**
 * The harness budget, written here at the entry point and nowhere else.
 *
 * - `maxSamples` bounds how many machines this flow takes; the model needs one
 *   per (set × selection) class, six in all.
 * - `perSampleMs` is the bench's own per-sample budget, restated so a run of
 *   this flow cannot quietly exceed it.
 * - `flowBudgetMs` bounds the whole run of this flow.
 */
export const budget = Object.freeze({
  maxSamples: 6,
  perSampleMs: limits.sampleBudgetMs,
  flowBudgetMs: 10 * 60 * 1000,
});

/** Where the model's data surface stops and the presentation surface begins (A13). */
export const surfaces = Object.freeze({
  data: 'the boot result and the `uniterra.startupCheck` record the boot left: the classes, each row, the disabled and unsupported lists',
  presentation: 'the page the manager draws and the controls it does or does not render; the bench renders no window (A13 row 2)',
});

/**
 * The model's terms: one atomic claim each, with the clause it comes from.
 *
 * A term is what a row asserts; the arrays are generated from this list, so a
 * term added here is a row added there, and a term deleted here is a decision
 * the model no longer makes.
 *
 * `surface` says which half of `REQ-F-F1-2` the term can be decided on: `data`
 * is read off the boot and the record, `presentation` is not observable.
 */
export const terms = Object.freeze([
  {
    id: 'started',
    claim: '第一次啟動（boot A）在完整、被選取、版本符合清單的機器上進入 started。',
    surface: 'data',
    clause: 'PRD §3「啟動應用」列（apply）；§4 F1 正常路徑「啟動 → 校驗通過 → 介面出現」',
  },
  {
    id: 'set-equals-manifest',
    claim: '啟動後管理器那一類的名稱集合恰好等於清單為該 profile 宣告的成員，每個都在位且 enabled。',
    surface: 'data',
    clause: 'PRD §3「啟動應用」之後必須成立「bundled 集合與版本等於我方清單」；REQ-F-F1-1',
  },
  {
    id: 'version-pins-hold',
    claim: '每一個非 own 的 bundled 成員，其回報版本等於清單釘住的版本。',
    surface: 'data',
    clause: 'REQ-F-F1-1「版本為清單所定」；PRD §3 同列的不變式',
  },
  {
    id: 'user-class-empty',
    claim: '第一次啟動的機器沒有 user installed 插件：第二類為空，停用清單也為空。',
    surface: 'data',
    clause: 'REQ-F-F1-2（兩類分開呈現的第一類）＋ §4 F1「在哪裡看得見」的已安裝清單；D10/D11 的管理器不維護第二份名單',
  },
  {
    id: 'bundled-row-carries-no-control',
    claim: '管理器讀到的每一列 bundled 都不帶任何控制（沒有 remove、沒有 switch-off 的欄位）。',
    surface: 'data',
    clause: 'PRD §3 三列 refuse:無入口；REQ-F-F1-2；F1 必須永不發生「介面上看到任何可用於移除或關閉 bundled 的入口」',
  },
  {
    id: 'absent-member-refused',
    claim: '少一個 bundled 成員時，啟動不進入 started：校驗拒絕，訊息點名缺席的成員。',
    surface: 'data',
    clause: 'PRD §4 F1 拒絕路徑（與 F4 同一個拒絕類別「啟動失敗」）；REQ-F-F4-1 的拒絕在 F1 的期望是「集合不齊備就不會 started」',
  },
  {
    id: 'unpinned-member-refused',
    claim: '一個非 own 成員在清單以外的版本時，啟動不進入 started：校驗拒絕，訊息同時點名該成員與兩個版本。',
    surface: 'data',
    clause: 'REQ-F-F1-1 的版本面；PRD §3「啟動應用」的 refuse:啟動失敗',
  },
  {
    id: 'rebuild-keeps-the-set',
    claim: '同一台機器重複建置（執行應用自己的安裝階段）後，集合仍等於清單，boot B 仍 started。',
    surface: 'data',
    clause: 'PRD §4 F1 邊界行為「同一台機器重複建置，結果與第一次相同」',
  },
  {
    id: 'rebuild-does-not-install-a-member',
    claim: '重複建置不會把缺席的成員補上，也不會把它換成清單的版本：boot B 仍拒絕，且不進入 started。',
    surface: 'data',
    clause: 'PRD §3「使用者更新到新版本」只換清單內容；F4 必須永不發生「在校驗不通過時靜默替換或補上 bundled」',
  },
  {
    id: 'rebuild-restores-the-selection',
    claim: '重複建置把清單的選取寫回：一個未被選取的成員在 boot B 前回到 dsh.profile.bundles，boot B started。',
    surface: 'data',
    clause: 'PRD §4 F1 邊界行為「清單少一個，該插件在啟動前消失」與 §3「更新」列：安裝階段是 profile 選取的寫者（A4-3）；拒絕路徑的出路是重新建置（F1 拒絕路徑）',
  },
]);

/** The set-integrity classes the bench can place. */
export const setClasses = Object.freeze(['complete', 'member-absent', 'unpinned']);

/** The selection classes the bench can place. */
export const selectionClasses = Object.freeze(['all-selected', 'one-unselected']);

/** The operations a first run has: the start, and the install phase that a rebuild re-runs. */
export const operationClasses = Object.freeze(['start', 'rebuild']);

/**
 * The one class the model declares and cannot place.
 *
 * "建置未完成就啟動" is F1's own refusal path, and the bench cannot place a
 * machine without a build: the installer always makes the home, and the
 * installation member cannot be absent (`impossible-placement`). F1 samples
 * that refusal class through a missing bundled member instead — the PRD puts
 * the two in the same refusal class ("與 F4 同一個拒絕類別").
 */
export const unplaceableClasses = Object.freeze([
  {
    dimension: 'build',
    class: 'not-built',
    why: 'the bench always makes the home with the app\'s own installer and refuses to place the installation member absent (`impossible-placement`), so "not built" is not a machine this bench can carry',
  },
]);

/**
 * The decisions: one row per (set × selection × operation) cell, with the
 * expectation the PRD states for it.
 *
 * `expect` is `{ kind: 'apply' }` or `{ kind: 'refuse', includes, excludes }`,
 * where `includes` are substrings of the application's own refusal message that
 * must be present and `excludes` are substrings that must not be.
 */
export const decisions = Object.freeze([
  {
    id: 'D1',
    set: 'complete',
    selection: 'all-selected',
    operation: 'start',
    expect: { kind: 'apply' },
    clause: 'PRD §3「啟動應用」apply；§4 F1 正常路徑',
  },
  {
    id: 'D2',
    set: 'complete',
    selection: 'all-selected',
    operation: 'rebuild',
    expect: { kind: 'apply' },
    clause: 'PRD §4 F1 邊界行為「同一台機器重複建置，結果與第一次相同」',
  },
  {
    id: 'D3',
    set: 'complete',
    selection: 'one-unselected',
    operation: 'start',
    expect: {
      kind: 'refuse',
      includes: ['does not select it in dsh.profile.bundles'],
      excludes: [],
    },
    clause: 'PRD §3 的不變式「bundled 集合與版本等於我方清單」＋ D3（bundled 不可關閉）：未選取就是關閉，校驗拒絕',
  },
  {
    id: 'D4',
    set: 'complete',
    selection: 'one-unselected',
    operation: 'rebuild',
    expect: { kind: 'apply' },
    clause: 'PRD §4 F1 邊界行為「清單少一個，該插件在啟動前消失」：安裝階段把清單的選取寫回（A4-3）',
  },
  {
    id: 'D5',
    set: 'member-absent',
    selection: 'all-selected',
    operation: 'start',
    expect: {
      kind: 'refuse',
      includes: ['(ds-bot) is missing'],
      excludes: [],
    },
    clause: 'PRD §4 F1 拒絕路徑；§3「啟動應用」refuse:啟動失敗',
  },
  {
    id: 'D6',
    set: 'member-absent',
    selection: 'all-selected',
    operation: 'rebuild',
    expect: {
      kind: 'refuse',
      includes: ['(ds-bot) is missing'],
      excludes: [],
    },
    clause: 'F4 必須永不發生「在校驗不通過時靜默替換或補上 bundled」；F1 邊界行為不承諾補上第三方成員',
  },
  {
    id: 'D7',
    set: 'member-absent',
    selection: 'one-unselected',
    operation: 'start',
    expect: {
      kind: 'refuse',
      includes: ['(ds-bot) is missing', 'does not select it in dsh.profile.bundles'],
      excludes: [],
    },
    clause: '兩個獨立偏差同時成立時，校驗逐項列出（PRD §3 的判定沒有「部分通過」）',
  },
  {
    id: 'D8',
    set: 'member-absent',
    selection: 'one-unselected',
    operation: 'rebuild',
    expect: {
      kind: 'refuse',
      includes: ['(ds-bot) is missing'],
      excludes: ['does not select it in dsh.profile.bundles'],
    },
    clause: '重複建置修好選取、修不好缺席（§4 F1 邊界行為 × F4 不自動修復）',
  },
  {
    id: 'D9',
    set: 'unpinned',
    selection: 'all-selected',
    operation: 'start',
    expect: {
      kind: 'refuse',
      includes: ['(dshmarket) is at 1.85.0 but the bundled manifest pins 1.85.1'],
      excludes: [],
    },
    clause: 'REQ-F-F1-1 的版本面；§3「啟動應用」refuse:啟動失敗',
  },
  {
    id: 'D10',
    set: 'unpinned',
    selection: 'all-selected',
    operation: 'rebuild',
    expect: {
      kind: 'refuse',
      includes: ['(dshmarket) is at 1.85.0 but the bundled manifest pins 1.85.1'],
      excludes: [],
    },
    clause: 'F4 必須永不發生「靜默替換」；重複建置不重裝第三方成員',
  },
  {
    id: 'D11',
    set: 'unpinned',
    selection: 'one-unselected',
    operation: 'start',
    expect: {
      kind: 'refuse',
      includes: ['(dshmarket) is at 1.85.0 but the bundled manifest pins 1.85.1', 'does not select it in dsh.profile.bundles'],
      excludes: [],
    },
    clause: '兩個獨立偏差同時成立時，校驗逐項列出',
  },
  {
    id: 'D12',
    set: 'unpinned',
    selection: 'one-unselected',
    operation: 'rebuild',
    expect: {
      kind: 'refuse',
      includes: ['(dshmarket) is at 1.85.0 but the bundled manifest pins 1.85.1'],
      excludes: ['does not select it in dsh.profile.bundles'],
    },
    clause: '重複建置修好選取、修不好版本（§4 F1 邊界行為 × F4 不自動修復）',
  },
]);

/**
 * The decisions this model declares but cannot decide, each with its reason.
 *
 * These are reported on every run: a run that skips them silently would read as
 * a pass over half of `REQ-F-F1-2`.
 */
export const untestedCells = Object.freeze([
  {
    id: 'U1',
    cell: '使用者要求移除 bundled（任何機器狀態）→ refuse:無入口',
    surface: 'presentation',
    why: 'the bench has no route that asks the product to remove a bundled member and no page that could draw the control; the record it reads carries no control field at all (A13 row 2). REQ-F-F1-2 的呈現面由 `T04` 的 client 檢查與 `V07` 的 view model 承擔。',
  },
  {
    id: 'U2',
    cell: '使用者要求關閉 bundled（任何機器狀態）→ refuse:無入口',
    surface: 'presentation',
    why: '同上：紀錄沒有可關閉的欄位，頁面不在取樣面。',
  },
  {
    id: 'U3',
    cell: '使用者在管理器裡對 bundled 發出移除或關閉要求 → refuse:無入口',
    surface: 'presentation',
    why: '管理器套件自己的 `decide` 會拒絕（`reason: "no-entrypoint"`），但那條路徑不經 bench 的取樣面；頁面不畫控制這一半屬於 `T04`/`V07`（A13 第二列）。',
  },
  {
    id: 'U4',
    cell: 'start × 建置未完成 → refuse:啟動失敗',
    surface: 'data',
    why: 'bench 的 `impossible-placement`：installation 成員不能缺席，home 永遠由應用自己的安裝器建立。F1 的拒絕路徑以「缺一員」取樣，PRD 說兩者同一個拒絕類別。',
  },
  {
    id: 'U5',
    cell: '版本等於清單 × origin = own',
    surface: 'data',
    why: '校驗對 own 成員豁免版本比對（`packages/uniterra-startup-check/src/startup-check.js:221`，`member.origin !== \'own\'`），清單對 own 寫的是哨兵 `0.0.0-workspace`，而紀錄回報的是 workspace 副本自己的版本（`0.0.0`、`1.17.0`、`0.10.0`）。因此本模型只對非 own 成員斷言版本相等，own 只斷言「在位、被選取、enabled」。',
  },
  {
    id: 'U6',
    cell: '新版本清單多一個／少一個 bundled',
    surface: 'data',
    why: 'A13 第三列：換一份清單不是機器能帶的東西；清單的宣告面由 `V03` 驗「清單 → 生成 profile」的對應。',
  },
  {
    id: 'U7',
    cell: '檔案存在但內容被改',
    surface: 'data',
    why: 'PRD §10 未決；校驗自己把這一項記在 `unsupported`（`bundled-file-contents-not-checked`），不是本流程能判的。',
  },
  {
    id: 'U8',
    cell: '已安裝清單／管理器畫面上「沒有移除與關閉」的呈現',
    surface: 'presentation',
    why: 'A13 第二列：管理器頁面與它畫哪些控制不在取樣面；`V07` 驗 view model，`T04` 的 client 檢查驗頁面。',
  },
]);

/** One machine class: the state description and the sample that places it. */
const machineDescriptions = Object.freeze({
  'complete/all-selected': { set: {} },
  'complete/one-unselected': { set: { notComposed: ['dsh-pet'] } },
  'member-absent/all-selected': { set: { absent: ['ds-bot'] } },
  'member-absent/one-unselected': { set: { absent: ['ds-bot'], notComposed: ['dsh-pet'] } },
  'unpinned/all-selected': { set: { version: { dshmarket: '1.85.0' } } },
  'unpinned/one-unselected': { set: { version: { dshmarket: '1.85.0' }, notComposed: ['dsh-pet'] } },
});

/**
 * The sample for one machine class: the state plus the app's own install phase,
 * so one sample carries both operations (boot A: start, boot B: rebuild).
 * @param id - the machine class id, `set/selection`.
 * @returns the bench sample description.
 */
export function sampleOf(id) {
  const state = machineDescriptions[id];
  if (state === undefined) throw new Error('the model names no machine class ' + JSON.stringify(id));
  return {
    id: 'f1-' + id.replaceAll('/', '-'),
    note:
      'F1 machine class ' + id + ': ' + JSON.stringify(state.set) +
      '; the app\'s own install phase follows the first boot, so boot B samples the rebuild.',
    ...state,
    advance: { install: true },
  };
}

/**
 * The term ids the model says hold on one (machine class, operation) cell.
 * @param machine - the machine class id.
 * @param operation - `start` or `rebuild`.
 * @returns the term ids.
 */
function termsHeld(machine, operation) {
  const [set, selection] = machine.split('/');
  const complete = set === 'complete' && selection === 'all-selected';
  const held = [];
  if (complete) held.push('started', 'set-equals-manifest', 'version-pins-hold', 'user-class-empty', 'bundled-row-carries-no-control');
  if (set !== 'complete') held.push(set === 'member-absent' ? 'absent-member-refused' : 'unpinned-member-refused');
  if (selection !== 'all-selected' && operation === 'start') held.push('does-not-select');
  if (operation === 'rebuild') {
    if (complete) held.push('rebuild-keeps-the-set');
    if (set !== 'complete') held.push('rebuild-does-not-install-a-member');
    if (set !== 'complete' && selection !== 'all-selected') held.push('rebuild-restores-the-selection');
  }
  return held;
}

/**
 * The cells one term is asserted on: the model row that turns the term on.
 * Terms with no cell in the generated operations are presentation-only claims
 * and are reported through `untestedCells` instead.
 */
const termCells = Object.freeze({
  started: { machine: 'complete/all-selected', operation: 'start' },
  'set-equals-manifest': { machine: 'complete/all-selected', operation: 'start' },
  'version-pins-hold': { machine: 'complete/all-selected', operation: 'start' },
  'user-class-empty': { machine: 'complete/all-selected', operation: 'start' },
  'bundled-row-carries-no-control': { machine: 'complete/all-selected', operation: 'start' },
  'absent-member-refused': { machine: 'member-absent/all-selected', operation: 'start' },
  'unpinned-member-refused': { machine: 'unpinned/all-selected', operation: 'start' },
  'rebuild-keeps-the-set': { machine: 'complete/all-selected', operation: 'rebuild' },
  'rebuild-does-not-install-a-member': { machine: 'member-absent/all-selected', operation: 'rebuild' },
  'rebuild-restores-the-selection': { machine: 'complete/one-unselected', operation: 'rebuild' },
});

/**
 * The decision one (machine class, operation) cell is judged by.
 * @param machine - the machine class id.
 * @param operation - `start` or `rebuild`.
 * @returns the decision.
 */
function decisionOf(machine, operation) {
  const [set, selection] = machine.split('/');
  const decision = decisions.find(row => row.set === set && row.selection === selection && row.operation === operation);
  if (decision === undefined) throw new Error('the model has no decision for ' + machine + ' × ' + operation);
  return decision;
}

/**
 * Whether a generated row is a negative row: its machine carries a deviation
 * from the first-run state, or the model expects a refusal there.
 * @param row - the generated row.
 * @returns whether the row is negative.
 */
function isNegative(row) {
  const [set, selection] = row.machine.split('/');
  return set !== 'complete' || selection !== 'all-selected';
}

/** Every value combination of the model's three dimensions. */
function grid() {
  const rows = [];
  for (const set of setClasses) {
    for (const selection of selectionClasses) {
      for (const operation of operationClasses) {
        rows.push({ set, selection, operation, machine: set + '/' + selection });
      }
    }
  }
  return rows;
}

/**
 * Every class pair one row contributes, as `dimension=value|dimension=value`.
 * @param row - one grid row.
 * @returns the pairs.
 */
function pairsOf(row) {
  const dimensions = [
    ['set', row.set],
    ['selection', row.selection],
    ['operation', row.operation],
  ];
  const pairs = [];
  for (let left = 0; left < dimensions.length; left += 1) {
    for (let right = left + 1; right < dimensions.length; right += 1) {
      pairs.push(dimensions[left].join('=') + '|' + dimensions[right].join('='));
    }
  }
  return pairs;
}

/**
 * A greedy strength-2 covering array over the model's dimensions.
 * @returns the rows of the array, in generation order.
 */
function coveringArray() {
  const candidates = grid();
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
 * Build one generated row: what it asserts, what it negates, and the machine it
 * needs. A row is executable on its own: the machine description is carried in
 * the row.
 * @param options - the row's identity and cell.
 * @param options.array - `ptest` or `ntest`.
 * @param options.index - the row's 1-based index within its array.
 * @param options.machine - the machine class id.
 * @param options.operation - `start` or `rebuild`.
 * @param options.term - the asserted term, for a PTEST row.
 * @returns the generated row.
 */
function rowOf({ array, index, machine, operation, term }) {
  const decision = decisionOf(machine, operation);
  const held = new Set(termsHeld(machine, operation));
  const negated = terms.filter(candidate => candidate.id !== term && !held.has(candidate.id)).map(candidate => candidate.id);
  const alsoHeld = term === undefined ? [] : terms.filter(candidate => candidate.id !== term && held.has(candidate.id)).map(candidate => candidate.id);
  return {
    array,
    row: index,
    ...(term === undefined ? {} : { term }),
    machine,
    operation,
    sample: sampleOf(machine),
    expect: decision.expect,
    decision: decision.id,
    negated,
    ...(alsoHeld.length === 0
      ? {}
      : {
          held: alsoHeld.map(id => ({ term: id, why: '與被斷言的詞同在一次取樣：同一個 boot 的兩個讀數不能互相取反' })),
        }),
    clause: decision.clause,
  };
}

/**
 * Generate both arrays from the model.
 * @returns {{ ptest: object[], ntest: object[], ntestExcluded: object[] }} the
 *   arrays and the rows the negation constraint kept out.
 */
export function generateArrays() {
  const ptest = terms
    .filter(term => termCells[term.id] !== undefined)
    .map((term, index) => rowOf({ array: 'ptest', index: index + 1, term: term.id, ...termCells[term.id] }));
  const ptestTermsWithoutCell = terms.filter(term => termCells[term.id] === undefined).map(term => term.id);

  const ntest = [];
  const ntestExcluded = [];
  for (const candidate of coveringArray()) {
    const row = {
      array: 'ntest',
      row: ntest.length + 1,
      machine: candidate.machine,
      operation: candidate.operation,
      sample: sampleOf(candidate.machine),
      expect: decisionOf(candidate.machine, candidate.operation).expect,
      decision: decisionOf(candidate.machine, candidate.operation).id,
      negated: terms
        .filter(term => !new Set(termsHeld(candidate.machine, candidate.operation)).has(term.id))
        .map(term => term.id),
      clause: decisionOf(candidate.machine, candidate.operation).clause,
    };
    if (!isNegative(row)) {
      ntestExcluded.push({ ...row, why: 'negation constraint: this row asserts the fully positive cell the PTEST array already holds, so it adds no refusal coverage' });
      continue;
    }
    ntest.push(row);
  }
  return { ptest, ntest, ntestExcluded, ptestTermsWithoutCell };
}

/**
 * The application's own refusal markers for one decision.
 * @param decision - the model row.
 * @returns the substring lists.
 */
function refusalMarkers(decision) {
  return {
    includes: decision.expect.kind === 'refuse' ? decision.expect.includes : [],
    excludes: decision.expect.kind === 'refuse' ? decision.expect.excludes : [],
  };
}

/**
 * Judge one boot against the model's expectation.
 * @param decision - the model row.
 * @param boot - the bench's boot result.
 * @param declared - the bench's declared members for the profile.
 * @returns the problems found; empty means the expectation held.
 */
function judgeBoot(decision, boot, declared) {
  const problems = [];
  const record = boot.manager;
  if (decision.expect.kind === 'apply') {
    if (boot.outcome !== 'started') problems.push('the run did not reach started: outcome ' + JSON.stringify(boot.outcome) + (boot.failure === null ? '' : ' (' + boot.failure.message + ')'));
    if (record.kind !== 'record') {
      problems.push('the manager has no record to read: ' + JSON.stringify(record.why ?? record.kind));
      return problems;
    }
    const names = record.bundled.map(row => row.name).sort();
    const wanted = declared.map(member => member.bundle).sort();
    if (JSON.stringify(names) !== JSON.stringify(wanted)) {
      const missing = wanted.filter(name => !names.includes(name));
      const extra = names.filter(name => !wanted.includes(name));
      problems.push('the bundled class is not the manifest\'s set: missing ' + JSON.stringify(missing) + ', unexpected ' + JSON.stringify(extra));
    }
    const off = record.bundled.filter(row => row.enabled !== true).map(row => row.name);
    if (off.length > 0) problems.push('bundled rows reported as not enabled: ' + JSON.stringify(off));
    for (const member of declared) {
      if (member.origin === 'own') continue; // U5: the check exempts own members from the pin
      const row = record.bundled.find(candidate => candidate.name === member.bundle);
      if (row === undefined) continue;
      if (row.version !== member.version) problems.push('bundled row ' + member.bundle + ' is at ' + JSON.stringify(row.version) + ' but the manifest pins ' + JSON.stringify(member.version));
    }
    if (record.user.length !== 0) problems.push('the user class is not empty: ' + JSON.stringify(record.user.map(row => row.name)));
    if (record.disabled.length !== 0) problems.push('the disabled list is not empty: ' + JSON.stringify(record.disabled.map(row => row.name)));
    const withControl = record.bundled.filter(row => row.controls !== undefined);
    if (withControl.length > 0) problems.push('bundled rows carry a control: ' + JSON.stringify(withControl.map(row => ({ name: row.name, controls: row.controls }))));
    return problems;
  }
  const markers = refusalMarkers(decision);
  if (boot.outcome !== 'failed') problems.push('the run reached ' + JSON.stringify(boot.outcome) + ' instead of failing the start');
  if (record.kind !== 'absent') problems.push('a refused start left a manager record (' + record.kind + ') instead of none');
  const message = boot.failure === null ? '' : boot.failure.message;
  for (const marker of markers.includes) {
    if (!message.includes(marker)) problems.push('the refusal does not name ' + JSON.stringify(marker) + ': ' + JSON.stringify(message));
  }
  for (const marker of markers.excludes) {
    if (message.includes(marker)) problems.push('the refusal still names ' + JSON.stringify(marker) + ': ' + JSON.stringify(message));
  }
  return problems;
}

/**
 * The boot a row is judged on: the first boot for `start`, the second for
 * `rebuild`.
 * @param sample - the bench result.
 * @param operation - `start` or `rebuild`.
 * @returns the boot, or undefined when the sample has no such boot.
 */
function bootOf(sample, operation) {
  return operation === 'start' ? sample.boots[0] : sample.boots[1];
}

/**
 * Take the machines one generated array set needs, at most `maxSamples`.
 * @param rows - every generated row.
 * @param deadline - the flow's deadline, in epoch milliseconds.
 * @returns the samples by machine class id, and the rows the budget left unsampled.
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
 * Collect the rows judged on one boot and print the verdicts.
 * @param rows - the generated rows of one array.
 * @param samples - the samples by machine class.
 * @param skipped - the machines the budget left unsampled.
 * @returns the judged rows with their verdicts.
 */
function judgeRows(rows, samples, skipped) {
  const judged = [];
  for (const row of rows) {
    if (skipped.some(entry => entry.machine === row.machine)) {
      judged.push({ ...row, status: 'untested', why: skipped.find(entry => entry.machine === row.machine).why });
      continue;
    }
    const sample = samples.get(row.machine);
    const boot = bootOf(sample, row.operation);
    if (boot === undefined) {
      judged.push({ ...row, status: 'untested', why: 'the sample carries no boot for ' + row.operation });
      continue;
    }
    const problems = judgeBoot(decisionOf(row.machine, row.operation), boot, sample.declared);
    judged.push({
      ...row,
      status: problems.length === 0 ? 'pass' : 'fail',
      ...(problems.length === 0 ? {} : { problems }),
      observed: {
        phase: boot.phase,
        outcome: boot.outcome,
        failure: boot.failure === null ? null : boot.failure.message,
        manager: boot.manager.kind,
        ...(boot.manager.kind === 'record'
          ? {
              bundled: boot.manager.bundled.length,
              user: boot.manager.user.length,
              disabled: boot.manager.disabled.length,
            }
          : {}),
        after: boot.after,
      },
    });
  }
  return judged;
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
    flow: 'F1',
    model: 'testing/flows/F1.md',
    harness: 'testing/flows/F1.harness.mjs',
    k,
    generated: 'from `terms` and `decisions` in the harness: one row per term, the other terms negated where the model constructs their negation',
    size: generated.ptest.length,
    budget,
    rows: generated.ptest,
  };
  const ntestBody = {
    flow: 'F1',
    model: 'testing/flows/F1.md',
    harness: 'testing/flows/F1.harness.mjs',
    k,
    generated: 'strength-2 covering array over set × selection × operation, under the negation constraint (the fully positive cell is left to PTEST)',
    size: generated.ntest.length,
    excludedByConstraint: generated.ntestExcluded,
    budget,
    rows: generated.ntest,
  };
  const ptestPath = writeArray('F1.ptest.json', ptestBody);
  const ntestPath = writeArray('F1.ntest.json', ntestBody);

  const summary = {
    flow: 'F1',
    k,
    budget,
    surfaces,
    terms: terms.map(term => ({ id: term.id, surface: term.surface, clause: term.clause })),
    arrays: {
      ptest: { size: generated.ptest.length, path: ptestPath },
      ntest: { size: generated.ntest.length, path: ntestPath, excludedByConstraint: generated.ntestExcluded.length },
    },
    unplaceableClasses,
    untestedCells,
    samples: [],
    judged: { ptest: [], ntest: [] },
    failingRows: [],
    exitCode: 0,
  };
  if (options.generateOnly === true) {
    summary.generatedOnly = true;
    process.stdout.write(JSON.stringify(summary, undefined, 2) + '\n');
    return summary;
  }

  const rows = [...generated.ptest, ...generated.ntest];
  const { samples, skipped } = await takeMachines(rows, deadline);
  for (const [machine, sample] of samples) {
    summary.samples.push({
      machine,
      sample: sample.sample,
      boots: sample.boots.map(boot => ({
        phase: boot.phase,
        after: boot.after,
        outcome: boot.outcome,
        exitCode: boot.exitCode,
        elapsedMs: boot.elapsedMs,
        manager: boot.manager.kind,
        failure: boot.failure === null ? null : boot.failure.message,
      })),
    });
  }
  summary.unsampledMachines = skipped;

  summary.judged.ptest = judgeRows(generated.ptest, samples, skipped);
  summary.judged.ntest = judgeRows(generated.ntest, samples, skipped);
  // The decision table itself: every cell of set × selection × operation, so the
  // report can say which (operation × state) cells this run actually walked.
  summary.cells = decisions.map(decision => {
    const machine = decision.set + '/' + decision.selection;
    const sample = samples.get(machine);
    if (sample === undefined) {
      const unsampled = skipped.find(entry => entry.machine === machine);
      return {
        decision: decision.id,
        machine,
        operation: decision.operation,
        expect: decision.expect.kind,
        status: 'untested',
        why: unsampled === undefined ? 'the machine was not sampled' : unsampled.why,
      };
    }
    const boot = bootOf(sample, decision.operation);
    const problems = judgeBoot(decision, boot, sample.declared);
    return {
      decision: decision.id,
      machine,
      operation: decision.operation,
      expect: decision.expect.kind,
      status: problems.length === 0 ? 'pass' : 'fail',
      ...(problems.length === 0 ? {} : { problems, failure: boot.failure === null ? null : boot.failure.message }),
      observed: {
        phase: boot.phase,
        outcome: boot.outcome,
        manager: boot.manager.kind,
        ...(boot.manager.kind === 'record'
          ? { bundled: boot.manager.bundled.length, user: boot.manager.user.length, disabled: boot.manager.disabled.length }
          : {}),
      },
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
    process.stderr.write('usage: node testing/flows/F1.harness.mjs [--generate-only]\n');
    process.exit(0);
  }
  heading('F1 — 第一次把應用裝起來');
  try {
    const summary = await run({ generateOnly: args.has('--generate-only') });
    heading('k = ' + String(summary.k) + '；PTEST ' + String(summary.arrays.ptest.size) + ' 列；NTEST ' + String(summary.arrays.ntest.size) + ' 列');
    for (const [array, rows] of Object.entries(summary.judged)) {
      for (const row of rows) {
        process.stderr.write(
          '  [' + array + ' ' + row.decision + ' ' + row.machine + ' × ' + row.operation + '] ' + row.status +
            (row.status === 'fail' ? ' — ' + row.problems.join(' | ') : '') + '\n',
        );
      }
    }
    if (summary.cells !== undefined) {
      heading('決策格：' + String(summary.cellsReached) + ' / ' + String(summary.cells.length) + ' 格走過');
      for (const cell of summary.cells) {
        process.stderr.write(
          '  [' + cell.decision + ' ' + cell.machine + ' × ' + cell.operation + ' → ' + cell.expect + '] ' + cell.status +
            (cell.status === 'fail' ? ' — ' + cell.problems.join(' | ') : '') + '\n',
        );
      }
    }
    for (const row of summary.failingRows) {
      process.stderr.write('\nfailing row:\n' + JSON.stringify(row, undefined, 2) + '\n');
    }
    for (const row of summary.untestedRows ?? []) {
      process.stderr.write('\nuntested row: ' + row.decision + ' ' + row.machine + ' × ' + row.operation + ' — ' + row.why + '\n');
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
