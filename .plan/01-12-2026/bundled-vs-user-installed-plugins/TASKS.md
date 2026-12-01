# TASKS — uniterra-v1-plugin-layers

| Field | Value |
| --- | --- |
| PRD | [`PRD.md`](PRD.md) |
| Date | 2026-12-01 |
| Status | executed — all tasks accepted and merged on `main` |
| Workflow | four classes → model gate / guard gate → dispatch |
| Task files | `tasks/<id>-<slug>.md`, one file per task |
| Scope audit | 3 auditors + 1 re-audit; findings 15, adopted 15, rejected 0 |
| Executed | 2026-12-01 — every task accepted and merged; full check suite green on `main` |

`TASKS.md` is the **index layer**: the DAG with classes, the task register, requirement traces, the gates and the dispatch order. Each task's body lives in its own file under `tasks/`, which is the only thing a subagent needs to read. One writer per file.

**Greenfield.** The product workspace holds no packages today: `packages/` is empty, there is no `bin/`, no `profiles/`, no `testing/`. Every functional requirement's current state is therefore `absent`, and the seam is the file this plan declares. There are **no migration and no removal tasks**; the only existing structure is the vendored upstream tree, which this plan must not change (`REQ-A-C-1`).

## 1. Class register

| Class | Count | Flow / path covered |
| --- | --- | --- |
| construction | 7 | F1, F2, F3, F5, F6, F7 + the two skill bundles + the first-run installer（`T06` 由 A5 撤除） |
| verification | 11 | `V01`–`V07` modelling one flow each; `V08`–`V10` one C check each; `T07` the shared bench (reclassified by audit finding A2-1) |
| migration | 0 | nothing is being moved (greenfield) |
| removal | 0 | nothing is being deleted (greenfield) |

## 2. DAG

```mermaid
flowchart TD
  subgraph C["Construction"]
    T02["T02 construction · bundled manifest → profile"]
    T01["T01 construction · bin/uniterra → profile"]
    T03["T03 construction · startup check"]
    T05["T05 construction · desktop build & launch"]
    T04["T04 construction · plugin manager"]
  end
  subgraph V["Verification"]
    T07["T07 verification · shared bench"]
    T08["T08 construction · two skill bundles"]
    T09["T09 construction · install into the home"]
    V01["V01 verification A · F1"]
    V02["V02 verification A · F2"]
    V03["V03 verification A · F3"]
    V04["V04 verification A · F4"]
    V05["V05 verification A · F5"]
    V06["V06 verification A · F6"]
    V07["V07 verification A · F7"]
    V08["V08 verification C · REQ-A-C-1"]
    V09["V09 verification C · REQ-A-C-2"]
    V10["V10 verification C · REQ-A-C-3"]
  end
  T02 --> T01
  T02 --> T03
  T02 --> T05
  T01 --> T05
  T03 --> T04
  T02 --> T04
  T01 --> T07
  T02 --> T07
  T02 --> T08
  T02 --> T09
  T09 --> T01
  T01 --> G1{"model gate"}
  T02 --> G1
  T03 --> G1
  T04 --> G1
  T05 --> G1
  T08 --> G1
  T09 --> G1
  T07 --> G1
  G1 --> V01
  G1 --> V02
  G1 --> V03
  G1 --> V04
  G1 --> V05
  G1 --> V06
  G1 --> V07
  T01 --> G2{"guard gate"}
  T02 --> G2
  T03 --> G2
  T04 --> G2
  T05 --> G2
  T08 --> G2
  T09 --> G2
  T07 --> G2
  G2 --> V08
  G2 --> V09
  G2 --> V10
  V01 --> V10
  V02 --> V10
  V03 --> V10
  V04 --> V10
  V05 --> V10
  V06 --> V10
  V07 --> V10
```

An edge `A --> B` means **B depends on A**. Gate nodes have no owner and no files.

**Waves** (`depth(n) = 1 + max(depth(parents))`):

| Wave | Tasks |
| --- | --- |
| 1 | `T02` |
| 2 | `T03`, `T08`, `T09` |
| 3 | `T01`, `T04` |
| 4 | `T05`, `T07` |
| 5 | `G1`, `G2` |
| 6 | `V01`, `V02`, `V03`, `V04`, `V05`, `V06`, `V07`, `V08`, `V09` |
| 7 | `V10` |

