#!/usr/bin/env node
/**
 * F4 — 校驗不通過: the flow's model and the harness that takes its sample.
 *
 * The model is below as data (`terms`, `setClasses`, `selectionClasses`,
 * `attemptClasses`, `decisions`, `unplaceableClasses`, `untestedCells`) and is
 * transcribed from PRD §3 and §4 F4 (see `testing/flows/F4.md`, which carries
 * the same tables with the clause each row quotes, and the branch each refusal
 * reason comes from). The harness does two things and no third:
 *
 *   1. it generates the two arrays from the model — `F4.ptest.json`, one row per
 *      term with the other terms negated, and `F4.ntest.json`, a strength-`k`
 *      covering array over the model's classes — into `testing/generated/`
 *      (generated: never committed);
 *   2. it takes one sample per machine class through `testing/bench` — the only
 *      sampling instrument this flow may use (`REQ-A-C-3`) — and judges every
 *      generated row against the boot it names.
 *
 * It builds no fixture, starts no application itself, and decides no rule the
 * model does not already state. A sample that the bench cannot take is a bench
 * fault and ends the run with that fault verbatim; a row the bench cannot
 * observe is recorded as untested with its reason, never counted as a pass.
 *
 * Two arrays, two shapes of evidence, and both carry a success row on purpose:
 * an array of refusals alone cannot tell a check that refuses correctly from one
 * that refuses everything, so the fully positive cell is the anchor of each.
 *
 *   node testing/flows/F4.harness.mjs               # generate, sample, judge
 *   node testing/flows/F4.harness.mjs --generate-only
 *
 * `k` is 2 and must not be lowered (the task's budget clause): the longest
 * conjunction this flow states is 「成員在清單中」∧「檔案在場」 — the manifest
 * names the member and the member is on the machine — and every further
 * deviation (a version, a selection) is a separate predicate on the same
 * judgement, not a conjunct that changes the refusal class. The model does not
 * require the refusal to enumerate every deviation it found: the PRD requires
 * the refusal and the naming of the missing item, not an enumeration (see
 * `terms`), so the message's shape adds no hidden conjunct.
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
if (k < 2) throw new Error('F4 models a conjunction of two terms, so the covering array cannot be weaker than k = 2');

/**
 * The harness budget, written here at the entry point and nowhere else.
 *
 * - `maxSamples` bounds how many machines this flow takes: the model needs one
 *   per (set × selection) class, ten in all, plus the one witness sample the
 *   untested register names.
 * - `modelMachines` is the number the model itself needs, so a run that skips
 *   one of them is visible as a shortfall rather than as a smaller budget.
 * - `perSampleMs` is the bench's own per-sample budget, restated so a run of
 *   this flow cannot quietly exceed it.
 * - `flowBudgetMs` bounds the whole run of this flow.
 */
export const budget = Object.freeze({
  maxSamples: 11,
  modelMachines: 10,
  witnessSamples: 1,
  perSampleMs: limits.sampleBudgetMs,
  flowBudgetMs: 10 * 60 * 1000,
});

/** Where the model's data surface stops (A13). */
export const surfaces = Object.freeze({
  data: 'the boot result (outcome, ready, exitCode, failure, profileManifestChanged, stderr) and the `uniterra.startupCheck` record the boot did or did not leave; the launcher\'s own `skipping profile bundle` lines are part of the start\'s output',
  presentation: 'a rendered "startup failed" surface: the bench renders no window, and F4 has no other page. What the user reads is the start\'s output, which the bench does report as stderr',
});

/**
 * The refusal markers every refusal row must not carry: the check's own
 * module-load or overlay-load failure, or its internal throw. REQ-A-J-2 says the
 * refusal's subject is the missing item, not the module that judged it, so a
 * message carrying one of these has failed the cross-check even though the start
 * did fail.
 */
const refusalExcludes = Object.freeze([
  'Cannot find module',
  'ERR_MODULE_NOT_FOUND',
  'the check threw before it could judge',
  'failed to read overlay',
]);

/**
 * The model's terms: one atomic claim each, with the clause it comes from.
 *
 * A term is what a row asserts; the arrays are generated from this list, so a
 * term added here is a row added there, and a term deleted here is a decision
 * the model no longer makes.
 */
