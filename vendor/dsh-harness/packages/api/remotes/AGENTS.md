# @deepseek-ai/dsh-api-remotes

<!-- study:begin -->
## Scope

This package is the application's Remote BFF assembly. The Host face registers one forwarded-Cordis-event source with API Gateway: a 31-entry allowlist (`API_REMOTE_FORWARDED_EVENTS`) in which each event is either a one-way `emit` notification or an Agent-scoped `waterfall` that a Client may answer or delegate back to the Host chain. The Client face mounts the 30 generated Host Remote contributions this application selects, so business packages reach every namespace through `ctx.remote`. It owns the two selection lists and the Host-side forwarding and bridging; it owns no transport, endpoint, carrier, or model-facing behaviour.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin `apply` | Cordis Loader loads `@deepseek-ai/dsh-api-remotes` (the web bundle names the entry `api-remotes`); named export `apply` with `inject = ['typertGateway']` | `vendor/dsh-harness/packages/api/remotes/src/index.ts:41` |
| Client plugin `apply` | Client loader mounts `@deepseek-ai/dsh-api-remotes/client` (`dsh.client.platform: 'web'`, `dsh.client.immediately: true`); named export `apply` with `inject = ['remote']` | `vendor/dsh-harness/packages/api/remotes/src/client/index.ts:196` |
| Allowlist `API_REMOTE_FORWARDED_EVENTS` | `import { API_REMOTE_FORWARDED_EVENTS } from '@deepseek-ai/dsh-api-remotes'`; the `./types` subpath exports its key projection `ApiRemoteForwardedEvent` | `vendor/dsh-harness/packages/api/remotes/src/remote-events.ts:27` |

