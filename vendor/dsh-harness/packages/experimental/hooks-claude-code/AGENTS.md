# hooks-claude-code

<!-- study:begin -->
## Scope

A bridge plugin that makes an unmodified Claude Code `hooks.json` (or a settings file whose `hooks` key holds it) fire on the harness's own interception seams. Callers get: a hook process spawned at the matching moment with a Claude Code-shaped JSON payload on stdin, and the hook's exit code / JSON decision mapped onto that seam's decision (`reject` a prompt, `deny`/`ask` a tool, block a tool result, force another turn after Stop, prepend `additionalContext` as a user message). It owns the Claude payload fields, the `CLAUDE_PROJECT_DIR`/`CLAUDE_PLUGIN_ROOT` substitution, and the decision mapping; matcher selection, process execution, output decoding, merging, and the `hook/invoked`+`hook/result` session events live in `@deepseek-ai/dsh-hook-protocol`. `updatedInput`, `systemMessage`, and `{"continue": false}` are accepted and dropped, not honored.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin `apply` | `ctx.plugin(HooksClaude, { configPath, pluginRoot?, projectDir?, defaultTimeoutMs?, stderrSummaryMaxChars? })` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:101` |
| `SessionStart` hook point | event `agent/created` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:208` |
| `UserPromptSubmit` hook point | waterfall `agent/pre-step` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:224` |
| `PreToolUse` hook point | waterfall `tools/pre-execute` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:243` |
| `PostToolUse` hook point | waterfall `tools/post-execute` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:252` |
| `Stop` hook point | event `agent/turn-stopping` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:275` |
| `SubagentStart` hook point | event `subagent/start` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:286` |
| `SubagentStop` hook point | event `subagent/end` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:296` |
| Exported config parser | `import { parseClaudeCodeConfig, substituteCommand } from '@deepseek-ai/dsh-hooks-claude-code/src/config.ts'` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:78` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | unloadable config | nothing registers: no hook ever fires for any of the seven points, the plugin stays mounted as a no-op | `} catch (error: unknown) {` — one warn, then `return` before any `ctx.on` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:118` | `configPath` pointing at a file with a trailing comma ⇒ JSON.parse throws | the default path of `apply` when anything below throws; `configPath` is required, `z.string().required()` |
| `B02` | unsupported event key | hooks filed under it are ignored before their groups are parsed, so the rest of the file registers normally | `if (!Array.isArray(rawGroups)) continue` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:88` | `{"Notification": [{"hooks":[{"type":"command","command":"afplay x"}]}]}` | only the seven names in `CLAUDE_EVENTS` are iterated (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:11`); 23 Claude Code events are unsupported (README `Known Limitations`) |
| `B03` | non-command hook type | that handler never runs; the group's remaining command hooks still do | `if (type !== 'command') {` — default is `'command'` when absent (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:97`) | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:98` | `{"type":"http","url":"http://localhost:3000/hook"}` | `http`/`mcp_tool`/`prompt`/`agent` land in `skipped` and produce one warn each (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:116`) |
| `B04` | invalid matcher pattern | the whole config is rejected: a `SyntaxError` escaping the parser reaches B01, so *no* event registers, not just the bad group | `if (diagnostic !== undefined)` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:113` | `{"matcher":"Edit(","hooks":[…]}` on `PreToolUse` disables the file's `Stop` and `SessionStart` hooks too | cross: `@deepseek-ai/dsh-hook-protocol` `matcherDiagnostic` (`vendor/dsh-harness/packages/experimental/hook-protocol/src/matcher.ts:37`); claude-code literal patterns (`Word\|Word`) are exempt from regex compilation |
| `B05` | settings wrapper vs bare map | both accepted: `{"hooks":{…}}` is unwrapped, a bare event map is used as-is | `const hooksMap = root ? asObject(root.hooks) ?? root : undefined` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:83` | `.claude/settings.json` with a `hooks` key and a plain `hooks.json` behave identically | a non-object root (`[]`, `"x"`) yields `hooksMap === undefined` and registers nothing without a warn (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:84`) |
| `B06` | matcher discarded | hooks under `UserPromptSubmit`/`Stop` register with no matcher and therefore fire on every prompt and every turn; a configured `matcher` has no effect | `const matcher = event === 'UserPromptSubmit' \|\| event === 'Stop'` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:109` | `{"matcher":"Bash","hooks":[…]}` under `UserPromptSubmit` still runs for a prompt with no tool use | those events also pass `''` as the match query at their call sites (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:227`, `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:276`) |
| `B07` | no group matches | the point returns a neutral outcome: no hook process is spawned, the seam's decision is unchanged, `next()` proceeds | `if (groups.length === 0) return mergeHookOutputs([])` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:149` | `PreToolUse` config matching only `Bash`, with the agent calling `Read` | the default path of all seven entry points; `mergeHookOutputs([])` is `decision:'none'` with empty context (`vendor/dsh-harness/packages/experimental/hook-protocol/src/merge.ts:62`) |
| `B08` | SessionStart injects context | the hook's JSON `additionalContext` becomes a `{kind:'hooks-claude-code'}` user message injected into the new session and reaches the model | `if (context) agent.inject(context)` — `context` is `undefined` unless the merged `additionalContext` is non-empty | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:213` | `SessionStart` hook printing `{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"repo uses pnpm"}}` | empty-context gate at `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:198`; the hook runs detached, so context can miss the first request (README) |
| `B09` | prompt denied | the turn is rejected with `{kind:'reject'}`: the model never sees the prompt, no step runs | `if (merged.decision === 'deny') {` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:228` | `UserPromptSubmit` hook exiting `2` on a prompt containing a secret | default (no deny): `next()` is awaited so later listeners still rewrite/reject (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:233`) |
| `B10` | prompt context dropped | when our hook added context but the downstream decision is not `enter`, the returned decision is downstream's unchanged: the hook's context does not reach the model | `if (!ours \|\| downstream.kind !== 'enter') return downstream` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:235` | a later `agent/pre-step` listener rejecting while the `UserPromptSubmit` hook emitted `additionalContext` | context is appended, not prepended, on the enter path (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:238`) |
| `B11` | pre-tool deny | the tool call does not execute; the model receives `{kind:'deny', reason}` with the hook's reason or `'blocked by PreToolUse hook'` | `if (merged.decision === 'deny') return { kind: 'deny', reason: merged.reason ?? 'blocked by PreToolUse hook' }` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:246` | `PreToolUse` matcher `Bash` denying `rm -rf /` | default: `return next()` (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:248`); matcher subject is the tool name |
| `B12` | pre-tool ask | the call pauses for confirmation with the hook's `reason` when present | `if (merged.decision === 'ask')` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:247` | hook emitting `{"hookSpecificOutput":{"permissionDecision":"ask","permissionDecisionReason":"touches prod"}}` | checked after deny, so a point that emits both denies (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:246` evaluated first) |
| `B13` | post-tool blocked | the tool result is replaced by `{kind:'block', feedback:[{type:'text', text: reason}]}`, carrying our `additionalContexts` when any | `if (merged.decision === 'deny') {` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:256` | `PostToolUse` hook flagging `pnpm test` failing with exit `2` | default: `next()` then our context prepended to whatever downstream returned (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:261`–`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:269`); `tool_response` is flattened text (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:347`) |
| `B14` | Stop hook blocks | another step is forced: the hook's reason is steered as a user message into the session and the loop continues | `if (merged.decision === 'deny') {` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:277` | `Stop` hook exiting `2` while the working tree is dirty | default: no steer, the turn stops; `stop_hook_active` is always `false` (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:350`) and there is no consecutive-block cap (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:274`), so an unconditional blocker loops |
| `B15` | subagent type fixed | the matcher subject for both subagent events is always `general-purpose`, so `agent_type`-specific matchers never fire; start may inject context into a live child, stop only observes | `const SUBAGENT_TYPE = 'general-purpose'` | `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:311` | `{"matcher":"code-reviewer","hooks":[…]}` under `SubagentStart` never runs; `"*"` does | passed as `matchQuery` at `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:289` and `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:300`; stop payload reuses the child's session id, not the parent's |

Excluded, because no caller-visible choice differs: `if (messages.length === 0) return next()` (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:225` — an empty pre-step has no prompt text, same outcome as B07); `if (!group \|\| !Array.isArray(group.hooks)) continue`, `if (!hook) continue`, `if (typeof hook.command !== 'string') continue` (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:92`, `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:96`, `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:102` — malformed input yields no runnable hook, which is B02/B07); `if (output.updatedInput !== undefined)` and `if (output.systemMessage !== undefined)` (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:180`, `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:183` — warn-only, the model-visible value never changes); `if (session && opts.turn !== undefined)` (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:162`, `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:186` — selects whether the `hook/invoked`/`hook/result` pair is logged).

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(@deepseek-ai/dsh-hooks-claude-code, {configPath})"])
  P05{"const hooksMap = root ? asObject(root.hooks) ?? root : undefined<br/>vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:83"}
  P02{"if (!Array.isArray(rawGroups)) continue<br/>vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:88"}
  P03{"if (type !== 'command') {<br/>vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:98"}
  P06{"const matcher = event === 'UserPromptSubmit' || event === 'Stop'<br/>vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:109"}
  P04{"if (diagnostic !== undefined)<br/>vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:113"}
  P01{"} catch (error: unknown) {<br/>vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:118"}
  B05["B05 settings wrapper vs bare map"]
  B02["B02 unsupported event ignored"]
  B03["B03 non-command hook skipped"]
  B06["B06 UserPromptSubmit/Stop matcher discarded"]
  B04["B04 invalid matcher rejects whole config"]
  B01["B01 nothing registered"]
  E2(["a hook point fires → runPoint(point, matchQuery, …)"])
  E1 --> P05
  P05 -- "root.hooks is an object" --> B05
  P05 -- "no hooks key" --> P02
  P02 -- "event value not an array" --> B02
  P02 -- "array of groups" --> P03
  P03 -- "type !== 'command'" --> B03
  P03 -- "type is command" --> P06
  P06 -- "UserPromptSubmit or Stop" --> B06
  P06 -- "other event" --> P04
  P04 -- "diagnostic defined" --> B04
  P04 -- "matcher valid" --> E2
  B04 -- "SyntaxError reaches apply" --> P01
  P01 -- "caught" --> B01
```

```mermaid
flowchart TD
  E3(["registered point maps the merged outcome"])
  P07{"if (groups.length === 0) return mergeHookOutputs([])<br/>vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:149"}
  P08{"if (context) agent.inject(context)<br/>vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:213"}
  P09{"if (merged.decision === 'deny') {<br/>vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:228"}
  P10{"if (!ours || downstream.kind !== 'enter') return downstream<br/>vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:235"}
  P11{"if (merged.decision === 'deny') return { kind: 'deny'<br/>vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:246"}
  P12{"if (merged.decision === 'ask') return { kind: 'ask'<br/>vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:247"}
  P13{"if (merged.decision === 'deny') {<br/>vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:256"}
  P14{"if (merged.decision === 'deny') {<br/>vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:277"}
  P15{"const SUBAGENT_TYPE = 'general-purpose'<br/>vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:311"}
  B07["B07 no group matches — seam unchanged"]
  B08["B08 SessionStart injects context"]
  B09["B09 prompt rejected"]
  B10["B10 hook context dropped"]
  B11["B11 pre-tool deny"]
  B12["B12 pre-tool ask"]
  B13["B13 post-tool blocked"]
  B14["B14 Stop forces continuation"]
  B15["B15 subagent agent_type fixed"]
  E3 --> P07
  P07 -- "no matched group" --> B07
  P07 -- "groups selected" --> P08
  E3 --> P09
  E3 --> P11
  E3 --> P13
  E3 --> P14
  E3 --> P15
  P08 -- "context present" --> B08
  P09 -- "deny" --> B09
  P09 -- "not deny" --> P10
  P10 -- "downstream not enter" --> B10
  P11 -- "deny" --> B11
  P11 -- "not deny" --> P12
  P12 -- "ask" --> B12
  P13 -- "deny" --> B13
  P14 -- "deny" --> B14
  P15 -- "always" --> B15
```

## Invariants and traps

- Config is read once at `apply` time and one `configPath` governs the whole process; a relative path resolves against the process launch cwd, so there is no per-session project-local discovery and a config edit needs a plugin remount — `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:53`, TODO at `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:55`.
- `assertPositiveInteger('stderrSummaryMaxChars', …)` runs *before* the config read, so a bad cap throws out of `apply` instead of being hidden by B01's early return — `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:104`.
- Hooks inside a point run serially in config order and are not deduplicated, unlike Claude Code's parallel, deduplicated handlers — `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:158`–`159`.
- Only points that pass `opts.turn` write a `hook/invoked`/`hook/result` pair; `SessionStart`, `SubagentStart`, and `SubagentStop` pass none, so those hooks leave no session record (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:210`, `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:289`, `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:300`).
- A child `Agent` is retained in `subagentChildren` at `subagent/start` and released only by the paired `subagent/end`; disabling the plugin drains detached runs first — `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:130`, `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:288`, `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:298`, `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:131`.
- `CLAUDE_PROJECT_DIR` is exported to every hook process and defaults to the session workspace the hook runs in; an explicit `config.projectDir` wins for both the substitution and the env var — `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:156`.
- `updatedInput` and `systemMessage` are warn-and-ignore: the tool arguments and the model-visible stream are unchanged even when a hook asks — `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:181`, `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:184`; `merged.stop` (`{"continue": false}`) has no run-level halt — `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:194`.
- `stop_hook_active` is hard-coded `false` in both the Stop and SubagentStop payloads, so a hook cannot tell it is already in a forced continuation — `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:350`, `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:363`.
- `transcript_path` is always the empty string: the persistence seam exposes no artifact path, so hooks that read it see `''` — `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:332`.
- `SessionStart` runs detached (`detached.track(run)` then `await run`), so its injected context can miss the request already in flight — `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:218`.
- A page of the bridge's behavior is a deliberate omission, not an accident: `allow` does not pre-approve, `defer` is unsupported, `PreToolUse` `additionalContext` is ignored — not enforced in code; recorded in README `Known Limitations`.

## Verify

```
pnpm vitest run packages/experimental/hooks-claude-code/tests/bridge.spec.ts
pnpm vitest run packages/experimental/hooks-claude-code/tests
pnpm run build:check
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. Its shared execution and merging live in the sibling package `vendor/dsh-harness/packages/experimental/hook-protocol` (own entry points, own branch inventory).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/hooks-claude-code`
<!-- study:end -->
