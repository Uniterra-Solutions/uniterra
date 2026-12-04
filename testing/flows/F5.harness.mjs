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
 *      negative classes of the model's `launch` × `word` product under the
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
 * The model samples two layers, because `REQ-F-F5-1` and `REQ-F-F5-2` are two
 * claims. The `profile` rows take the `(profile, args)` pair as given and judge
 * what the application does with it (`REQ-F-F5-1`); the `shell` rows run
 * `bin/uniterra` with the same word classes and judge what the shell hands over
 * (`REQ-F-F5-2`). The bench reports a shell boot in the same result shape
 * (`testing/bench/README.md`), so a shell row is judged on the boot it produced:
 * which profile's startup check wrote its record, and which word reached the
 * tree — or the launcher. `F5.md` §2 records what the pair of layers still
 * leaves out of reach.
 *
 *   /opt/homebrew/bin/node testing/flows/F5.harness.mjs               # generate, sample, judge
 *   /opt/homebrew/bin/node testing/flows/F5.harness.mjs --generate-only
 *
 * `k` is 2: the model's classes are the product of its two factors (`launch`,
 * `word`), and every one of the eight combinations is sampled once. The two
 * layers are not the same observation of one factor — the same word is an inner
 * argument under `profile` and a word the shell must map under `shell` — so the
 * shell rows are a second factor, and strength 2 is what the class list covers.
 * `generateArrays` refuses a class list that is not the full product, so `k`
 * governs the array rather than labelling it (R-F10). `F5.md` §4.2 records the
 * change from the task's `k = 1` and why the shell layer is the second factor.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BenchFault, limits, takeSample } from '../bench/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(here, '..', '..');
const generatedRoot = join(repositoryRoot, 'testing', 'generated');

/** The model's two factors and their classes; `k` is the strength over their product. */
export const factors = Object.freeze({
  launch: ['profile', 'shell'],
  word: ['none', 'desktop', 'desktop-rest', 'other'],
});

/**
 * The strength of the covering array: every pair of the model's two factors is
 * sampled. It is derived from `factors` so a factor added without a class (or a
 * class added without its pair) is refused by `generateArrays`, not labelled
 * away.
 */
export const k = Object.keys(factors).length;

/**
 * The harness budget, written here at the entry point and nowhere else.
 *
 * - `maxSamples` bounds how many machines this flow takes; the model needs one
 *   per invocation class, eight in all. The ceiling is above the model's size so
 *   a class added later is not silently turned into an untested cell (R-F15).
 * - `perSampleMs` is the bench's own per-sample budget, restated so a run of
 *   this flow cannot quietly exceed it.
 * - `flowBudgetMs` bounds the whole run of this flow.
 */
