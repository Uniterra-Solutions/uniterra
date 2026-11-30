# @deepseek-ai/dsh-browser-use (`vendor/dsh-harness/packages/browser-use/browser-use`)

<!-- study:begin -->
## Scope

`ctx.browserUse` is the single, optional browser-provider slot of a Cordis composition. A deployment mounts this
service once beside one browser provider (Playwright MCP, Chrome DevTools MCP, or Stagehand); the provider names
itself once through `register(name)` and holds the returned effect disposer until its tools have stopped and its
resources are closed. The service stores only that branded name: it owns no browser object, no tool schema, no
operation interface, no configuration, and no browser resource, and it adds nothing model-visible — the locale
JSONs carry only the plugin title and description. Its callers are provider plugins that `inject: ['browserUse']`
and compositions that read `providerName`; what they observe is exclusivity (a second registration fails, even
of the same name), release tied to the owning effect's teardown, and the incumbent's name before, during, and
after registration.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `browserUse` service mount | `- name: '@deepseek-ai/dsh-browser-use'` in a composition, or `ctx.plugin(BrowserUseRegistry)` | `vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:16` |
| `register` | `ctx.browserUse.register(BrowserUseProviderName('stagehand'))` | `vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:35` |
| `providerName` | `ctx.browserUse.providerName` | `vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:24` |
| brand helper | `BrowserUseProviderName('playwright-mcp')` imported from `@deepseek-ai/dsh-browser-use/brand` | `vendor/dsh-harness/packages/browser-use/browser-use/src/brand.ts:13` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | second registration rejected | `register()` throws `Error`, the message names the incumbent provider, and the slot plus `providerName` stay unchanged | `if (this.registration !== undefined)` — true arm | `vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:36` | `register(MCP)` then `register(NATIVE)` throws `browser use provider "playwright-mcp" is already registered` (`vendor/dsh-harness/packages/browser-use/browser-use/tests/registry.spec.ts:18`); re-registering `MCP` throws too (`vendor/dsh-harness/packages/browser-use/browser-use/tests/registry.spec.ts:17`) | one slot per service instance, not one per name (`vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:29-30`); message at `vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:37` |
| `B02` | first registration reserves the slot (default) | returns the effect disposer; `providerName` becomes `name` synchronously and keeps it until that effect tears down | `if (this.registration !== undefined)` — false arm | `vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:36` | fresh `ctx`: `register(MCP)` then `providerName === MCP` without awaiting (`vendor/dsh-harness/packages/browser-use/browser-use/tests/registry.spec.ts:15-16`) | default of `register()`; the write is `this.registration = name` at `vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:40` |
| `B03` | teardown releases the slot | `providerName` is `undefined` again and the next `register()` succeeds, including with a different provider name | no `if`: the effect teardown runs `this.registration = undefined` (the disposer returned by `return () => {`, `vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:41-42`, collected by `this.ctx.effect(..., 'browserUse.register()')` at `vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:39`, `vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:44`) | `vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:42` | `await dispose()` then `register(NATIVE)` (`vendor/dsh-harness/packages/browser-use/browser-use/tests/registry.spec.ts:19-21`); unloading the provider plugin releases it the same way (`vendor/dsh-harness/packages/browser-use/browser-use/tests/registry.spec.ts:42-45`) | two arms of one teardown: an explicit disposer call or the owning fiber's unload |
| `B04` | spent disposer cannot release a later registration | re-invoking an already-run disposer returns without running the teardown, so the current slot and `providerName` survive | `if (!runner.epoch) return setupFailed ? inFlight : undefined` — `!runner.epoch` true arm | `vendor/dsh-harness/vendor/cordis/src/fiber.ts:514` | `register(MCP)`, `dispose()`, `register(NATIVE)`, then the old `dispose()` again → `providerName` is still `NATIVE` (`vendor/dsh-harness/packages/browser-use/browser-use/tests/registry.spec.ts:21-23`) | `cross: @deepseek-ai/cordis` — the single-shot guard is the effect disposer's (`vendor/dsh-harness/vendor/cordis/src/fiber.ts:514`); this package's callback clears the field unconditionally (`vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:42`) and must not be called outside that teardown; the promise is documented at `vendor/dsh-harness/packages/browser-use/browser-use/README.md:46` |
| `B05` | `providerName` unregistered (default) | getter returns `undefined` | state read, no predicate: `return this.registration` over `private registration: BrowserUseProviderName \| undefined` (`vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:17`) | `vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:25` | fresh `ctx.browserUse.providerName` is `undefined` (`vendor/dsh-harness/packages/browser-use/browser-use/tests/registry.spec.ts:14`) | default of the getter; a fresh mount has no provider |
| `B06` | `providerName` registered | getter returns the branded provider name, including while the provider is closing its resources | state read, no predicate: `return this.registration` after `this.registration = name` (`vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:40`) | `vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:25` | after `register(MCP)`, `providerName === MCP` (`vendor/dsh-harness/packages/browser-use/browser-use/tests/registry.spec.ts:16`); still `MCP` until the effect teardown runs (`vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:23`) | no predicate of its own — the slot written by `B02` selects this row; the name is released only by `B03` |

Deliberately not given a row:

- the mount itself adds no decision: the constructor provides the service as `browserUse`
  (`vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:20`), so a fresh composition observes
  `B05`; mounting it twice in one isolate fails inside Cordis's `provide` (`if (this.store[key])` at
  `vendor/dsh-harness/vendor/cordis/src/reflect.ts:303`) — `cross: @deepseek-ai/cordis` owns that branch, and
  it is recorded under Invariants and traps rather than duplicated here;
