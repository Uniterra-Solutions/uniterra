# ui-primitives

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-client-ui-primitives` is the only place a web-client plugin may obtain a shared control or an agent-output renderer: buttons, toggles, menus, modals, anchored overlays, icons, Markdown/TeX, and the terminal, read, diff, search, web and JSON cards. It imports no Cordis runtime and no theme: callers pass localized label props and the theme supplies `--dsw-*` tokens, so what a consumer gets from this directory is rendered DOM plus small pure helpers it calls directly. Everything reaches plugins through the barrel `vendor/dsh-harness/packages/client/ui-primitives/src/index.ts:1`; the decisions below are the ones a reader of the rendered GUI — or a consuming plugin — can tell apart.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `<Tooltip>` | `<Tooltip label={…} side="right">{anchor}</Tooltip>` (hover, focus, or click on the cloned anchor) | `vendor/dsh-harness/packages/client/ui-primitives/src/Tooltip.tsx:73` |
| `placeTooltip()` | `placeTooltip({ anchor, width, height, viewportWidth, viewportHeight, side, align, gap })` | `vendor/dsh-harness/packages/client/ui-primitives/src/tooltip-placement.ts:33` |
| `writeClipboard()` | `await writeClipboard(text)` — resolves the host's acceptance | `vendor/dsh-harness/packages/client/ui-primitives/src/clipboard.ts:11` |
| `useClipboardCopy()` | `const { copied, onCopy } = useClipboardCopy(text)` | `vendor/dsh-harness/packages/client/ui-primitives/src/use-clipboard-copy.ts:18` |
| `<RiskConfirmation>` | `<RiskConfirmation open acknowledged={…} onAcknowledgedChange={…} onConfirm={…}>` | `vendor/dsh-harness/packages/client/ui-primitives/src/RiskConfirmation.tsx:29` |
| `<Modal>` | `<Modal open title closeLabel onClose={…}>…</Modal>` | `vendor/dsh-harness/packages/client/ui-primitives/src/Modal.tsx:50` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | tooltip bubble shows | a fixed-position bubble with `role="tooltip"` appears beside the anchor; `aria-describedby` is added to the anchor only while `openOnClick` keeps it pinned | `pos !== null && !disabled` | `vendor/dsh-harness/packages/client/ui-primitives/src/Tooltip.tsx:103` | hover a rail button wrapped in `<Tooltip label="Expand">` with a mouse | default; the `label` resolver runs only once `pos` is set (`Tooltip.tsx:89`), so a hidden bubble costs nothing |
| `B02` | touch cannot hover | tapping raises no bubble; the anchor's own click handler still runs | `e.pointerType === 'touch'` | `vendor/dsh-harness/packages/client/ui-primitives/src/Tooltip.tsx:236` | tap a toolbar icon on an iPad | `openOnClick` is the only way a touch user reads the text (`Tooltip.tsx:250`) |
| `B03` | unclipped anchor stays silent | no bubble after the delay even though the pointer is on the anchor | `onlyWhenClipped && !clipped(el)` | `vendor/dsh-harness/packages/client/ui-primitives/src/Tooltip.tsx:167` | `<Tooltip onlyWhenClipped label="…">` around a label that fits its box | the measure runs at show time over the anchor and every descendant (`Tooltip.tsx:36`) |
| `B04` | click pins, ordinary click dismisses | with `openOnClick` the bubble survives pointer-leave until Escape, Tab, an outside pointerdown, or a second click; by default a click only contracts it | `openOnClick && !disabled && !pinned` | `vendor/dsh-harness/packages/client/ui-primitives/src/Tooltip.tsx:259` | click an info icon with `openOnClick` to read a long explanation | false arm is `else withdraw()`; the dismissal keys are bound at `Tooltip.tsx:199` and default `openOnClick=false` |
| `B05` | side fitting and overflow fallback | the bubble takes the requested side, else its opposite, else a perpendicular side; when none fits it overlaps the anchor, clamped inside a 12px viewport margin | `position.left >= margin && position.top >= margin && position.left + width <= viewportWidth - margin && position.top + height <= viewportHeight - margin` | `vendor/dsh-harness/packages/client/ui-primitives/src/tooltip-placement.ts:53` | anchor flush against the right edge of a 1280px viewport with `side="right"` | the false arm for all four candidates returns `overflow: true` (`tooltip-placement.ts:58`); horizontal gap is fixed at 10px, vertical uses `gap` |
| `B06` | async clipboard write | resolves `true` only when the host accepted the text; a denied or blocked write resolves `false` | `navigator.clipboard?.writeText` | `vendor/dsh-harness/packages/client/ui-primitives/src/clipboard.ts:15` | the copy button in Chrome on https | default path; the rejection is swallowed into `false` (`clipboard.ts:19`), never into success |
| `B07` | execCommand fallback | on a host without the async API a hidden textarea still copies the text; where `execCommand` is absent too the call resolves `false` and no control may claim a copy | `exec === undefined` | `vendor/dsh-harness/packages/client/ui-primitives/src/clipboard.ts:31` | the jsdom test lane, or an insecure `http://` origin | false arm copies at `clipboard.ts:40`; true arm returns `false` |
| `B08` | one-second copy confirmation | after an accepted write the control's label shows its copied text for 1000 ms; a failed write leaves it idle and the button live | `!ok` | `vendor/dsh-harness/packages/client/ui-primitives/src/use-clipboard-copy.ts:35` | click `TerminalBlock`'s copy control and watch the label | false arm sets `copied` and arms the timer (`use-clipboard-copy.ts:37`); activation is swallowed while copied or pending (`use-clipboard-copy.ts:29`) |
| `B09` | acknowledgement gates the confirm action | the primary button renders disabled until the acknowledgement checkbox is checked; cancel, mask and close stay enabled | `disabled \|\| !acknowledged` | `vendor/dsh-harness/packages/client/ui-primitives/src/RiskConfirmation.tsx:60` | open a workspace-write risk dialog and try to confirm before checking the box | default (unchecked) is the disabled state; `disabled` also freezes the checkbox (`RiskConfirmation.tsx:72`) |
| `B10` | closed modal renders nothing | a closed dialog contributes no DOM and owns no keys; while open it takes Escape only as the top layer and returns the invoking focus on close | `!open` | `vendor/dsh-harness/packages/client/ui-primitives/src/Modal.tsx:57` | `open={false}` modal — the page keeps its focus and shortcuts | layer guard `vendor/dsh-harness/packages/client/ui-primitives/src/useModalLayer.ts:72`; restore at `useModalLayer.ts:100` |

