# @deepseek-ai/dsh-fs-local

<!-- study:begin -->
## Scope

The host-filesystem provider for the `ctx.fs` capability seam: a Cordis plugin whose default export, `LocalFileSystem`, turns caller paths into realpath identities (`targetKey`) and serves reads, streams, directory listings, watches, and version-guarded mutations (write, literal edit, hunk patch, delete, move) on the machine running the process. Publication of text is atomic, permissions/ACLs are preserved, and every failure is a structured `FsError` from `@deepseek-ai/dsh-fs`. `config.cwd` (default `process.cwd()`) is only a resolution base — absolute paths and `..` escape it; containment is `fs-sandbox`'s job.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported class `LocalFileSystem` (default export, registered by Cordis as `ctx.fs`) | `ctx.plugin(LocalFileSystem, { cwd, diffBasisMaxBytes })` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:74` |
| `resolve` | `ctx.fs.resolve("a.txt", { cwd })` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:147` |
| `stat` | `ctx.fs.stat(target, signal)` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:171` |
| `lstat` | `ctx.fs.lstat("a.txt", { cwd })` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:179` |
| `readText` / `streamText` | `ctx.fs.readText(target)`; `for await (const chunk of await ctx.fs.streamText(target))` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:189` |
| `readBytes` / `readByteRange` | `ctx.fs.readBytes(target, signal, 1_048_576)`; `ctx.fs.readByteRange(target, { offset, length })` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:197` |
| `listDir` | `ctx.fs.listDir(target)` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:205` |
| `watch` | `await ctx.fs.watch(target, (error) => {}, signal)` → close fn | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:75` |
| `writeText` | `ctx.fs.writeText(target, "text", { kind: "replaceIfVersion", version })` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:216` |
| `editText` | `ctx.fs.editText(target, { oldString, newString, replaceAll }, { version })` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:250` |
| `patchText` | `ctx.fs.patchText(target, hunks, { version })` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:286` |
| `deleteFile` | `ctx.fs.deleteFile(target, { version })` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:299` |
| `moveFile` | `ctx.fs.moveFile(source, destination, { expectedSource, expectedDestination, hunks })` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:310` |
| path helpers `contains` / `processPath` / `processPathFromHostPath` / `fileUrl` | `ctx.fs.contains(parent, child)`; `ctx.fs.fileUrl(target)` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:166` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | resolve identity | returns `{ targetKey, displayPath }`; `targetKey` is the target's realpath, so symlink aliases share one identity and one stale guard; a not-yet-created target gets the nearest existing ancestor's realpath plus the missing suffix | default: no exception from `await realpath(displayPath)` (absent targets continue at `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:214`) | `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:183` | `resolve("link.txt")` where `link.txt -> real.txt` yields the `targetKey` of `real.txt` | default; absent-target key is the ancestor realpath joined with the missing components; `cross:` `FsTargetKey` branding is owned by `@deepseek-ai/dsh-fs` |
| `B02` | blank path | throws `FsError('file_path must be a non-empty string', 'FS_NOT_FOUND')` | `path.trim().length === 0` | `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:179` | `ctx.fs.resolve("")` or `resolve("   ")` | `lstat("")` repeats the same guard at `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:181`; a parent segment that is a regular file is also reported as `FS_NOT_FOUND` (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:189`) |
| `B03` | stat / lstat result | `{ version, type, size }` when the entry exists, `undefined` when nothing is there | `if (!info) return undefined` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:175` | `stat` on a path deleted since the caller's listing returns `undefined` instead of throwing | default is the present-entry arm; `version` is `dev:ino:size:mtimeNs:ctimeNs` (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:76`); `lstat` does not follow the final symlink (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:279`) |
| `B04` | non-text read | throws `FsError('binary file', 'FS_NOT_TEXT')` | `raw.subarray(0, BINARY_SAMPLE_BYTES).includes(0)` | `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:399` | `ctx.fs.readText(target)` on a PNG | sample bound is 8192 bytes (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:18`); the streaming variant samples the same prefix (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:504`); invalid UTF-8 also yields `FS_NOT_TEXT` (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:357`) |
| `B05` | oversized byte read | throws `FsError(..., 'FS_TOO_LARGE')` naming the byte size and the limit | `info.size > maxBytes` | `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:423` | `readBytes(target, signal, 1_048_576)` on a 2 MiB file | cap is inclusive: a file of exactly `maxBytes` succeeds; growth after the stat is caught at `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:436`; `readByteRange` with `length === 0` returns an empty array (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:465`) |
| `B06` | list a non-directory | throws `FsError('not a directory', 'FS_NOT_DIRECTORY')` | `info.type !== 'directory'` | `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:313` | `ctx.fs.listDir(await ctx.fs.resolve("a.txt"))` | missing target is `FS_NOT_FOUND` (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:312`); the default arm returns direct children sorted by name (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:325`), each with `version` and file-only `size` |
| `B07` | watch target kind | directory target: `changed()` fires for any direct child event; file target: only that exact path fires | `(await this.stat(target, signal))?.type === 'directory'` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:78` | watch a file inside a busy directory → sibling writes do not call `changed` | file arm filters at `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:86`; watcher errors arrive as `changed(error)` (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:88`); the signal only cancels init, so the caller must await the returned close (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:91`) |
| `B08` | write creates vs updates | `FsWriteOutcome.operation` is `'create'` or `'update'`, with `version` of the published file | `existing ? 'update' : 'create'` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:239` | `ctx.fs.writeText(t, "x")` on a path that does not exist → `operation: 'create'` | default arm: no `expected` intent means an unconditional but atomic write (both guards in `writeTarget` skipped, `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:348`); a post-write probe that finds nothing yields version `missing:<targetKey>` (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:391`) |
| `B09` | create-only write onto an existing file | throws `FsError('cannot overwrite existing ... without reading it first', 'FS_NOT_OBSERVED')` | `expected?.kind === 'createIfAbsent' && existing` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:360` | `ctx.fs.writeText(t, "x", { kind: "createIfAbsent" })` where `t` already exists | a concurrent creator that appears after the probe is also `FS_NOT_OBSERVED`, via the hard-link failure inspection (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:561`, `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:567`); `moveFile` destination uses the same helper (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:318`) |
| `B10` | stale-version guard | throws `FsError('file changed since it was read', 'FS_STALE_VERSION')`; no bytes are written | `existing.version !== expected.version` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:357` | read at version v1, an external writer replaces the file, then `writeText(t, "x", { kind: "replaceIfVersion", version: v1 })` rejects | a missing target under `replaceIfVersion` also reports `FS_STALE_VERSION` (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:356`); `requireFile` repeats the check for `patchText`, `deleteFile`, and the `moveFile` source (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:373`), and `editText` inlines it (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:266`); non-regular targets are `FS_NOT_REGULAR_FILE` (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:372`) |
| `B11` | overwrite diff basis | `FsWriteOutcome.before` is the prior LF-normalized text, or `null` so the consumer falls back to a whole-file diff | `Buffer.byteLength(content, 'utf8') < this.config.diffBasisMaxBytes` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:231` | overwrite an 11 MiB file with the default 10 MiB limit → `before: null` | default limit 10 MiB (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:62`, declared `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:100`), exclusive; the basis reader independently returns `null` for a non-regular, at/above-limit, binary, non-UTF-8, or size-changed file (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:800`); `after` is LF-normalized (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:245`); delete and move bases obey the same limit (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:302`, `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:336`) |
| `B12` | unconditional literal edit (default) | the replacement is applied to the current content with no version check and is still atomic under the per-target lock | `expected` omitted — `if (expected && existing.version !== expected.version)` does not fire | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:266` | `ctx.fs.editText(t, { oldString: "a", newString: "b" })` with no third argument | default; a missing file still reports `FS_STALE_VERSION` (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:261`) and a non-regular file `FS_NOT_REGULAR_FILE` (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:262`); matching runs on LF-normalized text (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:769`) |
| `B13` | ambiguous / missing `oldString` | `FS_AMBIGUOUS_EDIT` when a literal appears more than once and `replaceAll` is false, `FS_EDIT_NOT_FOUND` when it appears zero times | `!replaceAll && replacements > 1` | `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:864` | `oldString: "a"` in a file containing three `a` characters, `replaceAll: false` | the message names the match count; empty `oldString` and zero matches both use `FS_EDIT_NOT_FOUND` (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:856`, `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:861`); matching is literal, never a regex, and CRLF in either string is normalized first (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:855`) |
| `B14` | hunk patch mismatch | throws `FsError('... hunk at patch line N (stage) does not match', 'FS_PATCH_MISMATCH')`; the file is untouched | `if (!result.ok)` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:381` | patch a hunk whose context lines were already changed by another writer | `cross:` the ok/failure decision is `applyHunks` from `@deepseek-ai/dsh-fs-patch`; `moveFile` with `hunks` shares the guard (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:320`); the stale check runs first (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:290`) |
| `B15` | move publishes but cannot remove source | the promise **resolves** with `{ destination, sourceDeleted: false, sourceFailure: { code, message } }`; only a non-`FsError` defect rejects | `if (!(error instanceof FsError)) throw error` | `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:341` | destination directory writable, source directory read-only → destination exists with new content, source remains | destination is published before the source unlink (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:327`); cancellation is only honoured before that checkpoint, after which both effects complete (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:326`) |

Excluded from the table, with reasons: the constructor's `diffBasisMaxBytes` validation (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:115`) is a load-time invariant, not a per-call branch; `contains` is a single relative-prefix boolean (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:168`); `processPathFromHostPath` returns `undefined` only for a relative input (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:159`); `readByteRange`'s zero-length window (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:465`) is the same empty value a window past EOF returns. Logging, the chokidar `ignoreInitial` setting, and lock-map bookkeeping are excluded — no caller observes them.

## Selection paths

```mermaid
flowchart TD
  RES(["ctx.fs.resolve(path)"])
  META(["ctx.fs.stat / lstat"])
  READ(["ctx.fs.readText / streamText / readBytes / readByteRange"])
  LIST(["ctx.fs.listDir"])
  WATCH(["ctx.fs.watch(target, changed, signal)"])
  WRITE(["ctx.fs.writeText(target, content, expected)"])
  EDIT(["ctx.fs.editText(target, edit, expected)"])
  PATCH(["ctx.fs.patchText / deleteFile / moveFile"])

  RES --> R1{"path.trim().length === 0<br/>vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:179"}
  R1 -- "yes" --> B02["B02 blank path → FS_NOT_FOUND"]
  R1 -- "no" --> R2{"await realpath(displayPath) resolves<br/>vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:183"}
  R2 -- "no: ENOENT, ancestor walk" --> B01["B01 resolve → realpath / ancestor targetKey"]
  R2 -- "yes" --> B01

  META --> M1{"if (!info) return undefined<br/>vendor/dsh-harness/packages/fs/fs-local/src/index.ts:175"}
  M1 -- "either arm" --> B03["B03 stat → FsInfo or undefined"]

  READ --> RD1{"raw.subarray(0, BINARY_SAMPLE_BYTES).includes(0)<br/>vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:399"}
  RD1 -- "yes" --> B04["B04 binary → FS_NOT_TEXT"]
  READ --> RD2{"info.size > maxBytes<br/>vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:423"}
  RD2 -- "yes" --> B05["B05 oversize → FS_TOO_LARGE"]

  LIST --> L1{"info.type !== 'directory'<br/>vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:313"}
  L1 -- "yes" --> B06["B06 not a directory → FS_NOT_DIRECTORY"]
  L1 -- "no: sorted children" --> B06

  WATCH --> W1{"(await this.stat(target, signal))?.type === 'directory'<br/>vendor/dsh-harness/packages/fs/fs-local/src/index.ts:78"}
  W1 -- "either arm" --> B07["B07 watch directory vs file"]

  WRITE --> WA{"existing ? 'update' : 'create'<br/>vendor/dsh-harness/packages/fs/fs-local/src/index.ts:239"}
  WA -- "no expectation (default)" --> B08["B08 create or update outcome"]
  WRITE --> WB{"expected?.kind === 'createIfAbsent' && existing<br/>vendor/dsh-harness/packages/fs/fs-local/src/index.ts:360"}
  WB -- "yes" --> B09["B09 create-only onto existing → FS_NOT_OBSERVED"]
  WRITE --> WC{"existing.version !== expected.version<br/>vendor/dsh-harness/packages/fs/fs-local/src/index.ts:357"}
  WC -- "yes" --> B10["B10 stale → FS_STALE_VERSION"]
  WRITE --> WD{"Buffer.byteLength(content, 'utf8') < this.config.diffBasisMaxBytes<br/>vendor/dsh-harness/packages/fs/fs-local/src/index.ts:231"}
  WD -- "no" --> B11["B11 before: null over the limit"]

  EDIT --> E1{"expected omitted: guard does not fire<br/>vendor/dsh-harness/packages/fs/fs-local/src/index.ts:266"}
  E1 -- "default" --> B12["B12 unconditional literal edit"]
  EDIT --> E2{"!replaceAll && replacements > 1<br/>vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:864"}
  E2 -- "yes" --> B13["B13 ambiguous oldString → FS_AMBIGUOUS_EDIT"]

  PATCH --> P1{"if (!result.ok)<br/>vendor/dsh-harness/packages/fs/fs-local/src/index.ts:381"}
  P1 -- "yes" --> B14["B14 hunk mismatch → FS_PATCH_MISMATCH"]
  PATCH --> P2{"if (!(error instanceof FsError)) throw error<br/>vendor/dsh-harness/packages/fs/fs-local/src/index.ts:341"}
  P2 -- "no: FsError from source unlink" --> B15["B15 sourceDeleted: false"]
  PATCH -- "requireFile: vendor/dsh-harness/packages/fs/fs-local/src/index.ts:373" --> B10
```

## Invariants and traps

- Mutations of one realpath target are serialized by a per-key promise tail, and multi-target operations acquire keys in lexical order — enforced at `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:130`; concurrent writers therefore produce one winner and stale rejections, never interleaved write windows.
- Publication is atomic: a private sibling staging dir (`0o700`), a staged temp file opened `wx` at `0o600`, `sync`, then `rename` (POSIX and Win32-new-file), `ReplaceFileW` (Win32 with an existing destination), or a hard link (`createIfAbsent`) — enforced at `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:634`, `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:653`, `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:657`, `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:667`.
- Staging-directory removal failures after the commit point are swallowed: an owner-only residue must not turn a published write into a failure (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:671`).
- On Windows the existing destination's DACL is copied onto the temp before writing, and a target that vanishes mid-staging (`ENOENT`) falls back to `rename` — `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:640`, `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:663`.
- Binary detection samples only the first 8192 bytes (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:18`, `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:399`, stream `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:502`): a NUL after the sample is served as text. Not a containment or safety guarantee.
- Edit/patch line endings: content is LF-normalized in flight and restored to the style detected from a 4096-byte sample (`vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:722`, `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:737`, `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:769`); a CRLF file whose first 4096 bytes are mostly lone LF is rewritten as LF.
- Writes through a symlink update the link target rather than replacing the link, because identity comes from `realpath` — `vendor/dsh-harness/packages/fs/fs-local/src/fsio.ts:183`, module doc `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:2`.
- `config.cwd` is a resolution default, not containment: absolute paths and `..` escape it, and `contains` is only a relative-prefix test that rejects a leading `..` (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:168`); enforcing containment is `fs-sandbox` or a permission plugin (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:69`).
- `diffBasisMaxBytes` must be a positive safe integer no larger than the runtime's safe allocation/string maximum, or construction throws (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:115`); the default is 10 MiB (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:62`).
- A post-write probe that finds no file yields the sentinel version `missing:<targetKey>` (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:391`) — callers that compare versions must tolerate it.
- A move's cancellation is honoured only before the publication checkpoint; after it, both effects complete and the outcome is reported (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:326`).
- `deleteFile` and `moveFile` cap their `before`/`sourceBefore` basis at `diffBasisMaxBytes`, so a larger file reports `null` there (`vendor/dsh-harness/packages/fs/fs-local/src/index.ts:302`, `vendor/dsh-harness/packages/fs/fs-local/src/index.ts:336`).

## Verify

Commands are listed, not run: this study is read-only.

```
cd vendor/dsh-harness && pnpm run test -- packages/fs/fs-local/tests/fsio.spec.ts
cd vendor/dsh-harness && pnpm run test -- packages/fs/fs-local/tests/patch-mutations.spec.ts packages/fs/fs-local/tests/watch.spec.ts
cd vendor/dsh-harness && pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/fsio.ts` is the Cordis-free mechanic layer, `src/win32.ts` the native DACL/ReplaceFile boundary, and `locale/` the i18n catalogue; all are consumed through the one `ctx.fs` provider.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/fs/fs-local`
<!-- study:end -->
