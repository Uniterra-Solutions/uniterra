# @deepseek-ai/dsh-session-format

<!-- study:begin -->
## Scope

Persistence and export code hand this library one parsed physical Session header and a stream of parsed rows, and get back a current-format logical artifact: a header already classified as `current`, `migration-required`, `unsupported` or `malformed`, and events transformed by a unique chain of adjacent released migrations. It also owns the canonical `session[.vN].jsonl` basename that every generation-addressed artifact shares. Physical framing, compression, exclusive publication and Cordis lifecycle are outside the package, as are the concrete codecs and migration edges (they live in the sibling `session-format-*` packages and are injected here).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn | `createSessionFormatCatalog({ currentVersion, codecs, currentEncoder, migrations, restoreCurrent, restoreTransformedCurrent, restoreCurrentHeader })` | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:29` |
| exported fn | `catalog.readHeader(physicalHeader)` | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:45` |
| exported fn | `catalog.createRestore(physicalHeader, { recovery, validation })` then `decodeRow(row)` / `finish()` | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:124` |
| exported fn | `catalog.encodeCurrentHeader(header, inheritedEventCount)` / `catalog.encodeCurrentEvent(event)` | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:110` |
| exported fn | `createSessionFormatChain(options)`, then `.migrateHeader(header)` / `.createStream(header, cut, ctx)` | `vendor/dsh-harness/packages/session/session-format/src/chain.ts:41` |
| exported fn | `defineSessionFormatMigration({ name, fromVersion, toVersion, migrateHeader, createStage, validateTargetHeader })` | `vendor/dsh-harness/packages/session/session-format/src/chain.ts:24` |
| exported fn | `sessionFormatLogFilename(version)` / `parseSessionFormatLogFilename(basename)` | `vendor/dsh-harness/packages/session/session-format/src/filename.ts:14` |
| exported fn | `snapshotSessionFormatHeader(header)` / `snapshotSessionFormatJson(value)`; `sessionFormatCount`, `sessionFormatVersion`, `inspectSessionFormatVersion` | `vendor/dsh-harness/packages/session/session-format/src/json.ts:85` |
| exported class | `new SessionFormatEventCollector()` — read `.values` after the stream finishes | `vendor/dsh-harness/packages/session/session-format/src/context.ts:8` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | header classified current | `{ status: 'current', storedVersion, targetVersion, header }`; header is the migration chain's logical output | `storedVersion === chain.currentVersion ? 'current' : 'migration-required'` (`currentVersion` is a required option, `catalog.ts:51`) | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:74` | `{"version":2,"id":"s1","createdAt":1,"isSeeded":false,"delegationDepth":0}` against a catalog with `currentVersion: 2` | default path; same line as `B03` |
| `B02` | header newer than build | `{ status: 'unsupported', storedVersion, targetVersion, reason }` naming both versions; no header is returned | `storedVersion > chain.currentVersion` | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:52` | `version: 3` header read by a v2 build | cross: `currentVersion` is supplied by the catalog builder, not read from disk. No downgrade is ever attempted |
| `B03` | header older, migration required | `{ status: 'migration-required', storedVersion, targetVersion, header }`; header already migrated, events not yet read | `storedVersion === chain.currentVersion ? 'current' : 'migration-required'` | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:74` | `version: 1` header with a catalog whose `currentVersion` is `2` | else-arm of `B01`'s ternary; header migration runs through `chain.migrateHeader` at `catalog.ts:72` |
| `B04` | header version unreadable | `{ status: 'malformed', targetVersion, reason }` with **no** `storedVersion`; only the version probe ran | `catch (error: unknown)` | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:49` | `{"version": 1.5}` — `sessionFormatCount` rejects a non-integer | the caught throw comes from `inspectSessionFormatVersion` at `catalog.ts:48`; body rows are never touched |
| `B05` | migration refuses the header | `{ status: 'unsupported', ... , reason: error.message }` — the migration's own message reaches the caller | `error instanceof SessionFormatUnsupportedMigrationError` | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:80` | a v1→v2 edge whose `migrateHeader` throws `SessionFormatUnsupportedMigrationError('retired content')` | the only branch that turns a migration refusal into `unsupported` instead of `malformed`; same-shaped failure at `catalog.ts:88` is reported as `malformed` with `storedVersion` |
| `B06` | restore of a newer header throws | no restore object; `SessionFormatUnsupportedMigrationError` is thrown before the first row | `storedVersion > chain.currentVersion` | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:97` | `catalog.createRestore({ version: 3, ... }, { recovery: 'strict', validation: 'current' })` on a v2 build | thrown by `artifactCodec` at `catalog.ts:98`; callers cannot get a `decodeRow` handle for an unsupported artifact |
| `B07` | current-generation restore | no migration stages are compiled; decoded events pass through unchanged and `restore.header` is the codec's own header | `storedVersion === chain.currentVersion` | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:131` | current v2 artifact restored with `{ recovery: 'strict', validation: 'current' }` | default path for current data; `CurrentSessionFormatRestore` at `catalog.ts:170` |
| `B08` | validation policy on current input | `validation: 'current'` runs `restoreCurrent`; `validation: 'transformed'` applies `identityArtifact`, so only the codec's own validation ran | `restoreOptions.validation === 'current' ? options.restoreCurrent : identityArtifact` | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:135` | `{ recovery: 'recoverable', validation: 'transformed' }` over current v2 rows | mode/config: the weaker arm is the default a caller picks by copying persistence code |
| `B09` | historical restore selects restorer | migration stages are compiled; `validation: 'current'` validates with `restoreCurrent`, `validation: 'transformed'` with `restoreTransformedCurrent` | `restoreOptions.validation === 'current'` | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:150` | v1 rows restored with `validation: 'transformed'` — the transformed restorer sees the migrated artifact | default-restore path for old data; the chosen restorer is fixed for the whole restore, not per row |
| `B10` | non-adjacent migration declaration | `SessionFormatError` at definition time: `${name} must declare adjacent v${from}->v${from + 1}` | `to !== from + 1` | `vendor/dsh-harness/packages/session/session-format/src/chain.ts:30` | `defineSessionFormatMigration({ name: 'v2-v4', fromVersion: 2, toVersion: 4, ... })` | constructor validation; the error class differs from `B11`, so a caller cannot catch both as `unsupported` |
| `B11` | migration chain has a gap | `SessionFormatUnsupportedMigrationError` from the factory: `Session migration v{version}->v{version + 1} is missing` | `migration === undefined` | `vendor/dsh-harness/packages/session/session-format/src/chain.ts:67` | `currentVersion: 2` with only a `v0→v1` edge registered | duplicates are a separate `SessionFormatError` at `chain.ts:57`; both fire at construction, never at read time |
| `B12` | stored version newer than the chain | `SessionFormatUnsupportedMigrationError` from `migrateHeader` or `createStream`; no events are emitted | `from > this.currentVersion` | `vendor/dsh-harness/packages/session/session-format/src/chain.ts:81` | `chain.migrateHeader({ version: 3, ... })` on a chain with `currentVersion: 2` | same class as `B02`; the catalog reaches it only through its own newer-version guard at `catalog.ts:52` |
| `B13` | chain compiles and migrates | the factory returns a frozen chain; `migrateHeader` walks every edge, applies `restoreCurrentHeader`, and returns a header at `currentVersion` | `version < this.currentVersion` — the construction loop that demands one edge per lower version completes without a gap or a surplus edge | `vendor/dsh-harness/packages/session/session-format/src/chain.ts:65` | `currentVersion: 2` with `v0→v1` and `v1→v2` edges; `migrateHeader(v0Header)` returns a v2 header | default path of this entry point; the ordered edges are frozen at `chain.ts:76` and `plan()` slices them at `chain.ts:86` |
| `B14` | canonical log basename | generation 0 names `session.jsonl`; every later generation names `session.vN.jsonl`; invalid versions throw | `` generation === 0 ? 'session.jsonl' : `session.v${generation}.jsonl` `` | `vendor/dsh-harness/packages/session/session-format/src/filename.ts:16` | `sessionFormatLogFilename(0)` → `session.jsonl`; `sessionFormatLogFilename(27)` → `session.v27.jsonl` | cross: `session-persistence-jsonl`, `session-query` and snapshot fixtures all name files through this one function |
| `B15` | non-canonical basename | `undefined` — not `0` — for temp, uppercase, leading-zero, `.v0` and compression-suffixed names | `match === null` | `vendor/dsh-harness/packages/session/session-format/src/filename.ts:28` | `parseSessionFormatLogFilename('session.v0.jsonl')` → `undefined`; `'session.jsonl'` → `0` | regex at `filename.ts:5` demands `[1-9][0-9]*`; a version above `Number.MAX_SAFE_INTEGER` also parses to `undefined` (`filename.ts:31`), so only the payload rows are invalid |

Excluded, because unobservable or construction-only: duplicate codec registration (`SessionFormatError`, `catalog.ts:34`), missing/newer codec counts (`catalog.ts:38`, `catalog.ts:42`), the two `codec === undefined` arms proven unreachable by that construction (`catalog.ts:62`, `catalog.ts:104`), the encoder round-trip version checks (`catalog.ts:114`, `catalog.ts:118`), restorer version acceptance (`catalog.ts:270`, `chain.ts:135`), duplicate migration name/edge (`chain.ts:57`, `chain.ts:60`), `sourceKind` selection for the first versus later stage (`chain.ts:112` — a contract handed to migration authors, not a caller-visible outcome), and `SessionFormatEventCollector.emitRun` expansion (`context.ts:25`) plus `emitEvent` (`context.ts:17`), which have no predicate at all.

## Selection paths

```mermaid
flowchart TD
  EH(["catalog.readHeader(headerValue)"])
  P0{"catch (error: unknown)<br/>vendor/dsh-harness/packages/session/session-format/src/catalog.ts:49"}
  P1{"storedVersion > chain.currentVersion<br/>vendor/dsh-harness/packages/session/session-format/src/catalog.ts:52"}
  P2{"storedVersion === chain.currentVersion ? 'current' : 'migration-required'<br/>vendor/dsh-harness/packages/session/session-format/src/catalog.ts:74"}
  P3{"error instanceof SessionFormatUnsupportedMigrationError<br/>vendor/dsh-harness/packages/session/session-format/src/catalog.ts:80"}
  HOK(["status plus migrated header<br/>vendor/dsh-harness/packages/session/session-format/src/catalog.ts:71"])
  B01["B01 status 'current'"]
  B02["B02 status 'unsupported', newer build"]
  B03["B03 status 'migration-required'"]
  B04["B04 status 'malformed', no storedVersion"]
  B05["B05 status 'unsupported' with migration reason"]
  EH --> P0
  P0 -- "throws" --> B04
  P0 -- "version read" --> P1
  P1 -- "yes" --> B02
  P1 -- "no" --> P2
  P2 -- "'current'" --> B01
  P2 -- "'migration-required'" --> B03
  P2 -- "header decoded and migrated" --> P3
  P3 -- "yes" --> B05
  P3 -- "no" --> HOK

  ER(["catalog.createRestore(headerValue, { recovery, validation })"])
  P4{"storedVersion > chain.currentVersion<br/>vendor/dsh-harness/packages/session/session-format/src/catalog.ts:97"}
  P5{"storedVersion === chain.currentVersion<br/>vendor/dsh-harness/packages/session/session-format/src/catalog.ts:131"}
  P6{"restoreOptions.validation === 'current' ? options.restoreCurrent : identityArtifact<br/>vendor/dsh-harness/packages/session/session-format/src/catalog.ts:135"}
  P7{"restoreOptions.validation === 'current'<br/>vendor/dsh-harness/packages/session/session-format/src/catalog.ts:150"}
  B06["B06 throws SessionFormatUnsupportedMigrationError"]
  B07["B07 no migration stages, events pass through"]
  B08["B08 current input: full validation or identityArtifact"]
  B09["B09 migrating: restoreCurrent or restoreTransformedCurrent"]
  ER --> P4
  P4 -- "yes" --> B06
  P4 -- "no" --> P5
  P5 -- "yes" --> B07
  P5 -- "yes" --> P6
  P6 -- "either arm selects one restorer for the whole restore" --> B08
  P5 -- "no" --> P7
  P7 -- "either arm selects one restorer for the whole restore" --> B09

  EC(["createSessionFormatChain(options)"])
  P8{"to !== from + 1<br/>vendor/dsh-harness/packages/session/session-format/src/chain.ts:30"}
  P9{"migration === undefined<br/>vendor/dsh-harness/packages/session/session-format/src/chain.ts:67"}
  P10{"from > this.currentVersion<br/>vendor/dsh-harness/packages/session/session-format/src/chain.ts:81"}
  B10["B10 SessionFormatError: not adjacent"]
  B11["B11 SessionFormatUnsupportedMigrationError: gap"]
  B12["B12 SessionFormatUnsupportedMigrationError: stored newer"]
  B13["B13 chain compiles, migrateHeader returns current"]
  EC --> P8
  P8 -- "yes" --> B10
  P8 -- "no" --> P9
  P9 -- "yes" --> B11
  P9 -- "no" --> P10
  P10 -- "yes" --> B12
  P10 -- "no" --> B13

  EF(["sessionFormatLogFilename(version) / parseSessionFormatLogFilename(basename)"])
  P11{"generation === 0<br/>vendor/dsh-harness/packages/session/session-format/src/filename.ts:16"}
  P12{"match === null<br/>vendor/dsh-harness/packages/session/session-format/src/filename.ts:28"}
  B14["B14 session.jsonl for v0, session.vN.jsonl for vN"]
  B15["B15 undefined for non-canonical name"]
  FOK(["generation number, 0 when .vN absent<br/>vendor/dsh-harness/packages/session/session-format/src/filename.ts:29"])
  EF --> P11
  EF --> P12
  P11 -- "either arm yields one canonical basename" --> B14
  P12 -- "yes" --> B15
  P12 -- "no" --> FOK
