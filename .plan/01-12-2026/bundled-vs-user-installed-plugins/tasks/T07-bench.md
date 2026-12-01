# T07 — 共用測試台

| Field | Value |
| --- | --- |
| Task | `T07` |
| Class | `verification` |
| Requirement | `REQ-A-C-3` |
| Depends on | `T01`, `T02` |
| Flow | 共用取樣入口，服務 `V01`–`V07` |
| Owned files | `testing/bench/**` |
| REQs | `REQ-A-C-3` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §5 共用測試台、§6.2 `REQ-A-C-3` |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract（稽核後改類：原先記為 construction，A2-1 裁定為 verification 基礎設施） |

**Class boundaries**: verification owns harnesses and models; it does not change production code and does not write checks (the C check is `V10`).

## Verification

- **Flow**：七個流程共同需要的取樣動作——把一份指定的插件集合擺到一台乾淨的機器上、啟一次應用、必要時推進到第二個集合或執行一個使用者動作、讀回啟動結果與管理器可見的清單、收工還原。
- **Covers**：`V01`、`V02`、`V03`、`V04`、`V05`、`V06`、`V07`。
- **Shape**：共用 harness 入口（`REQ-A-C-3` 的基礎設施；判定該規則的是 `V10`）。
- **Files owned**：
  - `testing/bench/**` — 測試台本體：scratch 目錄、插件集合的佈置、應用啟停、觀測 API。
- **Steps**：
  1. 定義取樣契約，輸入為**單格描述**而不是固定變體：
     - 插件集合：成員、版本、哪些故意缺檔、哪些的宣告依賴故意與本體或某個 bundled 衝突；
     - 可選的集合推進：從集合 A 換到集合 B（同一個 scratch 機器上）；
     - 可選的使用者動作：無、或對某個插件執行一個處置（移除／保留）。
  2. 定義輸出：啟動結果（成功／失敗與訊息）、管理器可見的兩類清單與每個插件的停用標示、以及一次彈窗的有無與內容。
  3. 每次取樣一個獨立 scratch 目錄，結束丟棄；不寫 repo，不讀使用者真實的 home。
  4. 測試台**不寫入任何插件狀態**：停用是由真正啟動一次而產生的（`T03` 的行為），由管理器呈現（`T04` 的行為）之後才被讀回。因此測試台不需要、也不可以自己製造停用記錄。
  5. 應用啟停由測試台獨佔：啟動、等待可觀測狀態、終止、回收。
  6. 明確不做：不判定任何業務規則、不寫模型、不斷言——它只取樣。
- **Refusal**：取樣本身的失敗（起不來、逾時）必須能和「業務上的啟動失敗」分辨，兩者不可混淆；混淆時以 fail loud 結束，不猜。
- **Budget**：每次取樣的執行時間上限寫在測試台入口；超過即中止並回報，不重試。

## Report format

1. 取樣契約（輸入欄位、輸出欄位）、一次單格取樣的實際輸出、一次集合推進的實際輸出。
2. Files：對照 `Owned files`。
3. 與本檔不符之處與原因（沒有就寫 `none`）。
4. 未交付部分與它需要的決定；若某個流程需要的格無法經由本契約取樣，明確寫出是哪一格。
