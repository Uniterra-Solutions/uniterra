# V03 — F3 模型：使用者更新到新版本

| Field | Value |
| --- | --- |
| Task | `V03` |
| Class | `verification` |
| Requirement | `REQ-F-F3-1` |
| Depends on | `G1` |
| Flow | F3 |
| Owned files | `testing/flows/F3.md`<br>`testing/flows/F3.harness.mjs` |
| REQs | `REQ-F-F3-1`, `REQ-F-F3-2`, `REQ-F-F3-3`, `REQ-F-F3-4`, `REQ-F-F3-5` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §4 F3、§3 狀態與轉移 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

## Verification

- **Flow**：更新版本 × {bundled 集合變動：新增, 移除, 版本升} × {使用者插件：相容, 與本體衝突, 與某個 bundled 衝突} × {使用者處置：移除, 保留, 未決定} → bundled 集合、使用者插件集合、停用狀態與彈窗內容。
- **Covers**：`T02`（更新時的集合與刪除）、`T03`（停用與恢復）、`T04`（彈窗與去留）。
- **Shape**：`A modelling`（服務五條 `REQ-F-F3-*`）。
- **Files owned**：
  - `testing/flows/F3.md` — 決策表：更新的每一種變動 × 每一個插件狀態 → 期望結果；狀態轉移表（含「必須永不發生」的三條）。
  - `testing/flows/F3.harness.mjs` — harness 入口，經由 `testing/bench` 的兩個集合變體取樣。
  - `testing/generated/F3.ptest.json`、`testing/generated/F3.ntest.json` — 生成，不提交。
- **Steps**：
  1. 讀已落地的清單生成、停用記錄與管理器彈窗，把三者的互動寫成一張決策表。
  2. 宣告 `k = 3`（本流程最長合取為「bundled 已不在清單」∧「插件屬使用者自裝」∧「依賴相容」）。
  3. 生成 PTEST 與 NTEST；NTEST 必須覆蓋「依賴相容但使用者選擇保留」這一格。
  4. 執行，記下失敗列原文。
- **Budget**：`k=3`、類別分割、陣列大小、每流程執行上限寫在 harness 檔；不得降 `k`。

## Report format

1. `k`、陣列大小、走過的（操作 × 狀態）格、失敗列原文、未測項與理由。
2. Files：對照 `Owned files`。
3. 與本檔不符之處與原因。
4. 發現的生產缺陷（附 seam）與未交付部分。
5. 反向控制：改掉模型裡的一個字面值（寫出是哪一個），重跑必須變紅；記下變紅的那一列原文與重跑輸出，還原後再跑一次確認全綠。
