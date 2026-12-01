#!/usr/bin/env node
/**
 * F3 — 使用者更新到新版本: the flow's reference model and the harness that takes
 * its sample.
 *
 * The model is below as data (`terms`, `updateShapes`, `pluginClasses`,
 * `dispositions`, `neighbourhood`, `untestedCells`) and is transcribed from
 * `testing/flows/F3.md`, which carries the same tables with the PRD clause each
 * row quotes. The harness does two things and no third:
 *
 *   1. it generates the two arrays from the model — `F3.ptest.json`, one row
 *      per term at the cell that decides it, and `F3.ntest.json`, a strength-`k`
 *      array over `updateShape × plugin × disposition` under the model's
 *      negation constraints — into `testing/generated/` (generated: never
 *      committed);
 *   2. it takes one sample per unique machine through `testing/bench` — the
 *      only sampling instrument this flow may use (`REQ-A-C-3`) — and judges
 *      every generated row against the sample of its machine.
 *
 * It builds no fixture, starts no application itself, and decides no rule the
 * model does not already state. A sample the bench cannot take is a bench fault
 * and ends the run with that fault verbatim; a cell the bench cannot observe is
 * recorded as untested with its reason, never counted as a pass.
 *
 *   /opt/homebrew/bin/node testing/flows/F3.harness.mjs               # generate, sample, judge
 *   /opt/homebrew/bin/node testing/flows/F3.harness.mjs --generate-only
 *
 * `k` is 3 and must not be lowered (the task's budget clause): this flow's
 * longest conjunction is "the bundled member is no longer in the manifest" ∧
 * "the plugin is the user's own" ∧ "its declared requirements are met".
 *
 * The update itself is the application's own install phase (`advance.install`),
 * plus a second machine state (`advance.set`) where the model needs one. The
 * bench cannot carry a different `manifests/bundled.json` (A13 row 3), so the
 * three release-level changes (add / remove / version bump) are declared in
 * `untestedCells` and proxied by the four machine-level update shapes below —
 * see `testing/flows/F3.md` §4.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BenchFault, limits, takeSample } from '../bench/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(here, '..', '..');
const generatedRoot = join(repositoryRoot, 'testing', 'generated');

/** The strength of the covering array; the longest conjunction in this model is a triple. */
export const k = 3;

/**
 * The harness budget, written here at the entry point and nowhere else.
 *
 * - `maxSamples` bounds how many machines this flow takes; the model needs at
 *   most 26 unique machines (23 NTEST cells, the fully positive PTEST cell, the
 *   recovery cell and the two-plugin cell).
 * - `perSampleMs` is the bench's own per-sample budget, restated so a run of
 *   this flow cannot quietly exceed it.
 * - `flowBudgetMs` bounds the whole run of this flow.
 */
export const budget = Object.freeze({
  maxSamples: 30,
  perSampleMs: limits.sampleBudgetMs,
  flowBudgetMs: 15 * 60 * 1000,
});

/** Where the model's data surface stops and the presentation surface begins (A13). */
export const surfaces = Object.freeze({
  data: 'the boot result, the `uniterra.startupCheck` record the boot left (the manager inventory), the check\'s stderr diagnostic (`dialog.owed` / `dialog.named`) and the plugin manager\'s answer file (which disablements the user answered)',
  presentation: 'the popup the manager draws and the controls it renders; the bench renders no window (A13 row 1) and does not draw the manager\'s page',
});

/** The plugin the flow installs, and the second one for the multi-disable cell. */
const firstPlugin = Object.freeze({ name: 'acme-notes', version: '1.2.0' });
const secondPlugin = Object.freeze({ name: 'beta-notes', version: '2.0.0' });

/** The bundled member a restored-set machine starts without. */
const missingMember = 'dsh-pet';

/** The profile the bench samples; `desktop` cannot be booted through the CLI (brief). */
const sampledProfile = 'uniterra';

/** The three update shapes the covering array uses; `recovered-requirements` is PTEST-only. */
export const updateShapes = Object.freeze(['same-set', 'restored-set', 'flipped-requirements']);

/** The three user-plugin classes the bench can place. */
export const pluginClasses = Object.freeze(['compatible', 'body-conflict', 'bundled-conflict']);

/** The three dispositions PRD §3 gives a disabled plugin (and the no-action case). */
export const dispositions = Object.freeze(['undecided', 'keep', 'remove']);

/**
 * The declared requirements that place one class of user plugin.
 *
 * `compatible` satisfies the running installation (dsh 0.2.2-rc.5); the two
 * conflict classes fail for the two different providers the PRD names (the
 * installation itself, and a bundled member). `compatibleVariant` is the
 * pre-update declaration of a plugin that the update flips into that conflict:
 * the ranges that were met before it changed.
 */
const declares = Object.freeze({
  compatible: { engines: { dsh: '>=0.2.0' } },
  'body-conflict': { engines: { dsh: '>=0.3.0' } },
  'bundled-conflict': { peerDependencies: { dshmarket: '^2.0.0' } },
});

const compatibleVariant = Object.freeze({
  'body-conflict': { engines: { dsh: '>=0.2.0' } },
  'bundled-conflict': { peerDependencies: { dshmarket: '^1.0.0' } },
});

/**
 * The substring the check's failure reason carries for one conflict class.
 * The harness judges the reason by these markers rather than by a whole
 * sentence, because the sentence names providers the model does not own.
 */
function markerOf(pluginClass) {
  if (pluginClass === 'body-conflict') return 'engines.dsh@>=0.3.0';
  if (pluginClass === 'bundled-conflict') return 'dshmarket@^2.0.0';
  return null;
}

/**
 * Whether one failure reason is the reason the model expects for a class: the
 * failed requirement plus the provider the class names (the installation for a
 * body conflict, a bundled member for a bundled conflict).
 * @param pluginClass - the conflict class.
 * @param reason - the reason the check wrote.
 * @returns whether it is the expected reason.
 */
function reasonMatches(pluginClass, reason) {
  const marker = markerOf(pluginClass);
  if (typeof reason !== 'string' || marker === null) return false;
  if (!reason.includes(marker) || !reason.includes('not met')) return false;
  return pluginClass === 'bundled-conflict' ? reason.includes('bundled member') : reason.includes('the installation');
}

/**
 * The class a plugin has before the update, given the update shape and its
 * post-update class.
 * @param shape - one of `updateShapes` (or `recovered-requirements`).
 * @param postClass - the class the update leaves it in.
 * @returns the class on machine A.
 */
function preClassOf(shape, postClass) {
  if (shape === 'flipped-requirements') return 'compatible';
  if (shape === 'recovered-requirements') return 'body-conflict';
  return postClass;
}

/**
 * The class a plugin has after the update, given the update shape and the
 * cell's class value.
 * @param shape - one of `updateShapes` (or `recovered-requirements`).
 * @param cellClass - the cell's `plugin` value.
 * @returns the class on machine B.
 */
function postClassOf(shape, cellClass) {
  if (shape === 'recovered-requirements') return 'compatible';
  return cellClass;
}

/**
 * The declarations on one side of the update.
 * @param phase - `pre` or `post`.
 * @param shape - the update shape.
 * @param pluginClass - the class the cell names.
 * @returns the `declares` object the bench merges into the placed package.
 */
