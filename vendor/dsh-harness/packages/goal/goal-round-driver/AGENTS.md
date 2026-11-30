# goal-round-driver

<!-- study:begin -->
## Scope

A zero-configuration Cordis function plugin that turns an active, armed goal into automatic same-session rounds. At whole-agent idle it reserves round `roundsStarted + 1`, queues a `<goal_round>` user message, and admits it only through the `agent/pre-step` waterfall; on failure legs it writes a durable stop (`goal.phase` → `paused`/`blocked`) or removes process-local continuation authority (`activation` → `disarmed`) with the stable blocker codes `round-limit`, `queue-failed`, and `prompt-rejected`. Callers observe automatic model turns, added user-role goal messages, goal phase/activation transitions, inbox removals, and turn cancellations; the package owns scheduling and race fences, while the goal service owns goal state and `dsh-tool-goal` owns model-facing authority.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin load (`apply`) | mount `@deepseek-ai/dsh-goal-round-driver`; exports `name` / `inject = ['agents', 'goals', 'sessions']`, no `Config` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:77` |
| `agent/pre-step` waterfall listener | every proposed agent step; registered inside the composite effect | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:387` |
| `agent/status` listener (`'idle'`) | agent lifecycle transition to `idle` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:274` |
| `goal/changed` listener | any goal mutation appended by the goal service | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:302` |
| `session/event` listener (`turn/end`) | completion of an agent turn | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:338` |
| exported `renderGoalRoundPrompt(goal, round)` | importer call; internal call for each reservation at `index.ts:191` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/prompt.ts:12` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | pass-through step | downstream step proposal is returned via `next()` unchanged; the driver makes no goal decision and opens no request series | `if (submitted === undefined) return next()` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:390` | step whose messages carry only human or tool sources | default; fires whenever no message source has `kind === 'goal'` with round > 0 (`isGoalRoundSource`, `index.ts:51`) |
| `B02` | admitted round | step enters with `startsRequestSeries: true`, so the goal message opens its own request series and is logged as an admitted round | `attempt.phase === 'claimed'` and `source.round === goal.roundsStarted + 1` (`index.ts:380`, `index.ts:384`) | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:380` | idle armed goal with no competing prompt; next step carries the reserved `<goal_round>` message | full fail-closed conjunction is `index.ts:379`–`384` and is re-evaluated after `next()` (`index.ts:439`) before the `startsRequestSeries` return at `index.ts:451` |
| `B03` | stale reservation rejected | the round never enters history: the hook returns `{ kind: 'reject' }`, drops the reservation, re-prepends other claimed messages, and requests another drive pass | `if (!valid) {` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:400` | goal edited to a new revision while the queued round waited for its step | matching attempt marked `stale` and cleared at `index.ts:402`–`405`; `restoreOtherClaimed` at `index.ts:406`; same reject is reachable from the post-`next()` recheck at `index.ts:445` |
| `B04` | downstream reject blocks goal | round is not entered and the exact current goal is blocked with `code: 'prompt-rejected'` | `if (decision.kind === 'reject') {` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:426` | another `agent/pre-step` listener rejects the proposed step | attempt cleared first (`index.ts:427`); block only when the same goal id/revision is still `active` + `armed` (`index.ts:429`–`430`), otherwise only the reject is returned |
| `B05` | abort during downstream hook | downstream decision is returned as-is; an `enter` is not upgraded to `startsRequestSeries`, and claimed non-goal messages are re-queued | `if (signal.aborted) {` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:422` | turn cancelled while a downstream pre-step listener awaits | restore only for `decision.kind === 'enter'` (`index.ts:423`); the reservation is settled later by the idle or abort path |
| `B06` | no round (default) | nothing is queued and no goal state is mutated; the driver returns | `if (!readyToDrive(state)) return` and `if (!drivable(goal)) return` (`index.ts:148`, `index.ts:173`) | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:173` | idle agent whose goal is `paused`, `blocked`, `complete`, or `activation === 'disarmed'` | default; `drivable` requires `goal.phase === 'active' && goal.activation === 'armed'` (`index.ts:107`), and `readyToDrive` also requires plugin `ACTIVE`, live agent, `idle`, `!state.competingQueued` (`index.ts:111`–`117`) |
| `B07` | queue failure blocks goal | goal is blocked with `code: 'queue-failed'` and no round is reserved | `if (latest !== undefined && latest.id === goal.id && latest.revision === goal.revision` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:213` | `agent.followup()` throws while the same active armed revision is still current | arm also needs `latest.phase === 'active' && latest.activation === 'armed'` (`index.ts:214`); when the ref moved only a warning is logged, so the newer revision schedules its own round |
| `B08` | round limit blocks goal | goal blocked with `code: 'round-limit'`, message `Goal reached its configured limit of N rounds.`; no further round is reserved | `if (goal.roundsStarted >= goal.maxGoalRounds) {` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:182` | goal with `maxGoalRounds: 3` and `roundsStarted: 3` reaching idle | boundary is `>=`, so cap 3 runs at most 3 admitted rounds; the cap comes from the goal snapshot, the driver has no config |
| `B09` | wait for descendants | round reservation is deferred until the agent's subagent tree reports no progressing work, then the ready/goal checks run again | `if (subagents !== undefined) {` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:178` | idle parent agent with a running child agent | optional peer `@deepseek-ai/dsh-subagent` read with `ctx.get('subagents')` (`index.ts:177`); unload releases the wait through `unloading.promise` (`index.ts:179`); recheck at `index.ts:180` |
| `B10` | idle settles dropped round | a reservation still `queued` at idle is removed from the inbox; when its ref is still active + armed the goal is paused | `if (pause \|\| attempt?.phase === 'queued') {` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:289` | round queued behind a prompt whose turn aborts before the step is claimed | inbox removal at `index.ts:292`, `ctx.goals.pause` at `index.ts:293`; `pause` conjuncts at `index.ts:283`–`286` (attempt ref must equal current goal id/revision) |
| `B11` | host pause cancels running turn | live turn is cancelled with cause `user` and `keepInbox: true`, so the model cannot keep acting or resume in the same turn | `if (change.operation === 'pause' && agent.status === 'running'` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:308` | human presses pause while a goal round is executing | second conjunct `&& ctx.agents.currentInitiator() !== agent)` (`index.ts:309`) keeps a model-initiated `update_goal` pause inside its own turn from cancelling that turn; default `goal/changed`: any other operation only sets the checkpoint and requests a drive (`index.ts:304`, `index.ts:312`) |
| `B12` | max-tokens disarms | goal keeps its durable phase; continuation is disarmed and no further round is scheduled | `if (event.data.reason.kind === 'max-tokens') {` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:349` | turn ends with `{ kind: 'max-tokens' }` | `disarm` at `index.ts:350` calls `ctx.goals.disarm`, which only changes `activation` (goal service, `vendor/dsh-harness/packages/goal/goal/src/index.ts:291`) |
| `B13` | disposed abort only disarms | goal stays `active`; continuation is disarmed and the round attempt awaits idle settlement | `if (abortReason.kind === 'disposed') {` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:357` | agent disposal or owning-plugin unload aborts a running round | reached only after `if (event.data.reason.kind !== 'aborted') return` (`index.ts:353`); contrasted with user/parent/hook cancellations, which pause via `B14` |
| `B14` | aborted round attempt | a claimed/admitted attempt is marked `cancelled` and the next idle pauses its still-current goal; any other aborted turn only disarms | `if (state.attempt?.phase === 'claimed' \|\| state.attempt?.phase === 'admitted') {` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:361` | user cancels the turn while the goal round's step is running | else arm is `else disarm(state)` (`index.ts:364`); the `cancelled` flag feeds the `pause` predicate in `B10` (`index.ts:284`) |
| `B15` | mount disarms inherited goals | every live goal already `armed` becomes `disarmed`; durable phase and revision are unchanged | `if (goal?.activation === 'armed') ctx.goals.disarm(state.agent)` | `vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:128` | driver plugin (re)mounted over an agent whose active goal was armed by a previous driver instance | load loop over `ctx.agents.list()` at `index.ts:456`–`459`; `disarm` tolerates a missing goal (`index.ts:127`) |

Excluded, because there is no caller-observable decision: `renderGoalRoundPrompt` has one unconditional text block (`vendor/dsh-harness/packages/goal/goal-round-driver/src/prompt.ts:12`–`26`); the `ctx.logger.warn` legs (`index.ts:130`, `155`, `211`, `237`, `243`, `253`, `295`, `397`, `441`) only log; the state resets on `agent/created` / `agent/disposed` (`index.ts:267`–`273`) are process-local bookkeeping.

## Selection paths

```mermaid
flowchart TD
  E1(["agent/pre-step: one proposed step"])
  P1{"if (submitted === undefined) return next()<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:390"}
  B01["B01 pass-through step"]
  P2{"attempt.phase === 'claimed'<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:380"}
  B03["B03 stale reservation rejected"]
  D1(["await next()"])
  P3{"if (signal.aborted) {<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:422"}
  B05["B05 abort passthrough"]
  P4{"if (decision.kind === 'reject') {<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:426"}
  B04["B04 downstream reject blocks goal"]
  P5{"if (!valid) {<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:445"}
  B02["B02 admitted round"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "no" --> B03
  P2 -- "yes" --> D1
  D1 --> P3
  P3 -- "yes" --> B05
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "yes" --> B03
  P5 -- "no" --> B02
```

```mermaid
flowchart TD
  E2(["agent/status = 'idle'"])
  E3(["goal/changed"])
  E4(["session/event turn/end"])
  E5(["plugin mount over live agents"])
  P10{"if (pause || attempt?.phase === 'queued') {<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:289"}
  B10["B10 idle settles dropped round"]
  P6{"if (!readyToDrive(state)) return<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:148"}
  B06["B06 no round (default)"]
  P7{"if (!drivable(goal)) return<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:173"}
  P8{"if (subagents !== undefined) {<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:178"}
  B09["B09 wait for descendants, then recheck"]
  P9{"if (goal.roundsStarted >= goal.maxGoalRounds) {<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:182"}
  B08["B08 round-limit block"]
  OK(["queue round N+1 via agent.followup"])
  P9B{"if (latest !== undefined && latest.id === goal.id && latest.revision === goal.revision<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:213"}
  B07["B07 queue-failed block"]
  P11{"if (change.operation === 'pause' && agent.status === 'running'<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:308"}
  B11["B11 host pause cancels turn"]
  P12{"if (event.data.reason.kind === 'max-tokens') {<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:349"}
  B12["B12 max-tokens disarms"]
  P13{"if (event.data.reason.kind !== 'aborted') return<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:353"}
  P14{"if (abortReason.kind === 'disposed') {<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:357"}
  B13["B13 disposed abort only disarms"]
  P15{"if (state.attempt?.phase === 'claimed' || state.attempt?.phase === 'admitted') {<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:361"}
  B14["B14 cancelled round attempt"]
  P16{"if (goal?.activation === 'armed') ctx.goals.disarm(state.agent)<br/>vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:128"}
  B15["B15 mount disarms inherited goals"]
  X1(["no goal change"])
  X2(["disarm only"])
  X3(["already disarmed"])

  E2 --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> P6
  P6 -- "not ready" --> B06
  P6 -- "ready" --> P7
  P7 -- "not drivable" --> B06
  P7 -- "drivable" --> P8
  P8 -- "yes" --> B09
  P8 -- "no" --> P9
  P9 -- "yes" --> B08
  P9 -- "no" --> OK
  OK -. "followup throws" .-> P9B
  P9B -- "yes" --> B07
  P9B -- "no" --> X1
  E3 --> P11
  P11 -- "yes" --> B11
  P11 -- "no" --> P6
  E4 --> P12
  P12 -- "yes" --> B12
  P12 -- "no" --> P13
  P13 -- "not aborted" --> X1
  P13 -- "aborted" --> P14
  P14 -- "yes" --> B13
  P14 -- "no" --> P15
  P15 -- "yes" --> B14
  P15 -- "no" --> X2
  E5 --> P16
  P16 -- "yes" --> B15
  P16 -- "no" --> X3
```

## Invariants and traps

- The reservation conjunction is checked before `next()` (`vendor/dsh-harness/packages/goal/goal-round-driver/src/index.ts:395`) and again after it (`index.ts:439`); every awaited listener can invalidate it, and the post-check is what stops a goal edit during a downstream hook from admitting a stale round.
- A round number is derived, never stored: `goal.roundsStarted + 1` (`index.ts:190`), so a rejected reservation does not consume it, and only an admitted goal message advances the cap: `user/message` with `event.data.id === state.attempt.messageId` sets `phase = 'admitted'` (`index.ts:344`–`346`). Rejection drops the reservation instead of retrying it in place.
- `disarm` preserves the durable phase: it only changes the process-local `activation` to `disarmed` (`vendor/dsh-harness/packages/goal/goal/src/index.ts:291`–`296`), which is why unload, disposal, and max-tokens leave an `active` goal that a later human-authorized `resume` can re-arm. Cross: `dsh-goal` owns this row.
- Durability precedes a round: every `goal/changed` sets `needsCheckpoint = true` (`index.ts:304`), `drive` awaits `ctx.sessions.flush` while the checkpoint flag is set (`index.ts:150`–`162`), and a flush rejection disarms before returning (`index.ts:155`–`156`); the `agent/error` listener also disarms (`index.ts:262`–`265`), so a failed checkpoint is never retried in the same generation.
- Competing input holds automatic work: any `agent/inbox/inserted` message in `nextTurn` other than the exact reserved record sets `competingQueued` (`index.ts:315`–`321`), and `readyToDrive` requires `!state.competingQueued` (`index.ts:116`); only the agent reaching `idle` clears it (`index.ts:277`).
- `restoreOtherClaimed` drops the driver's own message and every round-0 goal notice, then re-prepends the rest in reverse order so original ordering survives (`index.ts:135`–`142`); a round-0 goal notice is never restored.
- The driver runs inside `ctx.agents.withoutInitiator` (`index.ts:231`), so `ctx.agents.currentInitiator()` at `index.ts:309` distinguishes a host pause from a model-initiated pause in the same turn.
- Teardown keeps the listeners installed until scheduling settles: `stopping` is set on each state (`index.ts:467`), `requestDrive` becomes a no-op (`index.ts:226`), running agents with a pending attempt are cancelled with cause `parent` and awaited via `whenIdle` (`index.ts:473`–`476`), and the composite effect awaits all runs before disposing (`index.ts:480`–`482`).
- The package deliberately has no `Config`: the objective and `maxGoalRounds` come from the goal snapshot (`index.ts:185`, `index.ts:191`) — not enforced by this package, and the README says duplicating the cap here would diverge from `dsh-tool-goal`.

Traps:

- `attempt.stale` is a one-way latch set at `index.ts:319` and `index.ts:402`; once stale, the same prompt cannot become valid again, so a re-inserted identical message does not revive a reservation.
- The limit check is `>=` (`index.ts:182`) and runs before minting the next round, so a goal with `maxGoalRounds: N` blocks on the drive attempt after N admitted rounds, not on the Nth round itself.
- The `user/message` branch matches the driver's own `messageId` only (`index.ts:344`); a goal-sourced message that reaches history by another route does not mark this attempt admitted.
- `B10`'s pause arm is fenced to `attempt.goalId === goal.id && attempt.revision === goal.revision` (`index.ts:286`): a resume bumps the revision, so a host pause followed by an immediate resume before the abort converges to idle does not re-pause the resumed goal.

## Verify

```
pnpm vitest run vendor/dsh-harness/packages/goal/goal-round-driver
pnpm run typecheck
```

The spec file is `vendor/dsh-harness/packages/goal/goal-round-driver/tests/goal-round-driver.spec.ts`; named cases cover `round-limit`, `prompt-rejected`, `queue-failed`, agent disposal mid-round, and subagent deferral.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/index.ts` and `src/prompt.ts` are the only sources.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/goal/goal-round-driver`
<!-- study:end -->
