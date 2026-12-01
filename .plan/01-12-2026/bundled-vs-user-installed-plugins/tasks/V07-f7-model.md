# V07 — F7 模型：使用者管理已安裝的插件

| Field | Value |
| --- | --- |
| Task | `V07` |
| Class | `verification` |
| Requirement | `REQ-F-F7-1` |
| Depends on | `G1` |
| Flow | F7 |
| Owned files | `testing/flows/F7.md`<br>`testing/flows/F7.harness.mjs` |
| REQs | `REQ-F-F7-1`, `REQ-F-F7-2`, `REQ-F-F7-3` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §4 F7、§8 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

## Verification

- **Flow**：開管理器 × {兩類都在, 只有我方那一類, 有被停用者} × {要求移除我方, 移除自裝, 對停用者選擇保留} → 呈現與結果；不變式「我方那一類永不呈現移除與關閉」「管理器自己也在我方那一類」。
- **Covers**：`T04`（管理器）、`T03`（停用狀態的來源）。
- **Shape**：`A modelling`（服務 `REQ-F-F7-1`、`REQ-F-F7-2`、`REQ-F-F7-3`）。
- **Files owned**：
  - `testing/flows/F7.md` — 決策表：插件類別 × 動作 → 呈現與結果；以及「管理器自己」那一列的期望。
  - `testing/flows/F7.harness.mjs` — harness 入口，經由 `testing/bench` 取樣。
  - `testing/generated/F7.ptest.json`、`testing/generated/F7.ntest.json` — 生成，不提交。
- **Steps**：
  1. 讀已落地的管理器頁面，把類別 × 動作寫成決策表。
  2. 宣告 `k = 2`（最長合取為「屬我方」∧「要求移除」）。
  3. 生成 PTEST 與 NTEST，執行。
  4. 明確走一格「管理器看自己」：在清單裡找它，確認它在我方那一類且沒有處置控制。
- **Budget**：`k=2`、類別分割、陣列大小、每流程執行上限寫在 harness 檔。

## Report format

1. `k`、陣列大小、走過的格、失敗列原文。
2. Files：對照 `Owned files`。
3. 與本檔不符之處與原因。
4. 發現的生產缺陷（附 seam）與未交付部分。
5. 反向控制：改掉模型裡的一個字面值（寫出是哪一個），重跑必須變紅；記下變紅的那一列原文與重跑輸出，還原後再跑一次確認全綠。