function declarationsFor(phase, shape, pluginClass) {
  if (phase === 'pre') {
    if (shape === 'flipped-requirements') {
      return compatibleVariant[pluginClass] ?? declares.compatible;
    }
    if (shape === 'recovered-requirements') return declares['body-conflict'];
    return declares[pluginClass];
  }
  if (shape === 'flipped-requirements') {
    return pluginClass === 'compatible' ? declares.compatible : declares[pluginClass];
  }
  if (shape === 'recovered-requirements') return declares.compatible;
  return declares[pluginClass];
}

/**
 * The model's terms: one atomic claim each, with the clause it comes from.
 *
 * A term is what a PTEST row asserts. The arrays are generated from this list,
 * so a term added here is a row added there, and a term deleted here is a
 * decision the model no longer makes.
 */
export const terms = Object.freeze([
  {
    id: 'updated-set-equals-manifest',
    claim: '更新到第二個集合之後（boot B），管理器讀到的 bundled 名稱集合恰好等於清單為該 profile 宣告的成員，且每一列 enabled；每個成員的版本等於清單釘住的版本（own 成員另等於 profile 的 `uniterra.ownVersions`）。',
    surface: 'data',
    clause: 'REQ-F-F3-1；PRD §3「使用者更新到新版本」之後必須成立「bundled 換成新清單的內容」',
    cell: { shape: 'restored-set', plugin: 'compatible', disposition: 'undecided' },
  },
  {
    id: 'user-plugin-survives-update',
    claim: '更新前在機器上的使用者插件，更新後仍在管理器的 user 類（名稱與版本不變），沒有被更新移除。',
    surface: 'data',
    clause: 'REQ-F-F3-2；PRD §3 不變式第三條；F3 必須永不發生「user installed 被自動移除」',
    cell: { shape: 'restored-set', plugin: 'compatible', disposition: 'undecided' },
  },
  {
    id: 'newly-incompatible-disabled-before-ready',
    claim: '更新後才變得不鄉容的使用者插件，在校驗完成時 enabled 為 false，且 disabled[] 記下失敗的要求（本體或 bundled 的宣告）。',
    surface: 'data',
    clause: 'REQ-F-F3-3；PRD §3「校驗判定某個 user installed 不相容」',
    cell: { shape: 'flipped-requirements', plugin: 'body-conflict', disposition: 'undecided' },
  },
  {
    id: 'dialog-names-what-this-boot-disabled',
    claim: '本次新停用的插件被啟動檢查點名：dialog.owed 為 true，dialog.named 恰好是它們（名稱、版本、失敗的要求）；渲染本身不可觀測。',
    surface: 'data',
    clause: 'REQ-F-F3-4（資料面）；PRD §4 F3 正常路徑「彈窗點名被停用者」；A13 第一列',
    cell: { shape: 'flipped-requirements', plugin: 'body-conflict', disposition: 'undecided' },
  },
  {
    id: 'keep-holds-disabled',
    claim: '使用者保留一個被停用的插件之後（boot C），它仍然是 D：不因保留而恢復，也不因保留被移除；管理器的答案檔記下這次停用（名為該插件的條目，`disabledAt` 等於 boot C 記錄的停用戳記），插件狀態本身不被保留改寫。',
    surface: 'data',
    clause: 'REQ-F-F3-5；PRD §3「使用者對被停用插件選擇保留」列「它維持停用，直到依賴再次相容」；答案檔的寫入由管理器的 `writeAnswer` 承載（A18）',
    cell: { shape: 'flipped-requirements', plugin: 'body-conflict', disposition: 'keep' },
  },
  {
    id: 'remove-is-read-back',
    claim: '使用者移除一個被停用的插件之後（boot C），它不在 user 類、不在 disabled[]，套件、dependency 與選取一起離開；bundled 集合不動。',
    surface: 'data',
    clause: 'PRD §3「使用者對被停用插件選擇移除」；F3 正常路徑「使用者逐個決定移除或保留」',
    cell: { shape: 'flipped-requirements', plugin: 'body-conflict', disposition: 'remove' },
  },
  {
    id: 'compatible-keep-writes-nothing',
    claim: '一個依賴相容、本來就沒有被停用的插件，使用者對它按保留時（boot C），管理器的 keep 回報 `not-disabled`、不寫答案檔，插件仍 enabled。PRD §3 的保留列以「該插件處於暫時停用」為前置，故這一格不是 PRD 陳述的行為，而是任務 V03 步驟 3 指定取樣的實作選擇（§6 U8）。',
    surface: 'data',
    clause: '實作選擇，不是 PRD 需求（§6 U8）；任務 V03 步驟 3 指定的 NTEST 格；PRD §3 保留列的前置條件',
    cell: { shape: 'same-set', plugin: 'compatible', disposition: 'keep' },
  },
  {
    id: 'requirements-met-reenables',
    claim: '一個被停用的插件，在更新後宣告依賴再次被滿足且它仍未被選取時，由校驗選回（boot B 的 re-enabled 行、enabled: true、disabled[] 清空）。',
    surface: 'data',
    clause: 'REQ-F-F3-5；PRD §3「依賴再次相容」；狀態轉移 D → E',
    cell: { shape: 'recovered-requirements', plugin: 'compatible', disposition: 'keep' },
  },
  {
    id: 'dialog-names-each-disabled',
    claim: '一次停用兩個使用者插件時，dialog.named 同時點名兩者，且兩者都 enabled: false；一個本體衝突、一個 bundled 衝突。',
    surface: 'data',
    clause: 'PRD §4 F3 邊界行為「一個或多個 user installed 同時不相容（彈窗逐個列出）」',
    cell: {
      shape: 'same-set',
      plugin: 'two-conflicts',
      disposition: 'undecided',
      plugins: [
        { name: firstPlugin.name, version: firstPlugin.version, class: 'body-conflict' },
        { name: secondPlugin.name, version: secondPlugin.version, class: 'bundled-conflict' },
      ],
    },
  },
  {
    id: 'bundled-set-and-pins-hold',
    claim: '一個沒有偏差的更新（boot A → 安裝階段 → boot B），兩個 boot 的 bundled 集合都等於清單、每一列 enabled、每個成員的版本被釘住（own 成員另等於 profile 的 `uniterra.ownVersions`）。',
    surface: 'data',
    clause: 'REQ-F-F3-1 的對照面；PRD §3 不變式「每一次啟動 bundled 集合與版本等於我方清單」；F3 必須永不發生「bundled 被更新到清單以外的版本」；A14 之後 own 成員也由 profile 的 `uniterra.ownVersions` 釘住',
    cell: { shape: 'same-set', plugin: 'compatible', disposition: 'undecided' },
  },
  {
    id: 'no-auto-removal',
    claim: '沒有使用者移除的每一個取樣，使用者插件在每一個 boot 後都仍在 user 類：更新不是移除的成因。',
    surface: 'data',
    clause: 'REQ-F-F3-2；PRD §4 F3 必須永不發生「user installed 被自動移除」；狀態轉移 X1',
    cell: { shape: 'same-set', plugin: 'body-conflict', disposition: 'keep' },
  },
  {
    id: 'no-silent-disable',
    claim: '一次更新把一個 bundled-conflict 插件新停用時，使用者在同一個 boot 被告知：owed 為 true、named 點名它並帶上失敗的要求，而不是靜默停用。',
    surface: 'data',
    clause: 'PRD §4 F3 必須永不發生「使用者未被告知就被停用」；REQ-F-F3-3、REQ-F-F3-4；狀態轉移 X3',
    cell: { shape: 'flipped-requirements', plugin: 'bundled-conflict', disposition: 'undecided' },
  },
]);