export const terms = Object.freeze([
  {
    id: 'started',
    claim: '這一次啟動進入 started，並在 profile manifest 留下 uniterra.startupCheck 紀錄，紀錄的第一類恰好是清單宣告的成員。',
    surface: 'data',
    clause: 'PRD §3「啟動應用」的 apply；§4 F4「正常路徑：不存在（校驗不通過沒有正常路徑）」的反面：通過就是唯一能 started 的路',
  },
  {
    id: 'every-member-loaded',
    claim: '進入 started 的那次啟動，launcher 沒有跳過任何一個宣告的 bundled 成員（stderr 沒有指向宣告成員的 `skipping profile bundle`）。',
    surface: 'data',
    clause: '§4 F4 必須永不發生「帶著不齊備的 bundled 進入已啟動狀態」；REQ-F-F4-1 的失敗樣貌「應用帶著缺失的 bundled 起來」',
  },
  {
    id: 'one-missing-refused',
    claim: '一個 bundled 成員整個不在場時，啟動不進入 started，訊息點名缺席的成員。',
    surface: 'data',
    clause: 'PRD §4 F4 邊界行為「缺一個檔與缺多個檔」的第一半；§3「啟動應用」refuse:啟動失敗',
  },
  {
    id: 'many-missing-refused',
    claim: '多個 bundled 成員不在場時，啟動不進入 started，訊息點名缺席的成員（至少其中一位）。',
    surface: 'data',
    clause: 'PRD §4 F4 邊界行為「缺多個檔」；REQ-A-J-2 的觀察：缺員時訊息的主詞應是缺失的成員，不是校驗模組的載入錯誤',
  },
  {
    id: 'unpinned-refused',
    claim: '一個非 own 成員在清單以外的版本時，啟動不進入 started，訊息同時點名該成員與兩個版本。',
    surface: 'data',
    clause: 'PRD §4 F4 邊界行為 × §3「啟動應用」之後必須成立「bundled 集合與版本等於我方清單」；REQ-F-F4-1',
  },
  {
    id: 'unselected-refused',
    claim: '一個成員在場、版本合於釘版，但 profile 沒有在 dsh.profile.bundles 選它時，啟動不進入 started，訊息點名它與那份選取清單。',
    surface: 'data',
    clause: 'PRD §3「啟動應用」之後必須成立「集合等於我方清單」× D3（bundled 不可關閉）：未選取就是關閉，校驗拒絕',
  },
  {
    id: 'file-missing-refused',
    claim: '一個成員在場、宣告也完整，但它宣告的檔案不在磁碟時，啟動不進入 started，訊息點名該成員與缺席的檔案。',
    surface: 'data',
    clause: 'PRD §4 F4 邊界行為「缺一個檔」（§10 只把「內容被改」留在未決，檔案缺席不在其中）；必須永不發生「帶著不齊備的 bundled 進入已啟動狀態」',
  },
  {
    id: 'concurrent-deviation-refused',
    claim: '兩個獨立偏差同時成立時，啟動仍以同一個拒絕類別失敗（沒有部分通過），且訊息點名缺失的成員、不符的版本或缺席的宣告檔，不是只點名校驗自己。',
    surface: 'data',
    clause: 'PRD §2「判定只有通過與不通過兩種結果，沒有『部分通過』」× §4 F4 拒絕路徑（refuse:啟動失敗）；REQ-A-J-2「錯誤訊息指向缺失而不是校驗」',
  },
  {
    id: 'refusal-names-the-item',
    claim: '拒絕訊息的主詞是缺席／不符的成員與清單，不是校驗模組自己的載入錯誤或內部例外。',
    surface: 'data',
    clause: 'REQ-A-J-2「錯誤訊息指向校驗而非缺失」是它被打破的觀察；本流程與 `REQ-F-F4-1` 的「使用者看到啟動失敗」互相印證',
  },
  {
    id: 'refusal-leaves-nothing',
    claim: '被拒絕的啟動什麼都沒寫：沒有 uniterra.startupCheck 紀錄，profile manifest 的內容在這次啟動前後相同。',
    surface: 'data',
    clause: 'REQ-F-F4-2「不自動修復」；§4 F4 必須永不發生「在校驗不通過時靜默替換或補上 bundled」',
  },
  {
    id: 'refusal-does-not-start',
    claim: '被拒絕的啟動沒有到達 ready，且以非零碼結束（不是一個「已啟動但少了東西」的狀態）。',
    surface: 'data',
    clause: 'REQ-F-F4-1「校驗不通過時應用不啟動，使用者看到啟動失敗」；§4 F4 必須永不發生「帶著不齊備的 bundled 進入已啟動狀態」',
  },
  {
    id: 'restart-does-not-repair',
    // The id is kept so every `held`/`negated` list and the cell table below
    // still name the same term; the claim is what the 2026-12-05 ruling changed.
    claim: '使用者想靠重啟恢復時（應用安裝階段先跑，再啟動），清單為這個 profile 宣告的成員被補齊——缺席的補回位、版本不符的補回 pin——boot B 通過。它不補齊、也不改動不屬於這份宣告的東西（使用者自己裝的、別份交付的、清單沒宣告的）。',
    surface: 'data',
    clause: 'F4 §1 第三列（董事長 2026-12-05 改寫）；判準與 F1 §3.2.1 同一句：宣告內 ⇒ 補齊，宣告外 ⇒ 靜默替換',
  },
  {
    id: 'restart-does-not-replace-the-version',
    claim: '重啟後版本不符的成員被補成 pin 的那一個版本，boot B 通過——補成 pin 是補齊；替換指的是換成 pin 以外的東西。',
    surface: 'data',
    clause: 'REQ-F-F4-2「不降級啟動、不靜默替換」；§4 F4 必須永不發生「靜默替換或補上 bundled」',
  },
  {
    id: 'user-survives-repair',
    claim: '重啟修復這份交付宣告的成員時，使用者自己安裝、任何 manifest 都沒有宣告的那一個套件仍在原位、版本不變——補齊只作用於宣告內的成員，宣告外的東西一點都沒有被動到。',
    surface: 'data',
    clause: 'F4 §1 第三列（董事長 2026-12-05）：補齊只動這份交付宣告應有的成員；宣告外的一旦被動就是靜默替換，那是本不變量防的事',
  },
]);

/** The bundled-set classes the bench can place. */
export const setClasses = Object.freeze(['complete', 'one-missing', 'many-missing', 'unpinned', 'file-missing']);

/** The selection classes the bench can place. */
export const selectionClasses = Object.freeze(['all-selected', 'one-unselected']);

/** The two starts a user makes: the first one, and the restart after the install phase. */
export const attemptClasses = Object.freeze(['first-start', 'restart']);

/**
 * The classes the model names and cannot place, each with its reason.
 *
 * Every one of them is a refusal branch the check really has
 * (`packages/uniterra-startup-check/src/startup-check.js`), and none of them is
 * a machine the bench can carry. They are reported on every run so a green array
 * is not read as "every missing shape is judged".
 */
export const unplaceableClasses = Object.freeze([
  {
    dimension: 'manifest',
    class: 'manifest-unavailable',
    branch: 'startup-check.js:122-141',
    why: 'the bundled manifest belongs to the application, above the check\'s own module directory; a benched machine cannot carry a different one and cannot remove it (testing/bench/README.md §What is not observable, row 3; A13 row 3)',
  },
  {
    dimension: 'member',
    class: 'member-unreadable',
    branch: 'startup-check.js:212-219',
    why: 'the branch needs a package.json that is present but not readable JSON; the bench writes `declares` by merging keys and removes files whole, and a package whose package.json is gone resolves as missing instead (packages.js:41 requires it to exist) — it has no field that writes invalid content',
  },
  {
    dimension: 'member',
    class: 'member-unversioned',
    branch: 'startup-check.js:235-242',
    why: 'the branch needs a package.json that declares no version; `set.declares` only merges the three requirement fields, so a field cannot be deleted by a machine',
  },
  {
    dimension: 'profile',
    class: 'profile-manifest-unavailable',
    branch: 'startup-check.js:159-170',
    why: 'the branch needs a profile whose package.json is missing or unusable; the bench makes every home with the app\'s own installer and then writes that manifest, so a machine cannot carry a profile without one (a profile manifest it cannot read is a bench fault, `profile-manifest-absent`)',
  },
  {
    dimension: 'profile',
    class: 'profile-dependencies-unreadable',
    branch: 'startup-check.js:173-184',
    why: 'the branch needs "dependencies" to be something other than a JSON object; the bench writes that field as an object (it writes only the two fields an installation writes), and has no field that corrupts it',
  },
  {
    dimension: 'build',
    class: 'not-built',
    branch: 'F4 的拒絕類別以「缺員」取樣',
    why: 'the bench always makes the home with the app\'s own installer and refuses to place the installation member absent (`impossible-placement`), so "not built" is not a machine this bench can carry; PRD §4 F1 puts the two in the same refusal class',
  },
]);

/**
 * The decisions: one row per (set × selection × attempt) cell, with the
 * expectation the PRD states for it.
 *
 * `expect` is `{ kind: 'apply' }` or `{ kind: 'refuse', includes, includesAny, excludes }`,
 * where `includes` are substrings of the application's own refusal message that
 * must all be present, `includesAny` a set of which at least one must be present
 * (the model's way of saying "the refusal names the missing item" without
 * pinning the message's enumeration), and `excludes` substrings that must not be.
 */
