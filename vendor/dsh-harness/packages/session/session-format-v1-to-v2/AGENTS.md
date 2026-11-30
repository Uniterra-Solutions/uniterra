# session-format-v1-to-v2

<!-- study:begin -->
## Scope

This package is the frozen released-v1 → released-v2 Session edge plus the v2 physical codec. A caller hands it a decoded v1 event stream (or v1 physical rows) and gets back a v2 event stream where every top-level `assistant/chunk` row has been absorbed into the `assistant/message` (or `assistant/attempt`) that cited it, every `seq` and every declared same-Session reference has been remapped, and the inherited cut has become a tagged `session/end-seed { inherited: true }` event: plus the matching v2 header/row encoder, a recoverable v2 row decoder, and the validators that admit or refuse a released-v2 artifact. It owns no storage, no publication, and no fallback — persistence reaches it through `dsh-session-format-catalog`, which mounts the stage between the v1 codec and the v2 codec.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `sessionFormatV1ToV2` (migration descriptor, `fromVersion: 1`, `toVersion: 2`) | `sessionFormatV1ToV2.createStage({ sourceHeader, targetHeader, sourceInheritedEventCount, sourceKind })` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:43` |
| stage `transformEvent` / `transformRun` | `stage.transformEvent(event, migrationContext)` / `stage.transformRun(run, migrationContext)` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:76` |
| stage `finish` | `const targetInheritedEventCount = stage.finish(migrationContext)` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:90` |
| `releasedV2SessionFormatCodec.decodeHeader` | `releasedV2SessionFormatCodec.decodeHeader(headerValue)` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:27` |
| `releasedV2SessionFormatCodec.createDecoder` | `const d = releasedV2SessionFormatCodec.createDecoder(headerValue, 'strict' \| 'recoverable')`, then `d.decodeRow(row, context)` / `d.finish(context)` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:30` |
| `releasedV2SessionFormatCodec.encodeHeader` | `releasedV2SessionFormatCodec.encodeHeader(header, inheritedEventCount)` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:33` |
| `releasedV2SessionFormatCodec.encodeEvent` | `releasedV2SessionFormatCodec.encodeEvent(event)` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:36` |
| `restoreReleasedV2Artifact` | `restoreReleasedV2Artifact(artifact, knownEventTypes, relationshipHeaderVersion?)` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:148` |
| `assertReleasedV2PhysicalArtifact` | `assertReleasedV2PhysicalArtifact(artifact)` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:161` |
| `assertReleasedV2Header` | `assertReleasedV2Header(header)` (also called from `codec.encodeHeader` at `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:159`) | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:33` |
| `RELEASED_V2_EVENT_DISPOSITIONS` / `RELEASED_V2_EVENT_TYPES` | `RELEASED_V2_EVENT_TYPES.includes(type)` — the admitted v2 event set and payload-member inventory | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/dispositions.ts:17` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | decoded-edge payload validation | a known released-v0/v1 event type whose `data` has a missing or stray member throws `SessionFormatError` during migration; the same event passes unchanged through a `'transformed'` stage | `input.sourceKind === 'decoded'` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:52` | a stored v1 generation (plan starts at v1, so `sourceKind` is `'decoded'`) with `user/message` carrying an extra `data.mood` member | cross: `@deepseek-ai/dsh-session-format-v0-to-v1` owns `assertReleasedEventPayload` (called at `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:102`); the catalog sets the kind per edge position (`vendor/dsh-harness/packages/session/session-format/src/chain.ts:112`) |
| `B02` | unknown v1 event refused | `SessionFormatUnsupportedMigrationError` ("format v1 contains unknown event type … at seq N"), migration aborts, no target rows | `RELEASED_V0_EVENT_DISPOSITIONS[event.type] === undefined` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:130` | `{"type":"acme/custom","seq":7,"time":1,"data":{}}` in a v1 row stream | `ignorable: true` does not rescue it (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/README.md:106`); the refusal is raised through `refusal()` at `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:693` |
| `B03` | closing event settles the attempt | a synthetic `assistant/attempt` event carrying the partial embedded `stream` is emitted at the last chunk's position, then the closing event is copied | `closesAttempt(event)` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:158` | two `assistant/chunk` rows in turn 1 step 1, unanswered, followed by `step/end` | `closesAttempt` = `turn/end`, `step/end`, `llm/retry`, `llm/retry-started` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:450`-`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:455`); the same settlement runs for chunk runs whose `turn`/`step` moved on (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:246`-`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:253`) |
| `B04` | interleaved event buffered | an event that neither closes the attempt nor is a chunk/message is withheld and emitted after the settlement event, so the v2 row order differs from v1 | `state.pending !== undefined` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:163` | a `session/title` row arriving between two `assistant/chunk` rows | buffer is `StreamingAttempt.afterLastChunk`, flushed by `flushBuffered` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:314`); unrelated events keep relative order among themselves |
| `B05` | interrupted-turn synthesis | a `turn/end { turn: N, reason: { kind: 'interrupted' } }` event appears in the target that had no v1 counterpart, immediately before the new `turn/start`; any pending attempt is settled first | `state.previous?.type !== 'agent/inbox/spliced'` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:399` | `agent/inbox/spliced { target: 'next-turn', inserted: [msg] }` in turn 1 with no `turn/end`, then `turn/start` turn 2 | the quoted guard is the `agent/inbox/spliced` conjunct: synthesis fires where that guard fails to return, i.e. splice present, `splice['target']` is `'next-turn'` with non-empty `inserted`, `openStep === null`, and `turn === openTurn + 1` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:397`-`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:403`) |
| `B06` | citation mismatch refused | `SessionFormatUnsupportedMigrationError` ("chunk references are not one complete ordered attempt"); the whole migration refuses rather than re-pointing the message | `!matchesChunkSources(pending.group, sources)` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:293` | `assistant/message` citing `[3,4]` while the pending attempt accumulated chunks `3,4,5` | exact set and order are required (`matchesChunkSources`, `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:473`); absent `sourceEventSeqs` with a pending attempt also refuses (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:282`), while `sources.length === 0` is legal and starts a fresh empty stream (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:287`) |
| `B07` | inherited cut marker | one extra `session/end-seed { inherited: true }` event is written at the inherited boundary (or at the end when the cut is never crossed); `finish` returns that boundary as `targetInheritedEventCount` | `origin === state.sourceCut && type === 'session/end-seed'` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:360` | a seeded v1 Session whose cut is 4 and whose first post-cut event is `turn/start` → marker at target seq 4 | when the cut is never crossed, `finish` appends the marker instead (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:224`); a source `session/end-seed` exactly at the cut is rewritten to `{ inherited: true }` rather than duplicated (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:329`-`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:333`); a cut that splits an attempt refuses (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:372`) |
| `B08` | dangling reference refused | `SessionFormatUnsupportedMigrationError` naming the consumed `assistant/chunk` seq, so a reference is never redirected to a different semantic event | `mapped === undefined` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:677` | `command/done` with `data.sourceEventSeq = 3` where seq 3 was a chunk absorbed into the message | references remapped only for the declared fields in `remapPayloadReferences` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:612`-`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:660`); `state.mapping` is filled only by `emitSource` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:335`), so a generated event's seq is never a valid reference target |
| `B09` | pass-through copy (default) | the event is copied to the target with a dense new `seq` and its declared same-Session references remapped; no event is added or removed | absence of B02-B08 — the final `emitSource` at `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:167` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:167` | a `user/message` at v1 seq 0 with no chunk context → v2 seq 0, unchanged payload | default; `targetSeq` increments per emitted event (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:337`), and `mapOne` refuses any reference to a seq that was not emitted (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:677`) |
| `B10` | strict vs recoverable decode | `'strict'` throws on the first malformed row or seq gap; `'recoverable'` latches that first issue, silently drops every later row, and re-throws it if a `turn/end` arrives, so `finish` yields the prefix before the fault | `recovery === 'strict'` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:96` | a 6-row v1 session with a corrupt row 3: `'strict'` throws, `'recoverable'` emits rows 0-2 and returns 0 | the latch is `if (issue !== undefined)` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:100`) and its `turn/end` rethrow is `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:101`; the seq-gap sibling is `event.seq !== eventCount` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:104`); a seeded artifact without an inherited marker refuses in `finish` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:121`) |
| `B11` | unseeded inherited count refused on encode | `encodeHeader` throws `SessionFormatError` ("unseeded format v2 Session has inherited events") instead of writing an inconsistent header | `!header.isSeeded && cut !== 0` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:161` | `encodeHeader({ ...header, isSeeded: false, delegationDepth: 0 }, 3)` | the decode-side counterpart is `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:121`-`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:126`; `encodeHeader` runs `assertReleasedV2Header` first (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:159`), so B15 fires before this one |
| `B12` | sourceEventSeqs range encoding | a run of 3+ consecutive increasing seqs is written as one `[start, end]` pair, a run of exactly 2 stays two scalars, and a non-increasing list is written verbatim; the row's JSON therefore differs while decoding yields the same numbers | `end - start >= 2` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:227` | `sourceEventSeqs: [4,5,6,7]` → `[[4,7]]`; `[4,5]` → `[4,5]` | the unordered fallback is `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:218`; decoding expands pairs and refuses ranges that overrun the event's own seq (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:198`) or are not strictly increasing (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:211`) |
| `B13` | unknown v2 event admitted as ignorable | `restoreReleasedV2Artifact` returns the artifact with the unknown event retained when it carries `ignorable: true` (or the type is in `knownEventTypes`); otherwise `SessionFormatUnsupportedMigrationError` | `record['ignorable'] === true` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:71` | `{"type":"acme/x","seq":2,"time":5,"data":{},"ignorable":true}` → artifact returned; the same row without `ignorable` refuses | admission requires `mode === 'current'` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:72`) and consults the installed vocabulary through `knownEventTypes?.has(type)` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:70`); the admitted set is `RELEASED_V2_EVENT_DISPOSITIONS` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/dispositions.ts:17`), from which `assistant/chunk` is absent |
| `B14` | physical-mode admission (default) | `assertReleasedV2PhysicalArtifact` never judges event vocabulary: unknown types pass, and the wider optional-key set (`ignorable`, `sourceEventSeqs`, `surfaceOp`) is allowed on every row | `mode === 'physical' \|\| disposition === undefined` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:78` | `assertReleasedV2PhysicalArtifact(artifact)` on a v2 artifact containing `acme/x` without `ignorable` → passes; `restoreReleasedV2Artifact` on the same artifact refuses (B13) | default path; under `'current'` mode a known non-surface event is restricted to `LOG_OPTIONAL = ['ignorable']`, so `surfaceOp`/`sourceEventSeqs` on e.g. `step/start` refuses (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:77`-`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:81`) |
| `B15` | header cwd must be absolute | `assertReleasedV2Header` throws `SessionFormatError` ("format v2 header cwd must be absolute"); `encodeHeader` therefore refuses to write such a header at all | `!isAbsolute(record['cwd'])` | `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:41` | header `{ ..., cwd: 'notes/2026' }` → throw; `cwd: '/repo/notes/2026'` passes | `cwd` is optional (`HEADER_OPTIONAL`, `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:18`); `origin`, when present, must be the single value `'subagent'` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:49`) |

Excluded on purpose: `isSeeded`/`delegationDepth`/`id` type checks, `snapshotSessionFormatJson` calls, and the `exactKeys` missing/unexpected-key loops are per-field guards that only ever surface through B15's label — one row each would be the same failure mode repeated. `refusal()`/`mapList`/`record`/`coordinate` casts are implementation. `recordLastTime` and `appendStreamRecord`'s merge (gap, index, id/name) only decide how chunk records are packed inside one `stream` array, and the embedded stream decodes to the same timed chunks either way (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:217`); they are excluded as packing, not caller-visible — the stream is verified by `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/testing/validation.ts:66`.

