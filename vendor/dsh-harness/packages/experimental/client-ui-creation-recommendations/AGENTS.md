# client-ui-creation-recommendations

<!-- study:begin -->
## Scope

This browser-only plugin supplies the body of one action card: `create_personalized_page`. The shared
[action-card frame](../client-ui-action-cards/README.md) owns the Turn placement, title and folded brief; this
package decides what the user can do with the proposal (location choice, cost notice, Create / Not now,
Cancel, Undo, Restore), what the recorded receipt says (phase copy, application outcome, placement), and how
a refused or reply-less action is reported back. It owns no Host state, no model-visible text and no durable
record: everything comes from the proposal and the card decision the frame passes in, plus one browser-local
preference. The test of a change here is what the user sees or what reaches the shared frame's `act` callback.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin `apply` (browser bundle) | client plugin loader imports `@deepseek-ai/dsh-client-ui-creation-recommendations/client` and injects `['locale', 'actionCards']`; declared in `dsh.client` (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/package.json:30-38`) | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/mount.ts:21` |
| Card body `PageCardBody` | the action-card frame renders the registered `Body` with `proposal`, `decision`, `summary`, `Folded`, `act`, `t` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:68` |
| Package-root `apply` (Host face) | the Loader imports `@deepseek-ai/dsh-client-ui-creation-recommendations` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/index.ts:4` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | card body registered | `create_personalized_page` cards render this body, and the eight dictionaries resolve under `creationRecommendations` | `action: 'create_personalized_page', locale: 'creationRecommendations',` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/mount.ts:25` | a Host `create_personalized_page` proposal reaches the frame | registration is a `ctx.effect` (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/mount.ts:24`); dictionaries registered at `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/mount.ts:23` |
| `B02` | other card actions untouched | the shared frame renders its own body for every other `action` id; this package contributes nothing | absence of a registered `create_personalized_page` descriptor | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/mount.ts:25` | a `run_code` card in the same conversation | default; `cross:` `@deepseek-ai/dsh-client-ui-action-cards` owns the dispatch |
| `B03` | host entry is a no-op | importing the package root registers no Host contribution; only the browser bundle does anything | `export function apply(): void {}` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/index.ts:4` | Loader boot of a profile that lists this package | default of the Host face; the `dsh.client` block selects the browser entry |
| `B04` | unusable proposal details | only the frame's `summary` renders: no notice, no picker, no Dismiss/Create | `if (!details.success)` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:82` | `details: { slot: 'elsewhere' }` | schema enum is `['sidebar-right', 'page', 'sidebar-left']` (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:18`) |
| `B05` | unreadable receipt | the decision's `data` is dropped (placement falls back to the proposal slot) and an unknown phase renders no status chip | `const data = parsed?.success === true ? parsed.data : undefined` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:71` | `{ phase: 'archived', data: { slot: 'elsewhere' } }` shows `Add to · Right sidebar` and no `role="status"` | phase lookup is `keyOf(PHASE_KEYS, decision.phase)` (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:72`, unknown keys return `undefined`) |
| `B06` | unsettled card | location picker, optional written placement, and Dismiss/Create buttons render; no phase chip | `decision === undefined \|\| phase === 'cancelled' \|\| phase === 'failed' \|\| phase === 'interrupted' \|\| phase === 'unconfirmed'` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:87` | a fresh card with `decision` undefined | default path of `PageCardBody` |
| `B07` | settled card | one `Add to · {placement}` line; only Cancel (creating), Undo (installed/kept) or Restore (removed) | `: <div className={css.placement}>` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:151` | `{ phase: 'dismissed' }` renders no action button | default; the else arm of `B06`'s ternary; buttons at `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:153`, `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:154`, `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:155` |
| `B08` | placement precedence | the picker label and the settled placement line follow the user's selection, then the recorded slot, with `custom` computed from a recorded written location | `const location = selected ?? (data?.customLocation === undefined ? slot : 'custom')` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:85` | pick "Session tab" then settle on `{ slot: 'sidebar-right' }` → line reads `Add to · Right sidebar` | the presets resolve through `selected !== 'custom' ? selected : data?.slot ?? details.data.slot` (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:84`) |
| `B09` | written placement field | a 1,000-character textarea labelled `customLabel` appears under the picker and its draft survives rerenders | `location === 'custom'` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:138` | choosing "Write your own" | `maxLength={1000}` (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:140`); draft is `custom ?? data?.customLocation ?? ''` (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:86`) |
| `B10` | blank writing blocks Create | Create stays disabled, so `act` is never called, while the custom field is empty or whitespace | `disabled={busy \|\| location === 'custom' && customLocation.trim() === ''}` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:146` | `customLocation = '   '` | trim also applies on submit (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:94`); the label switches to `starting` while a Create is pending (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:147`) |
| `B11` | cost notice | the notice block renders open on first visit and stays closed after a dismissal; the info button reopens it | `const infoOpen = info ?? (offer && !noticeDismissed)` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:88` | empty browser store, unsettled card | dismissal persists via `infoDismissed.set(true)` (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:93`, `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:110`); store default `false`, persist key `dsh.creation-recommendations.info-dismissed` (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/info-store.ts:7`) |
| `B12` | supplied initial content | a folded content block renders below the brief with expand/collapse labels | `details.data.initialContent !== undefined` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:126` | `details: { slot: 'page', initialContent: '1. 导出成功' }` | folded by the frame's `Folded` component (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:128`) |
| `B13` | application outcome line | a second `role="status"` line reports how the last change was applied | `data?.application !== undefined && data.application !== 'applied' && phase !== 'failed'` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:130` | `{ phase: 'kept', data: { application: 'restart-required' } }` | copy map `APPLICATION_KEYS` (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:35-37`); a failed creation keeps the phase line only |
| `B14` | refusal reported | the alert shows the reason's copy, or `unavailable` when the Host sends a reason this build does not know | `result.status === 'refused' \|\| result.status === 'unconfirmed'` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:98` | `{ status: 'refused', reason: 'source-missing' }` | known reasons are `REASON_KEYS` (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:30-32`); `keyOf(...) ?? 'unavailable'` is the fallback |
| `B15` | lost reply | the alert shows the `transport` copy and the action buttons re-enable, so the user can retry against the Host's recorded state | `if (result === undefined) setError('transport')` | `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:97` | `act` resolves `undefined` | a thrown error takes the same copy (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:99-101`); no error is inferred from silence |

