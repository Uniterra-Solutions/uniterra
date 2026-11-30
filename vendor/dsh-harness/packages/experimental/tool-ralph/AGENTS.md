# tool-ralph

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-tool-ralph` registers one model-facing tool, `ralph`, that runs a fixed foreground loop of fresh child agents toward one immutable objective and returns when a worker reports `complete`, reports `blocked`, or the round cap is hit. The model supplies only `{ objective, maxRounds? }`; the script, provider route, report schema, handoff validation, and rendering are deployment-owned (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:88`, `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:403`). The plugin also contributes one fixed system-prompt section that tells the model when to reach for the tool (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:405`). Everything observable to a caller is either the tool result/error, the rendered text, or the workflow engine call the tool makes.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Tool `ralph` | `ralph({ objective, maxRounds? })` through `ctx.tools`; result fields `runId`, `agentsStarted`, `result` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:410` |
| Tool execute | the async body every dispatched `ralph` call enters | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:435` |
| Result render hook | converts `result` into the returned text block, bounded by `maxResultChars` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:430` |
| Call/result presentation | `presentCall` / `presentResult`, both a `generic` card titled `ralph` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:392` |
| System-prompt section `tool:ralph` | one fixed section at `TOOL_RALPH` order in every request in scope | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:405` |
| Plugin `apply` | function plugin (`name`, `inject`, `Config`, `apply`) loaded from a `cordis.yml`; unsupplied fields resolve by `??` defaults | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:403` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | round cap default | omitting `maxRounds` runs up to the deployment ceiling (default `256`); `agentsStarted` and `roundsStarted` may reach it | `const value = requested ?? ceiling` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:207` | `ralph({ objective: 'Finish the audit' })` with no config override → ceiling 256 | the default path of the tool; ceiling is `Config.maxRounds` default `256` (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:35`), also passed as `maxTotalAgents` (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:450`) |
| `B02` | terminal complete | successful tool result `{ runId, agentsStarted, result: { status: 'complete', roundsStarted, report } }`; rendered text says the worker *reported* completion | `if (report.status === 'complete') return { status: 'complete', roundsStarted: round, report }` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:170` | round 1 returns `{ status: 'complete', evidence: ['all gates pass'], nextSteps: [], blocker: '' }` | worker self-declaration, not verification (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:364`, README "Known Limitations") |
| `B03` | terminal blocked | successful tool result with `status: 'blocked'` and the blocker text; rendered text says a blocker was reported | `if (report.status === 'blocked') return { status: 'blocked', roundsStarted: round, report }` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:171` | round 2 returns `{ status: 'blocked', blocker: 'needs a credential I do not have' }` | `blocker` must be non-empty normalized text (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:135`) |
| `B04` | budget-limited | successful tool result with `status: 'budget-limited'` and the last `continue` report; rendered "reached its N rounds limit; the worker reported work remaining" | `for (let round = 1; round <= args.maxRounds; round += 1) {` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:151` | `maxRounds: 2`, both rounds return `status: 'continue'` → `roundsStarted: 2` | loop exhaust returns `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:174`; consumer rejects `roundsStarted !== maxRounds` (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:305`) |
| `B05` | continuing round | no terminal outcome yet: the report becomes the next round's prior handoff and another child starts; only visible later via `roundsStarted > 1` or through `B06`'s retained handoff | `case 'continue':` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:124` | report `{ status: 'continue', nextSteps: ['write the second test'], blocker: '' }` | acceptance guard at `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:125` (needs nextSteps, empty blocker); prior handoff serialized at `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:152` |
| `B06` | child failed a round | tool error naming the failed round, with the last successful handoff JSON when one exists, otherwise "No previous handoff was available." | `if (rawReport === null) {` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:166` | round 1 child dies → error "Ralph round 1 child failed… No previous handoff"; round 2 child dies → same header plus round 1 report | terminal for the run: no retry; raised at `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:463` via `renderRoundFailure` (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:384`) |
| `B07` | workflow cancelled | tool error `Ralph workflow was cancelled` plus `(<error>)` only when the engine supplied one | `case 'cancelled':` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:338` | engine settles `{ stopReason: 'cancelled', error: 'user stopped' }` → text contains `cancelled (user stopped)` | checked before the terminal value is read (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:461`) |
| `B08` | workflow failed | tool error `Ralph workflow failed: <error>` when the engine carries a reason, `Ralph workflow failed: unknown error` when it does not | `case 'error':` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:340` | a script throw (e.g. `B14`) surfaces as this error | also the sink for an invalid round report (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:112`,`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:144`) |
| `B09` | parent step aborted | the run is cancelled with reason `parent step aborted` and the call fails; work is disposed before return | `if (exec.signal.aborted) run.cancel('parent step aborted')` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:456` | abort arrives between `workflowEngine.start` and this line → `run.cancel` called, `disposed` incremented | mid-flight aborts use the `{ once: true }` listener at `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:454`; a signal already aborted *before* dispatch is rejected by `dsh-tools` as `TOOL_ABORTED_BEFORE_DISPATCH` and never reaches `execute` — cross: `dsh-tools` |
| `B10` | no calling agent | tool error `Ralph tool requires a calling agent (exec.agent was undefined)`; no workflow starts | `if (parent === undefined) {` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:437` | tool executed outside an agent step (`exec.agent` undefined) | the parent agent is also the workflow parent (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:451`), so cwd and lineage come from it |
| `B11` | blank objective | tool error `Ralph objective must be a non-empty string`; no workflow starts | `if (objective.length === 0) throw new Error('Ralph objective must be a non-empty string')` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:441` | `ralph({ objective: '   ' })` → `'   '.trim()` is empty | the objective is trimmed first (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:440`); the child gets the trimmed text |
| `B12` | round cap rejected | tool error `Ralph maxRounds <n> exceeds the deployment ceiling <ceiling>`; no workflow starts | `if (value > ceiling) {` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:211` | config `maxRounds: 4`, call `{ maxRounds: 5 }` → error naming 5 and 4 | also rejects a non-safe-integer or `< 1` request with "must be a positive safe integer" (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:208`); config validation repeats the same rule at `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:193` |
| `B13` | provider route rejected | tool error naming the provider, before any round starts: `is not registered` / `does not support structured output` / `inherits parent context` | `if (provider === undefined) {` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:220` | `subagentProvider: 'fork'` on a provider that inherits parent context → refuses the call | two further rejections in the same helper: `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:223` (`outputSchema`) and `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:226` (`inheritsParentContext`); called at `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:443`, before `workflowEngine.start` at `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:445` |
| `B14` | oversized handoff | the round report throws, the workflow fails, and the call returns a tool error naming `maxHandoffChars` and the measured length | `if (serialized.length > args.maxHandoffChars) {` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:143` | config `maxHandoffChars: 100`, child returns a 4 KB evidence list → error `… (4096 > 100)` | raised inside the fixed script, so it surfaces through `B08`; re-checked at the consumer boundary (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:274`); never truncated |
| `B15` | result text bounded | rendered text never exceeds `maxResultChars`: longer text keeps a prefix plus `\n… [truncated]`; a limit at or below the marker length returns only that prefix | `if (text.length <= maxChars) return text` | `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:353` | `maxResultChars: 160` → text ends with `… [truncated]`; `maxResultChars: 5` → exactly `"\n… [t"` | the structured `result` in the tool value is *not* bounded, only this text (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:432`); marker branch at `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:354` |

Excluded conditionals, because they are unobservable or cannot fire: the `default` arm of `stopReasonError` (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:343`, `WorkflowStopReason` is closed) and of `readRunResult` (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:328`); the `roundsStarted !== maxRounds` guard (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:305`) and the `roundsStarted === 1` / `lastReport` checks (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:313`), which only reject engine output the fixed script never produces; the `Object.keys(...).sort().join(',')` key-set equality checks, which repeat the script's own validation and change only the error message. This package contains no logging, caching, or metrics code.

## Selection paths

```mermaid
flowchart TD
  CALL["ralph tool call — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:410"] --> AUTH{"if (parent === undefined) — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:437"}
  AUTH -->|yes| B10["B10 no calling agent → tool error — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:437"]
  AUTH -->|no| OBJ{"if (objective.length === 0) — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:441"}
  OBJ -->|yes| B11["B11 blank objective → tool error — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:441"]
  OBJ -->|no| CAPDEF{"const value = requested ?? ceiling — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:207"}
  CAPDEF -->|no override| B01["B01 cap = deployment ceiling 256 — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:207"]
  CAPDEF -->|override given| CEIL{"if (value > ceiling) — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:211"}
  B01 --> CEIL
  CEIL -->|yes| B12["B12 cap above ceiling → tool error — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:211"]
  CEIL -->|no| PROV{"if (provider === undefined) — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:220"}
  PROV -->|yes| B13["B13 provider route rejected → tool error — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:220"]
  PROV -->|no| START["ctx.workflowEngine.start — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:445"]
  START --> ABORT{"if (exec.signal.aborted) — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:456"}
  ABORT -->|yes| B09["B09 parent step aborted → run cancelled — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:456"]
  ABORT -->|no| LOOP{"for (let round = 1; round <= args.maxRounds; round += 1) — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:151"}
  LOOP -->|"report.status complete"| B02["B02 terminal complete → ok result — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:170"]
  LOOP -->|"report.status blocked"| B03["B03 terminal blocked → ok result — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:171"]
  LOOP -->|"case 'continue'"| B05["B05 continue → next round — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:124"]
  B05 --> LOOP
  LOOP -->|"rawReport === null"| B06["B06 round-failed → tool error — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:166"]
  LOOP -->|"round > args.maxRounds"| B04["B04 budget-limited → ok result — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:174"]
  LOOP -->|"serialized.length > args.maxHandoffChars"| B14["B14 oversized handoff → workflow fails — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:143"]
  B14 --> STOP
  B02 --> STOP{"stopReason not completed?"}
  B03 --> STOP
  B04 --> STOP
  STOP -->|"case 'cancelled'"| B07["B07 cancelled → tool error — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:338"]
  STOP -->|"case 'error'"| B08["B08 workflow failed → tool error — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:340"]
  STOP -->|completed| REND["renderResult — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:359"]
  REND --> BOUND{"if (text.length <= maxChars) — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:353"}
  BOUND -->|over limit| B15["B15 text truncated with marker — vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:353"]
```

## Invariants and traps

- **Two copies of the report rules must move together.** The fixed script validates status semantics at `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:110`-`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:141`; the consumer re-decodes the same report at `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:245`-`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:278`. Relaxing one alone turns a valid round into `Ralph workflow returned a malformed round report`.
- **The objective is trimmed once and never re-read.** `args.objective.trim()` (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:440`) is what the script receives (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:448`) and what every child prompt embeds (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:155`); the raw argument is not retained.
- **Only the objective, round number, cap, and previous report cross rounds.** The child prompt is assembled from exactly those at `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:153`-`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:160`; no parent conversation or prior child session is seeded, which is why the workspace is the only durable memory.
- **`maxHandoffChars` bounds the serialized report, `maxResultChars` bounds only rendered text.** Measured at `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:142` and `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:273`; applied to text at `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:432`. The `result` field of the tool value is not bounded.
- **`maxRounds` is both default and ceiling, and also the engine's `maxTotalAgents`.** `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:207`, `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:211`, `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:450`; raising the config raises all three.
- **The run is always disposed before the call returns.** `await run.dispose()` sits in `finally` (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:471`) and the abort listener is removed first (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:470`); the tool call awaits cleanup, so a cancelled step does not return early.
- **A non-clean stop reason is an error, never a partial success.** `stopReasonError` is checked before the terminal value is read (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:460`-`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:462`); only `completed` returns `undefined` (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:337`).
- **The explicit-ask policy is prompt text only, not a gate.** The system-prompt section (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:405`) and `DESCRIPTION` (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:177`) say "only when the direct human explicitly asks"; no predicate in `execute` checks the human's request — `not enforced` (README lists recursive-Ralph denial as unimplemented for the same reason).
- **Completion and blockers are worker reports.** The fixed envelopes say "reported completion"/"reported a blocker" (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:364`, `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:367`); nothing verifies them.

## Verify

Read-only snapshot: these were **not** run here. Cheapest first.

```sh
sed -n '437p' vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts   # one citation
cd vendor/dsh-harness && pnpm vitest run packages/experimental/tool-ralph/tests/tool-ralph.spec.ts
cd vendor/dsh-harness && pnpm vitest run packages/experimental/tool-ralph/tests/integration.spec.ts
cd vendor/dsh-harness && pnpm run typecheck
```

`vendor/dsh-harness/packages/experimental/tool-ralph/tests/tool-ralph.spec.ts:151` covers the tool surface (terminal outcomes, truncation, failure retention, cancellation, pre-start rejections); `vendor/dsh-harness/packages/experimental/tool-ralph/tests/integration.spec.ts` boots the real composition through the Loader.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. It consumes `dsh-workflow-ptc` (engine), `dsh-subagent` (fresh providers), `dsh-tools` (tool registry, abort pre-dispatch), and `dsh-system-prompt`, and delegates every round to the fixed script so no branch is implemented below.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/tool-ralph`
<!-- study:end -->
