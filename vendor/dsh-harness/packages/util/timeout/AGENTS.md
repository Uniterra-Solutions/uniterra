# @deepseek-ai/dsh-timeout

<!-- study:begin -->
## Scope

Zero-dependency timeout arithmetic for every capability that runs work under a caller-visible deadline: `clampTimeout` validates and bounds a caller's `timeoutMs` hint, `deadline` fuses that deadline with an upstream cancellation signal, `idleWatchdog` counts only time spent waiting on an async iterator, and `timeoutOf` tells a local timeout from an ordinary upstream abort afterwards. The package only notifies through `AbortSignal`; it never stops a process, socket, or task, so what a caller gets is an aborting signal plus (or instead of) a `TimeoutReason` it must translate into a public outcome itself.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `clampTimeout` | `clampTimeout(requested, def, max, name?)` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:45` |
| exported fn `deadline` | `deadline(upstream, timeoutMs, code)` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:99` |
| exported fn `idleWatchdog` | `idleWatchdog(upstream, timeoutMs, code)` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:135` |
| exported fn `timeoutOf` | `timeoutOf(signalOrReasonCarrier, code?)` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:206` |
| exported class `TimeoutReason` | `new TimeoutReason(code, timeoutMs)` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:12` |
| exported const `MAX_TIMER_DELAY_MS` | read as an upper bound when validating consumer config | `vendor/dsh-harness/packages/util/timeout/src/index.ts:25` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | clampTimeout rejects an invalid hint | the call throws `Error("<name> must be a positive finite number")`; no timer is ever created, so the tool fails before work starts | `requested !== undefined && (!Number.isFinite(requested) \|\| requested <= 0)` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:51` | `clampTimeout(0, 100, 200)` | `name` is the message prefix, default `'timeoutMs'` (`:49`); zero is not a public disable sentinel here |
| `B02` | clampTimeout fills and caps | returns the effective ms: absent hint → backend default, anything over `max` → `max` | `Math.min(requested ?? def, max)` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:54` | `clampTimeout(undefined, 120_000, 600_000)` → `120000`; `clampTimeout(999_999, 120_000, 600_000)` → `600000` | default; `min` is the only cap, so a misconfigured `def > max` is silently reduced rather than trusted |
| `B03` | deadline no-timer sentinel | signal forwards only upstream (or never aborts when upstream is absent); disposer is a no-op; `timeoutOf` is always `undefined`, so the work is never classified as a timeout | `timeoutMs <= 0` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:104` | `deadline(undefined, 0, 'BASH_TIMEOUT')` | internal sentinel for background work; no public config path produces it because `clampTimeout` rejects `<= 0` (B01) |
| `B04` | invalid delay throws | the call throws `Error("deadline timeoutMs must be a positive finite number no greater than 2147483647")` and arms nothing | `!Number.isFinite(timeoutMs) \|\| timeoutMs <= 0 \|\| timeoutMs > MAX_TIMER_DELAY_MS` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:28` | `deadline(undefined, MAX_TIMER_DELAY_MS + 1, 'BASH_TIMEOUT')` | `assertTimerDelay`; reached from `deadline` (`:110`) and `idleWatchdog` (`:140`) — `idleWatchdog(undefined, 0, 'IDLE')` throws here, while `deadline` treats `0` as B03 |
| `B05` | deadline's own timer wins | signal aborts with a `TimeoutReason` carrying this `code` and `timeoutMs`; `timeoutOf(signal, code)` returns it and the caller reports a timeout | `timer.abort(new TimeoutReason(code, timeoutMs))` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:113` | `using d = deadline(undefined, 100, 'BASH_TIMEOUT')`, then 100 ms elapse | default for `deadline`; notification only — the caller must stop its own process or socket (`:5`, `:92`) |
| `B06` | deadline fuses upstream, first cause wins | whichever source aborts first sets the fused reason; upstream first leaves an ordinary abort reason, `timeoutOf` → `undefined`, so the caller reports cancellation rather than timeout | `upstream !== undefined ? AbortSignal.any([upstream, timer.signal]) : timer.signal` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:118` | `upstream.abort('user cancelled')` before the 100 ms timer | precedence: a later timer cannot overwrite the classification, and a pre-aborted upstream is forwarded immediately |
| `B07` | deadline disposal | timer cleared at `using` scope exit, so no abort fires afterwards | `clearTimeout(id)` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:119` | `using d = deadline(undefined, 100, 'X')` disposed after 50 ms | an undisposed deadline aborts a finished operation later (invariant 1) |
| `B08` | idleWatchdog demand after dispose rejects | `next()` rejects `Error('idleWatchdog is disposed')` instead of awaiting the iterator | `disposed` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:164` | `watchdog[Symbol.dispose](); await watchdog.next(it)` | disposal is sticky (`disposed = true`, `:190`) |
| `B09` | concurrent idle demand rejects | a second `next()` rejects `Error('idleWatchdog next is already outstanding')`; the first demand keeps the timer | `outstanding` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:165` | `void watchdog.next(it); await watchdog.next(it)` | one demand at a time; `outstanding` is reset in `finally` (`:181`) |
| `B10` | idle deadline settles the demand | the outstanding demand rejects with the watchdog's `TimeoutReason` even when the iterator never settles, so the consumer is unblocked at its deadline | `expired.reject(reason)` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:169` | `watchdog.next({ next: () => new Promise(() => {}) })`, then 100 ms | default for `idleWatchdog`; the timer exists only while a demand is outstanding (armed `:167`, cleared `:179`) so consumer think time does not count |
| `B11` | idle pulse | rearms the outstanding demand's timer after out-of-band transport activity; no-op when disposed or idle | `disposed \|\| !outstanding` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:185` | `next()` pending for 99 ms, `pulse()` → deadline deferred another 100 ms | `arm()` re-sets a timer whose `abort()` is a no-op once the controller has aborted (`:156`-`:157`): the watch is single-shot per watchdog |
| `B12` | upstream cancel never settles the watch | the fused signal aborts with the upstream reason and `timeoutOf(signal, code)` → `undefined`, but the outstanding `next()` keeps waiting; the caller must release the abandoned demand | `timeout.signal.addEventListener('abort', onAbort, { once: true })` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:170` | `upstream.abort('caller cancelled')` while a demand is outstanding | only the watchdog's own controller settles the demand (`:169`); upstream reaches the iterator through the stable fused signal (`:142`-`:144`) |
| `B13` | timeoutOf: not a timeout | returns `undefined`, so the caller takes the ordinary cancellation path | `reason instanceof TimeoutReason` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:210` | `timeoutOf({ reason: new Error('other') })` | default; needs the real class, so a plain `{ name: 'TimeoutReason' }` is not classified |
| `B14` | timeoutOf: code scoping | returns the reason only when `code` is omitted or equals `reason.code`; a foreign code (an outer deadline's timeout) → `undefined` | `code === undefined \|\| reason.code === code` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:211` | `timeoutOf(inner.signal, 'BASH_TIMEOUT')` when the outer `OUTER_TIMEOUT` already fired | pass your capability's own code; unscoped `timeoutOf(signal)` still reports the outer timeout |
| `B15` | TimeoutReason identity | the constructed error is an `Error` with `name === 'TimeoutReason'`, `code`, `timeoutMs`, and message `` `${code} after ${timeoutMs}ms` `` | `override name = 'TimeoutReason'` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:13` | `new TimeoutReason('BASH_TIMEOUT', 100)` → message `BASH_TIMEOUT after 100ms` | `timeoutOf` narrows by `instanceof` (`:210`); codes are capability-owned and free-form, the class is the only tag |

## Selection paths

```mermaid
flowchart TD
  E1(["clampTimeout(requested, def, max, name?)"])
  P1{"requested !== undefined && (!Number.isFinite(requested) || requested <= 0)<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:51"}
  B01["B01 invalid hint rejected"]
  B02["B02 fill default and cap"]
  E2(["deadline(upstream, timeoutMs, code)"])
  P2{"timeoutMs <= 0<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:104"}
  B03["B03 no-timer sentinel"]
  P3{"!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > MAX_TIMER_DELAY_MS<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:28"}
  B04["B04 invalid delay throws"]
  P4{"upstream !== undefined ? AbortSignal.any([upstream, timer.signal]) : timer.signal<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:118"}
  B05["B05 timer fires: TimeoutReason"]
  B06["B06 upstream cancellation wins"]
  B07["B07 disposed: no late abort"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> B02
  E2 --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  P3 -- "yes" --> B04
  P3 -- "no" --> P4
  P4 -- "timer first" --> B05
  P4 -- "upstream first" --> B06
  E2 -. "clearTimeout(id) at :119" .-> B07
```

```mermaid
flowchart TD
  E3(["idleWatchdog(upstream, timeoutMs, code)"])
  P5{"disposed<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:164"}
  B08["B08 next after dispose rejects"]
  P6{"outstanding<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:165"}
  B09["B09 concurrent next rejects"]
  P8{"timeout.signal.addEventListener('abort', onAbort, { once: true })<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:170"}
  P7{"expired.reject(reason)<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:169"}
  B10["B10 idle deadline rejects demand"]
  B12["B12 upstream cancel never settles watch"]
  P9{"disposed || !outstanding<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:185"}
  B11["B11 pulse: rearm while outstanding, else no-op"]
  E4(["timeoutOf(x, code?)"])
  P10{"reason instanceof TimeoutReason<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:210"}
  B13["B13 undefined: ordinary cancellation"]
  P11{"code === undefined || reason.code === code<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:211"}
  B14["B14 matching code returns reason"]
  B15["B15 TimeoutReason identity (instanceof Error, name tag)"]
  E3 --> P5
  P5 -- "true" --> B08
  P5 -- "false" --> P6
  P6 -- "true" --> B09
  P6 -- "false" --> P8
  P8 -- "own timer first" --> P7
  P7 --> B10
  P8 -- "upstream first" --> B12
  E3 -. "pulse()" .-> P9
  P9 -- "either way: rearm or no-op" --> B11
  E4 --> P10
  P10 -- "no" --> B13
  P10 -- "yes" --> P11
  P11 -- "match, or code omitted" --> B14
  B14 -. "reason is built at :19" .-> B15
```

## Invariants and traps

- The signal is advisory: nothing here terminates a process, socket, or read. Callers must attach their own stop (`vendor/dsh-harness/packages/util/timeout/src/index.ts:5`, `:92`) — not enforced.
- Pair construction with `using`/disposal. An undisposed `deadline` still aborts later, and an undisposed `idleWatchdog` still fires, on work that already finished (`:119`, `:188`-`:193`).
- `dispose()` on the watchdog clears the timer but deliberately does not settle an outstanding demand; the abandoned iterator read stays the caller's to release (`:188`-`:193`, JSDoc `:73`-`:80`).
- `TimeoutReason` is created once per watchdog (`:149`) and reused for every timeout of that instance; each demand therefore rejects with the *same* error object. The timeout controller aborts only once, so after the first idle timeout the watchdog is single-shot: `pulse()` re-arms a timer whose `abort()` no-ops (`:156`-`:157`) and a later `next()` is settled only by its iterator — not enforced, callers pair a fired watchdog with disposal.
- Classification depends on `instanceof TimeoutReason` (`:210`), so a reason rebuilt as a plain object, or crossing a realm boundary, degrades every timeout into "cancelled". Keep the class and its `name` (`:13`) intact.
- `AbortSignal.any` keeps the first cause (`:118`): a timeout that fires after an upstream cancel cannot reclaim the classification, and vice versa. This is what makes B06/B14 safe under nesting.
- `MAX_TIMER_DELAY_MS` is Node's clamping boundary (`:25`): delaying above it would silently schedule at 1 ms, so B04 throws instead. Every consumer's `max` config should stay below it.

## Verify

Run from `vendor/dsh-harness` (do not install or build for a read-only study):

```
pnpm vitest run packages/util/timeout/tests/timeout.spec.ts
pnpm exec tsc -p packages/util/timeout/tsconfig.json --noEmit
```

## Nested package roots

None — this directory is a leaf; `src/index.ts` is its only source file and `tests/` owns no entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/util/timeout`
<!-- study:end -->
