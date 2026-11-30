# session-format-catalog

<!-- study:begin -->
## Scope

Gives persistence readers one build-static Session format reader: classify a physical header (current / migration-required / unsupported / malformed), restore v0–v4 physical rows into the current v4 artifact, encode current records, and supply the browser-safe message-projection list — all without consulting mounted plugins. It also ships a child-bound variant whose v3→v4 edge knows one parent's historical children, and a v0–v3 historical catalog used to collect those children without recursively opening current Sessions. The decisions themselves (codec dispatch, adjacent edges, error wrapping) live in `@deepseek-ai/dsh-session-format`; this package owns *which* versions, edges and restorers are installed.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported catalog `sessionFormatCatalog` | `import { sessionFormatCatalog } from '@deepseek-ai/dsh-session-format-catalog'` then `.readHeader()`, `.createRestore()`, `.encodeCurrentHeader()`, `.encodeCurrentEvent()` | `vendor/dsh-harness/packages/session/session-format-catalog/src/generated.ts:48` |
| exported factory `createSessionFormatCatalogWithChildren(children)` | `createSessionFormatCatalogWithChildren(childFacts).createRestore(header, { recovery, validation })` | `vendor/dsh-harness/packages/session/session-format-catalog/src/children.ts:13` |
| exported catalog `historicalSessionFormatCatalog` | `.readHeader(header)` / `.createRestore(header, options)` for v0–v3 only | `vendor/dsh-harness/packages/session/session-format-catalog/src/historical.ts:10` |
| subpath `./message-projections` | `import { currentSessionMessageProjections } from '@deepseek-ai/dsh-session-format-catalog/message-projections'` | `vendor/dsh-harness/packages/session/session-format-catalog/src/message-projections.ts:7` |
| re-export `SessionFormatUnsupportedMigrationError` | `import { SessionFormatUnsupportedMigrationError } from '@deepseek-ai/dsh-session-format-catalog'` | `vendor/dsh-harness/packages/session/session-format-catalog/src/index.ts:6` |
| deep import `src/current.ts` (through the `./src/*` export) | `import { validateInstalledCurrentSessionArtifact } from '@deepseek-ai/dsh-session-format-catalog/src/current.ts'` | `vendor/dsh-harness/packages/session/session-format-catalog/src/current.ts:38` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | header classification | `readHeader` returns `status: 'current'` with the stored header, or `status: 'migration-required'` with the header already advanced to v4 (`isSeeded` synthesized for v0); no row bodies are read | `status: storedVersion === chain.currentVersion ? 'current' : 'migration-required',` (`vendor/dsh-harness/packages/session/session-format/src/catalog.ts:74`) | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:74` | v4 header → `status:'current'`; v0 header `{type:'session',version:0,id:'catalog',createdAt:1,seedLength:0,delegationDepth:0}` → `migration-required` + `isSeeded:true` (`vendor/dsh-harness/packages/session/session-format-catalog/tests/catalog.spec.ts:41`) | default path; `chain.currentVersion` is this package's `currentVersion: 4` (`vendor/dsh-harness/packages/session/session-format-catalog/src/generated.ts:17`). Predicate delegated: local call site `vendor/dsh-harness/packages/session/session-format-catalog/src/generated.ts:48` |
| `B02` | newer stored version | `readHeader` returns `status: 'unsupported'`, `targetVersion: 4`, a `reason` naming the stored version; `createRestore` throws `SessionFormatUnsupportedMigrationError` | `if (storedVersion > chain.currentVersion) {` (`vendor/dsh-harness/packages/session/session-format/src/catalog.ts:52`) | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:52` | `readHeader({type:'session',version:5,...})` | the same guard on the restore path is `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:97`; local assembly is `currentVersion: 4` |
| `B03` | malformed header | `readHeader` returns `status: 'malformed'` with a `reason`, never throws | `storedVersion = inspectSessionFormatVersion(headerValue)` (`vendor/dsh-harness/packages/session/session-format/src/catalog.ts:48`) | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:48` | `readHeader({type:'session',id:'x'})` — no `version` | the call's throw is caught at `.../catalog.ts:49` and mapped by `malformed(...)` at `.../catalog.ts:50` |
| `B04` | current input, validation mode | current-format rows go through `restoreCurrent` (installed `Session.fromRestore` semantics) under `'current'`, or are returned untouched under `'transformed'` | `restoreOptions.validation === 'current' ? options.restoreCurrent : identityArtifact` (`vendor/dsh-harness/packages/session/session-format/src/catalog.ts:135`) | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:135` | current header + `image/offload` targeting a missing image, `validation:'current'` → `throws(/image index 0 does not exist/)` (`vendor/dsh-harness/packages/session/session-format-catalog/tests/catalog.spec.ts:28`) | local restorer `vendor/dsh-harness/packages/session/session-format-catalog/src/generated.ts:32` |
| `B05` | migrated input, validation mode | after the v0–v3→v4 chain, `'current'` runs `restoreCurrent` (installed semantics), `'transformed'` runs `restoreTransformedCurrent` (released-v4 vocabulary restore only) | `restoreOptions.validation === 'current'` (`vendor/dsh-harness/packages/session/session-format/src/catalog.ts:150`) | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:150` | v2 header (seeded) + `session/end-seed` row, `validation:'current'` → v4 header with `inheritedEventCount: 4` (`vendor/dsh-harness/packages/session/session-format-catalog/tests/catalog.spec.ts:114`); the same input under `'transformed'` runs only the released-v4 vocabulary restore | local restorers `vendor/dsh-harness/packages/session/session-format-catalog/src/generated.ts:32` and `.../src/generated.ts:37`; the two differ exactly by the `validateInstalledCurrentSessionArtifact(restored)` call at `.../src/generated.ts:34` |
| `B06` | transformed migration refusal | under `'transformed'` a restorer failure is rethrown as `SessionFormatUnsupportedMigrationError` with the cause; under `'current'` the original error escapes | `if (this.validation === 'current'` (`vendor/dsh-harness/packages/session/session-format/src/catalog.ts:242`) | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:242` | v2 header + `{type:'external/event',ignorable:true}` → `throws(/cannot safely transform unclassified event external\/event/)` (`vendor/dsh-harness/packages/session/session-format-catalog/tests/catalog.spec.ts:153`) | caller-visible error *class* changes, not just the message |
| `B07` | header migration refusal | `readHeader` converts a chain refusal into `status: 'unsupported'` with the edge's reason instead of throwing | `if (error instanceof SessionFormatUnsupportedMigrationError) {` (`vendor/dsh-harness/packages/session/session-format/src/catalog.ts:80`) | `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:80` | a v0/v1 header whose header-edge refuses: the refusal is wrapped by `throwUnsupportedRefusal` (`vendor/dsh-harness/packages/session/session-format/src/chain.ts:151`) and surfaces as `unsupported` here | body-row refusals reach the caller as errors instead (see `B06`) |
| `B08` | children bound to one edge | only the v3→v4 edge is rebuilt with child evidence; every other codec and edge is byte-identical to `sessionFormatCatalog`, which ships the edge without child facts | `edge === sessionFormatV3ToV4 ? migration : edge),` (`vendor/dsh-harness/packages/session/session-format-catalog/src/children.ts:17`) | `vendor/dsh-harness/packages/session/session-format-catalog/src/children.ts:17` | `createSessionFormatCatalogWithChildren([])` — isolated replay: no children, v3 delivery markers naming a child refuse | default of this entry point is `[]` "declares no children" (`.../src/children.ts:10`); `createSessionFormatV3ToV4(children)` at `.../src/children.ts:14` |
| `B09` | historical catalog capped at v3 | `historicalSessionFormatCatalog` reads v0–v3 and restores v3 to **v3** (no v3→v4 edge): `readHeader(v4)` → `status:'unsupported'`, `createRestore(v4)` throws `SessionFormatUnsupportedMigrationError` | `currentVersion: 3,` (`vendor/dsh-harness/packages/session/session-format-catalog/src/historical.ts:11`) | `vendor/dsh-harness/packages/session/session-format-catalog/src/historical.ts:11` | v2 header → `readHeader` gives `migration-required` and `restore().finish().header.version === 3` (`vendor/dsh-harness/packages/session/session-format-catalog/tests/catalog.spec.ts:301`) | caller picks it for `source.version <= 3` (`vendor/dsh-harness/packages/experimental/webworker-packer/src/preview.ts:38`); it must never publish or complete a parent catalog |
| `B10` | released-v3 vocabulary kept | an ignorable v3 extension keeps its original `type` through the historical catalog, while `sessionFormatCatalog` namespaces it as `plugin:<type>` on the way to v4 | `restoreCurrent: artifact => restoreReleasedV3Artifact(artifact, RELEASED_V3_EVENT_TYPES),` (`vendor/dsh-harness/packages/session/session-format-catalog/src/historical.ts:15`) | `vendor/dsh-harness/packages/session/session-format-catalog/src/historical.ts:15` | v3 header + ignorable `developer/message` row: historical returns it unchanged; static catalog returns `plugin:developer/message` (`vendor/dsh-harness/packages/session/session-format-catalog/tests/catalog.spec.ts:293`) | the opaque test is `event['ignorable'] === true && !RELEASED_V3_EVENT_TYPES.has(event.type)` (`vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/extension-identities.ts:76`); twin restorer at `.../src/historical.ts:16` |
| `B11` | installed version mismatch | `validateInstalledCurrentSession*` throw `installed Session format is v4, got vN` instead of returning; the artifact twin is `current.ts:39` | `if (artifact.header.version !== SESSION_FORMAT_VERSION)` (`vendor/dsh-harness/packages/session/session-format-catalog/src/current.ts:39`) | `vendor/dsh-harness/packages/session/session-format-catalog/src/current.ts:39` | deep import `.../src/current.ts` and pass a version-3 artifact | header twin at `.../src/current.ts:19`; unreachable through `restoreCurrentHeader` because `assertReleasedV4Header` (`vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:20`) rejects non-v4 first |

## Selection paths

```mermaid
flowchart TD
  E1(["import { sessionFormatCatalog } from '@deepseek-ai/dsh-session-format-catalog'"])
  E2(["createSessionFormatCatalogWithChildren(children)"])
  E3(["historicalSessionFormatCatalog"])
  E4(["deep import src/current.ts"])

  P0{"storedVersion = inspectSessionFormatVersion(headerValue)<br/>session-format/src/catalog.ts:48"}
  B03["B03 malformed header"]

  P1{"if (storedVersion > chain.currentVersion) {<br/>session-format/src/catalog.ts:52"}
  B02["B02 newer stored version"]

  P2{"status: storedVersion === chain.currentVersion ? 'current' : 'migration-required',<br/>session-format/src/catalog.ts:74"}
  P2b{"if (error instanceof SessionFormatUnsupportedMigrationError) {<br/>session-format/src/catalog.ts:80"}
  B01["B01 header classification"]
  B07["B07 header migration refusal"]

  P3{"restoreOptions.validation === 'current' ? options.restoreCurrent : identityArtifact<br/>session-format/src/catalog.ts:135"}
  B04["B04 current input validated"]

  P4{"restoreOptions.validation === 'current'<br/>session-format/src/catalog.ts:150"}
  B05["B05 migrated input validation mode"]

  P5{"if (this.validation === 'current'<br/>session-format/src/catalog.ts:242"}
  B06["B06 transformed migration refusal"]

  P6{"edge === sessionFormatV3ToV4 ? migration : edge,<br/>session-format-catalog/src/children.ts:17"}
  B08["B08 children bound to v3-to-v4"]

  P7{"currentVersion: 3,<br/>session-format-catalog/src/historical.ts:11"}
  B09["B09 historical caps at v3"]

  P8{"restoreCurrent: artifact => restoreReleasedV3Artifact(artifact, RELEASED_V3_EVENT_TYPES),<br/>session-format-catalog/src/historical.ts:15"}
  B10["B10 released-v3 vocabulary kept"]

  P9{"if (artifact.header.version !== SESSION_FORMAT_VERSION)<br/>session-format-catalog/src/current.ts:39"}
  B11["B11 installed version mismatch"]

  E1 --> P0
  P0 -- "throws" --> B03
  P0 -- "parsed" --> P1
  P1 -- "yes" --> B02
  P1 -- "no" --> P2
  P2 --> P2b
  P2b -- "no" --> B01
  P2b -- "yes" --> B07
  E1 --> P3
  P3 --> B04
  E1 --> P4
  P4 --> B05
  E1 --> P5
  P5 --> B06
  E2 --> P6
  P6 --> B08
  E3 --> P7
  P7 --> B09
  E3 --> P8
  P8 --> B10
  E4 --> P9
  P9 --> B11
```

## Invariants and traps

- `currentVersion: 4` must equal `SESSION_FORMAT_VERSION` (`vendor/dsh-harness/packages/core/session/src/types.ts:90`), or every restore throws `current Session restorer returned v…` (`vendor/dsh-harness/packages/session/session-format/src/catalog.ts:270`); the equality is asserted by a test, not at runtime (`vendor/dsh-harness/packages/session/session-format-catalog/tests/catalog.spec.ts:40`).
- The codec list must hold exactly one codec per version `0..currentVersion` and none newer; assembly throws at `vendor/dsh-harness/packages/session/session-format/src/catalog.ts:38` (missing), `:40` (newer), `:34` (duplicate) before any Session can be read.
- `recovery` and `validation` have **no defaults** — both are required (`vendor/dsh-harness/packages/session/session-format/src/types.ts:200`, `:206`). Production historical reads pass `{ recovery: 'recoverable', validation: 'transformed' }`; worker/fixture verification passes `{ recovery: 'strict', validation: 'current' }` (`vendor/dsh-harness/packages/session/session-format-catalog/README.md`).
- Child evidence is retained, not copied: the array must stay unchanged "for the catalog's lifetime" (`vendor/dsh-harness/packages/session/session-format-catalog/src/children.ts:10`). Mutating it after assembly changes later restores.
- `restoreCurrent` (`.../src/generated.ts:32`) and `restoreTransformedCurrent` (`.../src/generated.ts:37`) are identical except that the former calls `validateInstalledCurrentSessionArtifact(restored)` (`.../src/generated.ts:34`). Adding that call to the transformed restorer silently tightens every `transformed` replay.
- Every `createRestore` allocates its own decoder and collector (`vendor/dsh-harness/packages/session/session-format/src/catalog.ts:128`–`:156`); a restore is single-pass and must not be shared or re-finished.
- `historicalSessionFormatCatalog` must never gain the v3→v4 edge: its chain stops at `sessionFormatV2ToV3` (`vendor/dsh-harness/packages/session/session-format-catalog/src/historical.ts:14`) precisely so child prerequisites can be collected without recursively opening current Sessions, and its restores cannot produce v4 (`B09`).
- `currentSessionMessageProjections` must cover exactly `MESSAGE_PROJECTION_EVENT_TYPES` (`vendor/dsh-harness/packages/session/session-format-catalog/src/message-projections.ts:7`): the coverage assertion is test-only (`vendor/dsh-harness/packages/session/session-format-catalog/tests/catalog.spec.ts:20`), so a new projection-bearing event type fails the suite, not the runtime — not enforced at runtime.
- `validateInstalledCurrentSessionHeader`'s version guard (`.../src/current.ts:19`) cannot fire through `restoreCurrentHeader`: `assertReleasedV4Header` (`vendor/dsh-harness/packages/session/session-format-v3-to-v4/src/validation.ts:20`) already requires `version === 4`. Only a direct deep import reaches it.
- `package.json` maps the `./message-projections` subpath to `lib/types/message-projections.js` (`vendor/dsh-harness/packages/session/session-format-catalog/package.json:23`–`:26`) — unlike the root export, it is a `lib/types/` artifact; the build config, not the source, keeps that path resolvable (`vendor/dsh-harness/packages/session/session-format-catalog/tsdown.config.ts`).

## Verify

Run from `vendor/dsh-harness` (the root `test` script builds native first, `package.json:61`, so call vitest directly):

```
pnpm vitest run packages/session/session-format-catalog/tests/catalog.spec.ts
pnpm vitest run packages/session/session-format-catalog/tests
```

`tests/catalog.spec.ts` is the cheapest end-to-end: it exercises `readHeader`, both validation modes, the full v0–v4 chain, current re-encode/reopen, the historical catalog and the message-projection coverage. `tests/children.spec.ts`, `tests/current.spec.ts`, `tests/developer-history.spec.ts` and `tests/preset-migration.spec.ts` cover the child-bound edge and historical cases.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The decisions it composes live in sibling packages (`vendor/dsh-harness/packages/session/session-format/`, `.../session-format-v0-to-v1/` … `.../session-format-v3-to-v4/`), which are separate units at this level.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/session/session-format-catalog`
<!-- study:end -->
