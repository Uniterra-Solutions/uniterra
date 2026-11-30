# @deepseek-ai/dsh-typert-loader

<!-- study:begin -->
## Scope

This plugin turns mounted Loader entries into registered Typert contributions. With it mounted, every package that mounts in the composition and exports a `./typert` artifact has that host-face manifest imported, validated, and handed to `ctx.typert.register()`, and the registration is withdrawn when the entry (or the plugin) unmounts. Callers get one observable surface — the contents of `ctx.typert` as entries come and go — plus two failure modes that differ by phase: a malformed contributor among already-mounted entries fails plugin activation loudly and aggregated, while a contributor that breaks after activation is logged per package and does not stop the others. Packages with no `./typert` export contribute nothing and do so silently, so the plugin is safe to add to any composition; the price is that no other package reports the mistake. Explicit `packages` config covers plugins nested behind another Loader entry, whose fibers carry no resolvable package specifier, and those entries are checked loudly instead.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply` | mount `@deepseek-ai/dsh-typert-loader` in a Host Loader composition; `inject: ['typert', 'loader']` (`src/index.ts:45`) | `vendor/dsh-harness/packages/typert/loader/src/index.ts:330` |
| Exported `validateTypertManifest(pkgName, exported)` | `import { validateTypertManifest } from '@deepseek-ai/dsh-typert-loader'` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:90` |
| Config field `packages` | `config: { packages: ['@fixture/nested'] }`, default `[]` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:54` |
| Cordis event `internal/plugin` | emitted by cordis on every plugin mount; listener installed at activation | `vendor/dsh-harness/packages/typert/loader/src/index.ts:476` |
| Constant `TYPERT_HOST_EXPORT` | value `'./typert'` — the only exports key discovery recognises | `vendor/dsh-harness/packages/typert/loader/src/index.ts:40` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | resolution anchor missing | the mount rejects with `typert-loader: ctx.baseUrl is unset — the loader needs the config-tree anchor to resolve plugin packages`; no entry is ever scanned | `if (ctx.baseUrl === undefined)` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:335` | a bare `new Context()` with the registry and Loader mounted but no config tree (`tests/loader.spec.ts:451`) | cross: `cordis` owns `ctx.baseUrl`; the anchor is the cordis.yml directory, not this package's URL (`:331`) |
| `B02` | no `./typert` export, discovered | the entry mounts cleanly and contributes nothing; the `null` verdict is cached for the process | `if (target === undefined) return undefined` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:71` | `@fixture/plain` mounted with no `exports` field (`tests/loader.spec.ts:235`) | default path; a non-object `exports` field short-circuits identically at `:69`; cache write at `:404` never expires |
| `B03` | configured package without `./typert` | activation rejects with an `AggregateError` whose text contains `configured package "@fixture/plain" does not export "./typert"` | `if (rel === undefined && configured.has(pkgName))` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:400` | `config: { packages: ['@fixture/plain'] }` (`tests/loader.spec.ts:231`) | `packages` default `[]` (`:55`); the throw precedes the null cache, so nothing is remembered |
| `B04` | subpath row or loader builtin | the entry is ignored; `ctx.typert.getPackage('@fixture/subpath')` stays undefined and `null` is cached | `if (firstSlash >= 0 && (pkgName[0] !== '@' \|\| pkgName.indexOf('/', firstSlash + 1) >= 0))` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:366` | `@fixture/subpath/plugin` entry (`tests/loader.spec.ts:279`) | a resolution throw for an unconfigured name lands at `:385` and caches the same `null` (`virtual-plugin`, `tests/loader.spec.ts:433`) |
| `B05` | configured package unresolvable | activation rejects; the message names the package and says `cannot be resolved from the config tree` | `if (configured.has(pkgName))` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:386` | `config: { packages: ['@fixture/missing'] }` (`tests/loader.spec.ts:230`) | reached from the `catch` at `:385`; `{ cause }` preserves the resolution error |
| `B06` | artifact export accepted | the package is imported and registered; for the conditional form the path is `join(dirname(pkgPath), rel)` | `if (typeof fallback === 'string') return fallback` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:75` | `"exports": { "./typert": { "default": "./typert.host.js" } }` (`tests/loader.spec.ts:395`) | string form returns at `:72`; any other shape throws `must be a string or an object with a string default` at `:77` and aggregates (`tests/loader.spec.ts:414`) |
| `B07` | qualifying entry registers | the manifest enters `ctx.typert`: `ctx.typert.get('@fixture/with-typert#Thing')` is defined, keyed by the package name the manifest declares | `if (entry.options.name === entryName && entry.fiber !== undefined && !entry.disabled) return true` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:427` | `@fixture/with-typert` mounted before the loader (`tests/loader.spec.ts:235`) | cross: `dsh-typert-registry` owns `register` and returns the disposer (`:448`); an npm alias registers under `pkg.name`, not the specifier (`:398`, `tests/loader.spec.ts:279`) |
| `B08` | entry unmounts or is disabled | the entry's registration is withdrawn through its disposer; `ctx.typert.get(...)` becomes undefined again | `if (!qualifies(entryName))` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:434` | `ctx.loader.remove(id)` then poll (`tests/loader.spec.ts:261`) | withdrawal is asynchronous — it rides the microtask flush, so callers must poll after `loader.await()` |
| `B09` | fiber without a Loader entry | the `internal/plugin` emission is dropped; no dirty name, no import, no registration | `if (entryName === undefined) return` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:478` | a child plugin mounted with `ctx.plugin()` inside a Loader plugin | the O(1) drop at `:478` keeps child mounts and manual mounts out of the scan |
| `B10` | no TYPERT manifest object | `validateTypertManifest` throws `exports "./typert" but its module has no TYPERT manifest object`, so the entry fails to register | `if (typeof exported !== 'object' \|\| exported === null)` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:91` | an artifact whose `TYPERT` export is a string or `undefined` | an artifact that cannot even be imported fails earlier, wrapped at `:413` as `importing <path> failed` (`tests/loader.spec.ts:382`) |
| `B11` | late settle after unmount | nothing registers and no error surfaces for the discarded import | `if (!active \|\| !qualifies(entryName) \|\| registered.has(entryName)) return` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:447` | the loader fiber is disposed while the artifact import is gated (`tests/loader.spec.ts:317`) | `active` is cleared only by the plugin disposer (`:355`); the guard runs after the `await`, before `register` |
| `B12` | activation failure aggregates | the mount rejects with one `AggregateError` listing every failed contributor; the plugin fiber is FAILED | `if (failures.length > 0)` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:496` | an already-mounted entry whose `TYPERT.schemas[0].name` is `''` (`tests/loader.spec.ts:369`) | the activation flush collects into `failures` (`:495`) instead of logging |
| `B13` | steady-state failure contained | `ctx.logger.error` receives the error, unrelated packages still register, and the plugin stays ACTIVE | `ctx.on('internal/plugin', (fiber) => {` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:476` | a post-activation mount where `ctx.typert.register` throws (`tests/loader.spec.ts:459`) | this listener's flush handler logs at `:485`; `toError` normalizes a non-`Error` throw (`:506`) |
| `B14` | manifest not owned by the exporting package | validation throws naming both packages, so the contributor never registers | `if (manifest.package !== pkgName)` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:95` | a `TYPERT.package` of `@fixture/other` in the `./typert` artifact of `@fixture/x` | `face` must be `'host'` (`:100`), else the sibling throw at `:101`; both are the same loud failure |
| `B15` | non-strict codec | validation throws `must use a strict codec`; no registration | `if (codec.mode !== 'strict')` | `vendor/dsh-harness/packages/typert/loader/src/index.ts:312` | a hand-written `{ mode: 'loose', typeSymbol: 'pkg#T' }` on `parameters[0].codec` | every codec passes here: Context `receiver.codec` (`:217`), parameter `codec`/`strictCodec` (`:245`, `:246`), `result` (`:271`) |

