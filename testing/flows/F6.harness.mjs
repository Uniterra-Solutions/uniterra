#!/usr/bin/env node
/**
 * F6 — 使用者發佈、安裝並開啟桌面應用: the flow's decision model and the harness
 * that takes the machines it needs.
 *
 * The product's `desktop` verb now publishes the checkout's application, installs
 * it where macOS opens it from, and opens the copy (or, as `install-app`, stops
 * before opening). The model below describes that verb, not the build-and-launch
 * verb it replaced:
 *
 *   - `stateClasses` are what the publication record decides: a machine whose
 *     application is `published` (the record names this checkout, the shell
 *     digest matches, and the bundle is on disk), an `unpublished` one that must
 *     build and/or package, and a machine with `no-checkout`;
 *   - `resultClasses` are how the publication step ends: `not-run` (already
 *     published), `packaged`, `build-failed`, `package-failed` and
 *     `icon-unavailable`;
 *   - `decisions` are the reachable cells of that product; `unreachableCells`
 *     are the combinations the code makes impossible;
 *   - `judgementAnswers` name the answers of `judgeAppState` — what makes a
 *     machine "not published" — with the machine that isolates the sampled ones;
 *   - `gateCells` are the single-condition gates after publication: the
 *     environment, the installed copy (missing, current, another publication,
 *     foreign), the open command and the `install-app` verb;
 *   - `machines` are the 16 machines this flow samples; each checkout machine
 *     takes two boots (the first run and the next one after the app's install
 *     phase), except the machines whose condition cannot change between runs.
 *
 * The model is transcribed from the archived desktop-application plan
 * (`docs/history/eras/14-the-product-is-an-application.md`, decisions `D061`–`D070`
 * and the requirements table; the plan itself resolves at `2580ae01`),
 * and from the changed verb (`packages/uniterra/src/desktop.js`,
 * `publish.js`, `install-app.js`, `app-record.js`, `bundle.js`,
 * `repository.js`). `testing/flows/F6.md` holds the same tables as prose.
 *
 * What the model can and cannot judge is stated as data: `surfaces` names the
 * three faces, and `untestedBranches` names every branch no machine in this flow
 * can place (the real electron-builder run, a signature check, a rendered
 * window, the other publication answers, the install command's own spawn
 * failures) with the reason. A green run is not a claim that those branches were
 * observed; the harness prints the list on every run.
 *
 *   node testing/flows/F6.harness.mjs               # generate, sample, judge
 *   node testing/flows/F6.harness.mjs --generate-only
 *
 * `k = 2`: the longest conjunction is one cell — the publication state
 * (`published` / `unpublished` / `no-checkout`) ∧ how the publication step ended
 * (`not-run` / `packaged` / `build-failed` / `package-failed` /
 * `icon-unavailable`). The installed copy and the open command are gates after
 * that decision, not a third coverage dimension, and the publication record's
 * seven answers are refinements of one class value, walked on the machines that
 * take them.
 */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BenchFault, limits, takeSample } from '../bench/index.mjs';
import { membersOf, readBundledManifest } from '../bench/lib/bundled-manifest.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(here, '..', '..');
const generatedRoot = join(repositoryRoot, 'testing', 'generated');

/** The delivery's version, which the packaged line names before the bundle's (`D-3`). */
const productVersion = JSON.parse(readFileSync(join(repositoryRoot, 'packages', 'uniterra', 'package.json'), 'utf8')).version;

/** The strength of the covering array; the longest conjunction in this model is a pair. */
export const k = 2;

if (k < 2) {
  throw new Error('F6 models a conjunction of two classes (publication state ∧ publication result), so the covering array cannot be weaker than k = 2');
}

/**
 * The harness budget, written here at the entry point and nowhere else.
 *
 * - `maxSamples` is a ceiling above the model's 16 machines: the publication and
 *   install cells that can be walked twice, the two row-never-applies machines,
 *   the broken environment, the foreign copy, the failed open and install-app.
 *   It is a budget with headroom, never an equality with the model.
 * - `modelMachines` is what the model itself needs, so a shortfall is visible.
 * - `perSampleMs` restates the bench's own ceiling; it never raises it.
 * - `flowBudgetMs` bounds the whole run. Sixteen machines each provision the
 *   pinned environment on their first boot (~5–7 s measured) and the packaging
 *   and install steps add a few seconds each, so the cap has room for them.
 */
export const budget = Object.freeze({
  maxSamples: 18,
  modelMachines: 16,
  perSampleMs: limits.sampleBudgetMs,
  flowBudgetMs: 12 * 60 * 1000,
});

if (budget.maxSamples <= budget.modelMachines) {
  throw new Error('the flow budget must leave room above the model: maxSamples ' + String(budget.maxSamples) + ' is not above modelMachines ' + String(budget.modelMachines));
}

/** Where the model's surfaces stop. */
export const surfaces = Object.freeze({
  data:
    'the boot result and the verb\'s own lines: whether the launcher exited before ready and with what code; what the verb printed to stdout (the publication answer, the build and packaging steps, the packaged version and path, the install and open lines, the `install-app` line) and to stderr (its refusals and the legacy-bundle notes); the two completion records as they are on disk (`desktopBuild` and `desktopApp.record`); the published and installed bundles\' own Info.plist identifiers; the packaging stand-in\'s report of its arguments, working directory, interpreter, environment and brand; and the stand-in `open`\'s call line',
  structural: 'the generated profile the Electron application boots (`profiles/desktop/package.json`) against the bundled manifest, read through the bench\'s own manifest reader',
  presentation: 'the desktop window itself and the application the installed copy opens: the bench renders no window, and both the packaging run and `open` are stand-ins (A13 row 1)',
});

/**
 * The model's terms: one atomic claim each, with the clause it comes from and
 * the machine and boot it is asserted on.
 */
export const terms = Object.freeze([
  {
    id: 'no-checkout-refused',
    claim: '在沒有 checkout 的機器上，`desktop` 動詞拒絕：啟動失敗，動詞自己的句子說找不到攜帶 `scripts/build-vendored-dsh.mjs` 的 checkout，沒有發佈任何應用。',
    surface: 'data',
    assertedOn: { machine: 'no-checkout/not-run', boot: 'A' },
    clause: 'PRD §4 F1 拒絕路徑的第一個前提（沒有原始碼可建）；`packages/uniterra/src/desktop.js:251–257`',
  },
  {
    id: 'no-checkout-says-why',
    claim: '拒絕句點名它要找的建置入口、它搜尋的起點（bundle 與 installation 的 anchor），並說 `there is nothing to build the desktop from`。',
    surface: 'data',
    assertedOn: { machine: 'no-checkout/not-run', boot: 'A' },
    clause: 'PRD §4 F1 的「and the refusal names that」；`packages/uniterra/src/desktop.js:253`',
  },
  {
    id: 'nothing-published-without-a-checkout',
    claim: '同一次啟動沒有建置、打包、安裝或開啟：stdout 沒有 `building it from this checkout first`、`running <entry>`、`uniterra-desktop-package:`、`packaged uniterra`、`installing it`、`installed ` 或 `opened ` 行。',
    surface: 'data',
    assertedOn: { machine: 'no-checkout/not-run', boot: 'A' },
    clause: 'PRD §4 F1 拒絕路徑「installs nothing」；`packages/uniterra/src/desktop.js:251–257`',
  },
  {
    id: 'check-ran-before-the-verb',
    claim: '拒絕發生在校驗之後：這一 boot 留下校驗者寫的紀錄（`uniterra.startupCheck`），成員數等於清單為該 profile 宣告的數，且失敗句是 CLI 自己的 `uniterra: …`。',
    surface: 'data',
    assertedOn: { machine: 'no-checkout/not-run', boot: 'A' },
    clause: 'REQ-A-J-2（校驗在載入順序最前）；`manifests/bundled.json` 的成員順序',
  },
  {
    id: 'published-record-absent-repackages',
    claim: '沒有發佈紀錄時，動詞說 `no published application is recorded at <recordPath>`，並在同一句的尾巴說 `; packaging it from this checkout first`——判定與接著打包是同一個產品句子。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/packaged', boot: 'A' },
    clause: '`packages/uniterra/src/app-record.js:180`；`packages/uniterra/src/desktop.js:274–275`',
  },
  {
    id: 'stale-shell-repackages',
    claim: '紀錄在、但它記的 shell 摘要與這個 checkout 的 `apps/desktop/lib/main.js` 不同時，動詞說它 `was packaged from another build of this shell` 並重新打包；建置紀錄在，所以建置跳過（`using it without a build`），打包與安裝重跑。',
    surface: 'data',
    assertedOn: { machine: 'published/stale-shell', boot: 'A' },
    clause: '`packages/uniterra/src/app-record.js:189–191`；`packages/uniterra/src/desktop.js:200`、`:273–275`',
  },
  {
    id: 'published-machine-skips-packaging',
    claim: '已發佈且已安裝的機器上，動詞說紀錄的應用在場（`is present (<version>); using it without packaging`），不建置、不打包、不安裝，並說 `the application is installed at <dest>; using it`。',
    surface: 'data',
    assertedOn: { machine: 'published/installed', boot: 'A' },
    clause: 'PRD §4 F1「a current published application exists → application (skipped, not an error)」；`packages/uniterra/src/desktop.js:272–273`、`:293–295`',
  },
  {
    id: 'opens-the-installed-copy',
    claim: '已安裝的機器上，動詞以 `opened <dest>` 結束，boot 是 `exited`、退出碼 0、沒有 failure 訊息；替身 `open` 的呼叫紀錄說它被呼叫在 `<dest>`，所以開的是安裝的那一份。',
    surface: 'data',
    assertedOn: { machine: 'published/installed', boot: 'A' },
    clause: 'PRD §3「open → exactly one instance」；`packages/uniterra/src/desktop.js:330–347`；`openApplication` `:175–179`',
  },
  {
    id: 'second-run-after-publication-opens',
    claim: '同一台機器經過應用的安裝階段後，下一次執行說 `using it without packaging` 與 `using it`，不建置、不打包、不安裝，直接 `opened`；應用紀錄仍指這個 checkout 與這個安裝路徑。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/packaged', boot: 'B' },
    clause: 'PRD §4 F1「the owner opens it again → apply (skipped, not an error)」；`packages/uniterra/src/desktop.js:272–273`、`:293–295`',
  },
  {
    id: 'build-runs-before-packaging',
    claim: '未建置的機器上，動詞先建置再打包：stdout 的 `building it from this checkout first` 與 `running <entry>` 都在 `uniterra-desktop-package:` 行之前，而建置入口自己的行說它真的跑了。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/packaged', boot: 'A' },
    clause: 'PRD §4 F1 正常路徑「the desktop is built from the installed source; the build is packaged」；`packages/uniterra/src/desktop.js:275–299`；`packages/uniterra/src/publish.js:102–106`',
  },
  {
    id: 'build-records-the-completion',
    claim: '建置成功後，動詞在 `<home>/uniterra/desktop-build.json` 留下一筆完成紀錄（schema 1、`repository` 等於這台機器的 checkout），兩個建置產物都在磁碟上。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/packaged', boot: 'A' },
    clause: '`packages/uniterra/src/desktop.js:213–227`；`packages/uniterra/src/build-state.js` 的 `writeBuildRecord`',
  },
  {
    id: 'build-runs-on-the-environment-node',
    claim: '建置子程序真的由環境的 node 執行：替身建置入口報的 `process.execPath` 在 `<home>/runtime/node/<pin>/` 裡，且它收到的 `ELECTRON_RUN_AS_NODE` 已被 scrub 成空字串。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/packaged', boot: 'A' },
    clause: 'PRD §4 F1「the build runs on the environment\'s node」；`packages/uniterra/src/desktop.js:208`；`packages/uniterra-runtime/src/environment.js` 的 `SCRUBBED`',
  },
  {
    id: 'packaging-runs-in-the-environment',
    claim: '打包子程序經環境的套件管理器跑：替身打包入口報的 node 在 `<home>/runtime/node/<pin>/`、`npm_config_store_dir` 是 `<home>/runtime/store`、PATH 含 `<home>/runtime/bin`，而它的 `cwd` 是 checkout 的 `vendor/dsh-harness/apps/desktop`，參數是 `scripts/package-target.ts <target> --dir --unsigned`。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/packaged', boot: 'A' },
    clause: 'PRD §4 F1「the build is packaged」；REQ-F-F3-1；`packages/uniterra/src/publish.js:101–106`；`packages/uniterra-runtime/src/environment.js`',
  },
  {
    id: 'packaging-is-branded',
    claim: '打包子程序收到產品的品牌：`DSH_DESKTOP_BRAND_PRODUCT_NAME=uniterra`、`DSH_DESKTOP_BRAND_APP_ID=com.uniterra.desktop`，而 `DSH_DESKTOP_BRAND_ICON` 指到一個真的存在的檔案。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/packaged', boot: 'A' },
    clause: 'PRD §4 F1「under the product\'s name and mark」；`packages/uniterra/src/brand.js:52–60`；`packages/uniterra-app-icon/src/assets.js:22–26`',
  },
  {
    id: 'publication-records-the-application',
    claim: '打包成功後，`<home>/uniterra/desktop-app.json` 是一筆可讀的紀錄：`productName` 是 `uniterra`、`identifier` 是 `com.uniterra.desktop`、`repository` 是這個 checkout、`appPath` 是打包產物的路徑、`version` 是 bundle 的版本，而 `shellDigest` 等於 `apps/desktop/lib/main.js` 的 SHA-256。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/packaged', boot: 'A' },
    clause: 'PRD §4 F1「the package is installed … registered」的前一步；`packages/uniterra/src/publish.js:113–142`；`packages/uniterra/src/app-record.js:178–199`；`packages/uniterra/src/bundle.js:83–89`',
  },
  {
    id: 'installs-what-it-packaged',
    claim: '打包之後動詞安裝：stdout 有 `no application is installed at <dest>` 的尾巴 `; installing it` 與 `installed <dest>`；安裝後紀錄的 `installedPath` 是 `<dest>`、`installedFrom` 等於 `publishedAt`，而 `<dest>` 的 Info.plist 說 `com.uniterra.desktop`。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/packaged', boot: 'A' },
    clause: 'PRD §3「publish → an application exists in the owner\'s Applications folder」；`packages/uniterra/src/desktop.js:296–305`；`packages/uniterra/src/install-app.js:116–143`',
  },
  {
    id: 'foreign-development-bundle-kept',
    claim: '安裝時只移除識別碼是本產品 development 前綴的 `Harness Dev.app`；一個識別碼是 `com.example.other` 的同名 bundle 被留下，動詞的 stderr 說 `left <path> alone: it is com.example.other`。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/packaged', boot: 'A' },
    clause: 'PRD §3「uninstall … a foreign application is untouched」的安裝側；`packages/uniterra/src/install-app.js:176–195`；`packages/uniterra/src/brand.js:39–42`',
  },
  {
    id: 'build-failure-refuses',
    claim: '建置以非零退出結束時，動詞不打包也不安裝：失敗句點名建置入口與它的結束方式（`the desktop build failed (exit 1)`）、說沒有發佈任何應用，並說下一次會重建。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/build-failed', boot: 'A' },
    clause: 'PRD §4 F1 拒絕路徑「`build-failed` refuses … installs nothing」；`packages/uniterra/src/desktop.js:216–221`',
  },
  {
    id: 'build-failure-is-not-recorded',
    claim: '失敗的建置不留下發佈紀錄：boot A 之後 `<home>/uniterra/desktop-app.json` 仍不存在，所以下一次執行沒有東西可以誤認為已發佈。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/build-failed', boot: 'A' },
    clause: 'PRD §4 F1「leaves no record a later run would trust」；`packages/uniterra/src/desktop.js:216–221`；`packages/uniterra/src/publish.js` 只在打包成功後寫紀錄',
  },
  {
    id: 'next-run-after-build-failure-builds-again',
    claim: '失敗之後的 boot B 重新建置：stdout 再次有建置行與 `running <entry>`，沒有打包行、安裝行或開啟行，應用紀錄仍然 absent。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/build-failed', boot: 'B' },
    clause: 'PRD §4 F1 的「leaves no record a later run would trust」；`packages/uniterra/src/desktop.js:216–221`',
  },
  {
    id: 'package-failure-refuses',
    claim: '打包命令以非零退出結束時，動詞不安裝也不開啟：失敗句是 `package-failed: the packaging run ended with exit 1`、說沒有安裝任何應用；應用紀錄 absent。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/package-failed', boot: 'A' },
    clause: 'PRD §4 F1 拒絕路徑「`package-failed` refuses … installs nothing」；`packages/uniterra/src/publish.js:107–112`；`packages/uniterra/src/desktop.js:284–287`',
  },
  {
    id: 'failed-publication-is-retried-on-the-next-run',
    claim: '打包失敗之後的 boot B 再次跑打包命令（`uniterra-desktop-package: ran` 行在），仍然拒絕、仍然沒有應用紀錄——失敗的發佈沒有被記成已發佈。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/package-failed', boot: 'B' },
    clause: 'PRD §4 F1「leaves no record a later run would trust」；`packages/uniterra/src/publish.js:113–142`',
  },
  {
    id: 'package-identity-failure-refuses',
    claim: '打包命令回 0 但 bundle 的識別碼不是這個產品時，動詞拒絕：失敗句是 `package-failed: the packaged application carries com.example.other, not com.uniterra.desktop`、說沒有安裝任何應用；應用紀錄 absent。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/package-wrong-identity', boot: 'A' },
    clause: 'PRD §4 F1「identifiable as this product in every surface」；`packages/uniterra/src/publish.js:113–121`',
  },
  {
    id: 'unreadable-artwork-refuses',
    claim: '圖示服務在、但它回的路徑讀不到時，動詞在打包之前拒絕：`app-icon-unavailable: the app-icon service names no readable macIcon (<path>)`、說沒有安裝任何應用；打包命令沒有跑、應用紀錄 absent。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/icon-unavailable', boot: 'A' },
    clause: 'PRD §4 F1「the application is identifiable … under the product\'s mark」；`packages/uniterra/src/publish.js:91–106`（兩個路徑的 `statSync` 檢查）；`packages/uniterra/src/desktop.js:284–287`',
  },
  {
    id: 'icon-refusal-precedes-packaging',
    claim: '同一個 boot 上打包命令沒有跑：stdout 沒有 `uniterra-desktop-package:` 行；建置紀錄在、兩個建置產物都在，所以這不是「沒有東西可打包」的另一個拒絕。',
    surface: 'data',
    assertedOn: { machine: 'unpublished/icon-unavailable', boot: 'A' },
    clause: '`packages/uniterra/src/publish.js:91–106`（圖示檢查在建 `runtime.packageManager` 之前）',
  },
  {
    id: 'no-apply-without-the-runtime',
    claim: 'runtime bundle 沒有載入時，CLI 的 row 從不 apply：boot 是 `started`、ready true，stdout 沒有任何 `uniterra:` 行，stderr 有載入器的 `dsh: warning: … did not activate` 與 `uniterra-runtime … failed to import`；沒有應用紀錄、沒有 install、沒有 open 呼叫。',
    surface: 'data',
    assertedOn: { machine: 'environment/no-service', boot: 'A' },
    clause: '`packages/uniterra/src/index.js:30`（`inject = [\'uniterraRuntime\', \'uniterraAppIcon\']`）；`packages/uniterra/src/desktop.js:258` 的 `runtime === undefined` 只是防禦碼，不是一條可達的拒絕',
  },
  {
    id: 'no-apply-without-the-artwork',
    claim: 'app-icon bundle 沒有載入時，同一個 row 也從不 apply：boot 是 `started`、stdout 沒有 `uniterra:` 行，stderr 有載入器的 `dsh: warning: … did not activate` 與 `uniterra-app-icon … failed to import`；應用紀錄 absent。',
    surface: 'data',
    assertedOn: { machine: 'environment/no-artwork', boot: 'A' },
    clause: '`packages/uniterra/src/index.js:30`；`packages/uniterra-app-icon/src/index.js` 的 entry 不存在時載入器跳過該 row',
  },
  {
    id: 'environment-not-ready-refuses-by-name',
    claim: 'runtime 服務在、但 record 點名的 pieces 不在時，`await runtime.ready` 拒絕：動詞以 `environment-not-configured: the environment this product installs into its home is not ready (environment-broken: …), so nothing was built or published. … (flow F1). No application was published.` 結束；退出碼 1，校驗紀錄在（拒絕不是校驗的）。',
    surface: 'data',
    assertedOn: { machine: 'environment/broken', boot: 'A' },
    clause: 'PRD §4 F1 拒絕路徑的環境閘門；`packages/uniterra/src/desktop.js:262–267`；`packages/uniterra-runtime/src/provision.js` 的 `assertConfigured`',
  },
  {
    id: 'no-publication-without-a-ready-environment',
    claim: '同一個 boot 沒有建置、打包、安裝或開啟行：stdout 沒有建置行、`uniterra-desktop-package:` 行、`packaged uniterra` 行、安裝行或 `opened` 行；應用紀錄 absent。',
    surface: 'data',
    assertedOn: { machine: 'environment/broken', boot: 'A' },
    clause: 'PRD §4 F1「the environment is not configured → … installs nothing」；`packages/uniterra/src/desktop.js:262–267`',
  },
  {
    id: 'published-missing-installs-then-opens',
    claim: '已發佈但 `<dest>` 沒有應用時，動詞說 `no application is installed at <dest>; installing it`，安裝、更新紀錄並 `opened <dest>`；打包行不在（不必重新打包）。',
    surface: 'data',
    assertedOn: { machine: 'published/not-installed', boot: 'A' },
    clause: 'PRD §4 F1「a current published application exists → application (skipped, not an error)」與 §3「publish → an application exists」；`packages/uniterra/src/desktop.js:272–305`；`packages/uniterra/src/install-app.js:90–143`',
  },
  {
    id: 'second-run-after-install-opens',
    claim: '安裝之後的 boot B 說 `the application is installed at <dest>; using it` 並 `opened <dest>`：安裝過的機器第二次執行不再安裝。',
    surface: 'data',
    assertedOn: { machine: 'published/not-installed', boot: 'B' },
    clause: 'PRD §3「open → exactly one instance」；`packages/uniterra/src/desktop.js:293–295`',
  },
  {
    id: 'another-publication-reinstalls',
    claim: '紀錄的 `installedFrom` 不是這次的 `publishedAt` 時，動詞說 `the copy at <dest> was installed from another publication; installing it`，重裝、把紀錄的 `installedFrom` 更新為 `publishedAt`，然後 `opened <dest>`。',
    surface: 'data',
    assertedOn: { machine: 'published/another-publication', boot: 'A' },
    clause: 'PRD §3「update → the old application is replaced」的同一條安裝規則；`packages/uniterra/src/install-app.js:98–101`；`packages/uniterra/src/desktop.js:296–305`',
  },
  {
    id: 'legacy-development-bundle-removed',
    claim: '安裝時，識別碼以 `com.deepseek.harness.dev.` 開頭的 `Harness Dev.app` 被移除：stdout 有 `removed the development bundle <path>`，boot 之後那個路徑不在。',
    surface: 'data',
    assertedOn: { machine: 'published/another-publication', boot: 'A' },
    clause: 'PRD §4 F1「legacy cleanup」；`packages/uniterra/src/install-app.js:176–195`；`packages/uniterra/src/brand.js:39–42`',
  },
  {
    id: 'foreign-application-refuses',
    claim: '`<dest>` 的 bundle 識別碼不是這個產品時，動詞拒絕：`foreign-application: the bundle at <dest> carries com.example.other, not com.uniterra.desktop. Nothing was replaced.`；沒有安裝行、沒有開啟行，紀錄與那個 bundle 都沒被換掉。',
    surface: 'data',
    assertedOn: { machine: 'published/foreign-application', boot: 'A' },
    clause: 'PRD §3「uninstall … a foreign application is untouched」與 §4「published with a foreign bundle at the path must never happen」；`packages/uniterra/src/install-app.js:93–97`；`packages/uniterra/src/desktop.js:288–292`',
  },
  {
    id: 'open-failure-refuses',
    claim: '`open` 以非零結束時，動詞拒絕：`app-missing: the application at <dest> could not be opened (open exit 3)`，退出碼 1；沒有 `opened` 行，安裝的那一份與紀錄都還在。',
    surface: 'data',
    assertedOn: { machine: 'published/open-failed', boot: 'A' },
    clause: 'PRD §3「open → apply, or refuse」；`packages/uniterra/src/desktop.js:340–344`',
  },
  {
    id: 'install-app-installs-without-opening',
    claim: '`install-app` 走同一個發佈／安裝步驟但**不**開啟：stdout 有 `installed <dest>; the application can be opened from the Dock, the Finder or Spotlight`，沒有 `opened` 行、也沒有替身 `open` 的呼叫行，退出碼 0。',
    surface: 'data',
    assertedOn: { machine: 'published/install-app', boot: 'A' },
    clause: 'PRD §4 F1「`install --app` … finish an installation without a window」；`packages/uniterra/src/desktop.js:357–362`；`packages/uniterra/src/index.js:56–71`',
  },
  {
    id: 'install-app-second-run-reports-installed',
    claim: '`install-app` 的第二次執行說 `the application is installed at <dest>; using it` 然後印同一句 `installed <dest>; the application can be opened…`；不打包、不開啟。',
    surface: 'data',
    assertedOn: { machine: 'published/install-app', boot: 'B' },
    clause: '`packages/uniterra/src/desktop.js:357–362`；`packages/uniterra/src/install-app.js:90–101`',
  },
  {
    id: 'stale-shell-is-published-on-the-next-run',
    claim: '重新打包之後的 boot B 說紀錄的應用在場（`using it without packaging`）與 `using it`，不建置、不打包、不安裝，直接 `opened`：重新打包的紀錄被下一次執行讀到。',
    surface: 'data',
    assertedOn: { machine: 'published/stale-shell', boot: 'B' },
    clause: 'PRD §4 F1「the owner opens it again → apply (skipped, not an error)」；`packages/uniterra/src/desktop.js:272–273`、`:293–295`',
  },
]);

