# @deepseek-ai/dsh-desktop

<!-- study:begin -->
## Scope

The Electron shell that ships the dsh Web workspace as a native application. It owns the application
profile directory, the `dsh-app://` document protocol, the windows (workspace, native welcome, update
dialog, policy login), the mandatory-update overlay (a standalone window, or a win32 iframe inside the
workspace window), the single-instance lock, the quit path, and the desktop release updater. Its callers
are a person launching the app and the preload/renderer pairs inside it; what they observe is which
window appears, which HTTP status a `dsh-app://` request receives, whether an IPC call is answered or
rejected, which update prompt is shown, and whether a quit happens now or after a confirmation.
It also names the product this application is. At module scope it sets the application name and the
Electron user-data directory, and it resolves `DSH_HOME` to the product's own home: a Finder or Dock
launch inherits none, and an inherited value that no uniterra install prepared (another Harness's home, or
an unrelated directory) is declined and logged rather than written into. A packaged launch offers no
developer tools, no reload entry and no update check of its own; its menu, welcome window and failure
dialogs name the product, and its About panel names the product and the product delivery's version rather
than the bundled shell's. A home that carries no prepared environment is refused `home-unavailable` by
name before a gateway is spawned. The
backend has three owners, chosen in one order: a gateway record handed in by the CLI (attach), a
packaged launch with no record (ensure the product's gateway), and an unpackaged launch (start the
development Host). The window list and the overlay form are verified by round 2:
vendor/dsh-harness/apps/desktop/renderer/AGENTS.md. The Electron main bundle is `lib/main.js` built
from `src/main.ts`; the workspace itself is served by the gateway or Host process, not by this unit.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Electron main process | packaged launch; `main` is `lib/main.js`, built from `src/main.ts` | `vendor/dsh-harness/apps/desktop/package.json:11` |
| Application lifecycle | `second-instance`, `before-quit`, window `close`, `activate`, `open-url`, `window-all-closed` | `vendor/dsh-harness/apps/desktop/src/main.ts:1556` |
| `dsh-app://` protocol | `dsh-app://app/...` (workspace) and `dsh-app://shell/...` (shell-owned documents) | `vendor/dsh-harness/apps/desktop/src/main.ts:851` |
| Renderer IPC | `ipcMain.handle`/`ipcMain.on` over the `DESKTOP_IPC` / `PLATFORM_IPC` channel names | `vendor/dsh-harness/apps/desktop/src/ipc.ts:12` |
| Sandboxed preloads | `window.dshDesktop`, `dshDesktopBoot`, `dshPlatform`, `__DSH_LOCALE__` | `vendor/dsh-harness/apps/desktop/src/preload-app.ts:128` |
| Update prompt | app/context menu "Check for updates", `dsh-desktop:updates-open`, interval and power-resume checks | `vendor/dsh-harness/apps/desktop/src/main.ts:1062` |
| Product identity | `app.setName`, `app.setPath('userData')`, the `DSH_HOME` default, the About panel and the menu | `vendor/dsh-harness/apps/desktop/src/main.ts:107` |
| Backend owner | gateway record → attach; packaged launch → ensure the gateway; unpackaged → the development Host | `vendor/dsh-harness/apps/desktop/src/main.ts:581` |
| `dsh` launcher | `cli/dsh` execs `@deepseek-ai/dsh-desktop-host/lib/cli.js` (another member; not this unit's code) | `vendor/dsh-harness/apps/desktop/cli/dsh:14` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | second launch | the new process quits before touching the profile; the running process is asked to focus its window | `if (!application.requestSingleInstanceLock()) {` | `vendor/dsh-harness/apps/desktop/src/single-instance.ts:20` | launching the app while it is already running | loser never reaches `main()` |
| `B02` | instance owner (default) | the lock is held and `main()` starts after `app.whenReady()` | `application.on('second-instance', focusOwner)` / `return true` | `vendor/dsh-harness/apps/desktop/src/single-instance.ts:24` | first launch of the session | default; `app.whenReady().then(main)` at `vendor/dsh-harness/apps/desktop/src/main.ts:1673` |
| `B03` | launch failure | crash report under `app.getPath('logs')`, crash-recovery dialog, and — when the env key is set — a stack trace file | `.then(main).catch(async (error: unknown) => {` and `if (diagnosticFile !== undefined) {`; config `DSH_DESKTOP_DIAGNOSTIC_FILE` (unset by default) | `vendor/dsh-harness/apps/desktop/src/main.ts:1673` | unpackaged launch without `DSH_DESKTOP_PRIMARY_RUNTIME_DIR`, which throws at `vendor/dsh-harness/apps/desktop/src/main.ts:261` | `reportFatal` calls `recovery.report` (`vendor/dsh-harness/apps/desktop/src/main.ts:219`); the diagnostic arm is `:1676`–`:1678` |
| `B04` | no mandatory-update policy (default) | only the ordinary updater runs; no policy query and no blocking overlay | `if (policyConfig !== undefined) {`; policy input is the packaged manifest key `dshMandatoryUpdatePolicy`, or `DSH_DESKTOP_MANDATORY_UPDATE_CONFIG` when unpackaged | `vendor/dsh-harness/apps/desktop/src/main.ts:1622` | manifest without `dshMandatoryUpdatePolicy` | default; `resolveDesktopPolicyConfig` returns `undefined` for absent input (`vendor/dsh-harness/apps/desktop/src/mandatory-update-policy.ts:58`); the input is selected at `vendor/dsh-harness/apps/desktop/src/main.ts:1617`–`:1621`; cross: packaging scripts write the key |
| `B05` | native welcome entry | the welcome window opens instead of the workspace | `if (!enteredWorkspace && needsWelcome({ loggedIn: state.loggedIn, hasApiKey: state.hasApiKey })) {` | `vendor/dsh-harness/apps/desktop/src/main.ts:1525` | fresh install with no account and no API key | cross: `loggedIn`/`hasApiKey` are Host-reported, and the predicate is `return !authentication.loggedIn && !authentication.hasApiKey` (`vendor/dsh-harness/apps/desktop/src/welcome-api.ts:74`) |
| `B06` | workspace entry (default) | the workspace window loads `dsh-app://app/` and is shown | `} else {` (the other arm of the welcome test) | `vendor/dsh-harness/apps/desktop/src/main.ts:1529` | launch after a completed sign-in | default; also reached from `skip()` and a saved API key |
| `B07` | ordinary window close hides | the window hides, the backend and the page keep running; Windows may show a background notice first | `if (quitting \|\| shellInstallerOwnsQuit \|\| sessionEnding) return` — fall-through arm (the `return` arm is a real close during quit) | `vendor/dsh-harness/apps/desktop/src/main.ts:1391` | clicking the titlebar close button | trap: a quit that begins later still sees the hidden window |
| `B08` | quit during installer handoff | `before-quit` does not prevent default; the installer owns the exit and Host cleanup is skipped | `if (shellInstallerOwnsQuit) {` | `vendor/dsh-harness/apps/desktop/src/main.ts:1592` | the restart after a confirmed update install | flag set at `vendor/dsh-harness/apps/desktop/src/main.ts:803` |
| `B09` | quit without asking | quit proceeds immediately, no dialog | `if (skipQuitConfirmation \|\| sessionEnding) { finishQuit(); return }` | `vendor/dsh-harness/apps/desktop/src/main.ts:1606` | OS session end; crash-recovery "restart" | `skipQuitConfirmation` is set only by `quitWithoutConfirmation()` (`vendor/dsh-harness/apps/desktop/src/main.ts:140`) |
| `B10` | quit confirmation | no prompt when nothing would be interrupted (app exits); otherwise a native box — response 0 quits, any other response keeps the app running | `if (prompt === undefined) return true` / `return result.response === 0` | `vendor/dsh-harness/apps/desktop/src/quit-confirmation.ts:76` | quit with an active task versus quit with nothing running | a failed or slow Host inspection counts as `unknown` → `quitActiveTasks` (`vendor/dsh-harness/apps/desktop/src/quit-confirmation.ts:16`, 2 s deadline `vendor/dsh-harness/apps/desktop/src/host-process.ts:59`); the "nothing to interrupt" arm is `vendor/dsh-harness/apps/desktop/src/quit-confirmation.ts:70`, the answer `:94` |
| `B11` | shell-owned document | a file from the packaged `renderer/` directory is returned (`design-platform.css` from `lib/welcome`) | `if (url.hostname === 'shell') return serveWebDocument(request, join(app.getAppPath(),` | `vendor/dsh-harness/apps/desktop/src/main.ts:854` | `dsh-app://shell/update-dialog.html` | the mandatory overlay takes the same route; `welcome.html` and the login placeholder `policy-login-loading.html` are `file://` documents loaded by `loadFile`, never served here — verified by round 2: vendor/dsh-harness/apps/desktop/renderer/AGENTS.md |
| `B12` | workspace entry document | the built Web `index.html` (or an asset) is served with `__DSH_BOOT_READY__` injected into `<head>` | `url.pathname === '/' \|\| url.pathname === '/index.html' \|\| url.pathname.startsWith('/assets/')` (plus `/favicon.svg`, `/manifest.webmanifest`) | `vendor/dsh-harness/apps/desktop/src/main.ts:857` | first paint of the workspace window | missing asset → 404 from `vendor/dsh-harness/apps/desktop/src/web-document.ts:28` |
| `B13` | backend not ready | `503` with no body | `if (backend.host === undefined \|\| hostUrl === undefined \|\| hostCookie === undefined) {` | `vendor/dsh-harness/apps/desktop/src/main.ts:861` | reload the workspace while the backend is restarting | |
| `B14` | forwarded to the backend (default) | the request is proxied to the authenticated backend URL with the shell's cookie; `/plugins/*` responses become `cache-control: no-store` | fall-through of the app-host branch (`return forwardWebRequest(request, hostUrl, hostCookie)`) | `vendor/dsh-harness/apps/desktop/src/main.ts:864` | `dsh-app://app/api/session` with the backend up | default of the `app` host; `no-store` at `vendor/dsh-harness/apps/desktop/src/web-document.ts:111` |
| `B15` | unknown host | `404` with no body | no earlier arm matched: `return Promise.resolve(new Response(null, { status: 404 }))` | `vendor/dsh-harness/apps/desktop/src/main.ts:866` | `dsh-app://other/` | default of the protocol handler |
| `B16` | foreign Origin on a forwarded request | `403`, the backend is never contacted | `if (origin !== null && origin !== 'dsh-app://app') return new Response(null, { status: 403 })` | `vendor/dsh-harness/apps/desktop/src/web-document.ts:100` | a page on `dsh-app://shell` fetching an `app` URL | |
| `B17` | path escaping the document root | `403`, nothing is read | `if (!target.startsWith(directory + sep)) return new Response(null, { status: 403 })` | `vendor/dsh-harness/apps/desktop/src/web-document.ts:25` | `dsh-app://shell/../../package.json` | checked after `decodeURIComponent`, so `%2e%2e%2f` is caught too |
| `B18` | IPC from an unowned frame | the promise rejects (`desktop: rejected IPC …`) and the handler body never runs; an owned frame reaches the handler | ``if (url.protocol !== `${SCHEME}:` \|\| !hostnames.includes(url.hostname)) {`` | `vendor/dsh-harness/apps/desktop/src/ipc.ts:125` | a `dsh-app://shell` document calling `dsh-desktop:updates-open` | every handler adds its own window/frame check on top (`vendor/dsh-harness/apps/desktop/src/main.ts:548`) |
| `B19` | invalid update-channel settings | a configuration-error box replaces the check; ordinary updates stay suspended | `if (channelState?.error !== undefined) {`; config `userData/desktop/settings.json` `updates.channel` (enum `nightly`/`stable`, default = packaged channel) | `vendor/dsh-harness/apps/desktop/src/main.ts:1063` | `{"updates":{"channel":"beta"}}` in `settings.json` | `suspendConfiguration` at `vendor/dsh-harness/apps/desktop/src/main.ts:819`; classification at `vendor/dsh-harness/apps/desktop/src/update-settings.ts:31` |
| `B20` | mandatory policy blocking | the mandatory-update overlay owns the prompt; no ordinary check dialog appears | `if (isMandatory()) {`; `isMandatory()` is `mandatoryPolicy?.state.blocking === true` (`vendor/dsh-harness/apps/desktop/src/main.ts:501`); config `dshMandatoryUpdatePolicy` in the packaged manifest | `vendor/dsh-harness/apps/desktop/src/main.ts:1089` | policy answers `code: 40005` | reaching this row requires `B04` to have configured a policy |
| `B21` | nothing to install | an "up to date" box naming the running version | `if (state.phase === 'idle') {` | `vendor/dsh-harness/apps/desktop/src/main.ts:1113` | manual check, feed version not newer than `app.getVersion()` | `idle` is set by `doCheck` when no candidate remains (`vendor/dsh-harness/apps/desktop/src/update-coordinator.ts:281`) |
| `B22` | no prompt at all (default) | no dialog, no download: the check leaves the state where it is | `if (state.phase !== 'available' && !(state.phase === 'error' && state.failedOperation === 'download')) return` | `vendor/dsh-harness/apps/desktop/src/main.ts:1126` | automatic interval check while the state is `ready` or `error`/`install` | default of the update prompt; also the arm when `state.version` is undefined |
| `B23` | update available → install | a manual check asks first, then downloads and installs; every confirmation arm that passes reaches `quitAndInstall` | `if (!isMandatory() && state.version !== undefined) {` after `if (state.phase !== 'available' && …) return` | `vendor/dsh-harness/apps/desktop/src/main.ts:1134` | check finds `0.3.0` while `0.2.2-rc.5` runs and the user accepts | download and install are separate calls (`downloadUpdate`, `vendor/dsh-harness/apps/desktop/src/main.ts:831`); `autoDownload`/`autoInstallOnAppQuit` are off (`vendor/dsh-harness/apps/desktop/src/update-coordinator.ts:79`) |
| `B24` | installation refused or unavailable | the state falls back to `ready` with the version, nothing is installed, the prompt can be retried | `if (!await this.beforeRestart()) return this.setState({ phase: 'ready', version })` | `vendor/dsh-harness/apps/desktop/src/update-coordinator.ts:215` | clicking "Later" in the install confirmation | the confirmation arms run in the caller before this point: no parent window or a failed fullscreen preparation (`vendor/dsh-harness/apps/desktop/src/main.ts:769`), a declined box (`:782`); preparation failures instead surface as `error` with `preparationFailure` (`vendor/dsh-harness/apps/desktop/src/update-coordinator.ts:254`) |
| `B25` | policy says update is mandatory | the overlay becomes blocking; ordinary dialogs are aborted and the check is re-run | `if (root?.code === 40005) {` | `vendor/dsh-harness/apps/desktop/src/mandatory-update-policy.ts:117` | policy feed answers `40005` with `data.show_content` | title/detail/page are length- and origin-checked before display |
| `B26` | policy says continue (default) | nothing blocks; the overlay stays hidden | `if (ok && root?.code === 0 && data?.biz_code === 0 && data.biz_data === null) return { blocking: false, checking: false }` | `vendor/dsh-harness/apps/desktop/src/mandatory-update-policy.ts:125` | healthy policy response with a null payload | default of the policy parser; any other shape throws and retains the previous decision (`vendor/dsh-harness/apps/desktop/src/mandatory-update-policy.ts:126`, `vendor/dsh-harness/apps/desktop/src/mandatory-update-policy.ts:210`) |
| `B27` | packaged launch with no gateway record | the shell discovers this home's live gateway or starts one under the CLI's start lock, writes the same launch fact, waits for the gateway's record, and attaches; the gateway outlives the window (nothing stops it). A home with no `runtime/record.json` or no `gateway` profile is refused `home-unavailable` before any spawn; a started gateway that exits is reported within a polling interval, and one that never publishes kills what it started and throws `home-unavailable` with the repair command and the log tail | `: new EnsuredGatewayHost(async () => (await ensureGateway({` | `vendor/dsh-harness/apps/desktop/src/main.ts:593` | a Finder or Dock launch of the installed application with no CLI running | discovery `attachable` (`vendor/dsh-harness/apps/desktop/src/gateway-ensure.ts:73`), lock `:94`, the prepared-home preflight `:205`–`:216`, launch fact `:227`, detached spawn `:231`, wait `:121`, refusal with the log tail `:252`–`:255`; the host core is `:264`–`:301`, `stop` at `:283` does not stop the gateway; this row is the third owner `B02` does not cover |

Excluded, each for one reason: `console.error`/`console.warn` calls (diagnostics only, no caller-visible
state); `pruneCrashReports` (housekeeping, fire-and-forget at `vendor/dsh-harness/apps/desktop/src/main.ts:423`); the renderer-console
buffer (`vendor/dsh-harness/apps/desktop/src/main.ts:1411` pushes only error-level lines into the next crash report); the
`updateDialog.isOpen` focus arms (`vendor/dsh-harness/apps/desktop/src/main.ts:1070`, focus only); `nativeTheme` palette and fullscreen broadcasts on
window events (`vendor/dsh-harness/apps/desktop/src/main.ts:357`, presentation only); the WebSocket header filter's early `callback({})`
arms (`vendor/dsh-harness/apps/desktop/src/main.ts:900`, the request continues unchanged without credentials, which is its default);
`assertDesktopSender`'s `senderFrame === null` guard (`vendor/dsh-harness/apps/desktop/src/ipc.ts:123`, an unreachable null guard in
practice); and the preload exposure gate at `vendor/dsh-harness/apps/desktop/src/preload-app.ts:128` (a stub API for non-owner frames,
but every operation it withholds is also rejected in the main process by `B18`, so no operation changes
hands). The `setAsDefaultProtocolClient` calls and the `open-url` target set are folded into the entry
point: they register `dsh` and `uniterra` for one activation path (`vendor/dsh-harness/apps/desktop/src/main.ts:1552`–`:1558`),
and no caller can observe which scheme brought the app forward.

## Selection paths

```mermaid
flowchart TD
  E1(["launch the app: main lib/main.js"])
  P1{"requestSingleInstanceLock()<br/>vendor/dsh-harness/apps/desktop/src/single-instance.ts:20"}
  B01["B01 second launch quits"]
  B02["B02 instance owner runs main()"]
  P2{"main() rejected<br/>vendor/dsh-harness/apps/desktop/src/main.ts:1673"}
  B03["B03 crash report and recovery dialog"]
  P3{"policyConfig !== undefined<br/>vendor/dsh-harness/apps/desktop/src/main.ts:1622"}
  B04["B04 no mandatory policy (default)"]
  P4{"needsWelcome(loggedIn, hasApiKey)<br/>vendor/dsh-harness/apps/desktop/src/main.ts:1525"}
  B05["B05 native welcome window"]
  B06["B06 workspace window (default)"]
  E2(["close the window / request application quit"])
  P5{"quitting || shellInstallerOwnsQuit || sessionEnding<br/>vendor/dsh-harness/apps/desktop/src/main.ts:1391"}
  B07["B07 close hides the window"]
  P6{"shellInstallerOwnsQuit<br/>vendor/dsh-harness/apps/desktop/src/main.ts:1592"}
  B08["B08 installer handoff quits without cleanup"]
  P7{"skipQuitConfirmation || sessionEnding<br/>vendor/dsh-harness/apps/desktop/src/main.ts:1606"}
  B09["B09 quit without asking"]
  P8{"prompt === undefined<br/>vendor/dsh-harness/apps/desktop/src/quit-confirmation.ts:76"}
  B10["B10 quit confirmation decides"]

  E1 --> P1
  P1 -- "no" --> B01
  P1 -- "yes" --> B02
  B02 --> P2
  P2 -- "yes: rejected" --> B03
  P2 -- "no: startup continued" --> P3
  P3 -- "no: default" --> B04
  P3 -- "yes" --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> B06
  E2 --> P5
  P5 -- "no: ordinary close" --> B07
  P5 -- "yes: window closes, quit follows" --> P6
  P6 -- "yes" --> B08
  P6 -- "no" --> P7
  P7 -- "yes" --> B09
  P7 -- "no" --> P8
  P8 -- "yes: nothing to interrupt, quits" --> B10
  P8 -- "no: native box, response 0 quits" --> B10
```

The backend owner: `main()` picks one of three, and only the third starts anything.

```mermaid
flowchart TD
  E3(["main(): construct the backend owner<br/>vendor/dsh-harness/apps/desktop/src/main.ts:574"])
  P9{"UNITERRA_GATEWAY_STATE names a record?<br/>vendor/dsh-harness/apps/desktop/src/main.ts:581"}
  ATTACH(["attach to the CLI's gateway (DesktopRemoteHost)"])
  P10{"the app is packaged?<br/>vendor/dsh-harness/apps/desktop/src/main.ts:583"}
  DEV(["spawn the development Host (DesktopHostProcess)"])
  B27["B27 ensure the product's gateway, then attach"]
  E3 --> P9
  P9 -- "yes" --> ATTACH
  P9 -- "no" --> P10
  P10 -- "no: unpackaged" --> DEV
  P10 -- "yes" --> B27
```

```mermaid
flowchart TD
  E1(["dsh-app:// request from a renderer"])
  P1{"url.hostname === 'shell'<br/>vendor/dsh-harness/apps/desktop/src/main.ts:854"}
  B11["B11 shell-owned document from renderer/"]
  P2{"url.hostname === 'app'<br/>vendor/dsh-harness/apps/desktop/src/main.ts:856"}
  P3{"url.pathname === '/' || url.pathname === '/index.html'<br/>vendor/dsh-harness/apps/desktop/src/main.ts:857"}
  P4{"target.startsWith(directory + sep)<br/>vendor/dsh-harness/apps/desktop/src/web-document.ts:25"}
  B12["B12 workspace entry document with boot injection"]
  B13["B13 503 before the backend is ready"]
  P5{"backend.host === undefined || hostUrl === undefined || hostCookie === undefined<br/>vendor/dsh-harness/apps/desktop/src/main.ts:861"}
  P6{"origin !== null && origin !== 'dsh-app://app'<br/>vendor/dsh-harness/apps/desktop/src/web-document.ts:100"}
  B14["B14 forwarded to the backend (default)"]
  B15["B15 404 unknown host (default)"]
  B16["B16 403 foreign Origin"]
  B17["B17 403 path outside the root"]
  E2(["ipcMain handler invoked by a renderer"])
  P7{"url.protocol !== SCHEME: || !hostnames.includes(url.hostname)<br/>vendor/dsh-harness/apps/desktop/src/ipc.ts:125"}
  B18["B18 IPC gate: reject or run handler"]

  E1 --> P1
  P1 -- "yes" --> P4
  P1 -- "no" --> P2
  P4 -- "yes" --> B11
  P4 -- "no" --> B17
  P2 -- "yes" --> P3
  P2 -- "no" --> B15
  P3 -- "yes" --> P4
  P3 -- "no" --> P5
  P5 -- "yes" --> B13
  P5 -- "no" --> P6
  P6 -- "yes" --> B16
  P6 -- "no" --> B14
  E2 --> P7
  P7 -- "yes: rejected" --> B18
  P7 -- "no: handler runs" --> B18
```

```mermaid
flowchart TD
  E1(["check for updates: menu, updates-open IPC, interval, power resume"])
  P1{"channelState?.error !== undefined<br/>vendor/dsh-harness/apps/desktop/src/main.ts:1063"}
  B19["B19 configuration error dialog, updates suspended"]
  P2{"isMandatory()<br/>vendor/dsh-harness/apps/desktop/src/main.ts:1089"}
  B20["B20 mandatory overlay owns the prompt"]
  P3{"state.phase === 'idle'<br/>vendor/dsh-harness/apps/desktop/src/main.ts:1113"}
  B21["B21 up to date box"]
  P4{"state.phase !== 'available' and not a failed download<br/>vendor/dsh-harness/apps/desktop/src/main.ts:1126"}
  B22["B22 no prompt at all (default)"]
  P5{"!isMandatory() && state.version !== undefined<br/>vendor/dsh-harness/apps/desktop/src/main.ts:1134"}
  P6{"parent === undefined || fullscreen preparation failed<br/>vendor/dsh-harness/apps/desktop/src/main.ts:769"}
  P7{"result.response !== 0 || isMandatory()<br/>vendor/dsh-harness/apps/desktop/src/main.ts:782"}
  P8{"beforeRestart() resolved false<br/>vendor/dsh-harness/apps/desktop/src/update-coordinator.ts:215"}
  B23["B23 update available, download then install"]
  B24["B24 installation refused: stays ready"]
  E2(["mandatory policy query"])
  P9{"root?.code === 40005<br/>vendor/dsh-harness/apps/desktop/src/mandatory-update-policy.ts:117"}
  B25["B25 blocking overlay"]
  P10{"ok && root?.code === 0 && data?.biz_code === 0 && data.biz_data === null<br/>vendor/dsh-harness/apps/desktop/src/mandatory-update-policy.ts:125"}
  B26["B26 not blocking (default)"]

  E1 --> P1
  P1 -- "yes" --> B19
  P1 -- "no" --> P2
  P2 -- "yes" --> B20
  P2 -- "no" --> P3
  P3 -- "yes" --> B21
  P3 -- "no" --> P4
  P4 -- "yes: default" --> B22
  P4 -- "no: an update is available" --> P5
  P5 -- "no: no version" --> B22
  P5 -- "yes" --> P6
  P6 -- "yes" --> B24
  P6 -- "no" --> P7
  P7 -- "yes: declined" --> B24
  P7 -- "no" --> P8
  P8 -- "yes" --> B24
  P8 -- "no" --> B23
  E2 --> P9
  P9 -- "yes" --> B25
  P9 -- "no" --> P10
  P10 -- "yes" --> B26
  P10 -- "no: transport or parse failure keeps the last decision" --> B26
```

## Invariants and traps

- `protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, ... }])` runs at module scope, before
  `app.whenReady()` — enforced at `vendor/dsh-harness/apps/desktop/src/main.ts:227`. Moving it inside
  `main()` makes `dsh-app://` non-standard and every `assertDesktopSender` origin check fail.
- Every IPC handler that a preload can reach calls `assertDesktopSender` first, and it validates the
  sender frame's scheme and host, not the window — enforced at
  `vendor/dsh-harness/apps/desktop/src/ipc.ts:121`. A handler added without it is callable from any
  renderer at any `dsh-app://` origin.
- `forwardWebRequest` deletes `set-cookie` and the connection-level headers from the backend response —
  enforced by `WITHHELD_RESPONSE_HEADERS` at `vendor/dsh-harness/apps/desktop/src/web-document.ts:78`.
  Relaying `set-cookie` would hand the backend credential to the page's own cookie jar.
- `authenticateWebHost` accepts only a `303` carrying `set-cookie` — enforced at
  `vendor/dsh-harness/apps/desktop/src/web-document.ts:47`; any other backend answer aborts startup with
  `Desktop Host authentication failed`.
- Backend WebSocket credentials are injected only for the primary window's `webContents` and only when the
  request `origin` is exactly `dsh-app://app` — enforced at
  `vendor/dsh-harness/apps/desktop/src/main.ts:909`; a second renderer that opens a backend stream gets a
  cancelled request, not a leaked cookie.
- `shellInstallerOwnsQuit` must stay `true` from installation preparation until the installer takes over
  (`vendor/dsh-harness/apps/desktop/src/main.ts:803`, read at `vendor/dsh-harness/apps/desktop/src/main.ts:1592`). Clearing it early routes the
  installer's restart through the quit confirmation.
- The updater never downloads or installs on its own: `autoDownload = false` and
  `autoInstallOnAppQuit = false` at `vendor/dsh-harness/apps/desktop/src/update-coordinator.ts:79`.
  A `download()` without a later `install()` leaves the state at `ready` and installs nothing.
- Settings writes are atomic, locked, and mode `0o600` — enforced at
  `vendor/dsh-harness/apps/desktop/src/settings-file.ts:140`; a write whose outcome is unknown is
  classified `effect: 'unknown'` and suspends updates rather than retrying (`vendor/dsh-harness/apps/desktop/src/main.ts:977`).
- The packaged update channel defaults to `nightly` when the manifest key is absent —
  `if (!('dshDesktopUpdateChannel' in manifest)) return 'nightly'` at
  `vendor/dsh-harness/apps/desktop/src/update-channel.ts:14`; the packaging build injects the key at
  `vendor/dsh-harness/apps/desktop/scripts/electron-builder-config.mjs:116`.
- Ordinary check scheduling reads `DSH_DESKTOP_UPDATE_CHECK_INTERVAL_MS` (default `600000`),
  `DSH_DESKTOP_UPDATE_CHECK_MAX_BACKOFF_MS` (default `max(interval, 3600000)`), and
  `DSH_DESKTOP_UPDATE_CHECK_JITTER` (default `0.2`) at
  `vendor/dsh-harness/apps/desktop/src/update-schedule.ts:20`; a jitter outside `[0, 1]` or a backoff
  below the interval throws during startup.
- The product's name and home are declared once at module scope and the user-data directory follows them:
  `app.setName(PRODUCT_NAME)` and `app.setPath('userData', …)` at
  `vendor/dsh-harness/apps/desktop/src/main.ts:107`–`:108`, with the two constants at `:88`–`:90`. Electron
  derives the user-data directory from the application name, so a late `setName` would share the profile
  directory with an independently installed Harness.
- `DSH_HOME` is resolved before anything reads it, and the locale cache read is the first reader:
  `const productHome = resolveProductHome(process.env, PRODUCT_HOME_DIRECTORY)` and
  `process.env.DSH_HOME = productHome.home` at `vendor/dsh-harness/apps/desktop/src/main.ts:100`, `:104`,
  then `readDesktopLocaleCache(app.getPath('userData'))` at `:109`. `resolveProductHome` (in `src/product-home.ts`)
  honours an explicit value only when it is the product's default home or carries the product's environment
  record (`runtime/record.json`, written by the installer); any other inherited value is logged and replaced
  with the default. A Finder or Dock launch inherits launchd's environment, which carries no `DSH_HOME`; a
  later default would leave the shared dsh home in place for everything read before it, and honouring another
  installation's home would write this home's gateway record, lock and log into it.
- The About panel and the ensured gateway report the product delivery's version, not the bundled shell's:
  `productVersion()` reads the packaged manifest's `dshProductVersion` key (`vendor/dsh-harness/apps/desktop/src/main.ts:135`–`:137`,
  `src/product-version.ts`), falling back to `app.getVersion()` for a manifest that predates the key. The
  `extraMetadata` key is written by the packaging run from `DSH_DESKTOP_BRAND_PRODUCT_VERSION`
  (`vendor/dsh-harness/apps/desktop/scripts/electron-builder-config.mjs:116`). The shell version stays the
  updater's comparison and the bundle's `Info.plist` version.
