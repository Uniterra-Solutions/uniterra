# compaction/compaction

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-compaction` is the Service Definition for conversation condensation: it publishes the `ctx.compaction` service (`compactIfNeeded`, `compactNow`, `compactRegion`), the `CompactionResult` and `compaction/*` session-event vocabulary, the backend-independent checkpoint source that marks a condensed message, and the tool-pairing balance helpers every backend cuts with. It condenses nothing itself — importing it without a backend leaves `ctx.compaction` unregistered, so the only things a caller observes are the surface it defines, the two pure helpers it computes, and the exceptions those helpers throw. `./types` and `./checkpoint` are the same vocabulary on subpaths that skip this root's cordis `Context` merge, so client and wire programs can name it.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service `ctx.compaction.compactIfNeeded` | `ctx.compaction.compactIfNeeded(agent, trigger, signal)` | `vendor/dsh-harness/packages/compaction/compaction/src/index.ts:136` |
| service `ctx.compaction.compactNow` | `ctx.compaction.compactNow(agent, signal, sourceCommandId?)` | `vendor/dsh-harness/packages/compaction/compaction/src/index.ts:162` |
| service `ctx.compaction.compactRegion` | `ctx.compaction.compactRegion(start, end, agent, signal?)` | `vendor/dsh-harness/packages/compaction/compaction/src/index.ts:187` |
| exported fn `toolPairingBalancedBefore` / `toolPairingBalancedAfter` | `toolPairingBalancedBefore(session, seq)` | `vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:112` |
| exported fn `compactCheckpointSource` | `compactCheckpointSource(compactionId, sourceCommandId?)` | `vendor/dsh-harness/packages/compaction/compaction/src/checkpoint.ts:33` |
| exported fn `isCompactCheckpointSource` | `isCompactCheckpointSource(source)` | `vendor/dsh-harness/packages/compaction/compaction/src/checkpoint.ts:49` |
| waterfall event `compaction/summary-error` | `ctx.on('compaction/summary-error', (payload, next) => boolean)` | `vendor/dsh-harness/packages/compaction/compaction/src/index.ts:106` |

The `./types` subpath (`vendor/dsh-harness/packages/compaction/compaction/src/types.ts:94`) exports only types; it decides nothing and carries no row. The three service methods are implemented by sibling units, not here: `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:292` (`compactIfNeeded`), `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:382` (`compactRegion`), `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:407` (`compactNow`).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | pressure-triggered compaction | a span of history becomes one summary message; below threshold the session log gains no event at all | `'pressure'` | `vendor/dsh-harness/packages/compaction/compaction/src/index.ts:32` | `compactIfNeeded(agent, 'pressure', signal)` on a session above the token threshold | delegates to `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:292`; policy and threshold live there |
| `B02` | overflow-triggered compaction | a balanced useful reduction is forced even below the normal threshold; result or `null` | `'context-overflow'` | `vendor/dsh-harness/packages/compaction/compaction/src/index.ts:32` | `compactIfNeeded(agent, 'context-overflow', signal)` after the provider rejects the request for context length | delegates to `compaction-basic` |
| `B03` | nothing compacted | returns `null`; no `compaction/*` event, no replacement message, history untouched | `no safe range can be compacted` | `vendor/dsh-harness/packages/compaction/compaction/src/index.ts:128` | one oversized retained unit that surface compaction cannot repair | default of the automatic path |
| `B04` | manual compaction is a no-op | returns `null` and writes nothing — in particular no `compaction/start` marker | `no safe useful range exists` | `vendor/dsh-harness/packages/compaction/compaction/src/index.ts:156` | `compactNow(idleAgent, signal)` on a session already reduced to one summary node | default of the manual path; delegates to `compaction-basic` |
| `B05` | manual compaction while busy | throws `ManualCompactionError` with `code === 'busy'` before any asynchronous work; no marker appended | `when the agent is already active` | `vendor/dsh-harness/packages/compaction/compaction/src/index.ts:82` | `/compact` typed while a turn is still running | code member is `'busy'` (`vendor/dsh-harness/packages/compaction/compaction/src/index.ts:36`); automatic paths may throw the same subtype (`vendor/dsh-harness/packages/compaction/compaction/src/index.ts:46`) |
| `B06` | manual compaction succeeds | the selected span is replaced by one summary `user/message` carrying the checkpoint source; the log gains `compaction/start`, `compaction/summary`, `compaction/end`; `CompactionResult` carries the three seqs | `` `compaction/start` before summarization `` | `vendor/dsh-harness/packages/compaction/compaction/src/index.ts:146` | `/compact` on an idle session with compactable history | the marker pair is the durable lock (`vendor/dsh-harness/packages/compaction/compaction/src/index.ts:146`); delegates to `compaction-basic` |
| `B07` | manual compaction fails mid-flight | throws `ManualCompactionError` whose `code` names the stage (`cancelled`, `changed`, `summary`, `commit`, `persistence`); an aborted attempt rethrows its exact reason | `changed-span, summarization/shrink, commit-stage, or persistence failures` | `vendor/dsh-harness/packages/compaction/compaction/src/index.ts:158` | summarizer rejects → `code === 'summary'`; append fails → `code === 'persistence'` | code union at `vendor/dsh-harness/packages/compaction/compaction/src/index.ts:36`; failed attempts stay visible in the log |
| `B08` | explicit range rejected | throws instead of mutating; the surface is unchanged | `when compaction is active or the range is missing, reversed, or unbalanced` | `vendor/dsh-harness/packages/compaction/compaction/src/index.ts:184` | `compactRegion(seqB, seqA, agent)` where `seqB` sits after `seqA` in surface order | default of the explicit-range path; delegates to `compaction-basic` |
| `B09` | explicit range accepted | one summary `user/message` with the checkpoint source replaces the inclusive span; `CompactionResult` reports the shadowed seqs and token count | `balanced so assistant tool calls remain paired with their results.` | `vendor/dsh-harness/packages/compaction/compaction/src/index.ts:172` | `compactRegion(first, last, agent)` where both edges are tool-pairing balanced | `start`/`end` are surface positions, not numeric seq order — `start` may exceed `end` (`vendor/dsh-harness/packages/compaction/compaction/src/types.ts:112`) |
| `B10` | balanced cut | `toolPairingBalancedBefore`/`After` returns `true`; the caller may cut there | `inProgressToolCalls === 0` | `vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:62` | cut immediately after a `tool/result` that closes the only open call | an `assistant/message` advances the count by its `tool-call` blocks (`vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:32`), a `tool/result` by `-1` (`vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:34`) |
| `B11` | unbalanced cut | returns `false`; the backend must choose another boundary, so the compacted span differs | `inProgressToolCalls === 0` | `vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:62` | cut between an assistant message with one `tool-call` and its `tool/result` | the `false` side of the same fold; any other event type contributes `0` (`vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:35`) |
| `B12` | tool-pairing refuses instead of answering | throws `Error` (`corrupt surface` / `not found` / orphan result); the compaction aborts rather than cut at an unknown boundary | `event === undefined \|\| event.seq !== seq` | `vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:55` | a surface seq whose log event was dropped by a damaged transcript | also `inProgressToolCalls < 0` (`vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:59`) and `balanced === undefined` (`vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:98`) |
| `B13` | summary failure recovered | a listener returning `true` short-circuits the waterfall: the provider re-derives and re-prices the selection and retries, so the user never sees the failed call | `next: () => boolean` | `vendor/dsh-harness/packages/compaction/compaction/src/index.ts:106` | `compaction-image-offload` offloads an over-budget image and returns `true`, so the summary is retried (`vendor/dsh-harness/packages/compaction/compaction-image-offload/src/index.ts:39`) | returning `next()` lets the failure surface; `compaction-basic` dispatches the waterfall (`vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:466`) |
| `B14` | checkpoint source field | the frozen source always carries `kind: 'compact-checkpoint'`; `sourceCommandId` is present only when supplied, so a `/compact` checkpoint is distinguishable from an automatic one | `sourceCommandId === undefined` | `vendor/dsh-harness/packages/compaction/compaction/src/checkpoint.ts:40` | `compactCheckpointSource(id)` persists `{kind, compactionId}`; `compactCheckpointSource(id, cmd)` adds the id | frozen at `vendor/dsh-harness/packages/compaction/compaction/src/checkpoint.ts:37`; also reachable via `@deepseek-ai/dsh-compaction/checkpoint`, which skips the `Context` merge |
| `B15` | checkpoint recognised | `isCompactCheckpointSource` narrows to `CompactionCheckpointSource`; projections read the message as a replacement anchor rather than conversation input | `source.kind === 'compact-checkpoint'` | `vendor/dsh-harness/packages/compaction/compaction/src/checkpoint.ts:50` | a persisted `user/message` whose `source.kind` is `'compact-checkpoint'` | any other kind (e.g. `{kind:'user'}`) returns `false`; consumer `vendor/dsh-harness/packages/context/session-reference/src/projection.ts:43` |

Excluded from the table, because no caller can tell: the balance-cache rebuild/extend predicates (`vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:78`, `vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:90`) are caching — identical booleans, only cost differs; `eventDelta`'s `default: return 0` (`vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:35`) folds into `B10`/`B11` with no separate outcome; `Object.freeze` (`vendor/dsh-harness/packages/compaction/compaction/src/checkpoint.ts:37`) and the `CompactionId` cast (`vendor/dsh-harness/packages/compaction/compaction/src/brand.ts:12`) are not decisions.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.compaction.compactIfNeeded(agent, trigger, signal)"])
  E2(["ctx.compaction.compactNow(agent, signal, sourceCommandId?)"])
  E3(["ctx.compaction.compactRegion(start, end, agent, signal?)"])
  E4(["toolPairingBalancedBefore/After(session, seq)"])
  E5(["compactCheckpointSource(compactionId, sourceCommandId?)"])
  E6(["isCompactCheckpointSource(source)"])
  E7(["ctx.on('compaction/summary-error', listener)"])

  P1{"'pressure'<br/>vendor/dsh-harness/packages/compaction/compaction/src/index.ts:32"}
  P2{"'context-overflow'<br/>vendor/dsh-harness/packages/compaction/compaction/src/index.ts:32"}
  Q{"no safe range can be compacted<br/>vendor/dsh-harness/packages/compaction/compaction/src/index.ts:128"}
  P3{"when the agent is already active<br/>vendor/dsh-harness/packages/compaction/compaction/src/index.ts:82"}
  N2{"no safe useful range exists<br/>vendor/dsh-harness/packages/compaction/compaction/src/index.ts:156"}
  F{"changed-span, summarization/shrink, commit-stage, or persistence failures<br/>vendor/dsh-harness/packages/compaction/compaction/src/index.ts:158"}
  P5{"when compaction is active or the range is missing, reversed, or unbalanced<br/>vendor/dsh-harness/packages/compaction/compaction/src/index.ts:184"}
  P6{"balanced so assistant tool calls remain paired with their results.<br/>vendor/dsh-harness/packages/compaction/compaction/src/index.ts:172"}
  P8{"event.seq !== seq<br/>vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:55"}
  P7{"inProgressToolCalls === 0<br/>vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:62"}
  P9{"sourceCommandId === undefined<br/>vendor/dsh-harness/packages/compaction/compaction/src/checkpoint.ts:40"}
  P10{"source.kind === 'compact-checkpoint'<br/>vendor/dsh-harness/packages/compaction/compaction/src/checkpoint.ts:50"}
  P11{"next: () => boolean<br/>vendor/dsh-harness/packages/compaction/compaction/src/index.ts:106"}

  B01["B01 pressure-triggered compaction"]
  B02["B02 overflow-triggered compaction"]
  B03["B03 nothing compacted (null)"]
  B04["B04 manual no-op (null, nothing written)"]
  B05["B05 manual busy (throws 'busy')"]
  B06["B06 manual success (marker pair + replacement)"]
  B07["B07 manual failure classified by code"]
  B08["B08 explicit range rejected"]
  B09["B09 explicit range accepted"]
  B10["B10 balanced cut (true)"]
  B11["B11 unbalanced cut (false)"]
  B12["B12 tool-pairing throws"]
  B13["B13 summary failure recovered (retry)"]
  B14["B14 checkpoint source field presence"]
  B15["B15 checkpoint recognised"]

  E1 --> P1
  P1 -- "yes" --> Q
  P1 -- "no" --> P2
  P2 -- "yes" --> Q
  P2 -- "no" --> B03
  Q -- "no safe range" --> B03
  Q -- "range found, pressure" --> B01
  Q -- "range found, overflow" --> B02

  E2 --> P3
  P3 -- "yes" --> B05
  P3 -- "no" --> N2
  N2 -- "yes" --> B04
  N2 -- "no" --> F
  F -- "no failure" --> B06
  F -- "failure" --> B07

  E3 --> P5
  P5 -- "yes" --> B08
  P5 -- "no" --> P6
  P6 -- "yes" --> B09
  P6 -- "no" --> B08

  E4 --> P8
  P8 -- "yes" --> B12
  P8 -- "no" --> P7
  P7 -- "yes" --> B10
  P7 -- "no" --> B11

  E5 --> P9
  P9 -- "field presence either way" --> B14
  E6 --> P10
  P10 -- "yes" --> B15
  E7 --> P11
  P11 -- "listener returns true" --> B13
```

## Invariants and traps

- Replacement adjacency is contractual: the surface `user/message` that shadows a compacted range must be appended synchronously right after its metering event (`compaction/summary`, or `compaction/prune` for a prune), because a pure consumer prices the replacement from the event immediately before it — `vendor/dsh-harness/packages/compaction/compaction/src/types.ts:29`, `vendor/dsh-harness/packages/compaction/compaction/src/types.ts:80`.
- `shadowedRange` is a surface-POSITION span, not a numeric interval: after a prior replacement lands a high-seq summary node at an older position, `start` can be GREATER than `end`; `shadowedSeqs` is the authoritative set — `vendor/dsh-harness/packages/compaction/compaction/src/types.ts:112`.
- `compaction/start` is the durable lock and `turn: number | null` distinguishes an in-turn owner from a standalone manual transaction between turns — `vendor/dsh-harness/packages/compaction/compaction/src/types.ts:24`; exactly one `compaction/end` releases it (`vendor/dsh-harness/packages/compaction/compaction/src/index.ts:146`).
- The tool-pairing fold validates the unseen tail before mutating the live cache, so a corrupt append cannot leave a partially advanced state — `vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:48`.
- The balance cache is keyed on `surface.replaceGeneration` plus length (`vendor/dsh-harness/packages/compaction/compaction/src/tool-pairing.ts:78`): a surface rewrite that does not bump `replaceGeneration` silently reuses stale cut balances for that session. `cross: dsh-session` owns the generation; nothing here enforces it.
- `compactCheckpointSource` freezes its result, so a consumer that tries to annotate a checkpoint source throws in ESM strict mode — `vendor/dsh-harness/packages/compaction/compaction/src/checkpoint.ts:37`.
- `CompactionId` performs no validation whatsoever (`vendor/dsh-harness/packages/compaction/compaction/src/brand.ts:12`) — not enforced; any string is a valid identity.
- One implementation per context (`ctx.compaction`) may be registered; the JSDoc states it verbatim as `one implementation per context as ctx.compaction` (`vendor/dsh-harness/packages/compaction/compaction/src/index.ts:117`) — not enforced, since nothing in this package rejects a second registration.

## Verify

```
pnpm vitest run packages/compaction/compaction/tests/tool-pairing.spec.ts
pnpm vitest run packages/compaction/compaction
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; its `src` directory holds no subdirectory and no deeper unit owns one of the entry points. The service methods delegate to sibling units under `vendor/dsh-harness/packages/compaction/` (`compaction-basic`, `command-compact`), which are round-2 candidates in their own right.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e925731 HEAD -- vendor/dsh-harness/packages/compaction/compaction`
<!-- study:end -->
