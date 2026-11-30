# @deepseek-ai/dsh-api-job-controller/client

<!-- study:begin -->
## Scope

The `./client` entry of `@deepseek-ai/dsh-api-job-controller` installs `ctx.jobs` on the client root Context: `apply` resolves the Gateway stream factory and the generated `job` namespace once while its own context is current, then constructs one `ClientJobs` — the reference-counted roster/observation service — over one `ClientJobsModel`, the React-free snapshot a job panel reads. A caller gets `state.getSnapshot()` / `state.subscribe()`, one shared `job.list` generation per watched session, one shared `job.follow` generation per observed job, and a `job.kill` passthrough; nothing here renders.

This file is round 2 of the study of `vendor/dsh-harness/packages/api/job-controller`. The parent keeps the boundary rows it recorded at the handoff — its `B16`–`B31` (refcounts, release/clear, generation-end classification, snapshot mutation), its entry-point citations (`vendor/dsh-harness/packages/api/job-controller/src/client/index.ts:31`, `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:93`, `vendor/dsh-harness/packages/api/job-controller/src/client/index.ts:20`) and its client invariants. Those were re-read against the code for this round: every one of them still holds except two behaviour clauses about what a *retryable* generation end does to the caller (recorded as a trap below and reported with this round), and the parent's `Verify` names four specs while `tests/client-apply.client.spec.ts` also exists and is the only spec that mounts this plugin.

What is recorded here is the layer below that handoff — how one generation's request is built and how the model reads the frames it carries.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin | `cordis.yml` loads `@deepseek-ai/dsh-api-job-controller/client`; `inject = ['remote', 'remote.job']` then `apply(ctx)` installs `ctx.jobs` | `vendor/dsh-harness/packages/api/job-controller/src/client/index.ts:31` |
| `ctx.jobs.watchRows` | `ctx.jobs.watchRows(sessionId): () => void` — joins or opens the session's one roster generation | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:127` |
| `ctx.jobs.observe` | `ctx.jobs.observe(sessionId \| undefined, jobId): () => void` — joins or opens the job's one observation generation | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:136` |
| `ctx.jobs.kill` | `ctx.jobs.kill(sessionId, jobId): Promise<RemoteResult<JobKillValue>>` | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:123` |
| `ctx.jobs.state` | `ctx.jobs.state.getSnapshot()` / `ctx.jobs.state.subscribe(listener)` | `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:70`, `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:82` |

`apply` has no conditional: it destructures `remote` then `remote.job` (`vendor/dsh-harness/packages/api/job-controller/src/client/index.ts:33`) and constructs the service (`vendor/dsh-harness/packages/api/job-controller/src/client/index.ts:35`); the face-resolution rule and the load-time failure on a missing face are the parent's invariants. `watchRows`' default path (no live entry for the key → open one generation) is the parent's `B16` no-arm, `state`'s only decision (the `snapshotDirty` cache) is the parent's excluded item, and `kill` has its default path as `B06` below. Rows whose site is in this directory but whose decision is the parent's are named there, not repeated here.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | owned observation request | the `job.follow` request carries `sessionId`, so the Host reads the job through that session's fence | `sessionId !== undefined` | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:232` | `ctx.jobs.observe('alice', 'bash-1')` opens `job.follow({ sessionId: 'alice', jobId: 'bash-1' })` (`vendor/dsh-harness/packages/api/job-controller/tests/client-apply.client.spec.ts:74`) | yes arm; the no arm is `B02`; the field is the row's session, supplied by the caller of `observe` |
| `B02` | unowned observation request | the request carries no `sessionId`, so the Host resolves visibility for an unowned job instead of a session fence | `sessionId !== undefined` | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:232` | `ctx.jobs.observe(undefined, 'bash-1')` opens `job.follow({ jobId: 'bash-1' })` (`vendor/dsh-harness/packages/api/job-controller/tests/model.client.spec.ts:478`) | no arm of `B01`'s predicate; `IJobs.observe` documents `undefined` as the unowned case (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:62`) and the wire type states the omission (`vendor/dsh-harness/packages/api/job-controller/src/types.ts:51-53`); cross: the Host owns the fence |
| `B03` | resume request | a reopened generation carries `from`, so the Host replays from that byte and the view keeps the text it already accumulated | `from !== undefined` | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:233` | a reopen after an output frame with `next: 3` sends `job.follow({ jobId, sessionId: 'alice', from: 3 })` (`vendor/dsh-harness/packages/api/job-controller/tests/model.client.spec.ts:470`) | yes arm; `from` is read inside `open` (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:228`), i.e. the cursor at generation start, not at acquire time |
| `B04` | fresh observation request | the request carries no `from`; the Host anchors at the earliest retained byte, and the model marks a gap when that is past zero (parent `B29`) | `from !== undefined` | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:233` | the first open of `ctx.jobs.observe('alice', 'bash-1')` sends `job.follow({ sessionId: 'alice', jobId: 'bash-1' })` (`vendor/dsh-harness/packages/api/job-controller/tests/client-apply.client.spec.ts:74`) | no arm; default path of the `observe` entry point. A stopped observation drops its cursor (`vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:207-209`), so a later observation starts unanchored again (`vendor/dsh-harness/packages/api/job-controller/tests/model.client.spec.ts:474-479`) |
| `B05` | host gap flag | `gapBefore` becomes true when the read was lossy or any chunk carries `gapBefore`, even though this client dropped no text of its own | `frame.lossy === true` | `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:153` | `{ type: 'output', chunks: [], next: 5, lossy: true }` leaves the view with `gapBefore: true` (`vendor/dsh-harness/packages/api/job-controller/tests/model.client.spec.ts:96-99`) | sibling disjunct `frame.chunks.some(chunk => chunk.gapBefore === true)` at `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:154`; the append itself and the 128 KiB cut are the parent's `B26`/`B30`; cross: `dsh-jobs` owns both flags |
| `B06` | kill passthrough | the registry's verdict is returned untouched and no row changes locally; the row leaves only when a later roster frame no longer carries it | no predicate — the whole method body is `return this.remote.job.kill({ sessionId, jobId: id })` | `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:124` | `watchRows('alice')` then `kill('alice', 'bash-1')` resolves `{ ok: false, error: { code: 'job/not-found' } }` and `state` is unchanged (`vendor/dsh-harness/packages/api/job-controller/tests/model.client.spec.ts:286-290`) | default path of the `kill` entry point; error presentation belongs to the job-list control (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:68-75`); cross: the Host owns `job/not-found` and both outcomes (parent `B12`/`B13`) |