- The shell's own copy names the product: `resolveDesktopLocale(locale, productName)` substitutes the
  product name into every dictionary entry (`vendor/dsh-harness/apps/desktop/src/locale.ts:1569`–`:1595`), and
  `main.ts` passes `PRODUCT_NAME` at every resolution (`vendor/dsh-harness/apps/desktop/src/main.ts:123`,
  `:470`, `:941`, `:1508`); the welcome preload receives it through `--dsh-welcome-product`
  (`vendor/dsh-harness/apps/desktop/src/welcome-window.ts:42`–`:45`). The welcome page draws the upstream
  wordmark only for the upstream name and otherwise draws the build's name as text
  (`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:186`–`:188`).
- A packaged application is not a development shell: `devTools: !app.isPackaged`
  (`vendor/dsh-harness/apps/desktop/src/main.ts:335`), `developerItems()` returns nothing when packaged
  (`vendor/dsh-harness/apps/desktop/src/main.ts:1261`), `developerShortcuts` is empty when packaged (`:1291`), and the developer submenu is
  added only when unpackaged (`:1285`, `:1297`). Adding any of them back hands a shipped product a reload,
  a Host restart or a debugging target.
- The gateway ensure never writes the record: it takes `start.lock` (`vendor/dsh-harness/apps/desktop/src/gateway-ensure.ts:94`),
  writes `launch.json` (`:227`) and starts `dsh --profile gateway` detached (`:231`); the gateway itself
  writes `state.json`, and the shell only reads it. A second writer here would give the home two
  disagreeing records.
