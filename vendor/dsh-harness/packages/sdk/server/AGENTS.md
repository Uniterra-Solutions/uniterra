# @deepseek-ai/dsh-sdk-jsonrpc-server

<!-- study:begin -->
## Scope

Serves the SDK wire protocol over stdio so an out-of-process client can drive a harness runtime: one session per `sessionId`, one queued user prompt per `session/prompt`, native Desktop-style slash commands through `session/query`, and a continuous stream of session/agent/subagent notifications back to the client. The surrounding composition supplies agents, model adapters, persistence, and tools; this unit supplies the JSON-RPC dispatch, session ownership, approval/question bridging, and the shutdown/exit handshake. It answers `shutdown` by disposing the whole root runtime and exiting 0.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin `apply` — stdio JSON-RPC serving | mount as `jsonrpc` in a Loader `cordis.yml`; `transport.start()` in `ctx.effect` | `vendor/dsh-harness/packages/sdk/server/src/index.ts:45` |
| JSON-RPC request surface (`initialize`, `session/prompt`, `session/query`, `session/resume`, `session/wait`, `session/working-directory/get\|set`, `shutdown`) | one JSON-RPC line per request on stdin, dispatched by `handleRequest` | `vendor/dsh-harness/packages/sdk/server/src/server.ts:499` |
| Waterfall `approval/request` | an owned agent raises an approval; answered over the wire only when `initialize.approvalRequests` was true | `vendor/dsh-harness/packages/sdk/server/src/server.ts:123` |
| Waterfall `user-questions/request` | an owned agent asks a question; forwarded only when the host advertised `userQuestions` | `vendor/dsh-harness/packages/sdk/server/src/user-questions.ts:20` |
| Waterfall `schedule/resolve-agent` | Schedule restores a reminder session | `vendor/dsh-harness/packages/sdk/server/src/server.ts:144` |
| Outbound notifications | `session.event`, `session.status`, `subagent.started`, `subagent.finished`, `session.query.completed`, `user-question.cancelled` written as frames | `vendor/dsh-harness/packages/sdk/server/src/server.ts:171` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | unhandled method | JSON-RPC error response, no session or transport state change | `default:` | `vendor/dsh-harness/packages/sdk/server/src/server.ts:539` | `{"method":"session/compact"}` → error `unknown DeepSeek Harness SDK runtime method: session/compact` | default of the whole request surface |
| `B02` | unowned provider | `initialize` rejects; no session can be opened afterwards | `!this.hasAdapterFor(provider)` and `provider !== 'deepseek-official'` | `vendor/dsh-harness/packages/sdk/server/src/server.ts:234` | `initialize {cwd:"/tmp", provider:"acme", model:"m"}` with no `acme` adapter → `no adapter registered for provider "acme"` | other side is the default: a registered adapter is kept, and `deepseek-official` is mounted from `LlmDeepSeek` (`server.ts:235`); `cross: @deepseek-ai/dsh-llm` owns the provider list |
| `B03` | approvals over the wire | `approval/request` is a server→client request; a reply must be one of `allowed-once`, `rejected`, `cancelled` or the approval service fails closed as `unavailable` | `params.approvalRequests === true` | `vendor/dsh-harness/packages/sdk/server/src/server.ts:250` | `initialize {approvalRequests:true}` then a shell tool asks → client receives `approval/request` and answers `{outcome:"allowed-once"}` | the waterfall guard is `!this.approvalRequests \|\| !this.ownsAgent(request.agent)` → `next()` (`server.ts:124`); `cross: @deepseek-ai/dsh-user-approval` maps the outcome |
| `B04` | user questions over the wire | `user-question/ask` request; a dismissal (`{cancelled:true}`) becomes `ASK_CANCELLED`, a malformed answer becomes `BAD_ANSWER` | `params.capabilities?.userQuestions === true` | `vendor/dsh-harness/packages/sdk/server/src/server.ts:251` | `initialize {capabilities:{userQuestions:true}}`, then the agent asks → client answers `{answers:[{id:"q1",selected:["A"]}]}` | `cross: @deepseek-ai/dsh-user-questions`; waterfall guard `!this.enabled \|\| agent === undefined \|\| !ownsAgent(agent)` → `next()` (`user-questions.ts:22`) |
| `B05` | rejected query content | JSON-RPC `TypeError` before any session is created or opened | `blocks.every(block => block.type === 'text' && block.text.trim().length === 0)` | `vendor/dsh-harness/packages/sdk/server/src/query-content.ts:49` | `session/query {contentBlocks:[{type:"text",text:"   "}]}` → `session/query requires non-blank text or non-text content` | empty array throws earlier at `query-content.ts:13`; validation runs in `handleRequest` (`server.ts:511`), before `getOrCreateSession` |
| `B06` | native command dispatch | result is `{kind:"command", execution}`; completion arrives later as `session.query.completed`, and a handler failure is a JSON-RPC error with no prompt fallback | `text?.text.trim().startsWith('/')` and `line !== undefined` | `vendor/dsh-harness/packages/sdk/server/src/server.ts:293` | `session/query {sessionId:"s1", contentBlocks:[{type:"text",text:"/compact"}]}` → command execution, then `session.query.completed` | needs the `commands` service (`server.ts:294`); recognizer at `query-input.ts:23-25`; `finishReason` is `error` when `result.kind === 'error'` (`query-activity.ts:131`) |
| `B07` | ordinary prompt | result is `{kind:"prompt", messageId}` and the text is queued, never executed | `descriptor === undefined` | `vendor/dsh-harness/packages/sdk/server/src/query-input.ts:20` | `session/query {contentBlocks:[{type:"text",text:"/model"}]}` → `{kind:"prompt",…}` | default path of `session/query` (`server.ts:327`); non-slash text returns at `query-input.ts:16`, a profile without `commands` at `server.ts:294`, and arg-mismatched builtins at `query-input.ts:23-24` (`/compact extra`, bare `/permission`) |
| `B08` | prompt image admission | encoded image blocks are replaced by durable `ImageAttachmentRef`s before the message is queued | `images.length === 0` | `vendor/dsh-harness/packages/sdk/server/src/server.ts:59` | `session/prompt {contentBlocks:[{type:"image",data:"…",mimeType:"image/png"}]}` → recorded as an attachment ref | the non-empty side throws `SDK image prompt requires an attachment store` when `attachments === undefined` (`server.ts:61`); `cross: @deepseek-ai/dsh-attachment` owns admission |
| `B09` | reminder restoration adopted | `session/resume` returns `{}` after adopting the handle Schedule already restored, without re-opening | `restoration !== undefined` | `vendor/dsh-harness/packages/sdk/server/src/server.ts:346` | a due reminder fires, then the client sends `session/resume {sessionId:"s1"}` → `{}` and no duplicate agent | consumes the `scheduledSessions` entry; the creation side is `server.ts:156` |
| `B10` | resume of a subagent session | JSON-RPC error; history is neither loaded nor repaired | `resume && (await this.ctx.get('sessionPersistence')?.stat(brandString<SessionId>(sessionId)))?.header.origin === 'subagent'` | `vendor/dsh-harness/packages/sdk/server/src/server.ts:565` | `session/resume {sessionId:<a subagent session>}` → `subagent session "…" cannot be resumed directly; resume its root session instead` | an already open/opening id also rejects: `this.sessions.has(sessionId) \|\| this.sessionCreations.has(sessionId)` (`server.ts:352`) |
| `B11` | wait settles | `{}` only once the root stays idle across the descendant check with unchanged `seq`; a retained live failure is thrown instead | `!children && agent.status === 'idle' && agent.session.seq === idleSeq` | `vendor/dsh-harness/packages/sdk/server/src/server.ts:378` | `session/wait {sessionId:"s1"}` while a subagent runs → response withheld until the child tree is idle | unknown session throws `unknown SDK session: …` (`server.ts:369`); failure rethrow at `server.ts:379`, cleared by a later `turn/end` (`server.ts:166`) |
| `B12` | working-directory read vs write | both return `{cwd}` and create an unknown session without a model turn; read recovers a missing directory, write validates the path | `method === 'session/working-directory/get'` | `vendor/dsh-harness/packages/sdk/server/src/server.ts:531` | `session/working-directory/set {sessionId:"new", path:"sub"}` → `{cwd:"/abs/sub"}` | `cross: @deepseek-ai/dsh-working-directory` owns `ensure`/`set` (`server.ts:421`, `server.ts:431`) |
| `B13` | shutdown and exit | the `shutdown` result is written, stdout is flushed, the root fiber is disposed, then the process exits 0; repeat requests share one exit task | `method === 'shutdown'` | `vendor/dsh-harness/packages/sdk/server/src/index.ts:90` | `{"method":"shutdown"}` → `{}`, then process exit code 0 | `exitTask ??=` at `index.ts:70`; production `exit` is `process.exit` (`index.ts:56`); EOF and signals stay with the app bin |
| `B14` | max-token stop as success | `subagent.finished.status` is `ok` while `stopReason` stays `max-tokens` | `reason === 'max-tokens' && options.maxTokensAsSuccess === true` | `vendor/dsh-harness/packages/sdk/server/src/server.ts:81` | a subagent hits its token cap with config `maxTokensAsSuccess: true` → `{status:"ok",stopReason:"max-tokens"}` | config `maxTokensAsSuccess` defaults to `false` (`index.ts:36`); default side reports `error` |
| `B15` | non-local subagent suppressed | no `subagent.finished` frame at all | `!info.local` | `vendor/dsh-harness/packages/sdk/server/src/server.ts:194` | an out-of-process/remote subagent ends → the SDK client sees no `subagent.finished` | `subagent.started` has an analogous gate: `session.header.origin !== 'subagent' \|\| parentSession === undefined` → return (`server.ts:183`) |

