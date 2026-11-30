# @deepseek-ai/dsh-typert-protocol

<!-- study:begin -->
## Scope

A declarations library that lets a business package mark a Host instance method as a Remote endpoint and lets the Gateway find it without a compiler: decorators append a minimal, frozen marker to a string-keyed descriptor on the Service prototype, `bindTypertRemote` publishes the Cordis service key and wire namespace, and `remoteMethods` reads the markers back. Alongside that it owns the compiler-independent vocabulary every other Typert member shares — the lossless JSON checks a carrier runs (`isRemoteJsonValue`, `isRemoteUplinkItem`), the one `RemoteError` class plus its structural recognizer, the caller-principal read, the merge-extensible `RemoteErrorDetailsMap` / `PrincipalMap` / `TypertResourceMap` maps in `src/types.ts`, and a lazy builder for generated Remote artifacts (`createTypertRemoteInfo`) that parses and projects tool schemas using the caller's Zod. Callers get wire endpoints, input parsers, JSON Schemas, typed failures, and access-control resource vocabulary; they do not get parameter reflection (that is the Typert build pipeline) and no code here registers a service, opens a transport, or performs I/O.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `@Remote` decorator | `@Remote` / `@Remote(name)` / `@Remote({ name, mode, resources })` | `vendor/dsh-harness/packages/typert/protocol/src/index.ts:300` |
| `@RemoteScope` decorator | `@RemoteScope(key)` / `@RemoteScope(key, name)` / `@RemoteScope(key, { name, resources })` | `vendor/dsh-harness/packages/typert/protocol/src/index.ts:380` |
| `bindTypertRemote`, `TypertRemoteService` | `bindTypertRemote(service, serviceKey, { namespace })` | `vendor/dsh-harness/packages/typert/protocol/src/index.ts:236` |
| `remoteMethods` | `remoteMethods(service)` | `vendor/dsh-harness/packages/typert/protocol/src/index.ts:404` |
| `isTypertRemoteSegment` | `isTypertRemoteSegment(segment)` | `vendor/dsh-harness/packages/typert/protocol/src/index.ts:31` |
| `createTypertRemoteInfo` (subpath `remote-info`) | `createTypertRemoteInfo(spec, zod)` then `info.methods` / `info.descriptors` | `vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:28` |
| `isTypertRemoteMethod` (subpath `remote-info`) | `isTypertRemoteMethod(descriptor)` | `vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:90` |
| `isRemoteJsonValue` / `isRemoteUplinkItem` | `isRemoteUplinkItem(value)` | `vendor/dsh-harness/packages/typert/protocol/src/json-value.ts:23` |
| `remoteErrorOf` | `remoteErrorOf(caughtValue)` | `vendor/dsh-harness/packages/typert/protocol/src/remote-error.ts:40` |
| `principalOf` | `principalOf(this.ctx.invocation)` | `vendor/dsh-harness/packages/typert/protocol/src/principal.ts:14` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | `@Remote` bare form | Marker stored without `exportName`; the wire endpoint keeps the implementation member name | `exportName === undefined \|\| exportName === method` (`vendor/dsh-harness/packages/typert/protocol/src/index.ts:455`) | `vendor/dsh-harness/packages/typert/protocol/src/index.ts:455` | `@Remote async create(id: string)` → `remoteMethods()` shows `{ method: 'create', invocation: { kind: 'direct' } }` | default for `@Remote`; a name equal to the member is dropped from the marker |
| `B02` | named export | Endpoint method is the given name, implementation member unchanged | `typeof methodExportOrOptions === 'string'` (`vendor/dsh-harness/packages/typert/protocol/src/index.ts:304`) | `vendor/dsh-harness/packages/typert/protocol/src/index.ts:304` | `@Remote('page') findAll()` → endpoint `<namespace>/page` | name validated first (`vendor/dsh-harness/packages/typert/protocol/src/index.ts:305`) |
| `B03` | `@Remote` options form | Marker records `mode`, `exportName`, and one frozen readers record | `typeof methodExportOrOptions === 'object'` (`vendor/dsh-harness/packages/typert/protocol/src/index.ts:308`) | `vendor/dsh-harness/packages/typert/protocol/src/index.ts:308` | `@Remote({ mode: 'stream', resources: { session: r => r.sessionId } })` | empty object, unknown key, or `mode` other than `"stream"` throws `TypeError` at `vendor/dsh-harness/packages/typert/protocol/src/index.ts:325`; empty readers throw at `vendor/dsh-harness/packages/typert/protocol/src/index.ts:347` |
| `B04` | `@RemoteScope` bare form | Method becomes a Context-receiver endpoint named after the member | `option === undefined` (`vendor/dsh-harness/packages/typert/protocol/src/index.ts:386`) | `vendor/dsh-harness/packages/typert/protocol/src/index.ts:386` | `@RemoteScope('agent') run()` → marker `{ kind: 'context', context: 'agent' }` | default for `@RemoteScope`; invocation marker built at `vendor/dsh-harness/packages/typert/protocol/src/index.ts:385` |
| `B05` | `@RemoteScope(key, name)` | Endpoint renamed, receiver still scoped | `typeof option === 'string'` (`vendor/dsh-harness/packages/typert/protocol/src/index.ts:387`) | `vendor/dsh-harness/packages/typert/protocol/src/index.ts:387` | `@RemoteScope('agent', 'runTask') run()` | the options form at `vendor/dsh-harness/packages/typert/protocol/src/index.ts:391` accepts only `{name, resources}` (`:320`), so `mode` there is a `TypeError` at `:325` |
| `B06` | segment grammar | Ordinary segments pass; `.`, `..`, and anything outside the class are rejected, and every name-accepting call throws `TypeError` | `value !== '.' && value !== '..' && TYPERT_REMOTE_SEGMENT_PATTERN.test(value)` (`vendor/dsh-harness/packages/typert/protocol/src/index.ts:32`) | `vendor/dsh-harness/packages/typert/protocol/src/index.ts:32` | `bindTypertRemote(svc, 'a/b')` → `TypeError` from `validateName` at `vendor/dsh-harness/packages/typert/protocol/src/index.ts:486` | pattern `/^[A-Za-z0-9_$.-]+$/` (`vendor/dsh-harness/packages/typert/protocol/src/index.ts:24`); `validateName` guards service key, namespace, export name, scope key |
| `B07` | namespace default | Wire namespace equals the Cordis service key | `options.namespace ?? serviceKey` (`vendor/dsh-harness/packages/typert/protocol/src/index.ts:242`) | `vendor/dsh-harness/packages/typert/protocol/src/index.ts:242` | `bindTypertRemote(this, 'goals')` → frozen `{ service, serviceKey: 'goals', namespace: 'goals' }` | an explicit namespace is still validated (`vendor/dsh-harness/packages/typert/protocol/src/index.ts:243`) |
| `B08` | invocation accessor | `ctx.invocation` reads `undefined` outside a Remote call instead of the reflect service error | `Context.is(ctx)` (`vendor/dsh-harness/packages/typert/protocol/src/index.ts:245`) | `vendor/dsh-harness/packages/typert/protocol/src/index.ts:245` | the first `TypertRemoteService` constructed in a tree | only the first binding registers: `Object.hasOwn(ctx.root.reflect.props, 'invocation')` returns at `vendor/dsh-harness/packages/typert/protocol/src/index.ts:273` |
| `B09` | no markers | `remoteMethods` returns `[]` | `property === undefined` (`vendor/dsh-harness/packages/typert/protocol/src/index.ts:412`) | `vendor/dsh-harness/packages/typert/protocol/src/index.ts:412` | `remoteMethods({})`, or a prototype-less object (`vendor/dsh-harness/packages/typert/protocol/src/index.ts:406`) | returned snapshot is detached (`vendor/dsh-harness/packages/typert/protocol/src/index.ts:407`); a descriptor `version !== 1` throws `TypeError` at `:418` |
| `B10` | direct-only methods map | `info.methods` lists direct endpoints; Context-scoped ones stay in `info.descriptors` only | `definition.invocation.kind === 'direct'` (`vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:59`) | `vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:59` | a spec with one `context` method and one `direct` method → `methods` has one key | `invoke` resolves the namespace receiver at call time (`vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:71`) |
| `B11` | strict named input | `input({ strict: true })` validates nested values with `strictCodec`; the default view uses `codec` | `options?.strict === true` (`vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:63`) | `vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:63` | `input({ strict: true }).create().parse({ nested: { extra: 1 } })` → throws | both views build a `zod.strictObject` envelope (`vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:114`); the two views cache separately (`:64`) |
| `B12` | direct-capability guard | True only for a direct, strict-mode descriptor that carries `input` and `invoke` | `descriptor.invocation.kind === 'direct' && descriptor.result.mode === 'strict'` (`vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:91`) | `vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:91` | a `src-json` result codec descriptor → `false` | two more conjuncts on `input`/`invoke` at `vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:92` |
| `B13` | uplink item | A top-level `undefined` is accepted and carried as an `item` frame without `value` | `value === undefined` (`vendor/dsh-harness/packages/typert/protocol/src/json-value.ts:24`) | `vendor/dsh-harness/packages/typert/protocol/src/json-value.ts:24` | `handle.send(undefined)` | default for `isRemoteUplinkItem`; lossless-JSON rejection of `NaN`/`±Infinity`/`-0` at `vendor/dsh-harness/packages/typert/protocol/src/json-value.ts:29` |
| `B14` | structural failure match | Returns the `RemoteFailure` for a marked error, `undefined` for a plain `Error` | `(value as { isDSHRemoteError?: unknown }).isDSHRemoteError === true` (`vendor/dsh-harness/packages/typert/protocol/src/remote-error.ts:44`) | `vendor/dsh-harness/packages/typert/protocol/src/remote-error.ts:44` | `remoteErrorOf(new Error('x'))` → `undefined` | also needs `typeof (value as { code?: unknown }).code === 'string'` (`vendor/dsh-harness/packages/typert/protocol/src/remote-error.ts:45`); discrimination is by `code`, never `instanceof` (`:10`) |
| `B15` | owner principal | Non-owner principal returned; owner caller and non-Remote call give `undefined` | `principal?.kind === 'owner'` (`vendor/dsh-harness/packages/typert/protocol/src/principal.ts:16`) | `vendor/dsh-harness/packages/typert/protocol/src/principal.ts:16` | `principalOf(undefined)` → `undefined` | write the durable field only when the result is defined |

