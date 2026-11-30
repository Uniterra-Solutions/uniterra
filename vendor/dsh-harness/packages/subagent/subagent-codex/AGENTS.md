# subagent-codex

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-subagent-codex` registers one out-of-process subagent provider on `ctx.subagents`: a delegation
spawns a fresh official `codex app-server --stdio` child in the parent Session's working directory, runs exactly
one text-only task on one ephemeral Codex thread, and returns the single selected answer or a fixed, safe failure
diagnostic. Callers get a `SubagentRun` whose `result` never rejects; the child's reasoning, tool activity, raw
stderr and workspace diffs do not reach the parent. Native Codex authentication and settings stay authoritative;
the provider only fixes `permissionMode`, an optional `model`, an optional explicit `env`, and a disposal grace.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin `apply` | loader mounts `@deepseek-ai/dsh-subagent-codex` with `Config` (bundle row `subagent-codex`) | `vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:107` |
| Provider `CodexProvider.start` | `ctx.subagents.start({ provider: 'codex', … })` from any consumer | `vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:73` |
| Bundle tool `subagent_codex` | model tool call routed through `@deepseek-ai/dsh-tool-subagent` with `provider: codex` | `vendor/dsh-harness/packages/subagent/subagent-codex/cordis.patch.yml:4` |
| Bundle layer | `dsh.bundle.patch` inserts the provider row and the tool row into a Profile | `vendor/dsh-harness/packages/subagent/subagent-codex/package.json:37` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | provider registered | `ctx.subagents` gains a provider under the configured name; a delegation naming it resolves, any other name fails with `NO_PROVIDER` in the shared service | `providerName: z.string().min(1).default(DEFAULT_PROVIDER_NAME),` | `vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:53` | bundle insert with no `config` → provider `codex`, so the shipped `subagent_codex` tool resolves | default path of `apply`; `DEFAULT_PROVIDER_NAME` = `codex` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:33`; `registerProvider` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:125`; consumer names it at `vendor/dsh-harness/packages/subagent/subagent-codex/cordis.patch.yml:7` |
| `B02` | disposal grace rejected | plugin load throws, no provider is registered, the Profile row fails to start | `if (resolved.disposeGraceMs > MAX_TIMER_DELAY_MS) {` | `vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:120` | `disposeGraceMs: 3000000000` → `subagent-codex: disposeGraceMs must be no greater than …` | second guard `assertPositiveFinite` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:115` rejects `0`, negatives and `NaN` at `vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:72`; default `3000` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:36` |
| `B03` | capability-gated request rejected | parent gets `SubagentError` `UNSUPPORTED_CAPABILITY`; no child process is spawned | `if (when && !provider.capabilities[cap]) {` | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:593` | parent asks for `outputSchema` | cross: `dsh-subagent`; local call site advertises nothing: `readonly capabilities: SubagentCapabilities = NO_START_CAPABILITIES` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:64`; `agentPreset` is rejected one guard earlier at `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:581` |
| `B04` | unusable child cwd | `start` rejects with `Product subagent failure (stage: initialize; category: unknown)` before any process exists | `if (!isAbsolute(cwd)) {` | `vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:105` | request cwd `"."` | cross: `dsh-subagent`; local call `cwd = assertUsableCwd('subagent-codex', 'child cwd', request.cwd)` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:76`; a directory without `X_OK` is rejected at `vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:108` |
| `B05` | aborted before the child runs | `start` rejects with `subagent-codex: request was aborted before app-server startup`, or `… before run publication` once startup began; no child, no failure facts | `if (request.signal.aborted) {` | `vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:78` | parent's signal is already aborted when it delegates | the same predicate is re-checked after task validation at `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:230`; a local cancel during startup becomes the publication message at `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:345` |
| `B06` | task not one text block | rejection `subagent-codex: the one-shot task must contain only text blocks`, or `… must not be empty`; no child spawned | `if (block.type !== 'text') {` | `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:173` | prompt blocks `[{ type: 'image', … }]` | an empty prompt fails with the same message at `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:168`; all-blank text fails at `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:178` |
| `B07` | native permission mode | the ephemeral thread starts with that mode's `approvalPolicy`, `sandbox` and `approvalsReviewer`, so the child either never asks, is auto-reviewed, or runs unconfined | `...THREAD_PERMISSION_PARAMS[this.permissionMode],` | `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:294` | `permissionMode: 'approve-for-me'` → `approvalPolicy: 'on-request'`, `approvalsReviewer: 'auto_review'`, `sandbox: 'workspace-write'` | the leading `...` is the object spread in the `thread/start` request, not an elision; config default `never` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:69`, values at `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:62`, field table at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:32` |
| `B08` | unattended approval answered | app-server receives `{"decision":"cancel"}` or `{"decision":"decline"}`; the run may later carry `Codex unattended decision (mode: …; request: command approval; decision: cancelled/declined)` | `if (available.includes('cancel')) return 'cancel'` | `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:63` | child requests command approval with `availableDecisions: ["accept","cancel"]` | decline is the default arm: `if (available === undefined` or `null` → `'decline'` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:61`, and a list containing `decline` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:64`; a list offering neither fails the run at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:66` |
| `B09` | unsupported or misaddressed app-server request | the wire goes fatal: the run ends `stopReason: 'error'`, and the offending server request's promise rejects | `default:` | `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:625` | child calls a method such as `session/configure` | a request naming another thread or turn fails the same way at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:493`; the answered requests never go fatal and never reach a human: permissions `{ permissions: {}, scope: 'turn' }` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:608`, user input `{ answers: {} }` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:616`, MCP elicitation `decline` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:624` |
| `B10` | published run: completed answer | `start` resolves a `SubagentRun` and its `result` resolves `{ output, stopReason: 'completed' }` with one text block | `if (terminal.stopReason === 'completed') return terminal` | `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:387` | ordinary delegation whose turn ends `status: 'completed'` with a `final_answer` item | default path of `start`; handle returned at `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:431`; a completed turn with no usable text diverts to `invalid-result` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:370` |
| `B11` | context window exceeded | `result` resolves `stopReason: 'max-tokens'` carrying whatever text was selected, with no diagnostic | `if (parsed.maxTokens) {` | `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:363` | turn fails with `codexErrorInfo: 'contextWindowExceeded'` | `maxTokens` is set by `case 'contextWindowExceeded':` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:123`; `sessionBudgetExceeded` and `usageLimitExceeded` are `limit` without the max-tokens result at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:125` |
| `B12` | failed turn | `result` resolves `stopReason: 'error'` with a `Product subagent failure (stage: …; category: …)` diagnostic instead of a completed answer | `if (status !== 'completed') {` | `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:346` | turn ends `status: 'failed'` with `codexErrorInfo: 'serverOverloaded'` → `category: service` | categories mapped at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:122`; diagnostic composed at `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:358`; a child exiting mid-turn lands here with `stage: process` and its exit code/signal (`vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:289`), a startup failure with `stage: initialize` or `thread-start` (`vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:315`) |
| `B13` | which answer is delivered | the parent receives the latest `final_answer`, else the latest `partial_answer`, else the latest unphased message — exact bytes, one text block | `const selected = this.lastFinalAnswer ?? this.lastPartialAnswer ?? this.lastUnphasedAnswer` | `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:396` | turn emits `final_answer` then a later `commentary` item → the `final_answer` text is delivered | phase dispatch at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:671`; `commentary` is never selected; any other phase fails the run at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:680`; a blank selection yields `[]` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:397` |
| `B14` | local cancel after publication | `result` resolves `stopReason: 'aborted'` with the text collected so far; the child is interrupted, then torn down | `if (parts.cancelled())` | `vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:159` | parent aborts the request signal after `turn/start` was sent | cross: `dsh-subagent`; local call `settleRunResult({` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:380`; the normal-completion arm is `return parts.cancelled()` at `vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:154` |
| `B15` | notification before `turn/start` settles | an `item/completed` or `turn/completed` that arrives before the turn id is known is buffered and replayed in its original order, so its answer still counts | `if (this.turnId === undefined) {` | `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:653` | app-server emits `item/completed` for the new turn before the `turn/start` response | replay at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:474`; a second, conflicting turn id fails the run at `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:453` |

Excluded as implementation-only: the diagnostic-ordering guard `if (order < this.diagnosticOrder) return`
(`vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:533`) and the stderr-forwarding swallow
(`vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:262`) decide which internal copy or sink runs,
not what the caller receives.

## Selection paths

```mermaid
flowchart TD
  E1(["[plugin load] apply(ctx, config)<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:107"])
  P2{"if (resolved.disposeGraceMs > MAX_TIMER_DELAY_MS) {<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:120"}
  B02["B02 plugin load fails, no provider"]
  P1{"providerName: z.string().min(1).default(DEFAULT_PROVIDER_NAME),<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:53"}
  B01["B01 provider registered, default name codex"]
  E2(["[delegation] CodexProvider.start(request)<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:73"])
  P3{"if (when && !provider.capabilities[cap]) {<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:593"}
  B03["B03 UNSUPPORTED_CAPABILITY, no child"]
  P4{"if (!isAbsolute(cwd)) {<br/>vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:105"}
  B04["B04 start rejects, stage initialize"]
  P5{"if (request.signal.aborted) {<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:78"}
  B05["B05 aborted before app-server startup"]
  P6{"if (block.type !== 'text') {<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:173"}
  B06["B06 task rejected: not text-only or empty"]
  P7{"...THREAD_PERMISSION_PARAMS[this.permissionMode],<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:294"}
  B07["B07 thread started with that mode's approval and sandbox policy"]
  X1(["run published<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:431"])
  E1 --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P1
  P1 -- "configured, or unset and defaulted" --> B01
  B01 -- "provider available on ctx.subagents" --> E2
  E2 --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> P7
  P7 -- "never, approve-for-me, or dangerously-bypass" --> B07
  P7 -- "thread/start accepted" --> X1
```

```mermaid
flowchart TD
  E3(["[turn] wire.runTurn(texts, runAbort.signal)<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:384"])
  P9{"if (status !== 'completed') {<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:346"}
  P8{"if (parsed.maxTokens) {<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:363"}
  B11["B11 result stopReason max-tokens"]
  B12["B12 result stopReason error plus diagnostic"]
  P10{"if (terminal.stopReason === 'completed') return terminal<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:387"}
  B10["B10 published run, completed answer"]
  P12{"if (available.includes('cancel')) return 'cancel'<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:63"}
  B08["B08 approval answered cancel or decline"]
  P13{"default:<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:625"}
  B09["B09 wire fatal, run fails"]
  P15{"if (this.turnId === undefined) {<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:653"}
  B15["B15 early notification buffered then replayed"]
  P11{"const selected = this.lastFinalAnswer ?? this.lastPartialAnswer ?? this.lastUnphasedAnswer<br/>vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:396"}
  B13["B13 selected answer text reaches the parent"]
  P14{"if (parts.cancelled())<br/>vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:159"}
  B14["B14 result stopReason aborted"]
  E3 --> P9
  P9 -- "yes" --> P8
  P9 -- "no" --> P10
  P8 -- "yes" --> B11
  P8 -- "no" --> B12
  P10 -- "yes" --> B10
  E3 -- "approval request arrives" --> P12
  P12 -- "cancel offered" --> B08
  P12 -- "no decision list, or decline offered" --> B08
  E3 -- "a server request arrives" --> P13
  P13 -- "any other method" --> B09
  E3 -- "a turn notification arrives" --> P15
  P15 -- "yes" --> B15
  E3 -- "an agent message completes" --> P11
  P11 -- "latest non-blank text" --> B13
  E3 -- "parent aborts the signal" --> P14
  P14 -- "yes" --> B14
```

## Invariants and traps

- The child is always the package-local wrapper resolved from the installed manifest, never a `PATH` lookup:
  `return [process.execPath, CODEX_PACKAGE_BIN, 'app-server', '--stdio']` at
  `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:136`. If `@openai/codex` is not installed, this
  module throws at import time (`createRequire(import.meta.url).resolve('@openai/codex/package.json')` at
  `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:44`), so the provider cannot be loaded at all.
- The thread must be ephemeral: `if (thread.ephemeral !== true)` throws at
  `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:298`. An app-server that omits `ephemeral`
  from the `thread/start` response fails every run rather than reusing a durable thread.
- `result` never rejects after publication: `settleRunResult` flattens every rejection to `stopReason: 'error'` at
  `vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:157`, and `dispose()` is a memoized
  idempotent teardown at `vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:205`. Code that
  awaits `result` must not expect a throw.
- The run id is a fresh random UUID, not the Codex thread id:
  `id: brandString<SessionId>(randomUUID())` at `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:432`.
  Nothing downstream can correlate a published run back to the Codex thread id, by design.
- No app-server request ever reaches a human: permissions are granted as `{}` for the turn only
  (`vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:608`), user input as `{}`
  (`vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:616`), MCP elicitation as `decline`
  (`vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:624`). A child that requires interactive
  input therefore cannot proceed; only the recorded diagnostic says so — not enforced.
- Remote cancellation is best effort and never authoritative:
  `if (this.threadId === undefined || this.turnId === undefined || this.closed) return` at
  `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:382`. Local settlement and process teardown
  alone end the run.
- `collectFailure()` is an unchecked cast: `return this.failure as CodexWireFailureFacts` at
  `vendor/dsh-harness/packages/subagent/subagent-codex/src/wire.ts:416`. It is documented "call only after a
  non-completed return or rejection"; calling it after a completed turn yields `undefined` and the diagnostic
  prints `undefined`.
- The explicit `env` is layered over the subprocess seam's credential-scrubbed parent environment
  (`vendor/dsh-harness/packages/subagent/subagent-codex/src/index.ts:41`). A Codex API key for the child must be
  supplied in `env`; the provider does not read one itself — not enforced.
- Stderr is forwarded synchronously to the host fd: `writeFileSync(process.stderr.fd, bytes)` at
  `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:261`. A slow host sink blocks the event-loop
  turn for the whole child (the comment at `vendor/dsh-harness/packages/subagent/subagent-codex/src/run.ts:259`
  states the trade), which can delay turn settlement.

## Verify

```
# unit: wire, lifecycle, provider registration; no Codex process starts
pnpm vitest run packages/subagent/subagent-codex/tests/subagent-codex.spec.ts

# real Loader composition over the shipped headless profile (PATH is emptied on purpose)
pnpm vitest run --config vitest.e2e.config.ts packages/subagent/subagent-codex/tests/loader-composition.e2e.ts

# real-API end-to-end delegation; self-skips without DEEPSEEK_API_KEY
pnpm run test:e2e -- packages/subagent/subagent-codex/tests/real-deepseek.e2e.ts

pnpm run typecheck
```

These commands were read, not executed, in this study.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` `src/` holds exactly three modules
(`index.ts`, `run.ts`, `wire.ts`) whose only entry points are the ones listed above; `tests/fixtures/loader/` is a
test driver and Profile overlay, not a package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/subagent/subagent-codex`
<!-- study:end -->
