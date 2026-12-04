# Working notes — uniterra-desktop-app

Companion to `PRD.md`. This file holds the owner's request verbatim, the closed decisions, the spike
evidence, and the technical approach. The PRD carries the business contract; this file carries the
implementation plan.

## 1. The request, in the owner's words

> 我想要
> 1. uniterra desktop啟動的時候不再顯示developer tool
> 2. uniterra desktop app的app名稱被描述為uniterra而非harness dev
> 3. uniterra desktop在第一次跑完uniterra desktop之後會成為獨立的desktop app，之後就算不在cli跑也能直接啟動，就像其他mac上的desktop app一樣。
> 請你閱讀相關代碼，並提供建議

> 1. 接受
> 2. stage 2
> 3. 他會自動起並且接入gateway
> 4. 後者

> 打包的部分，你直接在本地build應該就不需要簽名
> 1. 可以
> 2. gateway留著
> 3. 可以
> 4. 另外給install --app，但第一個也要自動打包。

> 按照你的建議，先把我們的實作計劃記錄一下

## 2. Closed decisions

| # | Decision | Value | Note |
| --- | --- | --- | --- |
| 1 | Vendor divergences | accepted | Edits to the vendored tree are allowed when ledgered in `VENDOR.md`. |
| 2 | Packaging path | Stage 2 | A real packaged application (electron-builder), not the development launcher. |
| 3 | Backend | the application starts it and attaches; it outlives the window | Gateway record stays single-writer. |
| 4 | Developer tools | strict | No tools window, no debugging port, no menu item, no shortcut. |
| 5 | Signing | local unsigned build | electron-builder's ad-hoc signature is enough; no Developer ID. |
| 6 | First-run trigger | first `uniterra desktop` auto-publishes, plus `install --app` | |
| 7 | Identity | name `uniterra`, identifier `com.uniterra.desktop` | Accepted from the recommendation. |
| 8 | URL schemes | `dsh` and `uniterra` | Corrects the earlier "uniterra only" recommendation; see the evidence below. |

## 3. Evidence (spike, 2026-12-04)

Environment: macOS on this machine; bundled runtime Node 24.21.0; Electron 44.7.0; pnpm 11.28.5.

Commands and results:

- `pnpm --filter @deepseek-ai/dsh-desktop exec tsx scripts/package-target.ts mac-arm64 --dir --unsigned --check`
  → `mac-arm64 would publish 0.2.2-rc.5; local configuration and toolchain valid, signing and notarization
  were not attempted`.
- The same command without `--check`, run inside the DSH file sandbox, failed at the `prepare:dsh` runtime
  smoke with `SIGABRT` (`Napi::Error` from `node-pty`). Cause: the sandbox has no pty devices
  (`python3 -c "pty.fork()"` → `OSError: out of pty devices`). Not a product defect.
- The same command outside the sandbox succeeded, including `runtime:smoke` (`pty: true`).
  - Warm run: 140 s (18:17:16 → 18:19:36).
  - Output: `apps/desktop/.desktop-build/targets/mac-arm64/unsigned-artifacts/mac-arm64/DeepSeek Harness.app`.
  - Size: 1.0 GB; `targets/mac-arm64` 2.2 GB; `downloads` 234 MB.
  - Signature: `Signature=adhoc`, `TeamIdentifier=not set`, notarization skipped.
  - Identity: `CFBundleIdentifier=com.deepseek.harness`, `CFBundleShortVersionString=0.2.2-rc.5`,
    `LSMinimumSystemVersion=13.0`.
  - Packaged mode confirmed: direct launch loads `Contents/Resources/app.asar/lib/main.js` (not the dev
    launcher).
  - The renderer cannot start inside the agent sandbox (`sandbox initialization failed: Operation not
    permitted`); a real desktop session is required for acceptance.
- LaunchServices collision: `open -n` on the un-branded build raised `/Applications/DeepSeek Harness.app`
  (same identifier). This is why the identifier must be product-owned.
- Default user data of the packaged build: `~/Library/Application Support/@deepseek-ai/dsh-desktop` (from
  the package name, not the bundle name) — must be branded.
- The sign-in completion link and the shell's deep-link handler are hardcoded `dsh://open`
  (`apps/desktop/src/main.ts:1497`, `apps/desktop/README.md:391`). Registering `uniterra` only would not
  bring the window forward.

## 4. Technical approach

### 4.1 Vendor divergences (each is a `VENDOR.md` row)

1. `apps/desktop/scripts/electron-builder-config.mjs` — `productName`, `appId`, `protocols` and the macOS
   icon from a brand source (environment), defaults unchanged. Published values: `uniterra`,
   `com.uniterra.desktop`, schemes `['dsh', 'uniterra']`, icon from the product's mark.
