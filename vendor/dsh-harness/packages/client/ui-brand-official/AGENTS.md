# @deepseek-ai/dsh-client-ui-brand-official

<!-- study:begin -->
## Scope

This package supplies the official DeepSeek Harness artwork that other packages leave as a hole: it fills the sidebar's brand mark and wordmark slots in an official-profile build, and it occupies the Conversation's `conversation.hero.frame` hoc slot in every build, installing a canvas decoration on the blank home that plays a short hand-drawn whale ripple on blank-space clicks. Callers get three things: a frame layer that wraps (never replaces) the Conversation scroll body, a click-triggered decorative animation that degrades to nothing when Canvas, the atlas, or the user's reduced-motion preference says so, and empty-but-loadable host and browser plugin bodies. The package owns no product copy, no commands, and no services; it draws and registers, nothing else. The only diagnostic text is a developer-facing `console.warn` when the atlas cannot be prepared.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin `apply` (`inject: ['slots']`) | `ctx.plugin(@deepseek-ai/dsh-client-ui-brand-official/client)` | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/index.ts:16` |
| Host plugin `apply` (deliberately empty) | Loader row from the `dsh.client` manifest in `package.json` | `vendor/dsh-harness/packages/client/ui-brand-official/src/index.ts:7` |
| Slot `conversation.hero.frame` (`hoc`, `root`) | `renderSlot('conversation.hero.frame', { hero }, { children })` from the Conversation skeleton | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/index.ts:17` |
| Slots `sidebar.brand.mark` / `sidebar.brand.name` (`single`, `root`, official build only) | the sidebar renders the hole it declared | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/index.ts:22` |
| Exported `attachPixelWhale(canvas, options, atlasUrl)` (package-internal; called from the canvas ref callback) | `attachPixelWhale(canvas, WHALE_ARTWORK, atlasUrl)`, returns `{ play, dispose }` | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:27` |
| User gesture: primary click on blank home space | click that bubbles to the frame `div` | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/PixelWhale.tsx:44` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | hero frame occupied | the blank home's scroll body is wrapped by a layout-neutral frame layer, so the Conversation's own fallback frame never renders | `ctx.slots.inject('conversation.hero.frame', () => ctx.slots.register({` — unconditional; this is the default path of the client `apply` | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/index.ts:17` | `dsh web` in a local build, with the hero hole declared | default; the only contribution a non-official build makes |
| `B02` | non-official build keeps sidebar fallback | `sidebar.brand.mark` and `sidebar.brand.name` stay unoccupied, so the sidebar renders its declaring default branding | `if (process.env.DSH_CLIENT_BUILD_PROFILE !== 'official') return` — this row is the true arm | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/index.ts:21` | artifact built with `DSH_CLIENT_BUILD_PROFILE=local` | default for every non-official artifact; the value is baked at build time, so runtime env has no effect |
| `B03` | official sidebar brand | both holes fill at once: the official whale mark at the host-requested `size`, and the wordmark without its independently slotted mark | `if (process.env.DSH_CLIENT_BUILD_PROFILE !== 'official') return` — this row is the arm where the guard does not return (the condition is false, so the profile is official) | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/index.ts:21` | artifact built with `DSH_CLIENT_BUILD_PROFILE=official` | cross: `@deepseek-ai/dsh-client-ui-sidebar` declares both holes and the `size` owner prop (`packages/client/ui-sidebar/src/client/contract/slots.ts:91`) |
| `B04` | no canvas off the home | the frame renders its children only: no canvas element, no handle, and blank clicks have no visible effect | `hero &&` — this row is the false arm of `{hero && <canvas … aria-hidden="true" />}` | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/PixelWhale.tsx:49` | a session view that is no longer the blank home, or an embedded conversation | cross: `hero` arrives as `{ hero: hero && props.variant !== 'embedded' }` from `packages/client/ui-conversation/src/client/skeleton/ConversationContent.tsx:200` |
| `B05` | non-primary click ignored | a middle or right click on blank home starts nothing | `event.button === 0` — this row is the false arm | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/PixelWhale.tsx:27` | right-click on empty space below the composer | first clause of `isBlankClick`; `frame.contains(target)` at `:28` excludes clicks that React bubbles from portaled overlays |
| `B06` | click on a control ignored | clicking a button, link, field, editable, menu, dialog, listbox or composer card plays nothing | `target.closest(CONTROLS) === null` — this row is the false arm | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/PixelWhale.tsx:29` | click the send button inside the frame | `CONTROLS` at `:10` is the allow-list; extend it, not the predicate, when a new interactive surface lands in the home |
| `B07` | selection-ending click ignored | the click that finishes a drag-selection inside the frame does not animate; a selection elsewhere in the document does not block playback | `!(selection !== null && !selection.isCollapsed && frame.contains(selection.anchorNode))` — this row is the false arm | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/PixelWhale.tsx:30` | drag-select prompt text, then release the mouse on blank space | original click of that same drag still animates (selection is collapsed then) |
| `B08` | no Canvas 2D | no decoration is drawn and `play()` is a no-op; the home stays fully usable | `if (context === null) return NO_WHALE` | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:29` | canvas disabled by the browser or a test double without `getContext` | documented public fallback of `attachPixelWhale`; `NO_WHALE` at `:16` |
| `B09` | reduced motion | any running ripple stops, the canvas is cleared, and a handle still exists but paints nothing | `if (!moving()) { stop(); return }`, where `moving` is `!media.matches` read at `:50` | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:106` | OS "reduce motion" turned on before the page opens | the same preference also blocks the first play through `!moving()` in `B10`'s predicate |
| `B10` | play refused | no new ripple starts: already playing, failed, hidden tab, off-screen canvas, or reduced motion | `if (failed \|\| !moving() \|\| !drawable() \|\| started !== undefined) return` | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:188` | second click during the 5.7 s ripple | `drawable()` at `:51` covers `document.hidden` and the IntersectionObserver's `visible`; the reduced-motion arm is `B09` |
| `B11` | first click loads the atlas | the click starts a single fetch of the packaged atlas; the whale appears only after decode, and later clicks reuse the decoded pixels | `if (pixels !== undefined) { begin(); return }` — this row is the false arm | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:189` | very first blank-space click after page load | clicks during the load return at `:190` (`if (loading) return`); `image.src = atlasUrl` at `:192` |
| `B12` | atlas rejected | decoration is disabled for the page lifetime, one `console.warn` names "reload to retry", and the home remains usable | `\|\| source.height !== ATLAS.height * Math.ceil(ATLAS.frames / ATLAS.columns)` — OR-ed with `source.width !== ATLAS.width * ATLAS.columns` at `:168` | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:169` | replace `breach-atlas.webp` with a 136-frame export | the same `fail()` path is taken for a decode error (`:185`) and for a missing lettering context (`:154`) |
| `B13` | code-lettering ripple | this click paints authored snippets clipped by the atlas frame instead of dots | `fill = fill === 'pixels' ? 'code' : 'pixels'` — this row is the `'code'` arm (previous fill was `'pixels'`) | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:157` | the second completed click of a page | phrases come from `WHALE_ARTWORK.phrases` (`artwork.ts:21`); the lettering cache is created lazily at `:153` |
| `B14` | dotted whale ripple | this click paints the per-pixel dotted whale | same ternary — this row is the `'pixels'` arm (previous fill was `'code'`) | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:157` | the first click of a page | only arm that can run before any lettering canvas exists |
| `B15` | a click ends | one ripple lasts `rippleDurationMs` (5700 ms), then the canvas clears; nothing repeats on its own | `progress >= 1` | `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:75` | a finished ripple with no further clicks | duration from `WHALE_ARTWORK.rippleDurationMs` (`artwork.ts:29`); the animation loop stops because `started` is cleared |

