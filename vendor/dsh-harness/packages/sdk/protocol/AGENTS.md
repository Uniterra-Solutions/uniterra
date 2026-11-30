# @deepseek-ai/dsh-sdk-protocol

<!-- study:begin -->
## Scope

This package is the wire both ends of the SDK speak: one transport class that turns caller-owned byte streams into newline-delimited JSON-RPC 2.0 requests, responses, and notifications, plus the named request/result/notification types for every SDK method. A caller here is a wire end — the serving plugin `dsh-sdk-jsonrpc-server`, the TypeScript `dsh-sdk-client`, the Python SDK, or custom tooling that speaks the protocol. Nothing in this package decides what a method *means*: it decides framing, dispatch, pending-request bookkeeping, and how a peer failure becomes a rejection. There is no plugin, no config, no registration, and no runtime validation of payload fields — method semantics and field validation live in the server.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| inbound frame | peer writes one `\n`-terminated JSON line on the `input` stream | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:181` |
| `request` | `await transport.request(method, params, signal?)` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:126` |
| `notify` | `transport.notify(method, params?)` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:164` |
| `flush` | `await transport.flush()` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:172` |
| `close` | `transport.close()` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:92` |
| `start` | `transport.start()` (attach listeners; idempotent) | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:80` |
| handler installation | `transport.onRequest(handler)` / `transport.onNotification(handler)` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:104` |
| type maps (compile-time) | `import type { HarnessSdkRequestMap, HarnessSdkNotificationMap } from '@deepseek-ai/dsh-sdk-protocol'` | `vendor/dsh-harness/packages/sdk/protocol/src/types.ts:210` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | request frame served | the installed handler result is written back as `{"jsonrpc":"2.0","id":…,"result":…}` on `output` | `if ((typeof id === 'string' \|\| typeof id === 'number') && typeof method === 'string')` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:219` | peer writes `{"jsonrpc":"2.0","id":7,"method":"echo","params":{"value":42}}` | handler is awaited before the frame is written (`:239`); `method` outranks `id`, so a frame with both is served as a request and never settles a local waiter — responses are the id-only frames checked at `:223` |
| `B02` | error response | the pending promise rejects with `JsonRpcResponseError`; `code` is the numeric wire code or `undefined`, `data` is preserved verbatim | `if (frame.error && typeof frame.error === 'object')` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:250` | `{"jsonrpc":"2.0","id":"req_ab12","error":{"code":7,"message":"structured","data":{"detail":"x"}}}` | code narrowing at `:253`; a missing message becomes `JSON-RPC error` (`:254`); rejection happens before B03 |
| `B03` | success response | the pending promise resolves with the raw `frame.result` value (may be `undefined`) | `pending.resolve(frame.result)` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:259` | `{"jsonrpc":"2.0","id":"req_ab12","result":{"echoed":{"value":42}}}` | default of the response path; entered when `frame.error` is absent or not an object |
| `B04` | notification frame | `onNotification` is invoked with the method and normalized params; with no handler installed the frame is dropped | `if (typeof method === 'string')` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:227` | `{"jsonrpc":"2.0","method":"tick"}` → handler sees `('tick', {})` | no handler ⇒ `?.` no-ops (`:228`); notifications arrive in stream order and are never replayed for a later-installed handler |
| `B05` | dropped frame (default) | nothing observable happens: no response frame, no handler call, no promise settled | `if (!message \|\| typeof message !== 'object') return` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:215` | `null`, `not json`, or `{"jsonrpc":"2.0","params":{}}` | default: also the JSON syntax-error path (`:210-213`) and the fall-through when a parsed object carries neither `id` nor `method` (`:227-229`) |
| `B06` | no request handler | a `-32601` frame is written: `{"error":{"code":-32601,"message":"method not found: <method>"}}` | `if (!handler)` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:234` | a request arrives before any `onRequest(...)` call | request id is echoed; no pending state changes |
| `B07` | handler failure | a `-32603` frame carrying the error message is written; non-Errors are stringified | `catch (error)` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:241` | handler throws `new Error('handler boom')` → peer rejects with `JsonRpcResponseError` `{ code: -32603 }` | the `try` wraps only the `await handler(...)` (`:238-239`); `data` is not forwarded on `-32603` |
| `B08` | unmatched response id | the frame is silently discarded and the still-pending request keeps waiting | `if (!pending) return` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:248` | a response whose id was already abandoned by B11, or an id this transport never sent | no rejection and no event; the promise can hang forever if the real response never comes |
| `B09` | request after terminal failure | `request()` rejects immediately with the stored first failure; no id is generated and no frame is written | `if (this.failure !== undefined) return Promise.reject(this.failure)` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:127` | after input `end`, `request('after-eof', {})` rejects with `JSON-RPC input closed` | `start()` does not clear the failure (`:81`), so a restarted transport stays dead |
| `B10` | pre-aborted signal | the promise rejects with the abort reason before any pending entry or frame exists | `if (signal.aborted)` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:133` | `controller.abort(new Error('already gone'))` before calling `request(...)` | non-Error reasons are stringified at `:285`; nothing is written on the wire |
| `B11` | in-flight abort | the waiter is deleted, the promise rejects with the signal reason, and a later response for that id is dropped | `signal.addEventListener('abort', onAbort, { once: true })` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:141` | `const p = transport.request('x', {}); controller.abort('plain-string-reason')` | message is `JSON-RPC request aborted: plain-string-reason` (`:285`); the late response lands in B08 |
| `B12` | output write failure | the promise rejects with the thrown value (non-Errors converted to `Error`) and the waiter is removed | `catch (error)` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:156` | `output.write` throws `'write string'` | the `try` wraps only `this.write(message)` (`:154-155`); `flush()` surfaces an output-callback error the same way (`:175`); a write failure does not set `failure` |
| `B13` | transport loss | every pending promise rejects with the supplied error, and every later `request()` rejects with the *first* recorded failure | `this.failure ??= error` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:271` | `input.end()` with one pending request → that request and a following `request('after-eof')` both reject with `JSON-RPC input closed` | callers: `onInputEnd` `:204`, `onInputError` `:198`, `close()` `:96` (`JSON-RPC transport closed`); because `??=`, a later `close()` still rejects current waiters with its own message but does not replace the first failure |
| `B14` | partial frame buffered | bytes without a following `\n` are held; nothing is parsed, answered, or emitted | `if (newline < 0) break` | `vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:189` | peer writes `{"jsonrpc":"2.0","method":"tick"}` with no trailing newline | a line still unterminated at EOF is never parsed: `onInputEnd` drains the decoder but `drainLines` requires `\n` (`:202-203`) |

