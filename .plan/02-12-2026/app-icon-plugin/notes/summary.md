# app-icon-plugin

## Established

- 目標是「建置出來的 desktop app」本身的 app icon：Dock、應用程式切換器、Finder 見到的那一個圖示。[Q1]
- 建置完成後第一次啟動就要見到這張圖，不是下一次啟動才生效。[Q2]
- 放不到圖示時 app 照開，但要有一句具名的診斷；不靜默退回預設圖示。[Q3]
- 圖樣保留白底；裁走多餘白邊，主體外接框約佔畫布每邊 3/4，四邊各留約 1/8 白。[Q4]

## Not yet established

- 插件關掉之後那個 app bundle 的圖示會怎樣（留低還是回復）——未問；PRD 需要一個決定。
- 這個插件除了 app icon 之外要不要管介面內品牌、瀏覽器分頁圖示——未問；按 Q1 的答案，範圍只到 app bundle。

## Term usage

- 「建置出來的 desktop app」：`uniterra desktop` 會建置並啟動的那個未打包 Electron app，目前是本機 `.desktop-build/development/Harness Dev.app`；它的圖示來自 `Contents/Resources/electron.icns`（Info.plist `CFBundleIconFile`），今日是 Electron 的預設圖示。[Q1，機器事實]
- 「app icon」：上面那個 bundle 的圖示，不是介面內標記、不是瀏覽器 favicon。[Q1]

## Closed

- 收束完成於 2026-12-02。Q1–Q4 的結論已寫成 `../PRD.md` 的 D1–D10 與 §6 需求；`../TASKS.md` 把它們分給 T01／T02／V03／V04／T05；`../RUN.md` 記下每一次量度，包括未量的部分。
- 這一輪沒有再問的問題（刻意留給 PRD 決定）：插件關掉後 app bundle 的圖示會否回復（PRD 未把它寫成需求，實作上服務缺席只會令動詞印一句拒絕並照樣啟動）；插件要不要同時管介面內品牌／瀏覽器 favicon（PRD §9 明確排除）。
