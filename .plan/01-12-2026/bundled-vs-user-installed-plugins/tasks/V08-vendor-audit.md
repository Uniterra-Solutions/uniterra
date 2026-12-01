# V08 — C 檢查：上游樹只有帳本記的差異

| Field | Value |
| --- | --- |
| Task | `V08` |
| Class | `verification` |
| Requirement | `REQ-A-C-1` |
| Depends on | `G2` |
| Rule | `REQ-A-C-1` |
| Owned files | `scripts/check-vendor-audit.mjs` |
| REQs | `REQ-A-C-1` |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| PRD | [`../PRD.md`](../PRD.md) — §5、§6.2 |
| DAG and other tasks | [`../TASKS.md`](../TASKS.md) |
| Status | work contract |

## Verification

- **Rule（原文）**：上游 harness 樹與其上游 archive 的差異，只有我方帳本記錄的那幾項。
- **Covers**：全部建置任務的邊界——它們都不得改動 `vendor/`。
- **Shape**：`C architecture check`。
- **違規樣貌**：上游樹與 archive 的差異超出帳本記錄的兩項。要逐一探測的形狀：改一個檔案的內容、加一個檔案、刪一個檔案、把一個 symlink 指向別的目標、在上游 archive 的 30 個 `AGENTS.md` 之外加一個 `AGENTS.md`、只改 mode（內容不變）。
- **Files owned**：
  - `scripts/check-vendor-audit.mjs` — 約束腳本：把 `vendor/dsh-harness/VENDOR.md` 記載的差異寫成期望集合，執行一次唯讀比對，輸出 pass/fail 與實際差異清單。
- **Steps**：
  1. 把規則寫成 pass/fail，兩個讀都要做：
     - 第一讀（檔案內容）：期望集合 ＝ 帳本記錄的兩項（我方 no-op script 被刪、`package.json` 的 `postinstall` 一行不同）；任何額外差異 → fail，並印出檔名。
     - 第二讀（帳本 §「the only upstream-absent members」）：`AGENTS.md` 被 `rsync` 的排除規則略過，因此 30 個上游擁有的 `AGENTS.md` 另需一次 `git diff --stat <import-commit> HEAD -- <the 30 paths>`，輸出必須為空。缺這一讀，改動過的 `AGENTS.md` 不會被任何一讀抓到。
  2. 取得上游 archive 的方式沿用帳本記載的 pin 與雜湊；取不到時不許以「跳過」當通過，要 fail loud。
  3. 跑一次全綠。
  4. **刻意紅**：對〈違規樣貌〉列出的每一種形狀各造一次（一次只造一種），重跑必須 fail 並指出該檔、該 symlink 或該 mode 差異；每一次還原後再跑一次確認全綠。只紅一種形狀不算通過。
- **Threshold**：額外差異必須為 0；帳本記錄的例外必須恰好 2 項（多一項、少一項都算 fail，因為帳本本身被改動）。

## Report format

1. 全綠時的輸出、〈違規樣貌〉每一種形狀的刻意紅輸出（含被指出的檔名／symlink／mode）、每次還原後的全綠輸出。
2. Files：對照 `Owned files`。
3. 與本檔不符之處與原因。
4. 未交付部分與它需要的決定。
