# V06 — F6 模型：使用者建置並啟動桌面應用

| Field | Value |
| --- | --- |
| Task | `V06` |
| Class | `verification` |
| Requirement | `REQ-F-F6-1` |
| Depends on | `G1` |
| Flow | F6 |
| Owned files | `testing/flows/F6.md`<br>`testing/flows/F6.harness.mjs` |
| REQs | `REQ-F-F6-1`, `REQ-F-F6-2` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §4 F6 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

## Verification

- **Flow**：`uniterra desktop` × {已建置, 未建置} × {建置成功, 建置失敗, 建置中斷} → {視窗開啟, 無視窗且非零退出}；不變式「建置失敗不留可被誤認為成功啟動的視窗」。
- **Covers**：`T05`（建置與啟動）。
- **Shape**：`A modelling`（服務 `REQ-F-F6-1`、`REQ-F-F6-2`）。
- **Files owned**：
  - `testing/flows/F6.md` — 決策表：建置狀態 × 建置結果 → 期望結果；「建置中斷」的狀態轉移。
  - `testing/flows/F6.harness.mjs` — harness 入口，經由 `testing/bench` 取樣（建置結果以可控的替身模擬，不真的跑一次完整建置）。
  - `testing/generated/F6.ptest.json`、`testing/generated/F6.ntest.json` — 生成，不提交。
- **Steps**：
  1. 讀已落地的 `desktop` 動詞，把建置狀態與結果寫成決策表。
  2. 宣告 `k = 2`（最長合取為「已建置」∧「建置成功」）。
  3. 生成 PTEST 與 NTEST，執行。
  4. 對每一次建置失敗，記下退出碼與是否真的沒有任何視窗。
- **Budget**：`k=2`、類別分割、陣列大小、每流程執行上限寫在 harness 檔。

## Report format

1. `k`、陣列大小、走過的格、失敗列原文。
2. Files：對照 `Owned files`。
3. 與本檔不符之處與原因。
4. 發現的生產缺陷（附 seam）與未交付部分；用替身模擬建置要在報告裡說明它有沒有真正經過 `T05` 的判定分支。
5. 反向控制：改掉模型裡的一個字面值（寫出是哪一個），重跑必須變紅；記下變紅的那一列原文與重跑輸出，還原後再跑一次確認全綠。
