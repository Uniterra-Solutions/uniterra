# @deepseek-ai/dsh-client-ui-dockkit

<!-- study:begin -->
## Scope

A docking layout kit: a normalized split tree of tabbed panes, a pure operation engine that returns the
inverse of every mutation, and the React components that render the tree and turn gestures into one settled
intent each. Callers get a layout they can replay (every id an operation creates travels inside the
operation), an observable controller whose snapshot reference changes only when the layout does, and UI
outcomes a user can see: a pane that split or merged, a tab that moved or floated, a split control that is
disabled or absent, a drop caret that appeared, a divider that snapped back and recorded nothing. The kit
holds no host concepts — every string arrives as `DockLabels`, every body as a `TabRenderer`, and a tab's
`kind` is an opaque string it never interprets.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `DockController` (intent layer + observable) | `new DockController({ makeInitialTab, makePaneTab, mode })`, then `splitPane` / `dropTab` / `closeTab` / `undo` | `vendor/dsh-harness/packages/client/ui-dockkit/src/engine/controller.ts:54` |
| `applyOp` / `replay` (pure op engine) | `applyOp(state, op)` → `{ state, inverse }` | `vendor/dsh-harness/packages/client/ui-dockkit/src/engine/operations.ts:423` |
| Planner exports (shared pure intents) | `planDropTab(state, mint, tabId, paneId, zone)` → `readonly LayoutOp[]` | `vendor/dsh-harness/packages/client/ui-dockkit/src/engine/planner.ts:270` |
| `DockSurface` (recursive docked tree) | `<DockSurface state canSplit intents labels renderTab />` | `vendor/dsh-harness/packages/client/ui-dockkit/src/components/DockSurface.tsx:312` |
| `DockLayout` (stable cells, floats, two columns) | `<DockLayout … keepMounted active />` | `vendor/dsh-harness/packages/client/ui-dockkit/src/components/DockSurface.tsx:326` |
| `FloatLayer` (viewport-positioned panels) | `<FloatLayer state intents labels renderTab />` | `vendor/dsh-harness/packages/client/ui-dockkit/src/components/FloatLayer.tsx:351` |
| `Sequencer` / `record`+`stepBack`+`stepForward` | `record(history, state, ops)` → `{ history, state }` | `vendor/dsh-harness/packages/client/ui-dockkit/src/engine/sequence.ts:98` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | pane budget spent | split control renders `disabled` with `data-dockkit-split-blocked="budget"` and the `splitPaneDisabled` label; `splitPane()` returns `false` and records nothing | `!canSplit(state)` where `canSplit` is `dockPaneCount(state) < MAX_DOCK_PANES` and `MAX_DOCK_PANES = 4` (`vendor/dsh-harness/packages/client/ui-dockkit/src/engine/constraints.ts:10`) | `vendor/dsh-harness/packages/client/ui-dockkit/src/engine/planner.ts:145` | four docked panes, press the split control | budget is checked before width (`DockSurface.tsx:216`), so a full grid says "budget" even when a pane is also narrow |
| `B02` | pane too narrow for two halves | same control disabled, `splitPaneNarrow` label, `data-dockkit-split-blocked="width"`; a click reads the explanation and neither splits nor focuses | `fitOf(fits, paneId).row ? undefined : 'width'` — this row is the `'width'` arm | `vendor/dsh-harness/packages/client/ui-dockkit/src/components/DockSurface.tsx:217` | a 300 px pane needing its strip's fixed controls plus a 100 px chip per half | the room rule blocks only on a positive reading (`geometry.ts:129`); with `hideSplitWhenBlocked` the blocked control is not rendered at all instead (`TabPanel.tsx:423`) |
| `B03` | release on a pane edge | a new pane appears on that side and the tab lands in it; one history entry carries the split and the move | `split === undefined` is false: `zoneSplit(zone)` names an axis and direction, e.g. `case 'left': return { axis: 'row', direction: 'before' }` (`constraints.ts:69`) | `vendor/dsh-harness/packages/client/ui-dockkit/src/engine/constraints.ts:69` | release in a docked pane's left quarter | budget-gated: `if (!canSplit(state)) return NOTHING` (`planner.ts:290`); the scrim and drop hint paint first |
| `B04` | centre release on the pane it already lives in | nothing at all: no caret, no entry, no notification; the tab stays selected where it was | `source.id === targetPaneId` | `vendor/dsh-harness/packages/client/ui-dockkit/src/engine/planner.ts:284` | drop a chip on the body centre of its own pane | the default path for a body release; another pane's centre records `moveTab`, a floating source records `unfloat` (`planner.ts:105`) |
| `B05` | release clear of the surface | a floating panel appears with its header under the pointer (origin `x-60`, `y-14`, 380×300), focused and on top; inside the surface with no target records nothing | `containsPoint(root.getBoundingClientRect(), released.clientX, released.clientY)` — the `false` arm floats, the `true` arm returns | `vendor/dsh-harness/packages/client/ui-dockkit/src/components/DockSurface.tsx:250` | drag a chip past the embedder's rail and release | `GRAB_OFFSET` 60/14 (`geometry.ts:317`), `FLOAT_DEFAULT_SIZE` (`constraints.ts:16`) |
| `B06` | press that never became a drag | the chip is not lifted, no preview, no intent; the click selects the tab | `!passedThreshold(startX, startY, moved.clientX, moved.clientY)` | `vendor/dsh-harness/packages/client/ui-dockkit/src/components/DockSurface.tsx:237` | press a chip, move 2 px, release | `DRAG_THRESHOLD = 4` (`geometry.ts:141`); the same guard means a sub-threshold drag of a chip records no focus either |
| `B07` | release in its own strip slot | no caret drawn and no `placeTab`; over any other strip the caret appears and the tab moves | `sourceIndex >= 0 && (index === sourceIndex \|\| index === sourceIndex + 1)` | `vendor/dsh-harness/packages/client/ui-dockkit/src/components/DockSurface.tsx:138` | drag the active chip and release between itself and the next chip | `hitTest` has no second pass, so this release falls through to `target === undefined` and then to "inside the surface", i.e. nothing |
| `B08` | divider returned to where it started | no resize recorded, so one undo steps over the whole gesture | `sameSizes(sizes, drag.sizes)` | `vendor/dsh-harness/packages/client/ui-dockkit/src/components/DockSurface.tsx:283` | press a divider, drag 100 px right, drag back, release | `SIZE_TOLERANCE = 1e-9` (`DockSurface.tsx:164`); a drag pushed into the clamp also lands here |
| `B09` | opening content that is already open | the existing tab is focused (and its float raised), no second tab; with `revealIfOpened: false` a copy opens at the strip end or at `index` | `input.revealIfOpened === false` — its `undefined` arm skips the lookup; the focus arm is `existing !== undefined` (`planner.ts:196`), and `true` is the default (`planner.ts:51`) | `vendor/dsh-harness/packages/client/ui-dockkit/src/engine/planner.ts:193` | `openContent({ kind: 'doc', contentId: 'a.md', title: 'a' })` twice → one chip | identity is the pair (`kind`, `contentId`) (`types.ts:90`); search order is docked panes in visual order, then floats bottom-to-top (`planner.ts:87`) |
| `B10` | closing a floating tab | the whole panel disappears: the pane node and tab record are deleted, `floats` loses an entry so the z order shrinks, focus reseats to the first docked pane | `pane.host === 'float'` | `vendor/dsh-harness/packages/client/ui-dockkit/src/engine/operations.ts:184` | float one tab, press its header × | a docked close keeps the pane and selects the previous neighbour (`neighbourTabId`, `tree.ts:255`) |
| `B11` | last tab leaves a docked pane | the emptied pane is merged away innermost-first and its split's siblings renormalize; an emptied root pane is reseeded only when a factory exists, otherwise it renders `labels.emptyPane` | `id !== current.rootId && getPane(current, id).tabs.length === 0`, then the reseed arm `root.kind === 'pane' && root.tabs.length === 0 && makeTab !== undefined` (`planner.ts:394`) | `vendor/dsh-harness/packages/client/ui-dockkit/src/engine/planner.ts:387` | close the only tab of a two-pane surface's right pane | `DockController` never calls `planSettle`, so the merge is the embedder's follow-up recorded in the same entry |
| `B12` | chip keyboard navigation | Arrow/Home/End move DOM focus between chips without selecting; Enter or Space selects; any other key, a modifier, or an IME composition does nothing | `next !== undefined`; the dispatch arm is `case 'ArrowRight': return tabs[(index + 1) % count]` (`TabPanel.tsx:118`) | `vendor/dsh-harness/packages/client/ui-dockkit/src/components/TabPanel.tsx:311` | focus a chip, press ArrowRight twice, press Enter | roving tabindex `tabIndex={selected ? 0 : -1}` (`TabPanel.tsx:325`); modifiers and composition bail at `TabPanel.tsx:309`; selecting is `key === 'Enter' \|\| key === ' '` (`TabPanel.tsx:127`) |
| `B13` | close withheld by the embedder | no × on the chip and none in the float header, middle click does nothing, the menu opens carrying only the embedder's items; a pane's lone withheld chip draws quiet | `callbacks.canCloseTab(tabId)` with `false` | `vendor/dsh-harness/packages/client/ui-dockkit/src/components/TabPanel.tsx:303` | `canCloseTab: tab => tab.kind !== 'session'` with one session tab in the pane | further guards: `closable && event.buttons === 0` (`TabPanel.tsx:355`), `{closable && (` (`TabPanel.tsx:371`), `closable ? … : undefined` (`TabPanel.tsx:395`), float `canCloseTab?.(tab.id) ?? true` (`FloatLayer.tsx:337`) |
| `B14` | intent that changes nothing | `run()` returns false: no history entry, no snapshot change, no listener call; the returned boolean lets a command report "nothing happened" | `ops.length === 0` | `vendor/dsh-harness/packages/client/ui-dockkit/src/engine/controller.ts:116` | `setExpanded(true)` when already expanded (`planner.ts:118`) | the default path for every planner: `NOTHING` from `planSetMode`, `planAddTab` without a factory, `planSplitPane` at budget, `planPlaceTab` on the current slot |
| `B15` | `DockLayout` given another shape | render throws `DockLayout requires one pane or two horizontally split panes`; `DockSurface` renders any tree | `root.kind === 'split' && (root.axis !== 'row' \|\| root.children.length !== 2)` | `vendor/dsh-harness/packages/client/ui-dockkit/src/components/TabLayout.tsx:134` | a column split, or a three-pane row, under `DockLayout` | the Sidebar embedding is one pane or two row panes; anything richer must use `DockSurface` |

