#!/usr/bin/env node
/**
 * F1 — 第一次把應用裝起來: the flow's reference model and the harness that takes
 * its sample.
 *
 * The model is below as data (`terms`, `setClasses`, `selectionClasses`,
 * `operationClasses`, `decisions`, `untestedCells`, `implementationChoices`)
 * and is transcribed from PRD §3 and §4 F1 (see `testing/flows/F1.md`, which
 * carries the same tables with the clause each row quotes). The harness does two
 * things and no third:
 *
 *   1. it generates the two arrays from the model — `F1.ptest.json`, one row
 *      per decision cell (the cell's primary term asserted, every other term
 *      carried as held or negated), and `F1.ntest.json`, a strength-`k`
 *      covering array over the model's classes under the negation constraint —
 *      into `testing/generated/` (generated: never committed);
 *   2. it takes one sample per machine class through `testing/bench` — the only
 *      sampling instrument this flow may use (`REQ-A-C-3`) — and judges every
 *      generated row against the sample of its machine. The judgement reads the
 *      row's `term`, `held` and `negated` lists: a term the row asserts must be
 *      observed on the sample and a term it negates must not be.
 *
 * It builds no fixture, starts no application itself, and decides no rule the
 * model does not already state. A sample that the bench cannot take is a bench
 * fault and ends the run with that fault verbatim; a row the bench cannot
 * observe is recorded as untested with its reason, and an untested row or cell
 * makes the run fail — a budget that silently drops coverage is not a pass.
 *
 *   node testing/flows/F1.harness.mjs               # generate, sample, judge
 *   node testing/flows/F1.harness.mjs --generate-only
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BenchFault, limits, takeSample } from '../bench/index.mjs';
import { viewOf } from '../../packages/uniterra-plugin-manager/src/view.js';

const here = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(here, '..', '..');
const generatedRoot = join(repositoryRoot, 'testing', 'generated');

/** The strength of the covering array; the longest conjunction in this model is a pair. */
export const k = 2;

/** The dimensions the covering array is generated over, in tuple order. */
export const dimensions = Object.freeze(['set', 'selection', 'operation']);

// `k` must not be lowered (the task's budget clause); a model whose strength is
// reduced is a different model, and the rows it would stop generating are the
// rows this flow exists to check.
if (k < 2) throw new Error('F1 models a conjunction of two terms, so the covering array cannot be weaker than k = 2');
if (k > dimensions.length) {
  throw new Error(
    'F1 has only ' + String(dimensions.length) + ' dimensions (set × selection × operation), so no strength-' +
      String(k) + ' array exists',
  );
}

/**
 * The harness budget, written here at the entry point and nowhere else.
 *
 * - `maxSamples` bounds how many machines this flow takes. It is a ceiling above
 *   the model's machine count, never an equality: the model needs one per
 *   (set × selection) class — eight in all — and a model that grows past the
 *   ceiling fails loudly instead of turning cells untested with exit 0.
 * - `perSampleMs` is the bench's own per-sample budget, restated so a run of
 *   this flow cannot quietly exceed it.
 * - `flowBudgetMs` bounds the whole run of this flow.
 */
