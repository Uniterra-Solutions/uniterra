# @deepseek-ai/dsh-hook-protocol

<!-- study:begin -->
## Scope

The dialect-neutral hook rules behind the two bridge plugins: given a configured
`hooks.json` group and a hook point, an importer can select the groups that match the point's subject,
run their command hooks through the `dsh-shell` executor, decode the process outcome, fold every matched
hook into one most-restrictive decision, and record the durable `hook/*` event pair. Nothing here reads a
config file, builds a dialect payload, or maps a decision onto an extension point — the bridges
(`hooks-claude-code`, `hooks-codex`) own those, and a native Cordis plugin gets none of this protocol.
Every failure mode degrades to a contained outcome instead of throwing, so a hook can never crash the
calling turn; the observable contract is therefore "what the caller gets" rather than "what was thrown".

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `parseHookOutput` | `parseHookOutput(exitCode, stdout, stderr, expectedEventName?)` → `HookOutput` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:59` |
| `runHook` | `await runHook(bash, hook, options, now)` → `{ output, durationMs }` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/runner.ts:67` |
| `matchesMatcher` | `matchesMatcher(matcher, query, mode)` → `boolean` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/matcher.ts:57` |
| `selectHookGroups` | `selectHookGroups(groups, query, mode)` → `MatcherGroup[]` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/matcher.ts:74` |
| `matcherDiagnostic` | `matcherDiagnostic(matcher, mode)` → `string \| undefined` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/matcher.ts:37` |
| `mergeHookOutputs` | `mergeHookOutputs(outputs)` → `MergedHookOutcome` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/merge.ts:62` |
| `appendHookInvoked` | `appendHookInvoked(session, {turn, point, dialect, handlerId, matcher?})` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/events.ts:75` |
| `appendHookResult` | `appendHookResult(session, {turn, point, handlerId, output, stderrSummaryMaxChars, durationMs})` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/events.ts:92` |
| `summarizeStderr` | `summarizeStderr(stderr, maxChars)` → `string \| undefined` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/events.ts:64` |
| `createDetachedRuns` | `createDetachedRuns()` → `{ signal, track, drain }` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/detached.ts:43` |
| `DEFAULT_HOOK_TIMEOUT_MS` | `600_000` ms — the reference default a bridge passes as `defaultTimeoutMs` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/runner.ts:20` |
| `DEFAULT_STDERR_SUMMARY_MAX_CHARS` | `500` — the reference default for `stderrSummaryMaxChars` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/events.ts:53` |
| `HookOutput` (plus `CommandHook`, `MatcherGroup`, `MatcherMode`, `HookDialect`) | type-only imports | `vendor/dsh-harness/packages/experimental/hook-protocol/src/types.ts:89` |
| `hook/invoked` event (declaration merge) | `session.append('hook/invoked', …)` via `appendHookInvoked` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/types.ts:19` |
| `hook/result` event (declaration merge) | `session.append('hook/result', …)` via `appendHookResult` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/types.ts:31` |

