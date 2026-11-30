# @deepseek-ai/dsh-client-ui-sidebar-terminal

<!-- study:begin -->
## Scope

The Web right sidebar's `terminal` tab type: callers get a shell launch surface (guide card plus installed-shell menu whose selection is remembered), an xterm.js body that follows the DSH theme, keeps an application's OSC palette overrides, and reports connection, read-only, reconnect and exited states, a renameable tab title carrying an **Agent** or **Sandbox** badge, explicit Host process termination when a terminal tab closes, retention of saved Host terminal identities across a page reload, and automatic tab open/close for terminals the Agent controls. The Host companion is an empty `apply`; every decision below is client-side and the terminal model itself belongs to `packages/api/terminal-controller`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin `apply` | `ctx.plugin(@deepseek-ai/dsh-client-ui-sidebar-terminal/client)` in the web bundle row | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:30` |
| Host companion `apply` | Node import of the package main (`lib/index.js`) | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/index.ts:4` |
| Shortcut `terminal.new` | shortcut service command `terminal.new` (Ctrl+Backquote by default) | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:55` |
| Sidebar tab type `terminal` | `sidebarRightTabs.register` row with `multiple: true` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:72` |
| Guide entry | slot `sidebar.right.tab.guide.entry` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:87` |
| Tab body | slot `sidebar.right.pane.tab` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:95` |
| Tab title | slot `sidebar.right.pane.tab.title` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:100` |
| Tab close handler | `sidebarRight.registerCloseHandler('terminal', …)` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:76` |
| Session header watch | slot `conversation.session.header.actions`, id `agent-terminals` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:128` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | window hold | every `terminal`-kind tab in the sidebar's complete open-tab inventory, including dormant Sessions, keeps its saved Host terminal identity retained by the controller; non-terminal tabs hold nothing | `tab.kind === 'terminal'` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:35` | plugin starts with a saved layout holding one terminal tab in a Session that is not displayed | cross: `api-terminal-controller` owns `retainTabs`; released with `ctx.webTerminals.retainTabs([])` at `…/src/client/index.ts:38`; subscribing re-syncs on every openTabs change, collapsing or switching does not |
| `B02` | shortcut blocked | the command resolves `blocked` with localized copy `shortcut.noSession`; no tab opens | `target === undefined` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:67` | Ctrl+Backquote while no Session is focused | cross: `ui-sidebar-right` owns `commandTarget` |
| `B03` | shortcut opens a tab | the command resolves `handled` and its `run` opens a `terminal` tab through `openTabFromTarget('terminal', target)`, replacing a guide | `ctx.sidebarRight.openTabFromTarget('terminal', target)` (default arm) | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:68` | Ctrl+Backquote with the conversation focused | default path of the shortcut entry point |
| `B04` | close forwards Host id | closing a `terminal` tab calls `webTerminals.close(sessionId, tab.id, tab.contentId, terminalId)`; the Host id is passed only when the tab's navigation params carry one, otherwise `undefined` | `'terminalId' in params` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:44` | tab opened from the shell menu carries `{shellPath}` and closes by content id only; a reload-restored tab carries `{terminalId}` | cross: params union declared at `…/src/client/face.ts:20` |
| `B05` | Agent terminal auto-opens | one `terminal` tab per running Agent-origin terminal not yet represented in this window, with params `{ terminalId: info.id }`, and the tab's content id is bound to that terminal before the body mounts; all other roster entries are skipped | `info.origin !== 'agent' \|\| info.state !== 'running' \|\| ctx.webTerminals.isRepresented(sessionId, info.id)` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:105` | Agent starts a shell in the displayed Session → a tab appears and survives a reload | cross: roster from `api-terminal-controller`, tab placement from `ui-sidebar-right`; binding at `…/src/client/index.ts:110`; watch only exists while the header is mounted (`…/src/client/AgentTerminalOpener.tsx:18`) |
| `B06` | takeover keeps its tab | only terminals whose current control is the Agent are tracked, so a terminal the person took over never enters the ended set and its tab survives an Agent-side end | `info.origin === 'agent' && info.control === 'agent'` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:119` | person types in a terminal the Agent opened, then the Agent ends it → tab stays | cross: takeover itself is decided by `api-terminal-controller`; removing the filter closes person-owned tabs |
| `B07` | ended terminal closes its tab | a tab whose bound Host terminal left the roster while the Agent controlled it is closed through `closeIn` | `bound !== undefined && ended.has(bound)` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:124` | Agent-owned terminal exits while the Agent still controls it | the tracked set is rewritten before the empty-set early return (`…/src/client/index.ts:120-121`), so `ended` is the previous delivery's controlled set |
| `B08` | body renders nothing | no markup at all until the keyed terminal state exists | `state === undefined` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/terminal.tsx:30` | a tab is opened and the body mounts before the controller publishes state | default path of the body entry point |
| `B09` | missing terminal panel | empty panel with a `role="alert"` message and a primary **New terminal** button that opens a tab with `replaceTab: true`, replacing the dead tab in place; recovery never creates that replacement automatically | `state.issue === 'missingTerminal'` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/terminal.tsx:36` | reload after the Host process was reclaimed | cross: `api-terminal-controller` owns the `issue` value; button at `…/src/client/terminal.tsx:31-35` |
| `B10` | read-only takeover | status row shows the read-only copy plus a **Take control** button that calls `model.connect()`; the screen also refuses local keystrokes (`disableStdin = !state.writable`, `…/src/client/terminal.tsx:171`) | `state.phase === 'connected' && state.info?.state === 'running' && !state.writable` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/terminal.tsx:55` | the same terminal is attached writable in another page | cross: writability is the controller's attachment state |
| `B11` | input classified as typed | terminal input arriving within 250 ms of a captured gesture and not a focus report is written with `typed = true`, which is what transfers control away from the Agent; everything else is written as a protocol reply | `performance.now() - gestureAt < TYPED_INPUT_WINDOW_MS && !FOCUS_REPORTS.has(data)` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/terminal.tsx:120` | click the screen then type `ls` immediately | window is 250 ms (`…/src/client/terminal.tsx:77`), gestures at `…/src/client/terminal.tsx:78`, focus reports excluded at `…/src/client/terminal.tsx:80`; cross: the controller turns the flag into ownership |
| `B12` | frame kind | a `snapshot` frame resets the emulator and resizes it to `info.cols`/`info.rows` before writing the full screen; a `data` frame is appended unchanged; both acknowledge the revision only after xterm's write callback | `render.frame.type === 'snapshot'` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/terminal.tsx:162` | first frame after a reconnect is a `snapshot`, later ones are `data` | frames at or below `lastRevision` are dropped at `…/src/client/terminal.tsx:160`; ack at `…/src/client/terminal.tsx:166` |
| `B13` | rename commits on blur | blur calls `view(tab.id).rename(next)` only for a non-empty, changed name; Escape cancels, Enter only blurs, and an IME composition keypress is ignored | `!cancelled.current && next !== '' && next !== title` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/TerminalTitle.tsx:58` | double-click the tab title, type `build`, press Enter → Host terminal renamed; clear the field and blur → no rename | cancel at `…/src/client/TerminalTitle.tsx:64-66`, IME guard at `…/src/client/TerminalTitle.tsx:63`; cross: rename is a controller command |
| `B14` | shell menu discovery on open | opening the menu starts cancellable discovery; in flight it shows one disabled loading item, on failure one disabled error item plus a **Retry** item, and an empty result one disabled empty item — no terminal is allocated by discovery | `!open` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/TerminalGuide.tsx:41` | click the chevron beside the guide title with the Host unreachable | cross: `api-terminal-controller` owns `launchShells`; abort on close at `…/src/client/TerminalGuide.tsx:48`; item set at `…/src/client/TerminalGuide.tsx:50-54` and `64` |
| `B15` | retry item re-runs discovery | choosing **Retry** in a failed menu restarts discovery instead of launching a shell; any other selection calls `selectShell(path)` and opens a terminal tab with `{ shellPath: path }` | `state.phase === 'failed'` | `vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/TerminalGuide.tsx:68` | failed menu, pick **Retry**, then pick `zsh` → `zsh` is remembered and launched | default of the menu-selection entry is the launch arm at `…/src/client/TerminalGuide.tsx:69-71`; the remembered shell is controller state (`selectShell`) |

