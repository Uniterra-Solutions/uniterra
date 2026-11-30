# @deepseek-ai/dsh-client-ui-slots

<!-- study:begin -->
## Scope

A React-free ledger that turns one `register` call into three things at once: the declaration of a slot (which
authorises rendering), the runtime dispatch spec (kind + scope), and the registered component. Callers are web
client plugins (importer side: `ctx.slots.register` / `ctx.slots.registerFactory` through `ui-renderer`) and the
renderer itself, which reads this package's `SlotRendererHost` contract. What a caller can rely on is: every
miscomposition throws at load rather than at render, the ledger tells it which entry wins a cell, a disposer
removes a contribution **and** everything it declared, and a crashed entry either retires from its cell or keeps
it depending on kind. Store instances, React hooks, chain election and `renderSlot` dispatch are **not** here —
`renderer.ts` is types plus two error classes, and `ui-renderer` owns the implementation side.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `SlotCore` construction | `new SlotCore()` — seeds the a-priori `'root'` slot as `single`/`root` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1071` |
| `register` (ordinary Slot) | `core.register({ name, key \| id \| select, priority?, order?, label?, children?, store?, locale?, registrant?, inject? }, Component)` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1266` |
| `registerFactory` | `core.registerFactory({ name, scope, children?, store?, inject?, locale?, slots? }, Component)` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1080` |
| ledger reads | `core.entries(key)`, `core.entriesOfSlot(key)`, `core.spec(key)`, `core.specDynamic(key)` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1410` |
| factory reads | `core.factory(name)`, `core.factoryVersion(name)`, `core.subscribeFactory(name, fn)`, `core.isFactoryLive(definition)`, `core.isLive(entry)` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1151` |
| change subscriptions | `core.subscribe(key, fn)`, `core.subscribeDeclaration(key, fn)`, `core.onMutate(fn)`, `core.onEntryError(fn)`, `core.getVersion(key)`, `core.declarationEpoch(key)` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1559` |
| crash reports | `core.reportEntryError(key, entry, error, { abdicate })`, `core.reportFactoryError(name, registration, error)` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1620` |
| live inspection | `core.snapshot(root?)` → `LiveCompositionNode[]` (`type: 'slot' \| 'factory'`) | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1475` |
| label resolution | `resolveSlotLabel(entry.options.label)` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:918` |
| hook prop name | `standardHookPropName('session')` → `'useSession'` | `vendor/dsh-harness/packages/client/ui-slots/src/renderer.ts:42` |
| renderer install contract | `class R implements SlotRenderer { renderRoot(host: SlotRendererHost, ownerProps: object) }` | `vendor/dsh-harness/packages/client/ui-slots/src/renderer.ts:275` |
| render failure types | `new StaleAuthorizationError(...)`, `new SlotOwnershipError(...)` | `vendor/dsh-harness/packages/client/ui-slots/src/renderer.ts:279` |
| props composition types | `ComposedProps<K, EntryKey, S, H, I, M, N>`, `PropsRenderSlots<S>`, `FactoryComponentPropsOf<F>` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:638` |

## Branches

