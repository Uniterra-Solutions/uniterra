# @deepseek-ai/dsh-client-ui-directory-picker-browse

<!-- study:begin -->
## Scope

The browser half of the in-app "Select Workspace Directory" interaction. One plugin row fills all three `ui-workspace` directory-flow holes with a single Miller-column dialog that lists, navigates, and creates directories through the owner's injected `listDirectory`/`createDirectory` calls; the owner (`ui-workspace`) decides what a picked path means and keeps the workspace-creation error surface. What a caller gets: the dialog's rendered arity (one wide level vs two panes), which rows are visible, which controls are disabled, the one new directory a create produces, and exactly one `onPicked`/`onCancel` outcome per open — browse failures stay inside the dialog's own alert surfaces and never reach the owner's `onError` arm.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin `apply` | one `cordis.yml` row; `ctx.plugin(...)` after `slots`, `uiWorkspace`, `locale` are up | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/index.ts:31` |
| Slot `conversation.hero.workspace.directoryFlow` | rendered by the ui-workspace hero when it opens a directory request | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/index.ts:176` |
| Slot `sidebar.workspaces.directoryFlow` | rendered by the sidebar workspaces row | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/index.ts:177` |
| Slot `workspace.picker.directoryFlow` | rendered by the workspace-picker factory | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/index.ts:178` |
| Flow occupant `BrowseDirectoryFlow` | owner `DirectoryFlowOwnerProps` → dialog props (`onPicked`→`onOpen`, `onCancel`→`onClose`) | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/flow.ts:33` |
| Dialog `DirectoryBrowser` | `open`, `busy`, `listDirectory`, `createDirectory`, `onOpen`, `onClose`, `t` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:273` |
| Node half `apply` | host roster only, no behaviour | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/index.ts:10` |

`apply` has no decisional default of its own: all three registrations install as one transactional effect inside the nested `ctx.slots.inject` chain, and every rendering branch below is reached only through that installed occupant. The dictionaries register as one unit inside `ctx.effect` (`index.ts:159`), so a rival namespace owner rolls the earlier ones back instead of squatting.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | initial home listing | on every open the dialog lists the Host home as ONE full-width column, no selection, no right pane; `listDirectory(undefined)` | `if (open) {` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:577` | owner flips `open` false→true on a fresh mount | the default path of the dialog; the mirror close edge supersedes any in-flight scan at `:586` |
| `B02` | closed dialog | renders `null`, evaluates no copy, issues no listing | `if (!open) return null` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:751` | owner passes `open: false` | default of the flow occupant; the `!open` arm |
| `B03` | two-pane preview | picking a left-column row splits the view: level \| selected folder's children around a divider, the picked row gets `aria-current`, crumbs follow it | `selected !== null` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:752` | click `Documents` in `/home/u` | the split commits with `setSelected(entry)` (`:513`) before the child listing settles |
| `B04` | landing at the display root | navigation commits ONE wide level; selection and child cleared | `if (displayCrumbs(target, '').length < 2) { landSingle(); return }` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:446` | crumb to Home, or Enter on `/` | this row is the `true` arm; arity is label-independent (`:445`) |
| `B05` | anchored two-pane landing | the target's actual parent level becomes the left pane and the target the selected right pane, committed as one frame | `if (displayCrumbs(target, '').length < 2) { landSingle(); return }` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:446` | crumb jump from `/home/u` to `/home/u/Documents` | this row is the `false` arm; Windows case-fold match at `:455` |
| `B06` | bounded submitted landing | a submitted path that outlives the parent leg lands the target alone after 200 ms, then upgrades in place; the stale view keeps rendering until then | `if (options.closeEditor) window.setTimeout(landSingle, PARENT_LEG_WAIT_MS)` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:474` | Enter `/mnt/slow` where the parent listing takes > 200 ms | `PARENT_LEG_WAIT_MS = 200` (`:100`); the draft-walk caller passes `closeEditor:false` at `:543` and gets no bound |
| `B07` | truncated/missing parent | the landing stays single-pane (no upgrade), never orphaning the selection it exists to anchor | `if (match === undefined) { landSingle(); return }` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:457` | parent level truncated before the target's row | a failed/aborted parent leg takes the same single-pane path at `:466` |
| `B08` | hidden entries filtered | host-flagged hidden rows are not rendered by default; the footer toggle reveals them, sets `aria-pressed` and appends a check | `return showHidden \|\| !entry.hidden` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:216` | `.git` absent until "Show hidden files" | client-side only — the host always lists them (`vendor/dsh-harness/packages/client/ui-directory-picker-browse/README.md:79`); reset on every open at `:582`; pressed state at `:979` |
| `B09` | prefix narrowing | a typed tail narrows the last pane only while some displayable row matches; when it stops matching the level shows whole again | `const narrowing = needle !== '' && entries.some(matches)` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:212` | type `Doc` while the draft's directory part names the listed level | a dot-led prefix also reveals the hidden rows it names (`:210`); the filter is withheld from a stale pane (`:695`) |
| `B10` | selection exempt from every filter | the selected row stays rendered under a prefix miss and under the hidden toggle | `if (entry.path === selectedPath) return true` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:214` | pick a dot-revealed `.config`, then toggle hidden off | it anchors the two-pane view; without the exemption a pick could empty the right pane |
| `B11` | draft walks the panes | after 250 ms the panes follow the draft to a directory no pane lists, two-pane and selection-anchored, editor still open; when the guard returns the panes hold still | `if (directory === null \|\| tail !== null) return` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:682` | from `/home/u`, type `/usr/lo` | this row is the fall-through arm that reaches `previewDraftLevel(directory)` (`:683`); `DRAFT_PREVIEW_DEBOUNCE_MS = 250` (`:109`) |
| `B12` | Enter submits the draft | navigates to the draft's path, closes the editor on arrival, surfaces a failure as the alert; a blank draft and an active IME composition do nothing | `if (event.key === 'Enter' && !composingRef.current) {` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:903` | type `/home/u/Documents/`, press Enter | the host gets the text untrimmed (`:918`); trim only gates blank at `:908`; the submission holds the draft-walk (`:917`) |
| `B13` | commit affordances disabled | Open disables while no target, a scan is in flight, a draft is uncommitted, or the owner is busy | `disabled={targetPath === null \|\| loading \|\| parentInert \|\| draftPending}` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:998` | type into the path editor → Open greys out | target is selection else listed level (`:603`); New folder carries the same gate at `:968`; `parentInert = busy \|\| folderDraft !== null` (`:756`) |
| `B14` | nested create dialog | while a creation is in flight the Create control is disabled, Escape will not close the nested dialog, and every parent control is inert | `disabled={creatingFolder \|\| folderDraft === null \|\| folderDraft.trim() === ''}` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:1042` | open New folder, leave the name blank | Escape gate at `:1033`; parent close gate at `:770`; a success selects the created folder (`:637`), a failure keeps the dialog with its alert (`:647`) |
| `B15` | failure text | the alert shows the Host business message `rpcError.message` when the rejection carries it, else the `Error` message, else `String(error)` | `if (error !== null && typeof error === 'object' && 'rpcError' in error) {` | `vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:76` | host denies `/root` with `{ rpcError: { message: string } }` | fallback chain at `:81`; used by both the browse alert (`:962`) and the create alert (`:1037`) |

Status surfaces the table folds into notes: the floating "Loading…" pill renders only when a scan outlives its 300 ms silence window (`loading && slowScan` at `:952`, `SLOW_SCAN_DELAY_MS = 300` at `:91`), and the truncated-level note renders while a visible pane was cut (`parent?.truncated === true || child?.truncated === true` at `:960`) and deliberately stays during an in-flight scan (`:954`).

## Selection paths

```mermaid
flowchart TD
  A["apply(ctx)<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/index.ts:31"] --> S["slots.inject('conversation.hero.workspace.directoryFlow', ...)<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/index.ts:176"]
  S --> W["same occupant into 'sidebar.workspaces.directoryFlow' and 'workspace.picker.directoryFlow'<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/index.ts:177"]
  W --> F["BrowseDirectoryFlow<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/flow.ts:33"]
  F --> G{"if (!open) return null<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:751"}
  G -->|"!open"| B02[["B02 closed: nothing renders"]]
  G -->|"open"| H["open edge resets and navigates<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:577"]
  H --> B01[["B01 default: Host home, one wide level"]]
  H --> I{"selected !== null<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:752"}
  I -->|"true"| B03[["B03 two-pane preview"]]
  H --> J{"displayCrumbs(target, '').length < 2<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:446"}
  J -->|"true"| B04[["B04 root landing, single pane"]]
  J -->|"false"| B05[["B05 anchored two-pane landing"]]
  J -->|"closeEditor"| B06[["B06 200 ms bounded landing"]]
  J -->|"match === undefined"| B07[["B07 truncated parent keeps single pane"]]
  H --> M{"return showHidden || !entry.hidden<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:216"}
  M -->|"showHidden"| B08[["B08 footer toggle reveals hidden rows"]]
  H --> N{"const narrowing = needle !== '' && entries.some(matches)<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:212"}
  N -->|"true"| B09[["B09 prefix narrows the last pane"]]
  H --> O{"if (entry.path === selectedPath) return true<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:214"}
  O -->|"true"| B10[["B10 selection exempt from filters"]]
  H --> Q{"if (directory === null || tail !== null) return<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:682"}
  Q -->|"falls through"| B11[["B11 draft walks the panes"]]
  H --> R{"if (event.key === 'Enter' && !composingRef.current)<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:903"}
  R -->|"non-blank draft"| B12[["B12 submitted path navigates"]]
  H --> T{"disabled={targetPath === null || loading || parentInert || draftPending}<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:998"}
  T -->|"true"| B13[["B13 Open disabled"]]
  H --> U{"disabled={creatingFolder || folderDraft === null || folderDraft.trim() === ''}<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:1042"}
  U -->|"true"| B14[["B14 Create disabled"]]
  H --> V{"if (error !== null && typeof error === 'object' && 'rpcError' in error) {<br/>vendor/dsh-harness/packages/client/ui-directory-picker-browse/src/client/DirectoryBrowser.tsx:76"}
  V -->|"true"| B15[["B15 rpcError message in the alert"]]
```

## Invariants and traps

- **Supersede before every new intent.** `requestSeq` is bumped by `supersede()` (`DirectoryBrowser.tsx:324`), which also aborts the wire request; every settlement compares `seq !== requestSeq.current` and drops. A new scan path that forgets to supersede can land over a newer view.
- **Every open/close edge bumps `openGeneration`** (`:303`, `:576`); create settlements compare it (`:621`, `:645`) so a pending creation from a closed (possibly reopened) dialog never mutates the fresh one. Do not reset it inside `confirmCreate`.
- **`previewSuspended` is cleared only by an edit or by opening the editor** (`:861`, `:895`). A failed Enter deliberately leaves it set until the next keystroke (`:363`), so the rejected path is not re-scanned as a preview.
- **The draft's tail filters only the last pane.** `crumbSource = child ?? parent` (`:689`) and `typedPrefix` is computed from it (`:695`); the left pane receives the prefix only while no child exists (`:935`). Filtering a stale pane would move the view twice per keystroke.
- **Panes never blank during a landing.** Both `landSingle` and the two-pane commit replace the panes atomically and only `landed`/`seq` gate them (`:437`); the previous view keeps rendering until the swap.
- **Focus parking is flag-driven and consumed by a no-dependency effect** (`:719`) that runs on every render. The flags `refocusPathInput`/`refocusPick`/`refocusEditZone` are cleared inside it (`:721`–`:747`); a guard that returns before clearing leaves a later render to consume a stale intent.
- **The path editor stays reachable with no listed level** (`:853`, `:866`): a failed home listing must leave typing an absolute path possible; the editor seeds with a trailing separator unless there is nothing to seed from.
- **`name` reaches the host untrimmed** (`:613`–`:614`, `:918`): a real directory name may end in whitespace, and trimming would create or list a different sibling. Trim is only a blank check.
- **Hidden filtering is client-side only** (`:210`–`:216`; `vendor/dsh-harness/packages/client/ui-directory-picker-browse/README.md:79`). The host always lists hidden entries and flags them; a dot-led draft prefix reveals matching hidden rows even with the toggle off.
- **`parentInert = busy || folderDraft !== null` gates every parent control** (`:756`): rows (`:243`), crumbs (`:831`), edit zone (`:853`), toggle (`:980`), Cancel (`:994`), Open (`:998`), New folder (`:968`). `Modal` has no focus trap, so this is the only thing keeping Shift-Tab/AT off the parent while the nested dialog is up.
- **Escape is scoped by DOM level**: the card-scope handler (`:784`) collapses only the path editor after `stopPropagation()`, and the nested create input's handler (`:1031`) closes only its own dialog. Focus leaving the card cancels like Escape, but a window focus loss does not (`:806`).
- **`separatorOf` infers the platform from `listing.home`** (`:132`–`:134`) and is a heuristic: a POSIX home whose own name contains a backslash would misread. The fix is a host-stamped separator field (TODO at `:128`); do not "fix" it from typed text, where a backslash is a legal POSIX name character.
- **The truncated note describes the panes on screen**, so it is not tied to `loading` (`:954`–`:961`); hiding it during a scan would shift the columns on every navigation away from a cut level.
- **Locale copy is owned here** in the `directory-browser` namespace (`index.ts:20`) for eight locales; both alert surfaces read `t(...)` and the dialog renders no literal product copy (`:819`, `:952`, `:988`).

## Verify

Cheapest first, from the repository root (none run for this study):

- `pnpm vitest run packages/client/ui-directory-picker-browse` — the two package specs (`tests/directory-browser.client.spec.tsx`, `tests/client-flow.client.spec.tsx`).
- `pnpm run test:gui` — the client + host GUI aggregate that CI's inner loop uses.
- `pnpm run test:coverage` — the per-file 100% gate these sources are inside.
- `pnpm run typecheck`, then `pnpm --filter @deepseek-ai/dsh-client-ui-directory-picker-browse bundle` before probing a live `dsh web` server (the registry serves `lib/client.js`, not sources).
- In a browser: `pnpm dsh web --patch apps/web/tests/pin-browse-picker.overlay.yml` mounts this picker.

## Nested package roots

None — this directory is a leaf; `src/client/` is not a package root. The listing and creation primitives it drives live in the sibling host package `vendor/dsh-harness/packages/host/directory-picker-browse`, which owns its own branches.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-directory-picker-browse`
<!-- study:end -->
