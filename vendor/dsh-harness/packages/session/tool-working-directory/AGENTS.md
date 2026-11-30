# @deepseek-ai/dsh-tool-working-directory

<!-- study:begin -->
## Scope

This package turns the Session's working directory into one model-callable tool: `working_directory` reads the
effective absolute directory when `cd` is omitted, and enters an existing directory when `cd` is given. It holds
no directory state itself — it registers a single definition on the `tools` registry and delegates validation,
recovery, commit, persistence, and the model-visible change notice to the injected `workingDirectory` service.
What a caller gets is therefore: a `{ cwd }` value, one of four typed failures, a text-only render, and — on a
real change — a `working-directory/change` session event plus an injected user notice.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply()` (registers the tool) | `ctx.plugin(WorkingDirectoryTool)` | `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:19` |
| model tool `working_directory` — read | `working_directory({})` | `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:37` |
| model tool `working_directory` — change | `working_directory({ "cd": "src" })` | `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:39` |
| output renderer | executor calls `output.render(args, { cwd })` → one text block | `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:32` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | read current directory | result `{ value: { cwd }, isError: false }` carrying the Session's effective absolute directory; a recorded directory that no longer exists is recovered to the original project and that commit is announced | `args.cd === undefined` | `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:37` | `working_directory({})` → `{ value: { cwd: "/repo" } }` | default; the true arm; cross: `@deepseek-ai/dsh-working-directory` owns validation and recovery (`vendor/dsh-harness/packages/session/working-directory/src/index.ts:154`) |
| `B02` | change directory | result `{ value: { cwd: <canonical absolute path> } }`; the new directory is committed before the call resolves, appending `working-directory/change` and injecting a "working directory changed from A to B" notice; already-running shells keep their own directory | `args.cd === undefined` | `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:37` | `working_directory({ "cd": "src" })` → the canonical `…/src` | the false arm; relative `cd` resolves against the current directory (`vendor/dsh-harness/packages/session/working-directory/src/index.ts:191`) |
| `B03` | empty `cd` rejected locally | failed result, `error.info` `{ name: "ToolArgsError", code: "INVALID_ARGS" }`, content names `cd must not be empty; omit it to read the current directory`; no read, no commit, no session event | `args.cd === ''` | `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:36` | `working_directory({ "cd": "" })` | this local guard shadows the service's own empty-path check (`vendor/dsh-harness/packages/session/working-directory/src/index.ts:190`), so `WORKING_DIRECTORY_INVALID` is unreachable through this tool |
| `B04` | no calling Agent | failed result, `error.info` `{ name: "ToolContextUnavailableError", code: "TOOL_CONTEXT_UNAVAILABLE" }`, message `working_directory requires an agent Session`; nothing read or written | `exec.agent === undefined` | `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:35` | `tools.execute({ calls })` with no `agent` | runs before `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:36`, so an agent-less `{ "cd": "" }` reports unavailable, not invalid arguments |
| `B05` | directory does not exist | failed result, `error.info` `{ name: "WorkingDirectoryError", code: "WORKING_DIRECTORY_NOT_FOUND" }` naming the requested path; the recorded directory is unchanged | `info?.type !== 'directory'` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:213` | `working_directory({ "cd": "missing" })` | delegates to `@deepseek-ai/dsh-working-directory`; local call site `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:39` |
| `B06` | invalid model arguments | failed result, `INVALID_ARGS` listing every violation; a non-string `cd` never reaches the tool body | `violations.length > 0` | `vendor/dsh-harness/packages/core/tools/src/schema.ts:600` | `working_directory({ "cd": 42 })` | cross: `@deepseek-ai/dsh-tools` validates the definition registered at `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:34` (its `AGENTS.md` row `B15`) |
| `B07` | changing to the same directory | result carries that path, but no `working-directory/change` event and no injected notice, so the transcript shows an unremarked call | `previous === directory` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:221` | `working_directory({ "cd": "." })` from the root | cross: the dependency owns the commit; local call site `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:39`; makes repeated `cd` idempotent |

## Selection paths

```mermaid
flowchart TD
  E1(["working_directory({ cd? }) — vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:21"])
  P0{"violations.length > 0<br/>vendor/dsh-harness/packages/core/tools/src/schema.ts:600"}
  P1{"exec.agent === undefined<br/>vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:35"}
  P2{"args.cd === ''<br/>vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:36"}
  P3{"args.cd === undefined<br/>vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:37"}
  P5{"info?.type !== 'directory'<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:213"}
  P4{"previous === directory<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:221"}
  B06["B06 invalid model arguments"]
  B04["B04 no calling Agent"]
  B03["B03 empty cd rejected"]
  B01["B01 read current directory"]
  B05["B05 directory not found"]
  B07["B07 same directory, no notice"]
  B02["B02 change directory"]
  E1 --> P0
  P0 -- "yes" --> B06
  P0 -- "no" --> P1
  P1 -- "yes" --> B04
  P1 -- "no" --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  P3 -- "yes" --> B01
  P3 -- "no: set()" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P4
  P4 -- "yes" --> B07
  P4 -- "no" --> B02
