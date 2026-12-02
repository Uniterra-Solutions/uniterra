# isolated-dependency-environment

- Opened: 2026-12-02 (Asia/Hong_Kong)
- Topic: 建置命令跑在一個不屬於用戶機器的 node／依賴環境裡，因為環境而起的失敗不發生。
- Status: 已收束（Q1–Q10）。PRD 未開。

## 開著的線

- 已確立（Q3）：服務對象是整個 app——kernel 與它叫起的一切；第一次例外。
- 已確立（Q4）：建置永遠不跑在機器的 node 上，第一次那一輪也一樣。
- 已確立（Q5）：宣告的依賴不得被機器的全域安裝／設定蓋過。
- 已確立（Q10 的讀法）：機器上的目錄仍在 PATH 上（`git`、編譯工具要能被找到），但排在我們那份之後；建置本身只用我們的 node（Q4）。
- 已確立（Q9）：最前面＝base 與 startup-check 之後；manifest `order: 25`。
- 已確立（Q8）：配置失敗＝app 不開，診斷要具名。
- 已確立（Q7）：第一次啟動上網取得這份環境，可以接受。

## 已知的機器事實（不是決定，供下一輪引用）

- `packages/uniterra/src/desktop.js:158` 用 `process.execPath` 跑建置，`:86` 把它的目錄放在 PATH 最前。
- `scripts/build-vendored-dsh.mjs:47` 拒絕 Node < 24.9；`:59` 的 `pnpm` 取自 PATH。
- 2026-12-02 的第一次本機安裝以 `ELECTRON_RUN_AS_NODE=1` 失敗（exit 9），而建置與啟動都繼承 `process.env`。
- 這台機器 PATH 上的 `node` 是 `~/.hermes/node/bin/node` v22.23.4；`dsh` 是 `~/.hermes/node/bin/dsh` → `@deepseek-ai/dsh/lib/bin.js`，shebang `#!/usr/bin/env node`，所以 kernel 跑 22.23.4。
- `@deepseek-ai/dsh@0.2.2-rc.5` 與 `vendor/dsh-harness` 都宣告 `engines.node >= 24.9.0`。kernel 今天在此機器上跑在它自己宣告不支援的 node 上，只是沒有東西檢查。
- 另一顆 `node` 在 `/opt/homebrew/bin/node` v26.12.1，第一次安裝成功的那次是把它的目錄放到 PATH 最前。

## 檔案

- `notes/BRIEF.md` — 本檔
- `notes/qa.md` — 逐條問答
- `notes/summary.md` — 收束時寫
