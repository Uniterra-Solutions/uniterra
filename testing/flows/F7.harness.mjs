#!/usr/bin/env node
/**
 * F7 — the user manages the installed plugins: the flow's reference model and
 * the harness that takes its sample.
 *
 * The model is below as data (`machineClasses`, `actionClasses`, `terms`,
 * `decisions`, `untestedCells`) and is transcribed from PRD §3, §4 F7 and §8
 * (see `testing/flows/F7.md`, which carries the same tables with the clause
 * each row quotes). The harness does two things and no third:
 *
 *   1. it generates the two arrays from the model — `F7.ptest.json`, one row
 *      per term with the other terms negated, and `F7.ntest.json`, a
 *      strength-`k` covering array over the model's classes under the negation
 *      constraint — into `testing/generated/` (generated: never committed);
 *   2. it takes one sample per machine class through `testing/bench` — the only
 *      sampling instrument this flow may use (`REQ-A-C-3`) — and judges every
 *      generated row against the sample of its machine.
 *
 * What the model judges is the **data half** of F7: the state record the boot
 * left, and the page model `packages/uniterra-plugin-manager/src/view.js`
 * computes from it — the two classes, each row's class and state, and the
 * `controls` array. The **presentation half** — the page the client draws, the
 * buttons a `controls: []` row does or does not render — is not observable
 * here: the bench renders no window, and the manager's page is a Web surface
 * while the bench boots the terminal profile (A13 row 2). Every such cell is
 * named in `untestedCells` and is never counted as a pass.
 *
 * The page model is reached the way the product reaches it: through the same
 * readers `packages/uniterra-plugin-manager/src/index.js` uses in `readView`,
 * and then `viewOf`. The bench's own result supplies two of those fields —
 * `dependencies` from `boots.at(-1).installed`, the answers from
 * `boots.at(-1).answers` (`A18`) — and the two it does not carry,
 * `uniterra.bundled` (not `dsh.profile.bundles`, which `installed.bundles`
 * holds) and the check's record (the bench's `manager` is a projection that
 * drops fields a record row may not carry), are read off the profile manifest
 * of the machine the bench retained (`keep: true`). The bench's `manager` is a
 * split of that same record and is used as the cross-check, not as the input.
 *
 * It builds no fixture, starts no application itself, and decides no rule the
 * model does not already state. A sample that the bench cannot take is a bench
 * fault and ends the run with that fault verbatim; a row the bench cannot
 * observe is recorded as untested with its reason, never counted as a pass.
 *
 *   node testing/flows/F7.harness.mjs               # generate, sample, judge
 *   node testing/flows/F7.harness.mjs --generate-only
 *
 * `k` is 2 and must not be lowered (the task's budget clause): the longest
 * conjunction this flow states is "the plugin belongs to our class" ∧ "a
 * removal of it is asked for", whose verdict is `refuse:無入口`.
 */

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BenchFault, limits, takeSample } from '../bench/index.mjs';
import { bundledOf, readProfileManifest, recordOf } from '../../packages/uniterra-plugin-manager/src/profile.js';
import { viewOf } from '../../packages/uniterra-plugin-manager/src/view.js';

const here = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(here, '..', '..');
const generatedRoot = join(repositoryRoot, 'testing', 'generated');

/** The strength of the covering array; the longest conjunction in this model is a pair. */
export const k = 2;

// `k` must not be lowered (the task's budget clause); a model whose strength is
// reduced is a different model, and the rows it would stop generating are the
// rows this flow exists to check.
if (k < 2) throw new Error('F7 models a conjunction of two terms, so the covering array cannot be weaker than k = 2');

/**
 * The harness budget, written here at the entry point and nowhere else.
 *
 * - `maxSamples` bounds how many machines this flow takes; the model needs six
 *   sample descriptions: three machine states, and a second one for each user
 *   action that changes the machine.
 * - `perSampleMs` is the bench's own per-sample budget, restated so a run of
 *   this flow cannot quietly exceed it.
 * - `flowBudgetMs` bounds the whole run of this flow.
 */
export const budget = Object.freeze({
  maxSamples: 6,
  perSampleMs: limits.sampleBudgetMs,
  flowBudgetMs: 10 * 60 * 1000,
});

/** Where the model's data surface stops and the presentation surface begins (A13 row 2). */
export const surfaces = Object.freeze({
  data: 'the `uniterra.startupCheck` record the boot left (its two classes, each row, the disabled list), the page model `view.js` computes from the profile manifest: the two classes, each row\'s class, state, reason and `controls`, and — for a removal — which code performed it (`action.via`) and the writes that route reported (`action.writes`)',
  presentation: 'the page `packages/uniterra-plugin-manager/client/client.js` draws: the two sections, the state labels, and which buttons a row\'s `controls` becomes. The bench renders no window, and the manager\'s page is a Web surface while the bench boots the terminal profile (A13 row 2)',
});

/** The profile the bench samples. `desktop` is Electron-managed and the launcher refuses it (F2 §1). */
const sampledProfile = 'uniterra';

/** This package's own name: PRD -3 quantifies over the manager's own row. */
const managerPackage = 'uniterra-plugin-manager';

/** One of ours, named as the target of the flow's "ask to remove one of ours" action. */
const requestTarget = 'dsh-pet';

/** The compatible user-installed plugin: installed, declared and selected (enabled). */
const userPlugin = Object.freeze({
  name: 'acme-notes',
  version: '1.2.0',
  declares: Object.freeze({ engines: Object.freeze({ dsh: '>=0.2.0' }) }),
});

/**
 * The same user plugin, declaring an engine the installation does not meet: the
 * first boot disables it. It is the flow's "one of the user's plugins is
 * temporarily disabled" state.
 */
const conflictingPlugin = Object.freeze({
  name: userPlugin.name,
  version: userPlugin.version,
  declares: Object.freeze({ engines: Object.freeze({ dsh: '>=0.3.0' }) }),
});

/** The substring the check's failure reason carries for the conflict this flow places. */
const conflictMarker = 'engines.dsh@>=0.3.0';

/** The machine states the manager is opened onto (PRD §4 F7's three "who is there"). */
export const machineClasses = Object.freeze(['both', 'ours-only', 'with-disabled']);

/** The actions the flow quantifies over (PRD §3's manager rows and the two dispositions). */
export const actionClasses = Object.freeze(['open', 'request-bundled', 'remove-user', 'keep-disabled']);

/**
 * The combinations the model declares and cannot place: the action names a
 * plugin the state does not carry. These are not untested cells — they are not
 * cells of the product at all.
 */
export const impossibleCells = Object.freeze([
  {
    machine: 'both',
    action: 'keep-disabled',
    why: 'no plugin on this machine is disabled by the check, so there is no disablement to keep',
  },
  {
    machine: 'ours-only',
    action: 'remove-user',
    why: 'no user-installed plugin is on this machine, so there is nothing of the user\'s to remove',
  },
  {
    machine: 'ours-only',
    action: 'keep-disabled',
    why: 'no user-installed plugin is on this machine, so there is no disablement to keep',
  },
]);

/**
 * The machine one sample places, keyed by the sample its rows name.
 *
 * A user action is a separate sample because it changes the machine and needs a
 * third boot, so the machines an action leaves untouched (the three `open`
 * states) serve both `open` and `request-bundled`: a request on one of ours has
 * no machine action to perform at all (the bench refuses a bundled subject as
 * `not-a-user-operation`, which is the instrument's statement of `refuse:無入口`).
 */
const sampleStates = Object.freeze({
  'both/open': Object.freeze({ set: Object.freeze({ user: Object.freeze([userPlugin]) }) }),
  'both/remove-user': Object.freeze({
    set: Object.freeze({ user: Object.freeze([userPlugin]) }),
    userAction: Object.freeze({ bundle: userPlugin.name, do: 'remove' }),
  }),
  'ours-only/open': Object.freeze({ set: Object.freeze({}) }),
  'with-disabled/open': Object.freeze({ set: Object.freeze({ user: Object.freeze([conflictingPlugin]) }) }),
  'with-disabled/keep-disabled': Object.freeze({
    set: Object.freeze({ user: Object.freeze([conflictingPlugin]) }),
    userAction: Object.freeze({ bundle: conflictingPlugin.name, do: 'keep' }),
  }),
  'with-disabled/remove-user': Object.freeze({
    set: Object.freeze({ user: Object.freeze([conflictingPlugin]) }),
    userAction: Object.freeze({ bundle: conflictingPlugin.name, do: 'remove' }),
  }),
});