Excluded, because they change no observer's outcome: `Button`'s variant/size class mapping, `Checkbox`/`Switch` prop plumbing, icon artwork tables, and the CSS-module class names in every file — the rendered attribute is the row's business, not the class string.

## Selection paths

```mermaid
flowchart TD
  E1(["&lt;Tooltip&gt; anchor interaction"])
  E2(["placeTooltip() call"])
  E3(["writeClipboard() call"])
  E4(["useClipboardCopy().onCopy"])
  E5(["&lt;RiskConfirmation open&gt;"])
  E6(["&lt;Modal open&gt;"])
  P1{"e.pointerType === 'touch'<br/>vendor/dsh-harness/packages/client/ui-primitives/src/Tooltip.tsx:236"}
  P2{"onlyWhenClipped &amp;&amp; !clipped(el)<br/>vendor/dsh-harness/packages/client/ui-primitives/src/Tooltip.tsx:167"}
  P3{"pos !== null &amp;&amp; !disabled<br/>vendor/dsh-harness/packages/client/ui-primitives/src/Tooltip.tsx:103"}
  P4{"openOnClick &amp;&amp; !disabled &amp;&amp; !pinned<br/>vendor/dsh-harness/packages/client/ui-primitives/src/Tooltip.tsx:259"}
  P5{"position.left &gt;= margin &amp;&amp; position.top &gt;= margin &amp;&amp; position.left + width &lt;= viewportWidth - margin &amp;&amp; position.top + height &lt;= viewportHeight - margin<br/>vendor/dsh-harness/packages/client/ui-primitives/src/tooltip-placement.ts:53"}
  P6{"navigator.clipboard?.writeText<br/>vendor/dsh-harness/packages/client/ui-primitives/src/clipboard.ts:15"}
  P7{"exec === undefined<br/>vendor/dsh-harness/packages/client/ui-primitives/src/clipboard.ts:31"}
  P8{"!ok<br/>vendor/dsh-harness/packages/client/ui-primitives/src/use-clipboard-copy.ts:35"}
  P9{"disabled || !acknowledged<br/>vendor/dsh-harness/packages/client/ui-primitives/src/RiskConfirmation.tsx:60"}
  P10{"!open<br/>vendor/dsh-harness/packages/client/ui-primitives/src/Modal.tsx:57"}
  B01["B01 bubble shows"]
  B02["B02 touch cannot hover"]
  B03["B03 unclipped anchor silent"]
  B04["B04 pinned by click"]
  B05["B05 side fitting / overflow"]
  B06["B06 async clipboard"]
  B07["B07 execCommand fallback"]
  B08["B08 one-second confirmation"]
  B09["B09 acknowledgement gates confirm"]
  B10["B10 closed modal renders nothing"]
  H1["bubble stays hidden"]
  H2["bubble dismissed"]
  H3["host reports failure"]
  H4["disabled button rendered"]
  E1 --> P1
  P1 -- "true" --> B02
  P1 -- "false" --> P2
  P2 -- "true" --> B03
  P2 -- "false" --> P3
  P3 -- "true" --> B01
  P3 -- "false" --> H1
  E1 --> P4
  P4 -- "true" --> B04
  P4 -- "false: else withdraw()" --> H2
  E2 --> P5
  P5 -- "first candidate true" --> B05
  P5 -- "all candidates false: overflow" --> B05
  E3 --> P6
  P6 -- "true" --> B06
  P6 -- "false" --> P7
  P7 -- "false: textarea + exec('copy')" --> B07
  P7 -- "true" --> H3
  E4 --> P8
  P8 -- "false: copied for 1000ms" --> B08
  P8 -- "true" --> H3
  E5 --> P9
  P9 -- "true" --> H4
  P9 -- "false" --> B09
  E6 --> P10
  P10 -- "true" --> B10
  P10 -- "false" --> H5["dialog layer active"]
```