export const decisions = Object.freeze([
  {
    id: 'D1',
    set: 'complete',
    selection: 'all-selected',
    attempt: 'first-start',
    expect: { kind: 'apply' },
    clause: 'PRD §3「啟動應用」apply：齊備的機器是唯一能 started 的機器（本流程的成功列）',
  },
  {
    id: 'D2',
    set: 'complete',
    selection: 'all-selected',
    attempt: 'restart',
    expect: { kind: 'apply' },
    clause: 'PRD §3「啟動應用」apply；安裝階段（殼層每次轉交前跑的同步）不動一個已經齊備的集合',
  },
  {
    id: 'D3',
    set: 'complete',
    selection: 'one-unselected',
    attempt: 'first-start',
    expect: {
      kind: 'refuse',
      includes: ['does not select it in dsh.profile.bundles'],
      excludes: [...refusalExcludes],
    },
    clause: 'PRD §3 的不變式「bundled 集合與版本等於我方清單」＋ D3：未選取就是關閉，而 bundled 不可被關閉',
  },
  {
    id: 'D4',
    set: 'complete',
    selection: 'one-unselected',
    attempt: 'restart',
    expect: { kind: 'apply' },
    clause: '§4 F4「出路是重新建置」＋ A4-3 的安裝階段是選取的寫者：清單的選取被寫回，boot B 通過（這一格是宣告面的還原，不是套件的修復）',
  },
  {
    id: 'D5',
    set: 'one-missing',
    selection: 'all-selected',
    attempt: 'first-start',
    expect: { kind: 'refuse', includes: ['(ds-bot) is missing'], excludes: [...refusalExcludes] },
    clause: 'PRD §4 F4 邊界行為「缺一個檔」；§3「啟動應用」refuse:啟動失敗',
  },
  {
    id: 'D6',
    set: 'one-missing',
    selection: 'all-selected',
    attempt: 'restart',
    expect: { kind: 'apply' },
    clause: 'F4 §1 第三列（董事長 2026-12-05 改寫）：重啟補齊這份交付宣告應有的成員，不動使用者自己的東西；判準與 F1 §3.2.1 同一句；缺席的宣告成員被補回位',
  },
  {
    id: 'D7',
    set: 'one-missing',
    selection: 'one-unselected',
    attempt: 'first-start',
    expect: {
      kind: 'refuse',
      includes: ['(ds-bot) is missing'],
      excludes: [...refusalExcludes],
    },
    clause: '兩個獨立偏差同時成立時仍以同一個拒絕類別失敗，且點名缺席的成員（PRD §2「沒有部分通過」；REQ-A-J-2）',
  },
  {
    id: 'D8',
    set: 'one-missing',
    selection: 'one-unselected',
    attempt: 'restart',
    expect: { kind: 'apply' },
    clause: 'F4 §1 第三列（董事長 2026-12-05 改寫）：重啟補齊這份交付宣告應有的成員，不動使用者自己的東西；判準與 F1 §3.2.1 同一句；缺席成員與選取一起被補回',
  },
  {
    id: 'D9',
    set: 'many-missing',
    selection: 'all-selected',
    attempt: 'first-start',
    expect: {
      kind: 'refuse',
      includesAny: ['(ds-bot) is missing', '(dsh-pet) is missing'],
      excludes: [...refusalExcludes],
    },
    clause: 'PRD §4 F4 邊界行為「缺多個檔」：拒絕且至少點名一位缺席成員（列舉全部是實作選擇，不是 PRD 要求）',
  },
  {
    id: 'D10',
    set: 'many-missing',
    selection: 'all-selected',
    attempt: 'restart',
    expect: { kind: 'apply' },
    clause: 'F4 §1 第三列（董事長 2026-12-05 改寫）：重啟補齊這份交付宣告應有的成員，不動使用者自己的東西；判準與 F1 §3.2.1 同一句；兩個缺席的宣告成員都被補回位',
  },
  {
    id: 'D11',
    set: 'many-missing',
    selection: 'one-unselected',
    attempt: 'first-start',
    expect: {
      kind: 'refuse',
      includesAny: ['(ds-bot) is missing', '(dsh-pet) is missing'],
      excludes: [...refusalExcludes],
    },
    clause: '多個成員缺席與未選取同時成立時仍拒絕，且至少點名一位缺席成員（§2「沒有部分通過」；REQ-A-J-2）',
  },
  {
    id: 'D12',
    set: 'many-missing',
    selection: 'one-unselected',
    attempt: 'restart',
    expect: { kind: 'apply' },
    clause: 'F4 §1 第三列（董事長 2026-12-05 改寫）：重啟補齊這份交付宣告應有的成員，不動使用者自己的東西；判準與 F1 §3.2.1 同一句；兩個缺席成員與選取一起被補回',
  },
  {
    id: 'D13',
    set: 'unpinned',
    selection: 'all-selected',
    attempt: 'first-start',
    expect: {
      kind: 'refuse',
      includes: ['(dshmarket) is at 1.85.0 but the bundled manifest pins 1.85.1'],
      excludes: [...refusalExcludes],
    },
    clause: 'PRD §3「啟動應用」之後必須成立「版本等於我方清單」；§4 F4 邊界行為的版本面',
  },
  {
    id: 'D14',
    set: 'unpinned',
    selection: 'all-selected',
    attempt: 'restart',
    expect: { kind: 'apply' },
    clause: 'F4 §1 第三列（董事長 2026-12-05 改寫）：重啟補齊這份交付宣告應有的成員，不動使用者自己的東西；判準與 F1 §3.2.1 同一句；版本被補成 pin 是補齊，不是替換',
  },
  {
    id: 'D15',
    set: 'unpinned',
    selection: 'one-unselected',
    attempt: 'first-start',
    expect: {
      kind: 'refuse',
      includes: ['(dshmarket) is at 1.85.0 but the bundled manifest pins 1.85.1'],
      excludes: [...refusalExcludes],
    },
    clause: '版本不符與未選取同時成立時仍拒絕，且點名不符的成員與版本（§3 不變式；§2「沒有部分通過」）',
  },
  {
    id: 'D16',
    set: 'unpinned',
    selection: 'one-unselected',
    attempt: 'restart',
    expect: { kind: 'apply' },
    clause: 'F4 §1 第三列（董事長 2026-12-05 改寫）：重啟補齊這份交付宣告應有的成員，不動使用者自己的東西；判準與 F1 §3.2.1 同一句；版本與選取一起被補回',
  },
  {
    id: 'D17',
    set: 'file-missing',
    selection: 'all-selected',
    attempt: 'first-start',
    expect: {
      kind: 'refuse',
      includes: ['(dsh-context)', 'cordis.patch.yml'],
      excludes: [...refusalExcludes],
    },
    clause: 'PRD §4 F4 邊界行為「缺一個檔」：§10 只把「內容被改」留在未決，檔案缺席不在其中',
  },
  {
    id: 'D18',
    set: 'file-missing',
    selection: 'all-selected',
    attempt: 'restart',
    expect: {
      kind: 'refuse',
      includes: ['(dsh-context)', 'cordis.patch.yml'],
      excludes: [...refusalExcludes],
    },
    clause: '重啟不補上一個第三方成員內被拿掉的宣告檔（REQ-F-F4-2）',
  },
  {
    id: 'D19',
    set: 'file-missing',
    selection: 'one-unselected',
    attempt: 'first-start',
    expect: {
      kind: 'refuse',
      includes: ['(dsh-context)', 'cordis.patch.yml'],
      excludes: [...refusalExcludes],
    },
    clause: '缺檔與未選取同時成立時仍拒絕，且點名缺席的成員與宣告檔（§2「沒有部分通過」；REQ-A-J-2）',
  },
  {
    id: 'D20',
    set: 'file-missing',
    selection: 'one-unselected',
    attempt: 'restart',
    expect: {
      kind: 'refuse',
      includes: ['(dsh-context)', 'cordis.patch.yml'],
      excludes: ['does not select it in dsh.profile.bundles', ...refusalExcludes],
    },
    clause: '重啟把選取寫回、補不上缺席的宣告檔',
  },
]);