2. `apps/desktop/scripts/desktop-package-environment.mjs` — the unsigned local preset's identifier from
   the same brand source (today `localMacOSPackageEnvironment` hardcodes `com.deepseek.harness` at `:31`).
3. `apps/desktop/src/main.ts` — (a) `app.setName` and the product-home default before the first home read;
   (b) gateway record discovery (`<home>/gateway/state.json`) and ensure; (c) `webPreferences.devTools`
   false when packaged, `toggleDevTools`/F12 removed; (d) the About name from the brand source; (e) no
   upstream update channel.
4. `apps/desktop/src/` — the gateway-ensure unit (spawn the bundled `@deepseek-ai/dsh/lib/bin.js` with
   `--profile gateway --no-open --host 127.0.0.1 --port 0`, write `launch.json`
   (`packages/uniterra-gateway/src/index.js:73`), take `start.lock` (`bin/lib/gateway.mjs:68`), wait for the
   record).

`apps/desktop/scripts/development-app.ts` is **not** changed: the maintainer's development launch keeps
`Harness Dev.app`; it is not the product surface.

The ledger currently holds five divergence rows (`VENDOR.md:161`); the audit's expected count moves with the
ledger. `node scripts/check-vendor-audit.mjs` is the gate.

### 4.2 Product changes

- `packages/uniterra/src/publish.js` — run the vendored packaging entry
  (`apps/desktop/scripts/package-target.ts mac-arm64 --dir --unsigned`) through the environment's node and
  package manager, with the brand environment; failures leave no record.
- `packages/uniterra/src/app-record.js` — `<home>/desktop-app.json`
  (`{ schemaVersion, version, identifier, productName, appPath, publishedAt, packageRun }`), atomic write,
  validated read, modelled on `build-state.js`.
- `packages/uniterra/src/install-app.js` — copy the packaged application into `~/Applications/uniterra.app`
  (`ditto`), patch nothing (the brand is set at package time), `lsregister -f`, refuse a foreign bundle at
  the path, remove and unregister a legacy `Harness Dev.app`.
- `packages/uniterra/src/desktop.js:257` — the launch tail becomes: ensure published → ensure backend →
  open; the foreground `spawnSync` of `start:desktop` goes away.
- `packages/uniterra/src/repository.js` — the packaging entry, the output directory and the product name.
- `bin/uniterra` — `install --app` (publish without opening), `desktop` (ensure then open), `uninstall`
  (refuse while the backend runs or the application is open; remove the app, its registration and the app
  record; leave the home unless purged), `doctor` (one row), `update` (refuse while the application is
  open).
- `packages/uniterra-app-icon` — export the packaged icon path for the builder; keep the development-bundle
  staging for the maintainer's launch.

The existing source-build record (`<home>/uniterra/desktop-build.json`) stays: it decides whether the
vendored build must run; the new app record decides whether packaging must run.

### 4.3 Sequence

| Step | Work | Gate |
| --- | --- | --- |
| 0 | Spike (done) | packaging completes; packaged mode confirmed |
| 1 | Brand seam, shell startup (home, devtools, About, updater off), repackage | bundle name = identifier = menu = About = uniterra; no devtools; product home |
| 2 | Gateway ensure, record discovery, shared lock | cold open starts one backend; `status`/`stop` see it; second start refused/reused |
| 3 | Publish, install, launch path, records | first start publishes; later starts open; no rebuild |
| 4 | Lifecycle: `install --app`, uninstall, doctor, update refusal, legacy cleanup | uninstall leaves nothing; foreign app untouched |
| 5 | Verification and study/docs | gates, F6 (extended), manual acceptance |

### 4.4 Verification

```sh
node scripts/check-vendor-audit.mjs
node scripts/check-cli-lifecycle.mjs
node scripts/check-runtime-environment.mjs
node --test bin/lib/lifecycle.test.mjs
node testing/flows/F6.harness.mjs        # extended: publish, cold open, backend ensure
```

Manual acceptance (the real evidence): first start publishes into `~/Applications`; Dock/menu/About say
`uniterra`; no developer tools anywhere; quit the terminal and cold open from Spotlight; one backend and
`uniterra status` sees it; `uniterra stop` stops it; update refuses while open; uninstall removes the app,
its registration and its record; `/Applications/DeepSeek Harness.app` is untouched.

### 4.5 Known limitations

- `dsh://` is shared with the separately installed Harness application; LaunchServices decides which one a
  link raises. Accepted in D3.
- Packaging must run outside the DSH file sandbox (no pty); the product runs it from a normal terminal.
- The renderer cannot be observed inside the agent sandbox; a real desktop session is required.
- The first publish is minutes (140 s warm, 20 min cold budget) and leaves about 1 GB in Applications plus
  about 2.2 GB of build output.