/** The publication-state classes: what the application record decides before any step runs. */
export const stateClasses = Object.freeze(['published', 'unpublished', 'no-checkout']);

/**
 * The publication-result classes: how the step that makes the application
 * available ended, as the verb judges it.
 *
 * `not-run` is a real class: a published machine runs no build and no packaging.
 * `build-failed`, `package-failed` and `icon-unavailable` are the refusals that
 * end the verb before an install; `packaged` is the one that reaches it.
 */
export const resultClasses = Object.freeze(['not-run', 'packaged', 'build-failed', 'package-failed', 'icon-unavailable']);

/** The checkout descriptions the bench places, spelled as its sample contract reads them. */
const checkouts = Object.freeze({
  'built-shell': Object.freeze({
    artifacts: 'present',
    build: { outcome: 'ok', produces: 'artifacts' },
    record: { of: 'this-checkout' },
  }),
  'unbuilt-shell': Object.freeze({
    artifacts: 'absent',
    build: { outcome: 'ok', produces: 'artifacts' },
  }),
  'failing-build': Object.freeze({
    artifacts: 'absent',
    build: { outcome: 'exit', status: 1, produces: 'none' },
  }),
});

/**
 * The machines this flow samples: one per machine class, with the boot each term
 * is read on.
 */
export const machines = Object.freeze([
  {
    id: 'published/installed',
    decision: 'D1',
    checkout: 'built-shell',
    boots: 2,
    terms: {
      A: ['published-machine-skips-packaging', 'opens-the-installed-copy'],
      B: [],
    },
    sample: {
      id: 'f6-published-installed',
      note:
        'F6: the published-and-installed cell. The machine carries a completed build, a published bundle whose Info.plist says uniterra/com.uniterra.desktop, an application record whose shell digest is the placed shell\'s SHA-256, and an installed copy whose record says it came from this publication. Boot A must skip build, packaging and install and open the installed copy; boot B (after the same state is placed again) must find the same record and open it again.',
      args: ['desktop'],
      checkout: checkouts['built-shell'],
      application: {
        published: 'present',
        installed: 'current',
        packaging: { outcome: 'ok', bundle: 'product' },
        open: { outcome: 'ok' },
      },
      advance: { set: {} },
    },
  },
  {
    id: 'unpublished/packaged',
    decision: 'D2',
    checkout: 'unbuilt-shell',
    boots: 2,
    terms: {
      A: [
        'published-record-absent-repackages',
        'build-runs-before-packaging',
        'build-records-the-completion',
        'build-runs-on-the-environment-node',
        'packaging-runs-in-the-environment',
        'packaging-is-branded',
        'publication-records-the-application',
        'installs-what-it-packaged',
        'foreign-development-bundle-kept',
      ],
      B: ['second-run-after-publication-opens'],
    },
    sample: {
      id: 'f6-publishes-and-installs',
      note:
        'F6: the normal first run (unpublished × packaged). Checkout with no build record and no artifacts, whose build entry exits 0 and leaves the two launch artifacts; the stand-in packaging command writes the product bundle. Boot A must build, package, record the publication, install and open. A foreign `Harness Dev.app` is in the applications directory: the install must leave it alone and say so. Boot B must use the publication and the installed copy without building, packaging or installing.',
      args: ['desktop'],
      checkout: checkouts['unbuilt-shell'],
      application: {
        published: 'absent',
        installed: 'absent',
        packaging: { outcome: 'ok', bundle: 'product' },
        open: { outcome: 'ok' },
        legacy: 'foreign',
      },
      advance: { set: {} },
    },
  },
  {
    id: 'unpublished/build-failed',
    decision: 'D3',
    checkout: 'failing-build',
    boots: 2,
    terms: {
      A: ['build-failure-refuses', 'build-failure-is-not-recorded'],
      B: ['next-run-after-build-failure-builds-again'],
    },
    sample: {
      id: 'f6-build-fails',
      note:
        'F6: the failed build (unpublished × build-failed). The stand-in build entry exits 1 and leaves no artifact. Boot A must refuse with the build sentence, install nothing and write no application record; boot B must build again and refuse again.',
      args: ['desktop'],
      checkout: checkouts['failing-build'],
      application: { published: 'absent', installed: 'absent', packaging: { outcome: 'ok', bundle: 'product' }, open: { outcome: 'ok' } },
      advance: { set: {} },
    },
  },
  {
    id: 'unpublished/package-failed',
    decision: 'D4',
    checkout: 'built-shell',
    boots: 2,
    terms: {
      A: ['package-failure-refuses'],
      B: ['failed-publication-is-retried-on-the-next-run'],
    },
    sample: {
      id: 'f6-package-fails',
      note:
        'F6: the failed packaging run (unpublished × package-failed). The machine is built, so the build is skipped and the stand-in packaging command is the step that runs; it exits 1. Boot A must refuse with the package-failed sentence, install nothing and write no application record; boot B must run the packaging command again and refuse again.',
      args: ['desktop'],
      checkout: checkouts['built-shell'],
      application: { published: 'absent', installed: 'absent', packaging: { outcome: 'exit', status: 1 }, open: { outcome: 'ok' } },
      advance: { set: {} },
    },
  },
  {
    id: 'no-checkout/not-run',
    decision: 'D5',
    checkout: null,
    boots: 1,
    terms: {
      A: ['no-checkout-refused', 'no-checkout-says-why', 'nothing-published-without-a-checkout', 'check-ran-before-the-verb'],
      B: [],
    },
    sample: {
      id: 'f6-no-checkout',
      note:
        'F6: the desktop verb on a machine that carries no checkout. No sample field places one, so the verb refuses at locateRepository before it reads the build state or the publication record. This is the flow\'s first gate, kept as a cell of its own.',
      args: ['desktop'],
    },
  },
  {
    id: 'unpublished/icon-unavailable',
    decision: 'D6',
    checkout: 'built-shell',
    boots: 1,
    terms: { A: ['unreadable-artwork-refuses', 'icon-refusal-precedes-packaging'], B: [] },
    sample: {
      id: 'f6-icon-unreadable',
      note:
        'F6: a publication whose artwork cannot be read (unpublished × icon-unavailable). The app-icon bundle imports and provides the service, but its `assets()` answers two paths that do not exist. The machine is built, so the packaging command would run if the artwork check passed; it must not. The verb refuses before the packaging run, names the unreadable file, installs nothing and writes no application record.',
      args: ['desktop'],
      icon: { assets: 'unreadable' },
      checkout: checkouts['built-shell'],
      application: { published: 'absent', installed: 'absent', packaging: { outcome: 'ok', bundle: 'product' }, open: { outcome: 'ok' } },
    },
  },
  {
    id: 'published/not-installed',
    gateCell: 'G4',
    checkout: 'built-shell',
    boots: 2,
    terms: {
      A: ['published-missing-installs-then-opens'],
      B: ['second-run-after-install-opens'],
    },
    sample: {
      id: 'f6-installs-a-publication',
      note:
        'F6: a published machine with no installed copy. The publication record and bundle are there; the applications directory is empty. Boot A must skip packaging, install the publication and open it; boot B must find the installed copy and only open it.',
      args: ['desktop'],
      checkout: checkouts['built-shell'],
      application: { published: 'present', installed: 'absent', packaging: { outcome: 'ok', bundle: 'product' }, open: { outcome: 'ok' } },
      advance: { set: {} },
    },
  },
  {
    id: 'published/foreign-application',
    gateCell: 'G6',
    checkout: 'built-shell',
    boots: 1,
    terms: { A: ['foreign-application-refuses'], B: [] },
    sample: {
      id: 'f6-foreign-application',
      note:
        'F6: the applications path holds another product\'s bundle while this product is published. The installed copy\'s Info.plist says `com.example.other`. The verb must refuse with `foreign-application`, replace nothing and open nothing.',
      args: ['desktop'],
      checkout: checkouts['built-shell'],
      application: { published: 'present', installed: 'foreign', packaging: { outcome: 'ok', bundle: 'product' }, open: { outcome: 'ok' } },
    },
  },
  {
    id: 'published/another-publication',
    gateCell: 'G5',
    checkout: 'built-shell',
    boots: 2,
    terms: {
      A: ['another-publication-reinstalls', 'legacy-development-bundle-removed'],
      B: [],
    },
    sample: {
      id: 'f6-reinstalls-another-publication',
      note:
        'F6: a published machine whose installed copy came from an earlier publication (`installedFrom` is not the record\'s `publishedAt`), and an earlier delivery\'s `Harness Dev.app` beside it. Boot A must reinstall from this publication, update the record, remove the development bundle, and open; boot B must find the copy current and only open it.',
      args: ['desktop'],
      checkout: checkouts['built-shell'],
      application: {
        published: 'present',
        installed: 'another-publication',
        packaging: { outcome: 'ok', bundle: 'product' },
        open: { outcome: 'ok' },
        legacy: 'legacy',
      },
      advance: { set: {} },
    },
  },
  {
    id: 'published/open-failed',
    gateCell: 'G7',
    checkout: 'built-shell',
    boots: 1,
    terms: { A: ['open-failure-refuses'], B: [] },
    sample: {
      id: 'f6-open-fails',
      note:
        'F6: the installed copy is current but the system command that opens it exits 3. The verb must refuse with `app-missing`, name the open command\'s exit, open nothing and leave the installed copy and the record in place.',
      args: ['desktop'],
      checkout: checkouts['built-shell'],
      application: {
        published: 'present',
        installed: 'current',
        packaging: { outcome: 'ok', bundle: 'product' },
        open: { outcome: 'exit', status: 3 },
      },
    },
  },
  {
    id: 'published/install-app',
    gateCell: 'G8',
    checkout: 'built-shell',
    boots: 2,
    terms: {
      A: ['install-app-installs-without-opening'],
      B: ['install-app-second-run-reports-installed'],
    },
    sample: {
      id: 'f6-install-app',
      note:
        'F6: the `install-app` verb (what `uniterra install --app` runs). The machine is published with no installed copy. Boot A must install and print the `installed … can be opened` line without opening; boot B must find the copy installed and print the same install line without packaging or opening.',
      args: ['install-app'],
      checkout: checkouts['built-shell'],
      application: { published: 'present', installed: 'absent', packaging: { outcome: 'ok', bundle: 'product' }, open: { outcome: 'ok' } },
      advance: { set: {} },
    },
  },
  {
    id: 'unpublished/package-wrong-identity',
    decision: 'D4',
    checkout: 'built-shell',
    boots: 2,
    terms: { A: ['package-identity-failure-refuses'], B: [] },
    sample: {
      id: 'f6-package-wrong-identity',
      note:
        'F6: the packaging command returns zero but writes a bundle whose Info.plist says `com.example.other` (unpublished × package-failed, second answer). The verb must verify the bundle it packaged, refuse with the identifier it found, install nothing and write no application record; boot B must package again and refuse again.',
      args: ['desktop'],
      checkout: checkouts['built-shell'],
      application: { published: 'absent', installed: 'absent', packaging: { outcome: 'ok', bundle: 'foreign-identity' }, open: { outcome: 'ok' } },
      advance: { set: {} },
    },
  },
  {
    id: 'published/stale-shell',
    decision: 'D2',
    checkout: 'built-shell',
    boots: 2,
    terms: {
      A: ['stale-shell-repackages'],
      B: ['stale-shell-is-published-on-the-next-run'],
    },
    sample: {
      id: 'f6-stale-shell-repackages',
      note:
        'F6: a machine whose publication record was made from another build of this shell (the recorded digest is not the placed `apps/desktop/lib/main.js`). The build is recorded, so only packaging and install rerun. Boot A must name the stale shell, package again, record the new publication, install and open; boot B must then use the new publication without packaging.',
      args: ['desktop'],
      checkout: checkouts['built-shell'],
      application: {
        published: 'shell-changed',
        installed: 'absent',
        packaging: { outcome: 'ok', bundle: 'product' },
        open: { outcome: 'ok' },
      },
      advance: { set: {} },
    },
  },
  {
    id: 'environment/no-service',
    gateCell: 'G1',
    checkout: 'built-shell',
    boots: 1,
    terms: { A: ['no-apply-without-the-runtime'], B: [] },
    sample: {
      id: 'f6-environment-no-service',
      note:
        'F6: the runtime bundle did not load. The CLI row declares both services as required, so it never applies: the tree mounts (the bench observes `started`), stdout carries no `uniterra:` line at all, and the loader\'s own `dsh: warning: … did not activate` is the only diagnostic. Nothing is built, packaged, installed or opened, and no application record is written. This is the observation the required inject makes; it is not a refusal.',
      args: ['desktop'],
      set: { files: { 'uniterra-runtime': ['src/index.js'] } },
      checkout: checkouts['built-shell'],
      application: { published: 'absent', installed: 'absent', packaging: { outcome: 'ok', bundle: 'product' }, open: { outcome: 'ok' } },
    },
  },
  {
    id: 'environment/no-artwork',
    gateCell: 'G2',
    checkout: 'built-shell',
    boots: 1,
    terms: { A: ['no-apply-without-the-artwork'], B: [] },
    sample: {
      id: 'f6-environment-no-artwork',
      note:
        'F6: the app-icon bundle did not load. The CLI row declares both services as required, so it never applies: the tree mounts, stdout carries no `uniterra:` line, stderr carries the loader\'s `uniterra-app-icon … failed to import` and `did not activate`, and no application record is written. This is the same row-never-applies observation as the missing runtime, with the artwork as the missing service.',
      args: ['desktop'],
      set: { files: { 'uniterra-app-icon': ['src/index.js'] } },
      checkout: checkouts['built-shell'],
      application: { published: 'absent', installed: 'absent', packaging: { outcome: 'ok', bundle: 'product' }, open: { outcome: 'ok' } },
    },
  },
  {
    id: 'environment/broken',
    gateCell: 'G3',
    checkout: 'built-shell',
    boots: 1,
    terms: { A: ['environment-not-ready-refuses-by-name', 'no-publication-without-a-ready-environment'], B: [] },
    sample: {
      id: 'f6-environment-broken',
      note:
        'F6: the environment record names the pinned versions but none of its pieces runs. The runtime service is provided, so the CLI row mounts; `await runtime.ready` rejects with `environment-broken`, and the verb refuses with its own `environment-not-configured: … is not ready (…)` sentence, builds nothing, packages nothing, installs nothing and writes no application record.',
      args: ['desktop'],
      environment: { record: 'broken' },
      checkout: checkouts['built-shell'],
      application: { published: 'absent', installed: 'absent', packaging: { outcome: 'ok', bundle: 'product' }, open: { outcome: 'ok' } },
    },
  },

]);

