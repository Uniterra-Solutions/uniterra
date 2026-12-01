# E6 — the two profiles are corrected to what actually boots

- **date**: 2026-12-01
- **before**: own bundles were `file:` dependencies of the generated profile, and the desktop profile was
  `uniterra-desktop`, a name no caller booted
- **after**: own bundles resolve through the installer's symlinks and only third-party members stay dependencies;
  the desktop profile is `desktop`, the name the Electron application boots, and it selects the web surface
- **driven by**: `D019` `D020`
- **evidence**: `AMENDMENTS.md:130-140`
- **cost accepted**: six third-party members remain removable on the market — "一個**已知且接受的殘餘**"
  (`AMENDMENTS.md:138`), accepted by the owner later as `D025`

## Decisions

### D019 — the desktop profile is named `desktop` and selects the web surface

- **date**: 2026-12-01
- **subject**: `desktop-profile-name`
- **status**: accepted
- **decided**: the desktop path's profile is named `desktop` — the name the official Electron app boots — and
  selects `@deepseek-ai/dsh-web-app`; the terminal profile `uniterra` selects no web surface.
- **rejected**: keep the generated name `uniterra-desktop` — the upstream desktop app hard-codes
  `~/.dsh/profiles/desktop`, so that profile had no caller, the desktop saw none of our bundled members, and
  neither profile gave the manager's client half a surface to render.
- **because**: "上游桌面應用寫死 boot `~/.dsh/profiles/desktop`（`apps/desktop/src/paths.ts:19`），而我們生成的
  是 `uniterra-desktop`——那個 profile 沒有任何呼叫者，桌面應用也看不到我們的 bundled 成員。" — `AMENDMENTS.md:132`
- **source**: `AMENDMENTS.md:130-134` (A12, part one)
- **commit**: `869b58ac`
- **eras**: E6

### D020 — own bundles leave `dependencies` and resolve through installer symlinks

- **date**: 2026-12-01
- **subject**: `own-bundle-resolution`
- **status**: accepted
- **decided**: own bundles are no longer written into the profile's `dependencies`; resolution is carried by the
  installer's symlinks, rebuilt before every handover; only the six third-party members remain dependencies, and
  their exposure on the market is an accepted residual.
- **rejected**: keep own members as `file:` dependencies (the earlier fix) — the market's Installed tab lists every
  `dependencies` entry, so our own five became removable objects there and the no-control requirement failed on that
  surface.
- **because**: "A6 把 own 成員寫成 `file:` 依賴，正好把我們自己的五個（校驗、管理器、CLI、兩個技能）送進那個
  清單——`REQ-F-F1-2` 在那個表面因此不成立。" — `AMENDMENTS.md:136`
- **supersedes**: two earlier statements with no ids — that the `file:` dependency is the durable form
  (`AMENDMENTS.md:83`, `AMENDMENTS.md:112`). Both were held as the design, then replaced here; no edge is drawn
  because neither carried a record id.
- **source**: `AMENDMENTS.md:134-138` (A12, part two)
- **commit**: `869b58ac`
- **eras**: E6
