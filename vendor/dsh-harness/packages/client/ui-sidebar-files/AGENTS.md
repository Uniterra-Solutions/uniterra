# ui-sidebar-files (`@deepseek-ai/dsh-client-ui-sidebar-files`)

<!-- study:begin -->
## Scope

This package is the browser-side `files` tab of the right Sidebar: it registers the tab kind
`files` (`FILES_ID`), the `workspace.files` command, three slot Factories (a controlled file tree,
the pane navigator, its toggle), and the tab body/title; it then lists the Session's workspace one
directory level at a time over the `workspaceFiles` Remote namespace, watches each open directory,
reveals the tab's file in that tree, and runs the workspace-wide search. Callers get a per-Session,
per-pane tree and search state plus the pure readers that turn a listing, a failure, or a stored
preference value into what is drawn. It owns no file bytes: opening a row hands an address to
`tabActions.openResource` and the `dsh-resource://file` viewers claim it.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| client plugin body (Cordis) | client loader activates the `./client` export; `inject` = `['slots', 'locale', 'sidebarRightTabs', 'sidebarRight', 'remote', 'remote.workspaceFiles']` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/index.ts:72` |
| shortcut `workspace.files` | `primary+P` on desktop, `primary+alt+P` on web; regions `page`, `editable`, `terminal` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/index.ts:131` |
| injected face `FilesInjected` | the `sidebar.files.navigator` / `sidebar.files.navigator.toggle` / `sidebar.right.pane.tab` registrations call `attach`, `hold`, `refresh`, `setQuery`, `setSearchPreferences`, … | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/index.ts:168` |
| files page body (`sidebar.right.pane.tab` keyed `FILES_ID`) | right Sidebar renders the tab whose kind is `files` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/FilesBody.tsx:39` |
| navigator drawing (`FileNavigator`) | the body renders factory slot `sidebar.files.navigator` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/FileNavigator.tsx:184` |
| factory `sidebar.files.tree` | any consumer renders it with `FileTreeInput` (`root`, `entries`, `expanded`, `directories`, `highlight`, `canOpen`, `onToggle`, `onOpen`, `rowTriggerProps`) | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/FileTree.tsx:66` |
| exported readers | `workspaceEntries`, `workspaceDirectories`, `searchDirectories`, `buildSearchTree`, `navigatorGeometry`, `locateFile`, `relativeFileOf`, `normalizeRulePath`, `readSearchPreferences` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/workspace-tree.ts:79` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | tab drawn with no face | the drawing throws `ui-sidebar-files: Session "<id>" has no files store instance`; no tree, no header | `if (bound === undefined) throw new Error(` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/index.ts:126` | a `files` tab whose pane was restored before the plugin's `store.create(scopeKey)` ran | store replacement in `apply`; a record exists only for a created instance |
| `B02` | shortcut refused | resolve returns `{ status: 'blocked', reason: <localized noSession> }`, nothing opens and no focus moves | `if (target === undefined) return { status: 'blocked', reason: t('shortcut.noSession') }` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/index.ts:145` | shortcut pressed while the keyboard is in a region with no right-Sidebar tab target | `cross: ui-sidebar-right` owns `commandTarget` |
| `B03` | shortcut reveals the docked navigator | the Sidebar expands if collapsed and the navigator's search field takes focus; no tab is opened or replaced | `if (target.host === 'dock' && placed !== undefined) {` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/index.ts:151` | shortcut over a docked `files` tab whose navigator is mounted and placed beside it | `placed` is the `beside` count kept by `place`/`placeBeside` (`src/client/face.ts:698`) |
| `B04` | shortcut opens or reveals the files page (default) | `openTabFromTarget(FILES_KIND, target)` opens the page or reveals it and focuses its tree | `ctx.sidebarRight.openTabFromTarget(FILES_KIND, target)` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/index.ts:157` | shortcut over a file-preview tab, a floating tab, or a pane with no navigator | default of the shortcut entry point |
| `B05` | tree kept at the same root | the kept tree is listed again in place: expansion, kept rows and the scroll offset survive; at another root a fresh tree is seeded and the scroll offset and revealed file reset | `const kept = tree?.root === root ? tree : undefined` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/face.ts:613` | a tab switch inside one workspace re-draws the navigator at the same `cwd` and keeps the scroll position | other root: `actions.start` + `pane.scrollTop = 0` (`src/client/face.ts:615`) |
| `B06` | blank query ends the search | the stored query is written, `search` becomes `undefined`, the running search is aborted and the pending result dropped; the pane draws the tree again | `if (trimmed === '') {` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/face.ts:764` | the reader clears the search field with the whole text selected and presses Backspace | also clears `searchScrollTop` and stops following preferences (`src/client/face.ts:506`) |
| `B07` | unchanged query is not re-run | the store keeps the typed text but no new search starts and `pending` does not flip | `if (pane.searchQuery === trimmed && pane.following?.cwd === cwd) return` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/face.ts:769` | typing then deleting a trailing space in the same workspace | `actions.queried` already ran (`src/client/face.ts:762`), so the field text still updates |
| `B08` | superseded search answer dropped | the older answer writes nothing: no result, no error line, and `pending` stays with the newer search | `if (pane.searching !== controller) return` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/face.ts:525` | two keystrokes 40 ms apart while the first Host search is still walking the workspace | compared by controller identity, not by query text |
| `B09` | search found matches (default) | `search` becomes `{ pending: false, result: { kind: 'found', … } }`; the pane draws a fully expanded synthetic tree, and records `count`, `truncated`, `incomplete`, `hiddenLeftOut`, `excluded`, `ignored` | `answer.ok` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/face.ts:533` | `setQuery(pane, '/w', 'store')` against a Host that returns 12 matches | default of the search arm; tree built by `buildSearchTree` (`src/client/search-tree.ts:34`) |
| `B10` | search failed | `search` becomes `{ pending: false, result: { kind: 'failed', query, failure } }` and the pane draws the failure instead of rows | `failure: answer.error` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/face.ts:539` | the Host refuses the search (`workspace-file/outside-workspace`) while the reader types | the `answer.ok` error arm; a throw from the drawing code also lands here (`src/client/face.ts:543`) |
| `B11` | files page with no workspace | the body draws one line `t('noWorkspace')` in `data-files-state="no-workspace"`; no path label, no reload/search controls, no navigator, no `placeBeside` | `if (cwd === undefined) {` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/FilesBody.tsx:63` | a `files` tab whose Session header has no `cwd` yet | default: a Session with a `cwd` draws the header, the reload and search controls, the directory-actions slot and the navigator (`src/client/FilesBody.tsx:73`) |
| `B12` | navigator layout by row width | the drawing takes `push` (beside the body), `overlay` (floating over its right part), or `fill` (whole row); the width is clamped by `navigatorGeometry` | `return rowWidth >= PUSH_FROM ? 'push' : rowWidth >= FILL_BELOW ? 'overlay' : 'fill'` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/FileNavigator.tsx:76` | the same preview pane at 900 px (`push`), 500 px (`overlay`), 350 px (`fill`) | unmeasured row defaults to `overlay` (`src/client/FileNavigator.tsx:75`); fullscreen CSS overrides all three |
| `B13` | file row refused | the row is drawn dimmed, titled with the localized no-viewer message, and pressing it does not open the address | `if (kind === 'file' && input.canOpen?.(entry) !== false) {` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/FileTree.tsx:241` | a `.bin` row when the registered tab types have no candidate for `dsh-resource://file` | default: `canOpen` absent or `true` → the row is an openable file button; `canOpen` comes from `canOpenOf` over the tab-type registry (`src/client/face.ts:298`) |
| `B14` | hidden entries left out | names starting with `.` are not drawn, and kept levels below a hidden directory are left out with it, so a level listed while hidden entries were shown is not redrawn through its descendants | `return showHidden ? level.entries : level.entries.filter(entry => !isHiddenEntry(entry))` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/workspace-tree.ts:67` | default preferences (`showHidden: false`) over a workspace holding `.git` and `src` | `isHiddenEntry` is `entry.name.startsWith('.')` (`src/client/search-rules.ts:232`); the Host's search applies the same rule |
| `B15` | directory of only hidden entries | the directory state carries `omitted: 'hidden'`, so the tree says its hidden entries are not shown instead of that it is empty | `if (level.level.entries.length > 0 && drawnEntries(level.level, showHidden).length === 0) state.omitted = 'hidden'` | `vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/workspace-tree.ts:115` | a `.config` directory whose only child is `.env`, with `showHidden: false` | `searchDirectories` uses `omitted: 'unmatched'` for the same empty look (`src/client/workspace-tree.ts:130`) |

Excluded, because they change only internal routing or a single localized line: `failureLine`'s
four `case` arms (`src/client/workspace-tree.ts:30`) all produce one line under the directory and
differ only by dictionary key; `normalizeRulePath`'s five refusal reasons
(`src/client/search-rules.ts:71`) surface as one settings refusal line; `DirectoryNode`'s read
coalescing and `AbortSignal` guards (`src/client/directory-node.ts:135`) change no caller-visible
value, only when a listing is issued.

## Selection paths

```mermaid
flowchart TD
  E1(["client apply(ctx)<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/index.ts:72"])
  P1{"if (bound === undefined) throw new Error(<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/index.ts:126"}
  P2{"target === undefined<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/index.ts:145"}
  P3{"target.host === 'dock' && placed !== undefined<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/index.ts:151"}
  B01["B01 tab drawn with no face"]
  B02["B02 shortcut refused"]
  B03["B03 shortcut reveals the docked navigator"]
  B04["B04 shortcut opens or reveals the files page (default)"]
  E2(["files face: hold / setQuery<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/index.ts:168"])
  P4{"const kept = tree?.root === root ? tree : undefined<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/face.ts:613"}
  P5{"if (trimmed === '') {<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/face.ts:764"}
  P6{"if (pane.searchQuery === trimmed && pane.following?.cwd === cwd) return<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/face.ts:769"}
  P7{"if (pane.searching !== controller) return<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/face.ts:525"}
  P8{"answer.ok<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/face.ts:533"}
  B05["B05 tree kept at the same root"]
  B06["B06 blank query ends the search"]
  B07["B07 unchanged query is not re-run"]
  B08["B08 superseded search answer dropped"]
  B09["B09 search found matches (default)"]
  B10["B10 search failed"]
  E3(["files page body<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/FilesBody.tsx:39"])
  P9{"if (cwd === undefined) {<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/FilesBody.tsx:63"}
  B11["B11 files page with no workspace"]
  E4(["navigator drawing<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/FileNavigator.tsx:184"])
  P10{"rowWidth >= PUSH_FROM ? 'push' : rowWidth >= FILL_BELOW ? 'overlay' : 'fill'<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/FileNavigator.tsx:76"}
  B12["B12 navigator layout by row width"]
  E5(["factory sidebar.files.tree<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/FileTree.tsx:66"])
  P11{"kind === 'file' && input.canOpen?.(entry) !== false<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/FileTree.tsx:241"}
  B13["B13 file row refused"]
  D5(["default: openable file row"])
  E6(["exported readers<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/workspace-tree.ts:79"])
  P12{"showHidden ? level.entries : level.entries.filter(entry => !isHiddenEntry(entry))<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/workspace-tree.ts:67"}
  P13{"level.level.entries.length > 0 && drawnEntries(level.level, showHidden).length === 0<br/>vendor/dsh-harness/packages/client/ui-sidebar-files/src/client/workspace-tree.ts:115"}
  B14["B14 hidden entries left out"]
  B15["B15 directory of only hidden entries"]
  D12(["default: hidden entries drawn"])
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> B04
  E2 --> P4
  P4 -- "yes: same root" --> B05
  P4 -- "no: fresh tree" --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  P6 -- "yes" --> B07
  P6 -- "no: a new search starts" --> P7
  P7 -- "yes" --> B08
  P7 -- "no" --> P8
  P8 -- "yes" --> B09
  P8 -- "no" --> B10
  E3 --> P9
  P9 -- "yes" --> B11
  P9 -- "no" --> E4
  E4 --> P10
  P10 -- "push / overlay / fill" --> B12
  E5 --> P11
  P11 -- "yes" --> D5
  P11 -- "no: refused" --> B13
  E6 --> P12
  P12 -- "hidden filtered" --> B14
  P12 -- "showHidden true" --> D12
  E6 --> P13
  P13 -- "all drawn entries hidden" --> B15
  P13 -- "some drawn" --> D12
```

## Invariants and traps

- A pane's records exist only after a navigator attached it; `forget` runs from `settle`'s microtask,
  so a listing that settles after the pane was dropped must write nothing (`aborted()` checks before
  every store write) — `src/client/face.ts:437` and `src/client/face.ts:450`.
- A hold taken in the same task as the last release keeps the listing open and lists nothing: the
  close is deferred one microtask so a tab switch does not re-list — `src/client/face.ts:709`.
- A kept tree's levels are only re-listed once their directory watch is `ready`; until then an empty
  `ready` level must not be read as "the file is gone" — `src/client/face.ts:470`, `src/client/face.ts:472`.
- `DirectoryNode` rereads only when `initialized` is false or `automatic` is true, so
  `setAutoRefresh(pane, false)` keeps watches open and marks levels dirty without re-listing until it
  is re-enabled — `src/client/directory-node.ts:122`, `src/client/directory-node.ts:94`.
- A directory that failed to list clears `refreshing` on every level below it, because it no longer
  lists them — `src/client/store.ts:374`.
- Search preferences are per workspace root, not per Session, and stored fields equal to the default
  are omitted so a later build's default reaches them — `src/client/search-preferences.ts:28`,
  `src/client/search-rules.ts:213`.
- `relativeFileOf` refuses dot segments and absolute paths rather than normalizing them, so a tab
  address cannot escape the tree root — `src/client/store.ts:246`.
- The `sidebar.right.tab.files.actions` slot is declared with `owner.absolutePath` and rendered after
  the reload control; a consumer that renames it breaks the declaration check at load —
  `src/client/index.ts:46`, `src/client/FilesBody.tsx:114`.

## Verify

```
pnpm --filter @deepseek-ai/dsh-client-ui-sidebar-files bundle
pnpm vitest run vendor/dsh-harness/packages/client/ui-sidebar-files/tests
pnpm run test:gui
```

## Nested package roots

None — this directory is a leaf; `src/client/` is the package's only implementation face and owns
no separate entry point beyond the `./client` export listed above.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-sidebar-files`
<!-- study:end -->