- LaunchServices caches the old registration; replacing or renaming a bundle must unregister the old path.

## 5. Open items

None. Every question the four decision rounds left is closed by a decision above; D3 is marked vetoable in
the PRD because it corrects the recommendation the owner accepted.

## 6. Implementation record (2026-12-04, 0.24.0)

What shipped, and where it differs from the plan above.

### 6.1 Vendor divergences, as applied

| # | Divergence | Files | Note |
| --- | --- | --- | --- |
| 1 | Brand seam | `scripts/desktop-brand.mjs` (+`.d.mts`), `electron-builder-config.mjs`, `desktop-package-environment.mjs` | Identity from `DSH_DESKTOP_BRAND_*`; unset keeps upstream's value. The unsigned local preset takes its identifier from the brand instead of the hardcoded constant. |
| 2 | Bundle name | `package-target.ts`, `package-macos.ts`, `smoke-packaged-runtime.ts`, `verify-retained-desktop.ts` | The smoke and the notarization/retained lanes derive `uniterra.app` / `uniterra` from the brand; a name they cannot find was the first packaging failure. |
| 3 | Shell | `src/main.ts` | Product name and home constants; `DSH_HOME` defaults to `~/.uniterra`; `app.setName` + own `userData`; devTools, developer menu items and the F12 shortcut only when unpackaged; no update-check item when packaged; About name; both URL schemes; three backend owners. |
| 4 | Backend ensure | `src/remote-host.ts`, `src/gateway-ensure.ts` | The record reader/probe moved into `remote-host.ts` and are shared. The ensure unit takes the CLI's start lock (`gateway/start.lock`), writes the same `launch.json`, spawns the bundled `dsh` with `--profile gateway --no-open --host 127.0.0.1 --port 0` under `ELECTRON_RUN_AS_NODE`, and waits for the record. |

The ledger records 13 fenced exceptions, 8 divergence rows and 7 digests (`vendor/dsh-harness/VENDOR.md`).

### 6.2 Product changes, as applied

- `src/brand.js` — the name, identifier, home directory, schemes, installed bundle name, legacy names and the
  packaging environment. `check-cli-lifecycle.mjs` compares it with the shell and the packaging module.
- `src/app-record.js` — `<home>/uniterra/desktop-app.json`, schema 1, atomic, `shellDigest` included so a shell
  change without a version change still republishes.
- `src/bundle.js` — `Info.plist` facts through `plutil`, the executable path, and the shell digest.
- `src/publish.js` — `pnpm --filter @deepseek-ai/dsh-desktop exec tsx scripts/package-target.ts mac-arm64 --dir
  --unsigned` in the vendored root with the brand environment, then verification and the record. The script path
  is package-relative because `pnpm --filter … exec` starts in the package directory.
- `src/install-app.js` — `ditto` into `~/Applications/uniterra.app` through a staging rename, `lsregister -f`, the
  legacy `Harness Dev.app` removal (identifier-guarded), `lsregister -u` on removal, and the `pgrep` running check.
- `src/desktop.js` — `ensureApplication` (published → build → publish → install), `runDesktopVerb` (opens) and
  `runInstallAppVerb` (does not). `open` is resolved through `PATH` so a flow model can shim it.
- `src/index.js` — routes `desktop` and `install-app`.
- `bin/uniterra` — `install --app`, `uninstall` removing the app and its record, `update`/`uninstall` refusing
  `app-running`, two `doctor` rows, `help` text.
- `packages/uniterra-app-icon` — `assets()` service; the development-bundle staging (`stage.js`) is deleted.

### 6.3 Deviations from §4

- The development-bundle staging is **removed**, not kept: the product no longer launches a development bundle,
  so the staging had no consumer. The maintainer's `dev:desktop` never used the service.
- The record lives under `<home>/uniterra/`, beside the build record, not at the home root.
- `uniterra install --app` reaches the publish through a second inner word (`install-app`), because the profile
  row drops flags after `desktop`.
- `install-app` is also what the app's first launch does *not* use: `desktop` publishes automatically, as decided.

### 6.4 Verification performed

- Packaging: `uniterra install --app` on the real home published `uniterra.app` (identifier `com.uniterra.desktop`,
  `CFBundleName`/`CFBundleDisplayName` `uniterra`, URL schemes `dsh`+`uniterra`, the product's `.icns`/`.png` by
  SHA-256, ad-hoc signature), installed it in `~/Applications`, registered it with LaunchServices, and recorded it.
- Second run: `uniterra desktop` (with a PATH `open` shim) reported "using it without packaging", "using it",
  "opened …", exit 0 — no build, no packaging, no copy.
