# jobs-local

<!-- study:begin -->
## Scope

The process-local provider behind `ctx.jobs`: a caller that starts a job gets back a `JobId` and thereafter a
fresh projection (status, progress, retained output totals) per read, a bounded in-memory output ring with
absolute byte offsets, per-owner admission and isolation, synchronous lifecycle events through
`ctx.jobs.events`, and teardown that cancels and settles everything the owner or the service held. Nothing is
persisted and nothing is resumed: only `job/registered` and `job/settled` land in the owner's Session, so a
process restart loses live jobs and unread output while the Session log keeps the lifecycle facts.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis service provider `LocalJobRegistry` (default export) | `- name: '@deepseek-ai/dsh-jobs-local'` in `cordis.yml` registers `ctx.jobs` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:728` |
| Config schema | `maxConcurrentJobsPerOwner`, `retainBytes`, `settledRetainBytes`, `pumpPollMs` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:138` |
| `ctx.jobs.start(spec)` | `start({ kind, label, run, owner?, output?, toolCall?, outputLimitBytes? })` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:214` |
| `ctx.jobs.list(caller?)` | `list(sessionId)` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:321` |
| `ctx.jobs.get(id, caller?)` | `get(jobId, sessionId)` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:327` |
| `ctx.jobs.read(id, caller?)` | `read(jobId, sessionId)` — consumes the model cursor | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:331` |
| `ctx.jobs.readAt(id, from, caller?)` | `readAt(jobId, offset, sessionId)` — cursor-free | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:335` |
| `ctx.jobs.kill(id, caller?, reason?)` | `kill(jobId, sessionId, 'cancelled by the user')` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:343` |
| `ctx.jobs.wait(id, timeoutMs, caller?, signal?)` | `wait(jobId, 30000, sessionId, signal)` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:347` |
| `ctx.jobs.remove(id, caller?)` | `remove(jobId, sessionId)` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:351` |
| `ctx.jobs.attachController(name)` | `attachController('dsh-tool-jobs')` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:357` |
| `ctx.jobs.events.subscribe(filter, listener)` | `subscribe({ owners: 'scope' }, listener)` | `vendor/dsh-harness/packages/jobs/jobs-local/src/events.ts:62` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | controller gate on `start()` | `JobError` code `JOB_CONTROLLER_UNAVAILABLE`, message names `@deepseek-ai/dsh-tool-jobs`; no id returned, producer never runs | `if (!this.servesOwner(owner))` (any attached controller serves: `if (!this.layers.global.controllers.isEmpty())` at `...src/index.ts:394`) | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:216` | composition loads `dsh-jobs-local` but not `dsh-tool-jobs`, then any `start()` | default: a reachable controller exists, so `start()` proceeds |
| `B02` | ownerless registration | view omits `owner`, no `job/registered` Session event, every caller may read/list it, and it shares one service-level capacity bucket | `if (session === undefined) return undefined` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:373` | `start({ kind: 'bash', label: 'build', run })` with no `owner` | default when `spec.owner` is omitted; unowned jobs pass the same `B01`/`B04` gates with `owner === undefined` |
| `B03` | owner not live | `JobError` code `JOB_OWNER_NOT_LIVE`; nothing registered | `if (owner === undefined)` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:379` | `start({ ..., owner: 'session-that-ended' })` | cross: `@deepseek-ai/dsh-agent` registry lookup at `...src/index.ts:378`; a missing registry instead throws `JOB_OWNER_REGISTRY_UNAVAILABLE` at `...src/index.ts:376` |
| `B04` | per-owner capacity | `JobError` code `JOB_LIMIT_REACHED` before the producer runs; no id, no slot consumed | `if (active >= this.maxConcurrentJobsPerOwner)` — config `maxConcurrentJobsPerOwner` default `10` (`...src/index.ts:143`) | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:231` | the 11th `running`/`stopping` job for one owner | counts only `running` and `stopping` (`...src/index.ts:403`); terminal history is free; default under the limit registers |
| `B05` | spec validation | plain `Error` naming the offending field; nothing registered, no id | `if (spec.kind.length === 0) throw new Error('invalid job kind: expected a non-empty string')` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:222` | `start({ kind: '', label: 'x', run })` | same shape for `label` (`...src/index.ts:223`) and `outputLimitBytes` (`...src/index.ts:224`); these are `Error`, not `JobError` |
| `B06` | pull-source pump | the ring fills without producer `append`; `get().output.spillPaths` appears; a final drain lands before `settled` | `if (spec.output !== undefined && spec.output.length > 0)` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:303` | `start({ ..., output: [{ read }] })` over a `bash` job's log file | default: no `output` array → no pump, producer-only ring; poll interval `pumpPollMs` default `150` (`...src/index.ts:43`) |
| `B07` | unknown id | `JobError` code `JOB_NOT_FOUND` from `get`/`read`/`readAt`/`kill`/`wait`/`remove` | `if (job === undefined)` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:411` | `get(id)` after the job was removed from the visible set | default for a stale or never-issued id |
| `B08` | foreign-session fence | `JobError` code `JOB_FOREIGN_SESSION`; the record is untouched | `if (job.owner !== undefined && job.owner.id !== caller)` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:422` | job started by session A, then `get(id, sessionB)` | default: an unowned job is open to any caller, and a caller-less call (`caller === undefined`) is foreign to every owned job |
| `B09` | `list()` isolation | returns the caller's own jobs plus every unowned job; other sessions' jobs are absent | `.filter(job => job.owner === undefined \|\| job.owner.id === caller)` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:323` | `list(sessionA)` while a job owned by B and one unowned job exist | caller-less `list()` returns only unowned jobs |
| `B10` | kill on a finished job | returns the literal `'already-finished'`; no cancel call, no `stopping` or `settled` event, `detail` unchanged | `if (isTerminal(job.status)) return 'already-finished'` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:496` | `kill(id)` twice on a completed job | default for a live job returns `'requested'`, sets `stopping`, emits `stopping`, records cause `kill` and the last `reason` (`...src/index.ts:499`–`...src/index.ts:503`) |
| `B11` | wait deadline vs caller abort | a deadline expiry resolves with the current view (job still running); an aborted caller signal rejects with an `Error` named `AbortError` | `if (timeoutOf(d.signal, TASK_WAIT_TIMEOUT) !== undefined)` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:528` | `wait(id, 5, sessionId, AbortSignal.timeout(1))` | default: settlement first resolves with the terminal view; a terminal job never arms a deadline (`if (!isTerminal(job.status))` at `...src/index.ts:511`); a non-positive `timeoutMs` throws (`...src/index.ts:508`) |
| `B12` | one-shot `result` | the first terminal `read()` carries `result`; later reads and every `readAt()` omit it | `const result = isTerminal(job.status) && !job.resultDelivered ? job.result : undefined` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:484` | `read(id)` twice after settlement: only the first has `result` | `read` advances `modelCursor` to `ring.total` (`...src/index.ts:483`); `readAt` never moves it |
| `B13` | pump chunk decoration | the chunk lands labelled with `channel` and/or `gapBefore: true` when the source is labelled or the read was lossy | `if (source.channel === undefined && !read.lossy)` | `vendor/dsh-harness/packages/jobs/jobs-local/src/pump.ts:70` | stderr source whose `read()` returns `lossy: true` | default: unlabelled non-lossy text appends bare (`...src/pump.ts:71`); `sink.spill(index, read.spillPath)` reports every read, including withdrawal (`...src/pump.ts:68`) |
| `B14` | oversized single chunk | the chunk is rewritten to its UTF-8-safe tail with `gapBefore: true`, its `at` advances, and readers below it get `lossy: true` | `if (single !== undefined && single.bytes > cap)` | `vendor/dsh-harness/packages/jobs/jobs-local/src/ring.ts:84` | `retainBytes: 4`, producer appends `'abcdefgh'` → chunk `{ at: 4, text: 'efgh', gapBefore: true }` | default: whole head chunks are evicted until the ring fits (`...src/ring.ts:77`), so `earliest` only advances |
| `B15` | subscription filter dispatch | `{ owners: 'scope' }` files into the registering context's scope layer and hears only owners composed under it; any other filter lands in the process-wide set and hears every owner | `if ('owners' in filter && filter.owners === 'scope')` | `vendor/dsh-harness/packages/jobs/jobs-local/src/events.ts:64` | a preset-scoped plugin subscribing `{ owners: 'scope' }` never sees another preset's agent jobs | default unscoped; a `{ owner }` filter skips only when `ownerId !== undefined` (`...src/events.ts:85`), so unowned job events reach every subscription; scope layers are reached through `chainLayers(scope)` and the global layer explicitly (`...src/events.ts:88`) |

Excluded, because the caller observes nothing: the `ctx.logger.warn` sinks on a rejected producer `done`
(`...src/index.ts:299`), a late append to a settled job (`...src/index.ts:557`), a failed source guard first
read (`...src/index.ts:579`), contained listener throws (`...src/events.ts:99`), and session-record append
failures (`...src/index.ts:472`); plus the internal `while (this.store.has(id))` id-collision retry
(`...src/index.ts:243`) and `if (isTerminal(job.status)) return` first-wins guard in `settle`
(`...src/index.ts:615`), which only changes which of two already-decided outcomes is written.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.jobs.start(spec)"])
  P1{"if (session === undefined) return undefined<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:373"}
  P2{"if (owner === undefined)<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:379"}
  P3{"if (!this.servesOwner(owner))<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:216"}
  P4{"if (spec.kind.length === 0) throw new Error(...)<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:222"}
  P5{"if (active >= this.maxConcurrentJobsPerOwner)<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:231"}
  P6{"if (spec.output !== undefined && spec.output.length > 0)<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:303"}
  B01["B01 controller unavailable"]
  B02["B02 ownerless registration (default owner path)"]
  B03["B03 owner not live"]
  B04["B04 capacity reached"]
  B05["B05 spec validation"]
  B06["B06 pull-source pump created"]
  R1(["registered: JobId returned, producer-only ring"])
  E1 --> P1
  P1 -- "yes" --> B02
  P1 -- "no" --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  P3 -- "yes" --> B01
  P3 -- "no" --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> P5
  P5 -- "yes" --> B04
  P5 -- "no" --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> R1
```

