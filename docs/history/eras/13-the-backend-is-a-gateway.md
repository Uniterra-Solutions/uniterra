# E13 — the backend is a gateway the CLI owns

- **date**: 2026-12-03
- **before**: the agent backend existed only inside the desktop shell — Electron spawned
  `dsh-desktop-host` before any profile plugin loaded, nothing could start or observe it without a window,
  and the product had no command surface of its own
- **after**: a `gateway` profile mounts the `uniterra-gateway` bundle, which publishes one owner-only record
  and answers a health route until it is disposed; `bin/uniterra` owns install, update and the gateway's
  lifecycle; the desktop attaches to that gateway when the CLI hands it the record, and the tests run in a
  container that leaves no real home behind
- **driven by**: `D048` `D049` `D050` `D051` `D052` `D053` `D054` `D055` `D056` `D057` `D058` `D059` `D060`
- **evidence**: `PRD.md:12`, `PRD.md:151-229`, `PRD.md:233-242`, `PRD.md:269-276`
- **cost accepted**: the external-gateway mode does not proxy four native capabilities — file drag, the
  embedded platform session, update tasks and quit inspection — it names each as unavailable
  (`PRD.md:183`), and the TUI stays embedded rather than becoming a gateway client (`PRD.md:235`,
  `PRD.md:262`)
- **source plan**: `.plan/03-12-2026/gateway-split` — deleted; resolves at `6a7975b4`

## Decisions

### D048 — the gateway is a profile plus our own bundle, never a vendored app

- **date**: 2026-12-03
- **subject**: `gateway-implementation`
- **status**: accepted
- **decided**: the gateway is a new own bundle, `uniterra-gateway`, mounted by a manifest-declared `gateway`
  profile; the vendored dsh tree gains no application, and the gateway's capability comes from the profile and
  the bundle.
- **rejected**: writing the gateway as a new vendored app — lost because every dsh upgrade would have to
  replay it, and it violates `REQ-A-C-1`.
- **because**: "把 gateway 寫成 vendored 的新 app——每次升 dsh 都要重放，且違反 `REQ-A-C-1`。" — `PRD.md:233`
- **source**: `PRD.md:233`
- **commit**: `6a7975b4`
- **eras**: E13

### D049 — the one vendored divergence is an external-gateway mode in Electron main

- **date**: 2026-12-03
- **subject**: `desktop-seam`
- **status**: accepted
- **decided**: the only vendored change is a seam in `apps/desktop/src/main.ts`: when the launcher supplies a
  gateway record, the shell constructs `DesktopRemoteHost` instead of `DesktopHostProcess`; the rest of the
  native shell is untouched and the divergence is recorded in `VENDOR.md`.
- **rejected**: a host shim of our own that replaces the built artefact — lost because it would track the
  upstream IPC contract for the life of the product and is harder to audit than one `const`.
- **because**: "自家 host shim 替換建置產物——長期要追蹤 upstream IPC 契約，且更難審查。" — `PRD.md:234`
- **source**: `PRD.md:234`
- **commit**: `6a7975b4`
- **eras**: E13
- **adjacency**: `D002` fixed that the desktop is not a bundled plugin and no external desktop plugin is
  adopted; this row fixes the one seam the split needs inside that packaging. Kept as its own row.

### D050 — the TUI stays embedded this round

- **date**: 2026-12-03
- **subject**: `tui-embedded`
- **status**: accepted
- **decided**: the TUI keeps its current embedded launch; it gains no remote mode, and a bare `uniterra` still
  enters it without starting a gateway.
- **rejected**: changing the upstream TUI in the same round — lost because the TUI is not this tree's program,
  so this tree's tests cannot guard the change.
- **because**: "本輪同時改上游 TUI——TUI 不是本樹的程式，改動無法由本樹的測試守住。" — `PRD.md:235`
- **source**: `PRD.md:235`
- **commit**: `6a7975b4`
- **eras**: E13
- **open point**: remote TUI is out of scope, not decided against (`PRD.md:262`, `N1`); the row says this round
  leaves it embedded, not that it will never attach.

