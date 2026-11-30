# @deepseek-ai/dsh-client-ui-context-menu

<!-- study:begin -->
## Scope

This package owns the Web client's single context-menu capability: it captures the object the user right-clicked
(or focused and invoked from the keyboard), resolves the actions contributed by any plugin registered for that
target family, and renders one shared popup plus a persistent feedback toast. Callers get three things: a
`contextMenus` service whose `open` / `resolve` / `register` / `notify` calls are the entire plugin-facing
surface (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:98`), a globally injected
`useContextMenu` hook that turns any element into a trigger (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:147`),
and three slots — `contextMenu.button`, `contextMenu.icon`, `contextMenu.content` — through which other plugins
supply the ellipsis control, action glyphs, and legacy React rows. The Host half is deliberately empty: menus are
browser-only, so `apply()` there contributes nothing (`vendor/dsh-harness/packages/client/ui-context-menu/src/index.ts:4`).
Contributed actions sort by `order` then `id`, execute at most once, and vanish with the contributing plugin.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host Loader plugin `apply` | browser-less Loader row; registers no Host service | `vendor/dsh-harness/packages/client/ui-context-menu/src/index.ts:4` |
| Client plugin `apply` | Web profile row `@deepseek-ai/dsh-client-ui-context-menu` (`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:82`) | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:55` |
| Service `ctx.contextMenus.open(target, point, options?)` | gesture, or `ctx.contextMenus.open(...)` from a custom surface | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:101` |
| Service `ctx.contextMenus.register(contribution)` | contributing plugin inside `ctx.effect` | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/registry.ts:30` |
| Service `ctx.contextMenus.resolve(target)` | embedded renderer wanting actions without the shared popup | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/registry.ts:54` |
| Service `ctx.contextMenus.notify(text, success?, action?)` | plugin operation feedback | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:71` |
| Hook `useContextMenu().getTriggerProps(target, handlers?)` | spread on any element inside a Slot scope | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/trigger.ts:15` |
| Slot factory `contextMenu.button` | `renderFactorySlot('contextMenu.button', { target, label, size? })` | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/Button.tsx:30` |
| Root overlay `shell.overlay` id `context-menu` | shell renders the overlay; `onSelect` calls `select(id)` (`:176`) | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:170` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | open the popup (default) | the popup dismisses the previous occurrence and opens at `point` once every contribution settles; a second popup never coexists | the `if` at `index.ts:104` is false, i.e. `options === undefined && previous !== undefined && Math.hypot(previous.point.x - point.x, previous.point.y - point.y) <= 4 && menuTargetKey(previous.target) === menuTargetKey(target)` takes the fall-through arm | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:107` | first right-click on a file row at (240, 118) | default; condition spans `:104-106` |
| `B02` | repeated gesture closes | the open popup closes instead of reopening; no resolve runs | `options === undefined && previous !== undefined && Math.hypot(previous.point.x - point.x, previous.point.y - point.y) <= 4 && menuTargetKey(previous.target) === menuTargetKey(target)` | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:104` | right-click the same file row twice, 2 px apart | `options !== undefined` (shared button) skips this arm entirely |
| `B03` | shared button re-activation closes | activating the same ellipsis button again closes the popup it opened; another button opens its own even for an equal target | `opener.getSnapshot() === button` | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:141` | click the row's `…` twice; or click two `…` on equally keyed file rows | identity is the button instance, not the target |
| `B04` | button hidden | the ellipsis control renders nothing — no disabled affordance | `kinds.includes(target.kind)` (inverted by `if (!available) return null` at `:34`) | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/Button.tsx:33` | `target.kind === 'tab'` while no tab contribution is registered | a registered provider returning `[]` still shows the button |
| `B05` | compact toolbar button (default geometry) | a tooltip-less caller-styled `<button>`; `size: 'sm'` yields the tooltip-bearing compact `Button` | `size !== 'sm'` | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/Button.tsx:49` | omit `size` for a list row; pass `size: 'sm'` in a toolbar | default arm is the plain button |
| `B06` | no menu without a target | the caller's handlers come back untouched; the browser's native menu appears, and no `tabIndex` is added | `target === undefined` | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/trigger.ts:16` | `getTriggerProps(undefined, props)` on an unbound element | default for unbound elements |
| `B07` | gesture suppressed | the click/keypress is left as the caller left it: no menu opens, no focus move | `event.defaultPrevented \|\| !active()` | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/trigger.ts:18` | a row's own `onContextMenu` calls `preventDefault()`; or the plugin fiber was disposed (`!disposed` at `index.ts:146`) | `preventDefault()` is the caller's veto |
| `B08` | keyboard gate | the keystroke is ignored; only `ContextMenu` and `Shift+F10` open the menu, and never while composing, repeating, or with Ctrl/Alt/Meta held | `event.defaultPrevented \|\| event.repeat \|\| event.nativeEvent.isComposing \|\| event.ctrlKey \|\| event.altKey \|\| event.metaKey \|\| !(event.key === 'ContextMenu' \|\| event.key === 'F10' && event.shiftKey)` | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/trigger.ts:35` | plain `F10`, `Enter`, `Escape`, or `Ctrl+F10` on the trigger | guard spans `:35-36` |
| `B09` | keyboard-anchored position | the popup anchors at the element's left/bottom edge instead of the viewport origin | `event.clientX === 0 && event.clientY === 0` | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/trigger.ts:30` | a synthesised `contextmenu` event with `clientX = clientY = 0` (keyboard invocation) | real pointer clicks carry non-zero coordinates |
| `B10` | pointerdown exemption | the popup stays open on a right-button press, on the ellipsis trigger itself, and inside the menu surface; any other pointerdown closes it | `event.button === 2 \|\| (event.target instanceof Node && isContextMenuTrigger(event.target)) \|\| (event.target instanceof Element && event.target.closest('[role="menu"]'))` | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:150` | press left button on the transcript background → popup closes; press on a menu item → stays open | condition spans `:150-151` |
| `B11` | Escape cancels a pending opening | the prepared-but-unopened occurrence is cancelled before it can fade in; once open, Escape belongs to `Menu` | `active !== undefined && instance.getSnapshot().target === null && event.key === 'Escape'` | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:156` | press Escape within the 20 ms `prepare` window while a slow provider resolves | capture-phase listener; `stopImmediatePropagation` |
| `B12` | resolution budget timeout | a provider slower than the budget is aborted and omitted from the popup, and the `failed` toast appears | `this.timeoutMs === undefined` (false arm arms `setTimeout`) | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/registry.ts:113` | `resolutionTimeoutMs: 1000` (default, `index.ts:50`) vs a provider taking 1.5 s | `cross:` Config owned by `Config` at `index.ts:50`; abort surfaces via `this.failed()` at `:114` |
| `B13` | duplicate contribution rejected | `register` throws synchronously and nothing is added; the offending plugin's `ctx.effect` fails | `this.providers.has(key)` | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/registry.ts:33` | two plugins register `{ target: 'file', id: 'copy' }` | key is `${target}/${id}` (`:32`), so ids must be unique per family |
| `B14` | unselectable action | clicking a disabled action or a submenu parent does nothing: no `run`, no toast, popup stays | `lifetime.signal.aborted \|\| selected === undefined \|\| selected.provider.lifetime.signal.aborted \|\| selected.action.disabled \|\| selected.action.children !== undefined` | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/registry.ts:147` | an action with `disabled: true` under a permission the user lacks | condition spans `:147-148` |
| `B15` | target-family dispatch | only contributions whose `target` equals the captured `kind` appear, sorted by `order` then `id`; other families contribute nothing | `p.kind === target.kind` | `vendor/dsh-harness/packages/client/ui-context-menu/src/client/registry.ts:60` | opening a `{ kind: 'file' }` target with one file and two session providers renders only the file actions | sort at `:61` (`a.order - b.order \|\| a.id.localeCompare(b.id)`) |

## Selection paths

```mermaid
flowchart TD
  E1(["right-click on a bound trigger"]) --> P1
  E2(["ContextMenu key or Shift+F10"]) --> P1
  P1{"target === undefined<br/>vendor/dsh-harness/packages/client/ui-context-menu/src/client/trigger.ts:16"}
  P1 -- "true" --> B06["B06 handlers returned unchanged: native menu"]
  P1 -- "false, keydown" --> P2{"event.defaultPrevented || event.repeat || event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey || !(event.key === 'ContextMenu' || event.key === 'F10' && event.shiftKey)<br/>vendor/dsh-harness/packages/client/ui-context-menu/src/client/trigger.ts:35"}
  P2 -- "true: return" --> B08["B08 keystroke ignored"]
  P2 -- "false: show" --> P3
  P1 -- "false, contextmenu" --> P4{"event.clientX === 0 && event.clientY === 0<br/>vendor/dsh-harness/packages/client/ui-context-menu/src/client/trigger.ts:30"}
  P4 -- "true" --> B09["B09 anchored to element rect.bottom"]
  P4 -- "false" --> P3
  P3{"event.defaultPrevented || !active()<br/>vendor/dsh-harness/packages/client/ui-context-menu/src/client/trigger.ts:18"}
  P3 -- "true" --> B07["B07 gesture suppressed"]
  P3 -- "false" --> OPEN(["ctx.contextMenus.open(target, point) — second graph"])