Excluded from the table: `session.event` / `session.status` emission is unconditional per event (`server.ts:171`, `server.ts:179`); the `initialization` await in `schedule/resolve-agent` (`server.ts:146`) and the `assertLiveAgent` guards (`server.ts:409`) are observable only as the failures already recorded in `B11` and in `Invariants`; logging in `user-questions.ts:43` is excluded as unobservable.

## Selection paths

Inbound request surface:

```mermaid
flowchart TD
  E1(["JSON-RPC request line on stdio<br/>vendor/dsh-harness/packages/sdk/server/src/index.ts:78"])
  SW{"switch (method)<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:500"}
  E1 --> SW
  SW -- "initialize" --> AD{"!this.hasAdapterFor(provider)<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:233"}
  AD -- "yes" --> PR{"provider !== 'deepseek-official'<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:234"}
  PR -- "yes" --> B02["B02 unowned provider fails initialize"]
  PR -- "no" --> M1(["DeepSeek adapter mounted, route resolved"])
  AD -- "no" --> M2(["registered adapter kept"])
  SW -- "initialize" --> AR{"params.approvalRequests === true<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:250"}
  AR -- "yes" --> B03["B03 approvals forwarded to the client"]
  SW -- "initialize" --> UQ{"params.capabilities?.userQuestions === true<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:251"}
  UQ -- "yes" --> B04["B04 questions forwarded to the client"]
  SW -- "session/query" --> CV{"blocks.every(block => block.type === 'text' && block.text.trim().length === 0)<br/>vendor/dsh-harness/packages/sdk/server/src/query-content.ts:49"}
  CV -- "yes" --> B05["B05 session/query rejected before any session exists"]
  CV -- "no" --> SL{"text?.text.trim().startsWith('/')<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:293"}
  SL -- "no" --> B07["B07 ordinary prompt queued"]
  SL -- "yes" --> LN{"line !== undefined<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:300"}
  LN -- "yes" --> B06["B06 native command executes"]
  LN -- "no" --> B07
  SW -- "session/prompt" --> IM{"images.length === 0<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:59"}
  IM -- "yes" --> P1(["followup queued, messageId returned"])
  IM -- "no" --> B08["B08 images become attachment refs"]
  SW -- "session/resume" --> RS{"restoration !== undefined<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:346"}
  RS -- "yes" --> B09["B09 reminder restoration adopted"]
  RS -- "no" --> B10["B10 resume rejected for a subagent session"]
  SW -- "session/wait" --> WA{"!children && agent.status === 'idle' && agent.session.seq === idleSeq<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:378"}
  WA -- "yes" --> B11["B11 wait settles"]
  SW -- "session/working-directory/get or set" --> WD{"method === 'session/working-directory/get'<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:531"}
  WD -- "yes" --> B12["B12 working-directory/get returns cwd"]
  WD -- "no" --> W2(["working-directory/set returns the validated cwd"])
  SW -- "shutdown" --> B13["B13 shutdown response, then exit 0"]
  SW -- "any other method" --> B01["B01 unknown method error"]
```

