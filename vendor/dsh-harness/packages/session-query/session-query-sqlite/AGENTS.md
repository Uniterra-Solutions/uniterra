# session-query-sqlite

<!-- study:begin -->
## Scope

This package is the concrete SQLite FTS5 backend behind `ctx.sessionQuery`: it answers two full-text calls
(`searchSessions`, `searchEvents`) over a disposable derived index that merges the live `ctx.sessions` corpus with
the persisted session store, and it inherits every exact read, filter, and trace from `@deepseek-ai/dsh-session-query`
unchanged. Callers get ranked, cursor-paged hits with plain-text snippets, or a typed `SessionQueryError` code; a
deployment that sets `openAt: 'never'` gets the inherited surface with search refused. The package owns the index
schema, the live/persisted reconciliation, and the `openAt` lifecycle; it does not own the request filter model, the
event-to-document extraction, or the cold-read path.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported service method `searchSessions` | `ctx.sessionQuery.searchSessions({ query, sessionFilters?, eventFilters?, limit?, cursor? }, { signal }?)` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:268` |
| exported service method `searchEvents` | `ctx.sessionQuery.searchEvents({ sessionId, query, filters?, limit?, cursor? }, { signal }?)` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:296` |
| plugin mount + `Config` (default-exported class) | `- name: '@deepseek-ai/dsh-session-query-sqlite'` with `config: { path, openAt?, journalMode?, defaultLimit?, maxLimit?, snippetChars? }` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:203` |
| activation hook `[Service.init]` | runs automatically after the plugin mounts; opens the index when `openAt` is `'startup'` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:264` |
| lifecycle `close()` | fiber disposal → `close()`, or a direct call | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:328` |
| inherited exact reads (`readSession`, `filterSessions`, `filterEvents`, `readEvent`, `traceSession`, `traceEvent`, `listSessions`, `readTitle*`, `readSurface`, `inspectSession`) | same methods on `ctx.sessionQuery`; `searchSessions`/`searchEvents` are the only overrides | `vendor/dsh-harness/packages/session-query/session-query/src/index.ts:155` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | search disabled by deployment | `searchSessions`/`searchEvents` reject with `SESSION_QUERY_SEARCH_DISABLED` before normalization and before any SQLite import; inherited reads still work | `this.config.openAt !== 'never'` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:339` | `openAt: 'never'` | the guard runs before `normalizeSessionRequest` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:273`), so a blank query under `never` reports "disabled", not "invalid query" |
| `B02` | index opened at activation | default: `node:sqlite` and the file are opened during mount, so an unopenable index fails activation; `'first-search'` moves both to the first search | `this.config.openAt === 'startup'` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:265` | `{ path: '/tmp/q.db' }` with `openAt` omitted | default is `'startup'` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:208`); `'first-search'` also defers the experimental `node:sqlite` warning |
| `B03` | open or reconcile failed | `SESSION_QUERY_INDEX_FAILED` with the SQLite failure as `cause`; an abort passes through with its own code | `isAbort(error)` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:374` | `path` points at a JSON file | same code from reconciliation (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:480`) and from a closed index (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:384`) |
| `B04` | foreign database refused | open rejects ("belongs to another application"), surfaced as `SESSION_QUERY_INDEX_FAILED`; the file is never modified | `applicationId !== 0 && applicationId !== SESSION_QUERY_SQLITE_APPLICATION_ID` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/schema.ts:58` | `path` = the session-persistence database | an empty file (`application_id = 0`, no tables) is adopted; a non-empty one with unknown tables fails at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/schema.ts:61` |
| `B05` | derived schema reset | recognised derived tables are dropped, `user_version` reset, and the whole index re-built on the next search; results are unchanged, the first search is slow | `version !== SESSION_QUERY_SQLITE_SCHEMA_VERSION` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/schema.ts:66` | a db written by a `user_version = 7` build | current version `8` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/schema.ts:8`); the reset runs only after `assertDerivedUserTables` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/schema.ts:65`) |
| `B06` | filter budget exceeded | `SESSION_QUERY_INVALID_FILTER` before statement preparation | `count > SQLITE_FTS5_OUTER_PREDICATE_LIMIT` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:50` | 8 session filters + 7 event filters | 14 combined for `searchSessions` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:655`), 13 event predicates for `searchEvents` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:691`); binding ceiling 32,766 (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:37`) |
| `B07` | first page, no cursor | offset 0, no cursor validation; `nextCursor` present only when more rows exist | `normalized.cursor === undefined` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:281` | `searchSessions({ query: 'deploy' })` | default path for both search methods; the lookahead row is dropped at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:968` |
| `B08` | cursor not of this request | `SESSION_QUERY_INVALID_CURSOR` | `decoded.version !== 1` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:993` | a cursor minted by another request or another engine instance | the guard spans `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:992`–`1000` and also rejects `instance`, `scope`, `fingerprint` mismatch and a missing, unsafe-integer, or negative `offset`; an undecodable cursor lands here too (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:989`) |
| `B09` | stale cursor | `SESSION_QUERY_STALE_CURSOR`; the caller must restart the search | `decoded.generation !== generation` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:1003` | take page 1, let a turn append to a matching session, request page 2 | `searchSessions` binds `String(this._globalGeneration)` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:279`); `searchEvents` binds `live:<n>` or `persisted:<epoch>:<n>` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:722`, `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:734`), so unrelated sessions do not stale an event cursor |
| `B10` | page size | omitted `limit` yields the configured `defaultLimit` (20); outside `1..maxLimit` yields `SESSION_QUERY_INVALID_LIMIT` | `const limit = value ?? limits.defaultLimit` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:370` | `searchSessions({ query: 'deploy' })` → up to 20 items | `defaultLimit = 20`, `maxLimit = 100` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:210`–`211`); range check at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:375` |
| `B11` | empty filter value list | the clause becomes `0`, so the page is empty — not "unfiltered" | `values.length === 0` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:391` | `sessionFilters: [{ kind: 'id', values: [] }]` | `availability: []` takes the same "no rows" path at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:164`; `cwd`/`parent` also accept `null` to mean `IS NULL` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:413`) |
| `B12` | availability filter width | one value restricts to `live = 1` or `persisted = 1`; two or more distinct values add no clause at all (both corpora included) | `availability.length === 1` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:165` | `[{ kind: 'availability', values: ['live'] }]` → only sessions in `ctx.sessions` | two disjoint values silently widen the search instead of intersecting (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:163`–`178`) |
| `B13` | live shadows persisted | a session present in both corpora returns one hit with `live: true`, drawn only from `temp.live_docs`; the persisted copy is excluded by SQL | `AND NOT EXISTS (SELECT 1 FROM temp.live_sessions AS ls WHERE ls.id = pd.session_id)` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:821` | a resumed session still open in this process | cross: `@deepseek-ai/dsh-session` owns `ctx.sessions`; dropping the exclusion double-counts the session |
| `B14` | no persistence backend | the persisted corpus is invisible and live hits report `persisted: false` | `const visible = persistenceVisible ? 1 : 0` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:856` | composition with `dsh-session` but no session-persistence plugin | depends on the optional peer (`vendor/dsh-harness/packages/session-query/session-query-sqlite/package.json:41`), injected at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:247`; the flag also feeds `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:820` and `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:833` |
| `B15` | event-search target resolution | the returned `session` header comes from the live row (generation `live:<n>`) or, for a disk-only id, from `persisted_sessions`; an unknown id yields `SESSION_QUERY_SESSION_NOT_FOUND` | `if (live !== undefined) {` | `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:721` | `searchEvents({ sessionId: <disk-only id>, query: 'x' })` → header from the persisted row | persisted fallback at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:731`, not-found at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:738`; not-found is the default for an id neither corpus knows |

Excluded, because the caller cannot tell the difference:

- abort handling (`SESSION_QUERY_ABORTED`, `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:1087`) — the caller supplied the signal; every checkpoint produces the same code and leaves the corpus in the same state.
- the closed-index guard (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:384`) — disposal race only; it returns the same `SESSION_QUERY_INDEX_FAILED` payload as `B03`.
- `journalMode` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:209`, applied at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/schema.ts:70`) — a validated four-way config value whose only observable is the journal files beside `path`, which no query result reflects.
- per-field config validators and `sanitizeFtsText`/`normalizeMarkedText` — preparation and integrity guards with no distinct response; the visible config failure is `defaultLimit > maxLimit` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:1057`) → `SESSION_QUERY_INVALID_CONFIG` at mount.

## Selection paths

```mermaid
flowchart TD
  E1(["mount plugin: config.path, openAt default 'startup'<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:206"])
  P_A{"this.config.openAt === 'startup'<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:265"}
  B02["B02 index opened at activation"]
  E2(["ctx.sessionQuery.searchSessions / searchEvents<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:268 / 296"])
  P_D{"this.config.openAt !== 'never'<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:339"}
  B01["B01 SESSION_QUERY_SEARCH_DISABLED"]
  I1(["index open: _ensureReady<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:369"])
  P_M{"isAbort(error)<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:374"}
  B03["B03 SESSION_QUERY_INDEX_FAILED"]
  P_B{"applicationId !== 0 && applicationId !== SESSION_QUERY_SQLITE_APPLICATION_ID<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/schema.ts:58"}
  B04["B04 foreign database refused"]
  P_C{"version !== SESSION_QUERY_SQLITE_SCHEMA_VERSION<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/schema.ts:66"}
  B05["B05 derived schema reset"]
  P_H{"const limit = value ?? limits.defaultLimit<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:370"}
  B10["B10 page size: defaultLimit 20"]
  P_I{"values.length === 0<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:391"}
  B11["B11 filter matches nothing"]
  P_J{"availability.length === 1<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:165"}
  B12["B12 availability: live / persisted / both"]
  P_Q{"count > SQLITE_FTS5_OUTER_PREDICATE_LIMIT<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:50"}
  B06["B06 SESSION_QUERY_INVALID_FILTER"]
  P_E{"normalized.cursor === undefined<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:281"}
  B07["B07 first page at offset 0"]
  P_F{"decoded.version !== 1<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:993"}
  B08["B08 SESSION_QUERY_INVALID_CURSOR"]
  P_G{"decoded.generation !== generation<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:1003"}
  B09["B09 SESSION_QUERY_STALE_CURSOR"]
  P_K{"persistenceVisible ? 1 : 0<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:856"}
  B14["B14 persisted corpus hidden"]
  P_N{"AND NOT EXISTS (SELECT 1 FROM temp.live_sessions AS ls WHERE ls.id = pd.session_id)<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:821"}
  B13["B13 live shadows persisted"]
  P_L{"live !== undefined<br/>vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:721"}
  B15["B15 searchEvents target: live / persisted / not found"]

  E1 --> P_A
  P_A -- "yes: opened now, failure surfaces at mount" --> B02
  P_A -- "yes" --> I1
  P_A -- "no: 'first-search' or 'never'" --> E2
  E2 --> P_D
  P_D -- "no: openAt 'never'" --> B01
  P_D -- "yes" --> I1
  I1 --> P_M
  P_M -- "no: wrapped with cause" --> B03
  P_M -- "then validate the opened file" --> P_B
  P_B -- "yes: foreign application_id" --> B04
  P_B -- "no" --> P_C
  P_C -- "yes: schema drift" --> B05
  P_C -- "no" --> P_H
  P_H -- "omitted" --> B10
  P_H -- "given, within 1..maxLimit" --> P_I
  P_I -- "yes: empty IN list" --> B11
  P_I -- "no" --> P_J
  P_J -- "single value" --> B12
  P_J -- "other filter kinds" --> P_Q
  P_Q -- "yes" --> B06
  P_Q -- "no" --> P_E
  P_E -- "yes: default" --> B07
  P_E -- "no: opaque cursor" --> P_F
  P_F -- "yes" --> B08
  P_F -- "no" --> P_G
  P_G -- "yes" --> B09
  P_G -- "no" --> P_K
  P_K -- "0: no sessionPersistence mounted" --> B14
  P_K -- "1" --> P_N
  P_N -- "live row exists" --> B13
  P_N -- "no live row" --> P_L
  P_L -- "yes" --> B15
  P_L -- "no: persisted row, else not found" --> B15
