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
 * The environment bundle (`uniterra-runtime`, manifest order 25) adds a gate in
 * front of the verb's three questions: the start must have an environment the
 * verb can take a node, a package manager and a child's variables from. So the
 * model also carries the environment's own cells (`environmentCells`, `E1`–`E4`)
 * and two machines for the two the bench can place: a start whose home has no
 * environment (the first run provisions it, the product's own lines say so, and
 * the build and the launch run in it — `E1`), and a start that is handed no
 * environment service at all, where the verb refuses by name and no build runs
 * (`E2`). The broken environment (`E3`) and the missing machine-only tool (`E4`)
 * are declined cells with their reasons: no sample field removes an environment
 * piece, and none removes a tool from the machine's PATH. `E1` launches through
 * `bin/uniterra` (`launch: 'shell'`), so its second run is also the one place the
 * shell's PATH prefix is sampled: the kernel's own line says its execPath is the
 * environment's node.
 *
 * The app-icon bundle (`uniterra-app-icon`, manifest order 27) adds one call
 * inside the launch path: before the verb takes the environment's package
 * manager it asks the profile's `uniterraAppIcon` service to stage the product's
 * icon, prints the service's own line and launches whatever the answer was — a
 * staging failure is named and never blocks the launch (`REQ-F-F1-3`; the plan
 * that stated it is archived — text in `docs/history/eras/12-the-mark-rides-the-bundle.md`, resolving at `8981edd9`). The bench's stand-in checkout carries no
 * vendored desktop (no `apps/desktop/package.json`, no installed `electron`), so
 * the staging always refuses in this flow: every boot that
 * reaches the launch carries the verb's `app-icon-unavailable:` line and still
 * launches. That is the model's `E5` cell — a fifth member of `environmentCells`
 * read on the already-built machine's own two boots (no new machine, no raised
 * budget), because it is a second claim on a sample the grid already takes, not
 * another machine. The staging's success path is not reachable with a stand-in
 * checkout and is recorded as an untested branch (`U17`); the no-service variant
 * of the same refusal is `U18`.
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

/**
 * The versions the environment bundle pins, read from the repository's own pins
 * (`.nvmrc` and `package.json`'s `packageManager`) so the model does not carry a
 * second copy of a version that can move. The runtime bundle's `pin.js` is the
 * authority; this is the same value the repository builds with, and the
 * environment's own provisioning lines are judged against it.
 */
const nodePin = readFileSync(join(repositoryRoot, '.nvmrc'), 'utf8').trim().replace(/^v/, '');
const packageManagerSpec = String(JSON.parse(readFileSync(join(repositoryRoot, 'package.json'), 'utf8')).packageManager ?? '');
const packageManagerPin = packageManagerSpec.slice(packageManagerSpec.lastIndexOf('@') + 1);
if (nodePin === '' || packageManagerPin === '') {
  throw new Error('F6 reads the environment pins from .nvmrc and package.json; one of them names no version, so the environment cells cannot be judged against the product\'s pin');
}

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
 *   per machine class, twelve in all (six cells; the `not-built` state is
 *   carried by four machines, one per judgement answer, so cell D2 is decided
 *   four ways, and by the second build-failure machine, so D3 is decided twice;
 *   plus the two environment machines E1 and E2). The icon cell E5 adds no
 *   machine: it is read on the already-built machine's sample, so the model's
 *   size — and this ceiling — stay what they were. It is a ceiling above the
 *   model's size, not an equality with it: a model that grows must be seen as a
 *   budget to raise, never as cells that quietly go untested.
 * - `modelMachines` is the number the model itself needs, so a run that takes
 *   fewer is visible as a shortfall rather than as a smaller budget.
 * - `perSampleMs` is the bench's own per-sample budget, restated so a run of
 *   this flow cannot quietly exceed it.
 * - `flowBudgetMs` bounds the whole run of this flow. A machine whose home has
 *   no environment downloads and unpacks the pinned Node and package manager on
 *   its first run (~56 MB, ~20 s measured), so the cap has room for twelve
 *   machines rather than the ten that took seconds each before the environment
 *   existed; a machine it leaves untaken is reported as skipped, never counted
 *   as a pass.
 */
