# @deepseek-ai/dsh-jobs

<!-- study:begin -->
## Scope

The contract, not the engine. This directory defines `ctx.jobs` — the abstract `JobRegistry` service and the
producer/consumer vocabulary around it (`JobSpec`, `JobHandle`, `JobOutcome`, the read results), the client-safe
projection and chunk types, the `JobId` brand, the closed `JobError` code set, and the Workspace
archive-admission handler the seam installs for *every* implementation. A caller gets owner-fenced controls,
fresh `JobView` projections, one bounded output ring with a consuming model cursor and non-consuming observer
offsets, and an archive answer for a Session being hidden. The process-local registry that actually runs work
is the sibling [`packages/jobs/jobs-local`](../../jobs/jobs-local/README.md); the model-facing controls are
[`packages/jobs/tool-jobs`](../../jobs/tool-jobs/README.md).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `ctx.jobs` service (Cordis plugin subclass) | load `- name: '@deepseek-ai/dsh-jobs-local'` in cordis.yml; then `ctx.jobs.start(spec)` | `vendor/dsh-harness/packages/jobs/jobs/src/index.ts:89` |
| `workspace/session-activity` waterfall listener | installed by the constructor; asked with `{ sessionId }` by the Workspace registry | `vendor/dsh-harness/packages/jobs/jobs/src/archive-admission.ts:25` |
| `workspace/session-stop` listener | fired as `ctx.parallel('workspace/session-stop', { sessionId })` when a Session is archived | `vendor/dsh-harness/packages/jobs/jobs/src/archive-admission.ts:32` |
| `JobId(raw)` brander | `import { JobId } from '@deepseek-ai/dsh-jobs'` (or `/brand`) | `vendor/dsh-harness/packages/jobs/jobs/src/brand.ts:26` |
| `JobError(message, code)` | thrown by implementations and job tools | `vendor/dsh-harness/packages/jobs/jobs/src/error.ts:38` |
| abstract operations `start`/`list`/`get`/`read`/`readAt`/`kill`/`wait`/`remove`/`attachController`/`events.subscribe` | `ctx.jobs.<op>()`; implemented by `@deepseek-ai/dsh-jobs-local` | `vendor/dsh-harness/packages/jobs/jobs/src/index.ts:114` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | abstract seam load fence | plugin load rejects; no `ctx.jobs` is registered and the message names an implementation to load | `new.target === JobRegistry` | `vendor/dsh-harness/packages/jobs/jobs/src/index.ts:94` | cordis.yml row `- name: '@deepseek-ai/dsh-jobs'` | asserted at `vendor/dsh-harness/packages/jobs/jobs/tests/service.spec.ts:147` |
| `B02` | subclass registration (default) | `ctx.jobs` resolves to the subclass and serves the abstract API; a second load rejects with cordis' duplicate-service error | absence of `new.target === JobRegistry`, then `super(ctx, 'jobs')` runs | `vendor/dsh-harness/packages/jobs/jobs/src/index.ts:97` | `ctx.plugin(JobRegistryImpl)` from `dsh-jobs-local` | default; cross: cordis duplicate service (`vendor/dsh-harness/packages/jobs/jobs/tests/service.spec.ts:140`) |
| `B03` | no archive activity (default) | `SessionActivity[]` returns exactly what the next waterfall listener left — no `job` family | `jobs.length === 0` | `vendor/dsh-harness/packages/jobs/jobs/src/archive-admission.ts:28` | a Session whose only job is `completed` | evaluated after the `job.owner === owner && …` filter at `archive-admission.ts:47`; `rest` is the other listeners' answer |
| `B04` | archive activity family | a leading `{ kind: 'job', items: [{ id, label }] }` entry appears; unowned, foreign and settled jobs never appear | `job.owner === owner && (job.status === 'running' \|\| job.status === 'stopping')` | `vendor/dsh-harness/packages/jobs/jobs/src/archive-admission.ts:47` | `bash-1` running and `bash-3` completed both owned by the Session → only `bash-1` listed | `registry.list(owner)` also returns unowned jobs; this filter drops them (`archive-admission.ts:45-47`) |
| `B05` | archive stop side effect | each owned live job receives `kill(id, sessionId, 'session archived')`, so its terminal `detail` carries that reason | `for (const job of runningJobs(registry, sessionId))` | `vendor/dsh-harness/packages/jobs/jobs/src/archive-admission.ts:33` | archiving a Session with two running jobs → two kill calls | default: no owned live job → no call, listener returns `undefined`; foreign and unowned jobs are never killed |
| `B06` | producer throw on archive cancel is contained | the Session's remaining owned jobs are still killed and the archive completes; the refusing job is left untouched | `catch (error: unknown)` | `vendor/dsh-harness/packages/jobs/jobs/src/archive-admission.ts:36` | a producer whose `cancel()` throws for `bash-1` | observable part is the continued loop; the warning is logging (`vendor/dsh-harness/packages/jobs/jobs/tests/archive-admission.spec.ts:116`) |
| `B07` | start refused without controller | `start` throws `JobError` code `JOB_CONTROLLER_UNAVAILABLE`; no id is issued and `run()` never runs | `!this.servesOwner(owner)` | `vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:216` | composition loads `dsh-jobs-local` but not `dsh-tool-jobs` | delegates to `dsh-jobs-local`; local call site is the `JobRegistry.start` contract at `vendor/dsh-harness/packages/jobs/jobs/src/index.ts:114`; default is registration |
| `B08` | scoped event subscription | `{ owners: 'scope' }` listeners hear only jobs owned by agents composed under the subscribing context | `'owners' in filter && filter.owners === 'scope'` | `vendor/dsh-harness/packages/jobs/jobs-local/src/events.ts:64` | two presets mounted; a listener subscribed inside preset A never sees preset B's job | delegates; local call site is `JobEvents.subscribe` at `vendor/dsh-harness/packages/jobs/jobs/src/types.ts:308` |
| `B09` | owner-filtered subscription | events from other Sessions are skipped for a `{ owner }` listener, which still receives that Session's jobs and every unowned job | `'owner' in filter && ownerId !== undefined && ownerId !== filter.owner` | `vendor/dsh-harness/packages/jobs/jobs-local/src/events.ts:85` | subscribe `{ owner: sessionA }` while sessionB's job emits → no delivery | delegates; `{ owners: 'all' }` takes the unscoped table and sees everything |

