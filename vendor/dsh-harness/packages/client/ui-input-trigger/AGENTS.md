# @deepseek-ai/dsh-client-ui-input-trigger

<!-- study:begin -->
## Scope

This package turns a composer draft and caret into a menu the user can see and a pick the host can execute. It owns the `/` and `@` trigger detection under the caret, the per-session source registry (`ctx.inputTriggers`), the grouped candidate menu rendered into `conversation.input.overlay`, the keyboard/pointer/launcher gestures that move or settle the highlight, and the routing of a pick back into the owning source's `onPick` plus the scoped `slash/input-*` events that apply it. It shows nothing, sends nothing, and stores no model data: a source supplies candidates, the pipeline decides whether the menu is open, what the highlight is, and which outcome reaches the input machine.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| client plugin `apply` | host loads the row named by `dsh.client` in the package manifest; registers the `slash.menu` dictionaries and the `conversation.input.overlay` entry | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/index.ts:59` |
| `ctx.inputTriggers.registerSource(src)` | a feature plugin (ui-commands, ui-reference) registers a `/` or `@` source inside its own `ctx.effect` | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/service.ts:55` |
| `ctx.inputTriggers.sessionOf(actx)` | the conversation wiring layer / slot injection resolves the controller for one session scope | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/service.ts:88` |
| `InputTriggerController.track(draft, caret, guard, draftRev)` | driven on every draft/caret change, with the input phase's `TriggerGuard` tier | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:126` |
| `InputTriggerController.arbitrate(key, composing)` | composer key interception while the menu may be open (`up`/`down`/`enter`/`tab`/`escape`/`tabBack`) | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:265` |
| `InputTriggerController.onSpace()` | composer space gesture after a completed leading token | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:321` |
| `InputTriggerController.adjudicate(line, signal, envelope)` | composer Enter/submit, last adjudication before the default sink | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:386` |
| `InputTriggerController.resolveClaim(token, signal)` | restoring a persisted command chip | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:408` |
| `InputTriggerController.pick` / `pickCrumb` / `hover` / `dismiss` | MenuView mousedown, crumb mousedown, mousemove, outside-pointerdown | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:214` |
| `InputTriggerController.toggleSource(source, hit)` | launcher button toggles one source's menu over the current selection | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:187` |
| `MenuView` render | slot `conversation.input.overlay`, id `slash-menu`, list kind, session scope | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/MenuView.tsx:47` |

## Branches

The menu pipeline is one state machine driven by `track`; rows B01–B08 are its decisions, B09–B13 the gestures, B14–B15 the host-facing surfaces. B04, B09, B11, B12 and B15 are the default rows: they fire when nothing else matches.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | `@` grammar token | the menu opens on the file-reference grammar, including an open quoted path; `query` is the text between `@` and the caret, `quoted` is set | `at !== undefined` | `vendor/dsh-harness/packages/client/ui-input-trigger/src/core/detect.ts:51` | draft `@src/cli`, caret at 8 → menu, query `src/cli`, `position: 'leading'` | `cross:` grammar owned by `@deepseek-ai/dsh-file-reference/grammar` (import at `vendor/dsh-harness/packages/client/ui-input-trigger/src/core/detect.ts:6`) |
| `B02` | frozen tier | no trigger is live at all: the open menu closes and no new one opens, whatever the draft | `guard.tier === 'frozen'` | `vendor/dsh-harness/packages/client/ui-input-trigger/src/core/detect.ts:49` | the submit gesture re-tracks the just-submitted `/goal x` → no menu | the tier is derived by the wiring layer (`TriggerGuard`, `vendor/dsh-harness/packages/client/ui-input-trigger/src/types.ts:245`); the `claimed` arm at `vendor/dsh-harness/packages/client/ui-input-trigger/src/core/detect.ts:65` suppresses only `/`, `@` stays live |
| `B03` | word boundary / URL carve-out | a `/` that is not at a boundary is ordinary text; the scan continues leftward, so no menu | `!boundaryOk(draft, i, ch)` | `vendor/dsh-harness/packages/client/ui-input-trigger/src/core/detect.ts:66` | `a/b` caret at 3, `x:/foo` caret at 4, `//foo` caret at 5 → no menu | boundary rules at `vendor/dsh-harness/packages/client/ui-input-trigger/src/core/detect.ts:20-30`: start-of-draft, whitespace, punctuation ok; word char (`:24`), `//` (`:26`) and `:`-scheme (`:27`) reject |
| `B04` | no trigger at the caret (default) | menu closes (`hit: null`, groups dropped) and any in-flight fetch is aborted; the track is a no-op only for the launcher follow-up | `raw === null` | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:131` | draft `hello world` → the dropdown disappears, skeletons included | default of `track`; a frozen-tier track keeps the dismissal (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:142`), every other tier clears it |
| `B05` | no source for the trigger | a live token opens nothing: `hit` is recorded but groups stay empty and the menu closes | `roster.length === 0` | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:166` | type `/` with ui-commands not mounted → no dropdown, no skeleton, space/enter still adjudicate | roster is `sources(trigger)` sorted by `order` (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/service.ts:103`) |
| `B06` | launcher menu survives its follow-up track | the launcher-opened menu stays open although focusing the editor re-tracks an empty draft | `launched` | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:137` | click the launcher button → menu opens → the immediate `track('', 0, plain, rev)` returns without closing it | the flag is read and cleared at `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:128-129`, so it covers exactly one follow-up track |
| `B07` | dismissed token stays dismissed | re-tracking the same trigger+query+span leaves the menu closed; the hit is still refreshed for space adjudication | `!dismissedHit(this.dismissed, hit)` — the `else` arm, i.e. the predicate false | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:152` | Escape on `/go`, then click back into the token → menu stays closed; type `a` (`/goa`) → re-armed | identity is `trigger`, `query`, `quoted`, `span.start`, `span.end` (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:34-37`); a launcher open clears it (`:150`) |
| `B08` | seed pending groups vs refine | new trigger (or launcher open) → every group pending with skeleton rows; same trigger, new query → previous items and highlight stay rendered until the new fetch settles | `launched \|\| !prev.open \|\| prev.hit === null \|\| prev.hit.trigger !== hit.trigger` | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:171` | `/go` → `/goa`: rows keep showing behind the pending fetch; Escape then `/` re-seeds | refine keeps items in `vendor/dsh-harness/packages/client/ui-input-trigger/src/core/menu.ts:107`; `if (same) return` (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:164`) stops an identical caret move from refetching; skeletons render only when pending and empty (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/MenuView.tsx:147`) |
| `B09` | Enter with no highlight (default) | `pass`: the browser keeps the key, so the composer submits the draft instead of picking | `state.highlight === null` | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:288` | menu open with every group still pending → Enter sends the prompt | default of `arbitrate`; closed menu and IME composition also `pass` (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:266-268`); a pending group under a live highlight returns `consumed` (no pick, no submit, `:293`) |
| `B10` | Tab acts on the highlighted completion | a drillable row routes `onPick` with `action: 'drill'` and keeps the menu open; an ordinary row settles (`pick-highlighted`) and closes | `item.drill === true` | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:305` | `@src` menu, folder row highlighted, Tab → descends into `src/`, menu stays open with fresh crumbs | no highlight → `pass` so native focus traversal survives (`:298`); the row chevron is the pointer twin (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/MenuView.tsx:203-207`) |
| `B11` | space claim adjudication | the first source answering `matchSpace` decides; a claim/insert/text outcome is applied through the scoped `slash/input-*` event and the space keystroke is swallowed | `outcome === undefined` | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:329` | type `/goal` then space → command popup opens, no space in the draft; unknown `/goals` → the space is inserted | default is `return false` (`:333`) when no source implements the hook, answers `undefined`, or the token is not `leading` (`:323`); poll order is registration order |
| `B12` | enter adjudication by trigger prefix | only sources whose `trigger` prefixes the trimmed line are polled; the first non-undefined outcome returns to the input machine, no claimant means the prompt is sent | `src.matchEnter === undefined \|\| !line.startsWith(src.trigger)` | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:392` | `/goal ship it` + Enter → claimed and not sent as text; `hello /goal` → no source polled, sent as text | default `return undefined` (`:396`); a polled source may throw to refuse an envelope it cannot consume (`vendor/dsh-harness/packages/client/ui-input-trigger/src/types.ts:185-200`); abort throws (`:389-391`) |
| `B13` | settling pick dismisses the token | the picked token is recorded as dismissed before the close, so a command that opens its own surface cannot bring the menu back when the caret returns | `action === 'pick'` | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:603` | click the `/goal` row → popup opens, menu closed; caret back on `/goal` → menu stays closed | a drill is the one pick that leaves the menu open: `this.drilled = action === 'drill'` (`:613`), withdrawn when the input refuses the edit (`:614`) |
| `B14` | duplicate source registration | registration throws, so the offending plugin fails loud at load instead of shadowing a group | `live.sources.some(s => s.trigger === src.trigger && s.name === src.name)` | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/service.ts:57` | ui-commands registers `{ trigger: '/', name: 'command' }` twice → `Error: slash source "/command" is already registered` | identity is the pair (trigger, name); an accepted source warms every live controller (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/service.ts:60-70`) |
| `B15` | closed menu renders nothing (default) | the overlay slot stays mounted and `MenuView` returns `null`; no listbox, no crumbs, no skeleton | `!state.open` | `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/MenuView.tsx:93` | menu state `open: false` → nothing is added to the composer overlay | default of the render entry; open state renders crumbs then the listbox (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/MenuView.tsx:104-136`) |

