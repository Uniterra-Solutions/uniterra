# @deepseek-ai/dsh-sandbox-ssh

<!-- study:begin -->
## Scope

`ctx.sandbox` for processes that run on an SSH host. One `confine()` call resolves the policy and the enforcing argv on the remote host in a single round trip, and hands the caller back that argv plus the enforcement level, denial signatures and runner-failure rules the remote backend reported. It cannot return the caller's argv unwrapped and does no local fallback: every remote failure and every malformed remote observation rejects as `SandboxUnavailableError`, and an aborted signal rejects with its own reason.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Service method `ctx.sandbox.confine` | `await ctx.sandbox.confine(argv, policy, signal)` — `signal` optional | `vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:13` |
| Plugin class `SshSandboxProvider` (also the default export) | `ctx.plugin(SshSandboxProvider)` — declares `static inject = ['ssh']`, so mounting requires the connection service | `vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:10` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | abort before send | rejects with the signal's own reason; no `sandbox` request reaches the host | `signal?.throwIfAborted()` | `vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:14` | `confine(['true'], policy, AbortSignal.abort(reason))` → rejects with that `Error`, dispatch never called (`vendor/dsh-harness/packages/ssh/sandbox-ssh/tests/provider.spec.ts:73`) | first of three abort gates; an abort with no reason rejects with the platform `AbortError` |
| `B02` | remote-resolved argv | resolves the helper's `ConfinedArgv`: its `argv`, `enforcement`, `denialSignatures`, `runnerFailureRules` | `const confined = await this.ctx.ssh.request('sandbox', { argv, policy }, factsSchema, signal)` | `vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:16` | `workspace-write` policy against a host with bubblewrap → `['/usr/bin/bwrap','--',...]` with `enforcement: 'full'` (`vendor/dsh-harness/packages/ssh/sandbox-ssh/tests/provider.spec.ts:43`) | default: reached whenever neither abort gate fires and the request resolves; the caller must spawn `confined.argv`, not its own argv |
| `B03` | abort after the reply | rejects with the signal's reason; the already-resolved argv is discarded | `signal?.throwIfAborted()` | `vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:17` | caller aborts in the microtask between the helper's reply and the continuation | takes precedence over `B02`; the remote host already wrapped the command and the transport promises no rollback (`vendor/dsh-harness/packages/ssh/ssh/src/protocol.ts:103`) |
| `B04` | malformed remote facts | rejects `SandboxUnavailableError` (code `SANDBOX_UNAVAILABLE`); no argv is exposed | `return schema.parse(await result.promise)` | `vendor/dsh-harness/packages/ssh/ssh/src/protocol.ts:112` | helper replies with `argv: []` or `enforcement: "unknown"` → rejected before any spawn (`vendor/dsh-harness/packages/ssh/sandbox-ssh/tests/provider.spec.ts:55`) | cross: `dsh-ssh` performs the validation; local call site is `vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:16`, whose strict schema is `vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:7`. An abort landing in the same tick wins (`B06`, `vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:27`) |
| `B05` | remote failure | rejects `SandboxUnavailableError` naming `policy.mode`, message suffixed `Runner failure: {detail}`; nothing is retried or replayed | `} catch (error) {` | `vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:26` | helper disconnects mid-call, or the request deadline expires → `{ name: 'SandboxUnavailableError', code: 'SANDBOX_UNAVAILABLE' }` (`vendor/dsh-harness/packages/ssh/sandbox-ssh/tests/provider.spec.ts:63`) | default for any rejection not accompanied by an abort; `detail` is `error.message` for an `Error`, `String(error)` otherwise (`vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:28`). A runtime `danger-full-access` policy is refused remotely (`vendor/dsh-harness/packages/ssh/ssh/src/helper.ts:159`) and lands here |
| `B06` | abort during the failure | rejects with the abort reason instead of `SandboxUnavailableError` | `signal?.throwIfAborted()` | `vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:27` | abort fires while the request is in flight → the transport rejects with `SSH operation cancelled; a completed remote mutation is not rolled back`, and the catch rethrows the abort reason (`vendor/dsh-harness/packages/ssh/sandbox-ssh/tests/provider.spec.ts:86`) | takes precedence over `B05`; third abort gate |

