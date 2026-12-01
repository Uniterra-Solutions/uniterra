# V10 — C 檢查：模型不自建 fixture

| Field | Value |
| --- | --- |
| Task | `V10` |
| Class | `verification` |
| Requirement | `REQ-A-C-3` |
| Depends on | `G2`, `V01`, `V02`, `V03`, `V04`, `V05`, `V06`, `V07` |
| Rule | `REQ-A-C-3` |
| Owned files | `scripts/check-bench-monopoly.mjs` |
| REQs | `REQ-A-C-3` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §5 共用測試台、§6.2 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

## Verification

- **Rule（原文）**：每個流程模型的取樣都經由同一個測試台，沒有任何流程自行搭建 fixture。
- **Covers**：`T07`（測試台）與 `V01`–`V07` 的 harness。
- **Shape**：`C architecture check`。
- **違規樣貌**：某個 harness 自建 fixture、自行啟停應用或捏造插件集合。要逐一探測的形狀：直接呼叫 fixture 建構；用 import alias 改名的同一呼叫；執行時以 `child_process` 取得啟動能力；harness 直接 import `testing/bench/lib/*` 的內部；換掉一個 harness 的身分（把 `F5` 換成 `F8`）讓七個身分不再齊全。
- **Files owned**：
  - `scripts/check-bench-monopoly.mjs` — 約束腳本：掃 `testing/flows/*.harness.*`，判定它們是否只經由測試台取樣。
- **Steps**：
  1. 把規則寫成 pass/fail：每個 harness 必須引用測試台的入口；出現自建 scratch 目錄、自行啟停應用、自行捏造插件集合的呼叫 → fail，印出檔名與行號。
  2. 判定要能區分「呼叫測試台」與「自己實作同一件事」：以測試台匯出的取樣函式名為準，不以檔案路徑猜測。
  3. 跑一次全綠（此時 `V01`–`V07` 的 harness 已落地）。
  4. **刻意紅**：對〈違規樣貌〉列出的每一種形狀各造一次（一次只造一種），重跑必須 fail 並指出檔名與行號（身分那一種指出缺失的 harness 身分）；每一次還原後再跑一次確認全綠。只紅一種形狀不算通過。
- **Threshold**：違規檔案數必須為 0；七個 harness 每一個都必須被腳本實際讀到（漏讀視同 fail）。

## Report format

1. 全綠輸出（含讀到的 harness 檔數）、〈違規樣貌〉每一種形狀的刻意紅輸出（含檔名與行號，或缺失的 harness 身分）、每次還原後全綠輸出。
2. Files：對照 `Owned files`。
3. 與本檔不符之處與原因。
4. 未交付部分與它需要的決定。