/**
 * The cells this model declares but cannot decide (or, for U8, samples without a
 * PRD requirement to decide them), each with its reason. They are reported on
 * every run: a run that skipped them silently would read as a pass over the
 * presentation face of three requirements.
 */
export const untestedCells = Object.freeze([
  {
    id: 'U1',
    cell: '彈窗真的渲染（REQ-F-F3-4 的呈現面）',
    surface: 'presentation',
    why: 'the bench renders no window (`dialog.popup.observable: false`; A13 row 1). The sampled `uniterra` profile also selects no Web surface, so the manager\'s dialog has no surface there either; the `desktop` profile that mounts one cannot be booted through the CLI (brief). The data face (`owed` / `named`) is judged; rendering belongs to T04\'s client check.',
  },
  {
    id: 'U2',
    cell: '一次發版帶來的新 manifests/bundled.json：add / remove / version bump（REQ-F-F3-1 的宣告面）',
    surface: 'data',
    why: 'the manifest is the application\'s checkout; a benched machine cannot carry another one (A13 row 3; testing/bench/README.md §What is not observable, third row). The restored-set proxy proves the post-update boot reads back the declared set; it does not prove a declaration changed.',
  },
  {
    id: 'U3',
    cell: '「保留後不再問」的讀取面：管理器下一次渲染時如何用答案檔（REQ-F-F3-5 與 F3 邊界行為的呈現）',
    surface: 'data',
    why: 'the answer itself is now sampled: the bench\'s `keep` records it through the plugin manager\'s own `writeAnswer` and reads the file back after every boot (`testing/bench/lib/machine.mjs` `keepUserPlugin`, `testing/bench/lib/answers.mjs` `writeManagerAnswer`; A18 / `b905a9eb`). This flow judges that boot C\'s answer file holds the entry keyed by boot C\'s `disabledAt` and that the plugin is still disabled. What is still not sampled is the manager\'s next read: whether it suppresses the question when it draws the popup again (T04\'s read face), not the answer file.',
  },
  {
    id: 'U4',
    cell: '管理器的 POST /uniterra/plugin-manager/disposition 路徑（keep 的答案檔、remove 的 host `pluginManager.removeBundle`）',
    surface: 'data',
    why: '`userAction` is the bench performing the machine change itself (testing/bench/lib/machine.mjs), not calling the product\'s route; `action.writes` is the bench\'s write list, not `pluginManager.removeBundle`. For keep the bench does call the manager\'s own `writeAnswer` (A18), but the HTTP route that would call it is still not exercised. The flow judges what the machine looks like after the disposition, not how T04 performs it.',
  },
  {
    id: 'U5',
    cell: '彈窗逐個提供「移除或保留」的控制（REQ-F-F3-4 的第二半）',
    surface: 'presentation',
    why: 'the bench reads the check\'s record (`plugins[]` with `source` / `enabled` / `reason`), not T04\'s view model with `controls`; whether a control is drawn belongs to V07\'s view model and T04\'s client check. This flow judges that the disabled plugins are named.',
  },
  {
    id: 'U6',
    cell: 'desktop profile 的 F3 行為',
    surface: 'data',
    why: 'the brief samples `uniterra`; `desktop` cannot be booted through the CLI by design and differs only by its member list (no `@uniterra-solutions/uniterra`, no `tui`, plus `@deepseek-ai/dsh-web-app`). The same decision table applies structurally; it is not sampled.',
  },
  {
    id: 'U7',
    cell: '「清單不再列的成員真的從磁碟刪除」',
    surface: 'data',
    why: 'the deletion exists: `removeDroppedPackages` `rmSync`s every dropped member\'s package directory before the profile manifest is rewritten (`scripts/build-bundled.mjs:664-683`, called at `:773`; `49b8a0bb`), so D1 is fixed. What the bench still cannot make is a non-empty drop list: a sample\'s installed profile always records the same `uniterra.bundled` the current manifest declares, so `planInstalled`\'s `removed` is empty and the deletion is never reached (U2). Recorded as a code-read, not a green cell.',
  },
  {
    id: 'U8',
    cell: '依賴相容 × 保留（PRD 未述的實作選擇）',
    surface: 'data',
    why: 'PRD §3\'s keep row presupposes a disabled plugin (`該插件處於暫時停用`), so a compatible plugin that the user keeps has no PRD expectation; the cell is sampled because V03 step 3 asks for it. The model judges the implementation choice: the manager refuses a keep for a plugin the boot did not disable (`not-disabled`), the bench reports `nothing-to-answer` and writes no answer file, and the plugin stays enabled. It is not counted as a PRD requirement.',
  },
]);

/** One cell: an update shape × a post-update plugin class × a disposition. */
function cell(shape, plugin = 'compatible', disposition = 'undecided', plugins = null) {
  return { shape, plugin, disposition, ...(plugins === null ? {} : { plugins }) };
}

/**
 * The plugins a cell places, with their post-update class.
 * @param cellSpec - the cell.
 * @returns the plugin descriptions.
 */
function pluginsOf(cellSpec) {
  if (cellSpec.plugins !== undefined) return cellSpec.plugins;
  return [{ name: firstPlugin.name, version: firstPlugin.version, class: cellSpec.plugin }];
}

/**
 * The stable machine id of one cell.
 * @param cellSpec - the cell.
 * @returns the id used as the sample id and the row's `machine`.
 */
function machineId(cellSpec) {
  const classes = pluginsOf(cellSpec).map(plugin => plugin.class).join('+');
  return cellSpec.shape + '/' + classes + '/' + cellSpec.disposition;
}

/**
 * The bench sample one cell needs: the first machine, the update's second state
 * and/or install phase, and the user action after the last boot.
 * @param cellSpec - the cell.
 * @returns the sample description handed to `takeSample`.
 */
function sampleOf(cellSpec) {
  const plugins = pluginsOf(cellSpec);
  const shape = cellSpec.shape;
  const pre = plugins.map(plugin => ({
    name: plugin.name,
    version: plugin.version,
    declares: declarationsFor('pre', shape, plugin.class),
  }));
  const post = plugins.map(plugin => ({
    name: plugin.name,
    version: plugin.version,
    declares: declarationsFor('post', shape, plugin.class),
  }));
  const set = { user: pre };
  if (shape === 'restored-set') set.absent = [missingMember];
  const sample = { id: machineId(cellSpec), profile: sampledProfile, set };

  if (shape === 'same-set') {
    sample.advance = { install: true };
  } else {
    const second = { user: post };
    if (shape === 'recovered-requirements') second.notComposed = plugins.map(plugin => plugin.name);
    sample.advance = { install: true, set: second };
  }
  if (cellSpec.disposition !== 'undecided') {
    sample.userAction = { bundle: plugins[0].name, do: cellSpec.disposition };
  }
  return sample;
}

/**
 * One plugin's expected state on one boot.
 * @param plugin - the plugin with `pre` and `post` classes.
 * @param boot - `A`, `B` or `C`.
 * @param cellSpec - the cell.
 * @param target - the plugin the user action names.
 * @returns `{ state, cls }`, where state is `enabled`, `disabled` or `absent`.
 */
