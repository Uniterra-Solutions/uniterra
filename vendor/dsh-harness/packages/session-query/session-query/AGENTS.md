# @deepseek-ai/dsh-session-query

<!-- study:begin -->
## Scope

The service contract and concrete implementation for reading session history: a caller asks `ctx.sessionQuery` for records, event logs, current model surfaces, titles, lineage, or filtered hits, and receives detached clones taken from one consistent live-preferred observation of the logical corpus (live `ctx.sessions` first, mounted `sessionPersistence` second). It also ships the pure halves of that contract — surface classification, semantic-text extraction, and provider-independent filters — as importable functions so a backend can apply the same predicates before ranking. No storage is written here: every persisted read is a one-shot read handle, and an interrupted final turn is balanced in memory only.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service `listSessions` | `ctx.sessionQuery.listSessions(signal?)` | `vendor/dsh-harness/packages/session-query/session-query/src/index.ts:186` |
| service `readSession` | `ctx.sessionQuery.readSession(id)` | `vendor/dsh-harness/packages/session-query/session-query/src/index.ts:196` |
| service `listEvents` / `readSurface` / `filterEvents` | `ctx.sessionQuery.listEvents(id)`, `readSurface(id)`, `filterEvents(id, filters)` | `vendor/dsh-harness/packages/session-query/session-query/src/index.ts:281` |
| service `readEvent` | `ctx.sessionQuery.readEvent({ sessionId, seq, before?, after? })` | `vendor/dsh-harness/packages/session-query/session-query/src/index.ts:367` |
| service `traceSession` / `traceEvent` | `ctx.sessionQuery.traceSession(id)`, `traceEvent({ sessionId, seq })` | `vendor/dsh-harness/packages/session-query/session-query/src/index.ts:339` |
| service `observeSession` / `inspectSession` | `ctx.sessionQuery.observeSession(id, { projectionMode?, signal? })`, `inspectSession(id, session => T)` | `vendor/dsh-harness/packages/session-query/session-query/src/index.ts:140` |
| service `readTitle` / `readTitleSnapshot` / `readTitleSnapshots` | `ctx.sessionQuery.readTitleSnapshots(ids, signal?)` | `vendor/dsh-harness/packages/session-query/session-query/src/index.ts:263` |
| abstract `searchSessions` / `searchEvents` | `ctx.sessionQuery.searchSessions(request, exec?)` — body supplied by a backend plugin | `vendor/dsh-harness/packages/session-query/session-query/src/index.ts:165` |
| exported `readColdSessionLog` | `readColdSessionLog(persistence, sessionId, signal?)` | `vendor/dsh-harness/packages/session-query/session-query/src/cold-read.ts:31` |
| exported document builders | `extractSessionEventText(event)`, `buildSessionEventRecords(id, events)`, `buildSessionEventSearchDocuments(id, events)` | `vendor/dsh-harness/packages/session-query/session-query/src/documents.ts:36` |
| exported filter pipeline | `materializeSessionResultFilters(filters)`, `filterSessionResults(records, filters)`, `materializeSessionEventResultFilters(filters)`, `filterSessionEventDocuments(docs, filters)`, `compileSessionTextFilter(text)` | `vendor/dsh-harness/packages/session-query/session-query/src/filters.ts:105` |
| exported header check | `assertSessionHeadersCompatible(a, b)` | `vendor/dsh-harness/packages/session-query/session-query/src/sources.ts:11` |
| exported brand | `SessionSearchCursor(encoded)` | `vendor/dsh-harness/packages/session-query/session-query/src/cursor.ts:13` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | live-preferred source | the attached Session's snapshot is returned; persistence is never consulted, so a storage outage cannot fail a read of a live session | `if (live !== undefined) {` | `vendor/dsh-harness/packages/session-query/session-query/src/corpus.ts:101` | `readSession(id)` while `ctx.sessions.get(id)` is attached | default for every exact read; `observeSession` repeats the shortcut at `vendor/dsh-harness/packages/session-query/session-query/src/observation.ts:132` |
| `B02` | unresolved source | throws `SessionQueryError` with code `SESSION_QUERY_SESSION_NOT_FOUND` | `if (persistence === undefined) throw notFound(sessionId)` | `vendor/dsh-harness/packages/session-query/session-query/src/corpus.ts:107` | `readSession(otherId)` with no `sessionPersistence` mounted | also `if (listed === undefined) throw notFound(sessionId)` at `vendor/dsh-harness/packages/session-query/session-query/src/corpus.ts:110`; default when nothing resolves |
| `B03` | persistence failure taxonomy | the error name picks the code: `SessionPersistenceNotFoundError` → `SESSION_QUERY_SESSION_NOT_FOUND`, `SessionPersistenceCorruptionError` → `SESSION_QUERY_CORRUPT_SESSION`, anything else → `SESSION_QUERY_PERSISTENCE_FAILED` | `if (hasErrorName(error, 'SessionPersistenceCorruptionError')) {` | `vendor/dsh-harness/packages/session-query/session-query/src/observation.ts:367` | `persistence.stat()` rejects with a `SessionPersistenceCorruptionError` | cross: `dsh-session-persistence` owns the class names; not-found arm at `vendor/dsh-harness/packages/session-query/session-query/src/observation.ts:366`, fallback at `:374`; `corpus.ts:289` repeats the name match for cold loads and `corpus.ts:272` maps every listing throw to `SESSION_QUERY_PERSISTENCE_FAILED` |
| `B04` | conflicting headers | throws `SESSION_QUERY_SOURCE_CONFLICT`; the read fails instead of returning either copy | `a.id !== b.id` | `vendor/dsh-harness/packages/session-query/session-query/src/sources.ts:13` | live header whose `cwd` differs from the listed record | conjunction continues at `vendor/dsh-harness/packages/session-query/session-query/src/sources.ts:14`–`18`; call sites `corpus.ts:78`, `corpus.ts:119`, `corpus.ts:196`; sibling id check at `observation.ts:208` |
| `B05` | zero-context window | `readEvent` without `before`/`after` returns exactly the target: `startSeq == endSeq == seq` | `if (value === undefined) return 0` | `vendor/dsh-harness/packages/session-query/session-query/src/index.ts:409` | `readEvent({ sessionId, seq })` | default; each side defaults independently |
| `B06` | window rejected | throws `SESSION_QUERY_INVALID_WINDOW` and no events are returned | `if (!Number.isInteger(value) \|\| value < 0 \|\| value > this._readWindowMax) {` | `vendor/dsh-harness/packages/session-query/session-query/src/index.ts:410` | `readEvent({ sessionId, seq, before: 51 })` with the default `readWindowMax` | the bound is the config value, not a constant: `config.readWindowMax ?? SESSION_QUERY_READ_WINDOW_MAX` at `index.ts:107`, default 50 at `config.ts:6` |
| `B07` | target event absent | throws `SESSION_QUERY_EVENT_NOT_FOUND` | `if (target === undefined \|\| target.seq !== seq) {` | `vendor/dsh-harness/packages/session-query/session-query/src/index.ts:385` | `readEvent({ sessionId, seq: 99 })` on a 10-event log | `traceEvent` repeats the check at `vendor/dsh-harness/packages/session-query/session-query/src/tracing.ts:77` |
| `B08` | projections suppressed | the returned observation has no `projections` field, so the consumer folds the surface itself | `projections = projectionMode === 'none'` | `vendor/dsh-harness/packages/session-query/session-query/src/observation.ts:313` | `observeSession(id, { projectionMode: 'none' })` | default is `'all'` (`observation.ts:128`); `inspectSession` always passes `'none'` (`observation.ts:100`); prepared path mirrors it at `observation.ts:181` |
| `B09` | live owner wins over restore | no corrupt error: the live Session's cut is returned instead | `if (this.ctx.sessions.get(sessionId) !== undefined) continue` | `vendor/dsh-harness/packages/session-query/session-query/src/observation.ts:162` | the session attaches between `stat` and `prepare` | the `for (;;)` at `observation.ts:129` retries the live path |
| `B10` | batch per-session isolation | `readTitleSnapshots(ids)` returns `status: 'rejected'` for that id while the other ids fulfil, in first-occurrence order | `if (listed === undefined) {` | `vendor/dsh-harness/packages/session-query/session-query/src/corpus.ts:180` | `readTitleSnapshots([liveId, 'missing-id'])` | catch at `corpus.ts:201`–`204` settles unreadable sources the same way; a trip of the shared signal instead rejects the whole call (`corpus.ts:220`) |
| `B11` | event surface class | `surface` is `current`, `shadowed`, or `log-only` on every record and document | `surface: surfaceBySeq.get(event.seq) ?? 'log-only',` | `vendor/dsh-harness/packages/session-query/session-query/src/documents.ts:26` | a `turn/start` event that no replacement shadowed | `current`/`shadowed` are assigned at `documents.ts:70`–`73`; the `surface` filter accepts exactly those three values (`filters.ts:88`) |
| `B12` | structural events omitted | events with no semantic text never appear as hits, so `filterEvents` returns fewer documents than the log has events | `if (text.length === 0) continue` | `vendor/dsh-harness/packages/session-query/session-query/src/documents.ts:44` | `filterEvents(id, [])` on a log containing `step/start` | which types yield text: `vendor/dsh-harness/packages/session-query/session-query/src/extraction.ts:15`–`44` |
| `B13` | incomplete lineage | `traceSession` returns `complete: false` plus `unresolvedParentId` instead of `root` | `if (unresolvedParentId !== undefined) {` | `vendor/dsh-harness/packages/session-query/session-query/src/tracing.ts:171` | a child session whose parent record is absent from the corpus | ancestors and descendants are still returned; a cycle throws `SESSION_QUERY_INVALID_LINEAGE` (`tracing.ts:137`); the complete arm carries `root` at `tracing.ts:174` |
| `B14` | cold log balanced in memory | the returned events include synthetic closers for a crashed final turn; the stored log is unchanged | `events: [...events, ...interruptedTurnClosers(events)],` | `vendor/dsh-harness/packages/session-query/session-query/src/cold-read.ts:55` | a stored log that ends in `turn/start` with no `turn/end` | cross: `dsh-session` owns `interruptedTurnClosers`; the read handle is closed before returning (`cold-read.ts:49`) |
| `B15` | empty text filter rejected | throws `SESSION_QUERY_INVALID_FILTER` instead of matching everything | `if (trimmed.length === 0) {` | `vendor/dsh-harness/packages/session-query/session-query/src/filters.ts:107` | `filterEvents(id, [{ kind: 'text', text: '   ' }])` | the rest of the match is literal: regex-escaped parts joined by `\s+`, `iu` (`filters.ts:113`–`117`); non-empty text is case-insensitive with flexible whitespace |

