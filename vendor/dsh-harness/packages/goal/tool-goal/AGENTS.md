# tool-goal

<!-- study:begin -->
## Scope

Mounts the model-facing half of same-session goals: three tools (`get_goal`, `create_goal`, `update_goal`) that read and mutate the persisted goal owned by `@deepseek-ai/dsh-goal`, plus one fixed `tool:goal` system-prompt section. Every call re-authenticates the calling agent at execution time (exact live agent, open turn) and decides whether the caller holds direct-human authority or exact-goal-round authority; what a caller gets is either a compact goal JSON (`{ goal: null }` or the goal view plus a live `activation` observation) or a coded `HarnessError`, and an autonomous terminal update additionally defers one closing instruction to the model. This package owns policy and authority; the goal state machine, revisions, and their error codes belong to `packages/goal/goal` and are only cited here at the delegation boundary.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Tool `get_goal` | model call `get_goal {}` | `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:195` |
| Tool `create_goal` | model call `create_goal { objective, max_goal_rounds? }` | `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:207` |
| Tool `update_goal` | model call `update_goal { goal_id, revision, action, objective?, max_goal_rounds?, blocked_reason? }` | `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:234` |
| System-prompt section `tool:goal` | plugin `apply` registers the section | `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:189` |
| Plugin `apply` (Loader mount) | `- id: tool-goal`, `name: '@deepseek-ai/dsh-tool-goal'`, `config.blockedAfterConsecutiveRounds` | `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:187` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | `get_goal` result shape | `{"goal":null}` when no goal is current, otherwise the compact goal object with `activation: "armed" \| "disarmed"`; `blockedReason` appears only for a blocked goal | `goal === undefined` | `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:158` | fresh session: `get_goal {}` → `{"goal":null}` | default for `get_goal`; the object arm spreads `blockedReason` only when present (`vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:167`); `activation` is a live observation, never replay authority (`vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:156`) |
| `B02` | `create_goal` on an existing goal | `GOAL_ALREADY_EXISTS` with the current id/phase; a goal whose phase is `complete` is replaced silently | `current !== undefined && current.phase !== 'complete'` | `vendor/dsh-harness/packages/goal/goal/src/index.ts:309` | second `create_goal { objective: 'again' }` while a goal is `active` | delegates to `vendor/dsh-harness/packages/goal/goal`; local call site `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:225`; objective/cap validated there too (`GOAL_INVALID_OBJECTIVE` at `vendor/dsh-harness/packages/goal/goal/src/index.ts:204`, `GOAL_INVALID_MAX_ROUNDS` at `vendor/dsh-harness/packages/goal/goal/src/index.ts:196`) |
| `B03` | agentless call | `GOAL_TOOL_AGENT_REQUIRED`; no tool result | `agent === undefined` | `vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:49` | executor invoked without `exec.agent` | runs before any goal read |
| `B04` | driver identity | `GOAL_TOOL_DRIVER_REQUIRED`; no goal read or write | `ctx.agents.get(agent.id) !== agent \|\| agent.status !== 'running'` and `ctx.agents.currentInitiator() !== agent` (`vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:53`) | `vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:52` | model calls `update_goal` after its turn closed (status no longer `running`) | same code, different message when the turn has no open boundary: `boundary.openTurnStartSeq === null` (`vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:35`) |
| `B05` | direct-human gate | `create_goal`, `edit`, `pause`, and `resume` proceed; without it `GOAL_TOOL_AUTHORITY_REQUIRED` ("requires a direct human turn on a top-level agent") | `hasDirectHumanInput(ctx, execution)` | `vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:100` | root-agent turn whose accepted message has `source.kind === 'user'`: `create_goal { objective: 'ship it' }` succeeds | checked before the goal-round alternative (`vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:111`), so human input wins |
| `B06` | subagent cannot supply human authority | a subagent session's `user/message` is ignored, so `create`/`edit`/`pause`/`resume` reject with `GOAL_TOOL_AUTHORITY_REQUIRED` | `execution.agent.session.header.origin === 'subagent'` | `vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:80` | subagent asks `create_goal` on its own session | historical forks with `parentSession` stay eligible; only the `origin` header disables |
| `B07` | exact goal-round authority | `complete` and `blocked` are allowed from a goal-admitted round whose id, revision, and round match the current goal; otherwise `GOAL_TOOL_AUTHORITY_REQUIRED` | `goal !== undefined && isMatchingGoalRound(execution, goal)` | `vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:113` | round-1 turn opened from `{ kind: 'goal', goalId, revision, round: 1 }`, then `update_goal { action: 'complete' }` | matching uses `event.data.source.kind === 'goal'` beside `goalId`/`revision`/`round` (`vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:87-91`); when neither authority matches, the rejection is `vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:116` |
| `B08` | invalid config | plugin load fails with `TypeError('blockedAfterConsecutiveRounds must be a positive safe integer')` and no tools/prompt are registered | `!Number.isSafeInteger(blockedAfter) \|\| blockedAfter < 1` | `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:128` | `cordis.yml` sets `blockedAfterConsecutiveRounds: 0` | re-validated here because `apply` can be called directly outside Loader normalization (`vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:126`); default `3` (`vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:39`) |
| `B09` | `edit` arm | objective and/or round cap replaced, revision incremented, phase unchanged; returns goal JSON | `args.action === 'edit'` | `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:258` | `update_goal { action: 'edit', objective: 'narrower', max_goal_rounds: 4 }` in a human turn | empty-string objective / zero cap count as omitted (`vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:135-142`, used at `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:261-262`), so an all-filler edit fails `GOAL_INVALID_EDIT` at `vendor/dsh-harness/packages/goal/goal/src/index.ts:335` |
| `B10` | `pause` / `resume` arm | `pause` → phase `paused`; `resume` re-arms a disarmed or blocked goal; returns goal JSON | `args.action === 'pause' \|\| args.action === 'resume'` | `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:266` | human turn: `update_goal { action: 'pause' }` then `resume` | requires direct human authority (`vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:267`); resume of an already-armed active goal is rejected by the goal service as `GOAL_INVALID_TRANSITION` (`vendor/dsh-harness/packages/goal/goal/src/index.ts:374-375`) |
| `B11` | resume a durable paused goal | `GOAL_TOOL_RESUME_PAUSED` before the goal service runs; nothing changes | `args.action === 'resume' && current?.id === ref.id && current.revision === ref.revision` and `current.phase === 'paused'` (`vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:270`) | `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:269` | restored paused goal, human asks `update_goal { action: 'resume' }` | that transition belongs to Web or `/goal resume`; resume of active-but-disarmed or blocked goals is allowed |
| `B12` | `blocked_reason` required | `GOAL_TOOL_INVALID_UPDATE` for `action: 'blocked'` without a non-empty reason | `args.blocked_reason === undefined \|\| args.blocked_reason.trim().length === 0` | `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:283` | `update_goal { action: 'blocked' }` | whitespace-only reason also fails; the reason is persisted with code `model-reported` (`vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:298`) |
| `B13` | block threshold | `GOAL_TOOL_BLOCK_THRESHOLD` naming the current round; goal stays active | `args.action === 'blocked' && authority.kind === 'goal-round'` and `authority.goal.roundsStarted < resolved.blockedAfterConsecutiveRounds` | `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:286` | round 2 of a 3-round threshold: `action: 'blocked'` with a reason | only under goal-round authority; direct human input returns `{ kind: 'direct-human' }` first (`vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:111`) and may block at round 0; threshold is config `blockedAfterConsecutiveRounds=3` (`vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:39`) and is also interpolated into the prompt (`vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:120`) |
| `B14` | terminal fallthrough (`complete` / `blocked`) | phase becomes `complete` or `blocked` and the goal JSON returns; with human authority no closing instruction is deferred | `args.action === 'complete'` (else arm: `ctx.goals.block`, `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:296`) | `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:294` | human turn: `update_goal { action: 'complete' }` → `phase: 'complete'`, no `additionalContexts` | default `update_goal` arm: reached when neither `args.action === 'edit'` nor `args.action === 'pause' \|\| args.action === 'resume'` matched (closed enum, `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:47-49`); persistence delegates to `ctx.goals.complete` / `ctx.goals.block` |
| `B15` | wrap-up context | one extra user-message context block (`<goal_complete>` or `<goal_blocked>`) is deferred to the model after an autonomous terminal update | `authority.kind === 'goal-round'` | `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:300` | round 3 blocked with a reason → exactly one `additionalContexts` entry containing `<goal_blocked>` | text selected by `blockedReason === undefined` (`vendor/dsh-harness/packages/goal/tool-goal/src/wrapup.ts:19`); direct-human terminal updates never defer this context |

