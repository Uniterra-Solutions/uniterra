# config-schema

<!-- study:begin -->
## Scope

Turns a prepared on-disk profile plus its ordered patch layers into one JSON Schema 2020-12 document that describes
the composed entry list, a separately addressable patch list, and every plugin Config reachable without mounting a
plugin. A caller gets a document whose `x-cordis` block carries per-entry discovery status, `configRef` targets, the
diagnostics that explain an incomplete catalog, and `complete` itself; the CLI prints it and maps `complete: false`
to exit 1. The same module exports a projector that turns one live plugin's native Schemastery graph into a
self-contained schema fragment, which is how the `cordis_inspect_query` Config provider describes a running plugin.
Discovery imports modules and runs Config getters and lazy builders (trusted plugin code), yet it never applies a
plugin, evaluates a `!!js` expression, executes a transform callback, or performs default insertion; composition,
layer selection, process streams, exit policy and the runtime-resolution interception belong to `../profile.ts`,
`../profile-resolution/` and the caller.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Exported `generateConfigSchema()` — the directory's module entry, re-exported by the package | `await generateConfigSchema(profile, layers, installAnchor)`; shipped as `dsh --profile <name> --dump-config-schema` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/index.ts:21` |
| Exported `collectConfigSchemas()` — boot-free discovery walk | `await collectConfigSchemas(profile, entries, resolution, diagnostics?)` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:78` |
| Exported `buildConfigSchemaDocument()` — document assembly | `await buildConfigSchemaDocument(profile, collected, targets, initialDiagnostics)` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:42` |
| Exported `createConfigProjector()` — Schemastery-to-JSON-Schema projector | `const project = await createConfigProjector(); project(nativeConfig, 'config')` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:149` |

Companion exports of the same surface: `isNativeConfigSchema()` (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/native.ts:10`), `LOADER_EXPRESSION_SCHEMA` (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:8`) and the `ConfigProjection` result type; a caller that projects one live plugin must define `#/$defs/loaderExpression` in its enclosing document, as `queryLiveConfig` does (`vendor/dsh-harness/packages/extensions/tool-cordis/src/config.ts:117`).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | complete schema document | one document with `$schema` 2020-12, `$defs`, and `x-cordis.complete: true`; the CLI prints it and exits 0 | `complete: !diagnostics.some(item => item.level === 'error')` — arm `true` (no error diagnostic), joined by the `true` conjuncts `!entries.some(…)` at `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:164` and `![...names.values()].some(…)` at `:165` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:163` | `collectConfigSchemas` over three rows whose Configs project with no limitations | default of `generateConfigSchema` and `buildConfigSchemaDocument`; incomplete documents still print — only `complete` and the exit code change (`vendor/dsh-harness/apps/cli/src/dump-config-schema.ts:47`) |
| `B02` | malformed row isolated | that row is recorded with `status: 'error'` and an error diagnostic carrying its `/index` path; sibling rows are still collected and the document is returned | `if (!record(value) \|\| typeof value.name !== 'string')` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:46` | `[{ ...row('good'), id: 'same' }, { id: 'same', name: 17 }]` — the second entry is `/1` with status `error` | `id`/`name` not a literal string (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:39`) and `group` not boolean/null (`:42`) reach the same status; a duplicate id after a malformed row drops its stale patch index entry (`:236`–`:240`) |
| `B03` | non-native Config unsupported | `status: 'unsupported'` plus the error `Config is not a native Schemastery schema`; no projection, so `configRef` falls back to `#/$defs/unknownConfig` | `if (!isNativeConfigSchema(schema)) {` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:205` | a plugin exporting `Config: { '~standard': { version: 1, vendor: 'other', validate() {} } }` | the identity predicate is `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/native.ts:10`–`:15`; the same false arm is the live tree's `unsupported` status in `vendor/dsh-harness/packages/extensions/tool-cordis/src/config.ts:36` |
| `B04` | entry recorded without children (default) | the row keeps its own `status` and `configRef` and contributes no descendant entries; a plugin export with no `Config` is `absent` over `#/$defs/unknownConfig` | `if (kind === undefined) continue` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:219` | `row('noop')` → `status: 'absent'`, `configRef: '#/$defs/unknownConfig'` | default of the walk; `Config: null` is `absent` too (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:204`); the fallback ref is assigned at `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:103` |
| `B05` | unrecognized tree carrier | one error diagnostic `unrecognized Loader tree carrier; use cordis:group or cordis:include for native child collection` at the row's path; the row keeps the status its Config gave it (`absent` for a carrier without a Config) and `complete` is false | `throw new Error('unrecognized Loader tree carrier; use cordis:group or cordis:include for native child collection')` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:114` | a plugin class with `static [EntryGroup.key] = true` that is neither `Group` nor `Include` | a marked carrier is compared against the natively resolved `@deepseek-ai/cordis-plugin-group`/`-include` of its own tree base, cached per base (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:99`–`:111`), so a profile-local or aliased copy is admitted while an unknown carrier is refused instead of silently losing its children |
| `B06` | unprojectable constraint widens acceptance | the projected node accepts values the native schema would reject (the constraint becomes `true`/`{}`) and one `x-cordis.limitations` entry explains it; through the collector the entry becomes `status: 'partial'` with a warning diagnostic and `complete: false` | `if (meta.loose) {` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:376` | `Schema.string().loose()` — the schema carries the limitation instead of a `type: 'string'` constraint | same widening for a lazy loose fallback (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:198`), a `transform` input (`:367`–`:369`), an unprojected native type (`:371`–`:374`), an earlier mutating union branch (`:361`–`:363`), non-finite bounds (`:255`–`:260`), UTF-16 lengths (`:282`, `:289`), a non-portable regex (`:293`–`:294`) and dictionary key adaptation (`:340`–`:346`); status and warning are assigned at `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:98`–`:100` |
| `B07` | group children collected | the carrier gets `tree: 'group'` and `configRef: '#/$defs/entryList'`, and its literal `config` rows appear as descendants at `/i/config/j` | `if (kind === 'group')` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:223` | `[{ ...row('cordis:group', [row('server')]), id: 'group', group: true }]` → `/0` and `/0/config/0` | a `Config` export that merely holds an entry list is not a group: only a carrier is walked, so an ordinary plugin's array config contributes no entries; the include arm takes the file walk instead (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:224`); `cordis:group` and `cordis:include` come from the local `builtins` table (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:92`) instead of an import, while a bare specifier that resolves to a Group/Include copy is still a carrier by identity |
| `B08` | dormant carrier, childless tree | the row keeps `tree` and its tree `configRef` but produces no descendant entries and no diagnostic; `group: true` removes the exemption and the missing config becomes an error | `if (row.config === undefined && row.group !== true && (row.disabled === true \|\| isJsExpr(row.disabled))) continue` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:222` | `{ ...row('cordis:group'), disabled: true }` → `tree: 'group'`, no children; the same row with `group: true` warns `entry list config is missing` | mirrors the Loader, which never initializes a disabled carrier unless `group: true` forces it (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:221`); an `!!js` `disabled` is treated as dormant without evaluating it |
| `B09` | include walk rejected | one error diagnostic at the include row's path, no descendant entries, `complete: false`; the document still prints and later siblings are still collected | `source === undefined` — arm `true` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:147` | `{ path: './missing.yml' }` with no `initial` → `include file not found: …` | same outcome for a missing config (`:126`), a non-literal config or `!!js` (`:127`), a non-string `path` (`:128`), an unsupported extension (`:131`), a cycle (`:140`), a non-`ENOENT` read failure (`:145`), a parse error (`:155`, rewritten to file plus line/column without the offending values) and a patch-composition failure (`:164`); each is caught at `:225`–`:227` |
| `B10` | include expanded from `initial` | when the include file is absent and `config.initial` is a literal entry list, descendants are collected from it in memory; no file is written | `source === undefined` — arm `false` (`initial` present) | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:147` | `{ path: './missing.yml', initial: [row('noop')] }` → `/0/include/0` | documented as "used only when the file is absent" (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:64`); include-local `patches` are still applied, so unmatched patch ids warn at the include row (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:162`) |
| `B11` | ambiguous plugin name | the entries keep distinct `configRef`s and the entry rule accepts their `anyOf` union; one warning diagnostic says the name has multiple collected schemas and `complete` is false | `if (choices.size > 1) {` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:128` | `./plugin.js` collected through the root tree as `Schema.number()` and through an include as `Schema.string()` | the union is deliberate because module resolution depends on the owning tree (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:129`); a name whose other resolution is `unsupported`/`error` keeps one open `unknownConfig` branch (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:103`) |
| `B12` | required Config enforced, dormant exception | an entry of that name is invalid when its `config` is omitted, except a `disabled: true`/`!!js`-disabled non-group row; a supplied config is still validated | `if ([...choices].every(reference => requiredConfigs.has(reference))) {` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:122` | a plugin with `Config: Schema.string().required()`: `{name:'required'}` fails, `{name:'required', disabled:true}` passes, `{disabled:true, group:true}` fails | the dormant escape is the `dormant` schema (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:114`–`:117`); a carrier's children are not validated when it is dormant (`:125`) |
| `B13` | recursive Config exported as `$ref` | the recursive node becomes `$defs.{prefix}RecursiveN` and every re-entry is a `$ref`; nested values stay validated and the omission answer becomes `'unknown'` | `active.has(key)` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:178` | a Config `Schema.lazy(() => Schema.object({ children: Schema.array(recursive) }))` → a `…Recursive0` definition referenced from itself | the definition is registered on unwind (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:437`–`:441`); a re-entry answers `'unknown'` for omission unless the node is required and non-lazy (`:185`), and it is marked `effectful`/`mutating` (`:186`); names come from the caller's `prefix`, so the collector produces `config0Recursive0` for its first Config |
| `B14` | volatile placement rejected | projection throws `config/…: volatile fields require a fixed object path without an enclosing volatile field`; through the collector that entry becomes `status: 'error'` and its siblings keep their schemas | `node.meta.volatile && blocked` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:133` | `Schema.array(Schema.string().volatile())`, a volatile dict value, a volatile union branch, a volatile tuple item, a field of a volatile object, or a lazy whose resolved inner is volatile | `blocked` is forced for `sKey` (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:136`), `inner` (`:138`), list items (`:140`) and any descendant of a volatile field (`:134`); the check runs on the whole graph before projection (`:156`) |
| `B15` | expression marker accepted at value positions (default) | every config value position is `anyOf: [<constraint>, { $ref: '#/$defs/loaderExpression' }]`, so `{ __jsExpr: … }` validates wherever a value is read; dictionary keys, `propertyNames`, `not` and nested `anyOf` branches stay constraint-only | `if (!valuePosition \|\| !enabled) return result` — arm `false` | `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:113` | `{ values: [{ __jsExpr: 'ctx.value' }] }` validates while a `!!js` object where a dict key is expected does not | default shape of `createConfigProjector`; annotation keywords are moved beside the wrapper so `default`/`description` stay at the value's own level (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:114`–`:121`); `$defs` bodies are emitted unwrapped (`:450`), and `LOADER_EXPRESSION_SCHEMA` must be defined by the enclosing document |