Excluded, because the effect is already carried by a row above rather than because nobody looked: the `sessionOf` retained-scope throw (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/service.ts:92`) and the `resolveClaim` trigger-prefix skip (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:414`) are the same shape as B12's gate and are recorded under Invariants; Escape / Shift+Tab (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:278-285`) closes and remembers the dismissal exactly as B13 does for a settling pick; the inner presentation arms — skeleton (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/MenuView.tsx:147`), group-title suppression (`:144`), name alias (`:187`), drill chevron (`:191`), disabled current crumb (`:115`) — render the state B08/B10/B15 already describe.

## Selection paths

```mermaid
flowchart TD
  T0(["track(draft, caret, guard, draftRev)<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:126"])
  P0{"guard.tier === 'frozen'<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/core/detect.ts:49"}
  P1{"at !== undefined<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/core/detect.ts:51"}
  P2{"!boundaryOk(draft, i, ch)<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/core/detect.ts:66"}
  P3{"raw === null<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:131"}
  P4{"launched<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:137"}
  P5{"!dismissedHit(this.dismissed, hit)<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:152"}
  P6{"roster.length === 0<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:166"}
  P7{"launched || !prev.open || prev.hit === null || prev.hit.trigger !== hit.trigger<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:171"}
  B01["B01 @ grammar token"]
  B02["B02 frozen tier"]
  B03["B03 word boundary / URL carve-out"]
  B04["B04 no trigger at the caret (default)"]
  B05["B05 no source for the trigger"]
  B06["B06 launcher menu survives"]
  B07["B07 dismissed token stays dismissed"]
  B08["B08 seed pending groups vs refine"]
  R1["refine: rows retained, highlight parked<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/core/menu.ts:107"]
  T0 --> P0
  P0 -- "yes" --> B02
  P0 -- "no" --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes (scan continues)" --> B03
  P2 -- "no: live / token" --> P3
  P3 -- "yes" --> P4
  P3 -- "no: hit" --> P5
  P4 -- "yes" --> B06
  P4 -- "no" --> B04
  P5 -- "false: same token" --> B07
  P5 -- "true: new token" --> P6
  P6 -- "yes" --> B05
  P6 -- "no" --> P7
  P7 -- "yes" --> B08
  P7 -- "no" --> R1
```

