# @deepseek-ai/dsh-api-job-controller

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-api-job-controller` turns `ctx.jobs` into what a browser can see and do with background jobs. The Host half owns the `ctx.jobController` service and the generated `job` Remote namespace: `job.list` streams the job set one session can see as whole-set frames, `job.follow` streams one job's retained output from an absolute byte offset and ends with its settled projection, and `job.kill` cancels a job on a human's behalf. The Client half installs `ctx.jobs`, a reference-counted service that keeps at most one roster stream per watched session and one observation stream per observed job, and accumulates the bounded output tail a job panel renders. Both streams are projections: they never advance the model's `job_output` cursor or consume its completion notice, and a human kill is not the model's own, so the owning agent's notice is still due. Nothing here is prompt, tool, or session-event state.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin (default export) | `cordis.yml` loads `@deepseek-ai/dsh-api-job-controller`; it injects `jobs` and `typert` and provides `ctx.jobController` plus the `job` Remote namespace | `vendor/dsh-harness/packages/api/job-controller/src/index.ts:43` |
| `job.list` Remote stream | `ctx.remote.job.list({ sessionId })` | `vendor/dsh-harness/packages/api/job-controller/src/index.ts:75` |
| `job.follow` Remote stream | `ctx.remote.job.follow({ sessionId?, jobId, from? })` | `vendor/dsh-harness/packages/api/job-controller/src/index.ts:90` |
| `job.kill` Remote command | `ctx.remote.job.kill({ sessionId, jobId })` | `vendor/dsh-harness/packages/api/job-controller/src/index.ts:109` |
| `JobController.Config` | `cordis.yml` keys `observeFlushMs`, `observeMaxFrameBytes` | `vendor/dsh-harness/packages/api/job-controller/src/index.ts:46` |
| Client plugin | `cordis.yml` loads `@deepseek-ai/dsh-api-job-controller/client`; `apply(ctx)` installs `ctx.jobs` | `vendor/dsh-harness/packages/api/job-controller/src/client/index.ts:31` |
| `ctx.jobs` service | `watchRows(sessionId)`, `observe(sessionId?, jobId)`, `kill(sessionId, id)`, `state` | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:93` |

