# @deepseek-ai/dsh-experimental-session-search

<!-- study:begin -->
## Scope

An optional profile bundle that gives every agent five read-only session-history tools. A caller selects the bundle in `dsh.profile.bundles` (or **Plugins → Install → Enable now**) and the profile composer applies one patch document, which inserts a single host group carrying two rows: a private `sessionQuery` provider backed by a `:memory:` SQLite index opened on the first search, and the consumer that registers `session_search`, `session_event_search`, `session_trace`, `session_event_trace` and `session_event_read` in the global tool layer. The unit itself carries no runtime code (`export {}`) and no state: every decision here is a value written into a row (`isolate`, `path`, `openAt`, an omitted `config`), a manifest display flag, or the addressing `id` a later layer overrides. What a caller observes is either the tool list of every agent on the next request, whether search works at all, and whether results survive a restart.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported bundle patch (`dsh.bundle.patch`) | a profile lists `@deepseek-ai/dsh-experimental-session-search` in `dsh.profile.bundles`; the composer resolves the manifest field and applies the document's `- insert:` list over the profile root | `vendor/dsh-harness/packages/experimental/session-search/package.json:41` |
| subpath export `./cordis.patch.yml` | `import.meta.resolve('@deepseek-ai/dsh-experimental-session-search/cordis.patch.yml')` — read directly by the composition spec instead of through the composer | `vendor/dsh-harness/packages/experimental/session-search/package.json:22` |
| bundle manifest metadata | read by the plugin manager when it lists the profile's bundles (the `dsh.bundle` block) | `vendor/dsh-harness/packages/experimental/session-search/package.json:39` |
| package root module | `import '@deepseek-ai/dsh-experimental-session-search'` — resolves to an empty module namespace | `vendor/dsh-harness/packages/experimental/session-search/src/index.ts:2` |
| five agent tools (delegated) | tool calls `session_search`, `session_event_search`, `session_trace`, `session_event_trace`, `session_event_read` | `vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:66` |

