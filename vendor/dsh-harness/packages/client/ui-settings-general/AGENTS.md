# @deepseek-ai/dsh-client-ui-settings-general

<!-- study:begin -->
## Scope

This package is the dsh web client's Settings shell and the copy that belongs to no single feature. It fills the sidebar's `sidebar.settings` hole with the trigger row, the portalled dialog, the section nav rail and the onboarding stage; it declares the `settings.*` child slots that feature packages register pages and rows into; and it contributes the ownerless pieces itself: trigger/header/close chrome, the General section with the Coding Tools switch and version row, the Desktop update-channel row and toast, the loopback-only "open configuration file" action, the `settings` locale dictionaries, and the Host-release-change dialog. Callers are the host UI composition (a Cordis client plugin) and the end user through what those slots render and what the `settings.open` command does.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin `apply` | `ctx.plugin()` on `@deepseek-ai/dsh-client-ui-settings-general` from a profile row | `vendor/dsh-harness/packages/client/ui-settings-general/src/index.ts:22` |
| Client plugin `apply` | module row `@deepseek-ai/dsh-client-ui-settings-general/client` in the Web client composition | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:84` |
| Command `settings.open` | Cmd/Ctrl+`,` on Desktop; Cmd/Ctrl+Alt+`,` on Web; aliases `settings`, `preferences` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:213` |
| Slot `sidebar.settings` occupancy | the sidebar renders the occupant, which is `SettingsRoot` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:232` |
| Slots `settings.trigger` / `settings.header` / `settings.close` | rendered by the shell itself; registrants (and the shell's own chrome entries) replace the fallback | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:251` |
| Slot `settings.section` (`general`, order 0) | the nav rail; its label is the thunk `() => t('general.nav')` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:266` |
| Slots `settings.general.item` / `settings.action` / `settings.onboarding` | rows inside General, the panel's header action, and one mounted onboarding step | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:85` |
| Slots `shell.overlay` / `sidebar.toggle.badge` | release-change modal and channel toast; Desktop update badge on the sidebar expand button | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:117` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Host settings form is demand-only | the Host registers the `settings` form with `auto: false`, so booting a profile that loads this package opens no settings surface; nothing is projected to the browser | `child.settings.configure({ auto: false }, ctx.fiber)` — config key `auto`, default `false` | `vendor/dsh-harness/packages/client/ui-settings-general/src/index.ts:23` | boot a profile whose row loads this package; no settings dialog appears | default for this entry point; `ctx.inject(['settings'], …)` makes the whole file a no-op when the settings service is absent |
| `B02` | Shell exists only with `settings/describe` access | with access, the trigger, dialog, nav, onboarding and the `settings.open` command all come into being; without it the sidebar hole stays empty and the shortcut never registers | `ctx.remoteAccess.whenAccess('settings/describe', () =>` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:208` | a Host that does not expose the settings describe face: no Settings button in the sidebar | `cross: api-remote-access` owns the access verdict; the returned disposer drops command and slot together (`:248`) |
| `B03` | Shortcut blocked by another modal | the keystroke is consumed with `{ status: 'blocked', reason: 'modal' }` — no dialog opens and the topmost modal stays | `if (modal !== null && modal !== 'settings') return { status: 'blocked', reason: 'modal' }` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:224` | press Cmd+, on macOS while the Host-release-change dialog is topmost | `modals: ['settings']` plus `regions: ['page', 'editable', 'terminal']` (`:222`) make the command reachable from the composer, an editor and the terminal |
| `B04` | Shortcut toggles Settings closed | pressing the same shortcut while Settings is the topmost modal closes it instead of no-op | `if (modal === 'settings') closeTopModal(document)` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:226` | press Cmd+, twice in a row; the second closes the panel | cross: `ui-primitives` owns `closeTopModal` |
| `B05` | Shortcut opens Settings (default) | the store's `open` becomes true and the panel mounts on the last `activeId` (or the first row) | `else shellInstance.actions.open()` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:227` | press Cmd+, with no modal open | default path of the command; the shortcut resolves against the *one* `shellInstance` created at `:211`, which is also the store the mounted panel reads |
| `B06` | Open-document action only on a loopback Host | a loopback browser gets the `open-document` header action registered; any other Host gets no action at all in the panel header | `ctx.remote.$host.isLoopback` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:134` | `dsh web` on 127.0.0.1 shows "Open configuration file"; the same page reached through a tunnel does not | `cross: api-remotes` owns `$host.isLoopback`; the complement is enforced by `if (documentInjected !== undefined)` at `:255` |
| `B07` | Document action hidden until metadata is ready | the header action renders nothing while the status is `idle`, `loading` or `unavailable`, and a button only once the mirror reports `hasDocument` | `if (state.status !== 'ready') return null` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/SettingsDocumentAction.tsx:36` | a local Host with no settings document: the status settles on `unavailable` and no button ever appears | default for this component; `state.error` is only painted inside the ready branch (`:40`) |
| `B08` | Unavailable document on a held read error | with no mirrored view and an error, the status becomes `unavailable` and the diagnostic is stored; with no error the status stays `loading` | `if (mirrored.error !== null) {` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/settings-document-store.ts:86` | the first `describe` read fails and no cached view exists, so `load()` leaves the action absent instead of retrying | the enclosing guard is `if (mirrored.view === undefined)` at `:83`; `hasDocument` picks `ready`/`unavailable` at `:96` |
| `B09` | Nav section falls back to the first row | a stored `activeId` whose registrant unloaded renders the first ordered section instead; with zero rows the nav is empty and the content column renders nothing | `const active = rows.find(r => r.id === activeId)?.id ?? rows[0]?.id` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/SettingsRoot.tsx:60` | the user had `plugins` active and the plugins feature unloads; the panel shows General | `active === undefined` short-circuits the body via `{active !== undefined && renderSlot('settings.section', …)}` at `:109`; `close()` clears `activeId` (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/shell-store.ts:21`) |
| `B10` | Onboarding step mounts only on a blank main view | while a non-blank session occupies the main view, the onboarding slot renders nothing; on a ready client with no main session or a blank one, the first not-yet-completed step mounts | `return state.phase === 'ready' && (main === undefined \|\| main.blank)` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/SettingsRoot.tsx:146` | a fresh profile with no session, or the last session left blank | `cross: ui-session` owns the state; `main` is the session with `retainedBy.mainView > 0` (`:145`); an explicit request wins over this gate (`:148`) |
| `B11` | Appearing step takes the panel down | a step that becomes visible while Settings is open closes the panel, because the step marks `#root` inert and the panel portals outside `#root` | `if (appeared && open) close()` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/SettingsRoot.tsx:166` | an async first-run fact resolves while the user has Settings open; the panel closes instead of staying focusable behind the mask | only the `undefined → defined` edge counts (`:164`); an already-visible step never re-closes the panel |
| `B12` | Connecting pill held for at least 800 ms | a connection that settles in under 800 ms still shows `connecting` for the remainder, so short reconnects do not flicker; a longer attempt releases immediately | `if (remaining <= 0) return` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/SettingsRoot.tsx:197` | reconnect succeeds in 120 ms: the pill holds `connecting` for ~680 ms more | `CONNECTING_MIN_VISIBLE_MS = 800` (`:32`), `RECOVERY_CONFIRMATION_MS = 2_000` (`:29`); recovery from `disconnected`/`connecting` to `connected` shows `recovered` for 2 s (`:176`); initial connect and steady health render no indicator (`:247`) |
| `B13` | Desktop affordances gated on carrier protocol v1 | only an Electron carrier whose `protocolVersion === 1` and whose `updates.channels` is present contributes the `desktop-update-channel` row and the channel toast; the update indicator/badge read a source built from the same carrier | `if (channelBridge !== undefined) {` — with `carrier?.protocolVersion === 1` at `:109` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:110` | an ordinary browser (`globalThis.dshDesktop` undefined) shows no Desktop channel row and no badge | the update source uses the same protocol test at `:107`; bumping the carrier protocol drops both affordances silently; the carrier is read once at apply (`:106`) |
| `B14` | Version row only when the build embedded a version | the General row "Current version: …" renders only when the client build published `DSH_CLIENT_VERSION`; otherwise the row renders nothing and the item's slot has no height | `if (version === undefined) return null` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/CurrentVersionRow.tsx:12` | a source launch or partial build without the client version: no version line in General | environment branch; `process.env.DSH_CLIENT_VERSION` is frozen at build time, not a runtime config |
| `B15` | Release-change dialog only while a change is announced | the overlay renders the two-transition modal ("Service version changed") only while the page's module system reports a release change; dismissing or reloading removes it | `if (change === undefined) return null` | `vendor/dsh-harness/packages/client/ui-settings-general/src/client/HostReleasePrompt.tsx:63` | a page booted at rc.4 reconnects to a Host on rc.5: the dialog appears; returning to the page's own release closes it | `cross: ui-modules` owns `ctx.modules.entries.releaseChange`; closing, mask-click and Escape all take `dismissRelease` (`:73`), and focus lands on "Not now" (`:78`) |

Excluded from the table, because each is a presentation mirror of a state already recorded above and no caller routes differently: the wide/rail trigger label (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/chrome.tsx:26`), the Coding Tools switch's busy/`role="alert"` states (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/DeveloperToolsRow.tsx:28`), the channel selector's `disabled={busy || state === undefined}` (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/DesktopChannelRow.tsx:39`), the toast's `notice.outcome` variants (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/DesktopChannelRow.tsx:66`), the update indicator's null default (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/DesktopUpdateIndicator.tsx:70`), the nav glyph fallback (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/SettingsRoot.tsx:41`), and the `open()` concurrency guard (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/settings-document-store.ts:59`).

## Selection paths

```mermaid
flowchart TD
  EH(["host apply"]) --> P01{"child.settings.configure({ auto: false }, ctx.fiber)<br/>vendor/dsh-harness/packages/client/ui-settings-general/src/index.ts:23"}
  P01 -- "settings service injected" --> B01["B01 Host settings form demand-only"]
  EC(["client apply"]) --> P02{"ctx.remoteAccess.whenAccess('settings/describe', () =><br/>vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:208"}
  P02 -- "access never granted" --> B02["B02 no shell, no shortcut"]
  P02 -- "access granted" --> HS(["settings shell and General contributions"])
  HS --> P03{"if (modal !== null && modal !== 'settings')<br/>vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:224"}
  P03 -- "another modal is topmost" --> B03["B03 shortcut blocked"]
  P03 -- "no other modal" --> P04{"if (modal === 'settings')<br/>vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:226"}
  P04 -- "Settings is topmost" --> B04["B04 shortcut closes Settings"]
  P04 -- "Settings not open" --> B05["B05 shortcut opens Settings"]
  HS --> P05{"ctx.remote.$host.isLoopback<br/>vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:134"}
  P05 -- "loopback Host" --> B06["B06 open-document action registered"]
  HS --> P06{"if (state.status !== 'ready') return null<br/>vendor/dsh-harness/packages/client/ui-settings-general/src/client/SettingsDocumentAction.tsx:36"}
  P06 -- "status not ready" --> B07["B07 header action renders nothing"]
  HS --> P07{"if (mirrored.error !== null)<br/>vendor/dsh-harness/packages/client/ui-settings-general/src/client/settings-document-store.ts:86"}
  P07 -- "held error, no view" --> B08["B08 document status unavailable"]
  HS --> P08{"const active = rows.find(r => r.id === activeId)?.id ?? rows[0]?.id<br/>vendor/dsh-harness/packages/client/ui-settings-general/src/client/SettingsRoot.tsx:60"}
  P08 -- "activeId no longer registered" --> B09["B09 first section rendered instead"]
  HS --> P09{"return state.phase === 'ready' && (main === undefined &#124;&#124; main.blank)<br/>vendor/dsh-harness/packages/client/ui-settings-general/src/client/SettingsRoot.tsx:146"}
  P09 -- "ready and main view blank" --> B10["B10 onboarding step mounts"]
  HS --> P10{"if (appeared && open) close()<br/>vendor/dsh-harness/packages/client/ui-settings-general/src/client/SettingsRoot.tsx:166"}
  P10 -- "step appears while panel open" --> B11["B11 panel closes"]
  HS --> P11{"if (remaining <= 0) return<br/>vendor/dsh-harness/packages/client/ui-settings-general/src/client/SettingsRoot.tsx:197"}
  P11 -- "attempt shorter than 800 ms" --> B12["B12 connecting pill held"]
  HS --> P12{"if (channelBridge !== undefined)<br/>vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:110"}
  P12 -- "protocol v1 carrier with channels" --> B13["B13 Desktop channel row and toast"]
  HS --> P13{"if (version === undefined) return null<br/>vendor/dsh-harness/packages/client/ui-settings-general/src/client/CurrentVersionRow.tsx:12"}
  P13 -- "no DSH_CLIENT_VERSION in build" --> B14["B14 version row absent"]
  HS --> P14{"if (change === undefined) return null<br/>vendor/dsh-harness/packages/client/ui-settings-general/src/client/HostReleasePrompt.tsx:63"}
  P14 -- "module system reports a release change" --> B15["B15 release-change dialog"]
```

## Invariants and traps

- **One shell instance serves the panel and the command.** `shellStore` re-exports the handle with `create: () => shellInstance` (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:212`) so the registered store and the mounted component are the same object; calling `create()` again gives a second store whose `open` never reaches the rendered panel.
- **Command and slot are disposed together.** The `sidebar.settings` registration returns `() => { disposeCommand(); disposeSlot() }` (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:248`); separating them leaves a live `settings.open` shortcut pointing at a dead slot after the declarer collapses.
- **Nav rows are cached on two versions, not one.** `getSnapshot` rebuilds only when `ctx.slots.getVersion('settings.section')` *or* `ctx.locale.getSnapshot().revision` moves (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:165`) and subscribes to both (`:180`); dropping the locale revision leaves nav labels in the previous language, dropping the ledger version drops newly registered sections.
- **Nav row defaults are supplied at projection time.** `id: e.options.id ?? '', order: e.options.order ?? 0, label: resolveSlotLabel(e.options.label) ?? ''` (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:171`) — an unlabeled section renders an empty cell rather than an error.
- **Icons are per-id and single.** The rail renders `settings.section.icon` with `{ only: row.id, fallback: navIcon(row.id) }` (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/SettingsRoot.tsx:92`); the first registration for that id wins and the gear fallback (`:41`) only applies when none registered.
- **The panel is portalled beside `#root`, never inside it.** `createPortal(…)` into `document.body` (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/SettingsRoot.tsx:70`, body at `:113`) exists so `body > :not(#root)` subtracts it from a window drag region a later chrome row declares; moving it inside `#root` lets that drag region swallow the panel's controls.
- **Onboarding owns the viewport.** The step marks `#root` inert, so an open panel must be closed rather than left focusable (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/SettingsRoot.tsx:166`); a step that is still deciding renders nothing (`:270`), which is why the gate at `:148` matters.
- **Late IPC replies must not overwrite the shell's actual channel.** `select()` captures `revision` and only accepts the result when `revision === this.revision` (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/desktop-channel-source.ts:65`), and `dispose()` flips `live` so pending responses are dropped (`:91`); removing either lets a stale save re-assert an outdated channel.
- **The configuration toast only reports errors this window did not cause.** `notify` excludes a pending own save and an `uncertain` notice and `cleanup` errors (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/desktop-channel-source.ts:40`); that predicate is the only reason a failed user save does not also pop a "settings file error" toast.
- **The document store subscribes before it awaits.** `load()` installs the mirror subscription with `??=` before `ensure()` (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/settings-document-store.ts:44`); swapping the order can miss the update that carries `hasDocument`.
- **The electron bridge is read exactly once, at apply.** `const carrier = (globalThis …).dshDesktop` (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:106`) means a preload installed after activation is never observed — not enforced anywhere else.
- **Local imports keep the extension** (`./SettingsRoot.tsx`, `../types.ts`) and cross-package values come only from `ui-primitives`, `ui-slots`, `client-store` and `client-shortcuts`; other plugin packages appear as `import type` with declaration merging (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:11`–`29`) — a value import from a sibling plugin fails the client bundle purity gate.
- **Every string is dictionary-owned.** `NS = 'settings'` (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/index.ts:70`) with the `LocaleNamespaceMap` merge at `:62` and the eight dictionaries registered at `:104`; all eight dictionaries are objects in `vendor/dsh-harness/packages/client/ui-settings-general/src/client/locales.ts`, so a key added to one language and not the others renders as the raw key in that language.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/client/ui-settings-general/tests       # this package's 10 specs
pnpm run test:gui                                               # client + host suites (vitest run packages/client packages/host)
pnpm --filter @deepseek-ai/dsh-client-ui-settings-general bundle # rebuild lib/client.js before probing a live dsh web
pnpm run verify-client-ui-i18n                                  # copy ownership gate
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/*.json` carry only per-locale package metadata (`meta.title`), `tests/` holds specs, and `src/client/locales.ts` holds the dictionaries themselves.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-settings-general`
<!-- study:end -->
