# @deepseek-ai/dsh-agent-loop-testkit

<!-- study:begin -->
## Scope

Test-support library for AgentLoop tests. A caller gets three things: a fixed prerequisite service spine mounted onto a Cordis `Context` it owns (`mountAgentLoopTestDependencies`), a driver over the production `AgentLoop` that creates real Agents and admits their Inbox input (`mountAgentLoopTestHarness`), and structural placeholders that never touch durable state (`createInboxStub`, `unsupportedInbox`, `unsupportedModel`, `provideWorkingDirectoryFixture`). The package deliberately mounts no LLM adapter and no AgentLoop in the dependency helper, so load order and topology stay caller-owned. It adds no model-visible behavior. Public surface is `src/index.ts:24-26` (three re-exports) plus the two helpers below; `src/inbox.ts:11-53` is the only module with mutable state, and it is two process-local arrays.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `mountAgentLoopTestDependencies(ctx, options?)` | `await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:74` |
| `mountAgentLoopTestHarness(ctx)` | `const harness = await mountAgentLoopTestHarness(ctx)` → `{ create, claim }` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:100` |
| `AgentLoopTestHarness.create(id, options?, meta?)` | `harness.create(SessionId('x'), {}, { cwd })` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:103` |
| `AgentLoopTestHarness.claim(agent, target, turn)` | `harness.claim(agent, 'next-turn', 1)` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:104` |
| `createInboxStub()` | `const inbox = createInboxStub(); inbox.append('next-step', msg)` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/inbox.ts:11` |
| `unsupportedInbox()` | `unsupportedInbox().clear()` throws | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/inbox.ts:60` |
| `unsupportedModel()` | `unsupportedModel().select({ provider: 'mock', model: 'mock' })` throws | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/model.ts:8` |
| `provideWorkingDirectoryFixture(ctx, defaultDirectory?)` | `provideWorkingDirectoryFixture(ctx, '/tmp/x')` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/working-directory-fixture.ts:11` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default dependency spine | `ctx` gains llm, sessions, sessionProjections, systemPrompt, tools, the native tool executor and agents, in that order; `ctx.agentLoop` stays absent | `options: AgentLoopTestDependenciesOptions = {}` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:76` | `await mountAgentLoopTestDependencies(ctx)` | the default path; `AgentLoop` is mounted only later by the harness (`src/index.ts:101`), so loop wiring stays caller-controlled |
| `B02` | system-prompt config forwarded | the assembled prompt carries the caller's `personaPrefix`; with no option the service's own defaults apply (`{}`) | `options.systemPrompt ?? {}` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:81` | `{ systemPrompt: { personaPrefix: 'Test persona.' } }` → `renderPrompt(await ctx.systemPrompt.assemble())` contains it (`tests/agent-loop-testkit.spec.ts:77-81`) | `{}` is the config key's absent case, not a testkit default |
| `B03` | working-directory services mounted | `ctx.workingDirectory.ensure(agent)` resolves; omitted, the service is absent and a consumer injection stays unsatisfied | `if (options.workingDirectory)` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:82` | `mountAgentLoopTestDependencies(ctx, { workingDirectory: true })` (`tests/agent-loop-testkit.spec.ts:92`) | unmounted is the default; the branch also mounts `WorkingDirectory` (`src/index.ts:84`) |
| `B04` | caller's filesystem kept | a pre-mounted `FsLocal` (with its own `cwd`) survives the helper; with no `fs` service a default `FsLocal` is mounted | `if (ctx.get('fs') === undefined)` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:83` | pre-mount `FsLocal` with `{ cwd: root }`, then mount dependencies (`tests/agent-loop-testkit.spec.ts:91-96`) | precedence: reuse wins and the helper accepts no fs option; `ctx.get` reads the global store, not the injection proxy |
| `B05` | tool executor mode | `ptc` registers the programmatic executor (assembled tools are `run_code`); any other value, including absent, mounts `NativeToolExecutor` | `options.tools?.mode === 'ptc'` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:87` | `{ tools: { mode: 'ptc' } }` → `tools.map(tool => tool.name)` equals `['run_code']` (`tests/agent-loop-testkit.spec.ts:51-52`) | default is native; `ptc` needs a caller-mounted `PtcRuntime`, otherwise the executor's `ptcRuntime` inject stays unsatisfied (`vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:105`) |
| `B06` | PTC concurrency limit forwarded | the limit reaches the PTC executor and is validated there, so a non-positive value rejects the whole helper call; omitted, the plugin default 10 applies | `options.tools.maxParallelSubCalls !== undefined` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:87` | `{ tools: { mode: 'ptc', maxParallelSubCalls: 0 } }` rejects with `maxParallelSubCalls` (`tests/agent-loop-testkit.spec.ts:40-41`) | cross: `core/tool-executor-ptc` owns the predicate `maxParallelSubCalls: z.natural().min(1).default(10)` (`src/config.ts:15`); `!== undefined` forwards 0 rather than defaulting it |
| `B07` | harness create defaults | `create(id)` yields a production Agent whose session carries empty meta (no `cwd`); `options` and `meta` pass through unmodified | `options = {}, meta = {}` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:103` | `harness.create(SessionId('agent-loop-testkit-inbox'))` (`tests/agent-loop-testkit.spec.ts:134`) | the default path; the harness adds no loop option of its own and mounts `{ agents: [] }` (`src/index.ts:101`) |
| `B08` | claim boundary | `claim(agent, 'next-turn', n)` returns every `next-step` message followed by exactly one queued `next-turn` message, emitting `agent/inbox/claimed` per message; `'next-step'` claims no turn | `if (target === 'next-turn')` | `vendor/dsh-harness/packages/core/agent-loop/src/inbox.ts:110` | one next-step plus one next-turn message → `[step, turn]` (`tests/agent-loop-testkit.spec.ts:159-163`) | delegates to `packages/core/agent-loop`; local call site is the cast `(agent.inbox as DriverInbox).claim(target, turn)` (`src/index.ts:104`) |
| `B09` | stub locate miss | `replace` and `remove` return `false` and leave both pending lists untouched | `if (location === undefined) return false` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/inbox.ts:40` | `inbox.replace(missingId, msg)` → `false` (`tests/agent-loop-testkit.spec.ts:120`) | the same guard sits in `remove` (`src/inbox.ts:46`); the default path for an id that is not pending |
| `B10` | stub duplicate id precedence | when one id sits in both lists, `replace`/`remove` act on the `next-turn` copy only and leave the `next-step` copy in place | `if (index >= 0) return { target, index }` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/inbox.ts:20` | `append` the same message to both lists, then `remove(id)` → `true` and only `nextTurn` shrinks | the scan order is `'next-turn'` first (`src/inbox.ts:18`); the production Inbox rejects a duplicate pending id (`tests/agent-loop-testkit.spec.ts:150`), so this arises only with the stub |
| `B11` | fixture cwd fallback | `get` and `ensure` return the Session's `cwd` when set, otherwise the configured default directory | `session.header.cwd ?? defaultDirectory` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/working-directory-fixture.ts:12` | agent whose `session.header.cwd` is `/tmp/x` → `/tmp/x`; no `cwd` → the second argument | no filesystem check: a non-existent path still resolves (see traps) |
| `B12` | fixture default directory | with no second argument the fallback is the process cwd, and `ensure` resolves rather than rejecting | `defaultDirectory = process.cwd()` | `vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/working-directory-fixture.ts:11` | `provideWorkingDirectoryFixture(ctx)`, then `ensure(agent)` resolves to `process.cwd()` | the default path; `ensure` returns `Promise.resolve(...)` (`src/working-directory-fixture.ts:16`) |

