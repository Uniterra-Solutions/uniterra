# @deepseek-ai/dsh-lazy-require (`packages/util/lazy-require`)

<!-- study:begin -->
## Scope

This leaf utility gives a Host package a CommonJS `require` whose resolution is owned by the *calling* package:
`createLazyRequire(specifier, parentURL)` returns a zero-argument loader that touches the dependency only on the
first call and then returns the memoized module value. Callers get three concrete things: process startup that
does not pay for a native module (`koffi`, `sharp`, `node-pty`, `@xterm/headless`), resolution and version
selection from the caller's own `package.json`, and a load failure that surfaces at the operation rather than at
import. A failed load is deliberately not cached, so a repaired installation is retryable. The package has no
Cordis service, no registration, no event, and no model-visible surface.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported factory `createLazyRequire<T>(specifier, parentURL)` | `import { createLazyRequire } from '@deepseek-ai/dsh-lazy-require'` then `createLazyRequire<typeof sharp>('sharp', import.meta.url)` | `vendor/dsh-harness/packages/util/lazy-require/src/index.ts:13` |
| returned loader `load()` | `const sharp = requireSharp()` — first call loads, later calls return the cached value | `vendor/dsh-harness/packages/util/lazy-require/src/index.ts:17` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | first-use load | the dependency's module body runs inside this call — its side effects (native addon init, global writes) happen now — and the resulting value is returned and memoized | `if (!loaded) {` | `vendor/dsh-harness/packages/util/lazy-require/src/index.ts:18` | `createLazyRequire('./fixtures/value.cjs', import.meta.url)()` returns `{ value: 42 }` and increments the fixture's load counter (`vendor/dsh-harness/packages/util/lazy-require/tests/index.spec.ts:17-20`) | the only `require` in the package; `specifier` must stay a literal call argument because the dependency verifier records `node.arguments[0]` as a runtime specifier (`vendor/dsh-harness/scripts/verify-package-dependencies.ts:311`) |
| `B02` | cached reuse | no module body runs and the exact object from the first load is returned again (`load() === first`), so callers may cache it freely | `loaded = true` | `vendor/dsh-harness/packages/util/lazy-require/src/index.ts:20` | a second `load()` on the same loader: `expect(load()).toBe(first)` and the fixture counter stays `1` (`vendor/dsh-harness/packages/util/lazy-require/tests/index.spec.ts:19-20`) | **default** for `load()`: the guard at `vendor/dsh-harness/packages/util/lazy-require/src/index.ts:18` is entered only while this flag is unset; the cached reference is `value`, assigned at `vendor/dsh-harness/packages/util/lazy-require/src/index.ts:19` |
| `B03` | failed load | Node's loader error propagates unchanged to the caller (`MODULE_NOT_FOUND`, `ERR_REQUIRE_ESM`, a failed `.node` load), nothing is memoized, and the next call attempts the load again | `require(specifier)` | `vendor/dsh-harness/packages/util/lazy-require/src/index.ts:19` | two calls on `createLazyRequire('./fixtures/missing.cjs', import.meta.url)` both throw `/missing\.cjs/` (`vendor/dsh-harness/packages/util/lazy-require/tests/index.spec.ts:23-27`) | delegated to Node's `require`, built by `createRequire(parentURL)` at `vendor/dsh-harness/packages/util/lazy-require/src/index.ts:14`; retryability comes from `vendor/dsh-harness/packages/util/lazy-require/src/index.ts:20` being unreachable when the call throws. A consumer maps it and a later call retries: `loadNodePty()` reports `SUBPROCESS_PTY_UNAVAILABLE` (`vendor/dsh-harness/packages/subprocess/subprocess-local/src/index.ts:57-67`) |
| `B04` | construction stays lazy | `createLazyRequire()` returns a closure without loading anything: no module body, no native binding, and no error for a package that is not installed; that cost and any error wait for the first `load()` | `createRequire(parentURL)` | `vendor/dsh-harness/packages/util/lazy-require/src/index.ts:14` | `createLazyRequire<Koffi>('koffi', import.meta.url)` runs at module load (`vendor/dsh-harness/packages/subprocess/win32-process/src/koffi.ts:10`) while koffi is untouched until `requireKoffi()` (`vendor/dsh-harness/packages/subprocess/win32-process/src/ffi.ts:143`); the spec asserts the fixture counter is `undefined` before the first call (`vendor/dsh-harness/packages/util/lazy-require/tests/index.spec.ts:16`) | **default** for `createLazyRequire`; delegated to `node:module`, site outside the tree — the local call site is this line. Resolution is caller-relative because the resolver keeps the caller's `parentURL`, so two packages importing the same specifier each resolve their own copy. A `parentURL` that is not an absolute `file:` URL makes `createRequire` throw here, at construction, before any load |