```

```mermaid
flowchart TD
  R1{"ctx.contextMenus.open(target, point)<br/>vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:104"}
  R1 -- "condition true" --> B02["B02 repeated gesture closes the popup"]
  R1 -- "false arm" --> B01["B01 default: dismiss previous, resolve, open after ready+prepare"]
  BTN(["ellipsis button click"]) --> R2{"opener.getSnapshot() === button<br/>vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:141"}
  R2 -- "true" --> B03["B03 same button toggles the popup shut"]
  R2 -- "false" --> B01
  REG(["ctx.contextMenus.register({ id, target, order, resolve })"]) --> R3{"this.providers.has(key)<br/>vendor/dsh-harness/packages/client/ui-context-menu/src/client/registry.ts:33"}
  R3 -- "true" --> B13["B13 throws Duplicate menu contribution"]
  R3 -- "false" --> OKREG(["available to the next opening only"])
  RES(["resolve(target) / show(target)"]) --> R4{"p.kind === target.kind<br/>vendor/dsh-harness/packages/client/ui-context-menu/src/client/registry.ts:60"}
  R4 -- "kept, order then id" --> B15["B15 only that family renders"]
  R4 -- "other families dropped" --> NONE(["no actions contributed"])
  SLOW(["a provider returns a Promise"]) --> R5{"this.timeoutMs === undefined<br/>vendor/dsh-harness/packages/client/ui-context-menu/src/client/registry.ts:113"}
  R5 -- "false arm: timer armed" --> B12["B12 aborted at the budget, omitted plus failed toast"]
  R5 -- "true: no timer" --> SETTLE(["waits for the provider to settle"])
  PD(["document pointerdown, capture"]) --> R6{"event.button === 2 || (event.target instanceof Node && isContextMenuTrigger(event.target)) || (event.target instanceof Element && event.target.closest('[role=#quot;menu#quot;]'))<br/>vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:150"}
  R6 -- "true: return" --> B10["B10 popup stays open"]
  R6 -- "false" --> CLOSED(["close()"])
  KEY(["window keydown, capture"]) --> R7{"active !== undefined && instance.getSnapshot().target === null && event.key === 'Escape'<br/>vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:156"}
  R7 -- "true" --> B11["B11 pending opening cancelled"]
  SEL(["overlay select(id)"]) --> R8{"lifetime.signal.aborted || selected === undefined || selected.provider.lifetime.signal.aborted || selected.action.disabled || selected.action.children !== undefined<br/>vendor/dsh-harness/packages/client/ui-context-menu/src/client/registry.ts:147"}
  R8 -- "true" --> B14["B14 selection no-op"]
  R8 -- "false" --> RUNS(["action.run() exactly once"])
  FCT(["renderFactorySlot('contextMenu.button', ...)"]) --> R9{"kinds.includes(target.kind)<br/>vendor/dsh-harness/packages/client/ui-context-menu/src/client/Button.tsx:33"}
  R9 -- "false" --> B04["B04 button renders null"]
  R9 -- "true" --> R10{"size !== 'sm'<br/>vendor/dsh-harness/packages/client/ui-context-menu/src/client/Button.tsx:49"}
  R10 -- "true" --> B05["B05 plain row button, no tooltip"]
  R10 -- "false" --> SM(["compact Tooltip plus Button"])