Excluded from the table, because the caller observes no different outcome: the prepared-observation cache hit keyed by persistence identity plus `stat` revision (`observation.ts:238`) and the LRU eviction loop (`observation.ts:262`) are caching; the `hydrate` versus `hydratePrepared` choice (`observation.ts:349`–`352`) only picks which registry path computes the same `ProjectionSnapshot`; `run`-loop and iterator guards (`tracing.ts:223`, `tracing.ts:232`) are internal. `searchSessions`/`searchEvents` have no local body — `cross:` the concrete backend (`dsh-session-query-sqlite`) owns ranking, cursor generations, and query validation.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.sessionQuery exact read<br/>vendor/dsh-harness/packages/session-query/session-query/src/index.ts:196"])
  D1{"if (live !== undefined)<br/>vendor/dsh-harness/packages/session-query/session-query/src/corpus.ts:101"}
  B01["B01 live-preferred source"]
  D2{"if (persistence === undefined) throw notFound(sessionId)<br/>vendor/dsh-harness/packages/session-query/session-query/src/corpus.ts:107"}
  B02["B02 SESSION_QUERY_SESSION_NOT_FOUND"]
  D4{"a.id !== b.id<br/>vendor/dsh-harness/packages/session-query/session-query/src/sources.ts:13"}
  B04["B04 SESSION_QUERY_SOURCE_CONFLICT"]
  D3{"if (hasErrorName(error, 'SessionPersistenceCorruptionError'))<br/>vendor/dsh-harness/packages/session-query/session-query/src/observation.ts:367"}
  B03["B03 corrupt vs persistence-failed code"]
  D7{"if (target === undefined || target.seq !== seq)<br/>vendor/dsh-harness/packages/session-query/session-query/src/index.ts:385"}
  B07["B07 SESSION_QUERY_EVENT_NOT_FOUND"]
  D5{"if (value === undefined) return 0<br/>vendor/dsh-harness/packages/session-query/session-query/src/index.ts:409"}
  B05["B05 zero-context window"]
  D6{"!Number.isInteger(value) || value < 0 || value > this._readWindowMax<br/>vendor/dsh-harness/packages/session-query/session-query/src/index.ts:410"}
  B06["B06 SESSION_QUERY_INVALID_WINDOW"]
  S1(["startSeq/endSeq clamped, slice returned"])
  E2(["ctx.sessionQuery.observeSession / readTitleSnapshots<br/>vendor/dsh-harness/packages/session-query/session-query/src/index.ts:140"])
  D8{"projectionMode === 'none'<br/>vendor/dsh-harness/packages/session-query/session-query/src/observation.ts:313"}
  B08["B08 no projections field"]
  D9{"this.ctx.sessions.get(sessionId) !== undefined<br/>vendor/dsh-harness/packages/session-query/session-query/src/observation.ts:162"}
  B09["B09 live cut replaces the restore"]
  D10{"if (listed === undefined)<br/>vendor/dsh-harness/packages/session-query/session-query/src/corpus.ts:180"}
  B10["B10 rejected result for this id only"]
  S2(["status: 'fulfilled' per unique id"])
  E3(["readColdSessionLog(persistence, id)<br/>vendor/dsh-harness/packages/session-query/session-query/src/cold-read.ts:31"])
  D14{"...interruptedTurnClosers(events)<br/>vendor/dsh-harness/packages/session-query/session-query/src/cold-read.ts:55"}
  B14["B14 closers appended in memory"]
  S5(["events = stored events"])
  E4(["buildSessionEventSearchDocuments(id, events)<br/>vendor/dsh-harness/packages/session-query/session-query/src/documents.ts:36"])
  D12{"if (text.length === 0) continue<br/>vendor/dsh-harness/packages/session-query/session-query/src/documents.ts:44"}
  B12["B12 event omitted from documents"]
  D11{"surfaceBySeq.get(event.seq) ?? 'log-only'<br/>vendor/dsh-harness/packages/session-query/session-query/src/documents.ts:26"}
  B11["B11 surface = log-only"]
  S3(["surface = current or shadowed"])
  E5(["compileSessionTextFilter(text)<br/>vendor/dsh-harness/packages/session-query/session-query/src/filters.ts:105"])
  D15{"if (trimmed.length === 0)<br/>vendor/dsh-harness/packages/session-query/session-query/src/filters.ts:107"}
  B15["B15 SESSION_QUERY_INVALID_FILTER"]
  S4(["literal case-insensitive RegExp"])
  E6(["ctx.sessionQuery.traceSession(id)<br/>vendor/dsh-harness/packages/session-query/session-query/src/index.ts:339"])
  D13{"if (unresolvedParentId !== undefined)<br/>vendor/dsh-harness/packages/session-query/session-query/src/tracing.ts:171"}
  B13["B13 complete: false + unresolvedParentId"]
  S6(["complete: true + root"])

  E1 --> D1
  D1 -- "yes" --> B01
  D1 -- "no" --> D2
  D2 -- "yes" --> B02
  D2 -- "no" --> D4
  D4 -- "conflict" --> B04
  D4 -- "match" --> D3
  D3 -- "corruption" --> B03
  D3 -- "no throw" --> D7
  D7 -- "absent" --> B07
  D7 -- "present" --> D5
  D5 -- "undefined" --> B05
  D5 -- "given" --> D6
  D6 -- "outside" --> B06
  D6 -- "inside" --> S1

  E2 --> D8
  D8 -- "'none'" --> B08
  D8 -- "'all'" --> D9
  D9 -- "live owner" --> B09
  D9 -- "no owner" --> D10
  D10 -- "unlisted" --> B10
  D10 -- "listed" --> S2

  E3 --> D14
  D14 -- "interrupted" --> B14
  D14 -- "balanced" --> S5

  E4 --> D12
  D12 -- "empty" --> B12
  D12 -- "semantic text" --> D11
  D11 -- "unclassified" --> B11
  D11 -- "folded node" --> S3

  E5 --> D15
  D15 -- "whitespace only" --> B15
  D15 -- "non-empty" --> S4

  E6 --> D13
  D13 -- "parent missing" --> B13
  D13 -- "parent found" --> S6
