# @deepseek-ai/dsh-computer-use

<!-- study:begin -->
## Scope

This package is the whole of the computer-use capability seam's Service Definition: it owns the single named provider slot that a deployment may fill, and it tells the rest of the process which driver won. Callers do not get tools, a driver object, or an operation interface here — they get a reservation (`ctx.computerUse.register(name)` returns the effect disposer that releases it), a rejection when a second provider mounts, and a readable `ctx.computerUse.providerName`. The native CUA provider and both Cua Driver adapters import it only to claim that slot; every desktop operation stays in the provider package.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin mount (default export service class, no config) | `ctx.plugin(ComputerUseRegistry)` or `- name: '@deepseek-ai/dsh-computer-use'` | `vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:16` |
| exported method `register(name)` | `ctx.computerUse.register(ComputerUseProviderName('dsh-cua'))` | `vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:35` |
| returned disposer | `await dispose()` | `vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:39` |
| getter `providerName` | `ctx.computerUse.providerName` | `vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:24` |
| brand fn `ComputerUseProviderName` (subpath `/brand`) | `ComputerUseProviderName('cua-driver-mcp')` | `vendor/dsh-harness/packages/computer-use/computer-use/src/brand.ts:13` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | sole-slot reservation | `providerName` returns the passed name immediately; the return value is an awaitable disposer bound to this exact registration, and no error is thrown | no predicate on this path — the effect body performs `this.registration = name` | `vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:40` | fresh `ctx`, `const dispose = ctx.computerUse.register(MCP)` → `providerName` is `cua-driver-mcp` (`vendor/dsh-harness/packages/computer-use/computer-use/tests/registry.spec.ts:15-16`) | default path |
| `B02` | second provider rejected | `register()` throws `Error` naming the *already registered* provider; a repeat of the same name throws identically, so the slot cannot be re-entered without releasing it | `if (this.registration !== undefined) {` | `vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:36` | `register(MCP)` then `register(NATIVE)` → `computer use provider "cua-driver-mcp" is already registered` (`vendor/dsh-harness/packages/computer-use/computer-use/tests/registry.spec.ts:18`) | fires before `ctx.effect`, so nothing is reserved and no disposer exists |
| `B03` | registration during unload | `register()` throws `CordisError('INACTIVE_EFFECT')` instead of returning a disposer; a provider that registers inside its own teardown fails plugin load rather than leaking a reservation | `if (this.state === FiberState.UNLOADING) {` | `vendor/dsh-harness/vendor/cordis/src/fiber.ts:426` | provider `apply` calls `ctx.computerUse.register(...)` while the owning fiber is unloading | cross: `vendor/cordis` owns the guard; `delegates to` `Fiber.effect()` at `vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:39` |
| `B04` | release frees the slot | the first call of the disposer (or the owning plugin's unload, which runs the same effect teardown) sets `providerName` back to `undefined`, and a *different* provider may then register successfully | `this.registration = undefined` | `vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:42` | `await dispose()` then `register(NATIVE)` → `providerName` is `cua-driver-native` (`vendor/dsh-harness/packages/computer-use/computer-use/tests/registry.spec.ts:19-21`) | state-machine transition, no predicate of its own; also reached via `provider.dispose()` (`vendor/dsh-harness/packages/computer-use/computer-use/tests/registry.spec.ts:42-44`) |
| `B05` | repeated disposer is a no-op | a second call of an already-used disposer does **not** clear a later registration; `providerName` keeps the new name | `if (disposing) return disposalTask` | `vendor/dsh-harness/vendor/cordis/src/fiber.ts:434` | `register(NATIVE)`, `await dispose()` (the old one) → `providerName` is still `cua-driver-native` (`vendor/dsh-harness/packages/computer-use/computer-use/tests/registry.spec.ts:21-23`) | cross: `vendor/cordis` enforces idempotence; the registry's own teardown would clear a newer name if it ever re-ran |
| `B06` | no provider registered | `providerName` is `undefined` — the "nothing is mounted" answer, both before the first `B01` and after `B04` | the absence of any write to the field: `return this.registration` | `vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:25` | fresh `ctx.plugin(ComputerUseRegistry)` → `providerName` is `undefined` (`vendor/dsh-harness/packages/computer-use/computer-use/tests/registry.spec.ts:14`) | default for the getter entry point |

Excluded, because the caller cannot observe a difference: the `'computerUse.register()'` effect label (`vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:44`, diagnostics only), the private field's `undefined` initialization (`vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:17`, same observable as `B06`), and the service constructor's `super(ctx, 'computerUse')` (`vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:20`, it only names the service key).

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.computerUse.register(name)"])
  P1{"this.registration !== undefined<br/>vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:36"}
  P2{"this.state === FiberState.UNLOADING<br/>vendor/dsh-harness/vendor/cordis/src/fiber.ts:426"}
  B02["B02 second provider rejected"]
  B03["B03 registration during unload"]
  B01["B01 sole-slot reservation"]
  E2(["the returned disposer: await dispose() / plugin unload"])
  P3{"if (disposing) return disposalTask<br/>vendor/dsh-harness/vendor/cordis/src/fiber.ts:434"}
  B04["B04 release frees the slot"]
  B05["B05 repeated disposer is a no-op"]
  E3(["ctx.computerUse.providerName"])
  B06["B06 no provider registered"]
  E1 --> P1
  P1 -- "yes" --> B02
  P1 -- "no" --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> B01
  B01 -- "reserves and returns" --> E2
  E2 --> P3
  P3 -- "first call" --> B04
  P3 -- "already disposed" --> B05
  E3 -- "field unwritten or cleared" --> B06
  E3 -- "field written by B01" --> B01
```

## Invariants and traps

- **Exclusivity is one field plus one pre-check, per service instance.** The reservation lives in `private registration` (`vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:17`), so two Cordis contexts in one process — or two DSH processes sharing a desktop — each admit their own provider; only `vendor/dsh-harness/packages/computer-use/computer-use/README.md:77` states the limit, nothing enforces it.
- **The reservation is taken synchronously inside the effect body** (`vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:40`), so `providerName` is already the name when `register()` returns. A consumer that stores the disposer and awaits a promise before reading `providerName` is reading the correct live value; one that treats `register()` as async-only work will observe it a tick too early for no reason.
- **Idempotence belongs to `ctx.effect`, not to this package.** `vendor/dsh-harness/vendor/cordis/src/fiber.ts:434` guards the second dispose; the teardown here (`vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:42`) blindly clears the slot, so replacing `ctx.effect` with a hand-rolled disposer reintroduces the stale-disposer bug that `B05` describes. `vendor/dsh-harness/vendor/cordis/src/fiber.ts:414-415` documents that contract.
- **The brand is an unchecked cast** (`vendor/dsh-harness/packages/computer-use/computer-use/src/brand.ts:14`): `''`, `'cua-driver-native'` twice, or any unrelated string all pass; the only rejection is the occupancy check at `vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:36`, never a name-validity check. Diagnostics therefore interpolate whatever the provider chose (`vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:37`).
- **Provider-side teardown is a documented obligation with no enforcement.** "Providers must stop their tools and await owned work before releasing this registration" (`vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:30-31`, `vendor/dsh-harness/packages/computer-use/computer-use/README.md:36`) — the registry releases the slot the moment the effect tears down, with no query of the provider.
- **The `/brand` subpath is export-policy-constrained**: `vendor/dsh-harness/scripts/package-dependency-policy.ts:55` allows consumers to import only `ComputerUseProviderName` from it, so widening that module needs a policy edit.
- **The getter reports the name while resources are closing** (`vendor/dsh-harness/packages/computer-use/computer-use/src/index.ts:24-25`): there is no "closing" state, which is why a second provider must wait for the teardown to finish rather than seeing `undefined` early.

## Verify

From `vendor/dsh-harness` (needs `pnpm install` and node >= 24.9):

```
pnpm vitest run packages/computer-use/computer-use/tests/registry.spec.ts
pnpm run typecheck
```

The spec covers exclusivity, release-then-re-register, the repeated disposer, and plugin-unload release; consumer-side real-composition coverage lives in `packages/experimental/computer-use-cua-driver-mcp/tests/composition.spec.ts` and `packages/experimental/cua-macos/tests/loader-composition.spec.ts`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/computer-use/computer-use`
<!-- study:end -->
