# agent-instructions

<!-- study:begin -->
## Scope

This plugin puts workspace instruction files (`AGENTS.md` / `CLAUDE.md` and their `.local` overlays) in front of the model as ordinary sourced user messages, and keeps them current as the agent touches files. A caller gets three things: one durable baseline message before the first request of a session (user-global chain, then project-root-to-cwd chain), a delta message when the visible state no longer matches the files on disk (the delta carries `set` / `replace` / `remove` change records), and pre-step decisions that decide whether that context enters the request batch, stays in the inbox, or is not sent at all. Rendering is bounded by `maxBytes` per chain, so the same budget produces a different message depending on how many files fit.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin `apply(ctx, config)` | `ctx.plugin(AgentInstructions, { maxBytes: 65536 })` from a profile row | `vendor/dsh-harness/packages/context/agent-instructions/src/index.ts:85` |
| `agent/pre-step` waterfall listener | fires on every agent step; returns `PreStepDecision` | `vendor/dsh-harness/packages/context/agent-instructions/src/index.ts:330` |
| `tools/result` listener | fires per tool execution result; records file touches | `vendor/dsh-harness/packages/context/agent-instructions/src/index.ts:358` |
| `session/event` `step/end` listener | fires at the durable step boundary; flushes buffered touches | `vendor/dsh-harness/packages/context/agent-instructions/src/index.ts:322` |
| exported `apply` / `Config` / `name` | plugin surface re-exported for the Loader | `vendor/dsh-harness/packages/context/agent-instructions/src/index.ts:33` |
| exported `renderAgentInstructions(files, { maxBytes })` | library call; returns bounded text plus `omitted` / `truncated` | `vendor/dsh-harness/packages/context/agent-instructions/src/render.ts:508` |
| exported `loadBaselineInstructions(options, fileSystem?)` / `loadBaselineInstructionSet` | library call; discover + read + render | `vendor/dsh-harness/packages/context/agent-instructions/src/files.ts:456` |
| exported `discoverBaselineInstructionFiles(options)` | library call; candidate list in precedence order | `vendor/dsh-harness/packages/context/agent-instructions/src/files.ts:378` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | baseline enters the request | one durable `user/message` holding a `<system-reminder>` frame with "The following workspace instructions may be relevant to your work." and `source.baseline === true` | `!keepVisibleBaseline && instructions !== undefined && instructions.rendered.text.length > 0` | `vendor/dsh-harness/packages/context/agent-instructions/src/index.ts:181` | session starts in a checkout with `.git/` and a root `AGENTS.md` | the message is spliced right after the claimed batch (`index.ts:353`) |
| `B02` | nothing new injected | the pre-step returns the decision unchanged; no `agent-instructions` message in the request | `content.length === 0` | `vendor/dsh-harness/packages/context/agent-instructions/src/index.ts:232` | second `agent/pre-step` of a turn that touched no instruction file | default path; also short-circuits at `state.ts:446` and `state.ts:451` |
| `B03` | budget disabled | no instruction context at all: baseline and delta paths both return `undefined`, the model gets no instructions | `resolved.maxBytes <= 0 \|\| !Number.isFinite(resolved.maxBytes)` | `vendor/dsh-harness/packages/context/agent-instructions/src/index.ts:117` | `maxBytes: 0` in the profile row | mirror gate in the library loader at `files.ts:474` |
| `B04` | providerless no-op | plugin mounts, logs nothing, and injects nothing for the whole session | `fileSystem === undefined` | `vendor/dsh-harness/packages/context/agent-instructions/src/index.ts:121` | profile without an `fs` service | optional service is read with `ctx.get('fs')` (`index.ts:120`) |
| `B05` | resumed baseline reused | the already pending baseline is returned untouched: no file read, no new message, no duplicate section | `touchedPaths.length === 0 && pending.length > 0 && baselinePreparations.get(agent.session)?.identity === identity` | `vendor/dsh-harness/packages/context/agent-instructions/src/index.ts:129` | second pre-step of the same session, same `cwd`, markers and budget | identity is the serialized `workspaceBaselineIdentity` (`config.ts:71`) |
| `B06` | baseline replaced | frame opens with "This complete workspace instruction baseline replaces all earlier workspace instruction baselines." and carries a `remove` change for every previously visible scope missing from the new set | `baselinePresent && !keepVisibleBaseline` | `vendor/dsh-harness/packages/context/agent-instructions/src/index.ts:140` | resume after `maxBytes` or `projectRootMarkers` changed | replacement removals built at `index.ts:185` |
| `B07` | non-file or failed tool contributes no touch | that file is not refreshed; consuming a file with a non-`read`/`write`/`edit` tool leaves the visible context untouched | `!FILE_TOUCH_TOOL_NAMES.has(exec.name)` | `vendor/dsh-harness/packages/context/agent-instructions/src/index.ts:78` | `grep` reads `AGENTS.md`; no refresh appears | set is `['read', 'write', 'edit']` (`index.ts:75`); admission gate `!result.isError && exec.agent !== undefined && !exec.signal.aborted` (`index.ts:361`) |
| `B08` | touch projected immediately | the projection runs at once, so the very next pre-step already reflects the edited instruction file | `!stepIsOpen(session)` | `vendor/dsh-harness/packages/context/agent-instructions/src/index.ts:313` | a `read` result arrives while the turn has no open step | with a step open the touch is buffered (`index.ts:318`) and flushed on `step/end` (`index.ts:322`); projections serialise through `projectionTails` (`index.ts:288`) |
| `B09` | whole set fits | one frame, no budget notice, every file rendered in full | `byteLength(fullText) <= maxBytes` | `vendor/dsh-harness/packages/context/agent-instructions/src/render.ts:373` | 3 KB of instructions under `maxBytes: 65536` | default path of `renderAgentInstructions` |
| `B10` | broader files omitted | frame keeps the most specific suffix and begins `Workspace instruction budget {maxBytes} bytes: omitted …` naming each dropped path | `byteLength(suffixText) <= maxBytes` | `vendor/dsh-harness/packages/context/agent-instructions/src/render.ts:381` | `maxBytes: 4096`, a 6 KB root `AGENTS.md`, a 1 KB nested one | broadest dropped first (`render.ts:377`); survivors become `included` (`files.ts:504`) |
| `B11` | last file truncated, then compact | surviving file is cut at a UTF-8 boundary and the notice reads `truncated {path} from N to M bytes`; tighter budgets drop the intro, then the content, down to the notice alone | `byteLength(text) <= maxBytes` | `vendor/dsh-harness/packages/context/agent-instructions/src/render.ts:349` | `maxBytes: 512` with one 4 KB `AGENTS.md` | ladder: compact intro `render.ts:392`, empty heading `render.ts:414`, notice only `render.ts:419` |
| `B12` | chains budgeted separately | message may exceed `maxBytes` and stays within `2 * maxBytes`; user-global and project files each keep their own most-specific suffix | `isDisabledBudget(maxBytes) \|\| userGlobal.length === 0 \|\| project.length === 0 \|\| (whole.omitted.length === 0 && whole.truncated.length === 0)` | `vendor/dsh-harness/packages/context/agent-instructions/src/render.ts:448` | 60 KB user-global file plus 60 KB project file under `maxBytes: 65536` | predicate false enables the split; merged frame over `2 * maxBytes` falls back to one budget (`render.ts:480`) |
| `B13` | duplicate candidate collapsed | the later file with identical trimmed content in the same candidate group is not rendered at all | `digests.has(digest)` | `vendor/dsh-harness/packages/context/agent-instructions/src/files.ts:441` | `AGENTS.md` and a byte-identical `CLAUDE.md` in one directory | group is the directory; both user-global roots share one (`render.ts:166`); dynamic path `state.ts:420`, its removal `state.ts:424` |
| `B14` | unchanged file not re-injected | nothing appears for that scope; the version cache is refreshed without reading prose again | `previous !== undefined && previous.action !== 'remove' && previous.path === file.displayPath && previous.digest === currentDigest` | `vendor/dsh-harness/packages/context/agent-instructions/src/state.ts:431` | `write` touches `AGENTS.md` but the bytes are identical | metadata-only fast path above it (`state.ts:387`) |
| `B15` | removed instruction notice | section `Instructions removed: {path}` plus "The previously loaded instructions from this file no longer apply." | `probe.kind === 'absent'` | `vendor/dsh-harness/packages/context/agent-instructions/src/state.ts:378` | `rm AGENTS.md`, then a `read` in that directory | never-visible scopes are dropped silently (`state.ts:379`) |

