# @deepseek-ai/dsh-file-reference-local

<!-- study:begin -->
## Scope

Local-filesystem provider for the `ctx.fileReferences` capability seam: for one agent's current working directory it turns the path text following `@` into ranked, path-only `FileReferenceCandidate`s (kind `file` or `directory`) for a host UI's completion list, with a bounded recursive index, no file contents, and no symlink traversal. It also owns the model-visible `context:file-reference` system-prompt section, but only when the agent can actually open what the user references. The service definition, the prompt text, and the `@`-mention grammar belong to `@deepseek-ai/dsh-file-reference`; this package only supplies the local-filesystem implementation and re-exports the grammar.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `LocalFileReferenceService` (Cordis plugin, default export) | mount `@deepseek-ai/dsh-file-reference-local` in `cordis.yml`; `inject = ['agents', 'workingDirectory']` | `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:45` |
| `ctx.fileReferences.list(agent, query, signal)` | host UI called per keystroke with the text after `@` / `@"` | `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:116` |
| `new WorkspaceFileSearch(root, config)` + `.list(rawQuery, signal)` | subpath import `@deepseek-ai/dsh-file-reference-local/search` | `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:84` |
| `FILE_REFERENCE_PROMPT`, `activeAtToken`, `formatFileMention` (re-exports) | import from the package root | `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:31` |

