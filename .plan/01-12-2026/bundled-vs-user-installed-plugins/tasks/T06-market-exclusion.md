# T06 — 市場的可安裝清單排除 bundled

| Field | Value |
| --- | --- |
| Task | `T06` |
| Class | `construction` |
| Requirement | `REQ-F-F2-1` |
| Depends on | `T02` |
| Seam | `packages/uniterra-market-bridge/src/index.ts` |
| Owned files | `packages/uniterra-market-bridge/**` |
| REQs | `REQ-F-F2-1` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §4 F2、§8 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

**Self-sufficiency**: reading only this file and PRD §4 F2 is enough to start.

**Boundaries**: write only `packages/uniterra-market-bridge/**`. Do not write the manifest, the profiles, or the market itself (it is a third-party bundle built elsewhere).

## Construction

- **Purpose**：使用者打開市場時，可安裝的清單裡沒有任何一個已經以 bundled 身分在場的插件。
- **Seam**：`packages/uniterra-market-bridge/src/index.ts` — 本任務建立的橋接入口：把 bundled 名單交給市場作為排除集。
- **Flow it feeds**：F2（拒絕路徑：使用者不會在市場看到自己已擁有的東西）。
- **Files owned**：
  - `packages/uniterra-market-bridge/**` — 橋接本體、它的設定與宣告。
- **Steps**：
  1. 讀取清單（與 `T02` 同一份，不另抄一份名單）。
  2. 把「已在場且屬 bundled」的名字提供給市場的排除入口；若市場沒有可用的排除入口，停止並回報，不要用改市場原始碼的方式繞過。
  3. 清單讀不到或為空 → fail loud，不以「排除集為空」繼續（那會讓使用者看到可安裝的 bundled）。
  4. 明確不做：不改變市場的搜尋、排序、評分；不下載、不安裝。
- **Refusal**：無使用者可見的拒絕；本任務的失敗樣貌是「市場列出了一個已在場的 bundled」。
- **Untouched**：市場本身的程式碼屬第三方 bundle；若它自帶已安裝分頁（PRD §10 未決），本任務不處理。

## Report format

1. Result：開啟市場後可安裝清單裡與 bundled 的交集（必須為空），以及排除集是從哪裡來的。
2. Files：對照 `Owned files` 逐項列出。
3. 與本檔不符之處與原因（沒有就寫 `none`）。
4. 未能在 owned files 內交付的部分與它需要的決定；若市場沒有可用的排除入口，寫明它的實際介面。
