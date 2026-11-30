# session-log-deepseek

<!-- study:begin -->
## Scope

Owns one additive top-level field of an official DeepSeek Messages request: `dsh_session_log`, a version-1
envelope carrying the Session's raw header, the highest watermark the endpoint has durably accepted
(`afterSeq`), and every complete canonical event from `afterSeq + 1` through `throughSeq` translated to raw
JSON primitives. A caller gets exactly one of two outcomes per request — the field with a contiguous event
prefix and an `accept()` callback that persists the advance, or no field at all — plus
`ctx.sessionLogDeepSeek.registerExclusion(predicate)` to veto that outcome for its own requests and the pure
fold `acceptedThrough(session)` for reading the watermark back. The field is never inserted into `messages`,
the system prompt, or tool schemas, so nothing here changes model-visible tokens.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin `apply` | `ctx.plugin(apply, { enabled, maxBytes })` — loader entry `session-log-deepseek` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:289` |
| service install | `ctx.plugin(SessionLogDeepSeekService, config)` — registers `ctx.sessionLogDeepSeek` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:193` |
| request field `dsh_session_log` | `ctx.deepseekLlmApiExtensions.register('dsh_session_log', { prepare, ... })`, consumed by the registry's `prepare(request)` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:196` |
| exported fn `acceptedThrough` | `acceptedThrough(session)` → greatest accepted `SessionSeqCursor`, or `-1` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:151` |
| exported fn `registerExclusion` | `ctx.sessionLogDeepSeek.registerExclusion(predicate)` → effect disposer | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:273` |
| config schema `Config` | `Config({ enabled, maxBytes })`; `enabled` is `Volatile<boolean>` read per request | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:59` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | upload disabled | field absent; no acceptance callback; the prepared in-flight request keeps whatever it prepared earlier | `!config.enabled.get()` + config `enabled=true` (`vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:60`) | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:198` | plugin config `{ enabled: false }` | `.volatile()` (`:60`) means the next request re-reads the flag; no reload needed |
| `B02` | no live Session | field absent, other request fields unaffected | `request.sessionId === undefined` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:200` | `prepare({ body, signal })` with no `sessionId` | default for direct calls; the sibling guard `session === undefined` (`:202`) omits the field the same way for a dangling id |
| `B03` | excluded by caller | field absent and the acceptance callback is not armed, so no watermark advances | `exclude(upload)` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:208` | `registerExclusion(r => r.purpose === 'private-operation')` on an Auto-review request | any matching rule wins; a throwing predicate propagates to the registry's per-field catch (`cross: vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:118`), so the field is omitted and the model request continues |
| `B04` | prefix capped at `maxBytes` | field carries fewer events than are pending; `throughSeq` stops at the last that fits and later requests continue after it | `candidateBytes > maxBytes` + config `maxBytes=8*1024*1024` (`vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:61`) | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:229` | three 40 KiB events pending, `maxBytes: 98304` — first two fit, third waits | budget is UTF-8 `JSON.stringify` bytes of the field minus a placeholder digit (`:221`) plus each event's JSON bytes and `String(event.seq).length` (`:227`, `:228`) |
| `B05` | first event does not fit | field absent, watermark unchanged, exactly one warning per blocking event seq | `last === undefined` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:234` | `maxBytes: 1` with one pending event | also the all-accepted case, silently (`pending` empty skips the warn at `:236`); a value that fails `JSON.stringify` yields `Infinity` (`:141`), so no `maxBytes` admits it and the warning changes wording (`:243`) |
| `B06` | field contributed (default) | request carries `dsh_session_log` with `version: 1`, `sessionFormatVersion`, raw `session` header, `afterSeq`, `throughSeq` and `events` | `events.length === 0 ? undefined : pending[events.length - 1]` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:233` | one 200-byte pending event under the default 8 MiB limit | the default path; `throughSeq` is that last event's seq (`:248`), `afterSeq` is the folded watermark (`:211`, `:218`) |
| `B07` | acceptance recorded | after HTTP 2xx, `session-log-deepseek/delivery-accepted` is appended with `throughSeq`, `sessionFormatVersion` and `sessionId`; the next request starts after it | `accept: () => {` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:252` | registry calls `prepared.accept()` on a 200 response | the adapter invokes it at `vendor/dsh-harness/packages/llm/llm-deepseek/src/request-extensions.ts:53`; non-2xx, transport failure, or an unserializable request appends nothing, so the range is resent |
| `B08` | no accepted record (default) | `acceptedThrough` returns `-1`, so the upload starts at the first event | `previous?.throughSeq ?? -1` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:153` | fresh Session with zero delivery-accepted events | default of the fold; the per-Session scan cache (`:183`) is rebuilt from the durable log after restart |
| `B09` | other format generation ignored | marker skipped, watermark unchanged, so the suffix is re-uploaded from the start | `acceptedFormatVersion !== session.header.version` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:169` | Session migrated from format V3 with a V4 acceptance marker | `event.data.sessionFormatVersion ?? 0` (`:163`) treats a missing field as v0 |
| `B10` | foreign Session id ignored | a fork inheriting its parent's marker still starts at `-1` | `event.data.sessionId !== session.id` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:180` | seeded fork whose inherited prefix carries the parent's acceptance record | both the id and the format generation must match for a marker to count |
| `B11` | acceptance folded to the maximum | watermark is the greatest matching `throughSeq` regardless of settlement order | `acceptedSeq > throughSeq` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:181` | two concurrent acceptances land seq 0 then seq 1 out of order → watermark 1 | prevents cursor regression on out-of-order 2xx |
| `B12` | malformed acceptance record | `acceptedThrough` throws; `prepare` therefore omits the field and the registry reports the failure once | `typeof event.data.sessionId !== 'string' \|\| event.data.sessionId.length === 0` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:176` | persisted marker with `sessionId: ''` | the `\|\| acceptedSeq >= event.seq` continuation at `:177`, the version guard at `:164`, and the sequence coercion at `:172` throw the same two messages; a missing event below the captured length throws at `:159` |
| `B13` | surface events on the wire | envelope carries `surfaceOp`, and `sourceEventSeqs` for developer/system/user/tool events but never for `assistant/message` | `case 'developer/message':` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:98` | a `tool/result` event with `sourceEventSeqs: [3, 5]` uploads both fields as numbers | `op === 'append'` stays a bare string, every other op becomes `{ op: 'replace', startSeq, endSeq }` (`:126`-`:128`); assistant's `sourceEventSeqs?: never` is at `vendor/dsh-harness/packages/session/session-log-deepseek/src/types.ts:55` |
| `B14` | restored unknown event kept opaque | the unknown type is uploaded with `ignorable: true` and its opaque `surfaceOp` / `sourceEventSeqs` preserved instead of stripped | `!KNOWN_SESSION_EVENT_TYPES.has(event.type) && event.ignorable === true` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:112` | replaying a log written by a newer DSH with a type this build cannot name | dropping the two opaque fields loses placement metadata on re-upload |
| `B15` | seeded Session header | `seedLength` appears only on a seeded Session and equals the inherited event count | `header.isSeeded ? { seedLength: Number(session.inheritedEventCount) } : {}` | `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:82` | forked Session with 12 inherited events → `"seedLength": 12` | every other header field (`cwd`, `parentSession`, `origin`, `delegationDepth`, `agentPreset`) is omitted when undefined by the same spread idiom (`:80`-`:85`) |

A bare `:NNN` inside a row is a line of the same file named in that row's `site` column
(`vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts` unless the row names another file).

Excluded, because the outcome is already covered or nothing differs for a caller:

- `event.type !== 'session-log-deepseek/delivery-accepted' continue`
  (`vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:162`) — filter inside the fold whose
  only observable result is `B08`'s default value.
- the `switch` default arm `return { ...common, type: event.type }`
  (`vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:120`) — log-only events carry neither
  metadata field and have no predicate of their own; every type not matched above lands here.
- `event === undefined` (`:159`) and the format-version guard (`:164`) — corruption guards with `B12`'s caller
  outcome; recorded under Invariants.
- `jsonBytes`'s `catch` (`:139`) — no predicate; its `Infinity` is accounted for in `B05`.
- the incremental scan cache `previous?.scannedEvents ?? SessionLogOffset(0)` (`:155`) and
  `acceptanceFolds.set(...)` (`:183`) — rescan bookkeeping only.
- `blockedWarnings.get(session) !== first.seq` (`:236`) — log deduplication only.
- `this.ctx.effect(...)` (`:276`) and `ctx.plugin(...)` (`:290`) — registration mechanics, not decisions.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.deepseekLlmApiExtensions.prepare(request) → provider prepare"])
  P1{"!config.enabled.get()<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:198"}
  B01["B01 upload disabled"]
  P2{"request.sessionId === undefined<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:200"}
  B02["B02 no live Session"]
  P3{"session === undefined<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:202"}
  X1(["omitted: dangling session id"])
  P4{"exclude(upload)<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:208"}
  B03["B03 excluded by caller"]
  P5{"candidateBytes > maxBytes<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:229"}
  B04["B04 prefix capped at maxBytes"]
  P6{"events.length === 0 ? undefined : pending[events.length - 1]<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:233"}
  P7{"last === undefined<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:234"}
  B05["B05 first event does not fit"]
  B06["B06 field contributed (default)"]
  P8{"accept: () => {<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:252"}
  B07["B07 acceptance recorded"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> X1
  P3 -- "no" --> P4
  P4 -- "true" --> B03
  P4 -- "false" --> P5
  P5 -- "no: event still fits" --> P6
  P5 -- "yes: stop growing the prefix" --> B04
  B04 --> P6
  P6 --> P7
  P7 -- "yes" --> B05
  P7 -- "no" --> B06
  B06 --> P8
  P8 -- "caller accepts" --> B07
```

```mermaid
flowchart TD
  E2(["acceptedThrough(session)"])
  A0{"previous?.throughSeq ?? -1<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:153"}
  B08["B08 no accepted record (default)"]
  A1{"event === undefined<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:159"}
  X2(["throw: missing event below captured length"])
  A2{"event.data.sessionFormatVersion ?? 0<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:163"}
  A3{"acceptedFormatVersion !== session.header.version<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:169"}
  B09["B09 other format generation ignored"]
  A4{"typeof event.data.sessionId !== 'string' || event.data.sessionId.length === 0<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:176"}
  B12["B12 malformed acceptance record"]
  A5{"event.data.sessionId !== session.id<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:180"}
  B10["B10 foreign Session id ignored"]
  A6{"acceptedSeq > throughSeq<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:181"}
  B11["B11 acceptance folded to the maximum"]

  E2 --> A0
  A0 -- "no accepted record" --> B08
  A0 -- "fold continues" --> A1
  A1 -- "yes" --> X2
  A1 -- "no" --> A2
  A2 --> A3
  A3 -- "yes" --> B09
  A3 -- "no" --> A4
  A4 -- "yes" --> B12
  A4 -- "no" --> A5
  A5 -- "yes" --> B10
  A5 -- "no" --> A6
  A6 -- "yes" --> B11
  A6 -- "no: watermark already ahead" --> B11

  E3(["wireHeader(session) / wireEvent(event)"])
  W1{"header.isSeeded ? { seedLength: Number(session.inheritedEventCount) } : {}<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:82"}
  B15["B15 seeded Session header"]
  W2{"case 'developer/message':<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:98"}
  B13["B13 surface events on the wire"]
  W3{"!KNOWN_SESSION_EVENT_TYPES.has(event.type) && event.ignorable === true<br/>vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:112"}
  B14["B14 restored unknown event kept opaque"]
  W4(["default arm: { ...common, type: event.type } — excluded row"])

  E3 --> W1
  W1 -- "seeded" --> B15
  W1 -- "unseeded" --> W2
  W2 -- "surface type" --> B13
  W2 -- "default" --> W3
  W3 -- "yes" --> B14
  W3 -- "no" --> W4
```

## Invariants and traps

- The uploaded range is contiguous and starts one past the watermark: `snapshotEvents(SessionLogOffset(afterSeq + 1))`
  at `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:213`, and `throughSeq` is always the
  last included event's seq (`:248`). A gap would be silently accepted by the endpoint, so any filter added to
  `pending` must adjust `throughSeq` too.
- The watermark is derived only from the canonical log — no side store. `acceptedThrough` folds
  `session-log-deepseek/delivery-accepted` events and the cache at
  `vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:183` may only skip rescanning; deleting
  it changes cost, not the returned value.
- Both the recorded `sessionId` and the recorded `sessionFormatVersion` must match the live Session
  (`vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:169`, `:180`). Forked or migrated
  Sessions therefore start from scratch even though they inherit parent events.
- A malformed or missing acceptance record fails the fold instead of being skipped
  (`vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:164`, `:176`); the throw reaches the
  extension registry, which omits the field and warns once, so a corrupt durable record silently stops uploads for
  that Session rather than uploading a wrong suffix.
- The byte budget is measured on the serialized field, not on the events: the base envelope is counted as
  `jsonBytes({ ...envelope, throughSeq: 0, events: [] }) - 1`
  (`vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:221`) and each event adds its own JSON
  bytes plus the digit count of its seq (`:227`, `:228`). Changing the envelope without changing this arithmetic
  breaks the `maxBytes` guarantee in both directions.
- `maxBytes` must be a positive integer: `z.number().step(1).min(1).default(8 * 1024 * 1024)`
  (`vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:61`), so `Config({ maxBytes: 0 })`,
  `-1` and `1.5` throw at load rather than clamping — not enforced anywhere else.
- Exclusions are checked after the Session lookup and before the fold
  (`vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:207`-`:209`), and each registration is
  its own Set entry (`:191`, `:274`), so duplicate predicates are independent and disposing one keeps the other.
  A `Set<{ readonly exclude }>` keyed on the wrapper object is what makes that true.
- `accept()` is the only writer: it appends the acceptance event with the uploaded `throughSeq` and the Session's
  current format version (`vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:253`-`:257`). A
  crash between server 2xx and persistence replays an accepted range (at-least-once), never skips one.
- `config.enabled` is volatile (`vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:60`) and
  read inside `prepare` (`:198`), so toggling it takes effect on the next request without replacing the fiber;
  reading it into a constructor constant would freeze the switch.

## Verify

```
pnpm exec vitest run packages/session/session-log-deepseek/tests/upload.spec.ts
pnpm exec vitest run packages/session/session-log-deepseek/tests/config.spec.ts packages/session/session-log-deepseek/tests/feedback-composition.spec.ts
pnpm run typecheck
```

`tests/upload.spec.ts` covers the wire DTO, eligibility, the byte budget boundary, fold recovery/fork/migration,
out-of-order acceptance, exclusion ownership and reload withdrawal. `tests/config.spec.ts` pins the `enabled`
default under every env lane and the `maxBytes` bounds; `tests/feedback-composition.spec.ts` boots the real
Loader path for feedback uploads and the live `enabled` toggle.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/session/session-log-deepseek`
<!-- study:end -->
