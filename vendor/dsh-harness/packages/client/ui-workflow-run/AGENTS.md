# @deepseek-ai/dsh-client-ui-workflow-run

<!-- study:begin -->
## Scope

Turns the four durable `tool-workflow/*` Session events into one independent Chat node per top-level workflow
run, and renders that node as nested disclosures: run → phase → member. Callers get a keyed `conversation.chat.node`
renderer (`workflow-run`) plus a `workflowRun` locale namespace and one `ConversationNodeDefinition`; the node
carries identities and statuses only — scripts, outputs, errors and usage stay out. A member row can emit exactly
one outbound action, `openSession({ parentSessionId, childSessionId, mode })`, and only while the child Session is
locally known and running.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| host plugin `apply` | `apply()` from the package root (`main: lib/index.js`) | `vendor/dsh-harness/packages/client/ui-workflow-run/src/index.ts:4` |
| browser plugin `apply(ctx)` | Cordis client entry, `inject = ['uiConversation', 'uiWorkspace', 'slots', 'sessions', 'locale']` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/index.ts:26` |
| Conversation node definition | `ctx.uiConversation.events.register(workflowRunDefinition)` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:154` |
| keyed Chat renderer | `ctx.slots.register({ name: 'conversation.chat.node', key: 'workflow-run', locale: 'workflowRun' }, WorkflowRunPanel)` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:351` |
| exported `workflowPhaseKey` | `import { workflowPhaseKey }` from the `./src/client/workflow-definition.ts` subpath | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:59` |

