#!/usr/bin/env node
/**
 * F6 — 使用者建置並啟動桌面應用: the flow's decision model and the harness that
 * takes the machines it needs.
 *
 * The model is below as data (`terms`, `stateClasses`, `resultClasses`,
 * `decisions`, `unreachableCells`, `machines`, `judgementAnswers`,
 * `closedCells`, `untestedBranches`, `structuralClaims`) and is transcribed
 * from PRD §3 and §4 F6, with each row carrying the clause it quotes (see
 * `testing/flows/F6.md`, which holds the same tables and the verbatim seam
 * quotes). The harness does two things and no third:
 *
 *   1. it generates the two arrays from the model — `F6.ptest.json`, one row
 *      per term, and `F6.ntest.json`, a strength-`k` covering array over the
 *      reachable cells under the negation constraint — into
 *      `testing/generated/` (generated: never committed);
 *   2. it takes one machine per class through `testing/bench` — the only
 *      sampling instrument this flow may use (`REQ-A-C-3`) — and judges every
 *      generated row, every cell and every judgement answer against the boots
 *      it names.
 *
 * The bench now carries a checkout (`T07`'s increment, A19): the sample's
 * `checkout` places a build entry at the path the verb looks for, how that entry
 * ends, the two launch artifacts, and a pre-existing build record. The verb is
 * the product's own `runDesktopVerb`; the build entry and the desktop
 * application it launches are **stand-ins the bench writes**. So every branch of
 * the verb the machine can place is reachable and judged — the no-checkout
 * refusal, the four "not built" answers, the build's three endings plus a zero
 * exit that leaves no application, the completion record, and the launch — while
 * the branches no machine places are named in `untestedBranches`: the real
 * Electron build (this flow never runs `scripts/build-vendored-dsh.mjs` itself),
 * the real `start:desktop`, a rendered window, and the verb's own could-not-start
 * branches (a build entry that cannot be spawned, a launch command that cannot
 * start, an application that ends non-zero, a record that cannot be written).
 *
 * A machine is therefore `{ state, result }` for the decision grid **plus** the
 * reason for a `not-built` state: the bench places four of them, and
 * `judgementAnswers` names each of `judgeBuildState`'s four not-built answers
 * with the machine that isolates it. The four answer machines all land in cell
 * D2 and each is judged on its own boot, so the judgement is decided four ways
 * rather than asserted once.
 *
 * Each checkout machine also carries the app's own install phase
 * (`advance: { install: true }`) between two boots: boot A is the first run,
 * boot B is what a second run finds. That is the PRD's boundary behaviour
 * (已建置過再次執行 / 下次執行重新建置) sampled rather than argued from the
 * record's write site. A machine with no checkout has no such second run.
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
 * (`建置成功` / `建置失敗` / `建置中斷` / `建置產不出應用` / no build run). The
 * three-way conjunction that decides `已建置` (a record that can be read, naming
 * this checkout, whose artifacts are on disk) is not a third coverage dimension:
 * it is one class value refined, and all four of its failure answers are walked.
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
 * - `maxSamples` bounds how many machines this flow takes: the model needs one
 *   per machine class, ten in all (six cells; the `not-built` state is carried
 *   by four machines, one per judgement answer, so cell D2 is decided four ways,
 *   and by the second build-failure machine, so D3 is decided twice). It is a
 *   ceiling above the model's size, not an equality with it: a model that grows
 *   must be seen as a budget to raise, never as cells that quietly go untested.
 * - `modelMachines` is the number the model itself needs, so a run that takes
 *   fewer is visible as a shortfall rather than as a smaller budget.
 * - `perSampleMs` is the bench's own per-sample budget, restated so a run of
 *   this flow cannot quietly exceed it.
 * - `flowBudgetMs` bounds the whole run of this flow. The ten machines take a
 *   few seconds each (two boots, a stand-in build and a stand-in launch); the cap
 *   is the guard, and a machine it leaves untaken is reported as skipped, never
 *   counted as a pass.
 */
export const budget = Object.freeze({
  maxSamples: 12,
  modelMachines: 10,
  perSampleMs: limits.sampleBudgetMs,
  flowBudgetMs: 10 * 60 * 1000,
});

// A ceiling equal to the model's size would turn a growing model into silently
// untested cells with a green exit; keep headroom above it.
if (budget.maxSamples <= budget.modelMachines) {
  throw new Error('the flow budget must leave room above the model: maxSamples ' + String(budget.maxSamples) + ' is not above modelMachines ' + String(budget.modelMachines));
}

/** Where the model's surfaces stop (A13). */
export const surfaces = Object.freeze({
  data: 'the boot result and the verb\'s own lines: whether the launcher exited before ready, with what code, what the verb printed to stdout (build / record / launch) and stderr (its refusals), and what the checkout left behind (`desktopBuild`: the completion record as it is on disk, and each launch artifact\'s presence)',
  structural: 'the generated profile the Electron application boots (`profiles/desktop/package.json`) against the bundled manifest, read through the bench\'s own manifest reader',
  presentation: 'the desktop window itself: whether one opened, and what it drew; the bench renders no window, and the launched application is a stand-in that prints one line (A13 row 1)',
});

/**
 * The model's terms: one atomic claim each, with the clause it comes from and
 * the machine and boot it is asserted on.
 *
 * A term is what a PTEST row asserts. Its `assertedOn` names the boot that
 * turns it on: several terms share one boot (one sample, several readings), and
 * the same boot cannot be used to refute the terms it settles — the generated
 * row says which of the other terms the model says do not hold there.
 */