## Selection paths

```mermaid
flowchart TD
  E1(["load @deepseek-ai/dsh-jobs / a subclass"])
  P1{"new.target === JobRegistry<br/>vendor/dsh-harness/packages/jobs/jobs/src/index.ts:94"}
  B01["B01 abstract seam load fence"]
  B02["B02 subclass registration (default)"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> B02

  E2(["workspace/session-activity { sessionId }"])
  P2{"job.owner === owner && (job.status === 'running' || job.status === 'stopping')<br/>vendor/dsh-harness/packages/jobs/jobs/src/archive-admission.ts:47"}
  P3{"jobs.length === 0<br/>vendor/dsh-harness/packages/jobs/jobs/src/archive-admission.ts:28"}
  B03["B03 no archive activity (default)"]
  B04["B04 archive activity family"]
  E2 --> P2
  P2 -- "kept in jobs" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> B04

  E3(["workspace/session-stop { sessionId }"])
  P4{"for (const job of runningJobs(registry, sessionId))<br/>vendor/dsh-harness/packages/jobs/jobs/src/archive-admission.ts:33"}
  B05["B05 archive stop side effect"]
  B06["B06 producer throw contained"]
  E3 --> P4
  P4 -- "kill returns" --> B05
  P4 -- "kill throws" --> B06

  E4(["ctx.jobs.start(spec)"])
  P7{"!this.servesOwner(owner)<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/index.ts:216"}
  B07["B07 start refused without controller"]
  D1["registration commits: run() once, kind-short-uuid id returned"]
  E4 --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> D1

  E5(["ctx.jobs.events.subscribe(filter, listener)"])
  P5{"'owners' in filter && filter.owners === 'scope'<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/events.ts:64"}
  B08["B08 scoped event subscription"]
  P6{"'owner' in filter && ownerId !== undefined && ownerId !== filter.owner<br/>vendor/dsh-harness/packages/jobs/jobs-local/src/events.ts:85"}
  B09["B09 owner-filtered subscription"]
  E5 --> P5
  P5 -- "yes" --> B08
  P5 -- "no" --> P6
  P6 -- "not skipped" --> B09
```

## Invariants and traps

- Every implementation inherits archive admission: `installJobArchiveAdmission(ctx, this)` runs inside the seam
  constructor (`vendor/dsh-harness/packages/jobs/jobs/src/index.ts:100`). Deleting that one line silently
  removes `workspace/session-activity`/`workspace/session-stop` answers for every subclass, including ones that
  override nothing.
- `JobId(raw)` performs no validation (`vendor/dsh-harness/packages/jobs/jobs/src/brand.ts:26`). Ids are
  predictable and authorization is the owner check, never id secrecy (`vendor/dsh-harness/packages/jobs/jobs/src/index.ts:64`).
- The `job` activity kind is declared here, not inferred: `SessionActivityKindMap { job: true }`
  (`vendor/dsh-harness/packages/jobs/jobs/src/view.ts:24`). The listeners still emit the family if the merge is
  removed, but the Workspace renderer loses the typed kind.
- Event filters are owner-relative, not process-wide: one registry serves every composition, so a registration
  made from an unscoped context serves every owner and `{ owners: 'scope' }` serves exactly the agents composed
  under the registering context (`vendor/dsh-harness/packages/jobs/jobs/src/types.ts:286`).
- `JOB_ERROR_CODES` is a closed set and consumers route on `JobError.code`
  (`vendor/dsh-harness/packages/jobs/jobs/src/error.ts:16`); a new failure class needs a code, not a message.
  These codes are produced by implementations, not by this package.
- The `abstract` guard exists because `abstract` erases at runtime (`vendor/dsh-harness/packages/jobs/jobs/src/index.ts:91`);
  removing it registers a method-less `ctx.jobs` that fails far from the misconfiguration.

## Verify

```
pnpm vitest run packages/jobs/jobs/tests
pnpm run typecheck   # this package is in the host aggregate
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The implementation lives beside it at
`vendor/dsh-harness/packages/jobs/jobs-local/`, not below it.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/jobs/jobs`
<!-- study:end -->