- An unprepared home is refused before a child is started, and a failed start is reported at once. The two
  records the gateway start needs are `runtime/record.json` and `profiles/gateway/package.json`
  (`vendor/dsh-harness/apps/desktop/src/gateway-ensure.ts:205`–`:216`); `waitForGateway` returns as soon as
  the process it started is gone (`:121`–`:124`), so a gateway that exits on a broken profile is reported in
  about one polling interval, not after the 180 s budget. The refusal is `GatewayHomeUnavailable`
  (`:168`–`:184`) whose sentence names `home-unavailable`, the missing part and `uniterra install`.
- `app.setAppLogsPath()` is called before ready (`vendor/dsh-harness/apps/desktop/src/main.ts:121`) and
  the cached UI language is read at module scope (`vendor/dsh-harness/apps/desktop/src/main.ts:109`), so the first fatal dialog is both
  localized and able to name its log directory.
- Unpackaged launches require `DSH_DESKTOP_PRIMARY_RUNTIME_DIR` (`vendor/dsh-harness/apps/desktop/src/main.ts:259`) and prefer
  `DSH_DESKTOP_PNPM_ENTRY` / `DSH_DESKTOP_DSH_DIR` over the build tree (`vendor/dsh-harness/apps/desktop/src/main.ts:250`).

