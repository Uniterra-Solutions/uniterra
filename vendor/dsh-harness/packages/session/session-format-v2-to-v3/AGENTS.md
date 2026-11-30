# session-format-v2-to-v3

<!-- study:begin -->
## Scope

Restores a released V2 Session as V3 for the session-format catalog. Callers get four things: a header-only promotion (`version: 2` → `3`, preset `code` → `ptc`), a streaming stage that moves the recorded request prompt out of `request/header.data.header.system` into synthetic `system/message` surface nodes, a remap of the audited same-artifact sequence references plus PTC/preset vocabulary, and the V3 side — codec, header validator, and restorer — that admits the result and any native V3 generation. Every refusal is typed: `SessionFormatUnsupportedMigrationError` for input whose meaning cannot be preserved, `SessionFormatError` for malformed, misplaced, or contradictory input. The package reads no files, publishes nothing, and mutates no committed generation; persistence owns publication.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| migration declaration | `sessionFormatV2ToV3.migrateHeader(sourceHeader)` → V3 header | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:16` |
| migration stage | `sessionFormatV2ToV3.createStage(input)` then `transformRun(run, ctx)` / `finish(ctx)` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:20` |
| V3 codec (declared `targetCodec`) | `releasedV3SessionFormatCodec.decodeHeader` / `createDecoder(value, recovery)` / `encodeHeader` / `encodeEvent` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/codec.ts:15` |
| header validator (declared `targetHeaderValidator`) | `assertReleasedV3Header(header)` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/validation.ts:12` |
| restorer (declared `targetRestorer`) | `restoreReleasedV3Artifact(artifact, knownEventTypes)` → same artifact | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/validation.ts:24` |
| re-exported source codec | `releasedV2SessionFormatCodec` (owned by `session-format-v1-to-v2`) | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/index.ts:3` |

