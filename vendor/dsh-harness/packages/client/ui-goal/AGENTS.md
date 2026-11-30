# @deepseek-ai/dsh-client-ui-goal

<!-- study:begin -->
## Scope

The Web GUI goal surface: a **GoalBar** docked in the composer's `conversation.input.dock` strip that renders the session's projected goal phase and objective and routes the four mutations (`edit`, `pause`, `resume`, `clear`) to the Host Goal Remote, plus two Conversation contributions that keep durable `/goal` runs visible (a right-aligned `Command input` bubble and a non-interactive command chip on the executed token). The strip renders nothing for loading/absent/complete goals, single-flights mutations, shows rejected mutations inline, and gates pause on a process-local activation fact that its own observable source reads from `goals.get` and `goal/activation-changed`. It creates no goals (that is `/goal`, owned by the goal domain) and stores no domain state of its own. The Node half is an empty plugin body that exists only so the Loader can list the package.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin `apply` | cordis loads `@deepseek-ai/dsh-client-ui-goal`; body is empty, no host behaviour (rows: none) | `vendor/dsh-harness/packages/client/ui-goal/src/index.ts:9` |
| Client plugin `apply` | `./client` export discovered through the manifest's `dsh.client` declaration | `vendor/dsh-harness/packages/client/ui-goal/src/client/index.ts:70` |
| Slot `conversation.input.dock` / `goal` | strip renders above the composer at `order: 10`, `locale: 'goal'` | `vendor/dsh-harness/packages/client/ui-goal/src/client/index.ts:102` |
| Inject face `hooks.goalActivation` | `useGoalActivation(selector)` in the dock adapter | `vendor/dsh-harness/packages/client/ui-goal/src/client/index.ts:110` |
| Inject face mutations `onEdit` / `onPause` / `onResume` / `onClear` | strip button handlers | `vendor/dsh-harness/packages/client/ui-goal/src/client/index.ts:132` |
| Slot `conversation.chat.node` / `command-input` | `/goal` run bubble in the chat transcript | `vendor/dsh-harness/packages/client/ui-goal/src/client/index.ts:81` |
| Slot `conversation.user.text.node` / `command` | inline command chip inside user text, `priority: 100` | `vendor/dsh-harness/packages/client/ui-goal/src/client/index.ts:75` |
| Conversation definition `goal-command-input` | `ctx.uiConversation.events.register` | `vendor/dsh-harness/packages/client/ui-goal/src/client/index.ts:71` |
| `UserTextRule` `command` | `ctx.uiConversation.userText.register` | `vendor/dsh-harness/packages/client/ui-goal/src/client/index.ts:72` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | no strip | nothing renders in the input dock — no glyph, phase label, objective, or action buttons | `goal === undefined \|\| goal === null \|\| goal.phase === 'complete' \|\| goal.id === clearedGoalId` | `vendor/dsh-harness/packages/client/ui-goal/src/client/GoalBar.tsx:87` | fresh session: `useProjection('goal')` yields `null` | default path of the dock entry; also covers the loading (`undefined`) arm and the just-cleared arm (`clearedGoalId`, set on successful clear at line 83) |
| `B02` | inline edit form | the strip body is replaced by an `InlineEditor` prefilled with the current objective plus Save/Cancel buttons | `editing` | `vendor/dsh-harness/packages/client/ui-goal/src/client/GoalBar.tsx:89` | click the edit button: `setDraft(goal.objective); setEditing(true)` (line 147) | |
| `B03` | rejected mutation shown inline | `role="alert"` text `"{error.message} ({error.code})"` appears in the strip or edit form; no state change | `!result.ok` | `vendor/dsh-harness/packages/client/ui-goal/src/client/GoalBar.tsx:70` | Host rejects a stale CAS: Remote replies `{ ok: false, error: { code, message } }` | cleared at the next action attempt (line 66) and on goal-identity change (line 56) |
| `B04` | empty draft cannot be saved | Save button disabled; Enter in the editor is a no-op | `pending \|\| draft.trim() === ''` | `vendor/dsh-harness/packages/client/ui-goal/src/client/GoalBar.tsx:107` | click edit, select-all, delete | same gate duplicated in `handleEdit` at line 76 |
| `B05` | single-flight mutation | a second click during an in-flight mutation sends nothing and returns `undefined` | `pendingRef.current` | `vendor/dsh-harness/packages/client/ui-goal/src/client/GoalBar.tsx:63` | double-click pause before the first reply lands | the ref, not `pending` state, closes the same-render window (comment at lines 61-62); every action button is also `disabled={pending}` (lines 118, 146, 154) |
| `B06` | pause vs resume control | active+armed shows the Pause icon and `action.pause`; paused, blocked, or active-disarmed shows the Play icon and `action.resume` | `goal.phase !== 'active' \|\| activation === 'disarmed'` | `vendor/dsh-harness/packages/client/ui-goal/src/client/GoalBar.tsx:132` | goal phase `blocked` → Play icon, label `action.resume` | this row is the `resume = true` arm |
| `B07` | pause disabled until activation known | the pause button renders disabled for an active goal whose activation the hook has not yet delivered | `pending \|\| (!resume && activation === undefined)` | `vendor/dsh-harness/packages/client/ui-goal/src/client/GoalBar.tsx:163` | active goal just mounted: first `goals.get` still in flight | edit and clear stay enabled in the same strip |
| `B08` | activation ignored on identity mismatch | a snapshot for another goal id/revision is dropped: label falls back to `phase.active` and pause stays disabled | `next.id === goalId && next.revision === revision` | `vendor/dsh-harness/packages/client/ui-goal/src/client/GoalBar.tsx:191` | projection advances `revision` while the activation source still holds the previous read | quoted ternary; this row is the `: undefined` arm |
| `B09` | disarmed phase label | an active goal with `activation === 'disarmed'` shows `phase.active.disarmed` ("Inactive Goal" / "待继续的目标") instead of `phase.active` | `activation === 'disarmed'` | `vendor/dsh-harness/packages/client/ui-goal/src/client/GoalBar.tsx:39` | Host emits `goal/activation-changed` with `activation: 'disarmed'` | phase labels for paused/blocked picked at line 131; the strip `title` tooltip is `goal.blockedReason?.message` for blocked goals (line 130) |
| `B10` | no-current-goal local failure | clicking any action renders `no current goal to mutate (no-current-goal)` inline with no wire call | `ref === undefined` | `vendor/dsh-harness/packages/client/ui-goal/src/client/index.ts:134` | strip still mounted from the previous projection frame after an external clear | `refOf` yields `undefined` when `projection == null` (line 93); same guard on all four verbs (lines 134, 139, 144, 149) |
| `B11` | unknown session throws | the dock entry's inject throws `ui-goal: session "…" is unavailable`, so no strip for that session | `binding === undefined` | `vendor/dsh-harness/packages/client/ui-goal/src/client/index.ts:109` | session id whose binding went away before the inject ran | |
| `B12` | activation read waits for an open session | activation stays unknown (pause disabled) and no `goals.get` is sent | `state.openState !== 'open'` | `vendor/dsh-harness/packages/client/ui-goal/src/client/index.ts:119` | session opened with `openError`, e.g. initial history open failed | cross: `dsh-api-session-controller` owns `openState`; the rejection is thrown inside `sessions.using(..., { source: 'goalActivation' })` (line 117) |
| `B13` | stale activation read discarded | a late `goals.get` reply never changes the label or the pause enablement | `read !== readEpoch \|\| startedAtEvent !== eventEpoch \|\| startedAtProjection !== projectionEpoch` | `vendor/dsh-harness/packages/client/ui-goal/src/client/activation-source.ts:63` | `goal/activation-changed` arrives while the initial read is in flight | epochs bumped at lines 59, 92-93, 108, 126; the read also returns early on `!result.ok` (line 64) |
| `B14` | `/goal` run becomes a command-input bubble | a right-aligned `Command input` bubble renders before the generic command result row, with the run text `/goal <args>` | `event.type === 'command/run' && event.data.name === GOAL_COMMAND` | `vendor/dsh-harness/packages/client/ui-goal/src/client/goal-command-input.ts:42` | `{ type: 'command/run', data: { name: 'goal', args: ' ship v0.2' } }` → bubble text `/goal ship v0.2` (derived at line 35) | quoted ternary; this row is the truthy arm, `: null` is the default (any other event, or a `command/run` named something else). Node id is `String(commandId)` and `anchorSeq` is `seq - 0.1` (line 64) so the generic result row sorts after it |
| `B15` | unconfirmed token stays plain text | no command chip; the whole line renders as ordinary user text | `!slash.test(text)` | `vendor/dsh-harness/packages/client/ui-goal/src/client/user-text-rules.ts:23` | a message with no `/` at or after `from`, e.g. `hello` | default of the `command` rule. The chip arm needs a confirmed `commands` fact range that survives the boundary filter at lines 27-29 (range start not before `from`, range end not past the text, slice equals the slash-prefixed command name, and whitespace or string edge on both sides); the nearest surviving range wins at line 30 |

