# @deepseek-ai/dsh-sdk-client

<!-- study:begin -->
## Scope

A pure library (no Cordis registration) that gives an importer agent turns: it spawns a same-version `dsh --profile sdk` runtime as a subprocess, speaks the `@deepseek-ai/dsh-sdk-protocol` JSON-RPC wire over its stdio, and returns a `RunResult` per input. Two layers own that: `DeepSeekHarness`/`HarnessSession` route text-or-blocks through `session/query`, gate on the input's receipt, and collect the notifications that belong to it; `HarnessClient` owns the child process, the request/response correlation, a per-subscription notification fan-out with session-tree scoping, and a stdin-EOF → SIGTERM → SIGKILL teardown that ends only at an observed exit. Every failure the caller meets is one of four exported error classes.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported class `DeepSeekHarness` (constructor + `start`) | `const h = new DeepSeekHarness({ model, cwd }); await h.start()` | `vendor/dsh-harness/packages/sdk/client/src/api.ts:70` |
| exported fn `DeepSeekHarness.run` | `await h.run('hi', { sessionId, onNotification })` | `vendor/dsh-harness/packages/sdk/client/src/api.ts:127` |
| exported fn `HarnessSession.run` | `await session.run([{ type: 'text', text: 'hi' }])` | `vendor/dsh-harness/packages/sdk/client/src/api.ts:260` |
| exported fn `DeepSeekHarness.close` / `[Symbol.asyncDispose]` | `await h.close()`, `await using h = new DeepSeekHarness()` | `vendor/dsh-harness/packages/sdk/client/src/api.ts:136` |
| exported class `HarnessClient` (constructor + `start` + `initialize`) | `const c = new HarnessClient({ profile: 'sdk' }); c.start(); await c.initialize({ cwd, provider, model })` | `vendor/dsh-harness/packages/sdk/client/src/client.ts:219` |
| exported fn `HarnessClient.request` | `await c.request('session/query', params, 5_000)` | `vendor/dsh-harness/packages/sdk/client/src/client.ts:408` |
| exported fn `HarnessClient.subscribe` / `subscribeSessionTree` | `const sub = c.subscribeSessionTree('session-abc')` | `vendor/dsh-harness/packages/sdk/client/src/client.ts:450` |
| exported fn `HarnessClient.onRequest` | `c.onRequest(async (method, params) => result)` | `vendor/dsh-harness/packages/sdk/client/src/client.ts:320` |
| exported fn `HarnessClient.close` | `await c.close()` | `vendor/dsh-harness/packages/sdk/client/src/client.ts:488` |
| launch / timeout options (`dshBin`, `profile`, `patches`, `dshHome`, `env`, `*TimeoutMs`) | `new DeepSeekHarness({ dshBin: '/abs/dsh', patches: ['p.yml'], env })` | `vendor/dsh-harness/packages/sdk/client/src/launch.ts:128` |
| exported errors (`RequestTimeoutError`, `SdkProtocolError`, `TransportClosedError`, `JsonRpcResponseError`) | `if (err instanceof TransportClosedError) …` | `vendor/dsh-harness/packages/sdk/client/src/index.ts:14` |