/** The sample one cell is judged on: an action that changes the machine gets its own. */
export function sampleKeyOf(machine, action) {
  return action === 'open' || action === 'request-bundled' ? machine + '/open' : machine + '/' + action;
}

/**
 * The bench sample description for one sample key.
 * @param sampleKey - `machine/action`, as `sampleKeyOf` builds it.
 * @returns the bench sample description.
 */
export function sampleOf(sampleKey) {
  const state = sampleStates[sampleKey];
  if (state === undefined) throw new Error('the model names no sample ' + JSON.stringify(sampleKey));
  return {
    id: 'f7-' + sampleKey.replaceAll('/', '-'),
    profile: sampledProfile,
    note:
      'F7 sample ' + sampleKey + ': ' + JSON.stringify(state.set) +
      (state.userAction === undefined ? '; the manager is opened on this machine' : '; then the user ' + state.userAction.do + 's ' + state.userAction.bundle + ' and the manager is opened again'),
    ...state,
  };
}

/**
 * The model's terms: one atomic claim each, with the clause it comes from.
 *
 * A term is what a PTEST row asserts; the arrays are generated from this list,
 * so a term added here is a row added there, and a term deleted here is a
 * decision the model no longer makes.
 */
export const terms = Object.freeze([
  {
    id: 'two-classes-partition-the-record',
    claim: '頁面模型恰好呈現兩類（bundled 在前、user 在後），每一列都帶 class；兩類不重疊，合起來恰好是啟動檢查紀錄的每一列，且每一列的分類等於紀錄的 source。',
    surface: 'data',
    clause: 'REQ-F-F7-1；PRD §4 F7 正常路徑第一步「兩類插件分開呈現」；§8 管理器「兩類插件分開呈現」',
  },
  {
    id: 'user-class-carries-its-own-plugin-with-remove',
    claim: '使用者自裝且啟用的插件出現在第二類，state 為 enabled，controls 恰好 ["remove"]：可辨識，也可處置。',
    surface: 'data',
    clause: 'REQ-F-F7-1「使用者能一眼分辨」；PRD §8「自裝的可移除」；§4 F7 正常路徑「使用者對自己裝的執行移除」',
  },
  {
    id: 'no-ours-in-the-user-class',
    claim: '只有我方那一類的機器上，第二類為空；清單宣告的每一個名稱都在第一類，沒有任何一列漏進第二類（漏過去就會帶著 remove）。',
    surface: 'data',
    clause: 'REQ-F-F7-2 的資料面前提（「第二類為空」是 §8／F7 正常路徑呈現句的推論，不是 PRD 直述的句子；記為實作選擇，見 U11）；PRD §4 F7 必須永不發生「管理器把兩類混在一起而使用者無法分辨」',
  },
  {
    id: 'manager-in-the-bundled-class',
    claim: '管理器自己的套件名（uniterra-plugin-manager）是第一類的一列，controls 為 []，且不出現在第二類。',
    surface: 'data',
    clause: 'REQ-F-F7-3；PRD §4 F7 邊界行為「管理器本身也在清單裡且屬我方那一類」、必須永不發生「管理器自己可被移除或關閉」、§2「它不被使用者移除或關閉，與其他 bundled 同進同出」',
  },
  {
    id: 'our-class-carries-no-remove-or-switch-off',
    claim: '第一類的每一列 controls 都是 []（沒有 remove、沒有關閉）；啟動檢查的紀錄列也不帶任何控制欄位。要求移除或關閉我方的操作因此在頁面上沒有入口。',
    surface: 'data',
    clause: 'REQ-F-F7-2；PRD §3「使用者在管理器裡對 bundled 發出移除或關閉要求」→ refuse:無入口；§3 不變式「使用者端不存在任何能讓 bundled 離開存在且啟用狀態的操作」',
  },
  {
    id: 'disabled-plugin-is-marked-with-its-reason-and-controls',
    claim: '被啟動檢查停用的使用者插件仍在第二類：state 為 disabled、reason 是失敗的要求、controls 恰好 ["remove","keep"]；頁面模型的 dialog 點名它，第一次停用的那次開機也由啟動檢查點名（同一個原因）。',
    surface: 'data',
    clause: 'PRD §4 F7 邊界行為「管理器標示它被停用，並給出去留的處置」；§8「被停用的標示並可處置」；REQ-F-F3-4 的管理器面（dialog 點名由 REQ-F-F3-4 陳述，見 U9）',
  },
  {
    id: 'keep-leaves-the-plugin-disabled',
    claim: '選擇保留之後（boot C），該插件仍在第二類、仍為 disabled、controls 仍為 ["remove","keep"]，停用的 disabledAt 印記不變，且答案已記錄所以頁面模型不再問它（dialog 為 null、這一步回報 still disabled）；我方那一類不變。',
    surface: 'data',
    clause: 'PRD §3「使用者對被停用插件選擇保留」→ apply，之後必須成立「它維持停用，直到依賴再次相容」；§4 F7 邊界行為；REQ-F-F3-5 的失敗樣貌「使用者每次啟動都被同一個彈窗詢問同一件事」',
  },
  {
    id: 'removing-a-user-plugin-removes-it-from-the-user-class',
    claim: '使用者移除自己裝的插件之後（boot C），該名稱不在任何一類、也不在紀錄與停用清單裡；我方那一類的名稱集合與狀態不變；這次移除由管理器自己的 decide 執行（action.via 為 manager、三個寫入都由它回報），不是 bench 的替代實作。',
    surface: 'data',
    clause: 'PRD §3「使用者移除自己裝的插件」→ apply，之後必須成立「該插件不再存在」；§4 F7 正常路徑「使用者對自己裝的執行移除 → 該插件消失」；`REQ-F-F7-1` 的動作由管理器執行（R-F8）',
  },
  {
    id: 'removing-the-disabled-plugin-removes-it-and-its-disablement',
    claim: '使用者移除被停用的插件之後（boot C），該名稱不在任何一類、不在紀錄，停用清單也空了；我方那一類不變；這次移除同樣由管理器自己的 decide 執行（action.via 為 manager、三個寫入都由它回報）。',
    surface: 'data',
    clause: 'PRD §3「使用者對被停用插件選擇移除」→ apply，之後必須成立「該插件不再存在」；§8「被停用的標示並可處置」；`REQ-F-F7-1` 的動作由管理器執行（R-F8）',
  },
]);

/**
 * The cells the model declares and cannot decide, each with its reason.
 *
 * These are reported on every run: a run that skips them silently would read as
 * a pass over F7's presentation half.
 */
