# @deepseek-ai/dsh-fs

<!-- study:begin -->
## Scope

This is the filesystem capability seam, not a filesystem. It exports the abstract `FileSystem` service that a deployment mounts exactly once as `ctx.fs`, so a consuming plugin can resolve a path to a stable `FsTarget` and then read, list, watch, write, edit, patch, delete, or move through that target without knowing whether the bytes live on the host, in a sandbox, or over SSH. The provider owns identity, process paths, decoding, binary rejection, containment, and atomicity; this directory owns the vocabulary those operations trade in — `FsTarget`/`FsVersion`, the write-intent and outcome unions, the 16 stable `FsError` codes shared with transport validators, the `fsErrorFromErrno` classifier, and the four `fs/*` decision events. Every method here is abstract or a base default: the base class supplies only the "this provider does not do that" answers, and no mutation happens in this package.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported `FileSystem` (abstract; default and named export) | `class X extends FileSystem`, mounted with `ctx.plugin(X)` | `vendor/dsh-harness/packages/fs/fs/src/index.ts:104` |
| `ctx.fs` service (registered under the name `fs`) | `ctx.fs.resolve('a.txt')`, then any provider method | `vendor/dsh-harness/packages/fs/fs/src/index.ts:106` |
| `watch()` base default | `ctx.fs.watch(target, changed, signal)` | `vendor/dsh-harness/packages/fs/fs/src/index.ts:117` |
| `sandboxMode` capability fact | `ctx.fs.sandboxMode` | `vendor/dsh-harness/packages/fs/fs/src/index.ts:136` |
| `processPathFromHostPath()` base default | `ctx.fs.processPathFromHostPath('/host/a.png')` | `vendor/dsh-harness/packages/fs/fs/src/index.ts:169` |
| `fsErrorFromErrno()` (re-exported) | `fsErrorFromErrno('read', displayPath, err)` | `vendor/dsh-harness/packages/fs/fs/src/errno.ts:18` |
| `FsError` | `new FsError(message, 'FS_NOT_FOUND', { cause })` | `vendor/dsh-harness/packages/fs/fs/src/types.ts:218` |
| `FS_ERROR_CODES` | `FS_ERROR_CODES.includes(error.code)` | `vendor/dsh-harness/packages/fs/fs/src/types.ts:190` |
| `FsTargetKey` / `FsVersion` brand factories | `FsTargetKey(realpath)` | `vendor/dsh-harness/packages/fs/fs/src/types.ts:24` |
| event `fs/write-intent` (waterfall, single slot) | `ctx.waterfall('fs/write-intent', target, actor, () => undefined)` | `vendor/dsh-harness/packages/fs/fs/src/index.ts:67` |
| event `fs/edit-intent` (waterfall, single slot) | `ctx.waterfall('fs/edit-intent', target, actor, next)` | `vendor/dsh-harness/packages/fs/fs/src/index.ts:75` |
| event `fs/delete-intent` (waterfall, single slot) | `ctx.waterfall('fs/delete-intent', target, actor, next)` | `vendor/dsh-harness/packages/fs/fs/src/index.ts:83` |
| event `fs/observed` (emit, synchronous recorders) | `ctx.emit('fs/observed', target, observation, actor)` | `vendor/dsh-harness/packages/fs/fs/src/index.ts:93` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | watch unsupported | `watch()` rejects with `FsError` code `FS_IO_ERROR`; no watcher, caller closes nothing | `new FsError('Filesystem watching is not supported by this provider.', 'FS_IO_ERROR')` | `vendor/dsh-harness/packages/fs/fs/src/index.ts:121` | a provider that does not override `watch`, watched for `a.txt` (`vendor/dsh-harness/packages/fs/fs/tests/service.spec.ts:155`) | default of the `watch` entry point |
| `B02` | watch aborted before init | rejects with the signal's own abort reason, not `FsError`/`FS_IO_ERROR`; checked before B01 | `signal.throwIfAborted()` | `vendor/dsh-harness/packages/fs/fs/src/index.ts:120` | `watch(t, cb, AbortSignal.abort())` on the same unsupported provider | precedence: abort wins over B01 |
| `B03` | no confinement advertised | `ctx.fs.sandboxMode === undefined`; the tool layer advertises no default mode and no escalation fields | `return undefined` | `vendor/dsh-harness/packages/fs/fs/src/index.ts:137` | a bare/fake backend (`vendor/dsh-harness/packages/fs/fs/tests/service.spec.ts:97`) | default; `cross: dsh-tool-fs` reads it at `vendor/dsh-harness/packages/fs/tool-fs/src/sandbox.ts:45`; `dsh-fs-sandbox` overrides it |
| `B04` | host path unmapped | `processPathFromHostPath(hostPath)` returns `undefined`; callers cannot hand that host file to this execution world | `return undefined` | `vendor/dsh-harness/packages/fs/fs/src/index.ts:171` | attachment mapping through a fake backend, `undefined` (`vendor/dsh-harness/packages/fs/fs/tests/service.spec.ts:98`) | default; `cross: dsh-llm` attachment headers at `vendor/dsh-harness/packages/llm/llm-deepseek/src/host.ts:76`, and `tool-office` refuses the directory when it is `undefined` at `vendor/dsh-harness/packages/document/tool-office/src/index.ts:396` |
| `B05` | errno classifier passthrough | the caught value is returned unchanged: an existing `FsError` keeps its code, and a defect without a string `code` is not wrapped | `if (error instanceof FsError \|\| !(error instanceof Error) \|\| !('code' in error) \|\| typeof error.code !== 'string') return error` | `vendor/dsh-harness/packages/fs/fs/src/errno.ts:19` | `fsErrorFromErrno('read', 'x', new FsError('nope', 'FS_STALE_VERSION'))` | first arm of `fsErrorFromErrno`, before the switch |
| `B06` | missing / not a directory | `FsError` code `FS_NOT_FOUND`, message `cannot {op} "{path}": not found`, original errno as `cause` | `case 'ENOTDIR':` | `vendor/dsh-harness/packages/fs/fs/src/errno.ts:23` | read of a missing file, `ENOENT` | shares the arm with `case 'ENOENT':` (`vendor/dsh-harness/packages/fs/fs/src/errno.ts:22`) |
| `B07` | permission denied | `FsError` code `FS_PERMISSION_DENIED`, message `cannot {op} "{path}": permission denied` | `case 'EPERM':` | `vendor/dsh-harness/packages/fs/fs/src/errno.ts:26` | read of a `chmod 000` file | shares the arm with `case 'EACCES':` (`vendor/dsh-harness/packages/fs/fs/src/errno.ts:25`) |
| `B08` | directory where a file is required | `FsError` code `FS_NOT_REGULAR_FILE`, message `cannot {op} "{path}": not a regular file` | `case 'EISDIR':` | `vendor/dsh-harness/packages/fs/fs/src/errno.ts:28` | `readText` on a directory path | one of the codes a policy layer maps to "not a regular file" |
| `B09` | any other errno | `FsError` code `FS_IO_ERROR`, message `cannot {op} "{path}": {errno message}`, original error as `cause` | `default:` | `vendor/dsh-harness/packages/fs/fs/src/errno.ts:30` | `EMFILE` or `ELOOP` during a read | default of `fsErrorFromErrno` |
| `B10` | guarded create | existing target fails with `FS_NOT_OBSERVED`; absent target is written and the outcome reports `operation: 'create'` | `{ kind: 'createIfAbsent' }` | `vendor/dsh-harness/packages/fs/fs/src/types.ts:124` | `writeText(t, 'x', { kind: 'createIfAbsent' })` on a file created meanwhile | delegates to the mounted provider; the absent half of `FsObservation` authorizes this and nothing else (`vendor/dsh-harness/packages/fs/fs/src/types.ts:54`) |
| `B11` | guarded replace | absence or version mismatch fails with `FS_STALE_VERSION`; a match replaces and reports `operation: 'update'` | `{ kind: 'replaceIfVersion'; version: FsVersion }` | `vendor/dsh-harness/packages/fs/fs/src/types.ts:125` | the version from `stat`, after an external edit | delegates to the mounted provider; the present half of `FsObservation` carries the version (`vendor/dsh-harness/packages/fs/fs/src/types.ts:53`) |
| `B12` | no guard | create-or-overwrite unconditionally; no staleness check, so a concurrent change is silently replaced | ``Omitting the intent from `writeText` means unconditional`` | `vendor/dsh-harness/packages/fs/fs/src/types.ts:120` | `writeText(t, 'x')` with `expected` omitted | default of `writeText`/`editText`/`patchText`/`deleteFile`/`moveFile`; omission is the absence of an arm, never a third `FsWriteIntent` member |
| `B13` | move partial success | destination published, source retained: outcome is `sourceDeleted: false` plus `sourceFailure.code`, not a thrown error | `sourceDeleted: false; sourceFailure: FsMoveSourceFailure` | `vendor/dsh-harness/packages/fs/fs/src/types.ts:187` | source removal hits `EACCES` after the destination is staged | delegates to the mounted provider; a caller that only checks for a throw sees success (`vendor/dsh-harness/packages/fs/fs/src/index.ts:357`) |
| `B14` | raw read over cap | `readBytes` fails with `FS_TOO_LARGE` instead of returning a truncated buffer; at or under `maxBytes` the whole content comes back | ``a target known or discovered to exceed `maxBytes` fails`` | `vendor/dsh-harness/packages/fs/fs/src/index.ts:238` | `readBytes(t, undefined, 1)` on a 2-byte file (`vendor/dsh-harness/packages/fs/fs/tests/service.spec.ts:148`) | delegates to the mounted provider; the bound is required by the signature at `vendor/dsh-harness/packages/fs/fs/src/index.ts:245` |
| `B15` | lstat does not follow | `lstat` reports the entry itself, including `type: 'symlink'`, while `resolve()` would have followed the link to its target | `type: 'file' \| 'directory' \| 'symlink' \| 'other'` | `vendor/dsh-harness/packages/fs/fs/src/types.ts:95` | `lstat('link')` before `resolve('link')` on a repository-owned symlink | delegates to the mounted provider; the ordering rule is stated at `vendor/dsh-harness/packages/fs/fs/src/index.ts:203` |