- Backend attach: the packaged host chain (`EnsuredGatewayHost` + `ensureGateway` against the installed app's
  `Contents/MacOS/uniterra` and `app.asar/dsh/.../bin.js`) attached to the running gateway (14 injections) and
  left it running.
- Backend start: the packaged `dsh` CLI runs from inside the asar under `ELECTRON_RUN_AS_NODE`
  (`--version` → 0.2.2-rc.5; `existsSync` sees asar paths); a bare boot of the gateway profile from that entry
  reached `dsh web: http://…` on a scratch home, which then refused with `environment-broken` because the record's
  absolute paths named the real home — the isolation rule, not a defect.
- Gates: `check-cli-lifecycle` (exit 0, new brand rule), `check-runtime-environment` (exit 0),
  `bin/lib/lifecycle.test.mjs` (6 pass), `packages/uniterra/src/*.test.mjs` (6 pass),
  `packages/uniterra-app-icon/src/assets.test.mjs` (1 pass).

- Flow models: `node testing/flows/F6.harness.mjs` exit 0 (16 machines, 25 boots, 38 PTEST / 13 NTEST, 6 cells,
  8 gate cells, ~460 s). `node testing/flows/F5.harness.mjs` is red on this machine for an environmental reason:
  its shell cells run the checkout's own `bin/uniterra`, whose `prepareHome` relinks the machine's copied own
  bundles to this checkout (the product's install-takeover rule), so the verb finds a checkout and starts a real
  build instead of refusing; with the `dsh` on PATH (a stale global `@uniterra-solutions/uniterra@0.21.0`) the
  startup check refuses first. Both conditions were true before this change.
- `check-vendor-audit` cannot run on this checkout: the tree is installed and built, and read 0 refuses that by
  name (the ledger's own rule). Its ledger arithmetic was verified independently (13 entries, 8 rows, 7 digests,
  table paths equal block paths).

### 6.5 A defect the flow model found, and its fix

`packages/uniterra/src/index.js` read `ctx.get('uniterraRuntime')` and `ctx.get('uniterraAppIcon')` at apply
time. The launcher mounts plugin rows concurrently, so a boot could observe both absent and the verb refused a
home whose environment was in fact provisioned (`environment-not-configured`). It was intermittent on the real
profile and deterministic in the bench. The row now declares `inject = ['uniterraRuntime', 'uniterraAppIcon']`,
so the loader mounts it only once both exist; the `ctx.get` guards stay as defensive code, and the no-service
sentence is unreachable in a real boot because the profile's startup check already refuses a start whose
declared members did not load. The `ready` rejection arm (B13) stays reachable and keeps its sentence.

The flow model then found a second face of the same defect: a profile whose `uniterra-app-icon` bundle failed to
import left the row unmounted (the loader's `dsh: warning: … did not activate`, no verb output), so the artwork
refusal could not fire for a missing bundle. The final shape keeps both services required — a runtime-only
declaration reintroduces the race for the artwork, and Cordis has no `{ required, optional }` form
(`vendor/cordis/src/registry.ts:24`, `fiber.ts:621`: every declared service is required) — and makes the
refusal reachable where the service does exist: `publishApplication` now checks that the two artwork paths are
readable files before the packaging run and refuses `app-icon-unavailable: the app-icon service names no
readable <name> (<path>)`. A bundle that fails to import is the loader's own report and the startup check's
territory; a mounted service that cannot produce its mark is refused by name.

### 6.5.1 The flow models after the change

- `testing/flows/F6.*` was rewritten as the publication/installation/open model: 16 machines, 25 boots, 6 cells,
  8 gate cells, 38 PTEST and 13 NTEST rows; the run takes about 7.7 minutes and passed (`exit 0`). It found both
  faces of the service race and the artwork-refusal gap; its unplaced branches are listed in `U7`–`U22` (the real
  electron-builder run, a rendered window, the signature, the other record verdicts, `ditto`/`lsregister`/record
  failures, the interrupted install, the CLI's own `--app` route, and so on).
- `testing/flows/F5.*` was updated for the verb's new closing sentence (`No application was published` replaces
  `No desktop window was opened`); the shell-word mapping it judges is unchanged.

### 6.6 Not done in this change

- F6 (`testing/flows/F6.*`) and the studies are being rewritten as a delta; the flow model still describes the
  build/launch verb until that lands.
- The decision register and the era file: this plan stays in `.plan/` until it is archived (`pdd-archive`), which
  is where `D061`–`D071` are assigned.
- The user's acceptance items that need a real desktop session: Spotlight cold open, no developer tools visible,
  the gateway seen by `uniterra status` after an app-started launch, update refused while the app is open,
  uninstall with the app open, and `/Applications/DeepSeek Harness.app` untouched.