## Verify

```sh
cd vendor/dsh-harness
pnpm vitest run apps/desktop/tests/single-instance.spec.ts \
  apps/desktop/tests/quit-confirmation.spec.ts \
  apps/desktop/tests/web-document.spec.ts \
  apps/desktop/tests/update-coordinator.spec.ts
# build the main/preload bundles (not run by this study)
pnpm --filter @deepseek-ai/dsh-desktop run bundle
# unpackaged launch from the repo, which takes the DesktopHostProcess owner
pnpm --filter @deepseek-ai/dsh-desktop exec tsx scripts/dev.ts
```

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/apps/desktop/scripts/` | its own argv entry points for packaging, signing, publication and upload (`package-target.ts`, `upload-target.ts`, `publish-desktop-ci.ts`, `windows-signing-preflight.ts`, `sign-primary-runtime.ts`); `desktop-publish.ts` is a library reached from `publish-desktop-ci.ts`, never run from a terminal, and the app process calls none of them — verified by round 2: vendor/dsh-harness/apps/desktop/scripts/AGENTS.md | 2 |
| `vendor/dsh-harness/apps/desktop/renderer/` | static documents loaded as separate browser documents: `update-dialog.html` and `mandatory-update.html` through `dsh-app://shell/`, `welcome.html` and the login placeholder `policy-login-loading.html` through `loadFile` (`file://`); each has its own script, and all but the preload-free placeholder have a paired preload — verified by round 2: vendor/dsh-harness/apps/desktop/renderer/AGENTS.md | 2 |
| `vendor/dsh-harness/apps/desktop/src/client/` | the native welcome renderer bundle, built from `welcome.tsx` into `lib/welcome/welcome.js` by the inline Vite config, with its own IPC surface | 2 |

