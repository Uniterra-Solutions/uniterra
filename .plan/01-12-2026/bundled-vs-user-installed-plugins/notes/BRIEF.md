# bundled-vs-user-installed-plugins

- 開場：2026-12-01
- 收束：2026-12-01（Q16 之後）
- 主題一行（記錄員歸納，非用戶原話）：自組 agent app 的插件分層——bundled 是我方 build 進去、鎖版本、用戶不可動的那些；user installed 是用戶從市場按需裝、跨版本保留、可被暫時停用的那些。
- 用戶原話（未改寫）：我的實際構想是，因為我們會組裝屬於自己的agent app。所以我們想要能夠區分開bundled plugin和user installed plugin。當用戶使用的是我們的應用的時候，bundle插件會自動安裝。

## 未關閉的線頭

這些不擋「分層」本身，只擋各自那一段：

1. 校驗對「被改過但仍在」的檔案是否也不通過 — 卡在目前只確認缺檔會不通過 [Q3]
2. 「暫時停用」的具體含義 — 卡在未說出停整包還是停某一行 [Q4]
3. CLI 與前端的功能對等以什麼為界 — 卡在只舉了兩個例子；可能是另一個主題 [Q11]
4. 用戶如何得知某個插件是 bundled — 市場不列、入口不提供移除，未必需要告知 [Q14]

已關閉的線頭：

- 「這個分別拿來決定什麼」（Q1）— 由 Q2／Q4／Q8／Q12／Q14／Q15 累積回答：誰有權移除與關閉、誰跨版本留下、誰由校驗管理、誰出現在市場。

## 檔案

- `../PRD.md` — 2026-12-01 由 `pdd-plan` 寫成；附記 7 後為 7 個流程、17 條功能需求、4 條架構需求、11 條決策
- `qa.md` — 逐條問答，append-only，Q1–Q16 加附記 1–7
- `summary.md` — 現在確立的、推翻條件、尚未確立的、詞的用法

## 收束後追記

- 附記 1：第一輪 bundled 名單為 dsh market、dsh desktop、dsh tui（尚未指到具體 repo）
- 附記 2：dsh desktop 定為 `anywhere-labs/dsh-desktop`
- 附記 3：改為沿用官方 `@deepseek-ai/dsh-desktop` 打包；放棄外部 desktop 插件；第一輪 bundled 剩 market 與 TUI
- 附記 4：再追加 DS-Bot、dsh-context、dsh-pet、dsh-im，第一輪共六個
- 待查：bundled 之間若互相衝突，用戶兩邊都動不了——六個之後這條要有人負責判定
- 待查：dsh-pet 需要桌面視窗能力，在官方 Electron 與純 `dsh web` 下的行為是否不同
- 待查：dsh TUI 在 GUI（Electron/Web）裡是否真的接到東西——它的渲染目標是終端
- 待查（已解）：external desktop 自帶市場與 0.2.1-rc.3 runtime pin 的衝突，隨附記 3 消失

