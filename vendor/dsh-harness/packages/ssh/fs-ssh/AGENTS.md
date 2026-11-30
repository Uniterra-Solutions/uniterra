# fs-ssh

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-fs-ssh` is the filesystem provider that makes one remote POSIX machine reached over the
shared SSH helper look like a local `FileSystem` service. A caller gets the same `FsTarget` / `FsInfo` /
`FsWriteOutcome` values as any other backend, and every method is a thin, schema-validated RPC to the remote
helper (`fs.resolve`, `fs.readText`, `fs.write`, `fs.move`, …): this package owns path identity, error
translation and stream lifecycle, while the helper owns the actual mutations and their atomicity. Nothing is
normalized, retried, or re-encoded locally — what the remote helper answers is what the caller sees, with
remote failure codes mapped onto `FsError`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service `fs` (`SshFileSystem` default export) | `ctx.plugin(SshFileSystem)`; injects `ssh`, `sandboxPolicy` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:16` |
| `resolve` | `fs.resolve(path, { cwd, signal })` → `fs.resolve` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:21` |
| `processPath` / `fileUrl` | `fs.processPath(target)`, `fs.fileUrl(target)` (derived from `targetKey`) | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:25` |
| `contains` | `fs.contains(parent, child)` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:31` |
| `stat` / `lstat` | `fs.stat(target, signal)`, `fs.lstat(path, { cwd }, signal)` → `fs.stat` / `fs.lstat` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:36` |
| `readText` / `streamText` | `fs.readText`, `fs.streamText` → `fs.stream` then repeated `fs.next` (+ `fs.streamClose`) | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:44` |
| `readBytes` / `readByteRange` | `fs.readBytes(target, signal, maxBytes)`, `fs.readByteRange(target, range, signal)` → `fs.readBytes` / `fs.readRange`, base64 decoded | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:66` |
| `listDir` | `fs.listDir(target, signal)` → `fs.list` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:74` |
| `writeText` / `editText` / `patchText` | `fs.writeText(target, content, expected, signal, policy)` etc. → `fs.write` / `fs.edit` / `fs.patch` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:78` |
| `deleteFile` / `moveFile` | `fs.deleteFile(target, expected, signal, policy)`, `fs.moveFile(source, dest, options, signal, policy)` → `fs.delete` / `fs.move` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:101` |
| `sandboxMode` (read-only getter) | `fs.sandboxMode` → `sandboxPolicy.defaultMode` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:19` |
| `watch` (inherited, unsupported) | `fs.watch(target, changed, signal)` → rejects without an SSH request | `vendor/dsh-harness/packages/fs/fs/src/index.ts:121` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | preserved remote failure | rejects with `FsError` carrying the remote code and message, `cause` = the `RemoteOperationError`; the request is not re-sent | `error instanceof RemoteOperationError && error.code !== undefined && errorCodes.has(error.code)` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:118` | `await fs.writeText(target, 'new')` when the helper rejects with `RemoteOperationError('remote mutation rejected', 'FS_STALE_VERSION')` → caller sees `.code === 'FS_STALE_VERSION'` | codes are exactly `FS_ERROR_CODES` (`vendor/dsh-harness/packages/fs/fs/src/types.ts:190`), set built at `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:13` |
| `B02` | cancelled request | rejects with `FsError` code `FS_ABORTED`, message = the abort reason (a primitive reason is preserved verbatim) | `signal?.aborted ? 'FS_ABORTED' : 'FS_IO_ERROR'` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:121` | `fs.writeText(target, 'new', undefined, controller.signal)` where the remote call aborts the controller and throws → `.code === 'FS_ABORTED'`, one dispatch only | the mutation may already have taken effect remotely; no rollback |
| `B03` | everything else → I/O failure | rejects with `FsError` code `FS_IO_ERROR` and the thrown message; includes malformed wire payloads and unrecognized remote codes | `throw new FsError(error instanceof Error ? error.message : String(error), signal?.aborted ? 'FS_ABORTED' : 'FS_IO_ERROR', { cause: error })` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:121` | helper replies `RemoteOperationError('unrecognized failure', 'OTHER_ERROR')`, or `fs.resolve` returns `{ targetKey: 'relative', displayPath: 'file' }` → `FS_IO_ERROR` | default of `call`; reached when the remote-code arm does not match and the caller's signal is not aborted |
| `B04` | request/response passthrough | params forwarded verbatim on the wire, the schema-parsed remote payload returned with no local normalization | `return this.call('fs.readText', { target }, z.string(), signal)` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:45` | `fs.readText(target)` → the remote string unchanged; `dispatch` recorded `['fs.readText', { target }, undefined]` | default of every read and mutation entry point; the same unconditional forward runs in every method in **Entry points** — `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:22` (resolve), `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:82` (write), `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:113` (move) |
| `B05` | absent observation | `undefined` instead of a null result, so callers use `if (info === undefined)` for "missing" | `as FsInfo \| null ?? undefined` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:37` | `fs.stat(target)` for a deleted path whose `fs.stat` replies `null` → `undefined` | same conversion for `lstat` at `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:41` (`as FsPathInfo \| null ?? undefined`) |
| `B06` | empty chunk suppressed | the caller's `for await` never receives `''`; a terminal chunk with text is still yielded before the stream ends | `if (next.value.length > 0) yield next.value` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:58` | pulls `{done:false,value:''}`, `{done:false,value:'first'}`, `{done:true,value:'last'}` → chunks `['first','last']` | a chunk count on the wire is not a chunk count at the caller |
| `B07` | close on early exit | `fs.streamClose` is sent when the consumer breaks, throws, or aborts before `done`; after a normal `done` no close is sent, and a failing close is swallowed | `if (!ended) await call('fs.streamClose', { id }, z.null()).catch(() => {})` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:61` | full consumption → methods `fs.stream, fs.next, fs.next, fs.next` (no close); `break` after one chunk → last call is `fs.streamClose` | close failure is invisible; the consumer's own exit reason surfaces instead |
| `B08` | abort between pulls | the iteration rejects with the abort reason (not an `FsError`), and the remote iterator is still closed | `signal?.throwIfAborted()` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:55` | abort after the first chunk → `iterator.next()` rejects with `Error('cancel text stream')`, then `fs.streamClose` is sent | trap: no `FsError.code` on this path, unlike `B02` |
| `B09` | per-call policy wins | the mutation wire request carries the caller's `SandboxExecutionPolicy` unchanged; otherwise the deployment default from `sandboxPolicy.resolve()` | `const policy = sandboxPolicy ?? this.ctx.sandboxPolicy.resolve()` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:81` | `fs.writeText(target, 'new', undefined, signal, { mode: 'workspace-write', workspaceRoot: '/remote/link/..' })` → `params.policy` is that object, root not normalized | same selection at `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:89`, `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:97`, `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:104`, `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:112`; `policy` is on every mutation request, never on reads |
| `B10` | containment by POSIX identity | `true` for the same path or a descendant, `false` for a sibling with a shared prefix or for an ancestor | `path === '' \|\| (!path.startsWith('../') && path !== '..' && !posix.isAbsolute(path))` | `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:33` | `fs.contains('/remote/work', '/remote/work-other/file')` → `false`; `fs.contains('/remote/work', '/remote/work')` → `true` | computes `posix.relative` over `targetKey` (`vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:32`), not over `displayPath` |
| `B11` | watching unsupported | `fs.watch` rejects `FS_IO_ERROR` ("Filesystem watching is not supported by this provider.") and sends no SSH request | `return Promise.reject(new FsError('Filesystem watching is not supported by this provider.', 'FS_IO_ERROR'))` | `vendor/dsh-harness/packages/fs/fs/src/index.ts:121` | `fs.watch(target, changed, signal)` → rejects; the SSH dispatch mock is never called | cross: `dsh-fs` owns the behaviour; this provider declares the class at `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:16` and never overrides `watch` |
| `B12` | request deadline | a read or mutation that outlives `requestTimeoutMs` rejects `FS_IO_ERROR` with no retry; stream pulls get the deadline per `fs.next` | `? AbortSignal.timeout(this.config.requestTimeoutMs)` | `vendor/dsh-harness/packages/ssh/ssh/src/index.ts:141` | helper hangs → `fs.readText` fails after 30 s (default `requestTimeoutMs`, `vendor/dsh-harness/packages/ssh/ssh/src/index.ts:67`) with `FS_IO_ERROR` | cross: `dsh-ssh` owns the deadline and `never replays requests` (`vendor/dsh-harness/packages/ssh/ssh/src/protocol.ts:57`); local call site `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:117` |