**Critical path**: `T02 → T03 → T04 → G1 → V03 → V10`, length 6.

（`T08` 與 `T01` 已於 2026-12-01 落地；`T06` 由 A5 撤除。）

## 3. Task register

| Task | Class | Title | Depends on | Files owned | REQs | Seam / flow | File |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `T01` | construction | 殼層把兩個動詞交給 profile | `T02`, `T09` | `bin/uniterra`, `package.json`, `pnpm-lock.yaml` | `REQ-F-F5-1`, `REQ-F-F5-2` | `bin/uniterra` | [`tasks/T01-shell.md`](tasks/T01-shell.md) |
| `T02` | construction | 打包清單是唯一權威，並生成兩個 profile | — | `manifests/bundled.json`, `scripts/build-bundled.mjs`, `scripts/build-vendored-dsh.mjs`, `profiles/uniterra/package.json`, `profiles/desktop/package.json`（並刪除上一版的兩份 `cordis.patch.yml`） | `REQ-F-F1-1`, `REQ-F-F2-2`, `REQ-F-F3-1`, `REQ-F-F3-2`, `REQ-A-J-1` | `scripts/build-bundled.mjs` | [`tasks/T02-manifest.md`](tasks/T02-manifest.md) |
| `T03` | construction | 啟動校驗：齊備、相容、停用與恢復 | `T02` | `packages/uniterra-startup-check/**` | `REQ-F-F3-3`, `REQ-F-F3-5`, `REQ-F-F4-1`, `REQ-F-F4-2`, `REQ-A-J-2` | `packages/uniterra-startup-check/src/index.js` | [`tasks/T03-startup-check.md`](tasks/T03-startup-check.md) |
| `T04` | construction | 插件管理器：分區、無入口、彈窗與去留 | `T02`, `T03` | `packages/uniterra-plugin-manager/**` | `REQ-F-F1-2`, `REQ-F-F3-4`, `REQ-F-F7-1`, `REQ-F-F7-2`, `REQ-F-F7-3` | `packages/uniterra-plugin-manager/src/index.js` | [`tasks/T04-manager.md`](tasks/T04-manager.md) |
| `T05` | construction | `desktop` 動詞：建置與啟動 | `T01`, `T02` | `packages/uniterra-cli/**` | `REQ-F-F6-1`, `REQ-F-F6-2` | `packages/uniterra-cli/src/index.js` | [`tasks/T05-desktop-verb.md`](tasks/T05-desktop-verb.md) |
| `T07` | verification | 共用測試台（稽核後改類） | `T01`, `T02` | `testing/bench/**` | `REQ-A-C-3` | `testing/bench/index.mjs` | [`tasks/T07-bench.md`](tasks/T07-bench.md) |
| `T08` | construction | 兩個純技能 bundle | `T02` | `packages/uniterra-skill-pdd-software-development/**`, `packages/uniterra-skill-tidy-up-your-thoughts/**` | `REQ-F-F1-1` | `packages/uniterra-skill-pdd-software-development/package.json` | [`tasks/T08-skill-bundles.md`](tasks/T08-skill-bundles.md) |
| `T09` | construction | 首次佈署：把 profile 裝進 home | `T02` | `scripts/install-uniterra.mjs` | `REQ-F-F1-1`, `REQ-F-F3-2` | `scripts/install-uniterra.mjs` | [`tasks/T09-installer.md`](tasks/T09-installer.md) |
| `V01` | verification | F1 模型 | `G1` | `testing/flows/F1.md`, `testing/flows/F1.harness.mjs` | `REQ-F-F1-1`, `REQ-F-F1-2` | F1 | [`tasks/V01-f1-model.md`](tasks/V01-f1-model.md) |
| `V02` | verification | F2 模型 | `G1` | `testing/flows/F2.md`, `testing/flows/F2.harness.mjs` | `REQ-F-F2-1`, `REQ-F-F2-2` | F2 | [`tasks/V02-f2-model.md`](tasks/V02-f2-model.md) |
| `V03` | verification | F3 模型 | `G1` | `testing/flows/F3.md`, `testing/flows/F3.harness.mjs` | `REQ-F-F3-1`, `REQ-F-F3-2`, `REQ-F-F3-3`, `REQ-F-F3-4`, `REQ-F-F3-5` | F3 | [`tasks/V03-f3-model.md`](tasks/V03-f3-model.md) |
| `V04` | verification | F4 模型 | `G1` | `testing/flows/F4.md`, `testing/flows/F4.harness.mjs` | `REQ-F-F4-1`, `REQ-F-F4-2` | F4 | [`tasks/V04-f4-model.md`](tasks/V04-f4-model.md) |
| `V05` | verification | F5 模型 | `G1` | `testing/flows/F5.md`, `testing/flows/F5.harness.mjs` | `REQ-F-F5-1`, `REQ-F-F5-2` | F5 | [`tasks/V05-f5-model.md`](tasks/V05-f5-model.md) |
| `V06` | verification | F6 模型 | `G1` | `testing/flows/F6.md`, `testing/flows/F6.harness.mjs` | `REQ-F-F6-1`, `REQ-F-F6-2` | F6 | [`tasks/V06-f6-model.md`](tasks/V06-f6-model.md) |
| `V07` | verification | F7 模型 | `G1` | `testing/flows/F7.md`, `testing/flows/F7.harness.mjs` | `REQ-F-F7-1`, `REQ-F-F7-2`, `REQ-F-F7-3` | F7 | [`tasks/V07-f7-model.md`](tasks/V07-f7-model.md) |
| `V08` | verification | C 檢查：上游樹只有帳本記的差異 | `G2` | `scripts/check-vendor-audit.mjs` | `REQ-A-C-1` | `vendor/dsh-harness/` | [`tasks/V08-vendor-audit.md`](tasks/V08-vendor-audit.md) |
| `V09` | verification | C 檢查：殼層只轉交 profile | `G2` | `scripts/check-shell-handover.mjs` | `REQ-A-C-2` | `bin/uniterra` | [`tasks/V09-shell-handover.md`](tasks/V09-shell-handover.md) |
| `V10` | verification | C 檢查：模型不自建 fixture | `G2`, `V01`, `V02`, `V03`, `V04`, `V05`, `V06`, `V07` | `scripts/check-bench-monopoly.mjs` | `REQ-A-C-3` | `testing/` | [`tasks/V10-bench-monopoly.md`](tasks/V10-bench-monopoly.md) |