The wire types (`JobListRequest`, `JobListFrame`, `JobFollowRequest`, `JobFollowFrame`, `JobKillRequest`, `JobKillValue`) are the `./types` export and carry no decisions; the client half re-exports them (`vendor/dsh-harness/packages/api/job-controller/src/client/index.ts:20`).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | whole-set frame on open | one `rows` frame carrying the session's whole visible set (its own jobs plus every unowned job) before any event; a reconnect's first frame is already the truth | `yield { type: 'rows', jobs: registry.list(request.sessionId) }` — no predicate on the open path | `vendor/dsh-harness/packages/api/job-controller/src/rows.ts:42` | `job.list({ sessionId: S })` where S owns 2 jobs and 1 unowned job runs | default |
| `B02` | lifecycle refresh frame | one whole-set `rows` frame after at most one coalescing window, for a commit that touches a visible job | `owner === undefined \|\| owner === request.sessionId` (yes arm) with `event.type === 'output'` false (`vendor/dsh-harness/packages/api/job-controller/src/rows.ts:37`); config `observeFlushMs=100` (`vendor/dsh-harness/packages/api/job-controller/src/index.ts:29`) | `vendor/dsh-harness/packages/api/job-controller/src/rows.ts:39` | a visible job settles, so the panel's row disappears | the frame is yielded after `sleep(options.flushMs, signal)` (`vendor/dsh-harness/packages/api/job-controller/src/rows.ts:46`) |
| `B03` | output-only commit | no frame; the roster stays quiet while a job only writes | `event.type === 'output'` (yes arm → `return`) | `vendor/dsh-harness/packages/api/job-controller/src/rows.ts:37` | a running job prints one line | a settled projection already carries the final byte count |
| `B04` | foreign job commit | no frame for a commit on a job owned by another session | `owner === undefined \|\| owner === request.sessionId` (no arm → no wake) | `vendor/dsh-harness/packages/api/job-controller/src/rows.ts:39` | another session's job settles | cross: `dsh-jobs` owns `JobView.owner` and the "caller's own plus unowned" rule |
| `B05` | invalid resume offset | the generation fails with `invalid observe offset: expected a non-negative safe integer, got …` before the `opened` anchor | `request.from !== undefined && (!Number.isSafeInteger(request.from) \|\| request.from < 0)` | `vendor/dsh-harness/packages/api/job-controller/src/observe.ts:47` | `follow({ jobId, from: -1 })` | a wire-boundary check: `from` is caller JSON, not a typed same-process value |
| `B06` | anchor on open, then quiet | one `opened` frame carrying the projection and the offset `output` continues from; every later pass with nothing to report yields no frame | `yield { type: 'opened', job, from: cursor }` — no predicate; `cursor` is the request's `from` when given, else the registry's earliest retained byte (`vendor/dsh-harness/packages/api/job-controller/src/observe.ts:69`) | `vendor/dsh-harness/packages/api/job-controller/src/observe.ts:70` | `follow({ jobId })` on a running job that printed nothing yet | default of the open path; `signal.throwIfAborted()` precedes it (`vendor/dsh-harness/packages/api/job-controller/src/observe.ts:50`, excluded below) |
| `B07` | removal closes with the removed projection | one `status` frame carrying the removed job's projection, then a normal close; no failed read of an unknown id | `removed !== undefined` — set by the `removed` event's projection (`vendor/dsh-harness/packages/api/job-controller/src/observe.ts:64`) | `vendor/dsh-harness/packages/api/job-controller/src/observe.ts:72` | the owner's teardown removes the job while a browser follows it | checked at the top of every pass, so it wins over the next `readAt` |
| `B08` | settled and drained | one `status` frame with the settled projection, then the generation ends normally | `isTerminal(job.status) && cursor >= job.output.total`; `isTerminal` = `status !== 'running' && status !== 'stopping'` (`vendor/dsh-harness/packages/api/job-controller/src/observe.ts:21`) | `vendor/dsh-harness/packages/api/job-controller/src/observe.ts:82` | a finished job whose last byte was already delivered | both halves must hold: a settled job still drains; cross: `dsh-jobs` owns `output.total` |
| `B09` | budget-crossing frame | a read ships an `output` frame as soon as its accumulated chunks reach the byte budget; one larger chunk ships whole | `batchBytes >= maxFrameBytes`; config `observeMaxFrameBytes=65536` (`vendor/dsh-harness/packages/api/job-controller/src/index.ts:32`) | `vendor/dsh-harness/packages/api/job-controller/src/observe.ts:108` | a 200 KiB read with the default budget → 4 frames, the fourth over budget | the test runs after the chunk is added, so the budget is soft; `lossy: true` rides the frame (`vendor/dsh-harness/packages/api/job-controller/src/observe.ts:117`) |
| `B10` | tail or lossy-only frame | the remainder below the budget ships as the read's final `output` frame; a lossy read with no bytes ships an empty frame carrying only `lossy: true` | `batch.length > 0 \|\| flaggedLossy` (yes arm) | `vendor/dsh-harness/packages/api/job-controller/src/observe.ts:124` | a 1 KiB read after an evicted head → one frame flagged `lossy` | without the `flaggedLossy` arm the client could not see the gap; cross: `dsh-jobs` owns the `lossy` value |
| `B11` | exactly filled read | no trailing frame when budget crossings consumed every chunk and no lossy flag is owed | `batch.length > 0 \|\| flaggedLossy` (no arm) | `vendor/dsh-harness/packages/api/job-controller/src/observe.ts:124` | a read of exactly 65536 bytes with the default budget | the last crossing already carried `next` |
| `B12` | unkillable job | rejects with `RemoteError('job/not-found')` carrying `sessionId` and `jobId`; no kill is attempted | `jobs.get(request.jobId, request.sessionId)` throws (catch arm at `vendor/dsh-harness/packages/api/job-controller/src/index.ts:114`) | `vendor/dsh-harness/packages/api/job-controller/src/index.ts:113` | `kill({ sessionId: A, jobId: <B's job> })` | unknown and foreign collapse to one code by design; cross: `dsh-jobs` owns the owner fence |
| `B13` | kill admitted | `{ outcome: 'requested' }` or `{ outcome: 'already-finished' }`, and the registry records the reason `cancelled by the user` | no predicate — the lookup returned, then `const outcome = jobs.kill(request.jobId, request.sessionId, 'cancelled by the user')` runs in the same synchronous span | `vendor/dsh-harness/packages/api/job-controller/src/index.ts:125` | `kill({ sessionId, jobId })` on a visible, still-running row | default; cross: `dsh-jobs` owns both outcome values; a producer-cancel throw propagates instead of becoming `job/not-found` |
| `B14` | flush window default | the coalescing window between a wake and the next rows or output read is 100 ms | `observeFlushMs: z.natural().min(1).default(DEFAULT_OBSERVE_FLUSH_MS)` | `vendor/dsh-harness/packages/api/job-controller/src/index.ts:47` | `cordis.yml` sets neither key | `DEFAULT_OBSERVE_FLUSH_MS = 100` (`vendor/dsh-harness/packages/api/job-controller/src/index.ts:29`); `0`, negatives and fractions are rejected at load |
| `B15` | frame budget default | each `output` frame is budgeted at 65536 UTF-8 bytes | `observeMaxFrameBytes: z.natural().min(1).default(DEFAULT_OBSERVE_MAX_FRAME_BYTES)` | `vendor/dsh-harness/packages/api/job-controller/src/index.ts:48` | `cordis.yml` sets neither key | `DEFAULT_OBSERVE_MAX_FRAME_BYTES = 64 * 1024` (`vendor/dsh-harness/packages/api/job-controller/src/index.ts:32`) |
| `B16` | second watcher shares | the second `watchRows(S)` opens no new `job.list` stream; it returns a release over the live one | `existing !== undefined && !existing.stopped` (yes arm) | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:153` | the session header and a job panel both call `watchRows(S)` | the no arm opens a fresh generation, replacing a stopped entry; the same `acquire` backs `observe` |
| `B17` | release with watchers left | the stream stays open and the rows stay; only the refcount drops | `entry.refs > 0` (yes arm) | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:174` | one of two watchers calls its release | a second release of the same handle is a no-op (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:171`, excluded) |
| `B18` | last release disposes and clears | the carrier is disposed, then the state leaves the snapshot: `rowsDropped(sessionId)` for a roster, `observeStopped(id)` for an observation | `entry.refs > 0` (no arm) | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:174` | the only watcher of S releases | the clear runs after the carrier closed and only while no successor re-acquired the key (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:181`) |
| `B19` | roster end after a frame | the carrier gets a `RemoteStreamCarrierError` and `RemoteStream` reopens the generation inside the same iteration, so the client's catch never runs and the session's rows stay current across the reconnect | `ended: accepted => accepted` (yes arm) | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:196` | a Host reload closes the roster generation after its first frame | `accepted` is set after `rowsReplaced` (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:208`); cross: `dsh-api-gateway/client` owns `RemoteStream`'s retry classification, which reopens at `vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:132-142` and throws only on a second consecutive loss (`vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:168`); verified by round 2: `vendor/dsh-harness/packages/api/job-controller/src/client/AGENTS.md` |
| `B20` | roster end before a frame | terminal `Error`, no retry; the generation is disposed and the rows stay absent until a new watcher acquires | `ended: accepted => accepted` (no arm) | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:196` | the stream is closed before its first `rows` frame | the same catch drops rows for a transport failure (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:214`) |
| `B21` | empty set stored as absent | the session's key is deleted from `snapshot.rows`; consumers read absence rather than an empty array | `jobs.length === 0` (yes arm) | `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:95` | the last visible job settles and is removed, so the next frame is `[]` | no notification when the key was already absent (`vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:96`, excluded) |
| `B22` | non-empty set stored | `snapshot.rows[String(sessionId)]` becomes that whole array | `jobs.length === 0` (no arm) | `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:95` | a frame with one running job | whole-set replacement, never a merge |
| `B23` | observation end after the anchor | the carrier gets a `RemoteStreamCarrierError` and `RemoteStream` reopens the generation inside the same iteration with `from = model.cursorOf(id)`; no failure is recorded on the view, which keeps its text and stays `streaming: true` until the re-anchored `opened` frame arrives | `ended: accepted => accepted` (yes arm) | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:241` | a Host reload mid-observation | `accepted` is set on the `opened` frame (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:254`); resumes from the last accepted `next` (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:228`); the carrier error is consumed by `B19`'s internal retry; verified by round 2: `vendor/dsh-harness/packages/api/job-controller/src/client/AGENTS.md` |
| `B24` | observation end before the anchor | terminal `Error`; the view records it and the generation is disposed | `ended: accepted => accepted` (no arm) | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:241` | `job.follow` rejects with `job/not-found` before any frame | the catch records the notice (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:269`) |
| `B25` | anchor installed | `snapshot.observed[id]` becomes a live view: accumulated text kept, `streaming: true`, `cursor` = `frame.from`, a previous `error` cleared | `frame.type === 'opened'` | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:254` | the first frame of a fresh observation | the only frame the client `accept()`s before the generation end is classified |
| `B26` | output appended | chunk text is appended to the bounded tail, `cursor` moves to `frame.next`, and `gapBefore` sticks once set | `frame.type === 'output'` | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:259` | an `output` frame with two stdout chunks | output frames are not `accept()`ed — only the anchor is the baseline |
| `B27` | settled | `streaming: false`, the text stays, and the generation closes without being classified as an interruption | `this.model.observeSettled(id)` — neither `frame.type === 'opened'` (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:254`) nor `frame.type === 'output'` (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:259`) held, so the frame is the `status` default | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:265` | the terminal `status` frame after the ring drained | the loop `break`s before the end classification, so a settlement never reports a carrier error |
| `B28` | failure recorded | the view keeps its text and gains `streaming: false` plus `error: String(error)` | `!entry.stopped` (yes arm) | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:269` | the carrier reports `job/not-found` after the panel opened | the no arm is the stop path; the releaser already dropped the view (excluded below) |
| `B29` | gap marked | `gapBefore: true` when the anchor starts past offset zero for a fresh view, before the registry's earliest, or a gap was already recorded | `(existing === undefined \|\| existing.view.text === '') && frame.from > 0` | `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:132` | a fresh observation of a job whose head was already evicted (`from` > 0) | `frame.from < frame.job.output.earliest` is the other disjunct (`vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:136`); a resume with text keeps its recorded gap state |
| `B30` | render tail cut | the text is cut to the last 128 KiB of UTF-16 code units and `gapBefore` becomes true | `text.length > RENDER_TAIL_LIMIT` | `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:155` | a job that printed 200 KiB to an open panel | `RENDER_TAIL_LIMIT = 128 * 1024` (`vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:16`); a surrogate pair at the cut is kept whole (`vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:159`) |
| `B31` | notice without a view | a view is created with empty text, `streaming: false`, `gapBefore: false`, the error string and no cursor, so the panel can show the failure | `state === undefined` (yes arm) | `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:188` | the click's `job.follow` rejects before any anchor | `cursor: undefined` lets a later successful anchor start at the oldest retained byte |

Excluded, because the caller cannot tell the arms apart:

- `signal.throwIfAborted()` (`vendor/dsh-harness/packages/api/job-controller/src/rows.ts:32`, `vendor/dsh-harness/packages/api/job-controller/src/observe.ts:50`) and `if (signal.aborted) return` (`vendor/dsh-harness/packages/api/job-controller/src/rows.ts:47`) — the caller's own cancellation; the carrier aborted, so no branch picks a different response.
- `if (this.dirty || signal.aborted)` and `if (this.resolve === finish)` (`vendor/dsh-harness/packages/api/job-controller/src/wake.ts:25`, `vendor/dsh-harness/packages/api/job-controller/src/wake.ts:33`) — wake-flag bookkeeping; it changes when a wait settles, not what is yielded.
- `if (this.snapshotDirty)` (`vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:71`) — internal snapshot cache; it preserves identity for React, the value is the same.
- `if (!this.rowsBySession.delete(key)) return` and `if (!this.observedStates.delete(String(id))) return` (`vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:96`, `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:208`) — skips a notification when nothing changed.
- `if (state === undefined) return` (`vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:151`, `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:176`) — cannot fire for a tracked id between anchor and stop, and both arms are identical for the caller.
- `last === undefined ? next : …` (`vendor/dsh-harness/packages/api/job-controller/src/observe.ts:111`) — `noUncheckedIndexedAccess` discharge under `v8 ignore`; unreachable.
- `if (released) return` (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:171`) — idempotent release; a double stop is outside the documented contract and would change no refcount.
- `if (!entry.stopped)` false arm (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:214`, `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:269`) — the stop path owns the clear; the guard prevents a second clear, not a caller-visible choice.
- `if (entries.has(key)) return` (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:181`) — race guard whose only observable outcome is B18's successor case; recorded under Invariants.

## Selection paths

One block for the Host `job` namespace (the `JobController` plugin registers all three methods and reads both config keys), one per Client entry point. The Host `follow` block draws the loop's decision strips rather than the call order; a pass runs removal check → read → frame shaping → terminal check → wait, and `B06` is the quiet outcome of any pass with nothing to report.

```mermaid
flowchart TD
  E1(["ctx.remote.job.list({ sessionId })"])
  E2(["ctx.remote.job.follow({ sessionId?, jobId, from? })"])
  E3(["ctx.remote.job.kill({ sessionId, jobId })"])
  E4(["cordis.yml: observeFlushMs, observeMaxFrameBytes"])
  P1{"event.type === 'output'<br/>vendor/dsh-harness/packages/api/job-controller/src/rows.ts:37"}
  P2{"owner === undefined || owner === request.sessionId<br/>vendor/dsh-harness/packages/api/job-controller/src/rows.ts:39"}
  P3{"request.from !== undefined && (!Number.isSafeInteger(request.from) || request.from < 0)<br/>vendor/dsh-harness/packages/api/job-controller/src/observe.ts:47"}
  P4{"removed !== undefined<br/>vendor/dsh-harness/packages/api/job-controller/src/observe.ts:72"}
  P5{"read.chunks.length > 0 || read.lossy<br/>vendor/dsh-harness/packages/api/job-controller/src/observe.ts:77"}
  P6{"batchBytes >= maxFrameBytes<br/>vendor/dsh-harness/packages/api/job-controller/src/observe.ts:108"}
  P7{"batch.length > 0 || flaggedLossy<br/>vendor/dsh-harness/packages/api/job-controller/src/observe.ts:124"}
  P8{"isTerminal(job.status) && cursor >= job.output.total<br/>vendor/dsh-harness/packages/api/job-controller/src/observe.ts:82"}
  P9{"jobs.get(request.jobId, request.sessionId) throws<br/>vendor/dsh-harness/packages/api/job-controller/src/index.ts:113"}
  B01["B01 whole-set rows frame on open"]
  B02["B02 lifecycle refresh frame"]
  B03["B03 output-only commit: no frame"]
  B04["B04 foreign job commit: no frame"]
  B05["B05 invalid resume offset rejected"]
  B06["B06 opened anchor, then quiet"]
  B07["B07 removal: terminal removed projection"]
  B08["B08 settled and drained: terminal status"]
  B09["B09 budget-crossing output frame"]
  B10["B10 tail or lossy-only frame"]
  B11["B11 exactly filled: no tail frame"]
  B12["B12 job/not-found rejection"]
  B13["B13 kill admitted: requested or already-finished"]
  B14["B14 observeFlushMs = 100"]
  B15["B15 observeMaxFrameBytes = 65536"]

  E1 -- "on open" --> B01
  E1 --> P1
  P1 -- "yes: an output append" --> B03
  P1 -- "no: a lifecycle commit" --> P2
  P2 -- "yes: a visible job" --> B02
  P2 -- "no: another session's job" --> B04
  E2 --> P3
  P3 -- "yes" --> B05
  P3 -- "no" --> B06
  E2 -- "each pass" --> P4
  P4 -- "yes" --> B07
  P4 -- "no" --> P5
  P5 -- "yes: bytes or a lossy read" --> P6
  P5 -- "no: nothing new" --> P8
  P6 -- "yes: the budget is met" --> B09
  P6 -- "no: the chunk list ends" --> P7
  P7 -- "yes: remainder or lossy-only" --> B10
  P7 -- "no: exactly filled" --> B11
  P8 -- "yes: settled and drained" --> B08
  P8 -- "no: still running" --> B06
  E3 --> P9
  P9 -- "yes" --> B12
  P9 -- "no: the lookup returned" --> B13
  E4 -- "unset: default 100" --> B14
  E4 -- "unset: default 65536" --> B15
```

`ctx.jobs.observe` shares `acquire`/`releaser` with `watchRows`, so `B16`, `B17` and `B18` are drawn once here and the observation block starts at the generation it opens; every frame a roster generation delivers passes the storage strip, and the generation's end passes the `ended` strip.

```mermaid
flowchart TD
  E5(["ctx.jobs.watchRows(sessionId)"])
  E6(["the returned stop()"])
  P12{"existing !== undefined && !existing.stopped<br/>vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:153"}
  P13{"ended: accepted => accepted<br/>vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:196"}
  P14{"jobs.length === 0<br/>vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:95"}
  P15{"entry.refs > 0<br/>vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:174"}
  B16["B16 second watcher shares the roster stream"]
  B17["B17 release with watchers left"]
  B18["B18 last release disposes and clears"]
  B19["B19 roster end after a frame: retryable"]
  B20["B20 roster end before a frame: terminal"]
  B21["B21 empty set stored as an absent key"]
  B22["B22 non-empty set stored under the key"]

  E5 -- "acquire" --> P12
  P12 -- "yes" --> B16
  P12 -- "no: open one generation" --> P13
  P13 -- "yes: a frame was accepted" --> B19
  P13 -- "no: no frame accepted" --> B20
  E5 -- "each accepted rows frame" --> P14
  P14 -- "yes" --> B21
  P14 -- "no" --> B22
  E6 -- "release" --> P15
  P15 -- "yes" --> B17
  P15 -- "no: last release" --> B18
```

The false arm of `if (!entry.stopped)` (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:269`) is the stop path and is excluded, so that predicate keeps one drawn outcome.

```mermaid
flowchart TD
  E7(["ctx.jobs.observe(sessionId, id)"])
  P16{"ended: accepted => accepted<br/>vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:241"}
  P17{"frame.type === 'opened'<br/>vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:254"}
  P18{"(existing === undefined || existing.view.text === '') && frame.from > 0<br/>vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:132"}
  P19{"frame.type === 'output'<br/>vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:259"}
  P20{"text.length > RENDER_TAIL_LIMIT<br/>vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:155"}
  P21{"!entry.stopped<br/>vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:269"}
  P22{"state === undefined<br/>vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:188"}
  B23["B23 end after the anchor: retryable, resumes from the cursor"]
  B24["B24 end before the anchor: terminal"]
  B25["B25 opened anchor: live view, cursor from"]
  B26["B26 output appended to the bounded tail"]
  B27["B27 status settles and closes the generation"]
  B28["B28 failure recorded on the view"]
  B29["B29 gap marked before the text"]
  B30["B30 render tail cut at 128 KiB"]
  B31["B31 pre-anchor failure still shows a notice"]

  E7 -- "generation end" --> P16
  P16 -- "yes: a frame was accepted" --> B23
  P16 -- "no: nothing accepted" --> B24
  E7 -- "each frame" --> P17
  P17 -- "yes" --> P18
  P18 -- "yes: fresh view past zero" --> B29
  P18 -- "no" --> B25
  P17 -- "no" --> P19
  P19 -- "yes" --> P20
  P20 -- "yes: over the bound" --> B30
  P20 -- "no" --> B26
  P19 -- "no: the status default" --> B27
  E7 -- "stream throws" --> P21
  P21 -- "yes: the view is live" --> P22
  P22 -- "yes: no anchor yet" --> B31
  P22 -- "no: anchored view" --> B28
```

## Invariants and traps

- Both streams are projections: `list` and `readAt` receive `request.sessionId` as the fenced caller and the consuming `read` is never called, so the model's `job_output` cursor and notice state never observe a browser read — `vendor/dsh-harness/packages/api/job-controller/src/observe.ts:76`, `vendor/dsh-harness/packages/api/job-controller/src/rows.ts:42`.
- Subscribe before the first read, so a commit between the read and the wait cannot be lost — `vendor/dsh-harness/packages/api/job-controller/src/rows.ts:36`, `vendor/dsh-harness/packages/api/job-controller/src/observe.ts:61`.
- Kill's lookup and kill share one synchronous span, and the catch wraps only `get`, so a producer-cancel throw propagates instead of masquerading as `job/not-found` — `vendor/dsh-harness/packages/api/job-controller/src/index.ts:113`, `vendor/dsh-harness/packages/api/job-controller/src/index.ts:114`, `vendor/dsh-harness/packages/api/job-controller/src/index.ts:122`.
- A removal announced mid-generation is checked before the next read, so the removed projection wins over a read of an id the registry no longer has — `vendor/dsh-harness/packages/api/job-controller/src/observe.ts:72`.
- `batchBytes >= maxFrameBytes` is tested after the chunk is added, so the budget is soft: one larger chunk ships whole and the registry's retention cap is the hard bound — `vendor/dsh-harness/packages/api/job-controller/src/observe.ts:108`.
- The release closure binds the entry it was minted for, never the map's current occupant: a later acquire on the same key may have replaced a stopped entry — `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:168`, `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:175`.
- A stale clear must not blank a model that a re-acquire refilled inside the dispose round-trip — `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:181`.
- The client plugin resolves `remote` and `remote.job` during `apply`, not inside `open`, because stream (re)opens run on caller stacks — `vendor/dsh-harness/packages/api/job-controller/src/client/index.ts:33`.
- The render tail never splits a surrogate pair — `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:159`.
- Disposal awaits every carrier, so a successor plugin instance cannot overlap a predecessor's iterators — `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:119`.
- A missing required face is a load-time failure, not a degraded stream: the Host service injects `jobs` and `typert` (`vendor/dsh-harness/packages/api/job-controller/src/index.ts:44`), the client plugin injects `remote` and `remote.job` (`vendor/dsh-harness/packages/api/job-controller/src/client/index.ts:25`).
- A re-anchor clears a previous observation error because `observeOpened` builds a fresh view without `error` — `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:133`.
- Cross ownership: `dsh-jobs` owns the registry's fencing, `output.earliest`/`output.total`, the `lossy` flag, the `removed` event and both kill outcomes; `dsh-api-gateway/client` owns `RemoteStream`'s retry classification and `RemoteStreamCarrierError`. This file records only the boundary.

## Verify

```
pnpm vitest run packages/api/job-controller
pnpm run typecheck
```

Run from `vendor/dsh-harness`; the four specs are `rows.host.spec.ts` (roster frames), `observe.host.spec.ts` (offset, coalescing, terminal frames), `kill.host.spec.ts` (`job/not-found`, both outcomes, producer-cancel propagation) and `model.client.spec.ts` (refcounts, tail bound, gap marking, failure views).

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/api/job-controller/src/client/` | its own plugin entry (`apply`, `inject`, the `ctx.jobs` service) and its own Client compiler face (`tsconfig.client.json`, bundled to `lib/client.js`) | 2 |

Round 2 owns the internal stream bookkeeping below `src/client/`; the rows above are what an importer of `@deepseek-ai/dsh-api-job-controller/client` observes.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/api/job-controller`
<!-- study:end -->