Excluded, because they add no decision a caller can observe: `DeepSeekHarness.session`/`resumeSession` and the working-directory pair forward one wire method and throw `SdkProtocolError` when the reply lacks a field (`vendor/dsh-harness/packages/sdk/client/src/client.ts:357`, `vendor/dsh-harness/packages/sdk/client/src/client.ts:393`) — that rejection runs for every call, so it is recorded under Invariants, not as a row. `validatedSessionEvent` is the same validation `RunActivity.record` applies to every frame (`vendor/dsh-harness/packages/sdk/client/src/api.ts:193`), so it is also an invariant.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | command routing | the run leaves the prompt loop and resolves from the completion: `finalResponse`/`finishReason` come from `session.query.completed`, not from the idle edge | `response.kind === 'command'` | `vendor/dsh-harness/packages/sdk/client/src/api.ts:266` | `session.run('/compact')` where the runtime answers `{"kind":"command","execution":{…}}` | the arm is chosen by the `session/query` result kind (`vendor/dsh-harness/packages/sdk/client/src/client.ts:603`), never by input text |
| `B02` | prompt idle wait (default) | the run resolves after the whole session reports `idle`: `finalResponse` is the concatenated text of the last `assistant/message`, `finishReason` the last `turn/end` reason kind or `null` | `notification.params.status === 'idle'` | `vendor/dsh-harness/packages/sdk/client/src/api.ts:295` | `session.run('hi')` with no command handler in the profile | default path of both `run` rows; the same loop ignores other sessions' status frames (`vendor/dsh-harness/packages/sdk/client/src/api.ts:294`); `onNotification` never sees `session.query.completed` (`vendor/dsh-harness/packages/sdk/client/src/api.ts:187`) |
| `B03` | foreign command completion ignored | a `session.query.completed` for a different command does not end this run; the loop consumes it and keeps waiting | `params.commandId !== response.execution.commandId` | `vendor/dsh-harness/packages/sdk/client/src/api.ts:275` | two overlapping `session.run('/status')` calls on one session | only the completion matching this run's receipt returns; a malformed completion identity rejects instead (`vendor/dsh-harness/packages/sdk/client/src/api.ts:272`) |
| `B04` | command lifecycle completion | with a matching `command/done` the command run resolves with the completion's values; without one it rejects `SdkProtocolError('Command completion is missing matching lifecycle events')` | `event?.type === 'command/done'` | `vendor/dsh-harness/packages/sdk/client/src/api.ts:195` | `/status` (state-only) whose lifecycle events are queued before the RPC response | the gate that throws is `vendor/dsh-harness/packages/sdk/client/src/api.ts:210`; only events whose `commandId` matches count (`vendor/dsh-harness/packages/sdk/client/src/api.ts:196`) |
| `B05` | session id minting | an input without an id runs on a fresh `session-<uuid>`: history does not carry across calls | `options?.sessionId` | `vendor/dsh-harness/packages/sdk/client/src/api.ts:128` | `await h.run('hi')` twice, no `sessionId` → two distinct session ids in `RunResult.sessionId` | id minted at `vendor/dsh-harness/packages/sdk/client/src/api.ts:106`; passing an id reuses that session's history |
| `B06` | initialize keys omitted | `reasoningEffort`, `maxTokens` and `approvalRequests` are absent from the `initialize` params when undefined, so the runtime applies its own defaults | `this.reasoningEffort === undefined` | `vendor/dsh-harness/packages/sdk/client/src/api.ts:78` | `new DeepSeekHarness({ model: 'deepseek-v4-flash' })` with no `reasoningEffort` | the three spreads are adjacent (`vendor/dsh-harness/packages/sdk/client/src/api.ts:78`–`80`); `approvalRequests: true` only works with `onRequest` installed between `client.start()` and `harness.start()` (`vendor/dsh-harness/packages/sdk/client/src/types.ts:69`) |
| `B07` | no per-request deadline (default) | the request settles only when the runtime answers; only transport loss or `close()` rejects it | `timeout === undefined` | `vendor/dsh-harness/packages/sdk/client/src/client.ts:421` | `new HarnessClient({})` then `request('session/query', p)` against a hung method | `requestTimeoutMs` defaults to undefined (`vendor/dsh-harness/packages/sdk/client/src/types.ts:47`); the bounded arm aborts with `RequestTimeoutError` and drops only the pending entry (`vendor/dsh-harness/packages/sdk/client/src/client.ts:426`) |
| `B08` | error class pass-through | a wire error response and an elapsed bound surface unchanged as `JsonRpcResponseError` / `RequestTimeoutError`; any other transport failure becomes a `TransportClosedError` carrying description, exit code and stderr tail | `error instanceof JsonRpcResponseError \|\| error instanceof RequestTimeoutError` | `vendor/dsh-harness/packages/sdk/client/src/client.ts:436` | runtime answers `{"error":{"code":-32601}}` → `JsonRpcResponseError`; runtime killed mid-request → `TransportClosedError` with `exit code: null` | the wrapper is `closedError` (`vendor/dsh-harness/packages/sdk/client/src/client.ts:565`), fed by a 400-line stderr tail (`vendor/dsh-harness/packages/sdk/client/src/client.ts:34`) |
| `B09` | subscription born failed | `subscribe`/`subscribeSessionTree` after close or runtime death returns a handle whose `next()` rejects at once instead of waiting forever | `this.closeTask !== undefined \|\| this.exitCode !== undefined \|\| this.spawnError !== undefined` | `vendor/dsh-harness/packages/sdk/client/src/client.ts:454` | `c.subscribeSessionTree(id)` after `await c.close()` | such a handle is never registered in the fan-out map (`vendor/dsh-harness/packages/sdk/client/src/client.ts:456`) |
| `B10` | filter decides delivery | the per-subscription predicate drops unmatched notifications; a throwing predicate detaches and fails only that subscription, siblings and the read loop keep running | `this.state.filter === undefined \|\| this.state.filter(notification)` | `vendor/dsh-harness/packages/sdk/client/src/client.ts:159` | `c.subscribe(n => n.method === 'session.status')` receives only status frames | throwing case at `vendor/dsh-harness/packages/sdk/client/src/client.ts:160`; `close()` clears the queue and rejects waiters (`vendor/dsh-harness/packages/sdk/client/src/client.ts:135`) |
| `B11` | runtime-request routing | a runtime request other than `user-question/ask` goes to the handler installed by `onRequest`; without one the frame is answered with an `SdkProtocolError` response | `method !== 'user-question/ask'` | `vendor/dsh-harness/packages/sdk/client/src/client.ts:276` | runtime sends `session/approval` after `c.onRequest(h)` | `user-question/ask` needs `onUserQuestion`, else a protocol error (`vendor/dsh-harness/packages/sdk/client/src/client.ts:281`); a `user-question.cancelled` notification aborts that question's signal (`vendor/dsh-harness/packages/sdk/client/src/client.ts:306`) |
| `B12` | lineage-scoped subagent routing | `subagent.started`/`subagent.finished` reach a tree subscriber by parent lineage; every other method routes by `params.sessionId`, so descendant-session frames land in the root run's `RunResult.notifications` | `notification.method === 'subagent.started' \|\| notification.method === 'subagent.finished'` | `vendor/dsh-harness/packages/sdk/client/src/client.ts:472` | a subagent's `session.event` frames appear in the root run's `notifications` | lineage edges are learnt only from `subagent.started` (`vendor/dsh-harness/packages/sdk/client/src/client.ts:521`); ancestry is walked up the recorded map (`vendor/dsh-harness/packages/sdk/client/src/client.ts:526`) |
| `B13` | built executable launch | the child argv is the built `dsh` bin under `--profile <profile>`, with no tsx loader and no internal patch | `existsSync(bin)` | `vendor/dsh-harness/packages/sdk/client/src/launch.ts:92` | an installed `@deepseek-ai/dsh@0.2.2-rc.5` whose built bin exists | the other arm runs `node --import tsx/esm src/bin.ts` plus `src/sdk-source.cordis.patch.yml` and `TSX_TSCONFIG_PATH` (`vendor/dsh-harness/packages/sdk/client/src/launch.ts:105`), and throws when those source files are missing (`vendor/dsh-harness/packages/sdk/client/src/launch.ts:98`) |
| `B14` | environment replacement | passing `env` replaces the parent environment entirely for the child; omitting it reads the parent env at spawn time | `options.env ?? process.env` | `vendor/dsh-harness/packages/sdk/client/src/launch.ts:146` | `new HarnessClient({ env: { PATH, DEEPSEEK_API_KEY } })` — the child sees exactly that plus `DSH_HOME`/`TSX_TSCONFIG_PATH` | caller owns credential policy (`vendor/dsh-harness/packages/sdk/client/src/types.ts:38`); `DSH_HOME` is layered over the object at `vendor/dsh-harness/packages/sdk/client/src/launch.ts:148` |
| `B15` | POSIX termination ladder | `close()` sends stdin EOF, then SIGTERM after `disposeEofGraceMs` (6000), then SIGKILL after `disposeGraceMs` (3000); on Windows the SIGTERM tier is skipped | `platform !== 'win32'` | `vendor/dsh-harness/packages/sdk/client/src/dispose.ts:93` | `await h.close()` while the runtime ignores stdin EOF: it dies by SIGTERM at ~6 s | graces defaulted at `vendor/dsh-harness/packages/sdk/client/src/client.ts:505`–`506`; close resolves only on an observed exit (`vendor/dsh-harness/packages/sdk/client/src/dispose.ts:98`) |