```

## Invariants and traps

- **One popup per plugin lifetime.** `create` is pinned to a single store instance, so every reader — overlay, button factory, tests — sees the same occurrence and the same `items` (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:60`).
- **`dismiss` is a no-op before the popup exists.** It returns while `instance.getSnapshot().target === null` (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:93`), and the store's `open` action only runs after `resolution.ready` and the `prepare` delay (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:129`). Cancelling a popup that is still preparing must go through `cancelOpening`, never `dismiss`.
- **The dismiss timer is cleared only on the post-`ready` path.** `clearTimeout(closeTimer)` sits after the `active !== occurrence` guard (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:128`); a superseded opening therefore cannot resurrect a stale close timer, and a new open must not skip that line or the popup closes one `MENU_TRANSITION_MS.dismiss` later.
- **A superseded opening is discarded, not merged.** `if (active !== occurrence) return` (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:127`) after `active` was already replaced by the newer `show`, whose `cancelOpening` resolved the older `finishOpening` (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:86`).
- **Selection runs at most once.** `select` calls `dispose()` before invoking `run` (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/registry.ts:150`), so a double click cannot execute twice; the overlay's `select` wrapper also clears `active`/`targetSource`/`opener` first (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:176`).
- **Focus restore is captured once per opening and only from outside the menu.** Focus already inside `[data-context-menu]` leaves `returnFocus` unchanged (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:113`), so reopening from within the popup keeps the original trigger as the restore target.
- **Repeated-gesture identity ignores object key order.** `menuTargetKey` sorts object keys before `JSON.stringify` (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/target-key.ts:12`); target values must stay JSON-compatible for that to mean anything — not enforced.
- **Each `observe()` change re-runs `resolve` and cancels the previous one.** `preparation?.abort()` precedes the new signal, composed from the occurrence, provider, and deadline controllers (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/registry.ts:87`).
- **A duplicate action path voids the whole provider result.** `if (next.has(id)) throw new Error(...)` inside `accept` (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/registry.ts:96`) rejects the whole provider, and the rejection surfaces only as the `failed` toast (`:118`) — its other actions are dropped with it.
- **A toast that was replaced cannot run its action.** The click handler compares the notice id before executing (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/index.ts:77`).
- **`afterContent` is a render-order split, not a separate list.** Ordinary items go to `items`, `afterContent` items to `footer` (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/View.tsx:54`), and `Menu key={occurrence}` (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/View.tsx:50`) remounts the surface per opening so `exiting` (`:52`) starts clean.
- **Button identity is the React instance.** `useId()` (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/Button.tsx:31`) keys the toggle, which is why a moved button still closes its own popup while a second button for an equal target opens a new one.
- **Action icons render only through a declared keyed slot.** `renderSlot('contextMenu.icon', { icon }, { entryKey: action.icon.key })` (`vendor/dsh-harness/packages/client/ui-context-menu/src/client/View.tsx:27`); a missing `contextMenu.icon` registration yields no glyph, and the view data itself carries no JSX.

## Verify

```
pnpm run test:gui
pnpm vitest run packages/client/ui-context-menu/tests
pnpm --filter @deepseek-ai/dsh-client-ui-context-menu bundle   # before probing a live dsh web server
```

The package's six specs pin these rows: `tests/trigger.client.spec.tsx` (B06–B09), `tests/overlay.client.spec.tsx`
(B01, B02, B10, B11, B15), `tests/button.client.spec.tsx` (B03–B05), `tests/registry.client.spec.ts` (B12–B14).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/` holds the eight typed dictionaries
(`vendor/dsh-harness/packages/client/ui-context-menu/src/client/locales.ts:2`), not a separable capability.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-context-menu`
<!-- study:end -->