Excluded, because the caller cannot tell them apart or the predicate only prepares a value: `goalRef`'s malformed-id/revision check (folds into the `GOAL_TOOL_INVALID_UPDATE` failure of every update, `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:146-152`); the goal service's stale-revision check (`GOAL_STALE_REVISION`, `vendor/dsh-harness/packages/goal/goal/src/index.ts:461`) and its `assertLive` guard (`vendor/dsh-harness/packages/goal/goal/src/index.ts:472`); `someOpenTurnEvent`'s loop bound (`vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:67`); `hasText`/`hasRoundCap` are recorded in `B09`; `presentCall` title/rawInput selection (`vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:314-322`) is UI-only card text with no state effect; `guidance()`'s string interpolation is the `tool:goal` prompt text with no branch.

## Selection paths

```mermaid
flowchart TD
  E0(["plugin mount: apply(ctx, config)"])
  P8{"!Number.isSafeInteger(blockedAfter) || blockedAfter < 1<br/>vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:128"}
  T8["B08 config rejected: TypeError, nothing registered"]
  E1(["tool call: get_goal / create_goal / update_goal"])
  P3{"agent === undefined<br/>vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:49"}
  T3["B03 GOAL_TOOL_AGENT_REQUIRED"]
  P4{"ctx.agents.get(agent.id) !== agent || agent.status !== 'running'<br/>vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:52"}
  T4["B04 GOAL_TOOL_DRIVER_REQUIRED"]
  P6{"execution.agent.session.header.origin === 'subagent'<br/>vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:80"}
  T6["B06 human authority denied: GOAL_TOOL_AUTHORITY_REQUIRED"]
  P5{"hasDirectHumanInput(ctx, execution)<br/>vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:100"}
  T5["B05 create / edit / pause / resume proceed"]
  P7{"goal !== undefined && isMatchingGoalRound(execution, goal)<br/>vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:113"}
  T7["B07 goal-round authority granted"]
  T5b["create / edit / pause / resume reject GOAL_TOOL_AUTHORITY_REQUIRED<br/>vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:101"]
  T5c["complete / blocked reject GOAL_TOOL_AUTHORITY_REQUIRED<br/>vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:116"]
  E0 --> P8
  P8 -- yes --> T8
  P8 -- no --> E1
  E1 --> P3
  P3 -- yes --> T3
  P3 -- no --> P4
  P4 -- yes --> T4
  P4 -- no --> P6
  P6 -- yes --> T6
  P6 -- no --> P5
  P5 -- "yes: create / edit / pause / resume" --> T5
  P5 -- "no: create / edit / pause / resume" --> T5b
  P5 -- "no: complete / blocked" --> P7
  P7 -- yes --> T7
  P7 -- no --> T5c
```

