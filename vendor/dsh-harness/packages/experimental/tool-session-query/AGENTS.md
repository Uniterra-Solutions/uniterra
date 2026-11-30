# @deepseek-ai/dsh-tool-session-query

<!-- study:begin -->
## Scope

Mounting this plugin adds one fixed prompt section and five read-only tools that let a model read history it is not currently in: `session_search` (where did we do this before), `session_event_search` (where in one session), `session_trace` (lineage of a session), `session_event_trace` (replacements and cited sources of one event), and `session_event_read` (one unabridged event plus neighbours). Every result is plain text, cursor-free, and capped by deployment config; authority to see another session is exact-string `cwd` equality with the caller session, so a caller without a `cwd` can only read itself. Failures cross one sanitizer that turns provider internals into a fixed model-safe code, and unauthorized lineage nodes are replaced by id-free markers rather than being dropped silently.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin mount | `apply(ctx, { maxSearchResults?, searchTimeoutMs? })` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:57` |
| Tool `session_search` | `session_search { query, session_ids?, created_at_from?, created_at_to?, parent_session_ids?, include_root_sessions?, availability?, event_seq_from?, event_seq_to?, event_time_from?, event_time_to?, event_types?, event_surfaces? }` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:65` |
| Tool `session_event_search` | `session_event_search { query, session_id?, seq_from?, seq_to?, time_from?, time_to?, event_types?, surfaces? }` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:75` |
| Tool `session_trace` | `session_trace { session_id? }` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:85` |
| Tool `session_event_trace` | `session_event_trace { session_id?, seq }` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:95` |
| Tool `session_event_read` | `session_event_read { session_id?, seq, before?, after? }` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:108` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | invalid deployment config | mount throws `TypeError: tool-session-query: maxSearchResults must be a positive safe integer`; no prompt section, no tools | `!Number.isSafeInteger(maxSearchResults) \|\| maxSearchResults < 1` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:127` | cordis config `maxSearchResults: 0` | defaults come from `vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:37` (`maxSearchResults` 100) and `vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:38` (`searchTimeoutMs` 30000, upper bound `MAX_TIMER_DELAY_MS`); the timeout twin is `vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:130` |
| `B02` | search without a workspace | call fails `SESSION_QUERY_TOOL_UNAUTHORIZED`, "cross-session search is unavailable because the caller session has no workspace" | `cwd === undefined` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:63` | a session created without a working directory calls `session_search { query: "deploy" }` | no query is ever run; same guard shape for id authorization at `vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:82` |
| `B03` | empty or NUL query | call fails `SESSION_QUERY_INVALID_QUERY` before any `ctx.sessionQuery` call | `query.length === 0` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/input.ts:128` | `session_search { query: "   " }` | whitespace is trimmed and collapsed first (`vendor/dsh-harness/packages/experimental/tool-session-query/src/input.ts:127`); the NUL variant is `vendor/dsh-harness/packages/experimental/tool-session-query/src/input.ts:134`, same code |
| `B04` | parent-session narrowing | a `parent` filter is applied; when no requested parent survives authorization and `include_root_sessions` is false, the text is exactly `No prior session matches found.` and the provider is never asked | `requestedParentIds !== undefined \|\| args.include_root_sessions === true` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:80` | `session_search { query: "x", parent_session_ids: ["<id from another cwd>"] }` | empty early return at `vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:87`; `include_root_sessions: true` appends `null` (`vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:86`); requested ids are deduplicated at `vendor/dsh-harness/packages/experimental/tool-session-query/src/input.ts:106` |
| `B05` | accepted hit | default result path: each hit whose header passes workspace equality and is not the caller appears with title, creation time, parent (`root` / id / `[outside workspace]`), availability, best-match line and snippet | `hit.header.id !== caller.id && workspaceAccess.recordAuthorized(hit, caller)` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:101` | `session_search { query: "deploy" }` from a session with a `cwd` | default; header equality is re-derived at `vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:97` (self requires identical `cwd`), so engine output is not trusted |
| `B06` | result cap reached | text ends with `Result cap reached. Narrow the query or add filters to find additional matches.`; no cursor or continuation is offered | `items.length === maxResults` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:256` | 101 accepted hits with default `maxSearchResults: 100` | cap is checked per accepted item (`vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:256`), so a page larger than the remaining budget is truncated, not over-returned |
| `B07` | repeated continuation cursor | call fails `SESSION_QUERY_INVALID_CURSOR`, "session search continuation is invalid", instead of paging forever | `seen.has(page.nextCursor)` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:262` | a provider returns the same `nextCursor` twice | the raw message ("provider repeated a continuation cursor") is replaced by the sanitizer (`vendor/dsh-harness/packages/experimental/tool-session-query/src/service-boundary.ts:44`); both search tools share this loop |
| `B08` | current-session event search stops before this step | events of the invoking step and later are invisible even if the query matches them | `sessionId === caller.id` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:128` | `session_event_search { query: "todo" }` with no `session_id`, called from step N | default for the own-session case; clamp at `vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:132` uses `(stepStartSeq ?? 0) - 1` |
| `B09` | inverted event range renders empty | text is `No prior event matches found.` (plus the session header) rather than a failure | `range.from !== undefined && range.to !== undefined && range.from > range.to` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:135` | `session_event_search { query: "x", seq_from: 9, seq_to: 3 }` | distinct from `vendor/dsh-harness/packages/experimental/tool-session-query/src/input.ts:149`, which *throws* `SESSION_QUERY_INVALID_FILTER` when the inversion is visible before the clamp |
| `B10` | target defaults to the caller session | omitting `session_id` reads the caller's own session and never fails target authorization | `args.session_id === undefined ? caller.id : brandString<SessionIdValue>(args.session_id)` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:71` | `session_trace {}` or `session_event_read { seq: 42 }` | default for all four target-taking tools; `authorizeTarget` short-circuits on the same id (`vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:80`) |
| `B11` | cross-session target rejected | `SESSION_QUERY_TOOL_UNAUTHORIZED`, "session target is outside the caller workspace" — identical for a nonexistent id and a foreign-workspace id | `records.length !== 1` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:88` | `session_event_read { session_id: "<id from another cwd>", seq: 1 }` | the probe filters on `{kind:'id'}` **and** the caller's `cwd` (`vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:84-87`); a caller without `cwd` is rejected earlier at `vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:82` |
| `B12` | unavailable title | the title cell reads `untitled (title unavailable: <CODE>)`; an unauthorized reason rethrows instead | `observation.status === 'rejected'` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:146` | title projection missing for a hit → `untitled (title unavailable: SESSION_QUERY_PERSISTENCE_FAILED)` | rethrow for `SESSION_QUERY_TOOL_UNAUTHORIZED` at `vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:170`; suffix assembled at `vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:239` |
| `B13` | ancestor chain truncated at boundary | the remaining ancestors collapse to one `- [outside workspace boundary]` line and no hidden ids | `!workspaceAccess.recordAuthorized(ancestor, caller)` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:180` | a target session whose parent lives in another `cwd` | also set when `ancestors.length === trace.ancestors.length && !trace.complete` (`vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:186`); `Ancestors: - none (target is a root session)` is the no-boundary, no-ancestor text (`vendor/dsh-harness/packages/experimental/tool-session-query/src/presentation.ts:122`) |
| `B14` | unauthorized descendant subtree | nested `- [outside workspace subtree]` marker at that depth, id withheld, and that node's children are not walked | `!recordAuthorized(current.node.session, caller)` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:186` | a visible session with one child in a sibling workspace | iteration continues at `vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:188` without enqueuing children (`vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:195`) |
| `B15` | unknown failure sanitized | call fails with the fixed `SESSION_QUERY_TOOL_FAILED` / "session query operation failed"; diagnostic text (paths, stacks) goes only to `ctx.logger.warn` | `failure !== undefined && failure.code !== 'SESSION_QUERY_TOOL_FAILED'` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/service-boundary.ts:130` | an engine throws a bare `Error` mentioning a filesystem path | default of the sanitizer; a known-safe `SessionQueryErrorCode` keeps its message, `SESSION_QUERY_INVALID_CONFIG` and `SESSION_QUERY_SOURCE_CONFLICT` deliberately collapse to the generic code (`vendor/dsh-harness/packages/experimental/tool-session-query/src/service-boundary.ts:38-41`, `vendor/dsh-harness/packages/experimental/tool-session-query/src/service-boundary.ts:86-89`), cancellation is rethrown unchanged (`vendor/dsh-harness/packages/experimental/tool-session-query/src/service-boundary.ts:111`) |

Excluded, because no caller-observable decision changes: the `presentCall` renderers (`vendor/dsh-harness/packages/experimental/tool-session-query/src/presentation.ts:211-241`) only choose a card title; the `page.items` loop shape and `signal.throwIfAborted()` polls (`vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:250-255`) are cancellation plumbing already covered by `B15`; `seq`/`before`/`after` integer guards (`vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:202`, `vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:219-222`) throw the same `SESSION_QUERY_INVALID_FILTER` family as `B09`'s inverted-range throw; `headerAuthorized`'s self branch (`vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:96`) is folded into `B05`'s trigger; the observed-header re-check (`vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:105`) reuses the `B11` failure and is recorded under Invariants; `formatTime`, `availabilityText` and `seqList` are formatting only.

## Selection paths

```mermaid
flowchart TD
  E0(["mount tool-session-query"])
  P0{"!Number.isSafeInteger(maxSearchResults) \|\| maxSearchResults < 1<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:127"}
  B01["B01 mount TypeError"]
  R0(["prompt section + five tools registered"])

  E1(["session_search { query }"])
  P1{"cwd === undefined<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:63"}
  B02["B02 search unavailable without workspace"]
  P2{"query.length === 0<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/input.ts:128"}
  B03["B03 empty or NUL query rejected"]
  P3{"requestedParentIds !== undefined \|\| args.include_root_sessions === true<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:80"}
  P4{"parentValues.length === 0<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:87"}
  B04["B04 parent narrowing, possibly empty text"]
  P5{"hit.header.id !== caller.id && recordAuthorized(hit, caller)<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:101"}
  R1(["hit omitted from result set"])
  P6{"items.length === maxResults<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:256"}
  B06["B06 result cap reached"]
  P7{"seen.has(page.nextCursor)<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:262"}
  B07["B07 repeated cursor rejected"]
  B05["B05 default: authorized hits, caller excluded"]

  E0 --> P0
  P0 -- "yes" --> B01
  P0 -- "no" --> R0
  E1 --> P1
  P1 -- "yes" --> B02
  P1 -- "no" --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  P3 -- "yes" --> P4
  P3 -- "no" --> P5
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "no" --> R1
  P5 -- "yes" --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> B05