Not inventoried, with the reason:

- `for (const { packageName } of profile.skippedBundles) {` (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/index.ts:27`)
  — recorded as the parent entry's `B29`; that row stays in the parent, which owns `profile.skippedBundles` and the
  composition warnings. This file records what the collector and projector do with the rows that reach them.
- `if (loader === undefined) throw new Error(…)` (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:91`)
  — an unsupported-Node guard: it rejects before any row is inspected, with the same "the call rejects" observable as a
  resolution failure, so it has no second caller-visible outcome to choose between.
- `if (!Object.hasOwn(builtins, name)) throw new Error(…)` (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:199`)
  — an unknown `cordis:` name produces the per-entry `error` shape of `B02`; `B07`'s notes state that `cordis:group` and
  `cordis:include` come from the local `builtins` table (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:92`) and are never imported.
- The `switch (node.type)` type mapping (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:263`–`:375`)
  — each arm emits the JSON Schema counterpart of one native type by construction; only the arms that widen, recurse or
  reject are rows (`B06`, `B13`, `B14`).
- `if (target.name === undefined) continue` (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:139`)
  — a root patch target with no collected name adds no config constraint; the id index that decides targets is covered
  under Invariants.
- `output.status = projection.limitations.length ? 'partial' : 'schema'` (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:98`)
  — the status assignment driven by `B06`; no independent arm.
- `meta.loose` on a lazy schema (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:198`)
  — the lazy fallback arm of `B06`, same widening and same limitation.
