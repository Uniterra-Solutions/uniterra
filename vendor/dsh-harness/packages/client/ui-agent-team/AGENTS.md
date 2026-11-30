# @deepseek-ai/dsh-client-ui-agent-team

<!-- study:begin -->
## Scope

The browser half of Agent Teams: it turns the root Session's `agentTeam` projection into four composed surfaces — a read-only shared task board under the subagent-catalog footer, an on/off Team switch in the model menu, a Session-targeted confirmation overlay before Team is disabled, and a chat receipt for historical `/team` commands — plus eight locale dictionaries under namespace `agent-team`. It owns no model-facing input and no mutation control: tasks are changed by tools, the surfacing is read-only, and every mode change goes through the host RPC `remote.agentTeams.setEnabled`. The root Host export is inert; the Web loader mounts only the `/client` export.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Browser plugin `apply(ctx)` | `ctx.plugin({ inject: ['slots','locale'], apply })` on the `/client` export | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/index.ts:15` |
| Slot `conversation.session.header.actions.subagent.footer` → `TeamBoard` | rendered by the subagent catalog's footer inside the root conversation header | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/mount.ts:68` |
| Slot `conversation.input.model.options` → `TeamModeToggle` | rendered in the model/reasoning menu, only after `remote.agentTeams` inject | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/mount.ts:57` |
| Slot `shell.overlay` id `agent-team.disable` → `TeamDisableConfirmation` | rendered as a root overlay modal | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/mount.ts:47` |
| Slot `conversation.chat.commandview` key `team` → `TeamCommandRow` | rendered for a chat record whose command is `team` | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/mount.ts:36` |
| Host plugin `apply()` | root import in a Host composition | `vendor/dsh-harness/packages/client/ui-agent-team/src/index.ts:4` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default registration | disposing the fiber removes the dictionaries and every section; the receipt row and board section exist even without the RPC domain | no guard — the three unconditional registrations | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/mount.ts:35` | Web bundle loads the `/client` export; model menu shows no row that requires `remote` | default for the plugin entry point; `ctx.inject` at `mount.ts:39` adds the other two |
| `B02` | board off | the header footer contributes nothing (no section, no header, no counts) | `if (!team?.enabled) return null` | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:86` | root Session never enabled Team, so `useProjection('agentTeam')` is `undefined` | default when Team is off or the projection is absent |
| `B03` | empty board | no nondeleted tasks: nothing at all, or an alert-only board when the projection also failed | `if (tasks.length === 0) return failure === null ? null : <div className={css.board}>{failure}</div>` | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:91` | all tasks are tombstones with no `failure` field → `null`; with `failure: "invalid task graph"` → alert alone | no empty-state copy is rendered |
| `B04` | projection failure alert | `role="alert"` with an error dot above any retained tasks; same node is the board's only content when no tasks survive | `team.failure === undefined ? null : (` | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:88` | projection decodes but carries `failure`, tasks retained → banner sits between header and list | failure does not suppress tasks |
| `B05` | default task list | one read-only row per nondeleted task, source order preserved, tombstones excluded from rows and counts | `task.status !== 'deleted'` | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:87` | tasks `[pending, completed, deleted]` → two rows, progress counts omit the tombstone | default for the board entry point |
| `B06` | blocked pending glyph | warning dot instead of the status dot, glyph `aria-label` is the localized blocked label | `task.status === 'pending' && !task.ready` | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:47` | pending task whose `blockedBy` is not all completed → `data-state="warning"` | `ready` is computed by the Team projection, not here |
| `B07` | task details expanded | click toggles `aria-expanded`, renders `data-team-task-details` with description then owner; opening another row closes the previous | `{expanded && (` | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:66` | click "Pending first" → its details open; click "Active third" → the first closes | single-open state at `TeamBoard.tsx:105` |
| `B08` | saved selection shown | switch reflects `agentTeam.enabled` only; no optimistic flip, the label is the Team row title | `checked={mode.enabled}` | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamModeToggle.tsx:67` | root Session, projection available, unlocked → switch on, click off calls the save path | default for the mode entry point |
| `B09` | switch hidden for children | child conversations get no Team row at all, including before the subagent address is discovered | `if (addressedChild \|\| listedChild) return null` | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamModeToggle.tsx:32` | `state.byId[sessionId].origin === 'subagent'` → model menu has no Team row | both checks are required, see invariants |
| `B10` | switch hidden without projection | no Team row until `useProjection('agentTeam')` yields a value | `if (mode === undefined) return null` | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamModeToggle.tsx:43` | first paint of a root Session before the projection arrives | host keeps the menu otherwise intact |
| `B11` | confirmation before disabling | menu dismisses and the overlay dialog opens; no `setEnabled` call happens yet | `if (!enabled && modelSelection !== undefined && modelSelection.lastUsed !== null)` | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamModeToggle.tsx:45` | root Session that already recorded a model request, switch turned off → modal, not a save | a selected-but-never-requested model disables directly |
| `B12` | switch disabled | switch cannot change: locked Session, save in flight, or request history not loaded | `disabled={locked \|\| pending \|\| modelSelection === undefined}` | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamModeToggle.tsx:67` | click the switch while `pending` → no second RPC, switch visibly disabled | info button stays enabled |
| `B13` | save result routed | `ok` → `null` and the projection carries the new value; failure → its message becomes the localized `mode.failed` report through the menu host | `response.ok ? null : response.error.message` | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/mount.ts:44` | `setEnabled` returns `{ ok: false, error: { message: 'connection failed' } }` → toast, switch stays on saved state | the only RPC call in the package; also used by the dialog |
| `B14` | command receipt | running summary + `aria-busy` when pending; else successful text (or localized fallback), or the first nonempty line of an error | `if (outcome === null) return t('command.running')` | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamCommandRow.tsx:17` | failed `/team` record with a three-line reason → summary is line one, full text in the body | expands only when `body !== undefined && body !== '' && (failed \|\| body.includes('\n'))` (`TeamCommandRow.tsx:41`); `data-state` is `running`/`error`/`ok` |
| `B15` | confirmation visibility | nothing renders when no request is pending; a request renders the warning modal targeting that Session | `if (request === null) return null` | `vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamDisableConfirmation.tsx:33` | switch turned off after a recorded request → request stored at `mount.ts:63` → modal | default is "no dialog"; saving locks both buttons (`TeamDisableConfirmation.tsx:64`), failure stays as `role="alert"` (`:73`), success closes via `cancelDisable` (`:53`) |