## Selection paths

```mermaid
flowchart TD
  E1(["caller: fs.resolve / fs.readText / fs.writeText / fs.moveFile"])
  P1{"error instanceof RemoteOperationError && error.code !== undefined && errorCodes.has(error.code)<br/>vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:118"}
  B01["B01 preserved remote code"]
  P2{"signal?.aborted ? 'FS_ABORTED' : 'FS_IO_ERROR'<br/>vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:121"}
  B02["B02 FS_ABORTED"]
  B03["B03 FS_IO_ERROR default"]
  B04["B04 params forwarded, payload returned verbatim"]
  E1 --> P1
  E1 -. "no local predicate" .-> B04
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "'FS_ABORTED'" --> B02
  P2 -- "'FS_IO_ERROR'" --> B03

  E2(["caller: fs.streamText(target)"])
  P3{"signal?.throwIfAborted()<br/>vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:55"}
  B08["B08 abort reason surfaces, close still sent"]
  P4{"next.value.length > 0<br/>vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:58"}
  B06["B06 only non-empty chunks yielded"]
  P5{"!ended<br/>vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:61"}
  B07["B07 fs.streamClose on early exit, none after done"]
  D1(["consumer for-await completes"])
  E2 --> P3
  P3 -- "throws" --> B08
  P3 -- "not aborted" --> P4
  P4 -- "non-empty" --> B06
  P4 -- "empty" --> P5
  P5 -- "!ended" --> B07
  P5 -- "ended" --> D1

  E3(["caller: fs.stat(target) / fs.lstat(path)"])
  P6{"as FsInfo | null ?? undefined<br/>vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:37"}
  B05["B05 absent reported as undefined"]
  D3(["metadata returned"])
  E3 --> P6
  P6 -- "null" --> B05
  P6 -- "info" --> D3

  E4(["caller: fs.writeText / editText / patchText / deleteFile / moveFile"])
  P7{"sandboxPolicy ?? this.ctx.sandboxPolicy.resolve()<br/>vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:81"}
  B09["B09 explicit per-call policy, else deployment default"]
  E4 --> P7
  P7 -- "selected policy" --> B09

  E5(["caller: fs.contains(parent, child)"])
  P8{"path === '' || (!path.startsWith('../') && path !== '..' && !posix.isAbsolute(path))<br/>vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:33"}
  B10["B10 true: same path or descendant"]
  D2(["false: sibling prefix or outside"])
  E5 --> P8
  P8 -- "true" --> B10
  P8 -- "false" --> D2

  E6(["caller: fs.watch(target, changed, signal)"])
  B11["B11 FS_IO_ERROR, no SSH request"]
  E6 --> B11

  E7(["every this.ctx.ssh.request(...)"])
  B12["B12 FS_IO_ERROR after requestTimeoutMs, no retry"]
  E7 --> B12
```

