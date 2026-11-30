# @deepseek-ai/dsh-client-ui-approval

<!-- study:begin -->
## Scope

This package is the browser approval surface. It consumes the Agent-scoped `approval/request` Remote Event waterfall, publishes each request as one answerable pending interaction, takes over the conversation composer with a decision card (Enter = allow once, Escape = reject), optionally renders a tool-owned correlated-detail region, and returns exactly one of `'allowed-once'` or `'rejected'` to the waiting Host caller — or hands the request to the next waterfall listener when it cannot answer. It also owns the `approval` copy namespace in eight locales and the fixed Enter/Esc shortcut references. The Node half (`vendor/dsh-harness/packages/client/ui-approval/src/index.ts:4`) is inert, so the package is identical on the Host face and behaviour lives only in the `/client` entry.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Remote Event `approval/request` | `ctx.remote.$on('approval/request', function (request, next) { ... })`; the Host listener receives the decision, or whatever `next()` returns | `vendor/dsh-harness/packages/client/ui-approval/src/client/index.ts:107` |
| Composer slot `conversation.composer` | `ctx.slots.inject('conversation.composer', () => ctx.slots.register({ name, priority: 1, select, locale, inject }, ApprovalPanel))` | `vendor/dsh-harness/packages/client/ui-approval/src/client/index.ts:97` |
| Factory slot `conversation.approval.card` | `ctx.slots.registerFactory({ name: 'conversation.approval.card', scope: 'session', children: { 'conversation.approval.detail': { kind: 'single', scope: 'session' } } }, ApprovalCard)`; rendered by this plugin from the panel and reusable by application-consent callers | `vendor/dsh-harness/packages/client/ui-approval/src/client/index.ts:93` |
| Child slot `conversation.approval.detail` | another plugin registers `{ kind: 'single', scope: 'session', owner: ApprovalDetailOwnerProps }`; this card renders it | `vendor/dsh-harness/packages/client/ui-approval/src/client/contract/slots.ts:47` |
| Shortcut commands `approval.allow` / `approval.reject` | `scope.shortcuts.registerFixed({ id: 'approval.allow', keys: ['Enter'], bindings: [{ code: 'Enter', modifiers: [] }], group: 'approval' }, ...)` | `vendor/dsh-harness/packages/client/ui-approval/src/client/index.ts:83` |
| `PendingApproval` lifecycle | `new PendingApproval(sessionId, request)` then `answer('allowed-once' \| 'rejected')`, `delegate()`, `abort(reason)`, `answerable`, `result`, `isDelegation(reason)` | `vendor/dsh-harness/packages/client/ui-approval/src/client/contract/slots.ts:84` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | unscoped request delegates | no card is published and no pending interaction appears; the listener returns whatever the next waterfall listener decides | `if (sessionId === undefined) return next()` — guard taken | `vendor/dsh-harness/packages/client/ui-approval/src/client/index.ts:46` | an `approval/request` whose owner context is not attached to a Session (`ctx.sessions.scopeOf(owner)` is `undefined`) | cross: scope ownership is `api/session-controller` |
| `B02` | scoped request is presented and answered | the card appears in that session's composer, and the listener returns `'allowed-once'` or `'rejected'` to the waiting Host caller | `if (sessionId === undefined) return next()` — the other arm (scope resolved) | `vendor/dsh-harness/packages/client/ui-approval/src/client/index.ts:46` | a tool approval in a normal session, user clicks Allow once | default for the waterfall listener |
| `B03` | interaction domain unloads → delegate | the displayed card disappears and the Host request falls through to the next listener instead of being answered | `if (pending.isDelegation(error)) return await next()` | `vendor/dsh-harness/packages/client/ui-approval/src/client/index.ts:65` | disposing the `uiSession` interaction domain while a card is visible | delegation is an identity check on a private `Symbol` (`contract/slots.ts:104`) |
| `B04` | Host cancellation rejects | `pending.result` rejects with the signal's reason, `answerable` becomes `false`, and a later click/keypress does nothing | `if (request.signal.aborted) onAbort()` | `vendor/dsh-harness/packages/client/ui-approval/src/client/contract/slots.ts:133` | Host withdraws the ask after the card mounted (AbortSignal already aborted) | late abort is handled by the `abort` listener at `contract/slots.ts:128` |
| `B05` | composer takeover | the approval panel replaces the normal composer for that session while the request is pending | `pendingInteraction instanceof PendingApproval ? pendingInteraction : null` — the `pendingInteraction` arm | `vendor/dsh-harness/packages/client/ui-approval/src/client/index.ts:101` | pending approval published with `priority: 1` | `instanceof` is module identity; a second copy of the class never matches |
| `B06` | normal composer | the user sees the ordinary composer; no approval UI | `pendingInteraction instanceof PendingApproval ? pendingInteraction : null` — the `: null` arm | `vendor/dsh-harness/packages/client/ui-approval/src/client/index.ts:101` | no pending interaction, or a `questions` interaction instead | default for the composer entry point |
| `B07` | requester-localized title | the card title is the request's copy resolved in the active UI language; `reason` stays untouched for the audit record | `approval.displayReason === undefined ? approval.reason : props.resolveReason(approval.displayReason)` — the `props.resolveReason(...)` arm | `vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalPanel.tsx:11` | request carries `displayReason: { en: 'Read .env', zh: '读取 .env' }`, UI is Chinese, title renders `读取 .env` | resolution is `ctx.locale.resolveText` (`client/index.ts:104`) |
| `B08` | raw reason or escalation copy | title is the request's own `reason` text; when neither field exists it is `Tool {toolName} requests privileged execution` | `reason ?? props.t('escalation', { toolName: approval.toolName })` — left arm = `reason`, right arm = escalation copy | `vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalPanel.tsx:14` | request with `reason: 'write outside workspace'` and no `displayReason` | default for the card's title; `escalation` copy lives in `locale/*` |
| `B09` | correlated tool detail | the card body gains a `conversation.approval.detail` region owned by the tool plugin, receiving `{ callId }` | `props.callId === undefined ? null : props.renderSlot('conversation.approval.detail', { callId: props.callId })` — the `renderSlot` arm | `vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalCard.tsx:20` | approval for a shell tool whose plugin registered a detail renderer | the `null` arm renders no detail region at all |
| `B10` | warning tag and popover | a warning `Tag` is rendered; hover, keyboard focus or tap opens a nonmodal dialog card and never answers the request | `{warning !== undefined && <ApprovalWarning warning={warning} />}` | `vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalCard.tsx:74` | card input with `warning: { label: 'Risky', title: '…', detail: 'p1\n\np2' }` | paragraphs split on `\n\n` (`ApprovalWarning.tsx:93`); suppressed behind a modal (`ApprovalWarning.tsx:32`) |
| `B11` | always-allow offered | a third primary button `Always allow` appears and the allow-once button drops to `outline` | `variant={onAlways === undefined ? 'primary' : 'outline'}` — the `'outline'` arm, with the extra button at `ApprovalCard.tsx:86` | `vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalCard.tsx:83` | application-consent card passing `onAlways` to persist a grant | Enter in the detail region still grants the limited scope only (README) |
| `B12` | allow-once only (two buttons) | no `Always allow` button; the allow button is `primary` and its label is `allowLabel ?? t('allowOnce')` | `variant={onAlways === undefined ? 'primary' : 'outline'}` — the `'primary'` arm | `vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalCard.tsx:83` | tool approval rendered with only `onAllow` / `onReject` | default card; also the shape when `callId` and `warning` are absent |
| `B13` | one-answer lock | the click/keypress is ignored, buttons become `disabled` and the root gets `aria-busy="true"`; a second answer never reaches the Host | `if (waiting.current \|\| !canAnswer()) return` | `vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalCard.tsx:31` | double-click Allow once while the answer write is in flight | a failed write re-arms only if still active and answerable (`ApprovalCard.tsx:35`) |
| `B14` | keyboard decision | Enter grants the limited scope, Escape rejects, and the key is consumed so no editable shortcut fires | `if (event.key !== 'Enter' && event.key !== 'Escape') return` — fall-through, dispatch at `ApprovalCard.tsx:51` | `vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalCard.tsx:44` | focus the detail region and press Escape | yields to inputs/contenteditable (`:43`), nested buttons on Enter (`:45`), modifiers (`:46`), repeats and IME (`:50`) |
| `B15` | fixed shortcut references | `approval.allow` (Enter) and `approval.reject` (Esc) are listed in the shortcut reference group `approval`, and the mounted plugin reserves both keys | `ctx.inject(['shortcuts'], (scope) => {` — shortcuts service present | `vendor/dsh-harness/packages/client/ui-approval/src/client/index.ts:81` | web profile with the shortcuts service; the help surface shows Allow / Reject | without the service the fiber waits and neither reference nor reservation exists; registration at `client/index.ts:83` |

