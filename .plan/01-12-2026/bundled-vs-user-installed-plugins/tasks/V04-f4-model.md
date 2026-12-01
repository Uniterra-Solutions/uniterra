# V04 — F4 模型：校驗不通過

| Field | Value |
| --- | --- |
| Task | `V04` |
| Class | `verification` |
| Requirement | `REQ-F-F4-1` |
| Depends on | `G1` |
| Flow | F4 |
| Owned files | `testing/flows/F4.md`<br>`testing/flows/F4.harness.mjs` |
| REQs | `REQ-F-F4-1`, `REQ-F-F4-2` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §4 F4 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

## Verification

- **Flow**：啟動 × {bundled 齊備, 缺一個檔, 多個缺失, 版本不符} → {成功, 啟動失敗}；不變式「不通過時不修復、不降級啟動」。
- **Covers**：`T03`（校驗與啟動失敗路徑）。
- **Shape**：`A modelling`（服務 `REQ-F-F4-1`、`REQ-F-F4-2`）。
- **Files owned**：
  - `testing/flows/F4.md` — 決策表：每一種缺失形態 → 期望結果與訊息指向的對象。
  - `testing/flows/F4.harness.mjs` — harness 入口：成功與失敗兩種結果都要有取樣路徑，因此兩個變體都要取（齊備與破壞各一次），經由 `testing/bench` 的單格描述。
  - `testing/generated/F4.ptest.json`、`testing/generated/F4.ntest.json` — 生成，不提交。
- **Steps**：
  1. 讀已落地的校驗入口，把缺失形態與判定結果寫成決策表。
  2. 宣告 `k = 2`（最長合取為「成員在清單中」∧「檔案在場」）。
  3. 生成 PTEST 與 NTEST，執行。
  4. 對每一次「啟動失敗」，記下訊息指向的是缺失項還是校驗模組本身（這條與 `REQ-A-J-2` 的走查互相印證）。
- **Budget**：`k=2`、類別分割、陣列大小、每流程執行上限寫在 harness 檔。

## Report format

1. `k`、陣列大小、走過的格、失敗列原文、未測項與理由。
2. Files：對照 `Owned files`。
3. 與本檔不符之處與原因。
4. 發現的生產缺陷（附 seam）與未交付部分；「檔案存在但內容被改」這一格若尚未支援，明確寫成未測項。
5. 反向控制：改掉模型裡的一個字面值（寫出是哪一個），重跑必須變紅；記下變紅的那一列原文與重跑輸出，還原後再跑一次確認全綠。
