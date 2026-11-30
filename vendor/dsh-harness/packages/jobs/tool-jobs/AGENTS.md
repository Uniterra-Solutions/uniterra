# tool-jobs

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-tool-jobs` is the model's control surface over `ctx.jobs`: it registers `job_output`, `job_list`, and `job_kill`, attaches the controller that alone permits producers to start work, injects the "track every background job id" system-prompt section, and delivers the completion notices a caller did not already collect. A caller therefore gets three tool results — a consuming read with a `[status: …]` tail, a job list, a kill outcome — plus one side effect the caller never invoked: an in-session `user/message` notice injected into a busy owner's next step or opening a turn on an idle one.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin load (`apply`) | cordis plugin `tool-jobs` with `Config`; attaches controller and registers the three tools | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:240` |
| Tool `job_output` | `job_output({ job_id, wait?, timeout_ms? })` | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:432` |
| Tool `job_list` | `job_list({})` | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:547` |
| Tool `job_kill` | `job_kill({ job_id, reason? })` | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:569` |
| Completion notice (event) | subscription on `ctx.jobs.events` for `settled`, delivered as a `user/message` | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:413` |
| System prompt section | `tool:jobs` text at `TOOL_JOBS` order | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:316` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | immediate read (default of `job_output`) | result is `delta (+ result once) + [status: …]` returned now; the stream cursor advances | absence of `args.wait === true` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:474`); `wait` schema default `Defaults to false.` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:439`) | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:474` | `job_output {job_id}` on a running stream job | default; empty read renders `(no new output)` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:453`) |
| `B02` | bounded wait | call blocks until settlement or timeout, then returns the same read body; a `timeout_ms` above the cap is clamped | `args.wait === true` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:474`) and `Math.min(args.timeout_ms ?? waitDefault, waitCap)` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:506`) | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:474` | `job_output {job_id, wait:true, timeout_ms:900000}` blocks ≤600000 ms | config `waitTimeoutMs=30000`, `maxWaitTimeoutMs=600000` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:69`) |
| `B03` | wait released by user steer | wait ends early, job keeps running, status line gains `user steered`; withheld settlement is carried by this read | `agent === undefined \|\| !agent.inbox.nextStep.some(message => message.source.kind === 'user')` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:488`); release when a `user`-sourced message is queued | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:488` | user types in chat while `job_output {wait:true}` blocks | `[status: running, user steered]` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:536`); `suppressedSettlements.delete(id)` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:526`) |
| `B04` | caller aborts the wait | `AbortError` surfaces as a cancelled tool call; the job is not cancelled | `exec.signal.aborted` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:515`) | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:515` | step cancelled mid-wait | any other abort is rethrown as the registry's cancellation (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:511`) |
| `B05` | rejected `timeout_ms` | tool fails with `ToolArgsError`, no read consumed | `args.timeout_ms !== undefined && (!Number.isFinite(args.timeout_ms) \|\| args.timeout_ms <= 0)` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:460`) | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:460` | `job_output {job_id, wait:true, timeout_ms:0}` | empty `job_id` fails the same way (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:210`) |
| `B06` | pending notice withdrawn | held read is prepended to the tool result and the queued notice is removed from the owner's inbox | `notice !== undefined` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:528`) | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:528` | job settles, then the model calls `job_output` in the same turn | dedupes `B12`/`B13`; removal at `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:531` |
| `B07` | result truncated to producer cap | model-visible text is tail-bounded with `[output truncated]` (or head-bounded when policy replaced the rendering) | `maxBytes === undefined` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:294`); false side = a cap is present | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:294` | 200 KB read from a bash job that sets `outputLimitBytes` | default (no cap) is pass-through; cap captured before policy (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:286`) |
| `B08` | empty `job_list` | `(no background jobs)` | `jobs.length === 0` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:557`) | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:557` | agent that started nothing | |
| `B09` | `job_list` lines (default) | one `<id> [<kind>] <status> — <label>` line per job, scoped to the calling session | absence of `jobs.length === 0` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:557`); scope predicate `job.owner === undefined \|\| job.owner.id === caller` (`vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:323`) | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:559` | one running `bash` job | `cross:` `jobs-local` owns the scope; local call passes `exec.agent?.id` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:563`) |
| `B10` | kill of a settled job | `outcome: already-finished`, render `job <id> had already finished [status: …]`, no notice suppressed | `result === 'already-finished'` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:607`) | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:607` | `job_kill` on a completed job | `cross:` `jobs.kill` returns it for settled work (`vendor/dsh-harness/packages/jobs/jobs/src/index.ts:162`) |
| `B11` | kill of a live job (default) | `outcome: cancellation-requested`, render `requested cancellation of job <id>`; that job's settlement notice is suppressed | `result === 'requested'` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:603`) | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:603` | `job_kill` on a running job | the tool result is the model's delivery; `killedByModel` set |
| `B12` | notice inlined | the `user/message` notice carries the unread output and final result itself | `bytes <= maxBytes && bytes <= (job.outputLimitBytes ?? Infinity)` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:157`) and `inlineBytes > 0 && event.job.output.total <= inlineBytes` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:380`) | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:157` | job whose unread output is 40 bytes | `inlineOutputBytes=2048` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:73`); `0` never inlines |
| `B13` | notice without payload (default) | notice ends `. Read its output with job_output.`; output waits in the registry for `job_output` | absence of `bytes <= maxBytes && bytes <= (job.outputLimitBytes ?? Infinity)` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:157`) | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:157` | job with 100 KB output settles | default notice form; bounded to keep id and action (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:166`) |
| `B14` | idle owner woken | the notice opens a new turn (`followup`) instead of waiting in the next-step inbox | `delivery === 'wakeup' && owner.status === 'idle'` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:398`); budget `spent < wakeBudget` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:404`) | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:398` | idle agent, its job settles | `completionDelivery=wakeup` default; `maxConsecutiveWakes` unset = unbounded (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:399`); otherwise `inject` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:410`) |
| `B15` | settlement not announced | no notice at all: the model already has the completion from a tool result or a released wait | `killedByModel.delete(event.job.id) \|\| event.awaited` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:424`) | `vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:424` | `job_output {wait:true}` collected the settlement | also skips `cause === 'teardown'` and unowned jobs (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:371`), and `removed` drops a pending notice (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:414`) |