Excluded, because the caller cannot tell: the `assertNever` arms (`files.ts:99`, `files.ts:317`), absolute-path dedup `if (seen.has(file.absolutePath)) return` (`files.ts:331`), version-cache bookkeeping (`state.ts:195`, `state.ts:223`), and the warning on a failed projection (`index.ts:291`).

## Selection paths

```mermaid
flowchart TD
  E1(["agent/pre-step<br/>src/index.ts:330"])
  E2(["tools/result<br/>src/index.ts:358"])
  E3(["session/event step/end<br/>src/index.ts:322"])
  E4(["renderAgentInstructions() / loadBaselineInstructions()<br/>src/render.ts:508"])
  C1{"resolved.maxBytes <= 0 || !Number.isFinite(resolved.maxBytes)<br/>src/index.ts:117"}
  C2{"fileSystem === undefined<br/>src/index.ts:121"}
  C3{"touchedPaths.length === 0 && pending.length > 0 && baselinePreparations.get(agent.session)?.identity === identity<br/>src/index.ts:129"}
  C4{"!keepVisibleBaseline && instructions !== undefined && instructions.rendered.text.length > 0<br/>src/index.ts:181"}
  C6{"baselinePresent && !keepVisibleBaseline<br/>src/index.ts:140"}
  C8{"!FILE_TOUCH_TOOL_NAMES.has(exec.name)<br/>src/index.ts:78"}
  C7{"!stepIsOpen(session)<br/>src/index.ts:313"}
  C13{"digests.has(digest)<br/>src/files.ts:441"}
  C15{"probe.kind === 'absent'<br/>src/state.ts:378"}
  C14{"previous !== undefined && previous.action !== 'remove' && previous.path === file.displayPath && previous.digest === currentDigest<br/>src/state.ts:431"}
  C9{"byteLength(fullText) <= maxBytes<br/>src/render.ts:373"}
  C12{"isDisabledBudget(maxBytes) || userGlobal.length === 0 || project.length === 0 || (whole.omitted.length === 0 && whole.truncated.length === 0)<br/>src/render.ts:448"}
  C10{"byteLength(suffixText) <= maxBytes<br/>src/render.ts:381"}
  C5{"content.length === 0<br/>src/index.ts:232"}
  B01["B01 baseline enters the request"]
  B02["B02 nothing new injected — default"]
  B03["B03 budget disabled"]
  B04["B04 providerless no-op"]
  B05["B05 resumed baseline reused"]
  B06["B06 baseline replaced"]
  B07["B07 tool contributes no touch"]
  B08["B08 touch projected immediately"]
  B09["B09 whole set fits"]
  B10["B10 broader files omitted"]
  B11["B11 truncate last file, then compact<br/>src/render.ts:349"]
  B12["B12 chains budgeted separately"]
  B13["B13 duplicate collapsed"]
  B14["B14 unchanged file silent"]
  B15["B15 removed instruction notice"]
  E1 --> C1
  C1 -- "yes" --> B03
  C1 -- "no" --> C2
  C2 -- "yes" --> B04
  C2 -- "no" --> C3
  C3 -- "yes" --> B05
  C3 -- "no" --> C4
  C4 -- "yes" --> C6
  C6 -- "yes" --> B06
  C6 -- "no" --> C5
  C4 -- "no" --> C15
  C15 -- "yes" --> B15
  C15 -- "no" --> C14
  C14 -- "yes" --> C5
  C14 -- "no" --> C9
  C13 -- "yes" --> B13
  C13 -- "no" --> C9
  C9 -- "yes" --> B09
  C9 -- "no" --> C12
  C12 -- "no" --> B12
  C12 -- "yes" --> C10
  C10 -- "yes" --> B10
  C10 -- "no" --> B11
  C5 -- "yes" --> B02
  C5 -- "no" --> B01
  E2 --> C8
  C8 -- "yes" --> B07
  C8 -- "no" --> C7
  C7 -- "yes" --> B08
  C7 -- "no" --> E3
  E3 --> C1
  E4 --> C13
```