/**
 * The decisions: one row per reachable (publication state × publication result)
 * cell, with the expectation the plan states for it.
 *
 * `expect` is `{ kind: 'open', packaged, installed, opened, exitCode, nextRun }`,
 * `{ kind: 'install', packaged, installed, opened: false, exitCode, nextRun }`
 * or `{ kind: 'refuse', ending, exitCode, record, nextRun }`. A refusal's message
 * markers are derived by the judge from the machine's own build or packaging
 * ending, not copied from one sample.
 */
export const decisions = Object.freeze([
  {
    id: 'D1',
    state: 'published',
    result: 'not-run',
    expect: { kind: 'open', packaged: false, install: 'skipped', opened: true, exitCode: 0, nextRun: 'open-installed' },
    clause: 'PRD §4 F1「a published application of the current version exists → apply (skipped, not an error)」；`packages/uniterra/src/desktop.js:272–273`、`:293–295`',
  },
  {
    id: 'D2',
    state: 'unpublished',
    result: 'packaged',
    expect: { kind: 'open', packaged: true, install: 'ran', opened: true, exitCode: 0, nextRun: 'open-installed' },
    clause: 'PRD §4 F1 正常路徑「the desktop is built from the installed source; the build is packaged; the package is installed … it is registered … the application opens」；`packages/uniterra/src/desktop.js:275–305`；`packages/uniterra/src/publish.js:90–142`',
  },
  {
    id: 'D3',
    state: 'unpublished',
    result: 'build-failed',
    expect: { kind: 'refuse', ending: 'build', exitCode: 1, record: 'absent', nextRun: 'build-again' },
    clause: 'PRD §4 F1 拒絕路徑「`build-failed` … refuses with one sentence naming the step and the reason, installs nothing, and leaves no record」；`packages/uniterra/src/desktop.js:216–221`',
  },
  {
    id: 'D4',
    state: 'unpublished',
    result: 'package-failed',
    expect: { kind: 'refuse', ending: 'package', exitCode: 1, record: 'absent', nextRun: 'repackage' },
    clause: 'PRD §4 F1 拒絕路徑「`package-failed` … installs nothing, and leaves no record」；`packages/uniterra/src/publish.js:107–121`',
  },
  {
    id: 'D5',
    state: 'no-checkout',
    result: 'not-run',
    expect: { kind: 'refuse', ending: 'no-checkout', exitCode: 1, record: 'none', nextRun: null },
    clause: 'PRD §4 F1 拒絕路徑的第一個前提（沒有原始碼可建）；`packages/uniterra/src/desktop.js:251–257`',
  },
  {
    id: 'D6',
    state: 'unpublished',
    result: 'icon-unavailable',
    expect: { kind: 'refuse', ending: 'icon', exitCode: 1, record: 'absent', nextRun: null },
    clause: 'PRD §4 F1「identifiable … under the product\'s mark」；`packages/uniterra/src/publish.js:91–106`（服務在但回的路徑讀不到）',
  },
]);

/**
 * The (state × result) combinations the code makes empty, stated as empty rather
 * than as untested: no machine can be in one.
 */
export const unreachableCells = Object.freeze([
  { state: 'published', result: 'packaged', why: 'a published machine runs no packaging: the recorded application stands and the verb skips the step (`packages/uniterra/src/desktop.js:272–273`). This is the plan\'s 「a current published application exists → apply (skipped)」 read as D1.' },
  { state: 'published', result: 'build-failed', why: 'no build runs on a published machine, so none can fail this run.' },
  { state: 'published', result: 'package-failed', why: 'no packaging runs on a published machine, so none can fail this run.' },
  { state: 'published', result: 'icon-unavailable', why: 'the artwork is only read by the packaging run, and a published machine runs none.' },
  { state: 'unpublished', result: 'not-run', why: 'an unpublished machine always enters the build and the packaging step (`packages/uniterra/src/desktop.js:275`), so there is no "not published and no attempt" state.' },
  { state: 'no-checkout', result: 'packaged', why: 'the refusal precedes any build or packaging (`packages/uniterra/src/desktop.js:251–257`).' },
  { state: 'no-checkout', result: 'build-failed', why: 'the same reason: there is nothing to build the desktop from.' },
  { state: 'no-checkout', result: 'package-failed', why: 'the same reason: nothing can be packaged.' },
  { state: 'no-checkout', result: 'icon-unavailable', why: 'the same reason: the artwork is read by a packaging run that never starts.' },
]);

/**
 * The answers of `judgeAppState` / `publishedAppState`: what makes a machine
 * "not published". The two the model samples name their machine and term; the
 * rest are placeable with the bench but the model spends no machine on them, and
 * each carries that reason instead of a green reading.
 */
export const judgementAnswers = Object.freeze([
  {
    id: 'record-absent',
    machine: 'unpublished/packaged',
    term: 'published-record-absent-repackages',
    marker: 'no published application is recorded at',
    clause: '`packages/uniterra/src/app-record.js:180`',
  },
  {
    id: 'record-shell-changed',
    machine: 'published/stale-shell',
    term: 'stale-shell-repackages',
    marker: 'was packaged from another build of this shell',
    clause: '`packages/uniterra/src/app-record.js:189–191`',
  },
  {
    id: 'record-unreadable',
    machine: null,
    term: null,
    marker: 'the application record is unusable (',
    why: 'the bench can place a torn record (`application.published: "unreadable"`), but this model spends no machine on it: it is the same branch as the absent-record answer (the verb packages again), and the flow\'s machine budget is carried by the publication and install cells. Recorded as untested; not a pass.',
    clause: '`packages/uniterra/src/app-record.js:181`、`:99–136`',
  },
  {
    id: 'record-foreign-product',
    machine: null,
    term: null,
    marker: 'describes ',
    why: 'the bench can place a record naming another product (`application.published: "foreign-product"`); no machine spends its budget on it. The refusal is the same "not published" branch, with the record\'s own sentence.',
    clause: '`packages/uniterra/src/app-record.js:183–185`',
  },
  {
    id: 'record-foreign-repository',
    machine: null,
    term: null,
    marker: 'belongs to ',
    why: 'the bench can place a record naming another checkout (`application.published: "foreign-repository"`); no machine spends its budget on it. The same branch as the stale-shell answer, with the other checkout\'s path in the sentence.',
    clause: '`packages/uniterra/src/app-record.js:186–188`',
  },
  {
    id: 'record-app-path-differs',
    machine: null,
    term: null,
    marker: 'names ',
    why: 'the bench can place a record naming another application path (`application.published: "app-path-differs"`); no machine spends its budget on it. The same branch as the absent-record answer.',
    clause: '`packages/uniterra/src/app-record.js:192–194`',
  },
  {
    id: 'app-gone',
    machine: null,
    term: null,
    marker: 'is no longer on disk (',
    why: 'the bench can place a valid record without its bundle (`application.published: "app-gone"`); no machine spends its budget on it. The same branch as the stale-shell answer: the verb packages the checkout again.',
    clause: '`packages/uniterra/src/app-record.js:195–197`',
  },
]);

/**
 * The gates after publication: a single condition that decides the start on its
 * own, not a third coverage dimension. Each cell names its machine; the
 * `published/installed` machine's gate (installed and current) is judged inside
 * D1's expectation, so no separate cell duplicates it.
 */
export const gateCells = Object.freeze([
  {
    id: 'G1',
    gate: 'no-service/runtime',
    machine: 'environment/no-service',
    boots: 1,
    expect: { kind: 'silent', exitCode: 0, nextRun: null },
    clause: '`packages/uniterra/src/index.js:30`（`inject = [\'uniterraRuntime\', \'uniterraAppIcon\']`）：沒有 runtime 時 row 從不 apply；這不是動詞的拒絕',
  },
  {
    id: 'G2',
    gate: 'no-service/artwork',
    machine: 'environment/no-artwork',
    boots: 1,
    expect: { kind: 'silent', exitCode: 0, nextRun: null },
    clause: '`packages/uniterra/src/index.js:30`：沒有 app-icon bundle 時 row 也從不 apply',
  },
  {
    id: 'G3',
    gate: 'environment-not-ready',
    machine: 'environment/broken',
    boots: 1,
    expect: { kind: 'refuse', ending: 'environment', exitCode: 1, record: 'absent', nextRun: null },
    clause: 'PRD §4 F1 拒絕路徑的環境閘門；`packages/uniterra/src/desktop.js:262–267`；`packages/uniterra-runtime/src/provision.js` 的 `assertConfigured`',
  },
  {
    id: 'G4',
    gate: 'not-installed',
    machine: 'published/not-installed',
    boots: 2,
    expect: { kind: 'open', packaged: false, install: 'ran', opened: true, exitCode: 0, nextRun: 'open-installed' },
    clause: 'PRD §4 F1「a current published application exists → application (skipped, not an error)」與 §3「publish → an application exists」；`packages/uniterra/src/desktop.js:272–305`',
  },
  {
    id: 'G5',
    gate: 'another-publication',
    machine: 'published/another-publication',
    boots: 2,
    expect: { kind: 'open', packaged: false, install: 'ran', opened: true, exitCode: 0, nextRun: 'open-installed' },
    clause: 'PRD §3「update → the old application is replaced」；`packages/uniterra/src/install-app.js:98–101`',
  },
  {
    id: 'G6',
    gate: 'foreign-application',
    machine: 'published/foreign-application',
    boots: 1,
    expect: { kind: 'refuse', ending: 'foreign', exitCode: 1, record: 'unchanged', nextRun: null },
    clause: 'PRD §3「uninstall … a foreign application is untouched」；`packages/uniterra/src/install-app.js:93–97`',
  },
  {
    id: 'G7',
    gate: 'open-failed',
    machine: 'published/open-failed',
    boots: 1,
    expect: { kind: 'refuse', ending: 'open', exitCode: 1, record: 'unchanged', nextRun: null },
    clause: 'PRD §3「open → apply, or refuse」；`packages/uniterra/src/desktop.js:340–344`',
  },
  {
    id: 'G8',
    gate: 'install-app',
    machine: 'published/install-app',
    boots: 2,
    expect: { kind: 'install', packaged: false, install: 'ran', opened: false, exitCode: 0, nextRun: 'installed' },
    clause: 'PRD §4 F1「`install --app` … without a window」；`packages/uniterra/src/desktop.js:357–362`',
  },
]);

/**
 * The cells earlier versions of this flow could not decide, and what decides
 * them now. The old build-and-launch cells map onto the new publication cells;
 * the install and open gaps are closed by the gate cells.
 */
