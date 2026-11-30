# workspace-changes

<!-- study:begin -->
## Scope

Callers get a per-top-level-turn account of which workspace files a turn changed, with line counts and an on-demand before/after comparison of each listed file. The plugin snapshots the git working tree at turn start and turn end through a private object store, copies whole files around each file-tool edit for paths git does not cover, appends one `workspace/changes` Session event per recorded turn carrying only the turn number, and serves the summary and comparison through the `workspaceChanges` service until the Session is disposed. It changes nothing in the repository and nothing in the model's prompt: the product-visible output is the summary, the per-file comparison, and the presence or absence of the event.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported plugin fn `apply(ctx, config)` (named `name`/`inject`/`Config`) | Loader mounts `@deepseek-ai/dsh-workspace-changes` under a context injecting `subprocess` and `fs` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:95` |
| service `workspaceChanges.summary(sessionId, seq)` | `ctx.workspaceChanges.summary(sessionId, seq)` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:117` |
| service `workspaceChanges.diff(sessionId, seq, index, signal)` | `await ctx.workspaceChanges.diff(sessionId, seq, index, signal)` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:118` |
| Session event `workspace/changes` | a client reads `{ type: 'workspace/changes', data: { turn } }` from the Session log, then asks the service for that `seq` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:351` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | snapshot-backed turn summary (default) | one `workspace/changes` event is appended; `summary()` carries git `added`/`deleted` per file plus `snapshot: { before, after }` tree ids | `if (baseline !== null) {` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:309` | a turn that edits `src/a.ts` inside a git repo | default path of the plugin: it needs both a located repository and an available git executable |
| `B02` | subagent Session not recorded | no recorder is created: no event is appended, `summary()`/`diff()` stay undefined for every seq | `origin === 'subagent' \|\| (delegationDepth ?? 0) > 0` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:61` | a delegated child Session whose header carries `origin: 'subagent'` | `cross: dsh-agent` owns `delegationDepth` |
| `B03` | git unavailable | summaries lose the `snapshot` field and git counts; only file-tool captures are listed, and one info line is logged | `outcome.exitCode === 0 ? executable : null` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:85` | macOS with only the `/usr/bin/git` Xcode stub and `xcode-select -p` exiting nonzero | reached only under `if (process.platform !== 'darwin' \|\| executable !== '/usr/bin/git') return executable` (`vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:79`); `resolveExecutable` throwing also yields null (`vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:77`) |
| `B04` | working directory outside a repository | no snapshot is taken; the turn still records, but shell-only edits are absent from `files` | `found.exitCode === 128 && /not a git repository/i.test(found.stderr)` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/git.ts:131` | a Session whose cwd is `~/scratch` with no `.git` above it | any *other* rev-parse failure throws instead of degrading |
| `B05` | record abandoned | no event, no stored summary for that turn; one warning `workspace-changes: <error>` | `paths === undefined \|\| baseline === 'failed' \|\| state.lastToolResultSeq < 0` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:303` | a repo whose turn-end `git diff-tree` exceeds `outputMaxBytes` (default 8388608), or a turn that produced no `tool/result` | the next turn retries from a fresh state |
| `B06` | file cap | `files` holds only the first `maxFiles` in `display` order; `total`, `added`, `deleted` still count every changed file | `sorted.slice(0, this.env.maxFiles)` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:352` | 600 changed files with the default `maxFiles: 500` | cap semantics documented at `vendor/dsh-harness/packages/deliverables/workspace-changes/src/types.ts:30` |
| `B07` | file git reports as binary | listed with `binary: true`, `added`/`deleted` zero, and `diff()` returns `{ kind: 'binary' }` with no lines | `entry.binary ? { refusal: 'binary' } : {` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:317` | a turn that rewrites a committed PNG | refusal is decided at record time, not at `diff()` time |
| `B08` | captured side over the byte cap | listed with `oversized: true` and no counts; `diff()` returns `{ kind: 'oversized' }` | `before.kind === 'oversized' \|\| after.kind === 'oversized'` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:375` | `write` of a 3 MiB file with the default `maxFileBytes: 2097152` | a snapshot side degrades the same way later: `if (blob.size > this.env.maxFileBytes) return OVERSIZED` (`vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:294`); an oversized pair is listed even when unchanged (`vendor/dsh-harness/packages/deliverables/workspace-changes/src/capture.ts:81`) |
| `B09` | captured side holds a NUL byte | listed with `binary: true`, no counts; `diff()` returns `{ kind: 'binary' }` | `isBinary(before) \|\| isBinary(after)` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:378` | the write tool puts a NUL byte into `/tmp/out.bin` outside the repo | probe is the first 8000 bytes (`vendor/dsh-harness/packages/deliverables/workspace-changes/src/capture.ts:12`) |
| `B10` | unchanged capture skipped | the path is absent from `files` and from `total`, so a card never shows a no-op edit | `after === undefined \|\| sameCapture(before, after)` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:345` | rewriting a file with its current bytes | equality is SHA-1 content identity (`vendor/dsh-harness/packages/deliverables/workspace-changes/src/capture.ts:81`) |
| `B11` | empty summary | nothing changed and nothing was announced yet: no event at all; if an earlier in-turn record exists, an empty summary event is appended and supersedes that card | `sorted.length === 0 && state.recordedAfterSeq < 0` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:350` | a turn whose only edit was reverted before `turn/end` | the event still carries only `{ turn }` (`vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:351`) |
| `B12` | summary served (default of `summary()`) | the stored `WorkspaceChangesSummary` is returned for the `seq` of an event this Host appended | `byId.get(sessionId)?.summary(seq)` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:117` | a client asking for the seq of the latest `workspace/changes` event | `undefined` once the Session is disposed (`vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:245`) |
| `B13` | unknown key | `diff()` resolves `undefined` for a seq this Host never recorded or an index past `files`; `summary()` likewise returns `undefined` | `file === undefined \|\| sources === undefined` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:223` | a reopened conversation asking for a seq from before the Host restart | the service wrapper also yields `undefined` for a Session with no recorder (`vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:118`) |
| `B14` | text comparison (default of `diff()`) | `{ kind: 'text', before, after, hunks, coarse: false }` with three context lines and 1-based hunk starts | absent: `sources.refusal !== undefined` (`vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:225`); `before === OVERSIZED \|\| after === OVERSIZED` (`vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:229`) | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:231` | comparing index 0 after a git snapshot recorded one edited text file | sides come from `cat-file blob` or a stored copy; both go through `compareText` |
| `B15` | coarse comparison | one hunk replacing every old line with every new line, `coarse: true`, both sides sent in full | `if (patch === undefined) {` | `vendor/dsh-harness/packages/deliverables/workspace-changes/src/compare.ts:44` | a 40 000-line before/after pair with the default `diffTimeoutMs: 100` | `patch` is `undefined` exactly when `structuredPatch`'s timeout fires (`vendor/dsh-harness/packages/deliverables/workspace-changes/src/compare.ts:41`) |

## Selection paths

Recording path (plugin `apply` and the per-turn recorder):

```mermaid
flowchart TD
  E1(["apply(ctx, config) — vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:95"])
  P2{"origin === 'subagent' || (delegationDepth ?? 0) > 0<br/>vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:61"}
  P3{"outcome.exitCode === 0 ? executable : null<br/>vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:85"}
  P4{"found.exitCode === 128 && /not a git repository/i.test(found.stderr)<br/>vendor/dsh-harness/packages/deliverables/workspace-changes/src/git.ts:131"}
  P5{"paths === undefined || baseline === 'failed' || state.lastToolResultSeq < 0<br/>vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:303"}
  P6{"baseline !== null<br/>vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:309"}
  P7{"entry.binary<br/>vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:317"}
  P8{"before.kind === 'oversized' || after.kind === 'oversized'<br/>vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:375"}
  P9{"isBinary(before) || isBinary(after)<br/>vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:378"}
  P10{"after === undefined || sameCapture(before, after)<br/>vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:345"}
  P11{"sorted.length === 0 && state.recordedAfterSeq < 0<br/>vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:350"}
  P12{"sorted.slice(0, this.env.maxFiles)<br/>vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:352"}
  B01["B01 snapshot-backed summary"]
  B02["B02 subagent not recorded"]
  B03["B03 git unavailable"]
  B04["B04 outside a repository"]
  B05["B05 record abandoned"]
  B06["B06 file cap"]
  B07["B07 git binary file"]
  B08["B08 captured side oversized"]
  B09["B09 captured side binary"]
  B10["B10 unchanged capture skipped"]
  B11["B11 empty summary"]
  E1 --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "null" --> B03
  P3 -- "executable" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P6
  P6 -- "yes" --> P7
  P6 -- "no" --> P10
  P7 -- "yes" --> B07
  P7 -- "no" --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> P9
  P9 -- "yes" --> B09
  P9 -- "no" --> P11
  P11 -- "yes" --> B11
  P11 -- "no" --> P12
  P12 -- "over cap" --> B06
  P12 -- "within cap" --> B01
```

Serving path (`summary()` and `diff()`):

```mermaid
flowchart TD
  E2(["ctx.workspaceChanges.summary(sessionId, seq) — vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:117"])
  E3(["ctx.workspaceChanges.diff(sessionId, seq, index, signal) — vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:118"])
  P13{"byId.get(sessionId)?.summary(seq)<br/>vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:117"}
  P14{"file === undefined || sources === undefined<br/>vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:223"}
  P17{"patch === undefined<br/>vendor/dsh-harness/packages/deliverables/workspace-changes/src/compare.ts:44"}
  B12["B12 summary served"]
  B13["B13 undefined for unknown key"]
  B14["B14 text comparison"]
  B15["B15 coarse comparison"]
  E2 --> P13
  P13 -- "recorder and seq found" --> B12
  P13 -- "no recorder or no record" --> B13
  E3 --> P14
  P14 -- "yes" --> B13
  P14 -- "no" --> P17
  P17 -- "no" --> B14
  P17 -- "yes" --> B15
```

## Invariants and traps

- Config is validated at load and refuses non-integers and zero: `if (!Number.isSafeInteger(value) || value < 1) throw new Error(...)` names the field; `timeoutMs=30000`, `outputMaxBytes=8388608`, `maxFiles=500`, `maxFileBytes=2097152`, `diffTimeoutMs=100` — enforced at `vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:100` and `vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:51`.
- A summary is addressable only by the appended event's `seq`; the record map is written right after the append, so nothing else can name a summary — enforced at `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:353`.
- `agent/turn-stopping` records inside the turn (so an aborted or steered turn still yields a card), and `turn/end` records again only when tool results settled after the last attempt — enforced at `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:193`.
- `tools/pre-execute` awaits the recorder chain before the tool runs, so no mutation can overtake its baseline snapshot or first capture — enforced at `vendor/dsh-harness/packages/deliverables/workspace-changes/src/index.ts:184`.
- Coverage rule: a captured path inside the repository is listed only when `check-ignore` reports it ignored; outside the repository it is listed unless it lies under `/tmp` or the platform temp directory — enforced at `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:339`.
- Nested repositories and submodules are gitlinks; captured files under one are dropped even when a file tool edited them — enforced at `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:331`.
- Snapshots write only into the Session's private object store, with the repository's objects attached read-only as an alternate — enforced at `vendor/dsh-harness/packages/deliverables/workspace-changes/src/git.ts:139`.
- `git add --ignore-errors` exit code 1 is accepted, because it names an unreadable file rather than a failed snapshot — enforced at `vendor/dsh-harness/packages/deliverables/workspace-changes/src/git.ts:167`.
- A turn's state object is replaced at `turn/start`, so queued work of an interrupted turn keeps that turn's captures — enforced at `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:131`.
- Disposal aborts queued work, clears records, then removes the temporary directory; a diff read racing disposal resolves `undefined` instead of throwing — enforced at `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:234` and `vendor/dsh-harness/packages/deliverables/workspace-changes/src/recorder.ts:247`.
- `git 2.13` or later is required for `rev-parse --absolute-git-dir`; another rev-parse failure aborts the turn with a warning rather than degrading to capture-only — not enforced, only documented at `vendor/dsh-harness/packages/deliverables/workspace-changes/README.md:90`.

## Verify

Run from the repository root `vendor/dsh-harness/`, cheapest first:

```
pnpm vitest run packages/deliverables/workspace-changes/tests/compare.spec.ts packages/deliverables/workspace-changes/tests/numstat.spec.ts
pnpm vitest run packages/deliverables/workspace-changes/tests
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; `tests/` and `locale/` carry no entry point of their own.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/deliverables/workspace-changes`
<!-- study:end -->
