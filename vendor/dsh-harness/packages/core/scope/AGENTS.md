# @deepseek-ai/dsh-scope

<!-- study:begin -->
## Scope

This package gives a plugin author one isolated registration world per agent or per group, plus a way to route an event to the listeners that belong under that scope. A caller mints a scope keyed by an opaque identity and receives a Cordis `Context` whose registrations are both scope-visible and scope-lifetime; registries built on the storage classes file entries under the nearest scope tag and read them back with ancestor inheritance and nearest-wins shadowing; an event dispatched through a `scopeTarget` carrier reaches untagged listeners globally and tagged listeners for the dispatch key and its ancestors, never descendants. The parent relation is written once, is cycle-checked, and is the only thing that makes a scope nested — a context itself carries exactly one tag.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `createScope` | `createScope(ctx, key)` or `createScope(ctx, key, { parent })` | `vendor/dsh-harness/packages/core/scope/src/index.ts:137` |
| exported fn `scopeTarget` | `ctx.emit(scopeTarget(ctx, agentKey), 'event', payload)` | `vendor/dsh-harness/packages/core/scope/src/index.ts:170` |
| exported fn `bindScopeParent` | `const binding = bindScopeParent(childKey, parentKey)` | `vendor/dsh-harness/packages/core/scope/src/index.ts:72` |
| method `ScopeParentBinding.rebind` | `binding.rebind(nextParentKey)` | `vendor/dsh-harness/packages/core/scope/src/index.ts:78` |
| exported reads `scopeOf` / `scopeParentOf` / `scopeChainOf` | `scopeOf(ctx.ctx)` / `scopeParentOf(key)` / `scopeChainOf(key)` | `vendor/dsh-harness/packages/core/scope/src/index.ts:154` / `:89` / `:98` |
| exported reads `isScopeCarrier` / `carrierKeyOf` | `isScopeCarrier(receiver)` / `carrierKeyOf(receiver)` | `vendor/dsh-harness/packages/core/scope/src/index.ts:192` / `:201` |
| returned handle `Scope.dispose` | `await scope.dispose()` | `vendor/dsh-harness/packages/core/scope/src/index.ts:145` |
| class methods `NamedEntries.insert` / `AnonymousEntries.append` | `entries.insert('task', tool)` / `entries.append(tool)` | `vendor/dsh-harness/packages/core/scope/src/store.ts:43` / `:122` |
| class method `ScopedLayers.effect` | `layers.effect(agent.ctx, (layer) => layer.tools.insert('x', t), { label: 'tool' })` | `vendor/dsh-harness/packages/core/scope/src/store.ts:226` |
| class methods `ScopedLayers.peek` / `chainLayers` / `merge` | `layers.merge(scopeKey, (l) => l.tools)` | `vendor/dsh-harness/packages/core/scope/src/store.ts:180` / `:192` / `:208` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | scope nested under a parent | the key is linked to `parent` before minting, so ancestors see this scope's layers and their listeners receive its events; a duplicate or cyclic link throws instead of minting | `if (options?.parent !== undefined)` | `vendor/dsh-harness/packages/core/scope/src/index.ts:138` | `createScope(ctx, agentKey, { parent: groupKey })` | the link is made by `bindScopeParent`, so `B08` and `B09` fire here too; the resulting binding is internal, so a scope minted this way can never be re-linked |
| `B02` | root scope | the key has no ancestor: `scopeChainOf(key)` is `[key]`, `merge` adds no overlay for it, and its events reach only listeners tagged with itself | `if (options?.parent !== undefined)` | `vendor/dsh-harness/packages/core/scope/src/index.ts:138` | `createScope(ctx, agentKey)` | default |
| `B03` | base-filter veto | the listener is not called even when the scope tag matches or the listener is untagged, because the base subject's own `Context.filter` refused this context | `if (baseFilter !== undefined && !baseFilter.call(base, ctx)) return false` | `vendor/dsh-harness/packages/core/scope/src/index.ts:174` | `scopeTarget(baseWithRejectingFilter, agentKey)` emitted for a context its filter rejects | precedence: this check runs before the scope predicate, so it wins over `B04` and `B05`; `cross:` `@deepseek-ai/cordis` owns `Context.filter` |
| `B04` | untagged listener admitted globally | a listener registered without a scope tag receives events dispatched for every scope, including keyless dispatches | `if (tag === undefined) return true` | `vendor/dsh-harness/packages/core/scope/src/index.ts:176` | plugin-level `ctx.on('agent/status', handler)` and `emit(scopeTarget(ctx, agentKey), 'agent/status')` | default for an unscoped context; `{ global: true }` Cordis listeners bypass the carrier entirely (`cross: @deepseek-ai/cordis`) |
| `B05` | ancestor or exact tag admitted | a listener tagged with the dispatch key, or with any ancestor of it, is called — this is what lets one standing composition observe every agent composed under it | `if (cursor === tag) return true` | `vendor/dsh-harness/packages/core/scope/src/index.ts:178` | listener on `groupKey`, dispatch `emit(scopeTarget({}, agentKey), 'probe/event')` where `agentKey` is bound under `groupKey` | `cross:` chain order owned by `bindScopeParent` (`index.ts:72`); covered by `tests/scope.spec.ts:195` |
| `B06` | tag below the dispatch key excluded | the listener is silently skipped when its tag is a descendant of the dispatch key, and every tagged listener is skipped when the dispatch key is `undefined` | `if (cursor === tag) return true` | `vendor/dsh-harness/packages/core/scope/src/index.ts:178` | listener on `childKey`, dispatch `emit(scopeTarget({}, parentKey), 'probe/event')`; or `emit(scopeTarget({}, undefined), ...)` with any tagged listener | default of the tagged path, taken at the `return false` fall-through (`vendor/dsh-harness/packages/core/scope/src/index.ts:180`) — events flow up the chain, never down |
| `B07` | parent link bound | the link is written without throwing, and the caller receives the only handle that may later re-link it | `if (scopeParents.has(key))` | `vendor/dsh-harness/packages/core/scope/src/index.ts:73` | `bindScopeParent(childKey, parentKey)` on a fresh key | default; the `rebind` on the returned binding is checked by `B09` |
| `B08` | already-bound key rejected | the call throws `dsh-scope: scope key is already bound to a parent…` and the existing link is unchanged, so no second binder can take over a scope | `if (scopeParents.has(key))` | `vendor/dsh-harness/packages/core/scope/src/index.ts:73` | `bindScopeParent(k, a)` then `bindScopeParent(k, b)` | `tests/scope.spec.ts:173` |
| `B09` | cyclic link rejected | the call throws `dsh-scope: scope parent link would form a cycle` and no link is written, so no chain walk can loop forever | `if (cursor === key) throw new Error('dsh-scope: scope parent link would form a cycle')` | `vendor/dsh-harness/packages/core/scope/src/index.ts:56` | `bindScopeParent(a, b)` then `bindScopeParent(b, a)` | checked on the initial bind and on every `rebind`; `tests/scope.spec.ts:158` |
| `B10` | duplicate name rejected | `insert` throws the error built by the caller-supplied `duplicateError(name)` and the existing entry is unchanged | `if (data.has(name)) throw this.duplicateError(name)` | `vendor/dsh-harness/packages/core/scope/src/store.ts:45` | two registrations of tool name `'task'` in one layer | default: no collision stores the value in insertion order and returns an idempotent undo (`store.ts:46`); `AnonymousEntries.append` has no such arm — equal values stay separate registrations (`store.ts:122`) |
| `B11` | registration lands in the global layer | the entry is visible to every scope's `merge`, and the shared global layer lives as long as the `ScopedLayers` instance rather than the registering context | `if (scope === undefined) {` | `vendor/dsh-harness/packages/core/scope/src/store.ts:236` | `layers.effect(unscopedCtx, (layer) => layer.tools.insert('x', t), { label: 'tool' })` | default for a plugin-level context |
| `B12` | scoped overlay materialized | a new layer is created and stored for exactly that key, so the entry is visible only to that scope and its descendants; the creating context owns its disposal | `if (existing === undefined) {` | `vendor/dsh-harness/packages/core/scope/src/store.ts:240` | `layers.effect(agent.ctx, ...)` for an agent scope that has no overlay yet | the overlay is reused if present; `createLayer` runs before the map insert, so a throwing factory leaves nothing behind (`store.ts:241`) |
| `B13` | failed action leaves no overlay | the error propagates to the registering caller and a freshly created overlay is dropped when still empty, so a failed registration does not change any later `merge` result | `if (scope !== undefined && created && layer.isEmpty()) this.scoped.delete(scope)` | `vendor/dsh-harness/packages/core/scope/src/store.ts:253` | duplicate-name insertion through `effect` on a scope with no prior overlay | an existing non-empty overlay is kept, and its earlier entries survive the failed action; `tests/store.spec.ts:216` |
| `B14` | change notification suppressed | with `notify: false` the registry's `onChange` callback is not called on registration or on disposal, so subscribers derived from that callback never refresh | `options.notify ?? true` + `if (notify)` (`vendor/dsh-harness/packages/core/scope/src/store.ts:232`, `:262`) | `vendor/dsh-harness/packages/core/scope/src/store.ts:232` | `effect(ctx, action, { label: 'tool', notify: false })` | default is `true`; `notify` gates only the callback, never the write, the undo, or the empty-layer reclaim (`store.ts:257`-`store.ts:260`) |
| `B15` | ancestor-first chain shadows by name | `merge` returns global entries plus every existing ancestor overlay, farthest ancestor first and nearest last, so a nearer scope's name replaces a farther one and an absent overlay contributes nothing | `if (layer !== undefined)` | `vendor/dsh-harness/packages/core/scope/src/store.ts:196` | global `'task'`, child overlay `'task'` → `merge(childKey, ...)` yields the child value, `merge(undefined, ...)` the global one | `cross:` ordering from `scopeChainOf(scope).reverse()` (`store.ts:194`) with the overwrite at `store.ts:214`; `peek` deliberately does not inherit (`store.ts:180`) |