export const terms = Object.freeze([
  {
    id: 'no-checkout-refused',
    claim: '在沒有 checkout 的機器上，`desktop` 動詞拒絕：啟動失敗，動詞自己的句子說沒有任何可建置的 checkout。',
    surface: 'data',
    assertedOn: { machine: 'no-checkout/not-run', boot: 'A' },
    clause: 'PRD §3「使用者執行 `uniterra desktop`」列；§4 F6 拒絕路徑「建置失敗時不啟動，使用者看到失敗原因」的第一個前提（沒有原始碼可建）；`src/desktop.js:145–149`',
  },
  {
    id: 'refusal-says-why',
    claim: '拒絕的句子說出原因：它點名要找的建置入口（`scripts/build-vendored-dsh.mjs`）與它搜尋的起點（bundle 與 installation 的 anchor），不是一句泛用的失敗。',
    surface: 'data',
    assertedOn: { machine: 'no-checkout/not-run', boot: 'A' },
    clause: 'REQ-F-F6-2「並顯示失敗原因」；§8「建置失敗與原因」；`src/desktop.js:147`',
  },
  {
    id: 'refusal-claims-no-window',
    claim: '動詞自己說「No desktop window was opened.」——產品的句子把「沒有視窗」講出來，而不是默默結束。',
    surface: 'data',
    assertedOn: { machine: 'no-checkout/not-run', boot: 'A' },
    clause: '§4 F6 必須永不發生「建置失敗後留下一個可被誤認為成功啟動的視窗」；`src/desktop.js:147`、`165`、`170`',
  },
  {
    id: 'nothing-built',
    claim: '這次啟動沒有執行建置：stdout 沒有 `building it from this checkout first` 與 `running <entry>` 這兩行，所以建置入口一個都沒有被呼叫。',
    surface: 'data',
    assertedOn: { machine: 'no-checkout/not-run', boot: 'A' },
    clause: '§4 F6 正常路徑「若尚未建置則先…建置」的反面：沒有原始碼就沒有建置；`src/desktop.js:155–158`',
  },
  {
    id: 'nothing-launched',
    claim: '這次啟動沒有執行啟動：stdout 沒有 `launching the desktop application` 這一行，所以啟動命令一個都沒有被呼叫。',
    surface: 'data',
    assertedOn: { machine: 'no-checkout/not-run', boot: 'A' },
    clause: '§4 F6 必須永不發生；`src/desktop.js:180–182`',
  },
  {
    id: 'check-ran-before-the-verb',
    claim: '拒絕發生在校驗之後：這一 boot 留下了校驗者寫的紀錄（`uniterra.startupCheck`），成員數等於清單為該 profile 宣告的數，且失敗句是 CLI 自己的 `uniterra: …`，所以這個失敗不是 F4 的啟動失敗。',
    surface: 'data',
    assertedOn: { machine: 'no-checkout/not-run', boot: 'A' },
    clause: 'REQ-A-J-2（校驗在載入順序最前）；§4 F6 邊界「建置成功但校驗不通過（走 F4）」的反面：這裡是校驗通過而動詞拒絕；`manifests/bundled.json` 的成員順序',
  },
  {
    id: 'built-launches-without-a-build',
    claim: '紀錄在、產物在的機器上，動詞說「紀錄的建置在場」並直接啟動：stdout 有 `is present; launching it without a build` 與啟動行，沒有建置行，退出碼是應用程式的 0。',
    surface: 'data',
    assertedOn: { machine: 'built/not-run', boot: 'A' },
    clause: 'REQ-F-F6-1 的邊界行為「已建置過再次執行（不重建，直接啟動）」；`src/desktop.js:153–154`、`180–189`',
  },
  {
    id: 'build-runs-before-the-launch',
    claim: '未建置的機器上，動詞先建置再啟動：stdout 的 `building it from this checkout first` 與 `running <entry>` 都在 `launching the desktop application` 之前，且 `running` 點名的是這台機器 checkout 的建置入口。',
    surface: 'data',
    assertedOn: { machine: 'not-built/build-succeeded', boot: 'A' },
    clause: 'REQ-F-F6-1「若尚未建置則先在本機建置，建置成功後才啟動桌面應用」；`src/desktop.js:155–158`、`180–182`',
  },
  {
    id: 'build-records-the-completion',
    claim: '建置成功後，動詞在 `<home>/uniterra/desktop-build.json` 留下一筆完成紀錄（schema 1、`repository` 等於這台機器的 checkout），兩個啟動產物都在磁碟上——這是「完成」與「寫了一半」的分界。',
    surface: 'data',
    assertedOn: { machine: 'not-built/build-succeeded', boot: 'A' },
    clause: 'REQ-F-F6-1 的「建置成功」＝入口回 0 且產物在（`src/desktop.js:168–177`）；紀錄的寫入與格式 `src/build-state.js:129–139`、`86–117`',
  },
  {
    id: 'recorded-build-is-trusted-on-the-next-run',
    claim: 'boot A 建置並寫下紀錄之後，同一台機器的 boot B 說紀錄的建置在場、不再建置就啟動——紀錄是給下一次執行讀的，而它真的被讀了。',
    surface: 'data',
    assertedOn: { machine: 'not-built/build-succeeded', boot: 'B' },
    clause: '§4 F6 邊界行為「已建置過再次執行（不重建，直接啟動）」；`src/desktop.js:151–154`；`src/build-state.js:148–159`',
  },
  {
    id: 'build-failure-refuses',
    claim: '建置以非零退出結束時，動詞不啟動：失敗句點名建置入口與它的結束方式（`the desktop build failed (exit 1)`），並說沒有開視窗。',
    surface: 'data',
    assertedOn: { machine: 'not-built/build-failed', boot: 'A' },
    clause: 'REQ-F-F6-2「建置失敗時不啟動，並顯示失敗原因」；§4 F6 拒絕路徑與必須永不發生；`src/desktop.js:164–167`',
  },
  {
    id: 'failure-is-not-recorded',
    claim: '失敗的建置不留下完成紀錄：boot A 之後 `<home>/uniterra/desktop-build.json` 仍不存在，所以下一次執行沒有東西可以誤認為已建置。',
    surface: 'data',
    assertedOn: { machine: 'not-built/build-failed', boot: 'A' },
    clause: '§4 F6 必須永不發生「建置失敗後留下一個可被誤認為成功啟動的視窗」；紀錄只在零退出且產物齊備後寫（`src/desktop.js:168–177`）、`src/build-state.js:5–10`',
  },
  {
    id: 'interruption-refuses',
    claim: '建置被訊號結束時，動詞同樣不啟動：失敗句說 `the desktop build failed (signal SIGKILL)`，並說沒有開視窗。',
    surface: 'data',
    assertedOn: { machine: 'not-built/build-interrupted', boot: 'A' },
    clause: '§4 F6 邊界行為「建置中斷」＋ task Flow 的不變式；`src/desktop.js:54–57`、`164–167`',
  },
  {
    id: 'interrupted-build-leaves-no-record',
    claim: '中斷的建置留下兩個啟動產物，卻沒有完成紀錄：產物單獨不算「已建置」，所以下一次執行會重新建置。',
    surface: 'data',
    assertedOn: { machine: 'not-built/build-interrupted', boot: 'A' },
    clause: '`src/build-state.js:5–10`（產物不能回答「已建置」，完成紀錄才分得出半成品）；`src/desktop.js:168–177`',
  },
  {
    id: 'next-run-builds-again',
    claim: '中斷之後的 boot B 重新建置：stdout 再次有 `building it from this checkout first` 與 `running <entry>`，沒有啟動行，紀錄仍然不在。',
    surface: 'data',
    assertedOn: { machine: 'not-built/build-interrupted', boot: 'B' },
    clause: '§4 F6 邊界行為「建置中斷（下次執行重新建置）」；`src/desktop.js:155–167`',
  },
  {
    id: 'zero-exit-without-artifact-refuses',
    claim: '建置入口回 0 但沒有留下應用時，動詞不把它當成建置成功：它拒絕、點名缺少的產物（`the desktop build exited 0 but did not produce the desktop it should have`），不啟動、不寫紀錄。',
    surface: 'data',
    assertedOn: { machine: 'not-built/build-left-no-artifact', boot: 'A' },
    clause: 'REQ-F-F6-1 的「建置成功」不是退出碼而是產物（`src/desktop.js:168–172`）；REQ-F-F6-2 的拒絕家族',
  },
  {
    id: 'not-built-record-absent',
    claim: '沒有紀錄時動詞的判定句是「no completed desktop build is recorded at <recordPath>」，並在同一句說 `; building it from this checkout first`。',
    surface: 'data',
    assertedOn: { machine: 'not-built/build-succeeded', boot: 'A' },
    clause: '「已建置」的第一個 not-built 答案：`src/build-state.js:150`；`src/desktop.js:156`',
  },
  {
    id: 'not-built-record-unreadable',
    claim: '紀錄存在但讀不出來（撕裂的寫入）時，動詞說它 unusable，仍然重建：`the desktop build record is unusable (…)` 之後是 `; building it from this checkout first`。',
    surface: 'data',
    assertedOn: { machine: 'not-built/unreadable-record/build-succeeded', boot: 'A' },
    clause: '「已建置」的第二個 not-built 答案：`src/build-state.js:151`、`86–117`',
  },
  {
    id: 'not-built-record-foreign',
    claim: '紀錄屬於別的 checkout 時，動詞說它 `belongs to …, not to this checkout (…)`，仍然重建。',
    surface: 'data',
    assertedOn: { machine: 'not-built/foreign-record/build-succeeded', boot: 'A' },
    clause: '「已建置」的第三個 not-built 答案：`src/build-state.js:152–153`',
  },
  {
    id: 'not-built-artifacts-gone',
    claim: '紀錄屬於這個 checkout 但產物不在時，動詞說它 `is no longer on disk; missing …`，仍然重建。',
    surface: 'data',
    assertedOn: { machine: 'not-built/artifacts-gone/build-succeeded', boot: 'A' },
    clause: '「已建置」的第四個 not-built 答案：`src/build-state.js:155–158`',
  },
  {
    id: 'failed-build-leaves-nothing-trusted',
    claim: '當這次建置以非零退出結束、而機器上本來就有一筆指這個 checkout 的完成紀錄時，下一次執行仍然重新建置、不啟動：boot B 的 stdout 有 `building it from this checkout first` 與 `running <entry>`，沒有 `launching the desktop application`，完成紀錄不在。',
    surface: 'data',
    assertedOn: { machine: 'not-built/artifacts-gone/build-failed', boot: 'B' },
    clause: '§4 F6 必須永不發生「建置失敗後留下一個可被誤認為成功啟動的視窗」；REQ-F-F6-2「建置失敗時不啟動」；`src/desktop.js:164–171`（失敗分支先作廢既有紀錄）、`src/build-state.js:148–159`',
  },
]);

/** The build-state classes: what the verb's two questions can answer before it builds. */
export const stateClasses = Object.freeze(['built', 'not-built', 'no-checkout']);

/**
 * The build-result classes: how the run's build step ends, as the verb judges it.
 *
 * `not-run` is a real class, not a missing value: a built machine runs no build,
 * and a machine with no checkout cannot run one. `build-left-no-artifact` is the
 * verb's own class, separate from `build-succeeded`: the entry exited zero and
 * still did not produce the application, which the verb refuses
 * (`src/desktop.js:168–172`). Merging it into "succeeded" would make a zero exit
 * look like a finished build, which is exactly what the verb does not do.
 */
export const resultClasses = Object.freeze([
  'not-run',
  'build-succeeded',
  'build-failed',
  'build-interrupted',
  'build-left-no-artifact',
]);

/** The pre-existing checkout descriptions the bench places, spelled as the sample contract reads them. */
const checkouts = Object.freeze({
  'already-built': Object.freeze({
    artifacts: 'present',
    build: { outcome: 'ok', produces: 'artifacts' },
    record: { of: 'this-checkout' },
  }),
  'no-record': Object.freeze({
    artifacts: 'absent',
    build: { outcome: 'ok', produces: 'artifacts' },
  }),
  'unreadable-record': Object.freeze({
    artifacts: 'present',
    build: { outcome: 'ok', produces: 'artifacts' },
    record: { of: 'unreadable' },
  }),
  'foreign-record': Object.freeze({
    artifacts: 'present',
    build: { outcome: 'ok', produces: 'artifacts' },
    record: { of: 'foreign' },
  }),
  'artifacts-gone': Object.freeze({
    artifacts: 'absent',
    build: { outcome: 'ok', produces: 'artifacts' },
    record: { of: 'this-checkout' },
  }),
  'build-fails': Object.freeze({
    artifacts: 'absent',
    build: { outcome: 'exit', status: 1, produces: 'none' },
  }),
  'artifacts-gone-build-fails': Object.freeze({
    artifacts: 'absent',
    build: { outcome: 'exit', status: 1, produces: 'artifacts' },
    record: { of: 'this-checkout' },
  }),
  'build-interrupted': Object.freeze({
    artifacts: 'absent',
    build: { outcome: 'signal', signal: 'SIGKILL', produces: 'artifacts' },
  }),
  'build-left-no-artifact': Object.freeze({
    artifacts: 'absent',
    build: { outcome: 'ok', produces: 'none' },
  }),
});

/**
 * The machines this flow samples: one per machine class, with the boot each term
 * is read on.
 *
 * `checkout` names an entry in `checkouts` (absent when the machine carries
 * none); `terms` says which of the model's terms the model holds on each boot,
 * which is what the generated rows negate. Every checkout machine carries the
 * app's own install phase between its two boots, so boot B is a second run on
 * the same machine: the boundary behaviour is sampled, not argued from a write
 * site.
 */