## Selection paths

```mermaid
flowchart TD
  E1(["conversation.input.dock entry 'goal'"])
  E2(["inject face: onEdit / onPause / onResume / onClear"])
  E3(["registrant-private goalActivation hook"])
  E4(["getGoal: goals.get read for one session"])
  E5(["ConversationNodeDefinition goal-command-input"])
  E6(["UserTextRule 'command' in user text"])

  P1{"goal === undefined || goal === null || goal.phase === 'complete' || goal.id === clearedGoalId<br/>src/client/GoalBar.tsx:87"}
  P2{"editing<br/>src/client/GoalBar.tsx:89"}
  P3{"goal.phase !== 'active' || activation === 'disarmed'<br/>src/client/GoalBar.tsx:132"}
  P4{"pending || (!resume && activation === undefined)<br/>src/client/GoalBar.tsx:163"}
  P5{"!result.ok<br/>src/client/GoalBar.tsx:70"}
  P6{"ref === undefined<br/>src/client/index.ts:134"}
  P7{"pendingRef.current<br/>src/client/GoalBar.tsx:63"}
  P8{"pending || draft.trim() === ''<br/>src/client/GoalBar.tsx:107"}
  P9{"activation === 'disarmed'<br/>src/client/GoalBar.tsx:39"}
  P10{"next.id === goalId && next.revision === revision<br/>src/client/GoalBar.tsx:191"}
  P11{"binding === undefined<br/>src/client/index.ts:109"}
  P12{"state.openState !== 'open'<br/>src/client/index.ts:119"}
  P13{"read !== readEpoch || startedAtEvent !== eventEpoch || startedAtProjection !== projectionEpoch<br/>src/client/activation-source.ts:63"}
  P14{"event.type === 'command/run' && event.data.name === GOAL_COMMAND<br/>src/client/goal-command-input.ts:42"}
  P15{"!slash.test(text)<br/>src/client/user-text-rules.ts:23"}

  B01["B01 nothing rendered (default)"]
  B02["B02 inline edit form"]
  B03["B03 rejected mutation shown inline"]
  B04["B04 empty draft cannot be saved"]
  B05["B05 single-flight mutation"]
  B06["B06 pause vs resume control"]
  B07["B07 pause disabled until activation known"]
  B08["B08 activation ignored on identity mismatch"]
  B09["B09 disarmed phase label"]
  B10["B10 no-current-goal local failure"]
  B11["B11 unknown session throws"]
  B12["B12 activation read waits for an open session"]
  B13["B13 stale activation read discarded"]
  B14["B14 /goal run becomes a command-input bubble"]
  B15["B15 unconfirmed token stays plain text"]

  E1 --> P1
  P1 -- "true" --> B01
  P1 -- "false" --> P2
  P2 -- "true" --> B02
  P2 -- "false" --> P3
  P3 -- "true" --> B06
  P3 -- "false" --> P4
  P4 -- "true" --> B07
  E1 --> P9
  P9 -- "true" --> B09

  E2 --> P6
  P6 -- "true" --> B10
  P6 -- "false" --> P7
  P7 -- "true" --> B05
  P7 -- "false" --> P8
  P8 -- "true" --> B04
  P8 -- "false" --> P5
  P5 -- "true" --> B03

  E3 --> P10
  P10 -- "no match" --> B08
  E3 --> P13
  P13 -- "true" --> B13

  E4 --> P11
  P11 -- "true" --> B11
  E4 --> P12
  P12 -- "true" --> B12

  E5 --> P14
  P14 -- "true arm" --> B14

  E6 --> P15
  P15 -- "true" --> B15
```

