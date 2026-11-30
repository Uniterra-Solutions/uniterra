# storage-json

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-storage-json` is the JSON-medium provider of the storage hub's `kv` facet: callers hand it a unit descriptor (`name`, `version`, `tables`, `hasGlobal`, optional `layout`) and get a `KvUnit` handle whose records live as readable, pretty-printed JSON under the configured `root`. Two layouts decide who owns the state — `single` keeps one memory-authoritative `<root>/<name>.json` rewritten whole on every write, `per-record` treats the `<root>/<name>/` directory as authoritative and rewrites one version-stamped document per record. Every file replacement is temp-write + fsync + `rename`, and every publish stamps the descriptor's current version; the unit layer does not serialize concurrent writes, so ordering belongs to the domain layer's write chain. The plugin registers backend id `json` and contributes no prompt, tool, or schema.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin load/dispose (registration) | `- name: '@deepseek-ai/dsh-storage-json'` with `config.root` | `vendor/dsh-harness/packages/storage/storage-json/src/index.ts:109` |
| Backend `kv.open` (unit handle) | `ctx.storage.backend('json').kv.open(descriptor)` | `vendor/dsh-harness/packages/storage/storage-json/src/index.ts:51` |
| Unit `loadAll` | `unit.loadAll()` | `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:68`, `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:207` |
| Unit `putRecord` | `unit.putRecord(table, key, value)` | `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:77`, `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:218` |
| Unit `deleteRecord` / `deleteRecords` | `unit.deleteRecords(table, keys)` | `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:96`, `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:240` |
| Unit `setGlobal` | `unit.setGlobal(value)` | `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:114`, `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:315` |
| Unit `backupRecord` (optional member) | `unit.backupRecord(table, key)` | `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:305` |
| Unit `close` | `unit.close()` | `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:128`, `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:325` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | open after backend close | `kv.open()` rejects with `StorageError` code `closed`; no directory or file is touched | `if (this.closed)` | `vendor/dsh-harness/packages/storage/storage-json/src/index.ts:52` | `await backend.close()` then `backend.kv.open(desc)` | checked before `validateDescriptor`, so a closed backend reports `closed`, not `malformed-medium` |
| `B02` | invalid unit or table name | open rejects `StorageError` code `malformed-medium` before any medium access | `if (!UNIT_NAME_RE.test(descriptor.name))` | `vendor/dsh-harness/packages/storage/storage-json/src/index.ts:94` | `open({ name: 'Workspace', version: 1, tables: ['workspaces'], hasGlobal: false })` | table names checked by `if (!UNIT_NAME_RE.test(table))` (`vendor/dsh-harness/packages/storage/storage-json/src/index.ts:98`); regex `/^[a-z][a-z0-9_]*$/` (`vendor/dsh-harness/packages/storage/storage/src/backend.ts:10`); `cross: storage` owns the regex |
| `B03` | per-record layout | open resolves a stateless tree unit at `<root>/<name>/`; opening touches nothing on disk and `loadAll()` re-reads the directory every call | `descriptor.layout === 'per-record'` | `vendor/dsh-harness/packages/storage/storage-json/src/index.ts:69` | descriptor `{ name: 'cache', version: 1, tables: ['terms'], hasGlobal: false, layout: 'per-record' }` | `cross: storage` owns `layout` (`vendor/dsh-harness/packages/storage/storage/src/backend.ts:56-64`) |
| `B04` | single layout (default) | open resolves a whole-file unit at `<root>/<name>.json` with in-memory state authoritative; the file is read but not rewritten at open | `: await openSingleUnit(descriptor, this.root, onClose)` | `vendor/dsh-harness/packages/storage/storage-json/src/index.ts:71` | descriptor with no `layout` field | default: `layout` absent means `'single'` (`vendor/dsh-harness/packages/storage/storage/src/backend.ts:57`); `state.version = descriptor.version` at `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:51` stamps the next publish with the current version |
| `B05` | missing whole-unit file | `open` resolves with every declared table empty and `global: null`; nothing is materialized until the first write | `text === undefined` | `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:43` | first `open` against an empty `root` | `text` stays `undefined` only because `if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error` (`vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:39`); every other read error propagates raw |
| `B06` | rejected stored version | open rejects `StorageError` code `version-mismatch`; an accepted `compatibleVersions` stamp opens instead and keeps the file unchanged until a write restamps it | `version !== descriptor.version && !descriptor.compatibleVersions?.includes(version)` | `vendor/dsh-harness/packages/storage/storage-json/src/format.ts:66` | file `{"unit":{"name":"w","version":1}}` opened with `version: 2` and no `compatibleVersions` | accepted older file reads its own `version` into state, then `state.version` is overwritten to current at `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:51`; whole-unit layout rejects where per-record discards |
| `B07` | absent declared table | that table appears as `{}` in `loadAll()`; declared tables present in the document are unaffected | `records === undefined` | `vendor/dsh-harness/packages/storage/storage-json/src/format.ts:81` | document holds only `workspaces`, descriptor also declares `settings` → `tables.settings` is `{}` | a declared table whose value is an array or primitive rejects instead: `if (typeof records !== 'object' \|\| records === null \|\| Array.isArray(records))` (`vendor/dsh-harness/packages/storage/storage-json/src/format.ts:85`) |
| `B08` | `tables` is an array | open rejects `StorageError` code `malformed-medium` instead of reading every declared table as absent and replacing the file with that empty view on the next publish | `typeof tables !== 'object' \|\| tables === null \|\| Array.isArray(tables)` | `vendor/dsh-harness/packages/storage/storage-json/src/format.ts:75` | `{"unit":{"name":"w","version":1},"tables":[]}` | rationale at `vendor/dsh-harness/packages/storage/storage-json/src/format.ts:72-74`; the array guard is the branch — `typeof` alone admits it |
| `B09` | legacy bootstrap | an unmaterialized per-record tree copies records from `<root>/<name>.json` into current-stamped documents during `loadAll()`; the source file is left untouched | `if (!hasNewState)` | `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:102` | fresh upgrade: `cache/` absent, valid `cache.json` present, unit opened with `layout: 'per-record'` | inner gates `if (document.unit?.name !== descriptor.name) return` (`vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:143`) and `if (typeof stamped !== 'number' \|\| !acceptedStamps(descriptor).includes(stamped)) return` (`vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:145`); any declared table directory or `global.json` sets `hasNewState` true and suppresses bootstrap for the whole unit (`vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:87-101`) |
| `B10` | foreign record document | a record file that is malformed, not named `*.json`, has an unsafe key, or carries an unaccepted stamp reads as an absent record; the unit still opens | `typeof stamped !== 'number' \|\| !versions.includes(stamped)` | `vendor/dsh-harness/packages/storage/storage-json/src/format.ts:126` | `<root>/cache/terms/abc.json` stamped `0` while the descriptor accepts `1` | other skip guards: `if (!file.name.endsWith('.json')) return` (`vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:167`) and `if (!SAFE_KEY_RE.test(key)) return` (`vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:169`); malformed JSON is caught and returns `undefined` (`vendor/dsh-harness/packages/storage/storage-json/src/format.ts:119-123`); the document is kept, not deleted or migrated |
| `B11` | unsafe per-record key | the write rejects with a plain `Error` before any file operation; the medium is unchanged | `if (!SAFE_KEY_RE.test(key))` | `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:376` | `unit.putRecord('terms', '../escape', value)` | regex `/^[a-zA-Z0-9_-]+$/` at `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:40`; `deleteRecords` validates every key before staging (`vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:244`) |
| `B12` | empty delete batch | resolves; no publish, no version restamp, and on per-record no directory fsync | `if (removed.size === 0) return` | `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:105` | `unit.deleteRecords('terms', [])`, or only keys that are already absent | default no-op path; per-record skips a missing key with `if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue` (`vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:263`) and gates fsync on `if (staged.length > 0)` (`vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:268`) |
| `B13` | failed-restore quarantine | the batch rejects `StorageError` code `unknown-state`; every later operation on that unit rejects the same error, while `close()` still releases it | `if (restoreFailures.length === 0) throw error` | `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:285` | a staging rename fails, then restoring the staged documents also fails | when restore failures exist the error is built at `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:286-291` and stored in `this.unusable`; the quarantine read is `if (this.unusable !== undefined) throw this.unusable` (`vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:339`); `close()` is not guarded by it |
| `B14` | undeclared global slot | `setGlobal` rejects with a plain `Error` (not a `StorageError`) and writes nothing | `if (!this.descriptor.hasGlobal)` | `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:116` | descriptor `hasGlobal: false` then `unit.setGlobal({ theme: 'dark' })` | same guard in the per-record class at `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:317` |
| `B15` | operation after close | every unit method except `close()` rejects `StorageError` code `closed`; `close()` is idempotent and drains in-flight writes | `if (this.closed)` | `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:336` | `await unit.close(); await unit.loadAll()` | identical guard at `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:139`; `close()` drains then calls the backend's open-slot release (`vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:128-136`, `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:325-333`) |

`apply` has no branch of its own: it unconditionally constructs the backend, registers it as `json` inside `ctx.effect` (`vendor/dsh-harness/packages/storage/storage-json/src/index.ts:112`), and its disposer unregisters and closes it (`vendor/dsh-harness/packages/storage/storage-json/src/index.ts:113-116`) — a caller observes the registered id and the teardown, never a decision.

## Selection paths

```mermaid
flowchart TD
  E1(["'@deepseek-ai/dsh-storage-json' + config.root -> ctx.storage.backend.register('json') / kv.open(descriptor)"])
  P0{"if (this.closed)<br/>vendor/dsh-harness/packages/storage/storage-json/src/index.ts:52"}
  P1{"if (!UNIT_NAME_RE.test(descriptor.name))<br/>vendor/dsh-harness/packages/storage/storage-json/src/index.ts:94"}
  P2{"descriptor.layout === 'per-record'<br/>vendor/dsh-harness/packages/storage/storage-json/src/index.ts:69"}
  B01["B01 open after backend close"]
  B02["B02 invalid unit or table name"]
  B03["B03 per-record layout"]
  B04["B04 single layout (default)"]
  E1 --> P0
  P0 -- yes --> B01
  P0 -- no --> P1
  P1 -- yes --> B02
  P1 -- no --> P2
  P2 -- yes --> B03
  P2 -- no --> B04
