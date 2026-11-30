# @deepseek-ai/dsh-tool-ask-user

<!-- study:begin -->
## Scope

This package is the model-facing Consumer of the `ctx.userQuestions` capability seam: it registers exactly one tool, `ask_user_question`, and turns a model call into a human-question request, returning either the user's answer batch or — only in the opt-in timed definition — a `pending` verdict, always as compact JSON text. Two mutually exclusive definitions exist: a blocking "legacy" one (the default, no `timeout` parameter) and a `mode: timed` one whose parameter schema adds a per-call `timeout` and whose result union admits `{pending, callId, message}`. The answerer waterfall, the pending-question projection, live-root/delegated checks and timeouts are owned by `packages/interaction/user-questions`; this directory only builds requests and copies answers back.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin function row | `{ id: tool-ask-user, name: '@deepseek-ai/dsh-tool-ask-user', config: { mode, timeout } }` in a preset's `config.plugins` | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/index.ts:34` |
| Config schema | loader validates `{ mode: 'legacy' \| 'timed', timeout: -1 \| 1..2147483 }` | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/index.ts:23` |
| Tool `ask_user_question` (legacy) | model call `{"questions":[{"id":"cleanup","question":"Proceed?"}]}` | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/index.ts:39` |
| Tool `ask_user_question` (timed) | model call `{"questions":[...],"timeout":-1}` | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:110` |
| Exported `registerTimedAskUser(ctx, timeout)` | `registerTimedAskUser(ctx, 60)` from another plugin | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:107` |
| Exported `skippedAnswerGuidance` | string concatenated into a Consumer's tool description | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:28` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | timed definition | registered schema has `properties.timeout` and its result `oneOf` includes `pending`; the legacy definition is never registered | `config.mode === 'timed'` | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/index.ts:35` | preset row `config: { mode: timed }` | dispatch; `return` at `src/index.ts:37` skips the legacy `ctx.tools.register` |
| `B02` | legacy blocking definition | `ask_user_question` schema has no `properties.timeout`, description opens "Ask the user a concise question", and the call blocks until an answer or error | `mode: z.union(['legacy', 'timed']).default('legacy')` | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/index.ts:24` | `apply(ctx)` with no config (shipped presets) | default |
| `B03` | per-call timeout wins | the wait uses the model's seconds instead of the row's default, while the schema text still advertises the configured default | `args.timeout ?? defaultTimeout` | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:196` | row `timeout: 120`, call `"timeout": 45` → 45 s | data shape; config key `timeout` default `120` (`src/index.ts:25`) |
| `B04` | positive timeout → `askTimed` | the call may settle as `pending` at the deadline, requires a live agent, and the request carries `wait.timed: true` | `timeout !== -1` | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:199` | `{"questions":[...],"timeout":30}` answered inside the window → answer JSON | delegates to `askTimed` (`user-questions/src/index.ts:239`) |
| `B05` | indefinite `-1` wait | the request carries `wait: { callId }` without `timed`, so the result is only an answer or an error — never `pending` | `ctx.userQuestions.ask({ ...request, wait: { callId: exec.callId } })` | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:207` | `{"timeout":-1}` with a provider that never answers → hangs until abort | reached when the effective `timeout` is `-1` (`src/timed.ts:199` test false); no live-agent check on this arm |
| `B06` | no live agent | tool error text `Error: timed questions require a live agent`; no request is emitted | `exec.agent === undefined` | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:200` | timed call whose exec carries no `agent` | only on the positive-timeout arm; `-1` does not check |
| `B07` | pending result | value is `{"pending":true,"callId":"…","message":"No answer batch arrived before the timeout. …"}`; the recorded text keeps the call answerable | `'pending' in result` | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:202` | `timeout: 1`, user answers nothing | `message` is `pendingNotice` (`src/timed.ts:43`); the projection reads it from the recorded result |
| `B08` | invalid timeout | tool error `timeout must be -1 or a positive integer up to 2147483 seconds`; the answerer is never called | `timeout !== -1 && (!Number.isInteger(timeout) \|\| timeout < 1 \|\| timeout > 2_147_483)` | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:13` | `"timeout": 1.5` or `0` or `2147484` | also thrown at registration from the row's `timeout` (`src/timed.ts:108`), failing the plugin load |
| `B09` | duplicate question ids | tool error `question id "scope" must be unique within this call`; the answerer is never called | `ids.has(question.id)` | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:22` | two questions both `id: "scope"` | legacy mode has no such check (`src/index.ts:99`) — trap |
| `B10` | optional request fields omitted | the emitted `user-questions/request` payload has no `header` / `options` / `multiSelect` / `agent` key when the model omitted it, instead of a key holding `undefined` | `...question.header !== undefined ? { header: question.header } : {},` | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/index.ts:104` | `{"questions":[{"id":"x","question":"…"}]}` → no `options` key | timed copy at `src/timed.ts:78`–`src/timed.ts:82` |
| `B11` | skipped answer has no `custom` | answer JSON is `{"id":"x","selected":[]}`; the `custom` key is absent, which is the model-facing skip signal | `...answer.custom !== undefined ? { custom: answer.custom } : {},` | `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:97` | user submits the batch without typing text | legacy copy `src/index.ts:115`; `skippedAnswerGuidance` tells the model how to read it |
| `B12` | delegated / not-live caller | structured tool error `DELEGATED_CALLER` (or `CALLER_NOT_LIVE`); a live child agent cannot ask the user | `agent.session.header.origin === 'subagent'` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:144` | `ask_user_question` from a live subagent | cross: `interaction/user-questions`; local call sites `src/index.ts:100`, `src/timed.ts:201`, `src/timed.ts:207`; `CALLER_NOT_LIVE` code at `user-questions/src/index.ts:143` |
| `B13` | empty question batch | tool error `ask_user_question requires at least one question` (`EMPTY_QUESTIONS`); the answerer is never called | `request.questions.length === 0` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:295` | `{"questions":[]}` | cross: `interaction/user-questions`; the tool schema marks `questions` `required: true` but sets no `minItems` (`src/index.ts:45`) |
| `B14` | no answerer | blocking and `-1` calls fail with `no user-questions answerer accepted the request` (`NO_PROVIDER`); a finite timed call keeps waiting and returns `pending` at its deadline | `error instanceof UserQuestionError && error.code === 'NO_PROVIDER'` | `vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:259` | preset with no UI provider, `timeout: 1` → `pending` at the deadline | cross: `interaction/user-questions`; the pending mapping is `user-questions/src/index.ts:266` |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin('@deepseek-ai/dsh-tool-ask-user')"])
  P1{"config.mode === 'timed'<br/>vendor/dsh-harness/packages/interaction/tool-ask-user/src/index.ts:35"}
  E1 --> P1
  P1 -- "yes" --> B01["B01 timed definition"]
  P1 -- "no" --> B02["B02 legacy blocking definition (default)"]

  B01 --> P2{"args.timeout ?? defaultTimeout<br/>vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:196"}
  P2 -- "effective timeout" --> B03["B03 per-call timeout wins"]
  P2 -- "validate" --> P2b{"timeout !== -1 && (!Number.isInteger(timeout) || timeout < 1 || timeout > 2_147_483)<br/>vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:13"}
  P2b -- "true" --> B08["B08 invalid timeout"]
  P2b -- "false" --> P9{"ids.has(question.id)<br/>vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:22"}
  P9 -- "yes" --> B09["B09 duplicate question ids"]
  P9 -- "no" --> P3{"timeout !== -1<br/>vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:199"}
  P3 -- "yes" --> B04["B04 positive timeout -> askTimed"]
  B04 --> P4{"exec.agent === undefined<br/>vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:200"}
  P4 -- "yes" --> B06["B06 no live agent"]
  P4 -- "no" --> P6{"'pending' in result<br/>vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:202"}
  P6 -- "yes" --> B07["B07 pending result"]
  P6 -- "no" --> X1["answers JSON via answerResult<br/>vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:92"]
  P3 -- "no" --> B05["B05 indefinite -1 wait"]

  X1 --> P11{"answer.custom !== undefined<br/>vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:97"}
  P11 -- "false" --> B11["B11 skipped answer has no custom"]
  P11 -- "true" --> X2["custom included<br/>vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:97"]

  B02 --> P10{"...question.header !== undefined ? { header: question.header } : {}<br/>vendor/dsh-harness/packages/interaction/tool-ask-user/src/index.ts:104"}
  P10 -- "key omitted" --> B10["B10 optional request fields omitted"]
  P10 -- "key forwarded" --> S1["ctx.userQuestions.ask<br/>vendor/dsh-harness/packages/interaction/tool-ask-user/src/index.ts:100"]
  S1 --> P12{"agent.session.header.origin === 'subagent'<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:144"}
  P12 -- "yes" --> B12["B12 delegated caller (DELEGATED_CALLER)"]
  P12 -- "no" --> P13{"request.questions.length === 0<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:295"}
  P13 -- "yes" --> B13["B13 empty question batch"]
  P13 -- "no" --> P14{"error instanceof UserQuestionError && error.code === 'NO_PROVIDER'<br/>vendor/dsh-harness/packages/interaction/user-questions/src/index.ts:259"}
  P14 -- "yes" --> B14["B14 no answerer"]
  P14 -- "no" --> X3["answer JSON or other structured error"]