export const budget = Object.freeze({
  maxSamples: 10,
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
const cliMember = '@uniterra-solutions/uniterra';

/** The member only the `desktop` profile declares: its presence would mean the wrong profile was booted. */
const desktopOnlyMember = '@deepseek-ai/dsh-web-app';

/** The extra inner word the model places: it is not a verb, so the tree owns it. */
const restWord = 'extra';

/** The prefix every line of the `desktop` verb carries. */
const verbPrefix = 'uniterra:';

/**
 * The sentence every refusal that ends before an open carries.
 *
 * The verb publishes, installs and opens; a refusal that stops at a missing
 * checkout or a failed build says that no application was published. It is
 * asserted on the `desktop` rows because it is the observable that the word
 * reached the verb and that the verb refused instead of opening anything. The
 * exit code and the "no checkout" sentence are *not* asserted here: they are the
 * readings of the checkout dimension, which this model holds constant and
 * V06/F6 owns.
 */
const noApplicationMarker = 'No application was published';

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
    line => line.startsWith(verbPrefix) || line.includes(noApplicationMarker),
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
      '終端 profile（`launch: profile`，內層命令列為空）的 boot 進入 `started`：樹掛載且到達 ready，啟動的是終端 profile（宣告與選取都含 TUI 成員），並由 bench 結束而不是它自己結束。',
    surface: 'data',
    clause: 'PRD §3「使用者執行 uniterra」列（apply）；§4 F5 正常路徑「命令被接受 → 進入 TUI」；REQ-F-F5-1 的前半',
    checks: ['started'],
    cell: 'bare',
  },
  {
    id: 'no-desktop-start',
    claim: '同一個 boot 的輸出沒有任何 desktop 動詞的行（沒有 `uniterra:` 前綴、沒有 `No application was published`）。',
    surface: 'data',
    clause: 'PRD §4 F5 必須永不發生「終端入口不得啟動桌面應用」；REQ-F-F5-1 的後半（資料面）',
    checks: ['no-desktop-verb'],
    cell: 'bare',
  },
  {
    id: 'extra-args-do-not-divert',
    claim:
      '終端 profile 收到一個非動詞的額外內層詞（`launch: profile`、`args: ["extra"]`）時，boot 仍 `started`、啟動的仍是終端 profile，且輸出仍沒有 desktop 動詞的行：額外參數沒有把入口帶去桌面。殼層這一層的同一個詞（`uniterra extra`）是 §7.1 `U2`。',
    surface: 'data',
    clause: 'PRD §4 F5 邊界行為「帶額外參數（交由其後的啟動目標自行解釋）」；任務檔 Flow「`uniterra` × {無額外參數, 帶額外參數} → 進入文字介面」',
    checks: ['started', 'no-desktop-verb'],
    cell: 'bare-with-rest',
  },
  {
    id: 'desktop-word-reaches-the-verb',
    claim:
      '第一個內層詞是 `desktop` 時，該詞到達終端 profile 的 CLI 動詞：boot 不進入 started，以動詞自己的拒絕結束，最後一行是動詞的 `uniterra:` 診斷與「沒有發布任何應用程式」。exit code 與「沒有 checkout」那一句是 checkout 維度的讀數，不由本模型判（`F5.md` §4.2／§4.3；已建置的機器由 `V06`／F6 承擔）。',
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
  {
    id: 'shell-hands-the-terminal-profile',
    claim:
      '裸 `uniterra`（殼層收到空的第一個詞）把 `uniterra` profile 交給啟動器，且不帶任何內層詞：該 boot 進入終端表面（started、由 bench 結束），啟動的那個 profile 的啟動校驗在 `profiles/uniterra/package.json` 寫下自己的記錄（記錄的 bundled 列含 TUI 與 CLI 成員、不含只有桌面 profile 才有的成員），且輸出沒有任何 desktop 動詞的行。',
    surface: 'data',
    clause: 'REQ-F-F5-2 第一句「裸 `uniterra` 以 `uniterra` profile 啟動且不帶內層詞」；PRD §5「把使用者輸入的第一個詞交給一個 profile」；REQ-F-F5-1 的入口面經殼層再判一次',
    checks: ['shell-terminal-entry'],
    cell: 'shell-bare',
  },
  {
    id: 'shell-desktop-hands-the-word',
    claim:
      '`uniterra desktop`（殼層收到 `desktop` 作第一個詞）把同一個 `uniterra` profile 交出（該 profile 的啟動校驗寫下記錄），並把 `desktop` 當作第一個內層詞：boot 不進入 started，以桌面動詞自己的拒絕結束，診斷帶 `uniterra:` 與「沒有發布任何應用程式」。',
    surface: 'data',
    clause: 'REQ-F-F5-2 第二句「`uniterra desktop` 以同一個 profile 啟動並把 `desktop` 當作第一個內層詞」；§4 F5 必須永不發生的判別面',
    checks: ['shell-desktop-verb'],
    cell: 'shell-desktop',
  },
  {
    id: 'shell-desktop-carries-the-rest',
    claim:
      '`uniterra desktop <word>` 把 `desktop` 與其餘詞一起交給同一個 profile：boot 到達同一個動詞，且動詞說出它忽略了 `["extra"]`。',
    surface: 'data',
    clause: 'REQ-F-F5-2 第二句的其餘詞一側；PRD §4 F5 邊界行為「帶額外參數」在殼層這一層；§5「其餘原樣轉交」',
    checks: ['shell-desktop-verb-with-rest'],
    cell: 'shell-desktop-with-rest',
  },
  {
    id: 'shell-other-word-goes-to-the-launcher',
    claim:
      '殼層不認識的第一個詞原樣交給啟動器：`uniterra --version` 的 boot 是啟動器自己的版本回答（exit 0、一行版本號、沒有任何 profile 掛載），不是被殼層改寫成 `desktop` 或某個 profile 名。',
    surface: 'data',
    clause: 'REQ-F-F5-2 第三句「其餘任何第一個詞原樣交給啟動器」；PRD §4 F5 邊界行為「`desktop` 之外的任何後續詞原樣交給啟動器」；§5「其餘原樣轉交」',
    checks: ['shell-launcher-word'],
    cell: 'shell-other',
  },
]);