```mermaid
flowchart TD
  E2(["ctx.jobs.get / read / readAt / kill / wait / remove (id, caller?)"])
  P7{"if (job === undefined)<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:411"}
  P8{"if (job.owner !== undefined && job.owner.id !== caller)<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:422"}
  B07["B07 unknown id"]
  B08["B08 foreign session"]
  E2 --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> K0{"if (isTerminal(job.status)) return 'already-finished'<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:496"}
  B10["B10 kill on finished job"]
  K0 -- "yes" --> B10
  K0 -- "no" --> R2(["returns 'requested'; status stopping; stopping emitted"])
  L0(["ctx.jobs.list(caller?)"])
  L0 --> B09["B09 list isolation filter<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:323"]
  W0(["ctx.jobs.wait(id, timeoutMs, caller?, signal?)"])
  W1{"if (!isTerminal(job.status))<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:511"}
  W2{"if (timeoutOf(d.signal, TASK_WAIT_TIMEOUT) !== undefined)<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:528"}
  W0 --> W1
  W1 -- "no" --> R3(["returns the current view immediately"])
  W1 -- "yes" --> W2
  W2 -- "yes" --> B11["B11 deadline resolves with the running view"]
  W2 -- "no" --> R4(["rejects Error named AbortError"])
  C0(["ctx.jobs.read(id, caller?)"])
  C1{"const result = isTerminal(job.status) && !job.resultDelivered ? job.result : undefined<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:484"}
  C0 --> C1
  C1 -- "yes" --> B12["B12 one-shot result delivered"]
  C1 -- "no" --> R5(["chunks only; no result field"])
  S0(["ctx.jobs.events.subscribe(filter, listener)"])
  S1{"if ('owners' in filter && filter.owners === 'scope')<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/events.ts:64"}
  S0 --> S1
  S1 -- "yes" --> B15["B15 owner-scoped delivery"]
  S1 -- "no" --> R6(["process-wide delivery; { owner } skips a mismatch"])
  U0(["pull source read inside a running job"])
  U1{"if (source.channel === undefined && !read.lossy)<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/pump.ts:70"}
  U0 --> U1
  U1 -- "no" --> B13["B13 labelled and/or gap-marked chunk"]
  U1 -- "yes" --> R7(["plain append with text only"])
  G0(["any ring append or trim"])
  G1{"if (single !== undefined && single.bytes > cap)<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/ring.ts:84"}
  G0 --> G1
  G1 -- "yes" --> B14["B14 single-chunk UTF-8 tail kept"]
  G1 -- "no" --> R8(["whole head chunks evicted; earliest advances"])
```