/**
 * The decisions this model declares but cannot decide, each with its reason.
 *
 * These are reported on every run: a run that skips them silently would read as
 * a pass over the whole of `REQ-F-F4-1`.
 */
export const untestedCells = Object.freeze([
  {
    id: 'U1',
    cell: '一個 bundled 檔的內容被改 → 判定結果（PRD §10 未決）',
    surface: 'data',
    why: 'PRD §10 把這一格留成未決（「校驗對『檔案存在但內容被改』是否也判不通過」），校驗自己也把它記成 unsupported：每一份紀錄都帶 { subject: "bundled-file-contents", reason: "bundled-file-contents-not-checked" }，也就是說這一格不是「實作沒判」，是「判定被宣告為未決」。取樣面也放不進去：bench 的 `set.files` 只整檔移除、`set.declares` 只合併 package.json 的三個要求欄位，沒有任何欄位能寫一份不同的內容。',
  },
  {
    id: 'U2',
    cell: '校驗自己缺席時，由校驗判定自己不通過（A8）',
    surface: 'data',
    why: '校驗無法判斷自己的缺席：它不在場時沒有任何東西會跑，launcher 只印一行 skip 然後把樹掛起來（A8；A10 把它收成「接受」，由佈署器在每次轉交前把 own bundle 連結回來承擔）。取樣面只能取到「沒有判定」這件事：witness 樣本（同一支 harness 取的，見 summary.witnesses）顯示 boot A started、manager absent，重啟後 boot B 才因為安裝階段把校驗連結回來而有紀錄。這一格沒有可執行的判定分支，所以不以 pass 或 fail 記。',
  },
  {
    id: 'U3',
    cell: '成員的 package.json 不可讀／沒有版本（member-unreadable、member-unversioned）',
    surface: 'data',
    why: '見 §unplaceableClasses 的兩列：前者需要一段不是 JSON 的內容（bench 沒有寫內容的欄位，而且 package.json 一拿走就被解析成「成員缺席」而不是「不可讀」），後者需要刪掉 version 欄位（`set.declares` 只合併）。兩條都是校驗真有的拒絕分支（startup-check.js:199-220），本流程只能記名。',
  },
  {
    id: 'U4',
    cell: '清單本身不存在或不可讀（manifest-unavailable），以及 profile 的 package.json 不可用／dependencies 不是物件（profile-manifest-unavailable、profile-dependencies-unreadable）',
    surface: 'data',
    why: '清單屬於應用 checkout、位於校驗模組之上（A13 第三列）：一台 benched 機器帶不了第二份，也拿不掉那一份。後面兩支的理由不同——home 永遠由應用的安裝器建立、由它寫那份 profile manifest，機器帶不了「壞掉的 profile manifest」（bench 自己讀不到它時是 `profile-manifest-absent` 的 fault）。三支都是校驗真有的拒絕分支（startup-check.js:117-137、155-166、169-180），見 summary.unplaceableClasses。',
  },
  {
    id: 'U5',
    cell: '一個未被宣告檔案的缺席（例如成員的 index.js 被刪）',
    surface: 'data',
    why: '校驗只讀 package.json，所以它對成員內任何非 package.json 的檔案都不判；對 synthetic 替身（本流程用的第三方成員）那個檔案沒有任何觀測效果，對 tree 成員則會變成載入期的模組錯誤——主詞是 loader 而不是 bundled 成員，正是 REQ-A-J-2 要抓的那種「訊息指向模組」。本流程用宣告檔（cordis.patch.yml）取樣「缺一個檔」的判定面；非宣告檔的缺席留給 REQ-A-J-2 的走查，不以 green 記。',
  },
  {
    id: 'U6',
    cell: '建置未完成就啟動 → 啟動失敗',
    surface: 'data',
    why: 'bench 的 `impossible-placement`：home 永遠由應用自己的安裝器建立，installation 成員不能缺席。PRD §4 F1 說兩者同一個拒絕類別，本流程以缺員取樣那個類別；建置本身屬 `T05`／F6。',
  },
  {
    id: 'U7',
    cell: 'desktop profile 的校驗不通過',
    surface: 'data',
    why: 'brief 指定取樣 `uniterra`；`desktop` profile 不能經 CLI boot（設計上拒絕），且它的清單少 `@uniterra-solutions/uniterra` 與 `tui`、多 `@deepseek-ai/dsh-web-app`。同一張決策表在結構上適用，本流程不取樣它。',
  },
]);

/** One machine class: the state description and the sample that places it. */
const machineDescriptions = Object.freeze({
  'complete/all-selected': { set: {} },
  'complete/one-unselected': { set: { notComposed: ['dsh-pet'] } },
  'one-missing/all-selected': { set: { absent: ['ds-bot'] } },
  'one-missing/one-unselected': { set: { absent: ['ds-bot'], notComposed: ['dsh-pet'] } },
  'many-missing/all-selected': { set: { absent: ['ds-bot', 'dsh-pet'] } },
  'many-missing/one-unselected': {
    // `absent` and `notComposed` name different things, so one member cannot be
    // both: a package cannot be missing from the profile and also present but
    // unselected by the user.
    set: { absent: ['ds-bot'], notComposed: ['dsh-pet'] },
  },
  // The two repairable classes carry a package the user installed themselves —
  // one that names no bundled member, so no manifest declares it. The restart
  // repairs the declared members and must leave this row alone; `user-survives-repair`
  // is the term that judges it.
  'unpinned/all-selected': { set: { version: { dshmarket: '1.85.0' } } },
  'unpinned/one-unselected': { set: { version: { dshmarket: '1.85.0' }, notComposed: ['dsh-pet'] } },
  'file-missing/all-selected': { set: { files: { 'dsh-context': ['cordis.patch.yml'] } } },
  'file-missing/one-unselected': {
    set: { files: { 'dsh-context': ['cordis.patch.yml'] }, notComposed: ['dsh-pet'] },
  },
});

