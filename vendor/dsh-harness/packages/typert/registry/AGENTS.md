# @deepseek-ai/dsh-typert-registry

<!-- study:begin -->
## Scope

This package is the runtime query surface for generated Typert artifacts: one Cordis service `typert` that stores each package's generated reflection, its lazy Zod schema factories, and its Remote invocation descriptors under stable keys, and answers `get`/`resolve`/`list`/`getPackage`/`listPackages`/`toJSONSchema` for any consumer in the same Context. Registration is fiber-owned: a contribution lands whole or is rejected whole, and its disposer withdraws exactly what it added. The same service object also hosts the four provider stores a Remote call resolves through — `remotes` (consumer-selected descriptor sets), `lookups` and `contexts` (Host-object and scoped-Context adapters, each with a composition-owned resolver override), and `resources` (default wire-field or resolver per resource kind). It performs no TypeScript analysis and mints no schemas; the generator upstream and the loader downstream own those. State is per Context and per process: nothing here opens a connection or crosses a process (README.md, "Use this package").

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `register` | `ctx.typert.register(contribution)` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:568` |
| exported fn `get` | `ctx.typert.get(key)` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:596` |
| exported fn `resolve` | `ctx.typert.resolve(key)` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:607` |
| exported fn `list` | `ctx.typert.list({ package, face })` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:628` |
| exported fn `getPackage` | `ctx.typert.getPackage(packageName, face?)` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:638` |
| exported fn `listPackages` | `ctx.typert.listPackages({ package, face })` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:647` |
| exported fn `toJSONSchema` | `ctx.typert.toJSONSchema(key, params?)` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:657` |
| sub-registry `local` | `ctx.typert.local.get / hasSeen / list / subscribe` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:531` |
| sub-registry `remotes` | `ctx.typert.remotes.register / get / list / subscribe` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:542` |
| sub-registry `lookups` | `ctx.typert.lookups.register / configure / get / definitions / keys` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:547` |
| sub-registry `contexts` | `ctx.typert.contexts.registerHost / configureHost / registerClient / getHost / getClient` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:552` |
| sub-registry `resources` | `ctx.typert.resources.register / get / entries` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:557` |
| Client plugin `apply` | profile loads `@deepseek-ai/dsh-typert-registry` on the web face | `vendor/dsh-harness/packages/typert/registry/src/client/index.ts:13` |
| key helpers | `typertKey(pkg, name)` / `typertPackageKey(pkg, face)` / `typertEndpoint(descriptor)` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:52` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | atomic contribution commit | the package face, every schema, and every invocation endpoint/id become queryable in one step; the returned disposer removes exactly those and emits one `local` change per endpoint | commit effect registered as `'typert.register()'`, no rejection firing (`vendor/dsh-harness/packages/typert/registry/src/service.ts:588`) | `vendor/dsh-harness/packages/typert/registry/src/service.ts:575` | `ctx.typert.register(contribution)` for a package face never registered in this Context | default; disposer at `:579-587` deletes only entries it still owns |
| `B02` | invalid face rejected | throws `typert: invalid face …` and registers nothing | `if (face !== 'host' && face !== 'client')` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:664` | contribution built with `face: 'client '` (trailing space) | face is re-checked at runtime despite the `TypertFace` type, because generated artifacts can carry a stale literal |
| `B03` | duplicate package face rejected | throws `typert: package face "<pkg>#<face>" is already registered`; the earlier contribution keeps serving | `if (this.packages.has(key))` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:668` | `$mount(contribution)` plus an explicit `ctx.typert.register(contribution)` in one Context | keys are `<package>#<face>` (`:62`), so host and client records coexist |
| `B04` | duplicate schema key rejected | throws `typert: schema "<pkg>#<name>" is already registered`; the whole batch including reflection is rejected | `if (batch.has(key) \|\| this.schemas.has(key))` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:688` | one contribution listing two schemas named `Thing` | `batch` catches intra-contribution collisions because the map is untouched until commit; schema keys omit the face, so same-named host and client schemas collide |
| `B05` | duplicate invocation endpoint or id rejected | throws `typert: local endpoint "…" is already registered` (or the `invocation id` variant) before anything is committed | `if (endpoints.has(endpoint) \|\| this.entries.has(endpoint))` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:130` | two descriptors with `namespace: 'tool'`, `method: 'run'` | the id collision is the next guard, `if (ids.has(descriptor.id) \|\| this.ids.has(descriptor.id))` at `:133`; kind is `local` for `register()`, `remote` for `remotes.register()` |
| `B06` | schema lookup miss | `get(key)` returns `undefined` — no throw, no factory call | `record === undefined ? undefined : materializeSchema(record)` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:598` | `ctx.typert.get('@fixture/nested#Missing')` | the tolerant twin of `resolve`; `toJSONSchema` (`:658`) goes through the throwing path instead |
| `B07` | schema resolved | returns a record whose `schema` is the process-realm Zod instance; the first read calls the generated `create()` | `if (record !== undefined)` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:609` | `ctx.typert.resolve('@fixture/with-typert#Thing')` after the loader registered it | default path of `resolve`; identity is stable per record (`record.value ??= record.create()` at `:711`) and `list` materializes too (`:629`) |
| `B08` | malformed schema key | throws `typert: invalid schema key "…" — expected "<package>#<name>"` | `if (hash <= 0 \|\| hash === key.length - 1)` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:611` | `ctx.typert.resolve('@fixture/')` or `resolve('nohash')` | `hash` is `key.indexOf('#')` (`:610`), so a leading or trailing `#` is caught before any package scan |
| `B09` | package registered, schema absent | throws `… package "<pkg>" is registered but contributes no schema named "<name>"` | `if ([...this.packages.values()].some(candidate => candidate.package === packageName))` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:615` | `ctx.typert.resolve('@fixture/with-typert#Nope')` | distinguishes generator drift (package present) from an unloaded package |
| `B10` | package never contributed | throws `… package "<pkg>" has no registered contribution` | `has no registered contribution` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:620` | `ctx.typert.resolve('@deepseek-ai/dsh-not-installed#Thing')` | fall-through after the package-name scan at `:615`; the three `resolve` errors are distinguishable by message so callers can triage |
| `B11` | package face defaults to host | `getPackage('@deepseek-ai/dsh-tools')` returns the `host` record; a package registered only with `face: 'client'` is invisible to that call | `face: TypertFace = 'host'` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:638` | `ctx.typert.getPackage('@fixture/late')` before the loader registers it → `undefined` | mode/config default; the queried key is `<package>#<face>` (`:62`), and `listPackages` has no such default (`:647`) |
| `B12` | enumeration filter | `list`/`listPackages` return only records matching every supplied field; with no filter they return every live record in registration order | `(filter.package === undefined \|\| record.package === filter.package)` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:725` | `ctx.typert.list({ face: 'client' })` on a host-only registry → `[]` | second half of the predicate is `(filter.face === undefined \|\| record.face === filter.face)` at `:726` |
| `B13` | `local.hasSeen` survives withdrawal | `true` for an endpoint whose contribution is already disposed, while `local.get(endpoint)` is `undefined` | `return this.history.has(endpoint)` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:174` | the loader unloads a package, then source-mode fallback asks `hasSeen('svc/method')` → `true` | `commit` records into history (`:147`); `withdraw` deletes entries and ids but never history (`:154-167`) |
| `B14` | lookup provider without resolver override | `lookups.get(key)` returns a copy of the registered provider carrying the provider's own `resolve` | `if (resolver === undefined) return provider` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:257` | `ctx.typert.lookups.get('fixture').resolve('abc')` with no prior `configure('fixture', …)` | once configured, the returned view's `resolve` delegates to the resolver (`:258-266`); `contexts.getHost` is symmetric (`:376`) |
| `B15` | duplicate Remote package rejected | throws `typert: Remote package "…" is already registered`; a different package name still registers | `if (this.packages.has(contribution.package))` | `vendor/dsh-harness/packages/typert/registry/src/service.ts:202` | mounting the same `TYPERT_REMOTE` contribution twice in one Context | endpoint and id duplicates are checked separately by `this.descriptors.validate(...)` at `:205` |