## Selection paths

```mermaid
flowchart TD
  E1(["apply() client plugin<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:30"])
  E2(["shortcut terminal.new<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:55"])
  E6(["header actions agent-terminals<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:128"])
  E1 --> P1{"tab.kind === 'terminal'<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:35"}
  P1 -- "yes" --> B01["B01 window hold"]
  P1 -- "no" --> X1["non-terminal tab: no hold"]
  E1 --> P4{"'terminalId' in params<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:44"}
  P4 -- "yes" --> B04["B04 close forwards Host id"]
  P4 -- "no" --> X2["shellPath tab: close by content id"]
  E2 --> P2{"target === undefined<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:67"}
  P2 -- "yes" --> B02["B02 shortcut blocked"]
  P2 -- "no" --> B03["B03 shortcut opens a tab"]
  E6 --> P5{"info.origin !== 'agent' || info.state !== 'running' || ctx.webTerminals.isRepresented(sessionId, info.id)<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:105"}
  P5 -- "no" --> B05["B05 Agent terminal auto-opens"]
  P5 -- "yes" --> X3["roster entry skipped"]
  E6 --> P6{"info.origin === 'agent' && info.control === 'agent'<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:119"}
  P6 -- "no" --> B06["B06 takeover keeps its tab"]
  P6 -- "yes" --> P7{"ended.has(bound)<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:124"}
  P7 -- "yes" --> B07["B07 ended terminal closes its tab"]
  P7 -- "no" --> X4["tab kept"]
```