## Selection paths

```mermaid
flowchart TD
  E1(["job_output"])
  E2(["job_list()"])
  E3(["job_kill(job_id, reason?)"])
  P1{"args.wait === true<br/>vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:474"}
  P2{"args.timeout_ms !== undefined && (!Number.isFinite(args.timeout_ms) || args.timeout_ms <= 0)<br/>vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:460"}
  P3{"agent === undefined || !agent.inbox.nextStep.some(message => message.source.kind === 'user')<br/>vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:488"}
  P4{"exec.signal.aborted<br/>vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:515"}
  P5{"notice !== undefined<br/>vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:528"}
  P6{"maxBytes === undefined<br/>vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:294"}
  P7{"result === 'already-finished'<br/>vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:607"}
  P8{"jobs.length === 0<br/>vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:557"}
  B01["B01 immediate read (default)"]
  B02["B02 bounded wait"]
  B03["B03 wait released by user steer"]
  B04["B04 caller aborts the wait"]
  B05["B05 rejected timeout_ms"]
  B06["B06 pending notice withdrawn"]
  B07["B07 result truncated to producer cap"]
  PASS1(["pass-through: no truncation marker"])
  B08["B08 empty job_list"]
  B09["B09 job_list lines (default)"]
  B10["B10 kill of a settled job"]
  B11["B11 kill of a live job (default)"]
  E1 --> P1
  P1 -- "yes" --> P2
  P1 -- "no" --> B01
  P2 -- "yes" --> B05
  P2 -- "no" --> P3
  P3 -- "returns early, wait keeps running" --> B02
  P3 -- "user message queued" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> B03
  B01 --> P5
  B02 --> P5
  B03 --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  B06 --> P6
  P6 -- "false: cap present" --> B07
  P6 -- "true: no cap" --> PASS1
  E2 --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> B09
  E3 --> P7
  P7 -- "yes" --> B10
  P7 -- "no" --> B11
```