export const machines = Object.freeze([
  {
    id: 'built/not-run',
    decision: 'D1',
    checkout: 'already-built',
    answer: null,
    boots: 2,
    terms: { A: ['built-launches-without-a-build'], B: ['built-launches-without-a-build'] },
    sample: {
      id: 'f6-already-built',
      note:
        'F6: the already-built cell (已建置 → 直接啟動). The bench sample `desktop-verb-already-built` plus the app\'s own install phase: the machine carries a completed-build record naming this checkout and both launch artifacts, so boot A must launch without running the build entry, and boot B (after the install phase) must find the same record. The build entry is a stand-in the bench places; it is never executed here, which boot A\'s stdout says.',
      args: ['desktop'],
      checkout: checkouts['already-built'],
      advance: { install: true },
    },
  },
  {
    id: 'not-built/build-succeeded',
    decision: 'D2',
    checkout: 'no-record',
    answer: 'record-absent',
    boots: 2,
    terms: {
      A: ['build-runs-before-the-launch', 'build-records-the-completion', 'not-built-record-absent'],
      B: ['recorded-build-is-trusted-on-the-next-run'],
    },
    sample: {
      id: 'f6-builds-and-launches',
      note:
        'F6: the machine REQ-F-F6-1\'s normal path needs (未建置 × 建置成功). The bench sample `desktop-verb-builds-and-launches` plus the app\'s own install phase: checkout with no record and no artifacts, whose build entry exits 0 and leaves the two artifacts. Boot A must build, record the build and launch; boot B must trust the record and launch without building. The build entry and the launched application are stand-ins the bench writes; the verb\'s branches are the product\'s.',
      args: ['desktop'],
      checkout: checkouts['no-record'],
      advance: { install: true },
    },
  },
  {
    id: 'not-built/unreadable-record/build-succeeded',
    decision: 'D2',
    checkout: 'unreadable-record',
    answer: 'record-unreadable',
    boots: 2,
    terms: { A: ['not-built-record-unreadable'], B: ['recorded-build-is-trusted-on-the-next-run'] },
    sample: {
      id: 'f6-unreadable-record',
      note:
        'F6: the second not-built answer (`desktop-verb-unreadable-record`). A build record exists but cannot be read (a torn write), with the two artifacts on disk: boot A must not trust it, must say it is unusable, and must build. Boot B then trusts the record boot A wrote.',
      args: ['desktop'],
      checkout: checkouts['unreadable-record'],
      advance: { install: true },
    },
  },
  {
    id: 'not-built/foreign-record/build-succeeded',
    decision: 'D2',
    checkout: 'foreign-record',
    answer: 'record-foreign',
    boots: 2,
    terms: { A: ['not-built-record-foreign'], B: ['recorded-build-is-trusted-on-the-next-run'] },
    sample: {
      id: 'f6-foreign-record',
      note:
        'F6: the third not-built answer (`desktop-verb-foreign-record`). The record names another checkout, with the artifacts on disk: boot A must judge the build missing, name the other checkout, and build; boot B trusts the record this checkout\'s build wrote.',
      args: ['desktop'],
      checkout: checkouts['foreign-record'],
      advance: { install: true },
    },
  },
  {
    id: 'not-built/artifacts-gone/build-succeeded',
    decision: 'D2',
    checkout: 'artifacts-gone',
    answer: 'artifacts-gone',
    boots: 2,
    terms: { A: ['not-built-artifacts-gone'], B: ['recorded-build-is-trusted-on-the-next-run'] },
    sample: {
      id: 'f6-recorded-build-gone',
      note:
        'F6: the fourth not-built answer (`desktop-verb-recorded-build-gone`). The record names this checkout while the two artifacts are gone: the record alone is not a build, so boot A must name the missing files and build; boot B trusts the record the build wrote.',
      args: ['desktop'],
      checkout: checkouts['artifacts-gone'],
      advance: { install: true },
    },
  },
  {
    id: 'not-built/build-failed',
    decision: 'D3',
    checkout: 'build-fails',
    answer: null,
    boots: 2,
    terms: { A: ['build-failure-refuses', 'failure-is-not-recorded'], B: ['next-run-builds-again'] },
    sample: {
      id: 'f6-build-fails',
      note:
        'F6: the failed build (建置失敗 → 無視窗且非零退出). The bench sample `desktop-verb-build-fails` plus the app\'s own install phase: the build entry exits 1 and leaves no artifact. Boot A must refuse and write no record; boot B must build again. The entry is a stand-in whose ending the sample names (exit 1); the refusing branch is the product\'s.',
      args: ['desktop'],
      checkout: checkouts['build-fails'],
      advance: { install: true },
    },
  },
  {
    id: 'not-built/artifacts-gone/build-failed',
    decision: 'D3',
    checkout: 'artifacts-gone-build-fails',
    answer: null,
    boots: 2,
    terms: { A: ['build-failure-refuses', 'failure-is-not-recorded'], B: ['failed-build-leaves-nothing-trusted'] },
    sample: {
      id: 'f6-failed-build-over-a-record',
      note:
        'F6: a failed build on a machine that already carries a completed-build record of this checkout (R-F1). The record names this checkout while the artifacts are gone, so boot A judges the build missing and runs the stand-in entry, which writes the two artifacts and then exits 1. A build that did not finish must leave nothing trusted: boot A must delete the pre-existing record before it refuses, and boot B must build again and launch nothing, instead of reading "record + artifacts" as a finished build and opening the failed one. The twice-rebuilt machine is the torn-build case the one-line record invalidation closes.',
      args: ['desktop'],
      checkout: checkouts['artifacts-gone-build-fails'],
      advance: { install: true },
    },
  },
  {
    id: 'not-built/build-interrupted',
    decision: 'D4',
    checkout: 'build-interrupted',
    answer: null,
    boots: 2,
    terms: {
      A: ['interruption-refuses', 'interrupted-build-leaves-no-record'],
      B: ['next-run-builds-again'],
    },
    sample: {
      id: 'f6-build-interrupted',
      note:
        'F6: the interrupted build (建置中斷). The bench sample `desktop-verb-build-interrupted` plus the app\'s own install phase: the stand-in entry kills itself with SIGKILL after writing the two artifacts, which is the shape an interrupted run leaves (artifacts without a completion record). Boot A must refuse with the signal named and write no record; boot B must build again although the artifacts are there.',
      args: ['desktop'],
      checkout: checkouts['build-interrupted'],
      advance: { install: true },
    },
  },
  {
    id: 'not-built/build-left-no-artifact',
    decision: 'D6',
    checkout: 'build-left-no-artifact',
    answer: null,
    boots: 2,
    terms: { A: ['zero-exit-without-artifact-refuses'], B: ['next-run-builds-again'] },
    sample: {
      id: 'f6-build-leaves-no-artifact',
      note:
        'F6: a build that exits 0 and produces nothing (`desktop-verb-build-leaves-no-artifact`). The verb must not treat a zero exit as a finished build: boot A refuses and names the missing artifacts, writes no record; boot B builds again.',
      args: ['desktop'],
      checkout: checkouts['build-left-no-artifact'],
      advance: { install: true },
    },
  },
  {
    id: 'no-checkout/not-run',
    decision: 'D5',
    checkout: null,
    answer: null,
    boots: 1,
    terms: {
      A: [
        'no-checkout-refused',
        'refusal-says-why',
        'refusal-claims-no-window',
        'nothing-built',
        'nothing-launched',
        'check-ran-before-the-verb',
      ],
      B: [],
    },
    sample: {
      id: 'f6-no-checkout',
      note:
        'F6: the desktop verb on a machine that carries no checkout (`desktop-verb-without-checkout`). No sample field places one, so the verb refuses at locateRepository before it reads any build state. This is the flow\'s first gate, kept as a cell of its own.',
      args: ['desktop'],
    },
  },
]);

/**
 * `judgeBuildState`'s four not-built answers, each with the machine that
 * isolates it and the term that asserts its sentence.
 *
 * This is the model read of the task file's 「已建置」: not a file on disk, but
 * the verb's three-way conjunction (a record that can be read ∧ naming this
 * checkout ∧ whose artifacts are on disk). All four failure answers are walked,
 * so the judgement is decided four ways rather than asserted from its source.
 */
export const judgementAnswers = Object.freeze([
  {
    id: 'record-absent',
    machine: 'not-built/build-succeeded',
    term: 'not-built-record-absent',
    marker: 'no completed desktop build is recorded at',
    clause: '`src/build-state.js:150`；`src/desktop.js:156`',
  },
  {
    id: 'record-unreadable',
    machine: 'not-built/unreadable-record/build-succeeded',
    term: 'not-built-record-unreadable',
    marker: 'the desktop build record is unusable (',
    clause: '`src/build-state.js:151`、`86–117`（撕裂或不合法的紀錄一律不可信）',
  },
  {
    id: 'record-foreign',
    machine: 'not-built/foreign-record/build-succeeded',
    term: 'not-built-record-foreign',
    marker: ', not to this checkout (',
    clause: '`src/build-state.js:152–153`（紀錄點名它描述哪個 checkout）',
  },
  {
    id: 'artifacts-gone',
    machine: 'not-built/artifacts-gone/build-succeeded',
    term: 'not-built-artifacts-gone',
    marker: 'is no longer on disk; missing ',
    clause: '`src/build-state.js:155–158`（紀錄在、產物不在，仍不是已建置）',
  },
]);

/**
 * The decisions: one row per reachable (build state × build result) cell, with
 * the expectation the PRD states for it.
 *
 * `expect` is `{ kind: 'launch', withBuild, exitCode, nextRun }` or
 * `{ kind: 'refuse', ending, exitCode, record, nextRun }`. A refusal's message
 * markers are derived by the judge from the machine's build ending (`exit 1`,
 * `signal SIGKILL`, or `exited 0 but did not produce`), so the expectation is
 * the product's sentence and not a copy of the sample.
 *
 * `nextRun` is the boundary behaviour the cell owes on a second run of the same
 * machine: `launch-without-build` (the record is trusted) or `build-again` (a
 * run that did not finish left nothing to trust). `null` means the flow places
 * no second run for that machine (no checkout, nothing to move).
 */
export const decisions = Object.freeze([
  {
    id: 'D1',
    state: 'built',
    result: 'not-run',
    expect: { kind: 'launch', withBuild: false, exitCode: 0, nextRun: 'launch-without-build' },
    clause: 'REQ-F-F6-1 的邊界行為「已建置過再次執行（不重建，直接啟動）」；`src/desktop.js:151–154`',
  },
  {
    id: 'D2',
    state: 'not-built',
    result: 'build-succeeded',
    expect: { kind: 'launch', withBuild: true, exitCode: 0, nextRun: 'launch-without-build' },
    clause: 'REQ-F-F6-1「若尚未建置則先在本機建置，建置成功後才啟動桌面應用」；§4 F6 正常路徑；`src/desktop.js:155–177`',
  },
  {
    id: 'D3',
    state: 'not-built',
    result: 'build-failed',
    expect: { kind: 'refuse', ending: 'exit', exitCode: 1, record: 'absent', nextRun: 'build-again' },
    clause: 'REQ-F-F6-2「建置失敗時不啟動，並顯示失敗原因」；§4 F6 拒絕路徑與必須永不發生；`src/desktop.js:164–167`',
  },
  {
    id: 'D4',
    state: 'not-built',
    result: 'build-interrupted',
    expect: { kind: 'refuse', ending: 'signal', exitCode: 1, record: 'absent', nextRun: 'build-again' },
    clause: '§4 F6 邊界行為「建置中斷（下次執行重新建置）」＋ task Flow 的不變式；`src/desktop.js:54–57`、`164–167`；`src/build-state.js:5–10`',
  },
  {
    id: 'D5',
    state: 'no-checkout',
    result: 'not-run',
    expect: { kind: 'refuse', ending: 'none', exitCode: 1, record: 'none', nextRun: null },
    clause: '§4 F6 的正常路徑與拒絕路徑都要求「有原始碼可建」；`src/desktop.js:145–149`',
  },
  {
    id: 'D6',
    state: 'not-built',
    result: 'build-left-no-artifact',
    expect: { kind: 'refuse', ending: 'no-artifact', exitCode: 1, record: 'absent', nextRun: 'build-again' },
    clause: 'REQ-F-F6-1 的「建置成功」是產物而不是退出碼；`src/desktop.js:168–172`；REQ-F-F6-2 的拒絕家族',
  },
]);

