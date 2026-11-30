# @deepseek-ai/dsh-atomic-write

<!-- study:begin -->
## Scope

Two zero-dependency filesystem primitives that callers use to make a file-backed store safe to share: `writeFileAtomic` replaces one file's complete content through a random-suffix temp plus `rename`, so readers see either the old or the new bytes and the replaced inode carries the caller's permission bits; `withFileLock` serializes cross-process read-modify-write cycles on one file through a `wx`-created `<file>.lock` sibling, taking over a lock whose recorded holder PID is proven gone. Callers get an atomic commit, a stated mode, and a bounded-wait lock failure — not crash durability (no `fsync`), not schema validation, and not a Cordis plugin. The package is consumed by ~15 workspaces (config editors, credential stores, plugin manager, desktop settings, CUA, llm-deepseek upload index) as `@deepseek-ai/dsh-atomic-write`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `writeFileAtomic` | `await writeFileAtomic(filename, content, { mode, dirMode? })` | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:80` |
| exported fn `withFileLock` | `await withFileLock(filename, operation, { signal?, waitMs? })` | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:238` |
| exported type `WriteFileAtomicOptions` | `{ mode: number; dirMode?: number }` — `mode` is required, so every call site states permissions | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:50` |
| exported type `FileLockOptions` | `{ signal?: AbortSignal; waitMs?: number }` | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:200` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | atomic commit (default) | target read as the new complete bytes; replacement inode has exactly `options.mode`; a symlinked target is replaced, its referent kept; no `.tmp` sibling remains | default — the `wx` temp write and the first `rename` both succeed (`flag: 'wx'`, `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:89`) | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:90` | `writeFileAtomic(f, 'new', { mode: 0o600 })` over a `0o644` file → file content `new`, mode `0o600` | default; mode narrows a wider file with no `chmod` window |
| `B02` | caller-stated parent-dir mode | directories this call creates get `dirMode`; when omitted they get the `mkdir` default, subject to umask either way | `options.dirMode === undefined ? {} : { mode: options.dirMode }` | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:83` | `writeFileAtomic(p, 'a: 1\n', { mode: 0o600, dirMode: 0o700 })` on a missing dir → dir mode `0o700` | existing directories keep their mode |
| `B03` | Windows transient retry | replacement is retried with exponential backoff (20 ms doubling, capped 200 ms) and still commits | `WINDOWS_TRANSIENT_RENAME_ERRORS.has((error as NodeJS.ErrnoException \| null)?.code ?? '')` | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:27` | mocked `rename` failing `EBUSY` 3× then succeeding → 4 attempts, content `new` | set is `EACCES`, `EBUSY`, `EPERM` (`index.ts:19`); gated by `process.platform !== 'win32'` (`index.ts:26`) |
| `B04` | retry budget exhausted | rejects with the last transient error; target keeps its old bytes; temp sibling removed | `retries >= WINDOWS_RENAME_RETRY_LIMIT` | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:39` | `rename` always `EPERM` → rejects `EPERM` after 9 attempts, no `*.tmp` left | limit 8 retries (`index.ts:22`) |
| `B05` | non-transient rename failure | single attempt, error rethrown unchanged, target untouched, temp removed | `process.platform !== 'win32'` | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:26` | on Linux `rename` fails `EPERM` → 1 attempt, rejects `EPERM` | win32 error whose code is outside the transient set also lands here (`index.ts:38`) |
| `B06` | lock acquired (default) | operation runs, its value is returned, `<file>.lock` exists during it and is gone afterwards | default — the exclusive create succeeds and no contention predicate fires (`flag: 'wx'`, `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:250`) | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:250` | `withFileLock(f, async () => 'acquired')` on an unlocked file | default; lock content is `` `${process.pid}\n` `` with mode `0o600` |
| `B07` | wait timeout | rejects `atomic-write: timed out waiting for the writer lock at <lockPath>`; operation never runs; the holder's lock is untouched | `Date.now() >= deadline` | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:261` | live holder + `{ waitMs: 50 }` → throws within ~50 ms, `operation` not called | deadline from `options?.waitMs ?? DEFAULT_LOCK_WAIT_MS` (`index.ts:244`), default 2000 ms (`index.ts:197`); expiry fails rather than guessing |
| `B08` | caller abort | rejects with the abort reason; operation never runs; a held lock elsewhere is not released | `options?.signal?.throwIfAborted()` | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:248` | abort a waiting contender → rejects, holder's `.lock` still contains the holder PID | re-checked after acquisition (`index.ts:268`); the wait itself takes the signal (`index.ts:264`) |
| `B09` | `EEXIST` contention | contender sleeps 20 ms → 200 ms backoff and retries until the lock frees or the deadline passes | `code === 'EEXIST'` | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:100` | second `withFileLock` on a held file waits, then acquires after release | `isLockContention`; cadence fixed (`index.ts:185-186`) |
| `B10` | `EPERM` confirmed as contention | treated as contention (wait) only when a fresh `lstat` shows the lock path exists — the Windows exclusive-create case | `await lstat(lockPath)` | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:103` | on win32 an `EPERM` create with `<file>.lock` present → waits instead of throwing | reached only for `code === 'EPERM'` (`index.ts:101`); `lstat` throw → `false` (`index.ts:107`) |
| `B11` | other acquire error | original error rethrown immediately; operation never runs; nothing left behind | `process.platform !== 'win32'` | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:255` | `EPERM` on Linux (no lock path) → rejects `EPERM`, `operation` not called | on win32 an unconfirmed `EPERM` is retried exactly once via `retriedUnconfirmedPermissionError` (`index.ts:246`, `index.ts:257`); a repeated one rethrows |
| `B12` | dead-holder takeover | lock is removed and the contention is retried immediately (no backoff wait, and this iteration skips the deadline check) | `(error as NodeJS.ErrnoException).code === 'ESRCH'` | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:125` | `.lock` holding an exited PID + `{ waitMs: 0 }` → acquires, operation sees no stale lock | re-validated under a claim file (`index.ts:163`) before `rm` (`index.ts:165`); `continue` at `index.ts:259` precedes the timeout check |
| `B13` | takeover claim refused | lock is left alone; contender falls through to wait and eventually times out | `code === 'EEXIST' \|\| code === 'EPERM'` | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:159` | two contenders race the same dead record → the loser waits, winner's `.lock` survives | claim name = `sha256(record)` first 16 hex (`index.ts:153`); non-`EEXIST`/`EPERM` claim failure rethrows (`index.ts:160`) |
| `B14` | holder not provably dead | never takes over: the lock is waited for until the deadline, then `B07` fires | `pid === process.pid` | `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:119` | lock naming the contender's own PID (probe cannot see itself) → times out, lock intact | same no-takeover outcome for a record failing `/^\d+\n$/` (`index.ts:114`), `pid === 0 \|\| pid > 0x7fffffff` (`index.ts:117`), a live PID (`index.ts:121`), and `EPERM` (exists under another user, `index.ts:125`) |