The manifest that binds these names is `vendor/dsh-harness/packages/session/session-format-v2-to-v3/package.json:32`.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | preset promoted `code` → `ptc` | target header, and every `agent-preset/selected` payload, carry `agentPreset: 'ptc'` where the source said `code` | `header.agentPreset === 'code'` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:18` | V2 header `{version:2, agentPreset:'code'}` → `{version:3, agentPreset:'ptc'}` | the event-side copy of the same rename is `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:143`; a custom preset that happens to use the legacy id is indistinguishable (README Known Limitations) |
| `B02` | header untouched but promoted | header returned as `{...header, version: 3}` with every other field verbatim | default: `header.agentPreset` absent, or any string other than `code` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:18` | `{version:2, agentPreset:'review'}` → agentPreset stays `review` | default for this entry point; `assertReleasedV2Header(header)` runs first and throws before any promotion (same file, line 17) |
| `B03` | first system head appended | an extra `system/message` event with `surfaceOp: 'append'`, `content: []`, the open step's `turn`/`step` and the step's `time`, emitted before the rest of the batch | `event.type === 'step/start'` and `this.head === undefined` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:73` | first `step/start` of a fresh Session whose prompt is still empty | the step event is `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:71`; later steps insert no head, and a log with no step gets none (so event count is unchanged) |
| `B04` | prompt change becomes a head replacement | one `system/message` inserted immediately before the `request/header`, `surfaceOp: { op: 'replace', start: <head>, end: <head> }` with `sourceEventSeqs: [<head>]`, text equal to the new prompt | `prompt !== this.prompt` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:53` | step 2 request header adds `header.system: 'You are X'` after an empty head | `prompt` is `typeof system === 'string' ? system : ''` (line 52), so absent and empty are the same prompt; a change with no open step is refused, not moved (`this.step === undefined`, line 110) |
| `B05` | unchanged prompt: strip only | no event inserted; the emitted `request/header` has no `data.header.system` key even when the source carried one | `event.type === 'request/header'` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:50` | two consecutive steps with the identical prompt → one empty head, both headers without `system` | default for the request-header case: the strip at line 54 is unconditional, the insertion at line 53 is not |
| `B06` | surface before the first step refused | whole migration refused with `SessionFormatUnsupportedMigrationError`; nothing is published | `SURFACE_TYPES.has(event.type) && this.head === undefined` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:56` | V2 log whose first event is a `user/message`, with no preceding `step/start` | the set is `system/message`, `user/message`, `assistant/message`, `tool/result` (`vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/payload.ts:9`) |
| `B07` | inherited cut from the end-seed marker | `finish()` returns the mapped target position of the marker, which becomes the V3 inherited event count | `event.type === 'session/end-seed' && data['inherited'] === true` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:59` | seeded V2 Session with `session/end-seed {inherited:true}` at source seq 7 → finish returns the target seq of that event | an unseeded log carrying the marker throws (line 60); a mismatched `sourceInheritedEventCount` throws at line 85; unseeded stages expose `headerInheritedEventCount: 0` from construction (line 41) |
| `B08` | delivery marker claiming V3 refused | `SessionFormatError`; a V2 upload watermark is not promoted into a V3 one | `data['sessionFormatVersion'] === 3` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:65` | `session-log-deepseek/delivery-accepted` with `data.sessionFormatVersion: 3` | a marker naming another Session is recorded at line 66 and refused in `finish()` unless inherited under `parentSession` (lines 88-91); other generations pass through unchanged |
| `B09` | PTC dispatch tags renamed | emitted event type is `tool/ptc-dispatch-start` / `tool/ptc-dispatch`; payload values unchanged | `case 'tool/code-dispatch-start':` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:145` | V2 `tool/code-dispatch-start` → V3 `tool/ptc-dispatch-start` | both arms are lines 145-148; the same two names arriving in the *source* are refused when not `ignorable` (`vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/validation.ts:82`) |
| `B10` | plugin attribution renamed | message emitted verbatim; only a fail of the guard rewrites `source.plugin` to `tools-ptc` | `source['kind'] !== 'plugin' \|\| source['plugin'] !== 'tools-code-mode'` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:171` | `{kind:'plugin', plugin:'tools-code-mode'}` → `tools-ptc`; `{kind:'tool'}` → unchanged | the three slots are `user/message`, `agent/inbox/spliced.data.inserted[]`, `session/title-llm-request.data.messages[]` (lines 149-162); ids, text, and other plugin names never move |
| `B11` | every other admitted event passes through | event emitted at the next target seq with `type` and `data` untouched; only audited sequence references are renumbered | `default:` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:163` | a `command/done` with `sourceEventSeq` → that field renumbered, everything else identical | default path of the stage; an unclassified type is refused earlier by `assertEvent` (`disposition === undefined && !feedback`, `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/payload.ts:49`); remapping is `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/references.ts:30` |
| `B12` | physical header is not V3 | `decodeHeader` throws `SessionFormatError`; no row is decoded | `header['version'] !== 3` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/codec.ts:90` | `decodeHeader` on a header line with `version: 2` | default is the accepted path: a `version: 3` header is passed to the frozen V2 decoder for field checks and re-labelled (line 18) |
| `B13` | decoder recovery policy | `strict` throws the first canonical error at that event; default recoverable withholds the invalid event and its suffix, rethrowing only when a `turn/end` proves a commit | `recovery === 'strict'` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/codec.ts:38` | corrupt `assistant/message` payload at seq 4: strict throws there, recoverable drops seq 4..n and throws at the next `turn/end` (line 43) | `finish()` then requires an accepted inherited marker for a seeded Session and forbids one for an unseeded Session (lines 54-59) |
| `B14` | header validator gate | `SessionFormatError`; a `version: 3` header is re-checked by the frozen V2 field rules with the version masked | `header.version !== 3` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/validation.ts:13` | `assertReleasedV3Header({version: 2, ...})` throws; `version: 3` falls through to `assertReleasedV2Header` (line 14) | the same predicate also fires from `encodeHeader` (`vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/codec.ts:65`) and from the restorer (line 25) |
| `B15` | system message ownership and protected head | `SessionFormatError`; a `system/message` matching the open step is accepted, and the artifact handed back is the input artifact, not the private relationship view | `step === undefined \|\| step.turn !== data['turn'] \|\| step.step !== data['step']` | `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/validation.ts:39` | a `system/message` whose `step` names a step already closed by `step/end` | also refuses a head-covering replacement that is not exactly the head (lines 48-51), a surface replacement shadowing the head (line 57), and compaction of the head (line 63); default for every other event: projected and revalidated by `restoreReleasedV2Artifact` (line 73) |

Excluded as implementation: the dense-sequence guard (`event.seq !== this.mapping.length`, `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:45`) and the generated-id collision guards (lines 104, 115) only duplicate invariants the caller already sees as the typed refusals above; `headerInheritedEventCount` bookkeeping (line 41) is not a decision.

## Selection paths