## Invariants and traps

- Identity is the remote canonical path: `processPath` is `String(target.targetKey)` and `fileUrl`/
  `contains` derive from it — `displayPath` is never consulted, so a caller that fabricates a `targetKey`
  controls containment and URL output (`vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:25`,
  `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:27`, `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:32`).
- Wire payloads are validated with strict schemas before the caller sees them, so an extra field or a
  non-absolute `targetKey` fails as `FS_IO_ERROR` rather than passing through
  (`vendor/dsh-harness/packages/ssh/ssh/src/schemas.ts:17`–`19`); the funnel that reports it is the default
  arm of `call` (`vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:121`).
- `readBytes` never truncates locally: the caller's `maxBytes` is forwarded and the remote raises
  `FS_TOO_LARGE` for an oversized file (`vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:67`,
  contract at `vendor/dsh-harness/packages/fs/fs/src/index.ts:239`).
- Stream close lives in a `finally` with `.catch(() => {})`, so a failed close can never mask the consumer's
  exit or error — and is also never reported (`vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:61`).
- Between-pull cancellation rejects with the raw abort reason rather than an `FsError`
  (`vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:55`); only errors thrown inside `call` get a
  `FsErrorCode`.
- Mutations are never retried and never rolled back: `call` maps the failure and returns it
  (`vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:117`–`vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:121`), and the peer never replays requests
  (`vendor/dsh-harness/packages/ssh/ssh/src/protocol.ts:57`). An `FS_IO_ERROR` on a write therefore has an
  unknown remote outcome.
- `sandboxMode` reports the deployment default only (`vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:19`);
  a session override is not reflected in it, so escalation advertising must not be derived from it alone
  (base-class contract `vendor/dsh-harness/packages/fs/fs/src/index.ts:126`–`141`).
- A `move` can publish the destination and retain the source: `moveFile` returns the partial outcome
  (`sourceDeleted: false`, `sourceFailure`) instead of failing,
  `vendor/dsh-harness/packages/ssh/fs-ssh/src/index.ts:113`.

## Verify

```
pnpm vitest run packages/ssh/fs-ssh/tests/provider.spec.ts
pnpm run typecheck
pnpm run test:coverage    # per-file 100% gate on packages/*/*/src
```

## Nested package roots

None — this directory is a leaf; `src/` holds one module and no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/ssh/fs-ssh`
<!-- study:end -->