Excluded, because no caller-observable decision is made there:

- `unsupportedInbox()` and `unsupportedModel()` throw unconditionally (`src/inbox.ts:62`, `src/model.ts:10`); the factory choice is the caller's and the failure is total, so there is no predicate to quote.
- `createInboxStub().splice` forwards to `Array.prototype.splice` (`src/inbox.ts:50`); negative `start` and removed-array semantics are the array's, with no local conditional.
- The awaited `ctx.plugin` sequence and unwinding (`src/index.ts:78-89`) are lifecycle, recorded under Invariants rather than as a per-call branch.

## Selection paths

```mermaid
flowchart TD
  DEP["mountAgentLoopTestDependencies<br/>vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:74"] --> B01
  B01["B01 options: AgentLoopTestDependenciesOptions = {}<br/>vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:76"] --> B02
  B02["B02 options.systemPrompt ?? {}<br/>vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:81"] --> B03
  B03["B03 if (options.workingDirectory)<br/>vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:82"] --> B04
  B04["B04 if (ctx.get('fs') === undefined)<br/>vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:83"] --> B05
  B05["B05 options.tools?.mode === 'ptc'<br/>vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:87"] --> B06
  B06["B06 options.tools.maxParallelSubCalls !== undefined<br/>vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:87"] --> H
  H["mountAgentLoopTestHarness<br/>vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:100"] --> B07
  B07["B07 options = {}, meta = {}<br/>vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/index.ts:103"] --> B08
  B08["B08 if (target === 'next-turn')<br/>vendor/dsh-harness/packages/core/agent-loop/src/inbox.ts:110"]
  STUB["createInboxStub<br/>vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/inbox.ts:11"] --> B09
  STUB --> B10
  B09["B09 if (location === undefined) return false<br/>vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/inbox.ts:40"]
  B10["B10 if (index >= 0) return { target, index }<br/>vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/inbox.ts:20"]
  FIX["provideWorkingDirectoryFixture<br/>vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/working-directory-fixture.ts:11"] --> B11
  FIX --> B12
  B11["B11 session.header.cwd ?? defaultDirectory<br/>vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/working-directory-fixture.ts:12"]
  B12["B12 defaultDirectory = process.cwd()<br/>vendor/dsh-harness/packages/test-support/agent-loop-testkit/src/working-directory-fixture.ts:11"]
```