Excluded, because no caller can observe a difference: the optional-field map at `vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:20-24` only re-drops keys that JSON transport already omitted (an `undefined` value cannot cross the wire); `static inject = ['ssh']` (`vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:11`) fails the Cordis mount, whose message the loader owns; the remote `danger-full-access` guard is a dependency's defence, recorded in `B05`'s notes.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.sandbox.confine(argv, policy, signal)<br/>vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:13"])
  P1{"signal?.throwIfAborted()<br/>vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:14"}
  R1["request('sandbox', argv, policy, factsSchema, signal)<br/>vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:16"]
  P2{"return schema.parse(await result.promise)<br/>vendor/dsh-harness/packages/ssh/ssh/src/protocol.ts:112"}
  P3{"signal?.throwIfAborted()<br/>vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:17"}
  C1(["catch (error)<br/>vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:26"])
  P4{"signal?.throwIfAborted()<br/>vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:27"}
  B01["B01 abort before send"]
  B02["B02 remote-resolved argv (default)"]
  B03["B03 abort after the reply"]
  B04["B04 malformed remote facts"]
  B05["B05 remote failure"]
  B06["B06 abort during the failure"]
  E1 --> P1
  P1 -- "aborted" --> B01
  P1 -- "not aborted" --> R1
  R1 -- "rejects" --> C1
  R1 -- "resolves" --> P2
  P2 -- "parsed" --> P3
  P2 -- "ZodError" --> B04
  P3 -- "not aborted" --> B02
  P3 -- "aborted" --> B03
  C1 --> P4
  P4 -- "aborted" --> B06
  P4 -- "not aborted" --> B05
```

## Invariants and traps

- Fail closed on every exit: success is the remote `ConfinedArgv` only; every rejection ends at `SandboxUnavailableError` or at an abort reason, so no path returns the caller's unwrapped argv — enforced at `vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:28`.
- The returned `argv` is the helper's, not the caller's: `...confined` is spread through untouched (`vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:18-19`). Spawning the original argv after a successful `confine()` silently bypasses the sandbox that was requested.
- An aborted signal beats a resolved reply and a remote failure (`vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:14`, `vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:17`, `vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:27`); a caller that classifies by error name must also handle an abort rejection carrying no `SANDBOX_UNAVAILABLE` code (`vendor/dsh-harness/packages/ssh/sandbox-ssh/tests/provider.spec.ts:73`).
- `policy.mode` reaches only the error message (`vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:28`); the mode that actually runs is the caller's policy re-resolved on the remote host (`vendor/dsh-harness/packages/ssh/ssh/src/helper.ts:158`). A local check of `policy.mode` proves nothing about what ran.
- The response schema is `.strict()` (`vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:7`), so a newer helper that adds a field fails the call as `B04` rather than being tolerated — version skew fails closed, not open. Adding a field to `RunnerFailureRule` requires editing that schema and the key map at `vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:20-24` together.
- `enforcement: 'partial'` is passed through unchanged; nothing retries, upgrades or rejects it (`vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:7`). A consumer that reads only `argv` will treat partial confinement as complete.
- Abort registration and remote cancellation are owned by `dsh-ssh`; `confine()` only forwards `signal` (`vendor/dsh-harness/packages/ssh/sandbox-ssh/src/index.ts:16`). The pending-request limit and per-request deadline live there, not here — not enforced locally.

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/ssh/sandbox-ssh/tests/provider.spec.ts
pnpm run typecheck
```

The spec covers all six rows: immediate abort, abort after the reply, malformed facts, transport failure, and abort during flight.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The delegated decisions live in sibling packages `packages/ssh/ssh` (request, response validation, remote helper) and `packages/sandbox/sandbox` (the `SandboxProvider` service definition), both outside this path.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/ssh/sandbox-ssh`
<!-- study:end -->
