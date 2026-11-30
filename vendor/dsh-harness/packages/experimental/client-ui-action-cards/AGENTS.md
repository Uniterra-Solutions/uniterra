# client-ui-action-cards

<!-- study:begin -->
## Scope

The browser half of optional action cards. A consuming browser plugin registers a body for its card `action` through `ctx.actionCards.register`, and this package decides what the user sees: the shared frame below a completed answer (title, folded brief, the kind's body or a dismiss-only fallback), and the one-line `propose_action` process row with its five call states. Callers get a rendered card region or nothing, a fold toggle, a Not now button whose refusals surface as one of two localized alerts, and a tool row that expands only when the call was refused. Kind plugins get an `ActionCardBodyProps` bundle (the card, its decision, the Session id, the frame's summary and `Folded`, a bound `act`, a bound `t`) and a disposer for their body. Nothing here changes a model request; card actions leave through the Remote owned by `dsh-action-cards`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin `apply` | `ctx.plugin({ inject, apply })` from `@deepseek-ai/dsh-client-ui-action-cards/client` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/index.ts:13` |
| Slot `conversation.chat.turnTail` | rendered after a Turn's final answer, bound to the displayed `sessionId` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/mount.ts:48` |
| Slot `tool.call.toolview` key `propose_action` | the process row of a `propose_action` call | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/mount.ts:60` |
| `FoldedText`, handed to bodies as `Folded` | `<Folded text={…} expandLabel={…} collapseLabel={…} />` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:49` |