```mermaid
flowchart TD
  E1(["migrateHeader(header)"])
  E2(["createStage → transformEvent per event"])
  E3(["releasedV3SessionFormatCodec"])
  E4(["assertReleasedV3Header / restoreReleasedV3Artifact"])

  P1{"header.agentPreset === 'code'<br/>vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:18"}
  B01["B01 preset promoted code to ptc"]
  B02["B02 default: version 3 only"]

  P2{"event.type === 'request/header'<br/>vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:50"}
  P2b{"prompt !== this.prompt<br/>vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:53"}
  B04["B04 prompt change as head replacement"]
  B05["B05 unchanged prompt: strip system only"]
  P3{"SURFACE_TYPES.has(event.type) && this.head === undefined<br/>vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:56"}
  B06["B06 surface before first step refused"]
  P4{"event.type === 'session/end-seed' && data['inherited'] === true<br/>vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:59"}
  B07["B07 inherited cut from end-seed"]
  P5{"data['sessionFormatVersion'] === 3<br/>vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:65"}
  B08["B08 delivery marker claiming V3 refused"]
  P6{"event.type === 'step/start'<br/>vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:71"}
  P6b{"this.head === undefined<br/>vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:73"}
  B03["B03 first system head appended"]
  P7{"default:<br/>vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:163"}
  B09["B09 PTC dispatch tags renamed"]
  P7b{"source['kind'] !== 'plugin' || source['plugin'] !== 'tools-code-mode'<br/>vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:171"}
  B10["B10 attribution renamed, else verbatim"]
  B11["B11 default: all other events pass through"]

  P8{"header['version'] !== 3<br/>vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/codec.ts:90"}
  B12["B12 non-V3 physical header refused"]
  P9{"recovery === 'strict'<br/>vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/codec.ts:38"}
  B13["B13 strict throws, recoverable withholds"]

  P10{"header.version !== 3<br/>vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/validation.ts:13"}
  B14["B14 header validator gate"]
  P11{"step === undefined || step.turn !== data['turn'] || step.step !== data['step']<br/>vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/validation.ts:39"}
  B15["B15 system message ownership and protected head"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> B02

  E2 --> P2
  P2 -- "yes" --> P2b
  P2 -- "no" --> P3
  P2b -- "changed" --> B04
  P2b -- "equal" --> B05
  P3 -- "yes" --> B06
  P3 -- "no" --> P4
  P4 -- "yes" --> B07
  P4 -- "no" --> P5
  P5 -- "yes" --> B08
  P5 -- "no" --> P6
  P6 -- "yes" --> P6b
  P6 -- "no" --> P7
  P6b -- "no head yet" --> B03
  P6b -- "head exists" --> P7
  P7 -- "tool/code-dispatch-start" --> B09
  P7 -- "user/message and friends" --> P7b
  P7 -- "any other type" --> B11
  P7b -- "unchanged / else tools-ptc" --> B10

  E3 --> P8
  P8 -- "yes" --> B12
  P8 -- "no" --> P9
  P9 -- "strict / recoverable" --> B13

  E4 --> P10
  P10 -- "yes" --> B14
  P10 -- "no" --> P11
  P11 -- "yes" --> B15
```

## Invariants and traps

- Source events must be dense and start at 0; `mapping.length` is the accepted-seq counter, so any reordering in the stage breaks every later reference — enforced at `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:45`.
- Sequence references are remapped by a per-event table, never recursively; adding a new coordinate-bearing field means adding an arm to `remapEvent`, not a generic numeric walk — `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/references.ts:30`.
- The system head is protected: the first surface event must be an appended `system/message`, and later replacements may cover exactly that head and nothing else — `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/validation.ts:43`.
- Synthetic ids are a SHA-256 over `['session-format-v2-to-v3', sourceHeader.id, anchor.seq, anchor.type]`; changing that tuple renames every existing head and silently breaks any diff or identity check on restored logs — `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/migration.ts:113`.
- The default recovery path withholds an invalid event *and its suffix* until a `turn/end` commits the drop, so a caller must treat a partial stage emission as unproven, never as a successful restore — `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/codec.ts:43`.
- `restoreReleasedV3Artifact` validates a private relationship view and returns the original artifact object; relying on the returned events to carry the rewritten PTC/repair ids is a mistake — `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/validation.ts:74`.
- `system` is stripped from `request/header.data.header` unconditionally, so re-running the stage on already-migrated data loses the prompt without re-inserting it — asserted as removed for native V3 at `vendor/dsh-harness/packages/session/session-format-v2-to-v3/src/payload.ts:218`.
- The package performs no file write and no repair of a refused generation; publication stays with JSONL persistence — not enforced here.

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/session/session-format-v2-to-v3/tests/migration.spec.ts
pnpm exec vitest run packages/session/session-format-v2-to-v3
```

## Nested package roots

None — this directory is a leaf; `src/` holds six flat modules and no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only <base> HEAD -- vendor/dsh-harness/packages/session/session-format-v2-to-v3`
<!-- study:end -->