function stateOn(plugin, boot, cellSpec, target) {
  if (boot === 'A') return { state: plugin.pre === 'compatible' ? 'enabled' : 'disabled', cls: plugin.pre };
  if (boot === 'B') return { state: plugin.post === 'compatible' ? 'enabled' : 'disabled', cls: plugin.post };
  if (cellSpec.disposition === 'remove' && plugin.name === target) return { state: 'absent', cls: plugin.post };
  return { state: plugin.post === 'compatible' ? 'enabled' : 'disabled', cls: plugin.post };
}

/**
 * The expectation one cell states, derived once and used by the judge and by
 * the generated rows.
 * @param cellSpec - the cell.
 * @returns the expected boots, user states, disabled sets and dialog sets.
 */
function expectationOf(cellSpec) {
  const shape = cellSpec.shape;
  const plugins = pluginsOf(cellSpec).map(plugin => ({
    ...plugin,
    pre: preClassOf(shape, plugin.class),
    post: postClassOf(shape, plugin.class),
  }));
  const target = plugins[0].name;
  const bootA = shape === 'restored-set' ? 'refused' : 'started';
  const disabledA = bootA === 'started' ? plugins.filter(plugin => plugin.pre !== 'compatible').map(plugin => plugin.name) : [];
  const disabledB = plugins.filter(plugin => plugin.post !== 'compatible').map(plugin => plugin.name);
  const newlyB = disabledB.filter(name => !disabledA.includes(name));
  const stillB = disabledB.filter(name => !newlyB.includes(name));
  const disabledC = cellSpec.disposition === 'remove' ? disabledB.filter(name => name !== target) : disabledB;
  const keepAnswer = cellSpec.disposition === 'keep' ? (disabledB.length > 0 ? 'answered' : 'nothing-to-answer') : null;
  const usersOn = boot => Object.fromEntries(plugins.map(plugin => [plugin.name, stateOn(plugin, boot, cellSpec, target)]));
  return {
    bootA,
    bootB: 'started',
    bootC: cellSpec.disposition === 'undecided' ? null : 'started',
    plugins,
    disabledA,
    newlyA: bootA === 'started' ? disabledA : [],
    stillA: [],
    disabledB,
    newlyB,
    stillB,
    disabledC,
    newlyC: [],
    stillC: disabledC,
    keepAnswer,
    recovered: plugins.filter(plugin => plugin.pre !== 'compatible' && plugin.post === 'compatible').map(plugin => plugin.name),
    aUsers: usersOn('A'),
    bUsers: usersOn('B'),
    cUsers: usersOn('C'),
    target,
  };
}

/**
 * The compact expectation written into a generated row.
 * @param cellSpec - the cell.
 * @returns a JSON-serialisable expectation.
 */
function expectationSummary(cellSpec) {
  const expected = expectationOf(cellSpec);
  return {
    bundledAfterUpdate: 'equals the manifest\'s declared set, all enabled, non-own versions pinned',
    userPluginsSurvive: expected.plugins.map(plugin => plugin.name),
    disabledAfterUpdate: expected.disabledB,
    newlyDisabledByTheUpdate: expected.newlyB,
    disabledAfterDisposition: expected.disabledC,
    disposition: cellSpec.disposition,
    keepAnswer: expected.keepAnswer,
    bootC: expected.bootC,
  };
}

/**
 * The model table a generated row comes from, for a reader who opens the array
 * without this file.
 * @param cellSpec - the cell.
 * @returns the clause text.
 */
function clauseOf(cellSpec) {
  const disabled = expectationOf(cellSpec).disabledB;
  return 'F3.md §3.2: ' + cellSpec.shape + ' × ' + cellSpec.plugin + ' × ' + cellSpec.disposition +
    (disabled.length === 0 ? ' (the plugin stays enabled)' : ' (the plugin is disabled and must be named)');
}

// ---------------------------------------------------------------------------
// The generated arrays
// ---------------------------------------------------------------------------

/**
 * The negation constraint: the cells the covering array must not contain.
 * @param candidate - one cell of the full grid.
 * @returns the reason it is excluded, or `null` when it is sampled.
 */
function negationReason(candidate) {
  if (candidate.shape === 'flipped-requirements' && candidate.plugin === 'compatible') {
    return 'impossible by the shape\'s definition, not an instrument limit: flipped-requirements exists to make a formerly compatible plugin newly incompatible, so a post-update compatible plugin cannot occur in it; the compatible rows are covered by same-set / restored-set';
  }
  if (candidate.shape === 'same-set' && candidate.plugin === 'compatible' && candidate.disposition === 'undecided') {
    return 'the fully positive cell (no deviation, no action) is held by the PTEST term `bundled-set-and-pins-hold`; the NTEST array carries only cells with a deviation or an action';
  }
  return null;
}

/**
 * Build one generated row: the cell, the machine it needs and what it asserts.
 * @param options - the row's identity.
 * @param options.array - `ptest` or `ntest`.
 * @param options.index - the 1-based row number within its array.
 * @param options.cellSpec - the cell.
 * @param options.term - the asserted term, for a PTEST row.
 * @returns the generated row.
 */
function rowOf({ array, index, cellSpec, term }) {
  const expected = expectationOf(cellSpec);
  return {
    array,
    row: index,
    ...(term === undefined ? {} : { term: term.id }),
    machine: machineId(cellSpec),
    shape: cellSpec.shape,
    plugin: cellSpec.plugins === undefined ? cellSpec.plugin : cellSpec.plugins.map(plugin => plugin.class).join('+'),
    disposition: cellSpec.disposition,
    ...(cellSpec.plugins === undefined ? {} : { plugins: cellSpec.plugins }),
    sample: sampleOf(cellSpec),
    expect: expectationSummary(cellSpec),
    ...(term === undefined
      ? {}
      : {
          asserts: term.claim,
          surface: term.surface,
          clause: term.clause,
          negated: terms.filter(candidate => candidate.id !== term.id).map(candidate => candidate.id),
        }),
    ...(term === undefined ? { clause: clauseOf(cellSpec) } : {}),
    replay: {
      userPlugins: expected.plugins.map(plugin => ({ name: plugin.name, version: plugin.version, pre: plugin.pre, post: plugin.post })),
      expectedBootC: expected.bootC,
    },
  };
}

/**
 * Generate both arrays from the model.
 * @returns {{ ptest: object[], ntest: object[], ntestExcluded: object[] }} the
 *   arrays and the cells the negation constraints kept out.
 */
export function generateArrays() {
  const ptest = terms.map((term, index) =>
    rowOf({ array: 'ptest', index: index + 1, cellSpec: term.cell, term }),
  );

  const ntest = [];
  const ntestExcluded = [];
  for (const shape of updateShapes) {
    for (const plugin of pluginClasses) {
      for (const disposition of dispositions) {
        const candidate = cell(shape, plugin, disposition);
        const why = negationReason(candidate);
        if (why !== null) {
          ntestExcluded.push({
            machine: machineId(candidate),
            shape,
            plugin,
            disposition,
            why,
          });
          continue;
        }
        ntest.push(rowOf({ array: 'ntest', index: ntest.length + 1, cellSpec: candidate }));
      }
    }
  }
  return { ptest, ntest, ntestExcluded };
}

// ---------------------------------------------------------------------------
// The judge
// ---------------------------------------------------------------------------

/**
 * The boot with one phase from a sample result.
 * @param result - the bench result.
 * @param phase - `A`, `B` or `C`.
 * @returns the boot, or undefined.
 */
