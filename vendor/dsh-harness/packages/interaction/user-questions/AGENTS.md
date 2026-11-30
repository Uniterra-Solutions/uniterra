# @deepseek-ai/dsh-user-questions

<!-- study:begin -->
## Scope

This directory is the capability seam `ctx.userQuestions`: the service that pauses a tool or permission flow until a human answers a structured question, and the durable fold that says which questions are still answerable after the pause ended. Its callers are the model-facing tool in `@deepseek-ai/dsh-tool-ask-user`, permission plugins, and UI packages that compose answerers on the `user-questions/request` waterfall; they get three things — `ask()` returning the chosen labels, `askTimed()` returning either an answer or a `{ pending: true, callId }` release, and the `userQuestions` projection view (`active`/`settled`) that every Client reads without a live request. The seam carries no UI and no persistence of its own: question state is reconstructed from Session events, and a Client claim on a foreground wait is Host-memory only.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service `ask` | `await ctx.userQuestions.ask({ questions })` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:291` |
| service `askTimed` | `await ctx.userQuestions.askTimed({ questions, agent, signal }, callId, 30_000)` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:239` |
| remote `answer` (`@Remote`) | `await svc.answer(agent, callId, { answers: [{ id: 'scope', selected: ['Tool only'] }] })` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:170` |
| remote `attachWait` (`@Remote({ mode: 'stream' })`) | `for await (const frame of svc.attachWait(agent, callId, signal))` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:221` |
| waterfall `user-questions/request` (answerer registration) | `ctx.on('user-questions/request', async (request, next) => answer ?? next())` | `vendor/dsh-harness/packages/interaction/user-questions/src/types.ts:174` |
| projection `userQuestions` (wire view) | `ctx.sessionProjections.register(userQuestionProjectionDefinition)` | `vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:316` |
| exported fold and readers | `foldUserQuestions(session.events)` / `questionsOf(argsText)` / `isTimedAskUserQuestionSchema(tool)` | `vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:311` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | ask without an agent | request goes to the unscoped `user-questions/request` waterfall; a local listener may answer | `agent === undefined` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:345` | CLI tool calls `ask({ questions })` | default dispatch for agentless callers; the unscoped arm is `this.ctx.waterfall('user-questions/request', request, noAnswerer)` (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:346`) |
| `B02` | ask with an agent | request dispatched scope-filtered with `request.agent` set; only listeners scoped to that agent (or unscoped) see it | `agent !== undefined` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:299` | `ask_user_question` passes its live agent | scoped arm is `ctx.waterfall(scopeTarget(agent, agent), …)` (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:347`) |
| `B03` | caller not live | `UserQuestionError` `CALLER_NOT_LIVE`, no waterfall entered | `agents.get(agent.id) !== agent` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:139` | cached `Agent` object whose Session was replaced; same id, stale instance | runs from all four methods (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:171`, `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:222`, `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:247`, `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:299`); `agents === undefined` on the same line rejects too |
| `B04` | delegated caller | `UserQuestionError` `DELEGATED_CALLER`; the message tells the child to fold the question into its final result | `agent.session.header.origin === 'subagent'` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:144` | a subagent calls `ask()` | ordinary forks keep `parentSession` and still ask; only `origin` is checked |
| `B05` | aborted before asking | `UserQuestionError` `ASK_ABORTED`, no waterfall entered | `request.signal?.aborted` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:292` | `ask({ questions, signal: alreadyAborted.signal })` | an in-flight abort is also normalized to `ASK_ABORTED` when the waterfall rejects (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:356`) |
| `B06` | invalid presentation intent | `UserQuestionError` `BAD_INTENT`, no waterfall entered | `unoffered !== undefined` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:308` | `{ kind: 'plan-review', approve: 'Accept' }` with the single option `'Reject'` | same code also when `question.detail === undefined` (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:318`), and under `intent.kind === 'approval'` when `question.multiSelect === true` (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:326`), `request.wait !== undefined` (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:329`), `new Set(labels).size !== labels.length` (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:332`), or `options.length !== labels.length` (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:335`) |
| `B07` | no answerer claimed | `ask()` rejects `NO_PROVIDER`; `askTimed()` instead returns `{ pending: true, callId }` after the deadline | `noAnswerer` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:346` | agentless `ask()` with no local listener | rejecting terminal is built at `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:340`; `askTimed` maps this code into the wait (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:259`), so it waits out the window rather than failing |
| `B08` | askTimed refuses to start | no waterfall, no wait entry; `BAD_TIMEOUT` for an unusable window | `!Number.isSafeInteger(timeoutMs) \|\| timeoutMs < 1 \|\| timeoutMs > 2_147_483_647` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:244` | `askTimed(req, callId, 0)` | merged under the row cap with the same entry point's `DUPLICATE_WAIT` (`calls.has(callId)`, `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:249`) |
| `B09` | foreground window closed | resolves `{ pending: true, callId }`; the tool result records the timeout and the question stays answerable | `error instanceof UserQuestionError && error.code === 'ASK_TIMED_OUT'` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:266` | no Client connects within 30 s | the calling Turn's abort instead throws `ASK_ABORTED` (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:267`); the timeout error is built at `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:251` |
| `B10` | wait claim frame | exactly one `{ remainingMs: number }` frame, then the stream completes when the claim is released or the wait settles | `wait !== undefined` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:224` | Client attaches 12 s into a 30 s wait and reads `remainingMs ≈ 18000` | the other arm completes with no frame; while a claim is held the Host schedules no timer (`vendor/dsh-harness/packages/interaction/user-questions/src/timed-wait.ts:36`) |
| `B11` | answer for an unknown call | returns `false`, nothing steered, no error | `question === undefined` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:173` | `answer(agent, callIdOfSettledCall, …)` | the lookup is `this.continued(agent)` — only projection state `continued` qualifies (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:153`) |
| `B12` | second reply refused | `UserQuestionError` `REPLY_QUEUED`, nothing steered | `queued?.has(callId) \|\| agent.inbox.nextTurn.some(matches) \|\| agent.inbox.nextStep.some(matches)` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:177` | two browser tabs answer the same continued card | a discarded inbox message releases the claim (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:105`), so the question becomes answerable again |
| `B13` | malformed answer batch | `UserQuestionError` `BAD_ANSWER` naming the expected question count | `answered.size !== answer.answers.length` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:184` | one item for a two-question call, or the same `id` twice | guard continues as `question.questions.length !== answer.answers.length \|\| !question.questions.every(item => answered.has(item.id))` (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:185`-`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:186`) |
| `B14` | untimed call invisible | the call appears in neither `active` nor `settled`; `answer()` for it returns `false` | `TIMED_WAIT_PARAMETER in properties` | `vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:129` | Session whose logged `ask_user_question` schema has no `timeout` parameter | decided per `request/header` from the logged tool list (`vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:242`); `stateVersion: 2` (`vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:330`) |
| `B15` | interrupted call stays answerable | call remains in `active`, in ask order | `isPendingResult(event.data.message.content) \|\| event.data.error?.code === TOOL_OUTCOME_UNKNOWN` | `vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:263` | tool result `{"pending":true}`, or resume repair appends `TOOL_OUTCOME_UNKNOWN` | sets `state: 'continued'`; `tool/call` first adds the call as `state: 'open'` (`vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:256`); an `answers` batch settles it into `settled` and a failed result drops it (`vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:272`-`vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:279`); a steered reply settles it through the `user/message` arm (`vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:298`) |

Not rowed: the `EMPTY_QUESTIONS` guard (`request.questions.length === 0`, `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:295`) — same pre-dispatch rejection class as `B03`-`B06`, and the 15-row cap went to the projection rows.

## Selection paths

```mermaid
flowchart TD
  E1(["ask / askTimed / answer / attachWait"])
  Plive{"agents.get(agent.id) !== agent<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:139"}
  Psub{"agent.session.header.origin === 'subagent'<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:144"}
  Pabort{"request.signal?.aborted<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:292"}
  Pintent{"unoffered !== undefined<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:308"}
  Pdisp{"agent === undefined<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:345"}
  Pnone{"noAnswerer<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:340"}
  Pto{"!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:244"}
  Pdup{"calls.has(callId)<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:249"}
  Pexpire{"error.code === 'ASK_TIMED_OUT'<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:266"}
  Pwait{"wait !== undefined<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:224"}
  Pqa{"question === undefined<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:173"}
  Pqreply{"queued?.has(callId) || agent.inbox.nextTurn.some(matches)<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:177"}
  Pbad{"answered.size !== answer.answers.length<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:184"}
  B01["B01 unscoped waterfall"]
  B02["B02 agent-scoped waterfall"]
  B03["B03 CALLER_NOT_LIVE"]
  B04["B04 DELEGATED_CALLER"]
  B05["B05 ASK_ABORTED"]
  B06["B06 BAD_INTENT"]
  B07["B07 NO_PROVIDER / pending"]
  B08["B08 BAD_TIMEOUT or DUPLICATE_WAIT"]
  B09["B09 pending true, callId"]
  B10["B10 one remainingMs frame"]
  B11["B11 answer returns false"]
  B12["B12 REPLY_QUEUED"]
  B13["B13 BAD_ANSWER"]
  S1(["rejection rethrown verbatim"])
  S2(["reply steered, returns true"])
  S3(["stream completes, no frame"])
  E1 --> Plive
  Plive -- "yes" --> B03
  Plive -- "no" --> Psub
  Psub -- "yes" --> B04
  Psub -- "no (ask)" --> Pabort
  Psub -- "no (askTimed)" --> Pto
  Psub -- "no (answer)" --> Pqa
  Psub -- "no (attachWait)" --> Pwait
  Pabort -- "yes" --> B05
  Pabort -- "no" --> Pintent
  Pintent -- "yes" --> B06
  Pintent -- "no" --> Pdisp
  Pdisp -- "yes" --> B01
  Pdisp -- "no" --> B02
  Pdisp -- "all listeners call next()" --> Pnone
  Pnone -- "rejects" --> B07
  Pto -- "yes" --> B08
  Pto -- "no" --> Pdup
  Pdup -- "yes" --> B08
  Pdup -- "no" --> Pexpire
  Pexpire -- "yes" --> B09
  Pexpire -- "no" --> S1
  Pwait -- "yes" --> B10
  Pwait -- "no" --> S3
  Pqa -- "yes" --> B11
  Pqa -- "no" --> Pqreply
  Pqreply -- "yes" --> B12
  Pqreply -- "no" --> Pbad
  Pbad -- "yes" --> B13
  Pbad -- "no" --> S2
```

```mermaid
flowchart TD
  F1(["Session events in append order / foldUserQuestions()"])
  Pheader{"TIMED_WAIT_PARAMETER in properties<br/>vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:129"}
  Presult{"isPendingResult(event.data.message.content) || event.data.error?.code === TOOL_OUTCOME_UNKNOWN<br/>vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:263"}
  B14["B14 untimed call never enters the view"]
  B15["B15 continued, still answerable"]
  T1(["settled with its answers, or dropped on failure"])
  F1 --> Pheader
  Pheader -- "no timeout in the logged schema" --> B14
  Pheader -- "timed schema" --> Presult
  Presult -- "yes" --> B15
  Presult -- "no" --> T1
```

## Invariants and traps

- A live Client claim replaces the Host timer. `schedule()` returns while `this.claims.size > 0` (`vendor/dsh-harness/packages/interaction/user-questions/src/timed-wait.ts:36`), and the last `release` re-arms against the original absolute `deadline` (`vendor/dsh-harness/packages/interaction/user-questions/src/timed-wait.ts:57`) — rewriting that to `Date.now() + timeout` would silently extend every claimed window.
- `close()` is idempotent on `this.signal.aborted` (`vendor/dsh-harness/packages/interaction/user-questions/src/timed-wait.ts:75`-`vendor/dsh-harness/packages/interaction/user-questions/src/timed-wait.ts:76`), which is why the `finally` at `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:270` and the service-dispose effect at `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:87`-`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:92` can both call it.
- The wait aborts only its own controller, never the calling Turn: `vendor/dsh-harness/packages/interaction/user-questions/src/timed-wait.ts:26` exposes the private signal, `vendor/dsh-harness/packages/interaction/user-questions/src/timed-wait.ts:80` aborts it, and the Turn's signal is listened to, not forwarded (`vendor/dsh-harness/packages/interaction/user-questions/src/timed-wait.ts:20`).
- `askTimed` keys the wait map by the `Agent` instance and deletes both levels in `finally` (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:269`-`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:273`); a leaked entry here would make every later `askTimed` for that call id return `DUPLICATE_WAIT`.
- The projection `apply` returns early for `event.seq < state.inheritedEventCount` (`vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:325`), so a resumed Session never re-folds inherited history; the state schema keeps that offset as a nonnegative offset (`vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:319`).
- Wire-value identity is part of the contract: `emptyView` is shared (`vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:113`) and unchanged folds return the same state object (`vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:327`), so a re-serialized Client view does not churn when nothing happened.
- The reply is recorded in `queuedReplies` before `agent.steer`, and released again when steer throws (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:202`-`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:207`); without that, one throw would leave the call permanently `REPLY_QUEUED`.
- A waterfall listener MUST call `next()` to delegate; returning an answer claims the request (`vendor/dsh-harness/packages/interaction/user-questions/src/types.ts:174`-`vendor/dsh-harness/packages/interaction/user-questions/src/types.ts:178`), and `scopeTarget(agent, agent)` is what keeps an agent-scoped answerer out of another agent's request (`vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:348`).
- `attachWait` is safe to call late: a claim started after the deadline closes the wait with the timeout error instead of yielding (`vendor/dsh-harness/packages/interaction/user-questions/src/timed-wait.ts:47`-`vendor/dsh-harness/packages/interaction/user-questions/src/timed-wait.ts:50`) — not enforced by a test in this package.

## Verify

```
pnpm vitest run packages/interaction/user-questions/tests/projection.spec.ts
pnpm vitest run packages/interaction/user-questions/tests/timed-wait.spec.ts
pnpm vitest run packages/interaction/user-questions
```

## Nested package roots

None — this directory is a leaf; `src/` holds four flat modules (`index.ts`, `types.ts`, `projection.ts`, `timed-wait.ts`) and `locale/` is translation data. No deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/interaction/user-questions`
<!-- study:end -->
