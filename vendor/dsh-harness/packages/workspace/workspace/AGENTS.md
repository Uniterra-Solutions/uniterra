# @deepseek-ai/dsh-workspace

<!-- study:begin -->
## Scope

The workspace entity registry: a Cordis service (`ctx.workspaceRegistry`) that owns durable workspace records — a stable uuid, one canonical directory (`fs.realpath` of the path at create), a display title, an ordered session account — plus the two registry-global session sets (archive, pin) and the two admission questions (`workspace/session-activity` for whether a session may be archived, `workspace/session-stop` to stop its work). On first start it also bootstraps records from existing session history, grouping sessions by the canonical `cwd` in their stored headers. Nothing here reaches a model request: the package registers no tool, injects no prompt, and writes no session event (`vendor/dsh-harness/packages/workspace/workspace/README.md:153`).

Also exported, documented under `Invariants and traps` rather than tabled: the read projections `get` (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:298`), `list` (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:308`), `resolveByPath` (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:524`); the `Workspace` methods `setTitle` (`vendor/dsh-harness/packages/workspace/workspace/src/entity.ts:106`), `insertSessionBefore` (`vendor/dsh-harness/packages/workspace/workspace/src/entity.ts:152`), `detachSession` (`vendor/dsh-harness/packages/workspace/workspace/src/entity.ts:175`), `status` (`vendor/dsh-harness/packages/workspace/workspace/src/entity.ts:181`); and `realpathNormalize` (`vendor/dsh-harness/packages/workspace/workspace/src/paths.ts:52`), `workspaceRecord` (`vendor/dsh-harness/packages/workspace/workspace/src/spec.ts:24`), `workspaceDomainState` (`vendor/dsh-harness/packages/workspace/workspace/src/spec.ts:57`), `workspaceDomainSpec` (`vendor/dsh-harness/packages/workspace/workspace/src/spec.ts:76`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Exported service `WorkspaceRegistry` (default export) | `ctx.plugin(WorkspaceRegistry)`, then `ctx.workspaceRegistry` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:186` |
| `create(path, title?)` | `await ctx.workspaceRegistry.create('/abs/dir', 'Title')` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:254` |
| `initializeDefault(resolveDirectory)` | `await ctx.workspaceRegistry.initializeDefault(async () => '/abs/dir')` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:274` |
| `delete(id)` | `await ctx.workspaceRegistry.delete(WorkspaceId(id))` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:326` |
| `insertBefore(id, beforeId?)` | `await ctx.workspaceRegistry.insertBefore(a, b)` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:337` |
| `archiveSession(sessionId, options?)` | `await ctx.workspaceRegistry.archiveSession(id, { stopActivity: true })` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:381` |
| `unarchiveSession(sessionId)` / `unpinSession(sessionId)` | `await ctx.workspaceRegistry.unarchiveSession(id)` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:420` |
| `pinSession(sessionId)` | `await ctx.workspaceRegistry.pinSession(id)` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:450` |
| `Workspace.attachSession(sessionId)` | `await workspace.attachSession(sessionId)` | `vendor/dsh-harness/packages/workspace/workspace/src/entity.ts:110` |
| `Workspace.sessionIds` (read projection) | `workspace.sessionIds` | `vendor/dsh-harness/packages/workspace/workspace/src/entity.ts:102` |
| Events for composing providers | `ctx.on('workspace/session-activity', (request, next) => …)`; also `workspace/session-stop`, `workspace/session-archived`, `workspace/session-unarchiving` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:129` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | create registers a new workspace | a durable record is written and its id prepended to the registry order; `initialized` becomes `true` | `(await stat(canonical)).isDirectory()` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:256` | `create('/abs/newdir')` for a directory no workspace owns | default arm: the fall-through of the reuse scan, which returns early on a match (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:534`). Prepends at `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:582`, writes the pending marker first at `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:553` |
| `B02` | create reuses an existing workspace | the existing entity is returned, its title is unchanged, nothing is written | `entity.path === canonical` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:534` | `create('/abs/dir')` twice with the same canonical path | cross: uniqueness is `fs.realpath` string equality, so a symlink to an owned directory returns that owner (`vendor/dsh-harness/packages/workspace/workspace/src/paths.ts:52`) |
| `B03` | create rejects a non-directory | `Error("cannot create a workspace at '<canonical>': path is not a directory")` | `!(await stat(canonical)).isDirectory()` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:256` | `create('/abs/somefile.txt')` | a relative or unqualified path rejects earlier as `TypeError` (`vendor/dsh-harness/packages/workspace/workspace/src/paths.ts:53`); a nonexistent one propagates `realpath`'s `ENOENT` (`vendor/dsh-harness/packages/workspace/workspace/src/paths.ts:56`) |
| `B04` | initializeDefault returns the recorded default | the first-use entity is returned without running the resolver or writing | `state.defaultWorkspaceId !== undefined` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:277` | the second and every later `initializeDefault` call in a profile's life | default arm for repeat calls. The first-use arm creates missing directories (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:285`), titles from the requested segment (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:289`) and stamps `defaultWorkspaceId` through `firstUse` (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:581`) |
| `B05` | initializeDefault is ineligible | resolves `undefined`, runs no resolver, creates no directory | `state.workspaceIds.length > 0 \|\| state.archivedSessionIds.length > 0` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:280` | startup where the registry already holds one workspace | the quoted guard continues at `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:281` with `\|\| sessions.list().length > 0 \|\| (await this.listStoredHeaders()).length > 0`; re-checked after directory resolution (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:288`) |
| `B06` | delete ignores an unknown id | resolves `false`, no write, no event | `entity === undefined` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:609` | `delete(WorkspaceId('gone'))` after a restart | default arm of `delete`. A known id writes order before the table row (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:617`), republishes the entity when the row delete fails (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:625`), and keeps the pending marker only for a failed marker clear (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:646`) |
| `B07` | insertBefore appends or reorders | the complete committed order is returned; no anchor lands the id last, an anchor lands it immediately before | `beforeId === undefined ? without.length : without.indexOf(beforeId)` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:346` | `insertBefore(a)` appends; `insertBefore(a, b)` puts `a` before `b` | default arm of `insertBefore` (no anchor). `beforeId === id` returns the current order unchanged (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:344`); an already-correct order writes nothing (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:348`) |
| `B08` | insertBefore rejects an unaccounted id | `WorkspaceOrderInvalidError("cannot reorder unknown workspace '<id>'")`, no write | `!state.workspaceIds.includes(id)` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:340` | `insertBefore(WorkspaceId('gone'), live)` | the anchor is checked the same way one line down and throws with the anchor id (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:341`) |
| `B09` | archive admission asks the providers | with `options` omitted the activity waterfall is asked once: a non-empty answer throws `WorkspaceActiveSessionError` (one entry per family) before any write, an empty answer writes the archive | `options.stopActivity !== true` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:389` | `archiveSession(id)` while a turn runs → rejection naming `turn` | default arm: `options: ArchiveSessionOptions = {}` (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:381`), so the gate runs unless `stopActivity` is asked. The innermost callback returns `[]` (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:391`) and the refusal predicate is `activity.length > 0` (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:393`); an already-archived id returns earlier (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:385`) |
| `B10` | archiveSession rejects an unknown session | `WorkspaceUnknownSessionError`; a failing persistence listing propagates as itself, never as this error | `!(await this.sessionKnown(sessionId))` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:386` | `archiveSession(id)` for an id that was never persisted | only a definite miss throws: the probe lists stored headers (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:856`) and the contract is documented at `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:492` |
| `B11` | archive with stopActivity | the archive set is durable first, then providers are asked to stop; a rejecting provider is logged and the archive stays; resolution waits for stop requests and follow-up admission | `options.stopActivity === true` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:401` | `archiveSession(id, { stopActivity: true })` while a turn runs | no activity check on this arm; the durable set is what a provider's own pre-step gate reads. Provider failures are logged per `AggregateError` member (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:510`), follow-up admission failure at `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:404` |
| `B12` | unarchive / unpin a non-member | resolves without writing; for a member, unarchive dispatches `workspace/session-unarchiving` first and a rejection retains the archived state | `!state.archivedSessionIds.includes(sessionId)` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:425` | `unarchiveSession(id)` for an id that is not archived | default arm of both entry points; the unpin analogue is `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:482`. No existence probe runs, because removing an id cannot introduce an unknown one |
| `B13` | pinSession refuses an archived session | `WorkspaceArchivedSessionPinError("cannot pin session '<id>': the session is archived")`, no write | `this.requireState().archivedSessionIds.includes(sessionId)` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:455` | `pinSession(id)` after that session was archived | an already-pinned id returns before both checks (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:454`); this check precedes the existence check (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:458`) |
| `B14` | attachSession rejects a foreign cwd | `Error("cannot attach session '<id>' to workspace '<path>': its cwd resolves to '<cwd>'")`, no write | `cwd !== this.record.path` | `vendor/dsh-harness/packages/workspace/workspace/src/entity.ts:139` | attach a session whose `cwd` is `/abs/other` | sibling rejects on the same path: header has no `cwd` (`vendor/dsh-harness/packages/workspace/workspace/src/entity.ts:117`), `cwd` does not resolve (`vendor/dsh-harness/packages/workspace/workspace/src/entity.ts:124`), not a directory (`vendor/dsh-harness/packages/workspace/workspace/src/entity.ts:133`). An already-accounted id skips validation (`vendor/dsh-harness/packages/workspace/workspace/src/entity.ts:115`) |
| `B15` | sessionIds projection filters candidates | an id is returned only when its canonical cwd equals the workspace path, or its cwd is missing-but-fully-qualified; other ids are absent while the durable record keeps them until a mutation prunes | `this.sessionPaths.get(id) === path \|\| this.missingSessionPaths.has(id)` | `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:201` | a listing where one session's directory was deleted (still listed) and another's cwd now canonicalizes elsewhere (dropped) | projection site `vendor/dsh-harness/packages/workspace/workspace/src/entity.ts:103`; the missing set is filled only for an `ENOENT` on a fully qualified cwd (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:846`), every other failure lands in `invalidSessionPaths` (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:850`) and is dropped |

