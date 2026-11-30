# dsh-desktop renderer

<!-- study:begin -->
## Scope

The static browser documents the Electron shell shows instead of the workspace: the welcome window's
page, the update confirmation dialog, the mandatory-update overlay, and the login window's local
placeholder. Each document is plain HTML plus an optional script pair; it owns no state, reads the view
its preload (or, on Windows, a MessagePort shim) hands it, and sends back only a response index or a
named action with a version. What a caller observes is the copy, which buttons exist, the progress line,
the error line and the download-page fallback of a shell document, and which action a click sends. The
parent file owns the `dsh-app://` protocol arm, `if (url.hostname === 'shell') return
serveWebDocument(request, join(app.getAppPath(), url.pathname === '/design-platform.css' ? 'lib/welcome'
: 'renderer'))`, which serves the shell documents — `update-dialog.html` and
`mandatory-update.html` (`vendor/dsh-harness/apps/desktop/src/main.ts:800-801`,
`vendor/dsh-harness/apps/desktop/AGENTS.md`, `B11`); `welcome.html` and `policy-login-loading.html` are
`loadFile` documents and never take that arm (`vendor/dsh-harness/apps/desktop/src/welcome-window.ts:120`,
`vendor/dsh-harness/apps/desktop/src/policy-test-auth.ts:127`). This file starts at the loaded document.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `welcome.html` | `BrowserWindow.loadFile('<app>/renderer/welcome.html')`, so a `file://` base | `vendor/dsh-harness/apps/desktop/src/welcome-window.ts:120` |
| `update-dialog.html` | `dsh-app://shell/update-dialog.html` in a shell-owned modal | `vendor/dsh-harness/apps/desktop/src/update-dialog.ts:43` |
| `mandatory-update.html` | `dsh-app://shell/mandatory-update.html` — standalone window, or an `<iframe>` inside the workspace window on win32 | `vendor/dsh-harness/apps/desktop/src/mandatory-update-window.ts:48` |
| `policy-login-loading.html` | `loadFile('renderer/policy-login-loading.html', { query: { label } })`, a `file://` document with a query | `vendor/dsh-harness/apps/desktop/src/policy-test-auth.ts:127` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | welcome document | the welcome window paints the branded welcome UI — shell palette, brand font, `lib/welcome/welcome.css`, the shell `welcome.css` override and the IIFE bundle — and cannot load anything remote | no predicate; the document has one path, entered by the window load | `vendor/dsh-harness/apps/desktop/renderer/welcome.html:11` | a fresh install with no account and no API key opens the welcome window | default of this entry point; cross: `src/client/` owns the UI and this document only hosts it; `welcome.html:6` is `default-src 'none'` |
| `B02` | login placeholder label | the status line shows the localized label the main process passed in the query; with no query the line stays empty | `if (label !== null)` | `vendor/dsh-harness/apps/desktop/renderer/policy-login-loading.html:44` | `policy-login-loading.html?label=正在加载登录页面…` | default is the empty line; the document may reach nothing (`policy-login-loading.html:11`); the query is written at `src/policy-test-auth.ts:128` |
| `B03` | prompt painted | the dialog becomes visible with the main-owned title, message, detail, button labels, close label and optional folded technical details | `if (!received)` | `vendor/dsh-harness/apps/desktop/renderer/update-dialog.js:61` | opening the update-available confirmation whose view is already active | default of this entry point; the initial `status()` render applies only when no pushed view arrived first; cross: the view comes from `src/update-dialog.ts:75` |
| `B04` | prompt dismissed | the dialog fades out and every control stops responding; the dismissal itself returns no choice | `if (state === null) {` | `vendor/dsh-harness/apps/desktop/renderer/update-dialog.js:23` | the user picks "Later" and main publishes `null` at `src/update-dialog.ts:119` | |
| `B05` | stale revision ignored | the visible copy does not go backwards; a state whose revision is not newer is dropped whole | `if (view !== undefined && state.revision <= view.revision) return` | `vendor/dsh-harness/apps/desktop/renderer/update-dialog.js:28` | a keep-open action republishes revision 2 (`src/update-dialog.ts:127`), then a late revision-1 status read is ignored | |
| `B06` | Escape cancels | Escape sends the displayed prompt's `cancelId`; dismissal never selects a primary answer | `if (event.key === 'Escape' && view !== undefined) { event.preventDefault(); respond(view.cancelId) }` | `vendor/dsh-harness/apps/desktop/renderer/update-dialog.js:12` | pressing Escape on "Restart now / Later" | a response is also dropped while `responding`, before any view, or while `busyButton` is set (`update-dialog.js:6`); main rejects a revision that is no longer active (`src/update-dialog.ts:79`) |
| `B07` | overlay hidden | the blocking overlay is invisible and offers no action; a standalone window stays empty until a blocking policy arrives | `if (!view.policy.blocking) return` | `vendor/dsh-harness/apps/desktop/renderer/mandatory-update.js:11` | a healthy policy response with `blocking: false` | default of this entry point; visibility is `body.update-dialog.visible` (`renderer/update-dialog.css:30-31`) |
| `B08` | embedded port bridge | on win32 the document defines `window.dshMandatoryUpdate` as a MessagePort shim fed by the host overlay; in a standalone window the preload-exposed API is read instead | `if (window.parent !== window && window.dshMandatoryUpdate === undefined) {` | `vendor/dsh-harness/apps/desktop/renderer/mandatory-update-frame.js:2` | a blocking policy on win32 mounts the iframe at `src/preload-mandatory-overlay.ts:34` | cross: the embed is win32-only (`src/mandatory-update-window.ts:52`); the standalone preload exposes the API only when `location.href` is exactly the page (`src/preload-mandatory.ts:16`) |
| `B09` | bridge handshake | only a trusted connect from `dsh-app://app` carrying exactly one port is accepted, and only the first; anything else is dropped and the document never receives state | `if (!event.isTrusted \|\| event.source !== window.parent \|\| event.origin !== 'dsh-app://app'` | `vendor/dsh-harness/apps/desktop/renderer/mandatory-update-frame.js:25` | the overlay posts `{ type: 'dsh-mandatory-connect' }` with a MessageChannel port from the `dsh-app://app` preload (`src/preload-mandatory-overlay.ts:42`) | the guard continues on line 26: `\|\| event.data?.type !== 'dsh-mandatory-connect' \|\| event.ports.length !== 1 \|\| port` |
| `B10` | download offered | the primary button reads "Download update", or "Retry update" after a failed download, and sends action `download` with the current version; the progress bar appears only while `downloading` | `if (downloadable) { primary = failed ? messages.updateRetry : messages.updateDownload; action = 'download' }` | `vendor/dsh-harness/apps/desktop/renderer/mandatory-update.js:31` | policy blocking with `phase: 'available'` and version `1.0.1-nightly.1` | progress at `renderer/mandatory-update.js:63`; version and revision are passed at line 103; main rejects an unlisted action (`src/mandatory-update-window.ts:81`) |
| `B11` | install offered | the primary button reads "Continue update" when the confirmation was deferred, otherwise "Retry update", and sends action `install` | `if (ready) { primary = view.deferred ? messages.mandatoryContinue : messages.updateRetry; action = 'install' }` | `vendor/dsh-harness/apps/desktop/renderer/mandatory-update.js:32` | download completed, `phase: 'ready'`, no active confirmation | |
| `B12` | task confirmation | title and detail switch to the confirmation copy, the primary becomes "Stop tasks and update" or "Install and Restart", and "Update later" appears only while tasks are running | `if (confirming) {` | `vendor/dsh-harness/apps/desktop/renderer/mandatory-update.js:38` | `phase: 'ready'` with one running Host task, so `confirmation.active` is true | `later` visibility at `renderer/mandatory-update.js:77`; a held primary is blurred at line 93; the version/revision pair is sent at line 103 and checked at `src/mandatory-update-window.ts:86` |
| `B13` | restart in progress | the title reads "Preparing to restart…" while the detail says tasks are being stopped or the app will restart shortly, and every action disappears | `if (view.restart !== undefined) {` | `vendor/dsh-harness/apps/desktop/renderer/mandatory-update.js:44` | approval followed by `preparingRestart(true)`, so `restart: 'stopping-tasks'` | |
| `B14` | failure surface | the error line appears (except during a confirmation) and the download-page fallback becomes eligible: "Check again", "Download from the official website" (or "Open the official download page again"), "Copy download link", and after a copy failure a read-only "Download link" address | `failed \|\| update.phase === 'idle' \|\| view.error !== undefined` | `vendor/dsh-harness/apps/desktop/renderer/mandatory-update.js:27` | an install failure with `preparationFailure: 'fullscreen-timeout'` shows the fullscreen-timeout copy | message precedence `renderer/mandatory-update.js:49-55`; a configuration error relabels refresh (line 78) and suppresses technical details (line 69); a rejected IPC sets `localError` (line 104) |
| `B15` | keyboard block | Escape never dismisses a blocking overlay and a held Enter/Space does not re-activate the focused button; the overlay ends only through its buttons | `if (event.key === 'Escape' \|\| (event.repeat && ['Enter', ' '].includes(event.key))) event.preventDefault()` | `vendor/dsh-harness/apps/desktop/renderer/mandatory-update.js:113` | holding Enter on "Download update" sends one action | a repeated click is dropped by `event.detail <= 1` (`renderer/mandatory-update.js:110`); `act` drops a second action while one is in flight (`renderer/mandatory-update.js:99`) |

