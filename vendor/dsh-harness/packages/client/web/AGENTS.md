# @deepseek-ai/dsh-client-web (web boot kernel)

<!-- study:begin -->
## Scope

`dsh-client-web` turns a Host-provided boot graph into a mounted browser application: it builds the module system from `window.__ModuleLoader__`, activates every manifest entry through the Cordis Loader, audits activation against a global required-entry list, and hands the mount point to the UI renderer — while a framework-free boot page carries progress or a failure report to the user. It also owns the frozen shared-module table every dynamic client bundle resolves its externals against, and the one watcher that keeps Electron's macOS window drag rectangles in step with the rows that own them. Callers get one observable contract: either `run()` resolves with the application mounted on the container, or it rejects with an aggregated activation report while the boot page names what failed.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `AppWebEntry` — `new AppWebEntry(container, seams?)`, `.run(onFailure?)`, `.dispose()` | `new AppWebEntry(el).run()` from `apps/web`'s Vite entry | `vendor/dsh-harness/packages/client/web/src/boot.ts:51` |
| `applyIndexInjections(rows, loadScript)` (also the `./injections` export) | static worker page executes the Host injection table | `vendor/dsh-harness/packages/client/web/src/apply-injections.ts:18` |
| `assertEntriesActive(ctx, modules, warn?)` / `bootClient({ ctx, modules, manifest, onEntryState })` | `run()` calls it via `bootClient`; whole-client test carrier calls it directly | `vendor/dsh-harness/packages/client/web/src/boot-client.ts:96` |
| `installWindowDragRecall({ document, scheduleFrame?, watchBox? })` | `run()` at `boot.ts:100`; returns the disposer stored on the entry | `vendor/dsh-harness/packages/client/web/src/window-drag/recall.ts:61` |
| `isDraggableAt(regions, x, y)` / `containsPoint` | jsdom tests and the browser coverage scenario decide points through it | `vendor/dsh-harness/packages/client/web/src/window-drag/regions.ts:86` |
| `getStaticModules()` | `moduleLoader.create({ staticModules: getStaticModules() })` at `boot.ts:75` | `vendor/dsh-harness/packages/client/web/src/seed.ts:26` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default boot path | `run()` resolves with the renderer mounted on the container; no throw, no warning, spinner stays under the application | `await mountClient(ctx, this.container)` | `vendor/dsh-harness/packages/client/web/src/boot.ts:101` | `new AppWebEntry(document.getElementById('root')!).run()` with every manifest entry active | default; the only unconditional step in `run()` after the audit |
| `B02` | missing bootstrap façade | `run()` rejects with `web boot: window.__ModuleLoader__ bootstrap facade is missing`; the failure reaches `onFailure` or the boot page | `moduleLoader === undefined` | `vendor/dsh-harness/packages/client/web/src/boot.ts:62` | a page that never loaded the Host bootstrap, so `window.__ModuleLoader__` is absent | throws into the `catch` at `boot.ts:102` |
| `B03` | injected page transport | bundles and assets are requested through the page-injected transport; the ModuleLoader defaults are not used | `transport?.loadBundle === undefined` | `vendor/dsh-harness/packages/client/web/src/boot.ts:76` | `globalThis.__DSH_TRANSPORT__ = { loadBundle }` in a worker preview page | cross: `@deepseek-ai/dsh-client-connection` owns the global's type; the `resolveAsset` spread is at `boot.ts:77` |
| `B04` | explicit seams win over the transport | `seams.loadBundle` / `seams.resolveAsset` replace both the transport hook and the ModuleLoader default | `...this.seams,` | `vendor/dsh-harness/packages/client/web/src/boot.ts:78` | `new AppWebEntry(el, { loadBundle: fake })` under jsdom | precedence: the spread is last of the three, so it overrides `B03`; spread order is the predicate |
| `B05` | carrier-owned fatal presentation | `run()` resolves after calling `onFailure(reason)`; the loading page is left on screen and no failure report is drawn | `onFailure !== undefined` | `vendor/dsh-harness/packages/client/web/src/boot.ts:104` | Desktop passes a callback that raises its native recovery surface | the `else` arm at `boot.ts:105` calls `page.fail(String(reason))` instead |
| `B06` | failed state withheld from the page | an entry whose fiber state is `failed` never reaches the boot page, so the page keeps its spinner; the audit report is the only place it is named | `state !== 'failed'` | `vendor/dsh-harness/packages/client/web/src/boot.ts:93` | an optional plugin throws on import → console warning only, page unchanged | intentional: a failure may be optional, so only the audit decides what is fatal |
| `B07` | audit verdict, required vs optional | rejects with `web boot: N required entries did not activate` and one line per inactive entry (`(required)` marked); with no required failure it writes exactly one `console.warn` and the app still mounts | `required > 0` | `vendor/dsh-harness/packages/client/web/src/boot-client.ts:128` | `@deepseek-ai/dsh-client-ui-renderer` fails → throw; `provider/client` fails → warning and mount | membership is `requiredClientEntryNames` (`boot-client.ts:25-33`); a required name absent from the manifest has no effect |
| `B08` | all entries active | the audit resolves silently — no throw, no warning — and boot continues to mount | `failures.length === 0` | `vendor/dsh-harness/packages/client/web/src/boot-client.ts:125` | every manifest row reaches `active` | default of `assertEntriesActive` and of `bootClient` |
| `B09` | no-fiber entry reported as import failure | report line reads `import failed: <message>`, or `import failed (see console for the import error)` when the module system recorded nothing | `entry.fiber === undefined` | `vendor/dsh-harness/packages/client/web/src/boot-client.ts:104` | a manifest row whose module throws while importing | a `pending` entry instead reports `pending (waiting for service(s): …)` (`boot-client.ts:116`); a `failed` entry reports `failed: <error>` via `fiber.await()` (`boot-client.ts:119-120`, `:142`) |
| `B10` | darwin-only drag watcher | outside macOS no observer, listener, or frame loop is installed and `data-window-drag-recall` is never set; the returned disposer is a no-op | `doc.documentElement.dataset.platform !== 'darwin'` | `vendor/dsh-harness/packages/client/web/src/window-drag/recall.ts:63` | the Web build, where `documentElement.dataset.platform` is not `darwin` | environment; `base.css` gates the same attribute (`base.css:67`, `base.css:79`) |
| `B11` | drag-rect pulse and stop | every frame whose row set or geometry differs sets `data-window-drag-recall` on `body` and schedules another frame; the clearing frame is what makes Electron recollect the rects | `moved` | `vendor/dsh-harness/packages/client/web/src/window-drag/recall.ts:92` | a chrome row unmounts → its stale rectangle stops being draggable | the loop stops only after `GRACE_FRAMES` = 2 unchanged frames (`recall.ts:32`, `:98-100`) |
| `B12` | DOM-only watching without ResizeObserver | no per-row box watcher is installed, so rows that resize without a DOM or motion event never trigger a re-measure | `typeof ResizeObserver !== 'function'` | `vendor/dsh-harness/packages/client/web/src/window-drag/recall.ts:220` | a document without `ResizeObserver` where a row's box grows because its content did | environment seam; the caller may inject its own `watchBox` (`recall.ts:51`) |
| `B13` | hit-test, last box wins | the last collected box containing the point decides; a point in no box is not draggable | `containsPoint(region, x, y)` | `vendor/dsh-harness/packages/client/web/src/window-drag/regions.ts:89` | a `no-drag` control box inside a `data-window-drag` row at `(100, 8)` → not draggable | ignores stacking and clipping, matching Electron (`regions.ts:3-10`); `containsPoint` is half-open (`regions.ts:75`) |
| `B14` | script-src rows are awaited in table order | `loadScript` is awaited before the next row, so a rejected script rejects `applyIndexInjections`; every other row kind applies synchronously | `case 'script-src':` | `vendor/dsh-harness/packages/client/web/src/apply-injections.ts:33` | `[{ kind: 'script-src', src: '/a.js' }, { kind: 'global', name: 'x', value: 1 }]` sets `x` only after `/a.js` resolves | `case 'script-preload':` is a deliberate no-op (`apply-injections.ts:36-38`); `default: assertNever(row)` throws on an unknown kind (`:49`) |
| `B15` | boot page failure card | with no failure text and no failed ids the card keeps spinner + `Loading plugins…`; otherwise it is replaced by `Failed to load plugins`, one line per failed entry id, and the failure text | `this.failure === undefined && failed.length === 0` | `vendor/dsh-harness/packages/client/web/src/boot-page.ts:85` | `page.fail('web boot: …')` with no failed ids still renders the card | the report arm is `boot-page.ts:91-95`; the restoring arm is `:86-88` |