```

## Invariants and traps

- The catalog requires exactly one codec for every version `0..currentVersion`; a gap throws `Session format codec v{n} is missing` at construction, so a build can never read a generation it cannot decode — enforced at `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:37`.
- The migration chain must be unique and gap-free, and the *missing edge* failure is the `SessionFormatUnsupportedMigrationError` class rather than a plain `SessionFormatError` — enforced at `vendor/dsh-harness/packages/session/session-format/src/chain.ts:67`; a caller's `catch` on that class therefore covers both unreadable-on-disk and misassembled-at-build cases.
- A decoder's predeclared `headerInheritedEventCount` must equal the cut its `finish()` returns, otherwise `streaming decoder changed its predeclared inherited cut` is thrown — enforced at `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:260` and per migration stage at `vendor/dsh-harness/packages/session/session-format/src/chain.ts:200`.
- Every injected restorer and encoder must return the installed current version; a v-1 header from `restoreCurrentHeader`, `restoreCurrent`, or `currentEncoder.encodeHeader` aborts the read — enforced at `catalog.ts:270`, `chain.ts:135`, `catalog.ts:114`, `catalog.ts:118`.
- Trap: with `validation: 'transformed'` an already-current artifact is passed through `identityArtifact` (`vendor/dsh-harness/packages/session/session-format/src/catalog.ts:135`), so the full current-format validation a caller believes it enabled never runs for current data — only the codec's own checks do.
- Trap: on the migrating path, a transformed restorer's failure is rewrapped as `SessionFormatUnsupportedMigrationError` unless `validation === 'current'` (`vendor/dsh-harness/packages/session/session-format/src/catalog.ts:242`), so a bug in a restorer is reported to the user as "unsupported migration". `validation: 'current'` rethrows the original error class.
- Trap: the current-generation restore exposes the codec's own header object (`this.header = decoder.header`, `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:180`) while the migrating restore exposes `migration.header`; nothing freezes or snapshots either before the restorer sees it, unlike header reads which go through `snapshotSessionFormatHeader` (`json.ts:85`).
- Trap: events are never validated as lossless JSON — `SessionFormatEventCollector.emitEvent` pushes verbatim (`vendor/dsh-harness/packages/session/session-format/src/context.ts:17`), while headers are detached, deep-frozen and type-checked by `snapshotSessionFormatJson` (`json.ts:71`). A restore can therefore hand back an event that cannot be written as JSON.
- `sessionFormatCount` rejects `-0` by identity, not by comparison, so a payload containing `-0` cannot name a generation, a cut or a `createdAt` — enforced at `vendor/dsh-harness/packages/session/session-format/src/json.ts:24`.
- Canonicality is the regex at `vendor/dsh-harness/packages/session/session-format/src/filename.ts:5`: `.v0`, leading zeros, uppercase `V`, `.tmp`/`.backup` infixes and compression suffixes all parse to `undefined`. Callers that enumerate a Session directory must not treat `undefined` as generation 0.

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/session/session-format/tests/filename.spec.ts
pnpm exec vitest run packages/session/session-format
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The sibling packages `session/session-format-catalog`, `session/session-format-v0-to-v1` and `session/session-format-v1-to-v2`…`v3-to-v4` supply the concrete codecs, edges and restorers injected here, and each is its own study unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/session/session-format`
<!-- study:end -->
