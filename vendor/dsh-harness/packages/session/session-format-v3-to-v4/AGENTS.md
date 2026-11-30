# session-format-v3-to-v4

<!-- study:begin -->
## Scope

The V3→V4 edge of the Session format ladder: it promotes a released V3 logical header to V4, streams a V3 event log into V4 events (lifting wrapper `tool/result` rows into first-class `role: 'tool'` messages, converting plugin message sources and content tags, and closing evidenced interrupted turns), and appends the parent's missing `subagent/catalog` facts from child evidence the caller passes in. It also owns the V4 physical codec — which reuses the released V2 row framing rather than re-interpreting V4 rows as V3 — and the generation-owned V4 restorers/validators a catalog runs before exposing an artifact. It does not own the V3 source codec (`session-format-v2-to-v3`), the physical framing rules (`session-format-v2-to-v3`), scheduling and error policy (`session-format`), or successor publication (`session-persistence-jsonl`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported migration `sessionFormatV3ToV4` (registry descriptor) | `sessionFormatV3ToV4.migrateHeader(header)`; `createStage()` refuses | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:15` |
| exported factory `createSessionFormatV3ToV4(children)` | `createSessionFormatV3ToV4(childFacts)` → `stage.transformEvent(event, ctx)` / `stage.finish(ctx)` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:34` |
| exported codec `releasedV4SessionFormatCodec` | `createDecoder(header, 'strict')`, `encodeHeader(header, cut)`, `encodeEvent(event)` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/codec.ts:23` |
| exported `assertV4RowAdmission(row, knownEventTypes?)` | scanner admission before a recoverable suffix is discarded | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/codec.ts:62` |
| exported `restoreReleasedV4Artifact(artifact, knownEventTypes)` | `restoreReleasedV4Artifact(artifact, known)` after decode/migration | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:52` |
| exported `assertReleasedV4Header(header)` | also wired as `targetHeaderValidator` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:19` |
| exported `assertReleasedV4Relationships(artifact, knownEventTypes)` | lifecycle/surface validation without header or vocabulary checks | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:110` |
| exported `historicalChildCatalogSource(childArtifact)` | one child's evidence for `createSessionFormatV3ToV4` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/facts.ts:12` |
| exported `RELEASED_V3_EVENT_TYPES` | `RELEASED_V3_EVENT_TYPES.has(type)` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/extension-identities.ts:8` |
| re-exported `releasedV3SessionFormatCodec` | V3 source codec, owned by `session-format-v2-to-v3` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/index.ts:3` |
| package descriptor `dsh.sessionFormatMigration` | the catalog reads `migration`/`targetCodec`/`targetRestorer` names | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/package.json:32` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | header-only declaration | `createStage()` throws `SessionFormatUnsupportedMigrationError`; only `migrateHeader` works, so the caller gets a promoted header and no body | `throw new SessionFormatUnsupportedMigrationError('V3 catalog migration requires explicit historical child facts, including an empty array for a parent without children')` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:24` | `sessionFormatV3ToV4.createStage()` on the registry entry (`vendor/dsh-harness/packages/session/session-format-v3-to-v4/package.json:37`) | default of the declaration; `migrateHeader` runs `assertReleasedV3Header` first (`vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:20`) |
| `B02` | evidence-bound stage | events are converted and emitted; `finish()` returns the inherited count and appends the missing child catalogs | `createStage: input => new ReleasedV3ToV4Stage(input, children),` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:37` | `createSessionFormatV3ToV4([])` — explicit "no children" | the array is captured by reference for the stage's lifetime; each stage is independent |
| `B03` | unseeded session | target reports zero inherited events (`headerInheritedEventCount = 0`, `finish()` returns `0`); no inherited marker is searched | `this.cut = input.sourceHeader.isSeeded ? undefined : 0` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:59` | V3 header `{isSeeded: false, ...}` | seeded leaves `cut` undefined until B04, and `finish()` then throws (`vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:138`) |
| `B04` | inherited cut at end-seed | inherited cut moves to the end-seed's target seq; catalogs collected before it are discarded and stay the ancestors' | `if (event.type === 'session/end-seed' && isSessionFormatJsonObject(event.data) && event.data['inherited'] === true) {` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:74` | seeded parent log with `{type:'session/end-seed', data:{inherited:true}}` at seq 40 | unseeded header with the marker throws `SessionFormatError` (`vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:75`) |
| `B05` | opaque ignorable event | event is emitted as `plugin:<original>` with only `seq` rewritten — content tags, sources and references stay untouched | `return event['ignorable'] === true && !RELEASED_V3_EVENT_TYPES.has(event.type)` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/extension-identities.ts:76` | `{type:'experimental/thing', ignorable:true}` | local call site `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:89-90`; skips B06 and all conversion |
| `B06` | unknown required V3 type | migration aborts with `SessionFormatUnsupportedMigrationError` naming type and seq; no artifact is published | `if (!RELEASED_V3_EVENT_TYPES.has(event.type)) {` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:97` | `{type:'tool/code-dispatch', seq:7}` — in neither the V3 set nor ignorable | `ignorable: true` routes to B05 instead |
| `B07` | interrupted-turn close | an extra `turn/end` with `data.reason.kind = 'interrupted'` is emitted **before** the new `turn/start`, so every later target seq and reference shifts by one | `const interrupted = event.type === 'turn/start' && this.turn !== undefined && !this.stepOpen` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:119` | `agent/inbox/spliced` `{target:'next-turn', inserted:[…]}` then `turn/start` with `turn: n+1`, no open step | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:120` adds `this.nextTurnSpliced` and `data['turn'] === this.turn + 1`; state cleared at `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:124-133` |
| `B08` | child evidence conflict | `SessionFormatUnsupportedMigrationError` naming the child (and raw log path) instead of an appended catalog | `if (existing['childCreatedAt'] !== source['childCreatedAt']) {` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:160` | log carries catalog for `c1` with `childCreatedAt: 10`; evidence says `11` | duplicate payload inside the log refuses at `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:145`; `mode`/`label` mismatch at `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:163`; matching evidence is skipped without a second event |
| `B09` | catalog-fact fallback | appended `subagent/catalog` payload falls back to `{version:1, mode:'unknown'}` when the child evidence has no exactly-one supported descriptor | `if (count !== 1 \|\| !known) return undefined` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/facts.ts:51` | child evidence with `descriptorCount: 0` | non-subagent or childless evidence refuses at `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/facts.ts:14`; used at `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:168`; `known` needs descriptor `version` in `[1, 2, 3]` (`vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/facts.ts:50`); V1 always reads as `continuable` (`vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/facts.ts:61`) |
| `B10` | converted event emitted (default) | exactly one V4 event per admitted source event, at the next target seq, with `plugin:`-namespaced content tags, lifted tool-result, rewritten plugin source and remapped local refs | `if (event.seq !== this.mapping.length) throw new SessionFormatError('V3 source events must be dense')` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:66` | plain `assistant/message` with a `{type:'text'}` block | default for every event not taken by B05–B07; denseness is the only gate; emission at `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:110` |
| `B11` | V4 physical framing gate | header/rows are re-framed as `version: 2` for the released codec and stamped back to `4`; any non-V4 value refuses with `SessionFormatError` | `if (!isSessionFormatJsonObject(value) \|\| value['version'] !== 4) throw new SessionFormatError('expected format v4 physical header')` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/codec.ts:15` | `releasedV4SessionFormatCodec.decodeHeader({version:3, …})` | the same header must first pass the exact-field allowlist of `assertReleasedV4Header` (`vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:24`); `physicalV2` is the only framing adaptation and no V4 event reaches a V3 semantic validator (`vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/codec.ts:26`, `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/codec.ts:44`) |
| `B12` | deferred admission of ignorable developer rows | the row is admitted with **no** V4 payload validation when the scanner's vocabulary lacks `developer/message`; with the vocabulary, or through `encodeEvent`, it is validated | `if (row['type'] === 'developer/message' && row['ignorable'] === true` and `&& knownEventTypes?.has('developer/message') !== true) return` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/codec.ts:64` | `assertV4RowAdmission(row)` called without `knownEventTypes` on a `developer/message` tail row | only use of `knownEventTypes` in admission; encoder never defers (`vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/codec.ts:47-50`) |
| `B13` | unknown-event policy on restore | required unknown type → `SessionFormatUnsupportedMigrationError`; ignorable unknown type → carried untouched and skipped by all later native checks | `if (!knownEventTypes.has(event.type) && event['ignorable'] !== true) {` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:59` | artifact with `{type:'future/event'}` and no `ignorable` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:65` `if (!knownEventTypes.has(event.type)) continue` — no retired-syntax, source or relationship checks for unknown ignorable rows |
| `B14` | delivery generation gate | a `session-log-deepseek/delivery-accepted` for another generation yields `undefined`: no `throughSeq` check and no ownership check | `if (version !== currentVersion) return undefined` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:94` | V3 delivery marker inside a V4 artifact restored with `currentVersion = 4` | absent `sessionFormatVersion` counts as `0` (`vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:93`); migration refuses a V3 marker claiming 4 (`vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:84`) and defers ownership to `finish()` (`vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:151`) |
| `B15` | relationship scope gate | only `RELATIONSHIP_TYPES` members reach the lifecycle/surface state machine; every other admitted event (`todo/write`, `goal/change`, `team/*`, `approval/*`) is never relationship-checked | `if (!this.knownEventTypes.has(event.type) \|\| !RELATIONSHIP_TYPES.has(event.type)) return` | `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/relationships.ts:267` | `todo/write` whose `surfaceOp` names a missing seq restores without error | the set is fixed at `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/relationships.ts:9-14` |

## Selection paths

```mermaid
flowchart TD
  E1(["sessionFormatV3ToV4.createStage() / createSessionFormatV3ToV4(children)"])
  P1{"createStage: input => new ReleasedV3ToV4Stage(input, children),<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:37"}
  B01["B01 header-only declaration<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:24"]
  B02["B02 evidence-bound stage<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:34"]
  E1 --> P1
  P1 -- "no children binding" --> B01
  P1 -- "children bound" --> B02

  E2(["ReleasedV3ToV4Stage.transformEvent(event, context)"])
  P2{"this.cut = input.sourceHeader.isSeeded ? undefined : 0<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:59"}
  B03["B03 unseeded session<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:59"]
  P4{"if (event.type === 'session/end-seed' && isSessionFormatJsonObject(event.data) && event.data['inherited'] === true) {<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:74"}
  B04["B04 inherited cut at end-seed<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:74"]
  P5{"return event['ignorable'] === true && !RELEASED_V3_EVENT_TYPES.has(event.type)<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/extension-identities.ts:76"}
  B05["B05 opaque ignorable event<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/extension-identities.ts:76"]
  P6{"if (!RELEASED_V3_EVENT_TYPES.has(event.type)) {<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:97"}
  B06["B06 unknown required V3 type<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:97"]
  P7{"const interrupted = event.type === 'turn/start' && this.turn !== undefined && !this.stepOpen<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:119"}
  B07["B07 interrupted-turn close<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:119"]
  B10["B10 converted event emitted (default)<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:66"]
  E2 --> P2
  P2 -- "isSeeded false" --> B03
  P2 -- "isSeeded true" --> P4
  P4 -- "inherited marker" --> B04
  P4 -- "otherwise" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> B10

  E3(["ReleasedV3ToV4Stage.finish(context)"])
  P8{"if (existing['childCreatedAt'] !== source['childCreatedAt']) {<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:160"}
  B08["B08 child evidence conflict<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:160"]
  P9{"if (count !== 1 || !known) return undefined<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/facts.ts:51"}
  B09["B09 catalog-fact fallback<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/facts.ts:51"]
  N1["descriptor-derived catalog appended<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:170"]
  E3 --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> P9
  P9 -- "yes" --> B09
  P9 -- "no" --> N1
```

```mermaid
flowchart TD
  C1(["releasedV4SessionFormatCodec.decodeHeader / createDecoder / encodeEvent"])
  PC{"if (!isSessionFormatJsonObject(value) || value['version'] !== 4) throw new SessionFormatError('expected format v4 physical header')<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/codec.ts:15"}
  B11["B11 V4 physical framing gate<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/codec.ts:15"]
  PA{"if (row['type'] === 'developer/message' && row['ignorable'] === true<br/>&& knownEventTypes?.has('developer/message') !== true) return<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/codec.ts:64"}
  B12["B12 deferred admission of ignorable developer rows<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/codec.ts:64"]
  N2["admitted row: framing forwarded to the released V2 codec<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/codec.ts:52"]
  C1 --> PC
  PC -- "not version 4" --> B11
  PC -- "version 4" --> PA
  PA -- "ignorable, vocabulary absent" --> B12
  PA -- "otherwise" --> N2

  R1(["restoreReleasedV4Artifact(artifact, knownEventTypes)"])
  PR{"if (!knownEventTypes.has(event.type) && event['ignorable'] !== true) {<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:59"}
  B13["B13 unknown-event policy on restore<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:59"]
  PD{"if (version !== currentVersion) return undefined<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:94"}
  B14["B14 delivery generation gate<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:94"]
  PL{"if (!this.knownEventTypes.has(event.type) || !RELATIONSHIP_TYPES.has(event.type)) return<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/relationships.ts:267"}
  B15["B15 relationship scope gate<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/relationships.ts:267"]
  N3["artifact returned unchanged<br/>vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:80"]
  R1 --> PR
  PR -- "required unknown" --> B13
  PR -- "known type" --> PD
  PD -- "other generation" --> B14
  PD -- "active generation" --> PL
  PL -- "no relationship rule" --> B15
  PL -- "RELATIONSHIP_TYPES member" --> N3
```

## Invariants and traps

- A seeded V3 log must carry `session/end-seed` with `inherited === true`; until then `cut` stays `undefined` and `finish()` throws on `sessionFormatCount` — `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:59` and `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:138`.
- Every admitted source event consumes exactly one target seq, incremented before any conversion or repair insertion, so B07's extra `turn/end` shifts all later target coordinates and the `mapping` used for reference remapping — `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:72-73`.
- V3 references must name earlier source events and are translated through `mapping`; an unshifted event keeps its identity (`if (seq === event.seq) return event`) — `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/references.ts:19` and `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/references.ts:23`.
- Child evidence is sorted by `childCreatedAt` then `childId`, so appended catalog order is deterministic; a repeated `childId` inside the log refuses — `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:56-58` and `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/migration.ts:145`.
- V4 header exactness: five required keys plus at most four optional ones, `origin` only `'subagent'`, `cwd` absolute — a header outside that set is refused on every restore/encode — `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:21-33`.
- Version-3 catalog rules (name regex, never `lead`, unique) apply **only** when `value['version'] === 3`; versions 0–2 fall back to `catalogFact` and are never name-checked — `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:145`.
- An unstarted `tool/result` is accepted only for the exact `TOOL_NOT_STARTED` shapes: a `forked-tool-result-<callId>-<seq>` id or an `interrupted-tool-result-<callId>-<seq>` id with the fixed interruption text — `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/relationships.ts:336-346`.
- Relationship state is per-read (`new Relationships(...)` inside the validator), so no turn/step/tool state survives between artifacts — `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/relationships.ts:383`.
- `RELEASED_V3_EVENT_TYPES` is a frozen historical list and must not be regenerated from the current Session event set, or old logs start refusing or converting by the newest vocabulary — `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/extension-identities.ts:5`.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/session/session-format-v3-to-v4/tests/migration.spec.ts
pnpm vitest run packages/session/session-format-v3-to-v4
pnpm exec tsc -b packages/session/session-format-v3-to-v4/tsconfig.json
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/testing/validation.ts` is an in-package test helper (`assertReleasedV4Artifact`), not a package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/session/session-format-v3-to-v4`
<!-- study:end -->
