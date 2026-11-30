# @deepseek-ai/dsh-client-ui-entry-customization

<!-- study:begin -->
## Scope

Adds the two footer actions of three region-local More menus — **Browse other plugins** and **Create your plugin** — and, in the sidebar and Conversation regions, the rows listing that region's own entries before them. A caller sees it only through what its registrations render: the sidebar menu lists every unpinned sidebar panel with its registered icon and a pin control, the Conversation menu lists the folded Views, the right-sidebar guide lists nothing, and all three end in a discovery row (only while the Plugins page navigation service exists) plus a create row. Clicking either action dismisses the menu first, reports `more_menu_item_click` when analytics is present, and then either opens the Plugins list or starts an unsent Creator draft whose prompt names the region. The package stores no state of its own; entry membership, pin state and navigation are the region owners'.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Slot registration `sidebar.panellist.actions` (id `entry-customization`) | `ctx.slots.inject('sidebar.panellist.actions', () => ctx.slots.register({…}, EntryMenuContent))` | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:54` |
| Slot registration `conversation.session.header.views.actions` (id `entry-customization`) | `ctx.slots.inject('conversation.session.header.views.actions', …)` | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:58` |
| Slot registration `sidebar.right.tab.guide.actions` (id `entry-customization`) | `ctx.slots.inject('sidebar.right.tab.guide.actions', …)` | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:62` |
| Component `EntryMenuContent` | rendered by the slot renderer for each registration; props are `PropsRuntime<'sidebar.panellist.actions'>` + `PropsRenderFactories` + `PropsLocale<'entryCustomization'>` + `InjectFace<EntryMenuInjected>` | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:35` |
| Host companion `apply()` | Cordis plugin load on the Node face; body is empty | `vendor/dsh-harness/packages/client/ui-entry-customization/src/index.ts:2` |
| Injected face `browsePlugins` / `createPlugin` | called by the two footer rows; exposed on each registration's `inject` | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:40` |

