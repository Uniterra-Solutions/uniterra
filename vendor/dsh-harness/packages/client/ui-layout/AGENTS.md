# @deepseek-ai/dsh-client-ui-layout

<!-- study:begin -->
## Scope

The Web GUI's window chrome. A host loader import contributes nothing (`apply()` is empty); the `/client` half registers the three-column `AppFrame` into the runtime's built-in `'root'` slot, declares that frame's six child slots, seats the root layout store (panel selection, sidebar/rightbar geometry, viewport measurement), and publishes `ctx.layout` so any plugin can select a main panel, toggle the sidebar, and report the right panel's presentation. The same apply also seats the `sidebar.left.toggle` keyboard command, projects theme snapshots onto `document.body`, and (inside the frame) keeps `document.title` on the selected session. Nothing here owns Session state: the frame asks and reports, and each column occupant decides what to render.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host loader plugin | `src/index.ts` `apply()` from the package root export | `vendor/dsh-harness/packages/client/ui-layout/src/index.ts:4` |
| Client plugin body | dynamic `lib/client.js` `apply(ctx)` (injects `slots`, `theme`, `locale`, `shortcuts`) | `vendor/dsh-harness/packages/client/ui-layout/src/client/index.ts:162` |
| `ctx.layout.selectPanel` | `ctx.layout.selectPanel(id \| null)` from any plugin's apply world | `vendor/dsh-harness/packages/client/ui-layout/src/client/service.ts:72` |
| `ctx.layout.beginNavigation` | `const signal = ctx.layout.beginNavigation()` | `vendor/dsh-harness/packages/client/ui-layout/src/client/service.ts:81` |
| `ctx.layout.toggleSidebar` | `ctx.layout.toggleSidebar()` | `vendor/dsh-harness/packages/client/ui-layout/src/client/service.ts:93` |
| `ctx.layout.openRightbar` | `ctx.layout.openRightbar(track, fullscreen)` | `vendor/dsh-harness/packages/client/ui-layout/src/client/service.ts:98` |
| `ctx.layout.closeRightbar` | `ctx.layout.closeRightbar()` | `vendor/dsh-harness/packages/client/ui-layout/src/client/service.ts:103` |
| Keyboard command | `sidebar.left.toggle` (aliases `sidebar`, `toggle left sidebar`) | `vendor/dsh-harness/packages/client/ui-layout/src/client/index.ts:206` |
| Root slot render | the shell renders `'root'`; `AppFrame` fills it and renders `sidebar`/`main`/`rightbar`/`shell.bottom`/`shell.overlay`/`shell.leading` | `vendor/dsh-harness/packages/client/ui-layout/src/client/AppFrame.tsx:129` |
| Panel-info hook | `usePanelInfo(info => info.activePanelId)` inside any registered component | `vendor/dsh-harness/packages/client/ui-layout/src/client/index.ts:190` |
| Theme snapshot event | `ctx.on('theme/change', …)` → `ThemePresenter.apply` | `vendor/dsh-harness/packages/client/ui-layout/src/client/index.ts:238` |
| Browser title | `DocumentTitle` inside the frame, on session/panel change | `vendor/dsh-harness/packages/client/ui-layout/src/client/DocumentTitle.tsx:17` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | shortcut passes to a foreign modal | the chord does nothing for the sidebar and stays available to the open dialog; no `toggleSidebar` write | `modal !== null && modal !== 'sidebar'` (`true` arm, `? { status: 'pass' }`) | `vendor/dsh-harness/packages/client/ui-layout/src/client/index.ts:216` | settings dialog open, user presses ⌘B / Ctrl+Alt+B | arm at `:217`; `modals: ['sidebar']` keeps it live inside the drawer |
| `B02` | shortcut toggles sidebar | the left column flips between its collapsed and expanded presentation; `regions: ['page','editable']` so it fires from the composer too | `modal !== null && modal !== 'sidebar'` (`false` arm → `{ status: 'handled', run: () => { layout.toggleSidebar() } }`) | `vendor/dsh-harness/packages/client/ui-layout/src/client/index.ts:216` | default page, no modal, ⌘B on desktop / ⌘⌥B in a browser | default; handled arm at `:218`; defaults are `primary` on desktop, `primary`+`alt` on web (`:209`–`:213`) |
| `B03` | unregistered main panel rejected | `ctx.layout.selectPanel` throws `layout.selectPanel: main panel "<id>" is not registered` and the previous selection/Conversation stays rendered | `panelId !== null && !this.hasMainPanel(panelId)` | `vendor/dsh-harness/packages/client/ui-layout/src/client/service.ts:73` | `selectPanel('plugins' as MainPanelId)` before the Plugins page registered `main` | `hasMainPanel` reads the live `ctx.slots.entries('main')` (`index.ts:188`–`:189`) |
| `B04` | panel selection applied | `main` renders the keyed entry, or the Conversation for `null`; `usePanelInfo().activePanelId` changes for every subscriber, Session unchanged | `panelId !== null && !this.hasMainPanel(panelId)` (`false` arm → `this.panels.selectPanel(panelId)`) | `vendor/dsh-harness/packages/client/ui-layout/src/client/service.ts:73` | `selectPanel(null)` from the sidebar's Conversation entry | default; the write is at `:77`, the abort of any pending navigation at `:76`; below 768px the drawer also closes (`stores.ts:96`) |
| `B05` | navigation superseded | the `AbortSignal` handed to the earlier `beginNavigation` caller reports `aborted`; the returned signal belongs to the new navigation | `this.navigation.abort()` | `vendor/dsh-harness/packages/client/ui-layout/src/client/service.ts:82` | two rapid panel switches; the first async loader sees `signal.aborted === true` | the signal is disposable by construction: nothing else can abort it except `dispose()` (`service.ts:89`) |
| `B06` | sidebar toggle on a narrow frame | only the `narrowExpanded` override flips: a drawer opens/closes over the centre, the stored width preference is untouched | `d.layoutInfo.viewportWidth < SIDEBAR_AUTO_COLLAPSE` | `vendor/dsh-harness/packages/client/ui-layout/src/client/stores.ts:111` | 900px-wide window, sidebar auto-collapsed, user clicks the rail toggle | `true` arm; widening the window restores the pre-squeeze width |
| `B07` | sidebar toggle on a wide frame | expanded sidebar (any dragged width) becomes `0`; a closed sidebar reopens at exactly 280px, not the last drag width | `d.layoutInfo.sidebar = d.layoutInfo.sidebar === 0 ? SIDEBAR_DEFAULT : 0` | `vendor/dsh-harness/packages/client/ui-layout/src/client/stores.ts:112` | 1440px window, sidebar dragged to 380, toggle closed then open → 280 | default above 1024px; the drag width is deliberately forgotten on close (`SIDEBAR_DEFAULT` 280, `columns.ts:17`) |
| `B08` | right panel opening collapses a narrow sidebar | on a frame under 1024px the first `openRightbar` clears `narrowExpanded`: a manually expanded sidebar folds to its rail/zero track so the right panel gets room | `!d.layoutInfo.rightbarShown && d.layoutInfo.viewportWidth < SIDEBAR_AUTO_COLLAPSE` | `vendor/dsh-harness/packages/client/ui-layout/src/client/stores.ts:133` | 900px window, user expanded the sidebar, then opens the right panel | later re-reports while already shown do not touch the override; first-open width latches at 45% via `d.layoutInfo.rightbar ??= …` (`stores.ts:134`) |
| `B09` | right panel closed | `rightbar` loses its grid track and its outer resize handle; the centre reclaims the width; closing from fullscreen is instantaneous (`data-rightbar-instant`) | `d.layoutInfo.rightbarShown` | `vendor/dsh-harness/packages/client/ui-layout/src/client/stores.ts:140` | fullscreen right panel, user presses Escape → panel gone, no eased track | `true` arm sets `rightbarInstant = rightbarFullscreen`; width preference and fullscreen flag are cleared at `:141`–`:143` |
| `B10` | right track conceded | `RightbarOwnerProps.width` becomes `0` and `canShow` `false`; the track disappears before the centre drops below `CENTER_MIN`, and only then may the centre fall to zero | `rightbar === 0 \|\| available < RIGHTBAR_MIN` | `vendor/dsh-harness/packages/client/ui-layout/src/client/columns.ts:60` | frame 800px, expanded sidebar 280px → `available` 120 < 300 → rightbar 0, centre 520 | `available = viewport - s - CENTER_MIN` (`:59`); the clamp above the floor is `viewport * RIGHTBAR_MAX_RATIO` (`:62`, 0.7) |
| `B11` | sidebar auto-collapse below 1024px | under 1024px the sidebar renders collapsed unless `narrowExpanded`, keeping a 56px rail on browser/either non-native chrome; at or above 1024px the stored `sidebar` preference decides | `viewport < SIDEBAR_AUTO_COLLAPSE` | `vendor/dsh-harness/packages/client/ui-layout/src/client/AppFrame.tsx:170` | 1000px window, fresh load → rail, no drag handle; 1100px → expanded 280 | default at ≥1024px is `layoutInfo.sidebar === 0` (`:174`); the rail width is `drawer \|\| darwin \|\| windowsTitlebar ? 0 : SIDEBAR_COLLAPSED` (`:188`) |
| `B12` | sidebar becomes an overlay drawer | under 768px (no `data-windows-titlebar`) the sidebar leaves the grid: `sidebar` owner props get `drawer: true`, a click-through mask appears, and centre/rightbar/bottom render `inert` while the drawer is open; clicking the mask closes it | `viewport < SIDEBAR_DRAWER_BREAKPOINT && !windowsTitlebar` | `vendor/dsh-harness/packages/client/ui-layout/src/client/AppFrame.tsx:172` | 600px browser window → sidebar floats over the conversation with a mask | mask click runs `actions.toggleSidebar()` (`:312`–`:313`); the drag handle is suppressed (`:337`) |
| `B13` | main entry defaults to the Conversation | with no global panel selected the `main` keyed slot renders the reserved `conversation` entry; with a panel selected it renders that key and marks the container `data-global-panel` | `entryKey: panelId ?? 'conversation'` | `vendor/dsh-harness/packages/client/ui-layout/src/client/AppFrame.tsx:49` | fresh load → `renderSlot('main', {}, { entryKey: 'conversation' })`; Plugins page selected → `entryKey: 'plugins'` | default; `panelId` comes from `usePanelInfo(info => info.activePanelId)` (`:47`), so the frame does not re-render per panel id change |
| `B14` | theme palette projection | dark snapshots add `body[data-ds-dark-theme]` (dark token palette); light snapshots remove it; `html[data-ds-theme-source]` is `system` only for a `system` preference, else the resolved scheme | `scheme === 'dark'` | `vendor/dsh-harness/packages/client/ui-layout/src/client/theme-presenter.ts:75` | preference `system` resolving dark → attribute present, source `system`; resolve light → attribute removed | default is the light arm (attribute removed, `:76`); token retraction is limited to `appliedTokens` (`:85`–`:90`) so foreign inline styles survive |
| `B15` | browser title | with no global panel and no session retained by `mainView` the tab shows the product title; otherwise `"<session title> — <productTitle>"`; unmount restores the product title | `title === undefined` | `vendor/dsh-harness/packages/client/ui-layout/src/client/DocumentTitle.tsx:25` | two Sessions open, one retained by the main view → tab reads `Fix the parser — DeepSeek Harness` | default arm is `document.title = productTitle`; `productTitle` is `process.env.DSH_CLIENT_TITLE ?? t('brand.localBuild')` (`AppFrame.tsx:261`) |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.layout.selectPanel(id)<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/service.ts:72"]) --> P1{"panelId !== null && !this.hasMainPanel(panelId)<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/service.ts:73"}
  P1 -- "true" --> B03["B03 unregistered panel rejected"]
  P1 -- "false" --> B04["B04 selection applied (default)"]

  E2(["ctx.layout.beginNavigation()<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/service.ts:81"]) --> B05["B05 previous signal aborts"]

  E3(["ctx.layout.toggleSidebar()<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/stores.ts:109"]) --> P2{"d.layoutInfo.viewportWidth < SIDEBAR_AUTO_COLLAPSE<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/stores.ts:111"}
  P2 -- "true" --> B06["B06 narrow: override flips"]
  P2 -- "false" --> B07["B07 wide: 0 ⟷ 280 (default)"]

  E4(["ctx.layout.openRightbar(track, fullscreen)<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/service.ts:98"]) --> P3{"!d.layoutInfo.rightbarShown && d.layoutInfo.viewportWidth < SIDEBAR_AUTO_COLLAPSE<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/stores.ts:133"}
  P3 -- "true" --> B08["B08 collapses a narrow sidebar"]
  P3 -- "false" --> P4{"rightbar === 0 || available < RIGHTBAR_MIN<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/columns.ts:60"}
  P4 -- "true" --> B10["B10 right track conceded"]
  P4 -- "false" --> NB["tracked right column at clamped width"]

  E5(["ctx.layout.closeRightbar()<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/service.ts:103"]) --> P5{"d.layoutInfo.rightbarShown<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/stores.ts:140"}
  P5 -- "true" --> B09["B09 track and handle removed"]

  E6(["shortcut sidebar.left.toggle<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/index.ts:206"]) --> P6{"modal !== null && modal !== 'sidebar'<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/index.ts:216"}
  P6 -- "pass" --> B01["B01 shortcut passes to the modal"]
  P6 -- "handled" --> B02["B02 toggle sidebar (default)"]

  E7(["slot 'root' renders AppFrame<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/AppFrame.tsx:129"]) --> P7{"viewport < SIDEBAR_DRAWER_BREAKPOINT && !windowsTitlebar<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/AppFrame.tsx:172"}
  P7 -- "true" --> B12["B12 overlay drawer"]
  P7 -- "false" --> P8{"viewport < SIDEBAR_AUTO_COLLAPSE<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/AppFrame.tsx:170"}
  P8 -- "true" --> B11["B11 auto-collapsed rail"]
  P8 -- "false" --> P9{"entryKey: panelId ?? 'conversation'<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/AppFrame.tsx:49"}
  P9 -- "null panel" --> B13["B13 Conversation (default)"]
  P9 -- "key" --> NB2["keyed panel rendered"]

  E8(["theme/change snapshot<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/index.ts:238"]) --> P10{"scheme === 'dark'<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/theme-presenter.ts:75"}
  P10 -- "true" --> B14["B14 dark palette attribute"]
  P10 -- "false" --> NB3["light: attribute removed"]

  E9(["browser title<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/DocumentTitle.tsx:17"]) --> P11{"title === undefined<br/>vendor/dsh-harness/packages/client/ui-layout/src/client/DocumentTitle.tsx:25"}
  P11 -- "true" --> B15["B15 product title (default)"]
  P11 -- "false" --> NB4["session title — product title"]
