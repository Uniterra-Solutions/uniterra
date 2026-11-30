# forge — `@deepseek-ai/dsh-experimental-forge`

<!-- study:begin -->
## Scope

A provider-neutral registry of code hosts. A consuming plugin registers one provider per forge family (`github`, …) and then either calls provider-neutral reads and writes (`diff`, `readReview`, `writeReview`, `fileText`, `merge`, …) or watches a change request, receiving a `ChangeRequestSnapshot` or a `ForgeFailure` on every poll. This directory owns the registry, the watch lifecycle, and the poll cadence; the host-specific protocol lives in provider packages such as `forge-github`, and the snapshot fields each provider produces are what the cadence reads.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis service `ForgeService` (`ctx.forge`) | `ctx.plugin(ForgeService, { activeIntervalMs, idleIntervalMs, maxBackoffMs, fetchTimeoutMs })` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:58` |
| `register(provider)` | `ctx.forge.register(provider)` → async disposer | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:113` |
| event `forge/providers-changed` | `ctx.on('forge/providers-changed', forge => …)` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:29` |
| `watch(ref, listener)` | `ctx.forge.watch(ref, update => …)` → unwatch | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:479` |
| `refresh` / `latest` | `ctx.forge.refresh(ref)`, `ctx.forge.latest(ref)` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:507` |
| provider-neutral read/write methods | `ctx.forge.diff(ref, headSha, signal)` and the other 18 methods | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:317` |
| URL mapping | `ctx.forge.repositoryFromRemote(url)`, `ctx.forge.changeRequestFromUrl(url)` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:142` |
| `changeRequestKey(ref)` | `changeRequestKey(ref)`, also the watch and lookup key | `vendor/dsh-harness/packages/experimental/forge/src/keys.ts:12` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | duplicate forge provider | `register()` throws, so the calling plugin's load fails; no provider is replaced | ``if (this.providers.has(provider.forge)) throw new Error(`forge: a provider for "${provider.forge}" is already registered`)`` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:115` | two plugins both register `{ forge: 'github', … }` | the message names the family; the effect's disposer never runs |
| `B02` | registration wakes its watches | watchers of that forge are polled immediately, and every listener of `forge/providers-changed` is called with the family name | `if (watch.ref.repository.forge === provider.forge) watch.dueAt = Date.now()` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:119` | a watch on a `github` ref created before the github provider mounts gets its first snapshot at registration, not after `activeIntervalMs` | announcement at `vendor/dsh-harness/packages/experimental/forge/src/index.ts:121`; a throwing listener is logged and does not stop the others (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:562-568`) |
| `B03` | provider withdrawn | each watcher of that forge receives `{ code: 'unavailable', message: 'no provider is registered for "<forge>"' }` and polling for it stops | `if (watch.ref.repository.forge === provider.forge) this.settle(watch, this.missing(provider.forge), undefined)` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:127` | the github provider's fiber is disposed while a PR is watched; the listener gets one `unavailable` update and then silence | `settle` with `refreshAt: undefined` leaves `dueAt` undefined (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:679`); a watch on a forge that never had a provider takes the same message but keeps retrying at backoff (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:641-642`) |
| `B04` | first watcher | a watch is created and the change request is fetched on the next tick; `latest(ref)` then returns the first result | `if (watch === undefined) {` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:483` | `ctx.forge.watch(ref(1), cb)` with a provider registered → `provider.fetch([[ref(1)]])` after `advanceTimersByTimeAsync(0)` | `dueAt: Date.now()` at `vendor/dsh-harness/packages/experimental/forge/src/index.ts:484`; the returned disposer deletes the watch once the last listener leaves (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:492-495`), which stops polling |
| `B05` | unknown forge | the call rejects with `forge: no provider is registered for "<forge>"`; `changeRequestUrl` and `fileUrl` throw synchronously | ``if (registration === undefined) throw new Error(`forge: ${this.missing(forge).message}`)`` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:573` | `diff(ref, sha, signal)` on a ref whose `repository.forge` is `gitlab` with no gitlab provider | every method resolves the provider before touching the host, so no request is made |
| `B06` | URL → repository mapping | the first provider whose mapping returns a value wins; when none serves the URL the caller gets `undefined`, never an error | `if (repository !== undefined) return repository` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:145` | `repositoryFromRemote('git@github.com:o/r.git')` → the GitHub repository; `'https://example.test/o/r'` → `undefined` (fall-through at `vendor/dsh-harness/packages/experimental/forge/src/index.ts:147`) | registration order decides ties; `changeRequestFromUrl` mirrors this at `vendor/dsh-harness/packages/experimental/forge/src/index.ts:155-161` |
| `B07` | optional action absent | the action resolves to `{ code: 'failed', message: 'This provider <missing>' }` and does **not** trigger a refresh | `action === undefined` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:551` | `rerunChecks` without `provider.rerunChecks` → `{ code: 'failed', message: 'This provider reruns no checks' }` | one gate serves `rerunChecks`, `requestReviews` (also gated on `reviewerCandidates`, `vendor/dsh-harness/packages/experimental/forge/src/index.ts:254`), `updateBranch` and `setViewed`; failure text at `vendor/dsh-harness/packages/experimental/forge/src/index.ts:553` |
| `B08` | no review reads | `readReview` resolves to `{ code: 'unsupported', message: 'This provider does not support review reads' }`; the consumer hides the thread view | `provider.readReview?.(ref, headSha, operation)` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:337` | a provider implementing only `fetch`/`diff` | fallback object at `vendor/dsh-harness/packages/experimental/forge/src/index.ts:338`; `fetchChecks` (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:300-301`), `submitReview` (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:438-439`) and `compare` (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:424-425`) use the same pattern with their own codes |
| `B09` | no review writes | `writeReview` resolves to `{ ok: false, code: 'unsupported', message: 'This provider does not support review writes' }` and the watch is not refreshed | `provider.writeReview?.(ref, write, operation)` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:356` | a provider without `writeReview`; its `ForgeReviewData` then reports no viewer permissions | fallback at `vendor/dsh-harness/packages/experimental/forge/src/index.ts:357`; the refresh arm is `else if (result.ok \|\| result.code !== 'unsupported')` (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:359`) |
| `B10` | no viewed marks | `viewedFiles` resolves to `undefined`; `setViewed` to `{ code: 'failed', message: 'This provider keeps no viewed marks' }`; the consumer keeps its own marks | `provider.viewedFiles === undefined \|\| provider.setViewed === undefined` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:375` | a provider implementing neither method | the read fallback returns `undefined` at `vendor/dsh-harness/packages/experimental/forge/src/index.ts:376` and the write fallback is at `vendor/dsh-harness/packages/experimental/forge/src/index.ts:392-393`; `commits` returns `undefined` from the same pattern (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:408-409`) |
| `B11` | one stale probe per head | the first `stale` read or write at a head commit polls the watched change request at once; later `stale` results at that same head wait for the regular cadence | `if (code !== 'stale' \|\| watch === undefined \|\| watch.staleHead === headSha) return` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:526` | two `diff` reads at `headSha` that both resolve `stale` while watched → one extra fetch, not two | shared by `diff`, `readReview`, `viewedFiles`, `setViewed` and `writeReview`; the marker is only replaced when the head changes |
| `B12` | merged is terminal | the snapshot reaches listeners, then `dueAt` becomes `undefined` and no further automatic poll happens; only `refresh(ref)` polls again | `if (result.state === 'merged') return undefined` | `vendor/dsh-harness/packages/experimental/forge/src/schedule.ts:30` | a merge through `ctx.forge.merge` shows `state: 'merged'` on the next poll → updates stop | `refresh` after a terminal state is the documented exception (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:507-512`) |
| `B13` | cadence: active vs idle | next poll after `activeIntervalMs` while work is in flight, otherwise after `idleIntervalMs` | `return result.checksRollup === 'pending' \|\| result.mergeability === 'unknown' ? intervals.activeIntervalMs : intervals.idleIntervalMs` | `vendor/dsh-harness/packages/experimental/forge/src/schedule.ts:32` | defaults: `checksRollup: 'pending'` → 30 s; all checks settled and `mergeability: 'mergeable'` → 120 s | closed requests take the idle cadence to detect reopening (`vendor/dsh-harness/packages/experimental/forge/src/schedule.ts:31`); `cross: forge-github` owns the snapshot fields |
| `B14` | failure backoff | consecutive failures double the delay from `activeIntervalMs`, capped at `maxBackoffMs` | `if ('code' in result) return Math.min(intervals.maxBackoffMs, intervals.activeIntervalMs * 2 ** failures)` | `vendor/dsh-harness/packages/experimental/forge/src/schedule.ts:29` | two consecutive `unavailable` fetches with the defaults → 60 s, then 120 s, …, capped at 600 s | `failures` resets to 0 on any snapshot (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:673`); `maxBackoffMs` must be at least `activeIntervalMs` (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:93-95`) |
| `B15` | invalid interval config | the plugin fails to load with `forge: <key> must be a positive integer no greater than <MAX_TIMER_DELAY_MS>`; `ctx.forge` is never registered | `if (!Number.isSafeInteger(value) \|\| value <= 0 \|\| value > MAX_TIMER_DELAY_MS) {` | `vendor/dsh-harness/packages/experimental/forge/src/index.ts:89` | `{ activeIntervalMs: 0 }`, or `1.5`, or a value above the `dsh-timeout` timer cap | defaults are `30_000`, `120_000`, `600_000`, `30_000` (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:60-63`); the checked keys are the four interval names (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:87`) |