export const untestedCells = Object.freeze([
  {
    id: 'U1',
    cell: '管理器對我方的移除要求 → refuse:無入口',
    surface: 'presentation',
    why: '取樣面沒有能提出這個要求的通道：bench 的 `userAction` 只接受 user-installed 的主體，指定 bundled 成員會是 bench fault（`not-a-user-operation`，README §userAction），而頁面本身不在取樣面。資料面能判的是「第一類沒有任何 remove 控制」（`our-class-carries-no-remove-or-switch-off`），也就是那個要求沒有入口可按；`decide` 的 `no-entrypoint` 拒絕是另一條不經 bench 的路徑。',
    owner: '`T04` 的 client 檢查與 `V07` 的 view model（控制陣列）',
  },
  {
    id: 'U2',
    cell: '管理器對我方的關閉要求 → refuse:無入口',
    surface: 'presentation',
    why: '同上：紀錄的列根本沒有可關閉的欄位，頁面模型的 controls 也沒有 switch-off 這個值；「按下關閉」的拒絕不經 bench 的取樣面。',
    owner: '`T04` 的 client 檢查',
  },
  {
    id: 'U3',
    cell: '兩類在畫面上的分隔（分區、標題、使用者能一眼分辨）',
    surface: 'presentation',
    why: 'bench 不渲染視窗（A13 第二列）；管理器的頁面屬於 Web 表面，而 bench 啟動的是終端 profile `uniterra`，它不選 `@deepseek-ai/dsh-web-app`（README §Known limits；A12），`desktop` 又被啟動器以 Electron-managed 拒絕（F2 §1）。資料面判的是頁面模型有兩個 class 與每一列的 class；分區的畫法不是資料。',
    owner: '`T04` 的 client 檢查',
  },
  {
    id: 'U4',
    cell: 'controls 真的變成按鈕：`[]` 不畫任何控制、`["remove","keep"]` 畫出兩個',
    surface: 'presentation',
    why: '`client/client.js` 以 `row.controls ?? []` 決定畫不畫（`controls.length === 0 ? null : …`），那是唯一的繪製規則；這個模型只判到 `controls` 陣列本身，畫出來的是按鈕還是空白不在取樣面。',
    owner: '`T04` 的 client 檢查',
  },
  {
    id: 'U5',
    cell: '清單很長時兩類各自可辨識（滾動、分頁）',
    surface: 'presentation',
    why: 'PRD §4 F7 邊界行為的一項，但機器上的集合固定：對方宣清單的 12 個成員，user 類最多一列。長清單的呈現是 client 的事，且 bench 的 bundled 清單不是一台機器能帶的東西（A13 第三列）。',
    owner: '`T04` 的 client 檢查',
  },
  {
    id: 'U6',
    cell: '答案檔本身的形狀（`uniterra-plugin-manager.json` 的 `schemaVersion` 與 `answers` 列）',
    surface: 'data',
    why: 'bench 的 `keep` 已經按產品的方式寫入答案檔並回讀（`boot.answers`、`action.answer`；`testing/bench/lib/answers.mjs` 可 import 時經 `decisions.js:writeAnswer` 寫、否則以同形狀的鏡像寫，檔案讀不回來才是 bench fault），所以模型判的是它的**效果**：D9 判保留之後頁面模型不再問（`dialog` 為 `null`）、boot C 回報「still disabled」、插件仍 `disabled`、印記不變。未判的是檔案本身的位元組與 `writeAnswer` 的原子替換，那屬於 `T04` 的 `decisions.js`。',
    owner: '`T04`（`decisions.js` 的 `readAnswers`／`writeAnswer`）',
  },
  {
    id: 'U7',
    cell: '`desktop` profile 的管理器狀態',
    surface: 'data',
    why: 'brief 取樣 `uniterra`；`desktop` 由 Electron 應用 boot，終端啟動器拒絕它（F2 §1）。它的成員清單不同（沒有 `@uniterra-solutions/uniterra`、沒有 tui，多一個 web 表面），但兩類的分法由同一份紀錄決定，結構相同；這一格沒有被取樣。',
    owner: '`V07` 的取樣面；與 F2/F3 的 desktop 未測項同一個理由',
  },
  {
    id: 'U8',
    cell: '`viewOf` 的「有停用紀錄但紀錄裡沒有那一列」分支',
    surface: 'data',
    why: '那個分支查 `dependencies` 決定呈現或拒絕；取樣面上，檢查只為它找到的 user 套件寫停用紀錄，每個停用都在 `plugins` 有一列，所以這個分支在 benched 機器上到不了。模型只判得到「每一筆停用都對應一列」。',
    owner: '`T04`（`view.js` 的 `dependencies` 判斷）',
  },
]);

/**
 * The expectations the model judges whose clause is not F7's own sentence
 * (R-F11). These are **not** untested cells: each is decided, and this table
 * records where its expectation really comes from — a neighbouring requirement
 * that states it, or the implementation's choice where no sentence does.
 *
 * They are kept out of `untestedCells` so a run does not report decided cells as
 * untested; `F7.md` §7 lists them as `U9`–`U11` beside the untested table.
 */
export const expectationSources = Object.freeze([
  {
    id: 'U9',
    cell: 'D3 的「dialog 點名被停用的插件」（`disabled-plugin-is-marked-with-its-reason-and-controls` 的 dialog 半）',
    surface: 'data',
    statedBy: '`REQ-F-F3-4`「校驗停用任何插件後，啟動完成時以一個彈窗點名這些插件」：F7 的句子只說管理器標示停用並給出去留的處置，沒有說 dialog 點名',
  },
  {
    id: 'U10',
    cell: 'D1／D2 的「沒有 dialog」',
    surface: 'data',
    statedBy: '`REQ-F-F3-4` 把彈窗限定在「校驗停用任何插件後」，所以在沒有停用者的機器上沒有彈窗；F7 的句子沒有說這件事',
  },
  {
    id: 'U11',
    cell: '`no-ours-in-the-user-class` 的資料前提：只有我方那一類的機器上第二類為空、宣告的每個名稱都在第一類',
    surface: 'data',
    statedBy: '實作選擇：PRD 只說「兩類插件分開呈現」（§8／F7 正常路徑的呈現句），「第二類為空」是從那句推論出來的；`view.js` 的實作（清單只列紀錄的列、分類由 `uniterra.bundled` 決定）讓它在這台機器上必然成立',
  },
]);

/**
 * The terms the model says hold on one (machine × action) cell.
 *
 * Four are invariants of every sampled cell (the two classes exist and
 * partition the record; none of ours leaks into the user class; the manager is
 * in the bundled class; the bundled class carries no control). The rest are
 * turned on by the state or the action that makes them observable.
 * @param machine - the machine class.
 * @param action - the action class.
 * @returns the term ids.
 */
export function termsHeld(machine, action) {
  const held = ['two-classes-partition-the-record', 'no-ours-in-the-user-class', 'manager-in-the-bundled-class', 'our-class-carries-no-remove-or-switch-off'];
  if (machine === 'both' && action !== 'remove-user') held.push('user-class-carries-its-own-plugin-with-remove');
  if (machine === 'with-disabled' && action !== 'remove-user') held.push('disabled-plugin-is-marked-with-its-reason-and-controls');
  if (machine === 'with-disabled' && action === 'keep-disabled') held.push('keep-leaves-the-plugin-disabled');
  if (machine === 'both' && action === 'remove-user') held.push('removing-a-user-plugin-removes-it-from-the-user-class');
  if (machine === 'with-disabled' && action === 'remove-user') held.push('removing-the-disabled-plugin-removes-it-and-its-disablement');
  return held;
}

/**
 * The decisions: one row per (machine × action) cell, with the expectation the
 * PRD states for it.
 *
 * `expect` is documentation for the report and the generated rows; the judge
 * below is the executable form of it.
 */
