# `@deepseek-ai/dsh-schedule`

<!-- study:begin -->
## Scope

Host-wide durable reminders: one `schedule` domain of tasks that survive restarts, a shared management API used by both the browser Remote caller and the sibling Agent tool (`packages/schedule/tool-schedule`), and a timer that delivers due reminders into a target Session. Reading, arming and editing never activate a Session; delivery is the only operation that creates, resumes or messages one, and it never consumes the scheduled occurrence of a `run`. Tasks reach an existing Session, one reserved-and-reused Session, or a Session created per delivery. The package also owns the seven timing kinds and their recurrence resolution, the durable row format (version 2 reading version 1), and the model-visible reminder framing. Pure Cron/RRULE parsing and bounded occurrence arithmetic live in `dsh-util-time`; this unit maps their refusals to its own error codes (`vendor/dsh-harness/packages/schedule/schedule/src/domain.ts:1116`). Non-mutating reads with no decision beyond a miss: `view` (`src/index.ts:451`), `catalog` (`src/index.ts:441`), `history` (`src/index.ts:461`, whose cursor miss is `src/delivery-history.ts:54`) and `deliveryLimits` (`src/index.ts:352`) — they return the same entry or `schedule_not_found` and own no branch row.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin service (default export) | `ctx.plugin(ScheduleService)`; service name `schedule` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:223` |
| Remote/Agent create | `ctx.schedule.create(request, actorSessionId?, signal?)`, Remote `create` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:381` |
| Remote/Agent edit | `ctx.schedule.edit(request, actorSessionId?, signal?)`, Remote `edit` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:555` |
| Remote/Agent run-now | `ctx.schedule.run({id}, signal?)`, Remote `run` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:495` |
| Task list | `ctx.schedule.list(request)`, Remote `list` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:414` |
| Delete ended tasks | `ctx.schedule.deleteInactive()`, Remote `deleteInactive` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:520` |
| Timed dispatch | timer, startup `requestDrive()`, and every committed change drive `ScheduleRuntime#drive()` | `vendor/dsh-harness/packages/schedule/schedule/src/runtime.ts:196` |
| Events | emit `schedule/changed`; waterfall `schedule/resolve-agent` (declared `src/index.ts:71`); consumes `workspace/session-activity` and `workspace/session-stop` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:603` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | create with no target | task is stored with a reserved `new_once` target: `target.kind === 'new_once'` and a pre-generated `sessionId` are already in the returned entry, and the first delivery creates and reuses that one Session | `request.target ?? { kind: 'new_once' }` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:389` | `create({ title, prompt, timing: { kind: 'every', every_seconds: 3600 } })` | the default path of `create`; `resolveTarget` allocates `session-<uuid>` and checks the provider (`src/index.ts:635`) |
| `B02` | target Session archived at arming | `ScheduleInputError` code `invalid_rule`, message `target Session "…" is archived.`; nothing is stored | `this.ctx.get('workspaceRegistry')?.archivedSessionIds.includes(target.sessionId)` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:653` | `create({ …, target: { kind: 'session', sessionId } })` for an archived Session | cross: `dsh-workspace` owns `archivedSessionIds`; rechecked inside the FIFO on an edit that retargets or resumes (`src/index.ts:582`) |
| `B03` | target owned by a delegated child | `ScheduleInputError` code `subagent_session` with the fixed refusal text (`src/index.ts:114`); nothing is stored | `delegationDepthOf(agent) > 0` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:658` | target a Session of a subagent at delegation depth 1 | cross: `dsh-subagent` owns `delegationDepthOf`; a stored Session is refused through its header depth instead (`src/index.ts:670`) |
| `B04` | new-Session target on a Host without a creator | `ScheduleInputError` code `invalid_rule`, message `This Host cannot create Sessions; …` | `this.ctx.get('sessionController') === undefined` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:677` | `create({ …, target: { kind: 'new' } })` on a headless Host with no Session controller | checked in `resolveTarget` (`src/index.ts:634`) and again by `validateTarget` (`src/index.ts:650`) |
| `B05` | edit deletes the task | row removed from `list`/`catalog`, `{ id, deleted: true }` returned, `schedule/changed` emitted, timer recomputed, `deleted` notice queued to involved Sessions | `request.action === 'delete'` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:574` | `edit({ id, action: 'delete' })` | runs inside the FIFO after the not-found and conflict checks (`src/index.ts:570`) |
| `B06` | stale edit rejected | `{ id, code: 'schedule_conflict' }`, no write, no notice | `request.expectedUpdatedAt !== undefined && request.expectedUpdatedAt !== (current.updatedAt ?? null)` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:571` | edit with `expectedUpdatedAt` read from a list taken before another edit landed | `updatedAt` always moves strictly forward (`src/index.ts:192`), so a clock rollback cannot hide a change |
| `B07` | edit pauses | stored `status` becomes `paused`: still returned by `list`/`view`, no timer obligation, `deliveryFloorEndsAt` and `executionActive` stay absent | `patch.active === false` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:206` | `edit({ id, action: 'update', patch: { active: false } })` | pending delivery is dropped when the rule changed (`src/index.ts:212`) |
| `B08` | edit resumes or re-arms | stored `status` becomes `active` and `scheduledAt` is recomputed through the creation evaluator; a rule with no future occurrence throws `not_future` with `This task has no future occurrence…` | `patch.active === true \|\| changedRule && current.status === 'ended'` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:207` | `edit({ id, action: 'update', patch: { active: true } })` on a paused task | `changedRule` is computed at `src/index.ts:202`; the re-arm goes through `createScheduleRecord` (`src/update.ts:92`) and the `not_future` remap is `src/update.ts:95` |
| `B09` | run-now refused as pending | `{ id, code: 'schedule_execution_pending' }`; no message, occurrence untouched | `this.nextAdmissionAt(task) > Date.now()` | `vendor/dsh-harness/packages/schedule/schedule/src/runtime.ts:148` | two `run` calls in a row on one `session`-target task | the same `if` also fires on `this.executing.has(id)` (`src/runtime.ts:147`) and on a recovered outstanding delivery (`src/runtime.ts:149`); the result mapping is `src/index.ts:501` |
| `B10` | delivery floor interval | `deliveryFloorEndsAt` on the entry, and the earliest admission of the next delivery: a `new` target waits the configured `newSessionIntervalSeconds`, every other target waits the fixed 60 s | `task.target.kind === 'new' ? this.limits.newSessionIntervalMs : MIN_DELIVERY_INTERVAL_MS` | `vendor/dsh-harness/packages/schedule/schedule/src/runtime.ts:291` | `new`-target task delivered at T with `newSessionIntervalSeconds: 300` → next delivery not before T+300 s | mode/config: default 60 s (`src/index.ts:105`, `src/index.ts:266`); both defaults are 60 s (`src/runtime.ts:31`), so the split shows only when configured; the anchor rule is `src/runtime.ts:295` |
| `B11` | list activity filter | `items`/`total` cover all tasks, only `active`, or only `paused`+`ended`; default is all, active first and ordered by next occurrence | `request.active === undefined \|\| (entry.status === 'active') === request.active` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:417` | `list({ active: false })` returns paused and ended tasks only | ordering is `compareEntries` (`src/index.ts:120`); page default 100, max 500 (`src/index.ts:108`) |
| `B12` | delete ended tasks | `{ deleted: n }` with every `ended` row removed in one domain batch; active and paused rows stay armed; a nonempty batch emits `schedule/changed` without notices | `task.status === 'ended'` | `vendor/dsh-harness/packages/schedule/schedule/src/index.ts:524` | `deleteInactive()` after a daily task exhausted its rule | a rejected batch still emits `schedule/changed` (`src/index.ts:786`); `unknown-state` failures may have removed rows |
| `B13` | delivery to an archived Session | run or timed delivery rejects with Remote error `schedule/target-archived` carrying `sessionId`; the task stays stored and due | `reserved !== undefined && this.archived(reserved)` | `vendor/dsh-harness/packages/schedule/schedule/src/runtime.ts:429` | a task whose reserved `new_once` Session is archived between two deliveries | the reserved id includes `pendingDelivery.targetSessionId` (`src/runtime.ts:427`); `run` has no `catch`, so the RemoteError reaches the caller unchanged (`src/index.ts:499`) |
| `B14` | recurring session deliveries batch | one `[SCHEDULE REMINDER BATCH]` message with `reminders_json` for all due recurring tasks of that Session; after/at and every `new`-kind target use the one-shot framing | `target.kind === 'session' && isRecurringScheduleRecord(record)` | `vendor/dsh-harness/packages/schedule/schedule/src/runtime.ts:61` | two due `every` tasks both targeting Session A → one batch message | `isRecurringScheduleRecord` excludes `after`/`at` (`src/domain.ts:811`); framing text is `src/domain.ts:1176`, one-shot fallback `src/runtime.ts:262` |
| `B15` | recurring rule exhausted | entry moves to `status: 'ended'`, `scheduledAt` stays at the delivered occurrence, and the task no longer holds a timer | `occurrence.nextScheduledAt === undefined` | `vendor/dsh-harness/packages/schedule/schedule/src/runtime.ts:413` | a `daily` task whose next target would exceed the four-digit-year range | otherwise `scheduledAt` advances to `occurrence.nextScheduledAt` (`src/runtime.ts:409`); ended rows are the material `B12` removes |