- `createPatternCheck` (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/pattern.ts:46`) — exported for the
  projector and its spec, with no README contract; its four outcomes (flags outside `''`/`u`; `u` passthrough;
  signature equality plus portability; `SyntaxError` → false) all end as "pattern emitted or omitted with a limitation",
  the family listed in `B06`.
- The expression-wrapper annotation relocation (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:114`–`:120`)
  — one outcome, stated in `B15`; no alternative arm.

## Selection paths

Every row appears exactly once as a terminal. A predicate drawn with a single armed edge has no separate row on the
other arm; that arm's outcome is stated in the row's notes. Edge labels read as the predicate's outcome, so a path
from an entry point to a terminal is the row's `trigger` cell, drawn. `E1` reaches the document rows through `E2` and
`E4` because `generateConfigSchema` composes the layers, then delegates the walk and the assembly.

```mermaid
flowchart TD
  E1(["generateConfigSchema(profile, layers, installAnchor)"])
  E2(["collectConfigSchemas(profile, entries, resolution, diagnostics?)"])
  E3(["createConfigProjector()(root, prefix)"])
  E4(["buildConfigSchemaDocument(profile, collected, targets, initialDiagnostics)"])
  P1{"row is a mapping with a literal plugin name?"}
  P2{"cordis: builtin or plugin module import?"}
  P3{"Config export present?"}
  P4{"native Schemastery schema?"}
  P5{"marked Loader tree carrier?"}
  P6{"carrier matches Group or Include?"}
  P7{"disabled carrier without config?"}
  P8{"carrier is a group?"}
  P9{"include extension supported?"}
  P10{"include already on the walk stack?"}
  P11{"include file missing and no initial?"}
  P12{"more than one schema for the name?"}
  P13{"every schema of the name refuses omission?"}
  P14{"any error diagnostic or non-schema entry?"}
  P15{"value position?"}
  P16{"node already active on this walk?"}
  P17{"volatile field under a blocked path?"}
  P18{"meta.loose on a non-lazy node?"}
  B01["B01 complete schema document"]
  B02["B02 malformed row isolated"]
  B03["B03 non-native Config unsupported"]
  B04["B04 entry recorded without children (default)"]
  B05["B05 unrecognized tree carrier"]
  B06["B06 unprojectable constraint widens acceptance"]
  B07["B07 group children collected"]
  B08["B08 dormant carrier, childless tree"]
  B09["B09 include walk rejected"]
  B10["B10 include expanded from initial"]
  B11["B11 ambiguous plugin name"]
  B12["B12 required Config enforced, dormant exception"]
  B13["B13 recursive Config exported as $ref"]
  B14["B14 volatile placement rejected"]
  B15["B15 expression marker at value positions (default)"]
  E1 -- "composeEntries then collectConfigSchemas" --> E2
  E2 --> P1
  P1 -- "no (malformed)" --> B02
  P1 -- "yes" --> P2
  P2 -- "cordis: builtin table" --> P3
  P2 -- "bare specifier, loader.import" --> P3
  P3 -- "no (no Config export)" --> B04
  P3 -- "yes" --> P4
  P4 -- "no (not native)" --> B03
  P4 -- "yes" --> P5
  P5 -- "no (ordinary plugin)" --> B04
  P5 -- "yes" --> P6
  P6 -- "no native package matches" --> B05
  P6 -- "yes" --> P7
  P7 -- "yes (dormant)" --> B08
  P7 -- "no" --> P8
  P8 -- "yes (group)" --> B07
  P8 -- "no (include)" --> P9
  P9 -- "no (unsupported extension)" --> B09
  P9 -- "yes" --> P10
  P10 -- "yes (cycle)" --> B09
  P10 -- "no" --> P11
  P11 -- "yes (missing, no initial)" --> B09
  P11 -- "no (initial supplied)" --> B10
  E2 -- "walk finished" --> E4
  E4 -- "each collected native schema" --> E3
  E4 --> P12
  P12 -- "yes" --> B11
  E4 --> P13
  P13 -- "yes" --> B12
  E4 --> P14
  P14 -- "no (complete)" --> B01
  E3 --> P15
  P15 -- "no (a value position)" --> B15
  E3 --> P16
  P16 -- "yes" --> B13
  E3 --> P17
  P17 -- "yes" --> B14
  E3 --> P18
  P18 -- "yes" --> B06
```

