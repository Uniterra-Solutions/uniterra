# ui-jobs — session-header background-job list (client)

<!-- study:begin -->
## Scope

One header control in the web GUI that tells the user what background work this session is doing and lets them watch or stop it. Mounting the control keeps the session's job roster stream open; it renders nothing at all until the session can see a job. Rows show lifecycle, kind, label, one qualifier line (live progress or the terminal detail), and an elapsed duration; live rows sit under a running heading, settled rows fold under a count and can be cleared client-side. A live job, or a settled one with retained output, expands into a streamed terminal panel — observation opens only while the panel is expanded, so output flows only while someone is watching. A running row carries a two-press stop button that requests a human kill. Every byte of job data, observation, and kill goes through the `jobs` client service; this package holds no transport state.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin `apply` | `dsh` web profile loads `@deepseek-ai/dsh-client-ui-jobs/client`; `inject = ['jobs', 'slots', 'locale']` | `vendor/dsh-harness/packages/client/ui-jobs/src/client/index.ts:33` |
| Header action `job-list` | slot `conversation.session.header.actions`, `id: 'job-list'`, `order: 20`, `locale: 'job'` | `vendor/dsh-harness/packages/client/ui-jobs/src/client/index.ts:37` |
| `JobListAction` render | the session header actions band, trigger button plus a body-portalled `MenuSurface` | `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:332` |
| Node half `apply` | Loader row import of `lib/index.js`; contributes no host behaviour | `vendor/dsh-harness/packages/client/ui-jobs/src/index.ts:9` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | header action registration | the jobs control appears in the session-header actions band after the preset label, and the `job` namespace resolves for it; when the parent never declares the slot the control never appears | `'conversation.session.header.actions'` (the `ctx.slots.inject` target, which waits on that declaration; `inject` also waits on `jobs`/`slots`/`locale`) | `vendor/dsh-harness/packages/client/ui-jobs/src/client/index.ts:36` | a web session whose conversation plugin declares `conversation.session.header.actions` | default for the plugin entry point; both contributions are effects, so fiber teardown removes the action and the dictionaries (`vendor/dsh-harness/packages/client/ui-jobs/src/client/index.ts:34`) |
| `B02` | empty roster | nothing is rendered — no trigger, no header gap, no tooltip | `visibleCount === 0` | `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:500` | a session that has never started a background job | the default when the session sees no jobs; clears a stale pin through the `hasJobs` effect (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:449`) |
| `B03` | closed trigger (default) | only the count badge button is shown; the popover and its portal are absent | `hasJobs && menuState.sessionId === sessionId && menuState.mode !== 'closed'` (`false` arm) | `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:366` | a fresh mount, or a click outside | default of the component entry point; the `sessionId` conjunct drops a pin left over from the previous session (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:341`) |
| `B04` | live row | the row goes under the running heading, its duration ticks every second, and it always carries a chevron | `job.status === 'running' \|\| job.status === 'stopping'` | `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:62` | a row whose jobs frame says `stopping` | source of `liveRows` (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:358`), of the 1 s clock (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:429`), and of the header's live count; `setNow` also runs when the list opens (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:377`) |
| `B05` | expandable settled row | a settled row with retained output is a toggle button with a chevron; a settled row with no retained output is a static span that cannot expand | `isLive(job) \|\| job.output.total > 0` | `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:70` | a completed job that left `output.total > 0` vs a subagent row whose answer went to the model | `observable` ternary at `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:250`; static span at `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:263`; also gates the panel view lookup (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:549`) |
| `B06` | status dot | dot colour reads ongoing / warning / done / warning / error for running / stopping / completed / killed / failed | `switch (status)` | `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:89` | a `killed` row shows the same attention colour as `stopping` | `failed` is the only error-coloured state; a forged status throws through `assertNever` (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:96`) |
| `B07` | stop button presence | a running row carries a stop button; `stopping`, completed, killed and failed rows carry none | `job.status === 'running'` | `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:555` | a `stopping` row has already lost its button | spread into the `kill` prop; absent means `kill === undefined` and no button renders (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:267`) |
| `B08` | kill armed | the first press widens the button into a labelled confirm pill and starts a 3 s window | `killPhase?.key !== key \|\| killPhase.state !== 'armed'` (`true` arm) | `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:483` | first press on a running row's stop button | `KILL_ARM_MS = 3_000` (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:55`) cleared at `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:467`; arming one row disarms the other (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:350`) |
| `B09` | kill rejected | a rejected kill shows the failure hint, then returns the button to its idle stop label after 4 s | `current?.key === key && !ok` | `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:494` | `ctx.jobs.kill` resolves `false` (registry refused) | admitted kills stay pending and disabled (`disabled={kill.state === 'pending'}` `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:277`) until a jobs frame flips the row — no cross-carrier ordering is assumed; `KILL_FAILED_MS = 4_000` (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:58`) |
| `B10` | panel notices | a retention gap or an interrupted observation stream renders a notice line above the terminal panel | `view.gapBefore` | `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:293` | an observed job whose earlier output was dropped | the error notice is the sibling arm at `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:294` (`view.error !== undefined`), same `css.notice` block |
| `B11` | observation stream gating | expanding an observable row starts that job's live output stream; collapsing, closing the popover, or a non-observable row leaves it closed | `expandedRow !== undefined && isObservable(expandedRow)` | `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:441` | expanding a live row that has produced no output yet still streams | reference-counted by the client service; the effect disposer is `observe(sessionId, activeJob)` (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:444`) |
| `B12` | hover open | non-touch hover over the text-visible trigger opens the popover after 150 ms; touch, and the compact layout where the count is hidden, never open on hover | `open \|\| !allowsHoverOpen()` (`false` arm) | `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:388` | hovering the wide trigger with nothing live | `allowsHoverOpen()` reads `getComputedStyle(countRef.current).display !== 'none'` (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:383`); touch guard at `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:386`; re-checked inside the timer (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:391`), close grace 120 ms (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:404`) |
| `B13` | Escape dismiss | Escape closes the popover from anywhere on the page while it is open, and also returns focus to the trigger | `event.key === 'Escape'` | `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:521` | a hover-opened list while page focus sits outside the control | document-level listener at `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:413`-`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:422` covers hover, this container handler also refocuses; both go through `changeOpen(false)` |
| `B14` | count badge | the trigger label shows the live count while anything is running or stopping, otherwise the visible count including settled rows | `liveRows.length > 0 ? liveRows.length : visibleCount` (`live` arm) | `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:502` | 2 live + 3 settled rows → “2 background jobs” | the other arm is `visibleCount` at the same line; plural arm at `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:503` (`count === 1 ? 'count.idle.one' : 'count.idle.other'`); the same label is the trigger's aria-label and the count tooltip |
| `B15` | settled fold default | the settled section starts folded while live work exists and expanded when nothing is live, until the user toggles it | `settledOpen ?? liveRows.length === 0` | `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:363` | a session whose jobs all finished opens the finished list expanded | an explicit toggle wins afterwards (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:618`); clear hides rows client-side only (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:360`, `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:505`) — the registry keeps its records |

## Selection paths

Plugin registration (entry point 1):

```mermaid
flowchart TD
  E1(["dsh web loads @deepseek-ai/dsh-client-ui-jobs/client"])
  P1{"'conversation.session.header.actions'<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/index.ts:36"}
  B01["B01 header action registered<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/index.ts:36"]
  X1["no control: slot undeclared, contribution never installs"]
  E1 --> P1
  P1 -- "declared" --> B01
  P1 -- "absent" --> X1
```

Component render (entry point 2):

```mermaid
flowchart TD
  E2(["session header renders the job-list action"])
  P2{"visibleCount === 0<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:500"}
  P3{"hasJobs && menuState.sessionId === sessionId && menuState.mode !== 'closed'<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:366"}
  P4{"job.status === 'running' || job.status === 'stopping'<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:62"}
  P5{"isLive(job) || job.output.total > 0<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:70"}
  P6{"switch (status)<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:89"}
  P7{"job.status === 'running'<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:555"}
  P8{"killPhase?.key !== key || killPhase.state !== 'armed'<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:483"}
  P9{"current?.key === key && !ok<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:494"}
  P10{"view.gapBefore<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:293"}
  P11{"expandedRow !== undefined && isObservable(expandedRow)<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:441"}
  P12{"open || !allowsHoverOpen()<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:388"}
  P13{"event.key === 'Escape'<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:521"}
  P14{"liveRows.length > 0 ? liveRows.length : visibleCount<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:502"}
  P15{"settledOpen ?? liveRows.length === 0<br/>vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:363"}
  B02["B02 nothing rendered"]
  B03["B03 closed trigger (default)"]
  B04["B04 live row"]
  B05["B05 expandable settled row"]
  B06["B06 status dot"]
  B07["B07 stop button on running rows"]
  B08["B08 kill armed"]
  B09["B09 kill rejected hint"]
  B10["B10 panel notices"]
  B11["B11 observation gated by expansion"]
  B12["B12 hover open"]
  B13["B13 Escape dismiss"]
  B14["B14 live-count badge"]
  B15["B15 settled fold default"]
  OPEN(["popover open"])
  EXPAND(["expanded row with an observed view"])
  LIVE(["live rows"])
  N5["static settled span"]
  N7["no stop button"]
  N9["stays pending, button disabled"]
  N10["no notice"]
  N11["stream closed"]
  STOP(["running row's stop button"])
  OBS(["panel expanded, observation opened"])
  E2 --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "no" --> B03
  P3 -- "yes" --> OPEN
  OPEN --> P4
  P4 -- "yes" --> B04
  P4 -- "yes" --> LIVE
  P4 -- "no" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> N5
  LIVE --> P6
  P6 -- "each wire status" --> B06
  LIVE --> P7
  P7 -- "yes" --> STOP
  P7 -- "no" --> N7
  STOP --> B07
  STOP --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> P9
  P9 -- "yes" --> B09
  P9 -- "no" --> N9
  OPEN --> P11
  P11 -- "yes" --> OBS
  P11 -- "no" --> N11
  OBS --> B11
  OBS --> EXPAND
  EXPAND --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> N10
  E2 --> P12
  P12 -- "no arm" --> B12
  E2 --> P13
  P13 -- "yes" --> B13
  E2 --> P14
  P14 -- "live arm" --> B14
  OPEN --> P15
  P15 -- "true arm" --> B15
```

## Invariants and traps

- Observation is reference-counted and tied to the expansion, not to the row: the effect returns `observe(sessionId, activeJob)`'s disposer, so closing the popover, collapsing, or unmounting stops the stream — enforced at `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:442`-`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:445`.
- An admitted kill never re-enables its button. Only a jobs frame flipping the row out of `running` clears the phase, because the unary kill response and the jobs control stream have no cross-carrier ordering — enforced at `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:474`-`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:479` and `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:488`-`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:497`.
- One kill affordance advances at a time: a single `killPhase` record means arming row B disarms row A — enforced at `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:351` and `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:483`.
- Each phase timer describes the current phase only; the effect's cleanup clears the old timer on every phase change — enforced at `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:463`-`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:470`.
- The session-switch reset runs during render (`if (menuState.sessionId !== sessionId) setMenuState({ sessionId, mode: 'closed' })`, `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:341`), so a stale pin cannot survive one paint; the hover timers are cancelled on the `sessionId`/`hasJobs` change instead (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:408`).
- Compact layout is decided by CSS, and TypeScript only reads the result: `getComputedStyle(countRef.current).display !== 'none'` (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:383`). Changing `.count`'s display in `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.module.css` silently changes which pointer gestures open the list.
- `expandedKey` is a stringified job id; a row that leaves the roster folds its panel in a separate effect (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:453`-`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:457`), and clearing the settled section folds an expanded settled row (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:511`).
- `NO_JOBS` is a single frozen array so a session with no roster entry keeps one identity across renders (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:49`, `vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:334`).
- The roster follows the mount, not the popover: `useEffect(() => watchRows(sessionId), [sessionId, watchRows])` (`vendor/dsh-harness/packages/client/ui-jobs/src/client/JobListAction.tsx:426`) — destroying the control releases the stream, so no row survives as a ghost.
- No product copy may be hardcoded: every string comes from the `job` namespace (`vendor/dsh-harness/packages/client/ui-jobs/src/client/locales.ts:4`) through `t` or a primitive's label props — enforced by `pnpm run verify-client-ui-i18n`, not by a local check.

## Verify

```
pnpm run test:gui                       # vitest run packages/client packages/host
pnpm exec vitest run packages/client/ui-jobs
pnpm run verify-client-ui-i18n
```

Specs: `vendor/dsh-harness/packages/client/ui-jobs/tests/job-list-action.client.spec.tsx` (rendered behaviour: empty roster, live vs settled rows, fold, hover/Escape/ArrowDown, kill presses) and `vendor/dsh-harness/packages/client/ui-jobs/tests/browser-plugin.client.spec.ts` (registration, inject face, HMR disposal, dictionary key parity). None of these were run in this study; the unit is read-only here.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The job roster, observation, and kill are owned by `@deepseek-ai/dsh-api-job-controller` and `@deepseek-ai/dsh-jobs`, and the controls (`MenuSurface`, `TerminalBlock`, `StateDot`, `Tooltip`) by `@deepseek-ai/dsh-client-ui-primitives`; those are sibling packages, not nested units here.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-jobs`
<!-- study:end -->