The remaining exports of both faces are type-only re-exports (payload vocabularies, `ClientRemote`, `RemoteResult`/`RemoteFailure`, `ApiRemoteForwardedEvent`); they contain no runtime decision and therefore no branch row.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | not allowlisted | no Client frame is produced for the emitted Cordis event | no `if`: listeners exist only for `API_REMOTE_FORWARDED_EVENTS.map((entry) => {` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:52`); the emitted event is not an array entry | `vendor/dsh-harness/packages/api/remotes/src/index.ts:52` | `ctx.emit('todo/changed', …)` — no `ctx.remote.$on('todo/changed')` frame ever arrives | default; `vendor/dsh-harness/packages/api/remotes/src/remote-events.ts:27` is the only control point |
| `B02` | emit, global resource | a frame `{event, args}` with no `resources` reaches every subscribed Client; Gateway routes it against the built-in `global` resource | `if (mode === 'emit')` and `'resources' in entry` is false (`vendor/dsh-harness/packages/api/remotes/src/index.ts:54`, `vendor/dsh-harness/packages/api/remotes/src/index.ts:55`), emit arm | `vendor/dsh-harness/packages/api/remotes/src/index.ts:54` | `commands/change` → `{event: 'commands/change', args: []}` | 24 of 31 entries; no readers |
| `B03` | emit, resource readers | the frame carries `resources`; a non-owner Client receives the whole notification only when access control allows the named resources, and a reader that returns an invalid id reaches no non-owner | `if (mode === 'emit')` and `'resources' in entry` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:54`, `vendor/dsh-harness/packages/api/remotes/src/index.ts:55`), resources arm | `vendor/dsh-harness/packages/api/remotes/src/index.ts:55` | `api-session/added` → `frame.resources.session(summary) === summary.sessionId` | 5 entries (`api-session/activity\|added\|error\|removed\|status`); cross: `dsh-api-gateway` resolves the readers |
| `B04` | non-JSON emit argument | throws `Error('forwarded host event "<event>" argument <n> is not lossless JSON data')` from the emitter's call; the event is not enqueued and the stream keeps serving | `if (!isJsonValue(arg))` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:166`), yes arm | `vendor/dsh-harness/packages/api/remotes/src/index.ts:166` | `ctx.emit('settings/document-updated', 'ui-theme', 1n)` | emit entries only; cross: `dsh-util-values` owns `isJsonValue` |
| `B05` | waterfall without carrier | the event is not forwarded; the local Cordis chain's `next()` runs and its value is the waterfall result | `if (carrierAgent === undefined) return next()` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:66`), yes arm | `vendor/dsh-harness/packages/api/remotes/src/index.ts:66` | a `ctx.waterfall` whose receiver `scopeTarget` did not create | cross: `dsh-scope` owns the carrier key read by `carrierKeyOf` |
| `B06` | waterfall Agent mismatch | synchronous `TypeError: forwarded scoped event "<event>" must carry its Agent directly`; nothing is forwarded | `if (agent === undefined \|\| agent !== carrierAgent)` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:68`), yes arm | `vendor/dsh-harness/packages/api/remotes/src/index.ts:68` | `request.agent = { id: 'agent-2' }` while the carrier key names `agent-1` | the throw happens in the listener, before `forwardWaterfall` |
| `B07` | Client result | the waterfall promise resolves with the Client's value; the remaining local chain is skipped | `if (outcome.kind === 'result')` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:151`), yes arm | `vendor/dsh-harness/packages/api/remotes/src/index.ts:151` | Client resolves `{kind: 'result', value: 'client answer'}` → emitter receives `'client answer'` | cross: `dsh-api-gateway` defines `TypertRemoteEventOutcome` |
| `B08` | Client delegates | the local chain runs and its value resolves the waterfall promise | `if (outcome.kind === 'result')` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:151`), no arm — the Client resolved `{kind: 'next'}` | `vendor/dsh-harness/packages/api/remotes/src/index.ts:151` | Client resolves `{kind: 'next'}` → emitter receives the Host fallback | cross: `dsh-api-gateway` |
| `B09` | source closed | forwarding is skipped; `next()` runs locally and resolves the waterfall promise | `if (!queue.push(dispatch))` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:159`), yes arm | `vendor/dsh-harness/packages/api/remotes/src/index.ts:159` | an Agent-scoped `user-questions/request` emitted after the Client stream aborted | `queue.push` returns `false` once `this.done` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:93`); no Client ever sees the invocation |
| `B10` | source shutdown | every pending forwarded waterfall rejects: with the AbortSignal's reason when the stream was aborted, otherwise with `Error('api-remotes: forwarded Remote event source ended')`; queued emit frames are dropped | `if (signal.aborted) return signal.reason` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:133`), yes arm; the no arm returns the generic end error at `vendor/dsh-harness/packages/api/remotes/src/index.ts:134` | `vendor/dsh-harness/packages/api/remotes/src/index.ts:133` | `abort.abort(new Error('forwarded event source removed'))` → the pending waterfall rejects with that exact error | queued frames split at `if ('context' in dispatch) dispatch.reject(reason)` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:104`); the signal is Gateway-owned |
| `B11` | all namespaces mounted | all 30 namespaces are mounted on `ctx.remote`; the returned disposer unmounts them in reverse mount order | no rejection: `disposers.push(await ctx.remote.$mount(contribution))` (`vendor/dsh-harness/packages/api/remotes/src/client/index.ts:209`) resolves for every contribution of the `for` loop (`vendor/dsh-harness/packages/api/remotes/src/client/index.ts:199`), so the `catch` is not taken | `vendor/dsh-harness/packages/api/remotes/src/client/index.ts:209` | a Client root whose Gateway provides every selected namespace → `ctx.remote.job`, `ctx.remote.session`, … available | default; cross: `dsh-api-gateway` owns `$mount` |
| `B12` | mount failure | previously mounted namespaces are unmounted in reverse mount order and the original error rejects `apply`; none of this assembly's namespaces stays mounted | `} catch (error) {` (`vendor/dsh-harness/packages/api/remotes/src/client/index.ts:211`), any `$mount` rejection | `vendor/dsh-harness/packages/api/remotes/src/client/index.ts:211` | `goalsRemote` (7th in the array) rejects → the 6 already mounted are disposed, then the same error is thrown | cross: `dsh-api-gateway` |

Excluded, because no caller can tell which way they went: `if (this.done) return false` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:93`) — queue-closed guard whose only visible consequence is `B09`; `if (this.done) return` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:100`) — idempotent teardown guard; `if ('context' in dispatch)` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:104`) — dispatch-kind split folded into `B10`; `if (this.done || signal.aborted) return` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:114`) — iterator exit check; the `while (this.buffer.size > 0)` drain and `this.waiter?.()` wakeups (`vendor/dsh-harness/packages/api/remotes/src/index.ts:95`, `vendor/dsh-harness/packages/api/remotes/src/index.ts:115`) — internal buffering; the `try` in the Client `apply` (`vendor/dsh-harness/packages/api/remotes/src/client/index.ts:198`) — its two outcomes are `B11` and `B12`.

## Selection paths

```mermaid
flowchart TD
  E1(["Cordis Loader: Host apply (api-remotes)"])
  E2(["Client stream closes or the source ends"])
  P0{"event in API_REMOTE_FORWARDED_EVENTS?<br/>vendor/dsh-harness/packages/api/remotes/src/index.ts:52"}
  P1{"mode === 'emit'<br/>vendor/dsh-harness/packages/api/remotes/src/index.ts:54"}
  P2{"!isJsonValue(arg)<br/>vendor/dsh-harness/packages/api/remotes/src/index.ts:166"}
  P3{"'resources' in entry<br/>vendor/dsh-harness/packages/api/remotes/src/index.ts:55"}
  P4{"carrierAgent === undefined<br/>vendor/dsh-harness/packages/api/remotes/src/index.ts:66"}
  P5{"agent === undefined || agent !== carrierAgent<br/>vendor/dsh-harness/packages/api/remotes/src/index.ts:68"}
  P6{"!queue.push(dispatch)<br/>vendor/dsh-harness/packages/api/remotes/src/index.ts:159"}
  P7{"outcome.kind === 'result'<br/>vendor/dsh-harness/packages/api/remotes/src/index.ts:151"}
  P8{"signal.aborted<br/>vendor/dsh-harness/packages/api/remotes/src/index.ts:133"}
  B01["B01 event outside allowlist: no frame (default)"]
  B02["B02 emit frame, global resource"]
  B03["B03 emit frame with resource readers"]
  B04["B04 non-JSON emit argument: throw"]
  B05["B05 waterfall without carrier: local next()"]
  B06["B06 waterfall Agent mismatch: TypeError"]
  B07["B07 Client result: local chain skipped"]
  B08["B08 Client next: local chain runs"]
  B09["B09 source closed: local fallback"]
  B10["B10 pending waterfall rejects on shutdown"]
  E1 --> P0
  P0 -- "no" --> B01
  P0 -- "yes" --> P1
  P1 -- "yes" --> P2
  P1 -- "no" --> P4
  P2 -- "yes" --> B04
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> B02
  P4 -- "yes" --> B05
  P4 -- "no" --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  P6 -- "yes" --> B09
  P6 -- "no" --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> B08
  E2 --> P8
  P8 -- "yes: signal.reason" --> B10
  P8 -- "no: ended error" --> B10