Excluded, because the predicate decides only which internal helper runs: `locale.register` key list (`mount.ts:35`), `progressLabel` count segments (`TeamBoard.tsx:33`), `statusKeys`/`dotStates` lookups (`TeamBoard.tsx:21`), the `assertNever` default in `commandSummary` (`TeamCommandRow.tsx:26`, unreachable per `CommandNode`), `ownerName ?? ownerId ?? unowned` (`TeamBoard.tsx:46`), and `hasMembers` → `data-with-members` (`TeamBoard.tsx:84`, styling attribute only).

## Selection paths

```mermaid
flowchart TD
  E1(["apply(ctx) — vendor/dsh-harness/packages/client/ui-agent-team/src/client/index.ts:15"])
  E1 --> B01["B01 default registration: dictionaries + receipt + board — vendor/dsh-harness/packages/client/ui-agent-team/src/client/mount.ts:35"]
  E1 --> SB("footer slot — vendor/dsh-harness/packages/client/ui-agent-team/src/client/mount.ts:68")
  E1 --> SM("model options slot, RPC-gated — vendor/dsh-harness/packages/client/ui-agent-team/src/client/mount.ts:57")
  E1 --> SC("commandview key 'team' — vendor/dsh-harness/packages/client/ui-agent-team/src/client/mount.ts:36")
  E1 --> SD("shell.overlay id 'agent-team.disable' — vendor/dsh-harness/packages/client/ui-agent-team/src/client/mount.ts:47")

  SB --> PB1{"if (!team?.enabled) return null<br/>vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:86"}
  PB1 -- "true" --> B02["B02 board off: nothing — vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:86"]
  PB1 -- "false" --> PB2{"if (tasks.length === 0) return failure === null ? null : board(failure)<br/>vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:91"}
  PB2 -- "empty, no failure" --> B03["B03 empty board: nothing — vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:91"]
  PB2 -- "empty, with failure" --> B04["B04 projection failure alert — vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:88"]
  PB2 -- "tasks remain" --> PB3{"team.failure === undefined ? null : (<br/>vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:88"}
  PB3 -- "defined" --> B04
  PB3 -- "undefined" --> PB4{"task.status === 'pending' && !task.ready<br/>vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:47"}
  PB4 -- "true" --> B06["B06 blocked pending glyph — vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:47"]
  PB4 -- "false" --> PB5{"{expanded && (<br/>vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:66"}
  PB5 -- "false" --> B05["B05 default task list, task.status !== 'deleted' — vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:87"]
  PB5 -- "true" --> B07["B07 task details expanded — vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamBoard.tsx:66"]

  SM --> PM1{"if (addressedChild || listedChild) return null<br/>vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamModeToggle.tsx:32"}
  PM1 -- "true" --> B09["B09 switch hidden for children — vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamModeToggle.tsx:32"]
  PM1 -- "false" --> PM2{"if (mode === undefined) return null<br/>vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamModeToggle.tsx:43"}
  PM2 -- "true" --> B10["B10 switch hidden without projection — vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamModeToggle.tsx:43"]
  PM2 -- "false" --> PM3{"if (!enabled && modelSelection !== undefined && modelSelection.lastUsed !== null)<br/>vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamModeToggle.tsx:45"}
  PM3 -- "true" --> B11["B11 confirmation before disabling — vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamModeToggle.tsx:45"]
  PM3 -- "false" --> PM4{"disabled={locked #124;#124; pending #124;#124; modelSelection === undefined}<br/>vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamModeToggle.tsx:67"}
  PM4 -- "true" --> B12["B12 switch disabled — vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamModeToggle.tsx:67"]
  PM4 -- "false" --> PR{"response.ok ? null : response.error.message<br/>vendor/dsh-harness/packages/client/ui-agent-team/src/client/mount.ts:44"}
  PR -- "ok → null" --> B08["B08 saved selection shown, checked={mode.enabled} — vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamModeToggle.tsx:67"]
  PR -- "failure → message" --> B13["B13 save result routed — vendor/dsh-harness/packages/client/ui-agent-team/src/client/mount.ts:44"]
  B11 --> PR

  SC --> B14["B14 command receipt: outcome === null → running; success text; error first line — vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamCommandRow.tsx:17"]
  SD --> B15["B15 confirmation visibility: if (request === null) return null, else modal — vendor/dsh-harness/packages/client/ui-agent-team/src/client/TeamDisableConfirmation.tsx:33"]
```