## Invariants and traps

- Settlement trims to `Math.max(settledRetainBytes, ring.total - modelCursor)`, so a job that finishes before its
  first model read keeps every byte the live cap retained until that read trims it to the settled cap —
  enforced at `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:639`; the trim in the terminal read is
  `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:486`.
- Registration is the commit: `state.job = job` and `store.set` happen before `recordSessionEvent`, the
  `registered` event, and the pump (`vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:284`), so writes
  staged inside `spec.run()` are already in the ring and signal no observer.
- The `registered` event precedes the pump's synchronous first drain, so a job's first event is always
  `registered` (`vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:291`); the pump is only started after
  (`vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:304`).
- Settlement is first-wins and orders: record Session event, trim, release waiters, `markSettled`, emit
  `settled`, emit the final `output` (`vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:631`–`...src/index.ts:647`).
  A late producer append after that is silently dropped by the pump and only warned for a producer
  (`vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:556`).
- `kill()` calls `job.cancel(reason)` before mutating state (`vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:498`),
  so a throwing cancel leaves status untouched; teardown instead force-fails the record and reports a possible
  orphan (`vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:722`).
- A throwing pull-source `read()` is contained: the source reads as exhausted from then on and the job settles on
  what the ring holds (`vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:574`).
- `settled.awaited` is true only when the settlement released a live wait; a timed-out or aborted wait has
  already left the set (`vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:644`).