```

```mermaid
flowchart TD
  E3(["Client Loader: api-remotes/client (apply)"])
  P9{"catch (error): did a $mount reject?<br/>vendor/dsh-harness/packages/api/remotes/src/client/index.ts:211"}
  B11["B11 all 30 namespaces mounted; disposer unwinds in reverse"]
  B12["B12 rollback mounted namespaces and rethrow"]
  E3 --> P9
  P9 -- "no: every mount resolves" --> B11
  P9 -- "yes: a $mount rejected" --> B12
```

## Invariants and traps

- `API_REMOTE_FORWARDED_EVENTS` is the single control point: the Host loop reads it (`vendor/dsh-harness/packages/api/remotes/src/index.ts:52`), the type face projects it (`vendor/dsh-harness/packages/api/remotes/src/types.ts:15`), and both compiler faces list `src/remote-events.ts` (`vendor/dsh-harness/packages/api/remotes/tsconfig.host.json:10`, `vendor/dsh-harness/packages/api/remotes/tsconfig.client.json:10`). Adding an event means adding one array entry; there is no second list to update.
- Registration is an effect: `ctx.effect(() => ctx.typertGateway.registerRemoteEvents(remoteEventSource(ctx), { home: homedir() }), 'api-remotes: forwarded Cordis event source')` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:42`) — disposing the plugin removes the source and aborts active streams, while each stream owns its own queue and listener set (`vendor/dsh-harness/packages/api/remotes/src/index.ts:50`).
- Every allowlisted listener attaches synchronously before the source factory returns (the `map` at `vendor/dsh-harness/packages/api/remotes/src/index.ts:52` runs before `queue.iterate` at `vendor/dsh-harness/packages/api/remotes/src/index.ts:80`); the Gateway publishes readiness immediately afterwards, so an `await` inserted before the `map` drops early events.
- A waterfall request must carry the exact carrier Agent object, not an equal one: `carrierKeyOf(this)` and `request.agent` are compared by identity (`vendor/dsh-harness/packages/api/remotes/src/index.ts:65`, `vendor/dsh-harness/packages/api/remotes/src/index.ts:68`), and a mismatch throws from the listener (`vendor/dsh-harness/packages/api/remotes/src/index.ts:69`).
- Emit arguments are validated and then forwarded by reference, not snapshotted: `assertJsonArgs` returns `args as JsonValue[]` (`vendor/dsh-harness/packages/api/remotes/src/index.ts:170`). A listener that mutates a payload object after `emit` changes the frame the Client later reads — not enforced.
- Client teardown is reverse mount order, and `disposers.reverse()` mutates the captured array in place on both paths (`vendor/dsh-harness/packages/api/remotes/src/client/index.ts:212`, `vendor/dsh-harness/packages/api/remotes/src/client/index.ts:218`); a second call of the returned disposer would unmount in mount order instead — not enforced.
- The mount list is a static set of value imports plus a hard-coded array (`vendor/dsh-harness/packages/api/remotes/src/client/index.ts:4`, `vendor/dsh-harness/packages/api/remotes/src/client/index.ts:199`); there is no runtime discovery, so a new namespace needs both edits.

## Verify

```sh
cd vendor/dsh-harness
pnpm exec vitest run packages/api/remotes/tests/remote-events.host.spec.ts
pnpm run build:artifacts && pnpm exec vitest run --config vitest.e2e.config.ts packages/api/remotes/tests/built-lib.e2e.ts
```

The second command self-skips when the built artifacts are absent (`vendor/dsh-harness/packages/api/remotes/tests/built-lib.e2e.ts:33`).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. (`src/client/` is a second compiler face of this same package, not a nested root.)

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/api/remotes`
<!-- study:end -->