Excluded, because the caller cannot tell the difference (or the decision is not runtime):

- `prefetchImmediateTier()` — `immediately` rows are prefetched and a prefetch failure is swallowed because the Loader import retries and reports it (`boot.ts:121-125`); the only difference is which request starts first.
- `getStaticModules()` — no runtime branch; its only decision is the compile-time `satisfies Record<PlatformModule, unknown>` pin (`seed.ts:42`) that fails the build when `PLATFORM_MODULES` and the table drift.
- `loader-status.ts` `FIBER_STATE` / `STATE_LABELS` — a value mirror of Cordis's const enum; every caller sees the same labels.
- `applyIndexInjections` placement arms (`row.placement === 'head'` at `apply-injections.ts:30`, `:46`) — both arms emit the same node and differ only in parent, visible as document order.
- `boot-page.ts` progress arc `Math.min(this.active.size / this.total, 1)` and the `total === 0` guard (`:100-101`) — arithmetic on a private counter, no field the caller reads.

## Selection paths

```mermaid
flowchart TD
  E1(["new AppWebEntry(container, seams).run(onFailure?)"])
  E2(["applyIndexInjections(rows, loadScript)"])
  E3(["installWindowDragRecall({ document })"])
  E4(["assertEntriesActive(ctx, modules, warn?)"])
  E5(["isDraggableAt(regions, x, y)"])

  P1{"moduleLoader === undefined<br/>vendor/dsh-harness/packages/client/web/src/boot.ts:62"}
  P2{"transport?.loadBundle === undefined<br/>vendor/dsh-harness/packages/client/web/src/boot.ts:76"}
  P3{"...this.seams,<br/>vendor/dsh-harness/packages/client/web/src/boot.ts:78"}
  P4{"state !== 'failed'<br/>vendor/dsh-harness/packages/client/web/src/boot.ts:93"}
  P5{"entry.fiber === undefined<br/>vendor/dsh-harness/packages/client/web/src/boot-client.ts:104"}
  P6{"required > 0<br/>vendor/dsh-harness/packages/client/web/src/boot-client.ts:128"}
  P7{"failures.length === 0<br/>vendor/dsh-harness/packages/client/web/src/boot-client.ts:125"}
  P8{"onFailure !== undefined<br/>vendor/dsh-harness/packages/client/web/src/boot.ts:104"}
  P9{"this.failure === undefined && failed.length === 0<br/>vendor/dsh-harness/packages/client/web/src/boot-page.ts:85"}
  P10{"doc.documentElement.dataset.platform !== 'darwin'<br/>vendor/dsh-harness/packages/client/web/src/window-drag/recall.ts:63"}
  P11{"moved<br/>vendor/dsh-harness/packages/client/web/src/window-drag/recall.ts:92"}
  P12{"typeof ResizeObserver !== 'function'<br/>vendor/dsh-harness/packages/client/web/src/window-drag/recall.ts:220"}
  P13{"containsPoint(region, x, y)<br/>vendor/dsh-harness/packages/client/web/src/window-drag/regions.ts:89"}
  P14{"case 'script-src':<br/>vendor/dsh-harness/packages/client/web/src/apply-injections.ts:33"}
  X1(["any error thrown inside run()<br/>vendor/dsh-harness/packages/client/web/src/boot.ts:102"])

  E1 --> P1
  P1 -- "yes" --> B02
  P1 -- "no" --> P2
  P2 -- "hook present" --> B03
  P2 -- "no hook" --> P3
  P3 -- "seams given" --> B04
  P3 -- "no seams" --> P4
  P4 -- "failed event" --> B06
  P4 -- "other state" --> P5
  E4 --> P5
  P5 -- "yes" --> B09
  P5 -- "no" --> P7
  P7 -- "yes" --> B08
  P7 -- "no" --> P6
  P6 -- "verdict" --> B07
  P6 -- "throw reaches catch" --> X1
  X1 --> P8
  P8 -- "yes" --> B05
  P8 -- "no" --> P9
  P9 -- "clean" --> B01
  P9 -- "report" --> B15

  E2 --> P14
  P14 -- "row kind" --> B14

  E3 --> P10
  P10 -- "not darwin" --> B10
  P10 -- "darwin" --> P11
  P11 -- "moved" --> B11
  P11 -- "quiet" --> P12
  P12 -- "no observer" --> B12
  P12 -- "observed resize" --> P11

  E5 --> P13
  P13 -- "contains" --> B13

  B02["B02 missing bootstrap facade"]
  B03["B03 injected transport"]
  B04["B04 seams override transport"]
  B05["B05 carrier-owned failure"]
  B06["B06 failed state withheld"]
  B07["B07 audit verdict"]
  B08["B08 all entries active"]
  B09["B09 no-fiber import failure"]
  B01["B01 default: mounted"]
  B10["B10 no watcher off darwin"]
  B11["B11 drag-rect pulse"]
  B12["B12 DOM-only watch"]
  B13["B13 last box wins"]
  B14["B14 script-src awaited"]
  B15["B15 boot page failure card"]
```

