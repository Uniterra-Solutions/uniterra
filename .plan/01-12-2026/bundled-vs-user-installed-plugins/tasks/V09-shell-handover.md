# V09 — C 檢查：殼層只轉交 profile

| Field | Value |
| --- | --- |
| Task | `V09` |
| Class | `verification` |
| Requirement | `REQ-A-C-2` |
| Depends on | `G2` |
| Rule | `REQ-A-C-2` |
| Owned files | `scripts/check-shell-handover.mjs` |
| REQs | `REQ-A-C-2` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §5、§6.2 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

## Verification

- **Rule（原文）**：啟動殼層只做「同步 bundled 列」與「轉交一個 profile」兩件事，不自行啟動應用程式。
- **Covers**：`T01`（殼層）。
- **Shape**：`C architecture check`。
- **違規樣貌**：殼層出現啟動應用程式本身的行，或第三件事。要逐一探測的形狀：一行直接啟動應用程式；透過 `command` 或 `trap` 啟動；第二次同步；第三個命令；把轉交目標換成非 profile 的 `--profile` 值，`--profile X` 與 `--profile=X` 兩種拼法都要；把同步移到轉交之後（永遠到不了）。
- **Files owned**：
  - `scripts/check-shell-handover.mjs` — 約束腳本：讀 `bin/uniterra`，判定它是否只做轉交。
- **Steps**：
  1. 把規則寫成 pass/fail：腳本中所有可執行的行，只能是（a）一次 bundled 同步的呼叫、（b）對 harness 啟動器的替換式呼叫；出現啟動應用程式本身的行，或第三件事 → fail，印出行號。
  2. 註解與 shebang 不算違規；判定要能區分「註解裡提到 node」與「真的呼叫 node」。
  3. 跑一次全綠。
  4. **刻意紅**：對〈違規樣貌〉列出的每一種形狀各造一次（一次只造一種），重跑必須 fail 並指出行號；每一次還原後再跑一次確認全綠。只紅一種形狀不算通過。
- **Threshold**：違規行數必須為 0；同步呼叫只允許一次，替換式呼叫的目標只能是 profile 名稱。

## Report format

1. 全綠輸出、〈違規樣貌〉每一種形狀的刻意紅輸出（含行號）、每次還原後全綠輸出。
2. Files：對照 `Owned files`。
3. 與本檔不符之處與原因。
4. 未交付部分與它需要的決定。