Excluded, because the caller cannot tell: listener failures (caught at `:104`, only logged via `:519-522`); schema caching (`:711`, same value returned); the owner-equality guards inside every disposer (`:160`, `:213`, `:289`, `:581-584`), which are unreachable because duplicates are rejected before commit; `assertNever`-style exhaustiveness has none here.

## Selection paths

```mermaid
flowchart TD
  E_REG(["ctx.typert.register(contribution)"])
  E_GET(["ctx.typert.get(key)"])
  E_RES(["ctx.typert.resolve(key)"])
  E_PKG(["ctx.typert.getPackage(name, face?)"])
  E_LIST(["ctx.typert.list(filter?) / listPackages(filter?)"])
  E_LOCAL(["ctx.typert.local.hasSeen(endpoint)"])
  E_LOOK(["ctx.typert.lookups.get(key)"])
  E_REM(["ctx.typert.remotes.register(contribution)"])

  R1{"if (face !== 'host' && face !== 'client')<br/>vendor/dsh-harness/packages/typert/registry/src/service.ts:664"}
  R2{"if (this.packages.has(key))<br/>vendor/dsh-harness/packages/typert/registry/src/service.ts:668"}
  R3{"if (batch.has(key) || this.schemas.has(key))<br/>vendor/dsh-harness/packages/typert/registry/src/service.ts:688"}
  R4{"if (endpoints.has(endpoint) || this.entries.has(endpoint))<br/>vendor/dsh-harness/packages/typert/registry/src/service.ts:130"}
  G1{"record === undefined ? undefined : materializeSchema(record)<br/>vendor/dsh-harness/packages/typert/registry/src/service.ts:598"}
  S1{"if (record !== undefined)<br/>vendor/dsh-harness/packages/typert/registry/src/service.ts:609"}
  S2{"if (hash <= 0 || hash === key.length - 1)<br/>vendor/dsh-harness/packages/typert/registry/src/service.ts:611"}
  S3{"[...this.packages.values()].some(candidate => candidate.package === packageName)<br/>vendor/dsh-harness/packages/typert/registry/src/service.ts:615"}
  P1{"face: TypertFace = 'host'<br/>vendor/dsh-harness/packages/typert/registry/src/service.ts:638"}
  L1{"(filter.package === undefined || record.package === filter.package)<br/>vendor/dsh-harness/packages/typert/registry/src/service.ts:725"}
  H1{"return this.history.has(endpoint)<br/>vendor/dsh-harness/packages/typert/registry/src/service.ts:174"}
  K1{"if (resolver === undefined) return provider<br/>vendor/dsh-harness/packages/typert/registry/src/service.ts:257"}
  Q1{"if (this.packages.has(contribution.package))<br/>vendor/dsh-harness/packages/typert/registry/src/service.ts:202"}

  B01(["B01 atomic commit (default)"])
  B02(["B02 invalid face"])
  B03(["B03 duplicate package face"])
  B04(["B04 duplicate schema key"])
  B05(["B05 duplicate endpoint or id"])
  B06(["B06 lookup miss"])
  B07(["B07 schema resolved"])
  B08(["B08 malformed key"])
  B09(["B09 package registered, schema absent"])
  B10(["B10 package never contributed"])
  B11(["B11 face defaults to host"])
  B12(["B12 enumeration filter"])
  B13(["B13 hasSeen survives withdrawal"])
  B14(["B14 provider-only lookup"])
  B15(["B15 duplicate Remote package"])

  OK1(["record, materialized once (no branch)"])
  OK2(["record for that face, or undefined (no branch)"])
  OK3(["all live records, registration order (no branch)"])
  OK4(["never committed in this registry lifetime (no branch)"])
  OK5(["view whose resolve delegates to the resolver (no branch)"])
  OK6(["descriptors committed under a new owner (no branch)"])

  E_REG --> R1
  R1 -- "yes" --> B02
  R1 -- "no" --> R2
  R2 -- "yes" --> B03
  R2 -- "no" --> R3
  R3 -- "yes" --> B04
  R3 -- "no" --> R4
  R4 -- "yes" --> B05
  R4 -- "no" --> B01

  E_GET --> G1
  G1 -- "miss" --> B06
  G1 -- "hit" --> OK1

  E_RES --> S1
  S1 -- "yes" --> B07
  S1 -- "no" --> S2
  S2 -- "yes" --> B08
  S2 -- "no" --> S3
  S3 -- "yes" --> B09
  S3 -- "no" --> B10

  E_PKG --> P1
  P1 -- "face omitted" --> B11
  P1 -- "face given" --> OK2

  E_LIST --> L1
  L1 -- "filter matches" --> B12
  L1 -- "filter absent" --> OK3

  E_LOCAL --> H1
  H1 -- "true" --> B13
  H1 -- "false" --> OK4

  E_LOOK --> K1
  K1 -- "yes" --> B14
  K1 -- "no" --> OK5

  E_REM --> Q1
  Q1 -- "yes" --> B15
  Q1 -- "no" --> OK6
```