## Invariants and traps

- The recall pulse clears `data-window-drag-recall` **before** measuring, in that statement order; reordering silently drops the pulse because Electron needs one style pass between the two writes — enforced by the comment and the sequence at `vendor/dsh-harness/packages/client/web/src/window-drag/recall.ts:85-88`.
- The watcher must ignore its own `RECALL_MARK` attribute mutation, or every pulse re-arms the watcher from its own output — `vendor/dsh-harness/packages/client/web/src/window-drag/recall.ts:193`.
- `...this.seams` must stay the last spread into `moduleLoader.create({...})`; moving it before the transport spreads hands the transport precedence and breaks jsdom tests that replace `loadBundle` — `vendor/dsh-harness/packages/client/web/src/boot.ts:73-79`.
- A `failed` entry is deliberately not drawn while loading, because it may be optional; drawing it early would contradict the audit's verdict — `vendor/dsh-harness/packages/client/web/src/boot.ts:92-94`.
- `mountClient` awaits the `uiRenderer` inject fiber (`vendor/dsh-harness/packages/client/web/src/mount.ts:20-23`): a manifest without a renderer leaves `run()` pending forever with no failure, which is a hang, not an error.
- Only marked rows contribute drag geometry: `base.css` resets `-webkit-app-region: initial` on every darwin element and re-declares it on `[data-window-drag]` — `vendor/dsh-harness/packages/client/web/src/base.css:56-57`, `:67-68`; authored `none` computes to `no-drag` and `initial` to `none`, which no code enforces (stated in `regions.ts:7-9`).
- Drag geometry is collected in DOM order, ignoring stacking and overflow clipping, so a later sibling always wins a hit test — `vendor/dsh-harness/packages/client/web/src/window-drag/regions.ts:86-91`; overlay authors must subtract their own box.
- `getStaticModules()`'s table and `PLATFORM_MODULES` are one contract: adding a word without a static import fails only at compile time (`satisfies`, `seed.ts:42`) — nothing checks it at runtime.
- `assertEntriesActive` reads a failed fiber's error by awaiting it, which rethrows by design — `vendor/dsh-harness/packages/client/web/src/boot-client.ts:142-148`.

## Verify

```
pnpm exec vitest run packages/client/web/tests          # jsdom specs: boot, boot-client, boot-page, mount, window-drag
pnpm test:gui                                           # packages/client + packages/host suites
pnpm typecheck                                          # the seed-table / platform-word pin (B-excluded)
```

## Nested package roots

None — this directory is a leaf package. `src/window-drag/` owns `installWindowDragRecall` but has no own `package.json`, so its rows are `B10`–`B13` in this table.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573 HEAD -- vendor/dsh-harness/packages/client/web`
<!-- study:end -->