/**
 * The (state × result) combinations the code makes empty, so the model states
 * them as empty rather than as untested: no machine can be in one, and a row for
 * one would be a machine the product cannot make.
 *
 * This is also where the task file's flow is re-projected: it pairs 已建置 with
 * 建置成功／失敗／中斷, but a machine the verb judges built never runs a build
 * (`src/desktop.js:153–154`), so 已建置 ∧ 建置成功 is D1 — the recorded build
 * stands — and 已建置 ∧ {建置失敗, 建置中斷, 建置產不出應用} do not exist.
 */
export const unreachableCells = Object.freeze([
  {
    state: 'built',
    result: 'build-succeeded',
    why: 'a built machine runs no build: the recorded build stands and the verb launches it without building (`src/desktop.js:153–154`). This is the task file\'s 已建置 ∧ 建置成功, read as D1.',
  },
  {
    state: 'built',
    result: 'build-failed',
    why: 'the same reason: no build runs, so none can fail this run.',
  },
  {
    state: 'built',
    result: 'build-interrupted',
    why: 'the same reason: no build runs, so no signal can end one.',
  },
  {
    state: 'built',
    result: 'build-left-no-artifact',
    why: 'the same reason: no build runs, so no entry can exit zero and produce nothing.',
  },
  {
    state: 'not-built',
    result: 'not-run',
    why: 'a not-built state always enters the build (`src/desktop.js:155–177`); there is no "not built and no attempt" state in the verb.',
  },
  {
    state: 'no-checkout',
    result: 'build-succeeded',
    why: 'the refusal precedes any build (`src/desktop.js:145–149`), so a machine with no checkout cannot have a build result.',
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
  {
    state: 'no-checkout',
    result: 'build-left-no-artifact',
    why: 'the same reason: no entry runs, so none can leave the application missing.',
  },
]);

/**
 * The cells an earlier version of this flow could not decide, and what decides
 * them now.
 *
 * `V06` first walked 1 / 5 cells: a benched machine carried no checkout, so the
 * verb refused at its first gate and the four build-branch cells were untested
 * (A19). `T07`'s increment made the checkout a machine fact, and each of those
 * cells is now sampled; they are kept here so a reader can see that the earlier
 * shortfall was closed rather than re-worded.
 */
export const closedCells = Object.freeze([
  {
    id: 'U1',
    cell: 'D1 已建置 × 不建置 → 直接啟動',
    now: 'walked on `f6-already-built` (boot A and boot B): the verb says the recorded build is present, never runs the build entry, reaches the launch and ends with the application\'s code 0.',
  },
  {
    id: 'U2',
    cell: 'D2 未建置 × 建置成功 → 建置後啟動',
    now: 'walked on `f6-builds-and-launches` (boot A): the build entry runs, the verb records the completion, then launches; boot B launches from the record without building. The same cell is decided through the other three not-built answers (U5).',
  },
  {
    id: 'U3',
    cell: 'D3 未建置 × 建置失敗 → 無視窗且非零退出',
    now: 'walked on `f6-build-fails` (boot A): the build entry exits 1, the verb refuses with its own sentence, writes no record, launches nothing; boot B builds again. It is walked a second time on `f6-failed-build-over-a-record`, where the machine already carried a completion record of this checkout (R-F1): the refusal deletes that record, so boot B builds again instead of launching the artifacts the failed build wrote.',
  },
  {
    id: 'U4',
    cell: 'D4 未建置 × 建置中斷 → 無視窗且非零退出，下次重新建置',
    now: 'walked on `f6-build-interrupted` (boot A and boot B): the entry is killed by SIGKILL after writing the two artifacts, the verb refuses with the signal named and writes no record; boot B builds again although the artifacts are there.',
  },
  {
    id: 'U5',
    cell: '「已建置」的判定本身：紀錄在，但屬於別的 checkout／壞掉／產物已不在 → 重新建置',
    now: 'walked on `f6-unreadable-record`, `f6-foreign-record`, `f6-recorded-build-gone` (and the absent-record case on `f6-builds-and-launches`): each of the four not-built answers is named by the verb\'s own sentence and each is followed by a build that is then recorded.',
  },
]);

/**
 * The branches inside a walked cell that no machine in this flow can take, each
 * with the reason and the seam that owns it.
 *
 * These are not cells: every reachable cell is walked. They are the parts of
 * the verb, and of the flow's two requirements, that the instrument stops short
 * of — and the sample's stand-ins are why the list is honest rather than empty.
 */
export const untestedBranches = Object.freeze([
  {
    id: 'U6',
    branch: '真正的 Electron 建置：`scripts/build-vendored-dsh.mjs` 自己跑完（安裝 vendor tree、編譯桌面應用）',
    surface: 'data',
    why: 'the bench places a stand-in build entry at the verb\'s path (`testing/bench/lib/checkout.mjs`); the real entry is minutes of install and build over the vendored tree and is outside offline sampling (A13 row 6). What the samples prove is the verb\'s branch, its completion record and its refusal; they do not prove that the real pipeline produces a launchable application.',
  },
  {
    id: 'U7',
    branch: '真正的 `pnpm run start:desktop`，以及它開出來的視窗',
    surface: 'presentation',
    why: 'the launched application is a stand-in the bench writes: it prints one line, opens no window and exits 0. The flow\'s 「視窗開啟」 is therefore judged at the data face (the verb reached its launch line, the launch command ended with code 0, and the completion record names this checkout), and a rendered window stays a UI fact the bench cannot observe (A13 row 1).',
  },
  {
    id: 'U8',
    branch: '啟動後的校驗：被啟動的桌面應用自己 boot `desktop` profile，那個 profile 的啟動校驗通過',
    surface: 'structural',
    why: 'the launcher reserves the profile name for the Electron application (`vendor/dsh-harness/apps/cli/src/args.ts:83–85`: `error: profile "desktop" is managed exclusively by the Electron application`), so the CLI cannot boot it and no sample can. The profile\'s bundle list is judged structurally instead (S1/S2); the desktop-side boot is not sampled.',
  },
  {
    id: 'U9',
    branch: '建置入口起不來：`runOnTerminal` 的 `outcome.error` 非 undefined 的那一支',
    surface: 'data',
    why: 'the verb spawns `process.execPath <entry>` (`src/desktop.js:158`), and a spawn of the running Node never fails on a machine where the bench wrote the entry; no sample field makes it unspawnable. The branch is `src/desktop.js:159–162`.',
  },
  {
    id: 'U10',
    branch: '啟動命令起不來：`pnpm` 不在 PATH，或啟動器交來的套件管理器失敗的那一支',
    surface: 'data',
    why: 'the launched command is `pnpm` from the machine\'s PATH (`launchCommand`, `src/desktop.js:128–132`), and a benched machine inherits the bench\'s PATH; no sample field removes it or supplies a failing package manager. The branch is `src/desktop.js:183–186`.',
  },
  {
    id: 'U11',
    branch: '被啟動的應用非零退出：動詞轉述它的結束並回傳它的碼',
    surface: 'data',
    why: 'the stand-in launch script always exits 0 (`testing/bench/lib/checkout.mjs`); no sample field sets the launch\'s ending. The branch is `src/desktop.js:187`. The exit code the flow observes on D1/D2 is the stand-in\'s 0.',
  },
  {
    id: 'U12',
    branch: '完成紀錄寫不下去：`writeBuildRecord` 拋出時動詞仍啟動的那一支',
    surface: 'data',
    why: 'it needs `<home>/uniterra/` to be unwritable after a successful build, which no sample field expresses. The branch is `src/desktop.js:173–177`; the code\'s own sentence says the next run will build again.',
  },
  {
    id: 'U13',
    branch: '同一個 not-built 判定的其他寫法：紀錄 JSON 合法但 schema／欄位不可用，或只有兩個產物中的一個不在',
    surface: 'data',
    why: '`readBuildRecord` returns `unreadable` for a wrong schema or missing field as well as for torn JSON (`src/build-state.js:100–116`), and the artifacts-missing answer names the missing files (`src/build-state.js:155–158`). The samples take one representative of each: a torn record, and both artifacts gone. The branch is the same; only the input differs.',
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
    claim: '`desktop` profile 不選殼層的動詞插件（`@uniterra-solutions/uniterra`）：桌面的入口是應用本身，不是殼層（A10）。',
    clause: 'A10（`uniterra-desktop` 沒有殼層呼叫者；桌面的入口是應用）；`manifests/bundled.json` 的 `cli` 成員只列 `@uniterra-solutions/uniterra`',
    file: 'manifests/bundled.json',
  },
]);

/** The machine one decision is sampled on when several carry the same cell. */
function canonicalMachineOf(decisionId) {
  const machine = machines.find(candidate => candidate.decision === decisionId);
  if (machine === undefined) throw new Error('the model has no machine for ' + decisionId);
  return machine;
}

/**
 * The machine class id of one decision, `state/result`.
 * @param decision - the cell's decision.
 * @returns the machine class id.
 */
function machineIdOf(decision) {
  return decision.state + '/' + decision.result;
}

/**
 * The machine with one id.
 * @param id - the machine class id.
 * @returns the machine.
 */
function machineOf(id) {
  const machine = machines.find(candidate => candidate.id === id);
  if (machine === undefined) throw new Error('the model has no machine ' + JSON.stringify(id));
  return machine;
}

/**
 * The decision a machine class walks.
 * @param machine - one machine.
 * @returns the decision.
 */
function decisionOfMachine(machine) {
  const decision = decisions.find(candidate => candidate.id === machine.decision);
  if (decision === undefined) throw new Error('the model has no decision ' + machine.decision);
  return decision;
}

/**
 * The decision with one id.
 * @param id - the decision id.
 * @returns the decision.
 */
function decisionOfId(id) {
  const decision = decisions.find(candidate => candidate.id === id);
  if (decision === undefined) throw new Error('the model has no decision ' + id);
  return decision;
}

/**
 * The term ids the model says hold on one machine's boot.
 * @param machineId - the machine class id.
 * @param boot - `A` or `B`.
 * @returns the term ids.
 */
function termsOn(machineId, boot) {
  return machineOf(machineId).terms[boot] ?? [];
}

/**
 * The bench sample description for one machine class.
 * @param machineId - the machine class id.
 * @returns the sample description, with the profile it is booted under.
 */
export function sampleOf(machineId) {
  const machine = machineOf(machineId);
  return { id: machine.sample.id, note: machine.sample.note, profile: 'uniterra', args: [...machine.sample.args], ...(machine.sample.checkout === undefined ? {} : { checkout: machine.sample.checkout }), ...(machine.sample.advance === undefined ? {} : { advance: machine.sample.advance }) };
}

/**
 * Refuse a model whose tables disagree, so a transcription slip ends the run
 * instead of generating a quietly wrong row.
 * @throws {Error} when a cell has no decision, a machine names a cell the table
 *   does not have, a decision has no machine, or a term is asserted on a boot
 *   the model says does not hold it.
 */
function assertModelConsistent() {
  const seen = new Set();
  for (const decision of decisions) {
    const id = machineIdOf(decision);
    if (seen.has(id)) throw new Error('the model has two decisions for ' + id);
    seen.add(id);
  }
  for (const state of stateClasses) {
    for (const result of resultClasses) {
      const id = state + '/' + result;
      const empty = unreachableCells.some(cell => cell.state === state && cell.result === result);
      if (!seen.has(id) && !empty) throw new Error('the model has neither a decision nor an empty cell for ' + id);
      if (seen.has(id) && empty) throw new Error(id + ' is both a decision and an empty cell');
    }
  }
  for (const decision of decisions) {
    if (!machines.some(machine => machine.decision === decision.id)) {
      throw new Error('the decision ' + decision.id + ' has no machine');
    }
  }
  for (const machine of machines) {
    decisionOfMachine(machine);
    for (const boot of ['A', 'B']) {
      for (const term of termsOn(machine.id, boot)) {
        if (!terms.some(candidate => candidate.id === term)) throw new Error('machine ' + machine.id + ' holds an unknown term ' + term);
      }
    }
    if (machine.boots !== 1 && machine.boots !== 2) throw new Error('machine ' + machine.id + ' names ' + String(machine.boots) + ' boots');
    if (machine.checkout === null && machine.boots !== 1) throw new Error('machine ' + machine.id + ' carries no checkout, so it has no second run to place');
  }
  for (const term of terms) {
    const { machine, boot } = term.assertedOn;
    if (!termsOn(machine, boot).includes(term.id)) {
      throw new Error('the term ' + term.id + ' is asserted on ' + machine + ' boot ' + boot + ', which the model says does not hold it');
    }
  }
  for (const answer of judgementAnswers) {
    const machine = machineOf(answer.machine);
    if (machine.answer !== answer.id) throw new Error('the answer ' + answer.id + ' names ' + answer.machine + ', which the model says carries ' + JSON.stringify(machine.answer));
    if (!termsOn(answer.machine, 'A').includes(answer.term)) throw new Error('the answer ' + answer.id + ' names a term its machine does not hold');
  }
}

assertModelConsistent();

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
  const candidates = decisions;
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
 * Build one generated row: what it asserts, the machine and boot it needs, and
 * the bench sample that places the machine.
 * @param options - the row's identity and target.
 * @param options.array - `ptest` or `ntest`.
 * @param options.index - the row's 1-based index within its array.
 * @param options.term - the asserted term, for a PTEST row.
 * @param options.decision - the cell's decision.
 * @param options.machine - the machine class id.
 * @param options.judgedOn - the boots the row is judged on, `A`, `B` or `A+B`.
 * @returns the generated row.
 */
function rowOf({ array, index, term, decision, machine, judgedOn }) {
  const held = new Set(termsOn(machine, judgedOn === 'B' ? 'B' : 'A'));
  return {
    array,
    row: index,
    ...(term === undefined ? {} : { term }),
    decision: decision.id,
    cell: machineIdOf(decision),
    machine,
    judgedOn,
    sample: sampleOf(machine),
    expect: decision.expect,
    negated: terms.filter(candidate => candidate.id !== term && !held.has(candidate.id)).map(candidate => candidate.id),
    ...(term === undefined
      ? {}
      : {
          held: terms
            .filter(candidate => candidate.id !== term && held.has(candidate.id))
            .map(candidate => ({
              term: candidate.id,
              why: '與被斷言的詞同在一次取樣：同一個 boot 的兩個讀數不能互相取反',
            })),
        }),
    clause: term === undefined ? decision.clause : terms.find(candidate => candidate.id === term).clause,
  };
}

/**
 * Generate both arrays from the model.
 * @returns {{ ptest: object[], ntest: object[], ntestExcluded: object[], answers: object[] }} the
 *   arrays, the cell the negation constraint kept out, and the judgement answers.
 */
export function generateArrays() {
  const ptest = terms.map((term, index) =>
    rowOf({
      array: 'ptest',
      index: index + 1,
      term: term.id,
      decision: decisionOfMachine(machineOf(term.assertedOn.machine)),
      machine: term.assertedOn.machine,
      judgedOn: term.assertedOn.boot,
    }),
  );

  const ntest = [];
  const ntestExcluded = [];
  for (const cell of coveringArray()) {
    const machine = canonicalMachineOf(cell.id);
    const row = rowOf({
      array: 'ntest',
      index: ntest.length + 1,
      decision: cell,
      machine: machine.id,
      judgedOn: machine.boots === 2 ? 'A+B' : 'A',
    });
    if (isFullyPositive(cell)) {
      ntestExcluded.push({
        ...row,
        why: 'negation constraint: this row asserts the fully positive cell (already built → launched), which the PTEST rows and the structural claim S1 already carry, so it adds no refusal coverage',
      });
      continue;
    }
    ntest.push({ ...row, row: ntest.length + 1 });
  }
  const answers = judgementAnswers.map(answer => ({
    ...answer,
    decision: machineOf(answer.machine).decision,
  }));
  return { ptest, ntest, ntestExcluded, answers };
}

/** The failure message of a boot, or the empty string. */
function messageOf(boot) {
  return boot.failure === null ? '' : boot.failure.message;
}

/** The index of the first stdout line carrying a substring, or -1. */
function stdoutIndex(boot, needle) {
  return boot.stdout.findIndex(line => line.includes(needle));
}

/** Whether a stdout line carries a substring. */
function stdoutSays(boot, needle) {
  return stdoutIndex(boot, needle) !== -1;
}

/** The verb's launch line. */
const launchLine = 'uniterra: launching the desktop application';

/** The verb's line before it spawns the build entry. */
const runningPrefix = 'uniterra: running ';

/**
 * The verb's decision to build: the tail of the same sentence that names the
 * not-built answer (`<detail>; building it from this checkout first`,
 * `src/desktop.js:156`). It is a suffix, not a line of its own — the old model
 * looked for it as a line prefix, which the product never prints.
 */
const buildingLine = 'building it from this checkout first';

/**
 * The stand-in build entry's own line. It prints into the same stdout as the
 * verb, so a run that silently rebuilds on an already-built machine is visible in
 * the event, not only in the verb's self-report (R-F16).
 */
const buildEntryLine = 'uniterra-desktop-build:';

/** The build's completion record as the bench read it after a boot, or null. */
function recordOf(boot) {
  return boot.desktopBuild === null ? null : boot.desktopBuild.record;
}

/** The two launch artifacts' presence after a boot, or null. */
function artifactsOf(boot) {
  return boot.desktopBuild === null ? null : boot.desktopBuild.artifacts;
}

/** Whether both launch artifacts are on disk after a boot. */
function bothArtifactsPresent(boot) {
  const artifacts = artifactsOf(boot);
  return artifacts !== null && artifacts.length === 2 && artifacts.every(artifact => artifact.present === true);
}

/** Whether the completion record after a boot names this machine's checkout. */
function recordNamesThisCheckout(boot) {
  const record = recordOf(boot);
  return record !== null && record.kind === 'object' && record.repository === boot.desktopBuild.checkout;
}

/**
 * The refusal markers a decision's own sentence carries, derived from the
 * machine's build ending rather than copied from one sample.
 * @param decision - the cell's decision.
 * @param sample - the bench result the row is judged on.
 * @returns the markers the message must carry.
 */
function refusalIncludes(decision, sample) {
  const build = sample.checkout === null ? null : sample.checkout.build;
  if (decision.id === 'D3') {
    return ['the desktop build failed (exit ' + String(build.status) + ')', 'No desktop window was opened', 'the next run builds again'];
  }
  if (decision.id === 'D4') {
    return ['the desktop build failed (signal ' + String(build.signal) + ')', 'No desktop window was opened', 'the next run builds again'];
  }
  if (decision.id === 'D6') {
    return ['the desktop build exited 0 but did not produce the desktop it should have', 'No desktop window was opened', 'the next run builds again'];
  }
  if (decision.id === 'D5') {
    return ['no checkout carrying scripts/build-vendored-dsh.mjs was found', 'there is nothing to build the desktop from', 'No desktop window was opened.'];
  }
  return [];
}

/** The markers a refusal's message must not carry: it is the branch it names, not a neighbour. */
const refusalExcludes = Object.freeze({
  D3: ['launching the desktop application', 'the desktop build exited 0', 'the desktop build could not start', 'the desktop application could not start', 'signal '],
  D4: ['launching the desktop application', 'the desktop build exited 0', 'the desktop build could not start', 'the desktop application could not start', '(exit '],
  D5: ['the desktop build failed', 'launching the desktop application', 'the desktop build could not start'],
  D6: ['launching the desktop application', 'the desktop build failed', 'the desktop build could not start'],
});

/**
 * Judge the first run of one cell against its decision.
 * @param decision - the cell's decision.
 * @param boot - the bench boot result (boot A).
 * @param sample - the bench result, for the declared members and the ending.
 * @returns the problems found; empty means the expectation held.
 */
export function judgeDecision(decision, boot, sample) {
  const problems = [];
  if (boot.manager.kind !== 'record') {
    problems.push('the boot left no startup-check record, so its outcome may be the check\'s: ' + JSON.stringify(boot.manager.why ?? boot.manager.kind));
  }
  if (decision.expect.kind === 'launch') {
    const launchAt = stdoutIndex(boot, launchLine);
    if (launchAt === -1) problems.push('the verb never reached the launch: no ' + JSON.stringify(launchLine + ' …') + ' line on stdout');
    const buildAt = stdoutIndex(boot, buildingLine);
    const runningAt = stdoutIndex(boot, runningPrefix);
    if (decision.expect.withBuild) {
      if (buildAt === -1) problems.push('the verb launched without building a checkout it had not built: no ' + JSON.stringify(buildingLine) + ' line');
      if (runningAt === -1) problems.push('the verb printed no `running <entry>` line, so the build entry was never spawned');
      else if (sample.checkout !== null && !boot.stdout[runningAt].includes(sample.checkout.buildEntry)) {
        problems.push('the `running` line does not name this machine\'s build entry: ' + JSON.stringify(boot.stdout[runningAt]));
      }
      if (buildAt !== -1 && launchAt !== -1 && buildAt > launchAt) problems.push('the launch line came before the build: the verb launched before it built');
    } else {
      if (buildAt !== -1) problems.push('the verb entered the build on a checkout it had already built');
      if (runningAt !== -1) problems.push('the verb spawned the build entry on a checkout it had already built');
      if (stdoutSays(boot, buildEntryLine)) {
        problems.push('the build entry ran although the record says the build is present: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith(buildEntryLine))));
      }
    }
    for (const marker of ['the desktop build failed', 'the desktop build could not start', 'the desktop build exited 0 but did not produce', 'the desktop application could not start', 'the desktop application ended with']) {
      if (messageOf(boot).includes(marker)) problems.push('the launch was not reached cleanly, the verb says: ' + JSON.stringify(messageOf(boot)));
    }
    if (boot.outcome !== 'exited') {
      problems.push('the launcher reports ' + JSON.stringify(boot.outcome) + ' after the launch; a verb that launches and exits 0 without the tree becoming ready is `exited`, not `failed`');
    }
    if (boot.failure !== null) {
      problems.push('the launched boot carries a failure message, so the launch was reported as a failed start: ' + JSON.stringify(boot.failure.message));
    }
    if (boot.exitCode !== decision.expect.exitCode) {
      problems.push('the verb ended the start with ' + JSON.stringify(boot.exitCode) + ', not with the application\'s code ' + String(decision.expect.exitCode));
    }
    if (!recordNamesThisCheckout(boot)) {
      problems.push('after the launch the completed-build record does not name this checkout: ' + JSON.stringify(recordOf(boot)));
    }
    if (!bothArtifactsPresent(boot)) {
      problems.push('after the launch the two launch artifacts are not both on disk: ' + JSON.stringify(artifactsOf(boot)));
    }
    return problems;
  }

  if (boot.outcome !== 'failed') problems.push('the run reached ' + JSON.stringify(boot.outcome) + ' instead of failing the start');
  if (boot.ready !== false) problems.push('the boot reports ready=' + JSON.stringify(boot.ready) + ' on a start the model says must refuse');
  if (boot.exitCode !== decision.expect.exitCode) {
    problems.push('the refusal ended with ' + JSON.stringify(boot.exitCode) + ', not ' + String(decision.expect.exitCode));
  }
  if (stdoutSays(boot, launchLine)) problems.push('the refusal still reached the launch (stdout: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:'))) + ')');
  const message = messageOf(boot);
  for (const marker of refusalIncludes(decision, sample)) {
    if (!message.includes(marker)) problems.push('the refusal does not name ' + JSON.stringify(marker) + ': ' + JSON.stringify(message));
  }
  for (const marker of refusalExcludes[decision.id] ?? []) {
    if (message.includes(marker)) problems.push('the refusal carries ' + JSON.stringify(marker) + ', which is another branch: ' + JSON.stringify(message));
  }
  if (decision.expect.record === 'absent') {
    const record = recordOf(boot);
    if (record === null || record.kind !== 'absent') problems.push('the refusal left a completed-build record: ' + JSON.stringify(record));
  }
  if (decision.expect.record === 'none' && recordOf(boot) !== null) {
    problems.push('a machine with no checkout reports a build record: ' + JSON.stringify(recordOf(boot)));
  }
  return problems;
}

