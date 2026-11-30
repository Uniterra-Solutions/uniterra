# hooks-codex (`@deepseek-ai/dsh-hooks-codex`)

<!-- study:begin -->
## Scope

A compatibility bridge: it loads one Codex `hooks.json` at plugin mount and registers five interception listeners, so an unmodified Codex command-hook config gates DeepSeek Harness agent runs. A caller gets, per event, one of: a rejected prompt, a denied tool call, a blocked tool result with feedback text, a forced extra step, or extra context messages attributed to `source: { kind: 'hooks-codex' }`; and for actions no hook touches, the untouched downstream decision. It runs only synchronous `command` hooks, maps only blocking outcomes (`deny`), and delegates execution, output parsing, matcher selection and the `deny > ask > allow` fold to `@deepseek-ai/dsh-hook-protocol` (`src/index.ts:30-41`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin mount | `ctx.plugin(HooksCodex, { configPath, model?, defaultTimeoutMs?, stderrSummaryMaxChars? })` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:86` |
| `SessionStart` | hook config under `"SessionStart"`, fired from `agent/created` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:187` |
| `UserPromptSubmit` | hook config under `"UserPromptSubmit"`, fired from `agent/pre-step` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:201` |
| `PreToolUse` | hook config under `"PreToolUse"`, fired from `tools/pre-execute` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:227` |
| `PostToolUse` | hook config under `"PostToolUse"`, fired from `tools/post-execute` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:236` |
| `Stop` | hook config under `"Stop"`, fired from `agent/turn-stopping` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:262` |
| exported `parseCodexConfig` | `parseCodexConfig(raw)` via `@deepseek-ai/dsh-hooks-codex/src/config.ts` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/config.ts:43` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | config unusable | mount warns, registers no listener at all; the agent then runs with every hook point inert (no `hook/invoked` event) | `} catch (error: unknown) {` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:99` | `configPath` points at a directory with no `hooks.json` | default of the load path; the thrower is `readFileSync(config.configPath, 'utf8')` at `:93`. A non-object top level takes the same route silently (`src/config.ts:48`) |
| `B02` | invalid summary cap | mount throws `hooks-codex: stderrSummaryMaxChars must be a positive integer`; the plugin never registers and no hooks exist | `if (!Number.isInteger(value) \|\| value < 1) {` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:81` | `stderrSummaryMaxChars: 0` | validated at `:89` *before* the config read, so `B01`'s early `return` cannot hide it |
| `B03` | hook point no-op | no hook process runs, no `hook/result` pair is logged, and `ctx.workingDirectory.ensure` is never called, so a missing session directory cannot fail the action | `if (groups.length === 0) return mergeHookOutputs([])` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:130` | config holds only `SessionStart`; a `Bash` call runs with no `PreToolUse` group | shared default for all five points; `ensure` is the first downstream call (`:132`) and this return skips it |
| `B04` | plain stdout becomes context | a hook's raw stdout is attached as `additionalContext` to the model; it is not emitted as prose or logged as an event of its own | `if (opts.plainStdoutAsContext === true && output.exitCode === 0` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:154` | `SessionStart` hook prints `resumed context` and exits 0 | still requires no structured context, non-empty stdout, and a first character other than `{` (`:155-156`); enabled only for `SessionStart` (`:189`) and `UserPromptSubmit` (`:209`); the promote happens after `runHook`, so the promoted text is what `hook/result` records (`:167`) |
| `B05` | SessionStart context injected | the model receives one user message per `additionalContext` string with `source: { kind: 'hooks-codex' }`, before the first turn | `if (context) agent.inject(context)` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:192` | the `resume` matcher hook from `tests/bridge.spec.ts` echoing text | default: empty `additionalContext` → no injection (`:191`); runs detached and is tracked on `createDetachedRuns` (`:195`), so context can miss the first request |
| `B06` | prompt rejected | the waterfall returns `{ kind: 'reject' }`: the prompt is dropped and the turn ends blocked with no model-visible message | `if (merged.decision === 'deny') {` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:212` | a `UserPromptSubmit` hook running `exit 2` | `deny` is folded by `mergeHookOutputs` (`hook-protocol/src/merge.ts:62`), so `block` and `exit 2` both land here; a `deny` wins over any downstream decision because `next()` is not called |
| `B07` | prompt delegated unchanged | the downstream `agent/pre-step` decision is returned untouched; the hook's context message is dropped | `if (!ours \|\| downstream.kind !== 'enter') return downstream` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:219` | hook emits only a `systemMessage`, or a later listener rejects after our hook ran | default of the prompt point; the other arm appends the hook message after `downstream.messages` (`:220-223`) |
| `B08` | tool denied | the call fails with `merged.reason` verbatim, else exactly `blocked by PreToolUse hook`; no `allow`/`ask` is honoured | `if (merged.decision === 'deny') return { kind: 'deny', reason: merged.reason ?? 'blocked by PreToolUse hook' }` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:231` | `{"matcher": "^Bash$", "hooks": [{"type": "command", "command": "exit 2"}]}` on a Bash call | matcher subject is the real `exec.name` (`:323`) |
| `B09` | tool proceeds | `next()` runs, so later `tools/pre-execute` listeners still decide and the tool executes normally | `return next()` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:232` | `PreToolUse` matcher `^Bash$` and a `Read` call | default of the tool-gate path |
| `B10` | tool result blocked | the post-execute waterfall returns `{ kind: 'block', feedback: [{ type: 'text', text: … }] }`, using `merged.reason` verbatim else exactly `blocked by PostToolUse hook`, plus `additionalContexts` when the hook also emitted context | `if (merged.decision === 'deny') {` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:241` | hook `exit 2` with `stderr` `no writes` | the only post-tool arm that terminates early; `next()` is skipped |
| `B11` | tool context folded | the downstream decision is returned with the hook context prepended to its `additionalContexts`, for both a downstream `block` and an `enter` | `if (downstream.kind === 'block') {` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:248` | hook prints `lint clean`, exit 0, on a `PostToolUse` Bash hook | both arms (`:248-249`, `:251-254`) build the identical `additionalContexts: prependContext(context, downstream.additionalContexts)`; context alone is not a veto, because `next()` already ran |
| `B12` | tool result unchanged | the downstream decision is returned as-is: a contextless post-tool hook changes nothing | `if (!context) return downstream` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:247` | `PostToolUse` hook exits 0 with empty stdout | default of the post-tool path; sits above `B11` in the same `if`/`else` on `context` |
| `B13` | stop forced to continue | one user message carrying `merged.reason` verbatim, else exactly `continue: blocked by Stop hook`, is steered into the session, so the machine runs another step | `if (merged.decision === 'deny') {` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:265` | a `Stop` hook running `exit 2` with empty `stderr` | `agent.steer` at `:270`; the payload always carries `stop_hook_active: false` (`:263`), so an unconditional blocking hook force-continues every step |
| `B14` | turn stops | no steering message is added and the turn ends normally | the absence of a `deny` folded outcome for `Stop` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:262` | `Stop` hook exits 0, or no `Stop` group exists | default of the `Stop` point; `merged.stop` / `continue: false` is not consulted at all (TODO at `:174`) |
| `B15` | invalid matcher rejects whole config | `parseCodexConfig` throws `SyntaxError('… on event "PreToolUse"')`; the mount `B01` catch swallows it, so **no** event's hooks register, including sibling valid events | `if (diagnostic !== undefined) throw new SyntaxError(`${diagnostic} on event ${JSON.stringify(event)}`)` | `vendor/dsh-harness/packages/experimental/hooks-codex/src/config.ts:79` | `{"PreToolUse": [{"matcher": "["}], "UserPromptSubmit": [{"command": "exit 2"}]}` — the prompt hook never runs | `matcherDiagnostic` is the shared validator (`hook-protocol/src/matcher.ts:37`); contrast `B01` where a malformed group is skipped, not thrown |

## Selection paths

```mermaid
flowchart TD
  M(["mount `@deepseek-ai/dsh-hooks-codex`<br/>vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:86"]) --> V{"`if (!Number.isInteger(value) || value < 1) {`<br/>vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:81"}
  V -- "yes" --> B02["B02 invalid summary cap: mount throws"]
  V -- "no" --> L{"`} catch (error: unknown) {`<br/>vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:99"}
  L -- "readFileSync / JSON.parse / parseCodexConfig throws" --> B01["B01 config unusable: no hooks"]
  L -- "parseCodexConfig throws SyntaxError" --> B15["B15 invalid matcher rejects whole config"]
  L -- "parsed" --> S(["five listeners bound<br/>vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:187"])
  S --> G{"`if (groups.length === 0) return mergeHookOutputs([])`<br/>vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:130"}
  G -- "no group" --> B03["B03 hook point no-op"]
  G -- "SessionStart group" --> Q1{"`if (opts.plainStdoutAsContext === true && output.exitCode === 0`<br/>vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:154"}
  Q1 -- "yes" --> B04["B04 plain stdout becomes context"]
  Q1 -- "no" --> Q2{"`if (context) agent.inject(context)`<br/>vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:192"}
  Q2 -- "yes" --> B05["B05 SessionStart context injected"]
  Q2 -- "no" --> R1["no injection; session starts bare"]
  G -- "UserPromptSubmit group" --> Q3{"`if (merged.decision === 'deny') {`<br/>vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:212"}
  Q3 -- "yes" --> B06["B06 prompt rejected"]
  Q3 -- "no" --> B07["B07 prompt delegated unchanged"]
  G -- "PreToolUse group" --> Q4{"`if (merged.decision === 'deny') return { kind: 'deny', reason: merged.reason ?? 'blocked by PreToolUse hook' }`<br/>vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:231"}
  Q4 -- "yes" --> B08["B08 tool denied"]
  Q4 -- "no" --> B09["B09 tool proceeds via next()"]
  G -- "PostToolUse group" --> Q5{"`if (merged.decision === 'deny') {`<br/>vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:241"}
  Q5 -- "yes" --> B10["B10 tool result blocked with feedback"]
  Q5 -- "no" --> Q6{"`if (!context) return downstream`<br/>vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:247"}
  Q6 -- "yes" --> B12["B12 tool result unchanged"]
  Q6 -- "no" --> B11["B11 tool context folded onto downstream"]
  G -- "Stop group" --> Q7{"`if (merged.decision === 'deny') {`<br/>vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:265"}
  Q7 -- "yes" --> B13["B13 stop forced to continue"]
  Q7 -- "no" --> B14["B14 turn stops"]
```

## Invariants and traps

- **The prompt and tool payloads carry the real tool name** — `tool_name: exec.name` is what the matcher subject tests, so a hardcoded constant would make every config matcher silently never fire; the comment at `vendor/dsh-harness/packages/experimental/hooks-codex/src/index.ts:319-323` states this and `:323` enforces it.
- **Hook stdin has no trailing newline** — `trailingNewline: false` (`src/index.ts:148`), because a hook that counts lines or `read`s a fixed number of bytes behaves differently otherwise.
- **Hook cwd is the Session directory, and payload `cwd` matches it** — `payload: { ...payload, cwd: workdir ?? process.cwd() }` (`src/index.ts:144`) with `cwd: workdir` at `:146`; `workdir` is `undefined` when no agent is supplied (`:132`), so a detached or agentless point falls back to `process.cwd()`.
- **`B03` short-circuit protects directory recovery** — because `ctx.workingDirectory.ensure` is called only after a non-empty group list (`src/index.ts:130` → `:132`), an unmatched hook never rejects on a missing session directory; `tests/bridge.spec.ts:73` asserts `ensure` is not called.
- **Handler ids come from a module-level counter** — `let handlerCounter = 0` (`src/index.ts:72`) and `codex:${point}:${++handlerCounter}` (`:74`), so ids keep increasing across plugin instances and across disposed fibers; nothing keys off them beyond logging.
- **Dispose must abort the detached `SessionStart` run** — `ctx.effect(() => () => detached.drain(), …)` (`:110`) plus `detached.track(run)` (`:195`); a `SessionStart` hook still sleeping is reaped before disposal resolves (`tests/bridge.spec.ts:265-299`).
- **`continue: false` is recorded but never enforced** — `merged.stop` is unused, the only mention being the TODO at `src/index.ts:174`; so a hook asking to halt does not halt.
- **`stop_hook_active` is always `false` and `last_assistant_message` always `null`** (`src/index.ts:263`), so a self-limiting `Stop` hook cannot see it is already continuing.
- **`transcript_path` is always `null`** (`src/index.ts:296`) and every payload reports the statically configured `model` (`:104`) with `permission_mode: 'default'` (`:300`), not runtime values.
- **A relative `configPath` resolves against the process launch cwd** — `readFileSync(config.configPath, …)` runs once at mount (`:93`); there is no per-session discovery (TODO at `:52-55`).
- **`timeout` wins over the `timeoutSec` alias** when both are numbers (`src/config.ts:70-71`), and the value is passed through unchanged as `timeoutSec` (`:72`).
- **Excluded, because logging-only:** a skipped non-`command` hook (`src/config.ts:65`), an `async: true` hook (`src/config.ts:67`) and a `systemMessage` (`src/index.ts:163-165`) surface only as warnings; the caller's observable is "that hook did not run", which `B03` already states.
- **Excluded, because no caller-visible difference:** the `{ hooks: … }` wrapper and the bare event map parse identically (`src/config.ts:47`), and events outside `CODEX_EVENTS` (`:11`, `:50`) are dropped with no row of their own — the drop is exactly `B03`.
- **Excluded, because unobservable:** `handlerCounter` increments, `JSON.stringify` in the `SyntaxError` message (`src/config.ts:79`), and the per-hook pairing order of `hook/invoked` / `hook/result` (`src/index.ts:138`, `:167`).

## Verify

```
pnpm vitest run packages/experimental/hooks-codex/tests/config.spec.ts   # parser rows only, no ctx
pnpm vitest run packages/experimental/hooks-codex/tests/bridge.spec.ts   # real loop, mock model, all five points
```

## Nested package roots

None — this directory is a leaf; `src/index.ts` and `src/config.ts` are the whole implementation, and the shared execution/parsing lives in the sibling package `packages/experimental/hook-protocol/`, not below this directory.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: naming `vendor/dsh-harness/packages/experimental/hooks-codex`; `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/hooks-codex`
<!-- study:end -->
