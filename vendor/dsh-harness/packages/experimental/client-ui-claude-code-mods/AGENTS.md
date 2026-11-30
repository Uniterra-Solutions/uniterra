# @deepseek-ai/dsh-experimental-client-ui-claude-code-mods

<!-- study:begin -->
## Scope

The Web band above the prompt for Claude Code mods. A caller loads the package on the Host to make the package plugin-loadable (an empty marker `apply`), and loads the `./client` export in the browser to get one `conversation.input.dock` entry per Client: the entry watches the session's band through the bridge's `claudeCodeMods` Remote, renders the serialized `Box`/`Text`/`Button` tree the mod drew, and sends a button press back with the generation it saw. A session with no drawing shows nothing; a press the Host refuses shows its message under the band. The band itself never enters a model request.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin `apply` | Loader calls `apply()` when the package root is loaded as a Host plugin | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/index.ts:4` |
| Client plugin `apply` | Browser client loader calls `apply(ctx)` on the `./client` export; resolves to the disposer | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/index.ts:16` |
| `mountModsBand(ctx, contribution)` | Exported async fn: mount a `claudeCodeMods` Remote contribution, then register the band; returns the disposer | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:117` |
| `inject` list | Exported `['remote', 'slots', 'locale']`; the loader withholds `apply` until all three services exist | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:24` |
| Dock entry `claude-code-mods` | `ctx.slots.register({ name: 'conversation.input.dock', id: 'claude-code-mods', order: 20, ... }, Band)` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:95` |
| `Band` component | Rendered by the dock slot with the entry's `useBand` hook and `press` callback | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:104` |
| Locale `claude-code-mods` namespace | `ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt })` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/locales.ts:4` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | host marker | loading the package root on the Host adds no service, slot, or event | `export function apply(): void {}` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/index.ts:4` | `ctx.plugin(<package root>)` in a Host profile | default and only path; the behaviour lives in the client export |
| `B02` | client mount | one `conversation.input.dock` entry (`id` `claude-code-mods`, `order` 20) is registered and the returned disposer withdraws it | `return await mountModsBand(ctx, modsRemote)` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/index.ts:17` | loading the `./client` export in a Web profile with `remote`, `slots`, `locale` present | default path; delegates to `mountModsBand` |
| `B03` | mount failure rolls back | `apply` rejects with the injection error and the Remote mount is disposed | `} catch (error) {` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:122` | `slots` missing, so `ctx.inject(['remote.claudeCodeMods', 'slots', 'locale'], registerUi)` cannot resolve | without the branch the `$mount` from `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:118` leaks |
| `B04` | band hidden | no band DOM at all; the composer has no extra row | `if (snapshot === undefined \|\| snapshot.tree === null) return null` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:108` | a session whose mods never drew, or the first tick before the watch's first snapshot | default for a modless session; `tree: []` is not this branch — it draws an empty group |
| `B05` | press refused | the dock `press` promise rejects with the Host error; the band keeps its drawing and shows `role="status"` `press.failed` with the message | `if (!result.ok) throw result.error` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:104` | `pressBand` returns `{ ok: false, error: new RemoteError('gateway/bad-request', 'no action a9', {}) }` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:112-118` turns any rejection into the notice |
| `B06` | press applied | the store is replaced by the snapshot the Host returned, so the band redraws at the new generation | `watchOf(sessionId).store.set(result.value)` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:105` | pressing `a0` when `pressBand` returns `{ ok: true, value: { generation: 4, tree: null } }` | default of the press split; no notice, `pending` cleared on resolve |
| `B07` | inert button | button drawn disabled, so a click never reaches the Host | `actionId === ''` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:81` | `<Button label="Inert" />` with no `actionId` | the action id is read at `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:80`; `disabled` suppresses every click |
| `B08` | mod-disabled button | button drawn disabled with its label intact | `node.props['disabled'] === true` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:81` | `<Button label="Off" disabled />` | |
| `B09` | press in flight | every button in the band is disabled and the pressed one carries `aria-busy="true"` until the press settles | `pending !== undefined` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:81` | click `Proceed`, leave `press` unresolved | `pending` is one string for the whole band (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:106`), so a second press cannot start |
| `B10` | pressable button | click calls `press(generation, actionId)` with the drawn generation; label shows its hotkey as `[1]` | `onClick={() => { onPress(actionId) }}` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:88` | `<Button label="Proceed" hotkey="1" actionId="a0" />` at generation 4 → `press(4, 'a0')` | default for a button with an action id; hotkey hint at `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:91` |
| `B11` | text node | `<span>` carrying `data-color`, `data-bold`, `data-dim`, `data-italic`, `data-underline`; unknown color names drop `data-color` | `if (node.type === 'Text') return <span className={css.text} {...textAttributes(node.props)}>{children}</span>` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:75` | `{ type: 'Text', props: { color: 'nonsense' } }` → span with no `data-color` | `grey` is normalized to `gray`; the set is `COLORS` (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:20`) |
| `B12` | string node | the string is drawn as literal text beside its siblings | `if (typeof node === 'string') return <>{node}</>` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:71` | `tree: ['plain tail']` | no element, no attributes; checked before the element-type arms |
| `B13` | box layout | a `<div>` with `data-direction` `row` or `column`, padding and gap from numeric props × 4 px | `const { attributes, style } = boxStyle(node.props)` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:95` | `{ type: 'Box', props: { flexDirection: 'row', paddingX: 1, gap: 1 } }` → `padding-left: 4px`, `gap: 4px` | default element arm; any `type` other than `Text`/`Button` also lands here |
| `B14` | bordered box | `data-border="true"` plus `data-color` from `borderColor` | `const bordered = props['border'] !== undefined && props['border'] !== false` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:50` | `{ type: 'Box', props: { border: true, borderColor: 'yellow' } }` → `data-border="true"`, `data-color="yellow"` | `border: false` is the same as absent |
| `B15` | ended watch is dropped | the next subscriber opens a fresh `watchBand` stream and the band blanks (store `undefined`) until its first snapshot | `if (watches.get(sessionId) === opened) watches.delete(sessionId)` | `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:88` | the Host closes the stream, then the dock re-renders the session | the ended stream's last drawing is not retained; `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:85-92` reopens on the next `inject(sessionId)` |

Excluded: the aborted-stream error guard at `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:63` only selects whether a warning is logged (logging is not caller-visible); the `BandStore.set` listener copy at `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:46` is an internal iteration guard; the `watch === undefined` memo at `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:86` exists only to share one stream per session and changes no rendered value.

## Selection paths

```mermaid
flowchart TD
  E1(["load package root on the Host"])
  P1{"export function apply(): void {}<br/>vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/index.ts:4"}
  B01["B01 host marker: no service, slot, or event"]
  E1 --> P1 --> B01

  E2(["load ./client export in the browser"])
  P2{"return await mountModsBand(ctx, modsRemote)<br/>vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/index.ts:17"}
  P3{"} catch (error) {<br/>vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:122"}
  B02["B02 client mount: dock entry claude-code-mods, order 20"]
  B03["B03 mount failure: apply rejects, Remote unmounted"]
  E2 --> P2
  P2 -- "inject resolves and registerUi succeeds" --> B02
  P2 -- "inject or registerUi throws" --> P3 --> B03
```

```mermaid
flowchart TD
  S(["dock entry inject(sessionId)"])
  P4{"snapshot === undefined<br/>vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:108"}
  P5{"snapshot.tree === null<br/>vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:108"}
  P6{"if (watches.get(sessionId) === opened) watches.delete(sessionId)<br/>vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:88"}
  B04["B04 band hidden: no band DOM"]
  B15["B15 ended watch dropped: fresh stream, band blanks"]
  N1(["draw one tree node"])
  P7{"if (typeof node === 'string') return <>{node}</><br/>vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:71"}
  P8{"if (node.type === 'Text') return <span className={css.text} {...textAttributes(node.props)}>{children}</span><br/>vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:75"}
  P9{"if (node.type === 'Button') {<br/>vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:76"}
  P10{"node.props['disabled'] === true<br/>vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:81"}
  P11{"actionId === ''<br/>vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:81"}
  P12{"pending !== undefined<br/>vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:81"}
  P13{"onClick={() => { onPress(actionId) }}<br/>vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:88"}
  P14{"const bordered = props['border'] !== undefined && props['border'] !== false<br/>vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:50"}
  B07["B07 inert button: disabled, no press"]
  B08["B08 mod-disabled button: disabled"]
  B09["B09 press in flight: all buttons disabled, aria-busy"]
  B10["B10 pressable button: press(generation, actionId)"]
  B11["B11 text node: data-color and friends"]
  B12["B12 string node: literal text"]
  B13["B13 box layout: data-direction, padding, gap"]
  B14["B14 bordered box: data-border and border color"]
  S --> P6
  P6 -- "a watch for the session just ended" --> B15
  P6 -- "watch live or cached" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "yes" --> B04
  P5 -- "no" --> N1
  N1 --> P7
  P7 -- "yes" --> B12
  P7 -- "no" --> P8
  P8 -- "yes" --> B11
  P8 -- "no" --> P9
  P9 -- "yes" --> P10
  P9 -- "no" --> P14
  P10 -- "yes" --> B08
  P10 -- "no" --> P11
  P11 -- "yes" --> B07
  P11 -- "no" --> P12
  P12 -- "yes" --> B09
  P12 -- "no" --> P13 --> B10
  P14 -- "border present" --> B14
  P14 -- "border absent or false" --> B13

  T(["dock entry press"])
  P15{"if (!result.ok) throw result.error<br/>vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:104"}
  B05["B05 press refused: notice press.failed"]
  B06["B06 press applied: store replaced by returned snapshot"]
  T --> P15
  P15 -- "no" --> B05
  P15 -- "yes" --> B06
```

## Invariants and traps

- Every contribution is an effect: the dictionaries (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:78`), the watch-map teardown (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:80`), and the slot entry (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:95`) all return disposers, and the disposer returned by `mountModsBand` disposes the UI before the Remote mount (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:127-130`) — the reverse order would leave live streams writing into a withdrawn slot.
- A press names the generation the band was drawn in (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:112`), and the Host treats a press from an earlier generation as an accepted no-op (`vendor/dsh-harness/packages/experimental/claude-code-mods/src/surfaces.ts:144`). The client therefore never learns a press was stale: `press.stale` and `pressing` exist in every dictionary (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/locales.ts:9`, `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/locales.ts:11`) but nothing renders them. Not enforced — no gate catches unused locale keys here.
- `tree: []` and `tree: null` differ: only `null` hides the band (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:108`); an empty array draws an empty `role="group"` div with padding.
- `pending` is a single `string | undefined` for the whole band (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:106`), so while one press is outstanding no button can start another, and only the clicked one shows `aria-busy` (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:87`).
- The store's content has two writers: each stream snapshot (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:61`) and each accepted press result (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:105`). A press therefore redraws even if the stream has not emitted, and the returned generation, not the stream's, becomes current.
- `tree` is `readonly` from the Host but rendered with index keys (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:73`, `vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:123`), so a redraw at the same generation with reordered children reuses DOM nodes — the generation is the identity the band trusts.
- `colorOf` drops names outside `COLORS` and maps `grey` to `gray` (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/Band.tsx:20-25`); a mod that invents a color silently loses it.
- The dock entry is registered only after `ctx.inject(['remote.claudeCodeMods', ...])` resolves (`vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods/src/client/mount.ts:119`), so the Remote service is a prerequisite for the band's existence, not a runtime fallback. — cross: `@deepseek-ai/dsh-typert-protocol` remote mounting.

## Verify

```sh
cd vendor/dsh-harness
pnpm vitest run packages/experimental/client-ui-claude-code-mods/tests
pnpm run typecheck
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The bridge it draws from is a sibling package (`packages/experimental/claude-code-mods`), not a nested root: this unit only calls its generated Remote (`watchBand`, `pressBand`) and reads its `SurfaceSnapshot` type.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/client-ui-claude-code-mods`
<!-- study:end -->
