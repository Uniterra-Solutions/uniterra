# @deepseek-ai/dsh-subagent-spawn-in-process

<!-- study:begin -->
## Scope

Mounting this plugin adds one named entry to `ctx.subagents`: a provider that runs each delegated task as a brand-new child agent in this same process. A caller gets (a) the registry name the backend is addressable under, `spawn` unless configured otherwise; (b) a declared capability set that makes an explicit `agentPreset`, `agentOptions`, `outputSchema`, and `maxDepth` acceptable on a start request; and (c) a `prepareContinuable` that contributes **no seed**, so the child's session starts empty and the task prompt is its first `user/message`. Everything after acceptance — identity reservation, Agent creation, prompt delivery, result settlement, cold resume, teardown — belongs to the `dsh-subagent` activation manager; this package is the provider role only.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin `apply` | `ctx.plugin(spawnBackend, { providerName })` → `ctx.subagents.registerProvider(...)` | `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:57` |
| `prepareContinuable` | `ctx.subagents.getProvider(name).prepareContinuable(request)`; the manager also calls it on every start | `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:50` |
| capability declaration | `provider.capabilities` / `provider.inheritsParentContext`, read by `startActivation` and by `dsh-tool-subagent` | `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:39` |
| config `providerName` | cordis.yml plugin `config.providerName` | `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:28` |
| module exports | `name` / `inject` / `Config` / `apply`, consumed by the Cordis loader | `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:17` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | plugin inert without the service | `apply` never runs: this plugin registers nothing and emits no `subagent/provider-added`; the name it would have taken stays free for another provider | `export const inject = ['subagents']` | `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:20` | a `cordis.yml` that lists this backend before any plugin provides `subagents` | Cordis holds the fiber until the injected service exists, then runs `apply`; `tools` is deliberately not injected (`vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:18`) so apply timing is unchanged |
| `B02` | registered as `spawn` | `ctx.subagents.getProvider('spawn')` returns this provider; `subagent/provider-added` fires with it | `z.string().default('spawn')` | `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:29` | `{ name: '@deepseek-ai/dsh-subagent-spawn-in-process' }` with no `config` | default; delegation tools address it as `provider: spawn` |
| `B03` | registered under a custom name | provider is reachable only under the configured name; `getProvider('spawn')` is `undefined`, so a tool configured with `provider: spawn` fails `NO_PROVIDER` | `new SpawnInProcessProvider(config.providerName)` | `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:58` | `config: { providerName: worker }` + `dsh-tool-subagent` with `provider: worker` | the rename does not move any consumer's configured default |
| `B04` | duplicate name refused | mount fails with `DUPLICATE_PROVIDER`; the previously registered provider stays in place | `if (this.providers.has(name))` | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:529` | spawn backend and fork backend both mounted at `providerName: spawn` | delegated: the local call site is `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:58`; the check runs inside the registration effect |
| `B05` | explicit `agentPreset` honoured | the child is composed from the named preset, independent of the parent's active revision; `omit` joins the parent instead | `if (request.agentPreset !== undefined && (!provider.capabilities.agentPreset \|\| provider.inheritsParentContext))` | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:581` | `startActivation({ provider: 'spawn', agentPreset: 'reviewer' })` | passes because `agentPreset: true` (`vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:41`) and `inheritsParentContext = false` (`vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:46`); the fork sibling fails this arm. `dsh-tool-subagent` applies the same pair at `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:202` and `vendor/dsh-harness/packages/subagent/tool-subagent/src/preset-selection.ts:53` |
| `B06` | every start-time capability accepted | a start requesting `agentOptions`, `outputSchema`, or `maxDepth` proceeds instead of rejecting `UNSUPPORTED_CAPABILITY` | `if (when && !provider.capabilities[cap])` | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:593` | `{ agentOptions: { model: 'mock' }, outputSchema: {...}, maxDepth: 0 }` all cleared at the gate | all four flags are `true` at `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:39`; the refusal arm is unreachable for this provider |
| `B07` | local continuable child | activation carries a `messageId`; the child is a resumable Agent that accepts `send_message`, and a reserved `childId` is honoured | `if (prepare !== undefined)` | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:280` | `startActivation({ provider: 'spawn', prompt })` → then `sendMessage` to the child after it settles | method presence at `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:50` selects this kind; the same presence makes the reserved-`childId` refusal at `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:269` unreachable |
| `B08` | fresh, unseeded child | child session starts empty: header `isSeeded: false`, its first `user/message` is the task prompt, and no parent-history tokens are re-sent | `create.seed === undefined ? {} : { seed: create.seed }` | `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:860` | parent with five completed turns spawns a child whose log has no parent event | `prepareContinuable()` returns `Promise.resolve({})` at `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:53`; the `isSeeded` flag is computed at `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:392` and written by `vendor/dsh-harness/packages/subagent/subagent/src/child-agent.ts:147`. The fork sibling returns `{ seed }` instead |
| `B09` | structured output captured | `result.structured` holds the child's `STRUCTURED_OUTPUT_TOOL` payload, and that tool is unregistered once the activation settles | `if (inputs.outputSchema !== undefined)` | `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:843` | `outputSchema: { answer: number }` + child calls the capture tool with `{ answer: 42 }` → `result.structured === { answer: 42 }` | reachable only because `outputSchema: true` (`vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:42`); `tools` is not injected here, so the per-run runtime owns the registration |
| `B10` | depth cap enforced | start rejects with `subagent depth 1 exceeds maxDepth 0`; no child is published | `if (maxDepth !== undefined && childDepth > maxDepth)` | `vendor/dsh-harness/packages/subagent/subagent/src/child-agent.ts:54` | parent at depth 0, `maxDepth: 0` | `depthLimit: true` (`vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:43`) is what lets `maxDepth` past `B06`; the cap is absolute, not per-request-relative |
| `B11` | start racing teardown rejected | the pending start rejects `PROVIDER_CHANGED` and creates no child | `if (this.providers.get(provider.name) !== provider)` | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:554` | dispose the backend fiber, then start on the same provider object | the disposer deletes the name at `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:534`; a start that already returned a run is unaffected |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(spawnBackend, { providerName })"])
  P0{"export const inject = ['subagents']<br/>vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:20"}
  P1{"if (this.providers.has(name))<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:529"}
  P2{"z.string().default('spawn')<br/>vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:29"}
  B01["B01 no provider: apply never runs"]
  B04["B04 DUPLICATE_PROVIDER"]
  B02["B02 registered as spawn"]
  B03["B03 registered under the configured name"]
  E1 --> P0
  P0 -- "service present" --> P1
  P0 -- "no subagents service" --> B01
  P1 -- "name taken" --> B04
  P1 -- "name free" --> P2
  P2 -- "omitted" --> B02
  P2 -- "config value" --> B03

  E2(["startActivation({ provider: 'spawn', agentPreset })"])
  P5{"if (request.agentPreset !== undefined && (!provider.capabilities.agentPreset || provider.inheritsParentContext))<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:581"}
  B05["B05 child composed from the named preset"]
  E2 --> P5
  P5 -- "false: capability true and inheritsParentContext = false" --> B05

  E3(["startActivation({ provider: 'spawn', agentOptions / outputSchema / maxDepth })"])
  P6{"if (when && !provider.capabilities[cap])<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:593"}
  B06["B06 start accepted with every requested capability"]
  E3 --> P6
  P6 -- "false: all four declared true" --> B06

  E4(["startActivation({ provider: 'spawn', prompt })"])
  P7{"if (prepare !== undefined)<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:280"}
  B07["B07 local continuable child: messageId + sendMessage"]
  R1["manager.startLocal: local child established<br/>vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:308"]
  E4 --> P7
  P7 -- "yes" --> R1
  P7 -- "yes" --> B07
  P8{"create.seed === undefined ? {} : { seed: create.seed }<br/>vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:860"}
  P9{"if (inputs.outputSchema !== undefined)<br/>vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:843"}
  P10{"if (maxDepth !== undefined && childDepth > maxDepth)<br/>vendor/dsh-harness/packages/subagent/subagent/src/child-agent.ts:54"}
  B08["B08 fresh unseeded child: isSeeded false"]
  B09["B09 result.structured captured"]
  B10["B10 start rejected: subagent depth N exceeds maxDepth M"]
  R1 --> P8
  P8 -- "no seed contributed" --> B08
  R1 --> P9
  P9 -- "outputSchema present" --> B09
  R1 --> P10
  P10 -- "cap exceeded" --> B10

  E5(["dispose the backend fiber"])
  P11{"if (this.providers.get(provider.name) !== provider)<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:554"}
  B11["B11 PROVIDER_CHANGED, no child created"]
  E5 --> P11
  P11 -- "pending start" --> B11
```

