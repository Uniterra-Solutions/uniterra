# @deepseek-ai/dsh-experimental-claude-code-mods

<!-- study:begin -->
## Scope

This bridge turns a Claude Code mod — a `register(on, options)` hooks module — into a DSH plugin and raises that module's hooks from harness extension points, so one mod's TypeScript runs unchanged against a composed harness. What a caller gets: a mod author writes `on('tool.call', …)` and her hook can deny, answer, or rewrite a tool outcome; write `on('prompt.submit', …)` and she can rewrite or drop the human's prompt; `$.state`, `$.store`, `$.fs`, `$.process`, `$.http`, `$.session` and the rest of the `$` surface are served over the harness services this deployment composed; and a `ui.render` hook draws the band above the prompt that the Client watches and presses. A host composer gets a service (`claudeCodeMods`) whose mods load in composition order, unload with their plugin, and disappear with the session. Anything past the served mapping fails loudly at the point of use instead of silently: an unserved `$` member rejects with the gap named (`src/api.ts:201`), an unserved event is reported when the mod loads (`src/index.ts:525`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin (default export) | `- name: '@deepseek-ai/dsh-experimental-claude-code-mods'` in `cordis.yml`; config is the six keys or `{}` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:201` |
| `defineMod` | `export default defineMod({ name, version, root, register })`, mounted after the bridge | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/define-mod.ts:45` |
| `ClaudeCodeMods.add` | `ctx.claudeCodeMods.add(definition)` returns a disposer | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:521` |
| Event `session.start` | `agent/created` of a root agent, awaited before its first turn | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:308` |
| Events `prompt.submit`, `turn.start` | each `agent/pre-step`; `turn.start` on the first pre-step of a turn | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:344` |
| Event `tool.call` | `tools/execute` waterfall for every tool call | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:386` |
| Event `turn.complete` | `turn/end` session event | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:480` |
| Event `session.end` | `agent/disposed` of a root agent | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:325` |
| Remote `watchBand` | `claudeCodeMods.watchBand(agent, signal)` — stream of `SurfaceSnapshot` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:496` |
| Remote `pressBand` | `claudeCodeMods.pressBand(agent, generation, actionId)` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:508` |
| Mods API `$` | `$.<namespace>.<member>(...)` inside a hook | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/api.ts:45` |
| Test kit | `createModTestKit()` from `@deepseek-ai/dsh-experimental-claude-code-mods/testing` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/testing.ts:217` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | bridge config defaults | omitted fields take the six documented defaults (`hookTimeoutMs` 10 s, `catchTimeoutMs` 1 s, `processTimeoutMs` 30 s, `bandColumns` 120, `bandRows` 10, `toolAliases` none); a non-positive explicit number fails the mount with the field named | `hookTimeoutMs: z.number().default(10_000),` (defaults 203–208) and `if (!Number.isFinite(value) \|\| value <= 0)` (`src/index.ts:77`) | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:203` | `config: {}` → 10 s budgets; `config: { hookTimeoutMs: 0 }` → plugin mount rejects | default row of the plugin entry point; aliases overlay the built-in table (`src/tool-names.ts:38`) |
| `B02` | mod load refused | `add` rejects with `"<event>" is not an event`; the mod plugin's mount fails and the rest of the composition continues | `if (!isEventPattern(event))` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/module.ts:112` | a mod writes `on('tool.call', hook)` against a typo'd name `on('tool.calls', hook)` | `cross:` the accepted set is `KNOWN_EVENTS` (`src/matcher.ts:31`) |
| `B03` | no hook selects the event | the engine behavior for that event answers; no mod code runs | `return request.core(input)` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/chain.ts:205` | a session with one mod hooking `tool.call` raises `turn.start` — no hook is selected | default row for every raised event, including a `$` call no earlier mod hooks |
| `B04` | hook exceeded its budget | the hook is abandoned, `<mod>: <event> hook skipped: timeout, ran past its <budget> ms limit` is reported once for that kind, and the chain beneath still answers | `const result = await Promise.race([running, clock.expired])` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/chain.ts:258` | a `prompt.submit` hook busy-spinning 11 s under the 10 s default | time inside `next` and `$` calls is paused (`src/chain.ts:234`), so a slow tool does not time out its own hook |
| `B05` | hook threw or answered nothing | the hook is skipped, reported once per failure kind, and the hooks beneath (or the core) answer; an error raised by the engine beneath is rethrown as the event's own failure | `if (typeof result !== 'object') throw new NoResultError()` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/chain.ts:260` | a `tool.call` hook that returns `undefined` or throws `TypeError` | a `.catch` handler answers in the failed hook's place (`src/chain.ts:280`) |
| `B06` | tool call with no matcher hit | the harness tool executes untouched, with no hook input and no rewriting | `if (hooks.length === 0) return next()` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:390` | a session whose mods hook only `prompt.submit`; a `bash` call runs normally | default row of `tools/execute` |
| `B07` | hook denied the tool call | the model receives an error tool result whose `info.code` is `MOD_DENIED` and whose content is `Error: <reason>`; the tool never runs | `if (answer.deny !== undefined)` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:415` | `on('tool.call', { tool: 'Bash' }, () => ({ deny: 'rm is not allowed' }))` | the text is the mod's reason, so a mod controls model-visible wording |
| `B08` | argument rewrite refused | the hook's `next` rejects with `RewriteRefusedError`, that hook is skipped (the call still runs the logged tool with the logged arguments), and the event completes | `if (tool !== modName)` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:406` | a `tool.call` hook calls `next({ ...e, tool: 'Read' })` or changes a `path` argument | the argument half is the check at `src/index.ts:409`; rewrites await the mechanism named in `REWRITE_NOTE` (`src/index.ts:74`) |
| `B09` | hook rewrote the outcome | the harness result's content is replaced by the hook's text at `tools/post-execute`; a success the hook marks `isError: true` instead becomes an error result with code `MOD_ANSWERED` | `if (answer.isError === true && !beneath.isError)` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:421` | a `tool.call` hook returns `{ result: 'scrubbed', isError: true }` after `next()` on a successful `Read` | the replacement is installed as the accept decision at `src/index.ts:447` and cleared even when post-execute never runs (`src/index.ts:438`) |
| `B10` | answer without `next` | a built-in tool's answer that satisfies its own output schema becomes a successful result rendered by the tool definition; anything else is an error result with code `MOD_ANSWERED` | `if (definition !== undefined && value !== undefined && validateJsonSchemaValue(definition.output.schema, value).length === 0)` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:431` | a hook answers `on('tool.call', { tool: 'Read' }, () => ({ result: 'cached file body' }))` | default for a mod-registered tool's own answer is the success at `src/index.ts:426`; the error default is `src/index.ts:434` |
| `B11` | prompt dropped | the pre-step returns `{ kind: 'reject' }`: the prompt is not sent and the turn does not start from it | `if (submitted.drop !== undefined)` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:365` | `on('prompt.submit', () => ({ drop: 'secret in prompt' }))` typed by the user | the reason goes to the host log only (`src/index.ts:366`), never to the model |
| `B12` | prompt rewritten | the hook's `text` replaces the text block of the human's messages in place and its `context` lines are appended after the last one; only `user`-sourced messages are touched | `let edited = submitted.text === text ? [...prompt] : rewritePromptText(prompt, submitted.text)` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:379` | a hook returns `{ text: 'summarise the diff', context: ['repo: uniterra'] }` | when neither differs the decision passes through untouched (`src/index.ts:377`); an image-only prompt gains the text after its blocks (`src/index.ts:113`) |
| `B13` | no human message to submit | no `prompt.submit` is raised at all — a batch of injected context is not a prompt; only `turn.start` fires | `if (prompt.length > 0)` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:354` | a pre-step whose claimed messages are all `source.kind !== 'user'` (tool results, injected context) | default row of `agent/pre-step`; the filter is `message.source.kind === 'user'` (`src/index.ts:86`) |
| `B14` | unserved `$` member | the call returns a rejected promise with `<mod>: no implementation for <namespace>.<member>`, so a mod fails with the gap named rather than a `TypeError` | `return () => Promise.reject(new Error(\`${modName}: no implementation for ${name}.${member}\`))` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/api.ts:201` | `await $.ui.input('x')` or `await $.mcp.call(...)` | served members run the host op table (`src/host-ops.ts:224`); `plugin` holds facts, not methods (`src/api.ts:177`) |
| `B15` | band with nothing to draw | the snapshot carries `tree: null`; the generation does not advance, so watchers see no new drawing and the band area stays empty | `const next = serialized.length === 0 ? null : serialized` | `vendor/dsh-harness/packages/experimental/claude-code-mods/src/surfaces.ts:233` | `watchBand` on a session whose mods only hook `tool.call`, or whose `ui.render` hook returned `null` | default row of `watchBand`; a tree that fails validation is reported and drawn as `null` (`src/surfaces.ts:222`) |

Excluded on purpose: `*` not matching `telemetry.*` (`src/matcher.ts:79`) — no host path raises a telemetry event, so the exclusion is unobservable today; `.catch`-budget expiry (`src/chain.ts:303`) — it only changes a diagnostic line (`unobservable guard`); `startedRoots` cleanup timing (`src/index.ts:333`) — an internal bookkeeping path.

## Selection paths

```mermaid
flowchart TD
  E1(["cordis.yml mounts the bridge"]) --> P01{"hookTimeoutMs: z.number().default(10_000)<br/>src/index.ts:203"}
  P01 -- "config accepted" --> B01["B01 config defaults"]
  E2(["defineMod plugin apply → claudeCodeMods.add"]) --> P02{"if (!isEventPattern(event))<br/>src/module.ts:112"}
  P02 -- "throws" --> B02["B02 mod load refused"]
  P02 -- "registers" --> P14{"return () => Promise.reject(new Error(...no implementation...))<br/>src/api.ts:201"}
  P14 -- "unserved member" --> B14["B14 unserved $ member"]
  P14 -- "served member" --> E3["harness raises events"]
  E3 --> PT{"if (hooks.length === 0) return next()<br/>src/index.ts:390"}
  PT -- "no tool.call hook" --> B06["B06 tool call untouched"]
  PT -- "hooks selected" --> PR{"const result = await Promise.race([running, clock.expired])<br/>src/chain.ts:258"}
  PR -- "clock expired" --> B04["B04 hook over budget"]
  PR -- "hook settled" --> PS{"if (typeof result !== 'object') throw new NoResultError()<br/>src/chain.ts:260"}
  PS -- "threw or no result" --> B05["B05 hook skipped"]
  PS -- "object" --> PD{"if (answer.deny !== undefined)<br/>src/index.ts:415"}
  PD -- "deny" --> B07["B07 tool denied"]
  PD -- "result" --> PW{"if (tool !== modName)<br/>src/index.ts:406"}
  PW -- "RewriteRefusedError" --> B08["B08 rewrite refused"]
  PW -- "logged tool" --> PE{"if (answer.isError === true && !beneath.isError)<br/>src/index.ts:421"}
  PE -- "after next" --> B09["B09 outcome rewritten"]
  PE -- "without next" --> PZ{"if (definition !== undefined && value !== undefined && validateJsonSchemaValue(...).length === 0)<br/>src/index.ts:431"}
  PZ -- "gate decides" --> B10["B10 answer schema-gated"]
  E3 --> P12{"if (prompt.length > 0)<br/>src/index.ts:354"}
  P12 -- "no human message" --> B13["B13 no prompt.submit"]
  P12 -- "prompt.submit raised" --> P13{"if (submitted.drop !== undefined)<br/>src/index.ts:365"}
  P13 -- "drop" --> B11["B11 prompt dropped"]
  P13 -- "answer" --> P15{"let edited = submitted.text === text ? [...prompt] : rewritePromptText(prompt, submitted.text)<br/>src/index.ts:379"}
  P15 -- "rewrite or context" --> B12["B12 prompt rewritten"]
  P15 -- "unchanged" --> PASS(["pass-through: downstream decision"])
  E3 --> PCB{"return request.core(input)<br/>src/chain.ts:205"}
  PCB -- "no hook selected" --> B03["B03 engine default"]
  E3 --> PB{"const next = serialized.length === 0 ? null : serialized<br/>src/surfaces.ts:233"}
  PB -- "nothing drawn" --> B15["B15 empty band"]
```

## Invariants and traps

- Hooks run in mod load order and a mod's own `$` call is seen only by mods with a smaller `order` — enforced at `vendor/dsh-harness/packages/experimental/claude-code-mods/src/module.ts:63`; a mod can never observe its own `$.tool.call`.
- Teardown is ordered cancel → surfaces → registration disposers → `engine.dispose` → `detached.drain` (`src/index.ts:281-289`). Reordering lets a timer callback touch a disposed band; the abort signal exists precisely so a hook parked in a `$` call ends first (`src/index.ts:282`).
- A rewritten tool result lives in `replacements` keyed by `ToolExecutionToken` and is cleared both by post-execute (`src/index.ts:443`) and by `tools/result` (`src/index.ts:438`); dropping the second clear rewrites a later call that reuses the token.
- A band press from an older generation never runs its callback and is reported — `generation === band.generation` at `vendor/dsh-harness/packages/experimental/claude-code-mods/src/surfaces.ts:144`; the client must send back the generation it drew.
- An unchanged drawing keeps its generation and only swaps closures (`src/surfaces.ts:234`), so generation is not a redraw counter — a client that renders per press must also read `tree`.
- `$.state` reads subscribe the band only while a render is in flight (`src/surfaces.ts:160`); a write to a slot the last drawing did not read does not redraw (`src/surfaces.ts:170`).
- `session.start` and `session.end` are root-only: `if (!isRoot(agent)) return` at `vendor/dsh-harness/packages/experimental/claude-code-mods/src/index.ts:309`; subagent sessions still get `prompt.submit`/`tool.call`/`turn.complete` with `agentId` (`src/index.ts:298`).
- Byte limits are Claude Code's own and are checked before the write: 4 MiB for `$.fs.read`/`$.fs.write` (`src/host-ops.ts:48`), `$.store` total (`src/host-ops.ts:51`), `$.http.fetch` body (`src/host-ops.ts:57`), 1 MiB per process stream (`src/host-ops.ts:54`); `$.store.set` serialises read-modify-write per plugin (`src/host-ops.ts:212`).
- The band's `bodyColumns`/`maxRows` come from the bridge config, not from the Client — `columns`/`rows` at `src/index.ts:235-236`; a Client that renders wider than `bandColumns` gets a layout the hooks never saw.
- `$.state` and a mod's timers are keyed by session, with `''` as the sessionless scope (`src/index.ts:268`); an event raised with no agent shares one slot map with every other sessionless event, and a state slot needs two strings (`src/engine.ts:106`).

## Verify

```
pnpm vitest run packages/experimental/claude-code-mods/tests/chain.spec.ts
pnpm vitest run packages/experimental/claude-code-mods/tests
pnpm run typecheck
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The three `examples/` directories (`blast-radius`, `token-weather`, `replay-theater`) are demo mods published through `./examples/*`, not package roots: they carry no manifest and their entry point is `defineMod` from this package.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/claude-code-mods`
<!-- study:end -->
