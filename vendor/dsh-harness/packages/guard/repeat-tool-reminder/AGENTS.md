# repeat-tool-reminder

<!-- study:begin -->
## Scope

An advisory per-agent repeat-call detector mounted as a Cordis function plugin. Callers get one thing: when one
agent issues the same tool call with canonically identical arguments on a configured consecutive count, the next
model request carries an injected `user/message` whose source is `{kind: 'repeat-tool-reminder', form: 'notice'}` —
a gentle nudge at the first configured threshold, a detailed reminder naming the tool, the run length, and the
canonical arguments at later ones. It never blocks, delays, or rewrites a call: it observes `tools/post-execute`
before delegating, then folds its message onto whatever decision a later listener produced. Chains are kept per
`Agent` in a `WeakMap`, keyed by `(tool name, canonical arguments)`, and cleared by a new user prompt. Nothing is
persisted, so a resumed session starts fresh.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported function plugin `apply` | `ctx.plugin(RepeatToolGuard, config)` (named exports `name`/`Config`/`apply`, no default export) | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:169` |
| exported `Config` schemastery schema | `import { Config } from '@deepseek-ai/dsh-repeat-tool-reminder'`; `cordis.yml` `config:` validated at load | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:52` |
| waterfall listener `tools/post-execute` | `ctx.on('tools/post-execute', (exec, _result, next) => …)` — every tool attempt, denials included | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:220` |
| waterfall listener `agent/pre-step` | `ctx.on('agent/pre-step', ({ agent, messages }, next) => …)` — before each model step | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:230` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | empty thresholds | plugin load rejects; error `repeat-tool-reminder: \`thresholds\` must not be empty` | `if (values.length === 0) {` | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:136` | `ctx.plugin(RepeatToolGuard, { thresholds: [] })` | thrown from `apply`, so the plugin fiber never installs a listener |
| `B02` | non-integer or below-2 threshold | plugin load rejects; error names the offending value and `every threshold must be an integer >= 2` | `if (!Number.isInteger(value) \|\| value < 2) {` | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:140` | `thresholds: [1, 3]`, or `thresholds: [2.5]` | loop runs before the duplicate check, so `[1, 1]` reports the value, not the duplicate |
| `B03` | duplicate thresholds | plugin load rejects; error `\`thresholds\` must not contain duplicates` | `if (new Set(values).size !== values.length) {` | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:144` | `thresholds: [3, 3]` | checked on the configured order, before the sort at `:147` |
| `B04` | invalid arguments preview cap | plugin load rejects; error names `argumentsPreviewChars` and `must be an integer >= 1` | `if (!Number.isInteger(argumentsPreviewChars) \|\| argumentsPreviewChars < 1) {` | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:176` | `argumentsPreviewChars: 0`, or `12.5` | the only field validated outside `validateThresholds` |
| `B05` | schema defaults load | plugin mounts with reminders at 3, 5, 8, every tool tracked, 500-char preview; first reminder on the 3rd identical call | `thresholds: z.array(z.number()).default([3, 5, 8]),` (also `:54`–`:56`) | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:53` | `ctx.plugin(RepeatToolGuard, {})` | default; `apply` re-checks the schema-set values (`:171`, `:175`) and throws instead of falling back |
| `B06` | include-miss is untracked | call neither counts nor resets the chain and draws no reminder | `if (includePatterns.length > 0 && !includePatterns.some(pattern => pattern.test(toolName))) return false` | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:184` | `include: ['pro*']`, model calls `other` three times → zero reminders | empty `include` disables this filter entirely |
| `B07` | excluded call is transparent | call neither counts nor resets the chain, so interleaved bookkeeping does not launder a loop | `return !excludePatterns.some(pattern => pattern.test(toolName))` | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:185` | `exclude: ['other']`, `probe` ×2 → `other` → `probe` ×3 → one gentle reminder at the 3rd `probe` | the `false` arm of this expression is the untracked outcome; checked after `B06` |
| `B08` | agent-less execute ignored | a direct `ctx.tools.execute()` produces no reminder and advances no chain | `if (!exec.agent) return undefined` | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:199` | `executeToolFixture(ctx, { name: 'probe', … })` before the agent's first identical call → count 1 | cross: `agent` is set only by the agent loop (`vendor/dsh-harness/packages/core/tools/src/contracts.ts:188`) |
| `B09` | chain advance or reset | identical `(name, canonical args)` increments the run length; any other tracked call restarts it at 1; the next reminder count follows the new chain | `const count = chain !== undefined && chain.key === key ? chain.count + 1 : 1` | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:204` | `probe {"q":1}` ×2 → `other {}` → `probe {"q":1}` ×3: the reminder fires on the third post-reset call only | key is `[name, canonical]` over the FULL arguments (`:201`–`:202`); property order is erased by the deep key-sort (`:96`–`:111`); one chain per `Agent` object (`:180`) |
| `B10` | off-threshold attempt | no context is attached; the downstream decision object is returned unchanged | `if (!thresholdSet.has(count)) return undefined` | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:206` | defaults, the 1st and 2nd identical `probe` calls | default of the post-execute entry point; untracked (`B06`, `B07`) and agent-less (`B08`) attempts reach the same outcome; the fold guard re-checks at `:223` |
| `B11` | reminder text tier | smallest configured threshold gets the fixed gentle text; every later threshold gets the detailed text naming tool, `consecutive_calls`, and arguments | `const text = count === thresholds[0]` | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:207` | `thresholds: [4, 2]` → gentle at 2, detailed at 4 | `thresholds` is sorted ascending at `:147` before this read; counts above the highest threshold are silent; denied attempts count, because this waterfall also runs for them |
| `B12` | fold onto the downstream decision | with a reminder, the decision is returned with the message prepended to `additionalContexts`; the tool result stays the tool's own output and a downstream block keeps its `feedback`/`info` | `if (!reminder) return downstream` | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:223` | a later `tools/post-execute` listener returns `{kind: 'block', feedback: [...]}` on the 2nd identical `probe` → reminder plus that listener's context are both logged, result is `isError` with `DownstreamPolicyError` | merge at `:224`; cross: `additionalContexts` rides both `accept` and `block` variants (`vendor/dsh-harness/packages/core/tools/src/contracts.ts:387`–`:389`) |
| `B13` | argument preview cap | detailed reminder quotes the full canonical arguments up to the cap, else head-truncates with a `… (+N more chars)` suffix | `if (canonical.length <= cap) return canonical` | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:126` | `argumentsPreviewChars: 24` with a 400-char body → `- arguments: {"body":"xxxxxxxxxxxxxx` … `… (+387 more chars)` | display only; the chain key always uses the uncapped string (`:201`), so the 3rd identical large call still matches |
| `B14` | user prompt resets the chain | the submitting agent's chain is deleted, so the next identical call counts 1 and the turn draws no reminder | `if (messages.some(message => message.source.kind === 'user')) chains.delete(agent)` | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:231` | two identical `probe` calls, a new user prompt, one more `probe` → zero reminders | only `source.kind === 'user'`; injected notices and tool-result-bearing steps do not reset |
| `B15` | pre-step with no user message | chain untouched and the waterfall always delegates, so the step is unaffected | `return next()` | `vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:232` | a step whose pre-step messages are only tool results and system context | default of the pre-step entry point; `next()` runs on both arms, so the listener can never veto a step |

Excluded, because the caller cannot tell them apart: `sortJsonValue`/`wildcardToRegExp` allocation and traversal
shape (no outcome beyond `B09`/`B07`), the `thresholdSet`/`includePatterns` compile at `:172`–`:174` (pure
derivation of `B05`), and `locale/en.json`'s `meta.title` (plugin display string, no decision).

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(RepeatToolGuard, config) — apply<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:169"])
  V0{"values.length === 0<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:136"}
  V1{"!Number.isInteger(value) || value < 2<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:140"}
  V2{"new Set(values).size !== values.length<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:144"}
  V3{"!Number.isInteger(argumentsPreviewChars) || argumentsPreviewChars < 1<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:176"}
  V4{"thresholds: z.array(z.number()).default([3, 5, 8])<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:53"}
  B01["B01 empty thresholds throw"]
  B02["B02 invalid threshold throw"]
  B03["B03 duplicate thresholds throw"]
  B04["B04 invalid preview cap throw"]
  B05["B05 schema defaults load"]
  E3(["agent/pre-step — messages, next<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:230"])
  V5{"messages.some(message => message.source.kind === 'user')<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:231"}
  B14["B14 user prompt resets the chain"]
  B15["B15 no user message: next() unchanged"]
  E1 --> V0
  V0 -- "yes" --> B01
  V0 -- "no" --> V1
  V1 -- "yes" --> B02
  V1 -- "no" --> V2
  V2 -- "yes" --> B03
  V2 -- "no" --> V3
  V3 -- "yes" --> B04
  V3 -- "no" --> V4
  V4 --> B05
  E3 --> V5
  V5 -- "yes" --> B14
  V5 -- "no" --> B15
```

```mermaid
flowchart TD
  E2(["tools/post-execute (exec, _result, next)<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:220"])
  P1{"!exec.agent<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:199"}
  P2{"includePatterns.length > 0 && !includePatterns.some(pattern => pattern.test(toolName))<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:184"}
  P3{"!excludePatterns.some(pattern => pattern.test(toolName))<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:185"}
  P4{"chain !== undefined && chain.key === key<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:204"}
  P5{"!thresholdSet.has(count)<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:206"}
  P6{"count === thresholds[0]<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:207"}
  P7{"canonical.length <= cap<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:126"}
  P8{"!reminder<br/>vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:223"}
  B06["B06 include-miss untracked"]
  B07["B07 excluded call transparent"]
  B08["B08 agent-less execute ignored"]
  B09["B09 chain advance or reset"]
  B10["B10 off-threshold: no reminder (default)"]
  B11["B11 reminder text tier"]
  B12["B12 fold onto downstream decision"]
  B13["B13 argument preview cap"]
  E2 --> P1
  P1 -- "yes" --> B08
  P1 -- "no" --> P2
  P2 -- "yes" --> B06
  P2 -- "no" --> P3
  P3 -- "yes" --> B07
  P3 -- "no" --> P4
  P4 --> B09
  P4 -- "chain advanced" --> P5
  P5 -- "yes" --> B10
  P5 -- "no" --> P6
  P6 -- "first threshold" --> B11
  P6 -- "later threshold" --> P7
  P7 --> B13
  P7 -- "text built" --> P8
  P8 -- "yes" --> B10
  P8 -- "no" --> B12
```

## Invariants and traps

- The chain is advanced **before** the downstream decision is awaited (`vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:221`–`:222`): counting must not depend on the outcome, or a blocked/denied attempt would escape the loop it should break. Moving `observe` after `next()` silently drops that coverage — denied attempts reach this same waterfall.
- The reminder is prepended, never substituted (`vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:155`, `:224`): each message keeps its own `source`, and a downstream `accept` `value` replacement survives the fold.
- `argumentsPreviewChars` bounds only the quoted text; the identity key is the full canonical string (`vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:201`–`:202` vs `:209`). Capping the key would let expensive large-payload loops escape detection.
- Canonicalization is a deep key-sort then `JSON.stringify` (`vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:96`–`:111`): reordered properties are the same call, but any value difference — including whitespace inside a string — is a different one.
- Chains are `WeakMap<Agent, Chain>` (`vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:180`): a re-created agent with the same `SessionId` starts at count 1, and no disposal listener is needed. Not enforced: nothing carries a chain across a resume, so a persisted session always restarts at 1.
- Every reminder carries `source: {kind: 'repeat-tool-reminder', form: 'notice', summary}` (`vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:64`, `:212`); the label is declared on `MessageSourceMap` (`:14`–`:18`). An unlabeled context renders as a genuine user prompt in derived history.
- Wildcard patterns escape every regex metacharacter except `*`, then anchor (`vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:116`–`:117`): `exclude: ['pr.be']` does not exclude `probe`, and `exclude: ['mcp_*']` stays legal with no MCP tool loaded.
- Configuration never falls back after load: each invalid case throws (`vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:137`, `:141`, `:145`, `:177`). A future edit that clamps instead of throwing turns a visible startup failure into a silent behaviour change.
- Both listeners always delegate (`vendor/dsh-harness/packages/guard/repeat-tool-reminder/src/index.ts:222`, `:232`): returning early without `next()` would short-circuit the waterfall and hide every later policy from the call.

## Verify

Requires the workspace's installed `node_modules` and the built native addon per the root `test` script
(`vendor/dsh-harness/package.json:61`). This snapshot is read-only — do not run installs, builds, or tests here.

```
cd vendor/dsh-harness && pnpm vitest run packages/guard/repeat-tool-reminder/tests/repeat-tool-reminder.spec.ts
cd vendor/dsh-harness && pnpm run typecheck
```

The spec drives a real `AgentLoop` against a scripted `MockAdapter`, so it covers threshold escalation, chain
reset/transparency, per-agent keying, fold-onto-block, and the five fail-loud config errors in one keyless run.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The `tools/post-execute` waterfall it listens
on belongs to `vendor/dsh-harness/packages/core/tools`, which owns the decision variants and the loop that
consumes `additionalContexts`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/guard/repeat-tool-reminder`
<!-- study:end -->