### D051 — a user-level daemon whose pid and record the CLI owns; launchd is optional

- **date**: 2026-12-03
- **subject**: `daemon-ownership`
- **status**: accepted
- **decided**: the gateway is a user-level background process; the CLI starts it, reads and removes its
  record, and manages its pid; launchd is only an optional start-at-login registration requested with
  `uniterra install --service`.
- **rejected**: always running under launchd — lost because it is harder on both platforms and on the tests,
  and it makes a system service a precondition for starting the product.
- **because**: "一律用 launchd——跨平台與測試都更難，且把系統服務變成必要條件。" — `PRD.md:236`
- **source**: `PRD.md:236`
- **commit**: `6a7975b4`
- **eras**: E13

### D052 — only the CLI stops the gateway, and the desktop attaches when one is running

- **date**: 2026-12-03
- **subject**: `stop-authority`
- **status**: accepted
- **decided**: only the CLI can stop a gateway it started; closing the desktop window only detaches it. When a
  gateway is running `uniterra desktop` attaches to it; with none it keeps the embedded mode, and only
  `--start` asks the CLI to start one first.
- **rejected**: the desktop always starting a gateway — lost because a read-only "open the window" would
  provision a backend behind the user's back and add an unrequested side effect to the existing F5 handover;
  and the desktop stopping the gateway when it quits — lost because the user's background work would leave
  with the window.
- **because**: "一個唯讀的「開視窗」動作會在背後 provision 一個後端…" and "使用者的背景工作會被視窗關閉帶走。" — `PRD.md:237`
- **source**: `PRD.md:237`
- **commit**: `6a7975b4`
- **eras**: E13

### D053 — the control token is per start and lives only in the owner-only record

- **date**: 2026-12-03
- **subject**: `control-token`
- **status**: accepted
- **decided**: each start generates a fresh control secret, stored only in the owner-only record and used only
  against the control surface; it is never written to a log and never printed in help or ordinary output.
- **rejected**: a fixed token, or writing the token into the log — lost because another local process could
  replay it.
- **because**: "固定憑證或寫進日誌——本機的其他程序可以重放。" — `PRD.md:238`
- **source**: `PRD.md:238`
- **commit**: `6a7975b4`
- **eras**: E13

### D054 — `update` syncs the home, it never replaces the delivery tree

- **date**: 2026-12-03
- **subject**: `update-scope`
- **status**: accepted
- **decided**: `update` syncs the home's bundled list and this tree's own links, and stops or asks before
  restarting a running gateway; it does not `git pull`, reinstall npm packages, or replace the running
  program.
- **rejected**: letting `update` also run `git pull` or reinstall npm packages — lost because it ties the
  delivery to the running program and its failure is not reversible.
- **because**: "`update` 順便 `git pull` 或重裝 npm 套件——把交付與執行中的程式綁在一起，失敗不可逆。" — `PRD.md:239`
- **source**: `PRD.md:239`
- **commit**: `6a7975b4`
- **eras**: E13
- **defaulted**: the plan's handover restates this as a defaulted decision, vetoable until work started
  (`PRD.md:272`); work started, so it stands.

### D055 — Linux runs the containerisable suite; macOS keeps Electron, the icon and launchd

- **date**: 2026-12-03
- **subject**: `test-boundary`
- **status**: accepted
- **decided**: F1–F5, F7, the installer and the gates run in the Linux container; F6's Electron build and
  launch, the app icon and launchd stay on macOS, locally or on a macOS runner.
- **rejected**: putting everything in the container — lost because a Linux container cannot verify macOS
  Electron behaviour.
- **because**: "全部進容器——Linux 容器無法驗證 macOS Electron 行為。" — `PRD.md:240`
- **source**: `PRD.md:240`
- **commit**: `6a7975b4`
- **eras**: E13

