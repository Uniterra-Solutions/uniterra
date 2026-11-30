# ui-sidebar-documentpreview

<!-- study:begin -->
## Scope

The right-Sidebar's file viewer: one tab type (`text`) that claims every session-scoped
`dsh-resource://file/session/<sessionId>/<path>` address at the `fallback` band, plus the public
`ctx.documentPreviews` registry that this package's eight built-in renderers and any consuming plugin
register suffixes into. The tab picks the winning implementation for the addressed filename, loads its
content in that implementation's declared mode (`text-pages`, `bytes-complete`, `renderer`), and turns every
outcome — loading, changed, failed, unsupported — into a visible line with exactly one action. Callers get
a viewer whose choice is decided by suffix and extension band, not by the caller.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Sidebar tab type `text` | open `dsh-resource://file/session/<sessionId>/<path>` in a right-Sidebar pane | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/definition.ts:45` |
| Browser plugin `apply` | `ctx.plugin(@deepseek-ai/dsh-client-ui-sidebar-documentpreview/client)` | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/index.ts:89` |
| Host plugin `apply` | `ctx.plugin(@deepseek-ai/dsh-client-ui-sidebar-documentpreview, config)` | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/index.ts:13` |
| `ctx.documentPreviews.register` | consuming plugin: `ctx.documentPreviews.register({ id, extensions, loading, title })` | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/document/registry.ts:99` |
| Slot inject face `textFace` | `loadPage` / `loadAll` / `prepareRenderer` / `reloadPages` / `reloadAll` off `TextInjected` | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/face.ts:108` |
| Exported failure helpers | `failureLine(t, failure)`, `emptyFailureRecourse(failure)` | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/failure-line.ts:24` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | `text` tab claim | the address opens as a `text` tab, chip title = decoded basename; at the `fallback` band any more specific type may win instead | `canOpen: address => parseFileAddress(address)?.scope === 'session'` | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/definition.ts:52` | `dsh-resource://file/session/s1/README.md` | default path of the tab entry point; an `absolute`-scope address is not claimed, and `hostFileOf` throws on it (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/rpc.ts:69`) |
| `B02` | declared-binary match wins | the viewer menu offers only the matching implementation; no plain-text choice and no `wrap` control | `matched.length > 0 && binaryDocumentPath(definitions, file.path)` | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:83` | `report.xlsx` → Excel only | candidate order is `rank` (extension band first), then longest suffix, then registration order — `right.rank - left.rank \|\| right.length - left.length \|\| left.order - right.order` (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/document/registry.ts:52`) |
| `B03` | plain-text fallback appended | the `Text` viewer appears in the menu beside the matched implementation, or is the only viewer | `fallback === undefined ? matched : [...matched, fallback]` | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:86` | `README.md` → `Markdown` and `Text` | default for every suffix that is not B02 and not B04; `fallback` is found by `definitions.find(definition => definition.id === PLAIN_BODY_ID)` (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:85`) |
| `B04` | unsupported binary | empty state with the unsupported line only: no read, no reload, no viewer menu, only the `unpreviewable` contributions | `if (selected === undefined && unviewable)` | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:230` | `song.mp3`, `data.zip` | reached through `if (matched.length === 0 && unviewable) return matched` (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:84`); list is `UNVIEWABLE_BINARY_EXTENSIONS` (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/document/unviewable.ts:10`) |
| `B05` | load-mode dispatch | page-at-a-time text with a `loadMore` button, one whole byte buffer, or a renderer-owned load reported back through `loaded`/`failed` | `if (mode === 'text-pages') loadPage(tab.id, file, 1, signal, meta.value?.version)` | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:133` | `.md` → `text-pages` page 1; `.pdf` → `bytes-complete` (line 134); `.docx` → `renderer` (line 135) | default `state?.mode ?? 'text-pages'` (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:91`), and `PLAIN_BODY_ID` declares `loading: 'text-pages'` (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/text/index.ts:16`) |
| `B06` | version restart | every held page is dropped, page 1 is re-read, and the reader's stored scroll offset is kept | `if (offset !== 1 && reads.version !== undefined && result.value.version !== reads.version)` | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/face.ts:159` | scroll past line 200 of a file the Host edited, then load the next page | the store repeats the guard per page: `if (state.version !== undefined && state.version !== page.version) state.pages = {}` (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/store.ts:187`) |
| `B07` | failure recourse | the failure line replaces the content (or sits above it), with a `Retry` button, the `unpreviewable` Host-open contributions, or nothing | `default: return 'retry'` | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/failure-line.ts:55` | a `workspace-file/too-large` read → empty state hands the file to the Host-open contributions, no Retry | default arm; `workspace-file/not-text` / `too-large` → `open` (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/failure-line.ts:49`), `not-found` / `not-regular-file` → `none` (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/failure-line.ts:52`); line text per code (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/failure-line.ts:25`) |
| `B08` | stale content | with automatic refresh on, a version/resource change reloads in place; off, a `changed` bar with `Reload now` appears and nothing is re-read | `if (state?.autoRefresh && changed && current !== undefined && !current.loading && meta.status === 'live')` | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:200` | edit the previewed file on disk while its tab is visible | `autoRefresh` defaults to `true` (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/store.ts:77`); the bar is at `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:285`; the toggle is `hidden` (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:341`) |
| `B09` | registration rejected | `register` throws and nothing is published; the snapshot other tabs observe is unchanged | `if (this.registered.has(definition.id))` | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/document/registry.ts:100` | two plugins registering id `…/pdf`, or `binaryExtensions: ['pdf']` with `extensions: ['docx']` | default is accepted and republished (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/document/registry.ts:109`); the stray-binary throw is `if (!declared.has(normalizeSuffix(extension)))` (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/document/registry.ts:105`); the disposer is idempotent (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/document/registry.ts:113`) |
| `B10` | host config limits | the browser half runs on the Host-resolved cache and parser limits; a page with no injected global gets `config.ts` defaults | `(globalThis as { __DSH_DOCUMENT_PREVIEW_CONFIG__?: unknown }).__DSH_DOCUMENT_PREVIEW_CONFIG__ ?? {}` | `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/index.ts:90` | Host omits `office.maxCachedBytes` → 64 MiB retained | defaults `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/config.ts:31`–`:39`, injected on `webserver/index-inject` at `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/index.ts:14` |

## Selection paths

```mermaid
flowchart TD
  E1(["open dsh-resource://file/session/id/path in a Sidebar pane"])
  P0{"parseFileAddress(address)?.scope === 'session'<br/>vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/definition.ts:52"}
  B01["B01 text tab, fallback band"]
  P1{"matched.length > 0 && binaryDocumentPath(definitions, file.path)<br/>vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:83"}
  B02["B02 binary match only"]
  P2{"matched.length === 0 && unviewable<br/>vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:84"}
  B04["B04 unsupported empty state"]
  P3{"fallback === undefined ? matched : [...matched, fallback]<br/>vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:86"}
  B03["B03 plain-text fallback appended"]
  P4{"mode === 'text-pages'<br/>vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:133"}
  B05["B05 paged text load"]
  P5{"offset !== 1 && reads.version !== undefined && result.value.version !== reads.version<br/>vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/face.ts:159"}
  B06["B06 restart from page 1"]
  P6{"default: return 'retry'<br/>vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/failure-line.ts:55"}
  B07["B07 retry recourse"]
  P7{"state?.autoRefresh && changed && current !== undefined && !current.loading && meta.status === 'live'<br/>vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:200"}
  B08["B08 in-place reload"]
  E2(["consuming plugin: ctx.documentPreviews.register(definition)"])
  P8{"this.registered.has(definition.id)<br/>vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/document/registry.ts:100"}
  B09["B09 registration throws"]
  E3(["Host boot: webserver/index-inject"])
  P9{"__DSH_DOCUMENT_PREVIEW_CONFIG__ ?? {}<br/>vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/index.ts:90"}
  B10["B10 resolved config limits"]
  E1 --> P0
  P0 -- "yes" --> B01
  P0 -- "no" --> E4(["address not claimed: no tab opens"])
  B01 --> P1
  P1 -- "yes" --> B02
  P1 -- "no" --> P2
  P2 -- "yes" --> B04
  P2 -- "no" --> P3
  P3 -- "fallback registered" --> B03
  B03 --> P4
  B02 --> P4
  P4 -- "text-pages" --> B05
  P4 -- "bytes-complete / renderer" --> P4b(["loadAll: one byte buffer / prepareRenderer: renderer-owned load"])
  B05 --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P5b(["store keeps the page"])
  B05 --> P6
  P6 -- "wire or unclassified code" --> B07
  B03 --> P7
  P7 -- "yes" --> B08
  P7 -- "no" --> P7b(["changed bar with Reload now"])
  E2 --> P8
  P8 -- "yes" --> B09
  P8 -- "no" --> P8b(["snapshot republished"])
  E3 --> P9
  P9 --> B10
```

## Invariants and traps

- The plain implementation must keep `extensions: []` and the tab type must keep `priority: 'fallback'`: `.filter(candidate => candidate.length > 0)` drops any candidate with no suffix match, so a plain body that declared a suffix would stop being the fallback — `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/text/index.ts:16`, `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/definition.ts:51`, filter at `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/document/registry.ts:51`.
- `binaryExtensions` must be a subset of `extensions`; the throw is the only thing keeping a binary declaration from silently never matching — `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/document/registry.ts:105`.
- The store's `mode`/`contentRendererId` pair must agree with the current selection or the body has no `current` and shows the loading line forever — `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:91`.
- A renderer reporting a revision older than `loadRevision` is ignored, so it cannot clear the spinner after a reload — `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/store.ts:159` and `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/store.ts:166`.
- A tab's read bookkeeping and its store bucket are forgotten by one `abort` listener armed on the first read; a tab that never read has no bucket to forget — `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/face.ts:125`. Non-text renderers get the same lifetime through `retainDocumentTabs` (`vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/document/tab-lifetime.ts:22`).
- `UNVIEWABLE_BINARY_EXTENSIONS` is consulted only when no implementation matched, so a renderer registration for `zip` silently wins over it; the list must never hold a readable-text suffix (`key` is deliberately absent) — `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/document/unviewable.ts:5`, `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/document/unviewable.ts:17`.
- `hostFileOf` throws instead of degrading, so the registry's `session`-scope claim is the only address shape this type may be handed — `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/rpc.ts:69`.
- The `wrap` control renders only for `selected.wrap === true`, so a renderer that omits `wrap` removes the control rather than disabling it — `vendor/dsh-harness/packages/client/ui-sidebar-documentpreview/src/client/TextPreview.tsx:318`.

## Verify

```
pnpm vitest run packages/client/ui-sidebar-documentpreview/tests/document-registry.client.spec.ts
pnpm vitest run packages/client/ui-sidebar-documentpreview
pnpm --filter @deepseek-ai/dsh-client-ui-sidebar-documentpreview run bundle
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/document/`, `office/`,
`excel/`, `pdf/`, `markdown/`, `html/`, `image/`, `code/` and `text/` are modules of this package (no
`package.json` below it), and their branches are the boundary rows above.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-sidebar-documentpreview`
<!-- study:end -->