## Selection paths

```mermaid
flowchart TD
  E1(["sessionFormatV1ToV2.createStage(input)<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:43"])
  P1{"input.sourceKind === 'decoded'<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:52"}
  B01["B01 decoded-edge payload validation"]
  P2{"RELEASED_V0_EVENT_DISPOSITIONS[event.type] === undefined<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:130"}
  B02["B02 unknown v1 event refused"]
  P3{"state.previous?.type !== 'agent/inbox/spliced'<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:399"}
  B05["B05 interrupted-turn synthesis"]
  P4{"event.type === 'assistant/message'<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:154"}
  P5{"!matchesChunkSources(pending.group, sources)<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:293"}
  B06["B06 citation mismatch refused"]
  P6{"closesAttempt(event)<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:158"}
  B03["B03 closing event settles the attempt"]
  P7{"state.pending !== undefined<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:163"}
  B04["B04 interleaved event buffered"]
  P8{"origin === state.sourceCut && type === 'session/end-seed'<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:360"}
  B07["B07 inherited cut marker"]
  P9{"mapped === undefined<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:677"}
  B08["B08 dangling reference refused"]
  B09["B09 pass-through copy (default)"]
  E1 --> P1
  P1 -- "yes: payload validated" --> B01
  P1 -- "no" --> P2
  B01 --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "guard passes: no synthesis" --> P4
  P3 -- "guard fails: next-turn splice after an open turn" --> B05
  P4 -- "yes" --> P5
  P4 -- "no" --> P6
  P5 -- "yes" --> B06
  P5 -- "no: stream embedded in the message" --> P8
  P6 -- "yes" --> B03
  P6 -- "no" --> P7
  P7 -- "yes" --> B04
  P7 -- "no" --> P8
  P8 -- "yes: this row becomes the marker" --> P9
  P8 -- "no: marker inserted first" --> B07
  P9 -- "yes" --> B08
  P9 -- "no" --> B09
```