- `BrowserUseProviderName` brands and returns the same string without validating it
  (`vendor/dsh-harness/packages/browser-use/browser-use/src/brand.ts:13-14`) — one path, no caller-observable
  difference;
- `ctx.effect`'s inactive-fiber assertion (`this.assertActive()` / `if (this.state === FiberState.UNLOADING)` at
  `vendor/dsh-harness/vendor/cordis/src/fiber.ts:425-427`) is a framework precondition, not a package decision
  (`cross: @deepseek-ai/cordis`), and is recorded as a trap;
- the effect label `'browserUse.register()'`
  (`vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:44`) is diagnostics only; the type-only
  module augmentation (`vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:9-13`), the locale JSONs, and the READMEs have no runtime branch.

## Selection paths

One graph per invocation; `B01`/`B02` share one predicate, `B03`/`B04` share one teardown, and the getter's two
observable values are its two states.

```mermaid
flowchart TD
  E1(["ctx.browserUse.register(name)"])
  P1{"this.registration !== undefined<br/>vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:36"}
  B01["B01 reject: already registered"]
  B02["B02 reserve the slot (default)"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> B02
```

```mermaid
flowchart TD
  E2(["await dispose() — the effect disposer returned by register()"])
  P2{"!runner.epoch — this disposer already ran<br/>vendor/dsh-harness/vendor/cordis/src/fiber.ts:514"}
  B03["B03 slot released: providerName is undefined"]
  B04["B04 no-op: a later registration survives"]
  E2 --> P2
  P2 -- "yes (already spent)" --> B04
  P2 -- "no (first teardown)" --> B03
```

```mermaid
flowchart TD
  E3(["ctx.browserUse.providerName"])
  P3{"return this.registration<br/>vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:25"}
  B05["B05 undefined before registration (default)"]
  B06["B06 the branded provider name"]
  E3 --> P3
  P3 -- "registration is undefined" --> B05
  P3 -- "registration is set" --> B06
```

## Invariants and traps

- Registration is visible before the disposer exists: `this.registration = name` runs synchronously inside the
  effect body (`vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:39-40`), so `providerName` is
  readable immediately after `register()` returns; making that body async silently breaks callers that do not
  await (`vendor/dsh-harness/packages/browser-use/browser-use/tests/registry.spec.ts:15-16`).
- The disposer is single-shot and bound to its own effect. Cordis refuses the second call
  (`vendor/dsh-harness/vendor/cordis/src/fiber.ts:514`), and an older disposer can never clear a later
  registration (`B04`) even though this package's callback clears the field unconditionally
  (`vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:42`) — never hold and call that callback
  yourself.
- The incumbent's name is part of the failure contract:
  `browser use provider "${this.registration}" is already registered`
  (`vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:37`); the spec asserts the name appears in
  the message (`vendor/dsh-harness/packages/browser-use/browser-use/tests/registry.spec.ts:18`).
- Release happens after cleanup, not before: `providerName` deliberately stays set while the provider stops
  admitting calls and awaits owned work (`vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:23`);
  the teardown at `vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:42` is the only release.
- One slot per service instance, not per process: the field is per instance
  (`vendor/dsh-harness/packages/browser-use/browser-use/src/index.ts:17`), so a second mount in another isolate
  provides its own registry; a second mount in the same isolate fails in Cordis's `provide`
  (`vendor/dsh-harness/vendor/cordis/src/reflect.ts:303-304`, message naming the owning fiber) —
  `cross: @deepseek-ai/cordis`.
- `register()` needs a live context. On an unloading or disposed fiber, `ctx.effect` throws
  `CordisError('INACTIVE_EFFECT')` before the slot is touched
  (`vendor/dsh-harness/vendor/cordis/src/fiber.ts:425-427`, `assertActive` at `vendor/dsh-harness/vendor/cordis/src/fiber.ts:357-359`) —
  `cross: @deepseek-ai/cordis`; do not register from a teardown hook.
- The brand validates nothing: `BrowserUseProviderName('anything')` returns the same string
  (`vendor/dsh-harness/packages/browser-use/browser-use/src/brand.ts:13-14`); the name is registration
  diagnostics, not an authorization or identity check.
- Stay model-invisible: adding a tool, prompt text, or Session event here would make browser provider selection
  observable to the model, which the name-only service deliberately is not (`README.md` "Model Experience";
  decision record
  `vendor/dsh-harness/.agents/notes/implemented/architecture/2026-09-12-browser-use-provider-registration.md`).
  Not enforced by code.
- Registry contributions prove disposal: the spec disposes the provider plugin and observes `providerName`
  return to `undefined`
  (`vendor/dsh-harness/packages/browser-use/browser-use/tests/registry.spec.ts:31-49`); any new state on this
  service needs the same HMR-safety test (`vendor/dsh-harness/packages/AGENTS.md`).

## Verify

Run from `vendor/dsh-harness`:

```
pnpm exec vitest run packages/browser-use/browser-use/tests/registry.spec.ts
pnpm exec tsc -b packages/browser-use/browser-use/tsconfig.json
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/brand.ts` is a helper module of this
unit (no manifest, no separate entry point), `locale/` is data, and `tests/` is this package's suite.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/browser-use/browser-use`
<!-- study:end -->
