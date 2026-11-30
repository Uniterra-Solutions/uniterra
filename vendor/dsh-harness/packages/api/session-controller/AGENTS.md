# session-controller

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-api-session-controller` is the Host service behind the generated `ctx.remote.session`
Remote namespace (and the sibling `skills` and `fileReferences` namespaces it registers). A caller addresses one
Session by id or by durable address and gets back either a lifecycle action — create, fork, prompt, rename,
model selection, queue mutation, cancel — or a read: a page of the durable log, a passive state sample, a
projection baseline, or a live follow stream. The unit owns the activation policy of each of those: which
methods may resume an Agent and which must not, the `origin: 'subagent'` ownership fence that keeps subagent
Sessions out of ordinary Session delivery, and the `session` Typert resource kind that decides, for every
Remote method in every namespace, which Session a call touches. It stores no Session data of its own; every
durable fact is read through `sessionQuery`, `sessionPersistence`, and `sessionProjections`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Remote `session.create` | `ctx.remote.session.create({ workspaceId?, cwd?, sessionId?, agentPreset? })` | `vendor/dsh-harness/packages/api/session-controller/src/index.ts:306` |
| Remote `session.prompt` | `ctx.remote.session.prompt({ requestId, sessionId, mode, content, clientTimeZone? })` | `vendor/dsh-harness/packages/api/session-controller/src/index.ts:467` |
| Remote `session.events` | `ctx.remote.session.events({ address, throughSeq?, beforeSeq?, maxMessages?, turnWindow? })` | `vendor/dsh-harness/packages/api/session-controller/src/index.ts:542` |
| Remote `session.page` (deprecated alias of `events`) | same request body as `events` | `vendor/dsh-harness/packages/api/session-controller/src/index.ts:531` |
| Remote `session.projections` | `ctx.remote.session.projections({ sessionId })` | `vendor/dsh-harness/packages/api/session-controller/src/index.ts:620` |
| Remote `session.follow` (stream) | `ctx.remote.session.follow({ address, activate?, assistantStream?, maxMessages?, turnWindow? })` | `vendor/dsh-harness/packages/api/session-controller/src/index.ts:609` |

## Branches

The 25 rows below cover the five entry points above. They are a deliberate subset of a 9.4 kLOC `src/`: the
remaining Remote methods (`fork`, `selectModel`, `rename`, `updateQueue`, `cancel`, `attachment`, `wait`,
`state`, `observeState`, `observeEvent`, `observeProjections`, `control`, `list`, `search`, `modelCatalog`,
`initializeDefaultModel`, `canOpenWorkspacePath`, `workspaceDesktop`, `openWorkspacePath`,
`workspacePathApplications`) and the `skills` / `fileReferences` plugins are **unstudied gaps, not
exclusions** — do not read their absence as "no branches there". The `src/client/` browser face is no longer one
of them: round 2 studied it as the nested unit below, with 15 rows over its 7 entry points
(verified by round 2: `vendor/dsh-harness/packages/api/session-controller/src/client/AGENTS.md`).

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | create: unknown workspace | `RemoteError` `workspace/not-found`, no Session created | `if (workspace === undefined)` | `vendor/dsh-harness/packages/api/session-controller/src/commands.ts:127` | `session.create({ workspaceId: 'ws-gone' })` | the lookup is `ctx.workspaceRegistry.get(request.workspaceId)` (`commands.ts:126`) |
| `B02` | create: default directory | Session owns the Host process directory when neither `workspaceId` nor `cwd` is named | `const cwd = workspace?.path ?? request.cwd ?? this.defaultCwd` with `this.defaultCwd = process.cwd()` (`index.ts:194`) | `vendor/dsh-harness/packages/api/session-controller/src/commands.ts:133` | `session.create({})` | default path of `create` |
| `B03` | create: new conversation | a fresh Session under a minted `session-<uuid>`; response names the minted id | `if (named === undefined)` | `vendor/dsh-harness/packages/api/session-controller/src/agent.ts:231` | `session.create({ cwd: '/repo' })` | the response id is authoritative and may differ from the request (`types.ts:281`) |
| `B04` | create: blank Session reused | the named `sessionId` comes back; the existing Session is resumed retaining its writer lock | `reusable = request.reusable(sessionId) && !observed.events.some(event => event.type === 'turn/start')` — true arm, resume at `agent.ts:367` | `vendor/dsh-harness/packages/api/session-controller/src/agent.ts:361` | `session.create({ sessionId, cwd: '/repo' })` where `sessionId` has no `turn/start` | `reusable` is the caller's placement rule: unarchived and a member of the requested Workspace (`commands.ts:140`) |
| `B05` | create: named Session already started | a **new** Session under a minted id; the named Session is left untouched | `if (!reusable)` | `vendor/dsh-harness/packages/api/session-controller/src/agent.ts:364` | `session.create({ sessionId, cwd: '/repo' })` where that Session has a `turn/start` | blankness is re-checked under the writer inside `setup` (`agent.ts:406`), which also lands here |
| `B06` | create: named Session in another directory | `session/conflict` carrying `requestedCwd` and `existingCwd` | `if (observed.header.cwd !== request.cwd)` — live arm `if (live.session.header.cwd !== request.cwd)` at `agent.ts:339` | `vendor/dsh-harness/packages/api/session-controller/src/agent.ts:358` | `session.create({ sessionId, cwd: '/other' })` | rejected before preset resolution |
| `B07` | prompt: whitespace-only content | `gateway/bad-request`, no Agent resolved and no event appended | `if (request.content.length > 0 && !hasPromptContent(request.content))` | `vendor/dsh-harness/packages/api/session-controller/src/index.ts:470` | `session.prompt({ content: [{ type: 'text', text: '   ' }] , … })` | `hasPromptContent` accepts any non-text part (`commands.ts:68`) |
| `B08` | prompt: retried `requestId` | `{ accepted: true }` and no second inbox insertion | `if (this.hasPromptRequest(agent.session, request.requestId)) return { accepted: true }` | `vendor/dsh-harness/packages/api/session-controller/src/commands.ts:323` | repeat the same `requestId` after a timeout | re-checked after asynchronous attachment preparation (`commands.ts:363`) and on failure (`commands.ts:377`) |
| `B09` | prompt: continuation accepted | `{ accepted: true }`; one empty user message enters the failed idle Session | `if (request.mode !== 'queue' \|\| this.continuation.stateOf(agent.session).ending === null \|\| inbox.nextTurn.length > 0 \|\| inbox.nextStep.some(message => message.source.kind === 'user'))` — false arm; the condition spans `commands.ts:328-329`, quoted as one line | `vendor/dsh-harness/packages/api/session-controller/src/commands.ts:328` | `session.prompt({ mode: 'queue', content: [], … })` on a Session whose last turn ended in `RATE_LIMIT` | eligibility comes from the `conversationContinuation` projection, `CONTINUABLE_FAILURES` at `continuation.ts:9` |
| `B10` | prompt: continuation refused | `session/agent-busy` with `reason: 'NO_CONTINUABLE_FAILURE_OR_PENDING_INPUT'` | same predicate — true arm, throw at `commands.ts:330` | `vendor/dsh-harness/packages/api/session-controller/src/commands.ts:328` | `session.prompt({ mode: 'queue', content: [], … })` on a Session with a queued user message | |
| `B11` | prompt: image on a text-only model | `session/attachment-invalid` with `reason: 'MODEL_DOES_NOT_SUPPORT_IMAGES'` | `if (model.inputModalities !== undefined && !model.inputModalities.includes('image'))` | `vendor/dsh-harness/packages/api/session-controller/src/commands.ts:353` | `session.prompt({ content: [{ type: 'image', … }] , … })` while the selected model lists `inputModalities: ['text']` | an uploaded image receipt counts as an image part (`commands.ts:345`) |
| `B12` | prompt: steering delivery | the message enters `nextStep` and steers the running turn | `if (request.mode === 'steer') agent.steer(message)` | `vendor/dsh-harness/packages/api/session-controller/src/commands.ts:373` | `session.prompt({ mode: 'steer', …, })` | |
| `B13` | prompt: queued delivery | the message enters `nextTurn` and is delivered at the next turn | `else agent.followup(message)` | `vendor/dsh-harness/packages/api/session-controller/src/commands.ts:374` | `session.prompt({ mode: 'queue', …, })` | default path of `prompt` |
| `B14` | events: whole-window page | one page from the log start to the cut; `hasMore: false`; `cursor` is the observed end when `throughSeq` is omitted, `-1` for an explicit `-1` (an empty page), else the requested seq | `request.throughSeq === undefined ? observation.cursor` / `: request.throughSeq === -1 ? -1 : SessionSeq(request.throughSeq)` (`history/controller.ts:214-215`) with neither `history.ts:147` nor `history.ts:161` cutting | `vendor/dsh-harness/packages/api/session-controller/src/history/controller.ts:214` | `session.events({ address: { kind: 'session', sessionId } })` | default path of `events`; `maxMessages` defaults to `DEFAULT_MAX_MESSAGES = 50` (`history.ts:26`) |
| `B15` | events: Turn window satisfied | the page starts at a `turn/start`; `hasMore: true` | `if (count >= turnWindow.minMessages && turns >= turnWindow.minTurns)` | `vendor/dsh-harness/packages/api/session-controller/src/history.ts:147` | `session.events({ address, turnWindow: { minMessages: 4, minTurns: 2 } })` | `turnWindow.minMessages` may not exceed `maxMessages` (`history.ts:41`) |
| `B16` | events: message budget reached | the page starts at the earliest `sourceEventSeqs` member of the last counted message; `hasMore: true` | `if (count >= maxMessages)` | `vendor/dsh-harness/packages/api/session-controller/src/history.ts:161` | `session.events({ address, maxMessages: 3 })` on a 40-event log | |
| `B17` | events: Session address on a subagent | `session/agent-busy` with `reason: 'use subagent delivery for this child session'` | `if (header.origin === 'subagent')` | `vendor/dsh-harness/packages/api/session-controller/src/history.ts:73` | `session.events({ address: { kind: 'session', sessionId: childId } })` where the child is `origin: 'subagent'` | the reverse fault — a `kind: 'subagent'` address whose parent or mode disagrees — is `subagent/unauthorized` (`history.ts:80`, `:100`) |
| `B18` | events: absent Session | `session/not-found` for a `kind: 'session'` address, `subagent/not-found` for a `kind: 'subagent'` address | `if (observation.header.cwd === undefined) rejectNotFound(address)`; the code is picked by `if (address.kind === 'session')` (`history.ts:114`) | `vendor/dsh-harness/packages/api/session-controller/src/history/controller.ts:203` | `session.events({ address: { kind: 'session', sessionId: 'session-missing' } })` | a subagent placeholder with no `cwd` also lands here |
| `B19` | projections: live Session | `{ kind: 'sequenced', asOfSeq, values }` from the live projection registry | `if (live !== undefined)` | `vendor/dsh-harness/packages/api/session-controller/src/history/controller.ts:77` | `session.projections({ sessionId })` while an Agent is attached | default path of `projections` |
| `B20` | projections: migration required | `{ kind: 'migration-required', values }` — cache hints, no `asOfSeq` | `if (stored?.formatStatus === 'migration-required')` | `vendor/dsh-harness/packages/api/session-controller/src/history/controller.ts:83` | `session.projections({ sessionId })` on a cold Session stored in a predecessor format | hints come from `sessionProjectionCache.cachedSnapshot` (`history/controller.ts:84`) |
| `B21` | projections: cold current format | `{ kind: 'sequenced', asOfSeq, values }` from one projected observation | `if (stored?.formatStatus === 'migration-required')` — **false** arm, the projected read at `history/controller.ts:87` | `vendor/dsh-harness/packages/api/session-controller/src/history/controller.ts:83` | `session.projections({ sessionId })` on a cold current-format Session | throws `session/projections-unavailable` if the observation carries no projection snapshot (`history/controller.ts:236`) |
| `B22` | projections: absent Session | `null` instead of an error | `if (code === 'SESSION_QUERY_SESSION_NOT_FOUND' \|\| code === 'session/not-found')` | `vendor/dsh-harness/packages/api/session-controller/src/history/controller.ts:94` | `session.projections({ sessionId: 'session-missing' })` | an empty `sessionId` is a separate `gateway/bad-request` (`history/controller.ts:71`) |
| `B23` | follow: passive opening | an opening snapshot plus gap-checked durable frames; the Session is not activated | `if (request.activate === true && !signal.aborted && observation.header.origin !== 'subagent' && observation.source === 'prepared')` — false arm; the condition spans `web/controller.ts:62-63`, quoted as one line, dispose at `web/controller.ts:73` | `vendor/dsh-harness/packages/api/session-controller/src/web/controller.ts:62` | `session.follow({ address })` | default path of `follow`; `activate` is documented as default false (`web/controller.ts:28`) |
| `B24` | follow: background activation | the opening is delivered while the Session is promoted on a retained observation | same predicate — true arm, `promotion = observation.retain()` then `promote` at `web/controller.ts:64-67` | `vendor/dsh-harness/packages/api/session-controller/src/web/controller.ts:62` | `session.follow({ address, activate: true })` on a cold prepared Session | a `subagent` Session is refused activation by the same predicate; `assistantStream` still shapes this opening (`web/controller.ts:54`) |
| `B25` | follow: cursorless assistant frames | the opening additionally carries `assistantStream` (compact stream + `startedAfterSeq`) and sets an ordinal cut | `request.assistantStream === true` | `vendor/dsh-harness/packages/api/session-controller/src/web/controller.ts:38` | `session.follow({ address, assistantStream: true })` | Web-only; frames are process-local and carry no durable seq |

## Selection paths

```mermaid
flowchart TD
  E1(["session.create"])
  E2(["session.prompt"])
  P1{"workspace === undefined<br/>vendor/dsh-harness/packages/api/session-controller/src/commands.ts:127"}
  P2{"workspace?.path ?? request.cwd ?? this.defaultCwd<br/>vendor/dsh-harness/packages/api/session-controller/src/commands.ts:133"}
  P3{"request.sessionId === undefined<br/>vendor/dsh-harness/packages/api/session-controller/src/agent.ts:231"}
  P4{"observed.header.cwd !== request.cwd<br/>vendor/dsh-harness/packages/api/session-controller/src/agent.ts:358"}
  P5{"reusable = request.reusable(sessionId) && !observed.events.some(event => event.type === 'turn/start')<br/>vendor/dsh-harness/packages/api/session-controller/src/agent.ts:361"}
  P6{"request.content.length > 0 && !hasPromptContent(request.content)<br/>vendor/dsh-harness/packages/api/session-controller/src/index.ts:470"}
  P7{"this.hasPromptRequest(agent.session, request.requestId)<br/>vendor/dsh-harness/packages/api/session-controller/src/commands.ts:323"}
  P8{"request.content.length === 0<br/>vendor/dsh-harness/packages/api/session-controller/src/commands.ts:324"}
  P9{"request.mode !== 'queue' || this.continuation.stateOf(agent.session).ending === null || inbox.nextTurn.length > 0 || inbox.nextStep.some(message => message.source.kind === 'user')<br/>vendor/dsh-harness/packages/api/session-controller/src/commands.ts:328"}
  P10{"model.inputModalities !== undefined && !model.inputModalities.includes('image')<br/>vendor/dsh-harness/packages/api/session-controller/src/commands.ts:353"}
  P11{"request.mode === 'steer'<br/>vendor/dsh-harness/packages/api/session-controller/src/commands.ts:373"}
  B01["B01 create: workspace/not-found"]
  B02["B02 create: default directory"]
  B03["B03 create: new Session minted"]
  B04["B04 create: blank Session reused"]
  B05["B05 create: named Session started, new minted"]
  B06["B06 create: session/conflict"]
  B07["B07 prompt: bad-request"]
  B08["B08 prompt: duplicate requestId accepted"]
  B09["B09 prompt: continuation accepted"]
  B10["B10 prompt: agent-busy"]
  B11["B11 prompt: attachment-invalid"]
  B12["B12 prompt: steering delivery"]
  B13["B13 prompt: queued delivery"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "both omitted" --> B02
  P2 -- "a location named" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B06
  P4 -- "no" --> P5
  P5 -- "false" --> B05
  P5 -- "true" --> B04
  E2 --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> P7
  P7 -- "yes" --> B08
  P7 -- "no" --> P8
  P8 -- "yes" --> P9
  P9 -- "true" --> B10
  P9 -- "false" --> B09
  P8 -- "no" --> P10
  P10 -- "yes" --> B11
  P10 -- "no" --> P11
  P11 -- "yes" --> B12
  P11 -- "no" --> B13
```

```mermaid
flowchart TD
  E3(["session.events / session.page"])
  E4(["session.projections"])
  P1{"observation.header.cwd === undefined<br/>vendor/dsh-harness/packages/api/session-controller/src/history/controller.ts:203"}
  P2{"header.origin === 'subagent'<br/>vendor/dsh-harness/packages/api/session-controller/src/history.ts:73"}
  P3{"count >= turnWindow.minMessages && turns >= turnWindow.minTurns<br/>vendor/dsh-harness/packages/api/session-controller/src/history.ts:147"}
  P4{"count >= maxMessages<br/>vendor/dsh-harness/packages/api/session-controller/src/history.ts:161"}
  P5{"live !== undefined<br/>vendor/dsh-harness/packages/api/session-controller/src/history/controller.ts:77"}
  P6{"stored?.formatStatus === 'migration-required'<br/>vendor/dsh-harness/packages/api/session-controller/src/history/controller.ts:83"}
  P7{"code === 'SESSION_QUERY_SESSION_NOT_FOUND' || code === 'session/not-found'<br/>vendor/dsh-harness/packages/api/session-controller/src/history/controller.ts:94"}
  B14["B14 events: whole-window page"]
  B15["B15 events: Turn window cut"]
  B16["B16 events: message budget cut"]
  B17["B17 events: agent-busy on a subagent Session"]
  B18["B18 events: not-found"]
  B19["B19 projections: sequenced from the live registry"]
  B20["B20 projections: migration-required hints"]
  B21["B21 projections: sequenced from a cold observation"]
  B22["B22 projections: null"]
  E3 --> P1
  P1 -- "yes" --> B18
  P1 -- "no" --> P2
  P2 -- "yes" --> B17
  P2 -- "no" --> P3
  P3 -- "yes" --> B15
  P3 -- "no" --> P4
  P4 -- "yes" --> B16
  P4 -- "no" --> B14
  E4 --> P5
  P5 -- "yes" --> B19
  P5 -- "no" --> P6
  P6 -- "yes" --> B20
  P6 -- "no" --> P7
  P7 -- "yes" --> B22
  P7 -- "no" --> B21
```

```mermaid
flowchart TD
  E5(["session.follow"])
  P1{"request.activate === true && !signal.aborted && observation.header.origin !== 'subagent' && observation.source === 'prepared'<br/>vendor/dsh-harness/packages/api/session-controller/src/web/controller.ts:62"}
  P2{"request.assistantStream === true<br/>vendor/dsh-harness/packages/api/session-controller/src/web/controller.ts:38"}
  B23["B23 follow: passive opening"]
  B24["B24 follow: background activation"]
  B25["B25 follow: opening carries assistant frames"]
  E5 --> P1
  P1 -- "yes" --> B24
  P1 -- "no" --> P2
  P2 -- "yes" --> B25
  P2 -- "no" --> B23
```

## Invariants and traps

- Every Remote method of this unit, and of every other namespace, resolves its Session through one registered
  resource kind: an object carrying both `sessionId` and `address` is rejected (`vendor/dsh-harness/packages/api/session-controller/src/index.ts:100`), registered at `vendor/dsh-harness/packages/api/session-controller/src/index.ts:191`. A new request type whose first object parameter has an unrelated `address` field is read as a history address.
- `list`, `search`, and the `control` stream filter their own results through `ctx.remoteAccess.allows(...)`
  (`vendor/dsh-harness/packages/api/session-controller/src/index.ts:284`, `:298`, `:641`); every other endpoint relies on the resource resolver above. A new Remote method that returns Session data must add its own filter — nothing enforces it.
- `create` and `fork` are the only operations that publish an Agent directly; every other write path goes
  through `ApiSessionAgentController.resolve`, which returns a typed `ApiSessionAgentResult` rather than throwing
  (`vendor/dsh-harness/packages/api/session-controller/src/agent.ts:151`).
- Blankness is checked twice for a reused Session: on the observation
  (`vendor/dsh-harness/packages/api/session-controller/src/agent.ts:361`) and again inside `setup` under the
  acquired writer, which throws `ApiSessionStartedSinceObserved` and falls back to a minted Session
  (`vendor/dsh-harness/packages/api/session-controller/src/agent.ts:406`). Removing the second check lets a
  concurrent turn start inside a Session that is being reused.
- Prompt acceptance acknowledges insertion, not execution: `hasPromptRequest` is re-checked after asynchronous
  attachment preparation (`vendor/dsh-harness/packages/api/session-controller/src/commands.ts:363`) and again in
  the failure path (`vendor/dsh-harness/packages/api/session-controller/src/commands.ts:377`), and receipt
  recovery skips events below `session.inheritedEventCount` so a forked child does not re-accept its parent's
  `rpcId` (`vendor/dsh-harness/packages/api/session-controller/src/commands.ts:405`).
- `follow` ends its own opening observation lease on every arm
  (`vendor/dsh-harness/packages/api/session-controller/src/web/controller.ts:62-74`); activation continues on a
  lease taken by `observation.retain()` (`:64`). A consumer that keeps opening data alive past the opening must
  retain its own lease.
- The event listener must learn the opening cut before it consumes:
  `listener.setCursor(opening.cursor)` (`vendor/dsh-harness/packages/api/session-controller/src/web/controller.ts:53`)
  sets `nextExpectedSeq`, and `eventItem` throws `session event stream skipped seq N` when a notification is not
  the next seq (`vendor/dsh-harness/packages/api/session-controller/src/history/listener.ts:112`). Reordering the
  two makes a legitimate opening look like a gap.
- `projections` answers `null` for an absent Session
  (`vendor/dsh-harness/packages/api/session-controller/src/history/controller.ts:94`) but throws
  `session/projections-unavailable` when a projected observation carries no snapshot
  (`vendor/dsh-harness/packages/api/session-controller/src/history/controller.ts:236`). The two "no data" cases
  are deliberately different.
- `api-session/activity` is emitted only for a `user/message` whose source kind is `user`
  (`vendor/dsh-harness/packages/api/session-controller/src/index.ts:244`); a retry or a subagent-delivered
  message does not bump Session recency.
- A failed `workspace.attachSession` reports `session/workspace-attach-failed` **after** the Session already
  exists (`vendor/dsh-harness/packages/api/session-controller/src/commands.ts:151`), so repeating the same
  request adopts the Session instead of creating a second one.
- `listWorkSliceMs` (default `16`) is the only list-scheduling knob
  (`vendor/dsh-harness/packages/api/session-controller/src/index.ts:154`); `nativeOpen` overrides desktop-opener
  detection (`:186`). No other deployment-varying value is configurable here — the rest are protocol constants.
- A subscription never establishes existence: `observeEvent` and `observeProjections` acquire no observation
  and their `ready` frame carries no cursor
  (`vendor/dsh-harness/packages/api/session-controller/src/history/controller.ts:57`, `:111`); the cursor comes
  from `events` or from the `follow` opening.

## Verify

```sh
cd vendor/dsh-harness
pnpm vitest run packages/api/session-controller/tests/history-controller.host.spec.ts
pnpm vitest run packages/api/session-controller/tests/commands-create-fork.host.spec.ts
pnpm vitest run packages/api/session-controller/tests      # whole unit, host and client faces
pnpm run typecheck
```

Tests resolve workspace imports through `tsconfig` `paths`, so no `build:artifacts` run is required first.
These commands were not executed during this study (read-only pass).

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/api/session-controller/src/client/` | own import entry (`./client` in `package.json`, built from `tsconfig.client.json`): the `ctx.sessions` catalog and its browser `Session` objects, the Agent scope generations, the list and projection stores, the Host-wide control stream and one journal per opened Session, and the wire-event validator at `src/client/session-wire-event.ts` — the `src/client/contract/` files hold the outward `SessionFace` / `ISessions` / snapshot / event-window declarations, not validators; verified by round 2: `vendor/dsh-harness/packages/api/session-controller/src/client/AGENTS.md` | 2 |

`src/history/`, `src/state/`, and `src/web/` are module trees reached only through the Host controller; they own
no export entry point, so they are not separate units and their branches belong to the rows above.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/api/session-controller`
<!-- study:end -->