```

```mermaid
flowchart TD
  E2(["session_event_search { query, session_id?, seq_from?, seq_to? }"])
  E3(["session_trace { session_id? }"])
  E4(["session_event_trace { session_id?, seq }"])
  E5(["session_event_read { session_id?, seq, before?, after? }"])

  P8{"sessionId === caller.id<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:128"}
  C1(["range.to = Math.min(range.to ?? Number.MAX_SAFE_INTEGER, (stepStartSeq ?? 0) - 1)<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:132"])
  B08["B08 current-step events invisible"]
  P9{"range.from !== undefined && range.to !== undefined && range.from > range.to<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:135"}
  B09["B09 inverted range renders empty"]

  P10{"args.session_id === undefined ? caller.id : brandString(args.session_id)<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:71"}
  B10["B10 default: target is the caller session"]
  P11{"records.length !== 1<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:88"}
  B11["B11 target outside caller workspace"]
  R2(["authorized target session"])
  P12{"observation.status === 'rejected'<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:146"}
  B12["B12 title unavailable suffix"]
  P13{"!workspaceAccess.recordAuthorized(ancestor, caller)<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:180"}
  B13["B13 ancestor boundary marker"]
  P14{"!recordAuthorized(current.node.session, caller)<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:186"}
  B14["B14 descendant subtree marker"]
  P15{"failure !== undefined && failure.code !== 'SESSION_QUERY_TOOL_FAILED'<br/>vendor/dsh-harness/packages/experimental/tool-session-query/src/service-boundary.ts:130"}
  R3(["known-safe code keeps its message"])
  B15["B15 generic SESSION_QUERY_TOOL_FAILED"]

  E2 --> P8
  P8 -- "yes" --> C1
  P8 -- "no" --> P9
  C1 --> B08
  C1 --> P9
  P9 -- "yes" --> B09
  P9 -- "no" --> P10
  E3 --> P10
  E4 --> P10
  E5 --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> P11
  P11 -- "yes" --> B11
  P11 -- "no" --> R2
  R2 --> P12
  P12 -- "yes" --> B12
  P12 -- "no" --> P13
  P13 -- "yes" --> B13
  P13 -- "no" --> P14
  P14 -- "yes" --> B14
  P14 -- "no" --> P15
  P15 -- "yes" --> R3
  P15 -- "no" --> B15