```mermaid
flowchart TD
  E4(["settled event on ctx.jobs.events"])
  P9{"killedByModel.delete(event.job.id) || event.awaited<br/>vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:424"}
  P12{"inlineBytes > 0 && event.job.output.total <= inlineBytes<br/>vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:380"}
  P13{"bytes <= maxBytes && bytes <= (job.outputLimitBytes ?? Infinity)<br/>vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:157"}
  P10{"delivery === 'wakeup' && owner.status === 'idle'<br/>vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:398"}
  P11{"spent < wakeBudget<br/>vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:404"}
  B12["B12 notice inlined"]
  B13["B13 notice without payload (default)"]
  B14["B14 idle owner woken"]
  B15["B15 settlement not announced"]
  INJ(["inject into next-step inbox"])
  E4 --> P9
  P9 -- "yes" --> B15
  P9 -- "no" --> P12
  P12 -- "yes" --> P13
  P12 -- "no" --> B13
  P13 -- "yes" --> B12
  P13 -- "no" --> B13
  B12 --> P10
  B13 --> P10
  P10 -- "yes" --> P11
  P10 -- "no" --> INJ
  P11 -- "yes" --> B14
  P11 -- "no" --> INJ
```

## Invariants and traps

- The controller is attached before the tools are registered — `ctx.jobs.attachController('tool-jobs')` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:313`). A composition without this plugin cannot start background work at all, so "job never started" is a load-order fault, not a producer bug.
- `waitTimeoutMs > maxWaitTimeoutMs` throws at load (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:251`), as does a non-integer `maxConsecutiveWakes` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:256`). Both are load-time failures, not per-call clamps.
- A notice is entered in `pending` *before* it is delivered (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:395`), so the `session/event` listener (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:281`) can find and downgrade it once it is logged. Reordering these two statements makes a logged inline notice keep its held read forever.
- Every released-read claim must be closed in `finally` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:541`); a missed release leaves the withheld settlement in `suppressedSettlements` until reload, and the model never sees the completion.
- The held read lives only in plugin memory (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:228`); the registry has already handed that read out, so a plugin reload in between makes the later `job_output` report `(no new output)` — not enforced, documented in the README's limitations.
- `inlineBytes > 0` is what permits taking the consuming read at settlement (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:380`); with `inlineOutputBytes: 0` the read stays in the registry and every notice is the pointer form.
- The `tools/pre-execute` listener is a waterfall and must call `next()` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:289`); returning without it short-circuits policy for every tool in the process, not just these three.
- Split-preserving truncation depends on the canonical rendering being byte-identical to `\`${content}${suffix}\`` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:302`). Editing the `job_output` output renderer (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:455`) without touching this comparison silently degrades every bounded read to one head-anchored text block.
- Model-visible implies logged: a notice is a `user/message` with `source.kind === 'tool-jobs'` (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:389`), and withdrawal matches on that logged message id (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:279`). A notice delivered by any other source kind would be invisible to both the pending cleanup and the withdrawal.
- `spentWakes` is keyed by the exact `Agent` object (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:250`), so a same-session agent replacement starts with a full budget; only `agent/inbox/claimed` for a `user`-sourced message resets it (`vendor/dsh-harness/packages/jobs/tool-jobs/src/index.ts:273`).

## Verify

```
cd vendor/dsh-harness && pnpm vitest run packages/jobs/tool-jobs/tests/tool-jobs.spec.ts
cd vendor/dsh-harness && pnpm vitest run packages/jobs/tool-jobs/tests/steer-wait.spec.ts
```

## Nested package roots

None — this directory is a leaf; `src/render.ts` is a same-package module, not a separate unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/jobs/tool-jobs`
<!-- study:end -->
