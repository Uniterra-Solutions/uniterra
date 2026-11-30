# @deepseek-ai/dsh-tool-workflow

<!-- study:begin -->
## Scope

Registers the model-facing `workflow` tool and owns its run lifecycle, not the script engine. A caller that invokes it either blocks until the JavaScript orchestration script settles and receives `{ kind: 'foreground', runId, agentsStarted, result }`, or — with `run_in_background: true` — receives `{ kind: 'background', jobId, runId }` immediately while the run's progress streams into an owned `ctx.jobs` job and its return value arrives with the completion notice. Everything else the caller can observe is derived here: the successful value, the `isError` text for a cancelled/errored/invalid run, the `maxResultChars` truncation notice, and the durable `tool-workflow/*` events written into the calling Session. Script parsing, meta validation, caps, sandboxing, and cancellation inside the script belong to `ctx.workflowEngine` (`@deepseek-ai/dsh-workflow` / `-ptc`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Model tool (name from config `toolName`, default `workflow`) | tool call `{ "script": "...", "meta": { "name": "audit", "description": "..." }, "args": {...}, "run_in_background": true }` | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:409` |
| Plugin composition `apply(ctx, config)` | `ctx.plugin(toolWorkflow, { toolName, maxResultChars, enableRunInBackground })` | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:318` |
| Background job, `kind: 'workflow'` | `ctx.jobs.readAt(jobId, 0, ownerId)`, `job_output`, `job_kill` | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:276` |
| Durable Session events `tool-workflow/run-start` / `agent-start` / `agent-end` / `run-end` | session-log replay of the calling Session | `vendor/dsh-harness/packages/workflow/tool-workflow/src/types.ts:41` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | background dispatch | tool returns at once with `{ kind: 'background', jobId, runId }` and the text `workflow "<name>" started in the background as job <id>`; a `kind: 'workflow'` job owned by `exec.agent` exists and streams progress | `args.run_in_background === true` (`run_in_background` optional, no default; renderer at `.../src/index.ts:404`) | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:417` | `{ "script": "...", "meta": {"name":"audit","description":"d"}, "run_in_background": true }` | strict `=== true`: `false` takes B02. Run gets no tool-step signal — the job owns cancellation (`.../src/index.ts:285`, `:310`) |
| `B02` | foreground (default) | tool call blocks, awaits `run.result`, returns `{ kind: 'foreground', runId, agentsStarted, result }` and renders `workflow "<name>" completed (N agent(s)).` plus the JSON value | `args.run_in_background === true` is false — `run_in_background` absent or `false` | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:417` | `{ "script": "return 1", "meta": {"name":"audit","description":"d"} }` | default; run also receives `signal: exec.signal` (`:441`) |
| `B03` | background disabled, call rejected | `isError` with `run_in_background is disabled for this tool`; the engine never starts, no job appears | `!enableRunInBackground` (config `enableRunInBackground: z.boolean().default(true)`, `.../src/index.ts:62`) | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:418` | composition `{ enableRunInBackground: false }` plus `run_in_background: true` | checked inside B01, so it wins over the foreground default: a hand-written call still reaches the reject even though B04 hides the field |
| `B04` | background control hidden | `run_in_background` is absent from the registered tool's parameter schema, so the model cannot see or emit it | `...enableRunInBackground ? {` | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:371` | `ctx.tools.get('workflow')!.parameters` contains no `run_in_background` when the composition sets `enableRunInBackground: false` | same config key as B03; adjacent on purpose |
| `B05` | no calling agent | `isError` with `workflow tool requires a calling agent (exec.agent was undefined)`; nothing is started | `!parent` | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:411` | executor invoked with no `agent` (non-model caller) | fails loud instead of guessing a child parent (`:412-415`) |
| `B06` | no job registry | `isError` with `background jobs unavailable: load @deepseek-ai/dsh-jobs and @deepseek-ai/dsh-tool-jobs`; no job, no run | `jobs === undefined` | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:272` | `{ run_in_background: true }` in a composition without `dsh-jobs`/`dsh-tool-jobs` | `ctx.get('jobs')` is optional; the message names both missing pieces |
| `B07` | engine rejects the request | `isError` carrying the violation list (`META_INVALID` for a bad `meta`, `SCRIPT_PARSE` for a body that does not compile); in background mode no job is registered | `meta === undefined` (engine `META_INVALID`; `SCRIPT_PARSE` at `.../workflow-ptc/src/index.ts:136` via `assertBodyParses`) | `vendor/dsh-harness/packages/workflow/workflow-ptc/src/meta.ts:78` | `{ "script": "return 1", "meta": { "name": "x" } }` — `description` missing | cross: delegated to `@deepseek-ai/dsh-workflow`; local call sites `.../src/index.ts:436` (foreground) and `:285` (inside the job starter, so the throw precedes registration) |
| `B08` | run cancelled | `isError` with `workflow run was cancelled` or `workflow run was cancelled (<reason>)`; partial output is not reported | `case 'cancelled':` | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:201` | parent step aborted mid-flight → bridge calls `run.cancel('parent step aborted')`, tool error names that reason | cross: the abort bridge is `.../src/index.ts:450`; the reason text comes from the engine |
| `B09` | run failed | `isError` with `workflow run failed: <error>`, or `... unknown error` when the engine supplied none | `case 'error':` | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:203` | script throws `new Error('boom')` | cross: script-throw, fatal `WorkflowError`, and unserializable return all surface here as `stopReason: 'error'` |
| `B10` | rendered value truncated | result text ends with `… [truncated: N more characters]` instead of the full JSON | `rendered.length > maxChars` (config `maxResultChars: z.natural().min(1).default(50_000)`, `.../src/index.ts:61`) | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:242` | `{ maxResultChars: 40 }` with a 500-character return value | the returned `result` field is never clipped — only the model-facing text (`:402-407`) |
| `B11` | background job completed | job settles `status: 'completed'`, `detail` `"N agent(s)"`, and `result` = the rendered, possibly truncated text; the model reads it on first `job_output` after settlement | `case 'completed':` | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:221` | `return [{file:'a'}]` with `agentsStarted: 1` → detail `1 agent` | settlement order is dispose → mirror stop → recorder finish/abandon → outcome (`:293-307`) |
| `B12` | background job killed | job settles `status: 'killed'`; the registry merges the kill reason into the detail | `case 'cancelled':` | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:227` | `job_kill(jobId)` with no reason → `run.cancel('background workflow job killed')` | cancel reason default at `.../src/index.ts:310` |
| `B13` | background job failed | job settles `status: 'failed'`, `detail` = the script failure or `unknown error`; no `result` | `case 'error':` | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:229` | script throws inside a background run | distinct surface from B09: the job registry, not the tool result |
| `B14` | nested execution writes no durable record | no `tool-workflow/run-start` / `agent-*` / `run-end` events in the parent Session; the tool result and job lifecycle are unchanged | `exec.parent === undefined` | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:443` | a workflow tool call re-entered from a nested transport execution (`exec.parent` set) | background twin at `.../src/index.ts:426`; top-level calls do record |
| `B15` | tool name configured | the tool is registered and invoked as `<toolName>` and its prompt section is named `tool:<toolName>`; the description text is unchanged | `toolName: z.string().default('workflow')` | `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:60` | composition `{ toolName: 'fanout' }` → the model sees `fanout` | read once at `.../src/index.ts:321`; also names the prompt section at `:327` |

## Selection paths

```mermaid
flowchart TD
  E0(["ctx.plugin(toolWorkflow, config)"])
  C15{"`toolName: z.string().default('workflow')`<br/>vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:60"}
  C04{"`...enableRunInBackground ? {`<br/>vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:371"}
  B15["B15 tool name configured"]
  B04["B04 background control hidden"]
  E1(["model tool call: script + meta"])
  P05{"`!parent`<br/>vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:411"}
  B05["B05 no calling agent"]
  P01{"`args.run_in_background === true`<br/>vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:417"}
  P03{"`!enableRunInBackground`<br/>vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:418"}
  B03["B03 background disabled, call rejected"]
  P06{"`jobs === undefined`<br/>vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:272"}
  B06["B06 no job registry"]
  P14{"`exec.parent === undefined`<br/>vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:443"}
  B14["B14 nested execution writes no durable record"]
  P07{"`meta === undefined`<br/>vendor/dsh-harness/packages/workflow/workflow-ptc/src/meta.ts:78"}
  B07["B07 engine rejects the request"]
  F1{"`case 'completed':`<br/>vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:199"}
  F2{"`case 'cancelled':`<br/>vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:201"}
  F3{"`case 'error':`<br/>vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:203"}
  B08["B08 run cancelled"]
  B09["B09 run failed"]
  P10{"`rendered.length > maxChars`<br/>vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:242"}
  B10["B10 rendered value truncated"]
  B02["B02 foreground (default)"]
  J1{"`case 'completed':`<br/>vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:221"}
  J2{"`case 'cancelled':`<br/>vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:227"}
  J3{"`case 'error':`<br/>vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:229"}
  B11["B11 background job completed"]
  B12["B12 background job killed"]
  B13["B13 background job failed"]
  B01["B01 background dispatch"]

  E0 --> C15
  C15 --> B15
  E0 --> C04
  C04 --> B04
  E0 --> E1
  E1 --> P05
  P05 -- "true" --> B05
  P05 -- "false" --> P01
  P01 -- "true" --> P03
  P03 -- "true" --> B03
  P03 -- "false" --> P06
  P06 -- "true" --> B06
  P06 -- "false" --> P14
  P14 -- "false (nested)" --> B14
  P14 -- "true" --> B01
  P14 -. "job starter starts the run" .-> P07
  P07 -- "throws META_INVALID / SCRIPT_PARSE" --> B07
  P01 -- "false" --> P07
  P07 -- "run returned" --> F1
  F1 -- "completed" --> P10
  P10 -- "true" --> B10
  P10 -- "false" --> B02
  F1 -- "cancelled" --> F2
  F2 --> B08
  F1 -- "error" --> F3
  F3 --> B09
  P07 -. "background job settles" .-> J1
  P07 -. "background job settles" .-> J2
  P07 -. "background job settles" .-> J3
  J1 --> B11
  J2 --> B12
  J3 --> B13
```

## Invariants and traps

- Foreground cleanup is in `finally`, not on the success path: the abort listener is removed and `run.dispose()` is awaited before the tool result is returned, so a caller never observes a settled result while the run is still live — `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:468`–`:482`.
- The background `done` promise must never reject: a failed `run.dispose()` is warned and swallowed so the job still settles from the already-settled result — `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:298`–`:301`.
- Settlement order inside a background job is dispose, then `mirror.stop`, then `recorder.finish`/`abandon`, then the job outcome; finishing the record before disposal would close the run record before the engine synthesizes member endings — `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:293`–`:307`.
- Durable recording is contained, not guaranteed: one failed `session.append` logs a warning and removes the run from `active`, so every later event for that run is silently absent while the tool result is unaffected — `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:109`–`:112`. No row: the caller-visible result is unchanged.
- The `default:` arms of both stop-reason switches are unreachable for a current engine because `WorkflowStopReason` is the closed union `'completed' | 'cancelled' | 'error'` — `vendor/dsh-harness/packages/workflow/workflow/src/types.ts:63`; they exist to fail loudly on a future variant (`:205`–`:208`, `:231`–`:234`).
- Pre-abort dispatch is the tool runtime's decision, not this tool's: there is deliberately no pre-abort check on the background path (`:421`–`:425`), and an already-aborted `exec.signal` yields `tool call aborted before dispatch` before `execute` runs.
- A background run is started with no `signal` (`:285`) and owned by the job; adding a tool-step signal there would tie run lifetime to the tool step instead of to the registry kill/owner teardown.
- The returned `result` field is the raw script value; only the rendered text is capped, so a caller parsing JSON from the tool card must not assume `maxResultChars` bounded the value — `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:239`–`:246`.
- `tool-workflow/*` events are log-only for these four event types and are written after the run starts, so a record can never claim a run the engine did not publish — `vendor/dsh-harness/packages/workflow/tool-workflow/src/index.ts:140`–`:149`.

## Verify

Run from `vendor/dsh-harness`:

```
pnpm vitest run packages/workflow/tool-workflow/tests/tool-workflow.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The orchestration engine it delegates to lives in the sibling package `vendor/dsh-harness/packages/workflow/workflow-ptc/` (and the seam in `.../workflow/workflow/`), a separate unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/workflow/tool-workflow`
<!-- study:end -->
