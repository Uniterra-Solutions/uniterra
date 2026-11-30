# subagent-claude-code

<!-- study:begin -->
## Scope

Registers one Profile-named `SubagentProvider` on `ctx.subagents` that runs a **fresh, non-interactive Claude Code CLI per `start`** over the official Agent SDK. A caller gets exactly the child's final answer text with `stopReason: 'completed'`; every other outcome is flattened to `stopReason: 'error'` with a fixed `stage`/`category` diagnostic on the completion notice, or `stopReason: 'aborted'` when the parent cancelled first. The real CLI always belongs to the shared subprocess owner (`ctx.subprocess`), no local child Session is created, and the parent Session keeps only the external activation plus its terminal result.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin `apply` | mount `@deepseek-ai/dsh-subagent-claude-code` (the `cordis.patch.yml` row, or a profile overlay) | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/index.ts:123` |
| Provider start | `ctx.subagents.start('claude-code', request)` → `ClaudeCodeProvider.start` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/index.ts:83` |
| One-shot run | exported `startClaudeCodeRun(request, spec)` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:385` |
| Result acceptance | exported `consumeClaudeQuery(query)` / `successfulResult(message)` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:236` |
| SDK process adapter | SDK calls `spawnClaudeCodeProcess(options)` → `claudeSpawnSpec` / `ManagedClaudeCodeProcess` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:370` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | text-only task | `start` rejects with `subagent-claude-code: the one-shot task must contain only text blocks`; no run is published | `prompt.length === 0` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:185` | `start('claude-code', { prompt: [] })` | a non-text block rejects with the same message at `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:190`; a whitespace-only text task gets `must not be empty` at `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:195` |
| `B02` | pre-aborted start | rejects with a plain `Error: request was aborted before SDK startup` (no `ClaudeCodeFailure`, no stage/category diagnostic) | `request.signal.aborted` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:390` | abort the request signal, then call `start` | the same check guards the unusable-cwd gate at `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/index.ts:88`; re-checked after SDK startup at `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:455` |
| `B03` | native model inherited | SDK options carry no `model` key, so native Claude settings choose the model | `spec.model === undefined` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:328` | config `{}` (no `model`) | the provider config rebuilds the same omission at `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/index.ts:102` |
| `B04` | plan mode | `disallowedTools` is `['AskUserQuestion', 'ExitPlanMode']`, so the child cannot exit plan mode and returns the plan as its answer | `spec.permissionMode === 'plan'` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:331` | `permissionMode: 'plan'` | cross: `@anthropic-ai/claude-agent-sdk` owns `ExitPlanMode` semantics |
| `B05` | bypass permissions | SDK options gain `allowDangerouslySkipPermissions: true` and **no** `canUseTool` callback, so permission checks are skipped instead of denied | `spec.permissionMode === 'bypassPermissions'` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:335` | `permissionMode: 'bypassPermissions'` | mutually exclusive with `B06`; the two arms are the same spread expression |
| `B06` | unattended denial | any tool permission request is denied with `This unattended Claude Code subagent cannot request human approval.`, and the notice gains an `unattended decision (... decision: denied)` diagnostic | absence of both permission-mode predicates above; `canUseTool` is installed at `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:338` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:338` | `permissionMode: 'dontAsk'` (the default) with a `Bash` request | default; `acceptEdits` and `auto` land here too. MCP elicitation (`declined`, `:351`) and user dialogs (`cancelled`, `:360`) use the same fallback shape |
| `B07` | explicit env overlay | the CLI environment is the credential-scrubbed parent env with the configured `env` entries on top; configured names win | `env: { ...scrubbedParentEnv(), ...spec.env }` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:329` | config `env: { ANTHROPIC_API_KEY: 'k' }` | cross: `@deepseek-ai/dsh-subprocess` owns `scrubbedParentEnv`; config default `env={}` at `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/index.ts:62`. Names the SDK then drops become `undefined` tombstones at `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/process.ts:35` |
| `B08` | categorized SDK failure | `stopReason: 'error'`, diagnostic `stage: query-run` plus `category: limit` / `product-error` / `unknown`; the SDK `errors` text is kept only for the known categories | `message.subtype !== 'success'` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:207` | SDK returns `{ type: 'result', subtype: 'error_max_turns' }` → `category: limit` | category dispatch at `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:114`; `error_max_budget_usd` and `error_max_structured_output_retries` share `limit`, `error_during_execution` is `product-error`, every other subtype is `unknown` with no detail |
| `B09` | invalid result | `stopReason: 'error'` with `category: invalid-result` and no SDK detail | `message.is_error \|\| message.result.trim().length === 0` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:219` | `{ subtype: 'success', is_error: true }` | a stream that ends with no result message at all throws the same category at `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:251` |
| `B10` | denied-permission notice | the run still reaches `completed`, but the notice carries `Claude Code unattended decision (mode: …; request: tool permission; decision: denied): Claude Code denied the request before an interactive prompt` | `message.type === 'system' && message.subtype === 'permission_denied'` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:243` | child denies a `Bash` call, then produces a final answer | the message is `continue`d, not terminal: the loop keeps consuming |
| `B11` | failure stage mapping | the diagnostic names `stage: process; category: process` when the CLI exited before any result, `stage: query-run; category: unknown` otherwise; an existing `ClaudeCodeFailure` keeps its own facts | `processOutcome !== undefined && !receivedResult` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:543` | CLI exits `1` mid-stream with no result message | the process outcome is attached to every arm at `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:542`; the diagnostic is prepended, not overwritten (`:419`) |
| `B12` | cancelled run | `stopReason: 'aborted'`, output is the provider's collected output (empty here), and the failure diagnostic is dropped | `parts.cancelled()` | `vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:159` | parent aborts after the run was published | cross: decision lives in `settleRunResult`; the local predicate is `controller.signal.aborted` at `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:565`, passed from `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:522`; cancellation beats a result that is already queued (`out-of-process.ts:154`) |
| `B13` | load-time rejection | mounting the plugin throws, so no provider is registered and the first delegation fails as an unknown provider | `resolved.disposeGraceMs > MAX_TIMER_DELAY_MS` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/index.ts:136` | config `disposeGraceMs: 0` (fails earlier at `assertPositiveFinite`, `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/index.ts:131`) or `disposeGraceMs: 2**31` | the same load gate rejects `permissionMode` outside `CLAUDE_CODE_PERMISSION_MODES` via the schema union at `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/index.ts:63` |
| `B14` | provider name | the provider is registered on `ctx.subagents` under the given name, default `claude-code`, which is what `tool-subagent-claude-code` selects | `config.providerName ?? DEFAULT_PROVIDER_NAME` | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/index.ts:125` | config `{}` → `ctx.subagents.start('claude-code', …)` | default; two instances without distinct `providerName` collide at `registerProvider` (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/index.ts:141`) |
| `B15` | strict success | `stopReason: 'completed'` with `output: [{ type: 'text', text: answer }]` — the exact final `result` string, no wrapper | absence of every failure predicate above; the iterator completed with `answer` set (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:251`) | `vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:259` | one `subtype: 'success'`, `is_error: false`, non-blank result, then normal iterator completion | default; a later result message overwrites `answer` before the loop ends (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:249`) |