## Selection paths

```mermaid
flowchart TD
  EC(["DockController.splitPane(paneId)"])
  ED(["DockSurface: press a chip, move, release"])
  EC --> C1{"ops.length === 0<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/engine/controller.ts:116"}
  C1 -- "true" --> B14["B14 intent changes nothing"]
  C1 -- "false" --> C2{"!canSplit(state)<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/engine/planner.ts:145"}
  C2 -- "true" --> B01["B01 budget-blocked split"]
  C2 -- "false" --> C3{"fitOf(fits, paneId).row ? undefined : 'width'<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/components/DockSurface.tsx:217"}
  C3 -- "'width'" --> B02["B02 width-blocked split"]
  C3 -- "undefined" --> OK1["split recorded, pane seeded"]
  ED --> D0{"!passedThreshold(startX, startY, moved.clientX, moved.clientY)<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/components/DockSurface.tsx:237"}
  D0 -- "true" --> B06["B06 press is a click"]
  D0 -- "false" --> D7{"sourceIndex >= 0 && (index === sourceIndex || index === sourceIndex + 1)<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/components/DockSurface.tsx:138"}
  D7 -- "true" --> B07["B07 own-slot caret: no intent"]
  D7 -- "false" --> D2{"target === undefined<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/components/DockSurface.tsx:249"}
  D2 -- "false" --> D3{"target.kind === 'strip'<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/components/DockSurface.tsx:254"}
  D3 -- "true" --> OK2["placeTab recorded"]
  D3 -- "false" --> D4{"split === undefined<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/engine/planner.ts:283"}
  D4 -- "false: edge" --> B03["B03 edge release splits"]
  D4 -- "true: centre" --> D5{"source.id === targetPaneId<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/engine/planner.ts:284"}
  D5 -- "true" --> B04["B04 centre on own pane: nothing"]
  D5 -- "false" --> OK3["moveTab / unfloat recorded"]
  D2 -- "true" --> D6{"containsPoint(root.getBoundingClientRect(), released.clientX, released.clientY)<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/components/DockSurface.tsx:250"}
  D6 -- "false: outside" --> B05["B05 floats at the pointer"]
  D6 -- "true: inside" --> OK4["nothing recorded"]
```

