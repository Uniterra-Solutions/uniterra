# client/store — @deepseek-ai/dsh-client-store

<!-- study:begin -->
## Scope

The React-free observable-state engine of the Web client. Callers get three things: `createSnapshotStore` returns a snapshot source whose `getSnapshot`/`subscribe`/`update`/`set` publish one stable snapshot reference per change, with opt-in `localStorage` persistence and opt-in per-frame coalescing; `defineStore` bakes an `init`/`persist`/`actions` literal into a handle whose `create(scopeKey?)` yields fresh instances with draft-stripped actions and a per-scope persist key; `notifySubscribers` fans out a change to listeners so that one throwing listener cannot starve the others. Nothing here is React, nothing registers, nothing model-facing. The contract types are ui-slots authority and re-exported from `index.ts`; this package supplies the only implementation. The shell seeds this module once into the frozen platform table, so every client bundle shares one instance identity.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Exported fn `createSnapshotStore` | `createSnapshotStore(init, { flush, persist })` | `vendor/dsh-harness/packages/client/store/src/index.ts:103` |
| Exported fn `defineStore` (handle) | `defineStore({ init, persist, actions }).create(scopeKey?)` | `vendor/dsh-harness/packages/client/store/src/index.ts:217` |
| Exported fn `notifySubscribers` | `notifySubscribers(listeners, label, ...args)` | `vendor/dsh-harness/packages/client/store/src/index.ts:46` |
| Exported fn `shallowEqual` | `shallowEqual(a, b)` | `vendor/dsh-harness/packages/client/store/src/index.ts:67` |
| Exported contract types (type-only) | `import type { StoreHandle, StoreSpec, ActionsDecl, ... }` | `vendor/dsh-harness/packages/client/store/src/index.ts:20` |
| Package export map | `.` → `lib/index.js`, `./src/*`, `./package.json` | `vendor/dsh-harness/packages/client/store/package.json:16` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | synchronous flush | each `update`/`set` notifies subscribers before the mutating call returns; one notification per change | `if (opts?.flush === 'raf')` — `no` arm; `flush` unset defaults to `sync` (type `vendor/dsh-harness/packages/client/store/src/index.ts:104`) | `vendor/dsh-harness/packages/client/store/src/index.ts:114` | `createSnapshotStore({ a: { n: 1 } })`, two `update` calls → two callbacks in the same tick | default; asserted at `vendor/dsh-harness/packages/client/store/tests/store.client.spec.ts:28` |
| `B02` | animation-frame flush | a frame's worth of changes arrives as exactly one notification; listeners are held in the store's own `Set` so `subscribe` returns a plain remover | `if (opts?.flush === 'raf')` — `yes` arm | `vendor/dsh-harness/packages/client/store/src/index.ts:114` | `createSnapshotStore(init(), { flush: 'raf' })`, three `update` calls → one callback when the frame callback runs | no product caller in this tree: `flush: 'raf'` appears only in `vendor/dsh-harness/packages/client/store/tests/store.client.spec.ts:43` |
| `B03` | microtask flush fallback | in raf mode without `requestAnimationFrame`, the single notification arrives on the next microtask instead of a frame | `typeof requestAnimationFrame === 'function'` — `no` arm, inside raf mode | `vendor/dsh-harness/packages/client/store/src/index.ts:76` | raf-mode store in Node/jsdom without an rAF stub, two `update` calls, `await Promise.resolve()` → one callback | environment; documented at `vendor/dsh-harness/packages/client/store/src/index.ts:73` |
| `B04` | no persistence | the store never touches `localStorage`; state lives only for the instance | `if (opts?.persist)` — `no` (absent) arm | `vendor/dsh-harness/packages/client/store/src/index.ts:109` | `createSnapshotStore(state)` with `opts` omitted | default |
| `B05` | persistence skipped off-browser | a persisted store still works in Node: no rehydration read, no write, no console output | `if (typeof localStorage === 'undefined') return` — `yes` arm | `vendor/dsh-harness/packages/client/store/src/index.ts:150` | `createSnapshotStore(state, { persist: { name: 'x' } })` under plain Node → in-memory store, no throw | environment; sourced from the comment at `vendor/dsh-harness/packages/client/store/src/index.ts:147`, and the README lists it as a known limitation (`vendor/dsh-harness/packages/client/store/README.md:34`) |
| `B06` | rehydration failure contained | the read or parse error is reported and the store keeps `init`; construction still succeeds | `} catch (error) {` — caught arm of the read/parse `try` | `vendor/dsh-harness/packages/client/store/src/index.ts:156` | `localStorage.getItem` throws → `console.error("snapshot store 'x' rehydration failed:", error)` and `getSnapshot()` equals `init` | error arm; trigger is the catch clause, not an `if`; asserted at `vendor/dsh-harness/packages/client/store/tests/store.client.spec.ts:153` |
| `B07` | rehydrated | the store's first snapshot is the stored JSON, replacing `init` before any subscriber sees it | `if (raw !== null)` — `yes` arm | `vendor/dsh-harness/packages/client/store/src/index.ts:153` | key `spec-store` already holds `{"a":{"n":42}}` → new store reads `a.n === 42` | whole-value parse, never a spread: that is why persistence is hand-rolled (`vendor/dsh-harness/packages/client/store/src/index.ts:139`) |
| `B08` | fresh init, empty storage | the store starts at `init` and the change subscriber that will persist it is already attached | `if (raw !== null)` — `no` arm | `vendor/dsh-harness/packages/client/store/src/index.ts:153` | first ever run with key `spec-store` absent → snapshot equals `init()`, first change creates the entry | default arm of the same guard as `B07` |
| `B09` | persistence write failure contained | the in-memory change still lands and the error is reported; the stored entry is not updated | `} catch (error) {` — caught arm of the write `try` | `vendor/dsh-harness/packages/client/store/src/index.ts:162` | `localStorage.setItem` throws → `update(d => d.a.n = 7)` does not throw, snapshot reads 7, `console.error("snapshot store 'x' persistence failed:")` | error arm; asserted at `vendor/dsh-harness/packages/client/store/tests/store.client.spec.ts:171` |
| `B10` | persisted per change | every change writes the whole state as JSON under the given name | `} catch (error) {` — not-caught arm (the write succeeds) | `vendor/dsh-harness/packages/client/store/src/index.ts:162` | `update(d => d.a.n = 42)` → `localStorage['spec-store']` holds the serialized state | |
| `B11` | `set` freezes outside production | the replaced snapshot is deep-frozen, so writing to it throws | `if (process.env.NODE_ENV === 'production') return value` — `no` arm | `vendor/dsh-harness/packages/client/store/src/index.ts:170` | `store.set(init())` then `store.getSnapshot().a.n = 9` → `TypeError` | default when `NODE_ENV` is unset; `freeze(value, true)` stops at opaque handles (`vendor/dsh-harness/packages/client/store/tests/store.client.spec.ts:95`) |
| `B12` | `set` leaves state mutable in production | the snapshot is the caller's own object; later mutation is visible through `getSnapshot` | `if (process.env.NODE_ENV === 'production') return value` — `yes` arm | `vendor/dsh-harness/packages/client/store/src/index.ts:170` | `NODE_ENV=production`, `store.set(next)`, `next.a.n = 9` → `getSnapshot().a.n === 9` | environment key `NODE_ENV`; asserted at `vendor/dsh-harness/packages/client/store/tests/store.client.spec.ts:116` |
| `B13` | handle without persistence | every instance is memory-only whatever scope key is passed | `decl.persist === undefined` — `yes` arm | `vendor/dsh-harness/packages/client/store/src/index.ts:222` | `defineStore({ init, actions })` then `.create('s1')` → no `localStorage` access | default |
| `B14` | root-scope persist key | the storage key is exactly `decl.persist` | `scopeKey === undefined` — `yes` arm (only reached when `decl.persist` is declared) | `vendor/dsh-harness/packages/client/store/src/index.ts:224` | `defineStore({ persist: 'spec.chat', ... }).create()` → entry `spec.chat` holds `{"draft":"root"}` | the framework reaches this arm for root-scope registrations (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:623`) |
| `B15` | session-scoped persist key | the storage key is `${decl.persist}.${scopeKey}`, so sessions persist independently | `scopeKey === undefined` — `no` arm | `vendor/dsh-harness/packages/client/store/src/index.ts:224` | `defineStore({ persist: 'spec.chat', ... }).create('s1')` → entry `spec.chat.s1` | framework caller passes the session id (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:623`); product declaration `persist: CONVERSATION_STORE_KEY` (`vendor/dsh-harness/packages/client/ui-conversation/src/client/stores.ts:25`, literal `'dsh.conversation'` at `vendor/dsh-harness/packages/client/ui-conversation/src/client/stores.ts:8`) |
| `B16` | `clearPersisted` no-op | nothing is removed and nothing throws | `if (persistKey === undefined \|\| typeof localStorage === 'undefined') return` — `yes` arm | `vendor/dsh-harness/packages/client/store/src/index.ts:239` | `.create('s1').clearPersisted()` on a handle declared without `persist`, or with `localStorage` undefined | no persistence to drop; asserted at `vendor/dsh-harness/packages/client/store/tests/store.client.spec.ts:259` |
| `B17` | `clearPersisted` removes exactly one key | only the resolved key is deleted; sibling scope keys and the root key survive | `if (persistKey === undefined \|\| typeof localStorage === 'undefined') return` — `no` arm | `vendor/dsh-harness/packages/client/store/src/index.ts:239` | `.create('s1').clearPersisted()` → `spec.chat.s1` gone, `spec.chat.s2` and `spec.chat` kept | a `removeItem` failure is swallowed with no report by the bare `} catch {` at `vendor/dsh-harness/packages/client/store/src/index.ts:242` |
| `B18` | listener failure contained | the failing listener is reported and the remaining listeners still run | `} catch (error) {` — caught arm, per listener | `vendor/dsh-harness/packages/client/store/src/index.ts:54` | one of two subscribers throws → `console.error("[client-store] subscriber failed:", error)` and the second still runs | error arm; the listener set is copied first (`vendor/dsh-harness/packages/client/store/src/index.ts:51`) |
| `B19` | clean fan-out | every listener runs once, in insertion order, with the same arguments | `} catch (error) {` — not-caught arm (no listener throws) | `vendor/dsh-harness/packages/client/store/src/index.ts:54` | `notifySubscribers([a, b], '[jobs]')` with non-throwing listeners → `a` then `b`, nothing logged | default |

