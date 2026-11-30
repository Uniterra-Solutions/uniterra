# @deepseek-ai/dsh-agent-default-model

<!-- study:begin -->
## Scope

This package owns the single process-wide default model selection that Agent-creating entry points read when a Session has not recorded one: `ctx.agentDefaultModel.currentSelection()` returns a detached `{ provider, model, reasoningEffort? }` sampled from live Config references, and `saveSelection(next)` writes a complete raw config for this plugin's own profile row through the `configEditor`, serialized against overlapping callers. It owns no session state and validates no catalog membership — a caller that opens a model request owns availability diagnostics. Its caller is another plugin on the same `Context` (`vendor/dsh-harness/packages/api/session-controller/src/agent.ts:454`), not an HTTP route.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service `agentDefaultModel` (default export `AgentDefaultModelConfig`) | cordis.yml row `- name: '@deepseek-ai/dsh-agent-default-model'` with `config: { provider, model }` | `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:48` (class), `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:97` (default export) |
| `currentSelection()` | `ctx.agentDefaultModel.currentSelection()` | `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:67` |
| `saveSelection(next)` | `await ctx.agentDefaultModel.saveSelection({ provider, model, reasoningEffort? })` | `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:82` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | live read with effort | the returned selection carries `{ provider, model, reasoningEffort }` from the current Config values, not from mount time | `reasoningEffort === undefined` (`no` arm) | `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:71` | `live.update({ provider: 'q', model: 'n', reasoningEffort: 'high' })` → `currentSelection()` equals all three (`vendor/dsh-harness/packages/core/agent-default-model/tests/agent-default-model.spec.ts:12-13`) | cross: the settings/live-config surface owns the reload; `currentSelection()` caches nothing |
| `B02` | live read without effort (default) | the returned object has no `reasoningEffort` key, so a caller spreading it into agent options leaves the route's own effort unset | `reasoningEffort === undefined` (`yes` arm) | `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:71` | mount `{ provider: 'p', model: 'm' }` with no effort → `currentSelection()` returns exactly `{ provider: 'p', model: 'm' }` (`vendor/dsh-harness/packages/core/agent-default-model/tests/agent-default-model.spec.ts:14-15`) | default path of `currentSelection()`; `selection()` re-checks the same predicate at `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:38`, and its `no` arm is shadowed by this one |
| `B03` | rejected at load | the plugin fails schema validation, no `agentDefaultModel` service is registered, and a consumer that injects it does not activate | `z.string().required().volatile()` | `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:52` | composition row `config: { provider: deepseek }` (no `model`) | `model` is required the same way at `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:53`; no runtime check exists in the class |
| `B04` | save no-op: no owning profile entry | `saveSelection()` resolves without writing anything; the next `currentSelection()` still reports the composition values | `entry === undefined` (`yes` arm) | `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:84` | `standalone.plugin(DefaultModel, { provider: 'test', model: 'original' })` then `saveSelection({ provider: 'test', model: 'ignored' })` → `currentSelection().model` is still `original` (`vendor/dsh-harness/packages/core/agent-default-model/tests/agent-default-model.spec.ts:30-32`) | default path of `saveSelection()` outside a profile; `entry` is `ownerContext.fiber.entry` |
| `B05` | save no-op: no config editor | the promise fulfills, nothing is persisted, and the caller cannot distinguish success from the no-op by its result | `editor === undefined` | `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:86` | a host with the plugin but without `config-editor` → `saveSelection({ provider: 'unsaved', model: 'unsaved' })` leaves `{ provider: 'p', model: 'm' }` (`vendor/dsh-harness/packages/core/agent-default-model/tests/agent-default-model.spec.ts:16-17`) | cross: `ctx.get('configEditor')` reads the optional service, not a declared injection |
| `B06` | save without effort erases it | the profile row's config for this entry no longer contains `reasoningEffort`; after the reload the next read omits it | `next.reasoningEffort === undefined` (`yes` arm) | `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:89` | save `{ provider: 'test', model: 'final' }` after a save with effort `high` → `currentSelection()` is `{ provider: 'test', model: 'final' }` (`vendor/dsh-harness/packages/core/agent-default-model/tests/agent-default-model.spec.ts:26-27`) | cross: `config-editor` deletes a `config` key equal to the inherited base (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:119`) |
| `B07` | save with effort | the profile row's config carries the effort string and later reads return it with the branded id | `next.reasoningEffort === undefined` (`no` arm) | `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:89` | `saveSelection({ provider: 'test', model: 'next', reasoningEffort: ReasoningEffortId('high') })` → read gives `reasoningEffort: 'high'` (`vendor/dsh-harness/packages/core/agent-default-model/tests/agent-default-model.spec.ts:24-25`) | `String(next.reasoningEffort)` at `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:89` is the brand removal |
| `B08` | overlapping saves serialize | a second `saveSelection` does not start its profile write until the first has settled; write order equals call order | `this.saves.then(() => editor.edit(entry, () => config))` | `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:91` | two calls issued back-to-back, first editor write blocks → `calls` is `['rejected']` before release and `['rejected', 'saved']` after (`vendor/dsh-harness/packages/core/agent-default-model/tests/agent-default-model.spec.ts:63,67`) | `saves` starts resolved at `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:49` |
| `B09` | failed save rejects its caller only | the caller awaiting the failed save gets the editor's error; the queued later save still runs and lands | `saved.catch(() => {})` | `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:92` | editor throws `read-only document` on the first write → the first promise rejects, the second fulfills, final read is `{ provider: 'test', model: 'final' }` (`vendor/dsh-harness/packages/core/agent-default-model/tests/agent-default-model.spec.ts:53,65-68`) | the rejection is delivered by `await saved` at `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:93`; `config-editor`'s own rejects (stale entry, home-patch override) surface the same way |
| `B10` | settings form suppressed | no auto-generated settings page appears for this plugin row; editing is owned by the model picker | `ownerContext.inject(['settings'], (child) => { child.effect(() => child.settings.configure({ auto: false }, ownerContext.fiber)) })` | `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:60` | a host that mounts both `settings` and this plugin → the entry is absent from generated settings pages while its reading is unaffected | cross: the flag is read as `autoGenerate` at `vendor/dsh-harness/packages/settings/settings/src/index.ts:312`; without a `settings` service the injection never fires and nothing changes |
| `B11` | selection snapshotted at call time | values passed to a save are fixed when the call is made, so mutating the argument afterwards cannot change what is written | `const config = {` (values copied at `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:87-90`) | `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:87` | `lastSelection.model = 'mutated'` after issuing the save → the persisted and read selection is still `final` (`vendor/dsh-harness/packages/core/agent-default-model/tests/agent-default-model.spec.ts:61-68`) | not a predicate: the branch is "argument mutated after the call"; guarded by `currentSelection()` returning a fresh object each call |

