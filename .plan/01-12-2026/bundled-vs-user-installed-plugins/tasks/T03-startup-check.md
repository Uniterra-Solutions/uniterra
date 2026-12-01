# T03 — 啟動校驗：齊備、相容、停用與恢復

| Field | Value |
| --- | --- |
| Task | `T03` |
| Class | `construction` |
| Requirement | `REQ-F-F4-1` |
| Depends on | `T02` |
| Seam | `packages/uniterra-startup-check/src/index.js` |
| Owned files | `packages/uniterra-startup-check/**` |
| REQs | `REQ-F-F3-3`, `REQ-F-F3-5`, `REQ-F-F4-1`, `REQ-F-F4-2`, `REQ-A-J-2` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §3、§4 F3/F4、§5 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

**Self-sufficiency**: reading only this file and PRD §3 with §4 F3/F4 is enough to start.

**Boundaries**: write only `packages/uniterra-startup-check/**`. Do not write the manifest, the profiles, or the manager.

## Construction

- **Purpose**：應用啟動前有一道判定。bundled 不齊備或版本不符 → 啟動失敗，不修復、不降級。使用者自裝的插件與本體或任一 bundled 的宣告依賴衝突 → 被暫時停用並記錄；只有在它的依賴再次相容後才恢復。
- **Seam**：`packages/uniterra-startup-check/src/index.js` — 本任務建立的校驗入口，掛在啟動流程的最前面。
- **Flow it feeds**：F3（停用與恢復）、F4（啟動失敗）。
- **Files owned**：
  - `packages/uniterra-startup-check/**` — 插件本體、它的設定與宣告。
- **Steps**：
  1. 讀清單期望值（成員與版本），與機器上的實際狀態比對：缺一個、版本不同、檔案被改（依 PRD §10 的裁決：先按「只驗在場與版本」實作，把檔案內容的判定留成一個明確的未支援分支並在報告裡寫明）。
  2. 讀每一個已安裝插件宣告的依賴，與本體、與每一個 bundled 的宣告比對；判定只依宣告，不起任何插件。
  3. 判定不相容的 user 插件寫入「暫時停用」並持久化；已被停用的在此處重算，恢復只在依賴再次相容時發生（使用者表示保留不構成恢復條件）。
  4. bundled 不齊備 → 拋出可辨識的啟動失敗；錯誤訊息要指名校驗與缺失項，而不是某個模組載入失敗。
  5. 明確不做：不修改任何檔案、不補上缺失的 bundled、不 import 任何被檢插件。
- **Refusal**：`refuse:啟動失敗` — 使用者看到啟動失敗，沒有修復路徑，出路是重新建置。
- **Untouched**：管理器（`T04`）讀的是本任務寫下的狀態，不改它；本任務不呈現任何畫面。
- **J 的走查（`REQ-A-J-2`）**：報告要寫下——本插件在兩個 profile 的載入序位置、它引用了哪些模組、以及「刪掉一個 bundled 時錯誤訊息指向誰」的實際輸出。若它因為 import 了被檢插件而炸在自己的載入上，這條 J 不成立。

## Report format

1. Result：一次缺檔啟動的實際輸出、一次依賴衝突後的停用記錄、一次恢復前後的狀態。
2. Files：對照 `Owned files` 逐項列出。
3. 與本檔不符之處與原因（沒有就寫 `none`）。
4. 未能在 owned files 內交付的部分與它需要的決定；以及 `REQ-A-J-2` 的走查紀錄與檔案內容判定的未支援分支。
