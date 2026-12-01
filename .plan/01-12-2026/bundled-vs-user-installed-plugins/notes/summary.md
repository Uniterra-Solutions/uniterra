# bundled-vs-user-installed-plugins

## 現在確立的

- 兩者的分別在於誰決定它存在：bundled 是我方在 build 時打進去的，user installed 是用戶從市場按需安裝的。[Q1, Q13, Q16]
- 「自動安裝」不是使用者首次啟動時的動作，它發生在 build 的時候。[Q16]
- bundled 的選入理由有兩種：它提供了許多基本功能，或它 user friendly。[Q9]
- bundled 全部版本鎖定，只有我方發版才會更新；市場不列出 bundled。[Q14]
- 用戶既不能移除 bundled，也不能把它關掉；前端不提供入口，CLI 同樣不行。[Q2, Q3, Q12, Q15]
- 越過前端直接刪除 bundled 檔案，啟動前的校驗不通過，結果是啟動失敗而非修復；出路是重新 build。[Q3, Q10, Q11]
- 新版本清單上不再有的 bundled，由啟動前的校驗刪除。[Q8]
- 校驗在啟動前跑；其中一項是相容性檢查，讀的是插件宣告的依賴，比對的兩端是 dsh 本體與 bundled。[Q4, Q6]
- 不相容的用戶插件先被暫時停用，啟動後以彈窗點名，是否移除由用戶決定。[Q4, Q5]
- 被停用的插件不因用戶表示保留而恢復；只有升到相容版本、校驗再次通過才恢復。[Q7]
- 用戶自裝的插件跨版本保留。[Q4]
- 前端有的功能都要有對應的 CLI（已舉例：插件安裝、單次對話）。[Q11]
- desktop app 暫時只支援 mac，由 CLI 在本機依 source code 編譯。[Q11]
- 市場（dsh market）本身是 bundled，所以每個用戶一開始就有這個入口。[Q13]
- 第一輪要放進 bundled 的是三個：dsh market、dsh desktop、dsh tui。[附記1]
  - 指到的 repo：`dsh-market/dsh-market`、`anywhere-labs/dsh-desktop`、`ccch1mneyyy/dsh-TUI`。[附記2]
  - 修訂：不再引入外部 desktop 插件；桌面走官方 `@deepseek-ai/dsh-desktop` 打包。第一輪 bundled 剩 dsh market 與 dsh tui。[附記3]
  - 追加四個：`Fei-Craft/DS-Bot`、`bowenliang123/dsh-context`、`PC2005-cloud/dsh-pet`、`xmanrui/dsh-im`。第一輪共六個。[附記4]
- 自家前端改動以插件形式加入。[附記3]
- 自製四件：CLI 命令註冊、CLI 行為、插件間相容性校驗、桌面端本地建置；對外兩個動詞 `uniterra`（TUI 啟動）與 `uniterra desktop`（桌面建置與啟動）。[附記5]
- 兩個動詞屬 launcher 層，插件只能解析動詞之後的內層參數；上游原文「No row has launcher-level command-line status.」[附記5查證]

## 這些話會被什麼推翻

- 「bundled 不可動」：在任何入口（前端或 CLI）上出現一次成功的移除或關閉，即推翻。[Q2, Q12, Q15]
- 「build 時就裝好」：若在未重新 build 的機器上出現 bundled 被補裝的痕跡，即推翻。[Q16]
- 「版本鎖定」：任一個 bundled 在沒有我方發版的情況下升了版，即推翻。[Q14]
- 「跨版本保留」：升版後任一用戶插件消失，即推翻。[Q4]
- 「看依賴就算得出來」：出現依賴宣告相符、執行時才炸的案例，即推翻。[Q6]
- 「不通過就啟動失敗」：出現自動修復或略過而成功啟動的情形，即推翻。[Q10]

## 尚未確立的

- 校驗對「被改過但仍在」的檔案是否也不通過 — 卡在目前只確認了缺檔會不通過 [Q3]
- 「暫時停用」的具體含義（整包停，還是它的某一行停）— 卡在用戶未說出這一層
- CLI 與前端的功能對等以什麼為界 — 卡在用戶只舉了兩個例子；這可能是另一個主題
- 用戶如何得知某個插件是 bundled — 卡在市場不列它們、入口也不提供移除，故未必需要告知

## 詞的用法

- bundled plugin：我方在 build 時打進應用、版本鎖定、用戶不可移除也不可關閉的那些 [Q1, Q14, Q15, Q16]
- user installed plugin：用戶自己從市場按需安裝的那些 [Q1, Q13]
- 我們的應用／自組 app：前端瀏覽器介面加 CLI；desktop 由 CLI 在本機編譯，暫時只支援 mac [Q11]
- 校驗／啟動檢查：啟動前執行的一組檢查，含 bundled 是否齊備與依賴是否相容 [Q3, Q6, Q8]
- 不相容：插件宣告的依賴與 dsh 本體或 bundled 對不上 [Q4, Q6]
- 停用（disable）：用戶原話，機制尚未定義，本檔以 primitive 視之 [Q4, Q7]