/**
 * The sample for one machine class: the state plus the app's own install phase,
 * so one sample carries both attempts (boot A: the first start, boot B: the
 * restart a user makes after the install phase has run).
 * @param id - the machine class id, `set/selection`.
 * @returns the bench sample description.
 */
export function sampleOf(id) {
  const state = machineDescriptions[id];
  if (state === undefined) throw new Error('the model names no machine class ' + JSON.stringify(id));
  return {
    id: 'f4-' + id.replaceAll('/', '-'),
    note:
      'F4 machine class ' + id + ': ' + JSON.stringify(state.set) +
      '; the app\'s own install phase follows the first boot, so boot B is the restart a user makes to try to get past the refusal.',
    ...state,
    advance: { install: true },
  };
}

/**
 * The witness samples: the untested cells whose observation is takeable.
 *
 * A witness is not a row of either array and is never judged: it is taken so the
 * reason beside the untested cell quotes what the machine actually does instead
 * of asserting it from the code.
 */
export const witnesses = Object.freeze([
  {
    id: 'judge-absent',
    cell: 'U2',
    sample: {
      id: 'f4-witness-judge-absent',
      note:
        'The startup check itself is absent, so no judgement can run: the launcher skips the missing bundle and the tree mounts, and the install phase before the second boot links the check back in. This is the machine behind the "the check cannot judge its own absence" limitation (A8), sampled so the untested cell quotes what happens rather than asserting it.',
      set: { absent: ['uniterra-startup-check'] },
      advance: { install: true },
    },
  },
]);

/**
 * The term ids the model says hold on one (set, selection, attempt) cell.
 * @param set - the bundled-set class.
 * @param selection - the selection class.
 * @param attempt - `first-start` or `restart`.
 * @returns the term ids.
 */
function termsHeld(set, selection, attempt) {
  const refusal = expectationOf(set, selection, attempt).kind === 'refuse';
  const held = [];
  if (!refusal) held.push('started', 'every-member-loaded');
  if (set === 'one-missing') held.push('one-missing-refused');
  if (set === 'many-missing') held.push('many-missing-refused');
  if (set === 'unpinned') held.push('unpinned-refused');
  if (set === 'file-missing') held.push('file-missing-refused');
  if (selection === 'one-unselected' && attempt === 'first-start') held.push('unselected-refused');
  if (
    refusal &&
    selection === 'one-unselected' &&
    attempt === 'first-start' &&
    set !== 'complete'
  ) {
    held.push('concurrent-deviation-refused');
  }
  if (refusal) held.push('refusal-names-the-item', 'refusal-leaves-nothing', 'refusal-does-not-start');
  // A restart that applied has brought the declared members to the state the
  // manifest describes, which is what the term now claims. A restart that
  // refused left them alone, which is the same term judged the other way: the
  // rebuild did not change anything outside the declaration either.
  if (attempt === 'restart' && set !== 'complete') held.push('restart-does-not-repair');
  // The safety half: these two classes carry a package the user installed, and
  // the restart repairs the declared members on the same machine.
  if (attempt === 'restart' && (set === 'one-missing' || set === 'unpinned')) held.push('user-survives-repair');
  if (attempt === 'restart' && set === 'unpinned') held.push('restart-does-not-replace-the-version');
  return held;
}

/**
 * The cells one term is asserted on: the model row that turns the term on.
 * Every term of this model has a cell; `ptestTermsWithoutCell` is empty unless a
 * term is added without one.
 */
const termCells = Object.freeze({
  started: { set: 'complete', selection: 'all-selected', attempt: 'first-start' },
  'every-member-loaded': { set: 'complete', selection: 'all-selected', attempt: 'first-start' },
  'one-missing-refused': { set: 'one-missing', selection: 'all-selected', attempt: 'first-start' },
  'many-missing-refused': { set: 'many-missing', selection: 'all-selected', attempt: 'first-start' },
  'unpinned-refused': { set: 'unpinned', selection: 'all-selected', attempt: 'first-start' },
  'unselected-refused': { set: 'complete', selection: 'one-unselected', attempt: 'first-start' },
  'file-missing-refused': { set: 'file-missing', selection: 'all-selected', attempt: 'first-start' },
  'concurrent-deviation-refused': { set: 'one-missing', selection: 'one-unselected', attempt: 'first-start' },
  'refusal-names-the-item': { set: 'many-missing', selection: 'all-selected', attempt: 'first-start' },
  'refusal-leaves-nothing': { set: 'complete', selection: 'one-unselected', attempt: 'first-start' },
  'refusal-does-not-start': { set: 'unpinned', selection: 'all-selected', attempt: 'first-start' },
  'restart-does-not-repair': { set: 'one-missing', selection: 'all-selected', attempt: 'restart' },
  'restart-does-not-replace-the-version': { set: 'unpinned', selection: 'all-selected', attempt: 'restart' },
  'user-survives-repair': { set: 'one-missing', selection: 'all-selected', attempt: 'restart' },
});

/**
 * The expectation the PRD states for one (set, selection, attempt) cell, as the
 * decision table holds it.
 * @param set - the bundled-set class.
 * @param selection - the selection class.
 * @param attempt - `first-start` or `restart`.
 * @returns the decision.
 */
function expectationOf(set, selection, attempt) {
  const decision = decisions.find(
    row => row.set === set && row.selection === selection && row.attempt === attempt,
  );
  if (decision === undefined) throw new Error('the model has no decision for ' + cellId(set, selection, attempt));
  return decision.expect;
}

/**
 * One cell of the model, as its id string.
 * @param set - the bundled-set class.
 * @param selection - the selection class.
 * @param attempt - `first-start` or `restart`.
 * @returns the decision id, `set/selection × attempt`.
 */
function cellId(set, selection, attempt) {
  return set + '/' + selection + ' × ' + attempt;
}

/**
 * The decision one cell is judged by.
 * @param set - the bundled-set class.
 * @param selection - the selection class.
 * @param attempt - `first-start` or `restart`.
 * @returns the decision.
 */
function decisionOf(set, selection, attempt) {
  return decisions.find(row => row.set === set && row.selection === selection && row.attempt === attempt);
}

/**
 * Whether the model's terms and its decisions agree, so a transcription slip is
 * a refused run and not a quietly wrong row.
 * @throws {Error} when a cell is missing, duplicated, or its terms contradict its
 *   expectation.
 */