Excluded, each for one reason: the palette script (presentation only, mirroring the parent's exclusion of
the `nativeTheme` palette broadcasts — `vendor/dsh-harness/apps/desktop/renderer/shell-theme.js:3`); the
Tab focus trap (`renderer/update-dialog.js:13-21`, focus movement only); the `hidden`/`open` toggles that
only display an already-decided string (`renderer/update-dialog.js:35-41`,
`renderer/mandatory-update.js:68-71`); the primary/secondary button classes, the derived `actions`
container visibility and the 150 ms fade (`renderer/update-dialog.css:30-31`); and the busy-button
spinner (`renderer/update-dialog.js:48`, presentation of state the main process owns).

## Selection paths

```mermaid
flowchart TD
  E1(["welcome: loadFile(renderer/welcome.html)"])
  E2(["prompt: dsh-app://shell/update-dialog.html"])
  E3(["policy: dsh-app://shell/mandatory-update.html"])
  E4(["login: loadFile(renderer/policy-login-loading.html?label=…)"])
  P1{"state === null<br/>update-dialog.js:23"}
  P2{"state.revision <= view.revision<br/>update-dialog.js:28"}
  P3{"!view.policy.blocking<br/>mandatory-update.js:11"}
  P4{"window.parent !== window && window.dshMandatoryUpdate === undefined<br/>mandatory-update-frame.js:2"}
  P5{"trusted connect with one port<br/>mandatory-update-frame.js:25"}
  P6{"event.key === 'Escape' && view !== undefined<br/>update-dialog.js:12"}
  P7{"downloadable<br/>mandatory-update.js:31"}
  P8{"ready<br/>mandatory-update.js:32"}
  P9{"confirming<br/>mandatory-update.js:38"}
  P10{"view.restart !== undefined<br/>mandatory-update.js:44"}
  P11{"failed || update.phase === 'idle' || view.error !== undefined<br/>mandatory-update.js:27"}
  P12{"Escape or a held Enter/Space<br/>mandatory-update.js:113"}
  B01["B01 welcome document (default)"]
  B02["B02 login placeholder label"]
  B03["B03 prompt painted (default)"]
  B04["B04 prompt dismissed"]
  B05["B05 stale revision ignored"]
  B06["B06 Escape cancels"]
  B07["B07 overlay hidden (default)"]
  B08["B08 embedded port bridge"]
  B09["B09 bridge handshake"]
  B10["B10 download offered"]
  B11["B11 install offered"]
  B12["B12 task confirmation"]
  B13["B13 restart in progress"]
  B14["B14 failure surface"]
  B15["B15 keyboard block"]

  E1 --> B01
  E2 --> P6
  E2 --> P1
  P6 -- "yes" --> B06
  P1 -- "yes" --> B04
  P1 -- "no" --> P2
  P2 -- "yes" --> B05
  P2 -- "no" --> B03
  E3 --> P12
  E3 --> P3
  P12 -- "yes" --> B15
  P3 -- "yes: default" --> B07
  P3 -- "no" --> P4
  P4 -- "yes: bridge installed" --> B08
  P4 -- "yes: then the handshake" --> P5
  P4 -- "no: preload API" --> P7
  P5 -- "no: dropped" --> B09
  P5 -- "yes" --> P7
  P7 -- "yes" --> B10
  P7 -- "no" --> P8
  P8 -- "yes" --> B11
  P8 -- "no" --> P9
  P9 -- "yes" --> B12
  P9 -- "no" --> P10
  P10 -- "yes" --> B13
  P10 -- "no" --> P11
  P11 -- "yes" --> B14
  E4 --> B02
```