export const closedCells = Object.freeze([
  {
    id: 'U1',
    cell: 'D1 已發佈 × 不重建 → 直接開啟',
    now: 'walked on `f6-published-installed` (boot A and boot B): the verb says the recorded application is present, never runs the build or the packaging stand-in, uses the installed copy and prints `opened <dest>`, exit 0.',
  },
  {
    id: 'U2',
    cell: 'D2 未發佈 × 打包成功 → 打包、安裝、開啟',
    now: 'walked on `f6-publishes-and-installs` (boot A) and `f6-stale-shell-repackages` (boot A): the build runs where the build record is absent, the packaged bundle is verified and recorded, the copy is installed and opened; boot B uses the record and the copy without any step.',
  },
  {
    id: 'U3',
    cell: 'D3 未發佈 × 建置失敗 → 不發佈、不安裝、不開啟',
    now: 'walked on `f6-build-fails` (boot A and boot B): the build entry exits 1, the verb refuses with the build sentence, writes no application record, installs nothing; boot B builds again.',
  },
  {
    id: 'U4',
    cell: 'D4 未發佈 × 打包失敗 → 不發佈、不安裝、不開啟',
    now: 'walked twice on `f6-package-fails` (the command exits 1) and `f6-package-wrong-identity` (the command returns zero but writes another identifier): both refuse with `package-failed`, write no record and install nothing; boot B packages again.',
  },
  {
    id: 'U5',
    cell: '安裝這道門：沒有安裝、別的發佈、外來 bundle、開啟失敗',
    now: 'walked on `f6-installs-a-publication`, `f6-reinstalls-another-publication`, `f6-foreign-application` and `f6-open-fails`: each answer is the verb\'s own sentence, and the outcome (install, reinstall, refusal, refusal) is the boot\'s own reading.',
  },
  {
    id: 'U6',
    cell: '`install-app`：同一個發佈／安裝步驟，不開啟',
    now: 'walked on `f6-install-app` (boot A and boot B): boot A installs without opening and prints the `can be opened from the Dock` line; boot B finds the copy installed and prints the same line without packaging or opening.',
  },
]);

/**
 * The branches inside a walked cell that no machine in this flow can take, each
 * with the reason and the seam that owns it.
 */
export const untestedBranches = Object.freeze([
  {
    id: 'U7',
    branch: '真正的 electron-builder 打包：`scripts/package-target.ts` 自己跑完（Electron、runtime tree、asar、Info.plist、簽章）',
    surface: 'data',
    why: 'the bench places a stand-in `tsx` at `apps/desktop/node_modules/.bin/tsx`, which `pnpm --filter @deepseek-ai/dsh-desktop exec` resolves; it writes the bundle (or exits) the sample names. The real packaging entry is minutes, downloads Electron and the runtime tree, and the plan measures a warm publish at 140 s and a cold one at 20 minutes. What the samples prove is the verb\'s branch, its verified bundle and its record; they do not prove the real pipeline produces an installable application.',
  },
  {
    id: 'U8',
    branch: '一個真的被 `open` 開起來的視窗、以及應用自己冷開啟後接入 backend',
    surface: 'presentation',
    why: 'the installed copy is a stand-in bundle whose executable the bench writes, and `open` is a stand-in first on the boot\'s PATH: it records its call in `<scratch>/open.log` and exits. The flow judges 「開啟」 at the data face (the verb\'s `opened` line, the stand-in\'s call log, exit 0); a rendered window and the packaged application\'s own cold-open/backend-ensure path (PRD §4 F1\'s `backend-unavailable`) are UI and packaged-app facts this bench does not observe.',
  },
  {
    id: 'U9',
    branch: '簽章與公證：`codesign --verify --deep --strict`、Gatekeeper、`spctl`',
    surface: 'data',
    why: 'the plan ships an unsigned local build (D5, 「local unsigned build」), and the bench\'s stand-in bundle carries no signature. The product never checks a signature on this path; a signature check belongs to a real packaged run, not to this model.',
  },
  {
    id: 'U10',
    branch: '一個真正重建過的 shell：`apps/desktop/lib/main.js` 由真建置產生、摘要因此自然改變，動詞重新打包的那一次',
    surface: 'data',
    why: 'the stale-shell machine places a record with a deliberately different digest; the shell file itself is the bench\'s stand-in with fixed contents. The model proves the digest is the decision (`was packaged from another build of this shell`), not that a real rebuild changes it. The rerun that repackages after a real shell change is a real-machine run.',
  },
  {
    id: 'U11',
    branch: '`judgeAppState` 的其他答案：record 讀不出來、紀錄說別的產品、紀錄說別的 checkout、紀錄指別的路徑、紀錄在但 bundle 不在',
    surface: 'data',
    why: 'the bench can place each (`application.published` names `unreadable`, `foreign-product`, `foreign-repository`, `app-path-differs`, `app-gone`), but the model spends no machine on them: they are the same "not published → package again" branch as the sampled absent-record and stale-shell answers. They are listed in `judgementAnswers` as untested with that reason, not filled in as passes.',
  },
  {
    id: 'U12',
    branch: '安裝時的系統命令失敗：`ditto` 複製失敗、`rename` 失敗、安裝後紀錄寫不下去',
    surface: 'data',
    why: 'the install uses `/usr/bin/ditto` and an atomic rename; no sample field makes them fail (the source bundle is the bench\'s, and the applications directory is inside the scratch tree). The branches are `packages/uniterra/src/install-app.js:120–138`; a failure is `app-missing`, and no machine places it.',
  },
  {
    id: 'U13',
    branch: '`lsregister` 回報失敗：安裝仍然完成，動詞在 `installed <path>` 行後加註 LaunchServices 的訊息',
    surface: 'data',
    why: 'the registration runs `/System/Library/…/lsregister`, which the bench cannot make fail without replacing a system tool. `installApplication` treats a failure as a note, not a refusal (`packages/uniterra/src/install-app.js:133–142`); no sample carries the note.',
  },
  {
    id: 'U14',
    branch: '`open` 起不來（spawn error，而不是非零退出），以及應用真的被 LaunchServices 拒絕',
    surface: 'data',
    why: 'the stand-in `open` is first on PATH and exits 0 or the sample\'s status; a missing `open` would fall through to `/usr/bin/open`, which the bench must not run. The spawn-error arm is `packages/uniterra/src/desktop.js:338–339`; no sample field empties the PATH or makes the command unspawnable.',
  },
  {
    id: 'U15',
    branch: '發佈紀錄的第一個寫入失敗：`writeAppRecord` 拋出，動詞以 `package-failed` 拒絕',
    surface: 'data',
    why: 'it needs `<home>/uniterra/` to be unwritable after a successful packaging run; no sample field expresses that. The branch is `packages/uniterra/src/publish.js:127–140`; the code\'s own sentence says the packaged application could not be recorded.',
  },
  {
    id: 'U16',
    branch: '建置那道門的其他答案與結束方式：建置紀錄壞掉、屬於別的 checkout、產物不在；建置被訊號中斷；回 0 但產不出產物',
    surface: 'data',
    why: '`ensureBuilt` is unchanged, and these are the previous model\'s build cells. They all end in the same `build-failed` refusal before any publication; the model samples the absent-record answer (the build runs) and the recorded answer (the build is skipped) and spends its machines on the new publication and install cells. Each branch is still placeable with the bench (`checkout.record` / `checkout.build`) and is named here rather than counted green.',
  },
  {
    id: 'U17',
    branch: '`ditto` 之後、`rename` 之前的中斷：staging 目錄留著而 `<dest>` 不動',
    surface: 'data',
    why: 'the install stages at `<dest>.installing` and renames; an interrupted copy is a machine state no sample places. The code removes the staging directory on a refused copy (`packages/uniterra/src/install-app.js:118–131`), and no sample makes the copy itself die.',
  },
  {
    id: 'U18',
    branch: '`uniterra install --app` 這條 CLI 路由（`bin/uniterra` 的 `commandInstall`、`app-running` 的 update／uninstall 拒絕）',
    surface: 'data',
    why: 'this flow samples the `install-app` word through the launcher, which is the same `runInstallAppVerb` the CLI calls; the CLI\'s own `install --app` route, its `next, run …` line and the `app-running` refusals of update/uninstall are `bin/uniterra` branches, not this verb\'s. They are the CLI unit\'s and flow F5\'s.',
  },
  {
    id: 'U19',
    branch: '`Harness Dev.app` 的 Info.plist 讀不出來：動詞留下它並印 `left <path> alone: <detail>`',
    surface: 'data',
    why: 'the bench places a legacy or a foreign development bundle, both readable; an unreadable one is a third state no sample names. The branch is `packages/uniterra/src/install-app.js:181–184`.',
  },
  {
    id: 'U20',
    branch: '兩個防禦性的 `ctx.get` 分支：`runtime === undefined` 與 `icon === undefined` 的拒絕句',
    surface: 'data',
    why: 'the CLI row now declares both services as required (`packages/uniterra/src/index.js:30`). A profile whose runtime or app-icon bundle did not load leaves the row unmounted, so the two guards in `desktop.js:258` and `publish.js:91` are not reachable from a real boot; G1 and G2 observe the row-never-applies behaviour instead. They stay as defensive code, not as cells.',
  },
  {
    id: 'U21',
    branch: '圖示服務的 `assets()` 拋出：動詞把拋出的訊息印成 `app-icon-unavailable`',
    surface: 'data',
    why: 'the sampleable artwork refusal is the service answering unreadable paths (D6, `publish.js:101–106`); a service whose `assets()` throws is a different input and no sample names it. The catch arm is `publish.js:96–99`.',
  },
  {
    id: 'U22',
    branch: '兩次開機之間跑應用自己的 install 階段（`advance: { install: true }`，一次更新的 relink）',
    surface: 'data',
    why: 'the product\'s install phase links every own bundle from the repository (`scripts/install-uniterra.mjs` step 4), so the next boot\'s `locateRepository` from the symlinked CLI resolves the repository checkout, not the machine\'s scratch checkout. The model therefore re-places the same state (`advance: { set: {} }`) for boot B, which samples the next run without changing which checkout the CLI resolves. The install phase itself is F3\'s (update) and the bench\'s `advance.install`; it is not this verb\'s branch.',
  },
]);

/**
 * The claims the model makes about the launch target without a machine: the
 * profile the packaged application boots and the profile the shell runs.
 */
