# storage-domain

<!-- study:begin -->
## Scope

`ctx.storage.domain` is the KV layer with meaning: a plugin declares a domain once (`defineDomain`: name, version, zod record schemas, optional global slot) and gets back a handle whose reads are synchronous from an authoritative in-memory snapshot and whose writes are durable, ordered, and announced. Callers observe three things that the raw `KvUnit` below does not give them: `open` either returns a fully validated domain or rejects with a coded `DomainError` naming the offending table and key; every write resolves only after the backend acknowledged durability and memory already holds the new state; and each landed write emits `domain/changed` with the new snapshot. Which backend serves which domain is plugin config (`backend` + `routes`), not a hub-wide choice.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `storage-domain` | `cordis.yml`: `storage-domain: { backend, routes }`; injects `storage` plus one service key per named backend | `vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:217` |
| Service `ctx.storage.domain` / `ctx.storageDomain` | `ctx.storageDomain.open(spec)`, `.get(name)`, `.closeAll()` | `vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:234` |
| `DomainFacility.open(spec)` | `const domain = await facility.open(spec)` | `vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:103` |
| Spec declaration | `defineDomain({ name, version, tables, global?, layout?, compatibleVersions?, invalidRecords? })`, `domainTable(schema)`, `descriptorOf(spec)` | `vendor/dsh-harness/packages/storage/storage-domain/src/spec.ts:107` |
| Domain handle | `domain.table('items')`, `domain.global.get()`, `domain.close()` | `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:237` |
| Table handle | `t.put(k, v)`, `.get(k)`, `.delete(k)`, `.deleteMany(keys)`, `.update(k, fn)`, `.entries()`, `.keys()`, `.size` | `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:340` |
| Event `domain/changed` | `ctx.on('domain/changed', change => …)` | `vendor/dsh-harness/packages/storage/storage-domain/src/events.ts:46` |
| Error discriminant | `catch (e) { if (e instanceof DomainError) e.code }` | `vendor/dsh-harness/packages/storage/storage-domain/src/error.ts:34` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | already-open | `open` rejects with `DomainError` code `already-open`; the name stays reserved from the first call, including an in-flight open | `if (this.reserved.has(spec.name))` | `vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:104` | two `facility.open(spec)` with `name: 'demo'` in one tick | reservation released on failure (`vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:171`) or only after teardown (`vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:157`) |
| `B02` | backend route (default `config.backend`) | the unit opens over `routes[name]` when the name has a route, otherwise over `backend`; the caller sees which medium holds its data | `this.config.routes?.[spec.name] ?? this.config.backend` | `vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:109` | `{ backend: 'sqlite', routes: {} }` + spec `name: 'demo'` → sqlite | default; `routes` default `{}` (`vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:61`), `backend` required, no universal default (`vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:60`) |
| `B03` | facet-unsupported | `open` rejects with `facet-unsupported`, message naming backend and domain | `if (!backend.kv)` | `vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:111` | route `demo` to a backend registered without a `kv` facet | checked per routed backend, so a good default route does not cover a bad override |
| `B04` | backend-not-found | `open` rejects with the hub's `StorageError` code `backend-not-found`, not a `DomainError` | `if (!backend)` | `vendor/dsh-harness/packages/storage/storage/src/registry.ts:46` | `routes: { demo: 'typo' }` | cross: `dsh-storage` owns the predicate and the error; local call site `vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:110` |
| `B05` | invalid stored record | `open` rejects with `invalid-record` and `detail {table, key}`, unless the spec opted into skip and the backend can move the document — then the record is moved aside, logged with its cause, and open continues without it | `if (spec.invalidRecords !== 'backup-and-skip' \|\| unit.backupRecord === undefined) throw error` | `vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:131` | stored `items['a'] = {label:'x'}` missing `count`, spec without `invalidRecords` | one site, two outcomes; the skip arm needs both `invalidRecords: 'backup-and-skip'` (`vendor/dsh-harness/packages/storage/storage-domain/src/spec.ts:67`) and `KvUnit.backupRecord` (`vendor/dsh-harness/packages/storage/storage/src/backend.ts:153`); row wraps failures via `vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:203` |
| `B06` | global never written | `domain.global.get()` returns the spec's `initial` and nothing is written until the first `set` | `snapshot.global === null` | `vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:149` | fresh unit, spec `global: { schema, initial: { theme: 'plain' } }` | default for a new unit; the other arm parses and rejects `invalid-record` with `detail.table: ''` — the global slot has no skip policy (`vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:151`) |
| `B07` | no global declared | `domain.global` throws `domain 'x' declares no global` instead of returning a handle | `if (this.globalHandle === undefined)` | `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:225` | `bareSpec` without `global`, then `domain.global` | statically `never` too (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:111`), so only untyped/diagnostic callers reach it |
| `B08` | undeclared table | `domain.table(name)` throws `domain 'x' declares no table 'y'` | `if (table === undefined)` | `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:239` | `domain.table('items ')` (trailing space) | handles are only built for keys of `spec.tables` (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:204`) |
| `B09` | write after close | the returned promise rejects with `DomainError` code `closed`; already-queued writes still drain and emit | `if (this.disposing)` | `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:284` | `const p = t.put('k', v); domain.close(); t.put('k', v)` → second rejects | `disposing` is set before the drain (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:257`), so close-first is what rejects |
| `B10` | quarantined domain | reads throw the backend's `StorageError` and every later write rejects with it; `close()` still works and is the only exit | `if (this.failure !== undefined) throw this.failure` | `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:308` | backend rejects `deleteMany` with `unknown-state`, then `t.get('k')` | recorded at `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:294`; write-side reject at `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:290`; terminal until close, no recovery path |
| `B11` | read after teardown | `get`/`size`/`entries`/`keys` throw `DomainError` code `closed` once teardown finished | `if (this.closed)` | `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:305` | `await domain.close(); t.get('k')` | precedence: checked before `B10` (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:305` before `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:308`), close wins over quarantine |
| `B12` | delete absent key | resolves `false`; no backend call, no `domain/changed` | `if (!this.records.has(key)) return false` | `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:352` | `t.delete('missing')` | existence is decided at the job's chain slot, so a queued `put` of the same key makes this delete write (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:350`) |
| `B13` | deleteMany nothing present | resolves `0`; no `deleteRecords` call and no events | `if (present.length === 0) return 0` | `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:365` | `t.deleteMany(['a', 'a'])` with `a` absent | duplicates collapse first (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:364`); present keys are one backend batch plus one event per key (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:366`) |
| `B14` | update missing key | rejects `DomainError` code `missing-key`, no write and no event | `if (!this.records.has(key))` | `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:377` | `t.update('absent', x => x)` | same chain-slot rule as `B12`: `fn` sees the value current at its slot, so a queued `put` first makes it succeed |
| `B15` | nullable global rejected | `defineDomain` throws at module load, before any medium is touched: a schema accepting `null` cannot round-trip the `never written` sentinel | `if (spec.global !== undefined && spec.global.schema.safeParse(null).success)` | `vendor/dsh-harness/packages/storage/storage-domain/src/spec.ts:140` | `global: { schema: z.object({…}).nullable(), initial: null }` | other load-time throws (name `vendor/dsh-harness/packages/storage/storage-domain/src/spec.ts:108`, version `vendor/dsh-harness/packages/storage/storage-domain/src/spec.ts:111`, `compatibleVersions` `vendor/dsh-harness/packages/storage/storage-domain/src/spec.ts:115`, layout `vendor/dsh-harness/packages/storage/storage-domain/src/spec.ts:125`, `invalidRecords` `vendor/dsh-harness/packages/storage/storage-domain/src/spec.ts:131`, table name `vendor/dsh-harness/packages/storage/storage-domain/src/spec.ts:136`) are the same class: an `Error`, not a `DomainError` |

