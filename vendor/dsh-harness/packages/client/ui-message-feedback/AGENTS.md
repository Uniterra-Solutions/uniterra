# ui-message-feedback

<!-- study:begin -->
## Scope

The Web feedback surface: one Like/Dislike pair in every finalized assistant message's action strip, one feedback dialog plus its acknowledgement and failure toasts per Session, and a `/feedback` decoration that opens that dialog from the composer. The unit owns the browser-side object layer over two Host Remotes (`messageFeedback` per message, `sessionFeedback` per Session), the compare-and-set bookkeeping that keeps a rating row honest across windows, and the two locale dictionaries. What the user gets: a visible recorded rating (filled glyph, pressed state), a dialog that only writes on Submit, and a printed acknowledgement or failure; the Host owns the sidecars and the failure codes.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Slot entry `conversation.chat.assistant-actions` / id `feedback` | mounting this plugin next to `ui-conversation` puts the pair in each closing assistant message's action row | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/index.ts:98` |
| Slot entry `conversation.input.overlay` / id `feedback-dialog` | one Modal and at most one toast per Session, portalled to `document.body` | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/index.ts:115` |
| Command decoration `/feedback` | composer menu pick, or a bare `/feedback` typed and sent with no text | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/index.ts:135` |
| Service `ctx.feedbackUi.openSession(sessionId)` | another plugin opens the Session draft without recording | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/index.ts:85` |
| Event `connection/reset` | client reconnect (socket dropped and re-established) | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/index.ts:92` |
| Node plugin `apply()` | Loader lists the package in `cordis.yml` — empty body, registration shim only | `vendor/dsh-harness/packages/client/ui-message-feedback/src/index.ts:9` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | hidden without put access | the pair is not rendered at all — the action row shows copy and branch only | `props.useAccess('messageFeedback/put')` (ternary condition; `false` arm renders `null`) | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/MessageFeedbackActions.tsx:27` | a read-only Peer opens a Session: no thumbs anywhere in the transcript | default of the strip entry; the `/feedback` command has no such check (`vendor/dsh-harness/packages/client/ui-message-feedback/src/client/index.ts:138`), the Host refuses instead |
| `B02` | dialog on a fresh rating | clicking a rating that is not the recorded one opens the dialog with an empty draft targeting that rating; nothing is written until Submit | `!loaded.ok \|\| current(messageId)?.rating !== nextRating` (true arm) | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/MessageFeedbackActions.tsx:63` | Like on a message with no stored rating → dialog opens for `positive`, both chips and the textarea empty | the click resolves `ensure()` first, so a cold row still compares against the stored judgment; both buttons go `disabled` while this is pending |
| `B03` | retract on the recorded rating | clicking the rating already recorded deletes it: glyph returns to outline, tooltip back to the unrated label, `aria-pressed` false | `observed?.rating === rating` (true arm) | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/controller.ts:183` | a `positive` rating, click Like again → `remote.delete` with `ifVersion: observed.version`, row clears | a click whose observed item changed since render resolves `OK` without a delete — the serialized recheck is why a stale retraction cannot record a bare rating |
| `B04` | retract failure copy | `version-conflict` prints "This feedback changed elsewhere; the latest state is shown"; every other code prints "Could not save feedback" beside the pair | `result.error.code === 'version-conflict' ? t('error.conflict') : t('error.generic')` (either arm) | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/MessageFeedbackActions.tsx:52` | delete rejected with `version-conflict` while another window re-rated → conflict line in the row, row already reconciled by `B09` | codes are Host-owned: `cross: packages/feedback/message-feedback`; `describe` passes an unknown code through raw (`vendor/dsh-harness/packages/client/ui-message-feedback/src/client/controller.ts:71`) |
| `B05` | load-failure notice | "Could not load feedback" appears as a `role="status"` span beside the pair; a later per-action failure replaces it | `failure === null && loadFailed` | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/MessageFeedbackActions.tsx:114` | first hover on a cold Session whose `list` rejects → notice appears, buttons stay clickable and retry through `ensure` | `loadFailed` is `view.status === 'error'` (`MessageFeedbackActions.tsx:34`), published by `B10` |
| `B06` | dialog target dispatch | one form writes two different Host sidecars: a `message` target records the rating via `messageFeedback.put`, a `session` target records a remark via `sessionFeedback.record` | `target.kind === 'message'` (true arm = message target; the `false` arm is the session target) | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/surface.ts:28` | Feedback from the composer menu submits `{ kind: 'session' }`; a Like submits `{ kind: 'message', rating: 'positive' }` with the same chips and text | default arm: `/feedback` and `feedbackUi.openSession` both open `{ kind: 'session' }` (`index.ts:86`); the Session path is the one that has no per-message version |
| `B07` | session record failure source | a carrier failure surfaces the Host's own `code` and `message`; a business failure surfaces `describe(code)` — the toast wording differs | `if (!carried.ok)` (true arm = carrier; `false` arm = business, `describe(carried.value.error.code)`) | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/surface.ts:36` | `sessionFeedback.record` rejected at the wire → toast shows the carrier message; a business `note-too-large` → "The description is too long; shorten it and submit again" | business codes owned by `cross: packages/feedback/command-feedback`; the toast itself is rendered by `B12`/`B13` copy mapping at `FeedbackDialog.tsx:61` |
| `B08` | loaded Session does not re-read | a second click or submission on an already-loaded Session issues no `list`; the mutation compares against the cached version | `this.view.status === 'ready'` | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/controller.ts:119` | Like on two different messages in one Session → exactly one `messageFeedback.list`, then two `put`s | an `error` view is retryable: `ensure` falls through to `refresh` (`controller.ts:120`), which collapses concurrent callers on `loadPromise` (`controller.ts:134`) |
| `B09` | conflict reconciles from the reply | a `version-conflict` reply does not refetch: the reply's authoritative `current` item is committed, so the row shows the newest stored rating and the call still returns the failure | `result.error.code === 'version-conflict'` | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/controller.ts:210` | another window rates the message `negative` while this one submits `positive` → row renders `negative` and the dialog/toast reports the conflict | put (`:210`) and delete (`:230`) both reconcile; `current: null` removes the entry, so a remotely retracted rating clears here too |
| `B10` | failed load publishes `error` | the view becomes `{ status: 'error', items: <previous items>, error: ... }`, so the strip shows `B05` and previously loaded ratings survive | `if (!carried.ok)` (true arm; the business arm is `if (!result.ok)`) | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/controller.ts:244` | a reconnect `resync` whose `list` fails → notice appears but the filled glyphs are unchanged | carrier message kept verbatim (`:245`), business code mapped through `describe` (`:250`); the write that caused it still returns a failure, so the dialog stays open |
| `B11` | overlay silent while closed | the slot entry contributes no visible DOM, only the hidden `[data-composer-card]` probe, until a target is open | `state.target !== null` (false arm = closed) | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/FeedbackDialog.tsx:87` | a Session with nothing opened: overlay renders `<span hidden />` and nothing else | default of the overlay entry; `open`/`dismiss` only set the target and bump the generation (`vendor/dsh-harness/packages/client/ui-message-feedback/src/client/dialog.ts:62`) |
| `B12` | successful submission acknowledges | the acknowledgement toast is raised, and the dialog closes only if its draft is still the one on screen | `if (result.ok) {` | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/dialog.ts:99` | submit a Session remark, then open a Like dialog and submit before the first settles → two toasts, only the current draft closes | the close is gated by `generation === this.generation` (`dialog.ts:102`), bumped by every open/dismiss/dispose; the remark is recorded for whichever draft was submitted |
| `B13` | late failure is dropped | a submission that fails after its draft was replaced or closed repaints nothing: no failure toast, the newer draft keeps its own state | `generation !== this.generation` | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/dialog.ts:106` | submit, dismiss, reopen, then the first submission rejects → the reopened draft shows no error | the same-generation arm sets `submitting: false, failure: code, toast: 0` (`dialog.ts:107`); `dismissFailure` clears the code without closing the draft |
| `B14` | reconnect re-reads warm Sessions only | a Session whose feedback was loaded, loading or errored is re-read through the serialized `resync`; a cold Session issues nothing | `feedback.getSnapshot().status !== 'cold'` (false arm = cold, skipped) | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/index.ts:94` | hover a row (status `ready`) then drop and restore the socket → one `list` queued behind mutation tail; untouched Sessions stay silent | default row: cold → no read; `resync` passes `{ seed: false }` (`controller.ts:149`) so the serialized operation *is* the read and cannot be short-circuited by `B08` |
| `B15` | `/feedback` always listed | the command is enabled for every Session; a bare invocation opens the session dialog client-side and records nothing until Submit | `available: () => true` | `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/index.ts:138` | type `/feedback` and send with no text → dialog opens for the Session; `/feedback <text>` keeps the Host command and its acknowledgement row | the decoration registers only under `ctx.inject(['commandUi'])` (`index.ts:135`); no Client access check (compare `B01`), the Host refuses a submission without access |

## Selection paths

```mermaid
flowchart TD
  E1(["mount plugin → Like/Dislike in conversation.chat.assistant-actions"])
  P1{"props.useAccess('messageFeedback/put')<br/>vendor/dsh-harness/packages/client/ui-message-feedback/src/client/MessageFeedbackActions.tsx:27"}
  P2{"!loaded.ok || current(messageId)?.rating !== nextRating<br/>vendor/dsh-harness/packages/client/ui-message-feedback/src/client/MessageFeedbackActions.tsx:63"}
  P4{"failure === null && loadFailed<br/>vendor/dsh-harness/packages/client/ui-message-feedback/src/client/MessageFeedbackActions.tsx:114"}
  P3{"result.error.code === 'version-conflict' ? t('error.conflict') : t('error.generic')<br/>vendor/dsh-harness/packages/client/ui-message-feedback/src/client/MessageFeedbackActions.tsx:52"}
  B01["B01 hidden without put access"]
  B02["B02 dialog opens for the clicked rating"]
  B03["B03 recorded rating retracted, glyph back to outline"]
  B04["B04 conflict vs generic failure copy"]
  B05["B05 load-failure notice beside the pair"]
  R1["retract(messageId, nextRating) serialized on the mutation tail"]
  R2["no notice"]
  E1 --> P1
  E1 --> P4
  P1 -- "false" --> B01
  P1 -- "true" --> P2
  P2 -- "true" --> B02
  P2 -- "false" --> B03
  P2 -- "false" --> R1
  R1 --> P3
  P3 -- "either arm" --> B04
  P4 -- "true" --> B05
  P4 -- "false" --> R2
