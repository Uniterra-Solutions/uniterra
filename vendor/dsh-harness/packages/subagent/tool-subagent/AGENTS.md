# tool-subagent

<!-- study:begin -->
## Scope

One model-facing delegation tool per configured `ctx.subagents` provider, plus the durable Session authorization that decides which child LLM routes a model may name. A consuming composition names a provider and a tool name; the plugin registers exactly one tool that starts a managed activation, returns only the child's name (result delivery belongs to the subagent runtime), and disappears with its provider. The same package also owns the Host `subagentModelSelection` setting that records a route allowlist into fresh top-level Sessions and the `list_subagent_models` discovery tool that reads that allowlist back.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin `apply` (Loader mount) | `@deepseek-ai/dsh-tool-subagent` in `cordis.yml` with `provider` and optional `toolName` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:149` |
| model-facing tool `subagent` (`toolName` configurable) | `subagent {description, prompt, cwd?, name?, agent_preset?, provider?, model?, reasoning_effort?}` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:274` |
| model-facing tool `list_subagent_models` | `list_subagent_models {}`, `{provider}`, `{provider, model}` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/list-models.ts:132` |
| Host settings service `subagentModelSelection` | `agent/created` listener samples `enabled` / `allowedModels` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/model-selection-settings.ts:57` |
| system-prompt tools section `tool:{toolName}` | rendered into every model request of a scoped agent | `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:365` |
| system-prompt runtime context `tool:{toolName}:depth` | rendered into every model request of a scoped agent | `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:379` |
| session projection `subagentModelSelectionPolicy` | `stateOf(session)` by this package and by `list_subagent_models` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/model-selection-state.ts:55` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | retired `persona` / `toolFilter` config keys | plugin load throws `tool-subagent: persona is no longer supported; …`; no tool and no prompt section appear | `if (Object.hasOwn(config, field)) {` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:151` | `{"provider":"spawn","persona":"reviewer"}` | the loop runs over `['persona', 'toolFilter']` (`:150`); the message redirects to Agent Presets (`:152`) |
| `B02` | provider not registered yet — deferred mount (default) | no `subagent` tool and no prompt text yet; one info log; the tool registers when `subagent/provider-added` names the provider | `if (present !== undefined) {` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:359` | `provider: "spawn"` mounted before the spawn backend fiber activates | default; the else branch logs instead of failing (`:361-364`), the add listener mounts (`:350-351`), the remove listener disposes (`:353-357`) |
| `B03` | numeric `maxDepth` on a provider without `depthLimit` | mount and load throw `cannot enforce maxDepth (no depthLimit capability)` | `if (ctx.subagents.resolveMaxDepth(config.maxDepth) !== undefined && !subagentProvider.capabilities.depthLimit) {` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:169` | `maxDepth: 2` with an ACP provider | cross: `resolveMaxDepth` and the capability are owned by `@deepseek-ai/dsh-subagent`; `maxDepth: 'provider-managed'` resolves `undefined` and skips the gate |
| `B04` | provider without child `agentOptions` | mount and load throw `does not support child agentOptions` | `if (config.agentOptions !== undefined && !subagentProvider.capabilities.agentOptions) {` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:175` | `agentOptions: {model: "…-reasoner"}` on an ACP backend | `modelSelection: true` tests the same capability at `:180` with its own message; both are re-checked inside `mount` (`:201`) |
| `B05` | preset selection on an inheriting or incapable provider | mount and load throw `does not support independent agent preset selection` | `if (this.configured && (!provider.capabilities.agentPreset \|\| provider.inheritsParentContext)) {` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/preset-selection.ts:53` | `agentPreset: "reviewer"` with the fork provider | cross: `capabilities.agentPreset` and `inheritsParentContext` are owned by `@deepseek-ai/dsh-subagent` |
| `B06` | shared delegation guidance emitted once per scope | only one section renders the guidance block, and it names every visible delegation tool; sibling delegation tools contribute an empty string | `if (visible[0] !== toolName) return ''` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:374` | two instances, `toolName: "subagent"` and `"review"`, both visible in one scope | `visible` keeps only definitions the scope actually resolves to (`ctx.tools.get(tool.name, context.scope) === tool`, `:371`); the emitter is the alphabetically first name; `if (mounted === undefined) return ''` (`:369`) |
| `B07` | depth-cap notice suppressed below the cap (default) | the system context carries no depth line while `depth < maxDepth`; at or above the cap the same listener returns `Delegation depth for \`subagent\`: current N, maximum M, remaining levels 0. …` (`:389-390`) | `if (depth < maxDepth) return ''` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:388` | parent at depth 0 with cap 1 → no line; child at 1 with cap 1 → the line | default; `'provider-managed'` returns earlier through `if (maxDepth === undefined) return ''` (`:386`); the cap is re-resolved per request (`:385`) |
| `B08` | invocation without a calling agent | errored tool result `subagent tool requires a calling agent (exec.agent was undefined)` | `if (!parent) {` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:276` | a non-agent caller (SDK/API) dispatching the tool with no `exec.agent` | the delegate is `exec.agent`; nothing is started, no activation is recorded |
| `B09` | no route fields → configured defaults (default) | delegation starts with `config.agentOptions` (or provider route defaults) and the child inherits the parent's compatible values; the result is `{kind:"activation", name}` | `if (!hasDelegationModelRequest(request)) return configured` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/model-selection.ts:107` | `subagent(description, prompt)` with no `provider`, `model`, `reasoning_effort` | default; predicate helper at `:76`; provider route defaults are merged first when configured selection exists (`index.ts:288-290`) |
| `B10` | route fields on an instance with `modelSelection: false` | errored result `child model selection is disabled for this tool instance`; no child starts | `if (!enabled) {` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/model-selection.ts:108` | `subagent(..., model: "…-reasoner")` on a fork instance | the schema omits the fields too (`index.ts:246-259`), but this line is the enforcement for direct callers |
| `B11` | no recorded Session policy → parent route only (default) | a route equal to the parent's own provider/model is accepted; any other route is rejected with `child LLM route … is not allowed for this Session; without a recorded model-selection policy, explicit selection is limited to the parent route` (`:146-149`) | `const allowed = policy === undefined` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/model-selection.ts:142` | fresh session, request route identical to the parent's route | default: the projection initializes to `null` (`model-selection-state.ts:37`), so no policy exists until an event is recorded |
| `B12` | recorded allowlist authorizes the route | a listed provider/model pair is accepted; an unlisted pair is rejected with `child LLM route "…/…" is not allowed for this Session` (`:146`) | `: policy.routes.some(route => route.provider === provider && route.model === model)` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/model-selection.ts:144` | policy `[{provider:"deepseek", model:"…-reasoner"}]` and a matching request | the list is the Session's `subagent/model-selection-policy` event (`model-selection-settings.ts:73`) |
| `B13` | child Session inherits the parent's policy | the child gets its own `subagent/model-selection-policy` event carrying the parent's routes, so the child can delegate with the same explicit routes | `const parentId = target.header.origin === 'subagent' ? target.header.parentSession : undefined` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/model-selection-settings.ts:63` | spawning a child from a Session whose parent recorded a policy | `:61` returns before this when the target already has a policy, so the event is appended once; the parent read is `ctx.sessions.get(parentId)` (`:65-66`) |
| `B14` | fresh top-level Session records the setting | one `subagent/model-selection-policy` event with `current().allowedModels` is appended, which is what later permits B12 instead of B11 | `} else if (target.firstLiveSeq === 0` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/model-selection-settings.ts:67` | the first Agent of a new Web Session with the setting enabled | the continuation `&& target.eventAt(SessionSeq(0))?.type !== 'session/end-seed'` (`:69`) excludes a re-seeded empty Session; `current.enabled ? current.allowedModels : undefined` (`:71`) means a disabled setting appends nothing (`:73`) |
| `B15` | `list_subagent_models` with no arguments (default) | newline-separated `provider — name` lines for providers that own an authorized route, or the literal `(no LLM providers)` | `if (request.provider === undefined) {` | `vendor/dsh-harness/packages/subagent/tool-subagent/src/list-models.ts:65` | `list_subagent_models {}` | default; with `provider` the same call returns `provider/model — name` lines (`:79-86`, filtered by the allowlist at `:80-82`), and with `provider` + `model` the model line plus `Reasoning efforts:` (`:92-97`); without a recorded policy the route set is the parent's own (`:50-56`) |

Excluded, because the caller cannot tell the two sides apart, or the branch is delegated: request field omissions that only shrink the start request (`cwd`, `name`, `agentPreset`,
`vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:318`, `:321`, `:329`) — the subagent runtime defaults them to "inherit `cwd`" / `agent-1…`; empty-string and
pairing validation on route fields (`model-selection.ts:83-87`, `:114-118`) — a malformed tool call, described by B10/B11 rather than by its own arm; the provider-identity re-check
after route preflight (`index.ts:311`) — a retryable HMR race, unreachable without a concurrent provider swap; the preflight-required arm (`index.ts:298`) and its missing-`llm` throw
(`index.ts:300`) — route resolution detail behind B09/B10/B11; duplicate/empty preset-id config validation (`preset-selection.ts:22`, `:25`) — load-time rejection of the same
`allowedAgentPresets` that B05 governs; `assertAllowedModelRoutes` duplicate detection (`model-selection.ts:42-62`) — a durable-input guard on the B12 source; system-prompt
`order` lookups (`index.ts:367`, `:381`) — display ordering only.

## Selection paths

```mermaid
flowchart TD
  E1(["apply(ctx, config)<br/>vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:149"])
  P1{"if (Object.hasOwn(config, field)) {<br/>src/index.ts:151"}
  P2{"if (present !== undefined) {<br/>src/index.ts:359"}
  P3{"if (ctx.subagents.resolveMaxDepth(config.maxDepth) !== undefined && !subagentProvider.capabilities.depthLimit) {<br/>src/index.ts:169"}
  P4{"if (config.agentOptions !== undefined && !subagentProvider.capabilities.agentOptions) {<br/>src/index.ts:175"}
  P5{"if (this.configured && (!provider.capabilities.agentPreset || provider.inheritsParentContext)) {<br/>src/preset-selection.ts:53"}
  M["tool registered<br/>src/index.ts:337"]
  B01["B01 persona/toolFilter rejected"]
  B02["B02 provider absent: deferred mount"]
  B03["B03 maxDepth without depthLimit"]
  B04["B04 agentOptions unsupported"]
  B05["B05 preset on inheriting provider"]
  E2(["subagent.execute(args, exec)<br/>src/index.ts:274"])
  P6{"if (!parent) {<br/>src/index.ts:276"}
  P7{"if (!hasDelegationModelRequest(request)) return configured<br/>src/model-selection.ts:107"}
  P8{"if (!enabled) {<br/>src/model-selection.ts:108"}
  P9{"const allowed = policy === undefined<br/>src/model-selection.ts:142"}
  P10{": policy.routes.some(route => route.provider === provider && route.model === model)<br/>src/model-selection.ts:144"}
  B08["B08 no calling agent"]
  B09["B09 configured defaults"]
  B10["B10 selection disabled"]
  B11["B11 parent route only"]
  B12["B12 allowlisted route"]
  R1["rejected: route not allowed for this Session<br/>src/model-selection.ts:146"]
  E3(["list_subagent_models.execute(args)<br/>src/list-models.ts:132"])
  P11{"if (request.provider === undefined) {<br/>src/list-models.ts:65"}
  B15["B15 authorized provider list"]
  R2["models for the requested provider<br/>src/list-models.ts:79"]
  E4(["agent/created listener<br/>src/model-selection-settings.ts:57"])
  P12{"const parentId = target.header.origin === 'subagent' ? target.header.parentSession : undefined<br/>src/model-selection-settings.ts:63"}
  P13{"} else if (target.firstLiveSeq === 0<br/>src/model-selection-settings.ts:67"}
  B13["B13 child inherits parent policy"]
  B14["B14 fresh top-level records setting"]
  R3["no policy event appended<br/>src/model-selection-settings.ts:73"]
  E5(["systemPrompt.section text(context)<br/>src/index.ts:365"])
  P14{"if (visible[0] !== toolName) return ''<br/>src/index.ts:374"}
  B06["B06 single guidance emitter"]
  R4["empty guidance contribution<br/>src/index.ts:374"]
  E6(["systemPrompt.context text(context)<br/>src/index.ts:379"])
  P15{"if (depth < maxDepth) return ''<br/>src/index.ts:388"}
  B07["B07 depth line only at the cap"]
  R5["empty depth contribution<br/>src/index.ts:388"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> P3
  P2 -- "no" --> B02
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> M
  M --> E2
  E2 --> P6
  P6 -- "yes" --> B08
  P6 -- "no" --> P7
  P7 -- "yes" --> B09
  P7 -- "no" --> P8
  P8 -- "yes" --> B10
  P8 -- "no" --> P9
  P9 -- "yes" --> B11
  P9 -- "no" --> P10
  P10 -- "yes" --> B12
  P10 -- "no" --> R1
  E3 --> P11
  P11 -- "yes" --> B15
  P11 -- "no" --> R2
  E4 --> P12
  P12 -- "parent id present" --> B13
  P12 -- "undefined" --> P13
  P13 -- "yes" --> B14
  P13 -- "no" --> R3
  E5 --> P14
  P14 -- "visible[0] is toolName" --> B06
  P14 -- "sibling sorts first" --> R4
  E6 --> P15
  P15 -- "depth at or above maxDepth" --> B07
  P15 -- "depth below maxDepth" --> R5
```

## Invariants and traps

- The tool exists exactly while its provider does: mounting is owned by `ctx.effect` (`src/index.ts:337-344`), the `subagent/provider-added` listener mounts only when `mounted === undefined` (`:351`), and the remove listener disposes (`:353-357`). A fiber disposed before the provider appears must never mount — the registration is inside the effect, not next to it.
- `mounted` is one closure cell read by both prompt listeners; the depth listener additionally requires `ctx.tools.get(toolName, context.scope) === mounted.definition` (`:384`), so a same-named scoped override of the tool silently loses the depth notice rather than borrowing this instance's cap.
- The projection definition is registered by this plugin (`:165`) and again by the settings service (`model-selection-settings.ts:56`). Both registrations must keep `key`/`stateVersion` identical (`model-selection-state.ts:34-35`) because the registry reference-counts the definition; changing either in one place forks the state.
- `assertSubagentProviderConfiguration` runs three times — on `subagent/provider-added` (`:189-191`), on the provider already present at load (`:192-193`), and again at the head of `mount` (`:201`). Do not delete the mount-time call: a provider can lose a capability between the event and the mount.
- The first `subagent/model-selection-policy` event wins: `if (policy !== null || event.type !== 'subagent/model-selection-policy') return policy` (`model-selection-state.ts:39`). A second event in the same Session is ignored, not merged, so "later settings edits affect only new Sessions" is a code fact, not just a README claim.
- Projection reads are copied out (`?.map(route => ({ ...route }))`, `model-selection-state.ts:59`), and the settings reader copies too (`model-selection-settings.ts:89`). A caller mutating the returned array must not reach durable state.
- Explicit `reasoningEffort: undefined` is written on purpose (`model-selection.ts:126`) to clear an inherited parent effort during child-option merging; deleting the key changes the child's effort instead of resetting it.
- Config omission is meaningful on the wire: `agentOptions` defaults to `undefined`, not `{}` (`src/index.ts:88-98`), and the start request spreads it only when defined (`:322`). `maxDepth` omission resolves the Host setting at each delegation (`:316`), while `'provider-managed'` sends no cap at all.
- Route resolution is asynchronous and the provider can move under it: the identity re-check after preflight (`:311`) and `exec.signal.throwIfAborted()` (`:315`) both precede `startActivation` (`:326`), so an aborted or re-routed call starts nothing.
- `delegationTools` is a module-level `Set` (`:42`) shared by every instance of this package in one process. Two copies of the package would each emit the shared guidance — not enforced.
- `presets.resolve` is called on every start, not at mount (`:283`): an unknown or unloadable preset id returns an errored tool result without starting a child, and a parent's preset change does not re-resolve the reference.

## Verify

Run from `vendor/dsh-harness` (nothing below was executed by this study; the tree is a read-only snapshot):

```sh
pnpm exec vitest run packages/subagent/tool-subagent/tests/tool-subagent.spec.ts
pnpm exec vitest run packages/subagent/tool-subagent/tests
pnpm run typecheck
```

`tests/harness.ts` and `tests/scripted-provider.ts` are the in-process mounts used by every spec; `pnpm run test` additionally builds the native system first and is not needed for this unit alone.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` carries no `package.json`. The provider seam it consumes (`SubagentProvider`, `resolveMaxDepth`, `parentAgentOptionsForDelegation`) lives in the sibling workspace package `packages/subagent/subagent/`, which is outside this unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/subagent/tool-subagent`
<!-- study:end -->
