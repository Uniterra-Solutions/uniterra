# session-controller client

<!-- study:begin -->
## Scope

`vendor/dsh-harness/packages/api/session-controller/src/client` is the browser half of
`@deepseek-ai/dsh-api-session-controller`, reached through the package's `./client` export and loaded as a Cordis
client plugin. It provides `ctx.sessions`: a local catalog of Host Sessions plus ownership of exact,
generation-tagged Session objects. A feature package names a Session id or a durable direct-parent subagent
address, retains it, and receives a `SessionFace` that forwards lifecycle verbs (prompt, cancel, rename,
command, queue edits, history paging) to the generated `ctx.remote` namespaces and publishes two uSES snapshots
— the Host list (`ctx.sessions.list`) and one `SessionSnapshot` plus one contiguous event window per Session.
The unit also owns the two transport streams that feed it: the Host-wide control snapshot stream (projection
frames) and one journal stream per opened Session (opening page, `follow`, assistant-stream frames). It stores
no durable Session state: list rows, projection values, and event windows are projections of Host responses,
reconciled against locally registered submission echoes and local reference counts.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis client plugin `apply` | `ctx.plugin(@deepseek-ai/dsh-api-session-controller/client)` (package `dsh.client.platform: "web"`) | `vendor/dsh-harness/packages/api/session-controller/src/client/index.ts:112` |
| `ctx.sessions.retain` | `ctx.sessions.retain(target, { source, signal? })` | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:301` |
| `ctx.sessions.create` | `ctx.sessions.create({ workspaceId?, cwd?, sessionId?, agentPreset? })` | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:450` |
| `ctx.sessions.fork` | `ctx.sessions.fork({ sessionId, atSeq?, increaseTitle?, onCreated?, allowMigration? })` | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:476` |
| `ctx.sessions.refreshProjections` | `ctx.sessions.refreshProjections(sessionId)` | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:364` |
| `binding.session.prompt` | `binding.session.prompt(content, mode, signal?, requestId?)` | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/session.ts:270` |
| `SessionEventStream` journal | `new SessionEventStream(remote, address, { publish, failed })`, then `open(HISTORY_PAGE_OPTIONS)` from `Session.open` | `vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:137` |

## Branches

The 15 rows below cover the seven entry points above. They are a subset of the ~4.6 kLOC under `src/client/`:
the other `ISessions` verbs (`using`, `retainInfo`, `subagentAddress`, `refresh`, `search`, `scope`, `scopeOf`,
`sessionOf`, `binding`), the other `SessionFace` verbs (`beginSubmission`, `readAttachment`, `updateQueue`,
`cancel`, `rename`, `command`, `loadOlder`, `consumeOlder`, `loadThrough`,
`vendor/dsh-harness/packages/api/session-controller/src/client/contract/session.ts:86-166`), the list merge and
removal decisions (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:395-459`,
`:684-700`), the assistant-stream fold
(`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/assistant-stream.ts:109-197`), the
wire-event validator (`vendor/dsh-harness/packages/api/session-controller/src/client/session-wire-event.ts:14-45`),
the control-frame and list-block kind switches
(`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:625`, `:664-677`), and the
exported `createSessionControlStream` / `createScope` / `MutableSessionEventSource` are **unstudied gaps, not
exclusions** — do not read their absence as "no branches there".

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | apply: start deferred | the five emitted `api-session/*` listeners are installed, but no control stream and no Host list/projection query runs; `handleConnected()` does not fire | `if (connection.generation.getSnapshot() === undefined) return` | `vendor/dsh-harness/packages/api/session-controller/src/client/index.ts:133` | boot the client while `connection.generation` is still empty: the eager `connected()` call returns at its first line | the same `connected` runs from the generation subscription (`vendor/dsh-harness/packages/api/session-controller/src/client/index.ts:139`) and once eagerly (`vendor/dsh-harness/packages/api/session-controller/src/client/index.ts:140`) |
| `B02` | apply: streams started | `handleConnected()` clears caches and re-pulls the list and known Sessions' projections, then the control stream is `restart()`ed and `start()`ed | `if (connection.generation.getSnapshot() === undefined) return` — false arm | `vendor/dsh-harness/packages/api/session-controller/src/client/index.ts:133` | `apply` with a live generation: `handleConnected()`, `control.restart()`, `control.start()` (`vendor/dsh-harness/packages/api/session-controller/src/client/index.ts:135-137`) | default; `accept` routes frames to `sessions.handleControlFrame` (`vendor/dsh-harness/packages/api/session-controller/src/client/index.ts:129`) while a terminal stream failure only reaches `console.error` (`vendor/dsh-harness/packages/api/session-controller/src/client/index.ts:130`); opened journals resume independently through the Gateway (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:734-736`) |
| `B03` | retain: unknown identity | throws `Error("sessions.retain: unknown session <id>")`; no scope, no reference, no history request | `if (typeof target === 'string' && !this.sessions.has(id) && !this.summaries.some(summary => summary.sessionId === id) && address === undefined)` | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:143` | `ctx.sessions.retain('session-missing', { source: 'gateway' })` with neither a catalogue row nor an address | the condition spans `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:143-146`, quoted as one line; an address target skips the guard entirely (`typeof target === 'string'`) |
| `B04` | retain: generation reused | a reference is returned synchronously, the shared `Session.open()` attempt is attached, and `retainInfo(id)` counts one more reference under `source` | `if (typeof target === 'string' && !this.sessions.has(id) && !this.summaries.some(summary => summary.sessionId === id) && address === undefined)` — false arm | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:143` | `ctx.sessions.retain(sessionId, { source: 'controllerOperation' })` on a Host-listed id | default; the first retain mints the scope and binds the Session's actx (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:563`, `:618-622`); a pre-aborted `signal` throws before any state changes (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:303`) |
| `B05` | create: created Session returned | the Host-returned id is merged as a blank list row, the list snapshot is republished, and the id is returned | `if (!result.ok) throw new SessionCreateError(result.error, opts.sessionId)` — false arm | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:457` | `ctx.sessions.create({ cwd: '/repo' })` | default; the row merge is `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:506-510`; a reused blank Session comes back under its own id (reuse is the Host's decision) |
| `B06` | create: failure, attach row still published | throws `SessionCreateError` carrying the requested id; when the Host error is `session/workspace-attach-failed`, a blank row for `error.details.sessionId` is merged first so the caller can retry attachment | `if (!result.ok) throw new SessionCreateError(result.error, opts.sessionId)` — true arm | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:457` | `ctx.sessions.create({ workspaceId })` answered with `session/workspace-attach-failed` plus `details.sessionId` | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:511-523`; the code read is `workspaceAttachSessionId` (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:856`, commented "Temporary source-plane bridge") |
| `B07` | fork: child title incremented | after the child is catalogued, a second `session.rename` renames it to the next title whose trailing number is unused by Host-listed titles; a rename failure throws `Error` while the child already exists | `if (sourceTitle !== undefined) {` | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:495` | `ctx.sessions.fork({ sessionId, increaseTitle: true })` where the source title is `Build (2)` → child renamed `Build (3)` | title read at `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:483-485`; taken titles at `:496-497`; `incrementedTitle` keeps ASCII or full-width parentheses (`:150-160`); failure at `:499` |
| `B08` | fork: plain child | the child id is returned under its own title; no rename RPC follows | `if (sourceTitle !== undefined) {` — false arm (`increaseTitle` omitted, or the source row carries no title) | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:495` | `ctx.sessions.fork({ sessionId })` | default; a failed fork throws `SessionForkError` earlier (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:491`) |
| `B09` | projections: sequenced values | the list snapshot's `projectionsBySession[id].values` is seeded from one whole-value block and its `state` becomes `ready` | `case 'sequenced':` | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:357` | `ctx.sessions.refreshProjections(id)` on an attached Session answering `{ kind: 'sequenced', asOfSeq: 120, values: { title: 'Fix build' } }` | default; seeded under higher-seq-wins (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/projection-store.ts:159-166`); a `null` result (absent Session) clears only when no frame landed meanwhile (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:366-369`) |
| `B10` | projections: migration-required | values are filled as cached-only rows and the snapshot `state` becomes `migration-required` until a later read or reconnect replaces it | `case 'migration-required':` | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:360` | the same call on a cold Session stored in a predecessor format | cached rows yield to every sequenced write (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/projection-store.ts:176-182`); the state string is set at `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:371` |
| `B11` | prompt: ordinary Session | `remote.session.prompt` carries the browser IANA zone; on success the echo is published and a blank Session flips to engaging; on failure `snapshot.promptError` is set and the identified echo retires | `if (this.address === undefined) {` | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/session.ts:282` | `binding.session.prompt([{ type: 'text', text: 'hi' }], 'queue')` | default; zone sampled per call (`vendor/dsh-harness/packages/api/session-controller/src/client/time-zone.ts:8-13`); identity is `requestId ?? randomUUID()` (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/session.ts:285`); failure path `:313-320` |
| `B12` | prompt: addressed Session | routed to `remote.subagents.prompt({ childSessionId, delivery: mode, … })` and mapped to `{ accepted: true }`; a `file` part short-circuits locally with `subagent/attachment-invalid` and reason `SUBAGENT_FILE_UNSUPPORTED` | `if (this.address === undefined) {` — false arm | `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/session.ts:282` | `sessions.sessionOf(childCtx)?.prompt([{ type: 'file', attachment }], 'queue')` | file gate `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/session.ts:291-299`; forward `:304-311` |
| `B13` | follow: opening page | one `opened` frame with cursor, records, `hasMore`, projections baseline, and assistant-stream baseline; the Session installs the window and seeds projections | `if (frame.type === 'snapshot') {` | `vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:185` | `binding.session.open()` on a retained Session that has history | default; the opening asks `activate: true` and `assistantStream: true` (`vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:181-182`) for up to 500 messages and a 50-message Turn window (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/session.ts:52-54`) |
| `B14` | follow: opted-in baseline missing | the opening is refused with `RemoteError('gateway/internal')`; no `opened` frame, and the Session lands in `openState: "error"` | `if (frame.assistantStream === undefined) {` | `vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:187` | Host answers a `follow` that requested `assistantStream: true` without that baseline | thrown at `vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:188-192`; the Session folds a `RemoteFailure` into `openState: "error"` (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/session.ts:723-728`) |
| `B15` | follow: assistant revision gap | the frame is not published and is classified as a carrier failure, so the physical stream reconnects and the journal repairs from its cursor instead of showing a divergent transient row | `if (frame.frame.revision !== expected) {` | `vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:209` | opening baseline revision 4, next assistant frame revision 6 | `expected = (assistantRevision ?? 0) + 1` (`vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:208`); cross: `@deepseek-ai/dsh-api-gateway/client` owns carrier recovery |

## Selection paths

```mermaid
flowchart TD
  E1(["apply: client plugin"])
  E2(["ctx.sessions.retain"])
  E3(["ctx.sessions.create"])
  E4(["ctx.sessions.fork"])
  E5(["ctx.sessions.refreshProjections"])
  E6(["binding.session.prompt"])
  E7(["SessionEventStream.open / follow"])
  P1{"connection.generation.getSnapshot() === undefined<br/>vendor/dsh-harness/packages/api/session-controller/src/client/index.ts:133"}
  P2{"typeof target === 'string' && !this.sessions.has(id) && !this.summaries.some(summary => summary.sessionId === id) && address === undefined<br/>vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:143"}
  P3{"if (!result.ok) throw new SessionCreateError(result.error, opts.sessionId)<br/>vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:457"}
  P4{"if (sourceTitle !== undefined) {<br/>vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:495"}
  P5{"value.kind<br/>vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:356"}
  P6{"if (this.address === undefined) {<br/>vendor/dsh-harness/packages/api/session-controller/src/client/sessions/session.ts:282"}
  P7{"if (frame.type === 'snapshot') {<br/>vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:185"}
  P8{"if (frame.assistantStream === undefined) {<br/>vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:187"}
  P9{"if (frame.frame.revision !== expected) {<br/>vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:209"}
  B01["B01 apply: start deferred"]
  B02["B02 apply: streams started"]
  B03["B03 retain: unknown identity"]
  B04["B04 retain: generation reused"]
  B05["B05 create: created Session returned"]
  B06["B06 create: failure, attach row published"]
  B07["B07 fork: child title incremented"]
  B08["B08 fork: plain child"]
  B09["B09 projections: sequenced values"]
  B10["B10 projections: migration-required"]
  B11["B11 prompt: ordinary Session"]
  B12["B12 prompt: addressed Session"]
  B13["B13 follow: opening page"]
  B14["B14 follow: opted-in baseline missing"]
  B15["B15 follow: assistant revision gap"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> B02
  E2 --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> B04
  E3 --> P3
  P3 -- "true" --> B06
  P3 -- "false" --> B05
  E4 --> P4
  P4 -- "yes" --> B07
  P4 -- "no" --> B08
  E5 --> P5
  P5 -- "sequenced" --> B09
  P5 -- "migration-required" --> B10
  E6 --> P6
  P6 -- "yes" --> B11
  P6 -- "no" --> B12
  E7 --> P7
  P7 -- "yes" --> P8
  P8 -- "yes" --> B14
  P8 -- "no" --> B13
  P7 -- "no" --> P9
  P9 -- "yes" --> B15
```

## Invariants and traps

- Projection rows are ordered twice — by seq among `sequenced` rows and by kind against `cached` rows: a
  `sequenced` write drops on `seq <= row.seq`, a `cached` write never overwrites one, and a follow baseline
  deletes every cached row, seeds its own keys, and clears keys it omitted unless a newer frame superseded the
  cut — `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/projection-store.ts:163`,
  `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/projection-store.ts:178`,
  `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/projection-store.ts:194-212`.
- Reconnect invalidates projection values before re-reading: `handleConnected` clears every store, aborts
  in-flight projection reads, then refreshes the list and every known parent
  (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:738`,
  `vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:747-750`). A control
  baseline that arrives before `connection/reset` is why `connected()` calls `handleConnected()` before
  `control.restart()` (`vendor/dsh-harness/packages/api/session-controller/src/client/index.ts:134-136`).
- Blankness only lowers: a list mutation takes `blank: existing.blank && mutation.summary.blank`
  (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:814`), a running flip
  clears it (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:840`), and a
  Session refuses to re-blank after a prompt attempt or while running
  (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/session.ts:663`). A stale
  `blank: true` row must never re-hide a Session the user already sent to.
- A reference's lifetime is per source and the last release tears the generation down
  (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:569-579`); a cancelled
  waiter rejects only its own `ready` while the shared opening continues
  (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:185-196`). `sessionOf`
  compares the scope generation identity, not just the session id, so an event from a replaced generation
  resolves `undefined` (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:548`).
- Prompt acceptance is published in one place, `acceptPrompt`
  (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/session.ts:333-345`). The
  first-prompt marker is set before the first await
  (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/session.ts:279-280`) and reset on
  rejection (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/session.ts:315`), so a
  rejected first prompt leaves the Session blank and workspace-reusable; the echo placement is fixed at
  `beginSubmission` from `this.running`
  (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/session.ts:245`) and never
  recomputed.
- Every history and follow record passes `assertSessionWireEvent` before entering the window
  (`vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:186`,
  `vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:234`). The validator whitelists
  the envelope keys `type`, `seq`, `time`, `data`, `ignorable`, `surfaceOp`, `sourceEventSeqs` and rejects any
  other key (`vendor/dsh-harness/packages/api/session-controller/src/client/session-wire-event.ts:20-33`);
  adding a wire field without updating it fails every page and follow read. Range membership and source
  existence stay Host-owned (`vendor/dsh-harness/packages/api/session-controller/src/client/session-wire-event.ts:8-10`).
- Journal contiguity is enforced locally: entries compare by `left - right`, live entries must satisfy
  `right === left + 1`, and `emptyCursor` is `-1`
  (`vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:156-162`). The assistant revision
  sequence starts at the opening baseline's `revision`
  (`vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:207-215`).
- Paging and repair diverge on purpose: `readPage` calls the deprecated `session.page` alias and throws
  `result.error` (`vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:229-235`), while
  `repairRequest` resends only `maxMessages` and `turnWindow`
  (`vendor/dsh-harness/packages/api/session-controller/src/client/transport.ts:239-246`) because
  `throughSeq`/`beforeSeq` belong to the journal stream's cursor algebra.
- `prompt` can throw instead of returning a `RemoteResult`: `resolvedClientTimeZone()` throws when `Intl` yields
  no zone (`vendor/dsh-harness/packages/api/session-controller/src/client/time-zone.ts:9-12`), and `retain`
  throws on a pre-aborted signal before touching state
  (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:303`).
- The `agent` Typert client resource is identity-by-scope: `identity` reads
  `sessions.sessionOf(candidate)?.sessionId` and `resolve` retains a `gateway` reference released on owned-value
  disposal (`vendor/dsh-harness/packages/api/session-controller/src/client/index.ts:141-147`);
  `reference.binding` throws once that reference is released
  (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/service.ts:212-214`).
- `workspaceAttachSessionId` is labelled a "Temporary source-plane bridge" and reads `error.details.sessionId`
  (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/manager.ts:854-857`): if the Host
  stops sending that detail, `create`'s attach-failure row silently disappears.
- `flattenLineage` never drops a row: an orphan degrades to root level and a cycle logs then emits its members
  as roots (`vendor/dsh-harness/packages/api/session-controller/src/client/sessions/lineage.ts:64-95`).

## Verify

```sh
cd vendor/dsh-harness
pnpm vitest run packages/api/session-controller/tests/transport.client.spec.ts
pnpm vitest run packages/api/session-controller/tests/manager.client.spec.ts
pnpm vitest run packages/api/session-controller/tests/sessions-service.client.spec.ts
pnpm vitest run 'packages/api/session-controller/tests/*.client.spec.ts'
pnpm run typecheck
```

Tests resolve workspace imports through `tsconfig` `paths`, so no `build:artifacts` run is required first.
These commands were not executed during this study (read-only pass).

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` There is no `package.json` or `tsconfig`
below `src/client/`; `sessions/` and `contract/` are module trees reached only through `client/index.ts`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `2` for `vendor/dsh-harness/packages/api/session-controller`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/api/session-controller/src/client`
<!-- study:end -->
