# V05 — F5 模型：使用者在終端啟動

| Field | Value |
| --- | --- |
| Task | `V05` |
| Class | `verification` |
| Requirement | `REQ-F-F5-1`, `REQ-F-F5-2` |
| Depends on | `G1` |
| Flow | F5 |
| Owned files | `testing/flows/F5.md`<br>`testing/flows/F5.harness.mjs` |
| REQs | `REQ-F-F5-1`, `REQ-F-F5-2` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §4 F5 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

## Verification

- **Flow**：`uniterra` × {無額外參數, 帶額外參數} → 進入文字介面；第一個詞 → 到達的 profile 與內層參數；不變式「終端入口不啟動桌面應用」。
- **Covers**：`T01`（殼層與轉交，含 `REQ-F-F5-2` 的詞→參數映射）。
- **Shape**：`A modelling`（服務 `REQ-F-F5-1`、`REQ-F-F5-2`）。
- **Files owned**：
  - `testing/flows/F5.md` — 決策表：第一個詞 × 其餘參數 → 到達的 profile 與它收到的內層參數。
  - `testing/flows/F5.harness.mjs` — harness 入口，經由 `testing/bench` 取樣。
  - `testing/generated/F5.ptest.json`、`testing/generated/F5.ntest.json` — 生成，不提交。
- **Steps**：
  1. 讀已落地的殼層，把「輸入 → 到達哪個 profile → 帶什麼參數」寫成決策表。
  2. 宣告 `k = 1`（本流程的合取長度為 1：只看第一個詞）。這一格要在報告裡說明理由，避免被讀成漏寫。
  3. 生成 PTEST 與 NTEST，執行。
  4. 至少走一次「文字介面確實出現」與一次「沒有任何桌面視窗被開啟」。
- **Budget**：`k=1`、類別分割、陣列大小、每流程執行上限寫在 harness 檔。

## Report format

1. `k`（含 `k=1` 的理由）、陣列大小、走過的格、失敗列原文。
2. Files：對照 `Owned files`。
3. 與本檔不符之處與原因。
4. 發現的生產缺陷（附 seam）與未交付部分。
5. 反向控制：改掉模型裡的一個字面值（寫出是哪一個），重跑必須變紅；記下變紅的那一列原文與重跑輸出，還原後再跑一次確認全綠。