Citations are project-root-relative. `site` cells and graph labels carry the full path; a line-only
reference such as `:1293` points into the row's own `site` file
(`vendor/dsh-harness/packages/client/ui-slots/src/index.ts`).

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | undeclared slot rejected | `register` throws `slot "<name>" is not declared (…)`; nothing enters the ledger | `if (!rec?.spec) {` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1268` | `core.register({ name: 'tool.call.toolview' }, Card)` before any parent declared that key | the declared-spec gate; load-time validation only — the render hot path re-checks nothing (`vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1189`) |
| `B02` | kind field missing | throws at load naming the missing field: keyed `key`, list `id`, hoc `id`, chain `select` | `if (options.key === undefined) throw new Error(` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1285` | `core.register({ name: 'sidebar.nav' }, Nav)` on a keyed slot without `key` | siblings: list `if (options.id === undefined)` (`:1293`), hoc `:1301`, chain `if (options.select === undefined)` (`:1311`); typed callers satisfy this statically via `KindOptions`, these checks stay for dynamically-composed callers (`:1272`) |
| `B03` | cell occupied at the same priority | throws naming the occupant and telling the caller to register at a different priority to shadow | `if (occupant) throw new Error(` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1281` | a second keyed entry for key `'user'` at `priority` 0 (default) | per-kind cells: keyed `:1287`, list `:1295`, hoc `:1304`; comparison is exact-priority `(e.options.priority ?? 0) === priority` (`:1280`); chain has no cell check |
| `B04` | accepted registration (default) | entry appended and the ledger re-sorted: priority ascending, ties keep registration order; list/hoc additionally sort by `order`; version bumps and `onMutate` fires synchronously | `next.sort(spec.kind === 'list' \|\| spec.kind === 'hoc'` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1356` | a second `'root'` registration at `priority: 1` — stored, shadows the priority-0 occupant instead of throwing | default; shadowed rows stay on the ledger and disposing the winner restores the previous one; the accepted path returns the disposer (`:1380`) |
| `B05` | child key already declared | throws naming the first declarer; the whole `children` table is rejected before the entry is stored | `if (childRec?.spec) {` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1317` | a parent declares `children: { 'a.b': { kind: 'list', scope: 'root' } }` for a key another entry already declared | one declarer per slot; the `registerFactory` twin is `if (childRecord?.spec !== undefined) {` (`:1097`) |
| `B06` | one handle, one scope | throws: a shared store handle cannot be mounted under two different slot scopes | `if (pinned && pinned.scope !== spec.scope) {` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1326` | the same `createXStore()` handle passed to a `root`-scope and a `session`-scope registration | only non-function handles pin (`:1324`); pin is refcounted and released when the last mount leaves (`:1666`); factory handles are exempt |
| `B07` | disposer removes and cascades | a live disposer removes its row and recursively collapses every child slot it declared (spec cleared, contributions emptied, their stale disposers become no-ops); a stale disposer no-ops | `if (!rec.entries.includes(entry)) return` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1381` | dispose the declaring entry, then call the child entry's disposer — nothing happens, no second mutation | one lifecycle axis; collapse lives in `releaseChildren` (`:1673`); `registerFactory`'s disposer is identity-guarded instead (`:1135`) |
| `B08` | chain keys pass through | `entriesOfSlot` returns every chain entry — shadowing never applies, so a second chain registration does not hide the first | `if (kind === 'chain') return rec.entries` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1431` | `entriesOfSlot('conversation.composer')` with two chain registrations returns both | cross: `ui-renderer` owns the election loop (selectors in priority order, first non-null wins); the raw `entries` view also keeps every entry |
| `B09` | one head per cell | projection keeps the first live entry of each cell (single — the slot; keyed — `key`; list — `id`; hoc — key-or-wildcard × `id`) and drops same-cell successors and abdicated entries | `if (seenCells.has(cell)) continue` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1441` | keyed entries for `'user'` at priorities 0 and 1 — only the priority-0 one projects | abdicated skip is `if (this.abdicated.has(entry)) continue` (`:1435`); hoc cell encoding `hocCell` (`:1030`); undeclared key returns `NO_ENTRIES` (`:1429`), so renderers may probe ahead of plugin load |
| `B10` | abdicating crash retires the entry | `{ abdicate: true }` retires the entry from its cell one-shot (version bump → outlets re-project onto the next survivor), then listeners fire with `abdicated: true`; a repeat report returns early; the registration stays on the ledger | `if (info.abdicate) {` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1621` | a `single`-slot component throws during render; the renderer reports with `abdicate: true` and the slot renders empty next pass | one-shot guard `if (this.abdicated.has(entry)) return` (`:1622`); not a removal — raw `entries` still lists it, `isLive` stays true, its disposer still works |
| `B11` | non-abdicating crash notifies only (default) | the entry keeps its cell and only `onEntryError` listeners fire, with `abdicated: false`; a factory occurrence crash never retires the shared definition and reports under the key `factory:<name>` | absence of `if (info.abdicate) {` (`vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1621`) | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1627` | a `chain` entry's component throws; the same entry is still elected on the next render | `reportFactoryError` funnels into the same listener set (`:1638`); hoc and chain resolve per occurrence, so no survivor exists to promote |
| `B12` | duplicate factory definition | a second `registerFactory` for one name throws; factory children already declared throw; a shared handle under a different factory scope throws | `if (record.definition !== undefined) {` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1092` | two plugins both call `core.registerFactory({ name: 'MessageBubble', scope: 'session' }, Bubble)` | factory-owned child Slots declare under the synthetic parent `factory:<name>` (`:1128`); store-scope check `if (pinned !== undefined && pinned.scope !== options.scope) {` (`:1103`) |
| `B13` | snapshot root selection | `'factory:<name>'` → one factory node; any other string → that slot's tree; unknown or absent definition → `[]`; omitted root → every parentless slot plus every factory | `if (root !== undefined) {` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1523` | `core.snapshot('factory:MessageBubble')` → one `type: 'factory'` node with its child slots; `core.snapshot('no.such.slot')` → `[]` | occupants carry `active` from `entriesOfSlot` (`:1481`), so shadowed and abdicated rows show `active: false`; `root.startsWith('factory:')` picks the builder (`:1524`); default roots at `:1529` |
| `B14` | batched entry notifications | `getVersion` and `onMutate` move synchronously per mutation, but `subscribe` listeners fire once per touched key per microtask; declaration listeners fire synchronously and see every sibling declaration already committed | `if (!this.flushScheduled) {` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1729` | two `register` calls in one tick → two version bumps, one `subscribe` callback | a mutation from inside a flush re-schedules (`:1741`); `notifyDeclaration` is the synchronous surface (`:1735`); timing is the contract the renderer's uSES pairing reads |
| `B15` | label thunk resolved per read | a function label is called on every read, so registration-time text (nav rows, tabs) follows the active locale without re-registration | `typeof label === 'function' ? label() : label` | `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:919` | a list entry registered with `label: () => t('nav.chat')`; switch locale, read again, get the new text | only `list`-kind options carry labels (`:815`); reading `entry.options.label` raw yields the function |

## Selection paths

Registration, factory definition and disposal:

```mermaid
flowchart TD
  E1(["core.register(options, component)"])
  E2(["core.registerFactory(options, component)"])
  P1{"if (!rec?.spec)<br/>vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1268"}
  P2{"if (options.key === undefined) throw new Error(<br/>vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1285"}
  P3{"if (occupant) throw new Error(<br/>vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1281"}
  P4{"if (childRec?.spec)<br/>vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1317"}
  P5{"if (pinned && pinned.scope !== spec.scope)<br/>vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1326"}
  P6{"next.sort(spec.kind === 'list' || spec.kind === 'hoc'<br/>vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1356"}
  P7{"if (!rec.entries.includes(entry)) return<br/>vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1381"}
  P8{"if (record.definition !== undefined)<br/>vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1092"}
  D1(["disposer returned by register(...)"])
  F1["definition stored, child Slots declared under factory:&lt;name&gt;<br/>vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1110"]
  B01["B01 undeclared slot rejected"]
  B02["B02 kind field missing"]
  B03["B03 cell occupied at the same priority"]
  B04["B04 accepted registration (default)"]
  B05["B05 child key already declared"]
  B06["B06 one handle, one scope"]
  B07["B07 disposer removes and cascades"]
  B12["B12 duplicate factory definition"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  P6 -- "either comparator" --> B04
  P6 -- "accepted: disposer handed back" --> D1
  D1 --> P7
  P7 -- "stale no-ops, live cascades" --> B07
  E2 --> P8
  P8 -- "yes" --> B12
  P8 -- "no" --> F1
```

Render reads, crash reports, inspection and subscriptions:

```mermaid
flowchart TD
  G1(["core.entriesOfSlot(key)"])
  P10{"if (kind === 'chain') return rec.entries<br/>vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1431"}
  P11{"if (seenCells.has(cell)) continue<br/>vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1441"}
  H1(["core.reportEntryError(key, entry, error, info)"])
  P12{"if (info.abdicate)<br/>vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1621"}
  I1(["core.snapshot(root?)"])
  P13{"if (root !== undefined)<br/>vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1523"}
  J1(["core.subscribe(key, fn) / core.subscribeDeclaration(key, fn)"])
  P14{"if (!this.flushScheduled)<br/>vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1729"}
  K1(["resolveSlotLabel(entry.options.label)"])
  B08["B08 chain keys pass through"]
  B09["B09 one head per cell"]
  B10["B10 abdicating crash retires the entry"]
  B11["B11 non-abdicating crash notifies only (default)"]
  B13["B13 snapshot root selection"]
  B14["B14 batched entry notifications"]
  B15["B15 label thunk resolved per read — typeof label === 'function' ? label() : label<br/>vendor/dsh-harness/packages/client/ui-slots/src/index.ts:919"]
  G1 --> P10
  P10 -- "yes" --> B08
  P10 -- "no" --> P11
  P11 -- "yes: shadowed successor dropped / no: head of a new cell" --> B09
  H1 --> P12
  P12 -- "true" --> B10
  P12 -- "false" --> B11
  I1 --> P13
  P13 -- "factory:NAME / slot key / unknown / root omitted" --> B13
  J1 --> P14
  P14 -- "first mutation this tick / later mutation in the same tick" --> B14
  K1 --> B15
```

## Invariants and traps

- **Declaration is authorization.** Rendering a key an entry did not declare in its own `children` table is a
  load-time error, and the render hot path re-checks nothing: a new render site needs the declaration, not a
  guard — enforced at `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1268`.
- **`entries` is a snapshot source; `entriesOfSlot` is not.** `entries(key)` returns the cached array reference,
  stable between mutations (safe as a uSES `getSnapshot`), while `entriesOfSlot` builds a fresh array on every
  call — using it as a `getSnapshot` would loop forever — see
  `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1411` against
  `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1445`.
- **Version bumps before the notification lands.** `markDirty` increments the record version synchronously and
  only then schedules the microtask flush, so a `getSnapshot` read at notification time is never stale —
  `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1726`.
- **One children table commits atomically.** Every sibling declaration is marked dirty before the first
  declaration listener runs, so a synchronous listener may register into a sibling it just saw declared —
  `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1373`.
- **Abdication is not removal.** `abdicated` is a `WeakSet`; the ledger row survives, `isLive` still returns
  true, and the registration's disposer still works — only the projection hides it
  (`vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1435`).
- **A crashed factory occurrence never retires its definition** — the definition is shared by every render
  position, so `reportFactoryError` reports with `abdicated: false`
  (`vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1638`).
- **A shared store handle pins its scope on first mount and releases it when the refcount hits zero.** Passing
  one handle to two scopes throws; passing a store *factory* is exempt because each registration gets its own
  instance — `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1324`.
- **Reads never throw.** Unknown keys return `NO_ENTRIES`, `undefined`, or `0` (`entries`, `spec`,
  `specDynamic`, `declarationEpoch`, `getVersion`, `factory` —
  `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1411`), which is what lets the renderer probe ahead
  of plugin load. This is a per-read `?.`/`??` habit, not an enforced rule.
- **`isLive` scans every record linearly** — accepted at UI registration counts (tens); never call it per
  rendered entry in a hot path (`vendor/dsh-harness/packages/client/ui-slots/src/index.ts:1395`, and the
  package README's known-limitations entry).
- **Zero runtime dependencies.** Every React/cordis/store import is `import type`
  (`vendor/dsh-harness/packages/client/ui-slots/src/index.ts:16`,
  `vendor/dsh-harness/packages/client/ui-slots/src/renderer.ts:2`), and
  `vendor/dsh-harness/packages/client/ui-slots/src/store.ts:3` is a type-only re-export. A value import of React
  here makes the package non-React-free and contradicts the `peerDependencies` face, which declares only
  `@deepseek-ai/cordis`.
- **The declaration maps are empty here on purpose.** `SlotMap`, `SlotFactoryMap`, `LocaleNamespaceMap`,
  `ResourceProtocolMap` and the standard-props interfaces are merge points; in this compilation unit
  `keyof SlotMap & string` reads as `never`, which is why the redundant-constituent lint rule is disabled at
  `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:11`. Do not "fix" that intersection.
- **Declaring children without consuming them is a compile error**: `RendersCheck` demands the component's
  props expose `renderSlot` (or `renderSlotChain`) when `children` is declared —
  `vendor/dsh-harness/packages/client/ui-slots/src/index.ts:855`.

## Verify

```
pnpm exec vitest run packages/client/ui-slots/tests
pnpm run test:gui
pnpm run typecheck
```

The focused suite is `tests/core.client.spec.ts` (ledger, kinds, cascade, scope pinning, subscriptions),
`tests/dynamic-keys.client.spec.ts` (escape hatches, untouched-key reads) and `tests/type-chain.client.spec.tsx`
(compile-time chain). `test:gui` is the inner loop that includes them. Rebuild the package bundle
(`pnpm --filter @deepseek-ai/dsh-client-ui-slots bundle`) before probing a live `dsh web` server, which serves
`lib/`, not sources.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The other halves of its boundaries are
siblings, not children: `vendor/dsh-harness/packages/client/store` owns `StoreDecl` / `defineStore` and the
snapshot engine re-exported by `vendor/dsh-harness/packages/client/ui-slots/src/store.ts:3`, and
`vendor/dsh-harness/packages/client/ui-renderer` implements `SlotRenderer` / `SlotRendererHost` and owns chain
election, store instances and hook binding.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-slots`
<!-- study:end -->