## Selection paths

```mermaid
flowchart TD
  E1(["client plugin apply (vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/mount.ts:21)"])
  R1{"action: 'create_personalized_page'<br/>vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/mount.ts:25"}
  B01["B01 card body registered"]
  B02["B02 other card actions untouched"]
  E3(["package-root apply (vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/index.ts:4)"])
  B03["B03 host entry is a no-op"]
  E2(["PageCardBody(props) (vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:68)"])
  V1{"if (!details.success)<br/>vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:82"}
  B04["B04 unusable proposal details"]
  V2{"parsed?.success === true<br/>vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:71"}
  B05["B05 unreadable receipt"]
  O1{"decision === undefined || phase === 'cancelled' || phase === 'failed' || phase === 'interrupted' || phase === 'unconfirmed'<br/>vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:87"}
  B06["B06 unsettled card"]
  B07["B07 settled card"]
  L1{"selected ?? (data?.customLocation === undefined ? slot : 'custom')<br/>vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:85"}
  B08["B08 placement precedence"]
  C1{"location === 'custom'<br/>vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:138"}
  B09["B09 written placement field"]
  G10{"location === 'custom' && customLocation.trim() === ''<br/>vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:146"}
  B10["B10 blank writing blocks Create"]
  G11{"info ?? (offer && !noticeDismissed)<br/>vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:88"}
  B11["B11 cost notice"]
  G12{"details.data.initialContent !== undefined<br/>vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:126"}
  B12["B12 supplied initial content"]
  G13{"data.application !== 'applied' && phase !== 'failed'<br/>vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:130"}
  B13["B13 application outcome line"]
  G14{"result.status === 'refused' || result.status === 'unconfirmed'<br/>vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:98"}
  B14["B14 refusal reported"]
  G15{"result === undefined<br/>vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:97"}
  B15["B15 lost reply"]

  E1 --> R1
  R1 -- "yes" --> B01
  R1 -- "no" --> B02
  E3 --> B03
  E2 --> V1
  V1 -- "true" --> B04
  V1 -- "false" --> V2
  V2 -- "false" --> B05
  V2 -- "true" --> O1
  O1 -- "true" --> B06
  O1 -- "false" --> B07
  E2 --> L1
  L1 -- "preset or recorded slot" --> B08
  L1 -- "custom" --> C1
  C1 -- "true" --> B09
  E2 --> G10
  G10 -- "true" --> B10
  E2 --> G11
  G11 -- "true" --> B11
  E2 --> G12
  G12 -- "true" --> B12
  E2 --> G13
  G13 -- "true" --> B13
  E2 --> G14
  G14 -- "true" --> B14
  E2 --> G15
  G15 -- "true" --> B15
```

## Invariants and traps

- Every hook runs before the details early return: `useState`/`useId`/`useSyncExternalStore` at
  `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:73-79`, the
  `return` at `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:82`. Hoisting the return above them breaks hook order when a card's details validity
  changes between renders.
- One preference store per plugin lifetime, created in `apply` and passed to every card body
  (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/mount.ts:22`, `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/mount.ts:26`); a second store instance would give each card its own
  dismissal state.
- Both contributions are `ctx.effect` registrations, so disposing the fiber removes the body and the
  dictionaries — after `fiber.dispose()`, `locale.bind('creationRecommendations')('heading')` returns the bare
  key `heading` (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/mount.ts:23-27`, `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/tests/mount.client.spec.tsx:34-36`).
- `act` receives a placement payload only for `create` and `dismiss`; every other verb is called with
  `undefined` so the Host resolves the recorded receipt (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:96`).
- The card's `details` and `decision.data` are parsed with Zod at the frame boundary (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:18-23`): the
  frame passes untyped fields, so the schemas are the only runtime guarantee that `slot` and `application` are
  known variants.
- Copy is locale-owned: `RecommendationKey = keyof typeof en` and every other dictionary is typed
  `Record<RecommendationKey, string>` (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/locales.ts:41`, `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/locales.ts:44`), so a missing
  key fails typecheck. The 1,000-character claim in `invalid-location` copy must stay in step with
  `maxLength={1000}` (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:140`); no runtime check ties them together.
- A lost reply is not treated as failure (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/src/client/Card.tsx:99-101`): the error copy asks the user to check the card,
  because the durable decision comes from the Session projection.

## Verify

```
cd vendor/dsh-harness && pnpm vitest run packages/experimental/client-ui-creation-recommendations/tests
cd vendor/dsh-harness && pnpm run typecheck
```

Three jsdom specs cover the body, the mount lifecycle and the store (`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/tests/card.client.spec.tsx`,
`vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/tests/mount.client.spec.tsx`, `vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations/tests/info-store.client.spec.ts`). Not run in this study (read-only snapshot).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/client-ui-creation-recommendations`
<!-- study:end -->
