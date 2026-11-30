# @deepseek-ai/dsh-experimental-tool-subagent-oar

<!-- study:begin -->
## Scope

This package contributes exactly one model-callable delegation tool to a composition: the model picks a runtime
alias per call, and the alias is mapped to a registered one-shot subagent provider. The package owns the alias map,
the resulting `runtime` enum, the tool schema and presentation, and the call-time refusal of providers that inherit
the parent conversation or support continuation. Everything after acceptance — capacity, child lifetime, name
allocation, working directory resolution, cancellation, terminal recording, and the later completion notice — is
owned by `@deepseek-ai/dsh-subagent`. The `locale/*.json` metadata is GUI plugin copy, not model-visible text.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin mount (function plugin `apply`) | Loader row `@deepseek-ai/dsh-experimental-tool-subagent-oar` with `config.providers` / `config.toolName`, or `ctx.plugin(module, { providers })` | `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:29` |
| Model tool call | tool call `{ runtime, description, prompt, name?, cwd? }` on the registered name (default `subagent_oar`) | `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:85` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | providers key absent | mount fails at config validation; no tool is registered | `providers: z.dict(z.string().min(1)).required(),` | `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:20` | Loader row with no `config.providers` | schema error names `providers`; `ctx.tools.schemas()` lacks the tool |
| `B02` | empty or blank alias map | `apply` throws `subagent_oar: providers must contain at least one non-empty runtime alias`; no tool is registered | `if (providers.size === 0 \|\| [...providers.keys()].some(runtime => runtime.trim().length === 0)) {` | `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:31` | `providers: {}` (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/tests/tool-subagent-oar.spec.ts:106`) or `providers: { ' ': 'codex-provider' }` (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/tests/tool-subagent-oar.spec.ts:107`) | `.required()` admits `{}`; this guard is the non-empty enforcement |
| `B03` | tool name | one tool registered under `config.toolName`; model sees that name in its tool list | `const toolName = config.toolName ?? 'subagent_oar'` | `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:34` | omit `toolName` → `subagent_oar`; `toolName: 'oar'` → `oar` | default path of the mount entry point; schema default is `z.string().min(1).default('subagent_oar')` (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:21`); `apply` called directly bypasses the schema and still lands on `subagent_oar` (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/tests/tool-subagent-oar.spec.ts:148`) |
| `B04` | required call field absent | argument validation error; `execute` never runs; no child started | `required: true,` (also `runtime` at `:45`, `description` at `:51`) | `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:61` | `{ runtime: 'codex', description: 'task' }` with no `prompt` | schema-level, so the failure text is the tool-argument validator's |
| `B05` | runtime outside configured aliases | argument validation error before any provider lookup; no child started | `enum: [...providers.keys()],` | `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:46` | `runtime: 'unconfigured'` when only `codex` is configured (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/tests/tool-subagent-oar.spec.ts:81`) | enum is a mount-time snapshot of the alias map |
| `B06` | no calling agent | tool result is an error: `subagent_oar requires a calling agent` | `if (parent === undefined)` | `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:87` | `executeToolFixture` without `agent` (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/tests/tool-subagent-oar.spec.ts:119`) | direct-execution surface, not reachable from a model call |
| `B07` | provider is not one-shot | tool result is an error: `subagent_oar requires a one-shot provider with independent conversation context`; child never starts | `if (provider !== undefined && (provider.prepareContinuable !== undefined \|\| provider.inheritsParentContext)) {` | `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:91` | provider registered with `inheritsParentContext: true` (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/tests/tool-subagent-oar.spec.ts:114`) | the policy row of this unit; checked per call, not at mount |
| `B08` | provider absent | tool result is an error: `no subagent provider registered for "<name>"` (`NO_PROVIDER`) | `if (provider === undefined) {` | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:562` | `providers: { missing: 'missing-provider' }` then a call (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/tests/tool-subagent-oar.spec.ts:90`) | cross: `dsh-subagent` owns the lookup; the guard at `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:91` is skipped here because it begins `provider !== undefined` |
| `B09` | name omitted | child is auto-named `agent-1`, `agent-2`, …; the ack carries that name | `args.name === undefined` | `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:97` | call without `name` → `started subagent agent-1` (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/tests/tool-subagent-oar.spec.ts:49`) | default path of the tool entry point for naming |
| `B10` | invalid or reserved name | tool result is an error: `INVALID_AGENT_NAME`; no child is created | `if (!isAgentName(requested)) {` | `vendor/dsh-harness/packages/subagent/subagent/src/names.ts:87` | `name: 'lead'` or `name: 'Reviewer'` | cross: `dsh-subagent` rule is 1–32 lower-case letters, digits or hyphens starting with a letter, excluding `lead` (`vendor/dsh-harness/packages/subagent/subagent/src/names.ts:15`) |
| `B11` | duplicate sibling name | tool result is an error: `DUPLICATE_AGENT_NAME`; no child is created | `if (taken(requested)) {` | `vendor/dsh-harness/packages/subagent/subagent/src/names.ts:94` | two calls with `name: 'reviewer'` from the same caller | cross: uniqueness is per caller; a second parent may reuse the name |
| `B12` | cwd omitted | child starts in the parent's current directory (the call still succeeds) | `args.cwd === undefined` | `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:100` | call without `cwd` → `request.cwd` is `process.cwd()` (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/tests/tool-subagent-oar.spec.ts:66`) | the provided-cwd outcome leaves through `B13`, with the path resolved against the parent directory (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/tests/tool-subagent-oar.spec.ts:142`) |
| `B13` | activation accepted (default) | result body `{ kind: 'activation', name }`, render text `started subagent <name>`, presentation meta `{ kind, name }`; the child's answer arrives later as a completion notice | no error predicate above is taken; the default path of the tool entry point | `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:104` | well-formed call `{ runtime: 'codex', description: 'Audit', prompt: '…', name: 'reviewer' }` | default path of the tool entry point; render at `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:80`, meta at `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:81`, `delivery: 'parent'` at `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:102` |

## Selection paths

```mermaid
flowchart TD
  E1(["mount: ctx.plugin(tool-subagent-oar, config)"])
  P1{"providers: z.dict(z.string().min(1)).required()<br/>vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:20"}
  P2{"providers.size === 0 || [...providers.keys()].some(runtime => runtime.trim().length === 0)<br/>vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:31"}
  B01["B01 providers missing — no tool registered"]
  B02["B02 empty or blank alias map — apply throws"]
  B03["B03 tool registered as toolName (default subagent_oar)"]
  E1 --> P1
  P1 -- "key absent" --> B01
  P1 -- "key present" --> P2
  P2 -- "true" --> B02
  P2 -- "false" --> B03
```

```mermaid
flowchart TD
  E2(["call: subagent_oar({ runtime, description, prompt, name?, cwd? })"])
  P3{"required: true<br/>vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:45"}
  P4{"enum: [...providers.keys()]<br/>vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:46"}
  P5{"parent === undefined<br/>vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:87"}
  P6{"provider !== undefined && (provider.prepareContinuable !== undefined || provider.inheritsParentContext)<br/>vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:91"}
  P7{"provider === undefined<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:562"}
  P8{"args.name === undefined<br/>vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:97"}
  P9{"!isAgentName(requested)<br/>vendor/dsh-harness/packages/subagent/subagent/src/names.ts:87"}
  P10{"taken(requested)<br/>vendor/dsh-harness/packages/subagent/subagent/src/names.ts:94"}
  P11{"args.cwd === undefined<br/>vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:100"}
  B04["B04 required field absent — argument error, execute never runs"]
  B05["B05 runtime not a configured alias — argument error"]
  B06["B06 no calling agent — 'requires a calling agent'"]
  B07["B07 continuable or context-inheriting provider — 'requires a one-shot provider'"]
  B08["B08 provider absent — NO_PROVIDER from the subagent service"]
  B09["B09 name omitted — child auto-named agent-N"]
  B10["B10 invalid or reserved name — INVALID_AGENT_NAME"]
  B11["B11 duplicate sibling name — DUPLICATE_AGENT_NAME"]
  B12["B12 cwd omitted — child inherits the parent directory"]
  B13["B13 activation accepted — {kind:'activation', name}; 'started subagent NAME'"]
  E2 --> P3
  P3 -- "field absent" --> B04
  P3 -- "all present" --> P4
  P4 -- "not an alias" --> B05
  P4 -- "configured alias" --> P5
  P5 -- "true" --> B06
  P5 -- "false" --> P6
  P6 -- "true" --> B07
  P6 -- "false" --> P7
  P7 -- "true" --> B08
  P7 -- "false" --> P8
  P8 -- "true" --> B09
  P8 -- "false" --> P9
  P9 -- "true" --> B10
  P9 -- "false" --> P10
  P10 -- "true" --> B11
  P10 -- "false" --> P11
  P11 -- "true (omitted)" --> B12
  P11 -- "false (provided, resolved)" --> B13
```

## Invariants and traps

- The selectable alias set is frozen at mount: `enum: [...providers.keys()]` is materialised inside `apply`
  (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:46`) and the `providers` map is never
  re-read. A provider registered afterwards stays selectable only if its alias already exists; a new alias needs
  a config change (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/README.md:99-100`).
- `providers.get(args.runtime) as string` (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:89`)
  is a type assertion, not a runtime check. It is safe only because argument validation restricts `runtime` to the
  enum (`:46`); remove the enum and `undefined` reaches `startActivation` — not enforced.
- One-shot policy is enforced per call, not at registration: the throw at
  `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:91` evaluates
  `prepareContinuable !== undefined || inheritsParentContext` on the provider resolved for this call, so a provider
  mounted after this tool is still refused.
- That guard is conditional on `provider !== undefined`, so an absent provider skips it and fails later with
  `NO_PROVIDER` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:563`) — the failure text a caller sees
  differs from the one-shot refusal.
- `delivery: 'parent'` (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:102`) and
  `signal: exec.signal` (`:101`) are fixed arguments, not configuration: the completion notice always goes to the
  calling agent, and cancelling the tool call cancels the pending start.
- `isConcurrencySafe: () => true` (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:84`) is
  unconditional, so the host may dispatch this tool concurrently with itself; no capacity or provider-health check
  exists in this package.
- `presentCall` always returns `{ card: 'generic', title: args.description, rawInput: args }`
  (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:106`): the call card shows the task
  description, not the runtime alias, so calls to different runtimes are indistinguishable until the result carries
  the child name.
- Disposing the plugin removes the tool registration (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/tests/tool-subagent-oar.spec.ts:71`) but not accepted activations: the activation
  manager keeps ownership (`vendor/dsh-harness/packages/experimental/tool-subagent-oar/README.md:101`).
- The empty-map guard at `vendor/dsh-harness/packages/experimental/tool-subagent-oar/src/index.ts:31` is not
  redundant with `.required()` at `:20` — schemastery accepts `{}` — so removing either changes the failure from a
  schema error to a thrown `Error`.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/experimental/tool-subagent-oar/tests/tool-subagent-oar.spec.ts   # the unit's only suite
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `@deepseek-ai/dsh-subagent` is consumed as a
peer service (`vendor/dsh-harness/packages/subagent/subagent/`), not nested here.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/tool-subagent-oar`
<!-- study:end -->