export const structuralClaims = Object.freeze([
  {
    id: 'S1',
    claim: '電子應用 boot 的 profile 是 `desktop`，而它選取的 bundle 清單恰好等於清單為 `desktop` 宣告的成員、且順序相同。',
    clause: 'A12；`vendor/dsh-harness/apps/desktop/src/paths.ts:19`；REQ-A-J-2 的順序',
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

/** The machine class id of one decision, `state/result`. */
function machineIdOf(decision) {
  return decision.state + '/' + decision.result;
}

/** The machine with one id. */
function machineOf(id) {
  const machine = machines.find(candidate => candidate.id === id);
  if (machine === undefined) throw new Error('the model has no machine ' + JSON.stringify(id));
  return machine;
}

/** The decision a machine class walks. */
function decisionOfMachine(machine) {
  const decision = decisions.find(candidate => candidate.id === machine.decision);
  if (decision === undefined) throw new Error('the model has no decision ' + machine.decision);
  return decision;
}

/** The decision with one id. */
function decisionOfId(id) {
  const decision = decisions.find(candidate => candidate.id === id);
  if (decision === undefined) throw new Error('the model has no decision ' + id);
  return decision;
}

/** The gate cell with one id. */
function gateCellOf(id) {
  const cell = gateCells.find(candidate => candidate.id === id);
  if (cell === undefined) throw new Error('the model has no gate cell ' + JSON.stringify(id));
  return cell;
}

/** The decision-like object a machine's generated rows carry. */
function decisionLikeOfMachine(machine) {
  if (machine.decision !== undefined && machine.decision !== null) return decisionOfMachine(machine);
  const cell = gateCellOf(machine.gateCell);
  return { id: cell.id, gate: cell.gate, expect: cell.expect, clause: cell.clause };
}

/** The `cell` field of a generated row. */
function cellIdOf(decision) {
  return decision.state === undefined ? 'gate/' + decision.gate : machineIdOf(decision);
}

/** The term ids the model says hold on one machine's boot. */
function termsOn(machineId, boot) {
  return machineOf(machineId).terms[boot] ?? [];
}

/** The bench sample description for one machine class. */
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
    ...(machine.sample.application === undefined ? {} : { application: machine.sample.application }),
    ...(machine.sample.icon === undefined ? {} : { icon: machine.sample.icon }),
    ...(machine.sample.environment === undefined ? {} : { environment: machine.sample.environment }),
    ...(machine.sample.advance === undefined ? {} : { advance: machine.sample.advance }),
  };
}

/**
 * Refuse a model whose tables disagree, so a transcription slip ends the run
 * instead of generating a quietly wrong row.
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
    if (machine.decision === undefined || machine.decision === null) {
      if (machine.gateCell === undefined) throw new Error('the machine ' + machine.id + ' walks no decision and no gate cell');
      gateCellOf(machine.gateCell);
    } else {
      decisionOfMachine(machine);
    }
    for (const boot of ['A', 'B']) {
      for (const term of termsOn(machine.id, boot)) {
        if (!terms.some(candidate => candidate.id === term)) throw new Error('machine ' + machine.id + ' holds an unknown term ' + term);
      }
    }
    if (machine.boots !== 1 && machine.boots !== 2) throw new Error('machine ' + machine.id + ' names ' + String(machine.boots) + ' boots');
    if (termsOn(machine.id, 'B').length > 0 && machine.boots !== 2) {
      throw new Error('machine ' + machine.id + ' holds boot-B terms but places one run');
    }
  }
  for (const cell of gateCells) {
    const machine = machineOf(cell.machine);
    if (machine.gateCell !== cell.id) {
      throw new Error('the gate cell ' + cell.id + ' names ' + cell.machine + ', which the model says decides ' + JSON.stringify(machine.gateCell));
    }
    if (machine.boots !== cell.boots) {
      throw new Error('the gate cell ' + cell.id + ' names ' + String(cell.boots) + ' boots but its machine places ' + String(machine.boots));
    }
  }
  for (const term of terms) {
    const { machine, boot } = term.assertedOn;
    if (!termsOn(machine, boot).includes(term.id)) {
      throw new Error('the term ' + term.id + ' is asserted on ' + machine + ' boot ' + boot + ', which the model says does not hold it');
    }
  }
  for (const answer of judgementAnswers) {
    if (answer.machine === null) {
      if (answer.why === undefined) throw new Error('the judgement answer ' + answer.id + ' has no machine and no reason');
      continue;
    }
    if (answer.term === null) throw new Error('the judgement answer ' + answer.id + ' has a machine but no term');
    const machine = machineOf(answer.machine);
    if (!termsOn(answer.machine, 'A').includes(answer.term)) throw new Error('the answer ' + answer.id + ' names a term its machine does not hold');
    if (machine.decision === undefined) throw new Error('the answer ' + answer.id + ' names a gate machine, not a publication machine');
  }
}

assertModelConsistent();

/** The pairs one cell contributes, as `dimension=value|dimension=value`. */
function pairsOf(cell) {
  return ['state=' + cell.state + '|result=' + cell.result];
}

/** A greedy strength-2 covering array over the reachable cells. */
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

/** Whether a cell is the fully positive one, left to PTEST and the structural claim. */
function isFullyPositive(decision) {
  return decision.expect.kind === 'open' && decision.state === 'published';
}

/**
 * Build one generated row.
 * @param options - the row's identity and target.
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

/** One generated row for a gate cell. */
function gateRowOf(cell, index) {
  const machine = machineOf(cell.machine);
  const held = new Set(termsOn(machine.id, 'A'));
  return {
    array: 'ntest',
    row: index,
    gate: cell.gate,
    decision: cell.id,
    cell: 'gate/' + cell.gate,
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
 * @returns {{ ptest: object[], ntest: object[], ntestExcluded: object[], answers: object[] }} the arrays.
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
        why: 'negation constraint: this row asserts the fully positive cell (published → opened), which the PTEST rows and the structural claim S1 already carry, so it adds no refusal coverage',
      });
      continue;
    }
    ntest.push({ ...row, row: ntest.length + 1 });
  }
  for (const cell of gateCells) ntest.push(gateRowOf(cell, ntest.length + 1));
  const answers = judgementAnswers.map(answer => ({
    ...answer,
    decision: answer.machine === null ? null : machineOf(answer.machine).decision,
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

/** The verb's published-state detail: the application record was trusted. */
const publishedLine = 'using it without packaging';

/** The verb's line before it runs the packaging command. */
const packagingLine = 'packaging it from this checkout first';

/** The verb's packaged line's prefix. */
const packagedPrefix = 'uniterra: packaged uniterra ';

/** The verb's install decision: the tail of the `not installed` sentence. */
const installingLine = '; installing it';

/** The verb's installed line's prefix. */
const installedPrefix = 'uniterra: installed ';

/** The verb's open line's prefix. */
const openedPrefix = 'uniterra: opened ';

/** The verb's `install-app` line's tail. */
const installAppTail = 'the application can be opened from the Dock, the Finder or Spotlight';

/** The verb's decision to build: the tail of the not-built sentence. */
const buildingLine = 'building it from this checkout first';

/** The verb's line when the build record is trusted but the application is not published. */
const buildSkippedLine = '; using it without a build';

/** The verb's line before it spawns the build entry. */
const runningPrefix = 'uniterra: running ';

/** The stand-in build entry's own line. */
const buildEntryPrefix = 'uniterra-desktop-build:';

/** The stand-in packaging entry's own line. */
const packageEntryPrefix = 'uniterra-desktop-package:';

/** The stand-in `open`'s call log, as the bench reports it. */
function openCallsOf(boot) {
  return boot.desktopApp === null || boot.desktopApp === undefined || boot.desktopApp.open === undefined ? [] : boot.desktopApp.open.calls;
}

/** Whether a child's execPath is the environment's node inside this machine's home. */
function runsInEnvironmentNode(execPath, sample) {
  const scratch = basename(dirname(sample.machine.home));
  return execPath.includes('/' + scratch + '/home/runtime/node/');
}

/** The SHA-256 of a file the bench placed, or the empty string when it cannot be read. */
function digestOfFile(path) {
  try {
    return createHash('sha256').update(readFileSync(path)).digest('hex');
  } catch {
    return '';
  }
}

/** The application record a boot left, or null when the sample carries no application. */
function appRecordOf(boot) {
  return boot.desktopApp === null || boot.desktopApp === undefined ? null : boot.desktopApp.record;
}

/** Whether the record after a boot is a publication of this machine. */
function recordIsPublication(boot, sample) {
  const record = appRecordOf(boot);
  if (record === null || record.kind !== 'object') return false;
  if (record.productName !== 'uniterra' || record.identifier !== 'com.uniterra.desktop') return false;
  if (record.repository !== sample.checkout.root) return false;
  if (record.appPath !== sample.application.appPath) return false;
  if (record.version !== sample.application.version) return false;
  return record.shellDigest === sample.application.shellDigest;
}

/** Whether the record after a boot says the installed copy came from this publication. */
function recordIsInstalledCurrent(boot, sample) {
  const record = appRecordOf(boot);
  return record !== null && record.kind === 'object' &&
    record.installedPath === sample.application.installedPath &&
    record.installedFrom === record.publishedAt;
}

/** The published bundle's identifier after a boot, or null. */
function publishedIdentifier(boot) {
  const published = boot.desktopApp === null || boot.desktopApp === undefined ? null : boot.desktopApp.published;
  return published === null || published.info === null ? null : published.info.identifier;
}

/** The installed bundle's identifier after a boot, or null. */
function installedIdentifier(boot) {
  const installed = boot.desktopApp === null || boot.desktopApp === undefined ? null : boot.desktopApp.installed;
  return installed === null || installed.info === null ? null : installed.info.identifier;
}

/** The first line starting with a prefix, or undefined. */
function lineStartingWith(boot, prefix) {
  return boot.stdout.find(line => line.startsWith(prefix));
}

/** The first stderr line starting with a prefix, or undefined. */
function stderrLineStartingWith(boot, prefix) {
  return boot.stderr.find(line => line.startsWith(prefix));
}

/** The stand-in packaging entry's report, parsed from its own stdout lines. */
function packageReportOf(boot) {
  const ran = boot.stdout.find(line => line.startsWith(packageEntryPrefix + ' ran '));
  const node = boot.stdout.find(line => line.startsWith(packageEntryPrefix + ' node '));
  const env = boot.stdout.find(line => line.startsWith(packageEntryPrefix + ' env '));
  const brand = boot.stdout.find(line => line.startsWith(packageEntryPrefix + ' brand '));
  if (ran === undefined) return null;
  const ranMatch = /^uniterra-desktop-package: ran (.*) in (.+)$/.exec(ran);
  const nodeMatch = node === undefined ? null : /^uniterra-desktop-package: node (\S+) at (.+)$/.exec(node);
  const envMatch = env === undefined ? null : /^uniterra-desktop-package: env store=(.*?) path=(.*?) electron=(.*)$/.exec(env);
  const brandMatch = brand === undefined ? null : /^uniterra-desktop-package: brand product=(.*?) id=(.*?) icon=(.*?) iconPresent=(\S+)$/.exec(brand);
  return {
    ran,
    args: ranMatch === null ? [] : ranMatch[1].split(' '),
    cwd: ranMatch === null ? null : ranMatch[2],
    node: nodeMatch === null ? null : { version: nodeMatch[1], execPath: nodeMatch[2] },
    env: envMatch === null ? null : { store: envMatch[1], path: envMatch[2].split(','), electron: envMatch[3] },
    brand: brandMatch === null ? null : { product: brandMatch[1], id: brandMatch[2], icon: brandMatch[3], iconPresent: brandMatch[4] },
  };
}

/** The stand-in build entry's report, parsed from its own stdout lines. */
function buildReportOf(boot) {
  const node = boot.stdout.find(line => line.startsWith(buildEntryPrefix + ' node '));
  const env = boot.stdout.find(line => line.startsWith(buildEntryPrefix + ' env '));
  const nodeMatch = node === undefined ? null : /^uniterra-desktop-build: node (\S+) at (.+)$/.exec(node);
  const envMatch = env === undefined ? null : /^uniterra-desktop-build: env electron=(.*?) store=(.*)$/.exec(env);
  return {
    node: nodeMatch === null ? null : { version: nodeMatch[1], execPath: nodeMatch[2] },
    env: envMatch === null ? null : { electron: envMatch[1], store: envMatch[2] },
  };
}

/** The package version the machine's bundle declares (from the bench's placed facts). */
function expectedVersion(sample) {
  return sample.application === null ? null : sample.application.version;
}

/** The `install-app` final line: the installed line carrying the can-be-opened sentence. */
function installAppLineOf(boot) {
  return boot.stdout.find(line => line.startsWith(installedPrefix) && line.includes(installAppTail));
}

/**
 * The refusal markers a decision's own sentence carries, derived from the
 * machine's ending rather than copied from one sample.
 */
function refusalMarkers(decision, sample) {
  if (decision.id === 'D3') {
    const build = sample.checkout === null ? null : sample.checkout.build;
    return ['the desktop build failed (exit ' + String(build.status) + ')', 'No application was published', 'the next run builds again'];
  }
  if (decision.id === 'D4') {
    const packaging = sample.application.packaging;
    if (packaging.bundle === 'foreign-identity') {
      return ['package-failed: the packaged application carries com.example.other, not com.uniterra.desktop', 'No application was installed'];
    }
    return ['package-failed: the packaging run ended with exit 1', 'No application was installed'];
  }
  if (decision.id === 'D5') {
    return ['no checkout carrying scripts/build-vendored-dsh.mjs was found', 'there is nothing to build the desktop from', 'No application was published.'];
  }
  if (decision.id === 'D6') {
    return ['app-icon-unavailable: the app-icon service names no readable macIcon', 'No application was installed.'];
  }
  if (decision.id === 'G3') {
    return ['environment-not-configured: the environment this product installs into its home is not ready', 'environment-broken', '(flow F1)', 'No application was published.'];
  }
  if (decision.id === 'G6') {
    return ['foreign-application: the bundle at', ', not com.uniterra.desktop', 'Nothing was replaced.'];
  }
  if (decision.id === 'G7') {
    return ['app-missing: the application at', 'could not be opened (open exit ' + String(sample.application.open.status) + ')'];
  }
  return [];
}

/** The markers a refusal's message must not carry: it is the branch it names, not a neighbour. */
const refusalExcludes = Object.freeze({
  D3: ['package-failed', 'app-icon-unavailable', 'foreign-application', 'app-missing', 'environment-not-configured', 'uniterra: opened ', 'uniterra-desktop-package:', 'installing it', 'installed '],
  D4: ['the desktop build failed', 'app-icon-unavailable', 'foreign-application', 'app-missing', 'environment-not-configured', 'uniterra: opened ', 'uniterra-bench-open:', 'installing it', 'installed '],
  D5: ['the desktop build failed', 'package-failed', 'app-icon-unavailable', 'foreign-application', 'app-missing', 'environment-not-configured', 'uniterra: opened ', 'uniterra-desktop-package:', 'uniterra-bench-open:', 'installing it', 'installed '],
  D6: ['the desktop build failed', 'package-failed', 'foreign-application', 'app-missing', 'environment-not-configured', 'uniterra: opened ', 'uniterra-desktop-package:', 'installing it', 'installed '],
  G3: ['the desktop build failed', 'package-failed', 'app-icon-unavailable', 'foreign-application', 'app-missing', 'uniterra: opened ', 'uniterra-desktop-package:', 'installing it', 'installed '],
  G6: ['the desktop build failed', 'package-failed', 'app-icon-unavailable', 'app-missing', 'environment-not-configured', 'uniterra: opened ', 'uniterra-desktop-package:', 'installing it'],
  G7: ['the desktop build failed', 'package-failed', 'app-icon-unavailable', 'foreign-application', 'environment-not-configured', 'uniterra: opened ', 'uniterra-desktop-package:', 'installing it'],
});

/** The failure markers a successful publication/open must not carry. */
const successExcludes = Object.freeze([
  'the desktop build failed',
  'package-failed',
  'app-icon-unavailable',
  'foreign-application',
  'app-missing',
  'environment-not-configured',
]);

/**
 * Judge the first run of one decision-like object (a decision or a gate cell)
 * against its expectation.
 * @returns the problems found; empty means the expectation held.
 */
export function judgeDecision(decision, boot, sample) {
  const problems = [];
  if (boot.manager.kind !== 'record') {
    problems.push('the boot left no startup-check record, so its outcome may be the check\'s: ' + JSON.stringify(boot.manager.why ?? boot.manager.kind));
  }
  if (decision.expect.kind === 'open' || decision.expect.kind === 'install') {
    for (const marker of successExcludes) {
      if (messageOf(boot).includes(marker)) problems.push('the run was not clean, the verb says: ' + JSON.stringify(messageOf(boot)));
    }
    if (decision.expect.packaged) {
      const packageReport = packageReportOf(boot);
      if (packageReport === null) problems.push('the verb never ran the packaging stand-in: no ' + JSON.stringify(packageEntryPrefix + ' ran …') + ' line on stdout');
      const packagedAt = stdoutIndex(boot, packagedPrefix);
      if (packagedAt === -1) {
        problems.push('the verb never said it packaged the application: no ' + JSON.stringify(packagedPrefix + '…') + ' line on stdout');
      } else if (
        !boot.stdout[packagedAt].includes(
          ' ' + productVersion + ' at ' + sample.application.appPath + ' (application bundle ' + expectedVersion(sample) + ')',
        )
      ) {
        problems.push('the packaged line does not name the product version, the path and the bundle\'s version: ' + JSON.stringify(boot.stdout[packagedAt]));
      }
      const packagingAt = stdoutIndex(boot, packagingLine);
      const installingAt = stdoutIndex(boot, installingLine);
      if (packagingAt === -1) problems.push('the verb did not say it was packaging the checkout');
      if (installingAt !== -1 && packagingAt !== -1 && packagingAt > installingAt) {
        problems.push('the install line came before the packaging decision');
      }
      if (!recordIsPublication(boot, sample)) {
        problems.push('after the run the application record is not a publication of this machine: ' + JSON.stringify(appRecordOf(boot)));
      }
      if (publishedIdentifier(boot) !== 'com.uniterra.desktop') {
        problems.push('the published bundle does not declare com.uniterra.desktop: ' + JSON.stringify(boot.desktopApp.published));
      }
    } else {
      if (stdoutSays(boot, packagingLine) || stdoutSays(boot, packageEntryPrefix)) {
        problems.push('the verb packaged a checkout whose application was already published (stdout: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra'))) + ')');
      }
      if (!recordIsPublication(boot, sample)) {
        problems.push('the published machine\'s application record is not a publication of this machine: ' + JSON.stringify(appRecordOf(boot)));
      }
    }
    if (decision.expect.install === 'ran') {
      const installingAt = stdoutIndex(boot, installingLine);
      if (installingAt === -1) problems.push('the verb did not say it was installing the application');
      const installedAt = stdoutIndex(boot, installedPrefix);
      if (installedAt === -1) problems.push('the verb never printed an installed line');
      else if (!boot.stdout[installedAt].includes(sample.application.installedPath)) {
        problems.push('the installed line does not name the applications path: ' + JSON.stringify(boot.stdout[installedAt]));
      }
      if (!recordIsInstalledCurrent(boot, sample)) {
        problems.push('after the run the record does not say the installed copy came from this publication: ' + JSON.stringify(appRecordOf(boot)));
      }
      if (installedIdentifier(boot) !== 'com.uniterra.desktop') {
        problems.push('the installed copy does not declare com.uniterra.desktop: ' + JSON.stringify(boot.desktopApp.installed));
      }
    } else {
      if (stdoutSays(boot, installingLine)) problems.push('the verb installed an application that was already current');
      if (!stdoutSays(boot, 'the application is installed at ' + sample.application.installedPath + '; using it')) {
        problems.push('the verb did not say the installed copy is current and used: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:'))));
      }
    }
    if (decision.expect.opened) {
      const openedAt = stdoutIndex(boot, openedPrefix);
      if (openedAt === -1) problems.push('the verb never printed an opened line');
      else if (!boot.stdout[openedAt].includes(sample.application.installedPath)) {
        problems.push('the opened line does not name the installed path: ' + JSON.stringify(boot.stdout[openedAt]));
      }
      const calls = openCallsOf(boot);
      if (calls.length === 0) problems.push('the stand-in open was never called');
      else if (!calls[calls.length - 1].includes(sample.application.installedPath)) {
        problems.push('the stand-in open was called with another path: ' + JSON.stringify(calls[calls.length - 1]));
      }
    } else {
      if (stdoutSays(boot, openedPrefix)) problems.push('the install-app run still printed an opened line');
      if (openCallsOf(boot).length !== 0) problems.push('the install-app run still called the stand-in open');
      if (installAppLineOf(boot) === undefined) {
        problems.push('the install-app run did not print its installed/can-be-opened line: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:'))));
      }
    }
    if (boot.outcome !== 'exited') problems.push('the launcher reports ' + JSON.stringify(boot.outcome) + ' after the verb; a verb that ends the start with 0 without the tree becoming ready is `exited`');
    if (boot.failure !== null) problems.push('the run carries a failure message, so it was reported as a failed start: ' + JSON.stringify(boot.failure.message));
    if (boot.exitCode !== decision.expect.exitCode) {
      problems.push('the verb ended the start with ' + JSON.stringify(boot.exitCode) + ', not ' + String(decision.expect.exitCode));
    }
    return problems;
  }

  if (boot.outcome !== 'failed') problems.push('the run reached ' + JSON.stringify(boot.outcome) + ' instead of failing the start');
  if (boot.ready !== false) problems.push('the boot reports ready=' + JSON.stringify(boot.ready) + ' on a start the model says must refuse');
  if (boot.exitCode !== decision.expect.exitCode) problems.push('the refusal ended with ' + JSON.stringify(boot.exitCode) + ', not ' + String(decision.expect.exitCode));
  if (stdoutSays(boot, openedPrefix)) problems.push('the refusal still reached the open (stdout: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra'))) + ')');
  const openCalls = openCallsOf(boot);
  if (decision.expect.ending !== 'open' && openCalls.length !== 0) problems.push('the refusal still called the stand-in open: ' + JSON.stringify(openCalls));
  const message = messageOf(boot);
  for (const marker of refusalMarkers(decision, sample)) {
    if (!message.includes(marker)) problems.push('the refusal does not name ' + JSON.stringify(marker) + ': ' + JSON.stringify(message));
  }
  for (const marker of refusalExcludes[decision.id] ?? []) {
    if (message.includes(marker)) problems.push('the refusal carries ' + JSON.stringify(marker) + ', which is another branch: ' + JSON.stringify(message));
  }
  if (decision.expect.ending === 'build') {
    if (stdoutSays(boot, packageEntryPrefix)) problems.push('a failed build still ran the packaging stand-in');
    if (stdoutSays(boot, installingLine)) problems.push('a failed build still installed an application');
  }
  if (decision.expect.ending === 'package') {
    if (!stdoutSays(boot, packageEntryPrefix)) problems.push('the package-failed refusal came without the packaging stand-in running');
    if (stdoutSays(boot, installingLine)) problems.push('a failed package still installed an application');
  }
  if (decision.expect.ending === 'icon') {
    if (stdoutSays(boot, packageEntryPrefix)) problems.push('the icon refusal still ran the packaging stand-in');
  }
  if (decision.expect.ending === 'no-checkout' || decision.expect.ending === 'environment') {
    for (const marker of [buildingLine, runningPrefix, packageEntryPrefix, packagedPrefix, installingLine, installedPrefix]) {
      if (stdoutSays(boot, marker)) problems.push('a start that refused before the build still shows ' + JSON.stringify(marker));
    }
  }
  if (decision.expect.ending === 'foreign') {
    if (stdoutSays(boot, installingLine)) problems.push('the foreign-application refusal still installed over the bundle');
    if (installedIdentifier(boot) !== 'com.example.other') problems.push('the foreign bundle was replaced: ' + JSON.stringify(boot.desktopApp.installed));
  }
  if (decision.expect.ending === 'open') {
    if (!recordIsInstalledCurrent(boot, sample)) problems.push('the open failure changed the installed copy\'s record: ' + JSON.stringify(appRecordOf(boot)));
  }
  if (decision.expect.record === 'absent') {
    const record = appRecordOf(boot);
    if (record === null || record.kind !== 'absent') problems.push('the refusal left an application record: ' + JSON.stringify(record));
  }
  if (decision.expect.record === 'unchanged') {
    const record = appRecordOf(boot);
    if (record === null || record.kind !== 'object') problems.push('the refusal left no readable application record: ' + JSON.stringify(record));
    else if (record.installedPath !== sample.application.installedPath || record.installedFrom !== record.publishedAt) {
      problems.push('the refusal changed the record\'s installed copy: ' + JSON.stringify(record));
    }
  }
  if (decision.expect.record === 'none') {
    const record = appRecordOf(boot);
    if (record !== null && record.kind !== 'absent') problems.push('a machine with no checkout reports an application record: ' + JSON.stringify(record));
  }
  return problems;
}