```

```mermaid
flowchart TD
  U(["unit.loadAll() / putRecord() / deleteRecords() / setGlobal()"])
  C{"if (this.closed)<br/>vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:336"}
  OPS{"which unit operation"}
  S1{"text === undefined<br/>vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:43"}
  S2{"version !== descriptor.version && !descriptor.compatibleVersions?.includes(version)<br/>vendor/dsh-harness/packages/storage/storage-json/src/format.ts:66"}
  S3{"typeof tables !== 'object' || tables === null || Array.isArray(tables)<br/>vendor/dsh-harness/packages/storage/storage-json/src/format.ts:75"}
  S4{"records === undefined<br/>vendor/dsh-harness/packages/storage/storage-json/src/format.ts:81"}
  R1{"!hasNewState<br/>vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:102"}
  R2{"typeof stamped !== 'number' || !versions.includes(stamped)<br/>vendor/dsh-harness/packages/storage/storage-json/src/format.ts:126"}
  K1{"!SAFE_KEY_RE.test(key)<br/>vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:376"}
  D1{"removed.size === 0<br/>vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:105"}
  D2{"restoreFailures.length === 0<br/>vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:285"}
  G1{"!this.descriptor.hasGlobal<br/>vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:116"}
  B15["B15 operation after close"]
  B05["B05 missing whole-unit file"]
  B06["B06 rejected stored version"]
  B07["B07 absent declared table"]
  B08["B08 tables is an array"]
  B09["B09 legacy bootstrap"]
  B10["B10 foreign record document"]
  B11["B11 unsafe per-record key"]
  B12["B12 empty delete batch"]
  B13["B13 failed-restore quarantine"]
  B14["B14 undeclared global slot"]
  U --> C
  C -- yes --> B15
  C -- no --> OPS
  OPS -- "loadAll, single" --> S1
  S1 -- yes --> B05
  S1 -- no --> S2
  S2 -- yes --> B06
  S2 -- no --> S3
  S3 -- yes --> B08
  S3 -- no --> S4
  S4 -- yes --> B07
  OPS -- "loadAll, per-record" --> R1
  R1 -- yes --> B09
  R1 -- no --> R2
  R2 -- yes --> B10
  OPS -- "putRecord, per-record" --> K1
  K1 -- yes --> B11
  OPS -- "deleteRecords, single" --> D1
  D1 -- yes --> B12
  OPS -- "deleteRecords, per-record" --> D2
  D2 -- "no" --> B13
  OPS -- setGlobal --> G1
  G1 -- yes --> B14
