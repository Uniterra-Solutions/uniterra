# @deepseek-ai/dsh-client-ui-sidebar

<!-- study:begin -->
## Scope

The dsh web client's navigation column: whatever the browser's left rail shows, the caller decides by filling or leaving empty the slot holes this package declares. A caller gets the column geometry (`wide` vs the 56 px rail, with the collapse crossfade and the drawer's modal semantics), the brand row with the local-build badge and its New Session action, the registration-driven global panel list with its More menu and in-memory pin list, the pointer-driven scrollbar suppression, the wheel hand-off into the `sidebar.workspaces` occupant, and the `shell.leading` window-chrome opener for a fully hidden sidebar. It owns no session, workspace or settings state: the browser is ui-workspace's, the foot is ui-settings', and every product action is proxied to `layout`, `uiWorkspace`, `slots` or an optional analytics service.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host loader `apply()` | `import '@deepseek-ai/dsh-client-ui-sidebar'` — inert, provides nothing | `vendor/dsh-harness/packages/client/ui-sidebar/src/index.ts:4` |
| Client plugin `apply(ctx)` | Loader row `@deepseek-ai/dsh-client-ui-sidebar/client`; `inject = ['slots', 'layout', 'uiWorkspace', 'locale', 'shortcuts']` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:48`, `vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:53` |
| Slot `sidebar` (the shell) | `ctx.slots.inject('sidebar', ...)` then `register({ name: 'sidebar', ... }, SidebarRoot)` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:88`, `vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:93` |
| Slot `shell.leading` (window-chrome controls) | `ctx.slots.inject('shell.leading', ...)` then `register({ name: 'shell.leading', ... }, HeaderLeadingControls)` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:113` |
| Factory `sidebar.panel.icon` | `ctx.slots.registerFactory(...)`, consumed as `renderFactorySlot('sidebar.panel.icon', { id, size, active })` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:89` |
| Slot holes for plugins | `sidebar.panellist`, `sidebar.panellist.actions`, `sidebar.workspaces`, `sidebar.settings`, `sidebar.footer.action`, `sidebar.session.action`, `sidebar.brand.mark`, `sidebar.brand.name`, `sidebar.toggle.badge` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/contract/slots.ts:29` |
| Injected panel-metadata observers | `hooks.panels`, `hooks.entryPins`, `hooks.entryActions`, `hooks.shortcuts` on `SidebarRootInjected` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/contract/slots.ts:233` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | wide column | Full-width column: brand row, New Session row, panel titles, wide section content; content frozen at the last wide width while fading | `drawer \|\| (windowsTitlebar ? !collapsed : !collapsed \|\| !settled)` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:189` | Fresh mount with `collapsed: false, width: 300, drawer: false` | default path of the `sidebar` slot; `settled` starts as `collapsed` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:182`) |
| `B02` | collapsed rail | 56 px rail: only icons, brand mark over the toggle, panel labels become tooltips, upper controls fade/slide in | `!wide && css.collapsed` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:317` | Click the toggle on Web, wait 150 ms (`COLLAPSE_SETTLE_MS`, `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:38`) | follows `B01` by precedence; the entry animation additionally requires `animateRail.current`, which a closed drawer clears (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:210`) |
| `B03` | drawer dialog | Column renders `role="dialog"`, `aria-modal`, `tabIndex=-1`, focus trap and Escape/mask close via `useModalLayer` | `drawer && !collapsed` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:219` | Viewport below 768 px with `drawer: true, collapsed: false` | default (non-drawer): no dialog semantics, no Escape handler (`role={drawer ? 'dialog' : undefined}`, `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:311`) |
| `B04` | collapse focus handoff | Focus moves to `[data-sidebar-toggle]` (drawer: `[data-sidebar-opener]`) without a ring; no scroll | `if (sidebarFocus.current !== document.activeElement && !ownsMenuFocus) return` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:224` | Focus a panel row, then collapse with the shortcut | the guarded side is the no-op: focus elsewhere stays; an opener behind a foreground modal is skipped (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:228`) |
| `B05` | inert brand | Brand row renders as a plain `span`: no tooltip, no New Session action | `darwinDesktop \|\| !canStartSession` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:361` | macOS desktop (`html[data-platform='darwin']`), or a Peer without `session/create` | default: brand is a `button` labelled `session.new.label` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:364`) |
| `B06` | New Session row | Tooltip + labelled button (rail: icon only) with the `session.new` shortcut, wrapped by `sidebar.session.action` | `canStartSession && (` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:382` | Web page whose access snapshot includes `session/create` | `canStartSession` is `useRemoteAccess('session/create')` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:177`); without it the row is absent, not disabled |
| `B07` | quiet scrollbars | Nested scroll regions draw no scrollbar; bars return on pointer entry and 2 s after leaving the column's box | `!pointerInside && css.quietBars` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:318` | Pointer moved onto the conversation | `SCROLLBAR_LINGER_MS = 2000` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:46`); the box test is at `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:256` |
| `B08` | split wheel gesture | `preventDefault` on the wheel event; both `scrollTop`s written synchronously so one gesture crosses navigation → section scroller | `const continuing = event.cancelable && event.timeStamp - lastSplit < GESTURE_GAP_MS` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/scroll-handoff.ts:63` | Second wheel event 40 ms after the first split | default: native scroll when `scroller === null \|\| event.defaultPrevented` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/scroll-handoff.ts:59`), or a horizontal/pinch event (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/scroll-handoff.ts:32`) |
| `B09` | header New Session | Window-chrome seat shows the opener **and** a New Session button reporting `position: 'titlebar'` | `desktop && canStartSession && (` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/HeaderLeadingControls.tsx:46` | Desktop host (`html[data-platform]`) with `session/create` in the access snapshot | default for Web: only the `data-sidebar-opener` button (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/HeaderLeadingControls.tsx:36`); `desktop` is the `data-platform` attribute (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/HeaderLeadingControls.tsx:29`) |
| `B10` | panel navigation | `<nav aria-label>` (localized `panels.label`) with one row per panel; nothing renders, spacing included, when empty | `panels.length > 0 && (` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:416` | One plugin registers into `sidebar.panellist` | default: no panel list at all; labels resolve in `syncPanels` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:61`) |
| `B11` | unpinned row kept | Row stays in the sidebar: Plugins always, and every row while More has no registrations | `panels.filter(({ id }) => id === FIXED_PANEL_ID \|\| !hasEntryActions \|\| !unpinned.includes(id))` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:418` | A `schedules` row after `setPinned('schedules', false)` while `sidebar.panellist.actions` is empty | the excluded side hides the row and lists it in More (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:438`); `FIXED_PANEL_ID = 'plugins'` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/panel-pins.ts:5`) |
| `B12` | More launcher | A panel-row-styled More button with `aria-haspopup`, its menu rows from `sidebar.panellist.actions`, and an unpin control on every expanded row except the fixed one | `hasEntryActions && (` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:434` | A plugin registers one More menu row | default: no More button, so `setPinned` has no UI path; `canUnpin` mirrors the same flag (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:426`) |
| `B13` | official panel analytics | One `sidebar_menu_click` with `menu_name: 'plugin'` emitted before navigation | `if (id === 'plugins') return 'plugin'` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:68` | Click the Plugins row with `productAnalytics` provided | the track call only fires when that service exists (`ctx.get('productAnalytics')?.track`, `vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:85`) |
| `B14` | cron analytics | `menu_name: 'cron'`; any other id yields no event and only navigates | `return id === 'schedules' ? 'cron' : undefined` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:69` | Click the Automation tasks row | default of `officialEntry` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:67`): `undefined` → the reporting sites at `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:87` and `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:442` are skipped |
| `B15` | pin no-op | No store write: Plugins can never leave the list, and re-setting the current state does not publish | `if (id === FIXED_PANEL_ID \|\| pinned !== current.includes(id)) return` | `vendor/dsh-harness/packages/client/ui-sidebar/src/client/panel-pins.ts:31` | `setPinned('plugins', false)`, or `setPinned('schedules', true)` while already pinned | the write side is `vendor/dsh-harness/packages/client/ui-sidebar/src/client/panel-pins.ts:32`; unregistered ids stay in the list |

## Selection paths

Shell decisions and their order of precedence; two graphs because the unit answers to two independent entry points.

```mermaid
flowchart TD
  E1(["apply(ctx)<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:53"])
  E2(["`sidebar` slot render<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:151"])
  P1{"drawer || (windowsTitlebar ? !collapsed : !collapsed || !settled)<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:189"}
  P2{"!wide && css.collapsed<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:317"}
  P3{"drawer && !collapsed<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:219"}
  P4{"if (sidebarFocus.current !== document.activeElement && !ownsMenuFocus) return<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:224"}
  P5{"darwinDesktop || !canStartSession<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:361"}
  P6{"canStartSession && (<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:382"}
  P7{"!pointerInside && css.quietBars<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:318"}
  P8{"const continuing = event.cancelable && event.timeStamp - lastSplit < GESTURE_GAP_MS<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/scroll-handoff.ts:63"}
  B01["B01 wide column"]
  B02["B02 collapsed rail"]
  B03["B03 drawer dialog"]
  B04["B04 focus stays put"]
  B05["B05 inert brand"]
  B06["B06 New Session row"]
  B07["B07 quiet scrollbars"]
  B08["B08 split wheel gesture"]
  X1(["static column, no dialog semantics<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:311"])
  X2(["native wheel scroll<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/scroll-handoff.ts:59"])
  E1 --> E2
  E2 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> X1
  E2 --> P4
  P4 -- "no" --> B04
  E2 --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P6
  P6 -- "yes" --> B06
  E2 --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> X2
```

```mermaid
flowchart TD
  E3(["`shell.leading` slot render<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:113"])
  E4(["`setPinned` call<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:84"])
  E5(["`sidebar` panel rows<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:416"])
  P9{"desktop && canStartSession && (<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/HeaderLeadingControls.tsx:46"}
  P10{"panels.length > 0 && (<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:416"}
  P11{"panels.filter(({ id }) => id === FIXED_PANEL_ID || !hasEntryActions || !unpinned.includes(id))<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:418"}
  P12{"hasEntryActions && (<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:434"}
  P13{"if (id === 'plugins') return 'plugin'<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:68"}
  P14{"return id === 'schedules' ? 'cron' : undefined<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:69"}
  P15{"if (id === FIXED_PANEL_ID || pinned !== current.includes(id)) return<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/panel-pins.ts:31"}
  B09["B09 header New Session"]
  B10["B10 panel navigation"]
  B11["B11 unpinned row kept"]
  B12["B12 More launcher"]
  B13["B13 plugin analytics"]
  B14["B14 cron analytics"]
  B15["B15 pin no-op"]
  Y1(["only the sidebar opener<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/HeaderLeadingControls.tsx:36"])
  Y2(["no nav landmark<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:416"])
  Y3(["row hidden, listed in More<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:438"])
  Y4(["no More button<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:434"])
  Y5(["no sidebar_menu_click<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:70"])
  Y6(["store write: row shows or hides<br/>vendor/dsh-harness/packages/client/ui-sidebar/src/client/panel-pins.ts:32"])
  E3 --> P9
  P9 -- "yes" --> B09
  P9 -- "no" --> Y1
  E5 --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> Y2
  B10 --> P11
  P11 -- "yes" --> B11
  P11 -- "no" --> Y3
  B10 --> P12
  P12 -- "yes" --> B12
  P12 -- "no" --> Y4
  B10 --> P13
  P13 -- "yes" --> B13
  P13 -- "no" --> P14
  P14 -- "yes" --> B14
  P14 -- "no" --> Y5
  E4 --> P15
  P15 -- "yes" --> B15
  P15 -- "no" --> Y6
```

## Invariants and traps

- The freeze width is only refreshed outside a live collapse: `if (drawer || !collapsed) lastWideWidth.current = width` — updating it mid-fade reflows the content the slide is supposed to clip. Enforced at `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:206`, consumed at `vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:320`.
- `settled` is initialised from `collapsed` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:182`), so a page that mounts collapsed renders the rail with no fade; `animateRail` pins the same rule for a drawer (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:210`).
- Under `html[data-windows-titlebar]` the wide flag collapses to plain `!collapsed` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:189`): the caption layout never waits for the 150 ms settle, so `wide` and `settled` diverge there.
- The wheel listener must stay `{ passive: false }` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/scroll-handoff.ts:93`); a passive listener cannot `preventDefault`, which silently turns `B08` off while the non-cancelable arm (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/scroll-handoff.ts:68`) still passes its tests.
- `createScrollHandoff()` runs once per mounted shell through `useState` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:190`) and both returned members keep identity (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/scroll-handoff.ts:96`); the occupant contract says "the same object on every call for one sidebar" (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/contract/slots.ts:174`).
- `data-sidebar-scrollport` is emitted only while wide (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:414`) — a query for it inside the rail finds nothing.
- Pin state is per-apply and in memory: `createPanelPins()` is called in `apply` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:72`) over a `createSnapshotStore` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/panel-pins.ts:26`); reloading the plugin forgets every choice and nothing is written to the layout or session.
- Two owners of the same panel ids: `FIXED_PANEL_ID = 'plugins'` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/panel-pins.ts:5`) and the `'plugins'`/`'schedules'` literals in `officialEntry` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/SidebarRoot.tsx:68`). Renaming a panel in one place leaves it pinnable-but-fixed, or tracked-but-unpinnable, in the other.
- A `sidebar.panellist` id with no matching `main` binding fails on click, not at registration: the shell casts the list id to `MainPanelId` and passes it straight to `ctx.layout.selectPanel` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:60`, `vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:83`), which throws without changing selection (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/contract/slots.ts:223`).
- `syncPanels` publishes only when the `id`/`order`/`label` triple changes (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:64`) — the snapshot reference is the subscription identity, so a re-registration that resolves to the same label is invisible to `usePanels`.
- Plugin activation waits on `inject = ['slots', 'layout', 'uiWorkspace', 'locale', 'shortcuts']` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:48`): a missing service leaves the fiber PENDING and no sidebar renders. `productAnalytics` is deliberately optional (`ctx.get('productAnalytics')?.track`, `vendor/dsh-harness/packages/client/ui-sidebar/src/client/index.ts:85`), so `B13`/`B14` degrade to navigation only.
- `zh` is the dictionary key set (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/locales.ts:18`), `en` is checked against it (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/locales.ts:32`), and every later dictionary against `keyof typeof en` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/locales.ts:46`): a new key fails typecheck until all eight dictionaries have it. The shipped `locale/*.json` files are a second consumer outside that check (`vendor/dsh-harness/packages/client/ui-sidebar/package.json:27`) — not enforced.

## Verify

```
pnpm run test:gui                                              # whole client stack, seconds
pnpm vitest run packages/client/ui-sidebar/tests               # this package only
pnpm --filter @deepseek-ai/dsh-client-ui-sidebar bundle        # the only package script besides watch
```

`tests/apply.client.spec.tsx` boots `SlotRegistry` and the plugin against a hand-built `root` slot; `tests/sidebar-root.client.spec.tsx` and `tests/panel-list.client.spec.tsx` drive the shell and the panel list; `tests/panel-pins.client.spec.ts`, `tests/scroll-handoff.client.spec.ts` and `tests/pointer-scrollbars.client.spec.tsx` cover `B15`, `B08` and `B07`. A visible-output change also needs `DSH_SNAPSHOT=replay pnpm run test:web`. The `scripts` block holds only `bundle`/`watch` (`vendor/dsh-harness/packages/client/ui-sidebar/package.json:44`).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/contract/` is a shared type surface within the same package, not its own unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-sidebar`
<!-- study:end -->