```mermaid
flowchart TD
  EF(["DockSurface: press a divider, release"])
  EG(["DockController.openContent(input)"])
  EH(["DockController.closeTab(tabId)"])
  EI(["DockLayout(props)"])
  EK(["planSettle(state, mint, makeTab)"])
  EL(["DockSurface: chip keydown"])
  EM(["DockSurface: chip close or middle click"])
  EF --> F1{"sameSizes(sizes, drag.sizes)<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/components/DockSurface.tsx:283"}
  F1 -- "true" --> B08["B08 divider at start: no resize"]
  F1 -- "false" --> OKF["resizeSplit recorded"]
  EG --> G1{"input.revealIfOpened === false<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/engine/planner.ts:193"}
  G1 -- "true: arm returns undefined" --> OKG["openTab recorded"]
  G1 -- "false: default" --> G2{"existing !== undefined<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/engine/planner.ts:196"}
  G2 -- "true" --> B09["B09 existing tab focused"]
  G2 -- "false" --> OKG
  EH --> H1{"pane.host === 'float'<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/engine/operations.ts:184"}
  H1 -- "true" --> B10["B10 panel dies with its tab"]
  H1 -- "false" --> OKH["tab deleted, pane kept"]
  EI --> I1{"root.kind === 'split' && (root.axis !== 'row' || root.children.length !== 2)<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/components/TabLayout.tsx:134"}
  I1 -- "true" --> B15["B15 DockLayout throws"]
  I1 -- "false" --> OKI["one or two columns render"]
  EK --> K1{"id !== current.rootId && getPane(current, id).tabs.length === 0<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/engine/planner.ts:387"}
  K1 -- "true" --> B11["B11 merge, innermost first"]
  K1 -- "false" --> OKK["no ops"]
  EL --> L1{"event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/components/TabPanel.tsx:309"}
  L1 -- "true" --> OKL["nothing"]
  L1 -- "false" --> L2{"next !== undefined<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/components/TabPanel.tsx:311"}
  L2 -- "true" --> B12["B12 focus moves to that chip"]
  L2 -- "false" --> OKL2["nothing"]
  EM --> M1{"callbacks.canCloseTab(tabId)<br/>vendor/dsh-harness/packages/client/ui-dockkit/src/components/TabPanel.tsx:303"}
  M1 -- "false" --> B13["B13 close routes withheld"]
  M1 -- "true" --> OKM["close control drawn"]
```

