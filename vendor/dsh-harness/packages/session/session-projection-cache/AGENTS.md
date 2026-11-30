# @deepseek-ai/dsh-session-projection-cache (`packages/session/session-projection-cache`)

<!-- study:begin -->
## Scope

`ctx.sessionProjectionCache` keeps one durable projection-checkpoint record per Session on the
`session_projcache` storage domain, and serves it back to callers that must not read a session log: the
listing face returns a cached block for a stored header, the fold faces seed a cold or reopening Session from
a matching record, and a throttled write-behind plus three mandatory points keep records roughly current. The
log is the authority and the cache is a fold shortcut — every read refuses a record it cannot bind to the
caller's log lifecycle, and every background write is fail-soft. Consumers are the Session list/history
controllers, `dsh-session-query`'s observation path, `dsh-context-session-reference`, and
`experimental/worktree`'s archive lookup.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| listing read (zero-I/O) | `ctx.sessionProjectionCache.cachedSnapshot(meta, keys?)` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:162` |
| listing hint across a format edge | `ctx.sessionProjectionCache.cachedPredecessorTitle(meta)` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:187` |
| prepare-existing hydration | `ctx.sessionProjectionCache.hydratePrepared(session, events)` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:223` |
| cold fold from a supplied log | `ctx.sessionProjectionCache.coldSnapshot(meta, inheritedEventCount, events)` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:288` |
| durable checkpoint write | `await ctx.sessionProjectionCache.write(session)` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:257` |
| session event `session/event` | the plugin's own listener (write-behind throttle) | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:316` |
| session event `session/created` | the plugin's own listener (mandatory point) | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:338` |
| session event `session/disposed` | the plugin's own listener (final mandatory point) | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:346` |
| domain spec | `projectionCacheDomainSpec` (opened in `Service.init`) | `vendor/dsh-harness/packages/session/session-projection-cache/src/spec.ts:100` |
| plugin lifecycle | `Service.init` opens the domain, registers domain-close and timer disposers | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:118` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | cached block served (default) | `{ asOfSeq, values }`: one whole `view` per registered client-visible key whose row `ver` matches and whose `stateSchema` parses; `asOfSeq` is the lowest served row `seq` | `stored.formatVersion === expected.formatVersion` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:448` | `cachedSnapshot(header)` after a `turn/end` write returns `{ asOfSeq: 1, values: { title: '…' } }` | `currentLifecycleMatches` also compares `createdAt`, `cwd`, `isSeeded` (`vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:467-469`); an absent `header.cwd` is left off the identity (`:410`), so both sides compare `undefined` |
| `B02` | unrelated or absent record | `undefined` — the caller must fold the log; an id reused by another lifecycle never seeds state | `record === undefined \|\| !currentLifecycleMatches(record.identity, expected)` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:168` | a record written under the same id at `formatVersion: SESSION_FORMAT_VERSION - 1` | absent record takes the same arm; a schema-invalid document already reads as absent through the domain's `invalidRecords: 'backup-and-skip'` (`vendor/dsh-harness/packages/session/session-projection-cache/src/spec.ts:104`) |
| `B03` | predecessor title hint | block whose `values` holds only `title` (`PREDECESSOR_TITLE_KEY`) with `asOfSeq` = that title row's `seq` | `stored.formatVersion === undefined` (`vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:457`) or `stored.formatVersion < expected.formatVersion` (`vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:458`) | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:457` | stored record at Session format N-1 with a matching lifecycle → `cachedPredecessorTitle(header).values` is `{ title }` | the key set is hardcoded to one key (`:191`); the current `title` unit's own `ver` and `stateSchema` still gate the row (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:678`); `lifecycleIdentityMatches` also required (`:459`) |
| `B04` | predecessor hint refused (default) | `undefined` — a current or newer format record yields no hint here; a current record is served by `B01` instead | `record === undefined \|\| !predecessorIdentityMatches(record.identity, expected)` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:190` | `cachedPredecessorTitle(header)` for a session whose record was written at the current format | default for a warm cache; a record with no `formatVersion` counts as a predecessor and takes `B03` |
| `B05` | hydration seeded from the record | values at the `events` cut, each unit seeded from its row and folded only over events after that row's `seq`; no checkpoint written | `identityMatches(record.identity, expected) ? record : undefined` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:140` | reopening a Session whose record carries the same `inheritedEventCount` skips the cached prefix | the fold identity adds the exact cut, `(stored.inheritedEventCount ?? 0) === expected.inheritedEventCount` (`:438`); no write because the observation may hold not-yet-durable recovery events (`:218`) |
| `B06` | hydration from the exact log (default) | values folded from `events` alone via `hydrate(session, {}, events, SessionLogOffset(0))`; no row trusted, none written | `record === undefined` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:231` | first open of a Session that has never been checkpointed | covers absent, other-lifecycle, other-cut and older-format records, because `recordFor` filtered them (`vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:137-141`) |
| `B07` | cached rows rejected, retried | the call returns values instead of throwing; the fold restarts from `{}` over the same exact log | `} catch {` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:241` | a stored row whose `val` no longer parses against the unit's `stateSchema` (unit bumped `stateVersion`, cache not yet rewritten) | cached rows are disposable derived data, so a stale schema must not make a valid Session unreadable; the retry at `:244` is the same call as `B06` |
| `B08` | cold fold seeded or full | the cut at the log end: the identity-matching record's rows seed the fold, otherwise it starts empty; the refreshed record is written back fire-and-forget | `this.recordFor(meta.id, identity)?.rows ?? {}` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:295` | `coldSnapshot(header, SessionLogOffset(0), events)` on a session whose record exists → prefix skipped, tail applied | the `?? {}` arm is the default when nothing matches (full fold); the write-back rejection is contained with a warning (`:303`); no persistence read — the caller supplies the complete ordered log (`:281`) |
| `B09` | record replaced after a log flush | the session's record is replaced with a detached snapshot of `ctx.sessionProjections.checkpoint(session)`; when the session is still the store's live entry its buffered events are flushed first, so a crash leaves the cache behind the log, never ahead | `if (this.ctx.sessions.get(session.id) === session) await this.ctx.sessions.flush(session)` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:267` | `await ctx.sessionProjectionCache.write(session)` on a live session → `sessions.flush` settles, then the row lands | default write face for every mandatory point; at detach the store entry is already gone so the flush is skipped (`:264-266`); `write` is **not** fail-soft, so a rejection reaches an awaiting caller (`:252`) |
| `B10` | non-JSON checkpoint rejected | `write` rejects with `TypeError` `projection checkpoint is not losslessly JSON-serializable …`; the previously stored record survives | `if (detached === undefined) {` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:392` | a unit state holding a `Map`, `BigInt`, or cycle → `snapshotJsonValue(rows)` returns `undefined` | background callers contain the rejection through `flushSoft` (`:373`), so only an awaited `write` observes it |
| `B11` | `turn/end` mandatory write | one durable write per turn end regardless of the throttle counters; the dirty counter and interval timer are reset | `if (event.type === 'turn/end') {` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:317` | any stream ending a turn with `writeEveryEvents: 200` and only three events in it | mandatory point #2; checked before the throttles, so `turn/end` wins over `B12`/`B13` for the same event |
| `B12` | count-threshold write | durable write once the configured number of committed events accumulates between mandatory points | `if (state.pending >= this.config.writeEveryEvents) {` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:324` | `writeEveryEvents: 200`, then the 200th committed non-`turn/end` event | `writeEveryEvents` is required with no default, `z.natural().min(1)` (`:84`); count is per live Session (`dirty` keyed by `Session`, `:111`) |
| `B13` | interval write | durable write `writeIntervalMs` after the first event of a dirty stretch, even below the count threshold; one timer per session, not re-armed per event | `state.timer ??= setTimeout(() => {` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:328` | `writeIntervalMs: 5000`, one event after a clean write → the row lands ~5 s later | required, `z.natural().min(1)` (`:85`); the timer is cleared by `markClean` on every write path (`:383-386`) and by the disposal effect (`:357-362`) |
| `B14` | `session/created` mandatory write | a durable record exists for a Session that never emits another event, so a cold listing still serves its seed-derived cut (title) | `this.ctx.on('session/created', (session: Session) => {` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:338` | `sessions.create()` for an empty forked child, process exits, next boot lists it from cache | mandatory point #1; failure contained by `flushSoft` (`:339`) — without it the first row would land only at detach (`:333-337`) |
| `B15` | `session/disposed` mandatory write | final durable write at the live-to-cold moment; the session's dirty state and timer are dropped afterwards, so no later flush can overwrite the final cut | `this.ctx.on('session/disposed', (session: Session) => {` | `vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:346` | close a session, then list it from a fresh process → served from the cache | `markClean` then `dirty.delete` (`:348-349`); the domain-close disposer from init (`:120`) runs after the timers disposer and drains queued writes, so a late flush rejects into `flushSoft`'s warning instead of landing |

Excluded, because no caller can tell them apart: `requireTable`'s `this.table === undefined` throw
(`vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:400`, `v8 ignore`d and assigned in
`Service.init` before the service is injectable); `markClean`'s `state === undefined` early return (`:381`, a
no-op on private bookkeeping); the `snapshotJsonValue` clone (`:391`, it changes no returned value, only
detaches); the domain's route, `layout` and backend choice
(`vendor/dsh-harness/packages/session/session-projection-cache/src/spec.ts:105`), owned by `dsh-storage-domain`.

## Selection paths

Reads — every face refuses a record it cannot bind, so a caller observes either a block or `undefined`:

```mermaid
flowchart TD
  E1(["ctx.sessionProjectionCache.cachedSnapshot(meta, keys?)<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:162"])
  P1{"record === undefined || !currentLifecycleMatches(record.identity, expected)<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:168"}
  P2{"stored.formatVersion === expected.formatVersion<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:448"}
  B01["B01 cached block served (default)"]
  B02["B02 no block: undefined"]
  E1 --> P1
  P1 -- "yes: absent or unrelated lifecycle" --> B02
  P1 -- "no: record bound to this lifecycle" --> P2
  P2 -- "yes" --> B01
  P2 -- "no: another format generation" --> B02

  E2(["ctx.sessionProjectionCache.cachedPredecessorTitle(meta)<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:187"])
  P3{"record === undefined || !predecessorIdentityMatches(record.identity, expected)<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:190"}
  P4{"stored.formatVersion === undefined || stored.formatVersion < expected.formatVersion<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:457"}
  B03["B03 title-only predecessor block"]
  B04["B04 no hint: undefined (default)"]
  E2 --> P3
  P3 -- "yes" --> B04
  P3 -- "no" --> P4
  P4 -- "yes: older or unversioned record" --> B03
  P4 -- "no: current or newer format" --> B04

  E3(["ctx.sessionProjectionCache.hydratePrepared(session, events)<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:223"])
  P5{"record === undefined<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:231"}
  P6{"identityMatches(record.identity, expected) ? record : undefined<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:140"}
  P7{"catch around ctx.sessionProjections.hydrate(record.rows, ...)<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:241"}
  B05["B05 seeded from the record"]
  B06["B06 fresh fold from the exact log (default)"]
  B07["B07 retry from the exact log after cached rows were rejected"]
  E3 --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  P6 -- "matching cut and lifecycle" --> P7
  P6 -- "other lifecycle or inherited cut" --> B06
  P7 -- "hydrate returned" --> B05
  P7 -- "hydrate threw" --> B07

  E4(["ctx.sessionProjectionCache.coldSnapshot(meta, inheritedEventCount, events)<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:288"])
  P8{"this.recordFor(meta.id, identity)?.rows ?? {}<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:295"}
  B08["B08 cut at the log end, seeded when a matching record exists"]
  E4 --> P8
  P8 -- "matching record: prefix skipped" --> B08
  P8 -- "no matching record: full fold" --> B08
```

Writes — the same `write` face reached by three mandatory points and two throttles:

```mermaid
flowchart TD
  E5(["await ctx.sessionProjectionCache.write(session)<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:257"])
  P9{"this.ctx.sessions.get(session.id) === session<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:267"}
  P10{"detached === undefined<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:392"}
  B09["B09 record replaced; live session flushed first"]
  B10["B10 TypeError, previous record survives"]
  E5 --> P9
  P9 -- "yes: still the live store entry, flushed first" --> P10
  P9 -- "no: detaching or detached, flush skipped" --> P10
  P10 -- "no: losslessly JSON rows" --> B09
  P10 -- "yes" --> B10

  L1(["ctx.on('session/event')<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:316"])
  P11{"event.type === 'turn/end'<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:317"}
  P12{"state.pending >= this.config.writeEveryEvents<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:324"}
  P13{"state.timer ??= setTimeout(...)<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:328"}
  B11["B11 turn/end mandatory write"]
  B12["B12 count-threshold write"]
  B13["B13 interval write"]
  L1 --> P11
  P11 -- "yes" --> B11
  P11 -- "no" --> P12
  P12 -- "yes" --> B12
  P12 -- "no" --> P13
  P13 -- "first dirty event of the stretch" --> B13

  L2(["ctx.on('session/created')<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:338"])
  B14["B14 creation mandatory write"]
  L2 --> B14
  L3(["ctx.on('session/disposed')<br/>vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:346"])
  B15["B15 detach mandatory write"]
  L3 --> B15
```

## Invariants and traps

- **The log leads and the cache follows.** `write` snapshots the checkpoint cut *before* flushing
  (`vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:258`), then flushes
  (`:267`), then puts the row (`:268`). Flushing first would let a row cover events the log had not yet
  committed, and a crash would leave phantom values.
- **An id is a slot, not a lifecycle.** Every read matches `formatVersion`, `createdAt`, `cwd`, `isSeeded`
  (`vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:467-469`), and the fold faces add
  the exact inherited cut (`:438`). `LifecycleIdentity` deliberately omits `inheritedEventCount`
  (`:44`): a header cannot witness the cut, so a header-only read must not pretend to.
- **An absent `formatVersion` never matches the current format.**
  `stored.formatVersion === expected.formatVersion`
  (`vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:448`) rejects a record admitted
  through `compatibleVersions`
  (`vendor/dsh-harness/packages/session/session-projection-cache/src/spec.ts:103`) as a fold shortcut; only
  `predecessorIdentityMatches` reads absence as "older" (`:457`). Relaxing `:448` to `?? expected` would seed
  a fold from unproven event semantics.
- **`asOfSeq` is the lowest served watermark**, not the record's highest
  (`vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:207-211`). When the registry
  serves no key the whole block is `undefined` — a unit `stateVersion` bump silently blanks a listing until
  the next write (skip at `vendor/dsh-harness/packages/session/session-projection/src/index.ts:678`).
- **Row `seq` may be `-1`.** A checkpoint taken before the first event keeps `-1` (`value === -1 ? -1 :
  SessionSeq(value)`, `vendor/dsh-harness/packages/session/session-projection-cache/src/spec.ts:31`), so a
  creation-time record serves `asOfSeq: -1`; consumers must read it as "older than any event", never as a
  missing value.
- **Only losslessly JSON-serializable state persists.** `snapshotJsonValue` returns `undefined` for a lossy
  state and `put` throws instead of storing
  (`vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:391-393`); the domain applies the
  same rules on read (`vendor/dsh-harness/packages/session/session-projection-cache/src/spec.ts:33`).
- **A write replaces the whole record** (`identity` + all `rows`,
  `vendor/dsh-harness/packages/session/session-projection-cache/src/spec.ts:69-72`); merging a partial row set
  is not a legal write, and the `put` detach is what stops a queued write from being retro-edited by a later
  unit mutation.
- **Fail-soft is per-write, not per-service.** `flushSoft` warns and returns
  (`vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:370-375`) and the cold-read
  write-back catches (`:303`), but `write`/`put` still reject to an awaiting caller (`:252`).
- **`identityOf` refuses a cut on an unseeded log**: `if (!header.isSeeded && cut !== 0)` throws
  (`vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:421`). A caller passing a
  nonzero `inheritedEventCount` for a non-seeded header gets an `Error` from `coldSnapshot`,
  `hydratePrepared` or `write`, not a snapshot.
- **Plugin ordering.** The timers disposer (`vendor/dsh-harness/packages/session/session-projection-cache/src/index.ts:357`)
  is registered after the domain-close effect (`:120`) and therefore runs first; a flush queued before
  disposal rejects `closed` into `flushSoft`, never into the store.
- **Domain identity is fixed** at `name: 'session_projcache'`, `version: 7`,
  `compatibleVersions: [3, 4, 5, 6]`, `invalidRecords: 'backup-and-skip'`
  (`vendor/dsh-harness/packages/session/session-projection-cache/src/spec.ts:100-106`). A version bump discards
  a stale per-session document on open instead of rejecting the medium, and a document that still fails the
  schema is moved aside as `<id>.json.bak.<stamp>` and served uncached (`:94-98`) — no upgrade path may turn
  that into a boot failure.

## Verify

From the repository root (`vendor/dsh-harness`); none of these were run during this study.

```sh
pnpm vitest run packages/session/session-projection-cache          # tests/cache.spec.ts + tests/fixtures.spec.ts
pnpm exec tsc --build packages/session/session-projection-cache    # host face, registered in tsconfig.host.json
pnpm run test:coverage -- packages/session/session-projection-cache # CI gate is per-file 100% on src
```

Cheapest single check for a changed predicate: the spec that names it — `write policy` for
`B11`–`B15`, `listing read` for `B01`–`B04`, `cold-read seeding` for `B05`–`B08`, all in
`vendor/dsh-harness/packages/session/session-projection-cache/tests/cache.spec.ts`.

## Nested package roots

None — this directory is a leaf; `src/` holds two files (`index.ts`, `spec.ts`) and no deeper unit owns an
entry point. Two seams leave it and neither is a nested root: the projection registry predicates it delegates
to (`ctx.sessionProjections.checkpoint/viewCheckpoint/restore/hydrate`,
`vendor/dsh-harness/packages/session/session-projection/src/index.ts:605`) own the `ver`/schema row filtering
behind `B01` and `B03`; and the storage-domain layer
(`vendor/dsh-harness/packages/session/session-projection-cache/src/spec.ts:100`) owns routing, layout, version
admission and invalid-record disposition.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/session/session-projection-cache`
<!-- study:end -->