Excluded, because the caller cannot tell these apart from a row above:

- `if (registered.has(entryName) || pending.has(entryName)) return undefined` (`:442`) — duplicate `internal/plugin` emissions are idempotent; the one-registration outcome is already `B07` (`tests/loader.spec.ts:256` emits twice and asserts length 1).
- `if (artifact === null) return undefined` (`:444`) — the verdict of `B02`/`B04`, not a new outcome.
- `if (cached !== undefined) return cached` (`:364`) and `if (flushQueued) return` (`:480`) — cache hit and microtask coalescing; invisible to the caller.
- The per-field validators at `:103`–`:291` and `:294`–`:322` (schemas, `model.services`/`events`/`objects`, members, types, invocations, receivers, scope wires, `input`/`invoke`) — every one produces the same observable as `B14`/`B15`: a loud failure naming the package and the defect. A table row each would double the table with no separate caller consequence.

## Selection paths

```mermaid
flowchart TD
  E1(["mount @deepseek-ai/dsh-typert-loader"])
  P1{"if (ctx.baseUrl === undefined)<br/>vendor/dsh-harness/packages/typert/loader/src/index.ts:335"}
  B01(["B01 anchor missing — mount rejects"])
  SCAN["seed dirty with configured packages + every ctx.loader.entries() name (:492-493)"]
  E1 --> P1
  P1 -- "matches" --> B01
  P1 -- "no" --> SCAN
  E2(["ctx.emit('internal/plugin', fiber)"])
  P9{"if (entryName === undefined) return<br/>vendor/dsh-harness/packages/typert/loader/src/index.ts:478"}
  B09(["B09 fiber without a Loader entry — dropped"])
  E2 --> P9
  P9 -- "matches" --> B09
  P9 -- "no" --> Q1
  SCAN --> Q1{"if (entry.options.name === entryName && entry.fiber !== undefined && !entry.disabled) return true<br/>vendor/dsh-harness/packages/typert/loader/src/index.ts:427"}
  Q1 -- "false" --> B08(["B08 unqualified — disposer withdraws"])
  Q1 -- "true" --> Q2{"if (firstSlash >= 0 && (pkgName[0] !== '@' || pkgName.indexOf('/', firstSlash + 1) >= 0))<br/>vendor/dsh-harness/packages/typert/loader/src/index.ts:366"}
  Q2 -- "matches" --> B04(["B04 subpath or builtin — silent, null cached"])
  Q2 -- "no" --> Q3{"if (configured.has(pkgName))<br/>vendor/dsh-harness/packages/typert/loader/src/index.ts:386"}
  Q3 -- "yes" --> B05(["B05 configured and unresolvable — loud"])
  Q3 -- "no" --> Q4{"if (rel === undefined && configured.has(pkgName))<br/>vendor/dsh-harness/packages/typert/loader/src/index.ts:400"}
  Q4 -- "matches" --> B03(["B03 configured, no ./typert — loud"])
  Q4 -- "no" --> SHQ{"if (typeof target === 'object' && target !== null)<br/>vendor/dsh-harness/packages/typert/loader/src/index.ts:73"}
  SHQ -- "no — string form" --> ART["resolved = rel === undefined ? null : { packageName, path } (:403)"]
  SHQ -- "yes" --> SHQ2{"if (typeof fallback === 'string') return fallback<br/>vendor/dsh-harness/packages/typert/loader/src/index.ts:75"}
  SHQ2 -- "yes" --> B06(["B06 conditional form accepted — .default becomes the path, package continues to import"])
  SHQ2 -- "no" --> ESHAPE["throw at :77 — loud, aggregated (B06 notes)"]
  ART -- "rel === undefined" --> B02(["B02 no ./typert export — silent skip, DEFAULT"])
  ART -- "rel is a string" --> IMP["import(pathToFileURL(path).href) + validateTypertManifest (:411-412)"]
  IMP --> Q11{"if (!active || !qualifies(entryName) || registered.has(entryName)) return<br/>vendor/dsh-harness/packages/typert/loader/src/index.ts:447"}
  Q11 -- "yes" --> B11(["B11 late settle discarded"])
  Q11 -- "no" --> B07(["B07 ctx.typert.register(manifest) (:448)"])
  IMP -. "error during the activation pass (:495)" .-> B12(["B12 if (failures.length > 0) — AggregateError<br/>vendor/dsh-harness/packages/typert/loader/src/index.ts:496"])
  IMP -. "error on the post-activation flush (:485)" .-> B13(["B13 ctx.on('internal/plugin', (fiber) => {<br/>vendor/dsh-harness/packages/typert/loader/src/index.ts:476"])
```