## Selection paths

```mermaid
flowchart TD
  E4(["plugin storage-domain: apply(ctx, config)<br/>vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:217"]) --> E1
  E1(["ctx.storage.domain.open(spec)<br/>vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:103"]) --> P1{"if (this.reserved.has(spec.name))<br/>vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:104"}
  P1 -- "yes" --> B01["B01 already-open"]
  P1 -- "no" --> P2{"this.config.routes?.[spec.name] ?? this.config.backend<br/>vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:109"}
  P2 -- "no route, default" --> B02["B02 default backend route"]
  P2 -- "route hit" --> P3
  B02 --> P3
  P3{"if (!backend.kv)<br/>vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:111"}
  P3 -- "yes" --> B03["B03 facet-unsupported"]
  P3 -- "no" --> P4{"if (!backend)<br/>vendor/dsh-harness/packages/storage/storage/src/registry.ts:46"}
  P4 -- "yes" --> B04["B04 backend-not-found"]
  P4 -- "no" --> P5{"if (spec.invalidRecords !== 'backup-and-skip' || unit.backupRecord === undefined) throw error<br/>vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:131"}
  P5 -- "yes" --> B05["B05 invalid stored record"]
  P5 -- "no, skip armed" --> P6
  B05 --> P6
  P6{"snapshot.global === null<br/>vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:149"}
  P6 -- "yes, default" --> B06["B06 global never written"]
  P6 -- "no" --> E5
  B06 --> E5
  E5(["domain handle: table() / global<br/>vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:237"]) --> P7{"if (table === undefined)<br/>vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:239"}
  P7 -- "yes" --> B08["B08 undeclared table"]
  P7 -- "no" --> P9{"if (this.closed)<br/>vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:305"}
  E5 --> P8{"if (this.globalHandle === undefined)<br/>vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:225"}
  P8 -- "yes" --> B07["B07 no global declared"]
  P8 -- "no" --> P9
  P9 -- "yes" --> B11["B11 read after teardown"]
  P9 -- "no" --> P10{"if (this.failure !== undefined) throw this.failure<br/>vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:308"}
  P10 -- "yes" --> B10["B10 quarantined domain"]
  P10 -- "no" --> E6(["sync read from memory<br/>vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:320"])
  E2(["table.put / delete / deleteMany / update<br/>vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:340"]) --> P11{"if (this.disposing)<br/>vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:284"}
  P11 -- "yes" --> B09["B09 write after close"]
  P11 -- "no" --> P12{"which table operation"}
  P12 -- "delete: if (!this.records.has(key)) return false<br/>vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:352" --> B12["B12 delete absent key"]
  P12 -- "deleteMany: if (present.length === 0) return 0<br/>vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:365" --> B13["B13 deleteMany nothing present"]
  P12 -- "update: if (!this.records.has(key))<br/>vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:377" --> B14["B14 update missing key"]
  P12 -- "put / delete present" --> E7(["unit write, then memory, then domain/changed<br/>vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:341"])
  E3(["defineDomain(spec)<br/>vendor/dsh-harness/packages/storage/storage-domain/src/spec.ts:107"]) --> P13{"if (spec.global !== undefined && spec.global.schema.safeParse(null).success)<br/>vendor/dsh-harness/packages/storage/storage-domain/src/spec.ts:140"}
  P13 -- "yes" --> B15["B15 nullable global rejected"]
  P13 -- "no" --> E8(["spec returned unchanged<br/>vendor/dsh-harness/packages/storage/storage-domain/src/spec.ts:146"])
```