export const budget = Object.freeze({
  maxSamples: 14,
  modelMachines: 12,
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
  data: 'the boot result and the verb\'s own lines: whether the launcher exited before ready, with what code, what the verb printed to stdout (build / record / launch / the app-icon success line) and stderr (its refusals, including the `app-icon-unavailable:` line an unstageable icon is named with), and what the checkout left behind (`desktopBuild`: the completion record as it is on disk, and each launch artifact\'s presence)',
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
  // The environment cells' terms. They are asserted on the two environment
  // machines and judge only what the boot's own lines say: the product's
  // provisioning/configured lines, its preflight line, the kernel's own line,
  // the launch line and the verb's output. The build child's interpreter is not
  // reported by the stand-in the bench places, so it stays an untested branch
  // (U14), not a claim this model makes from a reading it does not have.
  {
    id: 'environment-provisioned-with-the-pins',
    claim: '在一個 home 尚未帶環境的機器上，啟動會先 provision：stderr 的產品行說它把釘住的 node 與 pnpm 裝進 home（`uniterra-runtime: provisioned node <pin> at <home>/runtime/node/<pin> and pnpm <pin> at <home>/runtime/pnpm/bin/pnpm`），兩個路徑都在這個 home 裡。',
    surface: 'data',
    assertedOn: { machine: 'environment/configured', boot: 'A' },
    clause: 'PRD §3「provision the environment」列；§4 F1 正常路徑；`packages/uniterra-runtime/src/provision.js`（record 是最後一步，失敗時不留）',
  },
  {
    id: 'environment-preflight-reports-the-environment-node',
    claim: '建置前的 preflight 報告的是環境的 node：stderr 有 `uniterra-runtime: checked node <pin> and pnpm <pin> both run`，而同一 boot 的 kernel 行說它跑在機器自己的 node 上（版本與 pin 不同），所以 preflight 報的不是 kernel 的那個 node。',
    surface: 'data',
    assertedOn: { machine: 'environment/configured', boot: 'A' },
    clause: 'PRD §4 F3 正常路徑的前置＋F2「the kernel runs on whatever node the machine gives」；`provision.js` 的 `checkPieces`；`environment.js` 的 `SCRUBBED`',
    precondition: boot => {
      const kernel = stderrLine(boot, 'uniterra-runtime: this start runs on node v');
      if (kernel === undefined) return 'the boot reports no kernel node version, so "the environment\'s node rather than the machine\'s" cannot be read';
      const version = /this start runs on node v([^\s;]+)/.exec(kernel)?.[1];
      if (version === undefined) return 'the kernel line names no version: ' + JSON.stringify(kernel);
      if (version === nodePin) return 'the machine\'s node is the pinned version (' + nodePin + '), so "the environment\'s node rather than the machine\'s" is not distinguishable on this machine';
      return undefined;
    },
  },
  {
    id: 'build-runs-after-the-environment-is-ready',
    claim: '環境的 provision 與建置在同一次啟動發生：boot A 的 stderr 有 provision 的行，stdout 有 `building it from this checkout first`、`running <entry>` 與替身建置行，完成紀錄指這個 checkout、兩個產物在、退出碼 0。',
    surface: 'data',
    assertedOn: { machine: 'environment/configured', boot: 'A' },
    clause: 'REQ-F-F3-1「the build runs on the environment\'s node and package manager」；`packages/uniterra/src/desktop.js` 的 `await runtime.ready` 之後才建置',
  },
  {
    id: 'launch-runs-through-the-environment-package-manager',
    claim: '啟動命令是環境的 pnpm shim：boot A 的 `launching the desktop application (<home>/runtime/pnpm/bin/pnpm run start:desktop, …)` 行點名 home 裡的 pnpm，而不是機器 PATH 上的那一個。',
    surface: 'data',
    assertedOn: { machine: 'environment/configured', boot: 'A' },
    clause: 'REQ-F-F2-2「every child … receives the environment\'s path and variables」；`packages/uniterra/src/desktop.js` 的 `runtime.packageManager`',
  },
  {
    id: 'machine-node-and-electron-switch-do-not-stop-the-build',
    claim: '機器自己的 node 不是 pin 的版本，而 harness 的環境帶著 `ELECTRON_RUN_AS_NODE=1`：在這種機器上 boot A 仍然建置（`running <entry>`、替身建置行）並啟動（啟動行、退出碼 0），完成紀錄寫下。',
    surface: 'data',
    assertedOn: { machine: 'environment/configured', boot: 'A' },
    clause: 'PRD §4 F3 邊界行為「machine settings that make a process believe it is Electron … are removed」；`environment.js` 的 `SCRUBBED`；PRD §3「a child never inherits a machine setting …」',
    precondition: () => process.env.ELECTRON_RUN_AS_NODE === '1' ? undefined : 'the harness process does not carry ELECTRON_RUN_AS_NODE=1, so the machine did not carry the Electron switch this cell is about',
  },
  {
    id: 'configured-environment-is-read-by-the-next-start',
    claim: 'boot B 讀到同一個環境並說它是 configured（`uniterra-runtime: environment configured: node <pin> at <home>/runtime/node/<pin>, pnpm <pin> at <home>/runtime/pnpm/bin/pnpm`），這一 boot 沒有任何 fetch／provision 行；動詞說紀錄的建置在場、不建置就啟動，退出碼 0。',
    surface: 'data',
    assertedOn: { machine: 'environment/configured', boot: 'B' },
    clause: 'PRD §4 F2 正常路徑「the start reports which environment it is running」；`provision.js` 的 `ensure`（configured 的 start 完全沒有網路）',
  },
  {
    id: 'shell-hands-the-kernel-to-the-environment-node',
    claim: '第二次開機經殼層：kernel 行說它的 execPath 在 home 的環境裡（`uniterra-runtime: this start\'s kernel runs on node v<pin> (<home>/runtime/node/<pin>/bin/node)`），所以殼層的 PATH 前綴把 kernel 交到環境的 node。',
    surface: 'data',
    assertedOn: { machine: 'environment/configured', boot: 'B' },
    clause: 'REQ-F-F2-1「in every start after the provisioning one, the kernel itself runs on the environment\'s node」；`bin/uniterra` 的 PATH 前綴；`packages/uniterra-runtime/src/index.js` 的 kernel 行',
  },
  {
    id: 'environment-not-configured-refuses-by-name',
    claim: 'host 沒有交下環境服務時，動詞以 `environment-not-configured:` 開頭拒絕、說出下一個方向（flow F1）、並說沒有開視窗；這一 boot 的校驗紀錄在（所以拒絕不是校驗的）。',
    surface: 'data',
    assertedOn: { machine: 'environment/not-configured', boot: 'A' },
    clause: 'PRD §4 F3 拒絕路徑「The environment is not configured → the build never starts and the refusal names that（`environment-not-configured`, heading to F1）」；`packages/uniterra/src/desktop.js` 的 `runtime === undefined` 分支',
  },
  {
    id: 'no-build-without-an-environment',
    claim: '同一個 boot 上動詞完全沒有建置：stdout 沒有 `building it from this checkout first`、沒有 `running <entry>`、沒有替身建置行、沒有啟動行；完成紀錄 absent。',
    surface: 'data',
    assertedOn: { machine: 'environment/not-configured', boot: 'A' },
    clause: 'REQ-F-F3-1「no build runs in any other state」；`packages/uniterra/src/desktop.js`（環境檢查在建置判定之前）',
  },
  // The icon gate's terms: the verb asks the profile's `uniterraAppIcon` service
  // for the icon just before it launches. The bench's stand-in checkout has no
  // vendored desktop, so the service always refuses here; what these terms read is
  // the verb's own line for that refusal and the launch that still follows it.
  {
    id: 'app-icon-refusal-is-named',
    claim: '在已建置的機器上，動詞啟動前向 profile 的圖示服務要 stage；它的 checkout 沒有 vendored desktop，所以服務拒絕，動詞把服務的句子印成自己的一行：stderr 的 `uniterra: app-icon-unavailable: the checkout carries no vendored desktop at <checkout>/vendor/dsh-harness/apps/desktop/package.json; launching with the built-in icon`。所以圖示的失敗被**點名**（不是靜靜地用預設圖示冒充產品的），句子也說出它將用內建圖示啟動。',
    surface: 'data',
    assertedOn: { machine: 'built/not-run', boot: 'A' },
    clause: '`docs/history/eras/12-the-mark-rides-the-bundle.md` 的 `REQ-F-F1-3`「A staging failure never blocks the launch, and is named」；§8 的拒絕行「refusal — one line to the standard error: `uniterra: app-icon-unavailable: <sentence>; launching with the built-in icon`」；`packages/uniterra/src/desktop.js:114–125`（`stageAppIcon` 的兩個出口）；`packages/uniterra-app-icon/src/stage.js:98–118`（替身 checkout 沒有 vendored desktop 的那個拒絕）',
  },
  {
    id: 'icon-failure-still-launches',
    claim: '同一次開機上，圖示的拒絕沒有改變啟動決定：stdout 有 `launching the desktop application`，boot 是 `exited`、退出碼 0、沒有 failure 訊息——一個裝飾性的失敗沒有被當成啟動失敗（`REQ-F-F1-3` 的後半）。',
    surface: 'data',
    assertedOn: { machine: 'built/not-run', boot: 'A' },
    clause: '`docs/history/eras/12-the-mark-rides-the-bundle.md` §3「stage, some step cannot be done → `refuse:app-icon-unavailable` … one named line and the application launches anyway」；§4 F1 不變式「An icon failure never changes the verb\'s launch decision」；`REQ-F-F1-3`；`packages/uniterra/src/desktop.js:253`（`await stageAppIcon(…)`，其後才是 `const launcher`）',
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
    terms: {
      A: ['built-launches-without-a-build', 'app-icon-refusal-is-named', 'icon-failure-still-launches'],
      B: ['built-launches-without-a-build'],
    },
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
  {
    id: 'environment/configured',
    decision: null,
    environmentCell: 'E1',
    checkout: 'no-record',
    answer: null,
    boots: 2,
    terms: {
      A: [
        'environment-provisioned-with-the-pins',
        'environment-preflight-reports-the-environment-node',
        'build-runs-after-the-environment-is-ready',
        'launch-runs-through-the-environment-package-manager',
        'machine-node-and-electron-switch-do-not-stop-the-build',
      ],
      B: ['configured-environment-is-read-by-the-next-start', 'shell-hands-the-kernel-to-the-environment-node'],
    },
    sample: {
      id: 'f6-environment-configured',
      note:
        'F6: the environment gate\'s configured case. The machine\'s home carries no environment, so the first run provisions the pinned Node and pnpm (the bench\'s machine is fresh, and the environment bundle writes nothing outside `<home>/runtime/`), then the desktop verb builds and launches through the service. The run goes through `bin/uniterra` (`launch: shell`) because the shell\'s PATH prefix is what makes the second run\'s kernel be the environment\'s node, which the runtime bundle\'s own kernel line reports with its execPath. Both boots carry the app\'s own install phase so boot B is the home the next start finds.',
      launch: 'shell',
      args: ['desktop'],
      checkout: checkouts['no-record'],
      advance: { install: true },
    },
  },
  {
    id: 'environment/not-configured',
    decision: null,
    environmentCell: 'E2',
    checkout: 'no-record',
    answer: null,
    boots: 1,
    terms: {
      A: ['environment-not-configured-refuses-by-name', 'no-build-without-an-environment'],
      B: [],
    },
    sample: {
      id: 'f6-environment-not-configured',
      note:
        'F6: the environment gate\'s not-configured case. The profile still selects the environment bundle (the startup check must pass, or the refusal would be the check\'s), but the placed bundle has no entry file, so the loader skips it and the host supplies no `uniterraRuntime` service — the shape a host with no environment to offer presents. The desktop verb must refuse by name (`environment-not-configured`, pointing at flow F1) and must not run the build it could have run: this machine carries a checkout whose stand-in build would exit 0 and leave the artifacts, and the record must stay absent.',
      args: ['desktop'],
      set: { files: { 'uniterra-runtime': ['src/index.js'] } },
      checkout: checkouts['no-record'],
    },
  },
]);

/**
 * The environment gate's cells: the precondition in front of the verb's three
 * questions, from the same PRD flow (F3) the build half of this model judges.
 *
 * The verb's order is: locate the checkout (D5's question), then take the
 * environment service and await its readiness, then judge the build state and
 * build or launch. So an environment result decides the start on its own: it is
 * not combined with the build state the way `state × result` is (the cell is
 * singular, not a third coverage dimension), which is why `k = 2` still holds
 * and why these cells are a family beside the grid rather than rows of it.
 *
 * `E5` is the same family and a different gate: the icon step between the build
 * decision and the launch (archived text: `docs/history/eras/12-the-mark-rides-the-bundle.md`). It is not an
 * environment class and does not get a machine of its own — it is judged on the
 * already-built machine's two boots, a second claim on a sample the grid already
 * takes, because a staging failure cannot change the launch at all (it is named
 * and the launch follows). `E1` and `E2` are placed by a machine each. `E3` and
 * `E4` are cells the bench cannot place and carry their reasons instead of a
 * machine: a cell the bench cannot sample honestly is `untested` with the reason,
 * never `pass`.
 */
export const environmentCells = Object.freeze([
  {
    id: 'E1',
    environment: 'configured',
    machine: 'environment/configured',
    boots: 2,
    expect: { kind: 'launch', withBuild: true, exitCode: 0, nextRun: 'launch-without-build' },
    clause: 'PRD §4 F3 正常路徑「the desktop verb asks the environment bundle for the node, the package manager and the variables to run with」；§3「run the build」列；REQ-F-F3-1；`packages/uniterra/src/desktop.js` 的 `await runtime.ready`',
  },
  {
    id: 'E2',
    environment: 'not-configured',
    machine: 'environment/not-configured',
    boots: 1,
    expect: { kind: 'refuse', ending: 'environment-not-configured', exitCode: 1, record: 'absent', nextRun: null },
    clause: 'PRD §4 F3 拒絕路徑「The environment is not configured → the build never starts and the refusal names that（`environment-not-configured`, heading to F1）」；`packages/uniterra/src/desktop.js` 的 `runtime === undefined` 分支',
  },
  {
    id: 'E3',
    environment: 'broken',
    machine: null,
    boots: 0,
    expect: { kind: 'refuse', ending: 'environment-broken', exitCode: 1, record: 'none', nextRun: null },
    clause: 'PRD §3「start the app, environment present but broken」列；REQ-F-F2-3；`scripts/install-uniterra.mjs` 的 `judgeEnvironment`',
    why:
      'no sample field removes a piece of the environment between the boot that provisioned it and the next start: the record and the pieces are written by the boot itself into `<home>/runtime/`, and the bench\'s `set`/`advance`/`checkout` fields place packages and files only. The refusal is the install step\'s, so it is only reachable on a second start through `bin/uniterra` — a `launch: shell` machine with a mutated home the grammar cannot place. Recorded as untested (the plan\'s end-to-end run reads it by hand); not a pass.',
  },
  {
    id: 'E4',
    environment: 'machine-tool-missing',
    machine: null,
    boots: 0,
    expect: { kind: 'refuse', ending: 'machine-tool-missing', exitCode: 1, record: 'none', nextRun: null },
    clause: 'REQ-F-F3-3「a missing machine-only tool fails the build as `machine-tool-missing`, naming the tool and what it is used for」；`packages/uniterra/src/desktop.js` 的 `missingMachineTool`',
    why:
      'the probe runs `git --version` and `cc --version` with the environment\'s PATH, whose ownerless tail is the bench process\'s own PATH; no sample field removes a tool from it. The only channel is the harness process\'s environment, which every machine in the run shares — a run without `git` would turn the build cells D2–D6 into `machine-tool-missing` machines instead of sampling this one. Recorded as untested; not a pass.',
  },
  {
    id: 'E5',
    environment: 'app-icon',
    machine: 'built/not-run',
    boots: 2,
    expect: { kind: 'launch', withBuild: false, exitCode: 0, nextRun: 'launch-without-build' },
    clause: '`docs/history/eras/12-the-mark-rides-the-bundle.md` 的 `REQ-F-F1-3`「A staging failure never blocks the launch, and is named」；§3「stage, some step cannot be done」列；§4 F1 拒絕路徑；§8 的拒絕行；`packages/uniterra/src/desktop.js:253`（`await stageAppIcon(…)` 在 `const launcher` 之前）與 `:114–125`；`packages/uniterra-app-icon/src/stage.js:98–118`',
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
    branch: '啟動命令起不來：環境的 pnpm shim 不存在或無法執行，或啟動器交來的套件管理器失敗的那一支',
    surface: 'data',
    why: 'the launch command is the environment\'s package manager (`runtime.packageManager`, the `<home>/runtime/pnpm/bin/pnpm` shim the provisioning wrote), and no sample field removes it from `<home>/runtime/` or makes it unexecutable; the packaged application\'s own package-manager environment is a launcher fact the bench does not carry. The branch is the launch\'s `outcome.error` arm in `src/desktop.js`.',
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
  {
    id: 'U14',
    branch: '建置子程序的直譯器身分：build entry 真的由環境的 `<home>/runtime/node/<pin>/bin/node` 執行',
    surface: 'data',
    why: 'the build entry the bench places is a stand-in that reports that it ran, its working directory and its artifacts — it does not report `process.execPath` or `process.version`, and `testing/bench/lib/` is not this model\'s to change. So the environment cells judge the chain the boot does report (the provisioning/configured/preflight lines name the pinned node and package manager inside the home, the launch line names the environment\'s pnpm, and the build ran on the same boot) and record the build child\'s own interpreter as untested. The verb code is `src/desktop.js` (`runOnTerminal(runtime.node, …)`).',
  },
  {
    id: 'U15',
    branch: '建置子程序拿到的變數真的不含機器的 Electron／loader／套件管理器設定',
    surface: 'data',
    why: 'the machine does carry `ELECTRON_RUN_AS_NODE=1` in this run (the harness process exports it and the bench inherits it into the boot), and `environment-preflight-reports-the-environment-node` / `machine-node-and-electron-switch-do-not-stop-the-build` read that the build still ran — but the stand-in build entry does not print its environment, so "the variable is absent from the build child" is not a reading this model has. It is the runtime bundle\'s `SCRUBBED` list (`packages/uniterra-runtime/src/environment.js`) that owns the claim; A13 row 6 and the `machine-tool-missing` cell keep the reading at the level the boot shows.',
  },
  {
    id: 'U16',
    branch: 'provision 失敗的 start：下載／驗證／解包任一步失敗 → `provision-failed`，動詞以 `environment-not-configured: … is not ready (…)` 拒絕',
    surface: 'data',
    why: 'the provisioning fetch is in-process (`globalThis.fetch`), and `ensure` accepts a `fetcher` override but the launcher does not supply one; no sample field makes nodejs.org or registry.npmjs.org fail, and the bench samples one machine at a time on an online machine. The two refusal classes are F1\'s (`provision-failed`) and this model\'s E2 is the "no service" half; the "service rejected" half (`src/desktop.js`\'s `await runtime.ready` catch) is read but no machine places it.',
  },
  {
    id: 'U17',
    branch: '圖示 stage 的成功路徑：`uniterra: app-icon: <detail>`，以及被啟動的應用真的帶著產品的圖示（`REQ-F-F1-1`／`-2`）',
    surface: 'data',
    why: 'the bench places a stand-in checkout whose `vendor/dsh-harness` has a stand-in package.json, a stand-in launch script and whatever launch artifacts the sample places, but no `apps/desktop/package.json` and no installed `electron` package, so `stage()` refuses on every boot of this flow and its success line is unreachable. No sample field places a vendored desktop, an Electron template or a development application bundle. The success path (and the staged icon the first launch would carry) is measured on this machine by running the real verb (`V04`), not sampled here; the Dock / Finder icon is a presentation fact (§10 of that archived plan, quoted in `docs/history/eras/12-the-mark-rides-the-bundle.md`), which the bench cannot observe either.',
  },
  {
    id: 'U18',
    branch: '圖示服務不存在的同一個拒絕：profile 沒有 `uniterra-app-icon` 時，動詞印 `app-icon-unavailable: the profile supplies no app-icon bundle; launching with the built-in icon`',
    surface: 'data',
    why: 'the bench can express it (`set.files` names the placed package\'s `src/index.js`, the move the environment\'s E2 machine makes), but this flow places no such machine: the machine list is fixed at twelve and the icon cell E5 is read on an existing sample, which is the point of this increment — no new machine, no raised budget. So the "no service" arm of `packages/uniterra/src/desktop.js`\'s `stageAppIcon` (`icon === undefined`) is read in code and by E5\'s line shape, but no cell in this model takes it; the named refusal is the same one E5 reads, with the bundle-absent sentence.',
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
 * The environment cell with one id.
 * @param id - the cell's id, `E1`–`E5`.
 * @returns the environment cell.
 */
function environmentCellOf(id) {
  const cell = environmentCells.find(candidate => candidate.id === id);
  if (cell === undefined) throw new Error('the model has no environment cell ' + JSON.stringify(id));
  return cell;
}

/**
 * The decision-like object a machine's generated rows carry: a grid decision
 * when the machine walks one, or the environment cell it decides.
 * @param machine - one machine.
 * @returns the decision or environment cell, with `id`, `expect` and `clause`.
 */
function decisionLikeOfMachine(machine) {
  if (machine.decision !== null) return decisionOfMachine(machine);
  const cell = environmentCellOf(machine.environmentCell);
  return { id: cell.id, environment: cell.environment, expect: cell.expect, clause: cell.clause };
}

/**
 * The `cell` field of a generated row for a decision-like object: the grid cell
 * `state/result`, or `environment/<class>` for an environment cell.
 * @param decision - a decision or environment cell.
 * @returns the cell id.
 */
function cellIdOf(decision) {
  return decision.state === undefined ? 'environment/' + decision.environment : machineIdOf(decision);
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
  return {
    id: machine.sample.id,
    note: machine.sample.note,
    profile: 'uniterra',
    args: [...machine.sample.args],
    ...(machine.sample.launch === undefined ? {} : { launch: machine.sample.launch }),
    ...(machine.sample.set === undefined ? {} : { set: machine.sample.set }),
    ...(machine.sample.checkout === undefined ? {} : { checkout: machine.sample.checkout }),
    ...(machine.sample.advance === undefined ? {} : { advance: machine.sample.advance }),
  };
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
    if (machine.decision === null) {
      if (machine.environmentCell === undefined) throw new Error('the machine ' + machine.id + ' walks no decision and no environment cell');
      environmentCellOf(machine.environmentCell);
    } else {
      decisionOfMachine(machine);
    }
    for (const boot of ['A', 'B']) {
      for (const term of termsOn(machine.id, boot)) {
        if (!terms.some(candidate => candidate.id === term)) throw new Error('machine ' + machine.id + ' holds an unknown term ' + term);
      }
    }
    if (machine.boots !== 1 && machine.boots !== 2) throw new Error('machine ' + machine.id + ' names ' + String(machine.boots) + ' boots');
    if (machine.checkout === null && machine.boots !== 1) throw new Error('machine ' + machine.id + ' carries no checkout, so it has no second run to place');
  }
  for (const cell of environmentCells) {
    if (cell.machine === null) continue;
    const machine = machineOf(cell.machine);
    if (machine.environmentCell === undefined) {
      // A cell read on a sample the grid already takes (E5): it adds a claim on
      // that machine's boots, not a machine of its own, so it borrows one. It
      // cannot borrow more runs than the machine places.
      if (cell.boots > machine.boots) {
        throw new Error('the environment cell ' + cell.id + ' names ' + String(cell.boots) + ' boots but the machine it reads places ' + String(machine.boots));
      }
      continue;
    }
    if (machine.environmentCell !== cell.id) {
      throw new Error('the environment cell ' + cell.id + ' names ' + cell.machine + ', which the model says decides ' + JSON.stringify(machine.environmentCell));
    }
    if (machine.boots !== cell.boots) {
      throw new Error('the environment cell ' + cell.id + ' names ' + String(cell.boots) + ' boots but its machine places ' + String(machine.boots));
    }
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
    cell: cellIdOf(decision),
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
 * One generated row for an environment cell.
 *
 * `E1`/`E2` carry the sample of their machine and the terms the model holds on
 * its first run (the row's `negated` is the rest, as every generated row of this
 * model does). `E5` carries the sample of the machine it borrows — the same
 * already-built machine the grid samples — and is judged on that machine's own
 * boots. `E3`/`E4` have no machine: the row carries the reason instead, so the
 * array and the report say `untested` with a named reason rather than silently
 * leaving the cell out.
 * @param cell - the environment cell.
 * @param index - the row's 1-based index within the NTEST array.
 * @returns the generated row.
 */
function environmentRowOf(cell, index) {
  if (cell.machine === null) {
    return {
      array: 'ntest',
      row: index,
      environment: cell.environment,
      decision: cell.id,
      cell: 'environment/' + cell.environment,
      machine: null,
      judgedOn: null,
      sample: null,
      expect: cell.expect,
      negated: [],
      clause: cell.clause,
      why: cell.why,
    };
  }
  const machine = machineOf(cell.machine);
  const held = new Set(termsOn(machine.id, 'A'));
  return {
    array: 'ntest',
    row: index,
    environment: cell.environment,
    decision: cell.id,
    cell: 'environment/' + cell.environment,
    machine: machine.id,
    judgedOn: cell.boots === 2 ? 'A+B' : 'A',
    sample: sampleOf(machine.id),
    expect: cell.expect,
    negated: terms.filter(candidate => !held.has(candidate.id)).map(candidate => candidate.id),
    clause: cell.clause,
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
      decision: decisionLikeOfMachine(machineOf(term.assertedOn.machine)),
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
  // The environment gate's cells: the two the bench places are rows judged on
  // their own machine; the two it cannot place are rows that carry their reason
  // and are reported `untested`.
  for (const cell of environmentCells) ntest.push(environmentRowOf(cell, ntest.length + 1));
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

/** The first stderr line carrying a substring, or undefined. */
function stderrLine(boot, needle) {
  return boot.stderr.find(line => line.includes(needle));
}

/** Whether a stderr line carries a substring. */
function stderrSays(boot, needle) {
  return stderrLine(boot, needle) !== undefined;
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

/**
 * The verb's app-icon refusal line (`src/desktop.js:114–125`): the icon bundle's
 * service rejected, or the profile supplied none, and the verb names that as its
 * own line before it launches with the built-in icon.
 */
const appIconRefusalPrefix = 'uniterra: app-icon-unavailable:';

/** The tail every app-icon refusal ends with: the launch is not cancelled. */
const appIconRefusalTail = '; launching with the built-in icon';

/** The verb's app-icon refusal line on a boot, or undefined when it printed none. */
function appIconRefusalOf(boot) {
  return boot.stderr.find(line => line.startsWith(appIconRefusalPrefix));
}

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
  if (decision.id === 'E2') {
    return ['environment-not-configured:', 'this host supplies no environment', '(flow F1)', 'No desktop window was opened.'];
  }
  return [];
}

/** The markers a refusal's message must not carry: it is the branch it names, not a neighbour. */
const refusalExcludes = Object.freeze({
  D3: ['launching the desktop application', 'the desktop build exited 0', 'the desktop build could not start', 'the desktop application could not start', 'signal '],
  D4: ['launching the desktop application', 'the desktop build exited 0', 'the desktop build could not start', 'the desktop application could not start', '(exit '],
  D5: ['the desktop build failed', 'launching the desktop application', 'the desktop build could not start'],
  D6: ['launching the desktop application', 'the desktop build failed', 'the desktop build could not start'],
  E2: ['the desktop build failed', 'the desktop build exited 0', 'machine-tool-missing', 'launching the desktop application', 'the desktop build could not start'],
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
 * Judge one environment cell against its machine's sample.
 *
 * The cell's expectation is the same shape a grid decision carries, so the
 * first run and the second run are judged by the same `judgeDecision` /
 * `judgeNextRun` the grid uses — the environment gate does not get a second,
 * weaker judge. `E2` adds the one claim the refusal judge does not make for it:
 * that no build ran on the same boot (`refusalExcludes` reads the message, not
 * the build's lines). `E5` adds the app-icon claim the launch judge does not
 * make for it: that the boot carried the verb's `app-icon-unavailable:` line —
 * the staging refused and was named — and that this is still the launch the cell
 * expects (`REQ-F-F1-3`, recorded in `docs/history/eras/12-the-mark-rides-the-bundle.md`).
 * @param cell - the environment cell.
 * @param sample - the bench result of the cell's machine.
 * @returns the problems found; empty means the cell held.
 */
export function judgeEnvironmentCell(cell, sample) {
  const problems = [];
  const decisionLike = { id: cell.id, expect: cell.expect, clause: cell.clause };
  const bootA = sample.boots[0];
  if (bootA === undefined) return ['the sample carries no boot A'];
  problems.push(...judgeDecision(decisionLike, bootA, sample));
  if (cell.boots === 2) {
    if (sample.boots.length < 2) {
      problems.push('the machine places two runs but the sample carries ' + String(sample.boots.length));
    } else {
      problems.push(...judgeNextRun(decisionLike, sample.boots[1], sample));
    }
  }
  if (cell.id === 'E2') {
    for (const [what, marker] of [['the build tail', buildingLine], ['the build entry spawn', runningPrefix], ['the stand-in build entry', buildEntryLine], ['the launch', launchLine]]) {
      if (stdoutSays(bootA, marker)) {
        problems.push('the environment refusal still shows ' + what + ': ' + JSON.stringify(bootA.stdout.filter(line => line.startsWith('uniterra'))));
      }
    }
  }
  if (cell.id === 'E5') {
    // Every run the cell is judged on must carry the named refusal: the icon is
    // staged before each launch, and the launch is not cancelled by its answer.
    const boots = cell.boots === 2 && sample.boots.length > 1 ? [sample.boots[0], sample.boots[1]] : [bootA];
    for (const boot of boots) {
      const line = appIconRefusalOf(boot);
      if (line === undefined) {
        problems.push('the boot ' + String(boot.phase) + ' carries no `app-icon-unavailable:` line: ' + JSON.stringify(boot.stderr.filter(candidate => candidate.startsWith('uniterra'))));
        continue;
      }
      if (!line.includes(appIconRefusalTail)) {
        problems.push('the boot ' + String(boot.phase) + ' names an app-icon failure but does not say the application launches with the built-in icon: ' + JSON.stringify(line));
      }
    }
  }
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
  // The environment cells' terms. Each one reads only lines the boot carries:
  // the product's own provisioning/configured/preflight/kernel lines, the
  // verb's output and the record. The build child's interpreter is not reported
  // by the stand-in, so no term claims to have read it (U14).
  'environment-provisioned-with-the-pins': (boot, sample) => {
    const problems = [];
    const home = sample.machine.home;
    const line = stderrLine(boot, 'uniterra-runtime: provisioned node ');
    if (line === undefined) {
      problems.push('the boot reports no provisioning line: ' + JSON.stringify(boot.stderr.filter(candidate => candidate.startsWith('uniterra-runtime:'))));
      return problems;
    }
    const nodeAt = home + '/runtime/node/' + nodePin;
    const pnpmAt = home + '/runtime/pnpm/bin/pnpm';
    if (!line.includes('provisioned node ' + nodePin + ' at ' + nodeAt)) {
      problems.push('the provisioning line does not name the pinned node at this home: ' + JSON.stringify(line));
    }
    if (!line.includes('and pnpm ' + packageManagerPin + ' at ' + pnpmAt)) {
      problems.push('the provisioning line does not name the pinned package manager at this home: ' + JSON.stringify(line));
    }
    if (!stderrSays(boot, 'uniterra-runtime: checked node ' + nodePin + ' and pnpm ' + packageManagerPin + ' both run')) {
      problems.push('the boot reports no preflight line saying the pinned node and pnpm both run: ' + JSON.stringify(boot.stderr.filter(candidate => candidate.startsWith('uniterra-runtime:'))));
    }
    return problems;
  },
  'environment-preflight-reports-the-environment-node': boot => {
    const problems = [];
    if (!stderrSays(boot, 'uniterra-runtime: checked node ' + nodePin + ' and pnpm ' + packageManagerPin + ' both run')) {
      problems.push('the preflight line does not report the environment\'s node and package manager: ' + JSON.stringify(boot.stderr.filter(candidate => candidate.startsWith('uniterra-runtime:'))));
    }
    if (stderrLine(boot, 'uniterra-runtime: this start runs on node v') === undefined) {
      problems.push('the boot reports no line saying which node the start itself runs on: ' + JSON.stringify(boot.stderr.filter(candidate => candidate.startsWith('uniterra-runtime:'))));
    }
    return problems;
  },
  'build-runs-after-the-environment-is-ready': (boot, sample) => {
    const problems = [];
    if (!stderrSays(boot, 'uniterra-runtime: provisioned node ' + nodePin)) {
      problems.push('the build ran on a boot that reports no provisioning of the pinned node: ' + JSON.stringify(boot.stderr.filter(candidate => candidate.startsWith('uniterra-runtime:'))));
    }
    const buildAt = stdoutIndex(boot, buildingLine);
    const runningAt = stdoutIndex(boot, runningPrefix);
    const launchAt = stdoutIndex(boot, launchLine);
    if (buildAt === -1) problems.push('the verb did not enter the build: no ' + JSON.stringify(buildingLine) + ' line');
    if (runningAt === -1) problems.push('the verb did not spawn the build entry: no `running <entry>` line');
    else if (sample.checkout !== null && !boot.stdout[runningAt].includes(sample.checkout.buildEntry)) {
      problems.push('the `running` line does not name this machine\'s build entry: ' + JSON.stringify(boot.stdout[runningAt]));
    }
    if (launchAt === -1) problems.push('the verb did not reach the launch');
    if (buildAt !== -1 && launchAt !== -1 && buildAt > launchAt) problems.push('the launch came before the build');
    if (!stdoutSays(boot, buildEntryLine)) problems.push('the stand-in build entry did not run, so the build step is not what the boot shows');
    if (!recordNamesThisCheckout(boot)) problems.push('the build left no completed-build record naming this checkout: ' + JSON.stringify(recordOf(boot)));
    if (!bothArtifactsPresent(boot)) problems.push('the two launch artifacts are not both on disk after the build: ' + JSON.stringify(artifactsOf(boot)));
    if (boot.exitCode !== 0) problems.push('the start ended with ' + JSON.stringify(boot.exitCode) + ', not 0');
    return problems;
  },
  'launch-runs-through-the-environment-package-manager': (boot, sample) => {
    const at = stdoutIndex(boot, launchLine);
    if (at === -1) return ['the verb did not reach the launch: no ' + JSON.stringify(launchLine + ' …') + ' line'];
    const expected = sample.machine.home + '/runtime/pnpm/bin/pnpm';
    if (!boot.stdout[at].includes(expected)) {
      return ['the launch line does not name the environment\'s pnpm (' + expected + '): ' + JSON.stringify(boot.stdout[at])];
    }
    return [];
  },
  'machine-node-and-electron-switch-do-not-stop-the-build': boot => {
    const problems = [];
    const kernel = stderrLine(boot, 'uniterra-runtime: this start runs on node v');
    if (kernel === undefined) problems.push('the boot reports no line saying which node the start itself runs on: ' + JSON.stringify(boot.stderr.filter(candidate => candidate.startsWith('uniterra-runtime:'))));
    if (!stdoutSays(boot, runningPrefix)) problems.push('the machine\'s node was the start\'s node, but the verb never spawned the build entry');
    if (!stdoutSays(boot, buildEntryLine)) problems.push('the stand-in build entry did not run on this machine');
    if (!recordNamesThisCheckout(boot)) problems.push('the build left no completed-build record naming this checkout: ' + JSON.stringify(recordOf(boot)));
    if (!stdoutSays(boot, launchLine)) problems.push('the verb did not reach the launch on this machine');
    if (boot.exitCode !== 0) problems.push('the start ended with ' + JSON.stringify(boot.exitCode) + ', not 0');
    return problems;
  },
  'configured-environment-is-read-by-the-next-start': (boot, sample) => {
    const problems = [];
    const home = sample.machine.home;
    const configured = stderrLine(boot, 'uniterra-runtime: environment configured: node ');
    if (configured === undefined) {
      problems.push('the boot reports no configured-environment line: ' + JSON.stringify(boot.stderr.filter(candidate => candidate.startsWith('uniterra-runtime:'))));
    } else {
      if (!configured.includes('node ' + nodePin + ' at ' + home + '/runtime/node/' + nodePin)) {
        problems.push('the configured line does not name the pinned node at this home: ' + JSON.stringify(configured));
      }
      if (!configured.includes('pnpm ' + packageManagerPin + ' at ' + home + '/runtime/pnpm/bin/pnpm')) {
        problems.push('the configured line does not name the pinned package manager at this home: ' + JSON.stringify(configured));
      }
    }
    for (const marker of ['uniterra-runtime: fetching ', 'uniterra-runtime: fetched ', 'uniterra-runtime: provisioned ', 'uniterra-runtime: unpacked ']) {
      if (stderrSays(boot, marker)) problems.push('a configured start still names ' + JSON.stringify(marker) + ', so it did not simply read the environment: ' + JSON.stringify(boot.stderr.filter(candidate => candidate.startsWith('uniterra-runtime:'))));
    }
    if (!stdoutSays(boot, 'is present; launching it without a build')) problems.push('the next run does not say the recorded build is present and is launched without a build: ' + JSON.stringify(boot.stdout));
    if (stdoutSays(boot, buildingLine) || stdoutSays(boot, runningPrefix)) problems.push('the next run built again instead of using the record');
    if (!stdoutSays(boot, launchLine)) problems.push('the next run did not reach the launch');
    if (boot.exitCode !== 0) problems.push('the next run ended with ' + JSON.stringify(boot.exitCode) + ', not 0');
    return problems;
  },
  'shell-hands-the-kernel-to-the-environment-node': boot => {
    const line = stderrLine(boot, "uniterra-runtime: this start's kernel runs on node ");
    if (line === undefined) return ['the boot reports no kernel line: ' + JSON.stringify(boot.stderr.filter(candidate => candidate.startsWith('uniterra-runtime:')))];
    const problems = [];
    if (!line.includes('node v' + nodePin + ' (')) problems.push('the kernel line does not report the pinned node version: ' + JSON.stringify(line));
    const exec = /\((\/[^)]+)\)/.exec(line)?.[1];
    if (exec === undefined) problems.push('the kernel line names no execPath: ' + JSON.stringify(line));
    else if (!exec.endsWith('/runtime/node/' + nodePin + '/bin/node')) problems.push('the kernel\'s execPath is not the environment\'s node inside the home: ' + JSON.stringify(exec));
    return problems;
  },
  'environment-not-configured-refuses-by-name': boot => {
    const problems = [];
    const message = messageOf(boot);
    if (!message.startsWith('uniterra: environment-not-configured:')) {
      problems.push('the refusal is not the verb\'s environment-not-configured line: ' + JSON.stringify(message));
    }
    for (const marker of ['this host supplies no environment', '(flow F1)', 'No desktop window was opened.']) {
      if (!message.includes(marker)) problems.push('the refusal does not carry ' + JSON.stringify(marker) + ': ' + JSON.stringify(message));
    }
    if (boot.manager.kind !== 'record') {
      problems.push('the boot left no startup-check record, so the refusal may be the check\'s: ' + JSON.stringify(boot.manager.why ?? boot.manager.kind));
    }
    return problems;
  },
  'no-build-without-an-environment': boot => {
    const problems = [];
    for (const [what, marker] of [['the build tail', buildingLine], ['the build entry spawn', runningPrefix], ['the stand-in build entry', buildEntryLine], ['the launch', launchLine]]) {
      if (stdoutSays(boot, marker)) {
        problems.push('a start with no environment still shows ' + what + ': ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra'))));
      }
    }
    const record = recordOf(boot);
    if (record === null || record.kind !== 'absent') problems.push('a build that never ran left a completed-build record: ' + JSON.stringify(record));
    return problems;
  },
  // The icon gate's terms, read on the boot that carries the launch. Both read
  // the same boot the D1 cell launches on: the staging's refusal line and the
  // launch that follows it.
  'app-icon-refusal-is-named': (boot, sample) => {
    const problems = [];
    const line = appIconRefusalOf(boot);
    if (line === undefined) {
      problems.push('the boot carries no `app-icon-unavailable:` line: ' + JSON.stringify(boot.stderr.filter(candidate => candidate.startsWith('uniterra'))));
      return problems;
    }
    if (!line.includes(appIconRefusalTail)) {
      problems.push('the app-icon refusal does not say the application launches with the built-in icon: ' + JSON.stringify(line));
    }
    if (sample.checkout !== null) {
      const desktopManifest = join(sample.checkout.vendoredRoot, 'apps', 'desktop', 'package.json');
      const expected = 'the checkout carries no vendored desktop at ' + desktopManifest;
      if (!line.includes(expected)) {
        problems.push('the app-icon refusal is not the staging\'s sentence for this machine\'s checkout (' + expected + '): ' + JSON.stringify(line));
      }
    }
    return problems;
  },
  'icon-failure-still-launches': boot => {
    const problems = [];
    if (appIconRefusalOf(boot) === undefined) problems.push('the boot carries no app-icon refusal, so this is not the failed-staging reading');
    if (!stdoutSays(boot, launchLine)) problems.push('the verb did not launch after the app-icon refusal: stdout ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:'))));
    if (boot.outcome !== 'exited') problems.push('the start reports ' + JSON.stringify(boot.outcome) + ' after an app-icon refusal, not the `exited` a launch-and-exit start is');
    if (boot.failure !== null) problems.push('the app-icon refusal was reported as a failed start: ' + JSON.stringify(boot.failure.message));
    if (boot.exitCode !== 0) problems.push('the start ended with ' + JSON.stringify(boot.exitCode) + ', not with the launched application\'s code 0');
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
    runtimeLines: boot.stderr.filter(line => line.startsWith('uniterra-runtime:')),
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
    if (row.machine === null) {
      judged.push({ ...row, status: 'untested', why: row.why ?? 'the model places no machine for this cell' });
      continue;
    }
    const sample = samples.get(row.machine);
    if (sample === undefined) {
      judged.push({ ...row, status: 'untested', why: skippedWhy(row.machine, skipped) });
      continue;
    }
    const problems = [];
    const observed = [];
    if (row.environment !== undefined) {
      problems.push(...judgeEnvironmentCell(environmentCellOf(row.decision), sample));
      observed.push(...sample.boots.map(evidenceOf));
    } else if (row.term !== undefined) {
      const boot = bootOf(sample, row.judgedOn);
      if (boot === undefined) {
        judged.push({ ...row, status: 'untested', why: 'the sample carries no boot ' + row.judgedOn });
        continue;
      }
      const term = terms.find(candidate => candidate.id === row.term);
      const precondition = term.precondition === undefined ? undefined : term.precondition(boot, sample);
      if (precondition !== undefined) {
        judged.push({ ...row, status: 'untested', why: precondition });
        continue;
      }
      problems.push(...judgeTerm(row.term, boot, sample));
      observed.push(evidenceOf(boot));
    } else {
      const decision = decisionOfId(row.decision);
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
    generated: 'strength-2 covering array over the reachable (build state × build result) cells, under the negation constraint (the fully positive cell is left to PTEST); each row is judged on the cell\'s first run and on its second run, then the environment gate\'s and the icon gate\'s rows: E1 and E2 are judged on their machine, E3 and E4 carry their reason and are reported untested, and E5 is judged on the already-built machine\'s own boots (no new sample)',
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
    machines: machines.map(machine => ({ id: machine.id, decision: machine.decision, environmentCell: machine.environmentCell ?? null, checkout: machine.checkout, answer: machine.answer, boots: machine.boots })),
    judgementAnswers: generated.answers,
    stateClasses,
    resultClasses,
    decisions,
    environmentCells,
    unreachableCells,
    closedCells,
    untestedBranches,
    structuralClaims,
    samples: [],
    unsampledMachines: [],
    judged: { ptest: [], ntest: [] },
    answers: [],
    cells: [],
    environmentCellVerdicts: [],
    failingRows: [],
    exitCode: 0,
  };
  summary.structural = judgeStructural();
  if (options.generateOnly === true) {
    summary.generatedOnly = true;
    process.stdout.write(JSON.stringify(summary, undefined, 2) + '\n');
    return summary;
  }

  const wanted = [...new Set([...generated.ptest, ...generated.ntest].map(row => row.machine).filter(machine => machine !== null))];
  const { samples, skipped } = await takeMachines(wanted, deadline);
  summary.unsampledMachines = skipped;
  for (const machine of machines) {
    const sample = samples.get(machine.id);
    if (sample === undefined) continue;
    summary.samples.push({
      machine: machine.id,
      decision: machine.decision,
      environmentCell: machine.environmentCell ?? null,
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

  // The environment gate: each cell decided on its machine, or reported untested
  // with the reason the model gives for having no machine.
  summary.environmentCellVerdicts = environmentCells.map(cell => {
    if (cell.machine === null) {
      return {
        decision: cell.id,
        cell: 'environment/' + cell.environment,
        expect: cell.expect.kind,
        status: 'untested',
        why: cell.why,
        machine: null,
        clause: cell.clause,
      };
    }
    const sample = samples.get(cell.machine);
    if (sample === undefined) {
      return {
        decision: cell.id,
        cell: 'environment/' + cell.environment,
        expect: cell.expect.kind,
        status: 'untested',
        why: skippedWhy(cell.machine, skipped),
        machine: cell.machine,
        clause: cell.clause,
      };
    }
    const problems = judgeEnvironmentCell(cell, sample);
    return {
      decision: cell.id,
      cell: 'environment/' + cell.environment,
      expect: cell.expect.kind,
      nextRun: cell.expect.nextRun,
      status: problems.length === 0 ? 'pass' : 'fail',
      ...(problems.length === 0 ? {} : { problems }),
      machine: cell.machine,
      readings: sample.boots.map(evidenceOf),
      clause: cell.clause,
    };
  });
  summary.environmentCellsReached = summary.environmentCellVerdicts.filter(cell => cell.status === 'pass').length;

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
  const failureRows = [...summary.judged.ptest, ...summary.judged.ntest, ...summary.cells, ...summary.environmentCellVerdicts, ...summary.answers, ...summary.structural];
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
    heading('環境與圖示的格：' + summary.environmentCellVerdicts.map(cell => cell.decision + ' ' + cell.status).join('；'));
    for (const cell of summary.environmentCellVerdicts) {
      process.stderr.write(
        '  [' + cell.decision + ' ' + cell.cell + ' → ' + cell.expect + (cell.nextRun === undefined || cell.nextRun === null ? '' : ', 下一次 ' + cell.nextRun) + '] ' + cell.status +
          (cell.status === 'fail' ? ' — ' + cell.problems.join(' | ') : '') +
          (cell.status === 'untested' ? ' — ' + cell.why : '') + '\n',
      );
      for (const reading of cell.readings ?? []) {
        process.stderr.write(
          '      boot ' + reading.phase + ': outcome ' + reading.outcome + ', exit ' + String(reading.exitCode) + ', runtime ' + JSON.stringify(reading.runtimeLines) + ', verb ' + JSON.stringify(reading.verbLines) + '\n',
        );
      }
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