Subagent notifications:

```mermaid
flowchart TD
  S1(["in-process child session starts<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:181"])
  S1 --> O1{"session.header.origin !== 'subagent' || parentSession === undefined<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:183"}
  O1 -- "no" --> N1(["subagent.started notification"])
  S2(["child run ends<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:190"]) --> L1{"!info.local<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:194"}
  L1 -- "yes" --> B15["B15 no subagent.finished notification"]
  L1 -- "no" --> ST{"reason === 'max-tokens' && options.maxTokensAsSuccess === true<br/>vendor/dsh-harness/packages/sdk/server/src/server.ts:81"}
  ST -- "yes" --> B14["B14 status ok for a max-token stop"]
  ST -- "no" --> N3(["status error"])
```

## Invariants and traps

- `initialize` is the readiness gate: every session-opening method throws `SDK server is not initialized` first (`server.ts:263`), and the handler awaits Loader settlement before answering `initialize` (`index.ts:87`); pipelining prompts before the handshake reply is a client error.
- The `shutdown` response is written before disposal begins: flush → `rootFiber.dispose()` → `exit(0)` (`index.ts:71-73`), and `ctx.effect` teardown closes the transport after `server.shutdown()` (`index.ts:97-102`). A second concurrent `shutdown` must reuse `exitTask` (`index.ts:70`) or the root is disposed twice.
- `session/query` content is validated in `handleRequest` before `getOrCreateSession` (`server.ts:511`), so a malformed query never creates a Session; a recognized command that fails never falls back to a queued prompt (`server.ts:320-323`).
- A retained `SessionRecord` is revalidated against the live registry twice around attachment admission (`server.ts:269`, `server.ts:274`); an agent-loop-only reload disposes agents while the map survives, and `followup()` on the stale handle would silently drop input.
- `wait` rethrows a live `agent/error` failure even when it preceded the wait request, and only a later committed `turn/end` clears it (`server.ts:166-169`, `server.ts:379`).
- `session.query.completed` is emitted only when a command actually started (`query-activity.ts:154`), and its `finishReason` is `error` for `result.kind === 'error'` (`query-activity.ts:131`) and otherwise `this.turnReason` / `completed` (`query-activity.ts:148`).
- Approval and question ownership is live-instance based: `ctx.agents.get(agent.id) !== agent` rejects, and persisted `parentSession` lineage never establishes ownership (`server.ts:390-406`); a `SubagentError`/`UNAUTHORIZED` root lookup delegates, any other lookup failure propagates.
- Teardown failures are aggregated: exactly one failure is rethrown as-is, several become an `AggregateError` (`server.ts:487-488`); the surrounding context is left running.
- `ctx.provide('sdkSessionActivation', { ready: true })` (`index.ts:64`) is a readiness marker read by Schedule compositions, not a control API — removing it stalls scheduled delivery.
- Stdout carries protocol frames only; any stdout logger added by a composed plugin corrupts framing (`index.ts:4`). Not enforced by a check in this unit.

## Verify

```
pnpm vitest run packages/sdk/server/tests/query-input.spec.ts
pnpm vitest run packages/sdk/server/tests
pnpm vitest run --config vitest.e2e.config.ts packages/sdk/server/tests/built-scope-carrier.e2e.ts
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/fixtures` holds data only, and the protocol/command semantics it depends on live in sibling packages (`packages/sdk/protocol`, `packages/interaction/commands`).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/sdk/server`
<!-- study:end -->