Excluded, because no caller can observe the difference: the raf coalescing flag `if (scheduled) return` (`vendor/dsh-harness/packages/client/store/src/index.ts:81`) is the mechanism of `B02`, whose row already states the one-notification-per-frame outcome; the `[...listeners]` copy loop (`vendor/dsh-harness/packages/client/store/src/index.ts:51`) is an invariant, not a decision, and its throw isolation is `B18`; `api.subscribe(flush)` (`vendor/dsh-harness/packages/client/store/src/index.ts:117`) only wires the same `B02` notification; the `true` replace flags in `setState(..., true)` (`vendor/dsh-harness/packages/client/store/src/index.ts:130`) are fixed, not configurable; `shallowEqual` (`vendor/dsh-harness/packages/client/store/src/index.ts:67`) is a single delegation to `shallow` with no conditional; immer's automatic freeze inside `update` is third-party policy whose observable counterpart is `B11`; every export of `contract.ts` is erased at runtime.

## Selection paths

Engine construction and the `set` write path. Two chains leave `P3`: one rehydrates at construction (`B07`/`B08`), the other is the per-change write that a rehydrated or freshly initialised persisted store performs (`B09`/`B10`).

```mermaid
flowchart TD
  E1(["createSnapshotStore(init, opts?)"])
  E2(["store.set(next)"])
  P1{"opts?.flush === 'raf'<br/>vendor/dsh-harness/packages/client/store/src/index.ts:114"}
  P2{"typeof requestAnimationFrame === 'function'<br/>vendor/dsh-harness/packages/client/store/src/index.ts:76"}
  P3{"opts?.persist<br/>vendor/dsh-harness/packages/client/store/src/index.ts:109"}
  P4{"typeof localStorage === 'undefined'<br/>vendor/dsh-harness/packages/client/store/src/index.ts:150"}
  P5{"raw !== null<br/>vendor/dsh-harness/packages/client/store/src/index.ts:153"}
  P6{"localStorage.getItem or JSON.parse throws: catch (error)<br/>vendor/dsh-harness/packages/client/store/src/index.ts:156"}
  P7{"JSON.stringify or setItem throws: catch (error)<br/>vendor/dsh-harness/packages/client/store/src/index.ts:162"}
  P8{"process.env.NODE_ENV === 'production'<br/>vendor/dsh-harness/packages/client/store/src/index.ts:170"}
  B01["B01 sync flush, one notification per change"]
  B02["B02 raf flush, one notification per frame"]
  B03["B03 raf without rAF, one notification per microtask"]
  B04["B04 no persistence"]
  B05["B05 persistence skipped, no localStorage"]
  B06["B06 rehydration failure reported, init kept"]
  B07["B07 rehydrated from stored JSON"]
  B08["B08 fresh init, nothing stored"]
  B09["B09 write failure reported, memory write kept"]
  B10["B10 every change written as JSON under name"]
  B11["B11 set freezes the snapshot"]
  B12["B12 set leaves the snapshot mutable"]
  E1 --> P1
  P1 -- "no, default" --> B01
  P1 -- "yes" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> B03
  E1 --> P3
  P3 -- "no, default" --> B04
  P3 -- "yes, rehydrate at create" --> P4
  P3 -- "yes, write on each change" --> P7
  P4 -- "yes" --> B05
  P4 -- "no" --> P6
  P6 -- "throws" --> B06
  P6 -- "parses" --> P5
  P5 -- "yes" --> B07
  P5 -- "no, default" --> B08
  P7 -- "throws" --> B09
  P7 -- "writes" --> B10
  E2 --> P8
  P8 -- "no, default" --> B11
  P8 -- "yes" --> B12
```