Kind plugins do not import a component to contribute a card: they call `ctx.actionCards.register({ action, locale, Body })` on the `ActionCardRegistry` provided at `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/mount.ts:39`; the rules of that call are in Invariants. The package's Host entry is an empty `apply` that registers nothing (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/index.ts:4`); the browser half loads only through the `dsh.client` declaration with `"platform": "web"` (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/package.json:32`).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | card placed below the answer | a `<section aria-label="{title}" data-action-card="{callId}">` renders for the Turn's proposal | `proposal.turn === turn && (found === undefined \|\| proposal.callId < found.callId)` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:73` | turn 3, `turn-tail` closing set, one proposal `{callId:'a', turn:3}` | default of the turn-tail; also gated by `B02`'s guard below; `cross: action-cards` owns the projection |
| `B02` | no card | the tail renders `null`: no region, no title, no brief | `proposal === undefined \|\| turn.end === undefined \|\| turn.data.get('turn-tail')?.closing == null` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:90` | turn 3 ended with `reason: {kind:'max-tokens'}` and no `turn-tail` closing | `closing` is written by the chat projection, not here: `cross: client-ui-chat` |
| `B03` | kind body renders | the registered component's own controls, status and footer appear instead of the fallback | `bodies.get(proposal.action)` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:103` | a card whose `action` matches a body registered by the recommendations plugin | default for a registered action; body receives `bind(body.locale)` (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:112`) |
| `B04` | dismiss-only fallback | title, folded brief and Not now only; no kind controls | `body === undefined` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:110` | `action: 'create_page'` after its browser plugin was disabled | the fallback still dismisses through the Host rule (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:134`) |
| `B05` | fallback status line | no status paragraph for an unnamed or absent phase | `decision === undefined \|\| !Object.hasOwn(NAMED_PHASES, decision.phase)` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:129` | decision `{phase:'finished'}` | `NAMED_PHASES` holds only `dismissed` and `replaced` (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:119`); those render as a `role="status"` word |
| `B06` | Not now offered | a ghost footer button appears and is disabled while the send is pending | `decision === undefined` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:146` | a freshly proposed card with no decision | a card with any decision hides the control entirely; `pending` toggles at `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:131`/`140` |
| `B07` | lost reply alert | `role="alert"` reads `Could not confirm the result. Reconnect and check the card before retrying.` | `result === undefined` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:135` | `act('dismiss')` resolves `undefined` after the socket dropped | a rejected promise reports the same text (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:137`) because a lost reply does not prove failure |
| `B08` | refusal alert | `role="alert"` reads `This action is unavailable. Check the plugin in Plugins.` | `result.status === 'refused' \|\| result.status === 'unconfirmed'` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:136` | Host answers `{status:'refused', reason:'unavailable'}` | `accepted` and `settled` clear the alert (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:132`); `cross: action-cards` owns the status union (`vendor/dsh-harness/packages/experimental/action-cards/src/types.ts:51`) |
| `B09` | folded brief | paragraph shows a ~260-width preview ending in `…` plus a Show more button | `width > FOLD_WIDTH` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:58` | 129 Han graphemes plus one emoji in the brief (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/tests/card.client.spec.tsx:126`) | `FOLD_WIDTH = 260` (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:41`); wide graphemes count 2 (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:57`); toggle flips `aria-expanded` (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:64`) |
| `B10` | full brief | the whole text renders in one paragraph and no toggle exists | `preview === undefined` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:63` | brief `Keep my task count visible.` | default of `FoldedText`; `expanded` keeps the full text after the toggle (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:63`) |
| `B11` | lost Remote result | the body's `act` resolves `undefined`, which the frame then reports as a lost reply | `result.ok` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/mount.ts:56` | Remote answers `{ok:false}` (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/tests/browser-plugin.client.spec.tsx:40`) | the wire result is unwrapped, never thrown: `cross: api-remotes` owns the envelope |
| `B12` | preparing row | row copy `Preparing a card`, spinner on, no expansion | `props.phase === 'preparing'` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/ProposeRow.tsx:14` | the call is streaming arguments, so `args.text('title')` is `''` | title comes from partial arguments (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/ProposeRow.tsx:30`) |
| `B13` | running row | row copy `Proposing`, spinner on | `props.phase === 'start'` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/ProposeRow.tsx:15` | a started `propose_action` call | `running` also covers preparing (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/ProposeRow.tsx:35`) |
| `B14` | interrupted row | row copy `Interrupted`; the call claims no card | `props.block.error?.code === 'interrupted'` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/ProposeRow.tsx:16` | the turn was stopped mid-call, so the result block carries `code:'interrupted'` | checked before `isError`, so an interrupted call never reads `Not shown` |
| `B15` | settled row | `Proposed` for a success, `Not shown` for a failure; only the failure row expands to the result text | `props.block.isError ? 'error' : 'ok'` | `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/ProposeRow.tsx:17` | a refused call with `isError: true` expands to `Error: Load skill test-skill first…` | default: a settled success, no expansion; the reason is gathered from text items only (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/ProposeRow.tsx:31`) |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin({ inject, apply })"])
  E2(["conversation.chat.turnTail"])
  E3(["tool.call.toolview propose_action"])
  E4(["Folded text expandLabel collapseLabel"])
  E5(["ActionCard frame"])
  E6(["FallbackBody"])

  E1 --> M1{"result.ok<br/>vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/mount.ts:56"}
  M1 -- "false" --> B11["B11 lost Remote result"]
  M1 -- "true" --> Z1(["act result passed to the body"])

  E2 --> T0{"proposal.turn === turn && (found === undefined \|\| proposal.callId < found.callId)<br/>vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:73"}
  T0 -- "no" --> B02["B02 no card"]
  T0 -- "yes" --> T1{"proposal === undefined \|\| turn.end === undefined \|\| turn.data.get('turn-tail')?.closing == null<br/>vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:90"}
  T1 -- "yes" --> B02
  T1 -- "no" --> B01["B01 card placed below the answer"]

  E5 --> T2{"bodies.get(proposal.action)<br/>vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:103"}
  T2 -- "present" --> B03["B03 kind body renders"]
  T2 -- "missing" --> B04["B04 dismiss-only fallback"]

  E6 --> T3{"decision === undefined \|\| !Object.hasOwn(NAMED_PHASES, decision.phase)<br/>vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:129"}
  T3 -- "yes" --> B05["B05 fallback status line"]
  T3 -- "no" --> Z2(["status word dismissed or replaced"])
  E6 --> T4{"decision === undefined<br/>vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:146"}
  T4 -- "yes" --> B06["B06 Not now offered"]
  T4 -- "no" --> Z3(["no footer control"])
  B06 --> T5{"result === undefined<br/>vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:135"}
  T5 -- "yes" --> B07["B07 lost reply alert"]
  T5 -- "no" --> T6{"result.status === 'refused' \|\| result.status === 'unconfirmed'<br/>vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:136"}
  T6 -- "yes" --> B08["B08 refusal alert"]
  T6 -- "no" --> Z4(["decision recorded, no alert"])

  E3 --> S0{"props.phase === 'preparing'<br/>vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/ProposeRow.tsx:14"}
  S0 -- "yes" --> B12["B12 preparing row"]
  S0 -- "no" --> S1{"props.phase === 'start'<br/>vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/ProposeRow.tsx:15"}
  S1 -- "yes" --> B13["B13 running row"]
  S1 -- "no" --> S2{"props.block.error?.code === 'interrupted'<br/>vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/ProposeRow.tsx:16"}
  S2 -- "yes" --> B14["B14 interrupted row"]
  S2 -- "no" --> S3{"props.block.isError ? 'error' : 'ok'<br/>vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/ProposeRow.tsx:17"}
  S3 -- "settled" --> B15["B15 settled row"]

  E4 --> F1{"width > FOLD_WIDTH<br/>vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:58"}
  F1 -- "yes" --> B09["B09 folded brief"]
  F1 -- "no" --> B10["B10 full brief"]