Excluded, because the outcome is not routable by a caller: `isScopeCarrier`'s `typeof value === 'object'` guard and `carrierKeyOf`'s non-carrier return are type guards on a value the caller already holds (`index.ts:193`, `index.ts:202`); the `if (!active) return` arm re-runs an idempotent removal (`store.ts:49`, `store.ts:128`); `if (this.data === data)` cannot fire while only one `Map` is live (`store.ts:52`, `store.ts:131`); the `cursor !== undefined` loop exits in `scopeChainOf` and the cycle walk are walk termination, not decisions.

## Selection paths

```mermaid
flowchart TD
  E1(["createScope(ctx, key, options?)<br/>vendor/dsh-harness/packages/core/scope/src/index.ts:137"])
  P1{"if (options?.parent !== undefined)<br/>vendor/dsh-harness/packages/core/scope/src/index.ts:138"}
  B01["B01 scope nested under a parent"]
  B02["B02 root scope"]

  E2(["bindScopeParent(key, parent)<br/>vendor/dsh-harness/packages/core/scope/src/index.ts:72"])
  P2{"if (scopeParents.has(key))<br/>vendor/dsh-harness/packages/core/scope/src/index.ts:73"}
  B08["B08 already-bound key rejected"]
  P3{"if (cursor === key)<br/>vendor/dsh-harness/packages/core/scope/src/index.ts:56"}
  B07["B07 parent link bound"]
  B09["B09 cyclic link rejected"]

  E3(["ctx.emit(scopeTarget(base, key), event, payload)<br/>vendor/dsh-harness/packages/core/scope/src/index.ts:170"])
  P4{"if (baseFilter !== undefined && !baseFilter.call(base, ctx))<br/>vendor/dsh-harness/packages/core/scope/src/index.ts:174"}
  B03["B03 base-filter veto"]
  P5{"if (tag === undefined)<br/>vendor/dsh-harness/packages/core/scope/src/index.ts:176"}
  B04["B04 untagged listener admitted"]
  P6{"if (cursor === tag)<br/>vendor/dsh-harness/packages/core/scope/src/index.ts:178"}
  B05["B05 ancestor or exact tag admitted"]
  B06["B06 tag below dispatch key excluded"]

  E4(["entries.insert(name, value)<br/>vendor/dsh-harness/packages/core/scope/src/store.ts:43"])
  P7{"if (data.has(name))<br/>vendor/dsh-harness/packages/core/scope/src/store.ts:45"}
  B10["B10 duplicate name rejected"]

  E5(["layers.effect(ctx, action, options)<br/>vendor/dsh-harness/packages/core/scope/src/store.ts:226"])
  P8{"if (scope === undefined) {<br/>vendor/dsh-harness/packages/core/scope/src/store.ts:236"}
  B11["B11 registration in the global layer"]
  P9{"if (existing === undefined) {<br/>vendor/dsh-harness/packages/core/scope/src/store.ts:240"}
  B12["B12 scoped overlay materialized"]
  P10{"if (scope !== undefined && created && layer.isEmpty())<br/>vendor/dsh-harness/packages/core/scope/src/store.ts:253"}
  B13["B13 failed action leaves no overlay"]
  P11{"if (notify)<br/>vendor/dsh-harness/packages/core/scope/src/store.ts:262"}
  B14["B14 change notification suppressed"]

  E6(["layers.merge(scope, pick) / layers.chainLayers(scope)<br/>vendor/dsh-harness/packages/core/scope/src/store.ts:208"])
  P12{"if (layer !== undefined)<br/>vendor/dsh-harness/packages/core/scope/src/store.ts:196"}
  B15["B15 ancestor-first chain shadows by name"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> B02
  E2 --> P2
  P2 -- "yes" --> B08
  P2 -- "no" --> P3
  P3 -- "yes" --> B09
  P3 -- "no" --> B07
  E3 --> P4
  P4 -- "yes" --> B03
  P4 -- "no" --> P5
  P5 -- "yes" --> B04
  P5 -- "no" --> P6
  P6 -- "yes" --> B05
  P6 -- "no" --> B06
  E4 --> P7
  P7 -- "yes" --> B10
  E5 --> P8
  E5 --> P10
  P8 -- "yes" --> B11
  P8 -- "no" --> P9
  P9 -- "yes" --> B12
  P9 -- "no" --> P10
  P10 -- "yes" --> B13
  P10 -- "no" --> P11
  P11 -- "no" --> B14
  E6 --> P12
  P12 -- "yes" --> B15
```

