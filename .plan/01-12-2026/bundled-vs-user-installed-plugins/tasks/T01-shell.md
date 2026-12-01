# T01 — 殼層把兩個動詞交給 profile

| Field | Value |
| --- | --- |
| Task | `T01` |
| Class | `construction` |
| Requirement | `REQ-F-F5-1`, `REQ-F-F5-2` |
| Depends on | `T02`, `T09` |
| Seam | `bin/uniterra` |
| Owned files | `bin/uniterra`<br>`package.json`<br>`pnpm-lock.yaml` |
| Status | work contract（2026-12-01 第二版：改為呼叫佈署器，不再直接呼叫同步） |
| REQs | `REQ-F-F5-1`, `REQ-F-F5-2` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §4 F5、§5 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |

**Self-sufficiency**: reading only this file and PRD §4 F5 is enough to start. Where this file and the PRD disagree, the PRD prevails until the main agent rules.

**Boundaries**: write only `bin/uniterra`, the root `package.json` and `pnpm-lock.yaml`. Do not touch `profiles/`, `packages/`, or the vendored tree.

## Construction

- **Purpose**：使用者在終端執行 `uniterra` 時進入文字介面；執行 `uniterra desktop` 時，第二個詞原樣到達桌面那條路徑。殼層做兩件事：先把已安裝 profile 的 bundled 列與清單同步（移出清單已不再擁有的，保留使用者自裝的），再轉交。它不保證 profile 之後發生什麼。
- **Seam**：`bin/uniterra` — 本任務建立的可執行檔。
- **Flow it feeds**：F5（正常路徑與第一個邊界）。
- **Files owned**：
  - `bin/uniterra` — 可執行腳本；解析第一個詞，把控制權交給對應 profile，其餘原樣轉交。
  - `package.json` — 宣告這個可執行檔的名字（`uniterra`）。
  - `pnpm-lock.yaml` — 根安裝的鎖檔。工作區成員由別的任務加入，但鎖檔只有一個寫者：本任務。其他任務只寫自己的 `packages/<名>/package.json`，不得執行根安裝。
- **Steps**：
  1. 讀取使用者的第一個詞：空 → 交給 `uniterra` profile；`desktop` → 交給 `uniterra` profile 並把 `desktop` 與其餘參數原樣轉交；其他詞 → 原樣轉交，不自行判斷。
  2. 以**替換進程**的方式轉交（不是先啟動再等待），讓訊號、退出碼、TUI 的終端控制權直接屬於被啟動的那個行程。
  3. 轉交前不解析、不改寫任何後續參數。
  4. 轉交之前呼叫佈署器（`T09` 的 `scripts/install-uniterra.mjs`）：尚未安裝則安裝，已安裝則同步；失敗則不轉交，原樣傳回非零。殼層不自己寫同步或安裝邏輯。
  5. 在成員清單定案後執行一次根安裝，讓 `pnpm-lock.yaml` 涵蓋全部成員。第三波之後由調度者重跑本任務一次（命令相同、結果冪等）以吸收期間新增的成員。
  6. 明確不做：不檢查是否已建置、不啟動桌面應用、不判斷相容性。
- **Refusal**：同步失敗時不轉交（拒絕類別沿用 `啟動失敗`）；未建置的機器由被轉交的 profile 拒絕（F4／F6），殼層只把失敗原樣傳回。
- **Untouched**：`profiles/` 由 `T02` 生成；`packages/` 屬 `T03`、`T04`、`T05`、`T08`。若某個既有斷言假設殼層會自行判斷建置狀態，列在報告裡。

## Report format

1. Result：使用者執行 `uniterra` 與 `uniterra desktop` 時，實際到達哪個 profile、帶了什麼參數。
2. Files：對照 `Owned files` 逐項列出。
3. 與本檔不符之處與原因（沒有就寫 `none`）。
4. 未能在 owned files 內交付的部分與它需要的決定。