Excluded, because no caller-observable difference: the `as T` cast at `vendor/dsh-harness/packages/util/lazy-require/src/index.ts:19` (type-only, no runtime check) and the `eslint-disable` comment at `vendor/dsh-harness/packages/util/lazy-require/src/index.ts:12`.

## Selection paths

```mermaid
flowchart TD
  E1(["createLazyRequire(specifier, parentURL)"])
  P0{"createRequire(parentURL)<br/>vendor/dsh-harness/packages/util/lazy-require/src/index.ts:14"}
  B04["B04 construction stays lazy (default)"]
  E2(["load()"])
  P1{"!loaded<br/>vendor/dsh-harness/packages/util/lazy-require/src/index.ts:18"}
  P2{"require(specifier)<br/>vendor/dsh-harness/packages/util/lazy-require/src/index.ts:19"}
  B01["B01 first-use load"]
  B02["B02 cached reuse (default)"]
  B03["B03 failed load"]
  E1 --> P0
  P0 -- "resolver only; nothing loaded" --> B04
  E1 -- "returns the loader" --> E2
  E2 --> P1
  P1 -- "true" --> P2
  P1 -- "false" --> B02
  P2 -- "returns the value" --> B01
  P2 -- "throws" --> B03
```

## Invariants and traps

- `loaded = true` must stay after the `require` call: assignment before it would cache a failure and make a
  repaired installation unrecoverable for the process. Enforced by statement order at
  `vendor/dsh-harness/packages/util/lazy-require/src/index.ts:19-20`.
- The memoized value is Node's CJS return value, i.e. `module.exports`, not the ESM default namespace — the
  generic must describe that (callers write `typeof import('koffi')['default']` at
  `vendor/dsh-harness/packages/subprocess/subprocess-local/src/linux-execve.ts:7`).
- `parentURL` must be the *caller's* `import.meta.url`; the type is only `string | URL`
  (`vendor/dsh-harness/packages/util/lazy-require/src/index.ts:13`), so passing this package's URL compiles and
  then resolves from `packages/util/lazy-require`, where the dependency is not installed — not enforced.
- The cache flag is per loader, not per process: two `createLazyRequire` calls produce two closures with two
  flags, and the single module instance in the process comes from Node's own `require` cache, not from this
  utility (`vendor/dsh-harness/packages/util/lazy-require/src/index.ts:15`).
- This package owns no dependency: it declares only the cordis peer/dev pair
  (`vendor/dsh-harness/packages/util/lazy-require/package.json:32-37`), so every specifier a caller passes must
  also be declared by that caller for resolution to succeed.
- A non-literal `specifier` is invisible to the static packer and to dependency accounting
  (`vendor/dsh-harness/packages/util/lazy-require/README.md:81`) — not enforced by the utility itself.

## Verify

```sh
cd vendor/dsh-harness
pnpm vitest run packages/util/lazy-require/tests/index.spec.ts   # cache hit + uncached failure
```

```sh
cd vendor/dsh-harness
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds the single module and
`tests/` holds its spec and one `.cjs` fixture.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/util/lazy-require`
<!-- study:end -->