Excluded, because nothing a caller observes turns on them: `void target`/`void changed`/`void hostPath` argument squelches (`src/index.ts:118`, `:119`, `:170`), the brand factories' identity casts (`src/types.ts:25`, `:44`, which do no validation), and `FsError`'s `this.name = 'FsError'` assignment (`src/types.ts:223`). The `super(ctx, 'fs')` registration (`src/index.ts:106`) is the entry point, not a branch: the single-provider rule is enforced by Cordis.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(MyFileSystem)"])
  E1 --> P1{"watch(target, changed, signal)<br/>vendor/dsh-harness/packages/fs/fs/src/index.ts:117"}
  P1 --> P2{"signal.throwIfAborted()<br/>vendor/dsh-harness/packages/fs/fs/src/index.ts:120"}
  P2 -- "aborted" --> B02["B02 watch aborted, no FsError"]
  P2 -- "not aborted" --> P3{"new FsError('Filesystem watching is not supported by this provider.', 'FS_IO_ERROR')<br/>vendor/dsh-harness/packages/fs/fs/src/index.ts:121"}
  P3 -- "base method kept" --> B01["B01 watch unsupported: FS_IO_ERROR"]
  E1 --> P4{"return undefined<br/>vendor/dsh-harness/packages/fs/fs/src/index.ts:137"}
  P4 -- "sandboxMode not overridden" --> B03["B03 no confinement advertised"]
  E1 --> P5{"return undefined<br/>vendor/dsh-harness/packages/fs/fs/src/index.ts:171"}
  P5 -- "processPathFromHostPath not overridden" --> B04["B04 host path unmapped"]
  E2(["fsErrorFromErrno(operation, displayPath, error)"])
  E2 --> P6{"error instanceof FsError || !(error instanceof Error) || !('code' in error) || typeof error.code !== 'string'<br/>vendor/dsh-harness/packages/fs/fs/src/errno.ts:19"}
  P6 -- "true" --> B05["B05 returned unchanged"]
  P6 -- "false" --> P7{"switch (error.code)<br/>vendor/dsh-harness/packages/fs/fs/src/errno.ts:21"}
  P7 -- "case 'ENOTDIR':" --> B06["B06 FS_NOT_FOUND"]
  P7 -- "case 'EPERM':" --> B07["B07 FS_PERMISSION_DENIED"]
  P7 -- "case 'EISDIR':" --> B08["B08 FS_NOT_REGULAR_FILE"]
  P7 -- "default:" --> B09["B09 FS_IO_ERROR"]
  E3(["ctx.fs.writeText / editText / patchText / deleteFile"])
  E3 --> P8{"FsWriteIntent<br/>vendor/dsh-harness/packages/fs/fs/src/types.ts:123"}
  P8 -- "{ kind: 'createIfAbsent' }" --> B10["B10 FS_NOT_OBSERVED on existing"]
  P8 -- "{ kind: 'replaceIfVersion' }" --> B11["B11 FS_STALE_VERSION on absent or stale"]
  P8 -- "omitted expected" --> B12["B12 unconditional create or overwrite"]
  E3 --> P9{"sourceDeleted: false; sourceFailure: FsMoveSourceFailure<br/>vendor/dsh-harness/packages/fs/fs/src/types.ts:187"}
  P9 -- "source removal failed" --> B13["B13 move partial success"]
  E3 --> P10{"readBytes(target, signal, maxBytes)<br/>vendor/dsh-harness/packages/fs/fs/src/index.ts:245"}
  P10 --> P11{"a target known or discovered to exceed `maxBytes` fails<br/>vendor/dsh-harness/packages/fs/fs/src/index.ts:238"}
  P11 -- "over cap" --> B14["B14 FS_TOO_LARGE, never truncated"]
  P11 -- "at or under cap" --> R1(["whole content returned"])
  E4(["consumer checks the path before resolve()"])
  E4 --> B15["B15 lstat reports the link itself<br/>vendor/dsh-harness/packages/fs/fs/src/types.ts:95"]