```

## Invariants and traps

- `single` state is memory-authoritative: `loadAll()` never re-reads the file, so an external writer's change is invisible until the unit is closed and reopened — enforced by `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:68-75`.
- A failed `single` publish rolls memory back to the previous value, including a batch delete's every removed entry — `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:85-89` and `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:108-111`. Only the in-memory value is restored; an I/O error arriving after `rename` can leave a newer file than memory, so recovery is close + reopen.
- A `single` batch delete publishes once for the whole batch, not once per key — enforced by the single `publish()` call at `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:108`.
- Per-record state is the directory, not a cache: `loadAll()` calls `loadPerRecordState` on every call (`vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:209`), so writes made through another handle show up without reopen.
- Per-record batch delete stages each document to `<key>.json.deleting`, fsyncs the table directory, then unlinks; because `open` reads only `*.json`, `.deleting` and `.bak.*` residue is invisible — `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:259`, `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:268`, `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:295`, `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:167`.
- `backupRecord` exists only on per-record units: `KvUnit.backupRecord?` is optional (`vendor/dsh-harness/packages/storage/storage/src/backend.ts:153`) and the domain consumer tests `unit.backupRecord === undefined` to fall back to its reject-loud path (`vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:131`); the `single` class cannot serve `invalidRecords: 'backup-and-skip'`.
- Undeclared table access throws a plain `Error`, not a `StorageError`, in both classes — `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:147` and `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:345`.
- Opening the same unit name twice without closing rejects with a plain `Error` reserved synchronously — predicate `if (this.open.has(descriptor.name) || this.opening.has(descriptor.name))` (`vendor/dsh-harness/packages/storage/storage-json/src/index.ts:54`); the reservation makes a concurrent open fail rather than race (`vendor/dsh-harness/packages/storage/storage-json/src/index.ts:58-60`).
- `close()` during an in-flight open closes the freshly opened unit and rejects `closed` instead of handing out a live handle — predicate `if (this.closed)` (`vendor/dsh-harness/packages/storage/storage-json/src/index.ts:72`), closing at `vendor/dsh-harness/packages/storage/storage-json/src/index.ts:75`. Backend `close()` drains in-flight opens with `Promise.allSettled([...this.opening.values()])` (`vendor/dsh-harness/packages/storage/storage-json/src/index.ts:86`).
- Publish durability is temp-file, fsync, `rename`, parent-directory fsync — `vendor/dsh-harness/packages/storage/storage-json/src/atomic.ts:25-35`; the directory fsync is skipped on Windows (`if (process.platform === 'win32') return`, `vendor/dsh-harness/packages/storage/storage-json/src/atomic.ts:49`), so Windows durability rests on libuv's replace-rename.
- Legacy bootstrap writes record files without the per-record key guard: keys come straight from the legacy document at `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:152-155`, and `assertSafeKey` is not called on that path — `not enforced` beyond the declaration-time unit/table name checks.
- The unit layer never queues writes: two concurrent calls on one handle both publish, and last completion wins — stated at `vendor/dsh-harness/packages/storage/storage-json/src/single-unit.ts:5-9` and `vendor/dsh-harness/packages/storage/storage-json/src/per-record-unit.ts:188-191`; ordering is the caller's write chain.

## Verify

From `vendor/dsh-harness` (no install, build, or test run was performed for this study):

```
pnpm vitest run packages/storage/storage-json/tests
pnpm vitest run packages/storage/storage-json/tests/json-backend.spec.ts -t "json backend specifics"
pnpm vitest run packages/storage/storage-json/tests/per-record-batch.spec.ts
pnpm typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` splits only into the plugin entry, the two layout unit classes, the format codec, and the atomic writer; `tests/` and `locale/` carry no runtime entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/storage/storage-json`
<!-- study:end -->