## Selection paths

```mermaid
flowchart TD
  E1(["approval/request (Remote waterfall)"])
  P1{"if (sessionId === undefined) return next()<br/>vendor/dsh-harness/packages/client/ui-approval/src/client/index.ts:46"}
  P2{"if (request.signal.aborted) onAbort()<br/>vendor/dsh-harness/packages/client/ui-approval/src/client/contract/slots.ts:133"}
  P3{"if (pending.isDelegation(error)) return await next()<br/>vendor/dsh-harness/packages/client/ui-approval/src/client/index.ts:65"}
  E1 --> P1
  P1 -- "taken" --> B01["B01 unscoped request delegates"]
  P1 -- "other arm: scope resolved" --> P2
  P2 -- "true" --> B04["B04 Host cancellation rejects"]
  P2 -- "false: still answerable" --> P3
  P3 -- "true" --> B03["B03 interaction domain unloads"]
  P3 -- "false: user answered" --> B02["B02 scoped request is answered (default)"]

  E2(["conversation.composer select"])
  P4{"pendingInteraction instanceof PendingApproval ? pendingInteraction : null<br/>vendor/dsh-harness/packages/client/ui-approval/src/client/index.ts:101"}
  E2 --> P4
  P4 -- "pendingInteraction arm" --> B05["B05 composer takeover"]
  P4 -- "null arm" --> B06["B06 normal composer (default)"]

  E3(["conversation.approval.card render"])
  P5{"approval.displayReason === undefined ? approval.reason : props.resolveReason(approval.displayReason)<br/>vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalPanel.tsx:11"}
  P6{"reason ?? props.t('escalation', { toolName: approval.toolName })<br/>vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalPanel.tsx:14"}
  E3 --> P5
  P5 -- "props.resolveReason arm" --> B07["B07 requester-localized title"]
  P5 -- "approval.reason arm" --> P6
  P6 -- "reason ?? escalation" --> B08["B08 raw reason or escalation copy (default)"]

  P7{"props.callId === undefined ? null : props.renderSlot('conversation.approval.detail', …)<br/>vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalCard.tsx:20"}
  E3 --> P7
  P7 -- "renderSlot arm" --> B09["B09 correlated tool detail"]

  P8{"warning !== undefined<br/>vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalCard.tsx:74"}
  E3 --> P8
  P8 -- "defined" --> B10["B10 warning tag and popover"]
  P8 -- "undefined" --> B12["B12 allow-once only (default card)"]

  P9{"onAlways === undefined ? 'primary' : 'outline'<br/>vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalCard.tsx:83"}
  E3 --> P9
  P9 -- "'outline' arm" --> B11["B11 always-allow offered"]
  P9 -- "'primary' arm" --> B12

  P10{"if (waiting.current || !canAnswer()) return<br/>vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalCard.tsx:31"}
  E3 --> P10
  P10 -- "taken" --> B13["B13 one-answer lock"]

  P11{"if (event.key !== 'Enter' && event.key !== 'Escape') return<br/>vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalCard.tsx:44"}
  E3 --> P11
  P11 -- "fall-through" --> B14["B14 keyboard decision"]

  E4(["shortcuts.registerFixed"])
  P12{"ctx.inject(['shortcuts'], …)<br/>vendor/dsh-harness/packages/client/ui-approval/src/client/index.ts:81"}
  E4 --> P12
  P12 -- "service present" --> B15["B15 fixed shortcut references"]
```