`appendHookInvoked` and the two `DEFAULT_*` constants have no decision row: the append is unconditional
(only the optional `matcher` spread is conditional, `vendor/dsh-harness/packages/experimental/hook-protocol/src/events.ts:81`) and the constants are values.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | exit-2 block | `decision` becomes `'block'`; `reason` is the trimmed stderr when non-blank, absent when blank | `if (exitCode === BLOCKING_EXIT_CODE) {` — `BLOCKING_EXIT_CODE = 2` (`vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:11`) | `vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:66` | `parseHookOutput(2, '', 'this command is not allowed')` | exit 2 suppresses structured stdout: the JSON arm is gated on `exitCode === 0` |
| `B02` | exit-0 structured | `continue`, `stopReason`, `systemMessage`, `decision`, `reason`, `hookEventName`, `additionalContext`, `updatedInput` filled in; unknown fields ignored | `if (parsed) applyStructured(output, parsed, expectedEventName)` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:84` | `parseHookOutput(0, '{"continue":false,"stopReason":"halt"}', '')` | only attempted when stdout starts with `{` |
| `B03` | exit-0 plain stdout (default of exit 0) | no structured field set; trimmed stdout stays verbatim in `stdout` for the bridge to render | `if (trimmedOut.startsWith('{')) {` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:75` | exit 0 with stdout `done` — or `{not json`, which `JSON.parse` rejects at `vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:79` | lenient by design: malformed JSON is not an error; `parsed` stays `undefined` |
| `B04` | non-blocking exit (default) | `decision` stays unset, `exitCode`/`stderr`/`stdout` recorded, the turn proceeds | `if (exitCode === 0) {` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:72` | `parseHookOutput(1, '', 'some warning')`, and `parseHookOutput(undefined, '', 'spawn failed')` | default: neither this guard nor the exit-2 guard holds |
| `B05` | event discriminator guard | event-scoped fields (`permissionDecision`, its reason, `additionalContext`, `updatedInput`) discarded; the claimed `hookEventName` is still recorded for the log | `if (expectedEventName !== undefined && eventName !== expectedEventName) {` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:122` | `parseHookOutput(0, '{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"x"}}', '', 'PreToolUse')` → no `additionalContext` | a block that omits `hookEventName` is discarded too; omit `expectedEventName` to disable the guard |
| `B06` | decision-channel precedence | `permissionDecision` overwrites the legacy top-level `decision`; top-level alone can only ever yield `approve`/`block` | `if (permission !== undefined) output.decision = permission` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:126` | `{"decision":"block","hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow"}}` with `expectedEventName='PreToolUse'` → `decision: 'allow'` | allowlist at `vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:39` `value === 'approve' \|\| value === 'block'`, so `{"decision":"deny"}` yields no decision; `permissionDecisionReason` likewise overrides `reason` at `vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:128` |
| `B07` | match-all matcher | the group's hooks run for every subject, in either dialect | `if (isMatchAll(matcher)) return true` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/matcher.ts:58` | `matchesMatcher('*', 'Bash', 'codex')` → `true` | sentinels are `undefined`, `''`, `'*'` (`vendor/dsh-harness/packages/experimental/hook-protocol/src/matcher.ts:14`); the default path of matching |
| `B08` | claude literal alternation | pipe-separated alternatives exact-match; no substring (`Bash` does not select `BashOutput`) | `if (mode === 'claude-code' && CLAUDE_LITERAL.test(pattern)) {` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/matcher.ts:61` | `matchesMatcher('Edit\|Write', 'Read', 'claude-code')` → `false` | charset `/^[A-Za-z0-9_\|]+$/` at `vendor/dsh-harness/packages/experimental/hook-protocol/src/matcher.ts:18`; split-then-`includes` at `vendor/dsh-harness/packages/experimental/hook-protocol/src/matcher.ts:62` |
| `B09` | regex path | unanchored regex (Codex always, Claude for non-word patterns); an invalid pattern is a non-match, never a throw | `return compileRegex(pattern)?.test(query) ?? false` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/matcher.ts:64` | `matchesMatcher('Bash', 'BashOutput', 'codex')` → `true`; `matchesMatcher('(', 'x', 'claude-code')` → `false` | `compileRegex` swallows the syntax error and returns `undefined` (`vendor/dsh-harness/packages/experimental/hook-protocol/src/matcher.ts:27`) |
| `B10` | group selection | ordered subset retaining the original group references; groups with zero hooks dropped; an absent hook point yields `[]` | `(groups ?? []).filter(group => group.hooks.length > 0 && matchesMatcher(group.matcher, query, mode))` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/matcher.ts:79` | `selectHookGroups(undefined, 'Bash', 'codex')` → `[]` | cross: a bridge short-circuits the whole point to `mergeHookOutputs([])` on an empty result (`vendor/dsh-harness/packages/experimental/hooks-claude-code/src/index.ts:149`) |
| `B11` | matcher diagnostic | invalid pattern returns `invalid <mode> regex matcher "<pattern>"`; match-all or compilable returns `undefined` and the group is accepted | `compileRegex(pattern) === undefined` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/matcher.ts:41` | `matcherDiagnostic('[', 'codex')` → ``invalid codex regex matcher "["`` | cross: config parsers call it before use (`vendor/dsh-harness/packages/experimental/hooks-codex/src/config.ts:78`, `vendor/dsh-harness/packages/experimental/hooks-claude-code/src/config.ts:112`) |
| `B12` | timeout selection | per-hook `timeoutSec` (wire unit: SECONDS) × 1000, else the injected `defaultTimeoutMs` (reference `600_000`) | `const timeoutMs = hook.timeoutSec !== undefined ? hook.timeoutSec * 1000 : options.defaultTimeoutMs` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/runner.ts:74` | `{ command: 'slow.sh', timeoutSec: 5 }` → 5000 ms, not 5 ms | the bridge owns the default and passes it in; a unit mix-up is silent |
| `B13` | infrastructure rejection | resolves with `output.exitCode: undefined` and the error message as `stderr`; the run does not throw | `} catch (error: unknown) {` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/runner.ts:96` | executor rejects with `missing shell` → `{ exitCode: undefined, stderr: 'missing shell' }`, non-blocking | a signal death maps `exitCode: null` → `undefined` at `vendor/dsh-harness/packages/experimental/hook-protocol/src/runner.ts:91` |
| `B14` | most-restrictive merge | one `decision` for the whole point (`deny` > `ask` > `allow` > `none`); `reason` only from the winning rank, joined with a blank line; `stop` sticky at the first `continue:false`; context arrays in hook order | `if (r > maxRank) maxRank = r` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/merge.ts:73` | `mergeHookOutputs([{decision:'allow'}, {decision:'block', reason:'no'}])` → `decision:'deny'`, `reason:'no'` | rank map `vendor/dsh-harness/packages/experimental/hook-protocol/src/merge.ts:37`; reason filter `(r === 3 \|\| r === 2)` `vendor/dsh-harness/packages/experimental/hook-protocol/src/merge.ts:74`; first-stop guard `if (out.continue === false && !stop) {` `vendor/dsh-harness/packages/experimental/hook-protocol/src/merge.ts:79`; empty list → `none` |
| `B15` | durable result record | `hook/result` appended with `decision` derived as the parsed decision, else `stop` for `continue:false`, else `pass`; `exitCode` omitted when undefined; `stderrSummary` trimmed and capped with `…` | `decision: output.decision ?? (output.continue === false ? 'stop' : 'pass')` | `vendor/dsh-harness/packages/experimental/hook-protocol/src/events.ts:99` | `{ output: { exitCode: undefined, continue: false }, … }` → `decision:'stop'`, no `exitCode` field | cap rule at `vendor/dsh-harness/packages/experimental/hook-protocol/src/events.ts:67` (`summarizeStderr`), reference `500`; pairs with `appendHookInvoked` by `handlerId` |

Excluded, because the outcome does not differ for the caller: `appendHookInvoked` appends
unconditionally (only `matcher` is conditional, `vendor/dsh-harness/packages/experimental/hook-protocol/src/events.ts:81`); `createDetachedRuns.drain()` is an
unconditional `controller.abort` plus a loop-exit check `while (inflight.size > 0)` (`vendor/dsh-harness/packages/experimental/hook-protocol/src/detached.ts:57`);
`summarizeStderr` is folded into `B15`'s cap note; the per-field `typeof` readers in `codec.ts:14-30` are
guards on already-parsed JSON, not branches the bridge can observe.

## Selection paths

Graph labels abbreviate the unit prefix `vendor/dsh-harness/packages/experimental/hook-protocol/`, so
`src/codec.ts:66` in a node means `vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:66`.

```mermaid
flowchart TD
  PKG(["@deepseek-ai/dsh-hook-protocol — vendor/dsh-harness/packages/experimental/hook-protocol/src/index.ts:16"])

  PKG --> CODEC([parseHookOutput<br/>src/codec.ts:59])
  CODEC --> C1{"if (exitCode === BLOCKING_EXIT_CODE)<br/>src/codec.ts:66"}
  C1 -- "no" --> C2{"if (exitCode === 0)<br/>src/codec.ts:72"}
  C1 -- "yes" --> B01["B01 exit-2 block<br/>src/codec.ts:66"]
  C2 -- "no" --> B04["B04 non-blocking exit (default)<br/>src/codec.ts:72"]
  C2 -- "yes" --> C3{"if (trimmedOut.startsWith('{'))<br/>src/codec.ts:75"}
  C3 -- "no" --> B03["B03 exit-0 plain stdout (default)<br/>src/codec.ts:75"]
  C3 -- "yes" --> C4{"if (parsed)<br/>src/codec.ts:84"}
  C4 -- "no" --> B03
  C4 -- "yes" --> C5{"if (expectedEventName !== undefined && eventName !== expectedEventName)<br/>src/codec.ts:122"}
  C5 -- "yes" --> B05["B05 event discriminator guard<br/>src/codec.ts:122"]
  C5 -- "no" --> C6{"if (permission !== undefined)<br/>src/codec.ts:126"}
  C6 -- "yes" --> B06["B06 decision-channel precedence<br/>src/codec.ts:126"]
  C6 -- "no" --> B02["B02 exit-0 structured<br/>src/codec.ts:84"]

  PKG --> MATCH([matchesMatcher<br/>src/matcher.ts:57])
  MATCH --> M1{"if (isMatchAll(matcher)) return true<br/>src/matcher.ts:58"}
  M1 -- "yes" --> B07["B07 match-all matcher<br/>src/matcher.ts:58"]
  M1 -- "no" --> M2{"if (mode === 'claude-code' && CLAUDE_LITERAL.test(pattern))<br/>src/matcher.ts:61"}
  M2 -- "yes" --> B08["B08 claude literal alternation<br/>src/matcher.ts:61"]
  M2 -- "no" --> B09["B09 regex path<br/>src/matcher.ts:64"]

  PKG --> SEL([selectHookGroups<br/>src/matcher.ts:74])
  SEL --> S1{"(groups ?? []).filter(group => group.hooks.length > 0 && matchesMatcher(...))<br/>src/matcher.ts:79"}
  S1 --> B10["B10 group selection<br/>src/matcher.ts:79"]

  PKG --> DIAG([matcherDiagnostic<br/>src/matcher.ts:37])
  DIAG --> D1{"compileRegex(pattern) === undefined<br/>src/matcher.ts:41"}
  D1 --> B11["B11 matcher diagnostic<br/>src/matcher.ts:41"]

  PKG --> RUN([runHook<br/>src/runner.ts:67])
  RUN --> R1{"catch (error: unknown)<br/>src/runner.ts:96"}
  R1 -- "yes" --> B13["B13 infrastructure rejection<br/>src/runner.ts:96"]
  R1 -- "no" --> R2{"hook.timeoutSec !== undefined<br/>src/runner.ts:74"}
  R2 --> B12["B12 timeout selection<br/>src/runner.ts:74"]

  PKG --> MERGE([mergeHookOutputs<br/>src/merge.ts:62])
  MERGE --> G1{"if (r > maxRank) maxRank = r<br/>src/merge.ts:73"}
  G1 --> B14["B14 most-restrictive merge<br/>src/merge.ts:73"]

  PKG --> EVT([appendHookResult<br/>src/events.ts:92])
  EVT --> V1{"output.decision ?? (output.continue === false ? 'stop' : 'pass')<br/>src/events.ts:99"}
  V1 --> B15["B15 durable result record<br/>src/events.ts:99"]
```

## Invariants and traps

- **Exit 2 beats structured stdout.** The JSON arm is inside `if (exitCode === 0)`, so a hook that both
  exits 2 and prints JSON blocks with stderr as the reason and discards every structured field — enforced at
  `vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:72`.
- **The legacy decision channel cannot deny.** Top-level `decision` is filtered to `approve`/`block`; only
  `hookSpecificOutput.permissionDecision` can produce `allow`/`deny`/`ask`, and it wins over the top-level
  value — `vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:39` and `vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:126`. A bridge that emits `{"decision":"deny"}` gets no
  decision at all.
- **A structured block without `hookEventName` is silently discarded** when the caller passes
  `expectedEventName`; the discriminator is still recorded, so the log shows a claim that had no effect —
  `vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:120-124`. Omit `expectedEventName` to apply any block as-is.
- **Nothing throws into the turn.** Invalid regex → `false` (`vendor/dsh-harness/packages/experimental/hook-protocol/src/matcher.ts:64`), malformed JSON → plain
  stdout (`vendor/dsh-harness/packages/experimental/hook-protocol/src/codec.ts:79`), executor rejection → an outcome with no exit code
  (`vendor/dsh-harness/packages/experimental/hook-protocol/src/runner.ts:96-102`). Callers can rely on `runHook` settling, not rejecting.
- **`timeoutSec` is seconds, `defaultTimeoutMs` is milliseconds.** The conversion happens in exactly one
  place (`vendor/dsh-harness/packages/experimental/hook-protocol/src/runner.ts:74`); passing a millisecond value as `timeoutSec` multiplies by 1000 silently.
- **stdin framing is the caller's choice.** The trailing newline is appended only when
  `options.trailingNewline` is true (`vendor/dsh-harness/packages/experimental/hook-protocol/src/runner.ts:75`); the CC bridge passes `true`, and a bridge that
  passes `false` changes what the hook process reads.
- **Merge preserves each field's own reduction rule.** `stop` latches on the first `continue:false` and keeps
  that hook's `stopReason` (`vendor/dsh-harness/packages/experimental/hook-protocol/src/merge.ts:79`), only the winning rank's reasons survive
  (`vendor/dsh-harness/packages/experimental/hook-protocol/src/merge.ts:91`), and `additionalContext`/`systemMessages` accumulate in hook order rather than
  joining — a bridge that concatenates them itself may double-count.
- **`hook/*` records are turn-enclosed and log-only.** They carry no `surfaceOp`; `appendHookResult` is
  called only when a turn and a session exist, and `SessionStart` intentionally records none —
  `vendor/dsh-harness/packages/experimental/hook-protocol/src/types.ts:12` and `vendor/dsh-harness/packages/experimental/hook-protocol/src/events.ts:1-6`.
- **`hook/result` omits absent fields rather than writing `undefined`** (`vendor/dsh-harness/packages/experimental/hook-protocol/src/events.ts:100`), so a reader
  distinguishing "no exit code" from "exit code 0" must check presence, not truthiness.
- **Detached runs reach quiescence only through `drain()`.** `drain` aborts the shared signal before awaiting
  and re-checks the registry each wave (`vendor/dsh-harness/packages/experimental/hook-protocol/src/detached.ts:54-59`); a chain tracked after `drain` resolves
  is awaited by nobody, and every tracked run must have been handed `signal` — not enforced.
- **Defaults are injected, not read here.** `defaultTimeoutMs` and `stderrSummaryMaxChars` are parameters
  (`vendor/dsh-harness/packages/experimental/hook-protocol/src/runner.ts:39`, `vendor/dsh-harness/packages/experimental/hook-protocol/src/events.ts:42`); the exported `DEFAULT_*` values are reference defaults the
  bridges plug into their own config schemas — not enforced.

## Verify

```sh
# unit suite for this package only (six spec files; no build step)
pnpm exec vitest run packages/experimental/hook-protocol/tests
# type-level contract of the exports and the SessionEventMap merge
pnpm run typecheck
```

Run from `vendor/dsh-harness/`. The cheapest behavioural probe is `parseHookOutput(2, '', 'no')` (expect
`decision: 'block'`, `reason: 'no'`) and `mergeHookOutputs([{decision:'allow'}, {decision:'block'}])`
(expect `decision: 'deny'`). Commands were not executed in this study (read-only snapshot).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. Its callers live outside the unit:
`vendor/dsh-harness/packages/experimental/hooks-claude-code/` and
`vendor/dsh-harness/packages/experimental/hooks-codex/`, which own config parsing, payload construction,
dialect environment, and the extension-point decision mapping.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/hook-protocol`
<!-- study:end -->