function assertModelConsistent() {
  const seen = new Set();
  for (const decision of decisions) {
    const id = cellId(decision.set, decision.selection, decision.attempt);
    if (seen.has(id)) throw new Error('the model has two decisions for ' + id);
    seen.add(id);
    const held = new Set(termsHeld(decision.set, decision.selection, decision.attempt));
    if (decision.expect.kind === 'apply') {
      if (!held.has('started')) throw new Error(id + ' expects apply but does not hold `started`');
      if (held.has('refusal-does-not-start')) throw new Error(id + ' expects apply but holds a refusal term');
    } else {
      if (held.has('started')) throw new Error(id + ' expects a refusal but holds `started`');
      for (const term of ['refusal-names-the-item', 'refusal-leaves-nothing', 'refusal-does-not-start']) {
        if (!held.has(term)) throw new Error(id + ' expects a refusal but does not hold `' + term + '`');
      }
      if (decision.expect.excludes === undefined || decision.expect.excludes.length === 0) {
        throw new Error(id + ' expects a refusal but excludes nothing');
      }
      if (
        (decision.expect.includes ?? []).length === 0 &&
        (decision.expect.includesAny ?? []).length === 0
      ) {
        throw new Error(id + ' expects a refusal but names nothing it must name');
      }
    }
  }
  for (const set of setClasses) {
    for (const selection of selectionClasses) {
      for (const attempt of attemptClasses) {
        if (!seen.has(cellId(set, selection, attempt))) {
          throw new Error('the decision table has no row for ' + cellId(set, selection, attempt));
        }
      }
    }
  }
  for (const term of terms) {
    if (termCells[term.id] === undefined) continue;
    const cell = termCells[term.id];
    const held = new Set(termsHeld(cell.set, cell.selection, cell.attempt));
    if (!held.has(term.id)) throw new Error('the term ' + term.id + ' is asserted on a cell the model says does not hold it');
  }
}

assertModelConsistent();