/**
 * Judge a machine's second run against the boundary behaviour its cell owes.
 * @param decision - the cell's decision.
 * @param boot - the bench boot result (boot B).
 * @param sample - the bench result.
 * @returns the problems found.
 */
export function judgeNextRun(decision, boot, sample) {
  const nextRun = decision.expect.nextRun;
  if (nextRun === null) return [];
  const problems = [];
  if (boot.manager.kind !== 'record') {
    problems.push('the boot left no startup-check record, so its outcome may be the check\'s');
  }
  if (nextRun === 'launch-without-build') {
    if (!stdoutSays(boot, launchLine)) problems.push('the next run never reached the launch');
    if (stdoutSays(boot, buildingLine)) problems.push('the next run built a checkout the record says is already built');
    if (stdoutSays(boot, runningPrefix)) problems.push('the next run spawned the build entry again');
    if (stdoutSays(boot, buildEntryLine)) {
      problems.push('the build entry ran on the next run although the record says the build is present: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith(buildEntryLine))));
    }
    if (boot.outcome !== 'exited') problems.push('the next run reports ' + JSON.stringify(boot.outcome) + ' after the launch, not the `exited` a launch-and-exit start is');
    if (boot.failure !== null) problems.push('the next run reports the launch as a failed start: ' + JSON.stringify(boot.failure.message));
    if (boot.exitCode !== 0) problems.push('the next run ended with ' + JSON.stringify(boot.exitCode) + ', not with the launched application\'s code 0');
    if (!recordNamesThisCheckout(boot)) problems.push('the next run\'s completed-build record does not name this checkout: ' + JSON.stringify(recordOf(boot)));
    return problems;
  }
  if (!stdoutSays(boot, buildingLine)) problems.push('the next run did not build again after a build that did not finish');
  if (!stdoutSays(boot, runningPrefix)) problems.push('the next run did not spawn the build entry again');
  if (stdoutSays(boot, launchLine)) problems.push('the next run reached the launch after a build that did not finish');
  const marker = refusalIncludes(decision, sample)[0];
  if (!messageOf(boot).includes(marker)) {
    problems.push('the next run\'s refusal does not name ' + JSON.stringify(marker) + ': ' + JSON.stringify(messageOf(boot)));
  }
  const record = recordOf(boot);
  if (record === null || record.kind !== 'absent') problems.push('the next run finds a completed-build record after a build that did not finish: ' + JSON.stringify(record));
  return problems;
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
    if (!message.startsWith('uniterra: ')) problems.push('the failure is not the verb\'s own line: ' + JSON.stringify(message));
    return problems;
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
    if (!messageOf(boot).includes('No desktop window was opened.')) {
      return ['the refusal does not say no window was opened: ' + JSON.stringify(messageOf(boot))];
    }
    return [];
  },
  'nothing-built': boot => {
    const problems = [];
    if (stdoutSays(boot, buildingLine)) problems.push('the verb entered the build (stdout: ' + JSON.stringify(boot.stdout) + ')');
    if (stdoutSays(boot, runningPrefix)) problems.push('the verb spawned the build entry (stdout: ' + JSON.stringify(boot.stdout) + ')');
    return problems;
  },
  'nothing-launched': boot => {
    if (stdoutSays(boot, launchLine)) return ['the verb reached the launch (stdout: ' + JSON.stringify(boot.stdout) + ')'];
    return [];
  },
  'check-ran-before-the-verb': (boot, sample) => {
    const problems = [];
    if (boot.manager.kind !== 'record') {
      problems.push('the boot left no startup-check record, so the failure may be the check\'s: ' + JSON.stringify(boot.manager.why ?? boot.manager.kind));
    } else if (boot.manager.bundled.length !== sample.declared.length) {
      problems.push('the record names ' + String(boot.manager.bundled.length) + ' members but the manifest declares ' + String(sample.declared.length));
    }
    if (!messageOf(boot).startsWith('uniterra: ')) {
      problems.push('the failure line is not the CLI verb\'s: ' + JSON.stringify(messageOf(boot)));
    }
    return problems;
  },
  'built-launches-without-a-build': boot => {
    const problems = [];
    if (boot.stdout.findIndex(line => line.includes('is present; launching it without a build')) === -1) {
      problems.push('no line says the recorded build is present and is launched without a build: ' + JSON.stringify(boot.stdout));
    }
    if (stdoutSays(boot, buildingLine)) problems.push('the verb entered the build although the record says the build is present');
    if (stdoutSays(boot, runningPrefix)) problems.push('the verb spawned the build entry although the record says the build is present');
    if (stdoutSays(boot, buildEntryLine)) {
      problems.push('the build entry ran although the record says the build is present: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith(buildEntryLine))));
    }
    if (!stdoutSays(boot, launchLine)) problems.push('the verb did not reach the launch');
    if (boot.outcome !== 'exited') problems.push('the launched boot reports ' + JSON.stringify(boot.outcome) + ' instead of the `exited` a launch-and-exit start is');
    if (boot.failure !== null) problems.push('the launched boot carries a failure message: ' + JSON.stringify(boot.failure.message));
    if (boot.exitCode !== 0) problems.push('the verb ended the start with ' + JSON.stringify(boot.exitCode) + ' instead of the launched application\'s code 0');
    return problems;
  },
  'build-runs-before-the-launch': (boot, sample) => {
    const problems = [];
    const buildAt = stdoutIndex(boot, buildingLine);
    const runningAt = stdoutIndex(boot, runningPrefix);
    const launchAt = stdoutIndex(boot, launchLine);
    if (buildAt === -1) problems.push('the verb did not enter the build: no ' + JSON.stringify(buildingLine) + ' line');
    if (runningAt === -1) problems.push('the verb did not spawn a build entry: no `running <entry>` line');
    else if (sample.checkout !== null && !boot.stdout[runningAt].includes(sample.checkout.buildEntry)) {
      problems.push('the `running` line does not name this machine\'s build entry: ' + JSON.stringify(boot.stdout[runningAt]));
    }
    if (launchAt === -1) problems.push('the verb did not reach the launch');
    if (buildAt !== -1 && launchAt !== -1 && buildAt > launchAt) problems.push('the launch came before the build');
    return problems;
  },
  'build-records-the-completion': boot => {
    const problems = [];
    const record = recordOf(boot);
    if (record === null || record.kind !== 'object') {
      problems.push('the build left no completed-build record: ' + JSON.stringify(record));
    } else {
      if (record.schemaVersion !== 1) problems.push('the record\'s schemaVersion is ' + JSON.stringify(record.schemaVersion) + ', not 1');
      if (record.repository !== boot.desktopBuild.checkout) problems.push('the record names ' + JSON.stringify(record.repository) + ', not this checkout ' + JSON.stringify(boot.desktopBuild.checkout));
    }
    if (!bothArtifactsPresent(boot)) problems.push('the two launch artifacts are not both on disk after the build: ' + JSON.stringify(artifactsOf(boot)));
    return problems;
  },
  'recorded-build-is-trusted-on-the-next-run': boot => {
    const problems = [];
    if (boot.stdout.findIndex(line => line.includes('is present; launching it without a build')) === -1) {
      problems.push('the next run does not say the recorded build is present and is launched without a build: ' + JSON.stringify(boot.stdout));
    }
    if (stdoutSays(boot, buildingLine) || stdoutSays(boot, runningPrefix)) problems.push('the next run built again instead of using the record');
    if (stdoutSays(boot, buildEntryLine)) {
      problems.push('the build entry ran on the next run although the record says the build is present: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith(buildEntryLine))));
    }
    if (!stdoutSays(boot, launchLine)) problems.push('the next run did not reach the launch');
    if (boot.outcome !== 'exited') problems.push('the next run reports ' + JSON.stringify(boot.outcome) + ' rather than the `exited` a launch-and-exit start is');
    if (boot.failure !== null) problems.push('the next run carries a failure message: ' + JSON.stringify(boot.failure.message));
    if (boot.exitCode !== 0) problems.push('the next run ended with ' + JSON.stringify(boot.exitCode) + ' instead of the launched application\'s code 0');
    return problems;
  },
  'build-failure-refuses': (boot, sample) => {
    const problems = [];
    const marker = 'the desktop build failed (exit ' + String(sample.checkout.build.status) + ')';
    if (!messageOf(boot).includes(marker)) problems.push('the refusal does not name the build\'s ending ' + JSON.stringify(marker) + ': ' + JSON.stringify(messageOf(boot)));
    if (!messageOf(boot).includes('No desktop window was opened')) problems.push('the refusal does not say no window was opened: ' + JSON.stringify(messageOf(boot)));
    if (stdoutSays(boot, launchLine)) problems.push('the refused build still reached the launch');
    return problems;
  },
  'failure-is-not-recorded': boot => {
    const record = recordOf(boot);
    if (record === null || record.kind !== 'absent') return ['a failed build left a completed-build record: ' + JSON.stringify(record)];
    return [];
  },
  'interruption-refuses': (boot, sample) => {
    const problems = [];
    const marker = 'the desktop build failed (signal ' + String(sample.checkout.build.signal) + ')';
    if (!messageOf(boot).includes(marker)) problems.push('the refusal does not name the signal ' + JSON.stringify(marker) + ': ' + JSON.stringify(messageOf(boot)));
    if (!messageOf(boot).includes('No desktop window was opened')) problems.push('the refusal does not say no window was opened: ' + JSON.stringify(messageOf(boot)));
    if (stdoutSays(boot, launchLine)) problems.push('the interrupted build still reached the launch');
    return problems;
  },
  'interrupted-build-leaves-no-record': boot => {
    const problems = [];
    const record = recordOf(boot);
    if (record === null || record.kind !== 'absent') problems.push('an interrupted build left a completed-build record: ' + JSON.stringify(record));
    if (!bothArtifactsPresent(boot)) problems.push('this machine did not leave the two artifacts an interrupted run leaves, so the claim is not the half-written case: ' + JSON.stringify(artifactsOf(boot)));
    return problems;
  },
  'next-run-builds-again': boot => {
    const problems = [];
    if (!stdoutSays(boot, buildingLine)) problems.push('the next run did not build again: no ' + JSON.stringify(buildingLine) + ' line');
    if (!stdoutSays(boot, runningPrefix)) problems.push('the next run did not spawn the build entry again');
    if (stdoutSays(boot, launchLine)) problems.push('the next run reached the launch');
    const record = recordOf(boot);
    if (record === null || record.kind !== 'absent') problems.push('the next run finds a completed-build record after a build that did not finish: ' + JSON.stringify(record));
    return problems;
  },
  'zero-exit-without-artifact-refuses': boot => {
    const problems = [];
    const marker = 'the desktop build exited 0 but did not produce the desktop it should have';
    if (!messageOf(boot).includes(marker)) problems.push('the refusal does not say the build exited 0 and produced nothing: ' + JSON.stringify(messageOf(boot)));
    if (stdoutSays(boot, launchLine)) problems.push('a build that produced nothing still reached the launch');
    const record = recordOf(boot);
    if (record === null || record.kind !== 'absent') problems.push('a build that produced nothing left a completed-build record: ' + JSON.stringify(record));
    return problems;
  },
  'not-built-record-absent': boot => {
    const at = boot.stdout.findIndex(line => line.includes('no completed desktop build is recorded at') && line.includes('; building it from this checkout first'));
    return at === -1 ? ['no line both names the absent record and says the verb is building: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:')))] : [];
  },
  'not-built-record-unreadable': boot => {
    const at = boot.stdout.findIndex(line => line.includes('the desktop build record is unusable (') && line.includes('; building it from this checkout first'));
    return at === -1 ? ['no line both names the unusable record and says the verb is building: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:')))] : [];
  },
  'not-built-record-foreign': boot => {
    const at = boot.stdout.findIndex(line => line.includes('belongs to ') && line.includes(', not to this checkout (') && line.includes('; building it from this checkout first'));
    return at === -1 ? ['no line both names the other checkout and says the verb is building: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:')))] : [];
  },
  'not-built-artifacts-gone': boot => {
    const at = boot.stdout.findIndex(line => line.includes('is no longer on disk; missing ') && line.includes('; building it from this checkout first'));
    return at === -1 ? ['no line both names the missing artifacts and says the verb is building: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:')))] : [];
  },
  'failed-build-leaves-nothing-trusted': boot => {
    const problems = [];
    if (!stdoutSays(boot, buildingLine)) problems.push('the run after a failed build did not build again: no ' + JSON.stringify(buildingLine) + ' line');
    if (!stdoutSays(boot, runningPrefix)) problems.push('the run after a failed build did not spawn the build entry again');
    if (stdoutSays(boot, launchLine)) problems.push('the run after a failed build launched what the failed build left behind (stdout: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:'))) + ')');
    const record = recordOf(boot);
    if (record === null || record.kind !== 'absent') problems.push('a run after a failed build found a completed-build record to trust: ' + JSON.stringify(record));
    return problems;
  },
});