Default path, shared by all three registrations: an empty roster, no discovery row, and the create row alone — `B03` + `B05` + `B06`. That is also what the three menus render before any region owner passes entries.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | sidebar roster | the sidebar More menu lists one row per **unpinned** entry, in registration order, each with its `sidebar.panel.icon` factory icon | `region === 'sidebar'` — arm 1 of the ternary, `entries.filter(entry => !entry.pinned)` | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:38` | sidebar menu with `[{id:'notes',pinned:true},{id:'tasks',pinned:false}]` renders `Tasks` and a pin button, never `Notes` | cross: `ui-sidebar` owns `entries`/`pinned` |
| `B02` | conversation roster | the Conversation More menu lists **every** entry it is given, pinned or not, with no icon and no pin control | `region === 'conversation'` — arm 2 of the ternary, `entries` | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:38` | conversation menu with `[{id:'notes',pinned:true,active:true},{id:'tasks',pinned:true}]` renders both rows | cross: `ui-conversation` owns the folded-view list |
| `B03` | rightbar roster | the right-sidebar guide More menu renders no entry rows at all | the ternary's fallback arm `: []` (no arm matches) | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:38` | any `entries` passed with `region: 'rightbar'` — zero entry menuitems | default of the region ternary |
| `B04` | discovery row shown | **Browse other plugins** renders, with a divider above it when the roster is non-empty | `browsable &&` (condition true) | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:62` | Plugins page mounted, so `pluginNavigation` service exists → `browsable` is `true` | `browsable` = `usePluginNavigation(present => present)` (`vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:39`); store set at `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:34` |
| `B05` | discovery row hidden | the menu shows only the roster and **Create your plugin**; no divider above creation when the roster is empty | `browsable &&` (condition false) | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:62` | plugin loaded before any `pluginNavigation` provider: `pluginNavigation` store starts `false` (`vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:33`) | default; the store flips back to `false` when the provider unloads |
| `B06` | create row always | **Create your plugin** is always the last menuitem, in every region, with any roster and without discovery | no predicate — this `MenuItemButton` has no condition | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:66` | `region: 'rightbar'`, `entries: []`, no navigation → one menuitem, `Create your plugin` | default path of every registration |
| `B07` | current entry marked | the entry whose `active` is `true` gets `aria-current="page"` and a trailing check icon; others get neither | `entry.active === true &&` | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:50` | conversation menu `{id:'notes',active:true}` → `aria-current="page"` and a check after the label | also feeds `current={entry.active === true}` (`vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:42`); no reordering |
| `B08` | sidebar pin control | each sidebar entry row carries a second `menuitem`-role button labelled `Pin {name} to sidebar`; click pins and closes the menu without opening the entry | `region === 'sidebar' &&` | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:53` | sidebar row for `Tasks` exposes `Pin Tasks to sidebar`; the same row in the conversation region has no pin anchor | always passes `true` (`vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:56`) — this menu never unpins |
| `B09` | separator before discovery | a divider is drawn between the roster and **Browse other plugins** | `separatorBefore={moreEntries.length > 0}` | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:62` | sidebar menu with one unpinned entry and navigation present → exactly one separator | shares `moreEntries` with `B10` |
| `B10` | separator before creation | with no discovery row, the divider moves to sit before **Create your plugin** | `separatorBefore={!browsable && moreEntries.length > 0}` | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:66` | sidebar menu with one unpinned entry and **no** navigation service → one separator, before creation | precedence: `B09` wins whenever `B04` renders; empty roster → zero separators |
| `B11` | region-specific Creator prompt | the started draft's text is the localized request for the menu's region (left sidebar / conversation view / right sidebar entry) | ``prompt: t(`createPrompt.${region}`)`` | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:50` | click **Create your plugin** in `sidebar.right.tab.guide.actions` → draft text `Create a DSH plugin with a right sidebar entry.` | cross: locale keys in `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/locales.ts:7`; `whenDraftExists: 'append'` never sends |
| `B12` | analytics event emitted | exactly one `more_menu_item_click` is reported with `region` and `action=browse_plugins` or `action=create_plugin`, before anything else happens | `ctx.get('productAnalytics')?.track('more_menu_item_click', { region, action: 'browse_plugins' })` | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:44` | Desktop host with analytics → clicking either footer row tracks once, then acts | second site `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:48` for creation; ordering is the trap below |
| `B13` | analytics absent | both footer rows still browse and create, and nothing is reported | `ctx.get('productAnalytics')?.track('more_menu_item_click', { region, action: 'browse_plugins' })` — the skipped arm: optional call, service not registered | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:44` | Web build without `productAnalytics` → `openList` and `startSession` called, zero `track` | default; `ctx.get`, never `ctx.productAnalytics` |
| `B14` | browse opens Plugins list | **Browse other plugins** opens the Plugins main list and installs nothing | `ctx.get('pluginNavigation')?.openList()` | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:45` | Plugins page navigation present → `openList()` called once after the dismiss | cross: `ui-plugin-manager` provides the service only while the Peer may use it |
| `B15` | browse without navigation is a no-op | the click closes the menu and does nothing else — it does not throw | `ctx.get('pluginNavigation')?.openList()` — the skipped arm: service not registered | `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:45` | `browsePlugins()` called on the inject face with no provider → returns silently | default; unreachable through the UI because `B05` hides the row first |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.slots.inject('sidebar.panellist.actions', …)<br/>vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:54"]) --> P1
  E2(["ctx.slots.inject('conversation.session.header.views.actions', …)<br/>vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:58"]) --> P1
  E3(["ctx.slots.inject('sidebar.right.tab.guide.actions', …)<br/>vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:62"]) --> P1
  P1{"region === 'sidebar' ? entries.filter(entry => !entry.pinned) : region === 'conversation' ? entries : []<br/>vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:38"}
  P1 -- "sidebar" --> B01["B01 sidebar roster: unpinned only"]
  P1 -- "conversation" --> B02["B02 conversation roster: every folded View"]
  P1 -- "fallback arm : []" --> B03["B03 rightbar roster: none"]
  B01 --> P2{"region === 'sidebar' &&<br/>vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:53"}
  B02 --> P2
  P2 -- "true" --> B08["B08 sidebar pin control"]
  P2 -- "false" --> P3{"entry.active === true &&<br/>vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:50"}
  B08 --> P3
  P3 -- "true" --> B07["B07 current entry marked"]
  P3 -- "false" --> P4{"browsable &&<br/>vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:62"}
  B07 --> P4
  B03 --> P4
  P4 -- "true" --> B04["B04 discovery row shown"]
  P4 -- "false" --> B05["B05 discovery row hidden"]
  B04 --> P5{"separatorBefore={moreEntries.length > 0}<br/>vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:62"}
  P5 -- "true" --> B09["B09 separator before discovery"]
  P5 -- "false" --> B06["B06 create row always"]
  B09 --> B06
  B05 --> B06
  B06 --> P6{"separatorBefore={!browsable && moreEntries.length > 0}<br/>vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:66"}
  P6 -- "true" --> B10["B10 separator before creation"]
  P6 -- "false" --> B06
```

