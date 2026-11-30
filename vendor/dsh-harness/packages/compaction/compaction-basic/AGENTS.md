# compaction-basic

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-compaction-basic` decides *when* a session's context is condensed, *which* surface span is replaced, and what the model sees afterwards. Its caller is the agent loop plus whoever configures the profile: automatic listeners turn token-meter pressure, a routed-model switch, and a provider `CONTEXT_WINDOW_EXCEEDED` failure into durable `compaction/start` / `compaction/summary` / `compaction/end` events plus one replacement `user/message`; the manual API (`compactNow`, `compactRegion`) does the same on request and reports typed `ManualCompactionError` codes. Summarization itself is one `ctx.llm.stream()` call whose prefix reuses the conversation's own system prompt, tools, and leading messages, so the checkpoint costs only the trailing instruction and the output. The package entry is `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts`; the sibling modules `config.ts`, `region.ts`, and `summarizer.ts` are reachable only as deep-import paths under the `./src/*` export (`vendor/dsh-harness/packages/compaction/compaction-basic/package.json:21`), with no stability promise.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `BasicCompactionEngine` (default export) | `ctx.plugin(BasicCompactionEngine, { ...BasicCompactionConfig })`; injects `llm`, `tokenMeter`, `sessions` | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:112` |
| Event `agent/pre-step` | emitted before each model step while `auto` is on | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:157` |
| Event `agent/request` (prepend) | emitted per request; awaits the routing listeners' final selection first | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:183` |
| Event `agent/request-error` | emitted when a provider request fails | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:213` |
| `compactIfNeeded(agent, trigger, signal)` | `trigger: 'pressure' \| 'context-overflow'`; returns `CompactionResult` or `null` | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:292` |
| `compactRegion(start, end, agent, signal)` | caller-chosen inclusive surface seq span | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:382` |
| `compactNow(agent, signal, sourceCommandId?)` | manual compaction of an idle agent, awaited through `sessions.flush` | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:407` |
| `summarize` protected hook | subclass override for a template/remote summarizer | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:270` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | automatic listeners armed | pressure, model-switch, and overflow listeners are registered; `auto: false` registers none and only the manual APIs mutate the surface | `if (this.config.auto)` + config `auto` default `true` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/config.ts:108`) | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:139` | `ctx.plugin(BasicCompactionEngine, {})` compacts a crossing step; `{ auto: false }` writes no `compaction/*` event | default; the constructor also resolves and freezes config before anything is registered |
| `B02` | exact-target policy override | the routed provider/model gets its own threshold, retention, retry budget, and summarization route; unmatched routes get the service defaults | `policy.provider === target.provider && policy.model === target.model` | `vendor/dsh-harness/packages/compaction/compaction-basic/src/config.ts:123` | `modelPolicies: [{ provider: 'deepseek', model: 'deepseek-reasoner', thresholdRatio: 0.6 }]` | cross: route identity comes from the durable session request header; duplicates fail load (`vendor/dsh-harness/packages/compaction/compaction-basic/src/config.ts:254`) |
| `B03` | under-threshold step leaves context alone | no `compaction/*` event, no summary call, no surface change; the step runs on the same nodes | `measurement.totalTokens < spec.thresholdTokens` | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:342` | a 10k-token session on a 200k-token window with `thresholdRatio: 0.8` | default of the pre-step path; the same gate re-runs after pruning (`vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:350`), and `compactIfNeeded` also returns `null` before any routed request (`vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:298`) |
| `B04` | tool-result prune before summarization | the optional pruner rewrites tool-result content durably first; if that alone lands under threshold, no LLM summary is paid for | `if (prune !== undefined)` | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:346` | pruner installed and one 40k-token `bash` result pushes the session over threshold | cross: `@deepseek-ai/dsh-compaction-tool-result-pruner` owns the prune policy; remeasure at `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:348` is what makes the second gate possible |
| `B05` | attempt budget exhausted | after `compactionRetries + 1` passes still above threshold the call throws; the pre-step path logs and continues (B06), the model-switch path converts it (B08) | `attempt <= spec.compactionRetries` + config `compactionRetries` default `1` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/config.ts:105`) | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:353` | `{ compactionRetries: 0 }` and one indivisible node larger than the threshold | the throw is at `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:367`; with no safe range and no earlier result the automatic path returns `null` instead (`vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:356`) |
| `B06` | failed step compaction continues the turn | the listener warns and calls `next()`; the request proceeds on whatever durable surface exists, possibly still over threshold | `catch (error: unknown)` | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:165` | the summarization LLM call rejects during a pre-step check | `TargetPressureConfigError` warns once per target then only `next()` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:166`); completed pruning and earlier checkpoints survive |
| `B07` | unchanged route skips pressure check | routing config is returned untouched: no compaction, no summary call, no event | `previous.config.provider === config.provider && previous.config.model === config.model` | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:187` | ordinary turn where routing resolves to the same provider/model | default of `agent/request`; the same early return covers `signal.aborted`, `previous === undefined`, and an empty provider/model (`vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:186`) |
| `B08` | model switch compacts, failure is fatal | history is priced against the proposed header before the destination request; on failure the request fails with `MODEL_SWITCH_COMPACTION_FAILED` and the previous model is preserved | `catch (error: unknown)` | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:192` | switching to a model whose window is below the current history | `signal.throwIfAborted()` at `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:193` re-raises cancellation instead of the switched-model error; pricing runs with `requireBelowThreshold: true` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:190`) |
| `B09` | non-overflow failures never retried | the provider error reaches the caller unchanged; no prune, no compaction event, no retry | `failure.code !== CONTEXT_WINDOW_EXCEEDED_CODE \|\| signal.aborted` | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:217` | a `429` rate-limit failure, or a `MODEL_SWITCH_COMPACTION_FAILED` from B08 | default of `agent/request-error`; an unrouted session also falls through (`target === undefined`, `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:220`) |
| `B10` | overflow retry budget | recovery stops after `maxOverflowRetries`; the original context-window error reaches the caller | `retries >= policy.maxOverflowRetries` + config `maxOverflowRetries` default `1` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/config.ts:106`) | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:223` | `{ maxOverflowRetries: 0 }` disables recovery entirely; the default allows one recovery per overflow | the counter only increments on durable progress (`vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:240`, `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:255`) and resets on `status === 'idle'` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:177`) or any `assistant/message` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:207`) |
| `B11` | pruned-but-failed overflow still retries | a durable shrink produced before the summary threw counts as retry proof; the caller gets `{ kind: 'retry' }` and the request re-runs from the new surface | `!signal.aborted && agent.session.surface.replaceGeneration > generation` | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:235` | the pruner cuts a 300k-token request under the window, then the summarizer call errors | without generation progress the original error is preserved (`vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:249`); cancellation wins over both (`vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:252`) |
| `B12` | overflow arm ignores threshold and retention | an optional prune runs and the widest balanced span is compacted with retention `0`, even far below the threshold | `case 'context-overflow':` | `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:302` | a 200k window rejects a 210k request while `thresholdRatio: 0.8` says compact only above 160k | dispatch boundary in `compactIfNeeded`; the sibling arm is `case 'pressure':` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:300`) which goes through B03–B05 |
| `B13` | turn-ownership guards | manual compaction of a session with an open turn fails with `ManualCompactionError('busy')` before any event is appended; automatic compaction of a session with no open turn throws a plain `Error` | `entryState.openTurn !== null` | `vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:193` | `compactNow` invoked while a turn is running | the automatic arm is `entryState.openTurn === null` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:198`), message `compactRegion: no open turn — automatic compaction events must be enclosed in a turn` |
| `B14` | non-shrinking summary rejected | the framed checkpoint priced at `estimateMessage` must be strictly smaller than the span's route price; otherwise the transaction fails (manual → `ManualCompactionError('summary')`, automatic → error) | `framedSummaryTokenCount >= prepared.shadowedRouteTokenCount` | `vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:418` | replaying a prior `<compacted-summary>` block almost verbatim so the checkpoint is as large as the span | the event's `shadowedTokenCount` uses heuristic prices (`vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:380`) while this comparison uses route prices (`vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:381`) |
| `B15` | manual commit flushed to storage | after the `compaction/end` marker the transaction awaits `ctx.sessions.flush`; a flush failure surfaces as `ManualCompactionError('persistence')`; `compactNow` with no safe range resolves `null` instead | `closed && options.flush !== undefined` | `vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:253` | default manual run on an idle session: one standalone bracket (`turn: null`, `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:431`) flushed before `compactNow` resolves | default of `compactNow`; null range at `vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:423`; failure classified at `vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:266` |

## Selection paths

Automatic path: plugin load, pre-step pressure, model switch, overflow recovery.

```mermaid
flowchart TD
  L(["ctx.plugin(BasicCompactionEngine, config)"])
  A0{"auto ?? true<br/>vendor/dsh-harness/packages/compaction/compaction-basic/src/config.ts:108"}
  L --> A0
  A0 -- "true" --> B01["B01 automatic listeners armed"]
  A0 -- "false" --> N0["manual APIs only"]

  C(["resolveTargetPolicy(config, target)"])
  P0{"policy.provider === target.provider && policy.model === target.model<br/>vendor/dsh-harness/packages/compaction/compaction-basic/src/config.ts:123"}
  C --> P0
  P0 -- "yes" --> B02["B02 exact-target policy override"]
  P0 -- "no" --> N5["service defaults"]

  S(["agent/pre-step"])
  A0 -- "armed" --> S
  P1{"measurement.totalTokens &lt; spec.thresholdTokens<br/>vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:342"}
  S --> P1
  P1 -- "yes" --> B03["B03 under-threshold step leaves context alone"]
  P1 -- "no" --> P2{"prune !== undefined<br/>vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:346"}
  P2 -- "yes" --> B04["B04 tool-result prune before summarization"]
  P2 -- "no" --> P5{"attempt &lt;= spec.compactionRetries<br/>vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:353"}
  P5 -- "no" --> B05["B05 attempt budget exhausted"]
  P5 -- "yes" --> N1["compacted; step proceeds"]
  S -- "compaction threw" --> P6{"catch (error: unknown)<br/>vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:165"}
  P6 -- "any error" --> B06["B06 failed step compaction continues the turn"]

  R(["agent/request"])
  P7{"previous.config.provider === config.provider && previous.config.model === config.model<br/>vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:187"}
  R --> P7
  P7 -- "yes" --> B07["B07 unchanged route skips pressure check"]
  P7 -- "no" --> P8{"catch (error: unknown)<br/>vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:192"}
  P8 -- "fails" --> B08["B08 model switch compacts, failure is fatal"]
  P8 -- "compacts" --> N2["routed to the new model"]

  E(["agent/request-error"])
  P9{"failure.code !== CONTEXT_WINDOW_EXCEEDED_CODE || signal.aborted<br/>vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:217"}
  E --> P9
  P9 -- "yes" --> B09["B09 non-overflow failures never retried"]
  P9 -- "no" --> P10{"retries >= policy.maxOverflowRetries<br/>vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:223"}
  P10 -- "yes" --> B10["B10 overflow retry budget"]
  P10 -- "no" --> P11{"!signal.aborted && surface.replaceGeneration > generation<br/>vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:235"}
  P11 -- "yes" --> B11["B11 pruned-but-failed overflow still retries"]
  P11 -- "no" --> N3["original error preserved"]
  E -- "compactIfNeeded" --> P12{"case 'context-overflow':<br/>vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:302"}
  P12 -- "overflow" --> B12["B12 overflow arm ignores threshold and retention"]
  P12 -- "pressure" --> N4["threshold gate at vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:342"]
```

Manual path and the transaction guards:

```mermaid
flowchart TD
  M(["compactNow / compactRegion"])
  T{"entryState.openTurn !== null<br/>vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:193"}
  M --> T
  T -- "yes, manual" --> B13["B13 turn-ownership guards"]
  T -- "no" --> SH{"framedSummaryTokenCount >= prepared.shadowedRouteTokenCount<br/>vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:418"}
  SH -- "yes" --> B14["B14 non-shrinking summary rejected"]
  SH -- "no" --> FL{"closed && options.flush !== undefined<br/>vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:253"}
  FL -- "yes" --> B15["B15 manual commit flushed to storage"]
  FL -- "no" --> N6["resolves with CompactionResult"]
```

## Invariants and traps

- **`compaction/start` is the lock.** It is appended synchronously right after the entry-state checks and before summarization yields (`vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:210`); an unmatched start makes every later attempt throw `busy` until a `compaction/end` or a later `session/end-seed` proves an older lifecycle (`vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:313`). Moving the append after a `await` creates two concurrent compactions.
- **Exactly one close per attempt.** Every failure after the start makes one `compaction/end` attempt carrying `errorChain`, and a failed close deliberately leaves the start detectable (`vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:245`). After a successful commit a flush failure does not roll back the appends (`vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:253`).
- **Two prices, two purposes.** The recorded `shadowedTokenCount` sums `heuristicTokens` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:380`) so the O(1) projection fold agrees with its own appends, while retention, range selection, and the shrink check read route-priced `tokens` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:381`, `vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:418`). Unifying them silently changes both the projection and the accept/reject decision.
- **The system head and tool pairs are never split.** Range selection starts at the first non-system node when surface node 0 is a `system/message` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:131`) and walks the cutoff back to a balanced boundary (`vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:145`); `retainTokens: 0` still cannot compact the system prompt.
- **The meter must run on the current surface.** Selection throws when the meter's node seqs differ from `session.surface.nodes` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:126`); measuring a stale surface is a bug, not a fallback.
- **The durable lock is rechecked after the async model-info lookup.** `assertNoActiveCompaction` must stay after `resolveModelInfo` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:327`), otherwise an `agent/pre-step` and a manual `compactNow` can both reach summarization.
- **Summarization is fail-closed.** A `max-tokens` finish is an error, not a truncated checkpoint (`vendor/dsh-harness/packages/compaction/compaction-basic/src/summarizer.ts:203`); image output is rejected (`vendor/dsh-harness/packages/compaction/compaction-basic/src/summarizer.ts:217`); empty text is rejected (`vendor/dsh-harness/packages/compaction/compaction-basic/src/summarizer.ts:169`). The `compaction/summary-error` waterfall recovers only if some listener returns `true` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/index.ts:466`), and no listener means the original error stands (`vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:405`).
- **Config is validated at load, not at use.** Unknown keys (`vendor/dsh-harness/packages/compaction/compaction-basic/src/config.ts:332`), `retainRatio` together with `retainTokens` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/config.ts:292`), duplicate model policies (`vendor/dsh-harness/packages/compaction/compaction-basic/src/config.ts:254`), a summarization pair that is half-set (`vendor/dsh-harness/packages/compaction/compaction-basic/src/config.ts:320`), and `retainRatio >= thresholdRatio` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/config.ts:235`) all throw before any request runs. `maxTokens` defaults to `headroomTokens` (`vendor/dsh-harness/packages/compaction/compaction-basic/src/config.ts:76`), so raising `headroomTokens` also raises the summarizer's output cap.
- **A subclass's `summarize` override owns the call record.** Only a result marked `llmStreamCall === true` keeps `rawOutput` in the durable summary event (`vendor/dsh-harness/packages/compaction/compaction-basic/src/region.ts:488`); an override that omits the marker loses the raw output record. Not enforced beyond that type check.

## Verify

```
pnpm vitest run packages/compaction/compaction-basic/tests/compaction-basic.spec.ts
pnpm vitest run packages/compaction/compaction-basic/tests
pnpm run test:coverage   # CI gate: per-file 100% on packages/*/*/src
```

## Nested package roots

None — this directory is a leaf; `vendor/dsh-harness/packages/compaction/compaction-basic/src/` holds five modules and `vendor/dsh-harness/packages/compaction/compaction-basic/locale/` ships only translated README strings, so no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/compaction/compaction-basic`
<!-- study:end -->