Store handle: persist-key resolution in `create`, and the explicit cleanup.

```mermaid
flowchart TD
  E3(["defineStore(decl).create(scopeKey?)"])
  E4(["instance.clearPersisted()"])
  P9{"decl.persist === undefined<br/>vendor/dsh-harness/packages/client/store/src/index.ts:222"}
  P10{"scopeKey === undefined<br/>vendor/dsh-harness/packages/client/store/src/index.ts:224"}
  P11{"persistKey === undefined<br/>vendor/dsh-harness/packages/client/store/src/index.ts:239"}
  P13{"typeof localStorage === 'undefined'<br/>vendor/dsh-harness/packages/client/store/src/index.ts:239"}
  B13["B13 no persistence"]
  B14["B14 root key equals decl.persist"]
  B15["B15 session key equals decl.persist.scopeKey"]
  B16["B16 clearPersisted no-op"]
  B17["B17 removes exactly the resolved key"]
  E3 --> P9
  P9 -- "yes, default" --> B13
  P9 -- "no" --> P10
  P10 -- "yes" --> B14
  P10 -- "no" --> B15
  E4 --> P11
  P11 -- "yes" --> B16
  P11 -- "no" --> P13
  P13 -- "yes" --> B16
  P13 -- "no" --> B17
```

`P11` and `P13` are the two operands of the short-circuit `||` in the `B16`/`B17` row: the table keeps the whole predicate, the graph draws the evaluation order.

