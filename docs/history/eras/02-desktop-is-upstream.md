# E2 — the desktop is the official upstream app, macOS only

- **date**: 2026-12-01
- **before**: the plan was going to adopt an external desktop plugin (`anywhere-labs/dsh-desktop`) with its own
  market and a second runtime pin
- **after**: the desktop is the official `@deepseek-ai/dsh-desktop` packaging, it is not a bundled plugin, and only
  macOS is supported
- **driven by**: `D001` `D002` `D009`
- **evidence**: `notes/qa.md:110-118` (附記 2–3), `PRD.md:270-271`, `PRD.md:278`

## Decisions

### D001 — the desktop is the official upstream app, not our own shell

- **date**: 2026-12-01
- **subject**: `desktop-packaging`
- **status**: accepted
- **decided**: the desktop application is shipped as the official `@deepseek-ai/dsh-desktop` packaging; we do not
  build our own shell.
- **rejected**: a self-made Tauri shell — the user would have to install a Rust toolchain, and we would carry
  WebKit-vs-Chromium interface differences forever.
- **because**: "自製 Tauri 殼——使用者本機要裝 Rust 工具鏈，且 WebKit 與 Chromium 的介面差異要長期自行承擔。"
  — `PRD.md:270`
- **source**: `PRD.md:270`; the user's words (`notes/qa.md:117`, 附記 3)
- **commit**: `869b58ac`
- **eras**: E2

### D002 — the desktop is not a bundled plugin, and no external desktop plugin is adopted

- **date**: 2026-12-01
- **subject**: `external-desktop-plugin`
- **status**: accepted
- **decided**: the desktop does not exist as a bundled plugin, and no external desktop plugin is adopted.
- **rejected**: adopting the external desktop plugin (`anywhere-labs/dsh-desktop`) — it brings its own second market
  and a second runtime pin, colliding directly with the version lock and with "the market does not list bundled".
- **because**: "收編外部桌面插件——它自帶第二個市場與另一條版本的執行時，與本文件的版本鎖定與「市場不列
  bundled」直接衝突。" — `PRD.md:271`
- **supersedes**: the addendum-2 choice of `anywhere-labs/dsh-desktop` (`notes/qa.md:113`), which carried no id —
  recorded here rather than drawn as an edge, because there is no older record to point at
- **source**: `PRD.md:271`; `notes/qa.md:117-118`
- **commit**: `869b58ac`
- **eras**: E2

### D009 — the desktop supports macOS only in this version

- **date**: 2026-12-01
- **subject**: `desktop-macos-only`
- **status**: accepted
- **decided**: only macOS is in scope for the desktop application this version.
- **rejected**: supporting Windows too — the build and signing surface doubles, and all first-version users are on
  macOS.
- **because**: "同步支援 Windows——建置與簽章的面積翻倍，而第一版的使用者全在 macOS。" — `PRD.md:278`
- **source**: `PRD.md:278`; the user's words (`notes/qa.md:69`, Q11)
- **commit**: `869b58ac`
- **eras**: E2