## Invariants and traps

- Both child checks must stay: `addressedChild` (Session projection `subagent`) and `listedChild` (`origin === 'subagent'`) cover the window before the subagent address is discovered — dropping either leaks the Team switch into a child conversation (`TeamModeToggle.tsx:30`, `:31`).
- No optimistic update: the switch renders `checked={mode.enabled}` and only `pending` disables it (`TeamModeToggle.tsx:67`); the local state never holds the selection, so the projection remains the single source of truth after a save.
- The confirmation must outlive the menu that opened it: `disableRequest` is a `createSnapshotStore` created once per `shell.overlay` injection, not per menu render (`mount.ts:41`).
- `cancelDisable` clears only the Session it was asked about — `if (disableRequest.getSnapshot()?.sessionId === sessionId) disableRequest.set(null)` (`mount.ts:52`) — and disposal clears it unconditionally (`mount.ts:46`).
- The dialog form is keyed by `request.sessionId` (`TeamDisableConfirmation.tsx:34`), so a request for a different Session discards the previous failure state instead of showing it on the new target.
- The overlay and the mode switch exist only inside `ctx.inject(['remote', 'remote.agentTeams'], ...)` (`mount.ts:39`); the board and the receipt render without the RPC domain. Nothing in the types enforces this — it is the nesting alone that decides which sections a host gets.
- The root export is inert — `export function apply(): void {}` (`src/index.ts:4`); only the `/client` export registers anything, and `package.json` declares `"platform": "web"`.
- The receipt never parses English: summary text comes from the recorded outcome, the error reason is `outcome.text?.trim().split(/\r?\n/u)[0]` (`TeamCommandRow.tsx:22`), and chat-side hiding of `/team on|off` lives in `ui-chat`, not here.
- The board is read-only by construction: rows are `<button>`s that only toggle details (no mutation handler, `TeamBoard.tsx:52`), and dependencies, write scopes, warnings and task ids exist in `TeamTaskView` but are deliberately not rendered — not enforced by types, asserted absent in tests.
- Locale keys `loading`, `unavailable` and `empty` exist in every dictionary (`src/client/locales.ts:27`, `:28`, `:30`) but no component in this unit reads them; the board renders nothing instead (`TeamBoard.tsx:91`). Treat them as dead copy, not as a pending state.
- The DOM contract the tests bind to is `data-team-panel` (`TeamBoard.tsx:93`), `data-team-task`/`data-status`/`data-expanded` (`:50`), `data-team-task-details`/`data-team-task-owner` (`:67`, `:69`) and `data-team-command`/`data-state` (`TeamCommandRow.tsx:43`).

## Verify

```
cd vendor/dsh-harness/packages/client/ui-agent-team && pnpm bundle
cd vendor/dsh-harness && pnpm exec vitest run packages/client/ui-agent-team/tests
```

## Nested package roots

None — this directory is a leaf; `src/client/` holds components and registrations but owns no separate entry point or package manifest.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-agent-team`
<!-- study:end -->