## Selection paths

```mermaid
flowchart TD
  SVC["ScheduleService default export vendor/dsh-harness/packages/schedule/schedule/src/index.ts:223"]
  CREATE["create() vendor/dsh-harness/packages/schedule/schedule/src/index.ts:381"]
  EDIT["edit() vendor/dsh-harness/packages/schedule/schedule/src/index.ts:555"]
  RUN["run() vendor/dsh-harness/packages/schedule/schedule/src/index.ts:495"]
  LIST["list() vendor/dsh-harness/packages/schedule/schedule/src/index.ts:414"]
  DI["deleteInactive() vendor/dsh-harness/packages/schedule/schedule/src/index.ts:520"]
  DRIVE["drive() vendor/dsh-harness/packages/schedule/schedule/src/runtime.ts:196"]
  SVC --> CREATE
  SVC --> EDIT
  SVC --> RUN
  SVC --> LIST
  SVC --> DI
  SVC --> DRIVE
  CREATE --> C1["request.target ?? { kind: 'new_once' } — vendor/dsh-harness/packages/schedule/schedule/src/index.ts:389"]
  C1 -->|omitted| B01["B01 reserved new_once target"]
  C1 -->|present| C2["switch (request.kind) — vendor/dsh-harness/packages/schedule/schedule/src/index.ts:627"]
  C2 -->|"kind: 'session'"| C3["this.ctx.get('workspaceRegistry')?.archivedSessionIds.includes(target.sessionId) — vendor/dsh-harness/packages/schedule/schedule/src/index.ts:653"]
  C2 -->|"kind: 'new_once' or 'new'"| C5["this.ctx.get('sessionController') === undefined — vendor/dsh-harness/packages/schedule/schedule/src/index.ts:677"]
  C3 -->|true| B02["B02 invalid_rule archived target"]
  C3 -->|false| C4["delegationDepthOf(agent) > 0 — vendor/dsh-harness/packages/schedule/schedule/src/index.ts:658"]
  C4 -->|true| B03["B03 subagent_session refusal"]
  C4 -->|false| OK1["target accepted — vendor/dsh-harness/packages/schedule/schedule/src/index.ts:656"]
  C5 -->|true| B04["B04 invalid_rule no Session creator"]
  C5 -->|false| OK1
  EDIT --> E1["request.expectedUpdatedAt !== undefined && request.expectedUpdatedAt !== (current.updatedAt ?? null) — vendor/dsh-harness/packages/schedule/schedule/src/index.ts:571"]
  E1 -->|true| B06["B06 schedule_conflict"]
  E1 -->|false| E2["request.action === 'delete' — vendor/dsh-harness/packages/schedule/schedule/src/index.ts:574"]
  E2 -->|true| B05["B05 row deleted, notice queued"]
  E2 -->|false| E3["patch.active === false — vendor/dsh-harness/packages/schedule/schedule/src/index.ts:206"]
  E3 -->|true| B07["B07 status paused"]
  E3 -->|false| E4["patch.active === true || changedRule && current.status === 'ended' — vendor/dsh-harness/packages/schedule/schedule/src/index.ts:207"]
  E4 -->|true| B08["B08 status active, occurrence recomputed"]
  E4 -->|false| OK2["other fields written, status kept — vendor/dsh-harness/packages/schedule/schedule/src/index.ts:205"]
  RUN --> R1["this.nextAdmissionAt(task) > Date.now() — vendor/dsh-harness/packages/schedule/schedule/src/runtime.ts:148"]
  R1 -->|true| B09["B09 schedule_execution_pending"]
  R1 -->|false| OK3["delivery admitted — vendor/dsh-harness/packages/schedule/schedule/src/runtime.ts:155"]
  LIST --> L1["request.active === undefined || (entry.status === 'active') === request.active — vendor/dsh-harness/packages/schedule/schedule/src/index.ts:417"]
  L1 -->|matching| B11["B11 filtered page, active first"]
  DI --> D1["task.status === 'ended' — vendor/dsh-harness/packages/schedule/schedule/src/index.ts:524"]
  D1 -->|true| B12["B12 deleted count returned"]
  DRIVE --> T1["reserved !== undefined && this.archived(reserved) — vendor/dsh-harness/packages/schedule/schedule/src/runtime.ts:429"]
  T1 -->|true| B13["B13 schedule/target-archived"]
  T1 -->|false| T2["target.kind === 'session' && isRecurringScheduleRecord(record) — vendor/dsh-harness/packages/schedule/schedule/src/runtime.ts:61"]
  T2 -->|true| B14["B14 batch reminder message"]
  T2 -->|false| OK5["one-shot framing per task — vendor/dsh-harness/packages/schedule/schedule/src/runtime.ts:262"]
  DRIVE --> T3["task.target.kind === 'new' ? this.limits.newSessionIntervalMs : MIN_DELIVERY_INTERVAL_MS — vendor/dsh-harness/packages/schedule/schedule/src/runtime.ts:291"]
  T3 -->|either arm| B10["B10 delivery floor and deliveryFloorEndsAt"]
  DRIVE --> T4["occurrence.nextScheduledAt === undefined — vendor/dsh-harness/packages/schedule/schedule/src/runtime.ts:413"]
  T4 -->|true| B15["B15 status ended"]
  T4 -->|false| OK4["scheduledAt advanced, status active — vendor/dsh-harness/packages/schedule/schedule/src/runtime.ts:409"]
```

