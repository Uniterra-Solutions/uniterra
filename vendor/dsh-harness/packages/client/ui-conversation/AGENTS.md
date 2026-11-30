# ui-conversation

<!-- study:begin -->
## Scope

The browser half of the dsh GUI's conversation surface: it owns what a user's composer gesture turns into (a
plain message, a claimed slash command, an adjudication, a queued vs steered delivery, a stop) and it publishes
the two services other client plugins build on — `ctx.conversation` (session-scoped send/attach/cancel actions)
and `ctx.uiConversation` (the target-neutral Conversation assembly: event Definitions, views, groups, user-text
rules). It is deliberately React-free below `src/client/skeleton/`: `contract/` is the only shared API, the
domain directories never import a sibling domain, and `apply.ts` is the single cross-domain assembly point that
registers every slot contribution. Callers are the host UI composition (slots, shortcuts, settings, command UI)
and the end user through the composer, the view tabs, the queue dock and the stop gesture.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Composer submit gesture | type in the composer, then `Enter`, the Send button, or the accelerated chord (`Cmd`/`Ctrl`+`Enter`) | `vendor/dsh-harness/packages/client/ui-conversation/src/client/apply.ts:465` |
| Composer keyboard keymap | `KEY_ENTER_COMMAND` / paste on the Lexical draft surface | `vendor/dsh-harness/packages/client/ui-conversation/src/client/input/editor/keymap.ts:258` |
| Fixed `Escape` `Escape` stop | two `Escape` presses in the composer while a turn runs | `vendor/dsh-harness/packages/client/ui-conversation/src/client/stop-shortcut.ts:18` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | claimed command submit | the draft submits as the claimed command: a `begin-submit` effect carries `args` = draft text after the chip's token, phase `submitting`, editor stays read-only | `this.phase === 'claimed' && this.claim !== undefined` — true arm | `vendor/dsh-harness/packages/client/ui-conversation/src/client/input/machine.ts:141` | type `/goal` (or click the goal chip), then `ship it`, press `Enter` → the goal command runs with `args` `ship it` | cross: `ctx.commandUi`/`inputTriggers` own the claim and the args grammar |
| `B02` | slash draft adjudicated | nothing is sent on the keypress: an `adjudicate` effect fires, phase `adjudicating`, the composer is locked until the slash controller answers | `trimmed.startsWith('/')` — true arm | `vendor/dsh-harness/packages/client/ui-conversation/src/client/input/machine.ts:149` | `/help` typed by hand, `Enter` → the command menu's controller resolves it before any prompt goes out | |
| `B03` | plain message sent (default) | the message occupies the frozen slot, phase `sending`, Send shows a spinner and the editor is read-only until the Host accepts; a refusal returns the draft to editing unchanged | `this.phase === 'claimed' && this.claim !== undefined` false, `trimmed === '' && attachmentIds.length === 0 && ev.allowEmpty !== true` false, and `trimmed.startsWith('/')` false | `vendor/dsh-harness/packages/client/ui-conversation/src/client/input/machine.ts:153` | idle session, type `hello`, press `Enter` → one prompt, editor clears only after the sink settles | default |
| `B04` | accelerated Enter steers the queue | every still-pending queued message is steered into the running turn; no draft is consumed and no notice appears | `accelerated && g.canSteerQueue` — true arm | `vendor/dsh-harness/packages/client/ui-conversation/src/client/input/editor/view-binding.ts:145` | turn running, two queued messages, empty composer, `Cmd`+`Enter` → both rows move into the turn | needs `running` and `input.queue.length > 0` (`apply.ts`-injected gate, `skeleton/InputBar.tsx:173`) |
| `B05` | send held by a pending upload | a toast explains the first failed or still-uploading attachment; nothing is submitted and the draft is kept | `g.uploadsPending` — true arm | `vendor/dsh-harness/packages/client/ui-conversation/src/client/input/editor/view-binding.ts:149` | pick a large image, press `Enter` while its upload is `uploading` → "still uploading" toast, draft intact | the gate is `attachments.some(...status !== 'ready')` (`skeleton/InputBar.tsx:102`) |
| `B06` | delivery mode `queue` (default) | the message waits in the queue instead of interrupting the running turn | `!running \|\| !steeringAvailable` — true arm | `vendor/dsh-harness/packages/client/ui-conversation/src/client/input/submission-policy.ts:36` | idle agent, or a non-continuable subagent, plain `Enter` → the item appears in the queue dock | default; `DEFAULT_BUSY_ENTER_BEHAVIOR = 'queue'` (`vendor/dsh-harness/packages/client/ui-conversation/src/submission-settings.ts:18`) |
| `B07` | accelerated chord inverts the busy preference | with `busyEnter=queue` the accelerated chord steers, and with `busyEnter=steer` it queues | `gesture === 'enter'` false arm (`.../submission-policy.ts:37`) selecting `preferred === 'queue' ? 'steer' : 'queue'` — `'steer'` arm | `vendor/dsh-harness/packages/client/ui-conversation/src/client/input/submission-policy.ts:38` | default preference, running turn, `note this` + `Ctrl`+`Enter` → delivered mid-turn, not queued | the Send button always uses the `enter` gesture, so it never inverts |
| `B08` | empty draft ignored | the keypress produces no effect at all; nothing is sent, no notice, the editor keeps focus | `trimmed === '' && attachmentIds.length === 0 && ev.allowEmpty !== true` — true arm | `vendor/dsh-harness/packages/client/ui-conversation/src/client/input/machine.ts:147` | empty composer, no attachments, plain `Enter` → nothing happens, no spinner | `ev.allowEmpty` is the only door for empty input (retry, `input/hub.ts:230`) |
| `B09` | first Escape arms, no cancel | the press is consumed and remembered for `stopSequenceMs`; the turn keeps running and no Stop is issued | `first !== undefined && performance.now() <= first.deadline` — false arm (no earlier press, or the deadline passed) | `vendor/dsh-harness/packages/client/ui-conversation/src/client/stop-sequence.ts:41` | one `Escape` in the composer while a turn runs → visible nothing; a third press after the interval starts over | arms at `stop-sequence.ts:48`; a wrong region, modal, terminal or idle turn resets without arming (`stop-shortcut.ts:34`) |
| `B10` | second Escape cancels the turn | the live turn's scoped cancellation fires (same path as the Stop button, queue preserved) | `first !== undefined && performance.now() <= first.deadline && first.target.sessionId === target.sessionId && first.target.turn === target.turn && first.target.generation === target.generation && first.target.region === target.region` — true arm | `vendor/dsh-harness/packages/client/ui-conversation/src/client/stop-sequence.ts:41` | two `Escape` presses 300 ms apart inside the composer while a turn runs → turn cancelled | a rebind, turn advance, removed session or pending interaction invalidates the first press (`stop-shortcut.ts:47`) |