Excluded, because the caller cannot tell the arms apart or the site is the parent's:

- `if (!this.rowsBySession.delete(String(sessionId))) return` (`vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:108`) — the same class as the parent's excluded `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:96` and `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:208`: a notification is skipped when nothing changed, and the snapshot value is identical either way.
- `await Promise.allSettled(open.map(entry => entry.dispose()))` (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:119`) — no arm choice; a teardown failure has no consumer on this face. The parent's invariant owns the await.
- `entry.stopped = true` placed before `entry.dispose()` (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:114`, `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:176`, `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:216`) — ordering with one observable consequence, recorded under Invariants rather than as a row.
- The parent's `B16`–`B31` and its excluded list keep the acquire/release refcounts, the generation-end classification and the snapshot mutation; this table does not restate them.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.jobs.observe(sessionId?, jobId)"])
  E2(["each output frame of an observation generation"])
  E3(["ctx.jobs.kill(sessionId, jobId)"])
  P1{"sessionId !== undefined<br/>vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:232"}
  P2{"from !== undefined<br/>vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:233"}
  P3{"frame.lossy === true<br/>vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:153"}
  B01["B01 owned observation: the request carries sessionId"]
  B02["B02 unowned observation: the request omits sessionId"]
  B03["B03 resume: the request carries the model cursor as from"]
  B04["B04 fresh observation: the request omits from"]
  B05["B05 host gap flag: gapBefore raised without local loss"]
  B06["B06 kill passthrough: no local row change"]
  N1["the append keeps the existing gap state (parent B26)"]

  E1 --> P1
  P1 -- "yes: the row names its session" --> B01
  P1 -- "no: an unowned job" --> B02
  E1 --> P2
  P2 -- "yes: a cursor exists" --> B03
  P2 -- "no: a fresh observation" --> B04
  E2 --> P3
  P3 -- "yes: a lossy read or a gap-flagged chunk" --> B05
  P3 -- "no: contiguous text" --> N1
  E3 -- "no predicate" --> B06
