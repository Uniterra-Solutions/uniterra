# @deepseek-ai/dsh-terminal

<!-- study:begin -->
## Scope

Callers get the `ctx.terminals` service: an in-process registry that mints opaque PTY session ids, publishes a session only after a registered backend's `spawn` resolves, fences every later operation to the exact `Agent` that opened it, and waits for the backend's process tree to be quiescent before an id disappears. This package owns identity, publication, authorization, the one-send-at-a-time reservation, and disposal; it owns no terminal mechanics. A session the caller can no longer see is a session whose backend `close()` already resolved, or one that failed with a `TerminalError` carrying a routable `code`. Sessions are process-local and vanish with the harness process.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `registerBackend` | `ctx.terminals.registerBackend({ type: 'shell', spawn })` → disposer | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:106` |
| exported fn `listBackends` | `ctx.terminals.listBackends()` | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:124` |
| exported fn `spawn` | `await ctx.terminals.spawn(agent, { type: 'shell', name: 'main' }, signal?)` | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:135` |
| exported fn `hasOwnerActivity` | `ctx.terminals.hasOwnerActivity(agent)` | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:212` |
| exported fn `startSend` | `ctx.terminals.startSend(agent, id, { text: 'ls', submit: true })` | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:224` |
| exported fn `read` | `ctx.terminals.read(agent, id, { count: 50 })` | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:244` |
| exported fn `signal` | `await ctx.terminals.signal(agent, id, 'SIGINT')` | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:255` |
| exported fn `kill` | `await ctx.terminals.kill(agent, id, 'model request')` | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:266` |
| exported fn `list` | `ctx.terminals.list(agent)` | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:289` |
| Cordis effect teardown | framework disposes the plugin → `disposeAll()` | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:98` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | published session (default of `spawn`) | resolves with `{ sessionId: 'pty-<n>', type, name?, pid?, status, motd }`; the id becomes visible to `list` and usable by every operation | `this.sessions.set(sessionId, record)` (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:175`) | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:175` | `spawn(owner, { type: 'stub', name: 'main', cwd: '/tmp' })` → `{ sessionId: 'pty-1', name: 'main', type: 'stub', pid: 123, motd: 'stub ready', status: { kind: 'running' } }` | the returned value is `this.snapshot(record, session.motd)` at `:176`; `name` and `pid` are omitted from the snapshot when absent (`:380`, `:382`) |
| `B02` | unknown backend type | rejects `TerminalError` code `NO_BACKEND`; nothing is spawned and `nextId` is not consumed | `backend === undefined` (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:140`) | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:140` | `spawn(owner, { type: 'missing' })` with a registered owner | owner liveness is checked first, so this needs a live owner |
| `B03` | owner not live | rejects `TerminalError` code `OWNER_NOT_LIVE`; when it fires after the backend resolved, that backend session is closed with reason `PTY spawn rolled back` | `this.ctx.get('agents')?.get(owner.id) === owner` (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:300`) | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:300` | `spawn(owner, { type: 'shell' })` where `owner` was never `ctx.agents.register`ed | thrown at `:304` before backend lookup and at `:163` after `backend.spawn`; cross: `@deepseek-ai/dsh-agent` owns the `agents` service |
| `B04` | duplicate session name | rejects `TerminalError` code `DUPLICATE_NAME`; the name reservation is released, so a retry after failure can reuse it | `record.owner === owner && record.name === name` (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:318`) | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:318` | second `spawn(owner, { type: 'stub', name: 'main' })` while `main` is open | an in-flight spawn reserves the name too: `reserved.has(name)` at `:322` raises the same code; names are owner-local |
| `B05` | caller cancellation preserved | rejects with the caller's exact `AbortSignal.reason`, not a wrapped or aggregated error | `signal?.throwIfAborted()` (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:192`) | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:192` | `aborted.abort(reason)` then `spawn(owner, { type: 'stub' }, aborted.signal)` → rejection `toBe(reason)` | also pre-checked at `:137` and post-setup at `:159`; `rollbackFailure !== undefined && signal?.aborted !== true` at `:197` is what suppresses the `AggregateError` for a caller abort |
| `B06` | backend cleanup failure retained | rejects `TerminalBackendCleanupError` (code `CLEANUP_FAILED`, `errors: [spawnError, cleanupError]`); `hasOwnerActivity(owner)` stays `true` until disposal consumes it, then disposal rejects `AggregateError` `failed to roll back unpublished PTY setup` | `error instanceof TerminalBackendCleanupError` (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:178`) | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:178` | backend `spawn` rejects with `new TerminalBackendCleanupError(setupErr, cleanupErr)` | retention is `if (cleanupFailure === undefined) this.removePendingSpawn(pending)` (`:342`); `hasOwnerActivity` reads that set at `:213`; the aggregated throw is `:364` |
| `B07` | service disposing | `spawn` rejects `TerminalError` code `SERVICE_DISPOSING`; a backend that already resolved is closed with reason `PTY spawn rolled back`; teardown itself closes every live session, clears backends and reservations, then awaits owner detachers | `this.disposing` (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:160`) | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:160` | owner disposal plus service disposal race while a backend `spawn` is still awaiting | pre-check is `this.disposing` at `:296`; teardown registry clearing is `:428`–`:433`; a cleanup failure rejects with `AggregateError failed to clean up PTY lifecycle` (`:401`) |
| `B08` | duplicate backend | `registerBackend` throws `TerminalError` code `DUPLICATE_BACKEND`; the existing registration is untouched | `this.backends.has(backend.type)` (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:108`) | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:108` | registering `{ type: 'stub' }` twice in one composition | an empty `backend.type` throws a plain `Error` `pty backend type must be non-empty` at `:107` — not routable by `code` |
| `B09` | backend registered (default of `registerBackend`) | returns a disposer; `listBackends()` gains the type in registration order, and the disposer removes the type only when the registry still holds this exact object | `this.backends.set(backend.type, backend)` executes (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:112`) | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:112` | `const dispose = ctx.terminals.registerBackend({ type: 'stub', spawn })` then `dispose()` → `listBackends()` no longer contains `stub` | identity check is `this.backends.get(backend.type) === backend` at `:114`, so disposing a superseded registration does not delete the replacement |
| `B10` | send refused | throws `TerminalError` synchronously: `SESSION_CLOSING` while a close is in flight, `SEND_ACTIVE` while another operation is unsettled; no operation is created | `record.closing !== undefined` (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:226`) | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:226` | two back-to-back `startSend(owner, id, { text: 'pwd', submit: true })` with no `await op.done` between them → `SEND_ACTIVE` | closing wins over active; the active fence is `record.active !== undefined` at `:227`; the same `record.closing !== undefined` at `:268` makes `kill` wait instead of throwing |
| `B11` | operation started (default of `startSend`) | returns the live `TerminalSendOperation` at once; `record.active` is reserved synchronously and cleared on both fulfilment and rejection, so the next send is accepted after `done` settles | `record.session.startSend(request)` returns an operation (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:228`) | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:228` | `startSend(owner, id, { text: 'echo hi', submit: true })`, then a second `startSend` after `await operation.done` succeeds | clearing is the two-armed `void operation.done.then(...)` at `:230`–`:233`; a rejected `done` still clears the reservation |
| `B12` | session fencing | `NO_SESSION` for an id the registry does not hold, `FOREIGN_SESSION` for an id another agent owns; both are `TerminalError` and nothing reaches the backend | `record === undefined` (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:370`) | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:370` | `read(foreign, created.sessionId)` → `FOREIGN_SESSION`; `read(owner, TerminalSessionId('pty-9'))` → `NO_SESSION` | the foreign check is `record.owner !== owner` at `:371`; shared by `startSend` (`:225`), `read` (`:245`), `signal` (`:256`), `kill` (`:267`) |
| `B13` | close owner | returns `false` when a close is already in flight (the caller awaits that same promise), `true` only after the backend's `close(reason)` resolved and the id was deleted; a rejecting close clears the fence and rethrows, leaving the id listed | `record.closing !== undefined` (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:268`) | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:268` | two concurrent `kill(owner, id)` calls → first `true`, second `false`; the id disappears from `list(owner)` only at `:276` | failure path is `record.closing = undefined` at `:279` before rethrow; default reason is `'model request'` (`:266`) |
| `B14` | backend read and signal (default of `read` / `signal`) | returns the backend's `TerminalReadResult` page or `TerminalSignalResult` `{ delivered: true, targetPgid }` unchanged; bounds, offsets and signal policy are the backend's | `this.expectOwned(owner, id).session.read(request)` (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:245`) | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:245` | `read(owner, id, { count: 50 })` → `{ text, totalLines, lineBegin, lineEnd, truncated }` | one-line delegation with no local branch; `signal` at `:256` is the same shape; allowed signal set is the type at `vendor/dsh-harness/packages/terminal/terminal/src/types.ts:21` |
| `B15` | owner-scoped list | returns snapshots of exactly that owner's sessions in publication order; another agent's sessions are absent, and unlike every id-naming operation this never throws for a foreign id | `record.owner === owner` (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:291`) | `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:291` | `list(foreign)` → `[]` while `list(owner)` → one snapshot | each call re-derives `status()` from the backend (`:383`); a session whose close is still in flight is still listed |

Excluded, because the caller cannot tell the difference: `spawnReservation.release` and `removePendingSpawn` guards (`vendor/dsh-harness/packages/terminal/terminal/src/index.ts:342`, `:350`) are reservation bookkeeping; `request.name.length === 0` (`:141`) is a plain `Error` with no `code`, so it shares B09's "unroutable reject" outcome; `snapshot`'s optional-field spreads (`:380`, `:382`) are recorded as a trap, not a branch; `listBackends` (`:124`) has one outcome.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.terminals.spawn(owner, request, signal?)"])
  P1{"signal?.throwIfAborted()<br/>vendor/dsh-harness/packages/terminal/terminal/src/index.ts:137"}
  P2{"this.ctx.get('agents')?.get(owner.id) === owner<br/>vendor/dsh-harness/packages/terminal/terminal/src/index.ts:300"}
  P3{"backend === undefined<br/>vendor/dsh-harness/packages/terminal/terminal/src/index.ts:140"}
  P4{"record.owner === owner && record.name === name<br/>vendor/dsh-harness/packages/terminal/terminal/src/index.ts:318"}
  E2(["backend.spawn({ sessionId, owner, type, name?, cwd?, signal })"])
  P5{"this.disposing<br/>vendor/dsh-harness/packages/terminal/terminal/src/index.ts:160"}
  P6{"error instanceof TerminalBackendCleanupError<br/>vendor/dsh-harness/packages/terminal/terminal/src/index.ts:178"}
  P7{"rollbackFailure !== undefined && signal?.aborted !== true<br/>vendor/dsh-harness/packages/terminal/terminal/src/index.ts:197"}
  B05["B05 caller abort preserved"]
  B03["B03 owner not live"]
  B02["B02 unknown backend type"]
  B04["B04 duplicate session name"]
  B07["B07 service disposing"]
  B06["B06 backend cleanup failure retained"]
  B01["B01 published session (default)"]
  X1["AggregateError 'PTY spawn and rollback both failed'"]
  X2["throw failure"]
  E1 --> P1
  P1 -- "aborted" --> B05
  P1 -- "no reason" --> P2
  P2 -- "false" --> B03
  P2 -- "true" --> P3
  P3 -- "true" --> B02
  P3 -- "false" --> P4
  P4 -- "matched" --> B04
  P4 -- "no match" --> E2
  E2 -- "rejected" --> P6
  P6 -- "true" --> B06
  P6 -- "false" --> P7
  P7 -- "true" --> X1
  P7 -- "false" --> X2
  E2 -- "resolved" --> P5
  P5 -- "true" --> B07
  P5 -- "false" --> B01
```

```mermaid
flowchart TD
  S1(["ctx.terminals.startSend(owner, id, request)"])
  S2(["ctx.terminals.kill(owner, id, reason?)"])
  S3(["ctx.terminals.read / signal(owner, id, ...)"])
  S4(["ctx.terminals.list(owner)"])
  S5(["ctx.terminals.registerBackend(backend)"])
  Q1{"record === undefined<br/>vendor/dsh-harness/packages/terminal/terminal/src/index.ts:370"}
  Q2{"record.closing !== undefined<br/>vendor/dsh-harness/packages/terminal/terminal/src/index.ts:226"}
  Q3{"record.active !== undefined<br/>vendor/dsh-harness/packages/terminal/terminal/src/index.ts:227"}
  Q4{"record.closing !== undefined<br/>vendor/dsh-harness/packages/terminal/terminal/src/index.ts:268"}
  Q5{"this.backends.has(backend.type)<br/>vendor/dsh-harness/packages/terminal/terminal/src/index.ts:108"}
  B12["B12 session fencing (NO_SESSION / FOREIGN_SESSION)"]
  B10["B10 send refused (SESSION_CLOSING / SEND_ACTIVE)"]
  B11["B11 operation started (default)"]
  B13["B13 close owner (false while in flight, true after quiescence)"]
  B14["B14 backend read and signal (default)"]
  B15["B15 owner-scoped list"]
  B08["B08 duplicate backend"]
  B09["B09 backend registered (default)"]
  R1(["record.owner === owner<br/>vendor/dsh-harness/packages/terminal/terminal/src/index.ts:291"])
  S1 --> Q1
  S2 --> Q1
  S3 --> Q1
  Q1 -- "true" --> B12
  Q1 -- "false" --> H(["id resolved to an owned record"])
  H --> Q2
  Q2 -- "true" --> B10
  Q2 -- "false" --> Q3
  Q3 -- "true" --> B10
  Q3 -- "false" --> B11
  H --> Q4
  Q4 -- "in flight" --> B13
  Q4 -- "free" --> B13
  H --> B14
  S4 --> R1
  R1 -- "matched" --> B15
  S5 --> Q5
  Q5 -- "true" --> B08
  Q5 -- "false" --> B09
```

## Invariants and traps

- Owner liveness is checked before the backend lookup: `this.ensureOwnerCleanup(owner)` at `vendor/dsh-harness/packages/terminal/terminal/src/index.ts:138` precedes `this.backends.get(request.type)` at `:139`, so an unregistered owner gets `OWNER_NOT_LIVE` even for a type that does not exist. Swapping those two lines changes the code a caller sees.
- Liveness requires the `agents` service. `this.ctx.get('agents')?.get(owner.id) === owner` (`:300`) is false when the composition mounts terminals without `@deepseek-ai/dsh-agent`, so every `spawn` fails `OWNER_NOT_LIVE` in that composition — not enforced, assumed by the type in `vendor/dsh-harness/packages/terminal/terminal/src/types.ts:43`.
- Publication is the last statement, not the first: the record is inserted at `:175` only after the disposing (`:160`) and liveness (`:163`) re-checks, and a rollback close uses the fixed reason `PTY spawn rolled back` (`:184`). A backend that mutates its session before that point is invisible to `list`.
- The send reservation is synchronous: `record.active = operation` at `:229` happens before the operation is returned, and both `done` arms clear it (`:230`–`:233`). Removing the rejection arm leaves a failed send permanently blocking the session.
- `kill` keeps the id listed until the backend's `close` resolves (`record.closing = closing` at `:273`, `this.sessions.delete(id)` at `:276`), and clears the fence before rethrowing on failure (`:279`). A caller that treats "not in `list`" as "process gone" is correct; "not in `sessions`" is the same statement.
- Cleanup-failure retention is deliberate: `if (cleanupFailure === undefined) this.removePendingSpawn(pending)` (`:342`) keeps `hasOwnerActivity` true after a `CLEANUP_FAILED` spawn so lifecycle policy can still fence the owner, and disposal then reports it through `AggregateError` (`:364`). Clearing it eagerly would silently drop a possibly-live process tree.
- Teardown clears registries in `finally` before running owner detachers (`:428`–`:433`), so a failing close still empties `backends`, `reservedNames` and `pendingSpawns`. A consumer that reuses the service after disposal sees `listBackends() === []`.
- Snapshots omit absent fields instead of emitting `undefined`: `name` (`:380`) and `pid` (`:382`). A client that reads `snapshot.name` must handle `undefined` as "unnamed", and a backend without `pid` must not be assumed dead.
- Two rejections are not `TerminalError` and carry no `code`: empty backend type (`:107`) and empty session name (`:141`). Routing code on `error.code` must handle the plain `Error` case.
- `hasOwnerActivity` scans every session on each call (`:213`–`:214`); it is a fence probe, not a cheap predicate, and is O(sessions) per invocation.

## Verify

```
# from the vendored repo root (vendor/dsh-harness)
pnpm exec vitest run packages/terminal/terminal/tests/service.spec.ts
pnpm run typecheck
```

The spec exercises ownership fencing, `NO_BACKEND`/`OWNER_NOT_LIVE`/`DUPLICATE_NAME`/`SEND_ACTIVE`, caller-abort identity, cleanup-failure retention, and owner/service disposal (`vendor/dsh-harness/packages/terminal/terminal/tests/service.spec.ts:140`, `:180`, `:226`, `:303`, `:350`).

## Nested package roots

None — this directory is a leaf; `src/index.ts`, `src/types.ts`, `src/error.ts`, and `tests/service.spec.ts` own every entry point. Sibling packages `vendor/dsh-harness/packages/terminal/terminal-bash/` and the tool package are separate units, not children of this one.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/terminal/terminal`
<!-- study:end -->