Excluded, because the caller cannot tell them apart: `schedule()` returning early after disposal (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:605`) — no listener exists to observe a timer that never fires, and disposal already aborts the lifetime (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:96-101`); the `maxBackoffMs < activeIntervalMs` throw (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:93`) — it cannot fire under the defaults in `vendor/dsh-harness/packages/experimental/forge/src/index.ts:60-63`, so it only repeats B15's outcome; a throwing watcher listener (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:681-685`) — logging only, the update is already published; `settle`'s failure counter and `latest` assignment (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:669-676`) — they are the input and output of B12–B14, not a separate decision; the provider-omitted-key fallback (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:660`) — it repeats B03's `unavailable` failure for that one key.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(ForgeService, config)"])
  P15{"!Number.isSafeInteger(value) || value <= 0 || value > MAX_TIMER_DELAY_MS<br/>vendor/dsh-harness/packages/experimental/forge/src/index.ts:89"}
  B15["B15 invalid interval config — load throws"]
  E1 --> P15
  P15 -- "yes" --> B15
  P15 -- "no (default): ctx.forge mounted" --> E2(["ctx.forge.register(provider)"])

  P01{"this.providers.has(provider.forge)<br/>vendor/dsh-harness/packages/experimental/forge/src/index.ts:115"}
  B01["B01 duplicate forge provider"]
  E2 --> P01
  P01 -- "yes" --> B01
  P01 -- "no (default)" --> P02{"watch.ref.repository.forge === provider.forge<br/>vendor/dsh-harness/packages/experimental/forge/src/index.ts:119"}
  B02["B02 registration wakes its watches"]
  P02 -- "yes" --> B02
  B02 --> P03{"watch.ref.repository.forge === provider.forge<br/>vendor/dsh-harness/packages/experimental/forge/src/index.ts:127"}
  B03["B03 provider withdrawn — unavailable, polling stops"]
  P03 -- "on unregister" --> B03

  E3(["ctx.forge.watch(ref, listener)"])
  P04{"watch === undefined<br/>vendor/dsh-harness/packages/experimental/forge/src/index.ts:483"}
  B04["B04 first watcher — polled at once"]
  E3 --> P04
  P04 -- "yes" --> B04
  P04 -- "no: joins the same loop (last leave deletes it, vendor/dsh-harness/packages/experimental/forge/src/index.ts:492)" --> J04(["listener shares one watch"])

  E5(["ctx.forge.repositoryFromRemote(url) / changeRequestFromUrl(url)"])
  P06{"repository !== undefined<br/>vendor/dsh-harness/packages/experimental/forge/src/index.ts:145"}
  B06["B06 URL maps through the first serving provider, else undefined"]
  E5 --> P06
  P06 -- "yes" --> B06
  P06 -- "no: loop exhausts at vendor/dsh-harness/packages/experimental/forge/src/index.ts:147" --> B06

  E4(["ctx.forge.<read or write>(ref, …)"])
  P05{"registration === undefined<br/>vendor/dsh-harness/packages/experimental/forge/src/index.ts:573"}
  B05["B05 unknown forge — call rejects"]
  E4 --> P05
  P05 -- "yes" --> B05
  P05 -- "no (default)" --> P07{"action === undefined<br/>vendor/dsh-harness/packages/experimental/forge/src/index.ts:551"}
  B07["B07 optional action absent — failed 'This provider …'"]
  P07 -- "yes" --> B07
  P07 -- "no" --> P08{"provider.readReview?.(ref, headSha, operation)<br/>vendor/dsh-harness/packages/experimental/forge/src/index.ts:337"}
  B08["B08 no review reads — unsupported"]
  P08 -- "absent" --> B08
  P08 -- "present" --> P09{"provider.writeReview?.(ref, write, operation)<br/>vendor/dsh-harness/packages/experimental/forge/src/index.ts:356"}
  B09["B09 no review writes — ok:false unsupported"]
  P09 -- "absent" --> B09
  P09 -- "present" --> P10{"provider.viewedFiles === undefined || provider.setViewed === undefined<br/>vendor/dsh-harness/packages/experimental/forge/src/index.ts:375"}
  B10["B10 no viewed marks — undefined"]
  P10 -- "yes" --> B10
  P10 -- "no (default)" --> P11{"code !== 'stale' || watch === undefined || watch.staleHead === headSha<br/>vendor/dsh-harness/packages/experimental/forge/src/index.ts:526"}
  B11["B11 later stale read at the same head — no re-poll"]
  P11 -- "yes" --> B11
  P11 -- "no: first stale read at this head" --> R11(["refresh(ref) — immediate poll"])
  R11 --> P12{"result.state === 'merged'<br/>vendor/dsh-harness/packages/experimental/forge/src/schedule.ts:30"}
  B12["B12 merged — polling stops"]
  P12 -- "yes" --> B12
  P12 -- "no" --> P14{"'code' in result<br/>vendor/dsh-harness/packages/experimental/forge/src/schedule.ts:29"}
  B14["B14 failure backoff, capped at maxBackoffMs"]
  P14 -- "yes" --> B14
  P14 -- "no" --> P13{"result.checksRollup === 'pending' || result.mergeability === 'unknown'<br/>vendor/dsh-harness/packages/experimental/forge/src/schedule.ts:32"}
  B13["B13 cadence — active interval, else idle"]
  P13 -- "yes" --> B13
  P13 -- "no: settled open, or closed (vendor/dsh-harness/packages/experimental/forge/src/schedule.ts:31)" --> B13
