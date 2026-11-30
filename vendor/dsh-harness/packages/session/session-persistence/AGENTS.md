# session-persistence

<!-- study:begin -->
## Scope

This directory is the Service Definition seam for durable session storage: it declares the abstract `ctx.sessionPersistence` service (`create`/`open`/`flush`/`stat`/`list`) and the `SessionHandle` interface callers use to read and append one session's event log, and it ships the validation vocabulary every backend must share — the format-version gate, the fail-closed event-type check, the deep-JSON materialization of headers and append batches, the contiguity check, and the stable error classes that point at the raw artifact. It stores nothing itself: a backend (today the sibling JSONL provider) owns bytes, ownership, materialization, and live-event routing. What a caller gets from this package is an id-addressed API whose failures are identical across backends and whose accepted input is exactly the persisted value.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Service Definition `SessionPersistence` (default export) | `ctx.sessionPersistence` after a backend registers | `vendor/dsh-harness/packages/session/session-persistence/src/index.ts:144` |
| `create` (abstract) | `await ctx.sessionPersistence.create(header, { inheritedEventCount })` | `vendor/dsh-harness/packages/session/session-persistence/src/index.ts:159` |
| `open` (abstract) | `await ctx.sessionPersistence.open(id, 'write')` | `vendor/dsh-harness/packages/session/session-persistence/src/index.ts:174` |
| `flush` (abstract, service-wide) | `await ctx.sessionPersistence.flush()` | `vendor/dsh-harness/packages/session/session-persistence/src/index.ts:187` |
| `stat` (abstract) | `await ctx.sessionPersistence.stat(id)` → snapshot or `undefined` | `vendor/dsh-harness/packages/session/session-persistence/src/index.ts:203` |
| `list` (abstract) | `await ctx.sessionPersistence.list()` | `vendor/dsh-harness/packages/session/session-persistence/src/index.ts:210` |
| `SessionHandle` (exported interface) | `handle.read(offset?, length?)` / `append(events)` / `flush()` / `close()` | `vendor/dsh-harness/packages/session/session-persistence/src/handle.ts:59` |
| `assertVersion` (exported fn) | `assertVersion(meta, location?)` | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:46` |
| `sessionFormatVersionRefusal` (exported fn) | `sessionFormatVersionRefusal(id, version)` | `vendor/dsh-harness/packages/session/session-persistence/src/errors.ts:133` |
| `validateStoredEvents` (exported fn) | `validateStoredEvents(meta, events, location?)` | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:69` |
| `materializeCreateHeader` (exported fn) | `materializeCreateHeader(header)` | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:112` |
| `materializeAppendBatch` (exported fn) | `materializeAppendBatch(events)` | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:131` |
| `assertContiguous` (exported fn) | `assertContiguous(id, events, cursor)` | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:145` |
| `assertStoredId` (exported fn) | `assertStoredId(id, meta)` | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:35` |
| Error classes (exported) | `error instanceof SessionAlreadyExistsError` etc. | `vendor/dsh-harness/packages/session/session-persistence/src/errors.ts:13` |
| `SessionPersistenceRevision` (brand) | `SessionPersistenceRevision('jsonl:…')` | `vendor/dsh-harness/packages/session/session-persistence/src/revision.ts:16` |
| Backend contract harness (tests export) | `runPersistenceContract(name, make)` from a backend spec | `vendor/dsh-harness/packages/session/session-persistence/tests/contract.ts:139` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | current format accepted | the version gate passes; the header and its events continue into the backend's decode/read path with no refusal | `meta.version !== SESSION_FORMAT_VERSION` is the gate's only predicate and does not match | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:50` | open a session whose header carries `SESSION_FORMAT_VERSION` | default of `assertVersion` |
| `B02` | non-current format refused | throws `SessionFormatUnsupportedError`; the stored log is never interpreted (no migration, no fallback) | `meta.version !== SESSION_FORMAT_VERSION` | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:50` | open a session whose header says v3 while the build reads v4 | direction of the refusal text is `B03`; when the backend passes a `location`, the message also carries `(raw log: <path>)` — built by `unsupported()` at `storage-contract.ts:25` |
| `B03` | version-refusal direction | newer stored version → "upgrade the harness to open it"; older stored version → "this build ships no upgrade path for it". Same error class either way | `version > SESSION_FORMAT_VERSION` | `vendor/dsh-harness/packages/session/session-persistence/src/errors.ts:134` | a v5 log read by a v4 build ("upgrade"); a v2 log read by a v4 build ("no upgrade path", the default arm) | backends call it before decoding version-dependent structure — `errors.ts:124-128`; the older arm is the ternary default at `errors.ts:136` |
| `B04` | unknown event vocabulary | refuses with `SessionFormatUnsupportedError` naming the type and seq; a type its writer marked `ignorable: true` skips the refusal, is adopted/frozen and returned | `!KNOWN_SESSION_EVENT_TYPES.has(event.type) && event.ignorable !== true` | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:75` | a log containing `future/thing` (refused) vs the same event with `ignorable: true` (loads) | the escape needs `event.ignorable === true`; rejection precedes adoption, so nothing is frozen on refusal |
| `B05` | retired `request/header` shape refused | throws the format refusal pointing at a retired pre-release harness; a current `request/header` event loads | `(data as Record<string, unknown>)['reason'] === 'fallback'` | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:86` | a v1-era header event whose `data.reason` is `"fallback"` | the enclosing guard also requires `typeof data === 'object' && data !== null` (`storage-contract.ts:85`) |
| `B06` | adoption failure classified | adoption-side format refusals are rethrown untouched; every other failure becomes `SessionPersistenceCorruptionError` carrying the original as `cause` | `error instanceof SessionFormatUnsupportedError` | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:97` | a `turn/start` event missing its `time` field → corruption, not format refusal | distinguishes "upset but intact" from "damaged"; the rethrow arm keeps `location` intact |
| `B07` | all-known log accepted | returns the same array after adopting and freezing each record in place; no copy, no throw | the `return events` fallthrough — no refusal above fires | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:103` | `oneTurnLog()` from the contract harness | default of `validateStoredEvents`; mutates the caller's array (`storage-contract.ts:95`) |
| `B08` | create header not lossless JSON | `create` rejects with `TypeError: session metadata must be losslessly JSON-serializable` before any storage work | `snapshot === undefined` | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:114` | a header carrying a `Map` in an extra property | default of `materializeCreateHeader` is the detached snapshot returned at `storage-contract.ts:120` |
| `B09` | create header `createdAt` invalid | rejects with `TypeError: session metadata createdAt must be a non-negative safe integer` | `!Number.isSafeInteger(snapshot.createdAt) \|\| snapshot.createdAt < 0` | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:117` | `createdAt: -1` (or `NaN`) | checked after the JSON snapshot, so a non-JSON `createdAt` reports the JSON error instead |
| `B10` | append batch not lossless JSON | `append` rejects with `TypeError`; nothing is stored, no seq advances | `batch === undefined` | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:133` | a batch whose event data holds a `BigInt` | default of `materializeAppendBatch` returns the detached batch (`storage-contract.ts:136`), which is what the backend persists |
| `B11` | non-contiguous append | `append` rejects with an `Error` naming the expected seq at that index and the actual one; the stored log is untouched | `event.seq !== cursor + index` | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:147` | stored next-seq 4, batch seqs `[4, 6]` | default: a batch starting exactly at the cursor passes and is appended (`storage-contract.ts:145`) |
| `B12` | mutation on a read handle | `append`/`flush` reject with `SessionReadOnlyError` naming the session and the operation; no bytes are written | `this.access !== 'write'` | `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:320` | `(await ctx.sessionPersistence.open(id, 'read')).append(events)` | delegates to `session-persistence-jsonl`; local call site is the `access` parameter declared at `vendor/dsh-harness/packages/session/session-persistence/src/index.ts:174`; `flush` has the same guard at `session-persistence-jsonl/src/storage.ts:206` |
| `B13` | stored id mismatch | plain `Error` naming both the requested id and the header's id; the artifact is not served under the wrong identity | `meta.id !== id` | `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:36` | `open('a')` resolves an artifact whose header says `b` | the only validator here that throws a bare `Error` rather than a `SessionPersistence*` class |

