# subagent-fork-in-process

<!-- study:begin -->
## Scope

Registers one additional `SubagentProvider` on `ctx.subagents`, named `fork` by default, whose children start with the parent's *completed* turns replayed into their own session log. A caller that delegates under this provider gets a durable child session that already contains the parent's closed conversation; a caller that delegates under `spawn` gets a fresh one. The package owns exactly two decisions a profile can see: which registry name the backend occupies, and where the inherited prefix is cut. Everything else about a fork child — identity, composition, prompt delivery, output boundary, teardown — belongs to `@deepseek-ai/dsh-subagent`, and the capability flags this package declares are what steer that owner.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin `apply` | cordis.yml entry `@deepseek-ai/dsh-subagent-fork-in-process`, optional `config.providerName` | `vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:81` |
| `prepareContinuable` | `SubagentRuntime.startActivation` → `manager.startLocal` when the delegation carries a reserved `childId` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:279`) | `vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:72` |
| `Config` schema | `providerName` field of the cordis.yml entry | `vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:34` |
| Capability/context descriptor | read by `tool-subagent` at mount (`vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:202`) and by `assertCapabilities` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:580`) | `vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:61` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | provider name | the backend occupies the configured registry name; anything resolving `fork` then gets `NO_PROVIDER` when the name is overridden | `providerName: z.string().default('fork'),` + config `providerName=fork` (`vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:35`) | `vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:35` | omit the config block → `getProvider('fork')` returns this provider; set `providerName: fork2` → `subagent(provider: 'fork')` fails | registration at `.../src/index.ts:82`; effect-scoped, so a second default-named fiber throws `DUPLICATE_PROVIDER` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:530`) |
| `B02` | fresh unseeded child (default) | child session starts empty: `header.isSeeded === false`, `inheritedEventCount === 0`, result holds only the child's own output | `if (lastEnd === undefined) return []` (`vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:50`) | `vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:50` | fork as the parent's very first action, before any turn closes | default path of `prepareContinuable`; also reachable through the empty arm of `B03` |
| `B03` | seeded child | child session is created with the parent's closed turns replayed, `header.isSeeded === true`, `inheritedEventCount` = prefix length, `header.parentSession` = parent id; the parent's answer is never returned as child output | `seed.length > 0 ? { seed } : {}` (`vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:77`) | `vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:77` | parent completed two turns, then delegates `fork` | cross: `dsh-subagent`. `{ seed }` becomes `CreateAgentOptions.seed` (`vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:860`); prefix length defines the output start (`.../manager.ts:366`, `.../manager.ts:870`) |
| `B04` | open turn excluded | the seed stops after the last `turn/end`, so the parent's in-flight turn — including the tool call that started the delegation — never reaches the child; the seed stays balanced from seq 0 | `const lastEnd = events.findLast(e => e.type === 'turn/end')` (`vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:49`) | `vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:49` | parent has turn 1 closed and turn 2 hanging on a model call → seed = turn 1 only | cut at `.../src/index.ts:52` relies on `seq === array index` (`.../src/index.ts:51`) |
| `B05` | independent preset rejected | the start fails instead of silently ignoring the request: `UNSUPPORTED_CAPABILITY` from the service, or a thrown `tool-subagent: provider "fork" does not support independent agent preset selection` before any child exists | `if (request.agentPreset !== undefined && (!provider.capabilities.agentPreset \|\| provider.inheritsParentContext)) {` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:581`) | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:581` | `subagent(prompt: "review", agent_preset: "reviewer")` under provider `fork` | delegated to `dsh-subagent`; local call site is `apply` at `.../src/index.ts:82`. Both halves hold locally: `agentPreset: false,` (`.../src/index.ts:63`) and `inheritsParentContext = true` (`.../src/index.ts:68`); the same predicate gates the tool at `vendor/dsh-harness/packages/subagent/tool-subagent/src/preset-selection.ts:53` |
| `B06` | inherited-context wording | model-facing tool description states the child inherits the conversation, and with model discovery on it appends `Changing the route can prevent provider-side reuse of the inherited conversation prefix.` | `modelSelectionEnabled && subagentProvider.inheritsParentContext` (`vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:215`) | `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:215` | `modelDiscovery: true` + fork → warning sentence present; same config + spawn → absent | cross: `dsh-tool-subagent`. Local constant at `.../src/index.ts:68`; `providerWording(...)` reads it at `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:202` |
| `B07` | follow-up capability wording | description gains ``Use `send_message` to steer it while running or continue its conversation after it finishes.``, versus `This backend does not accept follow-up messages.` | `subagentProvider.prepareContinuable !== undefined` (`vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:211`) | `vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:211` | provider `fork` → follow-up sentence; provider `acp` → refusal sentence | cross: `dsh-tool-subagent`. Local method at `.../src/index.ts:72`; presence also selects local activation execution (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:279`) |
| `B08` | plugin inert without the service | nothing is registered: `fork` is absent and delegation fails `NO_PROVIDER` | `export const inject = ['subagents']` (`vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:26`) | `vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:26` | cordis.yml loads this package without `@deepseek-ai/dsh-subagent` | apply waits for the service; `tools` is deliberately not injected (`.../src/index.ts:22`-`.../src/index.ts:25`) so apply timing and the delegation tool's position in the model-visible list do not move under structured output |
| `B09` | start-time capabilities accepted (default) | delegation carrying `agentOptions`, `outputSchema` or `maxDepth` starts normally on fork; only independent preset is refused | `if (when && !provider.capabilities[cap]) {` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:593`) | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:593` | `subagent(prompt: "x", output_schema: {...}, max_depth: 2)` → child starts and structured output is captured | cross: `dsh-subagent`. Default of the capability gate: all three flags are `true` locally (`.../src/index.ts:61`-`.../src/index.ts:66`), so the rejecting arm at `.../src/index.ts:593` is never taken for them |