```

`ctx.jobs.watchRows` and `ctx.jobs.state` are not drawn because neither selects anything here: the roster generation's frames and ends are the parent's `B19`–`B22`, and `state`'s only decision is the parent's excluded snapshot cache. Both decisions in `P1`/`P2` are taken on every generation open, independently, so their arms are drawn as four terminals rather than one chain.

## Invariants and traps

- The request is built inside `open`, so it reads the model's cursor at generation start rather than at acquire time — `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:228`.
- A retryable carrier end never reaches the consumer loop: the end is classified retryable only after the anchor was accepted (parent `B25`), and `RemoteStream` then catches the `ended(true)` carrier error and reopens internally (`vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:129-142`), turning only a second consecutive loss into a terminal throw (`vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:168`). So `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:214` and `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:269` see terminal failures only: one Host reload leaves `streaming: true` with no `error` on the view, and the roster keeps its rows across the reconnect. This is the one place where the parent's `B19` ("the catch drops the session's rows meanwhile") and `B23` ("the failure is recorded on the view until the re-anchor replaces it") claim more than the caller sees.
- Disposal marks every entry `stopped` before disposing it (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:114`, `vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:176`), so a teardown that surfaces as an iterator throw is swallowed by the `!entry.stopped` guard and never becomes a view error (`vendor/dsh-harness/packages/api/job-controller/tests/model.client.spec.ts:523-535`). Reversing those two statements makes teardown failures visible.
- Observation entries are keyed by the job id alone (`vendor/dsh-harness/packages/api/job-controller/src/client/service.ts:139`): a second observer of the same job joins the first generation, and its own `sessionId` never reaches the request — the first acquirer's fence wins.
- A failure keeps the last accepted cursor (`observeFailed` never writes `state.cursor` — `vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:199`) while a stop drops it (`vendor/dsh-harness/packages/api/job-controller/src/client/model.ts:207-209`): a retry after a mid-stream failure resumes from the accepted byte, a retry after the panel closed starts unanchored. Two different first-frame payloads for what looks like the same retry.
- The entry exports types only — `JobsSnapshot`, `ObservedJob`, `IJobs` and the wire types (`vendor/dsh-harness/packages/api/job-controller/src/client/index.ts:15-22`). `ClientJobsModel` and `ClientJobs` are reachable from their modules, not from `./client`; the specs import `../src/client/model.ts` directly (`vendor/dsh-harness/packages/api/job-controller/tests/model.client.spec.ts:5-6`).
- The generated `job` namespace's types enter through a type-only import (`vendor/dsh-harness/packages/api/job-controller/src/client/index.ts:11`); no `./typert` module is loaded at runtime on this face — the namespace object itself is injected.

## Verify

```
pnpm vitest run packages/api/job-controller/tests/model.client.spec.ts
pnpm vitest run packages/api/job-controller/tests/client-apply.client.spec.ts
pnpm run typecheck
```

Run from `vendor/dsh-harness`. The first spec covers the model and the reference-counted service over a scripted carrier; the second mounts the plugin through `ctx.plugin(JobClient)` over a real `RemoteStream` and a captured `job` namespace. This study ran none of them (read-only unit).

## Nested package roots

None — this directory is a leaf: `index.ts`, `model.ts` and `service.ts` only, with no manifest, no deeper module tree and no further entry point below `apply(ctx)`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `2` for `vendor/dsh-harness/packages/api/job-controller`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/api/job-controller/src/client`
<!-- study:end -->