```mermaid
flowchart TD
  E2(["get_goal"])
  P1{"goal === undefined<br/>vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:158"}
  T1["B01 { goal: null }"]
  T1b["compact goal JSON with activation<br/>vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:160"]
  E3(["create_goal"])
  P2{"current !== undefined && current.phase !== 'complete'<br/>vendor/dsh-harness/packages/goal/goal/src/index.ts:309"}
  T2["B02 GOAL_ALREADY_EXISTS"]
  T2b["goal created: phase active, revision 1"]
  E4(["update_goal"])
  P9{"args.action === 'edit'<br/>vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:258"}
  T9["B09 edit through goals.edit"]
  P10{"args.action === 'pause' || args.action === 'resume'<br/>vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:266"}
  P11{"args.action === 'resume' && current?.id === ref.id && current.revision === ref.revision<br/>vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:269"}
  T11["B11 GOAL_TOOL_RESUME_PAUSED"]
  T10["B10 pause / resume applied"]
  P12{"args.action === 'blocked'<br/>vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:282"}
  P12b{"args.blocked_reason === undefined || args.blocked_reason.trim().length === 0<br/>vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:283"}
  T12["B12 GOAL_TOOL_INVALID_UPDATE"]
  P13{"authority.goal.roundsStarted < resolved.blockedAfterConsecutiveRounds<br/>vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:287"}
  T13["B13 GOAL_TOOL_BLOCK_THRESHOLD"]
  P14{"authority.kind === 'goal-round'<br/>vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:300"}
  T14["B14 goal JSON with phase complete / blocked"]
  T15["B15 wrap-up context deferred"]
  E2 --> P1
  P1 -- yes --> T1
  P1 -- no --> T1b
  E3 --> P2
  P2 -- yes --> T2
  P2 -- no --> T2b
  E4 --> P9
  P9 -- yes --> T9
  P9 -- no --> P10
  P10 -- yes --> P11
  P11 -- yes --> T11
  P11 -- no --> T10
  P10 -- no --> P12
  P12 -- yes --> P12b
  P12b -- yes --> T12
  P12b -- no --> P13
  P12 -- "no: complete" --> P14
  P13 -- yes --> T13
  P13 -- no --> P14
  P14 -- yes --> T15
  P14 -- no --> T14
```