## Selection paths

```mermaid
flowchart TD
  E1(["writeFileAtomic(filename, content, { mode, dirMode? })"])
  P1{"options.dirMode === undefined ? {} : { mode: options.dirMode }<br/>vendor/dsh-harness/packages/util/atomic-write/src/index.ts:83"}
  P2{"WINDOWS_TRANSIENT_RENAME_ERRORS.has(code)<br/>vendor/dsh-harness/packages/util/atomic-write/src/index.ts:27"}
  P3{"retries >= WINDOWS_RENAME_RETRY_LIMIT<br/>vendor/dsh-harness/packages/util/atomic-write/src/index.ts:39"}
  P4{"process.platform !== 'win32'<br/>vendor/dsh-harness/packages/util/atomic-write/src/index.ts:26"}
  B01["B01 atomic commit (default)"]
  B02["B02 caller-stated parent-dir mode"]
  B03["B03 Windows transient retry"]
  B04["B04 retry budget exhausted"]
  B05["B05 non-transient rename failure"]
  E1 --> P1
  P1 -- "dirMode stated" --> B02
  P1 -- "omitted" --> P4
  P4 -- "rename resolves" --> B01
  P4 -- "failure, not win32" --> B05
  P4 -- "failure, win32" --> P2
  P2 -- "not transient (or non-win32)" --> B05
  P2 -- "transient" --> P3
  P3 -- "no: retried, then commits" --> B03
  P3 -- "yes: budget spent" --> B04
```