Excluded, because no caller observes a difference: the eight locale dictionaries
(`vendor/dsh-harness/packages/client/ui-workflow-run/src/client/locales.ts:7-183`, copy only, key set checked by `satisfies Record<keyof typeof en, string>`),
`memberCount`/`statusCount` plural selection (`vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:65-70`, copy only), and the closed
`dotState` switch (`vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:39-49`, one `StateDot` per status, no hidden control).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | run-start opens a node | a new Chat node exists for that `runId`, anchored at the start event's `seq` | `event.type === 'tool-workflow/run-start'` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:158` | first event of a run | default of `match` only if unset; role `start` |
| `B02` | later events update the node | the existing node's data changes; no new node appears | `event.type === 'tool-workflow/agent-start' \|\| event.type === 'tool-workflow/agent-end' \|\| event.type === 'tool-workflow/run-end'` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:159` | an `agent-end` after a `run-start` | role `update`, keyed by the same `runId` |
| `B03` | unmatched event ignored | nothing is rendered for that event; no node, no state change | `return null` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:164` | any non-`tool-workflow/*` event | default of `match` |
| `B04` | start guard throws | the host sees a thrown `Error`, not a node | `match.event.type !== 'tool-workflow/run-start'` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:167` | `start` reached with an `agent-start` match | unreachable through `match`: only B01 returns role `start` |
| `B05` | agent-start appends a member | one more member row; a first member of a new phase adds a phase group | `event.type === 'tool-workflow/agent-start'` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:173` | second member of phase `build` | `undefined` phase is spread away, so the key stays absent (`vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:138`) |
| `B06` | agent-end settles one member | that member's dot and status text become completed/failed/cancelled; row stays in place | `member.seq === data.seq` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:147` | `agent-end` with `seq` matching the first member | no `seq` match leaves every member untouched; order preserved |
| `B07` | run-end stores the terminal reason | the run header's status and dot change; automatic collapse starts | `event.type === 'tool-workflow/run-end'` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:179` | `run-end` with `stopReason: 'cancelled'` | the only writer of `state.stopReason` |
| `B08` | node withheld until its start arrives | no node in the Chat at all; a later page supplying the start makes it appear | `context.start === undefined` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:185` | history tail holding only `agent-end` events | default of `buildViewNode` |
| `B09` | absent and empty phase stay distinct | two phase groups, labelled `Unphased` and `Empty phase name`, never merged | `phase === null` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:60` | members with no phase plus members with `phase: ''` | key is `missing` for `null`, else the template ``value:${phase.length}:${phase}``; `undefined` is folded to `null` at `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:104`, so an empty phase keys as `value:0:` |
| `B10` | unfinished run presented as interrupted | run status `interrupted` (and every un-outcomed member too) although no `run-end` arrived | `state.stopReason === undefined` and `reason === 'interrupted' \|\| reason === 'forked'` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:100` | Turn closed after a crash while a background run was live | needs `location.kind !== 'step' && location.kind !== 'turn'` to be false (`vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:90`); presentation only |
| `B11` | `stopReason: 'error'` renders failed | run and phase dots are `error`, member statuses untouched | `case 'error': return 'failed'` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:67` | `run-end` with `stopReason: 'error'` | `completed`→`completed`, `cancelled`→`cancelled`; default is `satisfies never` |
| `B12` | non-clean levels open on first render | the run body and each abnormal/running phase are expanded; a clean level renders collapsed | `open: facts.mode !== 'clean'` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:120` | freshly loaded completed run: header only | default is the `clean` side (collapsed); mode computed at `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:99-117` |
| `B13` | abnormal outranks running outranks clean | one failed member makes the whole phase — and the run — render as abnormal (open, warning dot) | `status === 'failed' \|\| status === 'cancelled' \|\| status === 'interrupted'` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:96` | phase of 3 completed + 1 failed member | precedence at `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:110-114`, phase order `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:100-102` |
| `B14` | member row navigable or not | only a navigable row is a `button` that emits `openSession({ parentSessionId, childSessionId, mode })`; otherwise an inert `div` with no click handler | `member.status === 'running'` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:196` | running member whose child Session has a `subagent` projection and this parent | also needs `child?.parentId === parentId` and a running child (`vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:197-198`); `cross: dsh-api-session-controller` |
| `B15` | clean completion deferred while focused | status text updates immediately, the body stays open until focus leaves, then collapses once | `const deferCollapse = current.open && focusWithin` | `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:134` | completed run while the caret sits in a member row | settles via `blur` (`vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:130`, `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:424-441`) or the next layout effect |

## Selection paths

```mermaid
flowchart TD
  E1(["Session event: tool-workflow/*"])
  M1{"event.type === 'tool-workflow/run-start'<br/>workflow-definition.ts:158"}
  M2{"event.type === 'tool-workflow/agent-start' || event.type === 'tool-workflow/agent-end' || event.type === 'tool-workflow/run-end'<br/>workflow-definition.ts:159"}
  G1{"match.event.type !== 'tool-workflow/run-start'<br/>workflow-definition.ts:167"}
  U1{"event.type === 'tool-workflow/agent-start'<br/>workflow-definition.ts:173"}
  U2{"member.seq === data.seq<br/>workflow-definition.ts:147"}
  U3{"event.type === 'tool-workflow/run-end'<br/>workflow-definition.ts:179"}
  E2(["render: buildViewNode"])
  V1{"context.start === undefined<br/>workflow-definition.ts:185"}
  K1{"phase === null<br/>workflow-definition.ts:60"}
  P1{"state.stopReason === undefined<br/>workflow-definition.ts:100"}
  P2{"reason === 'interrupted' || reason === 'forked'<br/>workflow-definition.ts:92"}
  P3{"case 'error': return 'failed'<br/>workflow-definition.ts:67"}
  B01["B01 run-start opens a node"]
  B02["B02 later events update the node"]
  B03["B03 unmatched event ignored"]
  B04["B04 start guard throws"]
  B05["B05 agent-start appends a member"]
  B06["B06 agent-end settles one member"]
  B07["B07 run-end stores the terminal reason"]
  B08["B08 node withheld until its start arrives"]
  B09["B09 absent and empty phase stay distinct"]
  B10["B10 unfinished run presented as interrupted"]
  B11["B11 stopReason error renders failed"]
  N1["member appended, phase key 'missing'"]
  N2["no member touched (same seq absent)"]
  N3["state unchanged (match admits only three types)"]
  N4["status completed or cancelled"]
  N5["status running"]
  N6["phase key value:len:phase"]
  E1 --> M1
  M1 -- "yes" --> G1
  G1 -- "no" --> B01
  G1 -- "yes" --> B04
  M1 -- "no" --> M2
  M2 -- "no" --> B03
  M2 -- "yes" --> U1
  U1 -- "yes" --> B05
  U1 -- "no" --> U2
  U2 -- "yes" --> B06
  U2 -- "no" --> N2
  U2 -- "no" --> U3
  U3 -- "yes" --> B07
  U3 -- "no" --> N3
  E2 --> V1
  V1 -- "yes" --> B08
  V1 -- "no" --> P1
  P1 -- "yes" --> P2
  P2 -- "yes" --> B10
  P2 -- "no" --> N5
  P1 -- "no" --> P3
  P3 -- "yes" --> B11
  P3 -- "no" --> N4
  E2 --> K1
  K1 -- "yes" --> N1
  K1 -- "yes" --> B09
  K1 -- "no" --> N6
```

```mermaid
flowchart TD
  E4(["WorkflowRunPanel render"])
  D1{"open: facts.mode !== 'clean'<br/>WorkflowRunPanel.tsx:120"}
  C1{"status === 'failed' || status === 'cancelled' || status === 'interrupted'<br/>WorkflowRunPanel.tsx:96"}
  N1{"member.status === 'running'<br/>WorkflowRunPanel.tsx:196"}
  N2{"child?.parentId === parentId<br/>WorkflowRunPanel.tsx:197"}
  F1{"const deferCollapse = current.open && focusWithin<br/>WorkflowRunPanel.tsx:134"}
  B12["B12 non-clean levels open on first render"]
  B13["B13 abnormal outranks running outranks clean"]
  B14["B14 member row navigable or not"]
  B15["B15 clean completion deferred while focused"]
  N7["clean level rendered collapsed (default)"]
  N8["mode running or clean"]
  N9["inert row, no openSession (default)"]
  N10["collapse on this render"]
  E4 --> D1
  D1 -- "yes" --> B12
  D1 -- "no" --> N7
  E4 --> C1
  C1 -- "yes" --> B13
  C1 -- "no" --> N8
  E4 --> N1
  N1 -- "yes" --> N2
  N2 -- "yes" --> B14
  N2 -- "no" --> N9
  N1 -- "no" --> N9
  E4 --> F1
  F1 -- "yes" --> B15
  F1 -- "no" --> N10
```

## Invariants and traps

- Phase identity is the pair (absent, empty): `null` keys to `missing` and `''` to `value:0:`, so `Unphased` and
  `Empty phase name` are two groups, never one — enforced at `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:60`, labels at `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:51-54`.
- Phase order is first-start order and member order is log order: a `Map` preserves insertion and `updateAgentEnd`
  rebuilds with `map`, never sorts or drops — `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:102-110` and `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:146-150`. Adding a sort changes the node for every replay.
- Only `state.stopReason === undefined` plus an abandoned Turn may read as interrupted; an ordinary Step/Turn
  closure says nothing about a background run — the comment at `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:84-88` is the rationale, the guard at `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:100` is the enforcement. Treating a closed Turn as run-end would relabel every live background run.
- `interrupted` is a projection only: it is written into `WorkflowRunChatData.status`, never back to the event log or
  the tool result — `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:125-131`.
- Disclosure state is component state, so closing and reopening the run must not reset phase choices; a remount
  rebuilds every choice from durable facts — `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:360-363` and `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:402-423`.
- A deferred clean collapse needs a second render: `pendingCleanCollapse` is cleared only by the next layout effect
  or a `blur`, so a run completed while focused stays open until focus leaves — `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:128-135`, `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:424-441`.
- Once focused, a member row stays a `button` even after it stops being navigable: `renderButton = navigable || focused`
  at `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:255`, rendered as `aria-disabled` with `tabIndex={-1}` at `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:272-274`. A plain `div` could never regain focus, so the latch is deliberate.
- Navigation needs three facts at once — running member, matching `parentId` on the child Session, and a non-null
  `subagent` projection with a running child (`vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:195-199`); the projection and `SessionTarget.mode` belong to `dsh-api-session-controller` (`cross:`), so this package cannot widen what is navigable.
- The run header count is the sum of phase member counts, so it counts every started member and never dedupes —
  `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:115` and `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/WorkflowRunPanel.tsx:461-462`.
- Registration is retracted wholesale when the client entry unloads (Definition, dictionary and renderer are all
  `ctx.effect`/`ctx.slots.inject` contributions) — `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/index.ts:27-36`.
- The `default` arms of the status mappers are `satisfies never` with `v8 ignore`, so a new union variant is a
  compile error, not a silent fallthrough — `vendor/dsh-harness/packages/client/ui-workflow-run/src/client/workflow-definition.ts:68-69`.

## Verify

```
cd vendor/dsh-harness && pnpm vitest run packages/client/ui-workflow-run/tests/panel-styles.client.spec.ts
cd vendor/dsh-harness && pnpm vitest run packages/client/ui-workflow-run/tests
```

Both suites live under `vendor/dsh-harness/packages/client/ui-workflow-run/tests/` and are the only executable
surface; there is no `test` script in the package's own `package.json`. A single-row check is
`sed -n '{n}p' {file}` on the row's `site`, run from the project root.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.`

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-workflow-run`
<!-- study:end -->
