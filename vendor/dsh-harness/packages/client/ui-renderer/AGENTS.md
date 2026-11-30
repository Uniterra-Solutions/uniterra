# @deepseek-ai/dsh-client-ui-renderer

<!-- study:begin -->
## Scope

The render machinery between the framework-free dsh web boot kernel and every business plugin's React
component. The shell calls `ctx.uiRenderer.mount(container)` once and gets the assembled application
rendered into that container; plugins get no React wiring of their own — they call
`ctx.slots.register()` / `registerFactory()`, and the renderer turns their bare observable sources into
selector hooks at the render position, dispatches each slot by its declared kind, isolates one crashed
registrant from its siblings, and unmounts everything with the owning plugin's fiber. Nothing here
decides business content: a change in this package is visible as a rendered/not-rendered subtree, a
thrown assembly error, a stale-render throw, or a remounted component.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| boot mount (from `dsh-client-web`) | `ctx.uiRenderer.mount(container)` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/index.ts:93` |
| ctx-level render | `ctx.slots.renderSlot('root', {})` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:382` |
| renderer install | `ctx.slots.install(createSlotRenderer())` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:279` |
| declaration injection | `ctx.slots.inject('tool.call.toolview', () => ctx.slots.register(...))` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:209` |
| store seat | `ctx.slots.register({ name, store: createPanelStore }, C)` then `props.useStore(sel)` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:480` |
| component render face | `props.renderSlot(key, owner, opts)` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:75` |
| factory render face | `props.renderFactorySlot(name, props, { slots, fallback })` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:48` |
| factory local slot | `useFactorySlot(name, Fallback)` inside a Factory Component | `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:835` |

The registry also exposes an inspection and supervision face used by hosts and tests: `entries`,
`entriesOfSlot`, `spec`, `subscribe`, `getVersion`, `snapshot`, `onEntryError` — all in
`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:403-445`.

## Branches

Notes marked `default:` name an entry point's default path; those paths carry no predicate, so they are
cited in notes instead of owning a row.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | hydrate the boot page | the kernel's loading markup is kept and hydrated; the app replaces it on the first layout pass, so there is no flash of blank page | `if (boot !== null) {` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/index.ts:74` | boot kernel leaves `<div data-dsh-boot>` in the container | true arm: `hydrateRoot` plus `BootHandoff`, whose `useLayoutEffect` flips to `props.app()` (`vendor/dsh-harness/packages/client/ui-renderer/src/client/index.ts:60-68`); the disposer still unmounts (`vendor/dsh-harness/packages/client/ui-renderer/src/client/index.ts:95`) |
| `B02` | fresh root mount | container children are replaced synchronously; first paint is the app tree | `if (boot !== null) {` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/index.ts:74` | `mount(document.createElement('div'))` in a test with no boot markup | false arm = `createRoot` + `flushSync` (`vendor/dsh-harness/packages/client/ui-renderer/src/client/index.ts:80-81`); **default** when the boot marker is absent |
| `B03` | renderer misuse / boot-order throw | nothing renders; the caller gets an `Error` naming the violation | `if ((key as string) !== 'root') {` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:386` | a plugin calling `ctx.slots.renderSlot('sidebar', {})` | the other two loud guards: renderer not installed (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:389`), no `'root'` registration (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:392`) |
| `B04` | root render | the installed renderer returns the `root` outlet tree: `HostContext` → `RootStandardProvider` → `ScopeProvider('session-maybe')` → root entry | `if (this._core.entries('root').length === 0) {` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:392` | shell renders `'root'` after ui-layout registered its frame | false arm = `this._renderer.renderRoot(this.hostFace(), owner)` (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:395`); **default** for a correctly booted composition; inside the outlet a dry cell renders `data-slot-error="root"` and zero registrations throws (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1546-1547`) |
| `B05` | boot-once install | the second install throws; the first renderer keeps rendering | `if (this._renderer !== undefined) throw new Error('slot renderer already installed (install() is boot-once)')` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:280` | a plugin HMR cycle re-running the renderer's `apply` while the old fiber is still live | same discipline for the locale face (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:297`) and a scope adapter (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:341`); `default:` the first call installs through the caller's `ctx.effect` and uninstalls on fiber unload (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:281-286`) |
| `B06` | injection waits for the declaration | the callback effect does not run; it runs when the slot is declared and re-runs after a redeclaration | `if (spec === undefined) return` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:238` | `ctx.slots.inject('tool.call.toolview', …)` from a plugin loaded before the parent declares that slot | `default:` declaration present → callback effect nested in the caller's fiber (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:242`); an unchanged declaration epoch is a no-op (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:233`); `INACTIVE_EFFECT` retires the wait permanently (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:251-253`) |
| `B07` | session store instances | each session id gets its own store instance; a session's instances are dropped when that session context generation ends | `if (record.scope === 'root') {` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:612` | a session-scope panel store: switching sessions shows fresh widths, not the previous session's | false arm = `handle.create(scopeBinding.key)` cached per session id (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:623`) and deleted by `releaseStoreScope` (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:685-693`); root arm = one `'root'`-keyed instance; session resolution with no binding throws (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:615`); a Factory's exclusive store may not declare persistence (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:650`) |
| `B08` | stale authorization | the retained render closure throws `StaleAuthorizationError` instead of rendering into a dead ledger | `if (!host.isLive(entry)) {` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:76` | a memoized child kept across a plugin unload calls `renderSlot` once more | factory twins: `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:130`, `:838` (`useFactorySlot`), `:854` (local component); error type at `vendor/dsh-harness/packages/client/ui-renderer/src/client/errors.ts:4` |
| `B09` | factory with no live definition | the supplied fallback (or `null`) renders; no crash face, no throw | `if (definition === undefined) return <>{fallback ?? null}</>` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1034` | rendering a factory occurrence before its package registered it | sibling throws on the same path: recursive render (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1035`), selecting an undeclared local slot (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1037`); occurrence crashes are contained, not retired (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:473`) |
| `B10` | single cell | exactly one component renders: the highest-priority live entry of the cell; with none, the fallback (never registered) or the `data-slot-error` anchor (all abdicated) | `if (spec.kind === 'single') {` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1438` | a single-seat hole with two plugin registrations | winner is `host.entriesOfSlot(slotKey)[0]`; fallback vs crash face at `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1440`; boundaries are keyed by entry identity (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:378`) |
| `B11` | keyed cell | the entry registered with `options.key === entryKey` renders; otherwise the fallback, or the crash anchor when that key is occupied but abdicated | `if (spec.kind === 'keyed') {` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1443` | `renderSlot('tool.call.toolview', owner, { entryKey: 'shell' })` | occupied-vs-dry split at `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1446-1447` |
| `B12` | chain election | the first entry in priority order whose `select` returns non-null renders with owner `{ ...ownerProps, matched }`; decliners never mount | `if (spec.kind === 'chain') {` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1451` | a details-panel chain where the shell entry declines for tool cards | a throwing selector is logged and treated as declined (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1463-1472`), so it never breaks the owner region; the elected owner props are at `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1475`; no election renders `opts.fallback`, and `overlay` keeps the fallback in place under a `display:none` anchor (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1519-1530`) |
| `B13` | hoc layers | the owner's content is wrapped by one Component per registered layer; with no layers the content renders unchanged | `if (spec.kind === 'hoc') {` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1370` | a wrapper layer around a composer seat | layer set = wildcard plus key-matching entries, sorted by `options.order` then registration order (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1204-1205`); the no-layer pass-through is `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1309`; content errors surface above the layers through `HocOutletBoundary` (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1310`) |
| `B14` | list rows (default kind) | one element per id cell in `order` then registration order, each showing its cell's winner; `opts.only` narrows to one id | `item.entry !== undefined` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1505` | a sidebar card list with several registrants | true arm renders the winner; dry cells fall out to `data-slot-error` (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1507`); an empty list renders `opts.fallback` (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1500`); **default**: reached when no `kind` arm matched, i.e. `kind: 'list'` |
| `B15` | strict session slot without a scope | an assembly error instead of an empty region | `if (spec.scope === 'session' && scopeBinding.key === undefined) {` | `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1367` | rendering a `scope: 'session'` slot inside a tree with no scope provider | the per-entry twin throws at `vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1076`; `session-maybe` is the sanctioned "no session yet" scope (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:783`) |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.uiRenderer.mount(container)<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/index.ts:93"])
  P1{"if (boot !== null) {<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/index.ts:74"}
  B01["B01 hydrate the boot page"]
  B02["B02 fresh root mount"]
  E2(["ctx.slots.renderSlot('root', {})<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:382"])
  P2{"if ((key as string) !== 'root') {<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:386"}
  P3{"if (this._core.entries('root').length === 0) {<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:392"}
  B03["B03 renderer misuse / boot-order throw"]
  B04["B04 root render"]
  E3(["ctx.slots.install(createSlotRenderer())<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:279"])
  P4{"if (this._renderer !== undefined) throw ...<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:280"}
  B05["B05 boot-once install"]
  K1["renderer installed (no row)"]
  E4(["ctx.slots.inject(key, callback)<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:209"])
  P5{"if (spec === undefined) return<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:238"}
  B06["B06 injection waits for the declaration"]
  K2["callback effect installed (no row)"]
  E7(["ctx.slots.register({ store }) then props.useStore<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:480"])
  P7{"if (record.scope === 'root') {<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:612"}
  B07["B07 session store instances"]
  K4["one root-keyed instance (no row)"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> B02
  E2 --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> B04
  E3 --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> K1
  E4 --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> K2
  E7 --> P7
  P7 -- "no" --> B07
  P7 -- "yes" --> K4
```

```mermaid
flowchart TD
  E5(["props.renderSlot(key, owner, opts)<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:75"])
  P6{"if (!host.isLive(entry)) {<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:76"}
  B08["B08 stale authorization"]
  P16{"if (spec.scope === 'session' && scopeBinding.key === undefined) {<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1367"}
  B15["B15 strict session slot without a scope"]
  P10{"if (spec.kind === 'hoc') {<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1370"}
  P11{"if (spec.kind === 'single') {<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1438"}
  P12{"if (spec.kind === 'keyed') {<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1443"}
  P13{"if (spec.kind === 'chain') {<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1451"}
  P14{"item.entry !== undefined<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1505"}
  B13["B13 hoc layers"]
  B10["B10 single cell"]
  B11["B11 keyed cell"]
  B12["B12 chain election"]
  B14["B14 list rows (default kind)"]
  E6(["props.renderFactorySlot(name, props)<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:48"])
  P15{"if (definition === undefined) return ...fallback...<br/>vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1034"}
  B09["B09 factory with no live definition"]
  K3["occurrence renders (no row)"]
  E5 --> P6
  P6 -- "yes" --> B08
  P6 -- "no" --> P16
  P16 -- "yes" --> B15
  P16 -- "no" --> P10
  P10 -- "yes" --> B13
  P10 -- "no" --> P11
  P11 -- "yes" --> B10
  P11 -- "no" --> P12
  P12 -- "yes" --> B11
  P12 -- "no" --> P13
  P13 -- "yes" --> B12
  P13 -- "no" --> P14
  P14 -- "yes" --> B14
  E6 --> P15
  P15 -- "yes" --> B09
  P15 -- "no" --> K3
```

## Invariants and traps

- **A registrant crash moves the render, not the composition.** A caught error reports with
  `{ abdicate: spec.kind !== 'chain' }` (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:1391`):
  a shadowing cell retires the crashed entry and re-renders onto its next survivor, while a chain entry and
  every hoc layer keep their registration and only show the crash face for that occurrence. Do not "fix" an
  abdication by rethrowing into the tree — assembly errors are the only thing allowed to escape.
- **Assembly errors are loud by design.** `SlotAssemblyError` and `HocContentError` rethrow out of the entry
  boundary (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:455`), so a miswired
  shell fails instead of degrading into empty seats.
- **`register` / `registerFactory` must stay prototype methods.** They are assigned after the class
  (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:740`, `:749`) because the Cordis
  service proxy binds `this.ctx` to the caller's context at call time; an instance arrow property would route
  every effect and unload cascade to the service's own root fiber — not enforced, documented at
  `vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:174-180`.
- **One observer channel per mutation.** Every SlotCore mutation emits `'slots/changed'`
  (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:161`); factory definitions publish
  only through `subscribeFactory` (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:559`).
- **Root standard sources are published atomically.** `rebuildRootBinding` builds a whole new binding and
  rejects a duplicate hook or prop name (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:728`),
  rolling the contribution back before it is visible (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:316-320`).
- **Hook identity is cached per source** (`vendor/dsh-harness/packages/client/ui-renderer/src/client/bindings.tsx:69-78`):
  a source whose `getSnapshot` returns a new reference each call re-renders every subscriber every frame. The
  renderer cannot enforce this; the object layer owns it.
- **The locale face must exist before the first render that needs it.** `t` seats are cached per
  (face, namespace, revision) (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:307-321`),
  and an outlet only observes the face installed while it is mounted — a face appearing later has no
  notification channel (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:353-356`).
  A declared namespace with no face throws
  (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:608`).
- **`'root'` is a single seat.** A second `'root'` registration shadows the shipped frame rather than sitting
  beside it; the doc comment owns the rule
  (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:36-43`) — not enforced.
- **Session-maybe adoption is the only identity behaviour.** Undefined → first session id keeps the same
  incarnation (DOM survives), while a later switch or a drop back to none bumps the epoch and remounts
  (`vendor/dsh-harness/packages/client/ui-renderer/src/client/scoped-slots.tsx:795-810`). Component-local
  state must not be expected to survive a session switch.
- **Hydration runs the app one layout pass late.** `BootHandoff` returns the boot DOM until
  `useLayoutEffect` fires (`vendor/dsh-harness/packages/client/ui-renderer/src/client/index.ts:60-68`): a test
  asserting the app tree must flush effects, and a test asserting the boot markup must not.

## Verify

```
pnpm run test:gui                                                  # client suites, incl. packages/client/ui-renderer/tests
pnpm run typecheck
pnpm --filter @deepseek-ai/dsh-client-ui-renderer bundle           # before probing a live dsh web server (registry serves lib/client.js, not src)
DSH_SNAPSHOT=replay pnpm run test:web                              # when assembled visible output changes
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. Registration semantics, `SlotMap`
declarations, and the load-time validations live in the sibling package
`@deepseek-ai/dsh-client-ui-slots`, which `SlotRegistry` delegates to
(`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:121`); that package owns its own rows.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-renderer`
<!-- study:end -->