## Invariants and traps

- The activation source subscribes to the projection, session running flag, `goal/activation-changed`, and `connection/reset` only while a framework hook observes it; the last unsubscribe disposes all four — `vendor/dsh-harness/packages/client/ui-goal/src/client/activation-source.ts:133` and `:138` (refcount), `:113` (disposer order).
- In-flight reads are invalidated by three monotonic epochs (event, projection, read), so a slow HTTP reply can never overwrite a newer activation edge; any new publish path must bump the same counters — `vendor/dsh-harness/packages/client/ui-goal/src/client/activation-source.ts:46-63`.
- Local edit state is keyed to the goal identity: the `[goalId]` effect resets `editing`, `actionError`, and `clearedGoalId`, because a surviving draft's Enter would otherwise write over the *new* goal — `vendor/dsh-harness/packages/client/ui-goal/src/client/GoalBar.tsx:52-58`; the same effect is why a rapid external clear followed by a new goal re-shows the strip.
- `clearedGoalId` suppresses the strip *before* the projection catches up; it is set only after the clear succeeded (`result?.ok`) — `vendor/dsh-harness/packages/client/ui-goal/src/client/GoalBar.tsx:81-84` and `:87`.
- The CAS ref is read from the session's current projection at verb call time; there is deliberately no staleness fence, so the RPC's compare-and-set is the only guard — `vendor/dsh-harness/packages/client/ui-goal/src/client/index.ts:89-95`. Editing this to a cached ref reintroduces a lost update.
- Dock-entry injection throws rather than rendering a degraded strip when the session binding is missing, and the read re-checks that the binding is still the same object before addressing a CAS — `vendor/dsh-harness/packages/client/ui-goal/src/client/index.ts:109` and `:114`.
- The `/goal` bubble must not create a model turn: the definition is `target: 'chat'` and builds only a `command-input` node, never `user/message` — `vendor/dsh-harness/packages/client/ui-goal/src/client/goal-command-input.ts:39-74`.
- `anchorSeq: context.state.seq - 0.1` is what places the bubble before the generic command *result* row at the same `seq` — `vendor/dsh-harness/packages/client/ui-goal/src/client/goal-command-input.ts:64`.
- `zh` is the key-set source of truth; `en` and every other dictionary type-check against it, so a new key must be added to all eight `locale/*.json` siblings — `vendor/dsh-harness/packages/client/ui-goal/src/client/locales.ts:4-20` and `:36`.
- `inject` at `vendor/dsh-harness/packages/client/ui-goal/src/client/index.ts:64` is the complete dependency surface (`slots`, `sessions`, `remote`, `remote.goals`, `locale`, `uiConversation`); reaching a ctx member outside it fails at activation.
- Two `/* v8 ignore */` arms mark defensive activations that no input reaches today (an active projection whose live read reports no goal; clearing an already-empty snapshot) — `vendor/dsh-harness/packages/client/ui-goal/src/client/activation-source.ts:66` and `:81`. They are not invariants; treat them as unverified if you change the clear path.

## Verify

Run from `vendor/dsh-harness` (do not install or build in a read-only checkout):

```
pnpm vitest run packages/client/ui-goal/tests                  # the six package specs
pnpm run test:gui                                              # client suites, no browser
DSH_SNAPSHOT=replay pnpm run test:web                          # assembled browser output changed
```

The specs that pin the rows: `tests/goalbar.client.spec.tsx` (B01-B09), `tests/activation-source.client.spec.ts` (B08, B12-B13), `tests/browser-plugin.client.spec.tsx` (B10-B11, slot wiring), `tests/goal-command-input.client.spec.tsx` (B14), `tests/user-text-rules.client.spec.ts` (B15).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/` is the only code directory and holds no `package.json` of its own.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-goal`
<!-- study:end -->