## Selection paths

```mermaid
flowchart TD
  E1(["run(input, options)<br/>vendor/dsh-harness/packages/sdk/client/src/api.ts:127"])
  P1{"response.kind === 'command'<br/>vendor/dsh-harness/packages/sdk/client/src/api.ts:266"}
  C1(["await subscription.next()<br/>vendor/dsh-harness/packages/sdk/client/src/api.ts:269"])
  P2{"params.commandId !== response.execution.commandId<br/>vendor/dsh-harness/packages/sdk/client/src/api.ts:275"}
  P3{"event?.type === 'command/done'<br/>vendor/dsh-harness/packages/sdk/client/src/api.ts:195"}
  P4{"notification.params.status === 'idle'<br/>vendor/dsh-harness/packages/sdk/client/src/api.ts:295"}
  ID{"options?.sessionId<br/>vendor/dsh-harness/packages/sdk/client/src/api.ts:128"}
  E1 --> P1
  E1 --> ID
  P1 -- "yes" --> B01["B01 command routing"]
  P1 -- "yes" --> C1
  P1 -- "no" --> P4
  C1 --> P2
  P2 -- "yes" --> B03["B03 foreign completion ignored"]
  P2 -- "no" --> P3
  P3 -- "yes" --> B04["B04 command lifecycle complete"]
  P4 -- "yes" --> B02["B02 prompt idle wait (default)"]
  ID -- "unset" --> B05["B05 fresh session id per call"]
```