### D056 — the command surface is fifteen verbs, and the rest goes to the launcher

- **date**: 2026-12-03
- **subject**: `command-surface`
- **status**: accepted
- **decided**: `start`, `stop`, `restart`, `status`, `logs`, `gateway`, `desktop`, `tui`, `install`, `update`,
  `uninstall`, `doctor`, `plugin`, `help` and `version` are dispatched by the CLI; every other word goes to
  the launcher unchanged.
- **rejected**: only `start`/`stop` — lost because the user would still have to remember installation and
  update.
- **because**: "只做 `start/stop`——使用者仍要記住安裝與更新。" — `PRD.md:241`
- **source**: `PRD.md:241`
- **commit**: `6a7975b4`
- **eras**: E13
- **supersedes**: `D023`'s word mapping — the POSIX shell it described no longer exists; `bin/uniterra` prepares
  the home and dispatches the fifteen verbs itself, forwarding every other word unchanged.

### D057 — `uniterra help` is printed by the CLI, not forwarded to dsh

- **date**: 2026-12-03
- **subject**: `help-owner`
- **status**: accepted
- **decided**: the CLI prints the command list and each command's usage and exit codes itself, without
  preparing a home or starting a process.
- **rejected**: forwarding help to dsh — lost because the user would see the launcher's flags rather than the
  product's lifecycle.
- **because**: "把 help 轉給 dsh——使用者看到的是啟動器的旗標，不是產品的生命週期。" — `PRD.md:242`
- **source**: `PRD.md:242`
- **commit**: `6a7975b4`
- **eras**: E13

### D058 — `uninstall` keeps the home unless the user confirms its deletion

- **date**: 2026-12-03
- **subject**: `uninstall-scope`
- **status**: accepted (defaulted)
- **decided**: removing the product deletes the command registration and completions; the home — sessions,
  credentials, workspaces — stays unless the user explicitly asks, and a running gateway is refused before
  anything is removed.
- **rejected**: deleting the sessions with the installation — lost because it is irreversible for the user.
- **because**: "連 sessions 一起刪，對使用者不可逆。" — `PRD.md:273`
- **source**: `PRD.md:273`
- **commit**: `6a7975b4`
- **eras**: E13

### D059 — `doctor` is read-only

- **date**: 2026-12-03
- **subject**: `doctor-read-only`
- **status**: accepted (defaulted)
- **decided**: `doctor` reports the registration, home, gateway state and toolchain, and repairs nothing; a
  missing or broken piece is named, not fixed.
- **rejected**: letting diagnosis also repair — lost because diagnosis and change would be mixed in one
  command, and a user could not tell what the report changed.
- **because**: "順便修復，會讓診斷與變更混在一起。" — `PRD.md:274`
- **source**: `PRD.md:274`
- **commit**: `6a7975b4`
- **eras**: E13

### D060 — the gateway profile declares its own member list

- **date**: 2026-12-03
- **subject**: `gateway-member-list`
- **status**: accepted (defaulted)
- **decided**: the gateway profile declares its own members instead of sharing the desktop profile's list,
  because the desktop's Electron-specific members must not enter a windowless backend.
- **rejected**: sharing one list — lost because the desktop's Electron-specific members have no place in the
  gateway.
- **because**: "共用一份清單，但 desktop 的 Electron 專屬成員不該進 gateway。" — `PRD.md:275`
- **source**: `PRD.md:275`
- **commit**: `6a7975b4`
- **eras**: E13
- **open point**: the first list mirrors the desktop set minus the app icon, so the decorative members
  (market, pet, IM, context) still mount in the backend; a later round may separate them
  (`notes/summary.md:33`). The row states the declaration is separate, not that the contents are minimal.

## The requirements this plan stated

Verbatim from `PRD.md`. The plan is deleted; every line below resolves at `6a7975b4`:
`git show 6a7975b4:.plan/03-12-2026/gateway-split/PRD.md`.