```mermaid
flowchart TD
  K0(["arbitrate(key, composing)<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:265"])
  K1{"state.highlight === null<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:288"}
  K2{"item.drill === true<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:305"}
  B09["B09 Enter with no highlight: pass (default)"]
  B10["B10 Tab drills the highlighted row"]
  S0(["onSpace()<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:321"])
  S1{"outcome === undefined<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:329"}
  B11["B11 space claim adjudication"]
  A0(["adjudicate(line, signal, envelope)<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:386"])
  A1{"src.matchEnter === undefined || !line.startsWith(src.trigger)<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:392"}
  B12["B12 enter adjudication by trigger prefix"]
  C0(["pick(source, index, action)<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:214"])
  C1{"action === 'pick'<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:603"}
  B13["B13 settling pick dismisses the token"]
  D0["drill: menu stays open, crumbs republished<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:613"]
  G0(["registerSource(src)<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/service.ts:55"])
  G1{"live.sources.some(s => s.trigger === src.trigger && s.name === src.name)<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/service.ts:57"}
  B14["B14 duplicate source registration throws"]
  OK1["source appended, live controllers notified<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/service.ts:60"]
  V0(["MenuView render<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/MenuView.tsx:47"])
  V1{"!state.open<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/MenuView.tsx:93"}
  B15["B15 closed menu renders nothing (default)"]
  V2["crumbs + listbox rendered<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/MenuView.tsx:104"]
  K0 --> K1
  K1 -- "yes" --> B09
  K1 -- "no" --> K2
  K2 -- "yes" --> B10
  K2 -- "no" --> K3["ordinary pick: menu closes<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:309"]
  S0 --> S1
  S1 -- "yes (no claimant)" --> B11
  S1 -- "no: first claim wins" --> S2["outcome executed via slash/input-*<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:331"]
  A0 --> A1
  A1 -- "yes: skipped" --> B12
  A1 -- "no: polled" --> A2["outcome returned to the input machine<br/>vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:394"]
  C0 --> C1
  C1 -- "yes" --> B13
  C1 -- "no" --> D0
  G0 --> G1
  G1 -- "yes" --> B14
  G1 -- "no" --> OK1
  V0 --> V1
  V1 -- "yes" --> B15
  V1 -- "no" --> V2
```