## Invariants and traps

- Discovery imports every plugin module and may invoke a `Config` getter or a lazy builder, but it never applies a
  plugin, evaluates `!!js`, or runs a transform callback; Ajv is used only to check a literal default — enforced at
  `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:201`, `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:210`,
  and `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:395`. A "dump" therefore executes trusted
  plugin top-level code.
- The profile-resolution interception is installed for the whole walk and released in `finally` on success and on
  rejection — `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:88` and `:246`–`:247`. Two
  collections must not overlap, and Node keeps the imported modules cached after release.
- The caller's diagnostics array and patch layers are copied, never mutated — `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:85`,
  and `composeEntries` builds a new list at `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/index.ts:33`.
- Lazy builder results are cached per projector instance — `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:154`
  and `:210`. One projector reused across a document invokes each builder once; a new instance invokes it again, and a
  shared native schema reached twice is projected once and shared by `$ref` identity.
- A raw `$defs.configN` body is not expression-wrapped — `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:450`
  — so a consumer validates through the entry/patch rule or adds `#/$defs/loaderExpression` itself; a definition alone
  does not accept a `!!js` marker at its root.
- Root patch targets come from the root tree's own id index, last id wins, and include-local ids are never imported —
  `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:236`–`:244`. A root overlay cannot target an id
  that only exists inside an included file, and an id owned by a malformed row drops out of the index.
