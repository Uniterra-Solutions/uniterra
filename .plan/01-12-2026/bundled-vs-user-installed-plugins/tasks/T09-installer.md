# T09 — 首次佈署：把 profile 裝進 home

| Field | Value |
| --- | --- |
| Task | `T09` |
| Class | `construction` |
| Requirement | `REQ-F-F1-1` |
| Depends on | `T02` |
| Seam | `scripts/install-uniterra.mjs` |
| Owned files | `scripts/install-uniterra.mjs` |
| REQs | `REQ-F-F1-1`, `REQ-F-F3-2` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §4 F1 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

**Self-sufficiency**: reading only this file and PRD §4 F1 is enough to start.

**Boundaries**: write only `scripts/install-uniterra.mjs`. Do not touch `bin/`, `manifests/`, `profiles/`, `packages/`, or `scripts/build-bundled.mjs`.

## Construction

- **Purpose**：在一台**還沒有任何已安裝 profile** 的機器上跑一次，`$DSH_HOME/profiles/uniterra` 與 `uniterra-desktop` 就存在、可被 launcher 解析：兩份 profile manifest 就位、我方 bundle 已連進該 profile 的 `node_modules`、使用者原本自裝的 bundle 與其版本範圍原樣保留。
- **Seam**：`scripts/install-uniterra.mjs` — 本任務建立的佈署入口，同時提供「安裝」與「已在則同步」兩種情形（第二次跑不得改變任何東西）。
- **Flow it feeds**：F1（第一次裝起來）。
- **Files owned**：
  - `scripts/install-uniterra.mjs` — 佈署器：必要時建 profile 目錄、寫入/更新 manifest、把我方 bundle 連進 profile 的 `node_modules`、呼叫既有生成器的同步、最後回報它做了什麼。
- **Steps**：
  1. 讀 `manifests/bundled.json`（與 `T02` 同一份權威，不另抄名單）與 repo 內的 `profiles/<name>/package.json`。
  2. 目標：`$DSH_HOME/profiles/<name>`。不存在則建立並寫入 manifest；存在則交給 `node scripts/build-bundled.mjs --sync --home …` 更新（不要自己再寫一份同步邏輯）。
  3. 我方 bundle（`origin: own` 的成員）從 repo 的 `packages/<bundle>` 連進 profile 的 `node_modules`；連的方式要能被 launcher 的解析找到，且重跑不改變結果（已連則不動）。連結目標用絕對路徑——home 可能位於符號連結根之下，相對路徑的 `..` 計算會少一層。
  4. 使用者自裝的 bundle 與其版本範圍不得被改寫；profile 自己的 `cordis.patch.yml` 若存在，位元組不得改變。
  5. 失敗要大聲，但**缺席不是失敗**：`$DSH_HOME` 不是目錄／不可寫、manifest 讀不到、同名路徑是檔案、同步失敗、連結解析不到 → 非零退出並指名，且回滾自己建立的東西；某個 own bundle 的套件還沒被兄弟任務建出來 → 指名並跳過，退出碼 0，不得偽造。
  6. 明確不做：不安裝第三方套件（那不是本任務的責任範圍）、不啟動任何東西、不判斷相容性。
- **Refusal**：佈署失敗時非零退出；不得留下「看起來裝好了但解析不到」的狀態。
- **Untouched**：`bin/uniterra` 由 `T01` 修改（它會改成呼叫本任務的入口）；`scripts/build-bundled.mjs` 屬 `T02`。

## Report format

1. Result：空機器跑一次的實際輸出與佈署後的目錄結構；重跑的輸出（必須什麼都不改）；一次用 launcher 的 `--dump-config`（或等價）證明兩個 profile 解析得到。
2. Files：對照 `Owned files`。
3. 與本檔不符之處與原因。
4. 未交付部分與它需要的決定。