```mermaid
flowchart TD
  L(["new DeepSeekHarness(options)<br/>vendor/dsh-harness/packages/sdk/client/src/launch.ts:128"])
  P13{"existsSync(bin)<br/>vendor/dsh-harness/packages/sdk/client/src/launch.ts:92"}
  P14{"options.env ?? process.env<br/>vendor/dsh-harness/packages/sdk/client/src/launch.ts:146"}
  S(["await harness.start()<br/>vendor/dsh-harness/packages/sdk/client/src/api.ts:70"])
  P6{"this.reasoningEffort === undefined<br/>vendor/dsh-harness/packages/sdk/client/src/api.ts:78"}
  Q(["client.request(method, params, timeoutMs)<br/>vendor/dsh-harness/packages/sdk/client/src/client.ts:408"])
  P7{"timeout === undefined<br/>vendor/dsh-harness/packages/sdk/client/src/client.ts:421"}
  P8{"error instanceof JsonRpcResponseError || error instanceof RequestTimeoutError<br/>vendor/dsh-harness/packages/sdk/client/src/client.ts:436"}
  W8(["closedError(message)<br/>vendor/dsh-harness/packages/sdk/client/src/client.ts:439"])
  SUB(["client.subscribe(filter) / subscribeSessionTree(id)<br/>vendor/dsh-harness/packages/sdk/client/src/client.ts:450"])
  P9{"this.closeTask !== undefined || this.exitCode !== undefined || this.spawnError !== undefined<br/>vendor/dsh-harness/packages/sdk/client/src/client.ts:454"}
  P10{"this.state.filter === undefined || this.state.filter(notification)<br/>vendor/dsh-harness/packages/sdk/client/src/client.ts:159"}
  P12{"notification.method === 'subagent.started' || notification.method === 'subagent.finished'<br/>vendor/dsh-harness/packages/sdk/client/src/client.ts:472"}
  SRV(["runtime request frame<br/>vendor/dsh-harness/packages/sdk/client/src/client.ts:275"])
  P11{"method !== 'user-question/ask'<br/>vendor/dsh-harness/packages/sdk/client/src/client.ts:276"}
  CL(["client.close()<br/>vendor/dsh-harness/packages/sdk/client/src/client.ts:488"])
  P15{"platform !== 'win32'<br/>vendor/dsh-harness/packages/sdk/client/src/dispose.ts:93"}
  W15(["SIGKILL directly<br/>vendor/dsh-harness/packages/sdk/client/src/dispose.ts:98"])
  L --> P13
  L --> P14
  P13 -- "yes" --> B13["B13 built executable launch"]
  P14 -- "object given" --> B14["B14 environment replaced"]
  S --> P6
  P6 -- "yes" --> B06["B06 optional initialize keys omitted"]
  Q --> P7
  Q --> P8
  P7 -- "yes" --> B07["B07 no per-request deadline (default)"]
  P8 -- "yes" --> B08["B08 error class pass-through"]
  P8 -- "no" --> W8
  SUB --> P9
  SUB --> P10
  SUB --> P12
  P9 -- "yes" --> B09["B09 subscription born failed"]
  P10 -- "yes" --> B10["B10 filter decides delivery"]
  P12 -- "yes" --> B12["B12 lineage-scoped subagent routing"]
  SRV --> P11
  P11 -- "yes" --> B11["B11 unknown request routed to onRequest"]
  CL --> P15
  P15 -- "yes" --> B15["B15 POSIX SIGTERM before SIGKILL"]
  P15 -- "no" --> W15
```

