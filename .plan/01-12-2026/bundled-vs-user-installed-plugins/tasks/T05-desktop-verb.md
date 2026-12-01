# T05 — `desktop` 動詞：建置與啟動

| Field | Value |
| --- | --- |
| Task | `T05` |
| Class | `construction` |
| Requirement | `REQ-F-F6-1` |
| Depends on | `T01`, `T02` |
| Seam | `packages/uniterra-cli/src/index.ts` |
| Owned files | `packages/uniterra-cli/**` |
| REQs | `REQ-F-F6-1`, `REQ-F-F6-2` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §4 F6、§8 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

**Self-sufficiency**: reading only this file and PRD §4 F6 is enough to start.

**Boundaries**: write only `packages/uniterra-cli/**`. Do not write `bin/uniterra`, the profiles, or the vendored tree.

## Construction

- **Purpose**：使用者執行 `uniterra desktop` 時，若本機尚未建置就先依我方原始碼建置，建置成功後才啟動桌面應用；建置失敗時不啟動，並說出失敗原因。
- **Seam**：`packages/uniterra-cli/src/index.ts` — 本任務建立的插件入口，消費殼層轉交下來的內層參數。
- **Flow it feeds**：F6（正常路徑、拒絕路徑、邊界）。
- **Files owned**：
  - `packages/uniterra-cli/**` — 插件本體、它的設定與宣告。
- **Steps**：
  1. 讀取殼層轉交的第一個位置參數；不是 `desktop` 時本插件不做任何事，把控制權交回（不得吞掉其他參數）。
  2. 判定建置狀態：已建置 → 直接啟動；未建置 → 進入建置。
  3. 建置使用上游的打包管線，不自製殼層、不改上游檔案（見 `REQ-A-C-1`）；建置過程的輸出要能被使用者看到。
  4. 建置成功 → 啟動桌面應用並把退出碼傳回。
  5. 建置失敗 → 不啟動，印出失敗原因，以非零退出。
  6. 建置中斷 → 下一次執行重新建置，不留半成品被誤認為可用。
  7. 明確不做：不判斷 macOS 以外的平台（非目標 N1）、不修改 profile、不動 bundled 清單。
- **Refusal**：`refuse:建置失敗` — 使用者看到失敗原因，沒有視窗被開啟。
- **Untouched**：殼層（`T01`）只負責轉交；桌面應用本身的建置腳本屬上游，本任務只呼叫它。

## Report format

1. Result：未建置時一次完整執行的輸出、建置失敗時的退出碼與訊息、已建置時直接啟動的證據。
2. Files：對照 `Owned files` 逐項列出。
3. 與本檔不符之處與原因（沒有就寫 `none`）。
4. 未能在 owned files 內交付的部分與它需要的決定。