## Invariants and traps

- **Mount order is fixed and not configurable.** llm → sessions → sessionProjections → systemPrompt → (fs, workingDirectory) → tools → executor → agents (`src/index.ts:78-89`). `AgentLoop` itself injects `['agents', 'sessions', 'llm', 'tools', 'systemPrompt', 'sessionProjections']` (`vendor/dsh-harness/packages/core/agent-loop/src/index.ts:291`), so mounting the harness before the helper leaves the loop inactive rather than failing the helper call.
- **The harness pre-creates no Agent.** `await ctx.plugin(AgentLoop, { agents: [] })` (`src/index.ts:101`) means every Agent under test comes from `harness.create`; a test that expects a declarative agent gets none.
- **`meta` defaults to `{}`, so a fresh Session has no `cwd`** (`src/index.ts:103`). Directory-aware tests must pass `{ cwd }` explicitly (`tests/agent-loop-testkit.spec.ts:94`).
- **`claim` is unchecked.** `(agent.inbox as DriverInbox).claim(target, turn)` (`src/index.ts:104`) assumes a production Agent; a `createInboxStub()`-backed stub Agent throws `TypeError: ... claim is not a function`, not a domain error.
- **The stub is not durable and does not enforce uniqueness.** `createInboxStub` writes two arrays and emits nothing (`src/inbox.ts:11-53`), while the production Inbox rejects a duplicate pending id `message "${turn.id}" is already pending` (`tests/agent-loop-testkit.spec.ts:150`). Tests of durable events, projection validation, notifications or claim policy must use the harness.
- **`unsupportedInbox` exposes detached empty lists.** `nextTurn: []` / `nextStep: []` are fresh literals, not pending state (`src/inbox.ts:65-66`), so queue assertions pass vacuously; every mutation throws (`src/inbox.ts:62`).
- **The directory fixture does no filesystem work.** It provides `workingDirectory` through `ctx.provide` (`src/working-directory-fixture.ts:13`), `ensure` resolves a plain `Promise.resolve` (`src/working-directory-fixture.ts:16`), and a non-existent path is returned without error. It is not a substitute for `mountAgentLoopTestDependencies(ctx, { workingDirectory: true })`.
- **A failed mount is not rolled back by the helper.** On a plugin-load rejection (e.g. the invalid limit, `tests/agent-loop-testkit.spec.ts:39-45`) services mounted earlier stay context-owned, so the test must dispose the context; there is no compensating teardown in this package.

## Verify

```sh
cd vendor/dsh-harness
pnpm vitest run packages/test-support/agent-loop-testkit/tests/agent-loop-testkit.spec.ts   # 8 specs
pnpm vitest run packages/test-support/agent-loop-testkit/tests/agent-loop-testkit.spec.ts -t 'mounts the PTC executor with its runtime'
pnpm run typecheck
```

The vendored tree carries its own pnpm workspace and lockfile; from the project root it is installed and built through `node scripts/build-vendored-dsh.mjs` (`scripts/build-vendored-dsh.mjs:1-19`). No command in this section was run for this study.

## Nested package roots

None — this directory is a leaf. Its only cross-package boundary is `vendor/dsh-harness/packages/core/agent-loop`, which is above it and owns the `claim` predicate behind `B08`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/test-support/agent-loop-testkit`
<!-- study:end -->
