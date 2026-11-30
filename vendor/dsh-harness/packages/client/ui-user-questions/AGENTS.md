# @deepseek-ai/dsh-client-ui-user-questions

<!-- study:begin -->
## Scope

The Web client's `ask_user_question` presentation: it turns a Host question request into one composer-seat card (generic flow or plan-review approval), carries the answer back through the live waterfall or the continued-question Remote method, keeps unfinished input in a per-browser draft store, and projects every settled answer batch back into the chat transcript as a `question-reply` bubble. Callers get three surfaces: a Cordis browser plugin (`./client` `apply`), the `userQuestionPanels` capability the tool row uses to reopen or replay a card, and two conversation-node definitions that own the transcript bubble. Rendering a question is a host UI capability; the model-facing tool is composed per preset elsewhere (`vendor/dsh-harness/packages/client/ui-user-questions/src/index.ts:1`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin `apply` | cordis loads `./client` (`dsh.client.platform: web`); registers dictionaries, the pending-interaction seat, slots, conversation nodes and the Remote listener | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:368` |
| Host plugin `apply` | cordis loads `.` (node half); intentionally empty — no model-facing tool is mounted here | `vendor/dsh-harness/packages/client/ui-user-questions/src/index.ts:11` |
| `userQuestionPanels` capability (provided) | `reveal(sessionId, callId)` / `review(sessionId, callId, record)`, consumed by the `ask_user_question` tool row in `ui-tool` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:376` |
| `conversation.composer` slot registration | composer chain `select` + `register`; also declares child slot `conversation.plan-review.actions` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:382` |
| Remote event `user-questions/request` | `ctx.remote.$on('user-questions/request', function (request, next) {…})` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:401` |
| Conversation node `question-reply` | `conversation.chat.node` slot, key `question-reply` (late human replies) | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:396` |
| Conversation node `answered-user-question` / `user-question-reply` | `ctx.uiConversation.events.register(...)` — in-time tool-result bubble and late-reply bubble | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:394` |
| Locale namespace `question` | `ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt })` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:369` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | generic question flow | pager over the batch, option list/textarea, Skip and one submit; one card in the composer seat | `review === undefined` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/QuestionComposer.tsx:156` | a single question with no `intent`, e.g. "Which port?" with two options | default — every request not narrowed by `planReviewOf` (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:81`) |
| `B02` | plan-review card | `Plan review` strip with the actions slot, plan title and two-line summary, `Request changes` / `Approve`; no pager | `planReviewOf(questions) === undefined` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:284` | `exit_plan_mode` question with `intent.kind: 'plan-review'`, `detail` = plan markdown, two options | selects `kind: 'plan-review'` (precedence 2) and dismissal from `callId` (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:287`) |
| `B03` | plan intent falls back to generic | the approval card is not shown; the same request renders as the generic question flow | `options.length > 2` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:89` | plan question offering Approve / Request changes / Ask later | also `question.multiSelect === true` (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:87`) and `approve === undefined` (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:91`) |
| `B04` | plan review outranks a question | the composer seat shows the plan review; the plain question stays in the session snapshot until it resolves | `pending.kind === 'plan-review' ? 2 : 1` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:372` | a plan review and a second `open` question are pending at once | equal precedence keeps the last published entry |
| `B05` | seat only for questions | another pending interaction (e.g. a tool approval) leaves the composer seat untouched: `null` | `pendingInteraction instanceof PendingQuestion ? pendingInteraction : null` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:386` | a tool approval arrives while a question card is unanswered | the selector is the chain's narrowing step and the matched share |
| `B06` | timed foreground claim | Host keeps the wait open for this browser; deadline derived from the claim's `remainingMs`; claim released after delegation or delivery | `request.wait?.timed === true && callId !== undefined` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:225` | timed `ask_user_question` carrying `wait.callId` | a blocking question opens no claim (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:268`) |
| `B07` | delegated to the next listener | the answer is handled by whoever the chain forwards to; this card stops owning the request | `waterfall.isDelegation(error)` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:261` | the Host's foreground wait ends while the user is still deciding | claim released before `next()` (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:262`) |
| `B08` | reveal refuses an unknown call | returns `false`; nothing is published, so the tool row keeps its panel closed | `card === undefined` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:167` | `reveal(sessionId, callId)` for a call this browser never carded | true for a legacy unkeyed request, another browser's question, or a closed card |
| `B09` | queued reply suppresses the card | a `continued` row whose reply waits in the durable Inbox keeps no editable card; the question row shows the submitted answers read-only | `row.state === 'continued' && queued.has(row.callId)` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:328` | submit an answer while the projection still says `continued` | suppression ends when the steer is admitted or discarded |
| `B10` | close hides or cancels | tool-call card only leaves the seat (request stands, countdown runs, tool row reopens); unnamed card rejects the wait `ASK_CANCELLED` | `this.dismissal === 'hide'` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:549` | Close on a plan-review card that carries `wait.callId` | unnamed path rejects at `vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:554`; a settling unnamed card is removed at `vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:276` |
| `B11` | countdown expiry keeps the card | `ASK_TIMED_OUT` reaches the Host; the card stays answerable with no countdown | `Date.now() >= deadline` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:379` | timed question hits zero while the panel is hidden | frozen while `this.#held \|\| this.#engaged \|\| this.#focused` (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:501`) |
| `B12` | stale draft ignored | a restored draft whose answer count no longer matches the batch is discarded; its page index is still restored | `isQuestionDraftProgress(stored, questions.length) ? stored : undefined` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/QuestionComposer.tsx:198` | reload after the model re-sends 2 questions instead of 3 | validator at `vendor/dsh-harness/packages/client/ui-user-questions/src/client/QuestionComposer.tsx:63`; persisted under `dsh.user-questions.drafts.v1` (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/draft-store.ts:46`) |
| `B13` | answered batch becomes a bubble | the generic Tool node is replaced by one `question-reply` bubble; pending or partial results keep the Tool node | `value.answers.length !== questions.length` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/question-reply.ts:179` | two questions, tool result answers only one | plan-review calls are excluded from this bubble (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/question-reply.ts:157`) |
| `B14` | unreadable reply copies raw text | the copy action writes the model-facing text; the bubble shows no question/answer pairs | `data.questions.length === 0` | `vendor/dsh-harness/packages/client/ui-user-questions/src/client/question-reply.ts:110` | late reply whose text is prose, not JSON | a JSON parse failure yields empty lists (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/question-reply.ts:63`) |

## Selection paths

```mermaid
flowchart TD
  E1(["apply(ctx) — composer registration"])
  E2(["remote $on('user-questions/request')"])
  E3(["userQuestions + inbox projection subscribe"])
  E4(["Close / Request changes"])
  E5(["card countdown tick"])
  E6(["answeredQuestionDefinition.update"])
  E7(["questionReplyDefinition.start"])
  E8(["userQuestionPanels.reveal(sessionId, callId)"])
  E9(["QuestionComposer mount"])

  P1{"pendingInteraction instanceof PendingQuestion ? pendingInteraction : null<br/>vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:386"}
  P2{"pending.kind === 'plan-review' ? 2 : 1<br/>vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:372"}
  P3{"review === undefined<br/>vendor/dsh-harness/packages/client/ui-user-questions/src/client/QuestionComposer.tsx:156"}
  P4{"options.length > 2<br/>vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:89"}
  P5{"question.multiSelect === true<br/>vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:87"}
  P6{"approve === undefined<br/>vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:91"}
  P7{"request.wait?.timed === true && callId !== undefined<br/>vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:225"}
  P8{"waterfall.isDelegation(error)<br/>vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:261"}
  P9{"row.state === 'continued' && queued.has(row.callId)<br/>vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:328"}
  P10{"this.dismissal === 'hide'<br/>vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:549"}
  P11{"Date.now() >= deadline<br/>vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:379"}
  P12{"isQuestionDraftProgress(stored, questions.length) ? stored : undefined<br/>vendor/dsh-harness/packages/client/ui-user-questions/src/client/QuestionComposer.tsx:198"}
  P13{"value.answers.length !== questions.length<br/>vendor/dsh-harness/packages/client/ui-user-questions/src/client/question-reply.ts:179"}
  P14{"data.questions.length === 0<br/>vendor/dsh-harness/packages/client/ui-user-questions/src/client/question-reply.ts:110"}
  P15{"card === undefined<br/>vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:167"}

  B01["B01 generic question flow"]
  B02["B02 plan-review card"]
  B03["B03 plan intent falls back to generic"]
  B04["B04 plan review outranks a question"]
  B05["B05 seat only for questions"]
  B06["B06 timed foreground claim"]
  B07["B07 delegated to the next listener"]
  B08["B08 reveal refuses an unknown call"]
  B09["B09 queued reply suppresses the card"]
  B10["B10 close hides or cancels"]
  B11["B11 countdown expiry keeps the card"]
  B12["B12 stale draft ignored"]
  B13["B13 answered batch becomes a bubble"]
  B14["B14 unreadable reply copies raw text"]

  E1 --> P1
  P1 -- "null" --> B05
  P1 -- "matched" --> P2
  P2 -- "2" --> B04
  P2 -- "1" --> P3
  P3 -- "yes" --> B01
  P3 -- "no" --> P4
  P4 -- "yes" --> B03
  P4 -- "no" --> P5
  P5 -- "yes" --> B03
  P5 -- "no" --> P6
  P6 -- "yes" --> B03
  P6 -- "no" --> B02
  E2 --> P7
  P7 -- "yes" --> P8
  P7 -- "no (blocking)" --> P10
  P8 -- "yes" --> B07
  P8 -- "no" --> B06
  E3 --> P9
  P9 -- "yes" --> B09
  P9 -- "no" --> P10
  E4 --> P10
  P10 -- "hide" --> B10
  P10 -- "cancel" --> B10
  E5 --> P11
  P11 -- "yes" --> B11
  P11 -- "no" --> E5
  E6 --> P13
  P13 -- "no" --> B13
  P13 -- "yes (kept generic)" --> E6
  E7 --> P14
  P14 -- "raw text" --> B14
  P14 -- "Q/A block" --> B14
  E8 --> P15
  P15 -- "undefined" --> B08
  P15 -- "card" --> B08
  E9 --> P12
  P12 -- "stored" --> B12
  P12 -- "undefined" --> B12
```

## Invariants and traps

- A card outlives its seat: `hide` only unpublishes, so request lifetime is decided by the card registry, not by the composer (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:129`). Removing the card on unmount would drop a request the tool row still needs to reopen.
- The countdown lives on `PendingQuestion`, not in the component, because the panel can be hidden and remounted while the request stands (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:364`); `#reschedule` must run in the same `publish()` that changes `#deadline` or a hidden card stops timing out.
- `answer()` prefers the live waterfall over the rpc channel (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:529`); a card that still holds a waterfall never steers through the Remote `answer` method, however the projection reads.
- A forwarded request must settle or delegate: a local return precedes transmission and may not release the Host claim, so release is chained after the claim ends (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:273`).
- `attachSeat` binds hide-vs-remove to `pending.review === undefined` (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:153`): a review card's call already settled, so closing it must remove it, never park it in the pending-interaction registry.
- Draft pruning uses the live card keys of the Session (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/contract/slots.ts:312`); pruning against a stale key list erases another card's in-progress answer.
- `select` must narrow to `PendingQuestion` — returning the seat for any other pending interaction replaces the UI that owns it (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:385`).
- The Host projection is the authority for open/continued; this browser's draft store only preserves unfinished input and never keeps a question answerable — not enforced, assumed by `publishContinuedQuestions` (`vendor/dsh-harness/packages/client/ui-user-questions/src/client/index.ts:341`).

## Verify

```sh
pnpm run test:gui
pnpm exec vitest run packages/client/ui-user-questions/tests
pnpm --filter @deepseek-ai/dsh-client-ui-user-questions bundle
pnpm run verify-client-ui-i18n
```

Not executed in this study (read-only vendored snapshot); the package's own specs are under `tests/` (`pending-question.client.spec.ts`, `user-questions-composer.client.spec.tsx`, `plan-review-panel.client.spec.tsx`, `question-reply.client.spec.ts`, `question-draft-store.client.spec.ts`, `browser-plugin.client.spec.ts`).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/contract/` is this package's own shared API, not a package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-user-questions`
<!-- study:end -->
