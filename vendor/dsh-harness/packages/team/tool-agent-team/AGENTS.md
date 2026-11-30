# @deepseek-ai/dsh-tool-agent-team

<!-- study:begin -->
## Scope

This package is the model-facing surface of Agent Teams: it turns `ctx.agentTeams` (owned by the sibling package `vendor/dsh-harness/packages/team/agent-team/`) into four scoped tools and one system-prompt section, and it decides — per model step — whether the caller's subagent tree gets them at all. Callers get either "no Team surface" (tools absent from the request, guidance section dropped) or the four task-board tools whose results are `TeamTaskView` records with the owner Session id replaced by an agent name; the board's rules (revisions, readiness, transitions) belong to `agent-team`, not here. The plugin takes no configuration.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply` | mount `@deepseek-ai/dsh-tool-agent-team` (no config) in `cordis.yml` | `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:94` |
| tool `team_task_create` | model tool call `team_task_create {subject, description, blocked_by?, write_scopes?}` | `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:117` |
| tool `team_task_list` | model tool call `team_task_list {status?, owner?, unowned?, ready?, cursor?, limit?}` | `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:143` |
| tool `team_task_get` | model tool call `team_task_get {task_id}` | `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:184` |
| tool `team_task_update` | model tool call `team_task_update {task_id, expected_revision, action, ...}` | `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:200` |
| prompt section `team:policy` | `ctx.systemPrompt.assemble({ agent })` | `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:112` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | removed config key | plugin load throws `tool-agent-team: {key} is no longer supported; create teammates with a subagent tool`; no tools registered | `Object.hasOwn(config, key)` | `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:96` | entry `config: {interrupt: true}` | keys are `REMOVED_CONFIG_KEYS = ['interrupt', 'freshProvider', 'forkProvider']` (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:24`); any other key loads unchanged |
| `B02` | Team mode off (**default**) | all four tools are absent, so a call returns `unknown tool "team_task_list"`; `team:policy` renders `''` and the assembler drops the section | `return this.projection.stateOf(root.session).enabled === true` | `vendor/dsh-harness/packages/team/agent-team/src/index.ts:96` | fresh Session, `defaultEnabled` unset (`false`) | delegates: local call site `return ctx.agentTeams.isEnabled(agent)` (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:105`) feeding every `when: ({ agent }) => enabled(agent)` (`:141`, `:182`, `:198`, `:234`); `defaultEnabled` default at `vendor/dsh-harness/packages/team/agent-team/src/index.ts:51`; section dropped by `filter(section => section.text.length > 0)` (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:343`) |
| `B03` | orphaned resume | `enabled()` returns `false`: tools stay hidden and the guidance section is omitted, with no error and no startup warning | `if (!(error instanceof SubagentError) \|\| error.code !== 'UNAUTHORIZED') throw error` | `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:107` | resume a child whose root Session is gone (`vendor/dsh-harness/packages/team/tool-agent-team/tests/tool-team.spec.ts:1010`) | the guard's other arm is `B04`; the comment naming the case is `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:108` |
| `B04` | unexpected lookup failure | the tool assembly rejects with `TOOL_ACTIVATION_FAILED` and prompt assembly rejects with the original error — the whole Team surface fails, it is not hidden | `if (!(error instanceof SubagentError) \|\| error.code !== 'UNAUTHORIZED') throw error` | `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:107` | `rootOf` throwing a plain `Error` (`vendor/dsh-harness/packages/team/tool-agent-team/tests/tool-team.spec.ts:1035`) | same guard as `B03`, throw arm; covers non-`SubagentError` and any other `SubagentError` code |
| `B05` | create a task (**default**) | one view: `revision: 1`, `status: "pending"`, `blockedBy: []`, `writeScopes: []`, `ready: true`, and no `owner` field | `...args.blocked_by === undefined ? {} : { blockedBy: args.blocked_by.map(TeamTaskId) },` | `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:136` | `{"subject":"Wire parser","description":"..."}` | `write_scopes` is handled the same way one line below (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:137`); `owner` appears only once a name is known (`withOwnerName`, `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:100`) |
| `B06` | task-limit boundary | error `Team task limit {maxTasks} reached` (`TEAM_TASK_LIMIT`), no task created | `if (active >= this.maxTasks) {` | `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:60` | 256 active tasks with the default `maxTasks` | config `maxTasks: z.number().step(1).min(1).default(DEFAULT_MAX_TASKS)` = `256` (`vendor/dsh-harness/packages/team/agent-team/src/index.ts:32`, `:50`); deleted tasks do not count (`vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:59`); id exhaustion raises the same code (`:65`) |
| `B07` | list default page (**default**) | `tasks` holds the first 50 non-deleted tasks in creation order and no `nextCursor`; readiness and warnings are already derived | `const limit = args.limit ?? 50` | `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:163` | `{}` on a board with 3 tasks | deleted tombstones are filtered out upstream by `filter(task => task.status !== 'deleted')` (`vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:105`); `ready`/`writeScopeWarnings` come from `projectTaskView` (`vendor/dsh-harness/packages/team/agent-team/src/task-view.ts:53`) |
| `B08` | truncated page | `nextCursor: cursor + limit` is present when more rows remain, absent otherwise; the caller re-reads from that offset | `(cursor + limit < filtered.length ? { nextCursor: cursor + limit } : {})` | `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:179` | `{"limit":50}` with 60 tasks → `nextCursor: 50` | the page itself is `filtered.slice(cursor, cursor + limit)` (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:176`) |
| `B09` | status/readiness filter | `tasks` contains only rows matching the exact status and the derived `ready` flag | `(args.status === undefined \|\| task.status === args.status)` | `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:172` | `{"status":"pending","ready":true}` | `ready` is AND-ed on the next clause (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:175`); `status` cannot be `deleted` — the enum stops at `completed` (`:149`) |
| `B10` | owner/unowned filter | `tasks` contains only rows owned (or not owned) by the resolved member; an unknown agent produces an empty page | `(args.unowned === undefined \|\| (task.ownerId === undefined) === args.unowned)` | `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:174` | `{"owner":"agent-1"}` | the name is resolved by `await ctx.subagents.resolveName(caller, args.owner, exec.signal)` (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:170`); a path-like unknown name throws `AGENT_NAME_NOT_FOUND` (`vendor/dsh-harness/packages/subagent/subagent/src/index.ts:339`) while a bare unknown name is branded as a raw Session id and matches nothing (`:342`) |
| `B11` | rejected arguments | `isError` with `cursor must be a non-negative safe integer`, `limit must be an integer from 1 through 100`, or `owner and unowned filters cannot be combined`; nothing is read from the board | `if (!Number.isSafeInteger(limit) \|\| limit < 1 \|\| limit > 100) throw new Error('limit must be an integer from 1 through 100')` | `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:165` | `{"limit":101}` | the sibling guards are `!Number.isSafeInteger(cursor) \|\| cursor < 0` (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:164`) and `args.owner !== undefined && args.unowned !== undefined` (`:167`) |
| `B12` | get (**default**) | the full latest view of the task, including a `status: "deleted"` tombstone; no id → `TEAM_TASK_NOT_FOUND` | `const task = state.tasks.find(candidate => candidate.id === id)` | `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:92` | `{"task_id":"task-1"}` after that task was deleted | the not-found arm is `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:93`; this is the only tool that surfaces deleted tasks — `team_task_list` never does (`:105`); ids are branded but not validated (`TeamTaskId(args.task_id)`, `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:195`) |
| `B13` | action dispatch | the returned view differs per action: `claim`/`reassign` set `owner` + `status: "in_progress"`, `release`/`reopen` clear the owner, `complete`/`delete` set the terminal status, `edit`/`set_dependencies` replace text/blocks; every transition bumps `revision` | `switch (request.action) {` | `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:141` | `{"task_id":"task-1","expected_revision":1,"action":"claim"}` | delegates: local call site `await ctx.agentTeams.updateTask(caller, { taskId, expectedRevision: args.expected_revision, action: args.action, ... })` (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:222`); the eight actions are enumerated at `vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:209`; per-action failures `TEAM_TASK_ALREADY_CLAIMED`/`TEAM_TASK_BLOCKED`/`TEAM_TASK_INVALID_TRANSITION`/`TEAM_INVALID_ARGUMENT`/`TEAM_TASK_HAS_DEPENDENTS` are raised inside the switch at `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:141`–`:216`; the `default` arm is `unreachable` (closed union, `:214`) |
| `B14` | stale revision | error `stale team task "{id}" revision {n}; current revision is {m}` (`TEAM_TASK_STALE_REVISION`), no mutation | `if (current.revision !== request.expectedRevision) {` | `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:128` | a second `claim` sent with `expected_revision: 1` | `expected_revision` is required in the schema (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:205`); revision increments on every committed action, including `delete` (`vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:220`) |
| `B15` | reassign by non-lead | error `only the Team Lead can reassign tasks` (`TEAM_LEAD_REQUIRED`); a target that is not root or a continuable descendant gives `TEAM_MEMBER_NOT_FOUND` | `if (!lead) throw new TeamError('only the Team Lead can reassign tasks', 'TEAM_LEAD_REQUIRED')` | `vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:189` | a teammate sends `{"action":"reassign","owner":"agent-2",...}` | `lead` is `caller === root` (`vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:135`); omitting `owner` unassigns and returns the task to `pending` (`:196`); the target check requires `entry.kind !== 'diagnostic' && entry.mode === 'continuable' && entry.id === target` (`:235`) |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(@deepseek-ai/dsh-tool-agent-team)"])
  P1{"Object.hasOwn(config, key)<br/>vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:96"}
  P2{"return ctx.agentTeams.isEnabled(agent)<br/>vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:105"}
  P3{"return this.projection.stateOf(root.session).enabled === true<br/>vendor/dsh-harness/packages/team/agent-team/src/index.ts:96"}
  P4{"if (!(error instanceof SubagentError) || error.code !== 'UNAUTHORIZED') throw error<br/>vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:107"}
  E2(["four Team tools registered and team:policy emitted"])
  B01["B01 removed config key -> load error"]
  B02["B02 Team mode off -> tools unknown, guidance omitted"]
  B03["B03 orphaned resume -> hidden, no warning"]
  B04["B04 other lookup error -> tool activation fails"]
  E1 --> P1
  P1 -- "true" --> B01
  P1 -- "false" --> P2
  P2 --> P3
  P3 -- "false" --> B02
  P3 -- "true" --> E2
  P3 -. "throws" .-> P4
  P4 -- "SubagentError UNAUTHORIZED" --> B03
  P4 -- "any other error" --> B04
```

```mermaid
flowchart TD
  E2(["Team tools available on this step"])
  T1["team_task_create"]
  T2["team_task_list"]
  T3["team_task_get"]
  T4["team_task_update"]
  P5{"if (active >= this.maxTasks)<br/>vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:60"}
  P6{"if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)<br/>vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:165"}
  P9{"(args.status === undefined || task.status === args.status)<br/>vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:172"}
  P7{"(args.unowned === undefined || (task.ownerId === undefined) === args.unowned)<br/>vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:174"}
  F["filtered.slice(cursor, cursor + limit)<br/>vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:176"]
  P8{"cursor + limit < filtered.length<br/>vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:179"}
  P13{"state.tasks.find(candidate => candidate.id === id)<br/>vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:92"}
  P10{"if (current.revision !== request.expectedRevision)<br/>vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:128"}
  P11{"switch (request.action)<br/>vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:141"}
  P12{"if (!lead)<br/>vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:189"}
  B05["B05 create -> revision-1 unowned pending view"]
  B06["B06 Team task limit -> TEAM_TASK_LIMIT"]
  B07["B07 default page: first 50 non-deleted"]
  B08["B08 page carries nextCursor"]
  B09["B09 status/ready filter"]
  B10["B10 owner/unowned filter"]
  B11["B11 invalid arguments -> error"]
  B12["B12 get -> latest view, deleted tombstone included"]
  B13["B13 action applied -> next revision view"]
  B14["B14 stale expected_revision -> TEAM_TASK_STALE_REVISION"]
  B15["B15 reassign by non-lead -> TEAM_LEAD_REQUIRED"]
  E2 --> T1
  E2 --> T2
  E2 --> T3
  E2 --> T4
  T1 --> P5
  P5 -- "true" --> B06
  P5 -- "false" --> B05
  T2 --> P6
  P6 -- "true" --> B11
  P6 -- "false" --> P9
  P9 -- "matches" --> B09
  P9 -- "undefined" --> P7
  P7 -- "matches" --> B10
  P7 -- "undefined" --> F
  F --> P8
  P8 -- "true" --> B08
  P8 -- "false" --> B07
  T3 --> P13
  P13 -- "match" --> B12
  P13 -- "none" --> NF["not found -> TEAM_TASK_NOT_FOUND (vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:93)"]
  T4 --> P10
  P10 -- "true" --> B14
  P10 -- "false" --> P11
  P11 -- "claim/release/edit/set_dependencies/complete/reopen/delete" --> B13
  P11 -- "reassign" --> P12
  P12 -- "true" --> B15
  P12 -- "false" --> B13
```

## Invariants and traps

- **Availability is per model step, not per Session.** Every tool carries `when: ({ agent }) => enabled(agent)` (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:141`, repeated at `:182`, `:198`, `:234`) and the prompt section's `text` is a function evaluated at assembly (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:115`). Toggling `setEnabled` changes the surface from the next step; it does not retract a tool call already in flight.
- **A listed tool can still hit `TEAM_DISABLED`.** Task mutations check the mode when the queued operation starts (`vendor/dsh-harness/packages/team/agent-team/src/task-board.ts:43`), so a call admitted while enabled but executed after the mode is cleared fails with `TeamError('enable Agent Teams for this Session before using the task board', 'TEAM_DISABLED')`. Admitted operations finish — do not assume a queued create is aborted.
- **The owner field is a name, never an id.** `withOwnerName` strips `ownerId`/`ownerName` and emits `owner: ownerName ?? ownerId` only when `ownerId` is defined (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:100`); the declared schema keeps `owner` optional (`:45`). Consumers that need the Session id must resolve the name again.
- **Write scopes are advisory.** Overlap only adds `writeScopeWarnings` entries (`vendor/dsh-harness/packages/team/agent-team/src/task-view.ts:39`); nothing rejects a claim on overlap, and `TEAM_POLICY` says so to the model (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:29`) — not enforced as a lock.
- **Ordering is filter-then-page-then-cursor.** Filtering happens over the full board before `slice` (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:171`–`:176`), so `nextCursor` is stable only while the board does not change between pages; a task created between two pages shifts every later row.
- **`callingAgent` is unreachable on the public surface.** A missing `exec.agent` throws `${toolName} requires a calling Agent` (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:85`), but the `when` predicate rejects an undefined agent first (`:103`) — the call resolves to `unknown tool` (`vendor/dsh-harness/packages/team/tool-agent-team/tests/tool-team.spec.ts:1056`). Keep the guard; do not treat it as a reachable branch.
- **Id-only owners round-trip.** A task owned by an id with no surviving name returns the raw id as `owner` (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:101`); assertions on human names can fail after a resume.
- **Reads claim concurrency safety, writes do not.** `isConcurrencySafe: () => true` is set only on `team_task_list` (`vendor/dsh-harness/packages/team/tool-agent-team/src/index.ts:160`) and `team_task_get` (`:192`); adding it to `team_task_update` would let CAS preconditions race.

## Verify

```
pnpm vitest run packages/team/tool-agent-team/tests/tool-team.spec.ts
pnpm run typecheck
pnpm run test:coverage -- packages/team/tool-agent-team   # CI gate: per-file 100% on packages/*/*/src
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The task-board rules it calls live in the sibling unit `vendor/dsh-harness/packages/team/agent-team/`, which owns its own rows.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/team/tool-agent-team`
<!-- study:end -->