export const budget = Object.freeze({
  maxSamples: 12,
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
 * term added here is a row (or a held/negated entry) there, and a term deleted
 * here is a decision the model no longer makes. Each term is judged against the
 * boot its row names: `started` is about that boot, not a fixed boot A.
 *
 * `surface` says which half of `REQ-F-F1-2` the term can be decided on: `data`
 * is read off the boot and the record, `presentation` is not observable.
 */
export const terms = Object.freeze([
  {
    id: 'started',
    claim: '這一行所判的那一次開機進入 started；不進入 started 的機器停在啟動失敗。',
    surface: 'data',
    clause: 'PRD §3「啟動應用」列（apply）；§4 F1 正常路徑「啟動 → 校驗通過 → 介面出現」',
  },
  {
    id: 'set-equals-manifest',
    claim: '一次完成的校驗，其管理器那一類的名稱集合恰好等於清單為該 profile 宣告的成員，每個都在位且 enabled。',
    surface: 'data',
    clause: 'PRD §3「啟動應用」之後必須成立「bundled 集合與版本等於我方清單」；REQ-F-F1-1',
  },
  {
    id: 'version-pins-hold',
    claim: '每一個 bundled 成員（own 與非 own 都算）的回報版本等於清單為它釘住的版本。',
    surface: 'data',
    clause: 'REQ-F-F1-1「版本為清單所定」；PRD §3 同列的不變式；A14 之後 own 成員也在比較之內（`startup-check.js:243-254`）',
  },
  {
    id: 'user-class-empty',
    claim: '這一行所判的開機沒有 user installed 插件：第二類為空，停用清單也為空。',
    surface: 'data',
    clause: 'REQ-F-F1-2（兩類分開呈現的第一類）＋ §4 F1「在哪裡看得見」的已安裝清單；D10/D11 的管理器不維護第二份名單',
  },
  {
    id: 'bundled-row-carries-no-control',
    claim: '管理器讀到的每一列 bundled 都不帶任何控制：啟動檢查寫的紀錄列沒有 controls 欄位，而管理器從那份紀錄算出的頁面模型對 bundled 的每一列給出空的 controls。',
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
    claim: '一個 bundled 成員（own 或第三方）在清單以外的版本時，啟動不進入 started：校驗拒絕，訊息同時點名該成員與兩個版本。',
    surface: 'data',
    clause: 'REQ-F-F1-1 的版本面；PRD §3「啟動應用」的 refuse:啟動失敗；own 分支的期望類別是實作選擇（§7.1 U11）',
  },
  {
    id: 'selection-refused',
    claim: '一個 bundled 成員在位但未被選取時，啟動不進入 started：校驗拒絕，訊息點名該成員與 dsh.profile.bundles。',
    surface: 'data',
    clause: '實作選擇（§7.1 U9）：PRD 只有「bundled 缺失」與「宣告依賴不合」兩個校驗觸發，沒有「未選取」這一句',
  },
  {
    id: 'every-failure-listed',
    claim: '一台機器同時帶兩個偏差時，一次拒絕把兩條都點名（判定沒有「部分通過」）。',
    surface: 'data',
    clause: 'PRD §2「判定只有通過與不通過兩種結果，沒有『部分通過』」；§3 的判定在 F1 的兩個偏差上',
  },
  {
    id: 'rebuild-keeps-the-set',
    claim: '同一台機器重複建置（執行應用自己的安裝階段）後，集合仍等於清單。',
    surface: 'data',
    clause: 'PRD §4 F1 邊界行為「同一台機器重複建置，結果與第一次相同」',
  },
  {
    id: 'rebuild-does-not-install-a-member',
    // The id is kept so every `held`/`negated` list and every generated array row
    // still names the same term; the claim is what this release re-decided.
    claim: '補齊只作用於清單為該 profile 宣告的成員：重複建置把缺席的成員補回、或把版本不符的成員補成 pin 之後，boot B 通過並進入 started——因為那台機器現在正是這份交付宣告的樣子。它不動不屬於這份宣告的東西。',
    surface: 'data',
    clause: 'F1 §3.2.1（董事長 2026-12-05 拍板）：補齊＝把這份交付自己宣告應有的成員補成它宣告的樣子（版本與缺席同論）；靜默替換＝改變使用者自己安裝、或不屬於這份宣告的東西。宣告之外的東西由 F4 的 `foreign-…` 不變量判',
  },
  {
    id: 'rebuild-restores-the-selection',
    claim: '重複建置把清單的選取寫回：boot B 之後 dsh.profile.bundles 等於清單的選取（整個清單，不只清單原有的）。',
    surface: 'data',
    clause: 'PRD §4 F1 邊界行為「清單少一個，該插件在啟動前消失」與 §3「更新」列：安裝階段是 profile 選取的寫者（A4-3）；拒絕路徑的出路是重新建置（F1 拒絕路徑）',
  },
]);

/** The set-integrity classes the bench can place. */
export const setClasses = Object.freeze(['complete', 'member-absent', 'unpinned', 'own-unpinned']);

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
 *
 * `term` is the row's primary claim: the term the generated PTEST row asserts.
 * Every other term is carried in the row's `held` or `negated` list, so no term
 * and no cell falls out of the arrays.
 */
export const decisions = Object.freeze([
  {
    id: 'D1',
    set: 'complete',
    selection: 'all-selected',
    operation: 'start',
    term: 'started',
    expect: { kind: 'apply' },
    clause: 'PRD §3「啟動應用」apply；§4 F1 正常路徑',
  },
  {
    id: 'D2',
    set: 'complete',
    selection: 'all-selected',
    operation: 'rebuild',
    term: 'rebuild-keeps-the-set',
    expect: { kind: 'apply' },
    clause: 'PRD §4 F1 邊界行為「同一台機器重複建置，結果與第一次相同」',
  },
  {
    id: 'D3',
    set: 'complete',
    selection: 'one-unselected',
    operation: 'start',
    term: 'selection-refused',
    expect: {
      kind: 'refuse',
      includes: ['does not select it in dsh.profile.bundles'],
      excludes: [],
    },
    clause: '實作選擇的期望類別（§7.1 U9）：PRD §4 F4 的校驗觸發只有「bundled 缺失」與「宣告依賴不合」，沒有「未選取」；未選取就是關閉（bundled 不可關閉），校驗拒絕',
  },
  {
    id: 'D4',
    set: 'complete',
    selection: 'one-unselected',
    operation: 'rebuild',
    term: 'rebuild-restores-the-selection',
    expect: { kind: 'apply' },
    clause: 'PRD §4 F1 邊界行為「清單少一個，該插件在啟動前消失」：安裝階段把清單的選取寫回（A4-3）',
  },
  {
    id: 'D5',
    set: 'member-absent',
    selection: 'all-selected',
    operation: 'start',
    term: 'absent-member-refused',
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
    term: 'rebuild-does-not-install-a-member',
    expect: { kind: 'apply' },
    clause: 'F1 §3.2.1（董事長 2026-12-05 拍板）：安裝階段把這份交付宣告的成員補齊不算靜默替換——補回版本或補回缺席成員之後，boot B 通過；缺席的 bundled 成員被安裝階段補回，是補齊不是替換',
  },
  {
    id: 'D7',
    set: 'member-absent',
    selection: 'one-unselected',
    operation: 'start',
    term: 'every-failure-listed',
    expect: {
      kind: 'refuse',
      includes: ['(ds-bot) is missing', 'does not select it in dsh.profile.bundles'],
      excludes: [],
    },
    clause: '兩個獨立偏差同時成立時，校驗逐項列出（PRD §2 的判定沒有「部分通過」）',
  },
  {
    id: 'D8',
    set: 'member-absent',
    selection: 'one-unselected',
    operation: 'rebuild',
    term: 'rebuild-does-not-install-a-member',
    expect: { kind: 'apply' },
    clause: '重複建置修好選取、修不好缺席（§4 F1 邊界行為 × F4 不自動修復）',
  },
  {
    id: 'D9',
    set: 'unpinned',
    selection: 'all-selected',
    operation: 'start',
    term: 'unpinned-member-refused',
    expect: {
      kind: 'refuse',
      includes: ['(dshmarket) is at 1.85.0 but the bundled manifest pins 1.85.1'],
      excludes: [],
    },
    clause: 'REQ-F-F1-1 的版本面；§3「啟動應用」refuse:啟動失敗；版本不符的觸發是實作選擇（§7.1 U10）',
  },
  {
    id: 'D10',
    set: 'unpinned',
    selection: 'all-selected',
    operation: 'rebuild',
    term: 'rebuild-does-not-install-a-member',
    expect: { kind: 'apply' },
    clause: 'F1 §3.2.1（董事長 2026-12-05 拍板）：安裝階段把這份交付宣告的成員補成 pin 的版本不算靜默替換，boot B 通過；第三方成員被補回 pin 的版本是補齊不是替換（版本不符的觸發原本是實作選擇 §7.1 U10，本版改由補齊承接）',
  },
  {
    id: 'D11',
    set: 'unpinned',
    selection: 'one-unselected',
    operation: 'start',
    term: 'every-failure-listed',
    expect: {
      kind: 'refuse',
      includes: ['(dshmarket) is at 1.85.0 but the bundled manifest pins 1.85.1', 'does not select it in dsh.profile.bundles'],
      excludes: [],
    },
    clause: '兩個獨立偏差同時成立時，校驗逐項列出；版本與未選取的觸發都是實作選擇（§7.1 U9、U10）',
  },
  {
    id: 'D12',
    set: 'unpinned',
    selection: 'one-unselected',
    operation: 'rebuild',
    term: 'rebuild-does-not-install-a-member',
    expect: { kind: 'apply' },
    clause: 'F1 §3.2.1（董事長 2026-12-05 拍板）：安裝階段把這份交付宣告的成員補成 pin 的版本不算靜默替換，boot B 通過；同一台機器同時修好選取與版本，兩者都是補齊',
  },
  {
    id: 'D13',
    set: 'own-unpinned',
    selection: 'all-selected',
    operation: 'start',
    term: 'unpinned-member-refused',
    expect: {
      kind: 'refuse',
      includes: ['(@uniterra-solutions/uniterra) is at 9.9.9'],
      excludes: [],
    },
    clause: 'REQ-F-F1-1 的版本面（own 成員）：`startup-check.js:243-254` 比對 own 成員與 uniterra.ownVersions；觸發是實作選擇（§7.1 U11）',
  },
  {
    id: 'D14',
    set: 'own-unpinned',
    selection: 'all-selected',
    operation: 'rebuild',
    term: 'rebuild-does-not-install-a-member',
    expect: { kind: 'apply' },
    clause: 'F1 §3.2.1（董事長 2026-12-05 拍板）：安裝階段把這份交付宣告的成員補成 pin 的版本不算靜默替換，boot B 通過；own 成員被補回 tree 的版本同樣是補齊（原本是 §7.1 U11 的實作選擇）',
  },
  {
    id: 'D15',
    set: 'own-unpinned',
    selection: 'one-unselected',
    operation: 'start',
    term: 'every-failure-listed',
    expect: {
      kind: 'refuse',
      includes: ['(@uniterra-solutions/uniterra) is at 9.9.9', 'does not select it in dsh.profile.bundles'],
      excludes: [],
    },
    clause: '兩個獨立偏差同時成立時，校驗逐項列出；own 版本與未選取的觸發都是實作選擇（§7.1 U9、U11）',
  },
  {
    id: 'D16',
    set: 'own-unpinned',
    selection: 'one-unselected',
    operation: 'rebuild',
    term: 'rebuild-does-not-install-a-member',
    expect: { kind: 'apply' },
    clause: 'F1 §3.2.1（董事長 2026-12-05 拍板）：安裝階段把這份交付宣告的成員補成 pin 的版本不算靜默替換，boot B 通過；own 成員的版本與選取一起被補回，兩者都是補齊',
  },
]);

/**
 * The decisions this model declares but cannot decide, each with its reason.
 *
 * These are reported on every run: a run that skips them silently would read as
 * a pass over half of `REQ-F-F1-2`. The list carries no own-version entry: A14
 * made own members' versions part of the check, and D13–D16 now judge them.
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

/**
 * Expected classes the PRD does not state, recorded as implementation choices
 * with the source that does state them (R-F11). These rows are *judged* — they
 * are not untested cells — but their expectation is derived from the
 * implementation, not from a PRD trigger sentence:
 *
 *   PRD §4 F4 gives exactly two startup-check triggers: `bundled 缺失` and
 *   `宣告依賴不合`. A member removed from `dsh.profile.bundles` and a member at
 *   another version are neither, so the refusal expectation for D3 and
 *   D9–D16 is an implementation choice (and a reasonable future refusal that
 *   classifies them differently would be a product change, not a test update).
 */
export const implementationChoices = Object.freeze([
  {
    id: 'U9',
    decisions: ['D3', 'D11', 'D15'],
    expected: 'refuse:啟動失敗（profile does not select it in dsh.profile.bundles）',
    source: 'packages/uniterra-startup-check/src/startup-check.js:255-260 (`member-not-composed`)',
    why: 'PRD §4 F4 的觸發只有「bundled 缺失」與「宣告依賴不合」；「在位但未被選取」不在其中。PRD §3 的不變式只說啟動後集合等於清單，沒有說未選取時啟動失敗。',
  },
  {
    id: 'U10',
    decisions: ['D9', 'D10', 'D11', 'D12'],
    expected: 'refuse:啟動失敗（is at X but the bundled manifest pins Y）',
    source: 'packages/uniterra-startup-check/src/startup-check.js:243-254 (third-party branch, `member-version-mismatch`)',
    why: 'PRD §4 F4 的觸發沒有「版本不符」；REQ-F-F1-1 只給啟動後的版本不變式。期望的拒絕類別取自實作。',
  },
  {
    id: 'U11',
    decisions: ['D13', 'D14', 'D15', 'D16'],
    expected: 'refuse:啟動失敗（is at X but the generated profile records Y in uniterra.ownVersions）',
    source: 'packages/uniterra-startup-check/src/startup-check.js:243-254 (own branch, A14)',
    why: '同上；own 成員的釘版來自 `uniterra.ownVersions`，不是清單的 `member.version`，而 PRD 對 own 成員的版本面沒有額外句子。',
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
  'own-unpinned/all-selected': { set: { version: { '@uniterra-solutions/uniterra': '9.9.9' } } },
  'own-unpinned/one-unselected': { set: { version: { '@uniterra-solutions/uniterra': '9.9.9' }, notComposed: ['dsh-pet'] } },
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
 * The term ids the model says hold on one (machine class, operation) cell.
 * This is the model's claim, not the observation: the judge checks every term
 * here against the sample, and every term not here against its negation.
 * @param machine - the machine class id.
 * @param operation - `start` or `rebuild`.
 * @returns the term ids.
 */
function termsHeld(machine, operation) {
  const [set, selection] = machine.split('/');
  const decision = decisionOf(machine, operation);
  const held = [];
  if (decision.expect.kind === 'apply') {
    held.push('started', 'set-equals-manifest', 'version-pins-hold', 'user-class-empty', 'bundled-row-carries-no-control');
  }
  // A refusal term describes a start this run refused. A rebuild that applied
  // has brought the machine to the declared state before boot B, so the same
  // deviation is no longer there to be refused — which is the whole point of
  // 補齊 (§3.2.1). These terms therefore hold on the start operation only.
  if (operation === 'start') {
    if (set === 'member-absent') held.push('absent-member-refused');
    if (set === 'unpinned' || set === 'own-unpinned') held.push('unpinned-member-refused');
    if (selection !== 'all-selected') held.push('selection-refused');
    if (set !== 'complete' && selection !== 'all-selected') held.push('every-failure-listed');
  }
  if (operation === 'rebuild') {
    // A rebuild that applied has brought the machine to the declared state:
    // whatever the set class was before it, the set now equals the manifest.
    // That is the same claim `rebuild-keeps-the-set` makes, so it holds for
    // every rebuild that applied, not only for the one that started complete.
    if (decision.expect.kind === 'apply') held.push('rebuild-keeps-the-set');
    // And a rebuild that applied is exactly the case the 補齊 term describes:
    // it brought the declared members to the version the manifest pins, or back
    // into place. It holds whether the set started complete or not, because the
    // term is about what the rebuild did, not about what was wrong before it.
    if (decision.expect.kind === 'apply') held.push('rebuild-does-not-install-a-member');
    // A rebuild that refused did neither: the machine is left as it was.
    if (decision.expect.kind === 'refuse') held.push('rebuild-does-not-install-a-member');
    if (selection !== 'all-selected') held.push('rebuild-restores-the-selection');
  }
  return held;
}

/**
 * Whether a generated row is a negative row: its machine carries a deviation
 * from the first-run state, or the model expects a refusal there. A fully
 * positive cell (a start that is expected to apply on the complete, fully
 * selected machine) belongs to PTEST and is kept out of NTEST.
 * @param machine - the machine class id.
 * @param operation - `start` or `rebuild`.
 * @returns whether the row is negative.
 */
function isNegative(machine, operation) {
  const [set, selection] = machine.split('/');
  return set !== 'complete' || selection !== 'all-selected' || decisionOf(machine, operation).expect.kind === 'refuse';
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
 * Every index combination of `size` dimensions, in tuple order.
 * @param size - the tuple size (the covering strength).
 * @returns the dimension-index combinations.
 */
function indexCombinations(size) {
  const combinations = [];
  const pick = (start, chosen) => {
    if (chosen.length === size) {
      combinations.push([...chosen]);
      return;
    }
    for (let index = start; index < dimensions.length; index += 1) {
      pick(index + 1, [...chosen, index]);
    }
  };
  pick(0, []);
  return combinations;
}

/**
 * Every class tuple of one row, as `dimension=value|dimension=value|…`, for
 * every `size`-subset of the dimensions.
 * @param row - one grid row.
 * @param size - the tuple size.
 * @returns the tuple keys.
 */
function tuplesOf(row, size) {
  return indexCombinations(size).map(indices =>
    indices.map(index => dimensions[index] + '=' + String(row[dimensions[index]])).join('|'),
  );
}

/**
 * A greedy strength-`strength` covering array over the model's negative grid.
 *
 * The strength is read from `k`, never hard-coded: raising `k` changes the tuples
 * the generator must cover and therefore the array, and the function throws when
 * the array it built does not cover every required tuple. The fully positive
 * cells are excluded up front (the negation constraint), so the coverage claim
 * is about the grid the array is allowed to carry.
 * @param strength - the tuple size to cover.
 * @returns the rows of the array, in generation order.
 * @throws {Error} when the built array does not cover a required tuple.
 */
function coveringArray(strength) {
  const candidates = grid().filter(row => isNegative(row.machine, row.operation));
  const required = new Set(candidates.flatMap(candidate => tuplesOf(candidate, strength)));
  const uncovered = new Set(required);
  const rows = [];
  while (uncovered.size > 0) {
    let best = candidates[0];
    let bestGain = -1;
    for (const candidate of candidates) {
      const gain = tuplesOf(candidate, strength).filter(tuple => uncovered.has(tuple)).length;
      if (gain > bestGain) {
        best = candidate;
        bestGain = gain;
      }
    }
    if (bestGain <= 0) {
      throw new Error(
        'a strength-' + String(strength) + ' covering array cannot cover ' + String(uncovered.size) +
          ' required tuple(s) over the model\'s negative grid: ' + [...uncovered].slice(0, 5).join(', '),
      );
    }
    rows.push(best);
    for (const tuple of tuplesOf(best, strength)) uncovered.delete(tuple);
  }
  const delivered = new Set(rows.flatMap(row => tuplesOf(row, strength)));
  const missing = [...required].filter(tuple => !delivered.has(tuple));
  if (missing.length > 0) {
    throw new Error(
      'the generated array is not strength-' + String(strength) + ': ' + String(missing.length) +
        ' tuple(s) are not covered, first ' + JSON.stringify(missing[0]),
    );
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
  const alsoHeld = terms.filter(candidate => candidate.id !== term && held.has(candidate.id)).map(candidate => candidate.id);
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
 * Generate both arrays from the model: PTEST carries one row per decision cell
 * (its primary term asserted, the other terms held or negated), and NTEST is the
 * strength-`k` covering array over the negative cells, which the generator
 * verifies.
 * @returns {{ ptest: object[], ntest: object[], ntestExcluded: object[], covering: object }} the
 *   arrays, the positive cells the negation constraint kept out, and the
 *   strength check's summary.
 */
export function generateArrays() {
  const ptest = decisions.map((decision, index) =>
    rowOf({
      array: 'ptest',
      index: index + 1,
      machine: decision.set + '/' + decision.selection,
      operation: decision.operation,
      term: decision.term,
    }),
  );

  const ntest = coveringArray(k).map((candidate, index) =>
    rowOf({ array: 'ntest', index: index + 1, machine: candidate.machine, operation: candidate.operation }),
  );
  const ntestExcluded = grid()
    .filter(candidate => !isNegative(candidate.machine, candidate.operation))
    .map(candidate => ({
      array: 'ntest',
      machine: candidate.machine,
      operation: candidate.operation,
      decision: decisionOf(candidate.machine, candidate.operation).id,
      expect: decisionOf(candidate.machine, candidate.operation).expect,
      why: 'negation constraint: the fully positive cell (no deviation, expected to apply) belongs to PTEST; it adds no refusal coverage to the rejection array',
    }));
  const covering = {
    strength: k,
    dimensions: [...dimensions],
    negativeRows: grid().filter(row => isNegative(row.machine, row.operation)).length,
    verified: true,
  };
  return { ptest, ntest, ntestExcluded, covering };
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
 * The deviation markers one refusal message may carry, by kind.
 * @param message - the application's refusal message.
 * @returns whether each kind is named.
 */
function deviationMarkers(message) {
  return {
    missing: message.includes('is missing'),
    unpinned: message.includes('but the bundled manifest pins') || message.includes('in uniterra.ownVersions'),
    unselected: message.includes('does not select it in dsh.profile.bundles'),
  };
}

/**
 * The page model the manager would draw for one boot.
 *
 * The manager decides `controls` in `packages/uniterra-plugin-manager/src/view.js`
 * (`rowOf`): a bundled row is `controls: []`, a user-installed one `['remove']`.
 * The startup check's record never carries a control field — it is not where the
 * manager decides one — so the record half alone cannot be the product's decision;
 * this builds the same model `index.js`'s `readView` builds, from the bench's own
 * projection of the record, `boots[].installed.dependencies` (A18) and
 * `boots[].answers`, and the declared member names the manifest gives the profile.
 * @param boot - the boot the term's row judges.
 * @param sample - the bench result, for the declared member names.
 * @returns the page model, or its `unreadable` reason.
 */
function managerViewOf(boot, sample) {
  const record = boot.manager;
  if (record.kind !== 'record') {
    return { status: 'unreadable', profile: sample.profile, detail: 'the boot left no manager record: ' + JSON.stringify(record.why ?? record.kind) };
  }
  const dependencies = boot.installed?.dependencies;
  if (dependencies === null || typeof dependencies !== 'object' || Array.isArray(dependencies)) {
    return { status: 'unreadable', profile: sample.profile, detail: 'the boot result carries no usable dependencies: ' + JSON.stringify(dependencies) };
  }
  const answers = boot.answers;
  if (answers === undefined) {
    return { status: 'unreadable', profile: sample.profile, detail: 'the boot result carries no answer-file read' };
  }
  return viewOf({
    profile: sample.profile,
    record: { plugins: [...record.bundled, ...record.user], disabled: record.disabled },
    bundled: sample.declared.map(member => member.bundle),
    dependencies: { ...dependencies },
    answers: answers.kind === 'ok' ? answers.entries : [],
    warnings: answers.kind === 'unreadable' ? [{ reason: 'answers-unreadable', detail: answers.why }] : [],
  });
}

/**
 * Whether one term is observed on the boot a generated row judges.
 *
 * The term definitions are the model's own claims; this is the reading that
 * makes a row's `term`, `held` and `negated` lists load-bearing instead of
 * decorative.
 * @param termId - the term's id.
 * @param options - the row's boot, sample, operation and machine.
 * @returns whether the term is observed.
 */
function termObserved(termId, { boot, sample, operation, machine }) {
  const record = boot.manager;
  const names = record.kind === 'record' ? record.bundled.map(row => row.name) : [];
  const enabled = record.kind === 'record' && record.bundled.every(row => row.enabled === true);
  const declaredNames = sample.declared.map(member => member.bundle);
  const sameSet = names.length === declaredNames.length && declaredNames.every(name => names.includes(name));
  const versionsHold = record.kind === 'record' && sample.declared.every(member => {
    const row = record.bundled.find(candidate => candidate.name === member.bundle);
    return row !== undefined && row.version === member.version;
  });
  const message = boot.failure === null ? '' : boot.failure.message;
  const failed = boot.outcome === 'failed';
  const markers = deviationMarkers(message);
  const selectedAfterBoot = boot.installed.bundles;
  switch (termId) {
    case 'started':
      return boot.outcome === 'started';
    case 'set-equals-manifest':
      return record.kind === 'record' && sameSet && enabled;
    case 'version-pins-hold':
      return versionsHold;
    case 'user-class-empty':
      return record.kind === 'record' && record.user.length === 0 && record.disabled.length === 0;
    case 'bundled-row-carries-no-control': {
      if (record.kind !== 'record') return false;
      // Both halves are judged: the record rows the check wrote carry no control
      // field (the bench now keeps `controls` when a row has one), and the page
      // model the manager decides from that record gives every bundled row an
      // empty `controls` — `view.js`'s `rowOf`, not the record, is where the
      // product decides that.
      const recordRowsCarryNone = [...record.bundled, ...record.user].every(row => row.controls === undefined);
      const view = managerViewOf(boot, sample);
      const viewRowsCarryNone = view.status === 'ok' &&
        view.classes[0].rows.length === record.bundled.length &&
        view.classes[0].rows.every(row => Array.isArray(row.controls) && row.controls.length === 0);
      return recordRowsCarryNone && viewRowsCarryNone;
    }
    case 'absent-member-refused':
      return failed && message.includes('(ds-bot) is missing');
    case 'unpinned-member-refused':
      return failed && markers.unpinned;
    case 'selection-refused':
      return failed && markers.unselected;
    case 'every-failure-listed':
      return failed && [markers.missing, markers.unpinned, markers.unselected].filter(Boolean).length >= 2;
    case 'rebuild-keeps-the-set':
      return operation === 'rebuild' && record.kind === 'record' && sameSet;
    case 'rebuild-does-not-install-a-member':
      // The term now claims what a rebuild does, not what it refuses: after the
      // app's own install phase ran, the declared members are all present, at
      // the pinned versions, and selected — the machine is what the delivery
      // declares. It holds when the rebuild applied, and fails when a rebuild
      // that applied left the set or the pins wrong.
      return operation === 'rebuild' && boot.outcome === 'started' && sameSet && versionsHold;
    case 'rebuild-restores-the-selection':
      return operation === 'rebuild' && machine.endsWith('/one-unselected') && declaredNames.every(name => selectedAfterBoot.includes(name));
    default:
      throw new Error('the model has no observation for term ' + JSON.stringify(termId));
  }
}

/**
 * Judge one generated row against the sample: the decision's expectation (via
 * `judgeBoot`) and the row's own term lists.
 * @param row - the generated row.
 * @param sample - the bench result the row's machine was sampled from.
 * @param boot - the boot the row's operation names.
 * @returns the problems found; empty means the row held.
 */
function judgeRow(row, sample, boot) {
  const problems = judgeBoot(decisionOf(row.machine, row.operation), boot, sample.declared);
  const asserted = [...(row.term === undefined ? [] : [row.term]), ...(row.held ?? []).map(entry => entry.term)];
  const partition = new Set([...asserted, ...row.negated]);
  const everyTerm = terms.map(term => term.id);
  if (partition.size !== everyTerm.length || !everyTerm.every(id => partition.has(id))) {
    problems.push(
      'the row does not partition the model\'s terms into asserted/negated: asserted ' + JSON.stringify(asserted) +
        ', negated ' + JSON.stringify(row.negated),
    );
  }
  for (const termId of asserted) {
    if (!termObserved(termId, { boot, sample, operation: row.operation, machine: row.machine })) {
      problems.push('the row asserts ' + JSON.stringify(termId) + ' but the sample does not show it');
    }
  }
  for (const termId of row.negated) {
    if (termObserved(termId, { boot, sample, operation: row.operation, machine: row.machine })) {
      problems.push('the row negates ' + JSON.stringify(termId) + ' but the sample shows it');
    }
  }
  return problems;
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
 *
 * `maxSamples` is a ceiling, not an equality (R-F15): a model that needs more
 * machines than the budget allows fails here, loudly, instead of silently
 * leaving cells untested.
 * @param rows - every generated row.
 * @param deadline - the flow's deadline, in epoch milliseconds.
 * @returns the samples by machine class id, and the rows the budget left unsampled.
 * @throws {Error} when the model needs more machines than `maxSamples`.
 */
async function takeMachines(rows, deadline) {
  const wanted = [...new Set(rows.map(row => row.machine))];
  if (wanted.length > budget.maxSamples) {
    throw new Error(
      'the model needs ' + String(wanted.length) + ' machine(s) but the flow budget allows ' +
        String(budget.maxSamples) + ' sample(s): raise the budget or shrink the model — a model that outgrew its ' +
        'budget must not turn cells untested',
    );
  }
  const samples = new Map();
  const skipped = [];
  for (const machine of wanted) {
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
    const problems = judgeRow(row, sample, boot);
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
 * @returns the run's summary, with `exitCode` 1 when a row failed or a cell is untested.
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
    generated: 'from `terms` and `decisions` in the harness: one row per decision cell, the cell\'s primary term asserted and every other term carried as held or negated',
    size: generated.ptest.length,
    budget,
    rows: generated.ptest,
  };
  const ntestBody = {
    flow: 'F1',
    model: 'testing/flows/F1.md',
    harness: 'testing/flows/F1.harness.mjs',
    k,
    generated: 'strength-' + String(k) + ' covering array over set × selection × operation, under the negation constraint (the fully positive cells are left to PTEST)',
    size: generated.ntest.length,
    excludedByConstraint: generated.ntestExcluded,
    covering: generated.covering,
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
      covering: generated.covering,
    },
    unplaceableClasses,
    untestedCells,
    implementationChoices,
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
  const untested = summary.cells.filter(cell => cell.status === 'untested').length + summary.untestedRows.length;
  summary.untestedCount = untested;
  // An untested row or cell is a coverage hole, not a pass (R-F15): the only
  // legitimate untested decisions are the declared `untestedCells`.
  summary.exitCode = summary.failingRows.length === 0 && untested === 0 ? 0 : 1;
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
    heading(
      'k = ' + String(summary.k) + '；PTEST ' + String(summary.arrays.ptest.size) + ' 列；NTEST ' +
        String(summary.arrays.ntest.size) + ' 列（強度 ' + String(summary.k) + ' 覆蓋已驗證，負向格 ' +
        String(summary.arrays.covering.negativeRows) + ' 個）',
    );
    for (const [array, rows] of Object.entries(summary.judged)) {
      for (const row of rows) {
        process.stderr.write(
          '  [' + array + ' ' + row.decision + ' ' + row.machine + ' × ' + row.operation + '] ' + row.status +
            (row.status === 'fail' ? ' — ' + row.problems.join(' | ') : '') + '\n',
        );
      }
    }
    if (summary.cells !== undefined) {
      heading(
        '決策格：' + String(summary.cellsReached) + ' / ' + String(summary.cells.length) + ' 格走過；' +
          '未測列 ' + String(summary.untestedCount) + ' 筆；樣本 ' + String(summary.samples.length) + ' 台；' +
          '耗時 ' + String(summary.elapsedMs) + 'ms',
      );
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
    process.stderr.write(JSON.stringify({ harnessError: { message: error.message, stack: error.stack } }, undefined, 2) + '\n');
    process.exit(1);
  }
}