```mermaid
flowchart TD
  V0(["validateTypertManifest(pkgName, exported)"])
  V1{"if (typeof exported !== 'object' || exported === null)<br/>vendor/dsh-harness/packages/typert/loader/src/index.ts:91"}
  B10(["B10 no TYPERT manifest object — throws"])
  V2{"if (manifest.package !== pkgName)<br/>vendor/dsh-harness/packages/typert/loader/src/index.ts:95"}
  B14(["B14 owner mismatch — throws"])
  V3{"if (manifest.face !== 'host')<br/>vendor/dsh-harness/packages/typert/loader/src/index.ts:100"}
  FACE["throws face is not host (:101) — same failure class as B14"]
  V4{"if (codec.mode !== 'strict')<br/>vendor/dsh-harness/packages/typert/loader/src/index.ts:312"}
  B15(["B15 non-strict codec — throws"])
  OK(["accepted — manifest returned (:148)"])
  V0 --> V1
  V1 -- "matches" --> B10
  V1 -- "no" --> V2
  V2 -- "matches" --> B14
  V2 -- "no" --> V3
  V3 -- "matches" --> FACE
  V3 -- "no" --> V4
  V4 -- "matches" --> B15
  V4 -- "no" --> OK
```

## Invariants and traps

- Registration and withdrawal are keyed by **Loader entry name**, not package name (`registered` map, `src/index.ts:343`; disposer stored at `:448`). Two entries mounting the same package produce two `register()` calls over one shared import (`manifests` is keyed by package name, `:351`), and removing one entry withdraws only that entry's contribution.
- Cached verdicts are permanent: `artifactPath` is written at `:372`, `:404` and never deleted, so a package that gains a `./typert` export mid-process stays invisible until restart (`:349`).
- A late import can never register. The guard at `:447` re-checks `active` and `qualifies()` *after* the `await`, because the entry may have unmounted while the import was in flight; `active` is cleared only by the plugin's own disposer (`:355`–`:359`).
- The ownership check compares the manifest against the resolved **package.json `name`**, not the Loader specifier (`:398` → `:95`). An npm alias therefore works, and a generated manifest that names its specifier instead of the real package name fails validation — enforced at `:95`, exercised at `tests/loader.spec.ts:279`.
- Validation must not invoke consumer-owned getters. `requireSchemaProjection` reads `Object.getOwnPropertyDescriptors` (`:299`) and only touches `description`, `jsonSchemaError`, `jsonSchema` values, so registration never materializes a schema or calls a projection factory; the check that this stays true is `tests/lazy-info.spec.ts:22-30`. Replacing the descriptor read with `value.jsonSchema` would call getters during activation.
- One failure phase per flush. Activation collects into `failures` (`:495`) and throws once (`:496`); the post-activation listener logs (`:485`). Both call the same `flush()`, so the phase — not the error — decides loud versus contained.
- `settle` is deliberately two-armed (`void task.then(settle, settle)`, `:452`–`:453`); a bare `.finally()` would mint a second, unhandled rejection. `pending` entries are what stop a duplicate registration racing the same in-flight import (`:442`).

## Verify

```
cd vendor/dsh-harness && pnpm vitest run packages/typert/loader/tests/lazy-info.spec.ts
cd vendor/dsh-harness && pnpm vitest run packages/typert/loader/tests/loader.spec.ts
cd vendor/dsh-harness && pnpm run typecheck
```

Row-to-test map: activation aggregate `tests/loader.spec.ts:369`, import failure `:382`, unsupported export shape `:414`, missing anchor `:451`. The loader suite boots a real Loader over a temp `node_modules` (fixtures at `tests/loader.spec.ts:43`), so it is slower than the lazy-info suite; run lazy-info first.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/` holds one JSON string per language and `tests/` holds the two spec files.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/typert/loader`
<!-- study:end -->
