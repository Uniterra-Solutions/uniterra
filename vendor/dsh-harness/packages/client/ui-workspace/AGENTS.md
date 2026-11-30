# ui-workspace

<!-- study:begin -->
## Scope

The Web client's Workspace surface: it turns the Workspace and Session Controller snapshots into the sidebar browsing region (grouped, nested or flat Session rows plus search), the conversation hero's Workspace picker, the reusable `workspace.picker` factory, the Workspace/Session context-menu entries, the six Workspace shortcut commands, and the `shell.overlay` dialogs and row notices that archive, rename, pin, unarchive and fork produce. It also publishes `ctx.uiWorkspace`, the capability other client plugins call to open a Session, connect a Workspace, archive/unarchive/pin/fork, and list or create host directories. It owns no Host-side behavior: the node half is an empty `apply` (`vendor/dsh-harness/packages/client/ui-workspace/src/index.ts:9`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis client plugin `apply` | Loaded as `@deepseek-ai/dsh-client-ui-workspace/client`; registers `sidebar.workspaces`, `conversation.hero.workspace`, `workspace.picker`, `contextMenu.*`, row actions and `shell.overlay` | `vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:145` |
| `ctx.uiWorkspace` service | `startSession()` / `openWorkspace(id)` / `connectWorkspace(id)` / `openSession(target)` / `archiveSession(id)` / `unarchiveSession(id)` / `pinSession(id)` / `unpinSession(id)` / `forkSession(id)` / `pickDirectory()` / `listDirectory(path)` / `createDirectory(path, name)` / `whenAccess(id, action, cb)` | `vendor/dsh-harness/packages/client/ui-workspace/src/client/navigation.ts:40` |
| Shortcut commands | `session.new`, `session.search`, `workspace.add`, `session.rename`, `session.fork`, `session.archive` registered against `ctx.shortcuts` | `vendor/dsh-harness/packages/client/ui-workspace/src/client/shortcuts.ts:73` |
| Workspace context-menu contribution | `ctx.contextMenus.register({ target: 'workspace', … })` for `workspace.rename` (order 100) and `workspace.delete` (order 300) | `vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:325` |
| Event `workspace/archive-notice` | `ctx.waterfall('workspace/archive-notice', sessionId, next)` decides the archive notice text and tone | `vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:87` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | flat session list | the browsing region renders one flat Session list instead of per-Workspace sections; `workspace-tree` renders nested sections instead | `groupBy === 'flat'` + persisted default `groupBy: 'workspace'` (`vendor/dsh-harness/packages/client/ui-workspace/src/client/stores.ts:85`) | `vendor/dsh-harness/packages/client/ui-workspace/src/client/rows/WorkspaceBrowser.tsx:1373` | user chooses Flat in the group-by control, reloads, and the saved `dsh.workspace.view.v5` snapshot keeps it | default: `workspace` sections; nesting is the `no` arm of the same dispatch (`nestWorkspaces={groupBy === 'workspace-tree'}`, `WorkspaceBrowser.tsx:1412`) |
| `B02` | archived rows hidden | archived Sessions disappear from groups, the flat list and search results; only the undo notice remembers them | `case 'default':` + persisted default `archivedFilter: 'default'` (`vendor/dsh-harness/packages/client/ui-workspace/src/client/stores.ts:89`) | `vendor/dsh-harness/packages/client/ui-workspace/src/client/tree.ts:238` | archive a Session from its row hover button with the filter untouched | `show` keeps rows grayed in place, `only` restricts list and search to archives (`tree.ts:240-243`); archived rows sort last in manual order (`tree.ts:199`) |
| `B03` | plain archive notice | the row notice shows the dictionary's plain `toast.archived` / `toast.stoppedAndArchived` text with success tone | `message === undefined` | `vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:240` | no plugin answers the `workspace/archive-notice` waterfall | a provider's returned text and tone replace it; a throwing provider only logs and still yields the plain notice (`index.ts:237-239`) |
| `B04` | New Session reuses a blank | `sessions.create` is called with the existing blank's `sessionId`, so the unsent draft reopens instead of a new row appearing | `summary !== undefined && summary.blank && summary.cwd === workspace.path` | `vendor/dsh-harness/packages/client/ui-workspace/src/client/navigation.ts:241` | click New Session twice in the same Workspace and the same draft comes back | also needs `workspace.sessionIds.includes(id)` and `!archived.includes(id)` (`navigation.ts:242-243`); concurrent same-preset calls join one attempt (`navigation.ts:225`) |
| `B05` | retired preset falls back | the blank opens under the Host default preset instead of failing | `code !== 'agent-preset/not-found' && code !== 'agent-preset/invalid'` | `vendor/dsh-harness/packages/client/ui-workspace/src/client/navigation.ts:288` | restore a saved blank whose recorded `agentPreset` was removed from the registry | the quoted predicate is the rethrow guard; its `no` arm re-creates without `agentPreset` (`navigation.ts:289`), any other code rethrows |
| `B06` | no-target New Session | nothing is opened: the main selection clears (`layout.selectPanel(null)`) or, when draft content was requested, a `createFailed` notice states `draft.workspaceRequired` | `target === undefined` | `vendor/dsh-harness/packages/client/ui-workspace/src/client/navigation.ts:352` | call `ctx.uiWorkspace.startSession()` with no Workspaces, no current Session and no recent Workspace | default path of `startSession`; target is `workspaceId ?? currentWorkspaceId ?? recent` (`navigation.ts:351`) |
| `B07` | archive with running work asks first | no archive happens; a modal lists the running turns/subagents/jobs/schedules, and only Confirm re-issues the archive with `stopActivity: true` | `rpcError.code === 'workspace/session-active'` | `vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:437` | archive a Session mid-turn from its row hover button | closed by the class-name check `reason.name !== 'WorkspaceArchiveError'` (`index.ts:435`); any other refusal only logs and shows no notice |
| `B08` | fork needs the source opened | a `forkRequiresOpen` notice with an "open source" action appears and no child Session is created | `(error as SessionForkError).rpcError.code === 'session/migration-required'` | `vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:277` | fork a Session whose log predates the current format from the sidebar menu | guarded by `allowMigration: false` on that call (`index.ts:275`); the notice's action runs `openForkSource`, which refuses an archived source (`index.ts:299-301`) |
| `B09` | rename/delete entry withheld | the Workspace context menu has no Rename (order 100) or Delete (order 300) item | `ctx.remoteAccess.source('workspace', workspaceId, 'workspace/rename').getSnapshot()` | `vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:327` | a Peer without `workspace/rename` right-clicks a Workspace header | Delete uses the same gate with `'workspace/delete'` (`index.ts:332`); when the snapshot is `true` the entry is shown and `run` only stages a request (`index.ts:312-316`) |
| `B10` | add-workspace shortcut blocked | `Ctrl/Cmd+O` returns a `blocked` status with the localized `shortcut.noPicker` reason instead of opening the pick flow | `ctx.slots.entries('sidebar.workspaces.directoryFlow').length === 0` | `vendor/dsh-harness/packages/client/ui-workspace/src/client/shortcuts.ts:68` | load this plugin without any directory-picker flow plugin composing the `sidebar.workspaces.directoryFlow` hole | default: a `null` reason means `{ status: 'handled', run: controls.add }`; `directoryBusy` instead blocks with `shortcut.directoryBusy` (`shortcuts.ts:70`) |

## Selection paths

```mermaid
flowchart TD
  E1(["client plugin apply<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:145"])
  E2(["ctx.uiWorkspace<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/navigation.ts:40"])
  E3(["shortcut commands<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/shortcuts.ts:73"])
  E4(["workspace context menu<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:325"])
  E5(["workspace/archive-notice waterfall<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:87"])

  E1 --> P1{"groupBy === 'flat'<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/rows/WorkspaceBrowser.tsx:1373"}
  P1 -- "yes" --> B01["B01 flat session list"]
  P1 -- "no" --> D1["default: per-Workspace sections<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/stores.ts:85"]

  E1 --> P2{"case 'default':<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/tree.ts:238"}
  P2 -- "archivedFilter default" --> B02["B02 archived rows hidden"]
  P2 -- "show / only" --> D2["grayed in place / archives only<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/tree.ts:240"]

  E5 --> P3{"message === undefined<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:240"}
  P3 -- "yes" --> B03["B03 plain archive notice"]
  P3 -- "no" --> D3["provider text and tone<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:240"]

  E2 --> P4{"target === undefined<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/navigation.ts:352"}
  P4 -- "yes" --> B06["B06 no-target New Session"]
  P4 -- "no" --> P5{"summary !== undefined && summary.blank && summary.cwd === workspace.path<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/navigation.ts:241"}
  P5 -- "yes" --> B04["B04 New Session reuses a blank"]
  P5 -- "no" --> P6{"code !== 'agent-preset/not-found' && code !== 'agent-preset/invalid'<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/navigation.ts:288"}
  P6 -- "no" --> B05["B05 retired preset falls back"]
  P6 -- "yes" --> D4["rethrow original failure<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/navigation.ts:288"]

  E2 --> P7{"rpcError.code === 'workspace/session-active'<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:437"}
  P7 -- "yes" --> B07["B07 archive with running work asks first"]
  P7 -- "no" --> D5["console.warn, no notice<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:252"]

  E2 --> P8{"(error as SessionForkError).rpcError.code === 'session/migration-required'<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:277"}
  P8 -- "yes" --> B08["B08 fork needs the source opened"]
  P8 -- "no" --> D6["silent, no notice<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:276"]

  E4 --> P9{"ctx.remoteAccess.source('workspace', workspaceId, 'workspace/rename').getSnapshot()<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:327"}
  P9 -- "false" --> B09["B09 rename/delete entry withheld"]
  P9 -- "true" --> D7["entry shown, stages a request<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:327"]

  E3 --> P10{"ctx.slots.entries('sidebar.workspaces.directoryFlow').length === 0<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/shortcuts.ts:68"}
  P10 -- "yes" --> B10["B10 add-workspace shortcut blocked"]
  P10 -- "no" --> D8["default: handled, pick flow opens<br/>vendor/dsh-harness/packages/client/ui-workspace/src/client/shortcuts.ts:88"]
```

## Invariants and traps

- Every notice is stamped with a monotonic `seq` before it enters the snapshot store, so the same failure twice still re-renders; dropping the counter silently collapses repeats — enforced at `vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:156`.
- `workspace/archive-followup-failed` and `…-settled` are re-checked against the live archived set at delivery time, not at emission time, so a follow-up for a Session unarchived in between is dropped — enforced at `vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:228`.
- `flowSource(hole)` returns a stable object whose `getSnapshot` reads `ctx.slots.entries(hole).length`; the renderer's hook cache keys by source identity, so constructing it inline per render breaks occupancy liveness — enforced at `vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:179-182`.
- `UiWorkspaceService.startSession` notifies before throwing (`draftPreparationFailed`), so its caller sees a `createFailed` notice even though the promise reject is logged — enforced at `vendor/dsh-harness/packages/client/ui-workspace/src/client/navigation.ts:376-380`.
- A failed `openWorkspace` only notifies while its navigation signal is not aborted; a superseded request creates a Session silently rather than showing a stale failure — enforced at `vendor/dsh-harness/packages/client/ui-workspace/src/client/navigation.ts:317`.
- `pinSession` reads Workspace membership *after* the Host pin resolves and reconciles the saved order against it, so reorders that landed while the RPC was pending keep their positions — enforced at `vendor/dsh-harness/packages/client/ui-workspace/src/client/navigation.ts:393-398`.
- Directory failures are two different error types: `listDirectory`/`createDirectory` throw `DirectoryBrowseError` (`vendor/dsh-harness/packages/client/ui-workspace/src/client/navigation.ts:413`), while `pickDirectory` throws a plain `Error` (`:407`).
- The archive confirmation cannot be dismissed while the stop-and-archive call is in flight, because `close()` returns early on `archiving` — enforced at `vendor/dsh-harness/packages/client/ui-workspace/src/client/session-actions/ArchiveSession.tsx:78-80`.
- The picker hides its add entry when its own `directory-flow` hole is empty and renders no popover at all when nothing is listed and nothing can be added — enforced at `vendor/dsh-harness/packages/client/ui-workspace/src/client/WorkspacePicker.tsx:106` and `:146`.
- Cross-package error classification is by `error.name`, never `instanceof`, because client plugin bundles do not share class identity — not enforced beyond the comments at `vendor/dsh-harness/packages/client/ui-workspace/src/client/index.ts:430-432`.

## Verify

```
pnpm vitest run packages/client/ui-workspace/tests/tree.client.spec.ts packages/client/ui-workspace/tests/shortcuts.client.spec.ts
pnpm vitest run packages/client/ui-workspace/tests
pnpm run test:gui
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/` is the browser half of this same package (no own manifest), and `tests/` holds its specs.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-workspace`
<!-- study:end -->