```mermaid
flowchart TD
  E2(["withFileLock(filename, operation, { signal?, waitMs? })"])
  P5{"options?.signal?.throwIfAborted()<br/>vendor/dsh-harness/packages/util/atomic-write/src/index.ts:248"}
  P6{"code === 'EEXIST'<br/>vendor/dsh-harness/packages/util/atomic-write/src/index.ts:100"}
  P7{"await lstat(lockPath)<br/>vendor/dsh-harness/packages/util/atomic-write/src/index.ts:103"}
  P8{"(error as NodeJS.ErrnoException).code === 'ESRCH'<br/>vendor/dsh-harness/packages/util/atomic-write/src/index.ts:125"}
  P9{"pid === process.pid<br/>vendor/dsh-harness/packages/util/atomic-write/src/index.ts:119"}
  P10{"code === 'EEXIST' || code === 'EPERM'<br/>vendor/dsh-harness/packages/util/atomic-write/src/index.ts:159"}
  P11{"process.platform !== 'win32'<br/>vendor/dsh-harness/packages/util/atomic-write/src/index.ts:255"}
  P12{"Date.now() >= deadline<br/>vendor/dsh-harness/packages/util/atomic-write/src/index.ts:261"}
  B06["B06 lock acquired (default)"]
  B07["B07 wait timeout"]
  B08["B08 caller abort"]
  B09["B09 EEXIST contention"]
  B10["B10 EPERM confirmed as contention"]
  B11["B11 other acquire error"]
  B12["B12 dead-holder takeover"]
  B13["B13 takeover claim refused"]
  B14["B14 holder not provably dead"]
  E2 --> P5
  P5 -- "aborted" --> B08
  P5 -- "not aborted" --> B06
  P5 -- "exclusive create fails" --> P6
  P6 -- "EEXIST" --> P8
  P6 -- "EPERM" --> P7
  P6 -- "other code" --> P11
  P7 -- "lock path exists" --> P8
  P7 -- "lstat rejects" --> P11
  P11 -- "rethrow (win32: one retry)" --> B11
  P8 -- "ESRCH: holder gone" --> P9
  P8 -- "live or EPERM: no proof" --> P9
  P8 -- "no takeover this iteration" --> P12
  P9 -- "yes: unprovable" --> B14
  P9 -- "no: probe confirms gone" --> P10
  P10 -- "claim refused" --> B13
  P10 -- "claim taken" --> B12
  P12 -- "now >= deadline" --> B07
  P12 -- "EEXIST, budget left: wait" --> B09
  P12 -- "EPERM, budget left: wait" --> B10
  P12 -- "retry the exclusive create" --> P5
```

## Invariants and traps

- The temp path is `filename` + 6 random hex bytes + `.tmp`, same directory as the target, so the `rename` stays on one filesystem and cannot degrade to copy+delete — `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:87`.
- The temp is opened with `flag: 'wx'`, so a symlink planted at the temp path is refused rather than followed; `rename` then replaces a symlinked *target* itself instead of writing through to its referent — `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:89`, `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:90`.
- `mode` is a required field, so no call site can inherit an ambient permission default; the fresh inode carries it through the rename, which is why replacing a `0o644` file with `0o600` has no chmod race — `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:50`.
- Any write or rename failure removes the temp with `{ force: true }` and rethrows: no `.tmp` residue and the target keeps its old bytes — `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:92`.
- Crash durability is explicitly out of scope: no `fsync` of file or parent directory, so the rename is atomic for readers but not durable across power loss — `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:85`.
- A successful takeover retries with no wait and skips the deadline check for that iteration, because `continue` (`index.ts:259`) runs before the timeout test (`index.ts:261`); adding a wait there would break the `{ waitMs: 0 }` takeover case.
- Takeover re-reads the lock under a `sha256(record)`-named claim and removes it only when the record is unchanged and its PID is still gone, so a lock a successor acquired is never deleted — `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:163`.
- `holderExited` refuses PID 0, PIDs above int32, and its own PID, so a runtime whose probe cannot see itself does not take over its own lock — `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:117`, `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:119`.
- The lock is released in a `finally` with `{ force: true }` regardless of the operation's outcome, so a throw inside `operation` still frees the file — `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:271`.
- `withFileLock` does not create the parent directory; a missing parent surfaces from the exclusive create (or its `lstat` probe) instead of from a `mkdir` — `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:250`, documented at `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:232`.
- Readers never take the lock, so the rename commit is the only synchronization readers rely on; a caller that reads without the lock can still observe a state older than the last commit it just made — `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:9`.
- PIDs are compared on the contender's host: writers on other hosts or in other PID namespaces sharing one file are unsupported and could both hold the lock — not enforced, documented at `vendor/dsh-harness/packages/util/atomic-write/src/index.ts:230`.

## Verify

```
cd vendor/dsh-harness && pnpm vitest run packages/util/atomic-write/tests/atomic-write.spec.ts
cd vendor/dsh-harness && pnpm run typecheck
```

The spec covers Windows rename retry and budget exhaustion, symlink and mode replacement, abort during contention, takeover (single and racy), timeout at the stated `waitMs`, and claim refusal — `vendor/dsh-harness/packages/util/atomic-write/tests/atomic-write.spec.ts:124`, `vendor/dsh-harness/packages/util/atomic-write/tests/atomic-write.spec.ts:222`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/` holds one spec, not a package root (`vendor/dsh-harness/packages/util/atomic-write/tests/atomic-write.spec.ts`).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/util/atomic-write`
<!-- study:end -->