Excluded as unobservable: `publish`-free lazy caches (`RemoteInfo.index`, `NamedInput.schema`/`projection`, `ResultValue.projection`) and the per-item walk guards in `vendor/dsh-harness/packages/typert/protocol/src/json-value.ts:37`; they change no caller-visible value.

## Selection paths

```mermaid
flowchart TD
  E1(["@Remote(methodOrNameOrOptions)"])
  E2(["@RemoteScope(key, option?)"])
  E3(["bindTypertRemote(service, serviceKey, options)"])
  E4(["remoteMethods(service)"])
  E5(["createTypertRemoteInfo(spec, zod)"])
  E6(["isTypertRemoteMethod(descriptor)"])
  E7(["isRemoteUplinkItem(value)"])
  E8(["remoteErrorOf(value)"])
  E9(["principalOf(invocation)"])

  E1 -- "string" --> B02["B02 named export<br/>typeof methodExportOrOptions === 'string'<br/>vendor/dsh-harness/packages/typert/protocol/src/index.ts:304"]
  E1 -- "object" --> B03["B03 options form<br/>typeof methodExportOrOptions === 'object'<br/>vendor/dsh-harness/packages/typert/protocol/src/index.ts:308"]
  E1 -- "function, context present" --> B01["B01 bare form, default<br/>exportName === undefined || exportName === method<br/>vendor/dsh-harness/packages/typert/protocol/src/index.ts:455"]
  E1 -- "any name argument" --> B06["B06 segment grammar<br/>value !== '.' && value !== '..' && TYPERT_REMOTE_SEGMENT_PATTERN.test(value)<br/>vendor/dsh-harness/packages/typert/protocol/src/index.ts:32"]

  E2 -- "undefined" --> B04["B04 scoped bare form, default<br/>option === undefined<br/>vendor/dsh-harness/packages/typert/protocol/src/index.ts:386"]
  E2 -- "string" --> B05["B05 scoped named export<br/>typeof option === 'string'<br/>vendor/dsh-harness/packages/typert/protocol/src/index.ts:387"]
  E2 -- "options object" --> B03
  E2 -- "key argument" --> B06

  E3 -- "namespace unset" --> B07["B07 namespace default<br/>options.namespace ?? serviceKey<br/>vendor/dsh-harness/packages/typert/protocol/src/index.ts:242"]
  E3 -- "service has a Context" --> B08["B08 invocation accessor<br/>Context.is(ctx)<br/>vendor/dsh-harness/packages/typert/protocol/src/index.ts:245"]
  E3 -- "serviceKey or namespace argument" --> B06

  E4 -- "no own descriptor" --> B09["B09 no markers<br/>property === undefined<br/>vendor/dsh-harness/packages/typert/protocol/src/index.ts:412"]
  E4 -- "descriptor present" --> N1["detached marker snapshot<br/>vendor/dsh-harness/packages/typert/protocol/src/index.ts:407"]

  E5 -- "not a direct invocation" --> B10["B10 direct-only methods map<br/>definition.invocation.kind === 'direct'<br/>vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:59"]
  E5 -- "direct invocation" --> N2["methods[endpoint] gets input and invoke<br/>vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:61"]
  N2 -- "method.input(options)" --> B11["B11 strict named input<br/>options?.strict === true<br/>vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:63"]

  E6 --> B12["B12 direct-capability guard<br/>descriptor.invocation.kind === 'direct' && descriptor.result.mode === 'strict'<br/>vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:91"]
  E7 --> B13["B13 uplink item<br/>value === undefined<br/>vendor/dsh-harness/packages/typert/protocol/src/json-value.ts:24"]
  E8 --> B14["B14 structural failure match<br/>(value as { isDSHRemoteError?: unknown }).isDSHRemoteError === true<br/>vendor/dsh-harness/packages/typert/protocol/src/remote-error.ts:44"]
  E9 --> B15["B15 owner principal<br/>principal?.kind === 'owner'<br/>vendor/dsh-harness/packages/typert/protocol/src/principal.ts:16"]
```