/**
 * The model's invocation classes: the full product of the two factors, one
 * class per pair. `launch` says which layer takes the sample (`profile` hands
 * the launcher the pair directly, `shell` runs `bin/uniterra` with the word);
 * `word` is the word class the row samples. `args` is what the sample carries:
 * the inner arguments for a `profile` sample, the user's arguments for a
 * `shell` one.
 *
 * `rest` is descriptive only — the rest's meaning is fixed by the word — so the
 * classes are enumerated, not generated from a product of `word` × `rest`.
 */
export const invocationClasses = Object.freeze([
  {
    id: 'bare',
    launch: 'profile',
    word: 'none',
    rest: 'none',
    args: [],
    why: '`uniterra`：第一個詞是空的，殼層把 `uniterra` profile 交給 launcher，不帶任何內層參數',
  },
  {
    id: 'bare-with-rest',
    launch: 'profile',
    word: 'other',
    rest: 'rest',
    args: [restWord],
    why: '終端 profile 收到一個非動詞的內層詞（`uniterra extra` 在 profile 這一層的樣子），其餘參數原樣交給啟動後的樹',
  },
  {
    id: 'desktop',
    launch: 'profile',
    word: 'desktop',
    rest: 'none',
    args: ['desktop'],
    why: '`uniterra desktop`：同一個 profile，`desktop` 是第一個內層詞',
  },
  {
    id: 'desktop-with-rest',
    launch: 'profile',
    word: 'desktop-rest',
    rest: 'rest',
    args: ['desktop', restWord],
    why: '`uniterra desktop <word>`：`desktop` 與其餘參數一起原樣轉交',
  },
  {
    id: 'shell-bare',
    launch: 'shell',
    word: 'none',
    rest: 'none',
    args: [],
    why: '`uniterra` 本身：殼層收到空的第一個詞，必須把 `uniterra` profile 交出且不帶內層詞（REQ-F-F5-2 第一句）',
  },
  {
    id: 'shell-desktop',
    launch: 'shell',
    word: 'desktop',
    rest: 'none',
    args: ['desktop'],
    why: '`uniterra desktop` 經殼層：同一個 profile，`desktop` 必須是第一個內層詞（REQ-F-F5-2 第二句）',
  },
  {
    id: 'shell-desktop-with-rest',
    launch: 'shell',
    word: 'desktop-rest',
    rest: 'rest',
    args: ['desktop', restWord],
    why: '`uniterra desktop <word>` 經殼層：其餘詞與 `desktop` 一起交給同一個 profile 的動詞',
  },
  {
    id: 'shell-other',
    launch: 'shell',
    word: 'other',
    rest: 'none',
    args: ['--version'],
    why: '`uniterra <其他第一個詞>` 經殼層：殼層不認識的詞原樣交給啟動器；`--version` 是啟動器自己的選項，被原樣轉交時由啟動器回答（REQ-F-F5-2 第三句）',
  },
]);

