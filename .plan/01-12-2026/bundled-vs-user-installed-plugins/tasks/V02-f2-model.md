# V02 — F2 模型：使用者從市場加裝插件

| Field | Value |
| --- | --- |
| Task | `V02` |
| Class | `verification` |
| Requirement | `REQ-F-F2-1`, `REQ-F-F2-2` |
| Depends on | `G1` |
| Flow | F2 |
| Owned files | `testing/flows/F2.md`<br>`testing/flows/F2.harness.mjs` |
| REQs | `REQ-F-F2-1`, `REQ-F-F2-2` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §4 F2 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

## Verification

- **Flow**：開市場 × {清單載入成功, 清單載入失敗} × 不變式「可安裝清單 ∩ bundled = ∅」；安裝一個插件後 × {下一次啟動} × 不變式「它仍在」。
- **Covers**：市場的「已安裝」呈現（`D15`：沒有第三方可用的排除入口，這一半沒有我方程式碼；`A23` 記下移除不持久）。更新時不動使用者自裝的那一半由 `V03` 建模，本任務不重複。
- **Shape**：`A modelling`（服務 `REQ-F-F2-1`、`REQ-F-F2-2`）。
- **Files owned**：
  - `testing/flows/F2.md` — 決策表：市場清單的每一種來源狀況 × 是否屬 bundled → 呈現或不呈現；安裝後的狀態轉移。清單載入失敗那一列必須有具名的期望類別（`市場載入失敗`），不能只寫「不呈現」。
  - `testing/flows/F2.harness.mjs` — harness 入口，經由 `testing/bench` 取樣。
  - `testing/generated/F2.ptest.json`、`testing/generated/F2.ntest.json` — 生成，不提交。
- **Steps**：
  1. 讀已落地的市場排除入口，把可安裝清單的來源與 bundled 名單的關係寫成決策表。
  2. 宣告 `k = 2`（最長合取為「在清單中」∧「屬 bundled」）。
  3. 生成 PTEST 與 NTEST（含否定約束），執行，記下失敗列原文。
- **Budget**：`k=2`、類別分割、陣列大小、每流程執行上限寫在 harness 檔。

## Report format

1. `k`、陣列大小、走過的（操作 × 狀態）格、失敗列原文、未測項與理由。
2. Files：對照 `Owned files`。
3. 與本檔不符之處與原因。
4. 發現的生產缺陷（附 seam）與未交付部分。
5. 反向控制：改掉模型裡的一個字面值（寫出是哪一個），重跑必須變紅；記下變紅的那一列原文與重跑輸出，還原後再跑一次確認全綠。
