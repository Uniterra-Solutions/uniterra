# @deepseek-ai/dsh-tool-call-timeout-policy

<!-- study:begin -->
## Scope

One `tools/execute` wrapper: for every tool call it looks up the dispatched tool's declared `timeoutMs` and, when one exists, arms a per-call deadline on `exec.signal`; when that deadline — and not the caller — wins, it replaces whatever the downstream tool returned with a structured `TOOL_TIMEOUT` error result. A tool that declares no budget is delegated byte-for-byte, and a call that settles inside its budget keeps its own result. The package holds no configuration and no timer of its own: `@deepseek-ai/dsh-timeout` owns `deadline`/`timeoutOf`, and the tool capability owns actually stopping on abort.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin mount | `ctx.plugin(timeoutPolicy)` / yaml `- name: '@deepseek-ai/dsh-tool-call-timeout-policy'` (exports `name`, `inject`, `apply`) | `vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:55` |
| `tools/execute` waterfall listener | every tool dispatch through `ctx.tools` (the executor's `ctx.waterfall(carrier, 'tools/execute', …)`) | `vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:56` |
| Exported `TOOL_TIMEOUT` constant | `import { TOOL_TIMEOUT } from '@deepseek-ai/dsh-tool-call-timeout-policy'`; route a retry on `result.error.info.code` | `vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:25` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | undeclared budget delegates untouched | the tool body runs with the caller's own `exec.signal` and the caller gets `next()`'s result unchanged; no deadline, no `TOOL_TIMEOUT` | `timeoutMs === undefined` | `vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:59` | `probe` fixture registered without `timeoutMs`: result `ok`, `seenSignal` is the upstream signal (`vendor/dsh-harness/packages/guard/timeout-policy/tests/timeout-policy.spec.ts:56`) | default; also the path taken when `ctx.tools.get(exec.name, exec.agent)` returns `undefined` (unknown or not visible in the agent's view) via the `?.` at `vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:57` |
| `B02` | derived deadline signal for dispatch | during dispatch the tool body's `exec.signal` is the deadline signal, not the caller's; both the caller's cancel and this plugin's timer can abort it | `upstream !== undefined ? AbortSignal.any([upstream, timer.signal]) : timer.signal` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:118` | budgeted `probe` with `timeoutMs: 10_000`: `seenSignal` is defined and is not the upstream signal (`vendor/dsh-harness/packages/guard/timeout-policy/tests/timeout-policy.spec.ts:76`) | delegates to `deadline`; local call site `vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:61`, swap at `vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:66`. Reached on the fall-through of the `timeoutMs <= 0` no-timer guard (`vendor/dsh-harness/packages/util/timeout/src/index.ts:104`) |
| `B03` | our deadline wins | result is replaced (not wrapped): `isError: true`, content `Error: tool call timed out after <ms>ms`, `error.info { name: 'ToolTimeoutError', code: 'TOOL_TIMEOUT' }` | `timeoutOf(d.signal, TOOL_TIMEOUT) !== undefined` | `vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:73` | cooperative `slow` tool with `timeoutMs: 100`, fake timers advanced 150 ms (`vendor/dsh-harness/packages/guard/timeout-policy/tests/timeout-policy.spec.ts:105`) | replacement happens only after `next()` settles; when the predicate is false the tool's own result passes through unchanged (fast tool, `vendor/dsh-harness/packages/guard/timeout-policy/tests/timeout-policy.spec.ts:64`) |
| `B04` | caller cancel reads as ordinary cancel | no `TOOL_TIMEOUT`: the caller gets the registry's `AbortError` / `TOOL_ABORTED` result instead | `!(reason instanceof TimeoutReason)` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:210` | caller aborts with `'user cancelled'` before the 100 ms budget elapses (`vendor/dsh-harness/packages/guard/timeout-policy/tests/timeout-policy.spec.ts:152`) | delegates to `timeoutOf`; local call site `vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:73` |
| `B05` | a nested outer deadline is not this timeout | still no `TOOL_TIMEOUT` replacement: the foreign timeout reads as an ordinary cancel and the outer wrapper owns the final result | `code === undefined \|\| reason.code === code ? reason : undefined` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:211` | an outer `tools/execute` wrapper arms its own code (e.g. `WEB_TIMEOUT`) and its timer fires first; this plugin then sees a `TimeoutReason` whose code is not `TOOL_TIMEOUT` | delegates to `timeoutOf` scoped to `TOOL_TIMEOUT`; local call site `vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:73`. Precedence: whichever `AbortSignal.any` source aborts first fixes the reason (`vendor/dsh-harness/packages/util/timeout/src/index.ts:118`) |
| `B06` | unschedulable budget fails the dispatch | the call produces an error result carrying the thrown message (`deadline timeoutMs must be a positive finite number no greater than 2147483647`), not `TOOL_TIMEOUT`; `tools/post-execute` is bypassed | `!Number.isFinite(timeoutMs) \|\| timeoutMs <= 0 \|\| timeoutMs > MAX_TIMER_DELAY_MS` | `vendor/dsh-harness/packages/util/timeout/src/index.ts:28` | a tool declaring `timeoutMs: 3_000_000_000`: `defineTool` only rejects non-finite/`<= 0` (`vendor/dsh-harness/packages/core/tools/src/schema.ts:575`), so the value reaches the timer | delegates to `deadline`'s `assertTimerDelay` (`vendor/dsh-harness/packages/util/timeout/src/index.ts:110`); local call site `vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:61`; the throw becomes a final error result at `vendor/dsh-harness/packages/core/tools/src/pipeline.ts:330` |

Excluded: cordis fiber disposal (listener removal on `dispose`, `vendor/dsh-harness/packages/guard/timeout-policy/tests/timeout-policy.spec.ts:206`) is loader-owned lifecycle with no predicate in this package; `deadline`'s `timeoutMs <= 0` no-timer arm (`vendor/dsh-harness/packages/util/timeout/src/index.ts:104`) is unreachable because both writers reject `<= 0` (`vendor/dsh-harness/packages/core/tools/src/schema.ts:575`, `vendor/dsh-harness/packages/core/tools/src/index.ts:138`); timer clearing is a `using` side effect with no alternative outcome.

## Selection paths

```mermaid
flowchart TD
  E1(["tool dispatch through the tools/execute waterfall"])
  P1{"timeoutMs === undefined<br/>vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:59"}
  B01["B01 undeclared budget: next() unchanged, exec.signal untouched"]
  P6{"!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > MAX_TIMER_DELAY_MS<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:28"}
  B06["B06 unschedulable budget: dispatch fails with the thrown message"]
  B02["B02 derived deadline signal for dispatch<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:118"]
  P3{"timeoutOf(d.signal, TOOL_TIMEOUT) !== undefined<br/>vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:73"}
  B03["B03 TOOL_TIMEOUT result replaces the tool result"]
  P4{"!(reason instanceof TimeoutReason)<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:210"}
  B04["B04 caller cancel: TOOL_ABORTED passes through"]
  P5{"code === undefined || reason.code === code ? reason : undefined<br/>vendor/dsh-harness/packages/util/timeout/src/index.ts:211"}
  B05["B05 foreign deadline: passes through as ordinary cancel"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> B02
  B02 --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "yes (matching code)" --> B03
  P5 -- "no (foreign code)" --> B05
```

## Invariants and traps

- `exec.signal` is swapped for dispatch and restored in `finally`, so `tools/post-execute` listeners never see this plugin's derived (possibly already aborted) signal — enforced at `vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:78`, asserted by `vendor/dsh-harness/packages/guard/timeout-policy/tests/timeout-policy.spec.ts:89`. The registry also re-fuses the caller signal around the body and restores its own copy (`vendor/dsh-harness/packages/core/tools/src/pipeline.ts:291`).
- `TOOL_TIMEOUT` is one constant serving as BOTH the deadline classification code and the structured error code; changing either use alone (`vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:46` vs `vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:61`) makes the check at `vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:73` stop matching its own timer.
- The `using d` binding clears the timer at listener scope exit (`vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:61`, disposer at `vendor/dsh-harness/packages/util/timeout/src/index.ts:119`), so a tool that settles inside its budget leaves no armed timer that could fire after the result was delivered.
- A `tools/execute` wrapper may change only `exec.signal`; call identity stays immutable and the deadline cannot detach caller cancellation — `vendor/dsh-harness/packages/core/tools/src/events.ts:19` and `vendor/dsh-harness/packages/core/tools/src/contracts.ts:228`.
- Cooperative only: if the tool ignores the abort, `await next()` (`vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:68`) never settles and no timeout result is produced — the package never races or abandons the tool promise. Declaring `timeoutMs` is the assertion that the tool forwards `exec.signal` and reaches quiescence (`vendor/dsh-harness/packages/core/tools/src/contracts.ts:63`) — not enforced.
- No registry-wide default budget: the limit is read per call from the definition (`ctx.tools.get(exec.name, exec.agent)?.timeoutMs`, `vendor/dsh-harness/packages/guard/timeout-policy/src/index.ts:57`), so an undeclared tool can never be timed out and there is no config key to set one.

## Verify

```
pnpm vitest run packages/guard/timeout-policy/tests/timeout-policy.spec.ts
pnpm exec tsc -b packages/guard/timeout-policy
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

The timing/classification dependency `vendor/dsh-harness/packages/util/timeout/` is a sibling library, not a nested root: `B02`, `B04`, `B05`, and `B06` cite its predicate lines and name the local call site they are reached from.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/guard/timeout-policy`
<!-- study:end -->