Excluded, because nothing the caller observes selects on them: the frame-rate throttle `now - last + 0.5 >= 1000 / options.frameRate` (`renderer.ts:107`, only smoothness), the per-dot `alpha < 0.015` skip (`:93`, fidelity inside one frame), the resize coalescing `layoutFrame !== 0` (`:143`), the `disposed` guards (`:65`, `:117`, `:143`), the DPR clamp (`:128`, covered under invariants), and the ref bookkeeping in `PixelWhale.tsx:39-43`. The host half `src/index.ts:7` has one path and no conditional.

## Selection paths

```mermaid
flowchart TD
  E0(["renderSlot('conversation.hero.frame', { hero })<br/>vendor/dsh-harness/packages/client/ui-conversation/src/client/skeleton/ConversationContent.tsx:200"])
  E0 --> P4{"hero &&<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/PixelWhale.tsx:49"}
  P4 -- "false" --> B04["B04 no canvas, no whale"]
  P4 -- "true" --> A(["canvas ref: attachPixelWhale(canvas, WHALE_ARTWORK, atlasUrl)<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/PixelWhale.tsx:42"])

  E1(["client plugin apply, inject: ['slots']<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/index.ts:16"])
  E1 --> B01["B01 hero frame occupied (default)"]
  E1 --> P2{"process.env.DSH_CLIENT_BUILD_PROFILE !== 'official'<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/index.ts:21"}
  P2 -- "true" --> B02["B02 sidebar brand holes stay empty"]
  P2 -- "false" --> B03["B03 official mark and wordmark registered"]

  A --> P3{"if (context === null) return NO_WHALE<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:29"}
  P3 -- "true" --> B08["B08 no Canvas 2D: no-op handle"]
  P3 -- "false" --> C(["click bubbles to the frame div<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/PixelWhale.tsx:44"])
  C --> P5{"event.button === 0<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/PixelWhale.tsx:27"}
  P5 -- "false" --> B05["B05 non-primary click ignored"]
  P5 -- "true" --> P6{"target.closest(CONTROLS) === null<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/PixelWhale.tsx:29"}
  P6 -- "false" --> B06["B06 click on a control ignored"]
  P6 -- "true" --> P7{"!(selection !== null && !selection.isCollapsed && frame.contains(selection.anchorNode))<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/PixelWhale.tsx:30"}
  P7 -- "false" --> B07["B07 selection-ending click ignored"]
  P7 -- "true" --> Q(["play()<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/PixelWhale.tsx:45"])
  Q --> P10{"if (failed || !moving() || !drawable() || started !== undefined) return<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:188"}
  P10 -- "true" --> B10["B10 play refused"]
  P10 -- "false" --> P11{"if (pixels !== undefined) { begin(); return }<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:189"}
  P11 -- "false: pixels undefined" --> L(["image.src = atlasUrl<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:192"])
  P11 -- "true: pixels decoded" --> BEG(["begin()<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:150"])
  L --> B11["B11 first click loads the atlas"]
  L --> P12{"|| source.height !== ATLAS.height * Math.ceil(ATLAS.frames / ATLAS.columns)<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:169"}
  P12 -- "true" --> B12["B12 atlas rejected: decoration disabled"]
  P12 -- "false" --> BEG
  BEG --> P13{"fill = fill === 'pixels' ? 'code' : 'pixels'<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:157"}
  P13 -- "previous fill 'pixels'" --> B13["B13 code-lettering ripple"]
  P13 -- "previous fill 'code'" --> B14["B14 dotted whale ripple"]
  P13 --> P15{"progress >= 1<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:75"}
  P15 -- "false" --> T(["next animation frame<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:111"])
  P15 -- "true" --> B15["B15 one click ends, no repeat"]
  T --> P9{"if (!moving()) { stop(); return }<br/>vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:106"}
  P9 -- "true" --> B09["B09 reduced motion: stopped"]
```