```mermaid
flowchart TD
  E3(["guide entry<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:87"])
  E4(["tab body sidebar.right.pane.tab<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:95"])
  E5(["tab title sidebar.right.pane.tab.title<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/index.ts:100"])
  E4 --> P8{"state === undefined<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/terminal.tsx:30"}
  P8 -- "yes" --> B08["B08 body renders nothing"]
  P8 -- "no" --> P9{"state.issue === 'missingTerminal'<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/terminal.tsx:36"}
  P9 -- "yes" --> B09["B09 missing terminal panel"]
  P9 -- "no" --> P10{"state.phase === 'connected' && state.info?.state === 'running' && !state.writable<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/terminal.tsx:55"}
  P10 -- "yes" --> B10["B10 read-only takeover"]
  P10 -- "no" --> S(["TerminalScreen mounted<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/terminal.tsx:83"])
  S --> P11{"performance.now() - gestureAt < TYPED_INPUT_WINDOW_MS && !FOCUS_REPORTS.has(data)<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/terminal.tsx:120"}
  P11 -- "yes" --> B11["B11 input classified as typed"]
  P11 -- "no" --> X5["input written as a protocol reply"]
  S --> P12{"render.frame.type === 'snapshot'<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/terminal.tsx:162"}
  P12 -- "yes" --> B12["B12 frame kind"]
  P12 -- "no" --> X6["data frame appended"]
  E5 --> P13{"!cancelled.current && next !== '' && next !== title<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/TerminalTitle.tsx:58"}
  P13 -- "yes" --> B13["B13 rename commits on blur"]
  P13 -- "no" --> X7["no rename"]
  E3 --> P14{"!open<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/TerminalGuide.tsx:41"}
  P14 -- "no" --> B14["B14 shell menu discovery on open"]
  P14 -- "yes" --> X8["menu closed: no discovery"]
  E3 --> P16{"state.phase === 'failed'<br/>vendor/dsh-harness/packages/client/ui-sidebar-terminal/src/client/TerminalGuide.tsx:68"}
  P16 -- "yes" --> B15["B15 retry item re-runs discovery"]
  P16 -- "no" --> X9["select shell and launch"]
```

## Invariants and traps

- The window hold follows the sidebar's inventory, not React mounts: it syncs immediately on subscription and removes a hold only when the matching occurrence disappears — sync at `…/src/client/index.ts:36-37`, one bulk release at disposal `…/src/client/index.ts:38`.
- The tab association is written in the same call that opens an Agent tab (`bind` before the body mounts, `…/src/client/index.ts:107-110`), so a reload reattaches even if that body never rendered.
- `agentControlled` must be rewritten on every roster delivery, before the empty-set early return (`…/src/client/index.ts:120-121`); skipping the write when nothing ended makes the next diff close the wrong tabs.
- Only `control === 'agent'` terminals are tracked (`…/src/client/index.ts:119`); dropping that half of the filter turns a person's takeover into a tab the plugin may close.
- A gesture listener is capture-phase and passive on the screen node (`…/src/client/terminal.tsx:118`) and the typed window is 250 ms (`…/src/client/terminal.tsx:77`); focus-in/out reports (`…/src/client/terminal.tsx:80`) must stay excluded or clicking a screen hands the Agent's terminal to the person.
- Application OSC colors live only in the mounted `TerminalTheme` maps and are re-applied over DSH defaults on every theme update (`…/src/client/terminal-theme.ts:73-78`); a newly mounted renderer cannot recover them from a Host snapshot (README.md:78), and OSC resets (`…/src/client/terminal-theme.ts:32-37`) are the only way to restore defaults.
- A font or font-size change must refit explicitly (`…/src/client/terminal.tsx:147-154`): xterm remeasures cells but the Host grid only follows when `fitScreen` runs; the grid is capped by `environment.maxCols`/`maxRows` and skipped below 2 columns or 1 row (`…/src/client/terminal.tsx:195-197`).
- A hidden or non-writable screen never refits (`…/src/client/terminal.tsx:123`), and a non-writable screen is resized to the Host dimensions instead (`…/src/client/terminal.tsx:174`).
- `model.acknowledge(revision)` runs only from xterm's write callback (`…/src/client/terminal.tsx:166`); acknowledging earlier advances the controller's frame window past output that never rendered.
- `TerminalCleanup.tsx` and `TerminalRecovery.tsx` exist but are unreachable: their imports and slot registrations are commented out (`…/src/client/index.ts:18-19`, `…/src/client/index.ts:144-171`), matching README.md:34 — failed cleanup has no notification or manual retry surface today.
- The Host face has no behaviour (`…/src/index.ts:4` returns `void`); every row above is registered from the Client entry, so a Host-only test boot observes nothing.

## Verify

Commands are reported, not run (read-only study):

```
pnpm vitest run packages/client/ui-sidebar-terminal/tests
pnpm --filter @deepseek-ai/dsh-client-ui-sidebar-terminal bundle
pnpm run test:gui
```

The suite covers the registration rows (`tests/apply.client.spec.ts`), and `tests/bundle-split.client.spec.ts` asserts the lazy `lib/client.terminal.js` chunk keeps xterm out of the startup bundle.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The terminal model it consumes is a sibling package (`vendor/dsh-harness/packages/api/terminal-controller`), not a nested root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-sidebar-terminal`
<!-- study:end -->