## Selection paths

```mermaid
flowchart TD
  E1(["peer writes one newline-terminated line<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:181"])
  P_FRAME{"if (newline < 0) break<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:189"}
  P_DROP{"if (!message || typeof message !== 'object') return<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:215"}
  P_REQ{"if ((typeof id === 'string' || typeof id === 'number') && typeof method === 'string')<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:219"}
  P_HANDLER{"if (!handler)<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:234"}
  P_HCATCH{"catch (error)<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:241"}
  P_RESP{"if (typeof id === 'string' || typeof id === 'number')<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:223"}
  P_PEND{"if (!pending) return<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:248"}
  P_ERR{"if (frame.error && typeof frame.error === 'object')<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:250"}
  P_NOTE{"if (typeof method === 'string')<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:227"}
  P_FAIL{"if (this.failure !== undefined) return Promise.reject(this.failure)<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:127"}
  P_PRE{"if (signal.aborted)<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:133"}
  P_ABORT["signal.addEventListener('abort', onAbort, { once: true })<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:141"]
  P_WRITE{"catch (error)<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:156"}
  P_LOSS["this.failure ??= error<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:271"]
  WAIT(["request waits for a response frame"])

  E1 --> P_FRAME
  P_FRAME -- "no newline yet" --> B14["B14 partial frame buffered"]
  P_FRAME -- "newline found" --> P_DROP
  P_DROP -- "parse throws or non-object" --> B05["B05 dropped frame (default)"]
  P_DROP -- "object frame" --> P_REQ
  P_REQ -- "id and method" --> P_HANDLER
  P_REQ -- "no method" --> P_RESP
  P_HANDLER -- "yes" --> B06["B06 -32601 method not found"]
  P_HANDLER -- "no" --> P_HCATCH
  P_HCATCH -- "handler rejects" --> B07["B07 -32603 handler failure"]
  P_HCATCH -- "handler resolves" --> B01["B01 request frame served"]
  P_RESP -- "id only" --> P_PEND
  P_RESP -- "no id" --> P_NOTE
  P_PEND -- "no waiter" --> B08["B08 unmatched response id dropped"]
  P_PEND -- "waiter found" --> P_ERR
  P_ERR -- "yes" --> B02["B02 error response"]
  P_ERR -- "no" --> B03["B03 success response"]
  P_NOTE -- "method only" --> B04["B04 notification frame"]
  P_NOTE -- "no method" --> B05
  E2(["request(method, params, signal?)<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:126"]) --> P_FAIL
  P_FAIL -- "yes" --> B09["B09 request after terminal failure"]
  P_FAIL -- "no" --> P_PRE
  P_PRE -- "yes" --> B10["B10 pre-aborted signal"]
  P_PRE -- "no" --> P_ABORT
  P_ABORT -- "abort fires" --> B11["B11 in-flight abort"]
  P_ABORT -- "frame written" --> P_WRITE
  P_WRITE -- "write throws" --> B12["B12 output write failure"]
  P_WRITE -- "written" --> WAIT
  WAIT -- "response frame arrives" --> P_RESP
  E3(["close() / input end / input error<br/>vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:92"]) --> P_LOSS
  P_LOSS -- "loss settles pending and poisons later requests" --> B13["B13 transport loss"]
```