function bootOf(result, phase) {
  return result.boots.find(boot => boot.phase === phase);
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
 * Judge the bundled class of one started boot: the set, the selection and the
 * pinned versions (REQ-F-F3-1 at the read-back face; X2).
 * @param boot - one boot.
 * @param declared - the bench's declared members.
 * @param problems - the problem list.
 */
function judgeBundled(boot, declared, problems) {
  const manager = boot.manager;
  if (manager.kind !== 'record') {
    problems.push('boot ' + boot.phase + ' has no manager record to read: ' + JSON.stringify(manager.why ?? manager.kind));
    return;
  }
  const observed = manager.bundled.map(row => row.name).sort();
  const wanted = declared.map(member => member.bundle).sort();
  const missing = wanted.filter(name => !observed.includes(name));
  const extra = observed.filter(name => !wanted.includes(name));
  require_(
    problems,
    JSON.stringify(observed) === JSON.stringify(wanted),
    'the bundled class is not the manifest\'s set: missing ' + JSON.stringify(missing) + ', unexpected ' + JSON.stringify(extra),
  );
  const off = manager.bundled.filter(row => row.enabled !== true).map(row => row.name);
  require_(problems, off.length === 0, 'bundled rows reported as not enabled: ' + JSON.stringify(off));
  const ownVersions = boot.installed === undefined ? null : boot.installed.ownVersions;
  for (const member of declared) {
    const row = manager.bundled.find(candidate => candidate.name === member.bundle);
    if (row === undefined) continue;
    if (member.origin === 'own') {
      const recorded = ownVersions === null ? undefined : ownVersions[member.bundle];
      require_(
        problems,
        typeof recorded === 'string' && recorded !== '',
        'the profile records no uniterra.ownVersions entry for own member ' + member.bundle + ' (the check compares an own member against that record): ' + JSON.stringify(ownVersions),
      );
      if (typeof recorded === 'string' && recorded !== '') {
        require_(
          problems,
          row.version === recorded,
          'own bundled row ' + member.bundle + ' is at ' + JSON.stringify(row.version) + ' but the profile records ' + JSON.stringify(recorded) + ' in uniterra.ownVersions',
        );
      }
    }
    require_(
      problems,
      row.version === member.version,
      'bundled row ' + member.bundle + ' is at ' + JSON.stringify(row.version) + ' but the manifest pins ' + JSON.stringify(member.version),
    );
  }
}

/**
 * Judge the user class of one started boot.
 * @param boot - one boot.
 * @param plugins - the cell's plugins.
 * @param states - expected state per plugin name (`enabled` / `disabled` / `absent`).
 * @param problems - the problem list.
 */
function judgeUsers(boot, plugins, states, problems) {
  const manager = boot.manager;
  if (manager.kind !== 'record') {
    problems.push('boot ' + boot.phase + ' has no manager record to read user rows from: ' + JSON.stringify(manager.why ?? manager.kind));
    return;
  }
  const rows = new Map(manager.user.map(row => [row.name, row]));
  const disabled = new Map(manager.disabled.map(row => [row.name, row]));
  for (const plugin of plugins) {
    const expected = states[plugin.name];
    const row = rows.get(plugin.name);
    if (expected.state === 'absent') {
      require_(problems, row === undefined, 'user plugin ' + plugin.name + ' is still in the user class after its removal: ' + JSON.stringify(row));
      require_(problems, !disabled.has(plugin.name), 'user plugin ' + plugin.name + ' is still in disabled[] after its removal');
      const orphan = manager.unsupported.find(entry => entry.subject === plugin.name && entry.reason === 'installed-package-missing');
      require_(problems, orphan === undefined, 'removed plugin ' + plugin.name + ' left a dependency the check cannot resolve: ' + JSON.stringify(orphan));
      continue;
    }
    if (row === undefined) {
      problems.push('user plugin ' + plugin.name + ' is missing from the user class on boot ' + boot.phase + ' (X1: only the user may remove it)');
      continue;
    }
    require_(problems, row.source === 'user', 'user row ' + plugin.name + ' has source ' + JSON.stringify(row.source));
    require_(problems, row.version === plugin.version, 'user row ' + plugin.name + ' is at ' + JSON.stringify(row.version) + ', placed at ' + JSON.stringify(plugin.version));
    if (expected.state === 'enabled') {
      require_(problems, row.enabled === true, 'user row ' + plugin.name + ' should be enabled on boot ' + boot.phase + ', got ' + JSON.stringify(row.enabled));
      require_(problems, row.reason === undefined, 'enabled user row ' + plugin.name + ' carries a reason: ' + JSON.stringify(row.reason));
      require_(problems, !disabled.has(plugin.name), 'enabled user plugin ' + plugin.name + ' is also in disabled[]');
    } else {
      const marker = markerOf(expected.cls);
      require_(problems, row.enabled === false, 'user row ' + plugin.name + ' should be disabled on boot ' + boot.phase + ', got ' + JSON.stringify(row.enabled));
      require_(
        problems,
        reasonMatches(expected.cls, row.reason),
        'disabled user row ' + plugin.name + ' does not carry the failed requirement ' + JSON.stringify(marker) + ': ' + JSON.stringify(row.reason),
      );
      const entry = disabled.get(plugin.name);
      require_(problems, entry !== undefined, 'disabled user plugin ' + plugin.name + ' has no entry in disabled[]');
      if (entry !== undefined) {
        require_(
          problems,
          typeof entry.reason === 'string' && marker !== null && entry.reason.includes(marker),
          'disabled[] entry ' + plugin.name + ' does not carry the failed requirement ' + JSON.stringify(marker) + ': ' + JSON.stringify(entry.reason),
        );
        require_(problems, typeof entry.disabledAt === 'string' && entry.disabledAt !== '', 'disabled[] entry ' + plugin.name + ' carries no disabledAt stamp');
        require_(problems, entry.version === plugin.version, 'disabled[] entry ' + plugin.name + ' is at ' + JSON.stringify(entry.version));
      }
    }
  }
  const extras = manager.user.filter(row => !plugins.some(plugin => plugin.name === row.name));
  require_(problems, extras.length === 0, 'the user class holds rows the cell did not place: ' + JSON.stringify(extras.map(row => row.name)));
}

/**
 * Judge the announcement of one boot: what this boot disabled, what stayed
 * disabled, and what the check re-enabled (REQ-F-F3-4 data face; X3).
 * @param boot - one boot.
 * @param newly - expected newly disabled entries, `{ name, version, cls }`.
 * @param still - expected still-disabled entries, `{ name, version, cls }`.
 * @param recovered - expected re-enabled names.
 * @param problems - the problem list.
 */
function judgeDialog(boot, newly, still, recovered, problems) {
  const dialog = boot.dialog;
  const named = dialog.named.map(entry => entry.name).sort();
  const wanted = newly.map(entry => entry.name).sort();
  require_(
    problems,
    JSON.stringify(named) === JSON.stringify(wanted),
    'boot ' + boot.phase + ' named ' + JSON.stringify(named) + ' but this boot newly disabled ' + JSON.stringify(wanted),
  );
  require_(problems, dialog.owed === (newly.length > 0), 'boot ' + boot.phase + ' has owed=' + String(dialog.owed) + ' with ' + String(newly.length) + ' newly disabled plugin(s)');
  for (const entry of newly) {
    const announced = dialog.named.find(candidate => candidate.name === entry.name);
    if (announced === undefined) continue;
    require_(problems, announced.version === entry.version, 'the announcement of ' + entry.name + ' is at version ' + JSON.stringify(announced.version) + ', placed at ' + JSON.stringify(entry.version));
    const marker = markerOf(entry.cls);
    require_(
      problems,
      reasonMatches(entry.cls, announced.reason),
      'the announcement of ' + entry.name + ' does not carry the failed requirement ' + JSON.stringify(marker) + ': ' + JSON.stringify(announced.reason),
    );
    if (boot.manager.kind === 'record') {
      const row = boot.manager.user.find(candidate => candidate.name === entry.name);
      if (row !== undefined) {
        require_(
          problems,
          announced.reason === row.reason,
          'the announcement of ' + entry.name + ' (' + JSON.stringify(announced.reason) + ') and its manager row (' + JSON.stringify(row.reason) + ') disagree',
        );
      }
    }
  }
  const stillNames = dialog.stillDisabled.map(entry => entry.name).sort();
  const wantedStill = still.map(entry => entry.name).sort();
  require_(
    problems,
    JSON.stringify(stillNames) === JSON.stringify(wantedStill),
    'boot ' + boot.phase + ' reported still-disabled ' + JSON.stringify(stillNames) + ', expected ' + JSON.stringify(wantedStill),
  );
  if (recovered !== null) {
    const reEnabled = dialog.reEnabled.map(entry => entry.name).sort();
    const wantedRe = [...recovered].sort();
    require_(
      problems,
      JSON.stringify(reEnabled) === JSON.stringify(wantedRe),
      'boot ' + boot.phase + ' re-enabled ' + JSON.stringify(reEnabled) + ', expected ' + JSON.stringify(wantedRe) + ' (the check, not the bench, must re-enable)',
    );
  }
  require_(problems, dialog.popup.observable === false, 'the bench claimed to observe the popup: ' + JSON.stringify(dialog.popup));
  require_(problems, typeof dialog.popup.why === 'string' && dialog.popup.why !== '', 'the unobservable popup carries no reason');
}

/**
 * Judge the user action and the boot after it.
 * @param result - the bench result.
 * @param cellSpec - the cell.
 * @param expected - the cell's expectation.
 * @param plugins - the cell's plugins.
 * @param problems - the problem list.
 */
function judgeAction(result, cellSpec, expected, plugins, problems) {
  const action = result.action;
  if (cellSpec.disposition === 'undecided') {
    require_(problems, action === null, 'an undecided cell carried a user action: ' + JSON.stringify(action));
    require_(problems, expected.bootC === null, 'an undecided cell expected a boot C');
    return;
  }
  if (action === null) {
    problems.push('the ' + cellSpec.disposition + ' cell carried no user action');
    return;
  }
  require_(problems, action.do === cellSpec.disposition, 'user action is ' + JSON.stringify(action.do) + ', expected ' + JSON.stringify(cellSpec.disposition));
  require_(problems, action.bundle === plugins[0].name, 'user action names ' + JSON.stringify(action.bundle) + ', expected ' + JSON.stringify(plugins[0].name));
  if (cellSpec.disposition === 'keep') {
    require_(problems, Array.isArray(action.writes) && action.writes.length === 0, 'keep wrote ' + JSON.stringify(action.writes) + '; it must write no plugin state');
  } else {
    const wanted = [
      'node_modules/' + plugins[0].name,
      'dependencies.' + plugins[0].name,
      'dsh.profile.bundles',
    ];
    for (const write of wanted) {
      require_(problems, Array.isArray(action.writes) && action.writes.includes(write), 'remove did not write ' + JSON.stringify(write) + ': ' + JSON.stringify(action.writes));
    }
  }
}

/**
 * Judge what the manager recorded for a kept disablement: the plugin state must
 * not move (still disabled), and boot C's answer file must hold the entry keyed
 * by boot C's own `disabledAt` stamp — the manager writes that file through its
 * own `writeAnswer` (A18), so a no-op writer must redden this.
 * @param bootC - the boot after the keep.
 * @param expected - the cell's expectation.
 * @param plugins - the cell's plugins.
 * @param result - the bench result.
 * @param problems - the problem list.
 */
function judgeKeepAnswer(bootC, expected, plugins, result, problems) {
  const name = plugins[0].name;
  if (expected.keepAnswer === 'nothing-to-answer') {
    require_(
      problems,
      result.action !== null && result.action.answer !== null && result.action.answer.kind === 'nothing-to-answer',
      'a keep with no disablement to answer reported ' + JSON.stringify(result.action === null ? null : result.action.answer),
    );
    require_(
      problems,
      result.action !== null && result.action.answer !== null && result.action.answer.reason === 'not-disabled',
      'the manager did not refuse the keep with `not-disabled`: ' + JSON.stringify(result.action === null ? null : result.action.answer),
    );
    const entries = bootC.answers.kind === 'ok' ? bootC.answers.entries : [];
    require_(problems, entries.length === 0, 'a keep with no disablement to answer left entries in the manager\'s answer file: ' + JSON.stringify(entries));
    return;
  }

  const entry = bootC.manager.kind === 'record' ? bootC.manager.disabled.find(candidate => candidate.name === name) : undefined;
  require_(problems, entry !== undefined, 'boot C has no disablement of ' + name + ' to key the kept answer to');
  const stamp = entry === undefined ? undefined : entry.disabledAt;
  const row = bootC.manager.kind === 'record' ? bootC.manager.user.find(candidate => candidate.name === name) : undefined;
  require_(
    problems,
    row !== undefined && row.enabled === false,
    'the kept plugin ' + name + ' did not stay disabled on boot C: ' + JSON.stringify(row),
  );
  require_(
    problems,
    bootC.answers.kind === 'ok',
    'boot C\'s manager answer file is ' + bootC.answers.kind + ' instead of holding the kept answer' +
      (bootC.answers.why === undefined ? '' : ': ' + bootC.answers.why),
  );
  const held = bootC.answers.kind === 'ok' ? bootC.answers.entries.find(candidate => candidate.name === name) : undefined;
  require_(problems, held !== undefined, 'boot C\'s manager answer file holds no entry for the kept plugin ' + name + ': ' + JSON.stringify(bootC.answers));
  if (held !== undefined) {
    require_(
      problems,
      held.disabledAt === stamp,
      'the kept answer is keyed to ' + JSON.stringify(held.disabledAt) + ' but boot C disabled ' + name + ' at ' + JSON.stringify(stamp) + '; the manager keys its answer by that stamp',
    );
  }
  const answer = result.action === null ? null : result.action.answer;
  require_(problems, answer !== null && answer.via === 'manager', 'the keep answer was not recorded through the manager\'s own writeAnswer: ' + JSON.stringify(answer));
  if (answer !== null && answer.via === 'manager') {
    require_(problems, answer.kind === 'written' || answer.kind === 'unchanged', 'the manager did not record the keep answer: ' + JSON.stringify(answer));
    require_(problems, answer.disabledAt === stamp, 'the answer the manager recorded is keyed to ' + JSON.stringify(answer.disabledAt) + ' but boot C disabled ' + name + ' at ' + JSON.stringify(stamp));
  }
}

/**
 * The disabled stamps one boot carries, for the keep answer's key.
 * @param boot - one boot.
 * @returns a map from plugin name to `disabledAt`, empty when there is no record.
 */
function stampsOf(boot) {
  if (boot === undefined || boot.manager.kind !== 'record') return new Map();
  return new Map(boot.manager.disabled.map(entry => [entry.name, entry.disabledAt]));
}

/**
 * Judge one cell against one sample result.
 * @param cellSpec - the cell.
 * @param result - the bench result.
 * @returns the problems found; empty means every expectation held.
 */
export function judgeSample(cellSpec, result) {
  const problems = [];
  const expected = expectationOf(cellSpec);
  const plugins = expected.plugins;
  const declared = result.declared;
  const bootA = bootOf(result, 'A');
  const bootB = bootOf(result, 'B');

  if (bootA === undefined) {
    problems.push('the sample has no boot A');
    return problems;
  }
  if (expected.bootA === 'refused') {
    require_(problems, bootA.outcome === 'failed', 'boot A reached ' + JSON.stringify(bootA.outcome) + ' instead of the missing-member refusal');
    const message = bootA.failure === null ? '' : bootA.failure.message;
    require_(problems, message.includes('(' + missingMember + ') is missing'), 'the refusal does not name the missing bundled member ' + JSON.stringify(missingMember) + ': ' + JSON.stringify(message));
    require_(problems, message.includes('Nothing was repaired'), 'the refusal claims a repair: ' + JSON.stringify(message));
    require_(problems, bootA.manager.kind === 'absent', 'a refused start left a manager record (' + bootA.manager.kind + ') instead of none');
    require_(problems, bootA.dialog.owed === false, 'a refused start owed a popup');
    require_(problems, bootA.dialog.named.length === 0, 'a refused start named plugins: ' + JSON.stringify(bootA.dialog.named));
  } else {
    require_(problems, bootA.outcome === 'started', 'boot A did not start: ' + JSON.stringify(bootA.outcome) + (bootA.failure === null ? '' : ' (' + bootA.failure.message + ')'));
    judgeBundled(bootA, declared, problems);
    judgeUsers(bootA, plugins, expected.aUsers, problems);
    judgeDialog(
      bootA,
      plugins.filter(plugin => expected.disabledA.includes(plugin.name)).map(plugin => ({ name: plugin.name, version: plugin.version, cls: plugin.pre })),
      [],
      null,
      problems,
    );
  }
  require_(problems, bootA.dialog.popup.observable === false, 'the bench claimed to observe the popup on boot A');
  require_(problems, typeof bootA.dialog.popup.why === 'string' && bootA.dialog.popup.why !== '', 'the unobservable popup carries no reason on boot A');

  if (bootB === undefined) {
    problems.push('the sample has no boot B (the update did not boot)');
    return problems;
  }
  require_(problems, bootB.outcome === 'started', 'boot B did not start: ' + JSON.stringify(bootB.outcome) + (bootB.failure === null ? '' : ' (' + bootB.failure.message + ')'));
  judgeBundled(bootB, declared, problems);
  judgeUsers(bootB, plugins, expected.bUsers, problems);
  judgeDialog(
    bootB,
    plugins.filter(plugin => expected.newlyB.includes(plugin.name)).map(plugin => ({ name: plugin.name, version: plugin.version, cls: plugin.post })),
    plugins.filter(plugin => expected.stillB.includes(plugin.name)).map(plugin => ({ name: plugin.name, version: plugin.version, cls: plugin.post })),
    expected.recovered,
    problems,
  );
  require_(problems, bootB.dialog.popup.observable === false, 'the bench claimed to observe the popup on boot B');
  require_(problems, typeof bootB.dialog.popup.why === 'string' && bootB.dialog.popup.why !== '', 'the unobservable popup carries no reason on boot B');

  judgeAction(result, cellSpec, expected, plugins, problems);

  if (expected.bootC !== null) {
    const bootC = bootOf(result, 'C');
    if (bootC === undefined) {
      problems.push('the sample has no boot C after the ' + cellSpec.disposition + ' action');
    } else {
      require_(problems, bootC.outcome === 'started', 'boot C did not start: ' + JSON.stringify(bootC.outcome) + (bootC.failure === null ? '' : ' (' + bootC.failure.message + ')'));
      judgeBundled(bootC, declared, problems);
      judgeUsers(bootC, plugins, expected.cUsers, problems);
      judgeDialog(
        bootC,
        [],
        plugins.filter(plugin => expected.stillC.includes(plugin.name)).map(plugin => ({ name: plugin.name, version: plugin.version, cls: plugin.post })),
        null,
        problems,
      );
      require_(problems, bootC.dialog.popup.observable === false, 'the bench claimed to observe the popup on boot C');
      require_(problems, typeof bootC.dialog.popup.why === 'string' && bootC.dialog.popup.why !== '', 'the unobservable popup carries no reason on boot C');
      if (cellSpec.disposition === 'keep') judgeKeepAnswer(bootC, expected, plugins, result, problems);
    }
  }

  const boots = [bootA, bootB, bootOf(result, 'C')].filter(boot => boot !== undefined);
  for (let index = 0; index + 1 < boots.length; index += 1) {
    const before = stampsOf(boots[index]);
    const after = stampsOf(boots[index + 1]);
    for (const [name, stamp] of before) {
      if (!after.has(name)) continue;
      require_(
        problems,
        after.get(name) === stamp,
        'the disabledAt stamp of ' + name + ' changed from ' + JSON.stringify(stamp) + ' to ' + JSON.stringify(after.get(name)) +
          ' between boots ' + boots[index].phase + ' and ' + boots[index + 1].phase + '; the manager keys its keep answer by this stamp',
      );
    }
  }

  return problems;
}

// ---------------------------------------------------------------------------
// Running
// ---------------------------------------------------------------------------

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
 * The compact observation a report keeps for one sample.
 * @param result - the bench result.
 * @returns the boots' outcome and the manager/dialog shape.
 */
function observedOf(result) {
  return result.boots.map(boot => ({
    phase: boot.phase,
    after: boot.after,
    outcome: boot.outcome,
    failure: boot.failure === null ? null : boot.failure.message,
    manager: boot.manager.kind,
    ...(boot.manager.kind === 'record'
      ? {
          bundled: boot.manager.bundled.length,
          user: boot.manager.user.length,
          disabled: boot.manager.disabled.length,
          userRows: boot.manager.user.map(row => ({ name: row.name, enabled: row.enabled })),
        }
      : {}),
    dialog: {
      owed: boot.dialog.owed,
      named: boot.dialog.named.map(entry => entry.name),
      stillDisabled: boot.dialog.stillDisabled.map(entry => entry.name),
      reEnabled: boot.dialog.reEnabled.map(entry => entry.name),
    },
  }));
}

/**
 * The model's full sampling grid, for the report's "cells reached" table.
 * @param generated - the generated arrays.
 * @returns the 27 grid cells with the row that reaches them, or the exclusion.
 */
function gridCells(generated) {
  const cells = [];
  for (const shape of updateShapes) {
    for (const plugin of pluginClasses) {
      for (const disposition of dispositions) {
        const machine = machineId(cell(shape, plugin, disposition));
        const ntest = generated.ntest.find(row => row.machine === machine);
        const ptest = generated.ptest.find(row => row.machine === machine);
        const excluded = generated.ntestExcluded.find(row => row.machine === machine);
        cells.push({
          machine,
          shape,
          plugin,
          disposition,
          row: ntest === undefined ? (ptest === undefined ? null : ptest.row) : ntest.row,
          array: ntest === undefined ? (ptest === undefined ? null : 'ptest') : 'ntest',
          excluded: excluded === undefined ? null : excluded.why,
        });
      }
    }
  }
  return cells;
}

/**
 * Generate the arrays, take the samples they need, judge every row, and print
 * the summary.
 * @param options - the run's options.
 * @param options.generateOnly - generate the arrays without sampling.
 * @returns the run's summary, with `exitCode` 1 when a row failed.
 */
export async function run(options = {}) {
  const startedAt = Date.now();
  const deadline = startedAt + budget.flowBudgetMs;
  const generated = generateArrays();
  const ptestPath = writeArray('F3.ptest.json', {
    flow: 'F3',
    model: 'testing/flows/F3.md',
    harness: 'testing/flows/F3.harness.mjs',
    k,
    generated: 'from `terms` in the harness: one row per term at the cell that decides it; the other 11 terms are listed under `negated`',
    size: generated.ptest.length,
    budget,
    rows: generated.ptest,
  });
  const ntestPath = writeArray('F3.ntest.json', {
    flow: 'F3',
    model: 'testing/flows/F3.md',
    harness: 'testing/flows/F3.harness.mjs',
    k,
    generated: 'strength-3 array over updateShape × plugin × disposition (three dimensions of three values, so strength 3 is the full product) under the negation constraints',
    size: generated.ntest.length,
    excludedByConstraint: generated.ntestExcluded,
    budget,
    rows: generated.ntest,
  });

  const summary = {
    flow: 'F3',
    k,
    budget,
    surfaces,
    terms: terms.map(term => ({ id: term.id, surface: term.surface, clause: term.clause })),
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

  const wanted = new Map();
  for (const row of [...generated.ptest, ...generated.ntest]) {
    if (!wanted.has(row.machine)) wanted.set(row.machine, row);
  }
  const samples = new Map();
  const skipped = [];
  for (const [machine, row] of wanted) {
    if (samples.size >= budget.maxSamples) {
      skipped.push({ machine, why: 'the flow budget allows ' + String(budget.maxSamples) + ' samples and the model needs more' });
      continue;
    }
    if (Date.now() >= deadline) {
      skipped.push({ machine, why: 'the flow\'s ' + String(budget.flowBudgetMs) + 'ms budget was used up before this machine could be sampled' });
      continue;
    }
    const result = await takeSample(row.sample);
    samples.set(machine, result);
    summary.samples.push({
      machine,
      sample: result.sample,
      boots: observedOf(result),
      action: result.action,
      elapsedMs: result.boots.reduce((total, boot) => total + boot.elapsedMs, 0),
    });
  }
  summary.unsampledMachines = skipped;

  /**
   * Judge the rows of one generated array.
   * @param rows - the generated rows.
   * @returns the judged rows.
   */
  const judgeRows = rows => rows.map(row => {
    const skippedEntry = skipped.find(entry => entry.machine === row.machine);
    if (skippedEntry !== undefined) return { ...row, status: 'untested', why: skippedEntry.why };
    const result = samples.get(row.machine);
    if (result === undefined) return { ...row, status: 'untested', why: 'the machine was not sampled' };
    const problems = judgeSample({ shape: row.shape, plugin: row.plugin, disposition: row.disposition, ...(row.plugins === undefined ? {} : { plugins: row.plugins }) }, result);
    return {
      ...row,
      status: problems.length === 0 ? 'pass' : 'fail',
      ...(problems.length === 0 ? {} : { problems }),
      observed: observedOf(result),
    };
  });

  summary.judged.ptest = judgeRows(generated.ptest);
  summary.judged.ntest = judgeRows(generated.ntest);

  const judgedByMachine = new Map();
  for (const row of [...summary.judged.ptest, ...summary.judged.ntest]) {
    if (!judgedByMachine.has(row.machine)) judgedByMachine.set(row.machine, row);
  }
  summary.cells = gridCells(generated).map(cellEntry => {
    const judged = cellEntry.machine === null ? undefined : judgedByMachine.get(cellEntry.machine);
    if (cellEntry.array === null) return { ...cellEntry, status: 'untested', why: cellEntry.excluded ?? 'the cell is not in either array' };
    if (judged === undefined) return { ...cellEntry, status: 'untested', why: 'the machine was not sampled' };
    return {
      ...cellEntry,
      status: judged.status,
      ...(judged.status === 'fail' ? { problems: judged.problems } : {}),
    };
  });
  summary.specialCells = [
    ...summary.judged.ptest.filter(row => row.machine === machineId(terms.find(term => term.id === 'requirements-met-reenables').cell)),
    ...summary.judged.ptest.filter(row => row.machine === machineId(terms.find(term => term.id === 'dialog-names-each-disabled').cell)),
  ].map(row => ({ term: row.term, machine: row.machine, status: row.status, ...(row.status === 'fail' ? { problems: row.problems } : {}) }));
  summary.cellsReached = summary.cells.filter(cellEntry => cellEntry.status !== 'untested').length;
  summary.failingRows = [...summary.judged.ptest, ...summary.judged.ntest].filter(row => row.status === 'fail');
  summary.untestedRows = [...summary.judged.ptest, ...summary.judged.ntest].filter(row => row.status === 'untested');
  summary.exitCode = summary.failingRows.length === 0 ? 0 : 1;
  summary.elapsedMs = Date.now() - startedAt;
  process.stdout.write(JSON.stringify(summary, undefined, 2) + '\n');
  return summary;
}

/**
 * The readable report printed beside the JSON summary: how many machines were
 * sampled, which of the 27 grid cells this run actually walked, and every
 * declared limitation — so "24 of 27" can never be mistaken for a pass.
 * @param summary - the run's summary.
 */
function report(summary) {
  const impossible = summary.cells.filter(cell => cell.status === 'untested' && cell.excluded !== null).length;
  process.stderr.write('\nF3 — 使用者更新到新版本\n');
  process.stderr.write(
    'k = ' + String(summary.k) + '；PTEST ' + String(summary.arrays.ptest.size) + ' 列；NTEST ' + String(summary.arrays.ntest.size) + ' 列\n',
  );
  process.stderr.write(
    'samples ' + String(summary.samples.length) + '；cells ' + String(summary.cellsReached) + ' / ' + String(summary.cells.length) + ' walked' +
      (impossible === 0 ? '' : ' (' + String(impossible) + ' impossible by the model\'s own definitions)') +
      '；failing ' + String(summary.failingRows.length) + '；exit ' + String(summary.exitCode) + '\n',
  );
  for (const cell of summary.cells.filter(entry => entry.status === 'untested')) {
    process.stderr.write('  [' + cell.machine + '] untested — ' + cell.why + '\n');
  }
  for (const row of summary.failingRows) {
    process.stderr.write('\nFAILING row:\n' + JSON.stringify(row, undefined, 2) + '\n');
  }
  process.stderr.write('\ndeclared limitations:\n');
  for (const limitation of summary.untestedCells) {
    process.stderr.write('  [' + limitation.id + '] ' + limitation.cell + '\n');
  }
}

const invokedDirectly = process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  try {
    const summary = await run({ generateOnly: process.argv.includes('--generate-only') });
    if (summary.generatedOnly !== true) report(summary);
    process.exitCode = summary.exitCode;
  } catch (error) {
    if (error instanceof BenchFault) {
      process.stderr.write(
        JSON.stringify({ flow: 'F3', benchFault: { code: error.code, message: error.message, detail: error.detail } }, undefined, 2) + '\n',
      );
      process.exitCode = 1;
    } else {
      throw error;
    }
  }
}