The re-exports are pass-throughs (`vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:32`): grammar and prompt behaviour is owned by `vendor/dsh-harness/packages/context/file-reference/src/index.ts:20` and its `grammar.ts`, and gets no rows here.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | config rejected at load | the provider fails to mount; the constructor throws `file-reference-local: maxResults must be a positive safe integer` (siblings for `maxEntries` and `excludedDirectories`) | `!Number.isSafeInteger(config.maxResults) \|\| config.maxResults <= 0` | `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:133` | `config: { maxResults: 0 }` in `cordis.yml` | same validation for `maxEntries` at `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:136` and for empty or `/`-containing basenames at `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:139`; defaults 20 / 50 000 / 15 basenames at `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:61`; `WorkspaceFileSearch` repeats the check for direct importers at `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:96` |
| `B02` | no `@` guidance | the `context:file-reference` section renders as the empty string; the model gets no instructions for interpreting referenced paths | `agent.ctx.tools.get('read', agent) === undefined` | `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:74` | agent preset that omits the `read` tool but still shows `@` completion | model-visible; `text` is a thunk re-evaluated per request, so losing `read` later hides the section too; `cross: dsh-tools` |
| `B03` | guidance emitted | the same section renders `FILE_REFERENCE_PROMPT` verbatim into the model's system prompt | `: FILE_REFERENCE_PROMPT` (the ternary's fall-through arm) | `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:74` | shipped profile where `read` is mounted | model-visible text is owned by `dsh-file-reference`, not this unit; section name `context:file-reference`, order from `getSectionOrder('FILE_REFERENCE')` at `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:72`; `cross: dsh-system-prompt` |
| `B04` | index rebuilt for new cwd | completions reflect the new working directory; the old index is disposed, so the next bare query pays one full traversal | `cached?.cwd !== cwd` | `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:123` | user changes the Session directory, then types `@` | `cwd` comes from `this.ctx.workingDirectory.ensure(agent, signal)` at `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:121`; `cross: dsh-working-directory` |
| `B05` | default: cached index reused | repeat queries in the same directory answer from the existing `WorkspaceFileSearch` — no new traversal, same candidate set | `cached.search.list(query, signal)` (no predicate on the fall-through) | `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:128` | two consecutive `@ind` queries in one directory | default path of `list()`; the cache is per `Agent` in `searches`, `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:54` |
| `B06` | bare `@` lists the root | up to `maxResults` root entries as candidates, directories first on ties; no fuzzy filtering because the query is empty | `query === ''` | `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:119` | `@` alone | routed to `listDirectory('', '', signal)` at `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:120`; `query` is `rawQuery.replaceAll('\\', '/')` at `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:117` |
| `B07` | typed directory lists one level | entries of exactly that subdirectory, prefixed with the typed path, directories carrying a trailing `/` | `slash >= 0` | `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:119` | `@src/` or `@vendor/dsh-harness/` | `directory = query.slice(0, slash + 1)` and the `fragment` after it, `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:120`; an excluded segment short-circuits to `[]`, see `B10` |
| `B08` | default: bare fuzzy query | the whole bounded index is filtered and ranked; at most `maxResults` path candidates, `directory` before `file` on equal score | `await this.indexFor(signal)` (no `/` in the normalized query) | `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:124` | `@indx` with no slash | default path of `WorkspaceFileSearch.list`; output capped at `ranked.slice(0, limit)` where `limit = config.maxResults`, `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:327` |
| `B09` | dotfile omitted from a listing | a `.`-prefixed entry is invisible while the typed fragment does not itself start with `.`; typed `@.gi` reveals `.github/` | `entry.name.startsWith('.') && !fragment.startsWith('.')` | `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:245` | `@src/` in a directory holding `.env` returns no `.env` candidate | the escape hatch is the fragment, not the directory; the global-query analogue is `B12` |
| `B10` | excluded basenames never offered | typing `@node_modules/` returns no candidates (empty list, not an error), and excluded basenames are absent from both listings and the index | `displayDirectory.split('/').some(segment => this.excludedDirectories.has(segment))` | `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:239` | `@node_modules/` in a workspace that has `node_modules` | the same set prunes traversal at `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:222` and listing entries at `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:247`; the default list deliberately omits `lib` (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:31`); override via `Config.excludedDirectories` |
| `B11` | unresolvable directory yields nothing | `@gone/` or `@link/` returns `[]`: no candidates, no throw, the caret keeps working | `status.isSymbolicLink() \|\| !status.isDirectory()` | `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:275` | `@link/` where `link` is a directory symlink | escaping the root is rejected earlier by `fromRoot === '..' \|\| fromRoot.startsWith(\`..${sep}\`)` at `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:265`; a missing entry hits the `lstat` catch at `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:276`; `absolute === undefined` returns `[]` at `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:241` |
| `B12` | dot paths hidden from fuzzy queries | a bare query never matches a path with a hidden segment; `@.github` and `@src/.x` do match | `query.startsWith('.') \|\| query.includes('/.')` | `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:308` | `@workf` does not offer `.github/workflows/ci.yml` | applied as a filter before ranking (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:126`), so it removes the candidate from the count, not only from the top |
| `B13` | index capped at `maxEntries` | the index stops at `maxEntries` files+directories in breadth-first order, so deeper paths silently miss from bare fuzzy results while `@dir/` still lists them | `indexed.length < this.config.maxEntries` | `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:204` | `maxEntries: 50000` in a monorepo with 80 000 entries: a leaf under a late-alphabet package never appears for `@` | limit is per agent workspace, default `DEFAULT_FILE_SEARCH_MAX_ENTRIES` at `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:18`; the loop also breaks mid-directory at `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:228` |
| `B14` | no fuzzy match dropped | the candidate is absent from the result set: no score tier applies | `subsequence === undefined` | `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:341` | `@zzqq` against `src/index.ts` returns `[]` | tiers above it decide order: name equal 1000, name prefix 900, name substring 700, full-path substring 500, subsequence 300, all plus 25 for directories (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:336`); ties break on kind, then (non-empty query only) shorter path, then text (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:322`) |
| `B15` | unreadable root rejects the query | `list()` rejects instead of publishing an empty index; a previously settled index keeps answering and the next query retries | `cursor === 0` | `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:215` | workspace root deleted or permission-denied between queries | the root read has no `catch` (`readWorkspaceRoot`, `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:284`), while an unreadable subtree returns `[]` at `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:297` so only its own candidates are lost |

Excluded, because the caller cannot tell the arms apart:

- `existing !== undefined` (`vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:69`) — idempotency guard for repeated agent announcements; both arms leave the same installed fiber.
- `fiber === undefined` (`vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:82`), `this.generation !== undefined` (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:173`), `if (this.disposed) return entries` (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:186`) — cleanup and reuse guards; a prompt-cleanup failure is only logged at `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:85`.
- `settled.startedAt < this.invalidations` (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:162`) — freshness: the stale entry set is what the caller would have received anyway; observable as latency only.
- `this.generation?.controller.abort(...)` inside `dispose()` (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:147`) — a disposed search answers `[]` (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:116`), which is `B11`-shaped to the caller.

## Selection paths

Service lifecycle and the provider call:

```mermaid
flowchart TD
  E1(["mount plugin<br/>vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:45"]) --> P1{"!Number.isSafeInteger(config.maxResults) || config.maxResults <= 0<br/>vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:133"}
  P1 -- "true" --> B01["B01 config rejected at load"]
  P1 -- "false" --> E2(["agent created or listed<br/>vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:92"])
  E2 --> P2{"agent.ctx.tools.get('read', agent) === undefined<br/>vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:74"}
  P2 -- "true" --> B02["B02 no @ guidance"]
  P2 -- "false" --> B03["B03 guidance emitted"]
  E3(["ctx.fileReferences.list(agent, query, signal)<br/>vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:116"]) --> P3{"cached?.cwd !== cwd<br/>vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:123"}
  P3 -- "true" --> B04["B04 index rebuilt for new cwd"]
  P3 -- "false" --> B05["B05 default: cached index reused"]
```

Search dispatch, listing, ranking and traversal:

```mermaid
flowchart TD
  E4(["WorkspaceFileSearch.list(rawQuery, signal)<br/>vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:114"]) --> P4{"query === ''<br/>vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:119"}
  P4 -- "true" --> B06["B06 bare @ lists the root"]
  P4 -- "false" --> P5{"slash >= 0<br/>vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:119"}
  P5 -- "true" --> B07["B07 typed directory lists one level"]
  P5 -- "false" --> B08["B08 default: bare fuzzy query"]
  E5(["listDirectory(displayDirectory, fragment, signal)<br/>vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:234"]) --> P6{"displayDirectory.split('/').some(segment => this.excludedDirectories.has(segment))<br/>vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:239"}
  P6 -- "true" --> B10["B10 excluded basenames never offered"]
  P6 -- "false" --> P7{"status.isSymbolicLink() || !status.isDirectory()<br/>vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:275"}
  P7 -- "true" --> B11["B11 unresolvable directory yields nothing"]
  P7 -- "false" --> P8{"entry.name.startsWith('.') && !fragment.startsWith('.')<br/>vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:245"}
  P8 -- "true" --> B09["B09 dotfile omitted from a listing"]
  P8 -- "false" --> E6(["rankCandidates(candidates, query, limit)<br/>vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:312"])
  E6 --> P9{"subsequence === undefined<br/>vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:341"}
  P9 -- "undefined" --> B14["B14 no fuzzy match dropped"]
  E7(["scanWorkspace(signal)<br/>vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:201"]) --> P10{"cursor === 0<br/>vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:215"}
  P10 -- "true" --> B15["B15 unreadable root rejects the query"]
  P10 -- "false" --> P11{"indexed.length < this.config.maxEntries<br/>vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:204"}
  P11 -- "false" --> B13["B13 index capped at maxEntries"]
  E8(["indexed.filter(candidate => visibleForGlobalQuery(candidate.path, query))<br/>vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:126"]) --> P12{"query.startsWith('.') || query.includes('/.')<br/>vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:308"}
  P12 -- "false" --> B12["B12 dot paths hidden from fuzzy queries"]
```

## Invariants and traps

- **One index per agent, keyed by cwd, disposed on cwd change** — the map entry is replaced and the old search disposed before the new one is built (`vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:122`), and `agent/disposed` disposes it again at `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:94`. Skipping either leaves a traversal alive for a workspace nobody is in.
- **A disposed search answers `[]`, never an error** (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:116`) — a host UI cannot distinguish "provider gone" from "no matches"; treat `[]` as empty, not as a retry signal.
- **Caller cancellation must not kill the shared traversal** — `list()` aborts only this caller's wait (`waitForPromise`, `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:366`), while `dispose()` is the only thing that aborts `generation.controller` (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:147`). Passing the caller's signal into `scanWorkspace` would cancel the index for every other query.
- **Stale-while-revalidate is deliberate**: an invalidated index keeps returning its settled entries while the replacement builds (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:160`) and a background refresh failure is swallowed so the stale set survives (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:163`). Freshness is pushed only by a `session/event` of type `tool/result` (`vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:99`): files created outside tool calls do not invalidate — not enforced.
- **A settled empty index must never be published over good entries**, which is why the root read has no fallback (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:215`) — not enforced by a type, only by the comment there and `readWorkspaceRoot`'s absent `catch`.
- **`maxResults` is enforced in exactly one place**, `ranked.slice(0, limit)` (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:327`); the directory-listing and fuzzy paths both funnel through `rankCandidates`, so a new return path that skips it breaks the configured bound silently.
- **`excludedDirectories` values are validated as basenames** (`vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:139`) because traversal and listing compare `entry.name` only (`vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:222`); a value containing `/` would never match and would silently stop filtering.
- **Model-visible text is a thunk, not a snapshot** (`vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:74`): guidance toggles with the agent's current tool set on every request, so the "read is absent" arm is reachable on a live agent.
- **Abort is checked at entry** (`signal.throwIfAborted()`, `vendor/dsh-harness/packages/context/file-reference-local/src/search.ts:115`) — an already-aborted signal rejects rather than returning `[]`; empty results and cancellation are deliberately different outcomes.

## Verify

From the repository root:

```
cd vendor/dsh-harness
pnpm vitest run packages/context/file-reference-local/tests/search.spec.ts
pnpm vitest run packages/context/file-reference-local/tests/service.spec.ts
```

`vendor/dsh-harness/packages/context/file-reference-local/tests/search.spec.ts:101` covers the listing, dot and exclusion rules; the same file covers the stale-index swap at `vendor/dsh-harness/packages/context/file-reference-local/tests/search.spec.ts:176`, the unreadable-root rejection at `vendor/dsh-harness/packages/context/file-reference-local/tests/search.spec.ts:197`, the entry cap at `vendor/dsh-harness/packages/context/file-reference-local/tests/search.spec.ts:272` and caller cancellation at `vendor/dsh-harness/packages/context/file-reference-local/tests/search.spec.ts:301`. `vendor/dsh-harness/packages/context/file-reference-local/tests/service.spec.ts:114` covers the cwd change; `vendor/dsh-harness/packages/context/file-reference-local/tests/service.spec.ts:133` covers invalidation and disposal. The repo-wide `pnpm run test:coverage` is the per-file coverage gate; no build step is needed to read this unit.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The seam definition (`FileReferenceService.list`, `FILE_REFERENCE_PROMPT`) and the `@`-mention grammar live in a sibling unit at `vendor/dsh-harness/packages/context/file-reference/src/index.ts:29` and are re-exported at `vendor/dsh-harness/packages/context/file-reference-local/src/index.ts:31`; the working-directory contract is owned by `@deepseek-ai/dsh-working-directory`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/context/file-reference-local`
<!-- study:end -->