## Invariants and traps

- **Ids are minted before the operation, never inside `applyOp`** — the planner calls `mint('pane' | 'split' | 'tab' | 'float')` and stores the result in the op, which is what makes `replay` reproduce the same tree. Minting inside apply would break undo identity — enforced at `vendor/dsh-harness/packages/client/ui-dockkit/src/engine/initial.ts:27` and stated at `contract/types.ts:131`.
- **A dangling id throws, it does not degrade** — `getNode` throws `layout: unknown node ${id}` (`engine/tree.ts:29`), and `Sequencer.dispatchAll` leaves both state and history untouched because the throw happens inside `record` before assignment (`engine/sequence.ts:214`). A hand-built op list therefore fails mid-sequence, not at its first line.
- **Recording after an undo truncates the redo branch** — `history.cursor === history.entries.length ? history.entries : history.entries.slice(0, history.cursor)` (`engine/sequence.ts:108`). Any new intent silently discards redo, including a focus move.
- **Undo is coarser than recording across focus** — a run of consecutive focus-only entries collapses into one step (`engine/sequence.ts:126`), so `canUndo` may step over several entries; the recorded ops count (`opCount`) and the step count are different numbers (`controller.ts:94`).
- **`DockController` never settles** — none of `planSettle`'s follow-up merges run from the controller (imports at `engine/controller.ts:20`-`24` name every planner except `planSettle`). A closed docked pane's last tab is deleted and the pane is left empty, rendering `labels.emptyPane`, until the embedder applies `planSettle`.
- **The strip's fade is written to the DOM, not state** — `useStripScrollFades` sets `data-dockkit-strip-scroll` directly (`components/TabPanel.tsx:157`), and its documented gap is that a content-width change altering neither `tabs` nor the box's outer size leaves the last fade until the next scroll or resize (`components/TabPanel.tsx:151`).
- **Measured split-control footprint follows the policy, not the render** — `splitControlWidth` is counted only when `hideSplitWhenBlocked` (`components/measure.ts:99`), because counting a control that hides itself when blocked would flip visibility and measurement in a loop (`components/measure.ts:86`).
- **`state.expanded` only hides bodies in `DockLayout`** — `visible = active && selected && (floating || state.expanded)` (`src/components/TabLayout.tsx:45`); `DockSurface` renders its docked panes regardless, so collapse chrome belongs to the embedder.
- **An empty tab menu paints nothing** — `if (!hasItems) return null` (`components/TabMenu.tsx:99`), and the stylesheet hides a menu holding no `role="menuitem*"` node (`src/components/dockkit.module.css:586`); embedder items without that role count as an empty menu.
- **Sub-threshold and no-op gestures must stay silent** — anything that ships an intent for a click records an entry the user cannot see (`DockSurface.tsx:283`, `DockSurface.tsx:237`).

## Verify

```
# from vendor/dsh-harness/packages/client/ui-dockkit
pnpm exec vitest run tests/planner.client.spec.ts tests/constraints.client.spec.ts tests/geometry.client.spec.ts
pnpm exec vitest run tests/apply.client.spec.ts tests/sequence.client.spec.ts
pnpm exec vitest run tests/components.client.spec.tsx tests/tab-layout.client.spec.tsx tests/float-recovery.client.spec.tsx
```

The suites are named `*.client.spec.{ts,tsx}`, matching the repo's client vitest project; `tests/fixtures.client.ts`
holds the shared layout fixtures. Engine-level rows (`B01`, `B04`, `B09`-`B11`, `B14`) are assertable without a DOM in the planner/apply
suites; render rows (`B02`, `B03`, `B05`-`B08`, `B12`, `B13`, `B15`) need the components suite.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` `src/engine/`, `src/components/` and
`src/contract/` are internal layering re-exported only through `src/index.ts`: no `package.json`, no separate
export map.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-dockkit`
<!-- study:end -->
