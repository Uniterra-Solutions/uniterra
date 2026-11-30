# @deepseek-ai/dsh-experimental-auto-review

<!-- study:begin -->
## Scope

This package installs the experimental `auto` permission preset and the one gate behind it: before a native tool call or a started PTC inner call executes, the current agent's provider and model is asked, with the session's whole action history, whether the call may run with full host access. The caller — the agent loop, through the `tools/pre-execute` waterfall — gets back an ordinary `PreToolDecision`: `allow`/`next()` (unreviewed or allowed), `ask` (reviewer denied, user decides), `deny` (final under the `never` approval policy, or a technical review failure), or `cancel` (integration going away). Nothing else changes: the reviewer prompt itself is never logged, and the review request is routed through the agent's own model.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin | `apply(ctx)` from the profile layer `cordis.patch.yml`; `name`/`inject` at `src/index.ts:151` and `:153` | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:732` |
| `tools/pre-execute` waterfall listener | `ctx.on('tools/pre-execute', …, { prepend: true })` — one decision per call | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:741` |
| `permissionPresets.registerAuto(admit)` contribution | publishes the `auto` preset; `admit` throws once the integration closes | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:783` |
| Exported `deniedDisplayReason(reason?)` | Client localized-text resolver for the `ask` prompt, 8 locales | `vendor/dsh-harness/packages/experimental/auto-review/src/locales.ts:56` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | no owning agent | the call proceeds unreviewed: `next()` returns the downstream decision, no LLM request, no denial | `agent === undefined` | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:743` | a tool execution dispatched without an `Agent` on `exec` | `\|\|`-partner of B02 on the same line |
| `B02` | outer `run_code` transport excluded | the `run_code` call itself is not reviewed; each PTC inner call is reviewed separately at its own dispatch | `exec.parent === undefined && exec.name === RUN_CODE_NAME` | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:743` | `run_code` whose program then calls a tool | `RUN_CODE_NAME = 'run_code'` (`vendor/dsh-harness/packages/core/tools/src/contracts.ts:13`); cross: `dsh-tools` |
| `B03` | not the Auto preset — default | nothing happens: `next()` decides, no reviewer request, no token spend | `permissionPresets.current(agent.session) !== AUTO_PRESET` | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:746` | a session on `read-only`/`danger-full-access` | default for every non-Auto session; `AUTO_PRESET = 'auto'` (`vendor/dsh-harness/packages/interaction/permission-presets/src/index.ts:76`), cross: `dsh-permission-presets` |
| `B04` | disposed integration | `{ kind: 'cancel' }` — the call is cancelled, neither denied nor executed | `!accepting \|\| lifecycle.signal.aborted` | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:749` | a tool call arriving while the plugin fiber is being removed | re-checked after the review (`:766`) and after `next()` (`:774`); `accepting = false` at `:788` |
| `B05` | review could not decide | `deny`, body not executed, `info.name = 'AutoReviewFailedError'`, `info.code = 'AUTO_REVIEW_FAILED'` | `!review.ok` | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:767` | reviewer answers `{"risk":"high","decision":"allow"}` → protocol throw at `:639` | also: no request-header route (`:416`), ambiguous pending root (`:450`), missing/ambiguous native schema (`:363`), PTC binding mismatch (`:383`), finish reason not `stop` (`:655`), final block not text (`:663`) |
| `B06` | reviewer allows | returns the downstream decision; when that arm allows, the body executes with full access | `decision.decision === 'allow'` | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:775` | `{"risk":"low","decision":"allow"}` for a project-local test run | only parsed for `risk` `low`/`medium` (`:626`); `high` with `allow`, or an `allow` carrying `reason`, is a B05 failure |
| `B07` | downstream non-allow survives | the reviewer's `allow` does not force execution: another pre-execute listener's `ask`/`deny` is returned unchanged | `downstream.kind !== 'allow'` | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:775` | a sandbox/policy listener denies the same allowed call | precedence: the stricter downstream arm wins; `\|\|`-partner of B06 |
| `B08` | final denial | `deny`, body not executed, no prompt: `info.name = 'AutoReviewDeniedError'`, `info.code = 'AUTO_REVIEW_DENIED'`, optional `info.reason` | `decision.decision === 'deny' && ctx.approval.overrideOf(agent.session) === 'never'` | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:770` | `dsh headless --permission-mode auto --approval-policy never` | cross: `dsh-user-approval` `overrideOf` (`vendor/dsh-harness/packages/interaction/user-approval/src/index.ts:279`); `ApprovalPolicy = 'ask' \| 'never'` (`:68`); an unset override (undefined) is *not* `never` and takes B09 |
| `B09` | denial escalated to the user — default denial handling | `{ kind: 'ask' }`: `reason` carries the reviewer reason, `displayReason` carries it in 8 locales; the user decides | `decision.decision === 'deny'` | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:770` | approval policy `'ask'` and a medium-risk denial | the `ask` arm at `:776`; `next()` already ran at `:773`, so other listeners' side effects happen for a denied call too; localization at `vendor/dsh-harness/packages/experimental/auto-review/src/locales.ts:56` |
| `B10` | live removal resets session selection | every session still on `auto` is switched to `danger-full-access` before the fiber drains | `ctx.root.fiber.state === FiberState.ACTIVE` | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:791` | `dsh plugin --profile web remove @deepseek-ai/dsh-experimental-auto-review` in a running app | root unload preserves the recorded `auto` selection; the write is `permissionPresets.set(session, 'danger-full-access')` (`:794`) |
| `B11` | tool-sourced messages excluded | a user-role item whose `source.kind` is `'tool'` never enters the reviewer history, so a tool result cannot carry instructions | `event.data.source.kind === 'tool'` | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:482` | a `user/message` posted by the tool pipeline | README: "tool results … cannot authorize actions" |
| `B12` | project instructions are constraints | the message is added once with `role: 'constraint'`, so it can only narrow the action, never authorize it | `isProjectInstruction(event.data.source)` | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:483` | `AGENTS.md` loaded at turn start | empty content is skipped (`:485`); role fixed at `:488` |
| `B13` | direct-parent instruction | the text keeps instruction authority for an in-process child: it can adjust the task but cannot override an explicit user restriction | `seq === prompts.own \|\| isDirectParentInstruction(source, session.header.parentSession)` | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:267` | a subagent's task message from its parent session | `prompts.own` is the one verified creation prompt (`:251`); cross: `dsh-session` `header.parentSession` |
| `B14` | everything else is a fact — default | the text is labelled `fact` (checkpoints get `checkpoint` at `:278`), which can establish facts but authorize nothing | the absence of the predicates above; `return 'fact'` | `vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:279` | an inherited ancestor creation prompt, or an attachment caption | non-text blocks are facts at `:292`; an unverified child creation prompt is demoted at `:273` |

## Selection paths

```mermaid
flowchart TD
  E1(["tools/pre-execute listener<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:741"])
  P1{"agent === undefined<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:743"}
  P2{"exec.parent === undefined && exec.name === RUN_CODE_NAME<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:743"}
  P3{"permissionPresets.current(agent.session) !== AUTO_PRESET<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:746"}
  P4{"!accepting || lifecycle.signal.aborted<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:749"}
  R1["snapshotAutoReview then ctx.llm.stream<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:692"]
  P5{"!review.ok<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:767"}
  P6{"decision.decision === 'deny' && ctx.approval.overrideOf(agent.session) === 'never'<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:770"}
  P7{"decision.decision === 'allow'<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:775"}
  P8{"downstream.kind !== 'allow'<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:775"}
  B01["B01 unreviewed: no agent"]
  B02["B02 unreviewed: outer run_code"]
  B03["B03 unreviewed: not auto (default)"]
  B04["B04 cancelled"]
  B05["B05 AUTO_REVIEW_FAILED"]
  B06["B06 allow, downstream decides"]
  B07["B07 downstream non-allow wins"]
  B08["B08 AUTO_REVIEW_DENIED"]
  B09["B09 ask the user"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> R1
  R1 --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P6
  P6 -- "yes" --> B08
  P6 -- "no" --> P7
  P7 -- "yes" --> B06
  P7 -- "no" --> P8
  P8 -- "yes" --> B07
  P8 -- "no" --> B09
  E2(["review history builder<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:477"])
  H1{"event.data.source.kind === 'tool'<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:482"}
  H2{"isProjectInstruction(event.data.source)<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:483"}
  H3{"seq === prompts.own || isDirectParentInstruction(source, session.header.parentSession)<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:267"}
  B11["B11 tool-sourced item dropped"]
  B12["B12 constraint"]
  B13["B13 direct-parent-instruction"]
  B14["B14 fact (default)"]
  E2 --> H1
  H1 -- "yes" --> B11
  H1 -- "no" --> H2
  H2 -- "yes" --> B12
  H2 -- "no" --> H3
  H3 -- "yes" --> B13
  H3 -- "no" --> B14
  D1(["integration disposer<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:787"])
  P10{"ctx.root.fiber.state === FiberState.ACTIVE<br/>vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:791"}
  B10["B10 sessions reset to danger-full-access"]
  D1 --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> DEND(["auto selection preserved (root unload)"])
```

## Invariants and traps

- The listener is registered `{ prepend: true }` (`vendor/dsh-harness/packages/experimental/auto-review/src/index.ts:781`), so the review sits ahead of every other `tools/pre-execute` listener; dropping the flag silently changes precedence against B07.
- Every non-terminal arm returns `next()`'s result (`:744`, `:747`, `:775`); a listener that returns a decision without calling `next()` short-circuits the waterfall, so the downstream arms B07 depends on would disappear.
- A technical review failure is a `deny`, never an `ask` (`:767`, `:722`): invalid reviewer output cannot reach the user as a prompt, and the body never runs.
- The `next()` call at `:773` happens *before* the deny is turned into an `ask`, so downstream listeners still run for a call the reviewer denied — the deny is not a short-circuit of the chain.
- The reviewer prompt is sent only through `ctx.llm.stream` and never appended to the Session (`:680` comment, `:692`); logging it would make review text model-visible and break the "model-visible ⟺ logged" rule.
- Reviews of one Session share a `ShownSchemas` map (`:737`, `:679`) and each earlier schema is re-emitted once at its original history position (`:469`), so a later review's messages extend the earlier ones byte-identically; a schema emitted out of order changes only cache reuse, not the decision.
- User text with `source.kind: 'user'` is still demoted to `fact` when it is an unverified subagent creation prompt (`:273`) — the safety property is that no role upgrade happens through metadata, only through `seq` identity.
- `accepting = false` runs before `lifecycle.abort(...)` and the drain awaits `Promise.allSettled([...active])` (`:788`–`:800`); a review still in flight resolves through the abort arm at `:766`, so no `PreToolDecision` escapes after the fiber is gone.
- The `auto` preset only exists while the `registerAuto` effect is alive (`:783`); its `admit` callback throws after disposal (`:784`) — not enforced for an already-recorded session, which is why B10 resets the selection first.
- `snapshotAutoReview` freezes the reviewer input (`:568`) and throws on any disagreement between the visible surface and the logged call (`:355`, `:363`, `:383`, `:513`, `:535`) — every one of those throws surfaces as B05, not as a silent allow.

## Verify

```
pnpm vitest run packages/experimental/auto-review
pnpm run test:e2e -- packages/experimental/auto-review   # needs DEEPSEEK_API_KEY, self-skips without
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/auto-review`
<!-- study:end -->