```mermaid
flowchart TD
  A0(["click a footer row: onDismiss() then browsePlugins() / createPlugin()<br/>vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:63"]) --> A1{"ctx.get('productAnalytics')?.track('more_menu_item_click', { region, action: 'browse_plugins' })<br/>vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:44"}
  A1 -- "service present" --> B12["B12 analytics event emitted"]
  A1 -- "service absent" --> B13["B13 analytics absent"]
  B12 --> A2{"ctx.get('pluginNavigation')?.openList()<br/>vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:45"}
  B13 --> A2
  A2 -- "present" --> B14["B14 browse opens Plugins list"]
  A2 -- "absent" --> B15["B15 browse without navigation is a no-op"]
  A2 -- "create path" --> A3{"prompt: t(`createPrompt.${region}`)<br/>vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:50"}
  A3 -- "region resolved" --> B11["B11 region-specific Creator prompt"]
```

## Invariants and traps

- **Dismiss before acting.** Every row calls `onDismiss()` before `onOpen`, `browsePlugins` or `createPlugin` (`vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:47`, `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:63`, `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:67`); the tests assert call order. Swapping the two leaves the menu open over a session switch.
- **The pin action is one-way from this menu.** `onPinnedChange(entry.id, true)` is a literal `true` (`vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:56`); the row is gone from the sidebar menu once pinned, so re-showing it happens in `ui-sidebar`'s row. Unpinning from here is impossible, not just unimplemented.
- **`pluginNavigation` must stay out of `inject`.** `inject` lists only `['slots', 'locale', 'uiWorkspace']` (`vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:23`) and the service is read through `ctx.get` / `ctx.inject` instead. Adding it would leave the whole plugin PENDING until the Plugins page loads, which removes all three More buttons — the exact opposite of `B05`.
- **Creating never sends.** The draft call is `startSession(undefined, { agentPreset: 'cordis', prompt, whenDraftExists: 'append' })` (`vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:49-51`): no agent resolution check (README Known Limitations) and no message dispatch; an existing draft keeps its attachments and gains one paragraph.
- **One prop type for three owners.** The component types itself as `PropsRuntime<'sidebar.panellist.actions'>` (`vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:27`), borrowing the sidebar's owner props for the Conversation and guide registrations too. A field change on `SidebarPanelActionsOwnerProps` (`vendor/dsh-harness/packages/client/ui-sidebar/src/client/contract/slots.ts:133`) therefore breaks all three regions at once — cross: `ui-sidebar`.
- **Registration follows declaration lifetime.** All three go through `ctx.slots.inject(name, () => ctx.slots.register(…))` (`vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:54`, `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:58`, `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:62`); a bare `register` would throw while a region is unloaded and would not revive on redeclaration.
- **The pin button's `role="menuitem"`** (`vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:55`) is what keeps it in the Menu's roving keyboard focus and makes the menu return focus to the More trigger after a keyboard pin. Not enforced in this unit — owned by `ui-primitives`' `Menu`.
- **All copy is locale-owned.** `ctx.locale.register('entryCustomization', {en, zh, ja, es, fr, de, ru, pt})` (`vendor/dsh-harness/packages/client/ui-entry-customization/src/client/index.ts:30`) with keys in `vendor/dsh-harness/packages/client/ui-entry-customization/src/client/locales.ts`; a literal string in the component fails `verify-client-ui-i18n`. The missing-language fallback is the locale package's (cross: `vendor/dsh-harness/packages/client/locale`).
- **A pinned-only sidebar roster strips the separator.** `moreEntries` is already filtered (`vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:38`), so `B09`/`B10` read the filtered count; a menu whose entries are all pinned renders creation with no divider.
- **`browsable` arrives as a bound hook, not a subscription** (`vendor/dsh-harness/packages/client/ui-entry-customization/src/client/EntryMenuContent.tsx:39`): the component must never call `useSyncExternalStore` or mirror the store into state — the renderer binds `usePluginNavigation` from the `hooks` compartment (`vendor/dsh-harness/packages/client/AGENTS.md` reactive-read rules).

## Verify

```
pnpm run test:gui
pnpm vitest run packages/client/ui-entry-customization/tests
pnpm run verify-client-ui-i18n
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-entry-customization`
<!-- study:end -->