Excluded decision sites: `this.saves = ...` ordering versus `await saved` at `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:92-93` — chain bookkeeping only, covered by `B08`/`B09`; the `selection()` spread at `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:38` — unreachable `no` arm, since `currentSelection()` already removed the field before calling it (recorded on `B02`); `ownerContext.inject`'s disposer return at `vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:60` — lifecycle, not an outcome; the `catch` inside the config-editor write path is that package's row.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.agentDefaultModel.currentSelection()"])
  E2(["ctx.agentDefaultModel.saveSelection(next)"])
  E3(["cordis.yml mounts the plugin with config"])
  P1{"reasoningEffort === undefined<br/>vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:71"}
  P2{"entry === undefined<br/>vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:84"}
  P3{"editor === undefined<br/>vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:86"}
  P4{"next.reasoningEffort === undefined<br/>vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:89"}
  P5{"provider: z.string().required().volatile()<br/>vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:52"}
  P6{"ownerContext.inject(&#91;'settings'&#93;, (child) =&gt; &#123; child.effect(() =&gt; child.settings.configure(&#123; auto: false &#125;, ownerContext.fiber)) &#125;)<br/>vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:60"}
  P7{"this.saves.then(() =&gt; editor.edit(entry, () =&gt; config))<br/>vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:91"}
  P8{"saved.catch(() =&gt; {})<br/>vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:92"}
  B01["B01 live read with effort"]
  B02["B02 live read without effort (default)"]
  B03["B03 rejected at load"]
  B04["B04 save no-op: no owning entry"]
  B05["B05 save no-op: no config editor"]
  B06["B06 save without effort erases it"]
  B07["B07 save with effort"]
  B08["B08 overlapping saves serialize"]
  B09["B09 failed save rejects its caller only"]
  B10["B10 settings form suppressed"]
  B11["B11 selection snapshotted at call time"]
  OK(["write lands, promise fulfills"])
  E1 --> P1
  P1 -- "no: effort configured" --> B01
  P1 -- "yes: effort omitted" --> B02
  E2 --> P2
  P2 -- "yes" --> B04
  P2 -- "no" --> P3
  P3 -- "yes" --> B05
  P3 -- "no" --> P4
  P4 -- "yes: field omitted from the raw config" --> B06
  P4 -- "no: String(effort) written" --> B07
  B06 -- "queued write" --> P7
  B07 -- "queued write" --> P7
  P7 -- "behind earlier saves" --> B08
  B08 -- "captured config" --> B11
  B11 -- "one edit() call" --> P8
  P8 -- "rejects: surfaced to this caller" --> B09
  P8 -- "fulfills" --> OK
  E3 --> P5
  P5 -- "yes: provider and model resolve" --> P6
  P5 -- "no: ValidationError at activation" --> B03
  P6 -- "settings service present" --> B10
  P6 -- "absent" --> OK