export const decisions = Object.freeze([
  {
    id: 'D1',
    machine: 'both',
    action: 'open',
    expect: {
      start: 'started',
      presentation: '兩類都呈現：第一類等於清單的宣告，第二類是那一個使用者插件（enabled、["remove"]）；沒有 dialog。',
    },
    clause: 'REQ-F-F7-1；PRD §4 F7 正常路徑；§8 管理器；「沒有 dialog」由 REQ-F-F3-4 陳述（彈窗只在停用後出現；見 U10）',
  },
  {
    id: 'D2',
    machine: 'ours-only',
    action: 'open',
    expect: {
      start: 'started',
      presentation: '兩類都在，第二類為空；第一類的每一列都沒有控制；管理器自己在第一類且沒有控制。',
    },
    clause: 'REQ-F-F7-1、REQ-F-F7-2、REQ-F-F7-3；PRD §4 F7 邊界行為（管理器看自己）；「沒有 dialog」由 REQ-F-F3-4 陳述（見 U10）',
  },
  {
    id: 'D3',
    machine: 'with-disabled',
    action: 'open',
    expect: {
      start: 'started',
      presentation: '被停用的使用者插件仍在第二類：disabled、帶失敗的要求、["remove","keep"]；頁面模型的 dialog 點名它，這次開機也由啟動檢查點名。',
    },
    clause: 'REQ-F-F7-1（dispositioning 的那一類）；PRD §4 F7 邊界行為；§8「被停用的標示並可處置」；dialog 點名由 REQ-F-F3-4 陳述（見 U9）',
  },
  {
    id: 'D4',
    machine: 'both',
    action: 'request-bundled',
    expect: {
      start: 'started',
      presentation: '對我方的一員要求移除：頁面模型沒有那個控制，該列仍在第一類、仍 enabled、controls 為 []；操作後的機器不變。',
    },
    clause: 'REQ-F-F7-2；PRD §3「使用者在管理器裡對 bundled 發出移除或關閉要求」→ refuse:無入口（要求的拒絕本身見 U1）',
  },
  {
    id: 'D5',
    machine: 'ours-only',
    action: 'request-bundled',
    expect: {
      start: 'started',
      presentation: '只有我方那一類的機器上，同樣沒有移除我方的入口；第二類仍為空。',
    },
    clause: 'REQ-F-F7-2；同上（要求的拒絕本身見 U1）',
  },
  {
    id: 'D6',
    machine: 'with-disabled',
    action: 'request-bundled',
    expect: {
      start: 'started',
      presentation: '有停用者時，我方那一類仍沒有移除或關閉的控制；停用者的列不受影響。',
    },
    clause: 'REQ-F-F7-2；同上（要求的拒絕本身見 U1）',
  },
  {
    id: 'D7',
    machine: 'both',
    action: 'remove-user',
    expect: {
      start: 'started',
      presentation: '移除自己裝的插件之後（boot C），它不在任何一類、不在紀錄；我方那一類不變。',
    },
    clause: 'PRD §3「使用者移除自己裝的插件」→ 該插件不再存在；§4 F7 正常路徑末段',
  },
  {
    id: 'D8',
    machine: 'with-disabled',
    action: 'remove-user',
    expect: {
      start: 'started',
      presentation: '移除那個被停用的插件之後（boot C），它不在任何一類、停用清單空了；我方那一類不變。',
    },
    clause: 'PRD §3「使用者對被停用插件選擇移除」→ 該插件不再存在',
  },
  {
    id: 'D9',
    machine: 'with-disabled',
    action: 'keep-disabled',
    expect: {
      start: 'started',
      presentation: '選擇保留之後（boot C），它仍在第二類、仍 disabled、仍是 ["remove","keep"]、停用印記不變；答案已記錄，所以 dialog 不再問它；我方那一類不變。',
    },
    clause: 'PRD §3「使用者對被停用插件選擇保留」→ 它維持停用；§4 F7 邊界行為；REQ-F-F3-5',
  },
]);

/** The cells the model declares, in decision order. */
export const cells = Object.freeze(decisions.map(decision => ({ machine: decision.machine, action: decision.action })));

/**
 * The decision one (machine × action) cell is judged by.
 * @param machine - the machine class.
 * @param action - the action class.
 * @returns the decision.
 */
function decisionOf(machine, action) {
  const decision = decisions.find(row => row.machine === machine && row.action === action);
  if (decision === undefined) throw new Error('the model has no decision for ' + machine + ' × ' + action);
  return decision;
}

/** The cell a term is asserted on: the model row that turns the term on. */
const termCells = Object.freeze([
  { term: 'two-classes-partition-the-record', machine: 'both', action: 'open' },
  { term: 'user-class-carries-its-own-plugin-with-remove', machine: 'both', action: 'open' },
  { term: 'no-ours-in-the-user-class', machine: 'ours-only', action: 'open' },
  { term: 'manager-in-the-bundled-class', machine: 'ours-only', action: 'open' },
  { term: 'our-class-carries-no-remove-or-switch-off', machine: 'both', action: 'request-bundled' },
  { term: 'disabled-plugin-is-marked-with-its-reason-and-controls', machine: 'with-disabled', action: 'open' },
  { term: 'keep-leaves-the-plugin-disabled', machine: 'with-disabled', action: 'keep-disabled' },
  { term: 'removing-a-user-plugin-removes-it-from-the-user-class', machine: 'both', action: 'remove-user' },
  { term: 'removing-the-disabled-plugin-removes-it-and-its-disablement', machine: 'with-disabled', action: 'remove-user' },
]);

/** The cell of every term, by term id. */
const termCellByTerm = new Map(termCells.map(entry => [entry.term, entry]));

/**
 * Whether a row is a negative row: the machine carries a deviation (a plugin the
 * check disabled) or the action changes something. The two fully positive cells
 * are left to PTEST, which asserts them once each.
 * @param machine - the machine class.
 * @param action - the action class.
 * @returns whether the row is negative.
 */
function isNegative(machine, action) {
  return machine === 'with-disabled' || action !== 'open';
}

/**
 * Every value combination of the model's two dimensions.
 * @returns the grid rows.
 */
function grid() {
  const rows = [];
  for (const machine of machineClasses) {
    for (const action of actionClasses) {
      const impossible = impossibleCells.find(cell => cell.machine === machine && cell.action === action);
      if (impossible !== undefined) continue;
      rows.push({ machine, action });
    }
  }
  return rows;
}

/**
 * A greedy strength-2 covering array over the model's dimensions.
 *
 * With two dimensions, strength 2 asks for every (machine, action) pair that a
 * cell can carry, so the array is the full product of the valid combinations.
 * @returns the rows of the array, in generation order.
 */