```

## Invariants and traps

- A live session always outranks its persisted copy: the live check returns before `this._persistence` is read (`corpus.ts:101`) and `observeSession` does the same (`observation.ts:132`), so a stale live session hides a newer persisted revision and no read can detect the divergence.
- Config numbers are defaults, not caps: `config.readWindowMax ?? SESSION_QUERY_READ_WINDOW_MAX` (`index.ts:107`), `persistedReadConcurrency` (`index.ts:115`), `preparedSessionCacheSize` (`index.ts:123`), defaulting to 50/4/5 (`config.ts:6`, `config.ts:9`, `config.ts:12`); each is validated at `index.ts:108`/`116`/`124` and a bad value aborts construction with `SESSION_QUERY_INVALID_CONFIG`, so a typo in plugin config means no `ctx.sessionQuery` at all.
- A lease's cut is stable across durable revisions: an entry pinned by a lease is never evicted (`if (candidate === keep || candidate.refs > 0) continue`, `observation.ts:264`), so `observation.events` cannot change under a caller even after a newer revision lands.
- A disposed observation cannot be resurrected: `retain()` throws once disposed (`observation.ts:288`), and each `retain` increments `refs` so the entry survives eviction until the last disposal (`observation.ts:292`–`296`).
- Batch title results keep first-occurrence input order and de-duplicate ids (`const ids = [...new Set(sessionIds)]`, `corpus.ts:144`; ordering at `corpus.ts:257`–`262`) — a caller may zip the result with its request list only if it de-duplicated first.
- A failed cold read still closes its handle before rethrowing the read error, and a close failure is swallowed (`cold-read.ts:41`–`49`) — a caller cannot learn about a close failure from this path.
- Filters are ANDed across the array and ORed within one clause's `values` (`filters.ts:23`, `filters.ts:134`); an empty filter array matches everything.
- `assertSessionHeadersCompatible` treats an absent `delegationDepth` as `0` (`sources.ts:18`), so undefined-versus-0 is not a conflict while every other field is compared strictly.
- Corpus order is newest-first by `createdAt`, then id (`corpus.ts:314`); lineage children use the same key (`tracing.ts:162`), so two records with equal `createdAt` are ordered by id rather than by discovery.

## Verify

```
# from vendor/dsh-harness (vitest.config.ts:137-142 owns the include glob)
pnpm exec vitest run packages/session-query/session-query/tests/session-query.spec.ts
pnpm exec vitest run packages/session-query/session-query/tests
```

The suite mounts the service through the concrete test double at `vendor/dsh-harness/packages/session-query/session-query/tests/test-service.ts:7`; the observation, tracing, and search-helper suites live in the same `tests/` directory. Row citations are checked with e.g. `sed -n '101p' vendor/dsh-harness/packages/session-query/session-query/src/corpus.ts`.

## Nested package roots

None — this directory is a leaf; `src/` and `tests/` hold only flat modules and no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/session-query/session-query`
<!-- study:end -->