/**
 * Judge one term on one boot.
 * @param term - the term id.
 * @param boot - the bench boot result.
 * @param sample - the bench result, for the declared members and the checkout.
 * @returns the problems found.
 * @throws {Error} when the model names no judge for a term.
 */
export function judgeTerm(term, boot, sample) {
  const judge = termJudges[term];
  if (judge === undefined) throw new Error('the model has no judge for the term ' + JSON.stringify(term));
  return judge(boot, sample);
}

/**
 * The evidence one boot carries into a judged row and the report.
 * @param boot - the bench boot result.
 * @returns the evidence fields.
 */
function evidenceOf(boot) {
  const manager = boot.manager.kind === 'record' ? { kind: 'record', bundled: boot.manager.bundled.length } : { kind: boot.manager.kind, why: boot.manager.why };
  return {
    phase: boot.phase,
    after: boot.after,
    outcome: boot.outcome,
    ready: boot.ready,
    exitCode: boot.exitCode,
    signal: boot.signal,
    elapsedMs: boot.elapsedMs,
    manager,
    failure: boot.failure === null ? null : boot.failure.message,
    verbLines: boot.stdout.filter(line => line.startsWith('uniterra:')),
    desktopBuild: boot.desktopBuild === null
      ? null
      : {
          record: boot.desktopBuild.record.kind === 'object'
            ? { kind: 'object', schemaVersion: boot.desktopBuild.record.schemaVersion, repository: boot.desktopBuild.record.repository, namesThisCheckout: recordNamesThisCheckout(boot) }
            : { kind: boot.desktopBuild.record.kind, ...(boot.desktopBuild.record.why === undefined ? {} : { why: boot.desktopBuild.record.why }) },
          artifacts: boot.desktopBuild.artifacts.map(artifact => artifact.present),
        },
  };
}