## Invariants and traps

- **`scheduledAt` is the earliest unaccepted occurrence, never a backlog.** Dispatch resolves only the latest due occurrence (`src/domain.ts:698`) and treats any candidate after the decision time as not due (`src/domain.ts:710`); a missed history is not replayed. Peak backlog cost is one message carrying the latest occurrence.
- **Decoding never recomputes a committed occurrence.** `decodeScheduleRecord` returns the stored `scheduledAt` verbatim (`src/domain.ts:602`); only creation and resume call the evaluators. An edit that rewrites a record for formatting also moves the task.
- **A read is not byte-identical to the stored v1 row.** Version 2 reads version 1 (`src/storage.ts:135`): `status: 'inactive'` decodes as `ended` (`src/storage.ts:116`), a missing target becomes a `session` target from the old binding or a stable `new_once` target whose id is a hash of the task id (`src/storage.ts:58`, `src/storage.ts:87`). Nothing is written back on read; the next edit or delivery writes the current shape.
- **`lastDelivery` must equal the newest history receipt.** The refine at `src/storage.ts:125` rejects a row where they disagree, so any code path that writes one must write the other in the same task value — `delivered()` and `appendDelivery()` do (`src/runtime.ts:403`).
- **`pendingDelivery` is committed before a `new` target Session is created**, so a failed delivery retries the same Session id instead of creating another (`src/runtime.ts:442`). A rule change or retarget drops it (`src/index.ts:212`).
- **Every management and delivery write shares one FIFO.** `serialize` rejects with `Schedule service is stopping` once teardown starts and keeps the chain moving after a failure (`src/index.ts:795`). Re-entering `edit()` from inside a queue slot deadlocks, which is why archive stop deletes rows directly (`src/index.ts:754`).
- **Enqueue and receipt commit are not atomic.** `send` awaits `ctx.sessions.flush` before the receipt is committed (`src/runtime.ts:360`), so a crash between them can duplicate a delivery. Receipt presence is not model completion.
- **A reused target holds its execution slot until whole-agent idle.** `send` adds held ids before the followup (`src/runtime.ts:354`) and `settle` releases uncommitted ids immediately but committed ones only at `whenIdle()` (`src/runtime.ts:372`). A `new`-kind target holds no slot (`src/runtime.ts:156`), so its deliveries run concurrently.
- **Change notices never wake a stored Session.** `notify` skips the acting Session, skips Sessions with no live Agent, injects as the next model step, and flushes only when the Agent was idle (`src/index.ts:716`); notices are chained behind `this.notifications` and drained after the write chain on teardown (`src/index.ts:290`).
- **`emitChanged` swallows synchronous listener throws** (`src/index.ts:601`) so a throwing observer cannot reject a committed write; a failed batch still announces the change because it cannot know which rows landed (`src/index.ts:786`).
- **`updatedAt` always moves strictly forward** (`src/index.ts:192`), and a retarget or rule change drops `pendingDelivery` — both are what make `expectedUpdatedAt` a usable concurrency token.
- **Title and prompt limits are enforced at creation and decode:** title non-empty and at most 120 characters (`src/domain.ts:45`, `src/domain.ts:139`), prompt non-empty after trimming (`src/domain.ts:848`), `every_seconds` at least 60 (`src/domain.ts:951`). A stored title violating them fails the whole task read with `corrupt_schedule_log` (`src/domain.ts:50`).
- **Delivery floors are computed, not stored.** `nextAdmissionAt` returns `-Infinity` without a receipt and otherwise anchors on the occurrence when the successor already keeps the interval, else on the delivery time (`src/runtime.ts:288`), so acknowledgment latency neither accumulates nor defers.

## Verify

The tree is a read-only vendored snapshot; none of these were run for this study.

- `pnpm run test -- packages/schedule/schedule/tests/targets.spec.ts` (target resolution and refusal codes)
- `pnpm run test -- packages/schedule/schedule/tests/execution.spec.ts` (admission, floors, pending results)
- `pnpm run test -- packages/schedule/schedule/tests/cron.spec.ts packages/schedule/schedule/tests/rrule.spec.ts` (recurrence kinds)
- `pnpm run typecheck`
- `pnpm run test:coverage` (per-file coverage gate over `src/`)

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The sibling `vendor/dsh-harness/packages/schedule/tool-schedule` is a separate member that consumes this service, not a child of this unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/schedule/schedule`
<!-- study:end -->