```

## Invariants and traps

- `children` in the single `register()` is the frame's render authority: rendering a slot the registration did not declare fails at load, and a name someone else declared is rejected. The six keys are `sidebar`, `main`, `rightbar`, `shell.bottom`, `shell.overlay`, `shell.leading` — `vendor/dsh-harness/packages/client/ui-layout/src/client/index.ts:195`
- A panel selection is not durable: `retainMainPanels` runs on every `main` subscription tick and nulls `activePanelId` when its key is no longer registered, silently returning the user to the Conversation — `vendor/dsh-harness/packages/client/ui-layout/src/client/stores.ts:99` and `.../src/client/index.ts:220`
- `narrowExpanded` is an override, never a width write. Responsive concessions leave `layoutInfo.sidebar` untouched, and crossing either breakpoint in either direction drops the override (`narrowExpanded = false`) — `vendor/dsh-harness/packages/client/ui-layout/src/client/stores.ts:119`, `.../stores.ts:121`
- Subscribing `main` is required for `retainMainPanels` to see live registrations; `retainMainPanels()` is also called once at registration, before the frame's first render — `vendor/dsh-harness/packages/client/ui-layout/src/client/index.ts:220`–`:221`
- The frame measures its own box through a rAF-throttled `ResizeObserver`, not the window, and ignores zero-width measurements, so a hidden frame keeps the last positive `viewportWidth` (which also bootstraps from `window.innerWidth`) — `vendor/dsh-harness/packages/client/ui-layout/src/client/AppFrame.tsx:152` and `.../src/client/stores.ts:84`
- The rendered grid template, not `computeColumns`, prices the squeeze: the centre declares `minmax(CENTER_MINpx, 1fr)` and the right track bids up to the clamped preference; `cols` decides only track presence, collapse state and the drag base. Changing `gridTemplateColumns` to the raw `cols.center` re-introduces two-frame jitter — `vendor/dsh-harness/packages/client/ui-layout/src/client/AppFrame.tsx:296`
- A drag gesture freezes its base at drag start (`colsRef.current.sidebar`, `rightbarWidth.current`) so concession clamps do not compound into jumping widths; rightbar dx is subtracted because the handle sits on the right edge — `vendor/dsh-harness/packages/client/ui-layout/src/client/AppFrame.tsx:253`–`:260`
- Track transitions are paused for a gesture (`data-dragging`) and armed only for discrete toggles at a stable viewport; reduced motion and the 600 ms timeout fallback settle `data-animating` — `vendor/dsh-harness/packages/client/ui-layout/src/client/AppFrame.tsx:223`, `.../AppFrame.tsx:246`
- `ThemePresenter` retracts only the token names it wrote last time (`appliedTokens`), so inline styles from other plugins on `body` survive a theme change; the presenter also owns exactly one `meta[name="theme-color"]` node — `vendor/dsh-harness/packages/client/ui-layout/src/client/theme-presenter.ts:85`, `.../theme-presenter.ts:92`
- `shell.bottom` is a single root-scoped seat whose occupant owns height and visibility; it stays mounted across main-panel navigation and receives no Session binding. `shell.overlay` is a click-through list layer, so an occupant must opt back into pointer events — `vendor/dsh-harness/packages/client/ui-layout/src/client/index.ts:96`, `.../src/client/index.ts:107`
- Headless profiles have no `matchMedia`: the injected `foldedLandscape` observable reports `false`, so `centeredSidebar` never fires and the half-frame fold layout is unreachable outside a browser — `vendor/dsh-harness/packages/client/ui-layout/src/client/index.ts:168`
- Teardown is effect-scoped: the returned disposer runs shortcut, navigation, panel subscription, registration, panel-info, then a fire-and-forget `provide()` disposer; losing any one leaves a slot entry or a live command behind — `vendor/dsh-harness/packages/client/ui-layout/src/client/index.ts:222`
- `selectPanel` must go through the registry check, not straight to store actions: calling `actions.selectPanel` from a plugin bypasses the throw and can select a key with no occupant — `vendor/dsh-harness/packages/client/ui-layout/src/client/service.ts:73`
- A plugin that reports the right panel must keep the report current: the handle only renders while `rightbarShown && !rightbarFullscreen && normal.rightbar > 0`, so a stale `openRightbar(true, true)` keeps the track but loses the handle — `vendor/dsh-harness/packages/client/ui-layout/src/client/AppFrame.tsx:338`

## Verify

```
# from the repository root
pnpm vitest run packages/client/ui-layout/tests        # the seven specs (jsdom pragma per file)
pnpm run test:gui                                      # client + host GUI suites, the inner loop
DSH_SNAPSHOT=replay pnpm run test:web                   # only when assembled output changed
```

The specs that pin the rows above: `tests/columns.client.spec.ts` (B10, B11), `tests/layout-store.client.spec.ts` (B06–B09), `tests/service.client.spec.ts` (B03–B05), `tests/app-frame.client.spec.tsx` (B11–B13), `tests/theme-presenter.client.spec.ts` (B14), `tests/document-title.client.spec.tsx` (B15), `tests/apply.client.spec.ts` (B01, B02, registration/teardown).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/*.json` are dictionaries consumed by `shortcut-locales.ts`, and `src/client/AppFrame.module.css` is styling, not a unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-layout`
<!-- study:end -->