```

## Invariants and traps

- One fetch per forge is in flight at a time: `schedule()` skips a forge in `this.fetching` (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:608`) and `fetch()` adds it before awaiting (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:635`); a `refresh` during a fetch sets `dueAt`, so one follow-up fetch starts after it settles (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:679-680`). Making `fetch` re-entrant would multiply host calls per watch.
- Results from a withdrawn registration are discarded: after the awaited fetch, `if (registration !== this.providers.get(forge))` returns without touching the batch (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:654-657`), so a provider that resolves after unregistering cannot publish a snapshot.
- Watcher listeners must not throw: each call is wrapped and a throw is logged and skipped (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:681-685`); `forge/providers-changed` listeners get the same treatment (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:564-566`).
- `tick` is an instance field, not a method (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:79-82`): a round started through a caller's `ctx.forge` would run on that caller's shadow receiver, and each later round would nest one more shadow until the stack overflows.
- Change request identity is case-insensitive: `changeRequestKey` lowercases forge, host, owner, name and number (`vendor/dsh-harness/packages/experimental/forge/src/keys.ts:14`), so two refs that differ only in case share one watch, one `latest`, and one polling slot.
- Polling must stop at disposal: the lifetime is aborted and the timer cleared in the service effect (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:96-101`), and `schedule()` returns early once aborted (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:605`).
- `fetchChecks` does not publish: it has its own `fetchTimeoutMs` deadline (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:298`) and never reaches `settle`, so a watcher's snapshots are unchanged by a detail read.
- Providers are trusted to honour `AbortSignal` — not enforced. A provider that ignores cancellation stalls the forge's polling and service disposal; the batch is only recovered when that promise settles.
- `MAX_TIMER_DELAY_MS` is owned by `@deepseek-ai/dsh-timeout` (`vendor/dsh-harness/packages/experimental/forge/src/index.ts:5`); this package checks config against it but does not own its value.

## Verify

```
# from vendor/dsh-harness, cheapest first
pnpm vitest run packages/experimental/forge/tests/watch.spec.ts       # cadence, stale probe, backoff
pnpm vitest run packages/experimental/forge/tests/registry.spec.ts    # capability gates, duplicate registration
pnpm vitest run packages/experimental/forge/tests                    # all three specs
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` (`src/schedule.ts` and `src/keys.ts` are leaf modules of this unit, and the GitHub provider is a sibling at `packages/experimental/forge-github/`, not a child.)

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/forge`
<!-- study:end -->
