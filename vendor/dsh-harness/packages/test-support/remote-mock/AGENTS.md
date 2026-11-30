# remote-mock (`@deepseek-ai/dsh-remote-mock`)

<!-- study:begin -->
## Scope

A test-only fake of the Host side of Typert Remote traffic, keyed by endpoint name (`<namespace>/<method>`). Callers register answers (a value or a positional-arg handler) and stream scripts, then get back either native Vitest spies under `mock.remote` or the `ClientConnectionRpc` carrier face `mock.rpc`; both faces answer from the same per-endpoint defaults, so a whole-client spec that boots real client plugins sees scripted Host responses without an HTTP carrier. The unit's own job is endpoint resolution, scripted stream state, and a log of what the client asked for — it does not model envelopes, payload matching, or the wire.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported static factory | `RemoteMock.create({ host? })` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:102` |
| exported class, native proxy | `mock.remote.<namespace>.<method>(...args)` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:132` |
| exported method (unary core) | `mock.dispatch(endpoint, args)` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:243` |
| exported method (stream core) | `mock.open(endpoint, args, signal, uplink?)` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:294` |
| exported `mock.rpc` (carrier) | `mock.rpc.call(channel, endpoint, payload, signal)` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:154` |
| exported `mock.rpc` (carrier) | `mock.rpc.open(channel, endpoint, payload, signal, uplink)` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:161` |
| registration methods | `mock.unary(endpoint, rule)`, `mock.stream(endpoint, script?)`, `mock.load(table)` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:180` |
| declaration query | `mock.modeOf(endpoint)`, `mock.endpoints()` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:215` |
| stream control | `mock.streams.push/end/fail(endpoint, …, where?)`, `mock.streams.opened/drained` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:138` |
| log readers | `mock.log.calls/streams/requests/unmatched(endpoint?)` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:135` |
| teardown assertion | `mock.assertNoUnmatched()` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:348` |
| script/handle helpers | `frames(items)`, `openStream(initial?)`, `streamHandle(source)`, `streamMethod(generator)`, `ok(value)` | `vendor/dsh-harness/packages/test-support/remote-mock/src/streams.ts:68` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | `$events` ready frame | `create()` registers one stream `$events` that pushes `{ type: 'ready', clientId: 'mock-client-<n>', host }` and stays open, so the assembled client reaches `connected` | `options.host ?? { home: '/home/mock' }` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:104` | `RemoteMock.create()` then open `$events` → `host.home === '/home/mock'` | default `host`; `clientId` counts per instance (`:107-108`), script registered at `:106` |
| `B02` | proxy default = unary spy | an accessed method is a native spy whose implementation answers from the unary default; without one it throws synchronously, logged as a miss | `return undefined` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:218` | `create().remote.settings.describe()` with no registration → throws `remote-mock: no rule for settings/describe` | default path of `mock.remote`; the proxy's ternary takes the `unaryMock` arm at `:123` |
| `B03` | proxy declared stream | the accessed method returns a `MockClientStream`: iterate for script frames, `send()`/`end()` feed `StreamHandle.uplink`, `dispose()` cancels | `if (this.scripts.has(endpoint)) return 'stream'` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:216` | `.stream('session/follow', frames([a]))` then `[...mock.remote.session.follow()]` → `[a]` | stream declarations win over unary defaults (`:216` before `:217`) |
| `B04` | registered rule answers | function rule → computed from the positional args (sync throw becomes a rejection); any other value → returned verbatim, including `undefined` | `return isRuleFn(rule) ? answerOf(rule, args) : rule` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:278` | `.unary('session/list', (...args) => ok(args))` → the handler is called; `.unary('session/list', ok({ items: [] }))` → that object | latest default per endpoint only (`:181`); `answerOf` converts a sync throw (`:384-390`) |
| `B05` | unmatched unary (default) | `dispatch`/`rpc.call` reject with `remote-mock: no rule for <endpoint>; registered: …` and the log records a miss | `if (!this.unaryDefaults.has(endpoint)) {` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:273` | `create().dispatch('nope/x', [])` → rejection; `log.unmatched()` → `[{ endpoint: 'nope/x', mode: 'unary' }]` | default path of `dispatch`; miss is logged before the throw (`:274-275`), no `calls()` entry |
| `B06` | rule failed | the call rejects with the rule's error and its log entry ends `state: 'failed'` with the error as `result` | `} catch (error) {` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:254` | `.unary('a/b', () => { throw new Error('boom') })` then `dispatch('a/b', [])` → rejects `boom`, `log.calls('a/b')[0].state === 'failed'` | a `MissingUnaryRule` escaping the mock is rethrown earlier (`:248`) and never reaches this catch |
| `B07` | stream miss (default) | `open`/`rpc.open` throws `remote-mock: no rule for <endpoint>` and logs `mode: 'stream'`; nothing is pushed | `if (script === undefined) {` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:328` | `create().stream('job/attach')` then `open('job/attach', [], idle())` → throws | default path of `open`; a scriptless `streams:[]` declaration is exactly this case |
| `B08` | `stream()` keeps an existing script | re-declaring a stream without a script leaves the registered script running | `if (script !== undefined \|\| !this.scripts.has(endpoint)) this.scripts.set(endpoint, script)` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:193` | `.stream('e', frames([1])).stream('e')` then open → still yields `1` | how a spec replaces `$events`: pass a script; `load({ streams: [...] })` only declares |
| `B09` | trailing signal split off | a direct stream call with a trailing `AbortSignal` gets it popped: aborting it cancels the stream (`state: 'cancelled'`) and ends the iteration without throwing; without one a private never-aborting signal is used | `args.at(-1) instanceof AbortSignal ? args.pop() as AbortSignal : new AbortController().signal` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:313` | `const s = mock.remote.job.attach('j1', controller.signal); controller.abort()` → `log.streams('job/attach')[0].state === 'cancelled'` | the pop happens in the native mock, so `.mock.calls` still contains the signal |
| `B10` | carrier owns the uplink | a stream opened through `rpc.open` has no handle-owned uplink, so the returned handle's `send()` throws `uplink belongs to the carrier that opened the stream` | `if (this.uplink === undefined) {` | `vendor/dsh-harness/packages/test-support/remote-mock/src/streams.ts:310` | `const h = mock.rpc.open('/api', 'job/attach', { args: [] }, idle(), uplink()); h.send('x')` → throws | ownership decided at `remote-mock.ts:334`; direct calls get a `HandleUplink` (`:335`) |
| `B11` | aborted carrier call | the call rejects with `signal.reason` when it is an `Error`, else with `remote-mock: call aborted`; the underlying call keeps a handler | `if (signal.aborted) abort()` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:411` | `const p = mock.rpc.call('/api', 'session/list', { args: [] }, controller.signal); controller.abort(new Error('stop'))` → rejects `stop` | abort only while the call is in flight (a settled promise ignores it); wrapper chosen at `:157`, reason at `:408` |
| `B12` | array payload | `{ args: [...] }` is delivered as the positional argument list | `if (Array.isArray(args)) return args` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:396` | `mock.rpc.call('/api', 'session/list', { args: [{}] })` → the rule and the log see one arg `{}` | the form the whole-client proxies send; default form for hand-written calls |
| `B13` | one-object payload | `{ args: { … } }` is delivered as a single positional arg, the object itself | `if (typeof args === 'object' && args !== null) return [args]` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:397` | `mock.rpc.call('/api', '$events/result', { args: { clientId: 'c' } })` → handler receives `{ clientId: 'c' }` | the form the Gateway's own endpoints send |
| `B14` | payload not `{ args }` (default) | `rpc.call`/`rpc.open` fail with a `TypeError` naming the endpoint and the required payload form | `if (typeof payload === 'object' && payload !== null && 'args' in payload) {` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:394` | `mock.rpc.call('/api', 'session/list', {})` → rejects `TypeError` | default path of payload normalization; the false arm throws at `:399`; `null`, a string, and `{ args: null }` all land here |
| `B15` | unmatched assertion | throws `remote-mock: N unmatched request(s):` listing each endpoint and mode plus the registered endpoints; silent when no miss was recorded | `if (unmatched.length === 0) return` | `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:350` | `mock.dispatch('nope/x', [])` (caught) then `mock.assertNoUnmatched()` → throws naming `nope/x (unary)` | default is silence; misses accumulate for the mock's lifetime (`log.ts:128-130`) |

Excluded, because the caller observes no different value:

- `mock.streams.push/end/fail` — one decision, the open-state filter at `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:366`, and the returned count is the number of streams touched; its consequence is the drop trap below, not a response field.
- `mock.streams.opened` / `drained` — timing only: `opened` resolves immediately once `streams(endpoint).length >= count` (`vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:143`), otherwise waits for the next open; no payload differs.
- `mock.log.calls/streams/unmatched` — projections over stored mutable entries (`vendor/dsh-harness/packages/test-support/remote-mock/src/log.ts:79`); the one output-changing filter is in `requests()` and is listed under traps.
- `modeOf` returning `'unary'` (`vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:217`) — same arm as B02 for the proxy, and not consulted by `dispatch`/`open`.
- proxy `then`/symbol guard (`vendor/dsh-harness/packages/test-support/remote-proxy.ts:20`) — a trap below; it has no branch of its own because the outcome is always `undefined`.

## Selection paths

```mermaid
flowchart TD
  E_CREATE(["RemoteMock.create(options)"])
  E_PROXY(["mock.remote.namespace.method(...)"])
  E_REG(["mock.stream(endpoint, script?)"])
  E_DISPATCH(["mock.dispatch(endpoint, args)"])
  E_ASSERT(["mock.assertNoUnmatched()"])
  E_OPEN(["mock.open(endpoint, args, signal)"])
  E_CALL(["mock.rpc.call(channel, endpoint, payload, signal)"])
  E_ROPEN(["mock.rpc.open(channel, endpoint, payload, signal, uplink)"])

  E_CREATE -- "options.host ?? { home: '/home/mock' }<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:104" --> B01["B01 $events ready frame"]

  E_PROXY -- "if (this.scripts.has(endpoint)) return 'stream'<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:216" --> B03["B03 scripted stream handle"]
  E_PROXY -- "return undefined<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:218" --> B02["B02 default unary spy"]

  E_REG -- "script !== undefined<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:193" --> B08["B08 keeps existing script"]

  E_DISPATCH -- "if (!this.unaryDefaults.has(endpoint)) {<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:273" --> B05["B05 unmatched unary"]
  E_DISPATCH -- "return isRuleFn(rule) ? answerOf(rule, args) : rule<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:278" --> B04["B04 registered rule answer"]
  E_DISPATCH -- "} catch (error) {<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:254" --> B06["B06 rule failed"]

  E_ASSERT -- "if (unmatched.length === 0) return<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:350" --> B15["B15 unmatched assertion"]

  E_OPEN -- "if (script === undefined) {<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:328" --> B07["B07 stream miss"]
  E_ROPEN -- "if (script === undefined) {<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:328" --> B07
  E_OPEN -- "args.at(-1) instanceof AbortSignal ? args.pop() as AbortSignal : new AbortController().signal<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:313" --> B09["B09 trailing signal popped"]
  E_ROPEN -- "args.at(-1) instanceof AbortSignal ? args.pop() as AbortSignal : new AbortController().signal<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:313" --> B09
  E_ROPEN -- "if (this.uplink === undefined) {<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/streams.ts:310" --> B10["B10 carrier owns uplink"]

  E_CALL -- "if (signal.aborted) abort()<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:411" --> B11["B11 aborted call"]
  E_CALL -- "this.dispatch(endpoint, argsOf(endpoint, payload))<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:156" --> E_DISPATCH
  E_ROPEN -- "this.open(endpoint, argsOf(endpoint, payload), signal, uplink)<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:161" --> E_OPEN

  E_CALL -- "argsOf(endpoint, payload)<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:393" --> P_ARGS{"if (typeof payload === 'object' && payload !== null && 'args' in payload)<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:394"}
  E_ROPEN -- "argsOf(endpoint, payload)<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:393" --> P_ARGS
  P_ARGS -- "Array.isArray(args)<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:396" --> B12["B12 array payload"]
  P_ARGS -- "typeof args === 'object' && args !== null<br/>vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:397" --> B13["B13 one-object payload"]
  P_ARGS -- "no" --> B14["B14 TypeError"]
```

## Invariants and traps

- **`$events` is registered first.** `create()` installs the ready script at `vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:106`, and `stream()` replaces a script only when one is supplied (`:193`). So `stream('$events', failingScript)` overrides the ready frame, while `load({ streams: ['$events'] })` keeps it — a spec that expects a stream miss never gets one that way.
- **Log entries are live records, not snapshots.** `dispatch` logs the call as soon as the rule is selected (`vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:251`), so an in-flight call is already visible as `state: 'pending'`; `state` and `result` then mutate in place (`:255`, `:259`) on the same objects `log.calls()` returned.
- **One `seq` counter orders calls and opens together** (`vendor/dsh-harness/packages/test-support/remote-mock/src/log.ts:106`, `:118`), which is what makes `requests()` a true interleaving (`log.ts:88-92`).
- **`requests()` hides `$`-prefixed endpoints unless one is named** (`vendor/dsh-harness/packages/test-support/remote-mock/src/log.ts:90`); `$events` opens are therefore invisible to the default call, by design.
- **A settled stream swallows pushes.** `push` returns without queuing unless `record.state === 'open'` (`vendor/dsh-harness/packages/test-support/remote-mock/src/streams.ts:122`), and `streams.push/end/fail` target only open streams (`remote-mock.ts:366`), so a push after `end()` returns `0` and delivers nothing.
- **One consumer per stream.** A second concurrent read rejects `stream has one consumer` (`vendor/dsh-harness/packages/test-support/remote-mock/src/streams.ts:192`); the Gateway reads sequentially, so this is test-side misuse.
- **Stream opens carry the signal into `.mock.calls`.** `open` calls the native mock as `streamMock(endpoint)(...args, signal)` (`vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:302`) and the mock pops it again (`:313`), so the script, the log, and `requests()` never see it while a `toHaveBeenCalledWith` assertion on the stream method must include it.
- **The uplink and envelope checks are the only real checks.** Answers and downlink items cross by reference and are not validated; `MockClientStream.send` applies `isRemoteUplinkItem` (`vendor/dsh-harness/packages/test-support/remote-mock/src/streams.ts:313`) and throws on a non-lossless JSON item. A native override that returns its own iterable bypasses the scripted stream entirely — no log entry, no `streams.push`, caller-owned cancellation — because `open` returns the mock's result unchanged (`remote-mock.ts:302`).
- **The miss class is private.** `MissingUnaryRule` (`vendor/dsh-harness/packages/test-support/remote-mock/src/remote-mock.ts:89`) is not exported, so a caller can only recognize a miss by the `remote-mock: no rule for` message (`:356`).
- **The proxy is thenable-safe.** `then` and symbol reads return `undefined` (`vendor/dsh-harness/packages/test-support/remote-proxy.ts:20`, `:23`), so `await mock.remote` resolves the proxy itself and never fabricates a namespace; `endpoints()` still lists only accessed methods (`remote-mock.ts:225-231`), while `modeOf` reports explicit registrations only.

## Verify

```sh
cd vendor/dsh-harness
pnpm vitest run packages/test-support/remote-mock/tests
pnpm exec vitest run --coverage packages/test-support/remote-mock   # per-file 100% gate on src/
pnpm run typecheck                                                  # needs built Client types first
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` (`tests/` holds the five client specs and has no `package.json`; `src/` is four modules re-exported by `vendor/dsh-harness/packages/test-support/remote-mock/src/index.ts`.)

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/test-support/remote-mock`
<!-- study:end -->