Excluded, because no caller-visible field differs: `reportFilteredCandidates` only logs the ids it drops from a projection (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:866`); `recoverPendingMutation`'s return when no marker is stored (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:661`); `requireTable`/`requireState` raise only before `Service.init` resolves (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:901`, `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:906`); the startup header-index preload at `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:228` selects a load path, not a result.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.workspaceRegistry.create(path)"])
  A1{"!(await stat(canonical)).isDirectory()<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:256"}
  R1{"entity.path === canonical<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:534"}
  B03["B03 create rejects a non-directory"]
  B02["B02 create reuses an existing workspace"]
  B01["B01 create registers a new workspace"]

  E2(["ctx.workspaceRegistry.initializeDefault(resolveDirectory)"])
  D1{"state.defaultWorkspaceId !== undefined<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:277"}
  D2{"state.workspaceIds.length > 0 || state.archivedSessionIds.length > 0<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:280"}
  B04["B04 initializeDefault returns the recorded default"]
  B05["B05 initializeDefault is ineligible"]
  N1["first-use arm: mkdir recursive, createCanonical(firstUse)<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:285"]

  E3(["ctx.workspaceRegistry.delete(id)"])
  K1{"entity === undefined<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:609"}
  B06["B06 delete ignores an unknown id"]
  N2["order written, then table row deleted, rollback on failure<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:617"]

  E4(["ctx.workspaceRegistry.insertBefore(id, beforeId?)"])
  O1{"!state.workspaceIds.includes(id)<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:340"}
  B08["B08 insertBefore rejects an unaccounted id"]
  B07["B07 insertBefore appends or reorders"]

  E1 --> A1
  A1 -- "yes" --> B03
  A1 -- "no" --> R1
  R1 -- "yes" --> B02
  R1 -- "no" --> B01
  E2 --> D1
  D1 -- "yes" --> B04
  D1 -- "no" --> D2
  D2 -- "yes" --> B05
  D2 -- "no" --> N1
  E3 --> K1
  K1 -- "yes" --> B06
  K1 -- "no" --> N2
  E4 --> O1
  O1 -- "yes" --> B08
  O1 -- "no" --> B07
```

```mermaid
flowchart TD
  E5(["ctx.workspaceRegistry.archiveSession(sessionId, options?)"])
  S1{"!state.archivedSessionIds.includes(sessionId)<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:385"}
  S2{"!(await this.sessionKnown(sessionId))<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:386"}
  S3{"options.stopActivity !== true<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:389"}
  S4{"options.stopActivity === true<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:401"}
  S0["already archived: resolve without write<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:385"]
  B10["B10 archiveSession rejects an unknown session"]
  B09["B09 archive admission asks the providers"]
  W1["archivedSessionIds appended, pin dropped<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:396"]
  B11["B11 archive with stopActivity"]

  E6(["ctx.workspaceRegistry.unarchiveSession / unpinSession"])
  U1{"!state.archivedSessionIds.includes(sessionId)<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:425"}
  B12["B12 unarchive / unpin a non-member"]

  E7(["ctx.workspaceRegistry.pinSession(sessionId)"])
  P1{"this.requireState().archivedSessionIds.includes(sessionId)<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:455"}
  B13["B13 pinSession refuses an archived session"]

  E8(["workspace.attachSession(sessionId)"])
  C1{"cwd !== this.record.path<br/>vendor/dsh-harness/packages/workspace/workspace/src/entity.ts:139"}
  B14["B14 attachSession rejects a foreign cwd"]

  E9(["workspace.sessionIds"])
  V1{"this.sessionPaths.get(id) === path || this.missingSessionPaths.has(id)<br/>vendor/dsh-harness/packages/workspace/workspace/src/index.ts:201"}
  B15["B15 sessionIds projection filters candidates"]

  E5 --> S1
  S1 -- "yes" --> S0
  S1 -- "no" --> S2
  S2 -- "yes" --> B10
  S2 -- "no" --> S3
  S3 -- "yes" --> B09
  S3 -- "no" --> W1
  W1 --> S4
  S4 -- "yes" --> B11
  E6 --> U1
  U1 -- "yes" --> B12
  E7 --> P1
  P1 -- "yes" --> B13
  E8 --> C1
  C1 -- "yes" --> B14
  E9 --> V1
  V1 -- "no" --> B15
```

## Invariants and traps

- Every mutation runs on one promise chain: `enqueueOperation` begins each operation with `recoverPendingMutation` and chains on `operationTail`, which is what makes the check-then-write pairs in archive, unarchive and pin race-free — enforced at `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:916`. Dropping the recheck would let a create overwrite a committed delete's pending marker.
- Every accepted `Workspace` mutation prunes candidates that fail `candidateMatches` and stamps `updatedAt`; a fn returning the record verbatim aborts the write through the internal sentinel, so a no-op attach or detach emits no domain change — enforced at `vendor/dsh-harness/packages/workspace/workspace/src/entity.ts:211`. A read (`sessionIds`) never prunes; dropping an id is a write.
- `initialized` distinguishes a valid empty registry from one still needing the history bootstrap (`vendor/dsh-harness/packages/workspace/workspace/src/spec.ts:58`): a create that omits `initialized: true` (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:580`) makes the next startup rebuild the order from session history (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:224`).
- Bootstrap rewrites `workspaceIds` sorted by each path's newest session, then prior rank, then id (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:739`), and writes `initialized: false` before `true` (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:750`, `vendor/dsh-harness/packages/workspace/workspace/src/index.ts:758`) so a crash mid-bootstrap re-runs it.
- One-owner invariants are enforced at startup, not at write time: no repeated id, no order entry without a table row, no orphan row once initialized, no path or session claimed by two workspaces — each fails the service (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:766`).
- `archivedSessionIds` and `pinnedSessionIds` are registry-global and never participate in the one-owner accounting: an archived session keeps its `sessionIds` slot so unarchive restores its position, and archiving clears the pin in the same write (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:399`, `vendor/dsh-harness/packages/workspace/workspace/src/spec.ts:48`).
- `realpathNormalize` is the ONE uniqueness canon (`vendor/dsh-harness/packages/workspace/workspace/src/paths.ts:41`): paths are stored canonicalized and compared by string equality, so a symlink to an owned directory collides instead of creating a second record. `create` titles from the requested segment rather than the canonical one, so a symlinked path keeps the requested name (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:289`).
- `delete` removes only the registration: the directory and every session log stay (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:319`). A failed row delete republishes the entity (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:625`); a failed marker clear after a committed row delete keeps the marker for startup recovery and still succeeds (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:641`).
- `Workspace.status()` never mutates the record: any `stat` failure — `ENOENT`, dangling parent, permission loss — yields `'missing-dir'`, and the stored path is never rewritten (`vendor/dsh-harness/packages/workspace/workspace/src/entity.ts:184`).
- A fully qualified cwd whose resolution fails with `ENOENT` is a preserved member, not an invalid one — the only reason a dangling-symlink session survives in `sessionIds` (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:846`). The check is keyed on `error.code === 'ENOENT'`, never on the message.
- `WorkspaceRegistry.inject = ['storageDomain', 'sessionPersistence']` (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:187`): the persistence dependency is mandatory so an unavailable peer is never mistaken for an empty history and the `initialized` marker never commits over it. The `sessions` store stays optional through `ctx.get('sessions')` (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:278`).
- Not enforced: nothing rejects a `WorkspaceId` string that was never registered. `get` returns `undefined` and a mutation that names it throws or no-ops, but the brand is compile-time only (`vendor/dsh-harness/packages/workspace/workspace/src/types.ts:16`).
- Logging-only, hence no row: startup filtering of stale candidates (`vendor/dsh-harness/packages/workspace/workspace/src/index.ts:866`).

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/workspace/workspace/tests/workspace.spec.ts
pnpm run typecheck
```

Cheapest citation check first: `sed -n '256p;277p;340p;346p;386p;389p;401p;455p' packages/workspace/workspace/src/index.ts` and `sed -n '139p' packages/workspace/workspace/src/entity.ts`. The suite uses the in-memory storage backend, so it runs without `DEEPSEEK_API_KEY`; this study ran no command and built nothing.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The registry's collaborators (`@deepseek-ai/dsh-storage-domain`, `@deepseek-ai/dsh-session-persistence`, `@deepseek-ai/dsh-session`) are peer packages outside this unit and own their own rows.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/workspace/workspace`
<!-- study:end -->