## Invariants and traps

- **Delegation is identity, not message.** `delegate()` rejects with a private `Symbol` (`vendor/dsh-harness/packages/client/ui-approval/src/client/contract/slots.ts:104`) and `isDelegation` compares that exact value (`contract/slots.ts:165`). Replacing it with an `Error` whose message is matched would silently convert a delegated request into a failed one (the `throw error` arm at `client/index.ts:66`).
- **Settlement is one-shot.** `finish()` throws when already settled (`contract/slots.ts:179`); `delegate()` and `abort()` return silently when settled (`contract/slots.ts:156`, `contract/slots.ts:174`); the abort listener is attached `{ once: true }` and removed on settlement (`contract/slots.ts:132`, `contract/slots.ts:181`). A second `answer()` therefore returns a rejected promise, not a second Host answer.
- **The pending interaction is always removed.** `remove()` and `completed.resolve()` run in `finally` (`client/index.ts:68`–`client/index.ts:70`), so a throwing answer cannot leave the card mounted or the `uiSession` settlement callback waiting.
- **Card identity is the request key.** `<ApprovalFlow key={props.requestKey} …>` (`vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalCard.tsx:15`) resets `answered`/`waiting` per request; reusing a key across requests keeps a stale lock. The key is minted from a module counter (`contract/slots.ts:78`, `contract/slots.ts:114`).
- **The card must be declared with its child.** `children` is declaration plus authorization (`client/index.ts:95`, mirrored in the `SlotFactoryMap` augmentation at `contract/slots.ts:41`); rendering `conversation.approval.detail` without it fails at load.
- **Optional request fields are omitted, not set to `undefined`.** `answerApproval` spreads each field conditionally (`client/index.ts:48`–`client/index.ts:55`) and the panel forwards `callId` the same way (`ApprovalPanel.tsx:15`); the `undefined` checks at `ApprovalCard.tsx:20` and `ApprovalPanel.tsx:11` depend on that.
- **Keyboard ownership is guarded three deep.** Focus must be inside the card (`ApprovalCard.tsx:42`), Enter on a nested button/link keeps its native action (`ApprovalCard.tsx:45`), and repeats/IME/`keyCode === 229` are ignored (`ApprovalCard.tsx:50`); the warning popover re-implements its own Escape/`isBehindModal` guards (`ApprovalWarning.tsx:58`).
- **The warning popover never answers.** Its dismiss paths only `setOpen(false)` (`vendor/dsh-harness/packages/client/ui-approval/src/client/ApprovalWarning.tsx:52`, `:65`); nothing there calls `onReject`.
- **Every registration is an effect.** Locale (`client/index.ts:80`), both shortcuts (`client/index.ts:83`, `:86`), the factory and the composer contribution all dispose with the plugin fiber; the fixed shortcut entries are re-registered on the shortcuts scope, not the root scope.
- **Adding a locale key touches eight dictionaries.** `zh` is the key-set source of truth and each other dictionary is checked against it (`vendor/dsh-harness/packages/client/ui-approval/src/client/locales.ts:4`, `:18`).
- **No model-visible surface exists here.** The package registers nothing a model reads (README "Model Experience: None"); approval decision effects on the model belong to the Host/interaction packages.

## Verify

```
pnpm run test:gui                    # client + host GUI suites, no browser or server
pnpm vitest run packages/client/ui-approval/tests/ui-approval.client.spec.tsx   # this unit only
pnpm run test:coverage               # per-file 100% gate that includes this package
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/contract/` holds only the slot/type contract and the `PendingApproval` class, both cited above.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-approval`
<!-- study:end -->
