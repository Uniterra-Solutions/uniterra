# tool-present

<!-- study:begin -->
## Scope

This plugin gives a model one action, `present`, that declares already-existing files as turn deliverables. The caller supplies 1..`maxFiles` paths; the plugin proves each path is an existing regular file through the Session filesystem, rewrites it to an absolute `processPath` result, and — only after the enclosing call's final `tools/result` is successful — appends one `deliverables/presented` event to the calling Session. No bytes are read, copied, or attached; consumers open the source path. A parent agent must call `present` itself for files a subagent created (`README.md:46`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin mount | `- name: '@deepseek-ai/dsh-tool-present'` with `config.maxFiles` | `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:33` |
| Tool `present` | `present({ files: [{ path, description? }] })` | `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:78` |
| Session event `deliverables/presented` | read from the Session log by host/Web consumers after the turn | `vendor/dsh-harness/packages/deliverables/tool-present/src/types.ts:15` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | mount registers `present` | `ctx.tools.get('present', agent)` resolves for the mount's scope; schema requires `files`, output is `{turn, files}`; dispose removes it | `maxFiles: z.number().default(8)` | `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:22` | mount with no `config` → ceiling 8; test mounts `{ maxFiles: 2 }` (`tests/present.spec.ts:68`) | default for the mount entry point; ceiling enforced at `src/index.ts:82` |
| `B02` | mount rejected | plugin load throws `present requires a positive integer maxFiles`; no tool registered | `!Number.isSafeInteger(config.maxFiles) \|\| config.maxFiles < 1` | `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:34` | `config: { maxFiles: 0 }`, `1.5`, or `Infinity` (`tests/present.spec.ts:168`) | fails before `ctx.tools.register` (`src/index.ts:35`) |
| `B03` | declaration committed | result `{turn, files}` with each `path` absolute; rendered text `Presented <path>` per file, newline-joined; one pending entry recorded for this execution | `type: 'array', required: true` | `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:47` | `present({files:[{path:'报告.docx',description:'Report'}]})` → `Presented /tmp/…/报告.docx` (`tests/present.spec.ts:85-91`) | default for the tool entry point; schema requires `path` too (`src/index.ts:53`), commits at `src/index.ts:97-98`, text from `render` (`src/index.ts:76`) |
| `B04` | no agent session | `ToolContextUnavailableError` / `TOOL_CONTEXT_UNAVAILABLE`; no result value | `exec.agent === undefined` | `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:79` | execute the tool fixture without `agent` (`tests/present.spec.ts:175`) | cross: `dsh-agent` owns the scoped execution context |
| `B05` | outside an open turn | same `TOOL_CONTEXT_UNAVAILABLE` error; nothing recorded | `boundary.openTurnStartSeq === null` | `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:81` | append `turn/end {turn:1}` then call (`tests/present.spec.ts:179-182`) | cross: `dsh-agent` projection nulls the field on `turn/end` (`vendor/dsh-harness/packages/core/agent/src/projection.ts:42`) |
| `B06` | file count out of range | `ToolArgsError` / `INVALID_ARGS`, message `present accepts 1 to <maxFiles> files`; no delivery | `args.files.length === 0 \|\| args.files.length > config.maxFiles` | `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:82` | `maxFiles: 2` with three files (`tests/present.spec.ts:151`) | the limit boundary and the empty case are one guard; message interpolates the config value |
| `B07` | blank path | `ToolArgsError` / `INVALID_ARGS`, message `present requires a non-empty file path`; later files are not inspected | `file.path.trim().length === 0` | `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:87` | `{files:[{path:''}]}` or `'   '` (`tests/present.spec.ts:147`) | per-file guard inside the loop, after the count guard |
| `B08` | final path not a regular file | `FsError` / `FS_NOT_REGULAR_FILE`, message `Cannot present <path>: not a regular file` | `entry !== undefined && entry.type !== 'file'` | `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:89` | `{path:'.'}` (`tests/present.spec.ts:149`) or a final symlink to a file (`tests/present.spec.ts:201-207`) | pre-resolve `lstat`; `entry === undefined` falls through to `B09` |
| `B09` | target missing | `FsError` / `FS_NOT_FOUND`, message `Cannot present <path>: file not found. Check the path, create the file if needed, and retry.` | `info === undefined` | `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:92` | `{path:'missing'}` (`tests/present.spec.ts:148`) | checked on the resolved target, so dangling relative segments also land here |
| `B10` | target replaced after resolve | `FsError` / `FS_NOT_REGULAR_FILE` from the second metadata read | `info.type !== 'file'` | `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:93` | file replaced by a directory between `resolve` and `stat` (`tests/present.spec.ts:211-218`) | the two stat checks are deliberate; the TOCTOU window before a host opens the file remains (`README.md:92`) |
| `B11` | aborted before commit | the call rejects with the abort reason; no pending entry, so no durable event even if a later result arrives | `exec.signal.throwIfAborted()` | `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:96` | user cancels while `ctx.fs.stat` is in flight for a valid path | runs after all files validated, immediately before `pending.set` (`src/index.ts:97`) |
| `B12` | no durable event | `deliverables/presented` is absent from the Session even though `execute` returned files | `delivery === undefined \|\| result.isError` | `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:104` | `tools/post-execute` returns `{kind:'block'}` (`tests/present.spec.ts:131-136`); or a same-name scoped replacement executed the call (`tests/present.spec.ts:98-115`) | publish is deferred to the result phase (`src/index.ts:101-108`); `delivery === undefined` covers calls this instance did not execute |
| `B13` | durable delivery published | exactly one `deliverables/presented` event `{turn, callId, files}` on the calling Session | `ctx.on('tools/result', (exec, result) => {` | `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:101` | successful `present` then successful final result (`tests/present.spec.ts:90`) | default for the result-phase entry point; pending is deleted at `src/index.ts:103`, so dual ancestor+agent mounts still record once (`tests/present.spec.ts:118-126`) |