## Invariants and traps

- The producer owns the complete `<system-reminder>` frame and escapes every literal close tag in instruction content and in budget notices, so repository-controlled text cannot close it — `body.replaceAll(SYSTEM_REMINDER_CLOSE, '<\\/system-reminder>')` at `vendor/dsh-harness/packages/context/agent-instructions/src/render.ts:97` (notices at `render.ts:412`, `render.ts:414`); session adds no wrapper (`render.ts:324`).
- Every injected message is a sourced `user/message` with `source.kind === 'agent-instructions'` and its change list; the baseline additionally carries `baselineIdentity` — `vendor/dsh-harness/packages/context/agent-instructions/src/index.ts:194` and `state.ts:88`. Anything model-visible must stay reconstructable from the session log.
- Output is bounded per chain, not per message: `maxBytes` caps the user-global chain and the project chain each, so a baseline may be twice `maxBytes` and `B12` is what keeps it under `2 * maxBytes` — `vendor/dsh-harness/packages/context/agent-instructions/src/render.ts:440`.
- A file larger than `maxSourceBytes` is dropped **silently**: it never appears in the `omitted` list, so no budget notice mentions it — `if (file.size !== undefined && file.size > maxSourceBytes) return undefined` at `vendor/dsh-harness/packages/context/agent-instructions/src/files.ts:397`, streaming cap at `files.ts:407`.
- Discovery climbing stops only on a confirmed absent marker; a probe failure aborts discovery instead of selecting an ancestor — `throw error` at `vendor/dsh-harness/packages/context/agent-instructions/src/files.ts:219`. With no marker anywhere the chain is rooted at `cwd` — `if (parent === current) return resolve(cwd)` at `files.ts:244`.
- A candidate group is all-or-nothing: an unavailable probe or an unreadable file rolls the whole group back (items, cache entries, and its duplicate set), so no partial content is published and the next pass retries — `rollbackGroup()` at `vendor/dsh-harness/packages/context/agent-instructions/src/state.ts:357` (aliases suppressed at `state.ts:366`).
- Cache updates are filtered to changes the renderer actually represented, otherwise a file dropped by the byte budget would be considered already delivered and never retried — `retainedInstructionVersionUpdates` at `vendor/dsh-harness/packages/context/agent-instructions/src/state.ts:214`; the cache stores digests only, never prose (`state.ts:57`).
- Projections must compose against earlier inbox results for the same agent, and `agent/pre-step` awaits all queued projections before composing — `waitForProjections` at `vendor/dsh-harness/packages/context/agent-instructions/src/index.ts:335`, serialization at `index.ts:288`.
- `resolveConfig` ignores stray `dshHome` / `agentsHome` row keys; only `resolveDiscoveryConfig` accepts already-resolved homes, so the plugin must pass the ones it resolved at mount — `vendor/dsh-harness/packages/context/agent-instructions/src/config.ts:92` and `index.ts:141`. Two values for the homes would make discovery and reconciliation disagree.
- The baseline identity embeds `relative(cwd, projectRoot)`, so a cwd change invalidates a resumed baseline; a root recomputed after marker edits reinterprets existing relative scope keys — `vendor/dsh-harness/packages/context/agent-instructions/src/config.ts:77`, TODO at `state.ts:270` (not enforced).
- A project directory named `user-global` or `agents-global` is escaped to `./user-global/...` in model-facing paths, otherwise it would probe the global root — `vendor/dsh-harness/packages/context/agent-instructions/src/render.ts:185`.

## Verify

```
pnpm exec vitest run packages/context/agent-instructions
pnpm run typecheck
pnpm run test:e2e -- packages/context/agent-instructions   # needs DEEPSEEK_API_KEY, self-skips without
```

## Nested package roots

None — this directory is a leaf; `locale/*.json` is message data and `tests/` owns no entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/context/agent-instructions`
<!-- study:end -->