```

## Invariants and traps

- Every accepted search runs under one serialized tail — `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:388`. Removing it lets two `BEGIN IMMEDIATE` transactions (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:454`) share one handle.
- The generation a cursor is checked against advances only after `COMMIT` — `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:488`, with the durable value written inside the transaction at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:463`. Bumping it before the commit makes `B09` fire for pages that never changed.
- The live corpus lives only in `temp.` tables — `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/schema.ts:143` and `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/schema.ts:158`. Promoting `live_sessions`/`live_docs` to main tables turns a disposable index into a stale second copy of session state.
- Live shadows persisted in SQL, never by deleting the persisted row — `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:821`. Reordering this changes which corpus a resumed session's hits come from (`B13`).
- The derived database proves ownership before it mutates anything: `application_id` written at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/schema.ts:104`, checked at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/schema.ts:58`, with the ordering comment at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/schema.ts:68`. Moving the `journal_mode`/schema execs above that check rewrites foreign databases.
- The highlight sentinels must never survive into indexed text — stripped at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:603` and mapped at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:232`, because `makeSnippet` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:269`) and the `match_count` arithmetic (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:846`) read them as markers.
- Caller text is always one quoted phrase, never FTS5 syntax — `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/query.ts:224`.
- Single-process owner of `path` — not enforced. Nothing locks the database file; two mounts of the same path interleave writes and both believe they own `global_generation`.
- `path` must not be the session-persistence database — not enforced beyond `B04`: a persistence file that happens to be empty or already carries this `application_id` would be adopted as a derived index.

## Verify

```
pnpm exec vitest run packages/session-query/session-query-sqlite/tests/query.spec.ts
pnpm exec vitest run packages/session-query/session-query-sqlite/tests/sqlite.spec.ts
pnpm exec vitest run --config vitest.e2e.config.ts packages/session-query/session-query-sqlite/tests/load-path.e2e.ts
pnpm run typecheck
```

Run from `vendor/dsh-harness`. The unit specs cover normalization/predicate compilation and the schema,
reconciliation, and cancellation lifecycle; the e2e file boots the real Loader path. None of them run under the
default `test:e2e` provider suite.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds three files (`index.ts`, `query.ts`,
`schema.ts`), and the shared query model lives in the sibling package `../session-query`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/session-query/session-query-sqlite`
<!-- study:end -->