## Invariants and traps

- The hit, not the menu snapshot, is the authority for pick-time CAS: it outlives the menu close so space adjudication still has a span — `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:90-91`, consumed at `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:596` and `:331`.
- Picks fence stale rows by group status, not by menu openness: a pending group means a click is dropped — `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:219`. Refining therefore keeps old rows visible but unpickable; Enter/Tab in that window answers `consumed`, never a pick and never a submit (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:293`, `:302`).
- Generation fencing: a settlement or failure from an older generation is dropped, and `close` preserves the generation so in-flight settlements stay droppable — `vendor/dsh-harness/packages/client/ui-input-trigger/src/core/menu.ts:112`, `:123`, `:47-50`. Bumping `generation` only happens in the `hit` arm (`:101`).
- The reducer must return the same state reference for stale/no-op events; the controller only writes the store when the reference changes — `vendor/dsh-harness/packages/client/ui-input-trigger/src/core/menu.ts:92`, `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:656-659`. A defensive copy here re-renders every subscriber on every keystroke.
- `drilled` is claimed before `execute` and withdrawn only when the input refuses the edit, because the claim must be visible to the `track` re-entered synchronously by the editor commit — `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:613-614`.
- Menu order and adjudication order are different orders: groups are sorted by `order ?? 0` (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/service.ts:103`), but `matchSpace` / `matchEnter` / `matchClaim` poll `all()`, i.e. registration order (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:326`, `:388`, `:410`). A source cannot win precedence by lowering `order`.
- `sessionOf` only resolves retained Session scopes and throws otherwise; the controller dies with that scope's effect — `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/service.ts:92-94`, `:108-111`. `resolveClaim` matches the token by trigger prefix only, so a source must itself decide whether the token is a command it may claim (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:414`).
- Source failures are contained with a console record and no UI tier: candidates (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:561`), header (`:630`), lexicon (`:512`), late-registration warm (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/service.ts:68`). A throwing source removes its own group and never the menu.
- A frozen-tier track is the submit gesture's bookkeeping and must not clear the dismissal (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:142`); a launcher open is a fresh intent and does clear it (`:150`).
- The listbox role belongs on the scrolling viewport, never on the shell, because the crumb header above it is not an option — `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/MenuView.tsx:129-132`. Rows and crumbs are mousedown-handled with `preventDefault` so focus stays in the textarea (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/MenuView.tsx:170-173`, `:117-120`).
- Group titles are looked up by source name in the `slash.menu` dictionary; an unregistered name renders verbatim (the cast at `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/MenuView.tsx:146`), so new source names need a dictionary key or they leak a raw identifier to the user — `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/locales.ts:8-18`.
- Store handles are created per controller, never at module level — `vendor/dsh-harness/packages/client/ui-input-trigger/src/client/controller.ts:62`, `:68`, `:75`, `:87`; the service keeps registry state in one `live` holder for cordis tracking (`vendor/dsh-harness/packages/client/ui-input-trigger/src/client/service.ts:34-36`).

## Verify

```
pnpm vitest run packages/client/ui-input-trigger/tests
pnpm run test:gui          # all client + host GUI suites
```

## Nested package roots

None — this directory is a leaf. `vendor/dsh-harness/packages/client/ui-input-trigger/src/core/` is a pure React-free core (`detect.ts`, `menu.ts`, `contract.ts`) with no entry point of its own; it is exercised only through the controller and is not a separate unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only <base> HEAD -- vendor/dsh-harness/packages/client/ui-input-trigger`
<!-- study:end -->