`vendor/dsh-harness/apps/desktop/src/updates/electron-updater/` is not a package root: it exports three
adapters (channel selection, target discard, HTTP executor) with no entry point of its own, and their
decisions are covered by `B19`–`B24` above.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/apps/desktop`
- re-check: at the product-identity and CLI-less-backend change (2026-12-04, uncommitted at writing)
  `src/main.ts` gained the product constants, the `DSH_HOME` default, `app.setName`/`setPath('userData')`,
  `devTools: !app.isPackaged`, the packaged menu gates, the About name from the constant, both URL schemes
  and the third backend owner (`B27` is new); `src/remote-host.ts` exported `GatewayRecord`,
  `readGatewayRecord` and `probeGatewayRecord` without changing the class's refusals; `src/gateway-ensure.ts`
  entered. Every `main.ts:NNN` citation was re-mapped from the diff's hunks (+28 lines before the backend,
  +30 in the menu, +5 at the URL schemes, +2 at the entry), the branch rows for the menu/devtools and the
  host construction were rewritten, and the two graphs that cite moved lines were re-rendered. The
  `remote-host` and `gateway-ensure` claims were read from source: attach, no stop, update refusal, unknown
  quit inspection and no drag authorization are unchanged.
- re-check: at the owner-usability change (2026-12-05, uncommitted at writing) `src/main.ts` resolves the
  home through the new `src/product-home.ts` (declining an inherited home no uniterra install prepared),
  names the product in every locale resolution, passes the product version to the About panel and the
  ensured gateway, and passes the name to the welcome preload; `src/gateway-ensure.ts` gained the
  prepared-home preflight and the fast failure; `src/locale.ts`, `src/welcome-window.ts`,
  `src/preload-welcome.ts`, `src/client/WelcomePage.tsx` and `renderer/welcome.css` carry the product name;
  `src/product-version.ts` and the four test files entered. `B27` was rewritten (the refusal is named and
  fast), the DSH_HOME invariant was replaced, and every `main.ts`/`gateway-ensure.ts` citation was re-mapped
  (+7 before the product-version helper, +19 after it; +49 after the preflight, +50 after the host class)
  and re-opened. The welcome window's preload argument and the wordmark rule were read from source.
<!-- study:end -->