| id           | statement                                                                                                                                       | line         |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `REQ-F-F1-1` | 安裝會把命令登記到使用者的 PATH，且重複安裝不產生第二份登記。                                                                                   | `PRD.md:151` |
| `REQ-F-F1-2` | `uniterra --help` 與 `uniterra help <command>` 在不寫 home、不啟動程序的前提下，列出所有生命週期命令與用法，退出碼為 0。                        | `PRD.md:155` |
| `REQ-F-F1-3` | 未知命令以非零退出碼拒絕，列出最接近的合法命令，且不轉交給啟動器。                                                                              | `PRD.md:159` |
| `REQ-F-F2-1` | gateway 可以在沒有視窗的情況下啟動，服務 Web GUI 與 agent API，並在 loopback 上印出可用的網址。                                                 | `PRD.md:163` |
| `REQ-F-F2-2` | 同一個 home 同時最多一個 gateway；第二次啟動以 `already-running` 拒絕並指出既有位址。                                                           | `PRD.md:167` |
| `REQ-F-F3-1` | 停止會讓 gateway 在期限內 graceful 結束；程序不回應時升級為強制終止，並回報 `stop-forced`。                                                     | `PRD.md:171` |
| `REQ-F-F3-2` | 狀態與日誌只讀取現況：狀態不啟動 gateway、不寫 home；日誌不存在時說明尚未啟動過。                                                               | `PRD.md:175` |
| `REQ-F-F4-1` | 在連上 gateway 的模式下，desktop 不啟動自己的後端；關閉視窗不停止 gateway。沒有 gateway 時 desktop 可以維持內嵌模式，但必須先說出它正在那樣做。 | `PRD.md:179` |
| `REQ-F-F4-2` | 外部模式下無法代理的原生能力（至少檔案拖放、平台帳號內嵌、更新任務、離開前的工作檢查）必須以具名方式降級或拒絕，不得靜默假裝可用。              | `PRD.md:183` |
| `REQ-F-F5-1` | 裸命令仍進入 TUI，且不啟動 gateway；`uniterra tui` 與裸命令語意相同。                                                                           | `PRD.md:187` |
| `REQ-F-F6-1` | 更新只同步 home 的 bundled 清單與我方成員連結；不替換使用者自裝插件，不在 gateway 服務中時換掉它。                                              | `PRD.md:191` |
| `REQ-F-F7-1` | 容器 runner 能跑 Linux 可跑的全部流程模型、installer 與 gates；跑完不寫真實 home。                                                              | `PRD.md:195` |
| `REQ-A-C-1`  | gateway 是 manifest 宣告的 profile 加上我方 bundle；它的能力不來自修改 vendored dsh。                                                           | `PRD.md:201` |
| `REQ-A-C-2`  | gateway 狀態紀錄只有 gateway 寫；CLI 與前端只讀或要求刪除。                                                                                     | `PRD.md:207` |
| `REQ-A-C-3`  | 預設只綁 loopback；非 loopback 綁定需要使用者明示，且不因預設值意外發生。                                                                       | `PRD.md:213` |
| `REQ-A-C-4`  | 測試的每一個 boot 都使用隔離 home；真實 `~/.uniterra` 與 `~/.dsh` 的寫入次數為零。                                                              | `PRD.md:219` |
| `REQ-A-C-5`  | desktop 唯一的 vendored divergence 是「外部 gateway 模式」，且記錄在 `VENDOR.md`。                                                              | `PRD.md:225` |

## What the plan did not claim

- The Electron window itself was never observed under the agent sandbox (`sandbox initialization failed`),
  so the map can say the build loads `DesktopRemoteHost` and starts no second backend, not that a user saw a
  window attach (`notes/summary.md:44-46`).
- launchd registration was not exercised for real; the CLI writes and removes it only when
  `install --service` is asked, and this round never asked on a user machine.
- Windows is out of scope, as before (`PRD.md:267`, `N6`).
