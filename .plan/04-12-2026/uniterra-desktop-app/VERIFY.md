# VERIFY — the published uniterra application: publish, cold open, backend, identity, update, removal

| Field | Value |
| --- | --- |
| Requirements from | `.plan/04-12-2026/uniterra-desktop-app/PRD.md` §6 — 12 functional (`REQ-F-*`) and 6 architectural (`REQ-A-*`) requirements |
| Code under test | working tree at `4a96554c343fcfc640d73d160463e300eaba8c78` + 70 changed/untracked paths (product 0.24.0; vendored shell rebuilt at `dsh-v0.2.2-rc.5`; the repair adds `bin/lib/update.mjs` and three unit-test files) |
| Environment | macOS 27.2.1 (26B131), arm64; installed `~/Applications/uniterra.app` (`com.uniterra.desktop`, shell 0.2.2-rc.5) published 2026-12-03T18:52Z; product home `~/.uniterra` (delivery 0.23.4, provisioned node 24.21.0); the separately installed `/Applications/DeepSeek Harness.app` with its own `~/.dsh`; host node 26.14.0. Runs 2026-12-04 23:39–23:52 HKT. No accessibility permission for `System Events` (screen capture and `CGWindowList` available). |
| Verdict | `pass with gaps` — 17 satisfied, 1 unverifiable (the destructive half of uninstall was not executed). The two violations found on 2026-12-04 (update replacement; the CLI's `open` under an inherited `ELECTRON_RUN_AS_NODE`) and the latent app-side update feed were repaired, unit-tested and re-exercised on the same machine; see *Repair after verification*. |

Evidence: `evidence/observations.txt` (raw commands and outputs, §18 for the repair), `evidence/F6-summary.txt`
(the first run's tail), `evidence/F6-after-repair.txt`, `evidence/welcome-window.png`, `evidence/workspace-window.png`,
`evidence/cold-open-desktop.png`; arrays in the gitignored `testing/generated/F6.ptest.json`
and `F6.ntest.json`.

## Requirements

### R1 REQ-F-PUBLISH-1 — the first desktop start leaves an installed application that opens without a terminal

| Field | Value |
| --- | --- |
| Claim | For every machine with the product installed and no current publication recorded, the first desktop start leaves exactly one application at the owner's canonical path, registered, named uniterra, openable without a terminal; a failed step installs nothing and leaves no record a later run trusts. |
| Space | Publication state: absent / current / stale-shell / other-publication / app-gone / unreadable / foreign-product (7). Route: `desktop` vs `install-app` (2). Failure point: build / package / icon / no-checkout (4). Install copy: absent / current / foreign (3). |
| Dropped | The real electron-builder run and signature (F6 `U7`, `U9`); the four untested `judgeAppState` answers (`U11`); the first-start trigger on a clean real home (the real publish here ran through `install --app`, the same `ensureApplication` path). |
| Oracle | PRD §3 publish row and §4 F1; `packages/uniterra/src/brand.js` for name and identifier; SHA-256 of the two artwork files; `shellDigest` against `vendor/dsh-harness/apps/desktop/lib/main.js`; LaunchServices registration. |
| Cases | `node testing/flows/F6.harness.mjs` (16 machines, 25 boots, 38 PTEST + 13 NTEST, exit 0) — D2 (unpublished × packaged → build, package, verify, record, install, open), G4 (published but not installed), G5 (copy from another publication), G6 (foreign bundle), G8 (`install-app`), all pass; real `uniterra install --app` (1.96 s, exit 0) and the cold open of R3. |
| Observed | Record `<home>/uniterra/desktop-app.json` schema 1: `productName uniterra`, `identifier com.uniterra.desktop`, `version 0.2.2-rc.5`, `shellDigest dc2fed…df780` equal to the built `lib/main.js`; `appPath` exists; installed at `~/Applications/uniterra.app` (1.0 GB); `doctor` reports the app and the record; LaunchServices registers `uniterra` with `dsh:`/`uniterra:`. |
| Verdict | `satisfied` — the application the first publish produces exists, is registered and opens without a terminal; the trigger was exercised by F6's D2 and by the real `install --app`, not by a clean-home real `desktop`. |

### R2 REQ-F-PUBLISH-2 — a later start opens the application without building or packaging again

| Field | Value |
| --- | --- |
| Claim | Once the record names a current shell and the copy at the canonical path, every desktop start opens it without running the build or the packaging command. |
| Space | Environment: the owner's login shell, and a shell that inherits `ELECTRON_RUN_AS_NODE=1` (2/2 after the repair). Application: closed, running (2). Route: `desktop`, `install-app` (2). |
| Dropped | A LaunchServices refusal of the bundle (`U14`); a second instance (only activation of a running app was observed). |
| Oracle | The verb's own lines (`using it without packaging`, `opened`), the process table, the connection to the gateway, F6's D1/G4/G5 boot B, and the elapsed time (a warm publish is 140 s; the observed starts were seconds). |
| Cases | `uniterra desktop` (owner shell): 1.621 s, `using it without packaging` → `opened`, exit 0, one instance; `install --app`: 1.959 s, same skip, exit 0; F6 D1 boot A (`published-machine-skips-packaging`, `opens-the-installed-copy`) and G4/G5 boot B pass. **Before the repair**: `uniterra desktop` with `ELECTRON_RUN_AS_NODE=1` inherited → exit 0, `opened …`, zero instances. **After the repair** (`packages/uniterra/src/desktop.test.mjs`, 4 tests): the same command from the same shell → exit 0, one instance (pid 20532), connections to the gateway. |
| Observed | The no-rebuild claim held before and after the repair (1.6–2.0 s, no build, no packaging). Before the repair, the launch inherited the CLI's environment: with `ELECTRON_RUN_AS_NODE=1` the packaged binary ran as plain Node, reported `opened` and exited, so no window appeared. The repair passes `runtime.environment()` to `openApplication` (`packages/uniterra/src/desktop.js:367`), and that launch removes `ELECTRON_*`, `NODE_OPTIONS` and `NODE_PATH` before `open` runs (`:167–:207`); the environment is therefore the environment service's, never this process's. `scripts/check-runtime-environment.mjs` now passes with the launch seam in place. |
| Verdict | `satisfied` after the repair — both environment classes open the application; the pre-repair counterexample (exit 0, zero instances) is kept in the record. |

### R3 REQ-F-COLD-1 — a cold open from Finder/Dock/Spotlight resolves the product home and reaches a workspace

| Field | Value |
| --- | --- |
| Claim | A launch with no terminal and no `DSH_HOME` resolves `~/.uniterra`, never `~/.dsh`, does not exit at startup, and reaches the workspace. |
| Space | Backend: healthy, absent (2). Launch: through LaunchServices only (1). Home variable: unset (1); explicit `DSH_HOME` observed separately as an out-of-scope probe. |
| Dropped | Spotlight indexing (the LaunchServices request is the same path); a home that was never prepared (see residual risk D-6). |
| Oracle | The gateway record's origin, the app's TCP connections, `CGWindowList` windows and captures, and `~/.dsh` mtimes. |
| Cases | Two real launches with `env -u ELECTRON_RUN_AS_NODE -u DSH_HOME open -n …`. Attach: connections to `127.0.0.1:63159`, gateway record mtime unchanged; windows 22309 (`DeepSeek Harness`, 600×700) and 22308 (`DS Bot`, 1280×820 — the workspace); `evidence/workspace-window.png`. Start: connections to `127.0.0.1:60803`, its own record; workspace window present. |
| Observed | The application resolved `~/.uniterra` (the record's `home` and the origin it dialled), created `~/Library/Application Support/uniterra` and `~/Library/Logs/uniterra`, left `~/.dsh` untouched, stayed alive, and rendered both the welcome window and the workspace window. |
| Verdict | `satisfied` — cold open attaches or starts a backend for its own home and reaches the workspace. |

### R4 REQ-F-COLD-2 — no healthy backend → exactly one is started; healthy → attach, no second

| Field | Value |
| --- | --- |
| Claim | A launch with no healthy backend starts one under the home's record and start lock before the workspace; a healthy one is attached and no second is started. |
| Space | Backend: healthy, absent (2). Boundary: a start in progress (another starter holds the lock) and a stale record — dropped (`U8` territory). |
| Oracle | The gateway record (`pid`, `origin`, `version`), the process table, the app's connections, and `uniterra status` reporting the same pid and origin. |
| Cases | Attach: state pid 47979, mtime unchanged; no second `--profile gateway` process; the CLI's `status` reported 47979. Start: `uniterra stop` → no record; launch → `state.json` after 6 s, pid 14581, origin 60803, from `app.asar/dsh/…/bin.js --profile gateway`; `launch.json` consumed; `uniterra status` reported 14581 / 60803; app connections to 60803. |
| Observed | One backend in each case; the app-started backend is visible to the CLI with the same pid and origin; no second gateway process existed. |
| Verdict | `satisfied`. |

### R5 REQ-F-BACKEND-1 — the backend outlives the application; the CLI's stop stops the same one

| Field | Value |
| --- | --- |
| Claim | Closing/ending the application leaves the backend running, and `uniterra stop` stops the backend the window used. |
| Space | Termination: window close (dropped — no accessibility and the app is not scriptable), process kill (used), application quit (not used). Starter: CLI, application (2). |
| Dropped | A window close that hides the window; a backend that dies while the window is open. |
| Oracle | The record's pid before and after termination, `uniterra status`, and `uniterra stop` exit code. |
| Cases | Kill the app (13192; 14538): `status` still reports 47979 / 14581 running. `uniterra stop` after the app-started 14581: `gateway stopped`, exit 0, record removed; `start` restored one at 60953. |
| Observed | The backend survived `SIGKILL` of the application in both launches; the CLI's stop stopped the application-started backend. |
| Verdict | `satisfied` — the stronger termination (kill) is evidence for the window-close claim; the window-close gesture itself was not automated. |

### R6 REQ-F-DEVTOOLS-1 — no developer tools in the published application

| Field | Value |
| --- | --- |
| Claim | The packaged application offers no tools window at launch, no debugging port, no menu command and no keyboard shortcut that opens one. |
| Space | Surfaces: windows, ports, menu items, accelerators (4/4). |
| Dropped | Opening a menu and reading its items through the accessibility API (no permission); the sources and the gating predicate were read instead. |
| Oracle | `CGWindowList` on the running app, the process command line, listening sockets, and the menu construction in `vendor/dsh-harness/apps/desktop/src/main.ts`. |
| Cases | Running app 13192: two content windows (welcome, workspace), no DevTools window; `ps` shows no `--remote-debugging-port`; `lsof … -sTCP:LISTEN` empty. Walk: `main.ts:316` `devTools: !app.isPackaged`; `main.ts:1242–1250` `developerItems()` returns `[]` when packaged (no reload, no host restart, no toggle); `main.ts:1273` `developerShortcuts` is `[]` when packaged (the hidden F12 alias included). |
| Observed | No tools window, port or listening socket; the two developer menu groups are empty in a packaged build. |
| Verdict | `satisfied`. |

### R7 REQ-F-IDENTITY-1 — named uniterra, its own mark, identifier, user-data; never the other application

| Field | Value |
| --- | --- |
| Claim | The published application is named uniterra, carries the product's mark, has its own identifier and user-data location, and is never registered as nor opens the separately installed Harness. |
| Space | Identity: bundle name/display name, identifier, icon, userData, registration, About name (6/6). |
| Dropped | The About panel was read from the code (`setAboutPanelOptions`), not opened through the menu (no accessibility); the window title is the page's title, out of scope (N3). |
| Oracle | `Info.plist`, `/usr/libexec/PlistBuddy`, `lsregister -dump`, SHA-256 of the two artwork files, the created userData/logs directories, `lsappinfo`, and the menu/About construction. |
| Cases | Plist: `CFBundleName`/`CFBundleDisplayName` `uniterra`, identifier `com.uniterra.desktop`, URL types `dsh`+`uniterra`, `CFBundleIconFile`; artwork byte-identical to `packages/uniterra-app-icon/assets/`; `lsregister` rows show the name `uniterra` and the two schemes; `~/Library/Application Support/uniterra` and `~/Library/Logs/uniterra` created; cold open did not raise the Harness; deep links raised the uniterra instance (R8). |
| Observed | All six identity surfaces read uniterra / com.uniterra.desktop; the application opened its own userData; the other application stayed out of the launch. Caveat: the window titles and the welcome page still read `DeepSeek Harness` (N3), and About reports `app.getVersion()` = 0.2.2-rc.5, not the product's 0.24.0 (D-3). |
| Verdict | `satisfied` for the requirement's surfaces; the version and in-app strings are recorded gaps. |

### R8 REQ-F-IDENTITY-2 — both deep links bring the product's window forward

| Field | Value |
| --- | --- |
| Claim | `uniterra://open` and the sign-in completion link `dsh://open` each raise the product's window. |
| Space | Schemes: 2/2. |
| Dropped | The browser's system-level arbitration between two registered `dsh` handlers (D3 leaves it to the system). |
| Oracle | `lsappinfo front` after each request, resolved against `lsappinfo list` (ASN → bundle). |
| Cases | `open "uniterra://open"` → front `ASN:0x0-0xb773768`; `open "dsh://open"` → the same ASN; `lsappinfo list` names that ASN the `uniterra` instance (`com.uniterra.desktop`, pid 13192). |
| Observed | Both links were answered by the product's instance; on this machine the product won the `dsh` arbitration. |
| Verdict | `satisfied`. |

### R9 REQ-F-UPDATE-1 — an update refuses while open, then replaces the application

| Field | Value |
| --- | --- |
| Claim | `uniterra update` refuses while the published application is open, naming why; once it is closed the update replaces the application and leaves no second copy. |
| Space | Refusal: 1/1 executed. Replacement: executed through the same `install-app` path the first publication uses (1/1); a version-changing repackage was not run (no newer version available). |
| Dropped | A replacement that repackages a changed shell; the no-second-copy invariant after it. |
| Oracle | The command's output and exit code; the order of the steps, pinned by `bin/lib/update.test.mjs`; the profile's `install-app` verb's own lines for the replacement. |
| Cases | Refusal (before and after the repair): app open → exit 1, `uniterra: app-running: …` + hint. Replacement (after the repair): app closed, gateway running → `uniterra update` restarted the gateway, ran the profile's `install-app` verb (`using it without packaging`, `using it`, `installed …`), printed `the desktop application was replaced from this delivery` and `home is in line with this delivery`, exit 0; `status` showed the restarted gateway. `bin/lib/update.test.mjs` pins the order (stop → prepare → start → refresh), the record-absent skip, the failure arm and the refusal order. |
| Observed | Before the repair the command never touched the application. After the repair, `commandUpdate` delegates to `bin/lib/update.mjs`: when `<home>/uniterra/desktop-app.json` is readable, update runs the same `install-app` verb the CLI's `install --app` uses, after the home sync and the gateway restart; a failed refresh is `app-update-failed` and names `uniterra install --app`. The first publication still belongs to the first desktop start. |
| Verdict | `satisfied` after the repair — the refusal holds and the replacement is implemented and executed; a repackage under a changed shell remains the publish/install path already exercised. |

### R10 REQ-F-UPDATE-2 — no upstream Harness update channel

| Field | Value |
| --- | --- |
| Claim | The published application never checks or installs an update from an upstream Harness channel. |
| Space | Feed file present/absent (1/1 absent); menu item present/absent (1/1 absent); packaged channel value (latent). |
| Dropped | None after the repair: a bundle that carries a feed is refused at publication (`app-update-feed`). |
| Oracle | The absence of `Contents/Resources/app-update.yml`, the coordinator's `enabled()` predicate, and the menu construction. |
| Cases | `app-update.yml` absent → `enabled()` (`app.isPackaged && existsSync(app-update.yml)`) false → `check()` raises `desktop update: this application has no packaged update source`, caught by `automaticCheck()`; the "check for updates" menu item is omitted when packaged (`main.ts:1246–1250`). |
| Observed | No feed file, no check request and no menu item. The packaged manifest still names a channel, so the repair makes the invariant explicit: `judgePackagedBundle` refuses any packaged bundle carrying `Contents/Resources/app-update.yml` (`app-update-feed`; `packages/uniterra/src/publish.js:148`), and `packages/uniterra/src/publish.test.mjs` pins it. No packaging run can give the application an updater this product does not own. |
| Verdict | `satisfied` — the artifact has no feed, the menu offers no check, and the repair refuses a future feed at publication. |

### R11 REQ-F-UNINSTALL-1 — refusals, removal and data survival

| Field | Value |
| --- | --- |
| Claim | Uninstall refuses while the backend runs, and otherwise removes the published application, its registration and its record, leaving data unless purged; an application the product did not publish is never removed. |
| Space | Refusal: app open (1/1), gateway running (1/1); removal: 1 case not executed (destructive); foreign application: F6 G6 covers the install-side refusal, not the uninstall-side identifier guard. |
| Dropped | The removal and the data-survival observation; they would remove the user's installed application and record. |
| Oracle | The refusal output and exit code; the removal steps and their guards were walked. |
| Cases | With the app open: `app-running` + hint, exit 1, app and record untouched. With the app closed and the gateway running: `gateway-running` + hint, exit 1, app and record untouched. Walk: `bin/uniterra:345–380` → `unregister` (CLI and completions) → `removeApplication` (identifier-guarded, `lsregister -u`) → `removeLegacyApplications` → `removeAppRecord` → `--purge` guarded against `/` and `$HOME`, removing the home and delivery trees only. |
| Observed | Both refusals hold and leave everything in place. The removal path is implemented but was not executed. |
| Verdict | `unverifiable` — the destructive half (removal, registration, record, data survival) has no executed case; the refusal half is satisfied. |

### R12 REQ-F-REFUSAL-1 — one named sentence, no state a later run trusts

| Field | Value |
| --- | --- |
| Claim | Every refused publish, launch or backend step prints one named sentence saying what failed and that nothing was opened, and leaves no state a later run would trust. |
| Space | Refusals: app-running (update, uninstall), gateway-running (uninstall), build-failed, package-failed, icon-unavailable, foreign-application, no-checkout, environment-broken, open-failed (9 classes, 10 cases). |
| Dropped | The app's own fatal-recovery dialog (a rendered dialog, not a terminal sentence); the interrupted start with an explicit `DSH_HOME` (the process was killed mid-wait, not a completed refusal). |
| Oracle | The printed line and the exit code; F6's expected sentence and record state per cell. |
| Cases | Real: update/uninstall `app-running`, uninstall `gateway-running` — one named line plus hint, exit 1, nothing changed. F6: D3/D4/D6 and gate cells G3/G6/G7 each name the failure (`build-failed`, `package-failed`, `app-icon-unavailable`, `foreign-application`, `no-checkout`, `environment-broken`) and D3/D4/D6 leave no application record (`desktopApp.record.kind = absent`); G6 leaves the foreign bundle in place (`Nothing was replaced.`). |
| Observed | Every exercised refusal has a named sentence; the publish refusals leave no record the verb would trust; the foreign bundle is untouched. |
| Verdict | `satisfied`. |

### R13 REQ-A-C-1 — one vendored packaging entry, no second implementation

| Field | Value |
| --- | --- |
| Claim | The published application is produced by the same vendored build and packaging entry the installation owns; no product code contains a second packaging implementation. |
| Space | Product packaging call sites, bundler imports, and the vendored entry (3/3). |
| Dropped | Whether the real electron-builder run succeeds (F6 U7). |
| Oracle | `check-cli-lifecycle` (one installer path, one packaging entry) and a walk of the product's references. |
| Cases | `node scripts/check-cli-lifecycle.mjs` exit 0; the only packaging reference in product code is `scripts/package-target.ts` (`packages/uniterra/src/repository.js:41`), invoked through `pnpm --filter … exec tsx`; no product file imports electron-builder or a packager; F6's stand-in confirms the command, cwd, interpreter and brand environment the verb passes. |
| Observed | One packaging entry, reached by the verb; nothing else in `packages/` packages the application. |
| Verdict | `satisfied`. |

### R14 REQ-A-C-2 — every vendored change ledgered, audit passes

| Field | Value |
| --- | --- |
| Claim | Every modification to the vendored tree is recorded in the ledger with its hash, and the vendor audit passes with the divergence count this change adds. |
| Space | Ledger rows, fenced exceptions, digests, audit reads 0–6 (7/7). |
| Dropped | Running the audit in the installed tree (the ledger's read 0 refuses `node_modules/`/`.dsh-build/` by name). |
| Oracle | The audit itself on a source-only copy, plus an independent digest recomputation. |
| Cases | `git worktree add --detach … HEAD` + the 15 changed vendor paths, then `node scripts/check-vendor-audit.mjs`: PASS — 13 fenced exceptions, 8 divergence rows, 7 digests, pin `dsh-v0.2.2-rc.5`, archive SHA-256, reads 0–6 all pass, including the one-line `package.json` change and the 30 upstream `AGENTS.md` files. |
| Observed | The current tree differs from upstream in exactly the recorded 13 files; the ledger's arithmetic and the audit agree. |
| Verdict | `satisfied`. |

### R15 REQ-A-C-3 — one backend per home, one writer, one start lock

| Field | Value |
| --- | --- |
| Claim | For one product home there is at most one running backend, its record has exactly one writer, and every starter takes the same start lock. |
| Space | Starters: CLI, application (2/2); writer: gateway bundle (1/1); lock: shared (1/1). |
| Dropped | Two starters racing simultaneously (the unit suite covers the lock; the real runs were sequential). |
| Oracle | `check-cli-lifecycle`'s writer rule, `bin/lib/lifecycle.test.mjs`, the start lock path, the record's pid, and the process table. |
| Cases | Gate exit 0 (one state writer, one registration); 13 unit tests pass (including the lock/record cases); real: the CLI start (15178) and the app start (14581) each wrote `launch.json` and took `gateway/start.lock`; the record was written only by the gateway bundle (`packages/uniterra-gateway/src/index.js:122`); at no point were two `--profile gateway` processes alive for the home. |
| Observed | Both starters use the same lock and launch fact; the record has one writer; one backend at a time. |
| Verdict | `satisfied`. |

### R16 REQ-A-C-4 — the application and CLI resolve the same product home

| Field | Value |
| --- | --- |
| Claim | With the product home unset, the application resolves `~/.uniterra`, the same home the CLI resolves, and never the independently installed Harness's home. |
| Space | Home variable: unset (1/1); explicit override observed (1, out of the violation's scope). |
| Dropped | A cold launch from a shell whose environment carries `DSH_HOME` (the explicit override is by design; see D-8). |
| Oracle | `check-cli-lifecycle`'s home rule; the gateway record's `home`; `~/.dsh` mtimes. |
| Cases | Clean launch (no `DSH_HOME`): the app attached to/started under `~/.uniterra` (record `home`), while `~/.dsh` was untouched. CLI with `DSH_HOME` unset reports `home: /Users/tszkinlai/.uniterra`. Gate exit 0 (`the product home`). An explicit `DSH_HOME=~/.dsh` launch was observed writing its launch fact into `~/.dsh/gateway` — the documented explicit-override behaviour, not the unset case the requirement names. |
| Observed | The default resolution agrees between the app and the CLI and is the product's home. |
| Verdict | `satisfied` (explicit-override caveat recorded). |

### R17 REQ-A-C-5 — one brand source; no second hardcoded product name

| Field | Value |
| --- | --- |
| Claim | The application's name, identifier, mark and schemes agree everywhere they are read, and no upstream name is hardcoded on the published path. |
| Space | Surfaces: bundle name, menu, About, icon, schemes (5/5); brand declarations: `packages/uniterra/src/brand.js` and the shell's `PRODUCT_NAME`/home, pinned by the gate. |
| Dropped | The window title (page-provided, N3). |
| Oracle | The gate (and its refusal under an injected violation), the bundle facts, the registration, and the About/menu construction. |
| Cases | `check-cli-lifecycle` exit 0; injected `PRODUCT_NAME = 'harness'` in `brand.js` → `brand-identity` FAIL (1 violation), restored → exit 0; bundle/menu/About all read `uniterra`; no product-name literal appears in the packaging scripts (they read `DSH_DESKTOP_BRAND_*`), which the gate also checks. |
| Observed | Every surface agrees; the gate reddens on a divergent brand. Structural note: the brand is declared twice (product `brand.js`, vendored shell constant) because the shell may not import product code; the gate pins the two declarations to each other rather than collapsing them. |
| Verdict | `satisfied`. |

### R18 REQ-A-J-1 — the ruled identity values

| Field | Value |
| --- | --- |
| Claim | The published application's name is uniterra, its identifier com.uniterra.desktop, and it registers both `dsh` and `uniterra`. |
| Space | 3/3 values in the bundle and in LaunchServices. |
| Dropped | Registering a third scheme or omitting one (the plist and the dump both list exactly two). |
| Oracle | The owner's ruling (PRD §6, `REQ-A-J-1`), read from `Info.plist` and `lsregister -dump`. |
| Cases | `CFBundleName`/`CFBundleDisplayName` `uniterra`; `CFBundleIdentifier` `com.uniterra.desktop`; `CFBundleURLSchemes` = `dsh`, `uniterra`; `lsregister` claim rows show `dsh:` and `uniterra:` with localized name `uniterra`. |
| Observed | Exactly the ruled values, in the bundle and in the registration. |
| Verdict | `satisfied`. |

## Coverage

| Requirement | Classes | Boundaries | Sequences | Combinations | Verdict |
| --- | --- | --- | --- | --- | --- |
| `R1` | 4 dimensions (7, 2, 4, 3) | install copy 3/3, failure 4/4 | 2 of 4 | 14 named cells | satisfied |
| `R2` | 2 of 2 environment classes (after repair) | skip/no-skip 2/2 | 2 of 2 | 2 env × 2 routes | satisfied |
| `R3` | 4 of 4 | backend 2/2 | 2 of 2 | 2 launches × 2 backend states (attach, start) | satisfied |
| `R4` | 2 of 2 | 2 dropped (starting, stale) | 2/2 | 2 | satisfied |
| `R5` | 2 of 3 terminations | 2/2 starters | 2/2 | 2 | satisfied |
| `R6` | 4 of 4 surfaces | 4/4 | 1 | 1 launch, 4 observations | satisfied |
| `R7` | 6 of 6 | 6/6 | 2 launches | 1 | satisfied |
| `R8` | 2 of 2 | 2/2 | 2/2 | 1 | satisfied |
| `R9` | 2 of 2 clauses | refusal executed; replacement executed | 2 of 2 | 2 executed | satisfied |
| `R10` | 3 of 3 | 3/3 (feed now refused at publish) | 1 | 1 | satisfied |
| `R11` | 2 of 3 refusals | 2/3 | 2/3 | 1 | unverifiable |
| `R12` | 10 of 10 cases | 10/10 | 10/10 | 10 | satisfied |
| `R13` | 3 of 3 | 3/3 | 1 | 1 | satisfied |
| `R14` | 7 of 7 reads | 7/7 | 1 | 1 | satisfied |
| `R15` | 2 of 2 starters | 2/2 | 2/2 | 2 | satisfied |
| `R16` | 2 of 2 homes | 1/1 default | 2/2 | 2 | satisfied |
| `R17` | 5 of 5 surfaces | 5/5 | 2 (gate, injected violation) | 2 | satisfied |
| `R18` | 3 of 3 values | 3/3 | 1 | 1 | satisfied |

## Defects found by this verification, and their repair

| Id | Severity | Requirement | Status | Observation |
| --- | --- | --- | --- | --- |
| D-1 | high | `REQ-F-UPDATE-1` | fixed | `uniterra update` never replaced the published application: `bin/uniterra:308–340` only stopped/started the gateway and ran `prepareHome`. Repaired by moving the steps to `bin/lib/update.mjs`, which runs the profile's `install-app` verb when `<home>/uniterra/desktop-app.json` is readable, after the home sync and the gateway restart; a failure is `app-update-failed`. |
| D-2 | medium | `REQ-F-PUBLISH-2` | fixed | Under an inherited `ELECTRON_RUN_AS_NODE=1`, `uniterra desktop` printed `opened …`, exited 0 and opened nothing. Repaired by handing `openApplication` the environment service's variables and stripping `ELECTRON_*`/`NODE_OPTIONS`/`NODE_PATH` at the launch boundary; `check-runtime-environment.mjs` refuses an ambient `process.env` read there. |
| D-3 | low | PRD §8 (not a numbered requirement) | fixed | About and the record carried the packaged shell's version (0.2.2-rc.5), not the product's (0.24.0). The packaging run now carries `DSH_DESKTOP_BRAND_PRODUCT_VERSION` into the packaged manifest (`dshProductVersion`), and About, the gateway launch fact and `uniterra doctor` name 0.24.0 beside the bundle's 0.2.2-rc.5. The bundle version stays the updater's comparison; the browser UI's engine version (`DSH_CLIENT_VERSION`) is unchanged. |
| D-4 | low | out of scope (N3) | fixed | The shell's localized copy named the upstream product in the menu, welcome window and failure dialogs, the welcome page drew the upstream wordmark, and the workspace page title was `DSH Local Build`. The shell now substitutes the product name in every dictionary (`resolveDesktopLocale(locale, productName)`), passes it to the welcome preload, draws the name as text instead of the upstream logotype, and the branded local client build embeds `DSH_CLIENT_TITLE=uniterra`. The favicon and PWA manifest marks remain upstream (not the desktop window). |
| D-5 | low (latent) | `REQ-F-UPDATE-2` | fixed | The packaged manifest named an update channel and a future publish could have emitted `app-update.yml`. Repaired at publication: `judgePackagedBundle` refuses any bundle carrying `Contents/Resources/app-update.yml` (`app-update-feed`), so the application cannot gain an updater the product does not own. |
| D-6 | low | PRD §4 F3 refusal path (not a numbered requirement) | fixed | A packaged launch waited out the 180 s ensure budget before a generic recovery dialog. The gateway ensure now refuses a home with no `runtime/record.json` or no `gateway` profile with `GatewayHomeUnavailable` (`home-unavailable`) before spawning, and `waitForGateway` returns as soon as the started process is gone, so a broken profile is reported within one polling interval with the log tail and the `uniterra install` hint. |
| D-7 | note | PRD §4 F5 wording | accepted | The uninstall refusal is named `gateway-running`; the archived PRD prose says `backend-running`. The numbered requirement does not name the class, the archived plan is historical, and the product's current help and CHANGELOG use the gateway wording, so no code changes; the deviation is recorded here. |
| D-8 | note | `REQ-A-C-4` scope | fixed | An explicit `DSH_HOME=~/.dsh` made the application write its launch fact and lock into the other installation's home. `resolveProductHome` now honours an explicit value only when it is the product's default home or carries the product's environment record (`runtime/record.json`); any other inherited value is logged and replaced with `~/.uniterra`, so a launch cannot write into another installation's home. |

## Repair after verification (2026-12-05)

The repair is in the working tree; the verification report above keeps the pre-repair observations and
adds the post-repair ones.

| Fix | Code | Regression test | Re-executed observation |
| --- | --- | --- | --- |
| D-1 | `bin/lib/update.mjs` (new), `bin/uniterra` delegates to it, `bin/lib/help.mjs` and `CHANGELOG.md` updated | `bin/lib/update.test.mjs` — 7 tests: refusal order, unverified gateway, no-record skip, order (stop → prepare → start → refresh), refresh failure, sync failure, refresh without a gateway | real `uniterra update` with the app closed and the gateway running: gateway restarted, the profile's `install-app` verb ran (`using it without packaging`, `using it`, `installed …`), `the desktop application was replaced from this delivery`, exit 0 |
| D-2 | `packages/uniterra/src/desktop.js`: `launchEnvironment`, `openApplication(appPath, environment, spawn)`, and `runDesktopVerb` passing `runtime.environment()` | `packages/uniterra/src/desktop.test.mjs` — 4 tests: the scrub, a missing environment, the launch child's environment, a refused launch's status/detail | real `uniterra desktop` from the shell that carries `ELECTRON_RUN_AS_NODE=1`: exit 0, one instance (pid 20532), connections to the gateway |
| D-5 | `packages/uniterra/src/bundle.js`: `hasUpdateFeed`; `packages/uniterra/src/publish.js`: `judgePackagedBundle` refuses the feed before the record is written | `packages/uniterra/src/publish.test.mjs` — 5 tests: a clean bundle, another identity, display-name-only, no version/no executable, the feed refusal | the published bundle still has no feed; the refusal is unit-tested; the real artifact is unchanged |

- **The repair is tested to fail.** Removing the launch scrub reddens 2 of the 4 launch tests; making
  `refreshed` false reddens 3 of the 7 update tests; removing the feed check reddens the feed test. Each
  mutation was reverted and the suite rerun green.
- **The first launch repair was rejected by the architecture gate.** Reading `process.env` inside the product
  bundle produced two `ambient-environment` violations (`check-runtime-environment`), so the final seam is
  the environment service's own environment plus a pure scrub; the gate is green again. This is the intended
  single-owner rule, and the test now pins the environment that reaches `open`.
- **Suite and gates after the repair**: `node --test bin/lib/*.test.mjs packages/uniterra-gateway/src/state.test.mjs packages/uniterra/bootstrap/*.test.mjs packages/uniterra/src/*.test.mjs scripts/install-uniterra.test.mjs` → 57 pass; `check-cli-lifecycle`, `check-runtime-environment` and `check-bench-monopoly` → exit 0.
- **F6 after the repair**: `node testing/flows/F6.harness.mjs` → exit 0, 16 machines / 25 boots, 38 PTEST + 13 NTEST, 6 decision cells and 8 gate cells; the new publish gate is not reached by the stand-in bundles (they carry no feed), so the model's cells are unchanged.
- **Studies**: `bin/AGENTS.md` (the update steps moved to the fifth module; B15/B30 re-sited; the no-publish
  invariant corrected) and `packages/uniterra/AGENTS.md` (the launch boundary, `judgePackagedBundle`,
  `hasUpdateFeed`, new branch B61 and the changed line citations) were updated as a delta.

## Residual risk

- **`R9`'s version-changing repackage was not executed**: no newer version was available. The replacement now calls the same `install-app` path the first publication uses (executed with the current publication), and the publish/install path itself was exercised by the real `install --app` and F6. **`R11`'s removal was not executed**: uninstall would remove the user's installed application and record. F6 leaves `bin/uniterra`'s update/uninstall and the `app-running` refusals out of its model (`U18`).
- **The first-start trigger on a clean real home was not executed**; the real publication ran through `install --app` (the same `ensureApplication` publish/install path) and F6's D2 covers the `desktop` trigger against stand-ins.
- **The window-close gesture was not automated** (no accessibility permission; the app is not scriptable); a `SIGKILL` of the application was used, which is a stronger termination, but a close that merely hides the window is unobserved.
- **The real packaging pipeline, signature and notarization** are unobserved (F6 `U7`, `U9`; the build is ad-hoc signed per N2). The published artifact's signature verifies (`codesign --verify --deep --strict` exit 0) but no Developer ID or Gatekeeper path was exercised.
- **The browser's PWA identity remains upstream**: the served `manifest.webmanifest` and favicon are the web app's, not the product's. They are not the desktop window; a browser-installed copy of the Web GUI would still carry the upstream name. **The browser UI's engine version** (`DSH_CLIENT_VERSION`) is the shell's 0.2.2-rc.5 even though About now reports 0.24.0.
- **F5 is red on this machine for a pre-existing environmental reason** (its shell cells resolve the checkout's own `bin/uniterra`, whose `prepareHome` relinks the machine's own bundles to the checkout; with the PATH `dsh`, a stale global 0.21.0 is refused at startup). It was not used as evidence here; the CLI refusals it would judge were executed directly (R9, R11, R12).
- **`check-vendor-audit` cannot run in the installed tree** by its own read-0 rule; it ran on a source-only worktree at the same commit plus the changed vendor paths.
- **The `dsh://` arbitration** is the system's (D3); on this machine it chose the product, but that is not a guarantee.

## Next

- `pdd-review` audits whether these cases establish their requirements; `evidence/observations.txt`, `evidence/F6-summary.txt` and the F6 arrays are its input. The repair's tests (`bin/lib/update.test.mjs`, `packages/uniterra/src/desktop.test.mjs`, `packages/uniterra/src/publish.test.mjs`) are the evidence for the two repaired requirements; D-3/D-4/D-6/D-7/D-8 remain open and out of the numbered requirement set.


## Repair after the owner's criterion (2026-12-05)

The owner's criterion was: a finding that affects an installed user's environment or the installation
experience is repaired; the rest is recorded. D-8, D-6, D-4 and D-3 met it; D-7 is wording.

| Fix | Code | Regression test | Observation |
| --- | --- | --- | --- |
| D-8 | `vendor/dsh-harness/apps/desktop/src/product-home.ts` (new), `main.ts` resolves the home through it before the first read | `apps/desktop/tests/product-home.spec.ts` — 5 tests: default, prepared custom home, foreign home declined, explicit default, relative value | a launch with `DSH_HOME=~/.dsh` this time uses `~/.uniterra`; `~/.dsh` is not written (see the command log below) |
| D-6 | `vendor/dsh-harness/apps/desktop/src/gateway-ensure.ts`: `GatewayHomeUnavailable`, the prepared-home preflight, the fast child-exit check | `apps/desktop/tests/gateway-ensure.spec.ts` — 3 tests: unprepared home refused before any spawn, missing entry, a gateway that exits reported with the log tail | a launch against a home with no gateway profile refuses in under a second with `home-unavailable` and the `uniterra install` hint |
| D-4 | `src/locale.ts` brand substitution, `main.ts` passes `PRODUCT_NAME`, `welcome-window.ts`/`preload-welcome.ts` carry `--dsh-welcome-product`, `src/client/WelcomePage.tsx` + `renderer/welcome.css` draw the name, `scripts/client-build-environment.ts` + `packages/uniterra/src/brand.js` set `DSH_CLIENT_TITLE` | `tests/locale.spec.ts` (brand substitution), `tests/welcome-window.spec.ts` (preload argument), `tests/welcome-renderer.client.spec.tsx` (text wordmark) | the welcome window title and header read `uniterra`; the workspace page title is `uniterra`; the About menu reads `About uniterra` |
| D-3 | `scripts/desktop-brand.mjs` reads `DSH_DESKTOP_BRAND_PRODUCT_VERSION`, `electron-builder-config.mjs` writes `dshProductVersion`, `src/product-version.ts` reads it for About and the gateway fact, `bin/uniterra doctor` prints both versions | `tests/desktop-brand.spec.ts`, `tests/product-version.spec.ts`, `packages/uniterra/src/brand.test.mjs` | the packaged manifest carries `dshProductVersion: 0.24.0`; the About panel and `doctor` name 0.24.0 beside the bundle's 0.2.2-rc.5 |
| D-7 | none | none | recorded as an accepted wording deviation above |

- **Vendor ledger**: `VENDOR.md` now records 31 exceptions (11 added files, 20 changed upstream files, 19
  digests) and eight divergence rows; `node scripts/check-vendor-audit.mjs` on a source-only worktree
  exits 0 with all seven reads green.
- **Product gates**: `check-cli-lifecycle`, `check-runtime-environment` and `check-bench-monopoly` exit 0.
- **Unit suites**: the vendored desktop specs touched here pass (locale, welcome window, welcome renderer,
  welcome startup, product home, product version, gateway ensure, packaging brand, client build environment);
  the product suite passes 59/59 with the new `brand.test.mjs`.
- **Real machine (evidence in `evidence/repair-2026-12-05.txt`)**: `uniterra install --app` published
  `uniterra 0.24.0` (bundle 0.2.2-rc.5) and installed it; the packaged asar carries
  `dshProductVersion: 0.24.0`, the web build's title is `uniterra`, and the main bundle carries
  `home-unavailable`. A launch with `DSH_HOME=~/.dsh` logs `desktop: ignoring DSH_HOME=…` and leaves
  `~/.dsh/gateway` untouched (mtime unchanged); a home with only `runtime/record.json` is refused
  `home-unavailable` within the same second and shows that sentence in the recovery dialog
  (`evidence/home-unavailable-dialog.png`); a normal launch attached to the already-running gateway
  (pid 56688 unchanged) with the welcome window titled `uniterra` (`evidence/welcome-uniterra.png`);
  `uniterra doctor` reads `uniterra 0.24.0, application bundle 0.2.2-rc.5`, and the app-started gateway's
  record says `version: 0.24.0`.
- **Test debt, not a regression from this repair**: `apps/desktop/tests/main-startup.spec.ts` still models a
  packaged launch as the development `DesktopHostProcess`; the CLI-less gateway owner (introduced by the
  earlier product-identity change) has no mock in that spec, so its packaged cases wait for a fake Host that
  is never constructed. The spec's Electron mock also lacked `setName`/`setPath` (added here so the module
  scope can load). The spec is not a product gate; the packaged path is verified by F6 and by the real-machine
  checks above. Rewriting its packaged cases for the gateway owner is a separate test-support task.
