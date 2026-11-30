# @deepseek-ai/dsh-client-resources

<!-- study:begin -->
## Scope

The browser-side resource model: a client package registers one provider for a `dsh-resource://<type>` protocol, and any slot component reads one address as a live `{status, value, failure}` snapshot through the `useResource` standard hook without knowing which package owns the data. This package owns the per-address records, the holder count (subscriptions plus pins), the provider stream's abort, and the folding of `RemoteResult` frames into a snapshot; it owns no protocol, no value type, and no UI. The host half is inert, and `ResourceRegistry`, `protocolOf` and `RESOURCE_SCHEME` are internals that only tests import directly.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| browser plugin body | the profile/cordis row `- id: resources` → `@deepseek-ai/dsh-client-resources`; `apply(ctx)` provides `ctx.resources` and the `resource` root keyed hook | `vendor/dsh-harness/packages/client/resources/src/client/index.ts:30` |
| host plugin body | the same package name on the host Loader tree; `apply()` returns without touching ctx | `vendor/dsh-harness/packages/client/resources/src/index.ts:4` |
| provider registration | `ctx.resources.register(provider)` from a provider package's own `apply` | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:82` |
| registration disposer | `const dispose = ctx.resources.register(provider); dispose()` | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:96` |
| pin | `ctx.resources.pin(address, signal)` | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:99` |
| React read | `useResource<'feed'>(address)` on the props of every slot component, whatever its scope | `vendor/dsh-harness/packages/client/resources/src/client/contract.ts:60` |
| non-React read | `ctx.resources.source(address).getSnapshot()` or `.subscribe(listener)` | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:106` |

The `useResource` seat is contributed at `vendor/dsh-harness/packages/client/resources/src/client/index.ts:38` and the plugin declares `inject = ['slots']` at `vendor/dsh-harness/packages/client/resources/src/client/index.ts:23`.

## Branches

This unit reads no config file, environment variable, or `Config` default. The only constant a trigger depends on is `RESOURCE_SCHEME = 'dsh-resource'` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:46`), which the address classifier compares against.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | host half is inert | the host fiber activates and registers nothing; `ctx.resources` exists only in the browser half | no predicate: the body is `{}` — the entry point's only path | `vendor/dsh-harness/packages/client/resources/src/index.ts:4` | a host Loader row for `@deepseek-ai/dsh-client-resources` | default |
| `B02` | client wiring | `ctx.resources` appears and every slot component's props gain `useResource`; both are withdrawn when the fiber disposes | no predicate: `apply` always provides the service and contributes the root hook | `vendor/dsh-harness/packages/client/resources/src/client/index.ts:30` | browser row `id: resources` boots; `ctx.resources` is a `ResourceRegistry` | default; activation waits on `['slots']` (`vendor/dsh-harness/packages/client/resources/src/client/index.ts:23`) — cross: `dsh-client-ui-slots`; the face's effect is registered first so it tears down last (`vendor/dsh-harness/packages/client/resources/src/client/index.ts:37`) |
| `B03` | duplicate protocol rejected | `register()` throws with `already has a provider`; the installed provider and its streams stay | `if (this.providers.has(protocol)) {` — yes arm | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:85` | two provider packages both `register({ protocol: 'feed', … })` | the rejection is `throw new Error(` at `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:86` |
| `B04` | held records open on provider arrival | each held address of that protocol calls `open` and moves `none`→`loading`; addresses of other protocols are untouched | `if (record.holders > 0) {` — yes arm, after the duplicate guard's no arm (`if (this.providers.has(protocol)) {`, `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:85`) | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:172` | `source(A).subscribe(…)` before the `feed` provider exists, then register it | default `register` path while a record is held; `start` sets `idle('loading')` only when the snapshot is not already `loading` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:190`) |
| `B05` | idle records turn loading | a sourced but unheld address of that protocol moves `none`→`loading`; no `open` call | `if (record.holders > 0) {` — no arm | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:172` | `source(A)` only, then register `feed` | default `register` path with no holder; the arm body is `record.store.set(idle('loading'))` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:176`) |
| `B06` | registration disposed | the disposer (or the registering fiber's disposal) deletes the provider, aborts its streams, and resets every record of that protocol to `none`; registering again succeeds | caller invokes the disposer body `return () => {` — no predicate | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:91` | `const dispose = register(feed); dispose(); source(A).getSnapshot()` → `{status:'none'}` | records survive, so `source()` stays reference-stable; removal is `this.providers.delete(protocol)` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:92`) |
| `B07` | aborted pin ignored | `pin()` returns with no holder added, no stream opened, nothing to release | `if (signal.aborted) return` — yes arm | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:100` | `const c = new AbortController(); c.abort(); ctx.resources.pin(A, c.signal)` | guard; a live signal is attached with `{ once: true }` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:103`) |
| `B08` | pin holds a resource | a pin opens the provider stream on the first holder and keeps it open with no subscriber until the signal aborts, then releases | `if (signal.aborted) return` — no arm | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:100` | `pin(A, controller.signal)` → one `open`; `controller.abort()` → stream aborted | default `pin` path |
| `B09` | non-resource address | any address that is not a `dsh-resource://<host>/…` URL reports `{status:'none', value:undefined, failure:undefined}` and never opens a provider | `if (parsed.protocol !== \`${RESOURCE_SCHEME}:\`) return undefined` — yes arm, with `RESOURCE_SCHEME = 'dsh-resource'` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:46`) | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:65` | `source('sidebar://guide').getSnapshot()`; `source('/a/b.txt')` | the same `undefined` comes from the parse-failure arm `} catch {` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:60`) and the empty-host arm `parsed.hostname === ''` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:67`); collapsed here |
| `B10` | unknown protocol | a resource address whose host names no provider reports `none`; a subscriber on it holds the address without opening anything, so a later provider arrival starts the stream (B04) | `this.providerOf(protocol) === undefined` — true arm of the initial-status choice | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:122` | `source('dsh-resource://other/one')` before any `other` provider | default status while the protocol's provider package is absent; `start` returns at `if (provider === undefined) return` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:187`) |
| `B11` | known protocol | a resource address with a registered provider starts `loading`; the first subscriber opens the stream | `this.providerOf(protocol) === undefined` — false arm | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:122` | provider `feed` registered, then `source(A).getSnapshot()` → `loading`, with `open` not yet called | default status once the provider exists; a reopen after the last release also lands on `loading` |
| `B12` | one source per address | repeated `source()` for the same address returns the identical snapshot object; a different address gets its own record and stream | `if (record === undefined) {` — no arm | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:112` | `source(A) === source(A)`; `source(A) !== source('dsh-resource://feed/two')` | default for an already-sourced address; the key is the full string, `this.records.get(address)` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:111`) |
| `B13` | first subscriber opens | the first holder makes `provider.open(address, { signal })` run; the snapshot is `loading` and frames follow | `if (record.holders === 1) this.start(record)` — yes arm | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:160` | `source(A).subscribe(listener)` with `feed` registered → one `open` | default for the first holder; `getSnapshot` alone never holds (`vendor/dsh-harness/packages/client/resources/src/client/contract.ts:112`) |
| `B14` | later subscriber shares | a subscriber arriving while a holder exists reads the current snapshot at once and does not reopen; a remount during a pin keeps the value | `if (record.holders === 1) this.start(record)` — no arm | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:160` | a pin holds `A` and the value is `v3`; a new `subscribe` sees `{status:'live', value:'v3'}` and `open` stays at one call | default for every later holder |
| `B15` | repeated unsubscribe ignored | a second call of the same unsubscribe does not release another holder: with two subscribers, double-unsubscribing the first leaves the stream open | `if (!active) return` — yes arm | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:137` | `first(); first()` while `second` holds → `signal.aborted === false` | idempotent unsubscribe; the no arm calls `release(record)` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:140`) |
| `B16` | last release resets | the last holder's release aborts the stream and returns the snapshot to idle — `loading` with a provider, `none` without; a later subscriber reopens a fresh stream | `if (record.holders > 0) return` — no arm | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:165` | `second()` is the last unsubscribe → `signal.aborted`, then subscribing again calls `open` a second time | default release path; a pin's abort listener calls `this.release(record)` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:103`); the holders>0 arm changes nothing observable |
| `B17` | frame after release dropped | a value or failure frame yielded after the abort is discarded, the idle snapshot stays, and the iterator is returned | `if (signal.aborted) break` — yes arm | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:205` | unsubscribe, then the feed pushes `late`; the snapshot stays `{status:'loading', value:undefined}` | generation guard: a stale stream cannot overwrite a reopened one |
| `B18` | ok frame | the snapshot becomes `{status:'live', value: frame.value, failure: undefined}`, clearing any earlier failure | `frame.ok` — true arm of the `record.store.set(frame.ok` ternary | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:206` | the feed pushes `v1` | default frame arm |
| `B19` | failure frame | the snapshot becomes `{status:'failed', value: <last value>, failure: frame.error}`; the last value survives and is absent if no ok frame ever arrived | `frame.ok` — false arm | `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:206` | the feed fails with `new RemoteError('gateway/bad-request', 'refused', {})` before any value | cross: `dsh-typert-protocol` owns the `RemoteResult`/`RemoteFailure` frame union (`vendor/dsh-harness/packages/client/resources/src/client/contract.ts:17`); `a throw inside the stream is a programming error and is not caught` (`vendor/dsh-harness/packages/client/resources/src/client/contract.ts:79`) |

Excluded from the table, with the reason: `if (provider === undefined) return` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:187`) repeats B10's no-stream outcome inside `start`; `return protocol === undefined ? undefined : this.providers.get(protocol)` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:149`) is delegation to the provider map; `if (record.protocol === protocol) yield record` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:154`) only selects which records B04–B06 touch; `if (record.store.getSnapshot().status !== 'loading') record.store.set(idle('loading'))` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:190`) is a publish guard inside B04's path; the declared `inject = ['slots']` (`vendor/dsh-harness/packages/client/resources/src/client/index.ts:23`) gates fiber activation in Cordis — cross: `dsh-client-ui-slots`, not this package's decision; `createSnapshotStore` notification batching is owned by `dsh-client-store` and changes latency, not output.

## Selection paths

```mermaid
flowchart TD
  E1(["host Loader row: @deepseek-ai/dsh-client-resources"])
  E2(["browser Loader row id: resources"])
  E3(["ctx.resources.register(provider)"])
  E4(["the disposer register() returned"])
  E5(["ctx.resources.pin(address, signal)"])
  P1{"if (this.providers.has(protocol))<br/>vendor/dsh-harness/packages/client/resources/src/client/resources.ts:85"}
  P2{"if (record.holders > 0)<br/>vendor/dsh-harness/packages/client/resources/src/client/resources.ts:172"}
  P3{"if (signal.aborted) return<br/>vendor/dsh-harness/packages/client/resources/src/client/resources.ts:100"}
  B01["B01 host half is inert"]
  B02["B02 ctx.resources plus the resource root hook"]
  B03["B03 throws: protocol already has a provider"]
  B04["B04 held records open"]
  B05["B05 idle records turn loading"]
  B06["B06 dispose: provider removed, records none"]
  B07["B07 aborted pin is a no-op"]
  B08["B08 pin holds until abort"]
  E1 -- "always" --> B01
  E2 -- "always" --> B02
  E3 --> P1
  P1 -- "yes" --> B03
  P1 -- "no" --> P2
  P2 -- "yes" --> B04
  P2 -- "no" --> B05
  E4 -- "always" --> B06
  E5 --> P3
  P3 -- "yes" --> B07
  P3 -- "no" --> B08
```

```mermaid
flowchart TD
  E6(["useResource(address) or source(address).getSnapshot()"])
  P4{"if (record === undefined)<br/>vendor/dsh-harness/packages/client/resources/src/client/resources.ts:112"}
  P5{"if (parsed.protocol !== RESOURCE_SCHEME + ':')<br/>vendor/dsh-harness/packages/client/resources/src/client/resources.ts:65"}
  P6{"parsed.hostname === ''<br/>vendor/dsh-harness/packages/client/resources/src/client/resources.ts:67"}
  P7{"this.providerOf(protocol) === undefined<br/>vendor/dsh-harness/packages/client/resources/src/client/resources.ts:122"}
  B12["B12 same source, no reopen"]
  B09["B09 none: not a resource address"]
  B10["B10 none: no provider for the protocol"]
  B11["B11 loading: provider registered"]
  E6 --> P4
  P4 -- "no, record exists" --> B12
  P4 -- "yes, new record" --> P5
  P5 -- "yes" --> B09
  P5 -- "no" --> P6
  P6 -- "yes" --> B09
  P6 -- "no" --> P7
  P7 -- "yes" --> B10
  P7 -- "no" --> B11
```

```mermaid
flowchart TD
  E7(["useResource(address) or source(address).subscribe(listener)"])
  E8(["the unsubscribe returned by subscribe()"])
  E10(["the pin's signal abort"])
  E9(["one frame from the provider stream"])
  P8{"if (record.holders === 1)<br/>vendor/dsh-harness/packages/client/resources/src/client/resources.ts:160"}
  P9{"if (!active) return<br/>vendor/dsh-harness/packages/client/resources/src/client/resources.ts:137"}
  P10{"if (record.holders > 0) return<br/>vendor/dsh-harness/packages/client/resources/src/client/resources.ts:165<br/>yes: nothing observable"}
  P11{"if (signal.aborted) break<br/>vendor/dsh-harness/packages/client/resources/src/client/resources.ts:205"}
  P12{"frame.ok<br/>vendor/dsh-harness/packages/client/resources/src/client/resources.ts:206"}
  B13["B13 first subscriber opens the stream"]
  B14["B14 later subscriber shares, no reopen"]
  B15["B15 repeated unsubscribe ignored"]
  B16["B16 last release aborts and resets to idle"]
  B17["B17 frame after abort is dropped"]
  B18["B18 ok frame: live with the new value"]
  B19["B19 failure frame: failed, last value kept"]
  E7 --> P8
  P8 -- "yes" --> B13
  P8 -- "no" --> B14
  E8 --> P9
  P9 -- "yes" --> B15
  P9 -- "no" --> P10
  P10 -- "no, last holder" --> B16
  E10 --> P10
  E9 --> P11
  P11 -- "yes" --> B17
  P11 -- "no" --> P12
  P12 -- "yes" --> B18
  P12 -- "no" --> B19
```

## Invariants and traps

- The resource service face is registered before the root hook and its effect tears down last, so provider registrations (each an effect on this same fiber) unwind before the face they register into — enforced at `vendor/dsh-harness/packages/client/resources/src/client/index.ts:37`.
- `register` returns a disposer meant to sit inside the caller's own `ctx.effect` (`vendor/dsh-harness/packages/client/resources/src/client/contract.ts:97`); the registry adds its effect to the resources plugin's fiber (`vendor/dsh-harness/packages/client/resources/src/client/index.ts:32`), so a registration made outside an effect lives until the resources plugin itself disposes — not enforced.
- Address records are never deleted (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:77`); only the state is reset on release. That keeps `source()` reference-stable across React's render-then-subscribe window and a StrictMode remount, and is why memory grows with the number of distinct addresses ever read — not enforced (a stated limitation in `vendor/dsh-harness/packages/client/resources/README.md:94`).
- `protocolOf` lower-cases the host (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:67`) but `register` stores `provider.protocol` verbatim (`const { protocol } = runtime`, `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:84`), so a provider registered as `'Feed'` can never match an address — not enforced (no normalization at registration).
- `getSnapshot` does not hold a resource (`vendor/dsh-harness/packages/client/resources/src/client/contract.ts:112`); only a subscription (`this.hold(record)`, `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:134`) or a pin (`this.hold(record)`, `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:102`) adds a holder. A caller that polls the snapshot never opens a stream.
- `void this.consume(...)` (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:191`) leaves a synchronous throw from `provider.open` or from the stream as an unhandled rejection; failures are frames, throws are programming errors — not caught.
- A failure frame keeps the previous value by reading it at frame time (`value: record.store.getSnapshot().value`, `vendor/dsh-harness/packages/client/resources/src/client/resources.ts:208`), which is what implements `kept through a later failure frame` (`vendor/dsh-harness/packages/client/resources/src/client/contract.ts:49`); clearing it there would break the snapshot contract.
- `ResourceOpenContext` carries only `signal`; the address travels as `open`'s first argument (`vendor/dsh-harness/packages/client/resources/src/client/resources.ts:201`). Adding a field to the context breaks every provider that destructures it.

## Verify

```
# from the dsh checkout root
pnpm exec vitest run packages/client/resources/tests/resources.client.spec.ts packages/client/resources/tests/apply.client.spec.ts
pnpm run test:gui        # the client ladder rung; add DSH_SNAPSHOT=replay pnpm run test:web for assembled output
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.`

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/resources`
<!-- study:end -->