## Selection paths

```mermaid
flowchart TD
  E1(["open / read a stored session: assertVersion"])
  P1{"meta.version !== SESSION_FORMAT_VERSION<br/>vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:50"}
  B02["B02 non-current format refused"]
  P3{"!KNOWN_SESSION_EVENT_TYPES.has(event.type) && event.ignorable !== true<br/>vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:75"}
  B04["B04 unknown event vocabulary"]
  P4{"(data as Record<string, unknown>)['reason'] === 'fallback'<br/>vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:86"}
  B05["B05 retired request/header refused"]
  P5{"error instanceof SessionFormatUnsupportedError<br/>vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:97"}
  B06["B06 adoption failure classified"]
  P6{"no refusal fired: return events<br/>vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:103"}
  B07["B07 all-known log accepted"]
  E2(["validateStoredEvents(meta, events)"])
  E3(["sessionFormatVersionRefusal(id, version) called before decode"])
  P2{"version > SESSION_FORMAT_VERSION<br/>vendor/dsh-harness/packages/session/session-persistence/src/errors.ts:134"}
  B03["B03 refusal text direction"]
  B01["B01 current format accepted"]
  E1 --> P1
  P1 -- "yes" --> B02
  P1 -- "no: version matches" --> B01
  P1 -- "no: validation continues" --> P3
  P3 -- "yes" --> B04
  P3 -- "no" --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> P5
  P5 -- "yes: rethrown untouched / no: wrapped as corruption" --> B06
  E2 --> P6
  P6 -- "every record adopted and frozen" --> B07
  E3 --> P2
  P2 -- "yes: upgrade text / no: no-upgrade-path text" --> B03
```