/**
 * Judge a machine's second run against the boundary behaviour its cell owes.
 * @returns the problems found.
 */
export function judgeNextRun(decision, boot, sample) {
  const nextRun = decision.expect.nextRun;
  if (nextRun === null || nextRun === undefined) return [];
  const problems = [];
  if (boot.manager.kind !== 'record') {
    problems.push('the boot left no startup-check record, so its outcome may be the check\'s');
  }
  if (nextRun === 'open-installed') {
    if (!stdoutSays(boot, publishedLine)) problems.push('the next run does not say the recorded application is present and used without packaging');
    if (stdoutSays(boot, packagingLine) || stdoutSays(boot, packageEntryPrefix)) problems.push('the next run packaged a checkout whose application is published');
    if (stdoutSays(boot, buildingLine)) problems.push('the next run built a checkout whose application is published');
    if (stdoutSays(boot, installingLine)) problems.push('the next run installed an application that is current');
    if (!stdoutSays(boot, openedPrefix)) problems.push('the next run did not open the installed application');
    const calls = openCallsOf(boot);
    if (calls.length === 0) problems.push('the next run did not call the stand-in open');
    else if (!calls[calls.length - 1].includes(sample.application.installedPath)) problems.push('the next run called the stand-in open with another path: ' + JSON.stringify(calls[calls.length - 1]));
    if (boot.outcome !== 'exited') problems.push('the next run reports ' + JSON.stringify(boot.outcome) + ' after the verb, not `exited`');
    if (boot.failure !== null) problems.push('the next run reports the open as a failed start: ' + JSON.stringify(boot.failure.message));
    if (boot.exitCode !== 0) problems.push('the next run ended with ' + JSON.stringify(boot.exitCode) + ', not 0');
    if (!recordIsPublication(boot, sample)) problems.push('the next run\'s application record is not a publication of this machine: ' + JSON.stringify(appRecordOf(boot)));
    if (!recordIsInstalledCurrent(boot, sample)) problems.push('the next run\'s record does not say the installed copy came from this publication: ' + JSON.stringify(appRecordOf(boot)));
    return problems;
  }
  if (nextRun === 'installed') {
    if (!stdoutSays(boot, 'the application is installed at ' + sample.application.installedPath + '; using it')) {
      problems.push('the next install-app run does not say the installed copy is current');
    }
    if (stdoutSays(boot, installingLine)) problems.push('the next install-app run installed an application that is current');
    if (stdoutSays(boot, openedPrefix) || openCallsOf(boot).length !== 0) problems.push('the next install-app run opened the application');
    if (!stdoutSays(boot, installedPrefix) || !stdoutSays(boot, installAppTail)) problems.push('the next install-app run did not print its installed line');
    if (boot.exitCode !== 0) problems.push('the next install-app run ended with ' + JSON.stringify(boot.exitCode) + ', not 0');
    return problems;
  }
  if (nextRun === 'build-again') {
    if (!stdoutSays(boot, buildingLine)) problems.push('the next run did not build again after a failed build');
    if (!stdoutSays(boot, runningPrefix)) problems.push('the next run did not spawn the build entry again');
    if (stdoutSays(boot, packageEntryPrefix)) problems.push('the next run packaged what a failed build did not produce');
    if (stdoutSays(boot, openedPrefix)) problems.push('the next run opened after a failed build');
    const marker = refusalMarkers(decision, sample)[0];
    if (!messageOf(boot).includes(marker)) problems.push('the next run\'s refusal does not name ' + JSON.stringify(marker) + ': ' + JSON.stringify(messageOf(boot)));
    const record = appRecordOf(boot);
    if (record === null || record.kind !== 'absent') problems.push('the next run finds an application record after a failed build: ' + JSON.stringify(record));
    return problems;
  }
  if (nextRun === 'repackage') {
    if (!stdoutSays(boot, packageEntryPrefix)) problems.push('the next run did not run the packaging stand-in again');
    if (stdoutSays(boot, installingLine)) problems.push('the next run installed an application a failed package did not produce');
    if (stdoutSays(boot, openedPrefix)) problems.push('the next run opened after a failed package');
    const marker = refusalMarkers(decision, sample)[0];
    if (!messageOf(boot).includes(marker)) problems.push('the next run\'s refusal does not name ' + JSON.stringify(marker) + ': ' + JSON.stringify(messageOf(boot)));
    const record = appRecordOf(boot);
    if (record === null || record.kind !== 'absent') problems.push('the next run finds an application record after a failed package: ' + JSON.stringify(record));
    return problems;
  }
  return problems;
}

/**
 * Judge one gate cell against its machine's sample.
 * @returns the problems found; empty means the cell held.
 */
function judgeSilent(cell, sample) {
  const problems = [];
  const boot = sample.boots[0];
  if (boot === undefined) return ['the sample carries no boot A'];
  if (boot.outcome !== 'started') problems.push('the launcher reports ' + JSON.stringify(boot.outcome) + ', not a tree that mounted without the verb row');
  if (boot.ready !== true) problems.push('the tree did not reach ready, so "the row never applied" is not the reason nothing ran');
  const verbLines = boot.stdout.filter(line => line.startsWith('uniterra:'));
  if (verbLines.length !== 0) problems.push('the verb row ran although a required service is missing: ' + JSON.stringify(verbLines));
  const record = appRecordOf(boot);
  if (record !== null && record.kind !== 'absent') problems.push('a row that never applied left an application record: ' + JSON.stringify(record));
  if (openCallsOf(boot).length !== 0) problems.push('a row that never applied called the stand-in open');
  if (boot.manager.kind !== 'record') problems.push('the boot left no startup-check record, so the tree did not reach the profile mount: ' + JSON.stringify(boot.manager.why ?? boot.manager.kind));
  if (!stderrSays(boot, 'did not activate')) problems.push('the loader did not report an entry that did not activate: ' + JSON.stringify(boot.stderr.slice(-4)));
  if (cell.id === 'G1' && !stderrSays(boot, 'uniterra-runtime')) problems.push('the loader\'s warning does not name the missing runtime bundle: ' + JSON.stringify(boot.stderr.slice(-4)));
  if (cell.id === 'G2' && !stderrSays(boot, 'uniterra-app-icon')) problems.push('the loader\'s warning does not name the missing app-icon bundle: ' + JSON.stringify(boot.stderr.slice(-4)));
  return problems;
}

/**
 * Judge one gate cell against its machine's sample.
 * @returns the problems found; empty means the cell held.
 */
export function judgeGateCell(cell, sample) {
  const problems = [];
  const bootA = sample.boots[0];
  if (bootA === undefined) return ['the sample carries no boot A'];
  if (cell.expect.kind === 'silent') return judgeSilent(cell, sample);
  const decisionLike = { id: cell.id, expect: cell.expect, clause: cell.clause };
  problems.push(...judgeDecision(decisionLike, bootA, sample));
  if (cell.boots === 2) {
    if (sample.boots.length < 2) problems.push('the machine places two runs but the sample carries ' + String(sample.boots.length));
    else problems.push(...judgeNextRun(decisionLike, sample.boots[1], sample));
  }
  if (cell.id === 'G3') {
    for (const marker of [buildingLine, runningPrefix, packageEntryPrefix, packagedPrefix, installingLine, installedPrefix, openedPrefix]) {
      if (stdoutSays(bootA, marker)) problems.push('the environment refusal still shows ' + JSON.stringify(marker) + ': ' + JSON.stringify(bootA.stdout.filter(line => line.startsWith('uniterra'))));
    }
  }
  if (cell.id === 'G4' || cell.id === 'G5') {
    if (!stdoutSays(bootA, publishedLine)) problems.push('the published machine did not say it used the publication without packaging');
    if (stdoutSays(bootA, packageEntryPrefix)) problems.push('the published machine ran the packaging stand-in');
  }
  if (cell.id === 'G6') {
    if (installedIdentifier(bootA) !== 'com.example.other') problems.push('the foreign bundle is gone after the refusal: ' + JSON.stringify(bootA.desktopApp.installed));
    if (stdoutSays(bootA, installingLine)) problems.push('the foreign-application refusal still installed over the bundle');
  }
  if (cell.id === 'G7') {
    if (!recordIsInstalledCurrent(bootA, sample)) problems.push('the open failure left the installed copy\'s record changed: ' + JSON.stringify(appRecordOf(bootA)));
  }
  if (cell.id === 'G8') {
    if (openCallsOf(bootA).length !== 0) problems.push('the install-app cell called the stand-in open');
  }
  return problems;
}