```

```mermaid
flowchart TD
  E2(["dialog opened: a rating click (B02), feedbackUi.openSession(), or bare /feedback"])
  P6{"target.kind === 'message'<br/>vendor/dsh-harness/packages/client/ui-message-feedback/src/client/surface.ts:28"}
  P8{"if (!carried.ok)<br/>vendor/dsh-harness/packages/client/ui-message-feedback/src/client/surface.ts:36"}
  P11{"state.target !== null<br/>vendor/dsh-harness/packages/client/ui-message-feedback/src/client/FeedbackDialog.tsx:87"}
  P12{"if (result.ok)<br/>vendor/dsh-harness/packages/client/ui-message-feedback/src/client/dialog.ts:99"}
  P13{"generation !== this.generation<br/>vendor/dsh-harness/packages/client/ui-message-feedback/src/client/dialog.ts:106"}
  E3(["Submit in the dialog, message target"])
  P9{"result.error.code === 'version-conflict'<br/>vendor/dsh-harness/packages/client/ui-message-feedback/src/client/controller.ts:210"}
  E4(["first hover or focus on a rating button → ensure()"])
  P7{"this.view.status === 'ready'<br/>vendor/dsh-harness/packages/client/ui-message-feedback/src/client/controller.ts:119"}
  P10{"if (!carried.ok)<br/>vendor/dsh-harness/packages/client/ui-message-feedback/src/client/controller.ts:244"}
  E5(["connection/reset after a reconnect"])
  P14{"feedback.getSnapshot().status !== 'cold'<br/>vendor/dsh-harness/packages/client/ui-message-feedback/src/client/index.ts:94"}
  E6(["/feedback picked from the composer menu"])
  P15{"available: () => true<br/>vendor/dsh-harness/packages/client/ui-message-feedback/src/client/index.ts:138"}
  B06["B06 message target → messageFeedback.put"]
  B07["B07 carrier message vs describe(code)"]
  B08["B08 no second list read, cached version compared"]
  B09["B09 authoritative item committed from the reply"]
  B10["B10 status error, previous items kept"]
  B11["B11 overlay silent while closed"]
  B12["B12 toast raised, own draft closes"]
  B13["B13 late failure dropped"]
  B14["B14 warm Sessions re-read, cold ones silent"]
  B15["B15 command always available"]
  R6["recordSession(entry) — the default session target"]
  R7["ok:true → acknowledgement toast"]
  R8["fail(code) → failure toast, draft stays open"]
  R9["refresh() → list()"]
  R10["status ready, items seeded"]
  R11["failure toast for the current draft"]
  R12["cold Session stays cold"]
  R13["dialog.open({ kind: 'session' })"]
  E2 --> P6
  E2 --> P11
  P6 -- "true" --> B06
  P6 -- "false" --> R6
  R6 --> P8
  P8 -- "either arm" --> B07
  P8 -- "carried ok and value ok" --> R7
  P11 -- "false" --> B11
  P11 -- "true" --> P12
  P12 -- "true" --> B12
  P12 -- "false" --> P13
  P13 -- "true" --> B13
  P13 -- "false" --> R11
  E3 --> P9
  P9 -- "true" --> B09
  P9 -- "false" --> R8
  E4 --> P7
  P7 -- "true" --> B08
  P7 -- "false" --> R9
  R9 --> P10
  P10 -- "either arm" --> B10
  P10 -- "ok" --> R10
  E5 --> P14
  P14 -- "true" --> B14
  P14 -- "false" --> R12
  E6 --> P15
  P15 -- "true" --> B15
  B15 --> R13