Excluded, so the difference between "no branch here" and "nobody looked" is visible: the file-intake arms that
turn a Desktop-picked file into a `@`-reference chip instead of an upload (`vendor/dsh-harness/packages/client/ui-conversation/src/client/apply.ts:522`)
and the attachment-readiness refusal in `ConversationController.sendSession`
(`vendor/dsh-harness/packages/client/ui-conversation/src/client/service.ts:249`) are undecided candidates for a
follow-up round, not "no branch". `ConversationNodeAssembler.dispatchInput`'s routed-vs-scanned match
(`vendor/dsh-harness/packages/client/ui-conversation/src/client/conversation/assembler.ts:567`) is a hot-path
optimization that no caller can observe, so it stays out of the table.

## Selection paths

```mermaid
flowchart TD
  E1(["composer submit: Enter / Send / Cmd-Ctrl+Enter<br/>vendor/dsh-harness/packages/client/ui-conversation/src/client/apply.ts:465"])
  E2(["Escape Escape in the composer<br/>vendor/dsh-harness/packages/client/ui-conversation/src/client/stop-shortcut.ts:18"])
  P3{"accelerated && g.canSteerQueue<br/>vendor/dsh-harness/packages/client/ui-conversation/src/client/input/editor/view-binding.ts:145"}
  P4{"g.uploadsPending<br/>vendor/dsh-harness/packages/client/ui-conversation/src/client/input/editor/view-binding.ts:149"}
  P1{"this.phase === 'claimed' && this.claim !== undefined<br/>vendor/dsh-harness/packages/client/ui-conversation/src/client/input/machine.ts:141"}
  P2{"trimmed.startsWith('/')<br/>vendor/dsh-harness/packages/client/ui-conversation/src/client/input/machine.ts:149"}
  P5{"!running #124;#124; !steeringAvailable<br/>vendor/dsh-harness/packages/client/ui-conversation/src/client/input/submission-policy.ts:36"}
  P6{"gesture === 'enter'<br/>vendor/dsh-harness/packages/client/ui-conversation/src/client/input/submission-policy.ts:37"}
  P0{"trimmed === '' && attachmentIds.length === 0 && ev.allowEmpty !== true<br/>vendor/dsh-harness/packages/client/ui-conversation/src/client/input/machine.ts:147"}
  P7{"first !== undefined && performance.now() &lt;= first.deadline<br/>vendor/dsh-harness/packages/client/ui-conversation/src/client/stop-sequence.ts:41"}
  B01["B01 claimed command"]
  B02["B02 slash adjudicated"]
  B03["B03 plain message sent (default)"]
  B04["B04 accelerated Enter steers queue"]
  B05["B05 send held by pending upload"]
  B06["B06 mode queue (default)"]
  B07["B07 chord inverts preference"]
  B08["B08 empty draft ignored"]
  B09["B09 first Escape arms, no cancel"]
  B10["B10 second Escape cancels"]
  E1 --> P3
  P3 -- "yes" --> B04
  P3 -- "no" --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  P6 -- "yes" --> P0
  P6 -- "no" --> B07
  P0 -- "yes" --> B08
  P0 -- "no" --> B03
  E2 --> P7
  P7 -- "identity matches" --> B10
  P7 -- "otherwise" --> B09
```