## Invariants and traps

- The whale fills only `conversation.hero.frame` and must never fill the sibling `conversation.hero.brand.mark`, which stays on its declaring fallback even in official builds — asserted at `vendor/dsh-harness/packages/client/ui-brand-official/tests/browser-plugin.client.spec.tsx:98`; no source line enforces it — not enforced.
- The `sidebar.brand.mark` and `sidebar.brand.name` registrations are yielded from one generator inside the mark hole's `inject`, so they install and roll back as a pair when either declaration collapses — `vendor/dsh-harness/packages/client/ui-brand-official/src/client/index.ts:23`.
- Registration goes through `ctx.slots.inject`, never a bare `slots.register`: an undeclared hole throws at load, and an occupant must vanish when its declaration collapses and reappear after redeclaration — `vendor/dsh-harness/packages/client/ui-brand-official/src/client/index.ts:17`, exercised at `tests/browser-plugin.client.spec.tsx:58`.
- `ATLAS` (137 frames, 12 columns, 192×108 cells) must match `src/client/assets/breach-atlas.webp`; the mismatch is detected only after the image loads and permanently disables decoration for that page — `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:6` and `:168`.
- The canvas is `aria-hidden="true"` and takes colour and metrics from CSS (`--home-whale-code-ink` at `code-fill.ts:44`, `getComputedStyle` at `renderer.ts:132`); the decoration therefore never enters the accessibility tree and carries no localized copy — the only string in the package is the reload diagnostic at `renderer.ts:68`.
- `WHALE_ARTWORK` is a design constant with no `Config` schema; changing opacity, font size, phrase list, frame rate or duration is an artwork change, not a deployment setting — `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/artwork.ts:17`.
- Device pixel ratio is clamped to 2 before sizing the backing store; raising the clamp multiplies per-frame fill cost on 3× displays — `vendor/dsh-harness/packages/client/ui-brand-official/src/client/home-whale/renderer.ts:128`.
- `dispose()` must null `image.onload`/`src`, zero both code canvases, and disconnect all three observers; the canvas ref callback disposes the previous handle before attaching — `renderer.ts:208` and `PixelWhale.tsx:41`. A missed dispose leaks three observers across every hero toggle and a late atlas load paints into a dead canvas.
- Nothing autoplays: `begin()` is reachable only from `image.onload` (`renderer.ts:183`) and `play()` (`:189`), and `play()` only runs from the frame's click handler (`PixelWhale.tsx:45`).

## Verify

```sh
cd vendor/dsh-harness
pnpm exec vitest run packages/client/ui-brand-official/tests   # 2 jsdom specs: plugin lifecycle + whale renderer
pnpm run verify-client-packages                                # ./client export, module graph, dependency policy
pnpm run test:gui                                              # client suites plus host-side GUI packages
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/home-whale/` is internal (no slot registration, no value export beyond `attachPixelWhale`, which the `/client` entry does not re-export).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-brand-official`
<!-- study:end -->