```

## Invariants and traps

- Every engine response is re-authorized against the caller before it is rendered: trace, event-search, event-trace and event-read all call `assertObservedTargetAuthorized` on the header that came back (`vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:157`, `vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:175`, `vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:209`, `vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:233`, enforced at `vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:105`). A provider that answers with a different or foreign session turns the whole call into `SESSION_QUERY_TOOL_UNAUTHORIZED`; removing one of those four calls re-opens a confused-deputy path.
- The caller's own session is authorized only when its header `cwd` still equals the caller's `cwd` (`vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:96`); the `cwd === undefined` early-return in `authorizeTarget` (`vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:80`) covers the id only, not the header.
- Cap arithmetic counts accepted items, and the cap check runs before the push (`vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:256-259`), so `items.length` can never exceed `maxSearchResults`; moving the check after the push over-returns by one.
- The own-session clamp can produce `to = -1` (`vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:132` with no step started). With no `seq_from` that `-1` reaches `assertNonNegativeSafeInteger` (`vendor/dsh-harness/packages/experimental/tool-session-query/src/input.ts:279`) and fails as `SESSION_QUERY_INVALID_FILTER`; only a model-supplied `seq_from` makes `B09`'s empty-text lane reachable. The comment at `vendor/dsh-harness/packages/experimental/tool-session-query/src/operations.ts:130-131` states the intent, and a caller observing "filters were rejected" on an otherwise plain search is seeing this lane.
- The two search tools page through generator cursors owned by the provider generation, so they are *not* marked `isConcurrencySafe` (`vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:65-83`); only the three exact read tools are (`vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:90`, `vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:103`, `vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:118`). Marking a search tool concurrency-safe would let sibling calls interleave with a live cursor.
- `readTitles` returns a `CompleteTitleMap` through a cast (`vendor/dsh-harness/packages/experimental/tool-session-query/src/workspace-access.ts:153`); a title requested for an id the provider omits leaves `titles.get(id)` `undefined` and `titleText` would throw. Not enforced.
- Error containment is total: the sanitizer's `try` wraps the logger call too, and a logger throw degrades to the generic failure (`vendor/dsh-harness/packages/experimental/tool-session-query/src/service-boundary.ts:137-140`). Any safe-code mapping change must keep `SESSION_QUERY_TOOL_FAILED` as the only generic endpoint, because callers switch on the code, not the message (`vendor/dsh-harness/packages/experimental/tool-session-query/src/service-boundary.ts:21-90`).
- No byte, token or character truncation happens here — rendered text is complete and the generic spill policy owns bounded inline output (`vendor/dsh-harness/packages/experimental/tool-session-query/src/presentation.ts:48-147`). Adding a local truncation would double-format results.

## Verify

```
pnpm vitest run packages/experimental/tool-session-query/tests/tool-session-query.spec.ts
pnpm vitest run packages/experimental/tool-session-query/tests/sqlite-integration.spec.ts
```

Both run from `vendor/dsh-harness/`; the second boots a real SQLite query engine through `ctx.sessionQuery`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/` holds eight six-line JSON title/description files and `tests/` holds the two specs cited above.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/tool-session-query`
<!-- study:end -->
