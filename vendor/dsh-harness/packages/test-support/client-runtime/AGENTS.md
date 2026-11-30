# @deepseek-ai/dsh-client-test-runtime

<!-- study:begin -->
## Scope

Test doubles and carriers that let a client feature spec run against production client machinery instead of a hand-built fake. Two tiers ship from this directory: the **slot tier** (`vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts`, the package root export) assembles a real Cordis `Context`, the renderer's `SlotRegistry`, the `ui-session` adapter and the production slot renderer around test-owned Session/Workspace doubles, so a plugin's `apply`, its slot declarations, its store, its scope providers and its disposal can be exercised and DOM-snapshotted; and the **whole-client tier** (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/`, deep import only via the `./src/*` export at `vendor/dsh-harness/packages/test-support/client-runtime/package.json:21`) boots the real web roster through the production `bootClient` over an in-process module table with a `RemoteMock`. Its contract with the caller is fail-loud: every behavior is either supplied by the test or throws a message naming the missing stub, never a silent half-answer. Excluded because no caller-visible decision rides on them: `fixtures.ts` builders (pure default snapshots), `config-form.ts`/`translate.ts`/`locale-env.ts`/`context-menu.ts` (single documented default answer per call), `access.ts` (`allows(action)` is the caller's own predicate, forwarded verbatim). `TestSessions.search` answers an empty page unless `stubSearch` is installed — same supplied-or-empty default as `create`, so it shares `B10`'s shape rather than earning a row.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `SlotTestRuntime.create()` | `await SlotTestRuntime.create()` under jsdom | `vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:288` |
| `SlotTestRuntime.mount(plugin)` | `await runtime.mount(plugin)` | `vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:306` |
| `SlotTestRuntime.declare(children)` / `renderSlot(key, owner, opts?)` | `await runtime.declare({ chat: spec }); runtime.renderSlot('chat', {})` | `vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:360`, `vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:397` |
| `SlotTestRuntime.storeOf(key, session?)` | `runtime.storeOf('chat')` | `vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:431` |
| `TestSessions.add(fixture)` / `FixtureSession` verbs | `await runtime.sessions.add({ id: 's1', session: { prompt } })` | `vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:359` |
| `TestSessions.retain(target, options)` / `using` | `runtime.sessions.retain('s1', { source: 'testView' })` | `vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:527` |
| `TestSessions.create(opts)` | `await runtime.sessions.create()` | `vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:626` |
| `TestRemote.provideNamespaces` / `$on` / `emit` | `runtime.remote.emit('session/updated', [payload])` | `vendor/dsh-harness/packages/test-support/client-runtime/src/remote.ts:51`, `vendor/dsh-harness/packages/test-support/client-runtime/src/remote.ts:77` |
| `TestWorkspaces` action face | `await runtime.workspaces.create({ path: '/tmp/x' })` | `vendor/dsh-harness/packages/test-support/client-runtime/src/workspaces.ts:71` |
| `domSnapshotSerializer` (registered by `create()`) | `expect(container).toMatchSnapshot()` | `vendor/dsh-harness/packages/test-support/client-runtime/src/snapshot.ts:59` |
| `TestClient.start(plan, mock, options)` | `await TestClient.start(plan, mock, { mount: true })` | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:221` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | mount precheck | `mount()` rejects with `mount would suspend: missing service(s) …` before any fiber exists; the plugin never applies | `missing.length > 0` | `vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:309` | `runtime.mount({ inject: ['remote'], apply() {} })` with no `remote` service provided | required names come from `Inject.resolve((plugin as { inject?: Inject }).inject)` (`vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:307`); `ctx.plugin` directly is the deliberate-suspension path |
| `B02` | renderSlot before declare | `renderSlot(key)` throws `renderSlot('<key>') without declare()`; nothing mounts | `!this.autoDeclared.has(key)` | `vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:402` | `runtime.renderSlot('chat', {})` called before `runtime.declare({ chat: … })` | custom-frame suites use `root.declare` (`vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:199`) instead; `'root'` is a single slot so the two are mutually exclusive |
| `B03` | root-scope slot | body renders as a keyed Fragment with **no** `SessionProvider`, so the component sees no session context | `spec.scope === 'root'` | `vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:374` | `declare({ catalog: { scope: 'root', entries } })` then `renderSlot('catalog', {})` | the frame adds no wrapper of its own — the renderer's `[data-slot]` anchor is the only element |
| `B04` | session-maybe slot | body is also installed as the provider's `empty` renderer, so an absent session shows the body instead of an empty placeholder | `spec.scope === 'session-maybe'` | `vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:379` | `renderSlot('composer', {}, {})` on a `session-maybe` key with no `session` option | the `empty` prop is spread only on this arm |
| `B05` | session-scope slot (default) | body is wrapped in `SessionProvider` with `session: opts?.session`; an omitted option yields an empty session state, not an error | no scope arm matches — `return createElement(props.SessionProvider, {` (`vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:375`) | `vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:375` | `declare({ composer: { scope: 'session', entries } }); renderSlot('composer', {})` | default of the scope switch; the test owns the reference passed in `opts.session` (`vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:87`) |
| `B06` | storeOf before render | throws `storeOf before renderRoot()`; the host face exists only inside the installed renderer | `this.host === undefined` | `vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:432` | `runtime.storeOf('chat')` as the first call after `create()` | also throws for an unregistered key (`vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:436`), a session-scope key with no live binding (`vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:442`), and an entry declaring no store (`vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:446`) |
| `B07` | fixture verb graft | a verb supplied on `fixture.session` replaces that session's stub; every unsupplied verb throws `"<id>": <verb> is not stubbed` naming itself | `Object.assign(this, overrides)` | `vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:83` | `add({ id: 's1', session: { prompt: async () => {} } })` — `prompt()` works, `cancel()` throws (`vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:145`) | default is fail-loud (`vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:105`); the override table is open, so a misnamed extra grafts as dead weight |
| `B08` | retain reuses the live generation | the second retain of an id returns a reference onto the **same** binding, session face and scoped ctx, and only increments retention | `this.generations.get(id) ?? this.materialize(id, this.require(id))` | `vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:535` | two plugins in one spec both retaining fixture `s1`: `sessions.scope('s1')` is one context | the first retain mints the scope fiber; `retainedBy` is published per source (`vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:719`) — cross: `createScope`/`scopeOf` are `@deepseek-ai/dsh-api-session-controller` (`vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:4`) |
| `B09` | last reference released | retention publishes `{ referenceCount: 0, retainedBy: {} }`, the generation goes dark and its scope fiber is disposed; a held reference's `binding` getter then throws `is released` | `count === 0` | `vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:742` | `retain('s1')` then `reference.release()` — `runtime.sessions.scope('s1')` is `undefined` | the drop disposes asynchronously (`vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:823`) and `dispose()` drains it (`vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:704`) |
| `B10` | create without a stub | rejects `test sessions: create is not stubbed — call stubCreate() first`; the call is still appended to `.calls` | `this.createStub === undefined` | `vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:628` | `runtime.sessions.create()` with no prior `stubCreate()` | a stub returning an id outside the catalog throws from `require` after the call (`vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:632`) |
| `B11` | namespace shadows the double | `TypeError: scripted namespace "<name>" would shadow the double's own member`; nothing is provided | `name in this` | `vendor/dsh-harness/packages/test-support/client-runtime/src/remote.ts:60` | `new TestRemote(ctx, { emit: {} })` — a spec cannot script over `$mount`/`$on`/`emit` | `$mount()` is the one member a spec might want to replace, and it always rejects (`vendor/dsh-harness/packages/test-support/client-runtime/src/remote.ts:101`): generated-contribution suites need the real Client Remote service |
| `B12` | DOM snapshot normalization | the serialized clone folds `_[local]_[hash]` classes to `local` and replaces svg children with `data-content="<fnv1a32>"`; an element with neither prints through the built-in serializer unchanged | `typeof Element !== 'undefined' && value instanceof Element && needsNormalization(value)` | `vendor/dsh-harness/packages/test-support/client-runtime/src/snapshot.ts:61` | `expect(view.container).toMatchSnapshot()` on a slot whose CSS module class is `_frame_334d2d` | registration is idempotent (`vendor/dsh-harness/packages/test-support/client-runtime/src/snapshot.ts:86`) and `create()` calls it (`vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:289`); specs snapshotting outside the runtime call it themselves |
| `B13` | workspaces action default | without a stub, `create`/`rename`/`insertSessionBefore` echo a view derived from the input, while `archiveSession`/`pinSession` mutate the `list` snapshot so `useWorkspaces` subscribers re-render | `stub !== undefined` | `vendor/dsh-harness/packages/test-support/client-runtime/src/workspaces.ts:74` | `workspaces.create({ path: '/tmp/x' })` resolves `{ workspaceId: 'ws-/tmp/x', title: '/tmp/x' }` | the call is recorded into `.calls` before the stub check (`vendor/dsh-harness/packages/test-support/client-runtime/src/workspaces.ts:72`); `delete`/`insertBefore` default to no-ops (`vendor/dsh-harness/packages/test-support/client-runtime/src/workspaces.ts:113`) |
| `B14` | strict entry activation | `start()` rejects with the audit report when any roster entry fails to activate; an import failure never reaches the audit, because `loadPluginModules` throws `client-test-runtime: cannot import <name>/client: <cause>` (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:245`) before `bootClient` runs; with the flag set it boots as the product boot does | `options.allowInactiveEntries !== true` | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:268` | `TestClient.start(plan, mock)` where one row's plugin waits on a service nobody provides | default is strict (option undefined); on rejection the context is disposed and the owned mount removed (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:282`); verified by round 2: `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/AGENTS.md` |
| `B15` | generated-Remote row refused | `start()` throws `… cannot be provided; the tier replaces its generated Remote mount`; otherwise both generated rows are dropped from the roster and `remote.<ns>` proxies plus allow-all access stand in | `plan.provide?.[name] !== undefined` | `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:228` | `start({ roster: webApp, provide: { '@deepseek-ai/dsh-api-remotes': fake } })` | the drop is the default for the web roster (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:233`); proxies are `<ns>/<method>` over the roster's own Connection (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/remote-proxies.ts:82`) |

## Selection paths

```mermaid
flowchart TD
  E1(["import @deepseek-ai/dsh-client-test-runtime"])
  M1{"missing.length > 0<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:309"}
  R1{"!this.autoDeclared.has(key)<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:402"}
  S1{"spec.scope === 'root'<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:374"}
  S2{"spec.scope === 'session-maybe'<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:379"}
  S3["otherwise: SessionProvider wrap<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:375"]
  H1{"this.host === undefined<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:432"}
  F1{"Object.assign(this, overrides)<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:83"}
  G1{"this.generations.get(id) ?? ...<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:535"}
  C1{"count === 0<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:742"}
  N1{"name in this<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/remote.ts:60"}
  Z1{"typeof Element !== 'undefined' && ... needsNormalization(value)<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/snapshot.ts:61"}
  W1{"stub !== undefined<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/workspaces.ts:74"}
  B01["B01 mount precheck"]
  B02["B02 renderSlot before declare"]
  B03["B03 root-scope slot"]
  B04["B04 session-maybe slot"]
  B05["B05 session-scope slot (default)"]
  B06["B06 storeOf before render"]
  B07["B07 fixture verb graft"]
  B08["B08 retain reuses generation"]
  B09["B09 last reference released"]
  B10["B10 create without a stub"]
  B11["B11 namespace shadows the double"]
  B12["B12 DOM snapshot normalization"]
  B13["B13 workspaces action default"]
  E1 -- "runtime.mount(plugin)" --> M1
  M1 -- "yes" --> B01
  M1 -- "no" --> E1
  E1 -- "runtime.renderSlot(key, owner)" --> R1
  R1 -- "yes" --> B02
  R1 -- "no" --> S1
  S1 -- "yes" --> B03
  S1 -- "no" --> S2
  S2 -- "yes" --> B04
  S2 -- "no" --> S3
  S3 --> B05
  E1 -- "runtime.storeOf(key)" --> H1
  H1 -- "yes" --> B06
  H1 -- "no" --> E1
  E1 -- "sessions.add(fixture)" --> F1
  F1 -- "verb supplied" --> B07
  F1 -- "verb absent" --> B07
  E1 -- "sessions.retain(target)" --> G1
  G1 -- "generation live" --> B08
  G1 -- "first retain" --> B08
  E1 -- "reference.release()" --> C1
  C1 -- "yes" --> B09
  C1 -- "no" --> RETAINED["retention drops, generation stays live"]
  E1 -- "sessions.create()" --> B10
  E1 -- "new TestRemote(ctx, namespaces)" --> N1
  N1 -- "yes" --> B11
  N1 -- "no" --> E1
  E1 -- "expect(el).toMatchSnapshot()" --> Z1
  Z1 -- "yes" --> B12
  Z1 -- "no" --> E1
  E1 -- "workspaces.create(...)" --> W1
  W1 -- "yes" --> B13
  W1 -- "no" --> B13
```

```mermaid
flowchart TD
  E2(["TestClient.start(plan, mock, options)"])
  A1{"plan.provide?.[name] !== undefined<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:228"}
  A2{"options.allowInactiveEntries !== true<br/>vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/test-client.ts:268"}
  B15["B15 generated-Remote row refused"]
  B14["B14 strict entry activation"]
  OK["booted: roster composed, proxies and access stand in"]
  E2 --> A1
  A1 -- "yes" --> B15
  A1 -- "no" --> A2
  A2 -- "yes" --> B14
  A2 -- "no" --> OK
```

## Invariants and traps

- `renderSlot` mounts a **single** root tree per runtime (`this.autoRootView ??= this.renderRoot()`, `vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:414`): a second key returns a view into the same mounted tree, so two `renderSlot` calls are not independent mounts and unmount together at `dispose()`.
- `dispose()` order is load-bearing: React views unmount first, then feature fibers, then the root registration and standard sources, then minted scopes, then `ctx.fiber.dispose()` (`vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:477`–`488`) — reversing it re-renders a disposed tree.
- `mount()` resolves required services up front precisely because a suspended fiber never settles (`vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:307`); a plugin that legitimately waits for a later service must be mounted with `ctx.plugin`, not `mount`.
- The auto frame must emit exactly one `[data-slot]` anchor per key: it uses keyed Fragments only (`vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:371`), because the frame adding its own wrapper would nest duplicate anchors under the same key.
- A throwing `TestRemote` listener propagates out of `emit` instead of being contained and logged — a deliberate asymmetry with production, documented at `vendor/dsh-harness/packages/test-support/client-runtime/src/remote.ts:21` and **not enforced** anywhere; containment must be asserted against the real service.
- The fixture face is fail-loud by design: an unstubbed verb throws naming itself (`vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:105`), so a passing spec proves it called only what it declared.
- Releasing the last retained reference drops the generation and disposes its scope fiber (`vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:742`), so a spec that releases and then reads `behavior(id)` falls back to the catalog record (`vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:700`) while `scope(id)` returns `undefined` (`vendor/dsh-harness/packages/test-support/client-runtime/src/sessions.ts:513`).
- `dispose()` clears `localStorage` (`vendor/dsh-harness/packages/test-support/client-runtime/src/index.ts:488`) — the jsdom worker is shared across specs, so a suite that persists its own keys past teardown loses them.
- The whole-client tier is only reachable through the `./src/*` deep export (`vendor/dsh-harness/packages/test-support/client-runtime/package.json:21`); importing it from the package root would load the assembly machinery into every slot-tier spec (`vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/index.ts:2`).

## Verify

```
pnpm exec vitest run packages/test-support/client-runtime/tests/runtime.client.spec.tsx
pnpm exec vitest run packages/test-support/client-runtime/tests
```

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/test-support/client-runtime/src/assembly/` | own tier and own deep-import entry point (`TestClient.start`, `ClientRoster`, `bundleRoster`, `createClientTest`); boots the production client instead of a slot bench | 2 |

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/test-support/client-runtime`
<!-- study:end -->