/** The judges for the model's terms, one per term. */
const termJudges = Object.freeze({
  'no-checkout-refused': boot => {
    const problems = [];
    if (boot.outcome !== 'failed') problems.push('the run reached ' + JSON.stringify(boot.outcome) + ' instead of failing the start');
    const message = messageOf(boot);
    if (!message.includes('no checkout carrying scripts/build-vendored-dsh.mjs was found')) {
      problems.push('the failure does not name the missing checkout: ' + JSON.stringify(message));
    }
    if (!message.includes('No application was published.')) problems.push('the failure does not say no application was published: ' + JSON.stringify(message));
    if (!message.startsWith('uniterra: ')) problems.push('the failure is not the verb\'s own line: ' + JSON.stringify(message));
    return problems;
  },
  'no-checkout-says-why': boot => {
    const message = messageOf(boot);
    const problems = [];
    if (!message.includes('no checkout carrying scripts/build-vendored-dsh.mjs was found')) problems.push('the refusal does not name the entry it looked for: ' + JSON.stringify(message));
    if (!/above this bundle or the installation \(\/.+\)/.test(message)) problems.push('the refusal does not name the anchor it searched from: ' + JSON.stringify(message));
    if (!message.includes('there is nothing to build the desktop from')) problems.push('the refusal does not say why there is nothing to build: ' + JSON.stringify(message));
    return problems;
  },
  'nothing-published-without-a-checkout': (boot, sample) => {
    const problems = [];
    for (const [what, marker] of [['the build', buildingLine], ['the build entry spawn', runningPrefix], ['the packaging stand-in', packageEntryPrefix], ['the packaged line', packagedPrefix], ['the install', installingLine], ['the installed line', installedPrefix], ['the open', openedPrefix]]) {
      if (stdoutSays(boot, marker)) problems.push('a start with no checkout still shows ' + what + ': ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra'))));
    }
    if (boot.desktopApp !== null && appRecordOf(boot) !== null && appRecordOf(boot).kind !== 'absent') problems.push('the refusal left an application record: ' + JSON.stringify(appRecordOf(boot)));
    return problems;
  },
  'check-ran-before-the-verb': (boot, sample) => {
    const problems = [];
    if (boot.manager.kind !== 'record') {
      problems.push('the boot left no startup-check record, so the failure may be the check\'s: ' + JSON.stringify(boot.manager.why ?? boot.manager.kind));
    } else if (boot.manager.bundled.length !== sample.declared.length) {
      problems.push('the record names ' + String(boot.manager.bundled.length) + ' members but the manifest declares ' + String(sample.declared.length));
    }
    if (!messageOf(boot).startsWith('uniterra: ')) problems.push('the failure line is not the CLI verb\'s: ' + JSON.stringify(messageOf(boot)));
    return problems;
  },
  'no-apply-without-the-runtime': boot => {
    const problems = [];
    if (boot.outcome !== 'started') problems.push('the run reached ' + JSON.stringify(boot.outcome) + ', not a tree that mounted without the verb row');
    if (boot.ready !== true) problems.push('the tree did not reach ready, so "the row never applied" is not the reason nothing ran');
    if (boot.stdout.some(line => line.startsWith('uniterra:'))) problems.push('the verb row ran although the runtime service is missing: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:'))));
    if (!stderrSays(boot, 'did not activate') || !stderrSays(boot, 'uniterra-runtime')) problems.push('the loader did not report the missing runtime bundle as an entry that did not activate: ' + JSON.stringify(boot.stderr.slice(-4)));
    const record = appRecordOf(boot);
    if (record !== null && record.kind !== 'absent') problems.push('a row that never applied left an application record: ' + JSON.stringify(record));
    if (boot.desktopApp !== null && openCallsOf(boot).length !== 0) problems.push('a row that never applied called the stand-in open');
    return problems;
  },
  'no-apply-without-the-artwork': boot => {
    const problems = [];
    if (boot.outcome !== 'started') problems.push('the run reached ' + JSON.stringify(boot.outcome) + ', not a tree that mounted without the verb row');
    if (boot.ready !== true) problems.push('the tree did not reach ready, so "the row never applied" is not the reason nothing ran');
    if (boot.stdout.some(line => line.startsWith('uniterra:'))) problems.push('the verb row ran although the app-icon service is missing: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:'))));
    if (!stderrSays(boot, 'did not activate') || !stderrSays(boot, 'uniterra-app-icon')) problems.push('the loader did not report the missing app-icon bundle as an entry that did not activate: ' + JSON.stringify(boot.stderr.slice(-4)));
    const record = appRecordOf(boot);
    if (record !== null && record.kind !== 'absent') problems.push('a row that never applied left an application record: ' + JSON.stringify(record));
    return problems;
  },
  'environment-not-ready-refuses-by-name': boot => {
    const problems = [];
    const message = messageOf(boot);
    if (!message.startsWith('uniterra: environment-not-configured:')) problems.push('the refusal is not the verb\'s environment-not-configured line: ' + JSON.stringify(message));
    for (const marker of ['is not ready (', 'environment-broken', '(flow F1)', 'No application was published.']) {
      if (!message.includes(marker)) problems.push('the refusal does not carry ' + JSON.stringify(marker) + ': ' + JSON.stringify(message));
    }
    if (boot.manager.kind !== 'record') problems.push('the boot left no startup-check record, so the refusal may be the check\'s: ' + JSON.stringify(boot.manager.why ?? boot.manager.kind));
    if (boot.outcome !== 'failed') problems.push('the run reached ' + JSON.stringify(boot.outcome) + ' instead of failing the start');
    return problems;
  },
  'no-publication-without-a-ready-environment': boot => {
    const problems = [];
    for (const [what, marker] of [['the build', buildingLine], ['the build entry spawn', runningPrefix], ['the packaging stand-in', packageEntryPrefix], ['the packaged line', packagedPrefix], ['the install', installingLine], ['the installed line', installedPrefix], ['the open', openedPrefix]]) {
      if (stdoutSays(boot, marker)) problems.push('a start with a broken environment still shows ' + what + ': ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra'))));
    }
    const record = appRecordOf(boot);
    if (record !== null && record.kind !== 'absent') problems.push('a publication that never ran left an application record: ' + JSON.stringify(record));
    return problems;
  },
  'published-record-absent-repackages': boot => {
    const at = boot.stdout.findIndex(line => line.includes('no published application is recorded at') && line.includes('; packaging it from this checkout first'));
    return at === -1 ? ['no line both names the absent publication and says the verb is packaging: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:')))] : [];
  },
  'stale-shell-repackages': (boot, sample) => {
    const problems = [];
    const at = boot.stdout.findIndex(line => line.includes('was packaged from another build of this shell') && line.includes('; packaging it from this checkout first'));
    if (at === -1) problems.push('no line names the stale shell and says the verb is packaging: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:'))));
    if (!stdoutSays(boot, buildSkippedLine)) problems.push('the machine is built, so the verb should say it uses the build without building: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:'))));
    if (!stdoutSays(boot, packageEntryPrefix)) problems.push('the stale shell was named but the packaging stand-in never ran');
    if (!recordIsPublication(boot, sample)) problems.push('the repackaged machine\'s record is not a publication of this machine: ' + JSON.stringify(appRecordOf(boot)));
    if (!stdoutSays(boot, openedPrefix)) problems.push('the repackaged machine did not open the application');
    return problems;
  },
  'published-machine-skips-packaging': (boot, sample) => {
    const problems = [];
    const at = boot.stdout.findIndex(line => line.includes('is present (') && line.includes('; using it without packaging'));
    if (at === -1) problems.push('no line says the recorded application is present and used without packaging: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:'))));
    if (stdoutSays(boot, packagingLine) || stdoutSays(boot, packageEntryPrefix)) problems.push('the published machine ran the packaging step');
    if (stdoutSays(boot, buildingLine)) problems.push('the published machine ran the build');
    if (!stdoutSays(boot, 'the application is installed at ' + sample.application.installedPath + '; using it')) {
      problems.push('the verb did not say the installed copy is current and used: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:'))));
    }
    if (stdoutSays(boot, installingLine)) problems.push('the published machine installed over a current copy');
    return problems;
  },
  'opens-the-installed-copy': (boot, sample) => {
    const problems = [];
    const at = stdoutIndex(boot, openedPrefix);
    if (at === -1) problems.push('the verb never printed an opened line');
    else if (!boot.stdout[at].includes(sample.application.installedPath)) problems.push('the opened line does not name the installed path: ' + JSON.stringify(boot.stdout[at]));
    const calls = openCallsOf(boot);
    if (calls.length === 0) problems.push('the stand-in open was never called');
    else if (!calls[calls.length - 1].includes(sample.application.installedPath)) problems.push('the stand-in open was called with another path: ' + JSON.stringify(calls[calls.length - 1]));
    if (boot.outcome !== 'exited') problems.push('the launched boot reports ' + JSON.stringify(boot.outcome) + ' instead of the `exited` a launch-and-exit start is');
    if (boot.failure !== null) problems.push('the launched boot carries a failure message: ' + JSON.stringify(boot.failure.message));
    if (boot.exitCode !== 0) problems.push('the verb ended the start with ' + JSON.stringify(boot.exitCode) + ' instead of 0');
    return problems;
  },
  'second-run-after-publication-opens': (boot, sample) => {
    const problems = [];
    if (!stdoutSays(boot, publishedLine)) problems.push('the next run does not say the recorded application is used without packaging');
    if (stdoutSays(boot, packagingLine) || stdoutSays(boot, packageEntryPrefix)) problems.push('the next run packaged a published checkout');
    if (stdoutSays(boot, buildingLine)) problems.push('the next run built a published checkout');
    if (stdoutSays(boot, installingLine)) problems.push('the next run installed a current copy');
    if (!stdoutSays(boot, 'the application is installed at ' + sample.application.installedPath + '; using it')) problems.push('the next run does not say the installed copy is current');
    if (!stdoutSays(boot, openedPrefix)) problems.push('the next run did not open the application');
    if (boot.exitCode !== 0) problems.push('the next run ended with ' + JSON.stringify(boot.exitCode) + ', not 0');
    if (!recordIsPublication(boot, sample)) problems.push('the next run\'s record is not a publication of this machine: ' + JSON.stringify(appRecordOf(boot)));
    return problems;
  },
  'build-runs-before-packaging': (boot, sample) => {
    const problems = [];
    const buildAt = stdoutIndex(boot, buildingLine);
    const runningAt = stdoutIndex(boot, runningPrefix);
    const packageAt = stdoutIndex(boot, packageEntryPrefix);
    if (buildAt === -1) problems.push('the verb did not enter the build: no ' + JSON.stringify(buildingLine) + ' line');
    if (runningAt === -1) problems.push('the verb did not spawn the build entry: no `running <entry>` line');
    else if (!boot.stdout[runningAt].includes(sample.checkout.buildEntry)) problems.push('the `running` line does not name this machine\'s build entry: ' + JSON.stringify(boot.stdout[runningAt]));
    if (packageAt === -1) problems.push('the packaging stand-in never ran');
    if (buildAt !== -1 && packageAt !== -1 && buildAt > packageAt) problems.push('the packaging line came before the build');
    if (runningAt !== -1 && packageAt !== -1 && runningAt > packageAt) problems.push('the build entry spawn came after the packaging');
    if (!stdoutSays(boot, buildEntryPrefix)) problems.push('the stand-in build entry never printed its own line');
    return problems;
  },
  'build-records-the-completion': (boot, sample) => {
    const problems = [];
    const record = boot.desktopBuild === null ? null : boot.desktopBuild.record;
    if (record === null || record.kind !== 'object') problems.push('the build left no completed-build record: ' + JSON.stringify(record));
    else {
      if (record.schemaVersion !== 1) problems.push('the build record\'s schemaVersion is ' + JSON.stringify(record.schemaVersion) + ', not 1');
      if (record.repository !== sample.checkout.root) problems.push('the build record names ' + JSON.stringify(record.repository) + ', not this checkout ' + JSON.stringify(sample.checkout.root));
    }
    const artifacts = boot.desktopBuild === null ? [] : boot.desktopBuild.artifacts;
    if (artifacts.length !== 2 || !artifacts.every(artifact => artifact.present)) problems.push('the two launch artifacts are not both on disk after the build: ' + JSON.stringify(artifacts));
    return problems;
  },
  'build-runs-on-the-environment-node': (boot, sample) => {
    const problems = [];
    const report = buildReportOf(boot);
    if (report.node === null) problems.push('the build entry did not report the node it runs on');
    else if (!runsInEnvironmentNode(report.node.execPath, sample)) {
      problems.push('the build entry runs on ' + JSON.stringify(report.node.execPath) + ', not the environment\'s node inside the home');
    }
    if (report.env === null) problems.push('the build entry did not report its environment');
    else if (report.env.electron !== '') problems.push('the build child inherited ELECTRON_RUN_AS_NODE=' + JSON.stringify(report.env.electron));
    return problems;
  },
  'packaging-runs-in-the-environment': (boot, sample) => {
    const problems = [];
    const report = packageReportOf(boot);
    if (report === null) return ['the packaging stand-in never ran'];
    if (report.cwd !== join(sample.checkout.vendoredRoot, 'apps', 'desktop')) problems.push('the packaging run\'s working directory is ' + JSON.stringify(report.cwd) + ', not the desktop package');
    for (const arg of ['scripts/package-target.ts', sample.application.packagingTarget ?? '', '--dir', '--unsigned']) {
      if (arg !== '' && !report.args.includes(arg)) problems.push('the packaging run\'s arguments do not include ' + JSON.stringify(arg) + ': ' + JSON.stringify(report.args));
    }
    if (report.node === null) problems.push('the packaging entry did not report the node it runs on');
    else if (!runsInEnvironmentNode(report.node.execPath, sample)) {
      problems.push('the packaging run is on ' + JSON.stringify(report.node.execPath) + ', not the environment\'s node inside the home');
    }
    if (report.env === null) problems.push('the packaging entry did not report its environment');
    else {
      if (report.env.store !== join(sample.machine.home, 'runtime', 'store')) problems.push('the packaging child\'s store is ' + JSON.stringify(report.env.store) + ', not the home\'s runtime store');
      if (!report.env.path.includes(join(sample.machine.home, 'runtime', 'bin'))) problems.push('the packaging child\'s PATH does not carry ' + JSON.stringify(join(sample.machine.home, 'runtime', 'bin')) + ': ' + JSON.stringify(report.env.path));
    }
    return problems;
  },
  'packaging-is-branded': boot => {
    const report = packageReportOf(boot);
    if (report === null || report.brand === null) return ['the packaging entry did not report its brand variables'];
    const problems = [];
    if (report.brand.product !== 'uniterra') problems.push('the packaging run got product=' + JSON.stringify(report.brand.product) + ', not uniterra');
    if (report.brand.id !== 'com.uniterra.desktop') problems.push('the packaging run got id=' + JSON.stringify(report.brand.id) + ', not com.uniterra.desktop');
    if (report.brand.iconPresent !== 'yes') problems.push('the packaging run\'s icon path does not exist: ' + JSON.stringify(report.brand.icon));
    return problems;
  },
  'publication-records-the-application': (boot, sample) => {
    const problems = [];
    const record = appRecordOf(boot);
    if (record === null || record.kind !== 'object') {
      problems.push('no readable application record was left: ' + JSON.stringify(record));
      return problems;
    }
    if (record.productName !== 'uniterra') problems.push('the record\'s productName is ' + JSON.stringify(record.productName));
    if (record.identifier !== 'com.uniterra.desktop') problems.push('the record\'s identifier is ' + JSON.stringify(record.identifier));
    if (record.repository !== sample.checkout.root) problems.push('the record names ' + JSON.stringify(record.repository) + ', not this checkout');
    if (record.appPath !== sample.application.appPath) problems.push('the record names ' + JSON.stringify(record.appPath) + ', not the packaged bundle');
    if (record.version !== expectedVersion(sample)) problems.push('the record\'s version is ' + JSON.stringify(record.version) + ', not the bundle\'s ' + JSON.stringify(expectedVersion(sample)));
    if (record.shellDigest !== sample.application.shellDigest) problems.push('the record\'s shellDigest is not the SHA-256 of the placed apps/desktop/lib/main.js');
    return problems;
  },
  'installs-what-it-packaged': (boot, sample) => {
    const problems = [];
    if (!stdoutSays(boot, installingLine)) problems.push('the verb did not say it was installing the packaged application');
    const installedAt = stdoutIndex(boot, installedPrefix);
    if (installedAt === -1) problems.push('the verb never printed an installed line');
    else if (!boot.stdout[installedAt].includes(sample.application.installedPath)) problems.push('the installed line does not name the applications path: ' + JSON.stringify(boot.stdout[installedAt]));
    if (!recordIsInstalledCurrent(boot, sample)) problems.push('the record does not say the installed copy came from this publication: ' + JSON.stringify(appRecordOf(boot)));
    if (installedIdentifier(boot) !== 'com.uniterra.desktop') problems.push('the installed copy does not declare com.uniterra.desktop: ' + JSON.stringify(boot.desktopApp.installed));
    if (!stdoutSays(boot, openedPrefix)) problems.push('the verb did not open what it installed');
    return problems;
  },
  'foreign-development-bundle-kept': (boot, sample) => {
    const problems = [];
    const line = stderrLine(boot, 'left ' + sample.application.legacyPath + ' alone');
    if (line === undefined) problems.push('the verb did not say it left the foreign development bundle alone: ' + JSON.stringify(boot.stderr.filter(candidate => candidate.startsWith('uniterra'))));
    else if (!line.includes('com.example.other')) problems.push('the note does not name the foreign identifier: ' + JSON.stringify(line));
    const legacy = boot.desktopApp === null ? null : boot.desktopApp.legacy;
    if (legacy === null || !legacy.present) problems.push('the foreign development bundle is gone after the install: ' + JSON.stringify(legacy));
    else if (legacy.info === null || legacy.info.identifier !== 'com.example.other') problems.push('the development bundle left there is not the foreign one: ' + JSON.stringify(legacy));
    return problems;
  },
  'build-failure-refuses': (boot, sample) => {
    const problems = [];
    const marker = 'the desktop build failed (exit ' + String(sample.checkout.build.status) + ')';
    if (!messageOf(boot).includes(marker)) problems.push('the refusal does not name the build\'s ending ' + JSON.stringify(marker) + ': ' + JSON.stringify(messageOf(boot)));
    if (!messageOf(boot).includes('No application was published')) problems.push('the refusal does not say no application was published: ' + JSON.stringify(messageOf(boot)));
    if (!messageOf(boot).includes('the next run builds again')) problems.push('the refusal does not say the next run builds again: ' + JSON.stringify(messageOf(boot)));
    if (stdoutSays(boot, packageEntryPrefix)) problems.push('a failed build still packaged');
    if (stdoutSays(boot, installingLine) || stdoutSays(boot, openedPrefix)) problems.push('a failed build still installed or opened');
    return problems;
  },
  'build-failure-is-not-recorded': boot => {
    const problems = [];
    const record = appRecordOf(boot);
    if (record !== null && record.kind !== 'absent') problems.push('a failed build left an application record: ' + JSON.stringify(record));
    const build = boot.desktopBuild === null ? null : boot.desktopBuild.record;
    if (build !== null && build.kind !== 'absent') problems.push('a failed build left a completed-build record: ' + JSON.stringify(build));
    return problems;
  },
  'next-run-after-build-failure-builds-again': boot => {
    const problems = [];
    if (!stdoutSays(boot, buildingLine)) problems.push('the next run did not build again');
    if (!stdoutSays(boot, runningPrefix)) problems.push('the next run did not spawn the build entry again');
    if (stdoutSays(boot, packageEntryPrefix)) problems.push('the next run packaged what the failed build did not produce');
    if (stdoutSays(boot, openedPrefix)) problems.push('the next run opened after a failed build');
    const record = appRecordOf(boot);
    if (record !== null && record.kind !== 'absent') problems.push('the next run finds an application record after a failed build: ' + JSON.stringify(record));
    return problems;
  },
  'package-failure-refuses': boot => {
    const problems = [];
    if (!messageOf(boot).includes('package-failed: the packaging run ended with exit 1')) problems.push('the refusal does not name the packaging run\'s ending: ' + JSON.stringify(messageOf(boot)));
    if (!messageOf(boot).includes('No application was installed')) problems.push('the refusal does not say no application was installed: ' + JSON.stringify(messageOf(boot)));
    if (!stdoutSays(boot, packageEntryPrefix)) problems.push('the package-failed refusal came without the packaging stand-in running');
    if (stdoutSays(boot, installingLine) || stdoutSays(boot, openedPrefix)) problems.push('a failed package still installed or opened');
    const record = appRecordOf(boot);
    if (record !== null && record.kind !== 'absent') problems.push('a failed package left an application record: ' + JSON.stringify(record));
    return problems;
  },
  'failed-publication-is-retried-on-the-next-run': boot => {
    const problems = [];
    if (!stdoutSays(boot, packageEntryPrefix)) problems.push('the next run did not retry the packaging stand-in');
    if (!messageOf(boot).includes('package-failed')) problems.push('the next run did not refuse with package-failed: ' + JSON.stringify(messageOf(boot)));
    if (stdoutSays(boot, openedPrefix)) problems.push('the next run opened after a failed package');
    const record = appRecordOf(boot);
    if (record !== null && record.kind !== 'absent') problems.push('the next run finds an application record after a failed package: ' + JSON.stringify(record));
    return problems;
  },
  'package-identity-failure-refuses': boot => {
    const problems = [];
    if (!messageOf(boot).includes('package-failed: the packaged application carries com.example.other, not com.uniterra.desktop')) {
      problems.push('the refusal does not name the identifier the bundle carried: ' + JSON.stringify(messageOf(boot)));
    }
    if (!messageOf(boot).includes('No application was installed')) problems.push('the refusal does not say no application was installed: ' + JSON.stringify(messageOf(boot)));
    if (!stdoutSays(boot, packageEntryPrefix)) problems.push('the identity refusal came without the packaging stand-in running');
    const record = appRecordOf(boot);
    if (record !== null && record.kind !== 'absent') problems.push('the wrong-identity bundle left an application record: ' + JSON.stringify(record));
    return problems;
  },
  'unreadable-artwork-refuses': (boot, sample) => {
    const problems = [];
    if (!messageOf(boot).includes('app-icon-unavailable: the app-icon service names no readable macIcon')) {
      problems.push('the refusal does not name the unreadable macIcon: ' + JSON.stringify(messageOf(boot)));
    } else if (!messageOf(boot).includes(sample.icon.macIcon)) {
      problems.push('the refusal does not name the path the service answered (' + sample.icon.macIcon + '): ' + JSON.stringify(messageOf(boot)));
    }
    if (!messageOf(boot).includes('No application was installed')) problems.push('the refusal does not say no application was installed: ' + JSON.stringify(messageOf(boot)));
    if (stdoutSays(boot, packageEntryPrefix)) problems.push('the icon refusal still ran the packaging stand-in');
    const record = appRecordOf(boot);
    if (record !== null && record.kind !== 'absent') problems.push('the icon refusal left an application record: ' + JSON.stringify(record));
    return problems;
  },
  'icon-refusal-precedes-packaging': boot => {
    const problems = [];
    if (stdoutSays(boot, packageEntryPrefix)) problems.push('the packaging stand-in ran despite the icon refusal');
    const build = boot.desktopBuild === null ? null : boot.desktopBuild.record;
    if (build === null || build.kind !== 'object') problems.push('this machine is not the built one the claim names: ' + JSON.stringify(build));
    const artifacts = boot.desktopBuild === null ? [] : boot.desktopBuild.artifacts;
    if (artifacts.length !== 2 || !artifacts.every(artifact => artifact.present)) problems.push('the two build artifacts are not on disk, so "nothing to package" is not excluded: ' + JSON.stringify(artifacts));
    return problems;
  },
  'published-missing-installs-then-opens': (boot, sample) => {
    const problems = [];
    const at = boot.stdout.findIndex(line => line.includes('no application is installed at ' + sample.application.installedPath) && line.includes('; installing it'));
    if (at === -1) problems.push('no line says nothing is installed and the verb is installing: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:'))));
    if (stdoutSays(boot, packagingLine) || stdoutSays(boot, packageEntryPrefix)) problems.push('a published machine packaged instead of installing');
    const installedAt = stdoutIndex(boot, installedPrefix);
    if (installedAt === -1) problems.push('the verb never printed an installed line');
    else if (!boot.stdout[installedAt].includes(sample.application.installedPath)) problems.push('the installed line does not name the applications path: ' + JSON.stringify(boot.stdout[installedAt]));
    if (!recordIsInstalledCurrent(boot, sample)) problems.push('the record does not say the installed copy came from this publication: ' + JSON.stringify(appRecordOf(boot)));
    if (!stdoutSays(boot, openedPrefix)) problems.push('the verb did not open the installed application');
    return problems;
  },
  'second-run-after-install-opens': (boot, sample) => {
    const problems = [];
    if (!stdoutSays(boot, 'the application is installed at ' + sample.application.installedPath + '; using it')) problems.push('the next run does not say the installed copy is current');
    if (stdoutSays(boot, installingLine)) problems.push('the next run installed a current copy');
    if (stdoutSays(boot, packagingLine) || stdoutSays(boot, packageEntryPrefix)) problems.push('the next run packaged a published application');
    if (!stdoutSays(boot, openedPrefix)) problems.push('the next run did not open the application');
    if (boot.exitCode !== 0) problems.push('the next run ended with ' + JSON.stringify(boot.exitCode) + ', not 0');
    return problems;
  },
  'another-publication-reinstalls': (boot, sample) => {
    const problems = [];
    const at = boot.stdout.findIndex(line => line.includes('was installed from another publication') && line.includes('; installing it'));
    if (at === -1) problems.push('no line says the copy came from another publication and the verb is installing: ' + JSON.stringify(boot.stdout.filter(line => line.startsWith('uniterra:'))));
    if (!recordIsInstalledCurrent(boot, sample)) problems.push('the record still says the copy came from another publication: ' + JSON.stringify(appRecordOf(boot)));
    if (!stdoutSays(boot, openedPrefix)) problems.push('the verb did not open the reinstalled application');
    return problems;
  },
  'legacy-development-bundle-removed': (boot, sample) => {
    const problems = [];
    const line = stdoutIndex(boot, 'removed the development bundle ' + sample.application.legacyPath);
    if (line === -1) problems.push('the verb did not say it removed the development bundle: ' + JSON.stringify(boot.stdout.filter(candidate => candidate.startsWith('uniterra:'))));
    const legacy = boot.desktopApp === null ? null : boot.desktopApp.legacy;
    if (legacy === null || legacy.present) problems.push('the development bundle is still there after the install: ' + JSON.stringify(legacy));
    return problems;
  },
  'foreign-application-refuses': (boot, sample) => {
    const problems = [];
    for (const marker of ['foreign-application: the bundle at', ', not com.uniterra.desktop', 'Nothing was replaced.']) {
      if (!messageOf(boot).includes(marker)) problems.push('the refusal does not carry ' + JSON.stringify(marker) + ': ' + JSON.stringify(messageOf(boot)));
    }
    if (stdoutSays(boot, installingLine) || stdoutSays(boot, openedPrefix)) problems.push('the foreign-application refusal still installed or opened');
    if (installedIdentifier(boot) !== 'com.example.other') problems.push('the foreign bundle is gone after the refusal: ' + JSON.stringify(boot.desktopApp.installed));
    return problems;
  },
  'open-failure-refuses': (boot, sample) => {
    const problems = [];
    const marker = 'app-missing: the application at ' + sample.application.installedPath + ' could not be opened (open exit ' + String(sample.application.open.status) + ')';
    if (!messageOf(boot).includes(marker)) problems.push('the refusal does not name the open failure ' + JSON.stringify(marker) + ': ' + JSON.stringify(messageOf(boot)));
    if (stdoutSays(boot, openedPrefix)) problems.push('the failed open still printed an opened line');
    if (boot.outcome !== 'failed') problems.push('the failed open reached ' + JSON.stringify(boot.outcome) + ' instead of failing the start');
    if (boot.exitCode !== 1) problems.push('the failed open ended with ' + JSON.stringify(boot.exitCode) + ', not 1');
    if (!recordIsInstalledCurrent(boot, sample)) problems.push('the failed open changed the installed copy\'s record: ' + JSON.stringify(appRecordOf(boot)));
    return problems;
  },
  'install-app-installs-without-opening': (boot, sample) => {
    const problems = [];
    const installLine = installAppLineOf(boot);
    if (installLine === undefined) problems.push('the install-app run never printed the installed/can-be-opened line');
    else if (!installLine.includes(sample.application.installedPath)) {
      problems.push('the install-app line does not name the applications path: ' + JSON.stringify(installLine));
    }
    if (stdoutSays(boot, openedPrefix)) problems.push('the install-app run printed an opened line');
    if (openCallsOf(boot).length !== 0) problems.push('the install-app run called the stand-in open');
    if (!recordIsInstalledCurrent(boot, sample)) problems.push('the install-app run did not install the application: ' + JSON.stringify(appRecordOf(boot)));
    if (boot.exitCode !== 0) problems.push('the install-app run ended with ' + JSON.stringify(boot.exitCode) + ', not 0');
    return problems;
  },
  'install-app-second-run-reports-installed': (boot, sample) => {
    const problems = [];
    if (!stdoutSays(boot, 'the application is installed at ' + sample.application.installedPath + '; using it')) problems.push('the next install-app run does not say the copy is current');
    if (!stdoutSays(boot, installAppTail)) problems.push('the next install-app run did not print the can-be-opened sentence');
    if (stdoutSays(boot, openedPrefix) || openCallsOf(boot).length !== 0) problems.push('the next install-app run opened the application');
    if (stdoutSays(boot, packageEntryPrefix)) problems.push('the next install-app run packaged a published application');
    if (boot.exitCode !== 0) problems.push('the next install-app run ended with ' + JSON.stringify(boot.exitCode) + ', not 0');
    return problems;
  },
  'stale-shell-is-published-on-the-next-run': (boot, sample) => {
    const problems = [];
    if (!stdoutSays(boot, publishedLine)) problems.push('the next run does not say the repackaged application is used without packaging');
    if (stdoutSays(boot, packagingLine) || stdoutSays(boot, packageEntryPrefix)) problems.push('the next run packaged a published application');
    if (!stdoutSays(boot, 'the application is installed at ' + sample.application.installedPath + '; using it')) problems.push('the next run does not say the installed copy is current');
    if (!stdoutSays(boot, openedPrefix)) problems.push('the next run did not open the application');
    if (!recordIsPublication(boot, sample)) problems.push('the next run\'s record is not a publication of this machine: ' + JSON.stringify(appRecordOf(boot)));
    if (boot.exitCode !== 0) problems.push('the next run ended with ' + JSON.stringify(boot.exitCode) + ', not 0');
    return problems;
  },
});