```mermaid
flowchart TD
  E2(["releasedV2SessionFormatCodec.createDecoder(headerValue, recovery)<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:30"])
  P10{"recovery === 'strict'<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:96"}
  B10["B10 strict vs recoverable decode"]
  S1(["validated artifact / prefix"])
  E3(["releasedV2SessionFormatCodec.encodeHeader(header, inheritedEventCount)<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:33"])
  P11{"!header.isSeeded && cut !== 0<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:161"}
  B11["B11 unseeded inherited count refused on encode"]
  E4(["releasedV2SessionFormatCodec.encodeEvent(event)<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:36"])
  P12{"end - start >= 2<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:227"}
  B12["B12 sourceEventSeqs range encoding"]
  E5(["restoreReleasedV2Artifact / assertReleasedV2PhysicalArtifact<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:148"])
  P13{"record['ignorable'] === true<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:71"}
  B13["B13 unknown v2 event admitted as ignorable"]
  P14{"mode === 'physical' || disposition === undefined<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:78"}
  B14["B14 physical-mode admission (default)"]
  E6(["assertReleasedV2Header(header)<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:33"])
  P15{"!isAbsolute(record['cwd'])<br/>vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:41"}
  B15["B15 header cwd must be absolute"]
  E2 --> P10
  P10 -- "'strict'" --> B10
  P10 -- "'recoverable'" --> S1
  E3 --> P11
  P11 -- "yes" --> B11
  P11 -- "no" --> S1
  E4 --> P12
  P12 -- "yes" --> B12
  P12 -- "no" --> S1
  E5 --> P13
  P13 -- "yes" --> B13
  P13 -- "no" --> P14
  P14 -- "yes" --> B14
  E6 --> P15
  P15 -- "yes" --> B15
  P15 -- "no" --> S1
```

