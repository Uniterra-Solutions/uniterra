# @deepseek-ai/dsh-error

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-error` exports one class, `HarnessError`, the base class for every expected Harness failure. A caller that constructs or extends it gets `Error` identity (so `instanceof` works), a stable machine-routable `code` string it can route on instead of parsing `message`, a `cause` forwarded through the standard `ErrorOptions`, and a `name` taken from the class doing the constructing. The package is deliberately dependency-free so packages below `dsh-llm` in the dependency graph can extend the same base without a cycle; `@deepseek-ai/dsh-llm` re-exports the identical binding, and `@deepseek-ai/dsh-tools` persists `name` plus `code` on `tool/result`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Exported class `HarnessError` | `new HarnessError(message, code, options?)` | `vendor/dsh-harness/packages/util/error/src/index.ts:13` |
| Inherited constructor via `extends HarnessError` | `new SampleError(message, code, options?)` | `vendor/dsh-harness/packages/util/error/src/index.ts:17` |
| Package root `.` export | `import { HarnessError } from '@deepseek-ai/dsh-error'` | `vendor/dsh-harness/packages/util/error/package.json:17` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | subclass name | `error.name` is the subclass constructor's name, not `HarnessError` | `this.name = new.target.name` where `new.target` is a subclass constructor (`vendor/dsh-harness/packages/util/error/src/index.ts:20`) | `vendor/dsh-harness/packages/util/error/src/index.ts:20` | `class SampleError extends HarnessError {}` then `new SampleError('operation failed', 'SAMPLE_FAILED')` gives `name === 'SampleError'` | asserted at `vendor/dsh-harness/packages/util/error/tests/error.spec.ts:13`; a bundler that renames the subclass changes the persisted name |
| `B02` | base name | `error.name === 'HarnessError'` | same expression, `new.target` is `HarnessError` itself — no subclass (`vendor/dsh-harness/packages/util/error/src/index.ts:20`) | `vendor/dsh-harness/packages/util/error/src/index.ts:20` | `new HarnessError('failed', 'FAILED').name` is `'HarnessError'` | default; asserted at `vendor/dsh-harness/packages/util/error/tests/error.spec.ts:17`; cross: `@deepseek-ai/dsh-tools` persists `error.name` at `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:692` |
| `B03` | cause chained | `error.cause` is the caller's `cause` object, by identity | `super(message, options)` (`vendor/dsh-harness/packages/util/error/src/index.ts:18`) with `options?: ErrorOptions` (`vendor/dsh-harness/packages/util/error/src/index.ts:17`) carrying a `cause` property | `vendor/dsh-harness/packages/util/error/src/index.ts:18` | `new SampleError('operation failed', 'SAMPLE_FAILED', { cause })` gives `error.cause === cause` | asserted at `vendor/dsh-harness/packages/util/error/tests/error.spec.ts:13`; `{ cause: undefined }` still installs the property |
| `B04` | no cause | `'cause' in error` is `false` | `options?: ErrorOptions` omitted (`vendor/dsh-harness/packages/util/error/src/index.ts:17`), so `super(message, undefined)` (`vendor/dsh-harness/packages/util/error/src/index.ts:18`) installs no `cause` | `vendor/dsh-harness/packages/util/error/src/index.ts:17` | `new HarnessError('failed', 'FAILED')` gives `'cause' in error === false` | default; an `options` object without a `cause` key behaves the same |

No config key, environment variable, or feature flag participates: both selections are argument-shape only, and the constructor reads no external state (`vendor/dsh-harness/packages/util/error/src/index.ts:17`).

Excluded — candidate decisions that earn no row: `this.code = code` (`vendor/dsh-harness/packages/util/error/src/index.ts:19`) is an unconditional pass-through with no selection (its lack of validation is an invariant below); `extends Error` (`vendor/dsh-harness/packages/util/error/src/index.ts:13`) is one inherited outcome, not a branch; the `Error` constructor's `TypeError` for a non-object `options` and its coercion of a non-string `message` are excluded because `options?: ErrorOptions` and `message: string` forbid both inputs at typed call sites and this repo trusts TypeScript at typed same-process boundaries; the value carried by `cause` is never inspected here, so its class is not a decision in this package.

## Selection paths

The two selections are independent: one instance takes exactly one terminal from `B01`/`B02` and one from `B03`/`B04`.

```mermaid
flowchart TD
  E1(["new HarnessError(message, code, options?)"])
  P1{"new.target is a subclass?<br/>vendor/dsh-harness/packages/util/error/src/index.ts:20"}
  P2{"options carries a cause?<br/>vendor/dsh-harness/packages/util/error/src/index.ts:17"}
  B01["B01 subclass name"]
  B02["B02 base name HarnessError"]
  B03["B03 cause chained"]
  B04["B04 no cause"]
  E1 --> P1
  E1 --> P2
  P1 -- "yes: constructed by a subclass" --> B01
  P1 -- "no: constructed as HarnessError" --> B02
  P2 -- "yes: cause supplied" --> B03
  P2 -- "no: options omitted or no cause" --> B04
```

## Invariants and traps

- `code` is stored verbatim, never validated, and has no default — `this.code = code` at `vendor/dsh-harness/packages/util/error/src/index.ts:19`; a typo'd, empty, or untyped-boundary `undefined` code becomes the routing key that `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:692` persists and `vendor/dsh-harness/packages/llm/llm/src/adapter-failure.ts:107` routes on. Not enforced.
- `name` is derived from `new.target.name` at `vendor/dsh-harness/packages/util/error/src/index.ts:20`, so a bundler or minifier that renames a subclass changes a value that is persisted; a subclass that must survive that assigns a string literal in its constructor (`vendor/dsh-harness/packages/util/error/README.md:36`). Not enforced.
- `cause` is installed only when the options object carries the property: `{ cause: undefined }` creates an own `cause` holding `undefined`, while `{}` and an omitted `options` create none, all through `super(message, options)` at `vendor/dsh-harness/packages/util/error/src/index.ts:18`. To assert absence, omit the property or the argument — never pass `cause: undefined`.
- One class, two import paths: `@deepseek-ai/dsh-llm` re-exports the same binding at `vendor/dsh-harness/packages/llm/llm/src/error.ts:10`, so `instanceof` agrees across both. The package stays dependency-free — `@deepseek-ai/cordis` appears only as a peer at `vendor/dsh-harness/packages/util/error/package.json:33` and a dev dependency at `vendor/dsh-harness/packages/util/error/package.json:36` — because a runtime dependency reintroduces the cycle that put the class here (`vendor/dsh-harness/packages/util/error/README.md:54`).

## Verify

```
cd vendor/dsh-harness && pnpm exec vitest run packages/util/error/tests/error.spec.ts
cd vendor/dsh-harness && pnpm run verify-mermaid
```

`verify-mermaid` parses this file's block because its scope includes `packages/*/*/*.md`. This vendored snapshot has no `vendor/dsh-harness/node_modules` (the project-root `pnpm-workspace.yaml` excludes `vendor/dsh-harness`), so both commands require the harness's own install first and neither was run while writing this file.

## Nested package roots

None — this directory is a leaf: `src/` holds only `src/index.ts` and no deeper directory owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/util/error`
<!-- study:end -->