```

## Invariants and traps

- The base class never writes: every mutation is abstract, so mounting a provider is the only way `ctx.fs` can change a file. A test fake that inherits and overrides only some methods gets B01/B03/B04 for the rest — enforced by `vendor/dsh-harness/packages/fs/fs/src/index.ts:283` (`writeText` is `abstract`).
- Exactly one provider per `Context`: the service is registered as `fs` at `vendor/dsh-harness/packages/fs/fs/src/index.ts:106`, so a second `FileSystem` plugin rejects and disposal removes `ctx.fs` (`vendor/dsh-harness/packages/fs/fs/tests/service.spec.ts:105`, `:111`). Cordis owns the enforcement, not this file.
- The per-call `sandboxPolicy` argument is a fence only if the mounted backend fences by it: "a sandboxing backend fences the write by it, the bare backend ignores it" — `vendor/dsh-harness/packages/fs/fs/src/index.ts:279`. Passing a policy to a bare backend looks like enforcement and is not.
- Guards are optional, and omission is not a third union arm — `vendor/dsh-harness/packages/fs/fs/src/types.ts:120` — so a guarded call and an unguarded call differ only in the error they may raise (B10/B11 vs B12), never in the outcome shape.
- `resolve()` follows symlinks to build the stable identity, `lstat()` deliberately does not — `vendor/dsh-harness/packages/fs/fs/src/index.ts:203`. A trust check that runs after `resolve()` has already followed the link; the check must run on the path.
- `stat()` answers absence with `undefined`, never with `FS_NOT_FOUND` — `vendor/dsh-harness/packages/fs/fs/src/index.ts:193` — and `fsErrorFromErrno` documents that a caller giving an errno a narrower meaning must test for it first (`vendor/dsh-harness/packages/fs/fs/src/errno.ts:12`). A probe written as try/catch on `FS_NOT_FOUND` never fires against a conforming provider.
- A waterfall listener that returns without calling `next()` short-circuits the chain, and the first returned intent owns the decision — `vendor/dsh-harness/packages/fs/fs/src/index.ts:61`. Returning `undefined` therefore does *not* mean "no opinion"; it means the unconditional write, which is what B12 then does.
- `fs/observed` listeners must be synchronous recorders: a throw fails the tool call and a returned promise is not awaited — `vendor/dsh-harness/packages/fs/fs/src/index.ts:86`. An `async` listener here silently records nothing.
- `FsTargetKey`/`FsVersion` are compile-time brands with no runtime validation (`vendor/dsh-harness/packages/fs/fs/src/types.ts:25`, `:44`); consumers must not parse the strings, and a wire value that reaches them is unvalidated.
- `FS_ERROR_CODES` is shared vocabulary, reused by transport validators — `vendor/dsh-harness/packages/fs/fs/src/types.ts:190` — so renaming a code is a wire-visible change, not a local rename.

## Verify

```sh
pnpm run test packages/fs/fs/tests/service.spec.ts
pnpm run test packages/fs/fs/tests/errno.spec.ts
pnpm run test packages/fs/fs/tests
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The provider implementations (`fs-local`, `fs-sandbox`, `fs-observation-policy`) and the consumers (`tool-fs`, `tool-str-replace-editor`) are siblings under `vendor/dsh-harness/packages/fs/`, each a separate unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/fs/fs`
<!-- study:end -->