/**
 * Judge one structural claim about the launch target: the profile the Electron
 * application boots carries the manifest's members for `desktop`, in the
 * manifest's order, and does not select the shell's verb plugin.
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
  const selected = problems.length === 0 ? parsed?.dsh?.profile?.bundles : undefined;
  if (problems.length === 0) {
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
  }
  rows.push({
    claim: structuralClaims[0],
    status: problems.length === 0 ? 'pass' : 'fail',
    ...(problems.length === 0 ? {} : { problems }),
    observed: { file: path, selected: Array.isArray(selected) ? selected : null, declared: wantedNames },
  });

  const cliDeclared = wantedNames.includes('@uniterra-solutions/uniterra');
  const manifestCli = membersOf(manifest, 'uniterra').some(member => member.bundle === '@uniterra-solutions/uniterra');
  const secondProblems = [];
  if (cliDeclared) {
    secondProblems.push('the manifest lists the shell\'s verb plugin (@uniterra-solutions/uniterra) as a member of the desktop profile, so the launched window would run the shell again (A10)');
  }
  if (!manifestCli) {
    secondProblems.push('the manifest does not list @uniterra-solutions/uniterra for the uniterra profile, so the shell has no verb plugin at all (A12/A2-12)');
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
 * Take one machine per machine class the generated rows need, at most
 * `maxSamples`.
 * @param wanted - the machine class ids, in model order.
 * @param deadline - the flow's deadline, in epoch milliseconds.
 * @returns the samples by machine class id, and the machines the budget left unsampled.
 */
