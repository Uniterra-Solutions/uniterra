# V01 — F1 模型：第一次把應用裝起來

| Field | Value |
| --- | --- |
| Task | `V01` |
| Class | `verification` |
| Requirement | `REQ-F-F1-1`, `REQ-F-F1-2` |
| Depends on | `G1` |
| Flow | F1 |
| Owned files | `testing/flows/F1.md`<br>`testing/flows/F1.harness.mjs` |
| REQs | `REQ-F-F1-1`, `REQ-F-F1-2` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §4 F1 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

**Class boundaries**: verification does not change production files, write a check, or pin a baseline.

## Verification

- **Flow**：`uniterra` × {乾淨機器, 已建置} × {校驗通過, 校驗不通過} × 不變式「bundled 集合等於清單」與「我方那一類沒有移除與關閉的入口」。
- **Covers**：`T02`（清單與生成）、`T04`（呈現與無入口）。
- **Shape**：`A modelling`（服務 `REQ-F-F1-1`、`REQ-F-F1-2`）。
- **Files owned**：
  - `testing/flows/F1.md` — 參考模型：把 §3 與 F1 的決策表逐條抄下（操作 × 狀態 × 期望結果，含拒絕類別）。
  - `testing/flows/F1.harness.mjs` — harness 入口：宣告 `k`、類別分割、兩個陣列的大小與每流程執行時間上限；經由 `testing/bench` 取樣。
  - `testing/generated/F1.ptest.json`、`testing/generated/F1.ntest.json` — 由 harness 從模型生成，**不提交**（提交的陣列是第二份會漂移的副本）。
- **Steps**：
  1. 讀已落地的 seam（清單生成與管理器頁面），把 F1 的每個操作與狀態寫成決策表。
  2. 宣告 `k = 2`（本流程的最長合取為「bundled 在場」∧「版本等於清單」）；宣告類別分割（每個數值／列舉輸入的等價類）。
  3. 生成 PTEST（每個詞一列，其餘詞取反）與 NTEST（`k=2` 的覆蓋陣列，套用否定約束）。
  4. 執行，把失敗的一列原樣記下。
- **Budget**：`k=2`、類別分割、兩個陣列大小與每流程執行上限寫在 harness 檔裡；不得降低 `k`。

## Report format

1. `k`、兩個陣列大小、走過的每個（操作 × 狀態）格、失敗列的原文，以及因故未測的決定與理由。
2. Files：對照 `Owned files` 逐項列出。
3. 與本檔不符之處與原因（沒有就寫 `none`）。
4. 發現的生產缺陷（附 seam）與未能交付的部分。
5. 反向控制：改掉模型裡的一個字面值（寫出是哪一個），重跑必須變紅；記下變紅的那一列原文與重跑輸出，還原後再跑一次確認全綠。
