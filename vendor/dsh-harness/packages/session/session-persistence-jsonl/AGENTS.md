# session-persistence-jsonl

<!-- study:begin -->
## Scope

The only first-party durable session-persistence provider: it turns the seam's `SessionPersistence` service and per-session handles into one append-only file per session under a configured root, and translates every released historical format generation into the current logical `SessionEvent` stream on the way out. A caller gets durable writes (`append` resolves after `fsync`), lazy materialization (a created handle that never appends leaves nothing on disk), read handles that never publish a migration, and typed refusals (`SessionAlreadyExistsError`, `SessionAlreadyOwnedError`, `SessionReadOnlyError`, `SessionFormatUnsupportedError`, `SessionPersistenceCorruptionError`) instead of silent fallback. Physical encoding, generation selection, migration, crash-tail recovery, and the cross-process write lock are internal; the concrete class is private and callers reach it through `ctx.sessionPersistence` (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:1824`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin mount | `ctx.plugin(sessionPersistenceJsonl, { root, compression?, listConcurrency? })` — registers `ctx.sessionPersistence` and the live-event listeners | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:1824` |
| `SessionPersistence.create` | `ctx.sessionPersistence.create(header, { inheritedEventCount? })` → write handle | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:360` |
| `SessionPersistence.open` | `open(id, 'read')` or `open(id, 'write')` → handle | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:388` |
| `SessionPersistence.stat` / `list` | `stat(id)` → snapshot or `undefined`; `list()` → snapshots | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:483` |
| `SessionPersistence.flush` | `flush()` → durability barrier over every write handle | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:472` |
| `SessionHandle.append` / `flush` | `append(events)`, `flush()` → resolves after the batch is durable | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:187` |
| `SessionHandle.read` | `read(offset?, length?)` → `{ eventState, events }` | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:118` |
| `SessionHandle.close` | `close()` / `await using` → drains, releases the lock, frees the claim | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:223` |
| bus listeners installed by the mount | `session/event`, `session/flush`, `session/disposed` → routed writes, drained flush, final close | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:549` |
| test seam | `createJsonlGenerationTestRuntime(overrides)` via `./src/testing/generation.ts` | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/testing/generation.ts:12` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | physical encoding | `'none'` writes newline-delimited plaintext `.jsonl`; the default writes independent checksummed Zstandard frames named `session.vN.jsonl.zstd`, unreadable without this backend | `.default(DEFAULT_COMPRESSION)` with `const DEFAULT_COMPRESSION: JsonlCompression = 'zstd'` (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:69`), read as `config.compression ?? DEFAULT_COMPRESSION` (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:327`) | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:88` | `ctx.plugin(sessionPersistenceJsonl, { root: '/tmp/s', compression: 'none' })` → `session.v4.jsonl` | default; a root belongs to one encoding only (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:1561`) |
| `B02` | first write materializes | the first durable batch publishes header + batch as a new generation file through a synced temp and a no-overwrite `link()`; later batches append to that file and `fsync` it | `if (isMaterialized)` — false for a handle returned by `create` | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:919` | `const h = await p.create(header); await h.append([e])` → `session.v4.jsonl.zstd` appears; before the append `stat` reports no `location` | default of `create`; a create handle that closes unmaterialized leaves no file (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:499`) |
| `B03` | create collision | `create` rejects with `SessionAlreadyExistsError` when the id is pending here or any artifact for it exists under the root | `if (this.tracker.hasPending(snapshot.id) \|\| await this.findLog(snapshot.id, options?.signal) !== undefined)` | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:369` | `create(header)` twice for one id in one process | the in-process claim rejects the second creator too (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:430`) |
| `B04` | read open | returns a read handle that resolves by path, holds no write lock, and rejects `append`/`flush` with `SessionReadOnlyError`; a created-but-unmaterialized id still opens and reads as `eventState: 'detached'` | `if (access === 'read')` | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:393` | `await p.open(id, 'read')` while another process holds the write lock | read-only refuses writes at `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:206` |
| `B05` | write open (default) | acquires the session directory's kernel write lock and returns a handle positioned at the stored event count; a competing holder gets `SessionAlreadyOwnedError`, and no lock exists until the first materializing write for a created session | `if (isLockContention(error)) throw new SessionAlreadyOwnedError(id)` | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/lease.ts:96` | two processes `open(id, 'write')` the same session; the second rejects | default of `open`; Win32 peer rejects `EBUSY` (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/lease.ts:82`), in-process peer at `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:430`; the lock is taken lazily at `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:423` |
| `B06` | current generation served directly | `read`/`stat`/`list` return the validated stored events and that file's own stat-derived revision; no migration runs and no second file appears | `if (selected.sourceVersion === SESSION_FORMAT_VERSION) return selected.sourcePath` | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:895` | `open(id, 'read')` on a `session.v4.jsonl.zstd` written by this build | default of every read; `stat`/`list` keep the revision file-local (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:552`) |
| `B07` | historical generation read | the older artifact is decoded and migrated in memory only: callers see current logical events and `formatStatus` `migration-required`, and the source stays byte-identical | `if (selected.sourceVersion < SESSION_FORMAT_VERSION)` | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:572` | `open(id, 'read')` on a `session.v1.jsonl.zstd` | a read open retries once after `JsonlGenerationSourceChangedError` (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:401`) |
| `B08` | write open publishes the successor | a current-generation file appears beside the untouched source and the handle is positioned at the logical end; a stale preparation refuses instead of publishing | `if (prepared.status === 'prepared')` | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:432` | `open(id, 'write')` on the v1 artifact from `B07` | only a write open publishes (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/generation.ts:987`); source drift throws (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/generation.ts:909`) |
| `B09` | future generation refused | `open`/`stat` reject with `SessionFormatUnsupportedError` naming the raw log path; `list()` drops the entry instead of surfacing it | `if (selected.sourceVersion > SESSION_FORMAT_VERSION)` | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:602` | `open(id, 'read')` on a `session.v9.jsonl.zstd` written by a newer build | no fallback and no downgrade; the omission is the `list()` catch at `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:1150` |
| `B10` | torn final frame recovered | complete records inside an interrupted final Zstandard frame are returned as events, then the write handle truncates those bytes and rewrites the records durably before its first new batch; a torn raw line is dropped with no recovery | `if (tornStart === undefined)` | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:1037` | kill a writer mid-append, then `open(id, 'write')` and `append` | the recovery arm sets `tornTruncateTo`/`recoveredTail` (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:1067`); `compression: 'none'` recovers nothing (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:843`) |

Excluded, because the caller cannot tell which way it went: the cold-log memo and its revision guard (cache hit only, `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:619`); the 200 ms live batching timer (changes when the already-durable append of `B02` starts, not its outcome, `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:280`); `assertStoredIdentity` and the retired-header-field guard (validation that only converts a corrupt file into the `B07`/`B09` failure it would already hit).

## Selection paths

```mermaid
flowchart TD
  M(["plugin mount: ctx.plugin(sessionPersistenceJsonl, root + compression)"])
  M --> P1{".default(DEFAULT_COMPRESSION)<br/>vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:88"}
  P1 -- "unset" --> B01["B01 zstd checksummed frames: session.vN.jsonl.zstd"]
  P1 -- "'none'" --> L1["plaintext newline-delimited .jsonl"]

  C(["create(header, options)"])
  C --> P2{"if (this.tracker.hasPending(snapshot.id) || await this.findLog(snapshot.id, options?.signal) !== undefined)<br/>vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:369"}
  P2 -- "true" --> B03["B03 create refused: SessionAlreadyExistsError"]
  P2 -- "false" --> P3{"if (isMaterialized)<br/>vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:919"}
  P3 -- "false: new handle" --> B02["B02 materialize: temp file, link, fsync"]
  P3 -- "true" --> L2["append + fsync to the existing generation"]

  O(["open(id, access)"])
  O --> P4{"if (access === 'read')<br/>vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:393"}
  P4 -- "true" --> B04["B04 read handle: no lock, SessionReadOnlyError on write"]
  P4 -- "false" --> P5{"if (isLockContention(error))<br/>vendor/dsh-harness/packages/session/session-persistence-jsonl/src/lease.ts:96"}
  P5 -- "false: lock acquired" --> B05["B05 write open: handle at stored event count"]
  P5 -- "true: held" --> L3["SessionAlreadyOwnedError"]
```

```mermaid
flowchart TD
  R(["open(id, 'read') / open(id, 'write') / stat(id) / list()"])
  R --> P6{"if (selected.sourceVersion === SESSION_FORMAT_VERSION)<br/>vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:895"}
  P6 -- "true" --> B06["B06 current generation served directly"]
  P6 -- "false" --> P7{"if (selected.sourceVersion < SESSION_FORMAT_VERSION)<br/>vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:572"}
  P7 -- "true" --> B07["B07 historical generation migrated in memory only"]
  P7 -- "false" --> P9{"if (selected.sourceVersion > SESSION_FORMAT_VERSION)<br/>vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:602"}
  P9 -- "true" --> B09["B09 future generation refused: SessionFormatUnsupportedError"]
  B07 --> P8{"if (prepared.status === 'prepared')<br/>vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:432"}
  P8 -- "true and access is write" --> B08["B08 write open publishes the current successor"]
  B06 --> P10{"if (tornStart === undefined)<br/>vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:1037"}
  P10 -- "false: torn final frame" --> B10["B10 recovered records rewritten, torn bytes truncated"]
```

## Invariants and traps

- One physical encoding per root. The other suffix rejects discovery (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:1561`), targeted lookup, and the pre-`mkdir` check; there is no mixed-root fallback, no compression conversion, and no dual write. The obsolete flat-file layout is refused the same way (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:1691`).
- Publication is no-overwrite. POSIX publishes with `link()` rather than `rename()` so a concurrent materializer's `EEXIST` wins instead of clobbering a committed log (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:1304`).
- A failed append restores the file's previous length before rethrowing, because the unchanged cursor retries the batch and partial bytes would duplicate sequence numbers (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:1432`).
- Write ownership is two layers: an in-process claim (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:430`) plus a kernel lock whose POSIX holder re-checks that the locked inode is still the file at the lock path and retries otherwise (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/lease.ts:104`). The lock file is never removed; deleting a live session's `session.lock` forfeits exclusion on POSIX.
- A handle's view never shrinks: a stored log shorter than a previously observed prefix throws (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:172`).
- `close()` is idempotent and any later read/append/flush on the handle rejects `SessionHandleClosedError` (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:373`).
- Live session events are the durability route the mount installs: `session/event` buffers a persistence-owned copy and drains it through the same mutation chain within `LIVE_WRITE_BATCH_MAX_DELAY_MS` = 200 (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:36`), `session/disposed` closes the handle, and teardown closes every remaining handle.
- An unmaterialized session never existed: closing deletes the pending entry (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:499`), and a create handle takes no lock until its first materializing write.
- The root is resolved once in the constructor (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:326`), so later `process.cwd()` changes cannot split one backend across roots; `root` deliberately has no default.
- Adding a third encoding means touching three guards together — discovery, the pre-publish check, and the cached root-encoding check (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:1697`) — or one path silently accepts the new suffix.

## Verify

```
pnpm vitest run packages/session/session-persistence-jsonl/tests/jsonl.spec.ts
pnpm vitest run packages/session/session-persistence-jsonl/tests
pnpm run typecheck
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` (`locale/` holds translation catalogs and `tests/` holds specs; neither carries a `package.json`.)

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/session/session-persistence-jsonl`
<!-- study:end -->