The first three are one artifact: the same YAML document, read by the composer or by a test. The tool surface is not implemented here — the tool row mounts `@deepseek-ai/dsh-tool-session-query` (sibling study), and the index below it is `@deepseek-ai/dsh-session-query-sqlite` (sibling study); this file keeps only the boundary rows and their config values.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | group is one disposable unit | enabling mounts the provider and the tool row together; switching the bundle off removes both, and the index is released with them | `group: true` (config `optional-session-search`) | `vendor/dsh-harness/packages/experimental/session-search/cordis.patch.yml:4` | Enable now, search once, switch the bundle off: the five tools disappear and the next enable rebuilds the index from scratch | the group's own id is `optional-session-search` (`:2`); the engine closes through its own effect at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:260` |
| `B02` | isolated `sessionQuery` provider | the tools search the bundle's own index, not the host's; host `ctx.sessionQuery` keeps serving exact reads, titles and lineage while refusing full-text search | `sessionQuery: true` (under `isolate`) | `vendor/dsh-harness/packages/experimental/session-search/cordis.patch.yml:6` | enable the bundle in Web: the sidebar search still matches titles only, while `session_search` returns content hits | cross: base mounts the shared row disabled at `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:161`, and `_assertSearchEnabled` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:338`, guard `:339`) throws `SESSION_QUERY_SEARCH_DISABLED` at `:340` — without this isolate the tools would hit that provider |
| `B03` | index lives only in memory | no index file is written; results cover only the current runtime, so a restart (or off/on) silently loses every previously indexed hit until the next searches rebuild it | `path: ':memory:'` | `vendor/dsh-harness/packages/experimental/session-search/cordis.patch.yml:11` | search a term, restart the app, search it again: the pre-restart matches are gone | `path` is required by the engine schema (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:207`), so it cannot be dropped by an override |
| `B04` | index opens on first search | boot does not touch SQLite; the first `session_search` pays the open and indexing cost, later calls reuse the same open handle for the lifetime of the bundle | `openAt: first-search` | `vendor/dsh-harness/packages/experimental/session-search/cordis.patch.yml:12` | fresh launch: startup is fast, the first search is the slow one | schema default is `startup` and the only other accepted value is `never` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:208`) |
| `B05` | tool row mounts with schema defaults | one search returns at most 100 hits and is cut off by a 30000 ms tool deadline; a broader query is truncated rather than rejected | `- id: optional-tool-session-query` with no `config:` key on the row | `vendor/dsh-harness/packages/experimental/session-search/cordis.patch.yml:13` | `session_search` with a one-word query over a large workspace: 100 hits, not the full set | default path of the tool row; defaults are `DEFAULT_MAX_SEARCH_RESULTS` 100 and `DEFAULT_SEARCH_TIMEOUT_MS` 30000 (`vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:22`, `:25`, schema `:36`) |
| `B06` | hidden from the default plugin lists | the bundle's card is not listed by default; it appears only while installed/selected or when the user searches for it | `"listedByDefault": false` | `vendor/dsh-harness/packages/experimental/session-search/package.json:42` | open Plugins on a fresh desktop profile: no session-search card | cross: the plugin manager reads the field at `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:563` and treats a non-boolean as a metadata diagnostic, not a load error (`:565`) |
| `B07` | shipped off (default) | a default profile composes only the base bundle, so no session-search row mounts: no isolated provider, no five tools, `session_search` is unknown to the model | `export const DEFAULT_PROFILE_BUNDLES: readonly string[] = ['@deepseek-ai/dsh-base']` | `vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:45` | `dsh --profile headless "search my earlier sessions"` on a profile that never selected the bundle | default path of this unit; cross: `dsh-official-bundles` owns the default list, and the bundle is only an entry in `OPTIONAL_BUNDLES` (`:59`) |
| `B08` | a later layer overrides a row by id | the override replaces the whole `config` block of that row, so the new values win and every key the override omits must come from the schema default or the load fails | `id: optional-session-query-sqlite` (the row is addressed by this exact id) | `vendor/dsh-harness/packages/experimental/session-search/cordis.patch.yml:8` | a profile patch setting `openAt: startup` on `optional-session-query-sqlite` without `path` fails the load, because `path` is required | cross: the override assigns per key, `target[key] = value` (`vendor/dsh-harness/vendor/include/src/patch.ts:104`); the other addressable id is `optional-tool-session-query` (`:13`) |
| `B09` | package root import is empty | an importer gets an empty module namespace — no default export, no service class, nothing to construct; the runtime exists only via the patch document | `export {}` | `vendor/dsh-harness/packages/experimental/session-search/src/index.ts:2` | `import '@deepseek-ai/dsh-experimental-session-search'` in a script: the import succeeds and yields nothing | the `main`/`types` fields point at `lib/index.js` / `lib/types/index.d.ts` (`vendor/dsh-harness/packages/experimental/session-search/package.json:15`), both built from this file — not enforced by any test that the file stays empty |

Excluded, because the caller cannot tell which way they went:

- `- insert:` (`cordis.patch.yml:1`) — the patch operation itself, one arm; the composer applies the document when the bundle is selected, and nothing in the file selects an alternative.
- `name: cordis:group` (`cordis.patch.yml:3`) — the row's kind; the decision it carries is `group: true` (`B01`).
- The `config:` nesting of the two children (`cordis.patch.yml:7`) — the composer's nesting of a group's children, no predicate here.
- `"patch": "./cordis.patch.yml"` (`package.json:41`) — single arm; a missing field makes the package not a bundle, which is the plugin manager's `not-bundle` branch, not this unit's.
- The two `dependencies` (`package.json:46`, `:47`) — one arm each; they are load prerequisites, recorded under Invariants instead.
- `locale/*.json` and `docs/DETAIL.md:1` — plugin-detail display copy and one preview image link; the same page for every locale, with no caller-visible behaviour to select.
- `icon.svg`, `README.md`, `README.zh.md`, `README.i18n.yaml` — assets and prose; the composition spec pins the document, not the prose.
- The five tool implementations — owned by `@deepseek-ai/dsh-tool-session-query`; this file keeps only the row that mounts them (`B05`).

## Selection paths

```mermaid
flowchart TD
  E1(["profile lists @deepseek-ai/dsh-experimental-session-search in dsh.profile.bundles"])
  E2(["import '@deepseek-ai/dsh-experimental-session-search'"])
  E3(["later profile patch names a row id"])

  P0{"export const DEFAULT_PROFILE_BUNDLES: readonly string[] = ['@deepseek-ai/dsh-base']<br/>vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:45"}
  P1{"group: true<br/>vendor/dsh-harness/packages/experimental/session-search/cordis.patch.yml:4"}
  P2{"sessionQuery: true<br/>vendor/dsh-harness/packages/experimental/session-search/cordis.patch.yml:6"}
  P3{"path: ':memory:'<br/>vendor/dsh-harness/packages/experimental/session-search/cordis.patch.yml:11"}
  P4{"openAt: first-search<br/>vendor/dsh-harness/packages/experimental/session-search/cordis.patch.yml:12"}
  P5{"- id: optional-tool-session-query and no config: key on the row<br/>vendor/dsh-harness/packages/experimental/session-search/cordis.patch.yml:13"}
  P6{"listedByDefault: false<br/>vendor/dsh-harness/packages/experimental/session-search/package.json:42"}
  P7{"id: optional-session-query-sqlite<br/>vendor/dsh-harness/packages/experimental/session-search/cordis.patch.yml:8"}
  P8{"export {}<br/>vendor/dsh-harness/packages/experimental/session-search/src/index.ts:2"}

  B01["B01 group disposed as one"]
  B02["B02 isolated sessionQuery provider"]
  B03["B03 in-memory index only"]
  B04["B04 index opens on first search"]
  B05["B05 tool row uses schema defaults"]
  B06["B06 hidden from default lists"]
  B07["B07 shipped off (default)"]
  B08["B08 override replaces the row config"]
  B09["B09 empty module namespace"]

  E1 --> P0
  P0 -- "name absent from the list: default, nothing mounts" --> B07
  P0 -- "name listed by the profile" --> P1
  P1 -- "true: provider and tool row mount and dispose together" --> B01
  E1 --> P2
  P2 -- "true: the group owns the provider the tools read" --> B02
  E1 --> P3
  P3 -- "the value written by this row" --> B03
  E1 --> P4
  P4 -- "the value written by this row" --> B04
  E1 --> P5
  P5 -- "no config key, so the tool schema defaults apply" --> B05
  E1 --> P6
  P6 -- "false: not listed unless installed or selected" --> B06
  E3 --> P7
  P7 -- "the id matches a row declared by this patch" --> B08
  E2 --> P8
  P8 -- "always: the module body is an empty export" --> B09
```

## Invariants and traps

- **Isolation is load-bearing, not cosmetic.** Base mounts `session-query-sqlite` with `openAt: never` (`vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:161`), and that provider answers full-text calls with `SESSION_QUERY_SEARCH_DISABLED` (guard at `vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:339`, throw at `:340`). The five tools resolve `sessionQuery` from their own scope, so deleting `isolate: sessionQuery: true` (`vendor/dsh-harness/packages/experimental/session-search/cordis.patch.yml:6`) makes every search call fail while the plugin still loads.
- **`path` is required and `openAt` is a closed enum.** `path: z.string().required()` and `union(['startup', 'first-search', 'never'])` (`vendor/dsh-harness/packages/session-query/session-query-sqlite/src/index.ts:207`, `:208`): a typo or a missing key is a profile load failure, never a silent fallback. Because an override replaces a key wholesale (`vendor/dsh-harness/vendor/include/src/patch.ts:104`), any later layer that changes `openAt` must restate `path`.
- **The tool row deliberately carries no `config`.** Adding one is allowed but changes model-visible behaviour immediately: `maxSearchResults` and `searchTimeoutMs` reach every tool call and its `timeoutMs` (`vendor/dsh-harness/packages/experimental/tool-session-query/src/index.ts:37`, `:38`). This unit fixes them at 100 hits and 30000 ms by omission.
- **The index is per runtime and shared by every agent.** One `:memory:` database serves every session and preset in the process, so it is rebuilt after a restart or a bundle off/on, and it is never a durable artifact — this is why no results can be replayed or audited from disk (`vendor/dsh-harness/packages/experimental/session-search/cordis.patch.yml:11`). Not enforced: nothing prevents a later layer from pointing `path` at a durable file, which would change the retention story without touching this package.
- **Both dependencies must stay declared.** The rows name `@deepseek-ai/dsh-session-query-sqlite` and `@deepseek-ai/dsh-tool-session-query` by package name (`cordis.patch.yml:9`, `:14`) and `dependencies` lists exactly those two (`vendor/dsh-harness/packages/experimental/session-search/package.json:46`, `:47`); removing either turns the mount into a load failure, which no test in this package covers.
- **`listedByDefault` is a display field the launcher ignores.** The plugin manager records it (`vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:568`) and turns a non-boolean into a metadata diagnostic without failing the load (`:564`–`:567`) — not enforced here, so `"listedByDefault": "hidden"` would produce a card-with-error rather than a refused bundle.
- **Selection order is composition precedence.** Enabling appends the name to `dsh.profile.bundles` (the plugin manager's rule, not this file), so a profile that enables this bundle after another layer owning `sessionQuery` still gets the isolated provider — the newest layer wins, and no line in this package guarantees it.
- **The empty root export is a contract, not an accident.** `main` is `lib/index.js` (`vendor/dsh-harness/packages/experimental/session-search/package.json:15`) built from `src/index.ts:2`; a default export added there would be picked up by the Loader's plugin forms rule and could shadow the patch-declared entries — not enforced by any test in this package.

## Verify

From `vendor/dsh-harness`, cheapest first:

```
sed -n '1,14p' packages/experimental/session-search/cordis.patch.yml
pnpm vitest run scripts/optional-bundles.spec.ts
pnpm vitest run packages/experimental/tool-session-query/tests/tool-session-query.spec.ts
```

`scripts/optional-bundles.spec.ts:213`–`:217` pins the composed row exactly — `isolate` equal to `{ sessionQuery: true }` and the two `config` children with `{ path: ':memory:', openAt: 'first-search' }` — so it is the one check that catches drift in `cordis.patch.yml`.

## Nested package roots

None — this directory is a leaf: `src/index.ts` is an empty module and the substance is one 14-line YAML document plus its manifest. The units it mounts are siblings, each with its own study (`vendor/dsh-harness/packages/experimental/tool-session-query/`, `vendor/dsh-harness/packages/session-query/session-query-sqlite/`); their rows are not restated here.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/session-search`
<!-- study:end -->