## Invariants and traps

- **Durability first, memory second, event third.** A rejected backend write leaves the in-memory map untouched, so reads never see a value the medium rejected — `put` awaits then mutates then emits (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:342`).
- **The write chain is per domain and never rejects.** Each link is settled via `then(noop, noop)` (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:299`), which is what makes `close()`'s `await this.chain` a pure drain barrier (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:260`). Replacing that with a bare `result.then(...)` reintroduces an unhandled rejection and a broken barrier.
- **`deleteMany` commits memory for every key before the first listener runs** (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:369`, `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:370`), so every `domain/changed` observes the same removed set as the medium. Merging those two loops interleaves a listener with a half-applied batch.
- **`close()` is idempotent and single-teardown** via `this.disposal ??=` (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:252`); repeated close shares one run, so the unit is released once and `onClosed` frees the name once.
- **Name reservation lifetime.** A failed `open` releases the name unconditionally (`vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:171`); a successful one keeps it until `DomainImpl` teardown calls the facility hook (`vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:155`). Between those points a second `open` of the same name is `already-open`.
- **`null` is the medium's `never written` sentinel for the global** (`vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:149`), which is why `defineDomain` refuses a nullable global schema (`vendor/dsh-harness/packages/storage/storage-domain/src/spec.ts:140`); without it a stored `null` would silently revert to `initial`.
- **Global `set` does not validate locally** — the schema is enforced only when reading a stored value at `open` (`vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:151`, and the `set` contract at `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:31`). A bad `set` resolves, then poisons the *next* `open` with `invalid-record`; the write-side has no rejection to observe. Not enforced on the write path.
- **Reads return the stored objects themselves, no defensive copy** (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:39`). Mutating the returned record in place changes domain state without a write or an event. Not enforced.
- **A throwing `domain/changed` listener is contained and logged** (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:271`, `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:279`): the write already resolved and must not retroactively reject. A consumer that needs its side effect to be a precondition of the write is using the wrong hook.
- **Quarantine is terminal.** A backend `unknown-state` is remembered at `vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:294` and re-thrown by both the enqueue gate (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:290`) and reads (`vendor/dsh-harness/packages/storage/storage-domain/src/domain.ts:308`); only `close()` clears the domain.
- **Facility disposer closes leftovers before unmounting the form** (`vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:228`), so draining writes still emit `domain/changed`.

## Verify

Run from `vendor/dsh-harness` (not executed during this study):

```
pnpm vitest run packages/storage/storage-domain/tests/domain.spec.ts
pnpm run typecheck
```

The spec exercises the open sequence, `backup-and-skip`, the write chain, quarantine and both error codes through `DomainFacility` over `tests/helpers/memory-backend.ts`. `pnpm run test:coverage` is the repo gate (per-file 100% on `packages/*/*/src`).

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The unit's source, test and locale directories hold no package manifest; the `KvUnit` semantics this package consumes are owned by the sibling `vendor/dsh-harness/packages/storage/storage` unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/storage/storage-domain`
<!-- study:end -->
