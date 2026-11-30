# @deepseek-ai/dsh-message-feedback

<!-- study:begin -->
## Scope

Records positive/negative ratings, an optional category from the fixed feedback taxonomy, and an optional verbatim note on one finalized assistant message, with current state derived only from `feedback/message-put` / `feedback/message-delete` events in the canonical Session log. Callers get three Remote operations (`list`, `put`, `delete`) that return either a frozen value or a stable business failure object, plus a `feedback/committed` event that fires after every cold material mutation. Feedback never enters model history; no sidecar store exists. Cold operations hold a persistence handle and never construct a Session or Agent.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Remote `messageFeedback.list` | `ctx.messageFeedback.list({ sessionId })` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:154` |
| Remote `messageFeedback.put` | `ctx.messageFeedback.put({ sessionId, messageId, rating, note?, category?, ifVersion })` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:166` |
| Remote `messageFeedback.delete` | `ctx.messageFeedback.delete({ sessionId, messageId, ifVersion })` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:206` |
| Event `feedback/committed` (consumer side) | `ctx.on('feedback/committed', inspection => …)` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:58` |
| Loader plugin | `@deepseek-ai/dsh-message-feedback` default export + `Config` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:313` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | `list` default: items for the requested Session | `{ok:true,value:{items}}`, first-creation order, frozen snapshots | `if (event.data.sessionId === sessionId) items.set(event.data.item.messageId, event.data.item)` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:103` | `list` on a Session with one `feedback/message-put` for `a1` returns that one item | default path; the fold scans the whole log, so cost grows with history |
| `B02` | `list` on an unknown Session | `{ok:false,error:{code:'session-not-found',sessionId}}` | `if (this.ctx.sessions.get(sessionId) === undefined` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:226` | `list` with a `SessionId` that was never persisted | three-way check: live, then `sessionPersistence.stat`, then live again (226–228) so a Session opened during the stat still wins |
| `B03` | blank note rejected before any persistence | `{ok:false,error:{code:'note-blank'}}`; no handle opened | `if (note.trim().length === 0) return rejected({ code: 'note-blank' })` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:288` | `put` with `note: "   "` | runs at `put` line 168, *before* `enqueue`/`withSession` (170), so a bad note on a nonexistent Session still returns `note-blank` |
| `B04` | oversized note rejected | `{ok:false,error:{code:'note-too-large',maxBytes,actualBytes}}` | `if (actualBytes > this.maxNoteBytes) {` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:290` | `put` with a note of 8193 UTF-8 bytes when `maxNoteBytes: 8192` | limit is bytes, computed by `Buffer.byteLength(note, 'utf8')` (289), not code units; boundary is `>`, so exactly `maxNoteBytes` passes |
| `B05` | omitted note is accepted as absent | item is stored with no `note` key; an update that omits `note` clears a stored note | `if (note === undefined) return success(undefined)` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:287` | `put` with `rating:'negative'` and no `note` | category follows the same rule via `...(request.category === undefined ? {} : { category: request.category })` (191); "omit clears" is also why a no-op must repeat both fields |
| `B06` | target is not a rateable assistant message | `{ok:false,error:{code:'target-not-found',sessionId,messageId}}` | `!events.some(event => event.type === 'assistant/message'` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:172` | `put` naming a user message, an empty assistant placeholder, or a replacement-origin assistant message | `cross: @deepseek-ai/dsh-session` owns the rest — `isAppendSurfaceEvent` demands `event.surfaceOp === 'append'` (`vendor/dsh-harness/packages/core/session/src/surface.ts:92`) and `deriveEventMessage` returns `null` for zero-content assistant messages (`vendor/dsh-harness/packages/core/session/src/surface.ts:141`) |
| `B07` | version conflict on `put` | `{ok:false,error:{code:'version-conflict',current}}`; `current` is the authoritative item or `null` | `if (request.ifVersion !== (existing?.version ?? null)) {` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:178` | `put` with `ifVersion: null` against a message that already has feedback | a non-null `ifVersion` for an absent item also lands here (`current: null`), so "create" means exactly `null`; conflict is checked before the no-op compare (181) |
| `B08` | repeated value is a no-op | same item returned (same `version`, same timestamps); no event appended; durable prefix still flushed | `if (existing !== undefined && existing.rating === request.rating && existing.note === note.value` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:181` | `put` repeating rating, note and category with the version just returned | comparison is `===` and continues on 182 with `&& existing.category === request.category`; a whitespace change to the note is material because notes are preserved verbatim |
| `B09` | material create or update (default `put`) | fresh `version` (192), `createdAt` preserved, `updatedAt` never regresses | `existing === undefined ? now : Math.max(now, existing.updatedAt)` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:194` | `put` changing `rating` from `positive` to `negative` with the current version | default path of `put`: everything that survives B06/B07/B08; `feedback/message-put` is appended at 196 |
| `B10` | `delete` of a present item at the matching version | `feedback/message-delete` appended; `{ok:true,value:{absent:true}}` | `if (existing !== undefined) {` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:210` | `delete` with the version returned by the last `put` | the delete event stores only `{sessionId, messageId}` (212); earlier ratings stay in the log |
| `B11` | `delete` version conflict | `{ok:false,error:{code:'version-conflict',current}}`; nothing appended | `if (request.ifVersion !== existing.version) return rejected(this.versionConflict(existing))` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:211` | `delete` with a stale version after a re-`put` | unlike `put`, the compared token is never `null`; this arm only exists while an item is present |
| `B12` | `delete` of an absent item (default) | `{ok:true,value:{absent:true}}` regardless of `ifVersion`; no event appended | `} else {` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:213` | retrying a `delete` after it already succeeded | default path of `delete`; the arm appends nothing (`await append()` at 214) so a retry cannot resurrect or duplicate history |
| `B13` | live Session path with durability readback | mutation succeeds only if `sessions.flush` and a persistence readback agree; otherwise the request *rejects* with a thrown `Error`, not a business failure | `if (live !== undefined) {` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:232` | `put` on a Session the Host currently owns | writes via `live.append` (236), throws when no listener flushes (240) and when header or last event differs on readback (249–254); listeners alone do not prove a writer exists |
| `B14` | cold handle flavour | mutation takes the persistence write handle, excluding competing cold writers; `list` takes a read handle | `write ? 'write' : 'read'` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:261` | `put` from a second process while another holds the Session's write handle → rejection, not `version-conflict` | `write` is the second argument of `withSession`, `true` from `put`/`delete` (170, 208) and `false` from `list` (156) |
| `B15` | `feedback/committed` fan-out | observers receive the committed canonical prefix as their last event; a throwing observer is swallowed, the mutation still succeeds | `if (entry !== undefined) {` | `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:269` | a cold `put` that appends an event, with a listener registered for `feedback/committed` | cold path only, material mutations only; emitted after `handle.flush()` and before `handle.close()`, and observer failures are logged not rethrown (276–278) |

## Selection paths

```mermaid
flowchart TD
  SVC["MessageFeedbackService · ctx.messageFeedback (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:118)"] --> LIST["list (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:154)"]
  SVC --> PUT["put (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:166)"]
  SVC --> DEL["delete (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:206)"]

  LIST --> LIST_MISS{"this.ctx.sessions.get(sessionId) === undefined (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:226)"}
  LIST_MISS -->|stat also misses| B02["B02 session-not-found"]
  LIST_MISS -->|Session exists| LIST_FOLD{"event.data.sessionId === sessionId (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:103)"}
  LIST_FOLD --> B01["B01 items for that Session"]

  PUT --> NOTE_ABSENT{"note === undefined (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:287)"}
  NOTE_ABSENT --> B05["B05 note absent, cleared on write"]
  PUT --> NOTE_BLANK{"note.trim().length === 0 (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:288)"}
  NOTE_BLANK --> B03["B03 note-blank"]
  PUT --> NOTE_SIZE{"actualBytes > this.maxNoteBytes (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:290)"}
  NOTE_SIZE --> B04["B04 note-too-large"]
  PUT --> SESSION{"live !== undefined (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:232)"}
  SESSION --> B13["B13 live append + flush readback, else throws"]
  SESSION --> COLD{"write ? 'write' : 'read' (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:261)"}
  COLD --> B14["B14 write handle excludes competing writers"]
  PUT --> TARGET{"event.type === 'assistant/message' (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:172)"}
  TARGET --> B06["B06 target-not-found"]
  TARGET --> CAS{"request.ifVersion !== (existing?.version ?? null) (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:178)"}
  CAS --> B07["B07 version-conflict + current item"]
  CAS --> NOOP{"existing.rating === request.rating (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:181)"}
  NOOP --> B08["B08 no-op, version retained"]
  NOOP --> MAT{"existing === undefined ? now : Math.max(now, existing.updatedAt) (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:194)"}
  MAT --> B09["B09 material put, fresh version"]

  DEL --> DEL_PRESENT{"existing !== undefined (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:210)"}
  DEL_PRESENT --> DEL_CAS{"request.ifVersion !== existing.version (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:211)"}
  DEL_CAS --> B11["B11 version-conflict"]
  DEL_CAS --> B10["B10 delete event appended, absent:true"]
  DEL --> DEL_ABSENT{"else (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:213)"}
  DEL_ABSENT --> B12["B12 absent:true, no event, version ignored"]

  COLD --> COMMITTED{"entry !== undefined (vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:269)"}
  COMMITTED --> B15["B15 feedback/committed emitted"]
```

## Invariants and traps

- **Note/category validation precedes Session resolution.** `put` calls `resolveNote` at `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:168` and returns early (169) before `enqueue`/`withSession` (170). Reordering makes `note-blank` start depending on Session existence.
- **A no-op still flushes.** `await append()` with no argument (`vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:183`) appends nothing but the live path still flushes and verifies (239–255) and the cold path still calls `handle.flush()` (268). A failing flush therefore rejects a call whose value did not change.
- **Create means `ifVersion === null` and nothing else.** `existing?.version ?? null` at 178 makes any non-null token conflict for an absent item; there is no upsert.
- **`updatedAt` is monotonic against the wall clock.** `Math.max(now, existing.updatedAt)` (`vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:194`) keeps a clock step backwards from regressing the field.
- **The byte limit is UTF-8 bytes.** `Buffer.byteLength(note, 'utf8')` (`vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:289`) means a note of emoji hits `maxNoteBytes` four times faster than ASCII.
- **Snapshots are detached shallow copies.** `snapshotItem` (`vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:84`) freezes `{...item}` so a caller cannot mutate the derived item, and results are frozen again at 88–94.
- **The three-way Session check is load-bearing.** `vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:226-228` reads live, then `stat`, then live again; dropping the third read turns a Session opened during the stat into a false `session-not-found`.
- **Live success is verified, not assumed.** Header ids/timestamps/cwd and the last event are compared through a fresh read handle (`vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:249-254`); a listener that participates without writing throws instead of reporting success.
- **Errors are not business failures.** Persistence and durability problems throw (`vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:240`, 254) and reach the caller as a rejected promise; only the five `MessageFeedbackFailure` codes arrive as `{ok:false}`.
- **Disposal stops admission then drains.** The init effect sets `mutationAdmissionOpen = false` and awaits every per-Session tail (`vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:143-146`); `enqueue` rejects afterwards (`vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:302`).
- **`maxNoteBytes` has no default.** The Loader schema marks it `required()` (`vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:122-124`) and the constructor throws for a non-safe-integer or `< 1` value (136–138). A deployment that omits the key fails at load, not at first write.
- **One operation at a time per Session.** `operationTails` (`vendor/dsh-harness/packages/feedback/message-feedback/src/index.ts:301-309`) serializes by `sessionId`, which is why two concurrent creates with `ifVersion: null` yield one success and one `version-conflict`, never two events.

## Verify

Not run for this study (read-only snapshot). Cheapest first, from `vendor/dsh-harness`:

```sh
pnpm exec vitest run packages/feedback/message-feedback/tests/message-feedback.spec.ts
pnpm exec vitest run packages/feedback/message-feedback/tests/loader-composition.spec.ts
pnpm run typecheck
```

The first suite covers the failure codes, no-op and monotonic-time behaviour, target eligibility, and the drain-on-dispose path; the second boots the Loader over JSONL persistence to prove live and cold operations agree across restart.

## Nested package roots

None — this directory is a leaf; `src/index.ts` and `src/types.ts` are its whole runtime surface. The browser consumer lives outside the unit at `vendor/dsh-harness/packages/client/ui-message-feedback/` and owns its own UI decisions.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/feedback/message-feedback`
<!-- study:end -->