```

## Invariants and traps

- A second body for one action throws `action-cards: a body for "<action>" is already registered` from inside `ctx.effect`, so the contributing plugin's load fails instead of the later registration silently winning — enforced at `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/registry.ts:91`; the throw precedes the publish (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/registry.ts:92`), so a failed registration leaves the previous body live.
- The registry publishes a new `Map` identity on every registration and disposal, which is what the frame's `useBodies` subscription re-reads; mutating the map in place would make a card keep its fallback — enforced at `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/registry.ts:102`–`105`, disposal at `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/registry.ts:93`–`97`.
- The mount disposes the UI before the Remote, and a failed UI registration disposes both before rethrowing; reversing or dropping the disposes leaks the Remote and the `actionCards` service after a failed load — enforced at `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/mount.ts:42`–`43`.
- `inject = ['slots', 'locale', 'remote']` is declared for the loader (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/mount.ts:28`), and the UI registers inside `ctx.inject(['remote.actionCards'], …)` (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/mount.ts:41`): a missing Remote service yields no slot entries and no error at render time, only a plugin that never applies.
- The lowest-call-id tie-break compares `callId` strings (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:73`), so `'10'` sorts before `'9'`; the Host's one-card-per-turn rule is what keeps this from mattering, not this comparison.
- `decisionOf` reads decisions through `Object.hasOwn` (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:79`), so a call id such as `toString` reads no decision and still renders a dismissable card; the same care is needed in `NAMED_PHASES` (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:129`).
- `FoldedText` never measures layout and never alters the full text: the fold is a grapheme walk that weights CJK and fullwidth graphemes as two Latin widths (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:52`–`61`). A caller that needs the whole brief must read `proposal.brief`, because the collapsed DOM holds only the preview.
- The dictionaries are registered for exactly `{ en, zh, ja, es, fr, de, ru, pt }` (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/mount.ts:47`), and a body's `t` is `ctx.locale.bind(locale)` (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/mount.ts:53`): a body that declares a namespace this package does not own gets no copy, so new frame copy belongs in `vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/locales.ts` and all eight dictionaries at once.
- The frame's only automation contract is `data-action-card={callId}`, `data-action={action}` and `aria-label={title}` (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:113`); the row's is `data-tool="propose_action"` with `data-state` (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/ProposeRow.tsx:34`). Renaming either breaks the specs that resolve a card by region name.
- The fallback treats a rejected `act` as a lost reply, not a failure (`vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx:137`–`140`), because the durable decision arrives through replay; converting the catch into the `unavailable` alert would tell the user an action failed when it may have settled.

## Verify

```
sed -n '73p;90p;103p;110p;129p;135p;136p;146p' vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/Card.tsx
sed -n '14p;15p;16p;17p;31p' vendor/dsh-harness/packages/experimental/client-ui-action-cards/src/client/ProposeRow.tsx
# from the deepseek-harness repo root (this snapshot is vendored read-only)
pnpm exec vitest run packages/experimental/client-ui-action-cards/tests/card.client.spec.tsx
pnpm exec vitest run packages/experimental/client-ui-action-cards/tests
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point (source, tests and locale directories only; one `package.json`).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/client-ui-action-cards`
<!-- study:end -->