```

## Invariants and traps

- `cd` must stay optional: it is absent from the schema's `required`, so `{}` is the read path — pinned at
  `vendor/dsh-harness/packages/core/tools/tests/gen-tool-catalog.spec.ts:56`; adding it to `required` turns every
  read into `INVALID_ARGS`.
- The `cd` guard order is load-bearing:
  `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:35` precedes
  `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:36`, so an agent-less empty call reports
  `TOOL_CONTEXT_UNAVAILABLE` and not the argument error.
- The local empty-string guard (`vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:36`) hides
  the service's `WORKING_DIRECTORY_INVALID` (`vendor/dsh-harness/packages/session/working-directory/src/index.ts:190`);
  a model-facing fix for empty `cd` belongs in this file, not in the service.
- Registration is an effect: the tool leaves `ctx.tools.schemas()` when the plugin disposes —
  `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:20`, asserted at
  `vendor/dsh-harness/packages/session/working-directory/tests/working-directory.spec.ts:376`.
- This package caches no directory state; both arms forward `exec.signal`
  (`vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:38`,
  `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:39`), and an abort before the commit
  leaves the recorded directory unchanged
  (`vendor/dsh-harness/packages/session/working-directory/src/index.ts:218`).
- `description` and `parameters`
  (`vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:22`,
  `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:23`) are the model-facing contract and the
  source of the generated tool catalog;
  `vendor/dsh-harness/packages/core/tools/tests/gen-tool-catalog.spec.ts:53` pins this file as the owner of
  `working_directory`, so wording edits regenerate docs.
- The definition declares no `isConcurrencySafe`, so the call is always exclusive in a batch
  (`vendor/dsh-harness/packages/core/tools/src/pipeline.ts:111`) — a sibling call waits instead of overlapping. Not
  asserted in this package's tests.
- "Existing shells and running processes keep their own directories" is documented at
  `vendor/dsh-harness/packages/session/tool-working-directory/src/index.ts:22` and not enforced here: the service
  records the directory only (`vendor/dsh-harness/packages/session/working-directory/src/index.ts:188`).

## Verify

This package ships no tests of its own; its observable behaviour is exercised by the sibling directory service's
composition test.

```
cd vendor/dsh-harness && pnpm vitest run packages/session/working-directory/tests/working-directory.spec.ts -t "exposes reading and changing through the same model tool"
cd vendor/dsh-harness && pnpm vitest run packages/core/tools/tests/gen-tool-catalog.spec.ts
```

Both require installed workspace `node_modules`; this tree is a read-only vendored snapshot, so no build or install
step applies.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/session/tool-working-directory`
<!-- study:end -->