## Invariants and traps

- **A consumed chunk is unaddressable.** `state.mapping` is written only by `emitSource` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:335`), never by `emitGenerated` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:347`); the synthetic `assistant/attempt` seq therefore cannot be a reference target, and any survivor naming a chunk refuses (B08). Do not "fix" a dangling reference by falling back to `seq - offset`.
- **Reference rewriting is field-selective.** `remapPayloadReferences` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:612`) switches on `command/done`, `compaction/prune`/`compaction/summary`, `session/title`/`session/title-llm-request` and defaults to returning `data` untouched (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:658`). Free text such as `session/title-llm-request.messages` keeps the v1 sequence numbers it embeds (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/README.md:50`); adding a case is a wire-format change, not a cleanup.
- **The inherited cut may not split an attempt.** Both the chunk path (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:372`) and the compressed-run path (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/migration.ts:378`) refuse, because a marker inserted mid-attempt would produce an artifact whose last inherited marker disagrees with its header.
- **`assistant/chunk` is not a v2 event type.** `RELEASED_V2_EVENT_DISPOSITIONS` is the v0 inventory minus four types, re-adding `assistant/attempt`, `assistant/message`, the delivery marker and `session/end-seed` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/dispositions.ts:8`-`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/dispositions.ts:29`), so a v2 row of type `assistant/chunk` is an unknown type for B13/B14. Keep the removal list and the re-adding list in step.
- **Density is checked twice, in different shapes.** The decoder compares against its own counter (`event.seq !== eventCount`, cited in B10's notes at `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:104`); `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:82` compares against the array index. An artifact that satisfies one and not the other is a caller-side bug, not a decoder one.
- **Seeded/unseeded agreement is enforced on both planes.** Decode: seeded must own exactly one inherited marker, unseeded none (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:121`-`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/codec.ts:126`). Validation: the *last* such marker must equal the artifact's own index `cut` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:92`), and an unseeded artifact must have `cut === 0` (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:63`).
- **`encodeHeader` writes no numeric cut.** The cut is represented only by the marker events, so a caller that drops inherited events without lowering `inheritedEventCount` produces a header that validation cannot distinguish from a truncated one — not enforced here; `restoreReleasedV2Artifact` catches it at `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts:92`.
- **Nothing here validates `data['stream']`.** `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/validation.ts` checks keys, density, seed state and relationships only; the full embedded-stream check (`expandAssistantStream` + `BlockAssembler` against `message.content`, `usage`, `replayState`) lives in the test helper `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/testing/validation.ts:66` and in persistence's publication path (`vendor/dsh-harness/packages/session/session-format-v1-to-v2/README.md:52`).

## Verify

```sh
# from vendor/dsh-harness
pnpm vitest run packages/session/session-format-v1-to-v2/tests
# one behaviour, cheapest: the migration suite's stage harness drives sourceKind decoded/transformed
pnpm vitest run packages/session/session-format-v1-to-v2/tests/migration.spec.ts
# typecheck the package's compiler face only
pnpm exec tsc -b packages/session/session-format-v1-to-v2/tsconfig.json
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/testing/validation.ts` is a test-only barrel over the same validators (it re-exports `assertReleasedV2PhysicalArtifact` at `vendor/dsh-harness/packages/session/session-format-v1-to-v2/src/testing/validation.ts:50`), and `tests/` holds three suites (`codec.spec.ts`, `migration.spec.ts`, `validation.spec.ts`) with no product surface of their own.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/session/session-format-v1-to-v2`
<!-- study:end -->