## Invariants and traps

- Authority is resolved at execution, not at registration: the exact `exec.agent` object identity, `agent.status === 'running'`, and `ctx.agents.currentInitiator() === agent` are all required, so a stale agent object fails even when the ids match — enforced at `vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:52`.
- `{ kind: 'user' }` is host-attested: `Agent.followup()`/`steer()` assign it when their caller omits a source, so a plugin, scheduler, or driver that forgets to pass its own source inherits human authority — the only local guard is the accepted-event scan at `vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:81-83`; the attribution itself is not enforced here.
- The open-turn cut is frozen at call time (`agent.session.snapshotEvents()` and `turnBoundaryOf`), and matching only scans events after `openTurnStartSeq`, so human input from an earlier turn cannot authorize a later one — `vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:33-38`, `vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:67`.
- Human authority outranks goal-round authority: `completionAuthority` returns `{ kind: 'direct-human' }` before it looks for a matching round, which is why a human block skips the round threshold and the wrap-up context — `vendor/dsh-harness/packages/goal/tool-goal/src/authority.ts:111`.
- Only the fields selected by `action` reach the goal service: `objective`/`max_goal_rounds` are passed only on `edit`, `blocked_reason` only on `blocked`, so ignored fields cannot change state — `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:261-262`, `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:296-299`.
- Empty objective (`''`) and zero round cap are treated as omitted, not as values; an edit carrying only fillers reaches the goal service with no field and fails `GOAL_INVALID_EDIT` — `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:135-142`, `vendor/dsh-harness/packages/goal/goal/src/index.ts:335`.
- The returned `activation` is an observation of live state and never replay or continuation authority — `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:156`, `vendor/dsh-harness/packages/goal/tool-goal/README.md:86`.
- The `tool:goal` prompt section registers independently of tool scoping: a deployment can hide the tools while keeping the guidance — `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:189-193`; not enforced (`vendor/dsh-harness/packages/goal/tool-goal/README.md:152`).
- Wrap-up context is deferred only after the mutation succeeds and only for goal-round authority; a throwing service call leaves no context behind — `vendor/dsh-harness/packages/goal/tool-goal/src/index.ts:294-311`.

## Verify

```
pnpm vitest run packages/goal/tool-goal/tests/tool-goal.spec.ts
pnpm run typecheck
pnpm run build:check   # after the latest build:artifacts
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` is three flat modules (`index.ts`, `authority.ts`, `wrapup.ts`) and `locale/` only carries tool display strings. The state machine this package delegates to lives in the sibling package `vendor/dsh-harness/packages/goal/goal/`, not below this directory.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/goal/tool-goal`
<!-- study:end -->
