# ui-sidebar-right

<!-- study:begin -->
## Scope

Callers get a per-Session right column they can open content into. The package owns the docking surface's state (layout, undo sequence, id mint, localStorage snapshot) for every Session, the type registry a tab type registers into, the browser seats that draw the panel and the collapsed-state expand button, and the `ctx.sidebarRight` face that conversation links, tool rows and other plugins call to open a resource or a page. Nothing reaches the host tree: the node half is empty and every behaviour is in the `/client` export.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin body | `import '@deepseek-ai/dsh-client-ui-sidebar-right'` (node half) | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/index.ts:4` |
| Browser plugin body | `apply(ctx)`; `inject = ['contextMenus', 'slots', 'layout', 'locale', 'resources', 'sessions', 'uiSession', 'shortcuts']` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/index.ts:107` |
| Navigation face `ctx.sidebarRight` | `openResource(address, options?)` / `openTab(kind, options?)` / `close` / `hide` / `focus` / `split` / `float` / `dock` / `toggleExpanded` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/service.ts:380` |
| Tab-type registry `ctx.sidebarRightTabs` | `register(definition)` (stage one: kind, globs, priority, title) | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/tab-registry.ts:253` |
| Tab body and chip-title seats | `ctx.slots.register({ name: 'sidebar.right.pane.tab', key: definition.id }, Body)` (stage two) | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/index.ts:290` |
| Tab context menu | right-click a tab chip; menu contributed by `ctx.contextMenus.register({ id: 'sidebar.close' })` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/index.ts:141` |
| Shortcut commands | `sidebar.right.toggle`, `pane.split`, `pane.fullscreen.toggle`, `page.close`, `page.refresh` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/shortcuts.ts:27` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | host half is a no-op | no service, no seat, no event reaches the host tree; the browser export is the whole product | `export function apply(): void {}` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/index.ts:4` | `import '@deepseek-ai/dsh-client-ui-sidebar-right'` in a headless profile | default of the host entry |
| `B02` | panel drawn | content tree is in the DOM at the column width while the predicate holds; otherwise the seat renders nothing (collapsed, other Session, or no surface yet) and the header's `data-sidebar-right-expand` is the only way back | `const shown = active && surface !== undefined && surface.layout.expanded` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/shell/SidebarRight.tsx:397` | a fresh Session mounts collapsed → nothing drawn; `ctx.layout.openRightbar` is not called | default is drawn-nothing: a collapsed surface is the initial state (`createSurface`, `stores.ts:175`) |
| `B03` | non-resource address | throws `sidebarRight: no registered tab type claims "…"`; no tab, no history entry | `if (!address.startsWith(RESOURCE_SCHEME))` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/service.ts:449` | `ctx.sidebarRight.openResource('https://example.com/a.md')` | `RESOURCE_SCHEME = 'dsh-resource://'` (`service.ts:204`); the empty ranking below throws the identical message at `tab-registry.ts:391` |
| `B04` | named kind overrides ranking | that kind's type opens the address, its globs are not consulted; an unregistered kind or a vetoing `canOpen` throws `refuses` | `if (kind !== undefined)` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/tab-registry.ts:380` | `openResource('dsh-resource://file/notes.md', { kind: 'editor' })` on a session where the glob winner would be `preview` | throws at `tab-registry.ts:383` and `:386` |
| `B05` | ranked candidates | which kind and body the open settles on: highest band, then longest matched pattern, then earliest registration | `right.rank - left.rank \|\| right.length - left.length \|\| left.order - right.order` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/tab-registry.ts:362` | types A (`*.md`) and B (`dsh-resource://file/**`) both accept; B opens | `canOpen` vetoes are removed before sorting (`tab-registry.ts:358`) |
| `B06` | unnamed priority band | a type that declares no `priority` outranks every `builtin` viewer and takes over a builtin kind | `const band = definition.priority ?? DEFAULT_BAND` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/tab-registry.ts:257` | third-party type registered without `priority` beats the product's builtin viewer for the same address | `DEFAULT_BAND = 'extension'` (`tab-registry.ts:59`) |
| `B07` | kind collision | an `extension` shadows a held `builtin` (builtin resumes on unregister); the same band twice, or anything meeting a `fallback`, throws at `register` and fails the plugin load | `return band !== 'fallback' && slot.inForce.band !== 'fallback' && slot.inForce.band !== band && slot.shadowed === undefined` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/tab-registry.ts:182` | an extension registers kind `guide` while the shipped guide holds it → `tabs.get('guide')` returns the extension | also throws for a duplicate `id` (`tab-registry.ts:258`) and duplicate guide-entry ids (`:256`) |
| `B08` | explicit destination host | `'sidebar'` reveals the docked copy, else moves the floating copy into the active docked pane, else opens a new docked tab and expands; `'float'` the mirror image without expanding; every placement field is ignored | `if (options.destination === undefined)` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/service.ts:453` | `openResource(addr, { destination: 'float', paneId: X })` opens or reveals a float; `X` is unused | a moved copy keeps its tab id and occurrence (`stores.ts:140`) |
| `B09` | replaceTab | new content lands in the replaced tab's place and the old tab closes in the same history entry; when the open is a reveal the replaced tab stays open | `if (replaced === undefined \|\| revealed !== undefined)` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/service.ts:527` | the guide opens a page with `replaceTab: guide.id` → guide closes; re-opening an already-open page leaves it | a floating replacement takes the panel's rect and stacking index (`stores.ts:395`) |
| `B10` | preferNewPane | the open lands alone in a new split pane; if any conjunct fails it silently opens in the target pane instead | `const preferNewPane = placement.preferNewPane === true` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/service.ts:500` | `openTab('explorer', { preferNewPane: true })` on a one-pane on-screen Session with room → two panes | full conjunction at `service.ts:501-509`: no `replaceTab`, docked non-empty target, `canSplit`, one docked pane, on screen, room rule |
| `B11` | no Session on screen | writes throw `sidebarRight: no session surface is mounted`; reads (`active`, `isExpanded`, `focusedTarget`) answer `undefined`/`false` | `if (sessionId === undefined \|\| actions === undefined)` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/service.ts:860` | `ctx.sidebarRight.openTab('guide')` while a global panel fills the main column | default of the navigation face; `show`/`adopt` supply both values (`index.ts:168-181`) |
| `B12` | tab action on an unadopted Session | silent no-op: no tab, no error, no navigation record | `if (actions !== undefined)` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/service.ts:405` | a delayed `tabActions.openResource` fires after its Session's store adoption was released | the Tab-domain path (`openResourceIn`/`openTabIn`) deliberately contrasts with B11 |
| `B13` | keepMounted | the visited body stays mounted through hiding, Session switches and docking, keeping its local state; without the flag the body unmounts and state is lost | `const retained = seat === 'sidebar.right.pane.tab' && definition?.keepMounted === true` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/shell/SidebarRight.tsx:208` | a type declaring `keepMounted: true` keeps a scrolled resource viewer alive; the guide does not | retention is held through `retainTab` until the tab's occurrence aborts (`session-view.ts:56`) |
| `B14` | tab menu controls | `Close to the right` is absent when no tab to the right is closeable; `Close others` is disabled when there are none; `Close` is disabled for the sole docked guide | `tabs.right.length === 0 ? [] :` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/index.ts:155` | a single-pane one-tab layout → menu shows Close (disabled for the guide) and a disabled Close others | sibling predicates at `index.ts:153-154`; `menuTabs` returns empty sets for a moved anchor (`service.ts:359`) |
| `B15` | command blocked | the command palette entry reports blocked with the localized reason and nothing runs | `if (target === undefined) return { status: 'blocked', reason: t('command.noSession') }` | `vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/shortcuts.ts:39` | `Ctrl+Shift+B` with no Session selected → `command.noSession` | split/fullscreen block on `command.noFocus`/`command.float` (`shortcuts.ts:54`), split also on each `splitBlock` reason (`:22`) |

## Selection paths

```mermaid
flowchart TD
  E1(["import the package (node half)"])
  E2(["apply(ctx) browser plugin"])
  E3(["ctx.sidebarRight.openResource / openTab"])
  E4(["ctx.sidebarRightTabs.register(definition)"])
  E5(["type registers sidebar.right.pane.tab under its id"])
  E6(["right-click a tab chip"])
  E7(["keyboard: sidebar.right.toggle / pane.split / page.close"])
  E8(["tab action: tabActions.openResource / openTab / close"])

  P1{"export function apply(): void &#123;&#125;<br/>vendor/dsh-harness/packages/client/ui-sidebar-right/src/index.ts:4"}
  P3{"if (!address.startsWith(RESOURCE_SCHEME))<br/>vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/service.ts:449"}
  P5{"if (sessionId === undefined || actions === undefined)<br/>vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/service.ts:860"}
  P6{"if (options.destination === undefined)<br/>vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/service.ts:453"}
  P4{"if (kind !== undefined)<br/>vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/tab-registry.ts:380"}
  P7{"if (replaced === undefined || revealed !== undefined)<br/>vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/service.ts:527"}
  P8{"const preferNewPane = placement.preferNewPane === true<br/>vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/service.ts:500"}
  P9{"if (actions !== undefined)<br/>vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/service.ts:405"}
  P10{"const band = definition.priority ?? DEFAULT_BAND<br/>vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/tab-registry.ts:257"}
  P11{"return band !== 'fallback' && slot.inForce.band !== 'fallback' && slot.inForce.band !== band && slot.shadowed === undefined<br/>vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/tab-registry.ts:182"}
  P13{"const retained = seat === 'sidebar.right.pane.tab' && definition?.keepMounted === true<br/>vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/shell/SidebarRight.tsx:208"}
  P15{"if (target === undefined) return status blocked reason t(command.noSession)<br/>vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/shortcuts.ts:39"}

  E1 --> P1
  P1 -- "always" --> B01["B01 host no-op"]
  E2 --> B02["B02 panel drawn<br/>const shown = active && surface !== undefined && surface.layout.expanded<br/>vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/shell/SidebarRight.tsx:397"]
  E3 --> P3
  P3 -- "yes" --> B03["B03 non-resource address throws"]
  P3 -- "no" --> P5
  P5 -- "yes" --> B11["B11 no Session on screen: writes throw"]
  P5 -- "no" --> P6
  P6 -- "no" --> B08["B08 explicit destination host wins"]
  P6 -- "yes" --> P4
  P4 -- "yes" --> B04["B04 named kind overrides ranking"]
  P4 -- "no" --> B05["B05 ranked candidates<br/>right.rank - left.rank || right.length - left.length || left.order - right.order<br/>vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/tab-registry.ts:362"]
  E3 --> P7
  P7 -- "yes" --> P8
  P7 -- "no" --> B09["B09 replaceTab closes the replaced tab"]
  P8 -- "all conjuncts hold" --> B10["B10 preferNewPane splits"]
  P8 -- "any conjunct fails" --> TARGET["open lands in the target pane"]
  E8 --> P9
  P9 -- "no" --> B12["B12 silent no-op for an unadopted Session"]
  P9 -- "yes" --> TARGET
  E4 --> P10
  P10 -- "priority omitted" --> B06["B06 default band extension"]
  P10 -- "priority declared" --> P11
  P11 -- "no" --> B07["B07 same-band or fallback collision throws"]
  P11 -- "yes" --> JOINED["type joins the kind; extension shadows builtin"]
  E5 --> P13
  P13 -- "yes" --> B13["B13 keepMounted retains the body"]
  P13 -- "no" --> UNMOUNT["body unmounts when hidden"]
  E6 --> B14["B14 menu items disabled or hidden<br/>tabs.right.length === 0 ? [] :<br/>vendor/dsh-harness/packages/client/ui-sidebar-right/src/client/index.ts:155"]
  E7 --> P15
  P15 -- "yes" --> B15["B15 command blocked, nothing runs"]
  P15 -- "no" --> RUNS["command runs against the captured target"]
