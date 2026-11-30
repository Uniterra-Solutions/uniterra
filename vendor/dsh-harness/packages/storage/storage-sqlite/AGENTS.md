# storage-sqlite

<!-- study:begin -->
## Scope

Implements the storage hub's `kv` facet over one SQLite database file: it registers backend `sqlite` on `ctx.storage`, opens the database once per backend, and hands each routed domain a KV unit whose records live one JSON document per row in `u_<unit>_<table>`. Callers get a durable, synchronous `node:sqlite`-backed store with unit-wide version stamping and typed `StorageError` failures; nothing here is model-visible, and the backend converts no application values.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `storage-sqlite` | `cordis.yml` entry `@deepseek-ai/dsh-storage-sqlite` with `config: { path, journalMode? }` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:172` |
| Backend `kv.open` (routed by the hub) | `ctx.storage.kv.open({ name, version, tables, hasGlobal, compatibleVersions? })` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:78` |
| Backend `close` | plugin disposer, or `backend.close()` on the `storageBackendServiceKey('sqlite')` instance | `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:144` |
| `openDatabase` (exported, also reachable as `@deepseek-ai/dsh-storage-sqlite/src/schema.ts`) | `openDatabase('/var/lib/dsh/data.db', 'wal')` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/schema.ts:60` |
| Unit `loadAll` | `unit.loadAll()` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:74` |
| Unit `putRecord` / `deleteRecord` / `deleteRecords` | `unit.putRecord('kv', 'theme', { dark: true })` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:108` |
| Unit `setGlobal` | `unit.setGlobal({ revision: 4 })` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:135` |
| Unit `close` | `unit.close()` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:178` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | backend registered as `sqlite` | the hub resolves backend `sqlite` and `storageBackendServiceKey('sqlite')` from `ctx`; disposing the plugin calls the returned disposer, then `backend.close()` | `export const inject = ['storage']` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:21` | a profile listing `@deepseek-ai/dsh-storage` then `@deepseek-ai/dsh-storage-sqlite` | default; the registration runs at `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:175` and the service key is provided at `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:181`; cross: `register` and `storageBackendServiceKey` are `dsh-storage`'s (`vendor/dsh-harness/packages/storage/storage/src/index.ts:26`) |
| `B02` | journal mode | the file runs under that pragma; `wal` (default) leaves `-wal`/`-shm` sidecars, rollback modes do not | `journalMode: z.union(['wal', 'delete', 'truncate', 'persist'] as const).default('wal')` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:47` | omit `journalMode` on a network mount → WAL sidecars fail to open; set `journalMode: delete` | applied at `vendor/dsh-harness/packages/storage/storage-sqlite/src/schema.ts:79`; `memory`/`off` are unrepresentable by design (`vendor/dsh-harness/packages/storage/storage-sqlite/src/schema.ts:29`) |
| `B03` | in-process database | no directory or file is created and all data vanishes with the process | `const actual = path === ':memory:' ? path : resolve(path)` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/schema.ts:61` | `config: { path: ':memory:' }` in a spec | the other arm creates the parent `0o700` and a missing file `0o600` (`vendor/dsh-harness/packages/storage/storage-sqlite/src/schema.ts:62`–`vendor/dsh-harness/packages/storage/storage-sqlite/src/schema.ts:64`) |
| `B04` | layout version mismatch | plugin load fails: `StorageError('version-mismatch')` escapes `openDatabase`, the handle is closed, and no backend is registered | `if (onDisk !== 0 && onDisk !== STORAGE_SQLITE_SCHEMA_VERSION) {` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/schema.ts:82` | open a file whose `PRAGMA user_version` is `2` | a fresh database (`onDisk === 0`) is stamped last at `vendor/dsh-harness/packages/storage/storage-sqlite/src/schema.ts:101`–`vendor/dsh-harness/packages/storage/storage-sqlite/src/schema.ts:105`, so a failed first open retries instead of rejecting |
| `B05` | invalid unit or table name | `kv.open` rejects with a plain `Error` naming `UNIT_NAME_RE`; no row, no table, no name slot | `if (!UNIT_NAME_RE.test(descriptor.name)) {` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:83` | `kv.open({ name: 'Settings', ... })` | the same guard per table at `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:87`; regex owned by `vendor/dsh-harness/packages/storage/storage/src/backend.ts:10` |
| `B06` | double open | the second `kv.open` for a live name rejects `is already open (double-open is a caller bug)`; the first unit stays usable | `if (this.units.has(descriptor.name)) {` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:91` | open `settings` twice without closing between | the name is reserved synchronously at `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:96`–`vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:98`, so a concurrent second open also rejects |
| `B07` | fresh unit materialized | `units` row inserted with `descriptor.version`, one STRICT `u_<unit>_<table>` table per declared table, and `loadAll` immediately serves the empty shape | `if (row === undefined) {` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:108` | first `kv.open({ name: 'settings', version: 1, tables: ['kv'], hasGlobal: true })` on a new file | default of `kv.open`; table name from `recordTableName` (`vendor/dsh-harness/packages/storage/storage-sqlite/src/schema.ts:117`), DDL at `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:118` |
| `B08` | version mismatch | `kv.open` rejects `StorageError('version-mismatch')` naming both versions, and the name slot is released | `} else if (row.version !== descriptor.version && !descriptor.compatibleVersions?.includes(row.version)) {` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:110` | medium stamped `1`, descriptor `version: 2` without `compatibleVersions: [1]` | the accepted-version arm stays unstamped on read and restamps on the first mutation (`B11`) |
| `B09` | closed backend | every `kv.open` after `close()` rejects `StorageError('closed')` | `if (this.closing !== undefined) {` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:79` | `await backend.close(); await backend.kv!.open(d)` | `close` is idempotent and shares one teardown promise (`vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:145`); once poisoned, the guard at `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:82` returns the retained error instead |
| `B10` | single-statement write | one prepared statement, no transaction, unit stamp untouched; resolves after the row changes | `if (!this.needsVersionStamp && !transactional) {` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:148` | `putRecord` on a unit whose medium stamp equals `descriptor.version` | default of `putRecord`/`deleteRecord`; the same arm serves every later write once the stamp is current (`vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:159`) |
| `B11` | version restamped in one transaction | `units.version` advances to `descriptor.version` in the same transaction as the data, so a later `kv.open` sees the new stamp | `if (this.needsVersionStamp && changed) {` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:155` | open `version: 2, compatibleVersions: [1]` over a stamped-`1` medium, then `putRecord` | `BEGIN IMMEDIATE` at `vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:152`; missing-key deletes and empty batches leave `changed` false and keep the stamp (`vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:126`), batches are always transactional (`vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:131`) |
| `B12` | rollback failure poisons the backend | the call rejects `StorageError('unknown-state')` whose cause aggregates both failures, and every later read, write, and `kv.open` rejects until the backend is closed and recreated | `} catch (rollbackError) {` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:164` | a `deleteRecords` batch whose rollback itself throws | failure retained through `onRollbackFailure` (`vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:170`) into `this.failure` (`vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:131`); a successful rollback rethrows the original error and preserves data and stamp (`vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:174`) |
| `B13` | malformed medium | `loadAll` rejects `StorageError('malformed-medium')` naming the table and key instead of returning partial records | `} catch (error) {` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:99` | a record row whose `value` column is `not-json` | an undeclared or never-written global yields `global: null` (`vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:86`–`vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:90`), not an error |
| `B14` | no global slot | `setGlobal` rejects with a plain `Error` (`declared no global slot`); the unit's tables stay usable | `if (this.globalUpsert === undefined) {` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:137` | `setGlobal` on a descriptor with `hasGlobal: false` | statements are prepared only when `descriptor.hasGlobal` (`vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:64`–`vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:71`) |
| `B15` | closed unit | every primitive rejects `StorageError('closed')`, and the open-name slot is freed so the same name can be opened again | `if (this.closed) {` | `vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:202` | `await unit.close(); await unit.loadAll()` | `close` is idempotent and releases the slot once (`vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:178`–`vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:183`); a poisoned backend also rejects here via `ensureBackendUsable` (`vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:205`) |

Excluded, because the caller sees a bug guard rather than a decision: the undeclared-table rejection (`if (statements === undefined) {`, `vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:210`) is a single static rejection with no state change; `settle`'s non-`Error` wrapper (`vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:197`) only changes the rejection's value class; `this.ready.catch(() => {})` (`vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:75`) only suppresses an unhandled rejection.

## Selection paths

```mermaid
flowchart TD
  E1(["cordis.yml: '@deepseek-ai/dsh-storage-sqlite'"])
  E2(["ctx.storage.kv.open(descriptor)"])
  E3(["unit.loadAll / putRecord / deleteRecord / deleteRecords / setGlobal"])
  E1 --> P01{"export const inject = ['storage']<br/>vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:21"}
  P01 -- "plugin loaded after the storage hub" --> B01["B01 backend registered as sqlite"]
  E1 --> P02{"journalMode: z.union(['wal', 'delete', 'truncate', 'persist'] as const).default('wal')<br/>vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:47"}
  P02 -- "wal (default) or an explicit rollback mode" --> B02["B02 journal mode applied"]
  E1 --> P03{"const actual = path === ':memory:' ? path : resolve(path)<br/>vendor/dsh-harness/packages/storage/storage-sqlite/src/schema.ts:61"}
  P03 -- "':memory:'" --> B03["B03 in-process database"]
  P03 -- "a filesystem path" --> P04{"if (onDisk !== 0 && onDisk !== STORAGE_SQLITE_SCHEMA_VERSION) {<br/>vendor/dsh-harness/packages/storage/storage-sqlite/src/schema.ts:82"}
  P04 -- "true" --> B04["B04 layout version mismatch rejects open"]
  P04 -- "false" --> E2
  E2 --> P09{"if (this.closing !== undefined) {<br/>vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:79"}
  P09 -- "true" --> B09["B09 closed backend rejects open"]
  P09 -- "false" --> P05{"if (!UNIT_NAME_RE.test(descriptor.name)) {<br/>vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:83"}
  P05 -- "true" --> B05["B05 invalid name rejects"]
  P05 -- "false" --> P06{"if (this.units.has(descriptor.name)) {<br/>vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:91"}
  P06 -- "true" --> B06["B06 double open rejects"]
  P06 -- "false" --> P07{"if (row === undefined) {<br/>vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:108"}
  P07 -- "true" --> B07["B07 fresh unit materialized"]
  P07 -- "false" --> P08{"} else if (row.version !== descriptor.version && !descriptor.compatibleVersions?.includes(row.version)) {<br/>vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:110"}
  P08 -- "true" --> B08["B08 version-mismatch rejects open"]
  P08 -- "false" --> E3
  E3 --> P15{"if (this.closed) {<br/>vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:202"}
  P15 -- "true" --> B15["B15 closed unit rejects"]
  P15 -- "false" --> P14{"if (this.globalUpsert === undefined) {<br/>vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:137"}
  P14 -- "true (setGlobal)" --> B14["B14 setGlobal rejects: no global slot"]
  P14 -- "false" --> P13{"} catch (error) {<br/>vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:99"}
  P13 -- "JSON.parse throws (loadAll)" --> B13["B13 malformed-medium"]
  P13 -- "parses" --> P10{"if (!this.needsVersionStamp && !transactional) {<br/>vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:148"}
  P10 -- "true" --> B10["B10 single-statement write"]
  P10 -- "false" --> P11{"if (this.needsVersionStamp && changed) {<br/>vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:155"}
  P11 -- "true" --> B11["B11 version restamped in transaction"]
  P11 -- "false" --> P12{"} catch (rollbackError) {<br/>vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:164"}
  P12 -- "rollback throws" --> B12["B12 backend poisoned: unknown-state"]
  P12 -- "rollback succeeds" --> R1(["original error rethrown; data and stamp preserved"])
```

## Invariants and traps

- A fresh database is stamped `PRAGMA user_version` LAST (`if (onDisk === 0) {`, `vendor/dsh-harness/packages/storage/storage-sqlite/src/schema.ts:101`), after both metadata tables exist — stamping before the DDL would turn a half-created file into a permanent `version-mismatch` for this build.
- `PRAGMA foreign_keys = ON` (`vendor/dsh-harness/packages/storage/storage-sqlite/src/schema.ts:77`) plus `unit_globals.unit REFERENCES units(name)` (`vendor/dsh-harness/packages/storage/storage-sqlite/src/schema.ts:97`) mean a global write needs the unit's `units` row; `materializeUnit` inserts it before any statement is prepared (`vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:109`).
- Unit and table names reach SQL identifiers by interpolation only after `UNIT_NAME_RE` passes (`vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:83`, `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:87`, DDL at `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:118`, statements at `vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:58`) — that regex is the whole injection guard; widening it changes SQL safety, not just naming.
- The open-name slot is reserved before the first await (`vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:96`–`vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:98`), which is what makes both double-open and concurrent open reject; deleting the reservation lets two opens race the same `CREATE TABLE IF NOT EXISTS`.
- Unit writes are synchronous and unsynchronized: `KvUnit` states that write ordering is the caller's responsibility (`vendor/dsh-harness/packages/storage/storage/src/backend.ts:81`), and nothing in `unit.ts` serializes concurrent calls.
- Records objects are created with `Object.create(null)` (`vendor/dsh-harness/packages/storage/storage-sqlite/src/unit.ts:80`) because keys are arbitrary caller strings; a plain `{}` would let the key `__proto__` mutate the prototype instead of landing as an own property.
- A rollback failure is terminal for the backend: `onRollbackFailure` sets `this.failure` (`vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:131`), `ensureUsable` rethrows it for every later open (`vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:104`, `vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:136`), and `this.ready.catch(() => {})` (`vendor/dsh-harness/packages/storage/storage-sqlite/src/index.ts:75`) suppresses only the unhandled rejection, not the error surface.

## Verify

```
# from vendor/dsh-harness
pnpm exec vitest run packages/storage/storage-sqlite/tests/sqlite-backend.spec.ts
pnpm run test
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/sqlite-backend.spec.ts` is a spec, and the shared conformance suite it consumes belongs to `vendor/dsh-harness/packages/storage/storage/`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/storage/storage-sqlite`
<!-- study:end -->
