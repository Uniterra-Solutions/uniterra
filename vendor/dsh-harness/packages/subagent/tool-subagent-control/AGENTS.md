# @deepseek-ai/dsh-tool-subagent-control

<!-- study:begin -->
## Scope

Registers the four subagent control and discovery tools (`send_message`, `list_agents`, `wait_agent`, and optionally `interrupt_agent`) plus the `subagent:identity` system-prompt block. Callers get name-addressed messaging and interruption, a whole-tree snapshot, and a next-step inbox wait — but never authority: every tool first maps a model-supplied name to a Session id and hands that id to `ctx.subagents`, which re-checks liveness, lineage, and resumability. Nothing here decides residency, cold resume, or interrupt permission; deleting this package removes the tool surface, not the service API.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin mount | `- name: '@deepseek-ai/dsh-tool-subagent-control'` in a profile `cordis.yml`, optional `config.interrupt` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:39` |
| Tool `send_message` | `send_message({ agent, message })` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:43` |
| Tool `interrupt_agent` (absent when `config.interrupt: false`) | `interrupt_agent({ agent })` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:119` |
| Tool `list_agents` | `list_agents({})` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:45` |
| Tool `wait_agent` | `wait_agent({ timeout_ms? })` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:90` |
| Prompt context `subagent:identity` | assembled into every request of a mounted scope | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:85` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | `interrupt_agent` registered | the model tool set gains `interrupt_agent` and its schema cost | `const interrupt = config.interrupt !== false` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:40` | mount with no `config` key | default from `interrupt: z.boolean().default(true)` (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:31`) |
| `B02` | `interrupt_agent` hidden | no `interrupt_agent` schema or guidance; the other three tools and the identity block stay registered | `if (!interrupt) return` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:118` | `config: { interrupt: false }` | default path of `Config.interrupt: false`; `ctx.subagents.interrupt()` is still callable (vendor/dsh-harness/packages/subagent/tool-subagent-control/README.md:43) |
| `B03` | message delivered | result `{ messageId }`; render `message delivered to agent <agent>` (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:70`) | `const messageId = await ctx.subagents.sendMessage(sender, targetId, message, { signal: exec.signal })` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:80` | a child sends `send_message({ agent: "lead", message: "done" })` | default; delegation to `@deepseek-ai/dsh-subagent` decides cold resume and tree membership |
| `B04` | non-slash token taken as a Session id | no local rejection: the tool proceeds and the service sees the raw token as the target id | `return brandString<SessionId>(name)` | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:342` | `send_message({ agent: "01J8Z..." })` — a stale id that names no tree member | cross: `@deepseek-ai/dsh-subagent` owns the address grammar; local call sites `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:79` and `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:151` |
| `B05` | unmatched path rejected | tool error `AGENT_NAME_NOT_FOUND`, message names the tree and points at `list_agents` | `if (name.includes('/')) {` | `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:336` | `send_message({ agent: "reviewer/typo" })` | cross: only slash addresses fail locally; a bad single token is authorized later by the service |
| `B06` | interrupt accepted | `{ accepted: true }`; render `interrupt requested for agent <agent>` (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:142`); returns before the target stops | `ctx.subagents.interrupt(targetId, { kind: 'ancestor', agent: caller })` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:154` | `interrupt_agent({ agent: "child" })` against a running direct child | cross: an absent target is the same acceptance (`vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:214` returns without error) |
| `B07` | interrupt denied | errored result `UNAUTHORIZED`; the target is not touched | `&& (this.rootOf(authority.agent) !== activation.root \|\| !activation.ancestors.includes(authority.agent.id))) {` | `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:216` | `interrupt_agent({ agent: "sibling" })` | cross: local call site passes `{ kind: 'ancestor', agent: caller }` (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:154`); self-interrupt rejected at `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:206`, stale caller at `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:200` |
| `B08` | identity text chosen by ancestry | model-visible prompt: the root sees `You are the root agent. Your name is "lead".`, a member sees `You are a subagent delegated by agent "<parent>".` plus the root line | `names.parent === undefined` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:94` | root session vs a spawned child of `lead` | `names` comes from `ctx.subagents.namesOf` (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:93`) |
| `B09` | degraded identity | prompt falls back to `Your agent id is "<id>". Your subagent tree root is unavailable.` instead of failing the request | `if (!rootUnavailable) throw error` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:112` | `namesOf` throws `SubagentError` code `UNAUTHORIZED` because the tree root is gone | only `SubagentError`/`UNAUTHORIZED` is swallowed (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:109-111`); any other error rethrows |
| `B10` | tree snapshot listing | array of `{ name, status, description? }`, first row always `lead — root agent` (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:88`), then projected descendants in catalog pre-order | `const entries = await ctx.subagents.listDescendants(root.id, exec.signal)` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:86` | root with one settled continuable child | default; `status` is `running`/`inactive` from the live registry (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:23`); `isConcurrencySafe` because no Agent is loaded (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:58`) |
| `B11` | unreadable branch surfaced | row kept with `status` set to the diagnostic reason (`corrupt`, `unsupported`, `unavailable`) and its path-or-id name | `if (entry.kind === 'diagnostic') return { name, status: entry.reason }` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:32` | a historical branch whose Session read throws `SESSION_QUERY_CORRUPT_SESSION` | name is `entry.path ?? entry.id` (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:31`); nothing below the branch is walked |
| `B12` | non-continuable child omitted | one-shot and external children are absent from the array even though their descendants were traversed | `if (entry.mode !== 'continuable') return undefined` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:35` | an external leaf child of the root | the model cannot `send_message` to it, so it is not offered; traversal still covers what it owns |
| `B13` | input arrives | `{ timedOut: false }`; input is left pending for normal admission | `if (pending.some(message => seen?.has(message.id) !== true)) {` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:52` | a child's `send_message` lands while `wait_agent({ timeout_ms: 60000 })` is pending | ids already reported in the same `exec.rootCallId` do not end a later wait (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:39-40`); a new model call does |
| `B14` | wait times out | `{ timedOut: true }` | `const timer = setTimeout(() => { finish(() => { resolve({ timedOut: true }) }) }, timeoutMs)` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:73` | `wait_agent({})` with no input for 30 s | default path; `timeout_ms` default `30_000` (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:108`); `finish` clears timer and both listeners (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:42-49`) |
| `B15` | invalid timeout rejected | tool error `WAIT_INVALID_TIMEOUT` before any subscription | `if (!Number.isSafeInteger(timeoutMs) \|\| timeoutMs < 10_000 \|\| timeoutMs > 3_600_000) {` | `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:109` | `wait_agent({ timeout_ms: 5000 })` or `{ timeout_ms: 1.5 }` | bounds are inclusive (vendor/dsh-harness/packages/subagent/tool-subagent-control/README.md:56); error is thrown at `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:110` |

Excluded, because the caller cannot select a different outcome: the three calling-agent guards (`if (!sender)` `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:75`, `if (!parent)` `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:81`, `if (exec.agent === undefined)` `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:112`) cannot fire from a model tool call inside an agent composition and all fail before any tree read; the live-caller recheck (`if (ctx.agents.get(agent.id) !== agent)` `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:36`) and the disposal listener (`if (disposed === agent)` `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:65`) settle the same `WAIT_UNAVAILABLE` failure when the caller itself disappears; the plugin-lifetime abort (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:88`) only rejects during teardown; `statusOf` (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:23`) and the three `render` callbacks only format fields that B03/B06/B10/B14 already decide; the `ctx.tools.get(...) === definition` checks (`vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:100`, `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:103`) only gate prompt guidance and are recorded under Invariants.

## Selection paths

```mermaid
flowchart TD
  M["mount @deepseek-ai/dsh-tool-subagent-control<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:39"]
  CFG{"const interrupt = config.interrupt !== false<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:40"}
  M --> CFG
  CFG -- "true" --> B01["B01 interrupt_agent({ agent }) registered<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:119"]
  CFG -- "false, default path of Config.interrupt: false" --> B02["B02 if (!interrupt) return<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:118"]

  SM["send_message({ agent, message })<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:43"]
  IA["interrupt_agent({ agent })<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:119"]
  M --> SM
  CFG -- "true" --> IA
  SM --> R1
  IA --> R1
  R1{"name === ROOT_AGENT_NAME<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:333"}
  R1 -- "no" --> R2{"resolveAgentPath returned a member<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:335"}
  R1 -- "yes" --> HIT["target id = root id"]
  R2 -- "yes" --> HIT
  R2 -- "no" --> R3{"if (name.includes('/')) {<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:336"}
  R3 -- "yes" --> B05["B05 AGENT_NAME_NOT_FOUND<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:337"]
  R3 -- "no" --> B04["B04 return brandString<SessionId>(name)<br/>vendor/dsh-harness/packages/subagent/subagent/src/index.ts:342"]
  HIT --> SEND["ctx.subagents.sendMessage(...)<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:80"]
  SEND --> B03["B03 { messageId } delivered<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:80"]
  HIT --> AUTH{"authority.kind === 'ancestor'<br/>vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:198"}
  AUTH -- "caller owns the target lineage" --> B06["B06 { accepted: true }<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:154"]
  AUTH -- "not a live descendant" --> B07["B07 UNAUTHORIZED<br/>vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:216"]
```

```mermaid
flowchart TD
  M2["mount @deepseek-ai/dsh-tool-subagent-control<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:39"]
  LA["list_agents({})<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:45"]
  PR["subagent:identity prompt<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:85"]
  WA["wait_agent({ timeout_ms? })<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:90"]
  M2 --> LA
  M2 --> PR
  M2 --> WA

  PR --> ID{"names.parent === undefined<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:94"}
  ID -- "root or delegated member" --> B08["B08 root text vs delegated text<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:94"]
  PR --> FAIL{"if (!rootUnavailable) throw error<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:112"}
  FAIL -- "no" --> B09["B09 degraded identity text<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:113"]
  FAIL -- "yes" --> THROWN["request assembly fails with the original error"]

  LA --> LD{"if (entry.kind === 'diagnostic') return ...<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:32"}
  LD -- "yes" --> B11["B11 status = entry.reason<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:32"]
  LD -- "no" --> LM{"if (entry.mode !== 'continuable') return undefined<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:35"}
  LM -- "yes" --> B12["B12 child omitted from the array<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:35"]
  LM -- "no" --> B10["B10 tree rows, lead first<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:86"]

  WA --> WT{"if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 10_000 || timeoutMs > 3_600_000) {<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:109"}
  WT -- "invalid" --> B15["B15 WAIT_INVALID_TIMEOUT<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:110"]
  WT -- "valid" --> WI{"if (pending.some(message => seen?.has(message.id) !== true)) {<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:52"}
  WI -- "new pending input" --> B13["B13 { timedOut: false }<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:52"]
  WI -- "nothing new" --> B14["B14 { timedOut: true }<br/>vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:73"]
```

## Invariants and traps

- Registration order is the hiding rule: `list_agents`, `wait_agent`, `send_message`, and the identity context are all created before the `interrupt` guard, so `interrupt: false` hides exactly one tool — `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:41-42,118`.
- The tool adds no authority. `interrupt_agent` always sends `{ kind: 'ancestor', agent: caller }` and the service re-checks exact caller liveness, self-interrupt, and recorded lineage before cancelling — `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:154`, `vendor/dsh-harness/packages/subagent/subagent/src/manager.ts:198-221`. Dropping the service check turns a name into an authorization.
- `resolveName` grants no authority either: any non-slash token can reach the service as a Session id — `vendor/dsh-harness/packages/subagent/subagent/src/index.ts:342`. That is why `send_message` cannot discover or reach peers outside the caller's tree.
- `wait_agent` subscribes to `agent/inbox/inserted` before reading `agent.inbox.nextStep` — `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:74-76`. Reversing those two statements loses an arrival that falls between them.
- Every settlement runs `finish` once: timer cleared, inbox and disposal listeners removed, both abort listeners detached — `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:42-49`. A second settle would address an already-settled promise.
- The reported-ids memory is per Agent and keyed by `exec.rootCallId` — `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:39-40,53`. Input an earlier wait of the same `run_code` program reported must not end the next wait, or the loop spins; input from a new model call must end it.
- Waits cannot outlive the plugin: unloading aborts the captured lifetime and rejects pending waits with `WAIT_UNAVAILABLE` — `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/wait-agent.ts:87-89`.
- The identity context is `required: true` with `interpolate: false` and rebuilt from live `namesOf` on every request — `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:85-90`. Caching the text would go stale the moment a tree root changes.
- Prompt guidance is emitted only for a tool that resolves in the caller's scope (`ctx.tools.get(...) === definition`) — `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/index.ts:100,103`; a profile that filters `send_message` must not be told to call it.
- `list_agents` must never load or resume an Agent: it reads catalogs through `sessionQuery` and releases each observation before the next branch — `vendor/dsh-harness/packages/subagent/tool-subagent-control/src/list-agents.ts:58,86`, `vendor/dsh-harness/packages/subagent/subagent/src/list-children.ts:46-56`. Loading a child here would park its parent on a tool call.

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/subagent/tool-subagent-control/tests/wait-agent.spec.ts
pnpm exec vitest run packages/subagent/tool-subagent-control/tests
pnpm run typecheck
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The predicates behind B04/B05/B07 and traversal behind B10/B11 live in the sibling member `vendor/dsh-harness/packages/subagent/subagent/`, which is a separate unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/subagent/tool-subagent-control`
<!-- study:end -->