Excluded, because the caller cannot tell: `official SDK did not publish a controllable Claude Code process` (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:450`) is an SDK-drift guard unreachable while the pinned SDK honours `spawnClaudeCodeProcess`; `claudeSpawnSpec`'s missing-workspace throw (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/process.ts:50`) is unreachable because the SDK always supplies `cwd`; `kill()` returning `false` after exit or a previous request (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/process.ts:122`) is the SDK's double-termination guard only — teardown calls `child.terminate()` directly (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:286`); the `logger.warn` sinks (`src/index.ts:94`, `src/run.ts:108`) are Host log, never model-visible.

## Selection paths

```mermaid
flowchart TD
  E1(["apply(ctx, config) — plugin load"])
  P1{"resolved.disposeGraceMs > MAX_TIMER_DELAY_MS<br/>vendor/dsh-harness/packages/subagent/subagent-claude-code/src/index.ts:136"}
  B13["B13 load rejected"]
  P2{"config.providerName ?? DEFAULT_PROVIDER_NAME<br/>vendor/dsh-harness/packages/subagent/subagent-claude-code/src/index.ts:125"}
  B14["B14 registered as claude-code"]
  E2(["subagents.start → provider.start(request)"])
  P3{"prompt.length === 0<br/>vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:185"}
  B01["B01 non-text task rejected"]
  P4{"request.signal.aborted<br/>vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:390"}
  B02["B02 pre-aborted start"]
  O(["claudeQueryOptions builds the SDK options<br/>vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:316"])
  P5{"spec.model === undefined<br/>vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:328"}
  B03["B03 native model inherited"]
  P6{"spec.permissionMode === 'plan'<br/>vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:331"}
  B04["B04 ExitPlanMode disabled"]
  P7{"spec.permissionMode === 'bypassPermissions'<br/>vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:335"}
  B05["B05 dangerous skip allowed"]
  B06["B06 canUseTool denies"]
  P8{"env: { ...scrubbedParentEnv(), ...spec.env }<br/>vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:329"}
  B07["B07 explicit env wins"]
  E1 --> P1
  P1 -- "yes" --> B13
  P1 -- "no" --> P2
  P2 -- "unset" --> B14
  E2 --> P3
  P3 -- "yes" --> B01
  P3 -- "no" --> P4
  P4 -- "yes" --> B02
  P4 -- "no" --> O
  O --> P5
  O --> P6
  O --> P7
  O --> P8
  P5 -- "yes" --> B03
  P6 -- "yes" --> B04
  P7 -- "yes" --> B05
  P7 -- "no" --> B06
  P8 -- "always" --> B07
```