## Invariants and traps

- `welcome.html` is loaded with `loadFile`, so its `../lib/welcome/*` links and the bundle's
  `assets/welcome-brand.svg` resolve against the `file://` base — enforced by
  `vendor/dsh-harness/apps/desktop/src/welcome-window.ts:120`. Only `/design-platform.css` is mapped into
  `lib/welcome` (`vendor/dsh-harness/apps/desktop/src/main.ts:800-801`), so requesting the same document
  through `dsh-app://shell/` yields 404s for its styles and bundle.
- `design-platform.css` in both dialogs is the one shell path served from `lib/welcome` — enforced at
  `vendor/dsh-harness/apps/desktop/src/main.ts:801`. The dialogs' alias tokens come from that file; moving it
  leaves both modal surfaces unstyled.
- `mandatory-update-frame.js` must stay the script before `mandatory-update.js` — enforced by document order at
  `vendor/dsh-harness/apps/desktop/renderer/mandatory-update.html:37-38`; the page script reads
  `window.dshMandatoryUpdate` at `renderer/mandatory-update.js:2`. Deferring or reordering the shim leaves
  `api` undefined in the embedded overlay, and the same blank document appears outside the win32 iframe
  because the preload exposes the API only for the exact page URL
  (`vendor/dsh-harness/apps/desktop/src/preload-mandatory.ts:16`); the page script then throws at
  `renderer/mandatory-update.js:118` before any state is read.
