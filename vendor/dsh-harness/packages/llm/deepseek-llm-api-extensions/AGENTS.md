# deepseek-llm-api-extensions

<!-- study:begin -->
## Scope

Owns the additive top-level fields of a DeepSeek Messages request: one provider plugin registers exactly one
declaration-merged field name for the lifetime of its fiber, `prepare(request)` turns every currently registered
provider into one immutable `fields` record, and the returned `accept()` performs the post-2xx commit of those
providers as a single settlement. Callers get three things: a field that is present-and-frozen or absent, a
preparation failure that is confined to the field that caused it, and an acceptance outcome that is either
fulfilled, one verbatim error, or one `AggregateError`. Field meaning is not owned here — `dsh_session_log` and
`dsh_plugin_packages` are interpreted by their providers.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service install | `ctx.plugin(DeepSeekLlmApiExtensionRegistry)` — registers `ctx.deepseekLlmApiExtensions` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:66` |
| exported fn `register` | `ctx.deepseekLlmApiExtensions.register(field, provider)` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:81` |
| exported fn `prepare` | `ctx.deepseekLlmApiExtensions.prepare({ body, signal, sessionId?, purpose? })` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:111` |
| exported fn `accept` | `prepared.accept()` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:139` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | field name rejected | `register` throws synchronously; no field is reserved | `fieldName.length === 0 \|\| fieldName.trim() !== fieldName` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:86` | `register('' as 'test_alpha', provider)` | message is `field must be a non-blank trimmed string`; the only name validation |
| `B02` | duplicate field rejected | `register` throws synchronously; the incumbent provider keeps the field | `providers.has(fieldName)` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:92` | two fibers both register `test_alpha` | thrown from inside `ctx.effect()` (`:91`), so it surfaces from the `register` call, not from `prepare` |
| `B03` | field registered (default) | `register` returns a disposer; the field appears in every later `prepare` | `providers.set(fieldName, erased)` — neither guard fires | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:95` | `register('test_alpha', { prepare: () => ({ value: { value: 'one' } }) })` | default; disposal runs `providers.delete(fieldName)` at `:97` |
| `B04` | already-cancelled request | `prepare` rejects with `signal.reason`; no provider runs | `request.signal.throwIfAborted()` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:112` | `prepare({ body: {}, signal })` where the controller was aborted first | same predicate re-run after the wait at `:58` |
| `B05` | field prepared (default) | key present in `fields`, value is a deep-frozen clone | `{ field, value: freezeJson(structuredClone(result.value)), result }` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:117` | provider returns `{ value: { value: 'original' } }`; mutating the source afterwards leaves `fields` at `'original'` (`tests/registry.spec.ts:46`) | default; `fields` itself is frozen and prototype-less (`:126`, `:135`) |
| `B06` | provider opts out | field key absent from `fields`; other fields unchanged | `result === undefined ? undefined :` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:117` | `prepare: () => undefined` | the documented way for a provider to say "not for this request" |
| `B07` | provider failure omitted | field absent from this request, other fields still prepared, first failure per field logged | `} catch (error) {` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:118` | `prepare: () => { throw failure }` | also catches `structuredClone`'s `DataCloneError`; the warn guard at `:119` skips aborted requests and stays silent on repeat |
| `B08` | cancellation wins the race | `prepare` rejects with `signal.reason` even when a provider never settles | `Promise.race([work, aborted.promise])` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:57` | provider returns `new Promise(() => {})`, test aborts the controller (`tests/registry.spec.ts:147`) | helper `abortable` at `:51`; `cross:` `vendor/dsh-harness/packages/llm/llm-deepseek/src/request-extensions.ts:30` rewraps the rejection as `REQUEST_EXTENSION` |
| `B09` | single acceptance failure | `accept` rejects with that exact error object | `failures.length === 1` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:46` | one provider's `accept` throws `failure`; `rejects.toBe(failure)` | `cross:` consumer catches it at `vendor/dsh-harness/packages/llm/llm-deepseek/src/request-extensions.ts:53` and does not fail the HTTP request |
| `B10` | several acceptance failures | `accept` rejects with one `AggregateError`; every callback has already settled | `failures.length > 1` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:47` | two providers whose `accept` throw; both are called once | rejection reasons keep callback order |
| `B11` | acceptance fulfils (default) | `accept` resolves after every captured callback settles | `Promise.allSettled(callbacks.map(callback => Promise.resolve().then(callback)))` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:42` | two providers, both `accept` succeed | default; a later callback still runs after an earlier one rejects |
| `B12` | acceptance joined | repeated `accept()` calls return the same settlement; callbacks run once | `acceptance ??= acceptAll(callbacks)` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:139` | `await Promise.all([prepared.accept(), prepared.accept()])` — `first` called once (`tests/registry.spec.ts:51`) | joins a rejection too: no retry after a failed settlement |
| `B13` | no acceptance callback | provider never commits; `accept` fulfils without it | `accept !== undefined` | `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:133` | `prepare: () => ({ value: [1] })` with no `accept` | callback is `accept.bind(result)`, so `this` is the provider's prepared object |