```

## Invariants and traps

- The timed schema must keep `TIMED_WAIT_PARAMETER` (`'timeout'`) in its parameter properties: the `userQuestions` projection classifies recorded calls as timed by that key's presence in the logged schema, not by the argument the call passed, so removing it reclassifies old and new sessions — `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:149`, predicate in `vendor/dsh-harness/packages/interaction/user-questions/src/projection.ts:129`.
- The pending result's `message` must stay the `pendingNotice` text: the projection and the Client question row read the recorded result text to decide the call stays answerable — `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:43`.
- Result rendering is `JSON.stringify` only, in both definitions; a richer content-block result would change every model-facing transcript — `vendor/dsh-harness/packages/interaction/tool-ask-user/src/index.ts:97`, `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:193`.
- The timed `timeout` parameter description embeds the resolved default at registration time (`default ${defaultTimeout}`): changing the row's `timeout` changes model-visible prompt text and can invalidate prefix/KV reuse — `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:151`.
- `apply`'s `config = {}` default means the schema's `default(120)` never applies on that path; `registerTimedAskUser`'s `timeout = 120` parameter supplies it — `vendor/dsh-harness/packages/interaction/tool-ask-user/src/index.ts:34`, `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:107`.
- Validation asymmetry: duplicate-id and timeout checks exist only in the timed definition; the legacy tool forwards any non-empty question array — `vendor/dsh-harness/packages/interaction/tool-ask-user/src/timed.ts:197` vs `vendor/dsh-harness/packages/interaction/tool-ask-user/src/index.ts:99`. A behavioural change to one definition must be made in both.
- `inject = ['tools', 'userQuestions']` is the whole availability contract: without the seam service the row does not apply, so "tool missing" is a composition failure, not a tool error — `vendor/dsh-harness/packages/interaction/tool-ask-user/src/index.ts:29`.
- Locale files carry only the GUI plugin title/description; the tool description, schema text and pending notice are fixed English in source and are not locale-owned — `vendor/dsh-harness/packages/interaction/tool-ask-user/locale/en.json:2`.

## Verify

From the harness root (`vendor/dsh-harness`), cheapest first:

```
pnpm run typecheck
pnpm exec vitest run packages/interaction/tool-ask-user/tests/tool-ask-user.spec.ts
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The seam it consumes, `vendor/dsh-harness/packages/interaction/user-questions/`, is a sibling package, not a nested root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/interaction/tool-ask-user`
<!-- study:end -->