- A listener throw is contained and never blocks the other listeners of the same event
  (`vendor/dsh-harness/packages/jobs/jobs-local/src/events.ts:98`).
- Global-layer scoped subscriptions are dispatched explicitly (`vendor/dsh-harness/packages/jobs/jobs-local/src/events.ts:88`);
  `chainLayers(undefined)` yields no layers, which is what keeps an unowned event from being delivered twice.
- Ring offsets are absolute and never reassigned; eviction only advances `earliest`, and a single oversized
  chunk keeps its tail with a `gapBefore` marker (`vendor/dsh-harness/packages/jobs/jobs-local/src/ring.ts:89`).
- `remove()` requires a terminal status and throws a plain `Error` otherwise
  (`vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:353`); removal emits `removed` from `drop`
  (`vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:677`), which is the only visible-set change no
  per-job record carries.
- Not enforced: a producer whose `cancel` returns without settling `done` stalls teardown while holding one
  capacity slot; a cancelled job whose `settled` never resolves is indistinguishable from a slow stop.

## Verify

```
pnpm vitest run packages/jobs/jobs-local
pnpm vitest run packages/jobs/jobs-local/tests/jobs.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/*.json` holds only the plugin
title, and `tests/` is a suite, not a package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/jobs/jobs-local`
<!-- study:end -->