```

## Invariants and traps

- One `FeedbackSurface` per Session, created lazily and never evicted until the plugin unloads; the `surfaces` map is the only holder of dialog identity, so two entries in one Session never disagree — `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/index.ts:71`, disposed at `:80`.
- A client bundle may not import a Host package's values, so the category taxonomy is restated as a complete `satisfies Record<FeedbackCategory, true>` record — `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/FeedbackDialog.tsx:23`. Adding a Host category breaks the client build on purpose; do not "fix" it with a cast.
- Every mutation is serialized on `operationTail`, and the unserialized list read (`refresh`) must never be used for a reconnect: its reply can land after a newer mutation's reply and resurrect the replaced version — comment at `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/controller.ts:126`, `resync` exists for that reason (`:146`).
- The Host owns compare-and-set: every write carries `ifVersion: observed?.version ?? null` (`controller.ts:202`) or `ifVersion: observed.version` (`:222`). Sending the wrong version yields `version-conflict`, never a merge; only `B09`'s commit of `result.error.current` makes the client catch up.
- View immutability is by discipline, not by `Object.freeze`: a frozen Map still mutates through `set`/`delete`, so `publish` hands over a freshly built `Map` each time and the class keeps no mutable reference — `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/controller.ts:40`, `:294`.
- Subscriber failures are contained at the observable boundary (`try`/`catch` + `console.error`), so one plugin's throwing `useSyncExternalStore` listener cannot break the strip — `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/controller.ts:301`.
- `dismissToast(seq)` only clears the sequence the view finished showing; a newer toast survives a stale fade callback — `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/dialog.ts:128`.
- The toast retires with the entry that showed it (`useEffect` cleanup calls `dismissToast`), so returning to a Session must not replay it — `vendor/dsh-harness/packages/client/ui-message-feedback/src/client/FeedbackDialog.tsx:59`.
- The dialog submit function is injected once in the constructor and closes over one `sessionId`; a surface reused across Sessions would write to the wrong sidecar — not enforced, the map key is the only guard (`vendor/dsh-harness/packages/client/ui-message-feedback/src/client/surface.ts:26`).
- Failure codes are Host-owned strings; `describe` returns the raw code for anything unmapped (`controller.ts:71`), so an unknown code reaches the UI verbatim rather than being swallowed.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/client/ui-message-feedback/tests
```

The suite is the jsdom lane (per-file `@vitest-environment` pragma in `tests/*.client.spec.tsx`); `controller.client.spec.ts` and `dialog.client.spec.ts` are plain Node. `tests/styles.client.spec.ts` pins the CSS modules, `tests/browser-plugin.client.spec.tsx` the slot registration in `index.ts`.

## Nested package roots

None — this directory is a leaf; the two slots it contributes to are declared and typed by `ui-chat` and `ui-conversation`, and the `messageFeedback` / `sessionFeedback` Remotes by `packages/feedback/*`, none of which live below this unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-message-feedback`
<!-- study:end -->