/** Every value combination of the model's three dimensions. */
function grid() {
  const rows = [];
  for (const set of setClasses) {
    for (const selection of selectionClasses) {
      for (const attempt of attemptClasses) {
        rows.push({ set, selection, attempt, machine: set + '/' + selection });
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
    ['attempt', row.attempt],
  ];
  const pairs = [];
  for (let left = 0; left < dimensions.length; left += 1) {
    for (let right = left + 1; right < dimensions.length; right += 1) {
      pairs.push(dimensions[left].join('=') + '|' + dimensions[right].join('='));
    }
  }
  return pairs;
}

/** The cell that is the fully positive one: the success anchor both arrays carry. */
const anchorCell = Object.freeze({ set: 'complete', selection: 'all-selected', attempt: 'first-start' });

/**
 * A greedy strength-`k` covering array over the model's dimensions, seeded with
 * the fully positive cell.
 *
 * The seed is what keeps the array from being satisfiable by refusal alone: a
 * covering array of deviations can be all green on an application that never
 * starts, so the array opens with the one cell that must start. Unlike F1's and
 * F3's negative arrays there is no exclusion clause here: every class pair is
 * wanted, and the anchor is a row of the array rather than a duplicate of one.
 * @returns the rows of the array, in generation order.
 */
function coveringArray() {
  const candidates = grid();
  const anchor = candidates.find(
    candidate =>
      candidate.set === anchorCell.set &&
      candidate.selection === anchorCell.selection &&
      candidate.attempt === anchorCell.attempt,
  );
  const uncovered = new Set(candidates.flatMap(pairsOf));
  const rows = [anchor];
  for (const pair of pairsOf(anchor)) uncovered.delete(pair);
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
 * @param options.set - the bundled-set class.
 * @param options.selection - the selection class.
 * @param options.attempt - `first-start` or `restart`.
 * @param options.term - the asserted term, for a PTEST row.
 * @returns the generated row.
 */
function rowOf({ array, index, set, selection, attempt, term }) {
  const decision = decisionOf(set, selection, attempt);
  const held = new Set(termsHeld(set, selection, attempt));
  const negated = terms
    .filter(candidate => candidate.id !== term && !held.has(candidate.id))
    .map(candidate => candidate.id);
  const alsoHeld =
    term === undefined
      ? []
      : terms.filter(candidate => candidate.id !== term && held.has(candidate.id)).map(candidate => candidate.id);
  return {
    array,
    row: index,
    ...(term === undefined ? {} : { term }),
    decision: decision.id,
    cell: cellId(set, selection, attempt),
    set,
    selection,
    attempt,
    machine: set + '/' + selection,
    sample: sampleOf(set + '/' + selection),
    expect: decision.expect,
    negated,
    ...(alsoHeld.length === 0
      ? {}
      : {
          held: alsoHeld.map(id => ({
            term: id,
            why: '與被斷言的詞同在一次取樣：同一個 boot 的兩個讀數不能互相取反',
          })),
        }),
    clause: decision.clause,
  };
}

/**
 * Generate both arrays from the model.
 * @returns {{ ptest: object[], ntest: object[], ptestTermsWithoutCell: string[], ntestSeededWith: object }} the
 *   arrays, the terms that have no cell, and the anchor the covering array was seeded with.
 */
export function generateArrays() {
  const ptest = terms
    .filter(term => termCells[term.id] !== undefined)
    .map((term, index) => rowOf({ array: 'ptest', index: index + 1, term: term.id, ...termCells[term.id] }));
  const ptestTermsWithoutCell = terms.filter(term => termCells[term.id] === undefined).map(term => term.id);
  const ntest = coveringArray().map((candidate, index) => rowOf({ array: 'ntest', index: index + 1, ...candidate }));
  return {
    ptest,
    ntest,
    ptestTermsWithoutCell,
    ntestSeededWith: {
      cell: cellId(anchorCell.set, anchorCell.selection, anchorCell.attempt),
      decision: decisionOf(anchorCell.set, anchorCell.selection, anchorCell.attempt).id,
      why: 'the fully positive cell is the array\'s success anchor: an array of refusals alone cannot tell a check that refuses correctly from one that refuses everything',
    },
  };
}

/**
 * The declared bundled members a started boot's output says the launcher
 * skipped. A skip is the launcher's own line, and it names the member.
 * @param stderr - the boot's stderr lines.
 * @param declared - the manifest's declared members for the profile.
 * @returns the skipped members' bundle names.
 */
function skippedMembers(stderr, declared) {
  const names = new Set(declared.map(member => member.bundle));
  const skipped = [];
  for (const line of stderr ?? []) {
    const match = /^dsh: skipping profile bundle "([^"]+)"/.exec(line);
    if (match !== null && names.has(match[1])) skipped.push(match[1]);
  }
  return skipped;
}

/**
 * The start's own output, carried with a judged row so the row quotes the start
 * instead of pointing at a scratch machine that no longer exists: the launcher's
 * skip lines, and the member names of the record when a start wrote one.
 * @param boot - the bench's boot result.
 * @returns the evidence fields.
 */
function bootEvidence(boot) {
  const skipLines = (boot.stderr ?? []).filter(line => /^dsh: skipping profile bundle "/.test(line));
  return {
    ...(skipLines.length === 0 ? {} : { skippedLines: skipLines }),
    ...(boot.manager.kind === 'record'
      ? { recordNames: boot.manager.bundled.map(row => row.name) }
      : {}),
  };
}

/**
 * Judge one boot against the model's expectation.
 * @param decision - the model row.
 * @param boot - the bench's boot result.
 * @param declared - the bench's declared members for the profile.
 * @returns the problems found; empty means the expectation held.
 */
function judgeBoot(decision, boot, declared, keptOutsideTheSet) {
  const problems = [];
  const record = boot.manager;
  const skipped = skippedMembers(boot.stderr, declared);
  if (decision.expect.kind === 'apply') {
    if (boot.outcome !== 'started') {
      problems.push(
        'the run did not reach started: outcome ' +
          JSON.stringify(boot.outcome) +
          (boot.failure === null ? '' : ' (' + boot.failure.message + ')'),
      );
    }
    if (record.kind !== 'record') {
      problems.push('the manager has no record to read: ' + JSON.stringify(record.why ?? record.kind));
      return problems;
    }
    const names = record.bundled.map(row => row.name).sort();
    const wanted = declared.map(member => member.bundle).sort();
    if (JSON.stringify(names) !== JSON.stringify(wanted)) {
      const missing = wanted.filter(name => !names.includes(name));
      const extra = names.filter(name => !wanted.includes(name));
      problems.push(
        'the judged set is not the manifest\'s set: missing ' + JSON.stringify(missing) + ', unexpected ' + JSON.stringify(extra),
      );
    }
    // The safety half of the invariant, judged on every apply: a package the
    // user installed — one the bundled manifest does not declare — must still be
    // on the machine after the install phase repaired the declared members.
    // 補齊 reaches the manifest's members and nothing else, and this is where a
    // repair that reached further would be caught.
    //
    // The witness the bench places for it is the member the sample leaves
    // unselected: it is a real package in `dependencies` that this profile does
    // not compose, which is the same shape a package the user installed has from
    // the repair's point of view — present, not declared by the set the repair
    // reconciles. A repair that swept `dependencies` would remove it.
    for (const name of keptOutsideTheSet ?? []) {
      const stillThere = [...record.bundled, ...(record.user ?? [])].find(row => row.name === name);
      if (stillThere === undefined) {
        problems.push(
          'the repair removed ' + JSON.stringify(name) +
            ', a package this profile carries but the reconciled set does not declare',
        );
      }
    }
    const off = record.bundled.filter(row => row.enabled !== true).map(row => row.name);
    if (off.length > 0) problems.push('bundled rows the start was permitted with, reported as not enabled: ' + JSON.stringify(off));
    if (skipped.length > 0) {
      problems.push(
        'the run reached started while the launcher skipped declared bundled members: ' + JSON.stringify(skipped),
      );
    }
    return problems;
  }
  if (boot.outcome !== 'failed') problems.push('the run reached ' + JSON.stringify(boot.outcome) + ' instead of failing the start');
  if (boot.ready !== false) problems.push('the boot reports ready=' + JSON.stringify(boot.ready) + ' on a start the model says must fail');
  if (boot.exitCode === 0) problems.push('the refused start exited 0 instead of a non-zero code');
  if (record.kind !== 'absent') problems.push('a refused start left a manager record (' + record.kind + ') instead of none');
  if (boot.profileManifestChanged !== false) {
    problems.push('a refused start wrote the profile manifest: nothing was repaired is part of the expectation');
  }
  const message = boot.failure === null ? '' : boot.failure.message;
  for (const marker of decision.expect.includes ?? []) {
    if (!message.includes(marker)) problems.push('the refusal does not name ' + JSON.stringify(marker) + ': ' + JSON.stringify(message));
  }
  if (
    decision.expect.includesAny !== undefined &&
    !decision.expect.includesAny.some(marker => message.includes(marker))
  ) {
    problems.push(
      'the refusal names none of the missing items it must name (one of ' +
        JSON.stringify(decision.expect.includesAny) + '): ' + JSON.stringify(message),
    );
  }
  for (const marker of decision.expect.excludes) {
    if (message.includes(marker)) problems.push('the refusal carries ' + JSON.stringify(marker) + ': ' + JSON.stringify(message));
  }
  return problems;
}

/**
 * The boot a row is judged on: the first boot for `first-start`, the second for
 * `restart`.
 * @param sample - the bench result.
 * @param attempt - `first-start` or `restart`.
 * @returns the boot, or undefined when the sample has no such boot.
 */
function bootOf(sample, attempt) {
  return attempt === 'first-start' ? sample.boots[0] : sample.boots[1];
}

/**
 * Take the machines one generated array set needs, at most `maxSamples`.
 * @param rows - every generated row.
 * @param deadline - the flow's deadline, in epoch milliseconds.
 * @returns the samples by machine class id, and the machines the budget left unsampled.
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
      skipped.push({
        machine,
        why: 'the flow\'s ' + String(budget.flowBudgetMs) + 'ms budget was used up before this machine could be sampled',
      });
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
    const boot = bootOf(sample, row.attempt);
    if (boot === undefined) {
      judged.push({ ...row, status: 'untested', why: 'the sample carries no boot for ' + row.attempt });
      continue;
    }
    // The member the sample leaves unselected is the one package this machine
    // carries that the reconciled set does not declare.
    const keptOutsideTheSet = machineDescriptions[row.machine]?.set?.notComposed ?? [];
    const problems = judgeBoot(
      decisionOf(row.set, row.selection, row.attempt),
      boot,
      sample.declared,
      keptOutsideTheSet,
    );
    judged.push({
      ...row,
      status: problems.length === 0 ? 'pass' : 'fail',
      ...(problems.length === 0 ? {} : { problems }),
      observed: {
        phase: boot.phase,
        outcome: boot.outcome,
        ready: boot.ready,
        exitCode: boot.exitCode,
        wroteProfileManifest: boot.profileManifestChanged,
        failure: boot.failure === null ? null : boot.failure.message,
        manager: boot.manager.kind,
        ...(boot.manager.kind === 'record'
          ? {
              bundled: boot.manager.bundled.length,
              user: boot.manager.user.length,
              disabled: boot.manager.disabled.length,
              unsupported: boot.manager.unsupported.length,
            }
          : {}),
        skippedMembers: skippedMembers(boot.stderr, sample.declared),
        ...bootEvidence(boot),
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
 * Take the witness samples the untested register names. Nothing here is judged:
 * the reading is carried so the reason beside the cell is a quotation.
 * @param deadline - the flow's deadline, in epoch milliseconds.
 * @returns the witnesses with what the machine did.
 */
async function takeWitnesses(deadline) {
  const taken = [];
  for (const witness of witnesses) {
    if (Date.now() >= deadline) {
      taken.push({ id: witness.id, cell: witness.cell, status: 'untested', why: 'the flow\'s budget was used up before this witness could be sampled' });
      continue;
    }
    const sample = await takeSample(witness.sample);
    taken.push({
      id: witness.id,
      cell: witness.cell,
      status: 'sampled-not-judged',
      why: 'a witness for an untested cell: it is not a row of either array and its reading is not a pass',
      sample: sample.sample,
      boots: sample.boots.map(boot => ({
        phase: boot.phase,
        after: boot.after,
        outcome: boot.outcome,
        exitCode: boot.exitCode,
        manager: boot.manager.kind,
        ...(boot.manager.kind === 'absent' ? { why: boot.manager.why } : {}),
        failure: boot.failure === null ? null : boot.failure.message,
        skipped: boot.stderr.filter(line => line.startsWith('dsh: skipping profile bundle ')),
      })),
    });
  }
  return taken;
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
    flow: 'F4',
    model: 'testing/flows/F4.md',
    harness: 'testing/flows/F4.harness.mjs',
    k,
    generated: 'from `terms` and `decisions` in the harness: one row per term, the other terms negated where the model says they do not hold',
    size: generated.ptest.length,
    budget,
    rows: generated.ptest,
  };
  const ntestBody = {
    flow: 'F4',
    model: 'testing/flows/F4.md',
    harness: 'testing/flows/F4.harness.mjs',
    k,
    generated: 'strength-2 covering array over set × selection × attempt, seeded with the fully positive cell (the success anchor) and covering every class pair',
    size: generated.ntest.length,
    seededWith: generated.ntestSeededWith,
    budget,
    rows: generated.ntest,
  };
  const ptestPath = writeArray('F4.ptest.json', ptestBody);
  const ntestPath = writeArray('F4.ntest.json', ntestBody);

  const summary = {
    flow: 'F4',
    k,
    budget,
    surfaces,
    terms: terms.map(term => ({ id: term.id, surface: term.surface, clause: term.clause })),
    arrays: {
      ptest: { size: generated.ptest.length, path: ptestPath },
      ntest: { size: generated.ntest.length, path: ntestPath, seededWith: generated.ntestSeededWith.decision },
    },
    unplaceableClasses,
    untestedCells,
    samples: [],
    witnesses: [],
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
  // The declared budget and the model have to agree: a machine class added to
  // the table without the budget is a run that samples part of its own model.
  const machineCount = new Set(rows.map(row => row.machine)).size;
  if (machineCount !== budget.modelMachines) {
    throw new Error('the model places ' + String(machineCount) + ' machines but the budget declares ' + String(budget.modelMachines));
  }
  if (witnesses.length !== budget.witnessSamples) {
    throw new Error('the register names ' + String(witnesses.length) + ' witness samples but the budget declares ' + String(budget.witnessSamples));
  }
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
        wroteProfileManifest: boot.profileManifestChanged,
        manager: boot.manager.kind,
        failure: boot.failure === null ? null : boot.failure.message,
      })),
    });
  }
  summary.unsampledMachines = skipped;
  summary.witnesses = await takeWitnesses(deadline);

  summary.judged.ptest = judgeRows(generated.ptest, samples, skipped);
  summary.judged.ntest = judgeRows(generated.ntest, samples, skipped);
  // The decision table itself: every cell of set × selection × attempt, so the
  // report can say which cells this run actually walked.
  summary.cells = decisions.map(decision => {
    const machine = decision.set + '/' + decision.selection;
    const sample = samples.get(machine);
    if (sample === undefined) {
      const unsampled = skipped.find(entry => entry.machine === machine);
      return {
        decision: decision.id,
        cell: cellId(decision.set, decision.selection, decision.attempt),
        expect: decision.expect.kind,
        status: 'untested',
        why: unsampled === undefined ? 'the machine was not sampled' : unsampled.why,
      };
    }
    const boot = bootOf(sample, decision.attempt);
    const problems = judgeBoot(decision, boot, sample.declared);
    return {
      decision: decision.id,
      cell: cellId(decision.set, decision.selection, decision.attempt),
      expect: decision.expect.kind,
      status: problems.length === 0 ? 'pass' : 'fail',
      ...(problems.length === 0 ? {} : { problems, failure: boot.failure === null ? null : boot.failure.message }),
      observed: {
        phase: boot.phase,
        outcome: boot.outcome,
        ready: boot.ready,
        exitCode: boot.exitCode,
        wroteProfileManifest: boot.profileManifestChanged,
        manager: boot.manager.kind,
        skippedMembers: skippedMembers(boot.stderr, sample.declared),
        ...bootEvidence(boot),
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
    process.stderr.write('usage: node testing/flows/F4.harness.mjs [--generate-only]\n');
    process.exit(0);
  }
  heading('F4 — 校驗不通過');
  try {
    const summary = await run({ generateOnly: args.has('--generate-only') });
    heading(
      'k = ' + String(summary.k) + '；PTEST ' + String(summary.arrays.ptest.size) + ' 列；NTEST ' +
        String(summary.arrays.ntest.size) + ' 列（以 ' + summary.arrays.ntest.seededWith + ' 為成功錨）',
    );
    for (const [array, rows] of Object.entries(summary.judged)) {
      for (const row of rows) {
        process.stderr.write(
          '  [' + array + ' ' + row.decision + ' ' + row.cell + (row.term === undefined ? '' : ' · ' + row.term) + '] ' + row.status +
            (row.status === 'fail' ? ' — ' + row.problems.join(' | ') : '') + '\n',
        );
      }
    }
    if (summary.cells !== undefined) {
      heading('決策格：' + String(summary.cellsReached) + ' / ' + String(summary.cells.length) + ' 格走過');
      for (const cell of summary.cells) {
        process.stderr.write(
          '  [' + cell.decision + ' ' + cell.cell + ' → ' + cell.expect + '] ' + cell.status +
            (cell.status === 'fail' ? ' — ' + cell.problems.join(' | ') : '') + '\n',
        );
      }
    }
    for (const row of summary.failingRows) {
      process.stderr.write('\nfailing row:\n' + JSON.stringify(row, undefined, 2) + '\n');
    }
    for (const row of summary.untestedRows ?? []) {
      process.stderr.write('\nuntested row: ' + row.decision + ' ' + row.cell + ' — ' + row.why + '\n');
    }
    for (const witness of summary.witnesses ?? []) {
      process.stderr.write(
        '\nwitness ' + witness.id + ' (for ' + witness.cell + '): ' +
          (witness.boots === undefined
            ? witness.why
            : witness.boots.map(boot => boot.phase + ' ' + boot.outcome + '/' + boot.manager).join(', ')) +
          '\n',
      );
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