## Invariants and traps

- The child never sees parent context, and the declaration that says so is descriptive, not enforced by `startActivation`: `inheritsParentContext` gates only the `agentPreset` arm and the model-facing wording — `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:46`, `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:581`, `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:202`. Dropping the flag does not seed the child; returning a `seed` does.
- `prepareContinuable` is the provider's only participation: it must return detached creation data and must never read the child's Agent, handle, turns, or teardown — `vendor/dsh-harness/packages/subagent/subagent/src/types.ts:359`. This provider ignores its argument and returns `{}` — `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:53`.
- Registration is a Cordis effect: `registerProvider` returns the disposer that deletes the name and emits `subagent/provider-removed` — `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:528`, `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:534`. Disposing the plugin fiber therefore removes the provider while runs already handed to holders keep running — `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/tests/subagent-spawn-in-process.spec.ts:305`.
- The export shape must stay a namespace plugin with no default export: adding a `default` makes the Loader discard `name`/`inject` — `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/tests/subagent-spawn-in-process.spec.ts:360`.
- `inject` omits `tools` on purpose so the per-run structured runtime, not this backend, gates the capture-tool registration; the model-visible tool list and apply timing stay unchanged — `vendor/dsh-harness/packages/subagent/subagent-spawn-in-process/src/index.ts:18`.
- Two in-process backends mounted with their defaults do not collide because the names differ (`spawn` here, `fork` at `vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:35`); mounting either twice at one name fails `DUPLICATE_PROVIDER` — not enforced, the second registration throws rather than replacing.

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/subagent/subagent-spawn-in-process/tests/subagent-spawn-in-process.spec.ts   # keyless provider surface
DEEPSEEK_API_KEY=… pnpm exec vitest run packages/subagent/subagent-spawn-in-process/tests/spawn-in-process.e2e.ts   # key-gated real-stack smoke
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf. `src/` holds only `index.ts`, `locale/` holds translation JSON, and `tests/` owns no entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/subagent/subagent-spawn-in-process`
<!-- study:end -->
