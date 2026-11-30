<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-client-ui-sidebar-browser` gives the right Sidebar an HTTP(S) Browser tab type: an address bar, Back/Forward/Reload, an optional embedding-sandbox toggle and an "open externally" control, over a page carrier it does not own. What callers get is one tab kind (`kind: 'browser'`, multi-instance, `priority: 'builtin'`) whose address is validated against a fixed `http`/`https` allowlist before any navigation, whose navigation history is persisted per Session, and whose price is provider-dependent: a sandboxed `<iframe>` on the Web (`desktop === undefined`), or a leased Electron guest (`<webview>`) in the desktop shell. The host half is an empty mount point; all behaviour is in `src/client/`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin `apply(ctx)` | Client loader imports `@deepseek-ai/dsh-client-ui-sidebar-browser/client`; needs `slots`, `locale`, `sidebarRight`, `sidebarRightTabs` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/index.ts:43` |
| Host companion `apply()` | package `main` (`lib/index.js`) through the Host loader | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/index.ts:4` |
| Shortcut command `browser.new` | `ctx.shortcuts.register` with `regions: ['page', 'editable', 'terminal']`, default `primary+T` (desktop) / `primary+alt+T` (web) | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/index.ts:59` |
| `parseBrowserAddress(input, applicationOrigin)` | module fn used by the address box, typed open and the desktop popup relay; package tests import it through `./src/*` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/url.ts:25` |
| Tab occurrence `mount(request)` | `BrowserInjected.mount` handed to the `sidebar.right.pane.tab` seat | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/BrowserController.ts:225` |
| `browserWorkspace(source, sessionId, signal)` | called by the Electron page factory once per guest initialization | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/electron/workspace.ts:11` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Web iframe provider | the tab renders a sandboxed `<iframe data-sidebar-browser-frame="iframe">`; `frame.sandboxEnabled` starts `true` so the sandbox toggle is offered | `desktop === undefined` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/index.ts:97` | `dsh web` in a plain browser, where `globalThis.dshDesktop` is undefined | default for the plugin entry point |
| `B02` | Desktop Electron provider | the tab gets a leased guest `<webview>` whose storage is per Workspace; the tab type is registered with `keepMounted: desktop !== undefined`, so bodies survive hiding | `carrier?.protocolVersion === 1` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/index.ts:72` | desktop shell sets `window.dshDesktop = { protocolVersion: 1, browser }` | cross: `dsh-api-workspace-controller` supplies the storage account; a `protocolVersion` of 2 falls back to `B01` |
| `B03` | Shortcut refused | the key does nothing except report `{ status: 'blocked', reason: t('shortcut.noSession') }` | `target === undefined` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/index.ts:61` | `primary+T` with no resolvable Session target under the focused element | |
| `B04` | Shortcut opens a tab | one new `browser` tab is opened for the resolved Session target | `status: 'handled'` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/index.ts:62` | `primary+T` while a conversation is focused | default for the shortcut entry point; cross: `dsh-client-ui-sidebar-right` owns `openTabFromTarget` |
| `B05` | Empty address | navigation stop; the toolbar shows the `error.empty` banner | `trimmed === ''` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/url.ts:27` | submit the address box with only spaces | |
| `B06` | Credentials refused | navigation stop; `error.credentials` banner, no request is made | `url.username !== '' \|\| url.password !== ''` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/url.ts:33` | `https://user:pw@example.com/` | |
| `B07` | Own document refused | navigation stop; `error.application-origin` banner, so the Browser cannot embed the GUI itself | `url.origin === new URL(applicationOrigin).origin` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/url.ts:37` | enter the GUI's own URL (`window.location.origin`) | an unparsable `applicationOrigin` cannot grant access (`url.ts:38`) |
| `B08` | Non-web scheme refused | navigation stop; `error.protocol` banner | `reason: 'protocol'` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/url.ts:44` | `mailto:cursor@example.com` or `file:///etc/passwd` | the gate it falls through is `url.ts:34` |
| `B09` | Address accepted | `ok: true` with `kind: 'https'`/`'http'`, the parsed `url.href`, and `title` = hostname; the request reaches the provider | `url.protocol === 'https:' \|\| url.protocol === 'http:'` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/url.ts:34` | `example.com` | default for the address entry point; a scheme-less value is prefixed `https://` (`url.ts:30`) |
| `B10` | Address becomes unknown | `frame.address` flips `loading` → `known` on the first load of a revision and `known` → `unknown` on a further load of the same revision: Back and Forward disable, the box gains `address.changed`, and the external control disables | `navigation.status === 'known'` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/BrowserNavigation.ts:126` | click a link inside the iframe that loads a new document | cross: `BrowserBody.tsx:73` and `BrowserBody.tsx:82` render the disabled controls; the iframe cannot read cross-origin URLs |
| `B11` | Saved address offered, not loaded | a restore panel with the saved title/URL and a Restore button; no page starts until the button is pressed | `frame.target === undefined` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/BrowserController.ts:68` | reopen a Session whose tab was last on `https://example.com` | default for the tab-occurrence entry point: `start()` loads only an explicit `initialUrl` (`BrowserController.ts:97`) |
| `B12` | Popup relayed to a new tab | an accepted popup target opens a new `browser` tab; a refused one surfaces its address-failure banner on the originating tab | `parseBrowserAddress(value, options.applicationOrigin)` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/BrowserController.ts:56` | desktop guest calls `window.open('https://example.com')` | cross: refusal reasons are `B05`–`B08`; the relay is fed by `ElectronWebViewImpl.ts:155` |
| `B13` | Desktop load failure banner | `error` carries the Electron `errorCode`/`errorDescription` and the toolbar renders `load.failed.detail`; the guest keeps its Back/Forward reported state | `failure.isMainFrame && failure.errorCode !== -3` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/electron/ElectronWebViewImpl.ts:180` | navigate the guest to an unresolvable host (`errorCode` -105) | `-3` (`ERR_ABORTED`) is suppressed, so a cancelled navigation shows no banner |
| `B14` | Workspace-keyed desktop storage | sessions inside a Workspace share one browser storage account; an ungrouped session gets its own | `workspace === undefined` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/electron/workspace.ts:32` | two tabs of sessions in `/Users/x/proj` share cookies; a loose session uses `session:<id>` | cross: `WorkspaceSource.getSnapshot().items` belongs to `dsh-api-workspace-controller` |
| `B15` | Sandbox control visibility | the toggle button exists only for providers that expose `sandboxEnabled`; toggling it while a page is loaded reloads that page under the new policy and, when off, shows the `sandbox.warning` status line | `sandboxed !== undefined` | `vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/view/BrowserBody.tsx:102` | Web iframe tab: button present; desktop guest tab: no button | reload on toggle at `IframeImpl.ts:81`; the iframe policy string is fixed (`IframePresentation.ts:7`) |

Excluded, because no caller-observable difference: the host half `apply()` (`vendor/dsh-harness/packages/client/ui-sidebar-browser/src/index.ts:4`) is an empty body — the package's `dsh.client.platform: 'web'` row is what mounts the browser half, so there is no conditional to inventory; provider `dispose()` idempotency guards (`BrowserController.ts:147`, `IframeImpl.ts:67`) only join an existing promise; and `IframePresentation.render()` returning early on a missing document or host (`IframePresentation.ts:69`) is a cache guard that publishes nothing.

## Selection paths

```mermaid
flowchart TD
  E1(["apply(ctx) — Client loader mount<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/index.ts:43"])
  E2(["shortcut browser.new resolve(element)<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/index.ts:59"])
  E3(["parseBrowserAddress(input, applicationOrigin)<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/url.ts:25"])
  E4(["BrowserInjected.mount(request)<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/BrowserController.ts:225"])
  E5(["Electron guest did-fail-load<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/electron/ElectronWebViewImpl.ts:178"])
  E6(["browserWorkspace(source, sessionId, signal)<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/electron/workspace.ts:11"])
  E7(["iframe load event for a revision<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/IframeImpl.ts:29"])

  P1{"desktop === undefined<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/index.ts:97"}
  P2{"carrier?.protocolVersion === 1<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/index.ts:72"}
  P3{"target === undefined<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/index.ts:61"}
  P4{"trimmed === ''<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/url.ts:27"}
  P5{"url.username !== '' || url.password !== ''<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/url.ts:33"}
  P6{"url.origin === new URL(applicationOrigin).origin<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/url.ts:37"}
  P7{"url.protocol === 'https:' || url.protocol === 'http:'<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/url.ts:34"}
  P8{"reason: 'protocol'<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/url.ts:44"}
  P9{"frame.target === undefined<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/BrowserController.ts:68"}
  P10{"parseBrowserAddress(value, options.applicationOrigin)<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/BrowserController.ts:56"}
  P11{"sandboxed !== undefined<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/view/BrowserBody.tsx:102"}
  P12{"navigation.status === 'known'<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/browser/BrowserNavigation.ts:126"}
  P13{"failure.isMainFrame && failure.errorCode !== -3<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/electron/ElectronWebViewImpl.ts:180"}
  P14{"workspace === undefined<br/>vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/electron/workspace.ts:32"}

  B01["B01 web iframe provider"]
  B02["B02 desktop Electron provider"]
  B03["B03 shortcut refused"]
  B04["B04 shortcut opens a tab"]
  B05["B05 empty address"]
  B06["B06 credentials refused"]
  B07["B07 own document refused"]
  B08["B08 non-web scheme refused"]
  B09["B09 address accepted"]
  B10["B10 address becomes unknown"]
  B11["B11 saved address offered, not loaded"]
  B12["B12 popup relayed to a new tab"]
  B13["B13 desktop load failure banner"]
  B14["B14 workspace-keyed desktop storage"]
  B15["B15 sandbox control visibility"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> B01
  E2 --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> B04
  E3 --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> P7
  P7 -- "yes" --> B09
  P7 -- "no" --> P8
  P8 --> B08
  E7 --> P12
  P12 -- "yes" --> B10
  E4 --> P9
  P9 -- "yes" --> B11
  E4 --> P10
  P10 --> B12
  E4 --> P11
  P11 -- "yes" --> B15
  E5 --> P13
  P13 -- "yes" --> B13
  E6 --> P14
  P14 --> B14
```

## Invariants and traps

- The iframe policy string is fixed and applied only when sandboxing is on — `WEB_BROWSER_SANDBOX` (`vendor/dsh-harness/packages/client/ui-sidebar-browser/src/client/view/IframePresentation.ts:7`), applied at `IframePresentation.ts:77`; turning the toggle off removes the `sandbox` attribute entirely, not a looser list.
- Iframe sandboxing defaults to on (`sandboxed = true`, `IframeImpl.ts:14`); a provider that never publishes `sandboxEnabled` leaves the control hidden rather than defaulting it off (`sandboxEnabled: undefined`, `BrowserFrame.ts:50`).
- History is bounded at 100 application-known entries per tab (`MAX_BROWSER_HISTORY`, `BrowserNavigation.ts:6`) and the oldest are spliced off after a push (`BrowserNavigation.ts:81`) — long-lived tabs lose their oldest Back targets.
- Addresses are bounded at 16 KiB (`MAX_BROWSER_URL_LENGTH`, `url.ts:4`), refused as `'invalid'` at `url.ts:28`; this bound exists to cap persisted navigation state.
- Saved navigation never auto-navigates: `mount` publishes the checkpoint (`BrowserController.ts:156`) and only `start(initialUrl)` with an explicit URL loads a page (`BrowserController.ts:97`). Removing the panel without an explicit restore is the intended outcome.
- Submitting the address that is already current reloads instead of pushing a history entry — precedence is reload over navigate (`IframeImpl.ts:53`); the desktop provider has the same rule at `ElectronWebViewImpl.ts:76`.
- Saved navigation is deleted only when the tab is no longer in layout, not on plugin unload (`BrowserController.ts:238`); `isTabOpen` reads `sidebarRight.openTabs` snapshots (`src/client/index.ts:91`).
- A new occurrence signal disposes the old controller before creating its replacement (`BrowserController.ts:229`); `rebind` only redirects later checkpoint writes and never re-reads history (`BrowserController.ts:140`).
- `keepMounted` follows the carrier, not preference (`src/client/index.ts:74`): Web tabs unmount their body, desktop tabs keep it, so component-local state survives hiding only in the desktop shell.
- The Electron bootstrap document is cleared from native history once per guest (`ElectronWebViewImpl.ts:212`) — a lease-bearing start URL must not become a Back target.
- Every registration goes through `ctx.effect(...)` inside `apply` (`src/client/index.ts:47`, `:73`, `:74`, `:82`, `:102`); a bare `slots.register` would leak across HMR — not enforced inside this package beyond that pattern.

## Verify

```
cd vendor/dsh-harness
pnpm run test:gui                                  # vitest run packages/client packages/host
pnpm vitest run packages/client/ui-sidebar-browser  # the package's 13 specs, including url/controller/electron lifecycle
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The two carriers (`browser/` for the iframe provider, `electron/` for the leased guest) are provider implementations behind `BrowserPage`/`BrowserFrame`, not separate plugin roots; both are registered from `src/client/index.ts:97` and `:99`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-sidebar-browser`
<!-- study:end -->