Fan-out to listeners.

```mermaid
flowchart TD
  E5(["notifySubscribers(listeners, label, ...args)"])
  P12{"a listener throws: catch (error)<br/>vendor/dsh-harness/packages/client/store/src/index.ts:54"}
  B18["B18 logged, remaining listeners still run"]
  B19["B19 every listener runs once, nothing logged"]
  E5 --> P12
  P12 -- "throws" --> B18
  P12 -- "no throw, default" --> B19
```

## Invariants and traps

- `update()` always replaces the root (`setState(..., true)`) and goes through immer `produce`, so untouched branches keep reference identity — enforced at `vendor/dsh-harness/packages/client/store/src/index.ts:130`; asserted at `vendor/dsh-harness/packages/client/store/tests/store.client.spec.ts:25`.
- `set()` bypasses immer, so `devFreeze` is the only freeze on that path and production hands out a mutable snapshot — enforced at `vendor/dsh-harness/packages/client/store/src/index.ts:170`; a mutation of the caller's object after `set` is visible through `getSnapshot()` (`B12`).
- Persistence is hand-rolled JSON, not zustand's persist middleware: that middleware spreads state into an object and corrupts primitive roots before serialization — enforced at `vendor/dsh-harness/packages/client/store/src/index.ts:139`; the guard is asserted at `vendor/dsh-harness/packages/client/store/tests/store.client.spec.ts:126`.
- The persist key is storage identity: two live instances created under the same resolved key share and cross-pollute one entry — `vendor/dsh-harness/packages/client/store/src/index.ts:224`, documented at `vendor/dsh-harness/packages/client/store/src/index.ts:188`. Production is safe only because the framework caches one instance per handle × scope key (`vendor/dsh-harness/packages/client/ui-renderer/src/client/registry.ts:623`); `create()` deliberately does not dedupe.
- `clearPersisted()` is never called by runtime scope teardown — `vendor/dsh-harness/packages/client/store/src/contract.ts:81` — so a closed session's suffixed entry survives until someone calls it, and its own failure is silent (`vendor/dsh-harness/packages/client/store/src/index.ts:242`), unlike `B06`/`B09`.
- `notifySubscribers` copies the listener set before dispatch — `vendor/dsh-harness/packages/client/store/src/index.ts:51` — so subscribing or unsubscribing during a flush does not affect the pass in progress, and a throwing listener never aborts the loop (`B18`).
- raf mode has a stated skew, not a defence: a component mounting mid-frame reads fresh state while existing subscribers hear it on the next flush — `vendor/dsh-harness/packages/client/store/src/index.ts:96`. Not enforced.
- The declared `actions` table is the complete write set; components receive draft-stripped `BakedActions` and never `update`/`set` — `vendor/dsh-harness/packages/client/store/src/contract.ts:40`, `vendor/dsh-harness/packages/client/store/src/contract.ts:47`. Each baked action is exactly one `update`, hence one notification (`vendor/dsh-harness/packages/client/store/src/index.ts:231`).
- A store handle is never exported at module level: module-cache identity is a disguised singleton across plugin reloads — `vendor/dsh-harness/packages/client/store/src/contract.ts:90`.
- This package has one module identity in the browser: the shell seeds it once (`vendor/dsh-harness/packages/client/web/src/seed.ts:38`) and lists it in the platform table (`vendor/dsh-harness/packages/client/web/src/platform.ts:11`). A second copy breaks ui-renderer's per-source hook-binding cache.
- Contract types are ui-slots authority; this package only re-exports them and supplies the engine — `vendor/dsh-harness/packages/client/store/src/index.ts:18`, `vendor/dsh-harness/packages/client/store/src/index.ts:174`. A contract change belongs in ui-slots, not here.
- `NODE_ENV` is read at call time, not at import time (`vendor/dsh-harness/packages/client/store/src/index.ts:170`), so a build that defines it late still gets production behaviour for every later `set`.

## Verify

```
pnpm exec vitest run packages/client/store/tests/store.client.spec.ts
pnpm run test:gui
pnpm run typecheck
```

Not run in this study: the tree is a read-only vendored snapshot, so no build, test, or install was executed. The first command is the package's own suite and is the cheapest evidence for `B01`–`B19`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/contract.ts` is a type-only module re-exported by `src/index.ts`, not a separate surface.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/store`
<!-- study:end -->
