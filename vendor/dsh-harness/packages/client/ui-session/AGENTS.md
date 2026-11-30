# @deepseek-ai/dsh-client-ui-session

<!-- study:begin -->
## Scope

The browser-side adapter that turns the Session Controller's object layer into the standard Slot data every
consuming UI plugin reads: the root hooks `useSessions`, `useSessionStatus`, `useSessionRetainInfo`, and
`useSessionAccess`; the strict `session` scope and its optional twin `session-maybe`, both rendered through one
adapter and one area renderer; and the per-Session `session` / `projection` / `sessionId` / `access` members
contributed by other plugins through `provide()`. It also owns two process-local UI policies the Controller does
not: which pending interaction to show per Session (cross-domain precedence) and which off-screen completions
still need acknowledgement (`completionUnread`). What a caller gets is visible as: which subtree the Session
area renders, whether a Session row button is allowed, which modal request wins, and whether an unread marker
is painted. It owns no transport, no history, and no `SessionReference` lifetime.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| client plugin apply | `apply(ctx)` (Loader activation; requires `sessions`, `slots`, `remote`, `remoteAccess`) | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:695` |
| Host loader half | `apply()` — inert, browser-only package | `vendor/dsh-harness/packages/client/ui-session/src/index.ts:4` |
| scoped binding resolution | `ctx.uiSession.bindingSource(reference)` from the renderer's `ScopeAreaProvider` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:353` |
| scoped area renderer | `renderSessionArea(binding, props)` — the standard `SessionProvider` seat | `vendor/dsh-harness/packages/client/ui-session/src/client/session-provider.tsx:13` |
| session-scoped source contribution | `ctx.uiSession.provide({ hooks, keyedHooks, props, resolve })` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:386` |
| pending interaction domain | `ctx.uiSession.registerPendingInteraction(precedence)(interaction, delegate)` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:416` |
| access-guarded effects | `ctx.uiSession.whenAccess(sessionId, action, callback)` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:373` |
| unified status observable | `ctx.uiSession.sessionStatus` → `useSessionStatus` / `useSessionAccess` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:299` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Session area without a binding | the area renders the `empty` slot content, or nothing when the owner declared no `empty` | `if (binding.key === undefined) return <>{empty?.() ?? null}</>` | `vendor/dsh-harness/packages/client/ui-session/src/client/session-provider.tsx:17` | the `session-maybe` area renders before any Session is selected | true arm of the surface's only predicate; `empty` is the owner's prop, so the decision is theirs |
| `B02` | Session area with a binding | the owner's `children` render, and every `useSession` / `sessionId` / `useAccess` / `useProjection` member resolves against that Session | `binding.key === undefined` | `vendor/dsh-harness/packages/client/ui-session/src/client/session-provider.tsx:17` | an explicit `session={reference}` area for a live Session | false arm; **default** when a Session is bound, including the inherited outer binding |
| `B03` | adapter after plugin teardown | callers get the stable absent projection instead of a throw: the area falls to `empty` | `if (!this.active) return this.absent` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:354` | a memoized child re-renders once more after the ui-session fiber unloaded | `active` flips in the owner effect's disposer (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:335`) |
| `B04` | explicit absence | the same absent source is returned on every call: `key` is `undefined`, every declared hook/prop reads `undefined`, `useAccess` answers `undefined` (callers treat it as not allowed) | `if (reference === undefined) return this.absent` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:355` | `renderSlot` of a `session-maybe` area with no `session` prop and no outer binding | **default** binding path of the scope; roster comes from `materializeAbsent` (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:605`) |
| `B05` | foreign or released reference | a loud `Error('ui-session: Session reference is not active in this Controller')` instead of a stale binding | `if (this.sessions.binding(reference.sessionId) !== owner) {` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:357` | a reference kept across a Controller reconnect, or from another generation | identity is the Controller's `SessionBinding` object, not the id |
| `B06` | one source per binding generation | two references to the same generation receive the same observable, so the subtree is not remounted | `if (cached !== undefined) return cached.source` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:454` | sidebar and main view hold two references to one Session | cache is `WeakMapWithValues<SessionBinding, MaterializedBinding>` (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:286`) |
| `B07` | current Session stays main | the implicit main binding keeps tracking the Session the UI already shows | `const currentIsMain = currentId !== undefined` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:464` | the shown Session is retained by `mainView`, so a second main-retained Session cannot steal the scope | continuation of the same expression: `&& (this.sessions.retainInfo(currentId).getSnapshot().retainedBy.mainView ?? 0) > 0` (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:465`) |
| `B08` | fallback main binding | the first Session retained by `mainView` becomes the implicit binding; with none the absent projection is published | `Object.values(byId).find(candidate => (candidate.retainedBy.mainView ?? 0) > 0)?.id` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:468` | fresh boot: the shell retains its Session for `mainView`, and the `session-maybe` scope adopts it | **default** when `B07` fails; the watcher re-subscribes on change (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:478-483`) |
| `B09` | catalog baseline adoption | `running` becomes the Host row's value with no completion marker — a newly listed Session shows its running state, not an unread one | `if (previous === undefined) this.running.set(id, row.running)` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:525` | first `sessions.refresh()` lists a running Session | a row absent from `list.ids` (subagent catalog, retained-subagent fallback) keeps `running: undefined` (`vendor/dsh-harness/packages/client/ui-session/tests/status-controller.client.spec.ts:38`) |
| `B10` | unread completion recorded | `completionUnread` becomes `true` for an off-main Session that stopped, so its marker is painted | `else if ((previous === true \|\| (previous === undefined && beforeBaseline)) && !this.isMain(sessionId)) this.completionUnread.add(sessionId)` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:513` | a subagent Session finishes while another Session fills the main view | the `previous === undefined && beforeBaseline` arm also records a stop that arrives before the initial list baseline; a second consecutive `false` records nothing |
| `B11` | main-view acknowledgement | the unread marker is cleared for every Session the main view retains | `if (this.isMain(id)) this.completionUnread.delete(id)` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:529` | the user opens the finished child Session; the badge disappears | `isMain` reads `retainedBy.mainView` only (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:542`), so merely listing a Session does not acknowledge |
| `B12` | absent status retired | once the catalog is ready, a tracked id no longer present loses its `running` and `completionUnread` facts and drops out of the status map | `if (list.phase === 'ready') {` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:531` | a Session is deleted while the list is settled | warm-up guard: during `phase === 'pending'` the entry survives, so a pre-baseline stop is not lost |
| `B13` | pending interaction precedence | one interaction per Session is published: the highest `precedence`, ties going to the later-registered domain | `if (previous === undefined \|\| precedence >= previous.precedence)` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:495` | two domains both await an approval for the same Session; only the higher-precedence prompt renders | `>=` makes registration order the tiebreaker; the published map holds the exact object, so an equal-precedence replacement re-renders |
| `B14` | duplicate pending key | `publish()` throws and nothing is published | `if (this.values.has(interaction.key)) {` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:130` | a domain re-publishes a replacement request under the same `key` | the message names the key: `Error("ui-session: duplicate pending interaction key '…'")`; a replacement must mint a new `key` (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:42`) |
| `B15` | standard-prop name collision | the contribution fails to load instead of silently overwriting another plugin's member | `if (finalProps.has(propName)) {` | `vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:682` | one plugin contributes `keyedHooks: ['session']` while another contributes `hooks: ['session']` | collision is checked at the **final** prop name, so a `hook`/`keyed hook` `x` collides with a `prop` named `useX` (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:681`); sibling load errors: undeclared member (`:648`), declared member missing from `resolve` (`:663`) |

Excluded, because they select no user-visible outcome: the notification dedupes `if (samePendingInteractions(this.pendingSnapshot, projected)) return`
(`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:503`), `if (sameSessionStatus(this.statusSnapshot, next)) return` (`:560`), and
`if (this.current.value === value) return` (`:472`) — they only suppress a republish of the same snapshot. The publisher disposer's `if (!active) return`
(`:137`) and the `bindings.delete` guard `if (this.bindings.get(owner) === record)` (`:570`) are idempotency/generation guards with no differing
outcome. `if (access === undefined) throw` in `whenAccess` (`:377`) is `/* v8 ignore */`-marked and unreachable while the declared injection holds.
The root `sessionAccess` keyed hook's `action === undefined ? undefined : …` (`:704-706`) guards the framework's optional `member?` parameter
(`vendor/dsh-harness/packages/client/ui-slots/src/renderer.ts:69`); no shipped caller asks a Session access question without an endpoint.

## Selection paths

```mermaid
flowchart TD
  E1(["apply(ctx) installs the adapter<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:695"])
  E2(["ctx.uiSession.bindingSource(reference)<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:353"])
  P1{"if (!this.active) return this.absent<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:354"}
  P2{"if (reference === undefined) return this.absent<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:355"}
  P3{"if (this.sessions.binding(reference.sessionId) !== owner) {<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:357"}
  P4{"if (cached !== undefined) return cached.source<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:454"}
  B03["B03 adapter after plugin teardown"]
  B04["B04 explicit absence"]
  B05["B05 foreign or released reference"]
  B06["B06 one source per binding generation"]
  K1["new per-generation source (no row)"]
  E3(["renderSessionArea(binding, props)<br/>vendor/dsh-harness/packages/client/ui-session/src/client/session-provider.tsx:13"])
  P5{"if (binding.key === undefined) return<br/>vendor/dsh-harness/packages/client/ui-session/src/client/session-provider.tsx:17"}
  B01["B01 Session area without a binding"]
  B02["B02 Session area with a binding"]
  E1 -- "installs 'session'" --> E2
  E2 --> P1
  P1 -- "yes" --> B03
  P1 -- "no" --> P2
  P2 -- "yes" --> B04
  P2 -- "no" --> P3
  P3 -- "yes" --> B05
  P3 -- "no" --> P4
  P4 -- "yes" --> B06
  P4 -- "no" --> K1
  E1 -- "installs area" --> E3
  E3 --> P5
  P5 -- "yes" --> B01
  P5 -- "no" --> B02
```

```mermaid
flowchart TD
  E4(["list / retention change → publishMain()<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:460"])
  P6{"const currentIsMain = currentId !== undefined<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:464"}
  P7{"Object.values(byId).find(candidate => (candidate.retainedBy.mainView ?? 0) > 0)?.id<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:468"}
  B07["B07 current Session stays main"]
  B08["B08 fallback main binding"]
  E5(["status event / catalog baseline → reconcileStatus()<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:518"])
  P8{"if (previous === undefined) this.running.set(id, row.running)<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:525"}
  P9{"else if (previous !== row.running) this.observeRunning(id, row.running)<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:526"}
  P10{"else if ((previous === true || (previous === undefined && beforeBaseline)) && !this.isMain(sessionId))<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:513"}
  B09["B09 catalog baseline adoption"]
  B10["B10 unread completion recorded"]
  K2["running unchanged (no row)"]
  E6(["sessions list change → reconcileStatus()<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:528"])
  P11{"if (this.isMain(id)) this.completionUnread.delete(id)<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:529"}
  P12{"if (list.phase === 'ready') {<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:531"}
  B11["B11 main-view acknowledgement"]
  B12["B12 absent status retired"]
  E7(["publishPendingInteractions()<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:486"])
  P13{"if (previous === undefined || precedence >= previous.precedence)<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:495"}
  B13["B13 pending interaction precedence"]
  K3["lower-precedence value keeps the slot (no row)"]
  E8(["publisher(interaction, delegate)<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:434"])
  P14{"if (this.values.has(interaction.key)) {<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:130"}
  B14["B14 duplicate pending key"]
  E9(["ctx.uiSession.provide(descriptor)<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:386"])
  P15{"if (finalProps.has(propName)) {<br/>vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:682"}
  B15["B15 standard-prop name collision"]
  K4["member contributed (no row)"]
  E4 --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> P7
  P7 -- "found" --> B08
  E5 --> P8
  P8 -- "yes" --> B09
  P8 -- "no" --> P9
  P9 -- "changed" --> P10
  P9 -- "same" --> K2
  P10 -- "yes" --> B10
  E6 --> P11
  P11 -- "yes" --> B11
  P11 -- "no" --> P12
  P12 -- "yes" --> B12
  E7 --> P13
  P13 -- "yes" --> B13
  P13 -- "no" --> K3
  E8 --> P14
  P14 -- "yes" --> B14
  E9 --> P15
  P15 -- "yes" --> B15
  P15 -- "no" --> K4
```

## Invariants and traps

- **A rebuild is all-or-nothing.** `rebuildBindings` materializes every cached binding into `updates` before it
  notifies anything, then publishes (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:437-448`);
  `provide()` pops the descriptor and rethrows when the first rebuild fails
  (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:396-399`), so a failing contribution leaves
  every source unchanged (asserted at `vendor/dsh-harness/packages/client/ui-session/tests/ui-session.client.spec.ts:496`).
  Do not move a notification inside the materialize loop.
- **An ended generation must not clean up its successor.** The release effect removes the cache entry only while
  its own record is still the cached one
  (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:570`), and rewrites the source to the absent
  projection (`:571`); a same-id replacement keeps working
  (`vendor/dsh-harness/packages/client/ui-session/tests/ui-session.client.spec.ts:331`).
- **Source identity is the remount budget.** One observable per binding generation, cached in a
  `WeakMapWithValues` (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:453`); throwing away the
  cache resurrects every `useSyncExternalStore` subscription below the scope, so "simplify" the lookup and the
  Session area remounts on each list change.
- **Publish only when the snapshot actually moved.** `samePendingInteractions` / `sameSessionStatus` compare by
  identity and value before notifying (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:503`,
  `:560`), and the status map is rebuilt fresh and assigned, never mutated in place (`:552-562`) — a subscriber
  holding the previous map must still read the old facts.
- **Pending teardown removes before it awaits.** The domain effect releases its values, splices the domain and
  republishes, and only then awaits the collected delegates
  (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:426-432`); reordering it leaves a prompt on
  screen whose owner is already gone.
- **Precedence is cross-domain and total.** `precedence: (interaction) => number` with larger winning and `>=`
  letting the later registration replace an equal one
  (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:495`) — the promise "larger values win"
  lives in the JSDoc at `:413`; nothing enforces uniqueness of precedence between domains,
  **not enforced**.
- **Completion acknowledgement is main-view retention, not visibility.** `isMain` reads `retainedBy.mainView`
  only (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:542`); a Session rendered in a side
  panel is still "unread" when it stops.
- **`useAccess` has three different answers.** Session scope resolves a real source
  (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:713`), `session-maybe` returns `undefined`
  which callers must treat as not allowed (`:185`), and the root resource question belongs to
  `useRemoteAccess` — do not make one shadow the other (`vendor/dsh-harness/packages/client/ui-session/README.md:27`).
- **`whenAccess` traces the service to the caller's Context.** `ctx.get('remoteAccess')` is used deliberately so
  the caller's fiber owns the guarded effects
  (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:374-378`); switching it to `ctx.remoteAccess`
  keeps the effects alive past plugin unload (asserted at
  `vendor/dsh-harness/packages/client/ui-session/tests/ui-session.client.spec.ts:772`).
- **Store scope is bound at materialization.** `this.ctx.slots.bindStoreScope(value)` runs before the source is
  created (`vendor/dsh-harness/packages/client/ui-session/src/client/index.ts:567`), so session-scope stores key by
  Session id; skipping it leaves a declared session store unresolvable.
- **The Host half is intentionally empty.** `src/index.ts` exports an `apply()` that does nothing
  (`vendor/dsh-harness/packages/client/ui-session/src/index.ts:4`); the package is `platform: 'web'` only
  (`vendor/dsh-harness/packages/client/ui-session/package.json:37`).

## Verify

```
pnpm run test:gui                                        # client suites, includes packages/client/ui-session/tests
pnpm --filter @deepseek-ai/dsh-client-ui-session bundle  # before probing a live dsh web server (serves lib/client.js, not src)
DSH_SNAPSHOT=replay pnpm run test:web                    # when an assembled Session area or unread marker changes
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The scope contract it implements
(`SlotScopeAdapter`, `StandardSourceBinding`, `session-maybe` resolution, keyed-hook binding) is owned by the
sibling package `@deepseek-ai/dsh-client-ui-slots`, and the renderer that calls the adapter by the sibling
`@deepseek-ai/dsh-client-ui-renderer`; each owns its own rows.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-session`
<!-- study:end -->