```

## Invariants and traps

- The registry and the navigation face are built at `apply`'s top level, never inside an effect: `register()` adds an effect to the registering fiber, and doing that from another plugin's apply while an effect is the active scope stalls browser boot with no error — `index.ts:115-116`, with the faces provided at `index.ts:182-183`.
- Both seats share exactly one store handle, which the slot runtime allows only because both are session-scoped; the panel seat declares `store` at `index.ts:249` and the header's expand button reuses the same handle at `index.ts:272`. A handle may not span scopes.
- A write with nothing to write to fails loudly instead of writing into an undrawn surface: `require()` throws at `service.ts:860-862`, while the read methods answer `undefined`/`false` (`service.ts:828-833`).
- A close handler runs before removal, and a throwing handler preserves the tab: `this.closeHandlers.get(tab.kind)?.(sessionId, tab)` precedes `commit()` and nothing catches it — `service.ts:437-439`. Registering twice for one kind throws (`service.ts:318`).
- `advance` returns the input surface unchanged when the planner produced no operations, so a no-op gesture records no history entry — `stores.ts:251`; the settle seed factory is withheld while the column is collapsed, so a collapsed column never gains a page nobody asked for — `stores.ts:257`.
- Persistence holds layout and the mint counter only; undo history is rebuilt empty at `persistence.ts:74`, so a reload cannot undo past the window — `persistence.ts:88`. An unparseable or reference-invalid snapshot is deleted rather than repaired (`persistence.ts:75-78`).
- Every committed tab record gets one occurrence holding an abort signal, and the first sync pins its address in the resource model; a vanished record is aborted and dropped (`tab-domain.ts:100-110`). `tabDomain.dispose()` is the only place every occurrence of every Session is aborted (`index.ts:188-192`).
- Trap: a tab body must register under the definition's `id`, not its `kind` — the seat dispatches by `definition?.id` (`SidebarRight.tsx:221`) because a kind may be shadowed by another implementation (`tab-registry.ts:99-101`).
- Trap: the seat registrations sit behind `ctx.slots.inject('rightbar', …)` (`index.ts:233`); until `ui-layout` declares that slot nothing is drawn and no error surfaces — cross: `@deepseek-ai/dsh-client-ui-layout`.
- Trap: the 768px automatic-fullscreen boundary is a literal in the seat, not configuration (`SidebarRight.tsx:398`); while it holds, the fullscreen command collapses the panel instead of changing the recorded mode (`service.ts:754`) — not enforced as config.

## Verify

```
pnpm vitest run packages/client/ui-sidebar-right/tests
pnpm run test:gui
pnpm --filter @deepseek-ai/dsh-client-ui-sidebar-right bundle   # rebuild lib/client.js before probing a live `dsh web`
```

## Nested package roots

None — this directory is a leaf; `src/client/tabs/guide/` is a tab domain with no package manifest of its own and registers through the same two public stages as any shipped type (`src/client/index.ts:290`).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-sidebar-right`
<!-- study:end -->