- `x-cordis.complete` is false for any error diagnostic, any `partial`/`unsupported`/`error` entry, or one name with
  multiple schemas — `vendor/dsh-harness/packages/boot/app-boot/src/config-schema/document.ts:163`–`:165` — yet the CLI
  still prints the document and only sets `process.exitCode = 1`. "Complete" never claims bootability.
- Include diagnostics never echo configuration values: a parse failure is rewritten to file plus line/column
  (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/collect.ts:153`–`:155`), and a non-`ENOENT` `realpath`/read
  failure is rethrown rather than replaced by `initial` (`:137`, `:145`).
- `validateVolatilePlacement` runs over the native graph before any projection
  (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:156`), which is why an unsound volatile
  placement is a schema-definition error instead of a widened schema; the native graph itself is copied, never mutated
  (`vendor/dsh-harness/packages/boot/app-boot/src/config-schema/projector.ts:173`, `:253`).

## Verify

```sh
pnpm vitest run packages/boot/app-boot/tests/config-pattern.spec.ts
pnpm vitest run packages/boot/app-boot/tests/schemastery-json-schema.spec.ts
pnpm vitest run packages/boot/app-boot/tests/config-schema.spec.ts
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. It carries no manifest of its own: its `index.ts`
is re-exported by the package (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:34`–`:36`) and its other modules
are reachable through the package's `./src/*` subpath (`vendor/dsh-harness/packages/boot/app-boot/package.json:25`).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `2` for `vendor/dsh-harness/packages/boot/app-boot`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/boot/app-boot/src/config-schema`
<!-- study:end -->