## Invariants and traps

- The marker lives on a plain string property `@deepseek-ai/dsh-typert-protocol/remote-methods` so another installed copy of this package reads the same markers; renaming it or the descriptor `version` silently splits discovery — enforced at `vendor/dsh-harness/packages/typert/protocol/src/index.ts:224` and checked at `vendor/dsh-harness/packages/typert/protocol/src/index.ts:418`.
- Markers are frozen and `remoteMethods` copies each one (`vendor/dsh-harness/packages/typert/protocol/src/index.ts:407`); a reader that expects to mutate a marker is wrong, and the stored readers record is compared by identity, so equal-looking readers from two separate decorator applications count as a conflict.
- Re-applying the identical decorator to one method is a silent no-op, a differing one throws `Error` — the equality chain is at `vendor/dsh-harness/packages/typert/protocol/src/index.ts:463` and the throw at `vendor/dsh-harness/packages/typert/protocol/src/index.ts:467`.
- The first `bindTypertRemote` in a Context tree owns `ctx.invocation`; a pre-existing `invocation` property on the root reflect props makes every later binding skip, with no diagnostic — guard at `vendor/dsh-harness/packages/typert/protocol/src/index.ts:273`.
- `NamedInput` builds a `zod.strictObject` envelope in both policy views (`vendor/dsh-harness/packages/typert/protocol/src/remote-info.ts:114`); `strict` selects `strictCodec` (`:111`), it does not relax or tighten the envelope. Callers must pick one view and reuse it, because the two parsers are cached separately.
- `isRemoteJsonValue` refuses a single `-0` anywhere in a payload (`vendor/dsh-harness/packages/typert/protocol/src/json-value.ts:29`), as well as cycles, non-plain prototypes, sparse arrays, symbol keys, and non-enumerable own fields — a value that survives `JSON.stringify` is not automatically an accepted item.
- `typertOwnedValue(...)`'s release runs at most once through the `active` latch (`vendor/dsh-harness/packages/typert/protocol/src/owned-value.ts:24`), and the marker is `Symbol.for`, so cross-bundle recognition works; a throwing `release` still escapes `Symbol.dispose`, which the call sites assume it does not do.
- `RemoteResult` folds every carrier failure into the `ok: false` branch; only assembly faults (arity, unmounted method, missing Context adapter) reject — `vendor/dsh-harness/packages/typert/protocol/src/types.ts:130`. Code that wraps a call in `try/catch` to recover a carrier failure catches nothing.
- `src/types.ts` is types only; the runtime vocabulary (maps, error codes, principal kinds) is merge-extensible through `declare module`, so adding a code or resource kind in another package never edits this one.

## Verify

```
pnpm vitest run packages/typert/protocol/tests/protocol.spec.ts
pnpm vitest run packages/typert/protocol/tests/remote-info.spec.ts packages/typert/protocol/tests/owned-value.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/` holds specs and one source-launch fixture, and the `./types` and `./remote-info` subpaths are additional entry points of this same unit, not separate packages.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: naming `vendor/dsh-harness/packages/typert/protocol`; then `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/typert/protocol`
<!-- study:end -->
