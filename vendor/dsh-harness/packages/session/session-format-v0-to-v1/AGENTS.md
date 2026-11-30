# session-format-v0-to-v1

<!-- study:begin -->
## Scope

A frozen decoder for released-v0 Session JSONL plus the identity edge that turns it into the shared-layout
v1 format. A caller gets: one `SessionFormatEvent` or one compact Assistant run per physical row, a normalized
v1 header, and a refusal (typed `SessionFormatError` / `SessionFormatUnsupportedMigrationError`) whenever a row,
a payload member, or a cross-event pairing falls outside the frozen first-party inventory this package pins.
The edge only rewrites the finite set of legacy v0 shapes listed below; everything else must arrive byte-equal
in v1. It never encodes v0 (both codecs expose only `version`/`decodeHeader`/`createDecoder`, `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:51`) and never selects a successor migration.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Manifest edge (what persistence loads) | `dsh.sessionFormatMigration` fields `from: 0`, `to: 1`, `export: "."` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/package.json:33` |
| v0 / v1 physical codec | `releasedV0SessionFormatCodec.createDecoder(header, recovery)` then `decodeRow(row, ctx)` / `finish(ctx)` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:45` |
| Header-only read | `releasedV1SessionFormatCodec.decodeHeader(header)` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:48` |
| Identity migration | `sessionFormatV0ToV1.createStage(input)` then `transformEvent` / `transformRun` / `finish` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:27` |
| Event payload validation | `assertReleasedEventPayload(event, version)` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/validation.ts:189` |
| Nested payload semantics | `assertReleasedPayloadSemantics(event, version)` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/payload-validation.ts:17` |
| Cross-event validation | `assertReleasedArtifactRelationships(artifact, extensions)` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/relationships.ts:46` |
| Coordinate validation | `assertReleasedArtifactCoordinates(artifact, allowLegacySteering, knownEventTypes, vocabularyNeutral, frozenEnvelope)` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/validation.ts:94` |
| Target header / target restorer | `assertReleasedV1Header(header)`, `restoreReleasedV1Artifact(artifact, knownEventTypes)` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/validation.ts:77` |
| Run classifier | `isReleasedAssistantChunkRun(run)` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:40` |
| Frozen inventory | `RELEASED_V0_EVENT_DISPOSITIONS`, `defineReleasedPayloadDisposition`, `RELEASED_V0_EVENT_TYPES` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/dispositions.ts:37` |
| Test facade (`./src/*` export) | `restoreV0ToV1(header, rows, recovery)`, `restoreV1(header, rows, recovery)` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/testing/restore.ts:60` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | packed Assistant row | one `released-assistant-chunks` run reaches the caller through `emitRun()` instead of n events; `expand()` later yields `assistant/chunk` events at `firstSeq + index` with `time` rebuilt from `dt` | `typeof type === 'string' && PACKED_TAGS.has(type)` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:91` | row `{"type":"text-chunks","seq0":7,"time0":1000,"data":{"turn":1,"step":1,"index":0,"dt":[5],"texts":["a","b"]}}` | `PACKED_TAGS` = `text-chunks`, `reasoning-chunks`, `tool-call-chunks` (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:23`); the migration re-emits the run unchanged (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:63`) |
| `B02` | plain row | one `SessionFormatEvent` per row through `emitEvent()`; the decoded value is the row record itself | `else` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:94` | row `{"type":"tool/call","seq":3,"time":9,"data":{…}}` | default row path |
| `B03` | recoverable row policy | the bad row is dropped, the first error is latched, and every later row is dropped too unless it is a `turn/end`, which rethrows; the caller keeps the prefix before the fault | `recovery === 'recoverable'` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:56` | `createDecoder(header, 'recoverable')` with one malformed row in the middle | strict default throws at the first bad row instead (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:101`, `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:106`) |
| `B04` | strict failure | restore fails: seq gap `has seq gap (expected N, got M)`, or the row's own `SessionFormatError`; no renumbering | `seq !== eventCount` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:112` | rows whose `seq` jumps 4 → 6 | packed rows advance the count by `run.eventCount` (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:123`), so the next `firstSeq` must match |
| `B05` | header generation mismatch | `SessionFormatError expected released v{0\|1} physical Session header` before any row is read; a v1 file cannot be decoded by the v0 codec | `record['type'] !== 'session' \|\| record['version'] !== version` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:154` | `releasedV0SessionFormatCodec.decodeHeader({"type":"session","version":1,…})` | `version` is closed over the codec (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:45`, `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:48`); header members are exact (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:148`) |
| `B06` | unseeded header | header carries `isSeeded: false` and `inheritedEventCount` is 0, so no event is treated as inherited | `record['seedLength'] === undefined` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:163` | v0 header without `seedLength` | `finish()` rejects `inheritedEventCount > eventCount` (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:131`); coordinates reject inherited > 0 on unseeded artifacts (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/validation.ts:105`) |
| `B07` | pass-through event | the v1 event equals the v0 event; only the header version moves 0 → 1 | `default:` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:416` | unchanged `step/start`, `tool/call`, and a `user/message` that already has `id` + `role` | default migration path; the normalizers below are the only permitted payload changes |
| `B08` | compaction rename | `compact/start`, `compact/summary`, `compact/end`, `compact/prune` arrive as `compaction/*`; a missing `compactionId` is filled with `legacy-compaction:{sessionId}:{seq}` and propagated to the summary, end, and compact checkpoint of the same group | `switch (type)` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:107` | v0 `compact/start` row with no `compactionId` | group state is cleared on `session/end-seed` (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:161`); a present `compactionId` is reused (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:168`) |
| `B09` | retired legacy event | migration refuses with `SessionFormatUnsupportedMigrationError … unsupported legacy {type} event at seq N` | `event.type === 'request/header-delta' \|\| event.type === 'mode/set'` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:225` | v0 session containing a `mode/set` row | a `request/header` whose `reason` is `fallback` is refused the same way (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:232`) |
| `B10` | turn/end reason rewrite | `disposed` → `{kind:'aborted',reason:{kind:'disposed'}}`; `aborted` without `reason` → `{kind:'aborted',reason:{kind:'legacy'}}`; bare `error` → `{kind:'error',error:{message,code}}` with code defaulting to `UNKNOWN` | `switch (reason['kind'])` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:286` | v0 `turn/end` with `reason:{kind:"disposed"}` | `completed`/`blocked`/`max-tokens`/`interrupted` return unchanged (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:291`); unknown kinds fall to `default:` (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:307`) |
| `B11` | steering message | `steering/message` arrives as `user/message`; with a wrapped message the payload is exactly that message, otherwise `id` `legacy-message:{sessionId}:{seq}` and `role: 'user'` are added and `turn` is dropped | `wrapped !== undefined` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:244` | `{"type":"steering/message","data":{"turn":1,"content":[…],"source":{…}}}` | `turn/start.trigger` is dropped the same way (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:266`) |
| `B12` | unidentified tool result | migration throws `tool/result {seq} replacement cites a message without identity`; the artifact never reaches v1 | `messageId === undefined` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:400` | `tool/result` with `surfaceOp:{op:"replace",start:N}` where event N is not a message | non-replacement results get `legacy-message:{sessionId}:{seq}` (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:398`); replacement start read at `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:423` |
| `B13` | unknown event type | artifact refused: `format v0 contains unknown historical event type … even when ignorable` or `format v1 contains unknown required event type` | `!currentKnown && !legacy && !ignorableCurrent && !vocabularyNeutral` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/validation.ts:117` | v1 artifact carrying an event type the installed Session package does not know | `restoreReleasedV1Artifact` passes `vocabularyNeutral = true` (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/validation.ts:82`), so the same artifact restores; `ignorableCurrent` admits only `ignorable: true` (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/validation.ts:116`) |
| `B14` | unknown descriptor version | v0 refuses with `… uses unsupported descriptor version N`; v1 admits the event and keeps the payload opaque | `version === 0` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/validation.ts:200` | `subagent/descriptor` with `version: 4` | known versions are `[1, 2, 3]` (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/payload-validation.ts:954`); guard at `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/validation.ts:198` |
| `B15` | turn/step sequencing | artifact refused with a pairing error (`turn/start … does not open expected turn`, `step/start does not match the open turn and next step`, `turn/end … crosses an open step`); restore fails before a current Session exists | `openTurn !== data['turn'] \|\| openStep !== null \|\| data['step'] !== nextStep` | `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/relationships.ts:117` | v0 log whose first `step/start` is `step: 2` | `turn/start` counterpart `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/relationships.ts:96`; events outside the frozen inventory are skipped entirely (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/relationships.ts:67`) |

Decided but not tabled, because the caller cannot tell the difference, or the row would duplicate a neighbour:
`llm/retry` `retryId` backfill (a synthesized `legacy-retry:{sessionId}:{seq}` only satisfies the retry-chain check
that the same artifact re-derives, `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:146`); the `request/header.header.messagePrefix` strip (removes a
duplicate member no released reader consumes, `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:221`); malformed `sourceEventSeqs` ranges (their
rejection travels the row policy already covered above, `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:297`); `assistant/message` chunk references
(the v0 edge never produces that pair, `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/relationships.ts:162`).

## Selection paths

```mermaid
flowchart TD
  E1(["releasedV0SessionFormatCodec.createDecoder(header, recovery)"])
  H1{"record['type'] !== 'session' || record['version'] !== version<br/>vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:154"}
  B05["B05 physical header generation mismatch"]
  HS{"record['seedLength'] === undefined<br/>vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:163"}
  B06["B06 unseeded header"]
  P3{"seq !== eventCount<br/>vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:112"}
  P4{"recovery === 'recoverable'<br/>vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:56"}
  B03["B03 recoverable row policy"]
  B04["B04 strict failure"]
  P2{"typeof type === 'string' && PACKED_TAGS.has(type)<br/>vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:91"}
  B01["B01 packed Assistant run"]
  B02["B02 plain event (default row)"]
  E1 --> H1
  H1 -- "yes" --> B05
  H1 -- "no" --> HS
  HS -- "yes" --> B06
  HS -- "no" --> P3
  P3 -- "yes" --> P4
  P3 -- "no" --> P2
  P4 -- "yes" --> B03
  P4 -- "no" --> B04
  P2 -- "yes" --> B01
  P2 -- "no" --> B02
```

```mermaid
flowchart TD
  E2(["sessionFormatV0ToV1.createStage(input).transformEvent(event)"])
  M9{"event.type === 'request/header-delta' || event.type === 'mode/set'<br/>vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:225"}
  B09["B09 retired legacy event refused"]
  MS{"switch (type)<br/>vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:107"}
  B08["B08 compaction rename"]
  B11["B11 steering becomes user/message"]
  B10["B10 turn/end reason rewrite"]
  M11{"messageId === undefined<br/>vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:400"}
  B12["B12 unidentified tool result"]
  B07["B07 pass-through (default migration)"]
  E3(["assertReleasedArtifactCoordinates(artifact, …)"])
  V1{"!currentKnown && !legacy && !ignorableCurrent && !vocabularyNeutral<br/>vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/validation.ts:117"}
  B13["B13 unknown event type refused"]
  V2{"version === 0<br/>vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/validation.ts:200"}
  B14["B14 unknown descriptor version"]
  E4(["assertReleasedArtifactRelationships(artifact)"])
  V3{"openTurn !== data['turn'] || openStep !== null || data['step'] !== nextStep<br/>vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/relationships.ts:117"}
  B15["B15 turn/step sequencing refused"]
  ACC(["artifact accepted"])
  E2 --> M9
  M9 -- "yes" --> B09
  M9 -- "no" --> MS
  MS -- "steering/message" --> B11
  MS -- "turn/end" --> B10
  MS -- "tool/result replacement" --> M11
  MS -- "compact/start, compact/summary, compact/end, compact/prune" --> B08
  MS -- "default" --> B07
  M11 -- "yes" --> B12
  M11 -- "no" --> B07
  E3 --> V1
  V1 -- "yes" --> B13
  V1 -- "no" --> V2
  V2 -- "yes" --> B14
  V2 -- "no" --> ACC
  E4 --> V3
  V3 -- "yes" --> B15
  V3 -- "no" --> ACC
```

## Invariants and traps

- Row emission is strictly physical order and `seq` must equal the running count — a packed row advances the count
  by its member count, so its `firstSeq` is checked against the count *before* it, not after — enforced at
  `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:110` and `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/codec.ts:123`.
- One stage per restore: `messageIds`, `retryIds`, and `compactionId` are instance state of `ReleasedV0ToV1Stage`
  (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:43`), so reusing a stage across two
  artifacts leaks identity maps across sessions and silently changes generated ids.
- The frozen inventory is the whole acceptance surface: an unknown payload member is rejected by name
  (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/validation-helpers.ts:30`), and the member lists
  live only in `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/dispositions.ts`, so adding a field to any released event requires editing the inventory, not the
  validator.
- `assistant/chunk` is the one known type that skips `assertReleasedEventPayload` in the migration stage
  (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/migration.ts:99`); its per-chunk semantics are
  not enforced on this edge.
- A surface replacement must cite every node it shadows, and its range must still be on the current surface —
  enforced at `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/relationships.ts:414` and
  `vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/relationships.ts:411`.
- Vocabulary policy is the caller's choice, not the artifact's: `vocabularyNeutral = true` makes the same v1
  artifact pass that the v0 path refuses (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/validation.ts:82`).
- `opaque` members are checked with `isJsonValue` only (`vendor/dsh-harness/packages/session/session-format-v0-to-v1/src/validation.ts:212`),
  so a lossless JSON payload with an unknown nested `kind` must stay accepted — not enforced as a closed union.

## Verify

```
pnpm vitest run packages/session/session-format-v0-to-v1/tests/codec.spec.ts
pnpm vitest run packages/session/session-format-v0-to-v1
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/testing/` is a test-only facade
re-exported through the `./src/*` subpath, not a separate unit, and `tests/` holds no product entry point.

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| — | — | — |

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/session/session-format-v0-to-v1`
<!-- study:end -->