function coveringArray() {
  const candidates = grid();
  const pairsOf = row => [row.machine + '|' + row.action];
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
 * needs. A row is executable on its own: the sample description is carried in
 * the row.
 * @param options - the row's identity and cell.
 * @param options.array - `ptest` or `ntest`.
 * @param options.index - the row's 1-based index within its array.
 * @param options.machine - the machine class.
 * @param options.action - the action class.
 * @param options.term - the asserted term, for a PTEST row.
 * @returns the generated row.
 */
function rowOf({ array, index, machine, action, term }) {
  const decision = decisionOf(machine, action);
  const sampleKey = sampleKeyOf(machine, action);
  const held = new Set(termsHeld(machine, action));
  const negated = terms.filter(candidate => candidate.id !== term && !held.has(candidate.id)).map(candidate => candidate.id);
  const alsoHeld = term === undefined ? [] : terms.filter(candidate => candidate.id !== term && held.has(candidate.id)).map(candidate => candidate.id);
  return {
    array,
    row: index,
    ...(term === undefined ? {} : { term }),
    machine,
    action,
    sampleKey,
    sample: sampleOf(sampleKey),
    decision: decision.id,
    expect: decision.expect,
    negated,
    ...(alsoHeld.length === 0
      ? {}
      : {
          held: alsoHeld.map(id => ({ term: id, why: '與被斷言的詞同一次取樣：同一個 boot 與同一份頁面模型不能互相取反' })),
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
  const ptest = termCells.map((entry, index) => rowOf({ array: 'ptest', index: index + 1, term: entry.term, machine: entry.machine, action: entry.action }));
  const ntest = [];
  const ntestExcluded = [];
  for (const candidate of coveringArray()) {
    const row = rowOf({ array: 'ntest', index: ntest.length + 1, machine: candidate.machine, action: candidate.action });
    if (!isNegative(candidate.machine, candidate.action)) {
      ntestExcluded.push({
        ...row,
        why: 'negation constraint: this row asserts a fully positive cell (no deviation, no action) that the PTEST array already holds, so it adds no refusal or action coverage',
      });
      continue;
    }
    row.row = ntest.length + 1;
    ntest.push(row);
  }
  return { ptest, ntest, ntestExcluded };
}

/** Whether two arrays of names are the same array. */
function sameList(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

/** The sorted names of rows. */
function namesOf(rows) {
  return rows.map(row => row.name).sort();
}

/**
 * Push a problem when a required condition does not hold.
 * @param problems - the problem list.
 * @param condition - whether the condition held.
 * @param message - the problem, verbatim.
 */
function require_(problems, condition, message) {
  if (!condition) problems.push(message);
}

/**
 * The page model on the machine the bench retained, reached the way the product
 * reaches it: `uniterra-plugin-manager/src/index.js`'s `readView`, which reads
 * the check's record, `uniterra.bundled`, `dependencies` and the answer file,
 * and calls `viewOf`.
 *
 * Two of those fields come from the bench's own result: `dependencies` from
 * `boots.at(-1).installed` and the answers from `boots.at(-1).answers` (the read
 * `A18` added; a flow no longer keeps a machine for either). The third,
 * `uniterra.bundled`, the bench does not carry: `installed.bundles` is
 * `dsh.profile.bundles`, the selection, a different field, and the class split
 * is decided by `uniterra.bundled` alone. So the harness reads the retained
 * profile manifest for that one field — and for the check's record beside it,
 * because the bench's `manager` projection drops fields a record row must not
 * carry and the model asserts that the record itself carries no control.
 * @param result - the bench sample result, with its machine retained.
 * @returns the page model (or its `unreadable` reason) and the fields it read.
 */
function viewOn(result) {
  const boot = result.boots.at(-1);
  const installed = boot.installed;
  if (installed === undefined || installed.dependencies === null || typeof installed.dependencies !== 'object' || Array.isArray(installed.dependencies)) {
    return {
      status: 'unreadable',
      profile: result.profile,
      detail: 'the bench result carries no usable installed profile declaration (dependencies): ' + JSON.stringify(installed?.dependencies),
    };
  }
  const profileDir = join(result.machine.home, 'profiles', result.profile);
  const manifestRead = readProfileManifest(profileDir);
  if (manifestRead.kind !== 'ok') {
    return {
      status: 'unreadable',
      profile: result.profile,
      detail: manifestRead.kind === 'missing'
        ? 'profile ' + JSON.stringify(result.profile) + ' has no package.json at ' + profileDir + ', so no plugin state can be read'
        : manifestRead.detail,
    };
  }
  const record = recordOf(manifestRead.manifest);
  if (record.kind !== 'ok') {
    return {
      status: 'unreadable',
      profile: result.profile,
      detail: record.kind === 'absent'
        ? 'the profile manifest holds no uniterra.startupCheck record, so there is no plugin state to present'
        : record.detail,
    };
  }
  const bundled = bundledOf(manifestRead.manifest);
  if (bundled.kind !== 'ok') return { status: 'unreadable', profile: result.profile, detail: bundled.detail };
  const answers = boot.answers;
  if (answers === undefined) {
    return { status: 'unreadable', profile: result.profile, detail: 'the bench result carries no answer-file read for boot ' + boot.phase };
  }
  const dependencies = { ...installed.dependencies };
  const view = viewOf({
    profile: result.profile,
    record: record.record,
    bundled: bundled.names,
    dependencies,
    answers: answers.kind === 'ok' ? answers.entries : [],
    warnings: answers.kind === 'unreadable' ? [{ reason: 'answers-unreadable', detail: answers.why }] : [],
  });
  return { ...view, provenance: { bundled: bundled.names, dependencies, record: record.record, answers: answers.kind } };
}

/**
 * Read one sample and build the observation its cells are judged on, then
 * discard the machine the bench retained for the `uniterra.bundled` read.
 * @param sampleKey - `machine/action`.
 * @returns the observation.
 */
async function observe(sampleKey) {
  const result = await takeSample(sampleOf(sampleKey), { keep: true });
  try {
    return {
      sampleKey,
      sample: result.sample,
      profile: result.profile,
      declared: result.declared,
      action: result.action,
      boots: result.boots.map(boot => ({
        phase: boot.phase,
        after: boot.after,
        outcome: boot.outcome,
        failure: boot.failure === null ? null : boot.failure.message,
        manager: boot.manager,
        dialog: boot.dialog,
      })),
      view: viewOn(result),
    };
  } finally {
    discardRetained(result.machine);
  }
}

/**
 * Discard the machine this harness asked the bench to retain. The guard is the
 * bench's: only its own scratch directory under the temporary directory is
 * removed, and anything else is left and named.
 * @param machine - the sample's machine.
 */
function discardRetained(machine) {
  const root = machine.root;
  const temporaryRoot = tmpdir() + sep;
  if (!root.startsWith(temporaryRoot) || !basename(root).startsWith('uniterra-bench-')) {
    process.stderr.write('F7: left a retained machine that is not a bench scratch directory: ' + root + '\n');
    return;
  }
  rmSync(root, { recursive: true, force: true });
}

/**
 * Judge the disabled-user-plugin marking of one machine: the row, the record's
 * disablement, the page model's dialog, and the boot that produced it.
 * @param observation - the sample observation.
 * @param problems - the problem list.
 */
function judgeDisabledMarking(observation, problems) {
  const last = observation.boots.at(-1);
  const record = last.manager;
  const view = observation.view;
  const row = view.status === 'ok' ? view.classes[1].rows.find(candidate => candidate.name === userPlugin.name) : undefined;
  require_(problems, row !== undefined, 'the disabled user plugin ' + JSON.stringify(userPlugin.name) + ' is not a row of the user class');
  if (row !== undefined) {
    require_(problems, row.state === 'disabled', 'the disabled plugin is presented as ' + JSON.stringify(row.state) + ' instead of disabled');
    require_(problems, sameList(row.controls, ['remove', 'keep']), 'the disabled plugin does not carry both dispositions: ' + JSON.stringify(row.controls));
    require_(
      problems,
      typeof row.reason === 'string' && row.reason.includes(conflictMarker),
      'the disabled row does not carry the failed requirement ' + JSON.stringify(conflictMarker) + ': ' + JSON.stringify(row.reason),
    );
  }
  if (record.kind !== 'record') {
    problems.push('the last boot (' + last.phase + ') left no manager record to read the disablement from: ' + JSON.stringify(record.why ?? record.kind));
  } else {
    const entry = record.disabled.find(candidate => candidate.name === userPlugin.name);
    require_(problems, entry !== undefined, 'the record has no disablement for ' + JSON.stringify(userPlugin.name) + ': ' + JSON.stringify(record.disabled));
    if (entry !== undefined) {
      require_(problems, entry.version === userPlugin.version, 'the disablement is at ' + JSON.stringify(entry.version) + ' instead of ' + JSON.stringify(userPlugin.version));
      require_(problems, typeof entry.disabledAt === 'string' && entry.disabledAt !== '', 'the disablement carries no disabledAt stamp');
      require_(problems, entry.reason === row?.reason, 'the record\'s disablement reason (' + JSON.stringify(entry.reason) + ') and the page row\'s (' + JSON.stringify(row?.reason) + ') disagree');
    }
    const recordRow = record.user.find(candidate => candidate.name === userPlugin.name);
    require_(problems, recordRow !== undefined, 'the record does not class the disabled plugin as a user plugin');
    if (recordRow !== undefined) {
      require_(problems, recordRow.enabled === false, 'the record reports the disabled plugin as enabled');
      require_(problems, recordRow.reason === row?.reason, 'the record row\'s reason and the page row\'s reason disagree: ' + JSON.stringify([recordRow.reason, row?.reason]));
    }
  }
  const dialog = view.status === 'ok' ? view.dialog : null;
  require_(problems, dialog !== null, 'the page model carries no dialog although a disablement is unanswered');
  if (dialog !== null) {
    require_(problems, sameList(dialog.entries.map(entry => entry.name), [userPlugin.name]), 'the page model\'s dialog names ' + JSON.stringify(dialog.entries.map(entry => entry.name)) + ' instead of exactly the disabled plugin');
    const entry = dialog.entries.find(candidate => candidate.name === userPlugin.name);
    if (entry !== undefined) {
      require_(problems, sameList(entry.controls, ['remove', 'keep']), 'the dialog entry does not carry both dispositions: ' + JSON.stringify(entry.controls));
      require_(problems, entry.reason === row?.reason, 'the dialog entry\'s reason and the page row\'s disagree: ' + JSON.stringify([entry.reason, row?.reason]));
    }
  }
  const disabling = observation.boots[0];
  require_(problems, disabling.outcome === 'started', 'the boot that was supposed to disable the plugin did not start: ' + JSON.stringify(disabling.outcome));
  require_(problems, disabling.dialog.owed === true, 'the boot that disabled ' + JSON.stringify(userPlugin.name) + ' did not owe an announcement');
  require_(problems, sameList(disabling.dialog.named.map(entry => entry.name), [userPlugin.name]), 'the boot named ' + JSON.stringify(disabling.dialog.named.map(entry => entry.name)) + ' instead of the newly disabled plugin');
  const announced = disabling.dialog.named.find(entry => entry.name === userPlugin.name);
  if (announced !== undefined) {
    require_(problems, announced.version === userPlugin.version, 'the announcement quotes version ' + JSON.stringify(announced.version));
    require_(problems, announced.reason === row?.reason, 'the announcement\'s reason and the page row\'s disagree: ' + JSON.stringify([announced.reason, row?.reason]));
  }
  require_(problems, disabling.dialog.popup.observable === false, 'the bench claimed to observe the popup: ' + JSON.stringify(disabling.dialog.popup));
}

/**
 * Judge the cell-specific expectation of one decision.
 * @param decision - the model row.
 * @param observation - the sample observation.
 * @param context - the already computed page classes and the first/last boots.
 * @param context.bundledRows - the page model's bundled rows.
 * @param context.userRows - the page model's user rows.
 * @param context.first - the first boot.
 * @param context.last - the last boot.
 * @param problems - the problem list.
 */
function judgeCellState(decision, observation, { bundledRows, userRows, first, last, problems }) {
  const record = last.manager;
  const dialog = observation.view.status === 'ok' ? observation.view.dialog : null;

  if (decision.action === 'open' || decision.action === 'request-bundled') {
    if (decision.machine === 'both') {
      require_(problems, sameList(namesOf(userRows), [userPlugin.name]), 'the user class is ' + JSON.stringify(namesOf(userRows)) + ' instead of exactly the user-installed plugin');
      const row = userRows.find(candidate => candidate.name === userPlugin.name);
      if (row !== undefined) {
        require_(problems, row.state === 'enabled', 'the user plugin is presented as ' + JSON.stringify(row.state) + ' instead of enabled');
        require_(problems, sameList(row.controls, ['remove']), 'the enabled user plugin carries ' + JSON.stringify(row.controls) + ' instead of ["remove"]');
      }
      require_(problems, dialog === null, 'the page model carries a dialog although nothing is disabled: ' + JSON.stringify(dialog));
      if (record.kind === 'record') {
        require_(problems, sameList(namesOf(record.user), [userPlugin.name]), 'the record\'s user class is ' + JSON.stringify(namesOf(record.user)));
        require_(problems, record.user.every(candidate => candidate.enabled === true), 'the record reports an enabled user plugin as not enabled: ' + JSON.stringify(record.user));
        require_(problems, record.disabled.length === 0, 'the record carries a disablement although nothing conflicted: ' + JSON.stringify(record.disabled));
      }
    }
    if (decision.machine === 'ours-only') {
      require_(problems, userRows.length === 0, 'the user class is not empty on a machine with no user-installed plugin: ' + JSON.stringify(namesOf(userRows)));
      require_(problems, dialog === null, 'the page model carries a dialog although nothing is disabled: ' + JSON.stringify(dialog));
      if (record.kind === 'record') {
        require_(problems, record.user.length === 0, 'the record\'s user class is not empty: ' + JSON.stringify(namesOf(record.user)));
        require_(problems, record.disabled.length === 0, 'the record carries a disablement although nothing conflicted: ' + JSON.stringify(record.disabled));
      }
    }
    if (decision.machine === 'with-disabled') judgeDisabledMarking(observation, problems);
  }

  if (decision.action === 'request-bundled') {
    const target = bundledRows.find(row => row.name === requestTarget);
    require_(problems, target !== undefined, 'the request target ' + JSON.stringify(requestTarget) + ' is not a row of the bundled class');
    if (target !== undefined) {
      require_(problems, target.state === 'enabled', 'the request target is presented as ' + JSON.stringify(target.state) + ' instead of enabled');
      require_(problems, sameList(target.controls, []), 'the request target carries ' + JSON.stringify(target.controls) + ' instead of no control');
    }
    if (record.kind === 'record') {
      require_(problems, record.bundled.some(row => row.name === requestTarget), 'the request target left the record\'s bundled class');
      require_(problems, record.bundled.every(row => row.enabled === true), 'the request left a bundled row not enabled: ' + JSON.stringify(record.bundled.filter(row => row.enabled !== true)));
    }
  }

  if (decision.action === 'remove-user') {
    require_(problems, last.phase === 'C', 'the removal is judged on boot ' + last.phase + ' instead of the boot after the action (C)');
    // The removal must be the product's, not the bench's (R-F8): the bench calls
    // the manager's own `decide()`, which owns the decision and reaches the
    // host's `removeBundle` for the writes. `action.via` names which code ran;
    // `action.writes` says the manager's route reached the host service that owns
    // those three writes — a `decide` that answers `ok` without removing would be
    // `via: 'manager'` with no write, and a manager that cannot be called would be
    // `via: 'bench'`.
    const removal = observation.action;
    require_(problems, removal !== null && removal !== undefined, 'the remove sample carries no user action to judge the route of');
    if (removal !== null && removal !== undefined) {
      require_(
        problems,
        removal.via === 'manager',
        'the removal was performed by ' + JSON.stringify(removal.via ?? null) +
          ' instead of the plugin manager\'s own decide: the bench\'s fallback ran, so the product\'s remove route is not what this cell exercised',
      );
      const writes = Array.isArray(removal.writes) ? removal.writes : [];
      for (const write of ['node_modules/' + removal.bundle, 'dependencies.' + removal.bundle, 'dsh.profile.bundles']) {
        require_(problems, writes.includes(write), 'the manager\'s remove route did not report the ' + JSON.stringify(write) + ' write: ' + JSON.stringify(writes));
      }
    }
    require_(problems, userRows.length === 0, 'the removed plugin is still in the user class: ' + JSON.stringify(namesOf(userRows)));
    require_(problems, dialog === null, 'the page model still carries a dialog after the removal: ' + JSON.stringify(dialog));
    require_(problems, !bundledRows.some(row => row.name === userPlugin.name), 'the removed user plugin appears in the bundled class');
    if (record.kind === 'record') {
      require_(problems, record.user.length === 0, 'the record\'s user class still holds the removed plugin: ' + JSON.stringify(namesOf(record.user)));
      require_(problems, record.disabled.length === 0, 'the record still carries a disablement after the removal: ' + JSON.stringify(record.disabled));
      require_(problems, ![...record.bundled, ...record.user].some(row => row.name === userPlugin.name), 'the removed plugin is still a row of the record');
    }
    require_(problems, sameList(namesOf(bundledRows), observation.declared.map(member => member.bundle).sort()), 'the bundled class no longer equals the declared member set after the removal');
  }

  if (decision.action === 'keep-disabled') {
    require_(problems, last.phase === 'C', 'the keep is judged on boot ' + last.phase + ' instead of the boot after the action (C)');
    // The keep is the user's answer, and the answer is observable here: the
    // bench performs it the way the product does (through the manager's own
    // writer, read back as `boot.answers`) and the next boot reads the record
    // again. So the page model must stop asking while the plugin stays
    // disabled, and the boot must report it as still disabled rather than as a
    // new disablement (PRD §3's "keep" row; `REQ-F-F3-5`'s failure shape is
    // exactly "the same dialog every start").
    require_(
      problems,
      dialog === null,
      'the page model still asks about the kept disablement: ' + JSON.stringify(dialog === null ? null : dialog.entries.map(entry => entry.name)),
    );
    require_(
      problems,
      last.dialog.owed === false,
      'the boot after the keep still owes a new-disablement announcement: ' + JSON.stringify(last.dialog.owed),
    );
    require_(
      problems,
      sameList(last.dialog.stillDisabled.map(entry => entry.name), [userPlugin.name]),
      'the boot after the keep reports ' + JSON.stringify(last.dialog.stillDisabled.map(entry => entry.name)) + ' as still disabled instead of exactly the kept plugin',
    );
    const row = userRows.find(candidate => candidate.name === userPlugin.name);
    require_(problems, row !== undefined, 'the kept plugin is no longer a row of the user class: ' + JSON.stringify(namesOf(userRows)));
    if (row !== undefined) {
      require_(problems, row.state === 'disabled', 'the kept plugin is presented as ' + JSON.stringify(row.state) + ' instead of disabled');
      require_(problems, sameList(row.controls, ['remove', 'keep']), 'the kept plugin carries ' + JSON.stringify(row.controls) + ' instead of ["remove","keep"]');
      require_(
        problems,
        typeof row.reason === 'string' && row.reason.includes(conflictMarker),
        'the kept plugin no longer carries the failed requirement: ' + JSON.stringify(row.reason),
      );
    }
    if (record.kind === 'record') {
      require_(problems, record.disabled.length === 1 && record.disabled[0].name === userPlugin.name, 'the record does not carry exactly the kept disablement: ' + JSON.stringify(record.disabled));
      const kept = record.disabled[0];
      const before = first.manager.kind === 'record' ? first.manager.disabled.find(entry => entry.name === userPlugin.name) : undefined;
      require_(
        problems,
        kept !== undefined && before !== undefined && kept.disabledAt === before.disabledAt,
        'the keep moved the disablement stamp from ' + JSON.stringify(before?.disabledAt) + ' to ' + JSON.stringify(kept?.disabledAt),
      );
      const recordRow = record.user.find(candidate => candidate.name === userPlugin.name);
      require_(problems, recordRow !== undefined && recordRow.enabled === false, 'the kept plugin is not still disabled in the record: ' + JSON.stringify(recordRow));
    }
  }
}

/**
 * Judge one cell against the model.
 * @param decision - the model row.
 * @param observation - the sample observation.
 * @returns the problems found; empty means the cell held.
 */
function judgeCell(decision, observation) {
  const problems = [];
  const boots = observation.boots;
  if (boots.length === 0) {
    problems.push('the sample carries no boot');
    return problems;
  }
  for (const boot of boots) {
    require_(
      problems,
      boot.outcome === 'started',
      'boot ' + boot.phase + ' did not reach started: ' + JSON.stringify(boot.outcome) + (boot.failure === null ? '' : ' (' + boot.failure + ')'),
    );
  }
  const first = boots[0];
  const last = boots.at(-1);
  const declaredNames = observation.declared.map(member => member.bundle).sort();

  for (const boot of boots) {
    if (boot.manager.kind !== 'record') continue;
    require_(problems, sameList(namesOf(boot.manager.bundled), declaredNames), 'boot ' + boot.phase + '\'s bundled class is not the declared member set: ' + JSON.stringify(namesOf(boot.manager.bundled)));
    require_(problems, boot.manager.bundled.every(row => row.enabled === true), 'boot ' + boot.phase + ' reported a bundled row as not enabled: ' + JSON.stringify(boot.manager.bundled.filter(row => row.enabled !== true)));
    require_(problems, boot.manager.bundled.some(row => row.name === managerPackage), 'boot ' + boot.phase + '\'s record does not list the manager (' + managerPackage + ') in the bundled class');
    require_(problems, !boot.manager.user.some(row => row.name === managerPackage), 'boot ' + boot.phase + '\'s record lists the manager in the user class');
  }
  if (boots.length > 1 && first.manager.kind === 'record' && last.manager.kind === 'record') {
    require_(problems, sameList(namesOf(first.manager.bundled), namesOf(last.manager.bundled)), 'the bundled class changed between boot ' + first.phase + ' and boot ' + last.phase);
  }

  const view = observation.view;
  if (view.status !== 'ok') {
    problems.push('the manager page model cannot be presented: ' + JSON.stringify(view.detail ?? view.status));
    return problems;
  }
  require_(
    problems,
    view.classes.length === 2 && view.classes[0].id === 'bundled' && view.classes[1].id === 'user',
    'the page model does not present exactly two classes (bundled, then user): ' + JSON.stringify(view.classes.map(viewClass => viewClass.id)),
  );
  const bundledRows = view.classes[0].rows;
  const userRows = view.classes[1].rows;
  require_(problems, sameList(namesOf(bundledRows), declaredNames), 'the bundled class is not the declared member set: page ' + JSON.stringify(namesOf(bundledRows)) + ', manifest ' + JSON.stringify(declaredNames));
  for (const row of bundledRows) {
    require_(problems, row.class === 'bundled', 'the row ' + JSON.stringify(row.name) + ' in the bundled class is classed ' + JSON.stringify(row.class));
    require_(problems, row.state === 'enabled', 'the bundled row ' + JSON.stringify(row.name) + ' is presented as ' + JSON.stringify(row.state) + ' instead of enabled');
    require_(problems, sameList(row.controls, []), 'the bundled row ' + JSON.stringify(row.name) + ' carries controls ' + JSON.stringify(row.controls));
  }
  require_(problems, bundledRows.some(row => row.name === managerPackage), 'the manager itself (' + managerPackage + ') is not in the bundled class');
  for (const row of userRows) {
    require_(problems, row.class === 'user', 'the row ' + JSON.stringify(row.name) + ' in the user class is classed ' + JSON.stringify(row.class));
    require_(problems, row.controls.includes('remove'), 'the user row ' + JSON.stringify(row.name) + ' does not carry the remove control: ' + JSON.stringify(row.controls));
    if (row.state === 'disabled') {
      require_(problems, sameList(row.controls, ['remove', 'keep']), 'the disabled user row ' + JSON.stringify(row.name) + ' carries ' + JSON.stringify(row.controls) + ' instead of ["remove","keep"]');
      require_(problems, typeof row.reason === 'string' && row.reason !== '', 'the disabled user row ' + JSON.stringify(row.name) + ' carries no reason');
    } else {
      require_(problems, sameList(row.controls, ['remove']), 'the user row ' + JSON.stringify(row.name) + ' carries ' + JSON.stringify(row.controls) + ' instead of ["remove"]');
    }
  }

  const record = last.manager;
  if (record.kind !== 'record') {
    problems.push('the last boot (' + last.phase + ') left no manager record to present: ' + JSON.stringify(record.why ?? record.kind));
  } else {
    const recordRows = [...record.bundled, ...record.user];
    require_(
      problems,
      sameList(namesOf([...bundledRows, ...userRows]), namesOf(recordRows)),
      'the two classes do not hold exactly the record\'s plugins: page ' + JSON.stringify(namesOf([...bundledRows, ...userRows])) + ', record ' + JSON.stringify(namesOf(recordRows)),
    );
    for (const recordRow of recordRows) {
      const pageRow = [...bundledRows, ...userRows].find(row => row.name === recordRow.name);
      if (pageRow !== undefined) {
        const wanted = recordRow.source === 'bundled' ? 'bundled' : 'user';
        require_(problems, pageRow.class === wanted, 'the page classes ' + JSON.stringify(recordRow.name) + ' as ' + JSON.stringify(pageRow.class) + ' while the record says ' + JSON.stringify(recordRow.source));
      }
      require_(problems, recordRow.controls === undefined, 'the record row for ' + JSON.stringify(recordRow.name) + ' carries a control field: ' + JSON.stringify(recordRow.controls));
    }
    for (const disabledEntry of record.disabled) {
      const pageRow = userRows.find(row => row.name === disabledEntry.name);
      require_(problems, pageRow !== undefined, 'the disablement of ' + JSON.stringify(disabledEntry.name) + ' has no row in the user class');
      if (pageRow !== undefined) {
        require_(problems, pageRow.state === 'disabled', 'the disabled plugin ' + JSON.stringify(disabledEntry.name) + ' is presented as ' + JSON.stringify(pageRow.state));
        require_(problems, pageRow.reason === disabledEntry.reason, 'the disablement reason and the page row\'s reason disagree: ' + JSON.stringify([disabledEntry.reason, pageRow.reason]));
      }
    }
  }

  // The record on disk, not only the bench's projection of it: no control field
  // exists on a plugin row, so nothing can be rendered from one (REQ-F-F7-2).
  const manifestRecord = observation.view.provenance?.record;
  if (manifestRecord !== undefined) {
    for (const recordRow of manifestRecord.plugins) {
      require_(problems, recordRow.controls === undefined, 'the record on disk carries a control field for ' + JSON.stringify(recordRow.name) + ': ' + JSON.stringify(recordRow.controls));
    }
  }

  judgeCellState(decision, observation, { bundledRows, userRows, first, last, problems });
  return problems;
}

/**
 * The boot a cell is judged on: the last one the sample carries. The `open` and
 * `request-bundled` samples have one boot; a disposition's sample has the boot
 * after the action (C).
 * @param sample - the observation.
 * @returns the last boot.
 */
function bootOf(sample) {
  return sample.boots.at(-1);
}

/**
 * Take the samples the generated arrays need, at most `maxSamples`.
 * @param sampleKeys - every sample key the rows and cells name.
 * @param deadline - the flow's deadline, in epoch milliseconds.
 * @returns the observations by sample key, and the keys the budget left unsampled.
 */
async function takeMachines(sampleKeys, deadline) {
  const samples = new Map();
  const skipped = [];
  for (const sampleKey of sampleKeys) {
    if (samples.size >= budget.maxSamples) {
      skipped.push({ sampleKey, why: 'the flow budget allows ' + String(budget.maxSamples) + ' samples and the model needs more' });
      continue;
    }
    if (Date.now() >= deadline) {
      skipped.push({ sampleKey, why: 'the flow\'s ' + String(budget.flowBudgetMs) + 'ms budget was used up before this sample could be taken' });
      continue;
    }
    samples.set(sampleKey, await observe(sampleKey));
  }
  return { samples, skipped };
}

/**
 * Judge one generated array against the samples.
 * @param rows - the generated rows.
 * @param samples - the observations by sample key.
 * @param skipped - the sample keys the budget left unsampled.
 * @returns the judged rows.
 */
function judgeRows(rows, samples, skipped) {
  const judged = [];
  for (const row of rows) {
    if (skipped.some(entry => entry.sampleKey === row.sampleKey)) {
      judged.push({ ...row, status: 'untested', why: skipped.find(entry => entry.sampleKey === row.sampleKey).why });
      continue;
    }
    const sample = samples.get(row.sampleKey);
    if (sample === undefined) {
      judged.push({ ...row, status: 'untested', why: 'the sample ' + row.sampleKey + ' was not taken' });
      continue;
    }
    const boot = bootOf(sample);
    const problems = judgeCell(decisionOf(row.machine, row.action), sample);
    judged.push({
      ...row,
      status: problems.length === 0 ? 'pass' : 'fail',
      ...(problems.length === 0 ? {} : { problems }),
      observed: {
        phase: boot.phase,
        outcome: boot.outcome,
        manager: boot.manager.kind,
        ...(boot.manager.kind === 'record'
          ? { bundled: boot.manager.bundled.length, user: boot.manager.user.length, disabled: boot.manager.disabled.length }
          : {}),
        view: sample.view.status,
        ...(sample.view.status === 'ok'
          ? {
              classes: sample.view.classes.map(viewClass => viewClass.rows.length),
              controls: sample.view.classes.map(viewClass => viewClass.rows.map(row => row.controls)),
            }
          : { detail: sample.view.detail }),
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
    flow: 'F7',
    model: 'testing/flows/F7.md',
    harness: 'testing/flows/F7.harness.mjs',
    k,
    generated: 'from `terms` and `termCells` in the harness: one row per term, the other terms negated where the model constructs their negation',
    size: generated.ptest.length,
    budget,
    rows: generated.ptest,
  };
  const ntestBody = {
    flow: 'F7',
    model: 'testing/flows/F7.md',
    harness: 'testing/flows/F7.harness.mjs',
    k,
    generated: 'strength-2 covering array over machine × action, restricted to the cells the model declares, under the negation constraint (the fully positive cells are left to PTEST)',
    size: generated.ntest.length,
    excludedByConstraint: generated.ntestExcluded,
    impossibleCells,
    budget,
    rows: generated.ntest,
  };
  const ptestPath = writeArray('F7.ptest.json', ptestBody);
  const ntestPath = writeArray('F7.ntest.json', ntestBody);

  const summary = {
    flow: 'F7',
    k,
    budget,
    surfaces,
    terms: terms.map(term => ({ id: term.id, surface: term.surface, clause: term.clause })),
    arrays: {
      ptest: { size: generated.ptest.length, path: ptestPath },
      ntest: { size: generated.ntest.length, path: ntestPath, excludedByConstraint: generated.ntestExcluded.length },
    },
    impossibleCells,
    untestedCells,
    expectationSources,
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
  const cellSamples = decisions.map(decision => sampleKeyOf(decision.machine, decision.action));
  const sampleKeys = [...new Set([...rows.map(row => row.sampleKey), ...cellSamples])];
  const { samples, skipped } = await takeMachines(sampleKeys, deadline);
  for (const [sampleKey, sample] of samples) {
    summary.samples.push({
      sampleKey,
      sample: sample.sample,
      boots: sample.boots.map(boot => ({
        phase: boot.phase,
        after: boot.after,
        outcome: boot.outcome,
        exitCode: boot.exitCode,
        manager: boot.manager.kind,
        failure: boot.failure,
        ...(boot.manager.kind === 'record'
          ? { bundled: boot.manager.bundled.length, user: boot.manager.user.length, disabled: boot.manager.disabled.length }
          : {}),
        announcement: {
          owed: boot.dialog.owed,
          named: boot.dialog.named,
          stillDisabled: boot.dialog.stillDisabled.map(entry => entry.name),
          popupObservable: boot.dialog.popup.observable,
        },
      })),
      view: sample.view.status === 'ok'
        ? {
            status: 'ok',
            classes: sample.view.classes.map(viewClass => ({
              id: viewClass.id,
              rows: viewClass.rows.map(row => ({
                name: row.name,
                class: row.class,
                state: row.state,
                controls: row.controls,
                ...(row.reason === undefined ? {} : { reason: row.reason }),
              })),
            })),
            dialog: sample.view.dialog === null ? null : sample.view.dialog.entries.map(entry => ({ name: entry.name, controls: entry.controls, reason: entry.reason })),
          }
        : { status: sample.view.status, detail: sample.view.detail },
    });
  }
  summary.unsampledSamples = skipped;

  summary.judged.ptest = judgeRows(generated.ptest, samples, skipped);
  summary.judged.ntest = judgeRows(generated.ntest, samples, skipped);
  // The decision table itself: every declared cell, so the report can say which
  // (machine × action) cells this run actually walked.
  summary.cells = decisions.map(decision => {
    const sampleKey = sampleKeyOf(decision.machine, decision.action);
    const sample = samples.get(sampleKey);
    if (sample === undefined) {
      const unsampled = skipped.find(entry => entry.sampleKey === sampleKey);
      return {
        decision: decision.id,
        machine: decision.machine,
        action: decision.action,
        sampleKey,
        status: 'untested',
        why: unsampled === undefined ? 'the sample was not taken' : unsampled.why,
      };
    }
    const problems = judgeCell(decision, sample);
    return {
      decision: decision.id,
      machine: decision.machine,
      action: decision.action,
      sampleKey,
      expect: decision.expect,
      status: problems.length === 0 ? 'pass' : 'fail',
      ...(problems.length === 0 ? {} : { problems }),
      observed: {
        phase: bootOf(sample).phase,
        outcome: bootOf(sample).outcome,
        manager: bootOf(sample).manager.kind,
        view: sample.view.status,
        ...(sample.view.status === 'ok'
          ? { classes: sample.view.classes.map(viewClass => viewClass.rows.length), dialog: sample.view.dialog === null ? 0 : sample.view.dialog.entries.length }
          : { detail: sample.view.detail }),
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
    process.stderr.write('usage: node testing/flows/F7.harness.mjs [--generate-only]\n');
    process.exit(0);
  }
  heading('F7 — 使用者管理已安裝的插件');
  try {
    const summary = await run({ generateOnly: args.has('--generate-only') });
    heading('k = ' + String(summary.k) + '；PTEST ' + String(summary.arrays.ptest.size) + ' 列；NTEST ' + String(summary.arrays.ntest.size) + ' 列');
    for (const [array, rows] of Object.entries(summary.judged)) {
      for (const row of rows) {
        process.stderr.write(
          '  [' + array + ' ' + row.decision + ' ' + row.machine + ' × ' + row.action + '] ' + row.status +
            (row.status === 'fail' ? ' — ' + row.problems.join(' | ') : '') + '\n',
        );
      }
    }
    if (summary.cells !== undefined) {
      heading('決策格：' + String(summary.cellsReached) + ' / ' + String(summary.cells.length) + ' 格走過');
      for (const cell of summary.cells) {
        process.stderr.write(
          '  [' + cell.decision + ' ' + cell.machine + ' × ' + cell.action + ' → ' + cell.sampleKey + '] ' + cell.status +
            (cell.status === 'fail' ? ' — ' + cell.problems.join(' | ') : '') + '\n',
        );
      }
    }
    for (const row of summary.failingRows) {
      process.stderr.write('\nfailing row:\n' + JSON.stringify(row, undefined, 2) + '\n');
    }
    for (const row of summary.untestedRows ?? []) {
      process.stderr.write('\nuntested row: ' + row.decision + ' ' + row.machine + ' × ' + row.action + ' — ' + row.why + '\n');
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