```mermaid
flowchart TD
  S(["officialQuery published<br/>vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:518"])
  P9{"message.subtype !== 'success'<br/>vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:207"}
  B08["B08 categorized error"]
  P10{"message.is_error || message.result.trim().length === 0<br/>vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:219"}
  B09["B09 invalid-result"]
  P11{"message.type === 'system' && message.subtype === 'permission_denied'<br/>vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:243"}
  B10["B10 denial diagnostic, run continues"]
  P12{"answer === undefined<br/>vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:251"}
  F(["attempt rejects"])
  P13{"processOutcome !== undefined && !receivedResult<br/>vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:543"}
  B11["B11 stage/category diagnosis"]
  P14{"parts.cancelled()<br/>vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:159"}
  P15{"parts.cancelled()<br/>vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:159"}
  B12["B12 aborted"]
  B15["B15 completed with exact text"]
  S --> P9
  P9 -- "yes" --> B08
  P9 -- "no" --> P10
  P10 -- "yes" --> B09
  P10 -- "no" --> P11
  P11 -- "yes" --> B10
  P11 -- "no" --> P12
  P12 -- "yes" --> B09
  P12 -- "no" --> P14
  F --> P13
  P13 -- "CLI exit before result" --> B11
  P13 -- "other rejection" --> P15
  P15 -- "yes" --> B12
  P15 -- "no" --> B11
  P14 -- "yes" --> B12
  P14 -- "no" --> B15
```

## Invariants and traps

- **Only strict success completes.** `subtype === 'success'` *and* `is_error` false *and* a non-blank `result` *and* normal iterator completion are all required (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:207`, `:219`, `:251`). Loosening any one of them silently changes the caller's `stopReason`, not just the message.
- **`permissionMode` is fixed per provider instance and every value must land in one of two arms.** A new member of `CLAUDE_CODE_PERMISSION_MODES` (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:44`) that is neither `'plan'` nor `'bypassPermissions'` falls into the unattended-denial callback (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:338`) — no schema error, just denied tools.
- **Cancellation is checked before the attempt outcome.** `settleRunResult` returns `aborted` without reading a queued result (`vendor/dsh-harness/packages/subagent/subagent/src/out-of-process.ts:154`–`159`); do not add an `await` on the child ahead of that check, or a cancelled run can settle as `completed`.
- **One diagnostic string wins.** Each capture overwrites `diagnostic` (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:417`); the failure diagnostic is *prepended* (`:419`), so the last permission notice survives and the earlier ones are lost.
- **Teardown order is close → terminate → wait.** `query.close()` is attempted before `child.terminate()`, and a throw from either is collected while the child is still terminated and awaited (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:281`–`291`). A teardown failure surfaces as `ClaudeCodeFailure` `stage: teardown` and rejects `dispose()`.
- **`textTask` concatenates blocks with no separator** (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:198`), so a multi-block task loses block boundaries by construction.
- **No local child Session exists.** `persistSession: false` (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:330`) and `inheritsParentContext = false` (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/index.ts:75`) are what keep product reasoning and stderr out of the parent Session.
- **`disposeGraceMs` becomes a timer**, so it is bounded by `MAX_TIMER_DELAY_MS` at load, not clamped at use (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/index.ts:136`).
- `settingSources` is deliberately omitted, so the child reads the host's own Claude settings (`vendor/dsh-harness/packages/subagent/subagent-claude-code/src/run.ts:325`–`376`) — not enforced by any test; nothing in this package filters those files.

## Verify

```
pnpm vitest run packages/subagent/subagent-claude-code/tests/subagent-claude-code.spec.ts
pnpm vitest run packages/subagent/subagent-claude-code/tests/real-product.spec.ts
pnpm vitest run --config vitest.e2e.config.ts packages/subagent/subagent-claude-code/tests/loader-composition.e2e.ts
pnpm run typecheck
```

`tests/real-deepseek.e2e.ts` is the keyed real-API case and self-skips without `DEEPSEEK_API_KEY`.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` (`tests/fixtures/loader/` is a Loader fixture, not a package root.)

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/subagent/subagent-claude-code`
<!-- study:end -->