## Invariants and traps

- The bubble is measured, never CSS-positioned: it renders with `visibility: 'hidden'` (`vendor/dsh-harness/packages/client/ui-primitives/src/Tooltip.tsx:218`) and is shown only after the ResizeObserver reports a border box (`Tooltip.tsx:123`). A tooltip anchor inside a `display:none` subtree therefore never shows a bubble.
- `Tooltip` clones its single child and chains the child's own handlers ahead of its own (`vendor/dsh-harness/packages/client/ui-primitives/src/Tooltip.tsx:229`); wrapping the same child twice silently drops the inner wrapper's ref and events.
- `writeClipboard` reports host acceptance, not permission: callers must key the "Copied" state on `true` only (`vendor/dsh-harness/packages/client/ui-primitives/src/clipboard.ts:19`, `use-clipboard-copy.ts:35`).
- `useModalLayer` restores focus only when focus is still inside the closing layer (`vendor/dsh-harness/packages/client/ui-primitives/src/useModalLayer.ts:55`) and only for the layer that was on top (`useModalLayer.ts:99`); Escape ignores key repeats and composition (`useModalLayer.ts:72`), so a held Escape closes once.
- Caps are line counts, not pixels: both `DEFAULT_TERMINAL_MAX_LINES` (`TerminalBlock.tsx:12`) and `DEFAULT_READ_MAX_LINES` (`ReadBlock.tsx:21`) are 16, split `ceil(maxLines / 2)` head and the remainder as tail (`head-tail-cap.ts:26`). Callers passing `maxLines` shift both the cap and the expand-toggle count.
- Product copy is locale-owned: every primitive takes complete localized label props and owns no fallback text, and an added literal string fails `pnpm run verify-client-ui-i18n` (README "Use this package").
- `isMobileDevice()` caches its first answer for the page's lifetime (`vendor/dsh-harness/packages/client/ui-primitives/src/focus.ts:13`); a later UA/device change is never re-read — not enforced, assumed.

## Verify

```
pnpm --filter @deepseek-ai/dsh-client-ui-primitives exec vitest run tests/tooltip.client.spec.tsx tests/useClipboardCopy.client.spec.tsx tests/modal-layer.client.spec.tsx
pnpm run test:gui            # client suites + host-side GUI packages (jsdom lane, seconds)
pnpm run typecheck
pnpm run verify-client-ui-i18n
```

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| None — this directory is a leaf; no deeper unit owns an entry point. | `src/settings-form/`, `src/markdown/`, `src/icons/` are subdirectories of this unit and export through the same barrel (`src/index.ts:83`, `src/index.ts:126`) | — |

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-primitives`
<!-- study:end -->