## 4. Task files

One file per task. `T` construction, `V` verification. Each file is self-sufficient: class, purpose, dependencies, one seam or one flow, the owned set, ordered steps, report format.

## 5. Requirement trace

| REQ | Kind | Construction task | Seam | Verification task | Migration / removal |
| --- | --- | --- | --- | --- | --- |
| `REQ-F-F1-1` | functional | `T02`, `T08`, `T09` | `scripts/build-bundled.mjs` | `V01` | `—` |
| `REQ-F-F1-2` | functional | `T04` | `packages/uniterra-plugin-manager/src/index.js` | `V01` | `—` |
| `REQ-F-F2-1` | functional | `— (A5: 市場不提供排除入口；此條改由市場的「已安裝、無動作」行為承接，沒有我方程式碼) | `dshmarket` 的 Discover 呈現 | `V02` | `—` |
| `REQ-F-F2-2` | functional | `T02` | `scripts/build-bundled.mjs` | `V02` | `—` |
| `REQ-F-F3-1` | functional | `T02` | `scripts/build-bundled.mjs` | `V03` | `—` |
| `REQ-F-F3-2` | functional | `T02` | `scripts/build-bundled.mjs` | `V03` | `—` |
| `REQ-F-F3-3` | functional | `T03` | `packages/uniterra-startup-check/src/index.js` | `V03` | `—` |
| `REQ-F-F3-4` | functional | `T04` | `packages/uniterra-plugin-manager/src/index.js` | `V03` | `—` |
| `REQ-F-F3-5` | functional | `T03` | `packages/uniterra-startup-check/src/index.js` | `V03` | `—` |
| `REQ-F-F4-1` | functional | `T03` | `packages/uniterra-startup-check/src/index.js` | `V04` | `—` |
| `REQ-F-F4-2` | functional | `T03` | `packages/uniterra-startup-check/src/index.js` | `V04` | `—` |
| `REQ-F-F5-1` | functional | `T01` | `bin/uniterra` | `V05` | `—` |
| `REQ-F-F5-2` | functional | `T01` | `bin/uniterra` | `V05` | `—` |
| `REQ-F-F6-1` | functional | `T05` | `packages/uniterra-cli/src/index.js` | `V06` | `—` |
| `REQ-F-F6-2` | functional | `T05` | `packages/uniterra-cli/src/index.js` | `V06` | `—` |
| `REQ-F-F7-1` | functional | `T04` | `packages/uniterra-plugin-manager/src/index.js` | `V07` | `—` |
| `REQ-F-F7-2` | functional | `T04` | `packages/uniterra-plugin-manager/src/index.js` | `V07` | `—` |
| `REQ-F-F7-3` | functional | `T04` | `packages/uniterra-plugin-manager/src/index.js` | `V07` | `—` |
| `REQ-A-C-1` | architectural | `— (rule holds today; nothing is built to satisfy it)` | `vendor/dsh-harness/` | `V08` | `—` |
| `REQ-A-C-2` | architectural | `T01` (the shell is the structure the rule quantifies) | `bin/uniterra` | `V09` | `—` |
| `REQ-A-C-3` | architectural | `— (verification infrastructure, not new production behaviour)` | `testing/bench/index.mjs` | `T07` builds the harness, `V10` decides the rule | `—` |
| `REQ-A-J-1` | architectural | `T02` — accepted by the walk in `T02`'s report | `manifests/bundled.json` | `— (a J has no C task)` | `—` |
| `REQ-A-J-2` | architectural | `T03` — accepted by the walk in `T03`'s report | `packages/uniterra-startup-check/src/index.js` | `— (a J has no C task)` | `—` |

## 6. Gates and dispatch

**model gate (`G1`) — PASSED 2026-12-01**: every construction task was accepted by the main agent before `V01`–`V07` were dispatched. Construction accepted: `T01`, `T02`, `T03`, `T04`, `T05`, `T08`, `T09` (and `T07`'s bench, which the models sample).

**guard gate (`G2`)**: this plan has no migration and no removal, so there is no behavioural baseline to freeze. `G2` releases the three C checks against the finished tree instead. Each C check must record a **deliberate red for every shape its own 違規樣貌 names** — one red per check is not enough: the check is run against an injected violation of each shape and must fail before it is accepted as green.

**Dispatch order**: wave 1 → wave 2 → wave 3 → `G1`/`G2` → wave 5 → wave 6.

**guard gate (`G2`) — PASSED 2026-12-01**: no migration and no removal exist, so the gate released the three C checks against the finished tree. Each recorded its deliberate red: `V08` five ways, `V09` eight injected branches, `V10` an injected `mkdir`. All three are green on `main`.

**A 類模型的反向控制（本輪補上）**：`pdd-decompose` 的方法要求每個流程模型記下「讓套件變紅的那個改動」，但本計劃從未把它寫進 `V01`–`V07` 的契約，`testing/flows/F*.md` 也沒有任何一份記下反向控制。因此這一輪的覆核自己為七個模型各造了一個控制：改一個字面值、重跑、確認變紅。七個都咬住，但那是覆核的產物，不是計劃的證據。自此 `V01`–`V07` 的報告第 5 項必須寫出它改了哪一個字面值，以及隨後那次紅的輸出。

**C 檢查的形狀覆蓋**：`V08`–`V10` 的第 4 步要求逐一探測每一種〈違規樣貌〉列出的形狀，每一種都要各自 fail 一次；已記錄的 `V08` 五種、`V09` 八條分支、`V10` 一個 `mkdir` 是事後補做的，不構成當時的契約。

**`REQ-A-J` acceptance** travels in the report of the construction task it names (`T02`, `T03`): the walk quotes the files read and the arrangement that would make the rule false.

### `REQ-A-J` walks (judged, not checked)

`RC1` walked both rules on the delivered tree; no report file was kept (`P6`), and no C check decides either. They are recorded here as **judged, not checked**.

- **`REQ-A-J-1` — holds.** `manifests/bundled.json` is the only membership and version input: `scripts/build-bundled.mjs` generates both profiles from it; `packages/uniterra-startup-check/src/startup-check.js` judges presence and version from it; `scripts/install-uniterra.mjs` reads it for the profile names and members; `testing/bench/lib/bundled-manifest.mjs` derives the sampled bundled set from it; and the manager reads the generated profile manifest's `uniterra.bundled` and `dependencies`, which are written from that manifest and not from a second name list. Adding a member edits the manifest and the generator consumes it; no other list is edited.
- **`REQ-A-J-2` — holds.** Both `profiles/uniterra/package.json` and `profiles/desktop/package.json` load `uniterra-startup-check` second, immediately after `@deepseek-ai/dsh-base`. Its imports are `node:*` built-ins and its own modules (`startup-check`, `compatibility`, `semver`, `manifest`, `packages`, `profile-manifest`); it imports no plugin it judges. An absent member is refused by name — the `member-missing` failure names the member id and package — not by a module-load error.
- **Carve-out**: `@deepseek-ai/dsh-base` loads before the check. `REQ-A-J-2`'s "before every other plugin" holds for the members the check judges; the base layer must load first for the profile to boot at all.

## 7. Coupling exceptions

| Task | Why it is not one unit | Compensation |
| --- | --- | --- |
| `T02` | manifest, generator and both generated profiles are one artifact produced together; splitting them leaves a manifest nobody writes the profile from | `V01`/`V02`/`V03` each read the generated profile through the bench, so the whole is covered in one pass |
| `T01` | owns the root lockfile while four later tasks add workspace members; pnpm rewrites the lockfile on any root install | `T01` is re-dispatched once after wave 3 with the same command (idempotent); the other tasks are forbidden to run a root install |

## 8. Scope audit (before handoff)

| Auditor | Tasks audited | Neighbours read | Findings | Adopted | Rejected |
| --- | --- | --- | --- | --- | --- |
| `A1` | `T02`, `T06`, `V01`, `V02` | `T01` | 5 | 5 | 0 |
| `A2` | `T01`, `T05`, `V05`, `V06`, `V09` | `T02` | 2 | 2 | 0 |
| `A3` | `T03`, `T04`, `T07`, `V03`, `V04`, `V07`, `V08`, `V10` | `T02` | 6 | 6 | 0 |
| `R2` | `T01`, `T02`, `T07`, `V02`, `V04`, `V08`, `V10`（重審：只讀被改動的七個） | — | 2 | 2 | 0 |

Seam boundaries read: bundled manifest ↔ market exclusion/tests (`A1`); shell ↔ desktop verb, with the `REQ-A-C-2` check on the same seam (`A2`); plugin state ↔ manager, and the shared bench that both take samples through (`A3`). Sampled construction tasks, named: `T02`, `T01`, `T03` (all audited on their seams). Union of slices equals the register; `V08` is read with `A3` because the vendored tree is what `T02` builds from.

No numeric quota was used as a splitting criterion; `T02` is the one unit exceeding "two seams to describe", with its coupling written in §7.

## 9. Review checklist

- [x] every PRD requirement is covered, and every task traces to `REQ-F` or `REQ-A`;
- [x] every `REQ-A-C` has a C-class verification task and records a deliberate red for each shape its 違規樣貌 names; every `REQ-A-J` names the walk that accepts it;
- [x] every task's class matches its file contents (construction has no checks, verification has no production files);
- [x] every file has exactly one writer; shared files are serialised by a declared dependency;
- [x] no migration or removal exists, and the plan says why (greenfield);
- [x] every flow has exactly one model file and one harness entry;
- [x] the DAG has no cycles, both gates are drawn, and every verification node hangs under its gate;
- [x] the register's dependency column equals the DAG's edges; the waves are derived from depth and cover every task;
- [x] no task file carries tests, models, baselines or constraint scripts;
- [x] no numeric quota was used as a splitting criterion;
- [x] every seam boundary was read from both sides, the sampled construction tasks are named, and every finding has a disposition;
- [x] reading one task file alone is enough to start work.

## 10. Review record (2026-12-01)

[`REVIEW.md`](REVIEW.md) judged the delivered tree functional **`fail`** and architectural **`pass with findings`**: two `REQ-F` counterexamples, three hand-passable C checks, while the architecture itself held. Twelve fix units were dispatched against it — `B` (the bench and the desktop build), `C1`–`C3` (the three C checks), `D` (the docs), `M1`, `M3`, `M4`, `M5`, `M7`, `M8` (the flow models) and `P` (this plan text). This section records the outcome, not a second table of findings.