- Shell copy is text only: every server- or policy-supplied string is written with `textContent`, never
  parsed — `vendor/dsh-harness/apps/desktop/renderer/mandatory-update.js:59-60, 70-71` and
  `renderer/update-dialog.js:33-40`; `tests/update-error-renderer.spec.ts:210-217` asserts markup renders
  literally.
- Show/hide is the `visible` class plus `[hidden] { display: none !important }` — enforced at
  `vendor/dsh-harness/apps/desktop/renderer/update-dialog.css:29-31`. An element that carries `hidden` in
  the markup (`renderer/update-dialog.html:13`) can only be revealed by removing the attribute, which
  `renderer/update-dialog.js:53` does.
- The dialog's `responding` latch re-arms only when a later view with a newer revision is rendered or when
  the IPC rejects — `vendor/dsh-harness/apps/desktop/renderer/update-dialog.js:8, 29`. A response that
  resolves without a following `changed` push leaves the dialog unable to answer; the main process always
  publishes (`vendor/dsh-harness/apps/desktop/src/update-dialog.ts:118-129`).
- Escape never accepts and never dismisses a blocking overlay — `renderer/update-dialog.js:12` sends
  `cancelId`, `renderer/mandatory-update.js:113` cancels the default; main independently rejects a stale
  revision (`vendor/dsh-harness/apps/desktop/src/update-dialog.ts:79`).
- The embedded bridge accepts exactly one port, only from `dsh-app://app`, only from a trusted
  `dsh-mandatory-connect` — `vendor/dsh-harness/apps/desktop/renderer/mandatory-update-frame.js:25-26`; the
  host must post to `dsh-app://shell` (`vendor/dsh-harness/apps/desktop/src/preload-mandatory-overlay.ts:42`).
  A second connect is ignored, and an action before the connect throws inside `action()`, which
  `renderer/mandatory-update.js:104` surfaces as the failure message.
- A blocking overlay runs one action at a time: `act` returns while `busy` unless the action is navigation
  or part of a confirmation — `vendor/dsh-harness/apps/desktop/renderer/mandatory-update.js:99`; approval
  carries the confirmation's version and revision (`renderer/mandatory-update.js:103`), which main checks
  (`vendor/dsh-harness/apps/desktop/src/mandatory-update-window.ts:86`).
- These documents cannot reach the network: `default-src 'none'` (`renderer/welcome.html:6`,
  `renderer/policy-login-loading.html:11`), `connect-src 'none'` (`renderer/update-dialog.html:6`,
  `renderer/mandatory-update.html:6`), `img-src 'none'` in the mandatory overlay. A new remote font, image
  or endpoint fails without a visible error.
- `shell-theme.js` runs before the page script in every document (`renderer/welcome.html:14`,
  `renderer/update-dialog.html:12`, `renderer/mandatory-update.html:13`) and is the only writer of
  `data-ds-dark-theme`; the CSS keys dark `color-scheme` and the modal border off it
  (`renderer/update-dialog.css:8, 11`).

## Verify

```sh
cd vendor/dsh-harness
pnpm vitest run apps/desktop/tests/update-error-renderer.spec.ts \
  apps/desktop/tests/shell-theme.spec.ts \
  apps/desktop/tests/policy-login-loading.spec.ts
```

The first suite runs `update-dialog.js` and `mandatory-update.js` in jsdom against the real HTML and the
main-process view types; the other two cover the shared theme script and the login placeholder. The
embedded bridge (`renderer/mandatory-update-frame.js`) has no unit test — the fixtures only whitelist it
(`apps/desktop/tests/fixtures/local-updater.mjs:234`), so a change there is verified by launching the app
on Windows (`pnpm --filter @deepseek-ai/dsh-desktop exec tsx scripts/dev.ts`).

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` `assets/` holds two static files
(`welcome-brand.svg`, `window-material.css`) consumed by `renderer/welcome.css:1` and `src/client/`, but no
script or package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `2` for `vendor/dsh-harness/apps/desktop`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/apps/desktop/renderer`
<!-- study:end -->
