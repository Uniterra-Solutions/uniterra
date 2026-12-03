# gateway-split — 問答與工作摘要

## 使用者的四個裁定（2026-12-03）

| # | 問題 | 裁定 |
| --- | --- | --- |
| 1 | 本輪拆分到哪 | gateway + desktop 連線；TUI 暫留內嵌 |
| 2 | 是否可改 vendored | 「可以用插件來改嗎？如果可以走插件就不要改源碼。」→ 查證後 profile 插件無法改變 Electron 在任何插件載入前就 spawn host 的事實；使用者改選「最小 vendored seam：main.ts 支援外部 gateway URL」 |
| 3 | 常駐方式 | 使用者層級 daemon + 可選 launchd |
| 4 | 測試隔離 | Docker 跑 Linux 可跑的全部；macOS 專屬留本機 |

## 查證事實（寫進 PRD 之前的讀碼）

- `vendor/dsh-harness/apps/desktop-host/src/index.ts` 已經是一個無視窗後端：它 `runProfile({ profile: 'desktop', args: ['--no-open','--host','127.0.0.1','--port','0'], ... })`，再把 `ready`（url + injections）用 Node IPC 回報 Electron。也就是說 gateway 的「後端能力」已存在，缺的是獨立生命週期與對外控制面。
- `vendor/dsh-harness/apps/desktop/src/host-process.ts` 在 Electron main 內**硬編碼** spawn `runtimeDir/node_modules/@deepseek-ai/dsh-desktop-host/lib/index.js`；spawn 發生在 profile 載入之前，所以 profile 插件無法阻止或改寫它。
- `host-process.ts` 的公開生命週期：`start()`、`stop(requireGraceful?)`、`updateTasks(action)`、`inspectQuit()`、`resolveDragResource(address, signal?)`，加上 `onPlatformSession` / `onPluginOperation` callback。
- `apps/desktop/src/web-document.ts`：Electron 以 `dsh-app://app/` 載入自己的文件，並把請求轉發到 host；`authenticateWebHost` 期待 host URL 回 `303` + `Set-Cookie`。gateway（`dsh web` profile）已具備這個認證行為。
- `packages/web-app` 的 `ctx.webServer.collectIndexInjections(peer)` 是 desktop-host 回報 `injections` 的來源；外部 gateway 需要以控制面提供同一份資料。
- `packages/uniterra-plugin-manager/src/index.js` 示範了 `ctx.inject(['webServer'], ...)` + `webServer.register({ kind: 'exact', path, resource })`，gateway 的控制路由可以照這個模式。
- `apps/cli/src/profile-boot.ts` 提供 `ctx.appExit`（`cmdline` 的 `exit`），插件可用它要求 graceful 結束；`SIGTERM` 由啟動器處理成 exit 0。
- 現有 bench 已使用 scratch home 與替身，但依賴機器上的 `dsh`/Node，且沒有 CI；`release.yml` 明確不跑任何 harness 或 check。

## 工作順序

1. gateway bundle + profile + 控制面 + 狀態紀錄
2. CLI（help、命令、安裝登記、生命週期）
3. desktop 外部 gateway seam（vendored，記錄 divergence）
4. Docker runner + CI
5. gates、manifest、profiles、測試、study 同步

## 未決／風險

- gateway profile 是否要包含全部 desktop 成員（market、pet、IM 等）：本輪先鏡射 desktop profile，讓同一個 home 的前端看到同一組插件；之後再依「後端不需要的裝飾性插件」拆分。
- desktop 外部模式的 `quit-inspection`：gateway 沒有等價的「這個視窗關掉會打斷什麼」資料；首版讓它回報未知（shell 會先問），並列為 N2 的具名降級。
- `update` 期間的 gateway：CLI 先停、同步、可選重啟；若 graceful 停止失敗則拒絕更新。

## 實作後的讀數（2026-12-03）

- `bin/uniterra`：15 個命令，`--help`/`version` 不寫 home；scratch home 上以 `start` → `status` →
  `update` → `stop` 走過一輪；第二次 `start` 是 `already-running`；`uninstall` 在 running 時拒絕、
  停止後只移除自己登記的路徑。
- gateway：`state.json` 由 gateway 寫、CLI 只讀；`/uniterra/gateway/health` 回報 pid/start/version；
  `stop` 先問 health 再送 SIGTERM；state 在正常停止後消失。
- desktop seam：Electron 已載入 `DesktopRemoteHost` 的建置；在這台 agent 的 sandbox 裡 renderer
  起不來（`sandbox initialization failed`），所以 UI 沒有走完，但啟動路徑已到 Electron，且沒有
  spawn 第二個 desktop-host。
- F5：8 / 8 格 pass（本機與 Docker 各一次）。`uniterra desktop` 沒有 gateway 時走內嵌模式，
  `--start` 才先起 gateway；`desktop` 後面的詞仍原樣交給動詞。
- Docker：`testing/docker/run.sh` 建 image（Node 24.21.0、pnpm 11.28.5、全域 dsh 0.2.2-rc.5）並跑
  gates + installer + status(3)/doctor + F1–F5/F7；七個 harness 全部通過，`== linux verification passed ==`，exit 0。
  容器內 `uniterra --help` 不建立它的 `DSH_HOME`，且跑完 `~/.uniterra`、`~/.dsh` 都不存在。
- F6 在本機通過（Electron 建置與啟動的替身、圖示拒絕格；E3/E4 仍如模型所記為 untested）。
- `check-vendor-audit`：工作樹有 vendored install/build state，直接跑會拒絕；改在一個
  `git worktree` 的乾淨樹（只帶 main.ts、remote-host.ts、VENDOR.md、audit）上跑，結果
  `vendor-audit: PASS`（4 exceptions、5 table rows、1 changed-file digest）。
- 未跑：macOS launchd 與 Electron 視窗（sandbox）；Windows（本輪不在範圍）。
