# ui-open-in-app

<!-- study:begin -->
## Scope

Every "hand this to the native desktop" surface in the client: the split button that opens a workspace directory or a previewed file in an installed app (or reveals it in the file manager), the right-click menu rows that do the same from workspace/directory/file/url/image targets, the Session application submenu, the `workspace.openLocal` shortcut, and the toast that reports what happened. The package owns the browser-side catalog, the persisted last choice, the per-association-class answers, and the outcome vocabulary; it owns no host behavior — the node half is an empty `apply()` and the HTTP routes it drives belong to `@deepseek-ai/dsh-host-open-in-app`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin body | host loads the package's `exports["./client"]` and calls `apply(ctx)` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:55` |
| Host plugin body | Loader calls the node-side `apply()` (no-op) | `vendor/dsh-harness/packages/client/ui-open-in-app/src/index.ts:10` |
| Shortcut `workspace.openLocal` | chord in `page`/`editable` regions: desktop `primary+alt+KeyO`, web `primary+shift+KeyO` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:84` |
| Context menu `workspace` | right-click the workspace root | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:74` |
| Context menu `directory` | right-click a folder row | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:88` |
| Context menu `file` | right-click a file row | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:147` |
| Context menu `url` | right-click a link | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:189` |
| Context menu `image` | right-click a rendered image | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:201` |
| Session application submenu | right-click a Session row or the Session header | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/session-open-with.ts:45` |
| Slot `sidebar.right.tab.files.actions` | files-pane header split button | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:115` |
| Slot `sidebar.right.tab.document.actions` / `.unpreviewable` | document header split button / empty preview state | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:127` |
| Slot `deliverables.file.actions` / `deliverables.review.file.actions` | delivery card / changed-file row button | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:140` |
| Slot `shell.overlay` toast | any settled native gesture | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:73` |
| Slot `contextMenu.icon` | icon set for `open-in-app.*` menu ids | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:64` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | shortcut blocked: launch in flight | `resolve` returns `{ status: 'blocked' }` with the `shortcut.busy` reason; no POST starts | `if (controller.operation.getSnapshot().phase === 'busy') return { status: 'blocked', reason: t('shortcut.busy') }` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:95` | press the chord while the files-header button's launch POST is still pending | same `operation` store gates the button (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenInAppAction.tsx:49`) and the submenu (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/session-open-with.ts:30`) |
| `B02` | shortcut blocked: no target | `{ status: 'blocked' }` with the `shortcut.unavailable` reason | `if (selected === undefined) return { status: 'blocked', reason: t('shortcut.unavailable') }` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:97` | press the chord with a right-hand panel open (`activePanelId !== null`, `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:78`) or with no session whose `retainedBy.mainView > 0` | `target()` also returns `undefined` when `currentApp()` is undefined (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:82`) |
| `B03` | shortcut handled | one POST to `OPEN_IN_APP_OPEN_ROUTE` runs for the selected session's `cwd`, and the settled outcome goes to the toast seat | `return { status: 'handled', run: () => {` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:98` | main view focused, one retained session with `cwd: '/repo'`, apps `['cursor']`, nothing busy → opens `cursor` on `/repo` | default row: reached whenever neither blocked arm holds |
| `B04` | no path control without a desktop | the document-header and unpreviewable contributions render nothing (no button, no placeholder) | `if (desktop !== true) return null` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenPathAction.tsx:46` | Host answers `canOpenWorkspacePath() -> ok: false` on a headless server | default: `null` (unanswered) also renders nothing; the probe is fired only while `desktop === null` (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenPathAction.tsx:43-45`) |
| `B05` | directory control hidden without a nameable app | no split button in the files pane header; nothing to click | `if (preferred === undefined) return null` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenInAppAction.tsx:45` | catalog `['foobar']` (id absent from `APP_LABEL_KEY`) or `[]` after a failed read | the failed-read `[]` comes from `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/controller.ts:113`; there is no retry |
| `B06` | file primary degrades to reveal | main button label and icon become `path.reveal` and the click sends `{ kind: 'reveal' }` | `const revealDefault = kind === 'file' && preferred === undefined && props.loading !== true` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenTargetButton.tsx:98` | document pane on a `.log` file whose association answer was `[]` | while `loading === true` the same state shows a skeleton and the click sends `{ kind: 'default' }` instead (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenTargetButton.tsx:102-108`) |
| `B07` | preferred application selection | file: OS-marked default, else first reported app; directory: only the id handed in, `undefined` when absent | `const preferred = kind === 'file'` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenTargetButton.tsx:93` | file with `[{id:'cursor',default:false},{id:'vscode',default:true}]` → `vscode`; directory list missing the remembered id → no preferred | arms: `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenTargetButton.tsx:94` `applications.find(app => app.id === defaultId) ?? applications[0]`; `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenTargetButton.tsx:95` `applications.find(app => app.id === defaultId)`; the directory adapter always passes a preferred id (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenInAppAction.tsx:48`) |
| `B08` | control disabled during a gesture | main and chevron buttons disabled, `data-state="busy"`; repeats are swallowed | `const disabled = pending \|\| props.busy === true \|\| props.loading === true` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenTargetButton.tsx:96` | click the main button twice quickly | `pending` is the local in-flight ref guard (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenTargetButton.tsx:63`), `busy` the shared `operation` store, `loading` the association read |
| `B09` | file menu open row: three arms | row label is `open.title` with the app name / `menu.defaultApp` / the row is disabled | `const openApplication = absolutePath === undefined \|\| !desktop ? undefined` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:112` | right-click a `.ts` file whose cached answer is `[{id:'cursor',default:true}]` → "Open with Cursor" runs `open(absolutePath, 'open', 'cursor')` | arms: `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:113` named default; `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:114` `: apps === undefined ? () => open(absolutePath, 'open') : undefined` (unnamed default while the class is unanswered); `undefined` from either → `disabled` at `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:129` |
| `B10` | file menu without a verified path | sidebar/float/reveal/open rows disabled, copy row falls back to the workspace-relative path | `if (absolutePath === undefined) return fileMenu(target, undefined)` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:174` | `workspaceFiles.stat` returns `ok: false` (file deleted or outside the workspace) → menu opens with only `copyPath` live | also reached after the rejected carrier is swallowed at `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:68-71`; `disabled: !available` (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:123`, `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:124`), `disabled: !desktop` (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:125`) |
| `B11` | workspace/image reveal disabled without a file manager | "Reveal in Finder" row rendered disabled with no handler | `disabled: manager === undefined` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:80` | right-click the workspace root on a Host whose apps are `['cursor']` | `fileManager()` only names `menu.finder` when the catalog includes `finder` (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:59`); the image menu repeats the gate as `disabled: local === undefined` (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:210`) |
| `B12` | URL "open in sidebar" disabled | sidebar row disabled; external and copy rows stay live | `disabled: ctx.sidebarRightTabs.get('browser') === undefined` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:192` | right-click a link with the browser tab plugin not loaded | external uses `window.open(..., 'noopener,noreferrer')` (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:195`), unaffected |
| `B13` | Session submenu empty | no "Open in" entry is added to the menu at all | `if (!directory \|\| applications.length === 0) return []` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/session-open-with.ts:29` | Session whose `cwd` is not yet known, or a catalog of unnamed ids | default row for this entry point; when it does render, the children are disabled while `operation` is busy (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/session-open-with.ts:30`) |
| `B14` | concurrent launch refused | no second POST; outcome `{ kind: 'skipped' }` and no toast | `if (this.operation.getSnapshot().phase === 'busy') return { kind: 'skipped' }` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/controller.ts:81` | two gestures on the same directory within one slow Host round-trip | `skipped` is dropped before any announce (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/open-toast.tsx:37`) |
| `B15` | Host refusal or transport failure | phase goes `error`, outcome `failed`/`openError`, warning toast on every device | `` if (!response.ok) throw new Error(`open failed: HTTP ${String(response.status)}`) `` | `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/controller.ts:90` | POST returns 503 → "could not open" toast, button re-enabled | catch at `vendor/dsh-harness/packages/client/ui-open-in-app/src/client/controller.ts:93-96` swallows the class and sets `error`; only a 2xx sets `idle` (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/controller.ts:91`); failures resolve, never reject |

## Selection paths

```mermaid
flowchart TD
  E["apply(ctx)<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:55"]
  SC["shortcut resolve<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:94"]
  SLOT["slot contributions<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:115"]
  DIRAD["OpenInAppAction<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenInAppAction.tsx:34"]
  BTN["OpenTargetButton<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenTargetButton.tsx:85"]
  FILEAD["FileOpenTarget<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenPathAction.tsx:40"]
  FROUTE["FileRouteAction<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/FileRouteAction.tsx:27"]
  FMENU["file context menu<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:147"]
  WSMENU["workspace / image menu<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:74"]
  URLMENU["url context menu<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:189"]
  SESS["session submenu<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/session-open-with.ts:47"]
  CTRL["OpenInAppController.launch<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/controller.ts:80"]
  TOAST["toast report<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/open-toast.tsx:36"]

  E --> SC
  E --> SLOT
  E --> FMENU
  E --> WSMENU
  E --> URLMENU
  E --> SESS
  SC -->|"if (controller.operation.getSnapshot().phase === 'busy')"| B01["B01 blocked: busy<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:95"]
  SC -->|"if (selected === undefined)"| B02["B02 blocked: no target<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:97"]
  SC -->|"return { status: 'handled', run: () => {"| B03["B03 handled<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:98"]
  SLOT --> DIRAD
  SLOT --> FILEAD
  SLOT --> FROUTE
  FILEAD -->|"if (desktop !== true)"| B04["B04 no control<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenPathAction.tsx:46"]
  FROUTE -->|"if (!props.available)"| B04
  DIRAD -->|"if (preferred === undefined)"| B05["B05 hidden directory control<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenInAppAction.tsx:45"]
  DIRAD --> BTN
  FILEAD --> BTN
  BTN -->|"kind === 'file' && preferred === undefined && props.loading !== true"| B06["B06 reveal fallback<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenTargetButton.tsx:98"]
  BTN -->|"const preferred = kind === 'file'"| B07["B07 preferred app<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenTargetButton.tsx:93"]
  BTN -->|"pending || props.busy === true || props.loading === true"| B08["B08 disabled<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenTargetButton.tsx:96"]
  BTN --> CTRL
  FMENU -->|"absolutePath === undefined"| B10["B10 stat-failed menu<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:174"]
  FMENU -->|"absolutePath === undefined || !desktop ? undefined"| B09["B09 open row arms<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:112"]
  WSMENU -->|"manager === undefined"| B11["B11 reveal disabled<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:80"]
  URLMENU -->|"ctx.sidebarRightTabs.get('browser') === undefined"| B12["B12 sidebar row disabled<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:192"]
  SESS -->|"!directory || applications.length === 0"| B13["B13 no submenu<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/session-open-with.ts:29"]
  CTRL -->|"phase === 'busy'"| B14["B14 skipped<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/controller.ts:81"]
  CTRL -->|"if (!response.ok)"| B15["B15 failed<br/>vendor/dsh-harness/packages/client/ui-open-in-app/src/client/controller.ts:90"]
  CTRL --> TOAST
```

## Invariants and traps

- **One busy gate.** `operation.getSnapshot().phase === 'busy'` is read by the shortcut (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:95`), the choice writer (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/controller.ts:68`), launch itself (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/controller.ts:81`), the button (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenInAppAction.tsx:49`) and the submenu (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/session-open-with.ts:30`). A new gesture that skips `launch()` must still set this store or two Host handoffs race.
- **Desktop successes are silent.** `if (outcome.kind !== 'failed' && !isMobileDevice()) return` (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/open-toast.tsx:38`) plus the earlier `skipped` return (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/open-toast.tsx:37`): only failures and mobile confirmations become banners. Removing either line turns every successful desktop open into a toast.
- **The catalog is read once per page.** `load()` memoises via `this.loading ??=` (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/controller.ts:59`) and a failed or non-array answer publishes `[]` (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/controller.ts:106-113`), which removes the directory button and the whole Session submenu. There is no retry path.
- **Answers are per association class.** `extension:${name.slice(dot)}` vs `path:${path}` for dotless names (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/open-path.ts:20`); an earlier-started query may never overwrite a later answer (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/open-path.ts:159`), and an identical answer keeps the snapshot identity so observers do not re-resolve (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/open-path.ts:163`). `refreshApplications` aborts the previous refresh (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/open-path.ts:147`).
- **`APPLICATION_FIELDS` must stay exhaustive.** The `satisfies Record<keyof SessionWorkspacePathApplication, true>` guard (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/open-path.ts:24-26`) makes a new field a compile error; a field added to the type but omitted from `sameApplications` (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/open-path.ts:29-33`) would silently stop triggering re-resolution.
- **`inject` is the required-service list** (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:48`); every `ctx.slots.register` site depends on `slots`, and the file menu needs `remote.workspaceFiles` — it resolves paths through `ctx.remote.workspaceFiles.stat` (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:65`).
- **Shortcut defaults have no `web:linux` entry** (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:86-91`), so Linux browsers get no default chord; `regions: ['page', 'editable']` and `modals: []` (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts:93`) mean it does not fire inside modals.
- **The node half is inert.** `export function apply(): void {}` (`vendor/dsh-harness/packages/client/ui-open-in-app/src/index.ts:10`); `OPEN_IN_APP_OPEN_ROUTE`, `OPEN_IN_APP_APPS_ROUTE` and `OPEN_IN_APP_ICON_PREFIX_ROUTE` are owned by `@deepseek-ai/dsh-host-open-in-app` — `cross:` that package, do not re-derive them here.
- **Association reads are refcounted per `(reader, target)`.** The last release aborts the query and deletes the entry (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/file-applications.ts:49-52`), which is why the header button and an open menu on the same file share one answer.
- **Only the changed-answer re-resolution reuses the verified stat path.** `const reused = answering === target ? verified.get(target) : undefined` (`vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx:167`) — any other resolve calls `stat` again; a new row must not assume `verified` is populated.

## Verify

```
# cheapest first: re-open the quoted predicate of each row (read-only)
sed -n '95p;97p;98p' vendor/dsh-harness/packages/client/ui-open-in-app/src/client/index.ts
sed -n '46p' vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenPathAction.tsx
sed -n '45p' vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenInAppAction.tsx
sed -n '93p;96p;98p' vendor/dsh-harness/packages/client/ui-open-in-app/src/client/OpenTargetButton.tsx
sed -n '80p;112p;174p;192p' vendor/dsh-harness/packages/client/ui-open-in-app/src/client/context-menus.tsx

# the unit's own suites (client-side, not run by this study)
pnpm vitest run vendor/dsh-harness/packages/client/ui-open-in-app/tests

# type + bundle
pnpm -C vendor/dsh-harness/packages/client/ui-open-in-app bundle
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.`

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573 HEAD -- vendor/dsh-harness/packages/client/ui-open-in-app`
<!-- study:end -->