async function takeMachines(wanted, deadline) {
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
 * The boot a row is judged on.
 * @param sample - the bench result.
 * @param boot - `A` or `B`.
 * @returns the boot, or undefined when the sample has no such boot.
 */
function bootOf(sample, boot) {
  return boot === 'A' ? sample.boots[0] : sample.boots[1];
}

/**
 * The reason a machine could not be judged, when it was not sampled.
 * @param machine - the machine class id.
 * @param skipped - the machines the budget left unsampled.
 * @returns the reason.
 */
function skippedWhy(machine, skipped) {
  return skipped.find(entry => entry.machine === machine)?.why ?? 'the sample was not taken';
}

/**
 * Judge every generated row against the sample of the machine it names.
 * @param rows - the generated rows of one array.
 * @param samples - the bench results by machine class id.
 * @param skipped - the machines the budget left unsampled.
 * @returns the judged rows with their verdicts.
 */
function judgeRows(rows, samples, skipped) {
  const judged = [];
  for (const row of rows) {
    const sample = samples.get(row.machine);
    if (sample === undefined) {
      judged.push({ ...row, status: 'untested', why: skippedWhy(row.machine, skipped) });
      continue;
    }
    const decision = decisionOfId(row.decision);
    const problems = [];
    const observed = [];
    if (row.term !== undefined) {
      const boot = bootOf(sample, row.judgedOn);
      if (boot === undefined) {
        judged.push({ ...row, status: 'untested', why: 'the sample carries no boot ' + row.judgedOn });
        continue;
      }
      problems.push(...judgeTerm(row.term, boot, sample));
      observed.push(evidenceOf(boot));
    } else {
      problems.push(...judgeDecision(decision, sample.boots[0], sample));
      observed.push(evidenceOf(sample.boots[0]));
      if (row.judgedOn === 'A+B' && sample.boots.length > 1) {
        problems.push(...judgeNextRun(decision, sample.boots[1], sample));
        observed.push(evidenceOf(sample.boots[1]));
      }
    }
    judged.push({
      ...row,
      status: problems.length === 0 ? 'pass' : 'fail',
      ...(problems.length === 0 ? {} : { problems }),
      observed,
    });
  }
  return judged;
}

/**
 * One machine's verdict inside a cell: the first run and, when the machine has
 * one, the second run.
 * @param machine - one machine.
 * @param samples - the bench results by machine class id.
 * @param skipped - the machines the budget left unsampled.
 * @returns the verdict with its readings.
 */
function judgeMachine(machine, samples, skipped) {
  const sample = samples.get(machine.id);
  if (sample === undefined) return { machine: machine.id, status: 'untested', why: skippedWhy(machine.id, skipped) };
  const decision = decisionOfMachine(machine);
  const problems = [...judgeDecision(decision, sample.boots[0], sample)];
  if (machine.boots === 2) {
    if (sample.boots.length < 2) problems.push('the machine places two runs but the sample carries ' + String(sample.boots.length));
    else problems.push(...judgeNextRun(decision, sample.boots[1], sample));
  }
  return {
    machine: machine.id,
    answer: machine.answer,
    status: problems.length === 0 ? 'pass' : 'fail',
    ...(problems.length === 0 ? {} : { problems }),
    readings: sample.boots.map(evidenceOf),
    checkout: sample.checkout === null ? null : {
      root: sample.checkout.root,
      buildEntry: sample.checkout.buildEntry,
      build: sample.checkout.build,
      artifactsPlaced: sample.checkout.artifacts.placed,
      recordPlaced: sample.checkout.record === null ? null : sample.checkout.record.of,
    },
  };
}

/**
 * Take the flow's machines, judge every generated row, every cell and every
 * judgement answer, and print the report.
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
    generated: 'from `terms` in the harness: one row per term, on the machine and boot that turn it on, with the terms the model says hold elsewhere on that boot carried in `held`',
    size: generated.ptest.length,
    budget,
    rows: generated.ptest,
  };
  const ntestBody = {
    flow: 'F6',
    model: 'testing/flows/F6.md',
    harness: 'testing/flows/F6.harness.mjs',
    k,
    generated: 'strength-2 covering array over the reachable (build state × build result) cells, under the negation constraint (the fully positive cell is left to PTEST); each row is judged on the cell\'s first run and on its second run',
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
    terms: terms.map(term => ({ id: term.id, surface: term.surface, assertedOn: term.assertedOn, clause: term.clause })),
    arrays: {
      ptest: { size: generated.ptest.length, path: ptestPath },
      ntest: { size: generated.ntest.length, path: ntestPath, excludedByConstraint: generated.ntestExcluded.length },
    },
    machines: machines.map(machine => ({ id: machine.id, decision: machine.decision, checkout: machine.checkout, answer: machine.answer, boots: machine.boots })),
    judgementAnswers: generated.answers,
    stateClasses,
    resultClasses,
    decisions,
    unreachableCells,
    closedCells,
    untestedBranches,
    structuralClaims,
    samples: [],
    unsampledMachines: [],
    judged: { ptest: [], ntest: [] },
    answers: [],
    cells: [],
    failingRows: [],
    exitCode: 0,
  };
  summary.structural = judgeStructural();
  if (options.generateOnly === true) {
    summary.generatedOnly = true;
    process.stdout.write(JSON.stringify(summary, undefined, 2) + '\n');
    return summary;
  }

  const wanted = [...new Set([...generated.ptest, ...generated.ntest].map(row => row.machine))];
  const { samples, skipped } = await takeMachines(wanted, deadline);
  summary.unsampledMachines = skipped;
  for (const machine of machines) {
    const sample = samples.get(machine.id);
    if (sample === undefined) continue;
    summary.samples.push({
      machine: machine.id,
      decision: machine.decision,
      answer: machine.answer,
      sample: sample.sample,
      args: sample.args,
      declared: sample.declared,
      checkout: sample.checkout === null ? null : {
        root: sample.checkout.root,
        buildEntry: sample.checkout.buildEntry,
        build: sample.checkout.build,
        artifactsPlaced: sample.checkout.artifacts.placed,
        recordPlaced: sample.checkout.record === null ? null : sample.checkout.record.of,
      },
      boots: sample.boots.map(evidenceOf),
      discarded: sample.machine.discarded,
    });
  }

  summary.judged.ptest = judgeRows(generated.ptest, samples, skipped);
  summary.judged.ntest = judgeRows(generated.ntest, samples, skipped);

  // The decision table itself: every reachable cell, decided on every machine
  // that carries it, so the report can say which cells this run walked and
  // through which machines.
  summary.cells = decisions.map(decision => {
    const verdicts = machines.filter(machine => machine.decision === decision.id).map(machine => judgeMachine(machine, samples, skipped));
    const failed = verdicts.filter(verdict => verdict.status === 'fail');
    const untested = verdicts.filter(verdict => verdict.status === 'untested');
    return {
      decision: decision.id,
      cell: machineIdOf(decision),
      expect: decision.expect.kind,
      nextRun: decision.expect.nextRun,
      status: failed.length > 0 ? 'fail' : untested.length > 0 ? 'untested' : 'pass',
      ...(failed.length === 0 ? {} : { problems: failed.flatMap(verdict => verdict.problems.map(problem => verdict.machine + ': ' + problem)) }),
      machines: verdicts,
      clause: decision.clause,
    };
  });

  // The four not-built answers, each read on its own machine.
  summary.answers = summary.judgementAnswers.map(answer => {
    const row = summary.judged.ptest.find(candidate => candidate.term === answer.term);
    return {
      answer: answer.id,
      machine: answer.machine,
      decision: answer.decision,
      marker: answer.marker,
      status: row === undefined ? 'untested' : row.status,
      ...(row === undefined || row.problems === undefined ? {} : { problems: row.problems }),
      observed: row === undefined ? [] : row.observed,
    };
  });

  summary.cellsReached = summary.cells.filter(cell => cell.status === 'pass').length;
  const failureRows = [...summary.judged.ptest, ...summary.judged.ntest, ...summary.cells, ...summary.answers, ...summary.structural];
  summary.failingRows = failureRows.filter(row => row.status === 'fail');
  // The rows the bench could not observe, so the report names them; the untested
  // cells are printed in the cells section and are not repeated here.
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

/** A cell's reading, one line per boot. */
function cellReading(cell) {
  const lines = [];
  for (const verdict of cell.machines) {
    lines.push('    ' + verdict.machine + ' → ' + verdict.status + (verdict.status === 'fail' ? ' — ' + verdict.problems.join(' | ') : '') + (verdict.status === 'untested' ? ' — ' + verdict.why : ''));
    for (const reading of verdict.readings ?? []) {
      const record = reading.desktopBuild === null ? 'no checkout' : 'record ' + reading.desktopBuild.record.kind + (reading.desktopBuild.record.namesThisCheckout === undefined ? '' : ' (names this checkout: ' + String(reading.desktopBuild.record.namesThisCheckout) + ')') + ', artifacts ' + JSON.stringify(reading.desktopBuild.artifacts);
      lines.push(
        '      boot ' + reading.phase + ': outcome ' + reading.outcome + ', exit ' + String(reading.exitCode) + ', ' + record +
          '; verb lines ' + JSON.stringify(reading.verbLines) +
          (reading.failure === null ? '' : '; last stderr line ' + JSON.stringify(reading.failure)),
      );
    }
  }
  return lines.join('\n');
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
    heading('k = ' + String(summary.k) + '；PTEST ' + String(summary.arrays.ptest.size) + ' 列；NTEST ' + String(summary.arrays.ntest.size) + ' 列（生成 ' + String(summary.arrays.ntest.size + summary.arrays.ntest.excludedByConstraint) + '、否定約束排除 ' + String(summary.arrays.ntest.excludedByConstraint) + '）');
    for (const [array, rows] of Object.entries(summary.judged)) {
      for (const row of rows) {
        process.stderr.write(
          '  [' + array + ' ' + row.decision + ' ' + row.machine + ' boot ' + row.judgedOn + (row.term === undefined ? '' : ' · ' + row.term) + '] ' + row.status +
            (row.status === 'fail' ? ' — ' + row.problems.join(' | ') : '') +
            (row.status === 'untested' ? ' — ' + row.why : '') + '\n',
        );
      }
    }
    heading('決策格：' + String(summary.cellsReached) + ' / ' + String(summary.cells.length) + ' 格走過');
    for (const cell of summary.cells) {
      process.stderr.write('  [' + cell.decision + ' ' + cell.cell + ' → ' + cell.expect + (cell.nextRun === null ? '' : ', 下一次 ' + cell.nextRun) + '] ' + cell.status + '\n');
      process.stderr.write(cellReading(cell) + '\n');
    }
    heading('判定答案（judgeBuildState 的四個 not-built 答案）：' + summary.answers.map(answer => answer.answer + ' ' + answer.status).join('；'));
    for (const answer of summary.answers) {
      process.stderr.write('  [' + answer.answer + ' ' + answer.machine + '] ' + answer.status + (answer.status === 'fail' ? ' — ' + answer.problems.join(' | ') : '') + '\n');
    }
    heading('結構判讀：' + summary.structural.map(row => row.claim.id + ' ' + row.status).join('；'));
    for (const row of summary.structural) {
      process.stderr.write('  [' + row.claim.id + '] ' + row.status + (row.status === 'fail' ? ' — ' + row.problems.join(' | ') : '') + '\n');
    }
    heading('這個模型仍取不到的分支（每一格都走過了）：');
    for (const branch of summary.untestedBranches) {
      process.stderr.write('  [' + branch.id + '] ' + branch.branch + '\n      — ' + branch.why + '\n');
    }
    for (const row of summary.failingRows) {
      process.stderr.write('\nfailing row:\n' + JSON.stringify(row, undefined, 2) + '\n');
    }
    for (const row of summary.untestedRows ?? []) {
      process.stderr.write('\nuntested row: ' + row.decision + ' ' + row.machine + ' — ' + (row.why ?? '') + '\n');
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