```

## Invariants and traps

- `currentSelection()` re-reads the live Config references on every call and returns a fresh object (`vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:68-72`); an entry point that samples it once pins the old route, which is why the session controller exposes it as getters (`vendor/dsh-harness/packages/api/session-controller/src/agent.ts:454`).
- `saveSelection()` writes a *complete* raw config — `provider`, `model` and optionally `reasoningEffort` — so a caller that knows only part of the selection wipes the rest of the profile row (`vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:87-90`). Nothing in the signature requires a complete `ModelSelection` beyond the type.
- The `saves` chain is replaced with its swallowed copy *before* the original is awaited (`vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:92-93`); assigning `saved` directly would poison every later save with the first rejection.
- `config` is built before the queue is joined, so the persisted values are those at call time, not at write time (`vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:87`).
- Omitting `reasoningEffort` is the only way to inherit the provider default; the read path and the write path each re-encode that by constructing a new object rather than setting the field to `undefined` (`vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:38`, `:71`, `:89`).
- The constructor's settings hook fires only when a `settings` service is injected, and it must be registered through `child.effect` to be disposed with this fiber (`vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:60`); a direct `configure` call would leak the `auto: false` presentation.
- `saveSelection()` cannot distinguish "no editor" from "wrote it" (`vendor/dsh-harness/packages/core/agent-default-model/src/index.ts:84-86`) — a deployment without a profile editor silently keeps its composition entry, which is documented rather than enforced (`vendor/dsh-harness/packages/core/agent-default-model/README.md:57`).

## Verify

Run from `vendor/dsh-harness`:

```
pnpm exec vitest run packages/core/agent-default-model/tests/agent-default-model.spec.ts
pnpm run typecheck
```

The spec is the only suite in the package; it mounts the service through `configurationFixture` and `liveConfig` from `packages/settings/settings/tests/`, so a break in the settings or config-editor fixtures shows up here.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` (`src/` contains only `index.ts`.)

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/core/agent-default-model`
<!-- study:end -->
