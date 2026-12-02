# app-icon-plugin

- Opened: 2026-12-02 (Asia/Hong_Kong)
- Topic: 把 app 的 icon 交給一個插件供應，用提供的燈塔圖做這個 icon。
- Status: 已收束（Q1–Q4），PRD、TASKS 與 RUN 都已寫；實作與驗證在 `../PRD.md`、`../TASKS.md`、`../RUN.md`。
- 原話: 「再來一個插件，將app icon做成插件，用這張圖做icon。」（附一張 1600×1600 JPEG 燈塔圖）

## 開著的線

- 「app icon」指哪一個表面未確立：Dock／應用程式切換器、視窗標題、介面內側欄品牌、瀏覽器分頁與 PWA 圖示、Plugin Manager 行內圖示，是五個不同的位置，五個的可達性不同。
- 這張圖的處理（裁白邊、白底或透明底、要不要方形 tile）未確立。

## 已知的機器事實（不是決定，供下一輪引用）

- 桌面 app 今日是未打包的開發形式：`vendor/dsh-harness/apps/desktop/scripts/dev.ts:77` 跑 `prepareDevelopmentApp`，
  `scripts/development-app.ts:27` 用 `/usr/bin/ditto` 把 Electron.app 複製成 `.desktop-build/development/Harness Dev.app`。
  實測 `plutil -p "…/Harness Dev.app/Contents/Info.plist"` → `CFBundleIconFile => electron.icns`、`CFBundleName => Harness Dev`、
  `CFBundleDisplayName => Harness Dev`。即 Dock 與應用程式切換器今日顯示 Electron 的圖示，不是 DSH 的鯨魚，也不是我們的。
- Electron main process 沒有任何由 Host 改 Dock／視窗圖示的通道：`apps/desktop/src/ipc.ts:10` 的 `DESKTOP_IPC` 表沒有 icon 類 channel；
  `app.dock` 只在 `src/update-attention.ts:35` 用 bounce。我們的插件跑在 Host 子進程（`apps/desktop-host/src/index.ts:136` 向 main 送 ready），
  與 Electron main 是兩個進程，插件拿不到 `app`／`nativeImage`。
- 介面內側欄品牌是兩個 single 孔：`sidebar.brand.mark`（24px，宣告時 fallback `<FishLogo size={24}/>`，
  `packages/client/ui-sidebar/src/client/SidebarRoot.tsx:297`）與 `sidebar.brand.name`（`:348`）。官方包只在
  `process.env.DSH_CLIENT_BUILD_PROFILE === 'official'` 時填（`packages/client/ui-brand-official/src/client/index.ts:21`），
  本機 build 是 local，所以兩個孔留空、側欄顯示宣告的預設。
- 瀏覽器／PWA 圖示是 build 時寫入的檔：`apps/web/public/{favicon.svg,favicon-dark.svg,apple-touch-icon.png,icon-192.png,icon-512.png,icon-maskable-512.png,manifest.webmanifest}`，
  `apps/web/index.html` 的 `<link rel="icon">` 指向它；desktop 由 `apps/desktop/src/main.ts:800-810` 直接由前端 dist 供應，不經 Host。
- Host 插件可以往頁面的 head 加行：`webserver/index-inject`（`packages/host/webserver/src/index.ts:31`，行類型在 `src/injections.ts:14-34`，
  有 `html` 行）；desktop 把同一張表放進 boot payload（`apps/desktop-host/src/index.ts:136`），renderer 由
  `packages/client/web/src/apply-injections.ts:36` 執行 `insertAdjacentHTML('beforeend')`。所以在 Electron 的頁面裡也加得到。
- 插件自己的圖示有現成機制：bundle 的 `exports["./icon"]` 或 package.json `icon`，SVG/PNG/JPEG/WebP ≤ 256 KiB（dsh-doc `host-plugin.md:52`）。
- `vendor/dsh-harness/` 不可編輯（`AGENTS.md`「never edited except as recorded in `VENDOR.md`」）；`.desktop-build/` 是生成物，
  `prepareDevelopmentApp` 只在 stamp 不符時重建（`scripts/development-app.ts:30-46`）。
- 這張圖：JPEG 1600×1600、89,674 bytes、白底，主體約佔畫布中央七成。

## 檔案

- `notes/BRIEF.md` — 本檔
- `notes/qa.md` — 逐條問答
- `notes/summary.md` — 收束時寫

## 收束進度

- Q1 已確立：目標是建置出來的 desktop app 本身的 app icon（Dock／應用程式切換器／Finder 的那一個）。
- Q2 已確立：第一次啟動（建置後那一輪）就要見到，不是下一次才生效。