## Invariants and traps

- Undo is collected before notification: `action` runs, the disposer is yielded, then `onChange` fires (`vendor/dsh-harness/packages/core/scope/src/store.ts:251`, `:257`, `:262`). A throwing `onChange` therefore leaves the entry removed and the layer reclaimed, not half-applied (`tests/store.spec.ts:259`).
- A scope's overlay is reclaimed only when the whole aggregate is empty (`layer.isEmpty()`, `vendor/dsh-harness/packages/core/scope/src/store.ts:259`), so one registry's disposal cannot drop entries another registry filed into the same scope. `isEmpty` is supplied by the consumer's layer type via `ScopeLayer` (`store.ts:12`) — `cross:` the layer owner implements it.
- Draining a table replaces the backing `Map` (`vendor/dsh-harness/packages/core/scope/src/store.ts:52`, `:131`), so any iterator obtained before the drain stops seeing later inserts; the documented contract is "live within one nonempty table generation" (`store.ts:27`, `store.ts:110`).
- `peek` is chain-blind on purpose and never creates a layer (`vendor/dsh-harness/packages/core/scope/src/store.ts:180`): callers reading a scope's own restrictions must use it, and callers wanting inheritance must use `chainLayers`.
- A registration's visibility and its lifetime come from the same context (`vendor/dsh-harness/packages/core/scope/src/store.ts:231`), so there is no supported way to make an entry visible in one scope and disposed with another.
- The parent relation is one-time and privileged: only the binding returned by `bindScopeParent` may re-link a key (`vendor/dsh-harness/packages/core/scope/src/index.ts:73`, `:78`), and a scope minted with `options.parent` never exposes that binding, so it can never be re-linked (`index.ts:138`).
- Every bind and rebind walks the full ancestor chain to reject a cycle (`vendor/dsh-harness/packages/core/scope/src/index.ts:55`-`:57`); the rejection is what keeps `scopeChainOf` and `scopeTarget`'s loop finite.
- `Scope.dispose()` is idempotent and awaits quiescence even when an outer composite already claimed `rawDispose`, via the `inertia` loop (`vendor/dsh-harness/packages/core/scope/src/index.ts:115`-`:118`, `:145`); `rawDispose` is the exact Cordis disposer and must be used for ordered teardown, not as a substitute for `dispose`.
- Carrier identity is a `WeakMap` entry on the carrier object itself (`vendor/dsh-harness/packages/core/scope/src/index.ts:30`, `:183`): cloning or spreading a carrier loses its key and `isScopeCarrier` returns false. This primitive routes same-process plugins and is not a sandbox or authority boundary (`README.md`, "Understand the implementation").
- A context carries exactly one nearest scope tag (`vendor/dsh-harness/packages/core/scope/src/index.ts:140`, `:155`); nesting lives in the key relation, so a context minted under an already-scoped context shadows the outer tag rather than accumulating both (`tests/scope.spec.ts:25`).

## Verify

```
# from vendor/dsh-harness/
pnpm vitest run packages/core/scope
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` and `tests/` contain no package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/core/scope`
<!-- study:end -->