## Selection paths

```mermaid
flowchart TD
  M(["mount: - name: '@deepseek-ai/dsh-tool-present'<br/>vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:33"])
  C{"!Number.isSafeInteger(config.maxFiles) || config.maxFiles < 1<br/>vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:34"}
  B02["B02 mount rejected"]
  B01["B01 present registered, maxFiles default 8"]
  T(["present({ files: [{ path, description? }] })<br/>vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:78"])
  P1{"exec.agent === undefined<br/>vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:79"}
  B04["B04 no agent session"]
  P2{"boundary.openTurnStartSeq === null<br/>vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:81"}
  B05["B05 outside an open turn"]
  P3{"args.files.length === 0 || args.files.length > config.maxFiles<br/>vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:82"}
  B06["B06 file count out of range"]
  P4{"file.path.trim().length === 0<br/>vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:87"}
  B07["B07 blank path"]
  P5{"entry !== undefined && entry.type !== 'file'<br/>vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:89"}
  B08["B08 final path not a regular file"]
  P6{"info === undefined<br/>vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:92"}
  B09["B09 target missing"]
  P7{"info.type !== 'file'<br/>vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:93"}
  B10["B10 target replaced after resolve"]
  P8{"exec.signal.throwIfAborted()<br/>vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:96"}
  B11["B11 aborted before commit"]
  B03["B03 declaration committed"]
  R(["tools/result<br/>vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:101"])
  P9{"delivery === undefined || result.isError<br/>vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:104"}
  B12["B12 no durable event"]
  B13["B13 deliverables/presented appended"]

  M --> C
  C -- "yes" --> B02
  C -- "no" --> B01
  T --> P1
  P1 -- "yes" --> B04
  P1 -- "no" --> P2
  P2 -- "yes" --> B05
  P2 -- "no" --> P3
  P3 -- "yes" --> B06
  P3 -- "no" --> P4
  P4 -- "yes" --> B07
  P4 -- "no" --> P5
  P5 -- "yes" --> B08
  P5 -- "no" --> P6
  P6 -- "yes" --> B09
  P6 -- "no" --> P7
  P7 -- "yes" --> B10
  P7 -- "no" --> P8
  P8 -- "aborted" --> B11
  P8 -- "no throw" --> B03
  R --> P9
  P9 -- "yes" --> B12
  P9 -- "no" --> B13
```

## Invariants and traps

- Stored paths are absolute: the file's `path` is replaced with `ctx.fs.processPath(target)` at commit time, so a later working-directory change cannot redirect a delivered file — enforced at `vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts:94`.
- An event is required-on-read: `deliverables/presented` is declared in `SessionEventMap` without `ignorable`, so readers of a Session that lacks it must not treat the log as a valid new-format stream — declared at `vendor/dsh-harness/packages/deliverables/tool-present/src/types.ts:15`.
- The pending entry is written only after *every* file validates and the abort check passes (`src/index.ts:82-97`), so a partially failed call can never publish a subset; the loop throws on the first bad file.
- Publishing happens in the result phase, not in `execute` (`src/index.ts:101-108`); a result that `tools/post-execute` blocks is an error result and therefore silent — covered by `tests/present.spec.ts:128-137`.
- `pending.delete(exec)` runs before the guard (`src/index.ts:103`), making each `ToolExecution` deliverable at most once even when ancestor and agent scopes both mount the plugin.
- Two metadata checks (`lstat` at `src/index.ts:88`, `stat` at `src/index.ts:91`) close the directory/symlink case but not the window between the check and a desktop application opening the file — not enforced (`README.md:92`).
- No file bytes are read or copied; the test pins this by spying `readBytes` — not enforced in `src/index.ts` (`tests/present.spec.ts:84,92`).
- A Session with no usable working directory fails before any file check: `ctx.workingDirectory.ensure` (`src/index.ts:83`) can reject with `WORKING_DIRECTORY_UNAVAILABLE`, owned by `dsh-working-directory` (`vendor/dsh-harness/packages/session/working-directory/src/index.ts:154`), and the test only asserts `isError` for that case (`tests/present.spec.ts:183-186`).

## Verify

```
sed -n '78,110p' vendor/dsh-harness/packages/deliverables/tool-present/src/index.ts
pnpm vitest run packages/deliverables/tool-present/tests/present.spec.ts
pnpm run build:check
```

## Nested package roots

None — this directory is a leaf; `locale/` holds translated package pages, not a unit that owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/deliverables/tool-present`
<!-- study:end -->