/**
 * Judge one term on one boot.
 * @throws {Error} when the model names no judge for a term.
 */
export function judgeTerm(term, boot, sample) {
  const judge = termJudges[term];
  if (judge === undefined) throw new Error('the model has no judge for the term ' + JSON.stringify(term));
  return judge(boot, sample);
}

/** The evidence one boot carries into a judged row and the report. */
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
    icon: boot.icon ?? null,
    environment: boot.environment ?? null,
    failure: boot.failure === null ? null : boot.failure.message,
    verbLines: boot.stdout.filter(line => line.startsWith('uniterra:')),
    stepLines: boot.stdout.filter(line => line.startsWith(buildEntryPrefix) || line.startsWith(packageEntryPrefix)),
    runtimeLines: boot.stderr.filter(line => line.startsWith('uniterra-runtime:')),
    desktopBuild: boot.desktopBuild === null
      ? null
      : {
          record: boot.desktopBuild.record.kind === 'object'
            ? { kind: 'object', schemaVersion: boot.desktopBuild.record.schemaVersion, namesThisCheckout: boot.desktopBuild.record.repository === boot.desktopBuild.checkout }
            : { kind: boot.desktopBuild.record.kind, ...(boot.desktopBuild.record.why === undefined ? {} : { why: boot.desktopBuild.record.why }) },
          artifacts: boot.desktopBuild.artifacts.map(artifact => artifact.present),
        },
    desktopApp: boot.desktopApp === null
      ? null
      : {
          record: boot.desktopApp.record.kind === 'object'
            ? {
                kind: 'object', productName: boot.desktopApp.record.productName, identifier: boot.desktopApp.record.identifier,
                version: boot.desktopApp.record.version, namesThisCheckout: boot.desktopApp.record.repository === boot.desktopBuild.checkout,
                appPath: boot.desktopApp.record.appPath, installedPath: boot.desktopApp.record.installedPath,
                installedFromPublishedAt: boot.desktopApp.record.installedFrom === boot.desktopApp.record.publishedAt,
              }
            : { kind: boot.desktopApp.record.kind, ...(boot.desktopApp.record.why === undefined ? {} : { why: boot.desktopApp.record.why }) },
          published: { present: boot.desktopApp.published.present, identifier: boot.desktopApp.published.info === null ? null : boot.desktopApp.published.info.identifier },
          installed: { present: boot.desktopApp.installed.present, identifier: boot.desktopApp.installed.info === null ? null : boot.desktopApp.installed.info.identifier },
          legacy: { present: boot.desktopApp.legacy.present, identifier: boot.desktopApp.legacy.info === null ? null : boot.desktopApp.legacy.info.identifier },
          openCalls: boot.desktopApp.open === undefined ? [] : boot.desktopApp.open.calls,
        },
  };
}

/**
 * Judge one structural claim about the launch target: the profile the Electron
 * application boots carries the manifest's members for `desktop`, in the
 * manifest's order, and does not select the shell's verb plugin.
 */
export function judgeStructural() {
  const manifest = readBundledManifest();
  const wanted = membersOf(manifest, 'desktop');
  const wantedNames = wanted.map(member => member.bundle);
  const path = join(repositoryRoot, 'profiles', 'desktop', 'package.json');
  const rows = [];

  let parsed;
  const problems = [];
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
  if (cliDeclared) secondProblems.push('the manifest lists the shell\'s verb plugin (@uniterra-solutions/uniterra) as a member of the desktop profile, so the launched window would run the shell again (A10)');
  if (!manifestCli) secondProblems.push('the manifest does not list @uniterra-solutions/uniterra for the uniterra profile, so the shell has no verb plugin at all (A12/A2-12)');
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
    samples.set(machine, await takeSample(sampleOf(machine), { launcher: 'vendored' }));
  }
  return { samples, skipped };
}

/** The boot a row is judged on. */
function bootOf(sample, boot) {
  return boot === 'A' ? sample.boots[0] : sample.boots[1];
}

/** The reason a machine could not be judged, when it was not sampled. */
function skippedWhy(machine, skipped) {
  return skipped.find(entry => entry.machine === machine)?.why ?? 'the sample was not taken';
}

/** Judge every generated row against the sample of the machine it names. */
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
    if (row.gate !== undefined) {
      problems.push(...judgeGateCell(gateCellOf(row.decision), sample));
      observed.push(...sample.boots.map(evidenceOf));
    } else if (row.term !== undefined) {
      const boot = bootOf(sample, row.judgedOn);
      if (boot === undefined) {
        judged.push({ ...row, status: 'untested', why: 'the sample carries no boot ' + row.judgedOn });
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

/** One machine's verdict inside a cell. */
function judgeMachine(machine, samples, skipped) {
  const sample = samples.get(machine.id);
  if (sample === undefined) return { machine: machine.id, status: 'untested', why: skippedWhy(machine.id, skipped) };
  const problems = [];
  const observed = [];
  if (machine.decision === undefined) {
    problems.push(...judgeGateCell(gateCellOf(machine.gateCell), sample));
    observed.push(...sample.boots.map(evidenceOf));
  } else {
    const decision = decisionOfMachine(machine);
    problems.push(...judgeDecision(decision, sample.boots[0], sample));
    observed.push(evidenceOf(sample.boots[0]));
    if (machine.boots === 2) {
      if (sample.boots.length < 2) problems.push('the machine places two runs but the sample carries ' + String(sample.boots.length));
      else {
        problems.push(...judgeNextRun(decision, sample.boots[1], sample));
        observed.push(evidenceOf(sample.boots[1]));
      }
    }
  }
  return {
    machine: machine.id,
    status: problems.length === 0 ? 'pass' : 'fail',
    ...(problems.length === 0 ? {} : { problems }),
    readings: observed,
    checkout: sample.checkout === null ? null : {
      root: sample.checkout.root,
      buildEntry: sample.checkout.buildEntry,
      build: sample.checkout.build,
      artifactsPlaced: sample.checkout.artifacts.placed,
      recordPlaced: sample.checkout.record === null ? null : sample.checkout.record.of,
    },
    application: sample.application,
  };
}

/**
 * Take the flow's machines, judge every generated row, every cell and every
 * judgement answer, and print the report.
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
    generated: 'strength-2 covering array over the reachable (publication state × publication result) cells, under the negation constraint (the fully positive cell is left to PTEST); each row is judged on the cell\'s first run and on its second run, then the gate cells: the environment, the not-installed copy, another publication, the foreign application, the failed open and the install-app verb',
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
    machines: machines.map(machine => ({ id: machine.id, decision: machine.decision ?? null, gateCell: machine.gateCell ?? null, checkout: machine.checkout, boots: machine.boots })),
    judgementAnswers: generated.answers,
    stateClasses,
    resultClasses,
    decisions,
    gateCells,
    unreachableCells,
    closedCells,
    untestedBranches,
    structuralClaims,
    samples: [],
    unsampledMachines: [],
    judged: { ptest: [], ntest: [] },
    answers: [],
    cells: [],
    gateCellVerdicts: [],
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
      decision: machine.decision ?? null,
      gateCell: machine.gateCell ?? null,
      answer: sample.sample,
      args: sample.args,
      declared: sample.declared,
      checkout: sample.checkout === null ? null : {
        root: sample.checkout.root,
        buildEntry: sample.checkout.buildEntry,
        build: sample.checkout.build,
        artifactsPlaced: sample.checkout.artifacts.placed,
        recordPlaced: sample.checkout.record === null ? null : sample.checkout.record.of,
      },
      application: sample.application,
      icon: sample.icon,
      environment: sample.environment,
      boots: sample.boots.map(evidenceOf),
      discarded: sample.machine.discarded,
    });
  }

  summary.judged.ptest = judgeRows(generated.ptest, samples, skipped);
  summary.judged.ntest = judgeRows(generated.ntest, samples, skipped);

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

  summary.gateCellVerdicts = gateCells.map(cell => {
    const sample = samples.get(cell.machine);
    if (sample === undefined) {
      return {
        decision: cell.id,
        cell: 'gate/' + cell.gate,
        expect: cell.expect.kind,
        status: 'untested',
        why: skippedWhy(cell.machine, skipped),
        machine: cell.machine,
        clause: cell.clause,
      };
    }
    const problems = judgeGateCell(cell, sample);
    return {
      decision: cell.id,
      cell: 'gate/' + cell.gate,
      expect: cell.expect.kind,
      nextRun: cell.expect.nextRun,
      status: problems.length === 0 ? 'pass' : 'fail',
      ...(problems.length === 0 ? {} : { problems }),
      machine: cell.machine,
      readings: sample.boots.map(evidenceOf),
      clause: cell.clause,
    };
  });
  summary.gateCellsReached = summary.gateCellVerdicts.filter(cell => cell.status === 'pass').length;

  summary.answers = summary.judgementAnswers.map(answer => {
    if (answer.machine === null) {
      return { answer: answer.id, machine: null, term: null, marker: answer.marker, status: 'untested', why: answer.why };
    }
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
  const failureRows = [...summary.judged.ptest, ...summary.judged.ntest, ...summary.cells, ...summary.gateCellVerdicts, ...summary.answers, ...summary.structural];
  summary.failingRows = failureRows.filter(row => row.status === 'fail');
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
      const build = reading.desktopBuild === null ? 'no checkout' : 'build record ' + reading.desktopBuild.record.kind + ', artifacts ' + JSON.stringify(reading.desktopBuild.artifacts);
      const app = reading.desktopApp === null ? 'no application' : 'app record ' + reading.desktopApp.record.kind + ', installed ' + JSON.stringify(reading.desktopApp.installed);
      lines.push(
        '      boot ' + reading.phase + ': outcome ' + reading.outcome + ', exit ' + String(reading.exitCode) + ', ' + build + ', ' + app +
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
  // A machine setting that makes a child believe it is Electron: the product's
  // environment scrubs it. The bench inherits this process's environment into
  // the boot, and the stand-in build and packaging entries report what their
  // children actually received.
  if (process.env.ELECTRON_RUN_AS_NODE === undefined) process.env.ELECTRON_RUN_AS_NODE = '1';
  heading('F6 — 使用者發佈、安裝並開啟桌面應用');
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
    heading('安裝與開啟的格：' + summary.gateCellVerdicts.map(cell => cell.decision + ' ' + cell.status).join('；'));
    for (const cell of summary.gateCellVerdicts) {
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
    heading('判定答案（judgeAppState 的 not-published 答案）：' + summary.answers.map(answer => answer.answer + ' ' + answer.status).join('；'));
    for (const answer of summary.answers) {
      process.stderr.write('  [' + answer.answer + ' ' + String(answer.machine) + '] ' + answer.status + (answer.status === 'fail' ? ' — ' + answer.problems.join(' | ') : '') + (answer.status === 'untested' ? ' — ' + answer.why : '') + '\n');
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