## Invariants and traps

- Precedence: `method` outranks `id`. A frame carrying both `id` and `method` is served as a request (`vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:219`) and never settles a local waiter; only id-only frames enter response handling (`:223`). A peer that echoes a request frame with its `method` intact gets a second answer and leaves the original call hanging.
- The first failure wins and is permanent: `this.failure ??= error` (`vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:271`), read by `request()` at `:127`. A later `close()` rejects whatever is pending with its own message but cannot change the error later requests get; a new transport is the only recovery.
- `close()` detaches the three input listeners and rejects pending requests, but never destroys the caller-owned streams (`vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:92-97`). It is safe before `start()`; ownership of `input`/`output` stays with the caller.
- `start()` is idempotent (`vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:81`) and installing a handler replaces the previous one rather than stacking (`:105`, `:114`) — one request handler and one notification handler per transport.
- Framing is strictly `\n`-delimited: a trailing partial line is buffered and a final unterminated line is never dispatched, even at EOF (`vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:188-189`, `:202-203`). Writers must terminate every frame; a missing newline looks like a hung peer.
- Multibyte UTF-8 split across chunks is preserved by the `StringDecoder` (`vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:68`, `:182`); string chunks are appended as-is.
- `params` normalization is lossy by design: arrays and scalars collapse to `{}` before reaching either handler (`vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:279-281`). A peer sending array params sees `{}` in the handler, not an error.
- `notify(method)` with `params` omitted writes a frame with no `params` member at all (`vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:165`); peers must treat a missing member and `{}` the same.
- Pending keys are locally generated `req_<uuid, dashes stripped>` (`vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:128`); the response id must match exactly, and nothing validates that a peer did not echo someone else's id.
- `JsonRpcResponseError.code` is `number | undefined` (`vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:24`, `:253`): callers cannot assume a numeric code just because the rejection is a `JsonRpcResponseError`.
- `flush()` is an empty-write barrier: it emits no bytes and settles from the output write callback, so it only proves earlier writes were accepted in order, never that the peer read them (`vendor/dsh-harness/packages/sdk/protocol/src/transport.ts:172-178`).
- This package performs no runtime validation of payload fields anywhere; the named types are compile-time only (`vendor/dsh-harness/packages/sdk/protocol/src/types.ts:210-241`). Wire-boundary validation and method dispatch belong to `dsh-sdk-jsonrpc-server` — not enforced here.
- `serverInfo.name` is documented as the wire-stable `deepseek-harness-sdk-runtime` (`vendor/dsh-harness/packages/sdk/protocol/src/types.ts:6`) and the `SessionQueryResult` discriminant is `kind` (`:111-113`), but neither is enforced in this package — the server owns them.
- Branches excluded from the table: `if (this.started) return` (`:81`) only prevents double listener attachment and is invisible to a caller that calls `start()` once; the empty-line skip `if (!line) continue` (`:192`) produces the same dropped-frame outcome as B05.

## Verify

Run from `vendor/dsh-harness` (workspace root; vitest is rooted there):

```
pnpm vitest run packages/sdk/protocol/tests/transport.spec.ts   # 19-case suite for this package
pnpm run typecheck                                              # tsx scripts/build.ts --scope typecheck
pnpm run build:check                                            # after build:artifacts, for published paths
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. Its wire consumers live in sibling units, not below it: `packages/sdk/server/` (serves the method set), `packages/sdk/client/`, and `python/sdk-runtime/`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/sdk/protocol`
<!-- study:end -->