## Selection paths

```mermaid
flowchart TD
  E1(["mount `@deepseek-ai/dsh-subagent-fork-in-process`"])
  P8{"`export const inject = ['subagents']`<br/>vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:26"}
  B08["B08 inert — fork absent, NO_PROVIDER"]
  P1{"`providerName: z.string().default('fork')`<br/>vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:35"}
  B01["B01 registered under configured name"]
  E2(["prepareContinuable from startActivation"])
  P2{"`if (lastEnd === undefined) return []`<br/>vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:50"}
  B02["B02 fresh unseeded child — default"]
  P4{"`events.findLast(e => e.type === 'turn/end')`<br/>vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:49"}
  B04["B04 seed stops at last closed turn"]
  P3{"`seed.length > 0`<br/>vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:77"}
  B03["B03 seeded child — inherited prefix"]

  E1 --> P8
  P8 -- "service absent" --> B08
  P8 -- "service loaded" --> P1
  P1 --> B01
  E2 --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P4
  P4 --> B04
  B04 --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> B02
```

```mermaid
flowchart TD
  E3(["delegation carrying agentPreset / outputSchema / maxDepth"])
  P5{"`request.agentPreset !== undefined && (!provider.capabilities.agentPreset || provider.inheritsParentContext)`<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:581"}
  B05["B05 preset rejected — UNSUPPORTED_CAPABILITY"]
  P9{"`if (when && !provider.capabilities[cap]) {`<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:593"}
  B09["B09 accepted — outputSchema, agentOptions, maxDepth"]
  E4(["delegation tool mounts this provider"])
  P6{"`subagentProvider.inheritsParentContext`<br/>vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:202"}
  B06["B06 tool description says the child inherits context"]
  P7{"`subagentProvider.prepareContinuable !== undefined`<br/>vendor/dsh-harness/packages/subagent/tool-subagent/src/index.ts:211"}
  B07["B07 tool description promises send_message follow-ups"]

  E3 --> P5
  P5 -- "preset present" --> B05
  P5 -- "no preset" --> P9
  P9 -- "capability true (local default)" --> B09
  E4 --> P6
  P6 --> B06
  E4 --> P7
  P7 --> B07
```

## Invariants and traps

- The seed is captured **once**, at creation, and becomes part of the child's own transcript: a later cold resume replays the recorded prefix rather than re-reading the parent's newer history — enforced by the single `completedTurnPrefix(request.parent)` call at `vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:76` plus the persisting receive path at `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:860`. Any "refresh the seed on resume" edit breaks the durability contract.
- `seq === array index` is assumed, not checked: the slice is `events.slice(0, lastEnd.seq + 1)` at `vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:52`. A log that is not a dense array from zero (compaction, sparse replay) silently truncates or over-reads the prefix.
- The seed must be balanced and contiguous from seq 0 (`vendor/dsh-harness/packages/subagent/subagent/src/types.ts:228`-`.../types.ts:232`). Cutting anywhere but a `turn/end` produces an unbalanced child session; the only thing that keeps this true is the `findLast` at `vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:49`.
- Inherited history is not child output: `inheritedEventCount` (`vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:366`, passed at `.../manager.ts:392`) and `outputStart` (`.../manager.ts:870`) make the result start after the seed. A child that produces no message of its own returns empty output, not the parent's answer.
- `capabilities.agentPreset: false` (`vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:63`) and `inheritsParentContext = true` (`.../src/index.ts:68`) **both** disable preset selection. Flipping `agentPreset` to `true` does not re-enable it while the fork backend still inherits context.
- `inheritsParentContext` is descriptive, not service-validated (`vendor/dsh-harness/packages/subagent/subagent/src/types.ts:326`-`.../types.ts:331`): it changes the model-visible tool wording and the KV-reuse warning, and grants the child no authority, tools, or services. Do not read it as an authority claim.
- `inject` omits `tools` on purpose (`vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:22`-`.../src/index.ts:26`); adding it moves apply timing and therefore the delegation tool's position in the model-visible tool list.
- The default `providerName: 'fork'` plus effect-scoped registration (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:530`) means loading this package twice with default config fails the second fiber with `DUPLICATE_PROVIDER` — a deployment that wants two fork backends must name them apart.
- `agentRouteDefaults` is deliberately absent (`vendor/dsh-harness/packages/subagent/subagent-fork-in-process/src/index.ts:60`-`.../src/index.ts:70`): the child inherits the parent's route so the copied prefix stays eligible for KV-cache reuse; exposing a provider/model picker over it is a documented non-goal, not an omission.

## Verify

From `vendor/dsh-harness`:

```
pnpm vitest run packages/subagent/subagent-fork-in-process/tests/subagent-fork-in-process.spec.ts
pnpm vitest run packages/subagent/subagent-fork-in-process/tests/
pnpm run test
```

The first spec covers exactly the rows above: unseeded first-turn fork (`.../tests/subagent-fork-in-process.spec.ts:62`), multi-turn prefix (`...:78`), inherited context and `inheritedEventCount` (`...:96`), mid-turn balancing (`...:122`), capability advertisement (`...:184`), HMR unregistration (`...:194`), and the seed contribution (`...:207`).

## Nested package roots

None — this directory is a leaf; `tests/` holds no entry point and no deeper unit owns one.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/subagent/subagent-fork-in-process`
<!-- study:end -->