/**
 * The decisions: one row per invocation class, holding the terms the model says
 * that class decides.
 *
 * `expect.kind` is `terminal` (the entry reaches the terminal surface and runs
 * no desktop verb), `verb` (the word reaches the desktop verb), or `launcher`
 * (the shell handed the word to the launcher, whose own option answered it and
 * no profile mounted); `ignoresRest` says whether the verb must also state that
 * it ignored the rest.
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
  {
    id: 'D5',
    machine: 'shell-bare',
    terms: ['shell-hands-the-terminal-profile'],
    expect: { kind: 'terminal' },
    clause: 'REQ-F-F5-2 第一句（裸 `uniterra` → `uniterra` profile、無內層詞）',
  },
  {
    id: 'D6',
    machine: 'shell-desktop',
    terms: ['shell-desktop-hands-the-word'],
    expect: { kind: 'verb', ignoresRest: false },
    clause: 'REQ-F-F5-2 第二句（`uniterra desktop` → 同一個 profile、`desktop` 是第一個內層詞）',
  },
  {
    id: 'D7',
    machine: 'shell-desktop-with-rest',
    terms: ['shell-desktop-carries-the-rest'],
    expect: { kind: 'verb', ignoresRest: true },
    clause: 'REQ-F-F5-2 第二句的其餘詞；PRD §4 F5 邊界行為「帶額外參數」',
  },
  {
    id: 'D8',
    machine: 'shell-other',
    terms: ['shell-other-word-goes-to-the-launcher'],
    expect: { kind: 'launcher' },
    clause: 'REQ-F-F5-2 第三句（其餘任何第一個詞原樣交給啟動器）',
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
    cell: '`uniterra <其他第一個詞>` 的**非旗標**詞（`uniterra extra`、`uniterra plugin …`）：殼層把它原樣交給 launcher，由 launcher 自己解釋',
    surface: 'data',
    why: 'REQ-F-F5-2 的第三類在殼層這一層只取樣了啟動器自己的選項（`--version`，D8）；非旗標詞不可取樣，因為 bench 的 `shell` 模式必須把 readiness observer 疊上去，它寫的 `dsh` shim 在殼層的呼叫前面加 `--patch <overlay>`（testing/bench/lib/boot.mjs:151-170），而 launcher 只在**第一個 argv 不是旗標**時把孤零零的第一個詞改寫成 `--profile <name>`（vendor/dsh-harness/apps/cli/src/args.ts:224-227）。因此透過 shim，`uniterra extra` 的讀數是 `error: --profile <name> is required`，和「殼層把 `extra` 丟掉、直接跑 `dsh`」的讀數相同，這一列分不出「原樣轉交」與「吞掉」。`plugin` 子命令同理：`--patch` 先出現，launcher 不會進入 `plugin` 分支。PRD §4 F5 點名的「`uniterra extra` 會被當成 profile 名而拒絕」只能由 launcher 直接呼叫看到，而那是 `REQ-A-C-2` 的 `T01`（`scripts/check-cli-lifecycle.mjs`）與本模型的 `S1` 殘餘，不是本模型可判的樣本。',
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
  {
    id: 'U7',
    cell: '殼層自己那一次 installer 呼叫失敗 → `uniterra: installer failed (exit N); no profile was started`（`bin/uniterra:60-65`）',
    surface: 'data',
    why: '`launch: \'shell\'` does express an installer failure as an ordinary `failed` boot with the shell\'s own message (testing/bench/README.md), but no sample can place that machine: the bench builds the scratch home by running the same installer itself (`takeSample` → `installHome`), and a placement the app\'s own installer refuses is a bench fault (`impossible-placement`), not a sample. The recovery path (`bin/uniterra:57-65` is the only place the shell refuses before handing over) is therefore untested here; what the model does sample is the boot the shell hands over after a successful install.',
  },
  {
    id: 'U8',
    cell: '殼層 exec 的那一行 argv 本身（「原樣」的字面）',
    surface: 'data',
    why: 'the bench observes a boot result, never the process argv: the shell rows judge the handover by its effects (which profile\'s startup check wrote its record, which word reached the tree, which launcher option answered). So a shell that prepends `--profile uniterra` before a launcher flag the user typed would look the same as a shell that passed the flag alone. What is observed is "the word reached the launcher and the shell did not turn it into the desktop verb or a profile boot", not the exact argv.',
  },
  {
    id: 'U9',
    cell: '有環境時，殼層把 kernel 交到環境的 node（`REQ-F-F2-1` 的殼層那一半）：第二次經殼層的啟動，`process.execPath` 在 home 的環境裡',
    surface: 'data',
    why: 'this model\'s invocation classes are the product `launch` × `word`: the state needs a home that already carries a provisioned environment and a *second* shell start on it, which would duplicate the existing `shell × none` class — and `generateArrays` refuses a class list that is not the factor product (`F5.harness.mjs`, the product check). The reading is not unverified: F6\'s environment cell `E1` samples exactly it (`launch: \'shell\'`, boot B, the runtime bundle\'s line `this start\'s kernel runs on node v<pin> (<home>/runtime/node/<pin>/bin/node)`), so it is recorded here as not this model\'s cell rather than as a pass of this model.',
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
 * The bench sample one invocation class needs: the launch layer, the terminal
 * profile and the arguments the class stands for. The set is the declared one on
 * every sample — set deviations are F1/F4's, and the update is F3's.
 * @param id - the invocation class id.
 * @returns the bench sample description.
 */