Excluded as unobservable: the `if (item === undefined) continue` skip at
`vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:129` (the field is already absent), the
`freezeJson` recursion guards at `:33` (internal traversal), and the warn-once bookkeeping at `:69`/`:120`
(logging only; its effect on later silent failures is recorded as a trap below).

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.deepseekLlmApiExtensions.register(field, provider)"])
  P1{"fieldName.length === 0 || fieldName.trim() !== fieldName<br/>vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:86"}
  P2{"providers.has(fieldName)<br/>vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:92"}
  B01["B01 field name rejected"]
  B02["B02 duplicate field rejected"]
  B03["B03 field registered (default)"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> B03

  E2(["ctx.deepseekLlmApiExtensions.prepare(request)"])
  P3{"request.signal.throwIfAborted()<br/>vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:112"}
  R1{"Promise.race([work, aborted.promise])<br/>vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:57"}
  B04["B04 already-cancelled request"]
  B08["B08 cancellation wins the race"]

  E2 --> P3
  P3 -- "aborted" --> B04
  P3 -- "not aborted" --> R1
  R1 -- "signal first" --> B08
  R1 -- "work first" --> P4

  P4{"result === undefined ? undefined :<br/>vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:117"}
  P5["} catch (error) {<br/>vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:118"]
  P6{"accept !== undefined<br/>vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:133"}
  B05["B05 field prepared (default)"]
  B06["B06 provider opts out"]
  B07["B07 provider failure omitted"]
  B13["B13 no acceptance callback"]

  P4 -- "value" --> B05
  P4 -- "undefined" --> B06
  P4 -- "throws" --> P5
  P5 --> B07
  B05 --> P6
  P6 -- "yes" --> C1(["captured for accept()"])
  P6 -- "no" --> B13

  E3(["prepared.accept()"])
  S1{"acceptance ??= acceptAll(callbacks)<br/>vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:139"}
  S2{"Promise.allSettled(callbacks.map(callback => Promise.resolve().then(callback)))<br/>vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:42"}
  L1{"failures.length === 1<br/>vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:46"}
  L2{"failures.length > 1<br/>vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:47"}
  B12["B12 acceptance joined"]
  B11["B11 acceptance fulfils (default)"]
  B09["B09 single acceptance failure"]
  B10["B10 several acceptance failures"]

  C1 --> E3
  E3 --> S1
  S1 -- "already called" --> B12
  S1 -- "first call" --> S2
  S2 --> L1
  L1 -- "yes" --> B09
  L1 -- "no" --> L2
  L2 -- "yes" --> B10
  L2 -- "no" --> B11
```

## Invariants and traps

- `prepare` never rejects for a provider failure, only for cancellation: the per-provider `try`/`catch` at
  `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:118` converts every provider throw
  into an omitted field, and only `abortable` (`:114`) rejects.
- Abort can win after the work already settled: `signal.throwIfAborted()` is re-run after the race at
  `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:58`, so a request cancelled in the
  same turn as provider completion still rejects.
- Provider values are cloned, then frozen recursively — the provider retains no alias to the outgoing request
  (`vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:117`, freeze walk at `:34`). A
  provider that keeps mutating its returned object after `prepare` resolves changes nothing the caller sent.
- `fields` is prototype-less and frozen (`Object.create(null)` at
  `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:126`, `Object.freeze` at `:135`), so a
  field named `__proto__` or `constructor` is an ordinary key; the adapter then spreads it into the body at
  `vendor/dsh-harness/packages/llm/llm-deepseek/src/request-extensions.ts:42`.
- Acceptance callbacks keep their receiver: `accept.bind(result)` at
  `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:133`. Replacing it with a bare
  reference makes `this` undefined inside every provider's `accept` (`tests/registry.spec.ts:56` pins this).
- `acceptance ??=` caches the promise including a rejection
  (`vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:139`): after a failed settlement every
  later `accept()` re-throws the cached failure rather than retrying the providers.
- Registrations are effects scoped to the registering fiber, and the duplicate check lives inside the effect body
  (`vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:91`), so ownership is released by
  disposing that fiber, and the second `register` of a name throws from the `register` call itself.
- Warn-once is keyed by field name in registry state that disposal never clears
  (`vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:69`, `:120`): a replacement provider
  registered under a name that already failed once is silent on its own first failure — not enforced.
- A provider failure caused by cancellation is silent by design: the guard `!request.signal.aborted` at
  `vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions/src/index.ts:119` suppresses the warning, while the
  field is still omitted.

## Verify

```
pnpm exec vitest run packages/llm/deepseek-llm-api-extensions/tests/registry.spec.ts
pnpm run typecheck
```

`tests/registry.spec.ts` is the whole behavioural surface (8 cases): detached/frozen fields, receiver
preservation, duplicate rejection and disposal, single vs aggregate acceptance failure, omitted field plus warn
once, and abort during preparation. The package carries no runtime configuration, so there is no config path to
exercise.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/llm/deepseek-llm-api-extensions`
<!-- study:end -->
