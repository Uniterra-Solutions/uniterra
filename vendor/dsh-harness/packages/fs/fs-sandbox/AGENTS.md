# fs-sandbox

<!-- study:begin -->
## Scope

The sandbox-enforcing implementation of the `ctx.fs` seam: it registers as `ctx.fs` instead of `dsh-fs-local` and puts a per-call policy fence in front of the five mutations (`writeText`, `editText`, `patchText`, `deleteFile`, `moveFile`) while every read, stat, list and watch still behaves exactly as `fs-local`. A caller supplies a `SandboxExecutionPolicy` per call (the tool layer resolves the session's mode and cwd into one) or omits it; `read-only` denies the mutation with a structured `FS_SANDBOX_DENIED`, `workspace-write` permits it only when the target re-canonicalizes under the workspace root, a granted extra directory, `/tmp` or `os.tmpdir()`, and `danger-full-access` delegates unfenced. It is a policy check in trusted code over a model-controlled path, not a kernel boundary: untrusted *code* isolation stays `ctx.shell`'s job.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin load (registers `ctx.fs`) | `ctx.plugin(SandboxedFileSystem, { cwd, diffBasisMaxBytes })` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:55` |
| exported fn / capability fact | `fs.sandboxMode` (getter) | `vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:65` |
| exported fn / mutation | `fs.writeText(target, content, expected?, signal?, sandboxPolicy?)` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:80` |
| exported fn / mutation | `fs.editText(target, edit, expected?, signal?, sandboxPolicy?)` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:101` |
| exported fn / mutation | `fs.patchText(target, hunks, expected?, signal?, sandboxPolicy?)` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:115` |
| exported fn / mutation | `fs.deleteFile(target, expected?, signal?, sandboxPolicy?)` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:126` |
| exported fn / mutation | `fs.moveFile(source, destination, options, signal?, sandboxPolicy?)` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:136` |
| exported fn / containment predicate | `isPathUnder(path, root, caseSensitive?)` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/containment.ts:58` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default policy resolution | with no `sandboxPolicy` argument the mode comes from `ctx.sandboxPolicy.resolve()`, so the deployment's `mode` (service schema default `read-only`, `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:138`) decides, not a local constant | `sandboxPolicy ?? this.ctx.sandboxPolicy.resolve()` + config `mode` (default `read-only`) | `vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:157` | a direct `fs.writeText(target,'x')` from a consumer plugin while the session runs `workspace-write` | default; `cross: dsh-sandbox-policy` owns `defaultMode` and the mode/cwd precedence (`sandbox-policy/src/index.ts:215`); `dsh-tool-fs` always passes the argument (`vendor/dsh-harness/packages/fs/tool-fs/src/write.ts:124`) |
| `B02` | unfenced mutation | the caller's own `target` is written/edited/deleted/moved: no re-resolve, no containment, an outside path lands | `mode === 'danger-full-access'` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:159` | `writeText('/etc/hosts', …)` with a `danger-full-access` policy | checked before `read-only`, so a wider mode wins; no fresh target is returned, so this mode does not refresh symlinks |
| `B03` | read-only denial | `FS_SANDBOX_DENIED` with message `cannot write "<displayPath>": file access denied under read-only mode`; nothing on disk touched, and the target is never even resolved | `mode === 'read-only'` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:160` | `editText(existingFile, …)` while the session is `read-only` | fires before any stat, so it also fires for a non-existent path; tools render it as `[sandbox: file access denied under read-only mode]` plus the escalation hint |
| `B04` | contained mutation | the mutation lands on the FRESH canonical target (the one that was checked), so a symlinked ancestor swapped after tool resolution is written where it now points | `await isPathUnder(fresh.targetKey, root)` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:169` | `writeText(<workspace>/new.txt)` under `workspace-write` → `operation: 'create'` | `cross: dsh-sandbox` owns the root set: `writableRoots` adds workspace + extra grants + `/tmp` + `os.tmpdir()` (`vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:105`), so a temp-area write takes this branch too; success shape is the inherited `FsWriteOutcome` |
| `B05` | workspace-write denial | `FS_SANDBOX_DENIED` with message `cannot write "<displayPath>": file access denied under workspace-write mode`; no file created, an existing target unchanged | `!contained` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:174` | `writeText('/tmp/../etc/x')`, a `..` traversal, or a symlinked directory inside the workspace pointing out | the loop runs over every writable root before this fires; denial text names the original `displayPath`, not the fresh key |
| `B06` | move fences both endpoints | a move whose destination is outside is refused with both files untouched and no rename attempted; under `read-only` the source check refuses first | `await this.checkedTarget(destination, sandboxPolicy)` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:141` | `moveFile(<workspace>/a.txt, /outside/b.txt)` → `FS_SANDBOX_DENIED`, `a.txt` still present | source is checked at `:140` before the destination, and `super.moveFile` runs only after both (`:142`), so a denial is atomic |
| `B07` | capability fact | `fs.sandboxMode` reports the deployment default, which the tool layer reads to decide whether an escalation hint is offered | `ctx.sandboxPolicy.defaultMode` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:61` | `ctx.plugin(SandboxedFileSystem, …)` with `mode: 'workspace-write'` on the policy service → `fs.sandboxMode === 'workspace-write'` | default for this getter; `cross: dsh-sandbox-policy` owns the value; the injected service is declared at `:56`, so the plugin fails to load without it |
| `B08` | lexical containment fast path | an equal path or a descendant spelling is accepted with zero filesystem access | `isLexicallyUnder(path, root, caseSensitive)` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/containment.ts:63` | `isPathUnder('/ws/child.txt', '/ws')` → `true` | prefix comparison appends `sep` unless the root already ends in it (`containment.ts:28`), so `/ws2` is not under `/ws` |
| `B09` | Windows case folding | on win32 the lexical comparison lowercases both sides, so casing variants of the workspace are contained; on POSIX an upper/lower mismatch is not | `process.platform !== 'win32'` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/containment.ts:61` | `isPathUnder('/WS/Child', '/ws', false)` → `true`; the same call with `caseSensitive=true` → falls through to the identity walk | default argument, so every caller that omits `caseSensitive` inherits host behavior |
| `B10` | missing writable root | a root that cannot be stat'ed matches nothing: containment is `false` and the call becomes a `B05` denial rather than an error | `!rootInfo` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/containment.ts:66` | a policy root deleted while the session is live | conservative on purpose (`vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:65` keeps a missing root as spelled) |
| `B11` | identity fallback | an alias-equivalent root (Windows 8.3 long name, casing, symlinked root) is accepted by walking the target's existing ancestors and comparing `dev`/`ino` | `ancestorInfo && sameIdentity(ancestorInfo, rootInfo)` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/containment.ts:71` | `isPathUnder(<realpath>/missing/file.txt, <symlinkAliasOfRealRoot>)` → `true` | runs only after the lexical path failed; `sameIdentity` compares `dev` and `ino` (`containment.ts:42`) |
| `B12` | containment default: walk exhausted | reaching the filesystem root without an identity match answers `false`, so the mutation is denied by `B05` | `parent === ancestor` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/containment.ts:73` | `isPathUnder('/outside/file.txt', '/ws')` → `false` | default of `isPathUnder`; a regular-file path segment is treated as absent (`ENOTDIR`, `containment.ts:13`), not as containment |
| `B13` | inspection fault is an IO error | an errno outside the missing set surfaces as `FsError` `FS_IO_ERROR` from `fsErrorFromErrno`, not as a sandbox denial, so the mutation fails with a different code and message | `MISSING_CODES.has(code)` | `vendor/dsh-harness/packages/fs/fs-sandbox/src/containment.ts:17` | a self-referencing symlink as the target (`ELOOP`) → `code: 'FS_IO_ERROR'` | the set is `{'ENOENT','ENOTDIR'}` (`containment.ts:13`) and the rethrow is at `:37`; `cross: dsh-fs` maps the errno (`vendor/dsh-harness/packages/fs/fs/src/errno.ts:31`) |

## Selection paths

Mutation flow. `B01` is the default row: when the caller omits the policy argument, the deployment default governs the call and the same dispatch below applies. Precedence is positional — `danger-full-access` is tested first, `read-only` second, and every other mode string falls through to the `workspace-write` containment path (there is no explicit `workspace-write` arm).

```mermaid
flowchart TD
  M(["ctx.fs.writeText / editText / patchText / deleteFile / moveFile"])
  P0{"sandboxPolicy ?? this.ctx.sandboxPolicy.resolve()<br/>vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:157"}
  B01["B01 deployment default mode governs the call (default)"]
  MV{"await this.checkedTarget(destination, sandboxPolicy)<br/>vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:141"}
  B06["B06 move refused before either file changes"]
  PD{"mode === 'danger-full-access'<br/>vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:159"}
  B02["B02 unfenced mutation at the caller's target"]
  PR{"mode === 'read-only'<br/>vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:160"}
  B03["B03 FS_SANDBOX_DENIED, no filesystem access"]
  CH{"await isPathUnder(fresh.targetKey, root)<br/>vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:169"}
  B04["B04 mutation lands on the fresh target"]
  NC{"!contained<br/>vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:174"}
  B05["B05 FS_SANDBOX_DENIED under workspace-write"]
  SM(["ctx.fs.sandboxMode"])
  B07["B07 deployment default advertised"]
  M -- "sandboxPolicy argument omitted" --> P0
  M -- "moveFile only" --> MV
  MV -- "either endpoint refused" --> B06
  MV -- "both endpoints checked" --> P0
  P0 -- "per-call policy resolved" --> PD
  P0 -- "no argument" --> B01
  PD -- "yes" --> B02
  PD -- "no" --> PR
  PR -- "no" --> CH
  PR -- "yes" --> B03
  CH -- "contained" --> B04
  CH -- "no root matched" --> NC
  NC -- "not contained" --> B05
  SM -- "constructor read" --> B07
```

Containment predicate (`isPathUnder`), the `workspace-write` half of `B04`/`B05`. Each ancestor is stat'ed; a missing one is skipped, any other errno leaves the check as an IO error.

```mermaid
flowchart TD
  IU(["isPathUnder(path, root, caseSensitive?)"])
  CS{"process.platform !== 'win32'<br/>vendor/dsh-harness/packages/fs/fs-sandbox/src/containment.ts:61"}
  B09["B09 win32 case-folds both sides"]
  LX{"isLexicallyUnder(path, root, caseSensitive)<br/>vendor/dsh-harness/packages/fs/fs-sandbox/src/containment.ts:63"}
  B08["B08 lexical containment accepted"]
  MR{"!rootInfo<br/>vendor/dsh-harness/packages/fs/fs-sandbox/src/containment.ts:66"}
  B10["B10 missing root matches nothing"]
  ID{"ancestorInfo && sameIdentity(ancestorInfo, rootInfo)<br/>vendor/dsh-harness/packages/fs/fs-sandbox/src/containment.ts:71"}
  B11["B11 alias identity accepted"]
  WK{"parent === ancestor<br/>vendor/dsh-harness/packages/fs/fs-sandbox/src/containment.ts:73"}
  B12["B12 walk exhausted: not contained (default)"]
  ST{"MISSING_CODES.has(code)<br/>vendor/dsh-harness/packages/fs/fs-sandbox/src/containment.ts:17"}
  B13["B13 FS_IO_ERROR, not a sandbox denial"]
  IU --> CS
  CS -- "win32" --> B09
  CS -- "posix" --> LX
  LX -- "yes" --> B08
  LX -- "no" --> MR
  MR -- "root absent" --> B10
  MR -- "root present" --> ID
  ID -- "alias match" --> B11
  ID -- "no match" --> WK
  WK -- "filesystem root reached" --> B12
  WK -- "next ancestor" --> ST
  ST -- "missing, skipped" --> WK
  ST -- "other errno" --> B13
```

## Invariants and traps

- **Only the five mutators are fenced.** `readText`, `streamText`, `stat`, `list`, `watch` are inherited untouched, so no read ever produces `FS_SANDBOX_DENIED` and no policy argument is threaded to them — enforced by the override set at `vendor/dsh-harness/packages/fs/fs-sandbox/src/index.ts:55`, `:80`–`:143`; `read-only` therefore never blocks observation.
- **The mutated target is the checked target.** `checkedTarget` returns the fresh `resolve()` result (`index.ts:166`, `:177`) and each override passes *that* to `super` (`index.ts:87`, `:108`, `:119`, `:129`, `:142`); reusing the caller's `target.targetKey` would reopen the resolve-to-syscall gap and is the one edit that silently breaks the TOCTOU narrowing.
- **A denial is raised before any effect.** For writes/edits/patch/delete the throw precedes the inherited call; for a move both endpoints are checked before `super.moveFile` (`index.ts:140`–`:142`), which is what keeps a refused move from half-applying.
- **`danger-full-access` deliberately skips the re-resolve** (`index.ts:159` returns the caller's target), so in that mode the mutated identity is the tool's own `targetKey`; adding a fresh resolve there would change which file is touched for symlinked targets.
- **There is no explicit `workspace-write` arm.** The two `if`s at `index.ts:159`–`:160` are followed directly by containment; any mode value that is neither literal is fenced as `workspace-write`, so a malformed policy fails closed rather than open.
- **Both sides of containment are canonical.** `fresh.targetKey` (a realpath-derived key, `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:183`) is compared against canonical roots from `writableRoots`, which is why the lexical fast path is meaningful at all; feeding a raw display path here would make every spelling-sensitive check lie.
- **No sandbox knob is configurable here.** `Config` is `LocalConfig` verbatim (`index.ts:45`) and the mode/root live in `ctx.sandboxPolicy` (`index.ts:56`, `:61`); adding a local `mode` field would create a second source of truth for the fence.
- **Missing roots deny; unreadable roots error.** `!rootInfo` answers `false` (`containment.ts:66`) while a non-`ENOENT`/`ENOTDIR` errno is rethrown as `FS_IO_ERROR` (`containment.ts:37`); the two failure classes are what separate "this root does not exist" from "the check itself broke".
- **A residual TOCTOU is accepted, not closed.** The fence is trusted code over a model-controlled path, and a symlink ancestor swapped between the containment re-check and the syscall is only narrowed (`index.ts:10`–`:18`) — not enforced; kernel-grade isolation belongs to `ctx.shell`.

## Verify

```
pnpm vitest run packages/fs/fs-sandbox/tests/containment.spec.ts
pnpm vitest run packages/fs/fs-sandbox/tests
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds only `index.ts` (the fence) and `containment.ts` (the predicate); `tests/` holds the two specs and is not a unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/fs/fs-sandbox`
<!-- study:end -->