## Invariants and traps

- `cwd` is absolutised in the constructor, before the handshake: `resolve(options.cwd ?? options.processCwd ?? process.cwd())` — the child re-resolves the wire cwd, so a relative value would double-resolve (`worker` → `worker/worker`) — enforced at `vendor/dsh-harness/packages/sdk/client/src/api.ts:41`.
- Version parity is enforced before spawn: `dshManifest.version !== clientManifest.version` throws, so a client at another dsh version cannot launch the installed one — `vendor/dsh-harness/packages/sdk/client/src/launch.ts:58`. A caller-supplied `dshBin` bypasses the check and every patch (`vendor/dsh-harness/packages/sdk/client/src/launch.ts:133`).
- Internal patches come first: caller `patches` are appended after the source compatibility patch and applied below it, so a caller patch overrides it — `vendor/dsh-harness/packages/sdk/client/src/launch.ts:137`.
- `HarnessClient.close()` is permanent: `closeTask` is set before any await, and a later `start()` throws `TransportClosedError` — `vendor/dsh-harness/packages/sdk/client/src/client.ts:489`, `vendor/dsh-harness/packages/sdk/client/src/client.ts:220`. A failed handshake installs a fresh client only while the harness is not closed (`vendor/dsh-harness/packages/sdk/client/src/api.ts:92`); if cleanup also fails, the failed client is kept and an `AggregateError` ordered `[handshake, cleanup]` is thrown (`vendor/dsh-harness/packages/sdk/client/src/api.ts:87`).
- Every collected event passes `validatedSessionEvent` before it reaches the observer or `RunResult.events`: a malformed frame or an unknown abort reason rejects the run instead of being skipped — `vendor/dsh-harness/packages/sdk/client/src/api.ts:193`, `vendor/dsh-harness/packages/sdk/client/src/api.ts:348`, `vendor/dsh-harness/packages/sdk/client/src/api.ts:326`.
- Subscription `close()` drops queued notifications, but the runtime-death `fail()` keeps the queue drainable and only rejects pending waiters; the first failure wins — `vendor/dsh-harness/packages/sdk/client/src/client.ts:135`, `vendor/dsh-harness/packages/sdk/client/src/client.ts:145`.
- A request timeout is abandonment, not cancellation: the transport drops its pending entry and the server-side work runs on until `close()` — `vendor/dsh-harness/packages/sdk/client/src/client.ts:425`.
- Teardown resolves only on an observed exit edge; a child that survives SIGKILL rejects `close()` with `did not exit within …ms after SIGKILL was accepted|refused` — `vendor/dsh-harness/packages/sdk/client/src/dispose.ts:58`.
- `approvalRequests: true` is only safe when `onRequest` is installed after `client.start()` and before `harness.start()`; otherwise the approval frame is answered with a protocol error (`B11`) — documented, not enforced: `vendor/dsh-harness/packages/sdk/client/src/types.ts:69`.
- The wire is owned elsewhere: framing, method names and `JsonRpcResponseError` come from the sibling `vendor/dsh-harness/packages/sdk/protocol/` (`vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:18`) — cross: `packages/sdk/protocol`.

## Verify

```
pnpm exec vitest run packages/sdk/client/tests
pnpm exec vitest run packages/sdk/client/tests/sdk-client.spec.ts
pnpm run typecheck
```

The suites drive a `tests/fake-runtime.ts` child, so they need no API key; they never spawn the real `dsh` profile.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The wire protocol it speaks is a sibling package, `vendor/dsh-harness/packages/sdk/protocol/`, not a nested unit of this one.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/sdk/client`
<!-- study:end -->