## Invariants and traps

- Every mutation is a Cordis effect owned by the calling fiber; the disposer returned by `register()` / `registerHost()` / `configure()` is the only withdrawal path, and it deletes an entry only while that entry's owner still matches (`:160`, `:213`, `:437`, `:581-584`). Do not delete from these maps elsewhere, and do not re-register before the returned disposer ran — duplicates throw rather than replace.
- A lookup may not change its wire declaration for the lifetime of the registry: `if (known !== undefined && !lookupDefinitionEquals(known, definition))` throws at `:311`. `definitions` is never removed on dispose (`:318`), so unloading and re-registering the same key with a stitched wire field fails even though `providers` is empty by then.
- `global` is reserved: `if (kind === GLOBAL_RESOURCE_KIND)` throws at `:471` before any declaration is copied, so a domain cannot redefine the identity-less resource kind.
- Wire fields, namespaces, and methods are restricted to the RPC segment grammar at `:802` — `.` and `..` are rejected, and `#` is forbidden in package, schema, lookup, Context, resource and scope names because `#` delimits every key (`:52`, `:62`). Adding a `#`-bearing identifier anywhere makes its key ambiguous rather than merely invalid.
- A strict codec must carry a factory (`:793-799`): only `codec.mode === 'src-json'` returns early at `:794`, so a strict parameter/result with no `create()` fails registration, not first call.
- Change events fire after the state change, never before: `commit` emits per endpoint after `entries` is populated (`:141-152`), and each disposer emits after deleting (`:287-292`). A listener that reads the registry inside the callback sees the new state, not the old one.
- The Client face installs the same implementation with no injected services (`src/client/index.ts:7`), so host-only assumptions (a shared process, one face's schemas) must not leak into registry code; both faces run this file.
- Not enforced: nothing stops a caller from holding a `TypertSchemaRecord.schema` across the contributing fiber's disposal — the Zod instance outlives its registration and will not be revalidated.

## Verify

```
sed -n '664p;668p;688p;130p;598p;609p;611p;615p;620p;638p;725p;174p;257p;202p' vendor/dsh-harness/packages/typert/registry/src/service.ts
pnpm run test -- packages/typert/registry/tests/typert.spec.ts
pnpm run typecheck
```

The suite is `describe('TypertRegistry')` in `vendor/dsh-harness/packages/typert/registry/tests/typert.spec.ts:111`; the client-face case imports `apply` from `../src/client/index.ts`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/index.ts` is a subpath export (`./client`, `package.json:21-26`) of the same package and adds no branches: it calls `new TypertRegistry(ctx)` (`src/client/index.ts:14`).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/typert/registry`
<!-- study:end -->