## Invariants and traps

- One frozen in-flight attempt per Session input: a second `enter` during `adjudicating`/`submitting`/`sending`
  returns no effects, and the draft is cleared only by `commit-draft` after the sink settles — enforced at
  `vendor/dsh-harness/packages/client/ui-conversation/src/client/input/machine.ts:139` and
  `vendor/dsh-harness/packages/client/ui-conversation/src/client/input/machine.ts:211`.
- The claim follows the document's leading command chip only outside a transaction; deleting or displacing the
  chip releases it, and busy phases refuse claim updates — enforced at
  `vendor/dsh-harness/packages/client/ui-conversation/src/client/input/machine.ts:100`.
- The stop sequence is keyed to binding generation, turn number and focus region, so a rebind or a turn advance
  silently discards an armed first press — enforced at
  `vendor/dsh-harness/packages/client/ui-conversation/src/client/stop-sequence.ts:42`.
- `resolveSubmitMode` never returns `steer` when the transport cannot steer, whatever the stored preference says —
  enforced at `vendor/dsh-harness/packages/client/ui-conversation/src/client/input/submission-policy.ts:36`.
- The composer-bar inject returns stable absent sources (`ABSENT_NOTICES`, `ABSENT_FILE_UPLOADS`, …) instead of
  fresh literals while no Session is current, so the renderer's observable-hook cache and hook order survive
  current-Session transitions — enforced at
  `vendor/dsh-harness/packages/client/ui-conversation/src/client/apply.ts:79`.
- Every product string goes through the `conversation` locale namespace (`ctx.locale.bind(NS)`), never literal
  copy in a component — `vendor/dsh-harness/packages/client/ui-conversation/src/client/apply.ts:190`; the gate
  that rejects hardcoded copy lives outside this unit (`pnpm run verify-client-ui-i18n`).
- A new empty-draft gesture must pass `allowEmpty` through `submit(..., allowEmpty)` or the machine's empty guard
  swallows it — `vendor/dsh-harness/packages/client/ui-conversation/src/client/input/facade.ts:402` with the
  guard at `.../machine.ts:147`.

## Verify

```
pnpm run test:gui                                  # vitest run packages/client packages/host
pnpm vitest run packages/client/ui-conversation     # this unit's 60+ specs under tests/
pnpm run typecheck
```

Visible-output changes additionally need `DSH_SNAPSHOT=replay pnpm run test:web`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/` holds this unit's specs, not a
separate unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-conversation`
<!-- study:end -->