export function sampleOf(id) {
  const invocation = invocationOf(id);
  return {
    id: 'f5-' + id,
    note:
      'F5 invocation class ' + id + ': ' + invocation.why +
      '; the machine carries the declared set, so the only factors are the launch layer (' +
      invocation.launch + ') and the word (' + invocation.word + ').',
    profile: terminalProfile,
    launch: invocation.launch,
    // A shell sample runs a copy of the terminal entry inside the machine: the
    // repository's own entry would relink the machine's bundles to this checkout
    // (the installer's takeover rule), and the verb would find a checkout where
    // the machine was meant to have none. The copy is the same delivery, with no
    // `vendor/` and no build entry above it.
    ...(invocation.launch === 'shell' ? { delivery: 'staged' } : {}),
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
 * The verb's refusal, with no assertion that belongs to the checkout dimension.
 *
 * The terms that hold on both halves of the checkout dimension: the boot did not
 * reach the terminal surface, the verb ended it, the refusal is the verb's own
 * `uniterra:` diagnosis, and it states that no window was opened. `exitCode`
 * is not asserted and neither is the "no checkout" sentence: the verb exits 1
 * when no checkout exists and 7 when a checkout's build fails, so both belong to
 * the checkout dimension (F5.md §4.2/§4.3, R-F7).
 */
function desktopVerbRefusal(boot, problems) {
  const message = boot.failure === null ? '' : boot.failure.message;
  require_(problems, boot.outcome === 'failed', 'the desktop word reached ' + JSON.stringify(boot.outcome) + ' instead of the verb\'s refusal');
  require_(problems, boot.terminatedBy === 'itself', 'the boot was ended by ' + String(boot.terminatedBy) + ', so the verb did not end the start itself');
  require_(problems, message.includes(verbPrefix), 'the last diagnostic does not come from the desktop verb (' + JSON.stringify(verbPrefix) + '): ' + JSON.stringify(message));
  require_(problems, message.includes(noApplicationMarker), 'the refusal does not state that no application was published ' + JSON.stringify(noApplicationMarker) + ': ' + JSON.stringify(message));
}

/**
 * The booted profile was the terminal one, read from what the boot itself wrote.
 *
 * A shell sample's `profile` is the description's, not an observation, so it
 * cannot prove which profile the shell handed over. What the boot does prove:
 * the profile's startup check writes its record into `profiles/<booted
 * profile>/package.json` (only the booted profile's check runs; the shell's
 * installer writes no record), and the bench reads the `uniterra` profile's
 * manifest back as `boot.manager`. A boot of any other profile therefore leaves
 * that inventory absent, and the bundled rows it does carry are that profile's
 * observed composition.
 */
function bootedTerminalProfile(boot, problems) {
  const manager = boot.manager;
  require_(
    problems,
    manager !== undefined && manager.kind === 'record',
    'the boot wrote no startup-check record into the `uniterra` profile\'s manifest, so no boot of that profile completed a judgement: ' +
      JSON.stringify(manager === undefined ? null : manager.kind),
  );
  const names = manager === undefined || !Array.isArray(manager.bundled) ? [] : manager.bundled.map(row => row.name);
  require_(problems, names.includes(tuiMember), 'the booted profile\'s record does not carry the TUI member ' + JSON.stringify(tuiMember) + ': ' + JSON.stringify(names));
  require_(problems, names.includes(cliMember), 'the booted profile\'s record does not carry the CLI member ' + JSON.stringify(cliMember) + ': ' + JSON.stringify(names));
  require_(
    problems,
    !names.includes(desktopOnlyMember),
    'the booted profile\'s record carries the desktop-only member ' + JSON.stringify(desktopOnlyMember) + ', so the booted profile is not the terminal one',
  );
}

/**
 * The boot's line that is the launcher's own version: the bare `dsh --version`
 * answer, not a line of the installer or the tree. The launcher prints its
 * version as the only standalone semver line on either stream.
 */
const versionPattern = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

/** The checks a term is made of; each pushes its own problems.
 *
 * They are separate so a term can name the observations it needs and the judge
 * runs each check once, whether the term is asserted alone (a PTEST row) or
 * together with its neighbours (a decision cell or an NTEST row).
 */
const checkRuns = Object.freeze({
  /** The terminal surface: the boot reached ready on the profile that declares and selects the TUI member. */
  started(boot, result, problems) {
    require_(problems, result.launch === 'profile', 'the row is a `profile` row but its sample was launched through ' + JSON.stringify(result.launch));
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
   * The word arrived at the desktop verb, which refused before opening a window
   * (a `profile` row: the pair was handed to the launcher directly).
   */
  'desktop-verb'(boot, result, problems) {
    require_(problems, result.launch === 'profile', 'the row is a `profile` row but its sample was launched through ' + JSON.stringify(result.launch));
    desktopVerbRefusal(boot, problems);
  },

  /**
   * The shell handed the terminal profile over with no inner word: the boot
   * reached the terminal surface, the uniterra profile's own check wrote its
   * record, and no desktop verb ran.
   */
  'shell-terminal-entry'(boot, result, problems) {
    require_(problems, result.launch === 'shell', 'the row is a `shell` row but its sample was launched through ' + JSON.stringify(result.launch));
    require_(
      problems,
      boot.outcome === 'started',
      'bare `uniterra` did not reach the terminal surface: outcome ' + JSON.stringify(boot.outcome) +
        (boot.failure === null ? '' : ' (' + boot.failure.message + ')'),
    );
    require_(problems, boot.ready === true, 'the bare shell boot reported ready ' + JSON.stringify(boot.ready));
    require_(
      problems,
      boot.terminatedBy === 'bench-sigterm',
      'the bare shell boot ended itself (' + String(boot.terminatedBy) + ') instead of staying up as the terminal surface',
    );
    bootedTerminalProfile(boot, problems);
    const lines = verbLines(boot);
    require_(problems, lines.length === 0, 'bare `uniterra` carries the desktop verb\'s own lines, so the shell handed it an inner word: ' + JSON.stringify(lines));
  },

  /**
   * The shell handed the `uniterra` profile over with `desktop` as the first
   * inner word: the booted profile is the terminal one, and the word reached the
   * verb, which ended the start with its refusal.
   */
  'shell-desktop-verb'(boot, result, problems) {
    require_(problems, result.launch === 'shell', 'the row is a `shell` row but its sample was launched through ' + JSON.stringify(result.launch));
    bootedTerminalProfile(boot, problems);
    desktopVerbRefusal(boot, problems);
  },

  /** The word and its rest arrived together at the same verb, through the shell. */
  'shell-desktop-verb-with-rest'(boot, result, problems) {
    checkRuns['shell-desktop-verb'](boot, result, problems);
    const wanted = verbPrefix + ' the desktop verb takes no arguments; ignoring ' + JSON.stringify([restWord]);
    const lines = [...boot.stdout, ...boot.stderr];
    require_(problems, lines.includes(wanted), 'the verb never said it ignored the rest: expected ' + JSON.stringify(wanted) + ', got ' + JSON.stringify(lines));
  },

  /**
   * The shell handed a word it does not own to the launcher unmodified: the
   * launcher's own option answered it (its version, exit 0), no profile mounted,
   * and neither the desktop verb nor a profile boot ran.
   */
  'shell-launcher-word'(boot, result, problems) {
    require_(problems, result.launch === 'shell', 'the row is a `shell` row but its sample was launched through ' + JSON.stringify(result.launch));
    require_(
      problems,
      boot.outcome === 'exited',
      'the launcher did not answer its own option: outcome ' + JSON.stringify(boot.outcome) +
        (boot.failure === null ? '' : ' (' + boot.failure.message + ')'),
    );
    require_(problems, boot.exitCode === 0, 'the launcher answered its own option with exit code ' + JSON.stringify(boot.exitCode));
    require_(problems, boot.terminatedBy === 'itself', 'the boot was ended by ' + String(boot.terminatedBy) + ' instead of the launcher ending it');
    require_(problems, boot.ready === false, 'the boot reached ready, so the word started a profile instead of reaching the launcher');
    require_(
      problems,
      boot.manager === undefined || boot.manager.kind === 'absent',
      'the boot mounted a profile (the uniterra profile\'s record is present), so the shell interpreted the word instead of passing it to the launcher',
    );
    const lines = [...boot.stdout, ...boot.stderr].map(line => line.trim()).filter(line => versionPattern.test(line));
    require_(problems, lines.length > 0, 'the launcher never printed its version, so its own option did not answer the word: ' + JSON.stringify([...boot.stdout, ...boot.stderr].slice(-6)));
    require_(problems, verbLines(boot).length === 0, 'the word reached the desktop verb: ' + JSON.stringify(verbLines(boot)));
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
  const kind = decision.expect.kind;
  return {
    launch: invocation.launch,
    profile: terminalProfile,
    args: invocation.args,
    outcome: kind === 'terminal' ? 'started' : kind === 'verb' ? 'failed' : 'exited',
    ...(kind === 'terminal' ? { selectedMember: tuiMember } : {}),
    verbLines:
      kind === 'terminal'
        ? 'none'
        : kind === 'verb'
          ? 'the uniterra refusal (the word reached the verb), no window opened'
          : 'none: the launcher answered its own option and no profile mounted',
    ...(kind === 'verb' ? { ignoresRest: decision.expect.ignoresRest } : {}),
    ...(kind === 'launcher' ? { profileMounted: false, launcherAnswered: 'its own --version, exit 0' } : {}),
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
    launch: invocation.launch,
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
 * verb, with or without the rest it ignores (`desktop-verb-with-rest` and
 * `shell-desktop-verb-with-rest` run their base check first), on either layer.
 */
const verbFamily = Object.freeze(['desktop-verb', 'desktop-verb-with-rest', 'shell-desktop-verb', 'shell-desktop-verb-with-rest']);

/**
 * The expectation a decision's terms actually judge.
 *
 * Each decision carries its expectation twice — `expect.kind`, which the
 * generated row writes down, and the checks its terms run. The two must agree:
 * `terminal` is the `started` readout, `verb` is the `desktop-verb` family, and
 * `launcher` is the `shell-launcher-word` readout. `generateArrays` refuses a
 * decision whose declaration and judge disagree, so a generated row cannot state
 * the opposite of what was judged (R-F10).
 *
 * @param decision - the model row.
 * @returns `terminal`, `verb` or `launcher`, the one expectation the row's checks judge.
 */
function judgedExpectation(decision) {
  const checks = new Set(termsOf(decision).flatMap(term => term.checks));
  const terminal = checks.has('started') || checks.has('shell-terminal-entry');
  const verb = verbFamily.some(id => checks.has(id));
  const launcher = checks.has('shell-launcher-word');
  const judged = [terminal, verb, launcher].filter(Boolean).length;
  if (judged !== 1) {
    throw new Error(
      'decision ' + decision.id + ' judges ' + JSON.stringify([...checks]) + ', which is ' +
        (judged === 0
          ? 'neither a terminal start, a desktop-verb arrival nor a launcher answer'
          : 'more than one of a terminal start, a desktop-verb arrival and a launcher answer') +
        '; a decision judges exactly one expectation',
    );
  }
  return terminal ? 'terminal' : verb ? 'verb' : 'launcher';
}

/**
 * Whether one invocation class is an NTEST row under the negation constraint
 * `F5.md` §6.2 states: a row must be a negative row — its decision expects a
 * refusal, or its machine carries a deviation.
 *
 * The second disjunct never holds in this model: every sample carries the
 * declared set (`sampleOf` above), and set deviations are F1/F4's. So the
 * predicate is decided by the decision's declared expectation — not by a row id
 * (R-F14). A `launcher` row is not negative: the shell handed the word over and
 * the launcher answered it as its own option, which is the pass the third clause
 * of REQ-F-F5-2 asks for, not a refusal.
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
 * Refuse a class list that does not cover the model's declared strength.
 *
 * `k` is 2 because the model samples the product of its two factors (`launch`,
 * `word`). That claim is checkable from the class list alone: every class is one
 * declared pair, no pair is repeated, and every pair of the product appears. A
 * class list that is not the full product is a `k` that no longer follows the
 * table, so the run stops before taking a sample (R-F10).
 * @throws {Error} when the class list is not the full product.
 */
function requireStrength() {
  const names = Object.keys(factors);
  const product = Object.values(factors).reduce(
    (rows, axis) => rows.flatMap(row => axis.map(value => [...row, value])),
    [[]],
  );
  const expected = product.map(values => values.join('/'));
  const pairs = invocationClasses.map(invocation => names.map(name => invocation[name]).join('/'));
  const missing = expected.filter(pair => !pairs.includes(pair));
  const duplicates = pairs.filter((pair, index) => pairs.indexOf(pair) !== index);
  const undeclared = pairs.filter(pair => !expected.includes(pair));
  if (missing.length > 0 || duplicates.length > 0 || undeclared.length > 0) {
    throw new Error(
      'the model declares k = ' + String(k) + ' over ' + JSON.stringify(factors) +
        ', but its class list is not that product: missing ' + JSON.stringify(missing) +
        ', duplicated ' + JSON.stringify(duplicates) + ', undeclared ' + JSON.stringify(undeclared) +
        '; strength ' + String(k) + ' is a claim about this array and must not label it',
    );
  }
}

/**
 * Generate both arrays from the model.
 *
 * Together the two arrays sample every invocation class once: PTEST carries one
 * row per term, NTEST the classes the negation constraint does not keep out. The
 * union is the full `launch` × `word` product, so the run covers strength 2 (see
 * `requireStrength`). The constraint is §6.2's predicate — a row must be a
 * negative row, one whose decision expects a refusal (or whose machine deviates,
 * which none here does) — so the positive classes (`bare`, `bare-with-rest`,
 * `shell-bare` and `shell-other`) stay in PTEST and are recorded in
 * `excludedByConstraint`.
 * @returns {{ ptest: object[], ntest: object[], ntestExcluded: object[] }} the
 *   arrays and the classes the constraint kept out.
 */
export function generateArrays() {
  requireStrength();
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
          decision.id + ' for ' + JSON.stringify(invocation.args) + ' expects ' +
          (decision.expect.kind === 'launcher' ? 'the launcher\'s own answer (a fully positive pass-through)' : 'the terminal surface (a fully positive start)') +
          ' on a machine that carries the declared set, so the PTEST rows already hold it; an NTEST row would repeat a passing sample instead of adding a refusal',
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
    launch: result.launch,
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
          // Which profile's startup check wrote its record: the observed proof of
          // the profile a `shell` sample booted (`result.profile` is the description's).
          managerRecord: boot.manager === undefined ? null : boot.manager.kind,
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
    generated:
      'one row per term at the invocation class that decides it; the model samples the full product of its two factors (' +
      JSON.stringify(factors) + '), so the union of this array and NTEST covers strength ' + String(k) +
      '; the other terms are listed under `negated` (or `held` when the same boot decides them)',
    size: generated.ptest.length,
    budget,
    rows: generated.ptest,
  });
  const ntestPath = writeArray('F5.ntest.json', {
    flow: 'F5',
    model: 'testing/flows/F5.md',
    harness: 'testing/flows/F5.harness.mjs',
    k,
    generated:
      'the negative classes of the model\'s ' + String(invocationClasses.length) + ' invocation classes under the negation constraint; ' +
      'with PTEST it completes the strength-' + String(k) + ' coverage of ' + JSON.stringify(factors) + ' (the fully positive classes are left to PTEST)',
    size: generated.ntest.length,
    excludedByConstraint: generated.ntestExcluded,
    budget,
    rows: generated.ntest,
  });

  const summary = {
    flow: 'F5',
    k,
    factors,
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