```mermaid
flowchart TD
  E4(["create(header)"])
  P7{"snapshot === undefined<br/>vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:114"}
  B08["B08 create header not lossless JSON"]
  P8{"!Number.isSafeInteger(snapshot.createdAt) || snapshot.createdAt < 0<br/>vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:117"}
  B09["B09 create header createdAt invalid"]
  OK1(["detached header stored, write handle returned"])
  E5(["handle.append(events)"])
  P9{"batch === undefined<br/>vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:133"}
  B10["B10 append batch not lossless JSON"]
  P10{"event.seq !== cursor + index<br/>vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:147"}
  B11["B11 non-contiguous append"]
  P11{"this.access !== 'write'<br/>vendor/dsh-harness/packages/session/session-persistence-jsonl/src/storage.ts:320"}
  B12["B12 mutation on a read handle"]
  OK2(["batch accepted, seqs advanced"])
  E6(["backend resolved a header for the requested id"])
  P12{"meta.id !== id<br/>vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:36"}
  B13["B13 stored id mismatch"]
  E4 --> P7
  P7 -- "yes" --> B08
  P7 -- "no" --> P8
  P8 -- "yes" --> B09
  P8 -- "no" --> OK1
  E5 --> P9
  P9 -- "yes" --> B10
  P9 -- "no" --> P10
  P10 -- "yes" --> B11
  P10 -- "no" --> P11
  P11 -- "yes" --> B12
  P11 -- "no" --> OK2
  E6 --> P12
  P12 -- "yes" --> B13
```

## Invariants and traps

- The version gate is equality, not ordering: every non-current version refuses, and the ordering only selects the refusal text. A backend that decodes before calling `assertVersion` can misparse a future format and report "corrupt" where the user must see "upgrade the harness" — enforced at `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:50`, direction at `errors.ts:134`.
- `validateStoredEvents` adopts **in place** and returns the same array reference: the caller's array is mutated and frozen. Pass an array you exclusively own; a cached/shared decode array must be copied first — enforced at `vendor/dsh-harness/packages/session/session-persistence/src/storage-contract.ts:95`.
- Materialization snapshots in one traversal so the value that was validated is exactly the value persisted; splitting it into a check followed by a copy can re-read accessors into a different record — `storage-contract.ts:131-137`, same rule for headers at `storage-contract.ts:112-120`.
- `append` is best-effort; only a resolved `flush` promises crash survival, and a `flush` also materializes an empty created session so other processes can list it — `vendor/dsh-harness/packages/session/session-persistence/src/index.ts:131-132` and `handle.ts:88-109`.
- `create` with `header.isSeeded` true **must** carry `inheritedEventCount`; unseeded must omit it or pass `0`. Not enforced in this package — the seam only documents it (`index.ts:74-79`); the JSONL backend refuses at `vendor/dsh-harness/packages/session/session-persistence-jsonl/src/format.ts:123` and `:127`.
- `SessionOwnershipLostError` is exported and documented, but no shipped in-process backend throws it yet; a caller's catch for it is dead code today — `vendor/dsh-harness/packages/session/session-persistence/src/errors.ts:56-58`.
- `stat`/`list` revisions are comparable only within one service instance **and** one session id; equal means unchanged, unequal promises nothing, and write-ownership churn never changes them — `vendor/dsh-harness/packages/session/session-persistence/src/index.ts:193-198`.
- `SessionPersistenceRevision` is a compile-time brand erased at runtime: a raw backend string compares equal to a branded one — `vendor/dsh-harness/packages/session/session-persistence/src/revision.ts:9-17`.

## Verify

```
pnpm vitest run packages/session/session-persistence/tests/storage-contract.spec.ts
pnpm run typecheck
```

`tests/contract.ts` and `tests/live-write-contract.ts` are exported harnesses, not local specs: they run from the backend packages that call `runPersistenceContract` / the live-write equivalent (today `packages/session/session-persistence-jsonl`). Nothing in this directory executes without a mounted backend.

## Nested package roots

None — this directory is a leaf; `src/` holds only the seam modules and `tests/` holds the shared contract harnesses. The provider that owns ownership, materialization, torn-tail repair, and live-event routing is the sibling `vendor/dsh-harness/packages/session/session-persistence-jsonl/`, which owns the rows for what happens after `create`/`open`/`append` cross into storage.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/session/session-persistence`
<!-- study:end -->
