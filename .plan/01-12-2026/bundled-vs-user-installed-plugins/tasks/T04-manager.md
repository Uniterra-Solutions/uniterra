# T04 — 插件管理器：分區、無入口、彈窗與去留

| Field | Value |
| --- | --- |
| Task | `T04` |
| Class | `construction` |
| Requirement | `REQ-F-F7-1` |
| Depends on | `T02`, `T03` |
| Seam | `packages/uniterra-plugin-manager/src/index.js` |
| Owned files | `packages/uniterra-plugin-manager/**` |
| REQs | `REQ-F-F1-2`, `REQ-F-F3-4`, `REQ-F-F7-1`, `REQ-F-F7-2`, `REQ-F-F7-3` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §3、§4 F1/F3/F7、§8 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

**Self-sufficiency**: reading only this file and PRD §4 F1/F3/F7 is enough to start.

**Boundaries**: write only `packages/uniterra-plugin-manager/**`. Do not write the manifest, the check plugin, or the profiles.

## Construction

- **Purpose**：一個畫面把已安裝插件分成兩類呈現；我方帶來的那一類沒有任何移除或關閉的控制；被停用者標示原因並提供「移除」與「保留」兩個處置；啟動完成後以一個彈窗點名本次被停用者。
- **Seam**：`packages/uniterra-plugin-manager/src/index.js` — 本任務建立的管理器入口（也是它對外的唯一頁面）。
- **Flow it feeds**：F7（管理已安裝）、F1（bundled 的呈現）、F3（停用後的告知與去留）。
- **Files owned**：
  - `packages/uniterra-plugin-manager/**` — 管理器本體、它的頁面與宣告。
- **Steps**：
  1. 讀**已存在**的插件狀態（啟動校驗寫下的那份），不自建第二份名單；讀不到就 fail loud，不猜測。
  2. 分區呈現：我方帶來的、使用者自己裝的。每一類的來源必須是同一份狀態裡的一個欄位，而不是兩個硬編碼名單。
  3. 對我方那一類不渲染移除與關閉；對使用者那一類渲染移除。
  4. 對被停用者渲染：它被停用的原因（哪一條依賴對上誰），以及「移除」與「保留」兩個處置；選擇保留不改變停用狀態。
  5. 啟動完成後，若有本次新停用者，顯示一次彈窗列出它們並可逐個處置；使用者未決定時，狀態已持久，下次啟動再問。
  6. 管理器本身出現在「我方帶來」那一類裡。
  7. 明確不做：不改插件檔案、不重算相容性（那是校驗的事）、不影響市場。
- **Refusal**：`refuse:無入口` — 對我方那一類，移除與關閉不是被拒絕的動作，是沒有渲染的動作。
- **Untouched**：市場（第三方 bundle；`D15`）與校驗（`T03`）不在本任務範圍；若市場自帶的已安裝分頁與本管理器重複（PRD §10 未決），本任務不改市場，於報告中指出重複的具體位置。

## Report format

1. Result：畫面上兩類各幾項、我方那一類沒有哪些控制、一次停用後的彈窗內容與兩個處置的結果。
2. Files：對照 `Owned files` 逐項列出。
3. 與本檔不符之處與原因（沒有就寫 `none`）。
4. 未能在 owned files 內交付的部分與它需要的決定；以及與市場已安裝分頁的重複情形。
