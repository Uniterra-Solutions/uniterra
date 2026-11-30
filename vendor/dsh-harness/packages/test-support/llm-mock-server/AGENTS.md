# @deepseek-ai/dsh-llm-mock-server

<!-- study:begin -->
## Scope

A keyless Messages-compatible HTTP/SSE endpoint for adapter and recovery tests: the caller scripts an ordered FIFO of named wire behaviors (`MOCK_LLM_BEHAVIORS`, `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:16`) and gets, per accepted `POST .../v1/messages`, exactly the next one — a complete stream, a truncation, a socket reset, a stall, a malformed chunk, or a JSON error — plus an arrival-ordered record of what each request carried and how it ended. The server never retries and never interprets harness policy, so what a test observes is only the scripted wire behavior plus the adapter's own reaction. Seven specs across four packages here point real adapters at it, for example `packages/llm/llm-retry/tests/transport-recovery.spec.ts` and `apps/cli/tests/built-bin.e2e.ts`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `startMockLlmServer` | `await startMockLlmServer({ sequence: ['success'] })` → `{ baseURL, port, randomSeed, requests, close }` | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:643` |
| handle method `close()` | `await server.close()` — stop accepting, force-close stalled/streaming connections, idempotent | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:733` |
| HTTP `POST */v1/messages` | `POST http://127.0.0.1:<port>/v1/messages` with `x-api-key` when an `apiKey` is configured | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:665` |
| exported fn `parseMockLlmCliArgs` | `import { parseMockLlmCliArgs } from '@deepseek-ai/dsh-llm-mock-server/src/cli.ts'` (exports map `./src/*`, `vendor/dsh-harness/packages/test-support/llm-mock-server/package.json:21`) | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/cli.ts:147` |
| process `pnpm run mock:llm` | `node --import tsx packages/test-support/llm-mock-server/src/bin.ts --port 8000 --sequence partial_disconnect,success` | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/bin.ts:13` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | scripted entry consumed | the next scripted behavior runs; `requests` gains a record whose `scriptBehavior` and `behavior` are both that entry and whose `attempt` equals the accepted-request count | `const selected = resolved.sequence[cursor]` (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:653`) | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:653` | `sequence: ['success']`, first POST | default — reached only after every request gate passes; `lastBehavior` is derived once at start (line 240) |
| `B02` | script exhausted | `500` + `{"error":{"code":"MOCK_SCRIPT_EXHAUSTED"}}`; every later request repeats the same 500 | `?? (resolved.repeatLast ? resolved.lastBehavior : 'script_exhausted')` (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:656`) + `repeatLast: options.repeatLast ?? false` (`…/src/index.ts:274`) | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:656` | `sequence: ['success']`, second POST | `cursor` is advanced at line 654 before the miss, so exhaustion is sticky |
| `B03` | repeat last | the final script entry's wire behavior runs for every later request; no `500` at all | `repeatLast: options.repeatLast ?? false` (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:274`) | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:274` | `--repeat-last --sequence success`, third request | wins over `B02`; the repeated entry is re-dispatched through the same switch, not recorded as a new behavior name |
| `B04` | random entry | one concrete behavior is drawn from the seeded weights; the record shows `scriptBehavior: 'random'` with `behavior` set to the draw | `scriptBehavior === 'random'` (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:659`) | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:659` | `--sequence random --seed 42` | weights default to `DEFAULT_MOCK_LLM_RANDOM_WEIGHTS` (`…/src/index.ts:56`); zero weights are dropped (line 262); all-zero throws (line 264) |
| `B05` | wrong method | `405` with `allow: POST` and an empty body; no script entry consumed and no record added | `request.method !== 'POST'` (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:668`) | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:668` | `GET /v1/messages` | a misconfigured client can burn retries without advancing the script |
| `B06` | wrong path | `404` with an empty body; no script entry consumed | `!path.endsWith('/v1/messages')` (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:672`) | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:672` | `POST /v1/chat/completions` | suffix match, so any prefix is accepted: `/v1/messages` and `/proxy/v1/messages` both pass |
| `B07` | api-key mismatch | `401` + `{"error":{"code":"invalid_api_key"}}`; no script entry consumed | `resolved.apiKey !== undefined && request.headers['x-api-key'] !== resolved.apiKey` (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:676`) | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:676` | `--api-key k`, then POST with `x-api-key: other` | the left conjunct is the default side: omitting `apiKey` accepts any header value (documented at `…/src/index.ts:122`) |
| `B08` | unparseable body | `400` + `{"error":{"code":"invalid_json"}}`; no script entry consumed | `body.length === 0 ? undefined : JSON.parse(body)` (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:303`) | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:303` | POST with body `{oops` | `JSON.parse` throws into the local catch at line 685; an empty body is accepted and recorded as `body: undefined` |
| `B09` | rate-limit headers | `429` + `retry-after: <ceil(retryAfterMs / 1000)>` and `error.type: "mock_error"` | `record.behavior === 'rate_limit'` (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:364`) | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:364` | `--sequence rate_limit --retry-after-ms 1500` → `retry-after: 2` | `quota_exceeded` is also `429` but carries no `retry-after`; `retryAfterMs` minimum is 1 (line 222), so the header is never `0` |
| `B10` | connection reset | socket destroyed before any status line; the client sees a transport error and the record ends `outcome: 'reset'` | `case 'connection_reset':` (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:477`) | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:477` | `sequence: ['connection_reset']` | no `openSse` call, so zero HTTP bytes reach the client |
| `B11` | stall | `200` SSE headers, then silence: `chunksSent: 0`, `outcome: 'stalled'`, connection stays open until `close()` | `case 'stall':` (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:519`) | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:519` | `--sequence stall` | a client without a stream-idle timeout hangs forever; `close()` is the only escape |
| `B12` | client closed mid-stream | remaining deltas are dropped and the record ends `outcome: 'client_closed'`, never `'completed'` | `if (!await pause(delayMs, response)) return false` (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:418`) | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:418` | `slow_success` with `--chunk-delay-ms 100` and a client aborting at 5 ms | `completeText` maps that `false` to `client_closed` (line 433); `partial_disconnect` returns without the reset (line 516) |
| `B13` | CLI `--help` | usage text on stdout, exit 0, nothing bound | `if (argv.includes('--help')) return { kind: 'help' }` (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/cli.ts:148`) | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/cli.ts:148` | `pnpm run mock:llm --help` | checked before `parseArgs` (line 150), so `--help` wins even beside unknown or invalid flags |
| `B14` | CLI run (default) | binds immediately; stdout is JSONL — `{"type":"ready","baseURL":"http://host:port/v1","randomSeed":n}`, then one `request` and one `result` per request; SIGINT exits 130, SIGTERM 143 | `parsed.kind === 'help'` is false (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/cli.ts:148`), so the run arm at `…/src/bin.ts:17` executes | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/bin.ts:28` | `pnpm run mock:llm --port 8000 --sequence success` | default — port defaults to `8_000` (`…/src/cli.ts:153`); `process.exit` runs only after `server.close()` settles (`…/src/bin.ts:41`) |
| `B15` | connection-refused phase | prints `{"type":"unavailable","baseURL":…}` and waits `listenDelayMs` before binding, so attempts inside the window get a real TCP refusal | `if (startsUnavailable)` (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/bin.ts:20`) and `parsedSequence.startsUnavailable ? listenDelayMs ?? DEFAULT_LISTEN_DELAY_MS : 0` (`…/src/cli.ts:209`) | `vendor/dsh-harness/packages/test-support/llm-mock-server/src/bin.ts:20` | `--sequence connection_refused,success --port 8000` | delay default 750 ms (`…/src/cli.ts:34`); `connection_refused` is CLI-only (`…/src/cli.ts:16`), must be first (line 87), and requires `port !== 0` (line 177) |

Not tabulated, so "no branch here" is distinguishable from "nobody looked": the remaining arms of `switch (record.behavior)` (`vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:473`) — `success`, `slow_success`, `reasoning_success`, `tool_call_success`, `max_tokens`, `empty`, `empty_body`, `stream_eof`, `partial_eof`, `partial_disconnect`, `malformed_json`, `malformed_event`, `wrong_content_type`, and the terminal JSON errors `server_error`, `service_unavailable`, `auth_error`, `invalid_request`, `context_overflow`, `quota_exceeded` — emit one fixed event/status sequence each and all report `completed`; their authority is the behavior table at `vendor/dsh-harness/packages/test-support/llm-mock-server/README.md:56`. Also excluded: `emit`'s observer-throw swallow (`…/src/index.ts:291` — telemetry only, wire bytes identical either way) and `finishRecord`'s first-wins guard (`…/src/index.ts:342` — one `result` event per request whichever path calls it).

## Selection paths

```mermaid
flowchart TD
  E1(["POST */v1/messages"]) --> P1{"request.method !== 'POST'<br/>vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:668"}
  P1 -- "yes" --> B05["B05 405 allow: POST"]
  P1 -- "no" --> P2{"!path.endsWith('/v1/messages')<br/>vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:672"}
  P2 -- "yes" --> B06["B06 404 empty body"]
  P2 -- "no" --> P3{"resolved.apiKey !== undefined && request.headers['x-api-key'] !== resolved.apiKey<br/>vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:676"}
  P3 -- "yes" --> B07["B07 401 invalid_api_key"]
  P3 -- "no" --> P4{"body.length === 0 ? undefined : JSON.parse(body)<br/>vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:303"}
  P4 -- "throws" --> B08["B08 400 invalid_json"]
  P4 -- "parses" --> P5{"const selected = resolved.sequence[cursor]<br/>vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:653"}
  P5 -- "undefined" --> P6{"?? (resolved.repeatLast ? resolved.lastBehavior : 'script_exhausted')<br/>vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:656"}
  P6 -- "repeatLast" --> B03["B03 repeat last"]
  P6 -- "'script_exhausted'" --> B02["B02 500 MOCK_SCRIPT_EXHAUSTED"]
  P5 -- "entry present" --> P7{"scriptBehavior === 'random'<br/>vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:659"}
  P7 -- "yes" --> B04["B04 seeded weighted draw"]
  P7 -- "no" --> B01["B01 scripted behavior runs"]
  B03 --> D1{"switch (record.behavior)<br/>vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:473"}
  B04 --> D1
  B01 --> D1
  D1 -- "'rate_limit'" --> B09["B09 429 + retry-after"]
  D1 -- "'connection_reset'" --> B10["B10 socket destroyed"]
  D1 -- "'stall'" --> B11["B11 SSE held open"]
  D1 -- "streaming arm" --> P9{"!await pause(delayMs, response)<br/>vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:418"}
  P9 -- "yes" --> B12["B12 client_closed"]
  P9 -- "no" --> OK["next delta written"]
  D1 -- "other arms" --> BEX["fixed bodies — exclusion list above"]
  E2(["pnpm run mock:llm"]) --> P10{"if (argv.includes('--help'))<br/>vendor/dsh-harness/packages/test-support/llm-mock-server/src/cli.ts:148"}
  P10 -- "yes" --> B13["B13 usage, exit 0"]
  P10 -- "no" --> P11{"if (startsUnavailable)<br/>vendor/dsh-harness/packages/test-support/llm-mock-server/src/bin.ts:20"}
  P11 -- "yes" --> B15["B15 unavailable record + delayed bind"]
  P11 -- "no" --> B14["B14 ready record, signal exit"]
```

## Invariants and traps

- **Validation precedes the cursor.** Only a `POST` whose path ends in `/v1/messages`, carrying a matching `x-api-key` when configured and a parseable JSON body, consumes a script entry — the gates at `vendor/dsh-harness/packages/test-support/llm-mock-server/src/index.ts:668`, `:672`, `:676`, `:684` all run before `selectBehavior()` at `:691`. A client misconfigured for path or method therefore never advances the script and never appears in `requests`.
- **`cursor` advances before the exhaustion check** (`…/src/index.ts:654`), so `script_exhausted` is sticky and `attempt` is the accepted-request ordinal (`requests.length + 1`, `…/src/index.ts:693`), not the wire-attempt ordinal. Rejected requests leave no gap in `attempt`.
- **`requests` is the live array**, returned by reference at `…/src/index.ts:752`; records keep growing after the handle is handed out, and a stalled request has no `outcome` at all until `close()` or the client hangs up (`…/src/index.ts:112`). Copy it before asserting length.
- **`baseURL` has no `/v1`** on the handle (`…/src/index.ts:749`), while the CLI's `ready.baseURL` appends `/v1` (`…/src/bin.ts:34`). Pointing an adapter at the wrong one produces `404` from branch `B06`, which looks like an auth or model failure.
- **`close()` is the only hang-up for `stall`** — it is idempotent through `closing ??=` (`…/src/index.ts:733`) and calls `server.closeAllConnections()` (`…/src/index.ts:735`); the returned promise resolves from the `server.close` callback, so awaiting it is safe but awaiting it *before* anything holds a connection does not help.
- **The options object is snapshotted**: `sequence: [...options.sequence]` (`…/src/index.ts:272`) — mutating the caller's array after start changes nothing — and all option validation throws from `resolveOptions` (`…/src/index.ts:204`) before `listen`, so a bad option rejects `startMockLlmServer` with no socket opened.
- **`wrong_content_type` sends SSE bytes under `application/json`** (`…/src/index.ts:538` with `…/src/index.ts:313`); a client that trusts the header must fail on the body, which is the point of the behavior.
- **Timer waits are response-owned**: `pause` aborts on the response's `close` event (`…/src/index.ts:396`), so a client abort cannot leave a dangling timer, and `chunkDelayMs`/`disconnectDelayMs`/`retryAfterMs` are bounded to `MAX_MOCK_LLM_TIMER_DELAY_MS` (`…/src/index.ts:73`).
- **CLI failures**: any thrown parse or option error writes the message plus usage to stderr and sets `process.exitCode = 1` (`…/src/bin.ts:47`), and a running server exits `130`/`143` on `SIGINT`/`SIGTERM` after `close()` settles (`…/src/bin.ts:41`). The `ready` line is the only readiness signal; the CLI emits no port file.
- **Not enforced**: nothing stops two concurrent callers from interleaving one arrival-ordered cursor — per-session deterministic fault assignment needs one server instance per session (README `Known Limitations`, `vendor/dsh-harness/packages/test-support/llm-mock-server/README.md:158`).

## Verify

```
# from vendor/dsh-harness/
pnpm vitest run packages/test-support/llm-mock-server/tests/server.spec.ts
pnpm vitest run packages/test-support/llm-mock-server/tests/cli.spec.ts
pnpm run mock:llm --port 8000 --api-key mock-key --sequence partial_disconnect,success
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` `src/cli.ts` and `src/bin.ts` are files in this unit's own entry set, and `tests/` holds the two specs that exercise them.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/test-support/llm-mock-server`
<!-- study:end -->
