# storage

<!-- study:begin -->
## Scope

The storage hub behind `ctx.storage`: two in-memory tables and no IO. Backend plugins register a medium owner under a name (`json`, `sqlite`), data-form plugins mount a facility under a form key (`domain`), and consumers resolve either by name — a composition's routing decision stays with the consumer's config, never with the hub. Every miss fails loud with a stable `StorageError` code. The directory also owns the normative KV contract text (`StorageBackend` / `KvUnit`, `UNIT_NAME_RE`) and the shared conformance suite that the sibling backends (`storage-json`, `storage-sqlite`) run against their own media; the hub itself never opens a unit, validates a name, or serializes a version.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Form mount | `ctx.storage.mount('domain', facility)` | `vendor/dsh-harness/packages/storage/storage/src/index.ts:64` |
| Form resolve | `ctx.storage.form('domain')` / `ctx.storage.domain` | `vendor/dsh-harness/packages/storage/storage/src/index.ts:82` |
| Backend register | `ctx.storage.backend.register('json', backend)` | `vendor/dsh-harness/packages/storage/storage/src/registry.ts:25` |
| Backend resolve | `ctx.storage.backend.get('json')` | `vendor/dsh-harness/packages/storage/storage/src/registry.ts:44` |

`ctx.storage` exists only once `ctx.plugin(Storage)` loads the service (`vendor/dsh-harness/packages/storage/storage/src/index.ts:47`); it has no decision of its own. Exported surfaces without a branch: `names()` (`vendor/dsh-harness/packages/storage/storage/src/registry.ts:59`) and `storageBackendServiceKey()` (`vendor/dsh-harness/packages/storage/storage/src/index.ts:26`).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | duplicate form mount | `mount` throws `StorageError` code `duplicate-mount`; the already-mounted facility stays resolvable, nothing is overwritten | `if (this.forms.has(form)) {` | `vendor/dsh-harness/packages/storage/storage/src/index.ts:65` | two `@deepseek-ai/dsh-storage-domain` rows both `mount('domain', facility)` | the throw precedes the `set` at `vendor/dsh-harness/packages/storage/storage/src/index.ts:68`, so the loser's facility is discarded |
| `B02` | form mounted and resolvable (default) | `mount` records the facility and returns its disposer; `form(form)` and `ctx.storage.domain` return it | the absence of `this.forms.has(form)` — the call reaches `this.forms.set(form, facility)` | `vendor/dsh-harness/packages/storage/storage/src/index.ts:68` | `ctx.storage.mount('domain', facility)` on a fresh hub | default; `form()` reads it back at `vendor/dsh-harness/packages/storage/storage/src/index.ts:86`; `cross: storage-domain` mounts `'domain'` at `vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:226` |
| `B03` | form not mounted | `form(form)` and the `ctx.storage.domain` getter throw `StorageError` code `form-not-mounted` | `if (!this.forms.has(form)) {` | `vendor/dsh-harness/packages/storage/storage/src/index.ts:83` | a consumer reads `ctx.storage.domain` before the domain row loads | the getter routes through this predicate at `vendor/dsh-harness/packages/storage/storage/src/index.ts:91` |
| `B04` | stale form disposer ignored | the second call of an old disposer removes nothing; `form(form)` still returns the successor facility | `if (this.forms.get(form) === facility) {` | `vendor/dsh-harness/packages/storage/storage/src/index.ts:71` | `dispose(); mount('domain', second); dispose()` again → `form('domain') === second` | records the false arm: an old disposer can never evict a newer mount |
| `B05` | duplicate backend registration | `register` throws `StorageError` code `duplicate-backend`; the first backend stays registered and resolvable | `if (this.backends.has(name)) {` | `vendor/dsh-harness/packages/storage/storage/src/registry.ts:26` | two backend rows both register the name `json` | registration is per exact name; different names coexist |
| `B06` | backend registered and resolvable (default) | `register` stores the backend and returns its disposer; `get(name)` returns it and `names()` lists the name | the absence of `this.backends.has(name)` — the call reaches `this.backends.set(name, backend)` | `vendor/dsh-harness/packages/storage/storage/src/registry.ts:29` | `dsh-storage-json` registers `json`; a domain configured `backend: json` resolves it | default; `get()` reads it back at `vendor/dsh-harness/packages/storage/storage/src/registry.ts:52`; insertion order is what `names()` reports |
| `B07` | unknown backend name | `get(name)` throws `StorageError` code `backend-not-found`; the message lists registered names, or `none` when empty (`vendor/dsh-harness/packages/storage/storage/src/registry.ts:49`) | `if (!backend) {` | `vendor/dsh-harness/packages/storage/storage/src/registry.ts:46` | domain config `backend: sqlite` with no `dsh-storage-sqlite` row | `cross: storage-domain` resolves at `vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:110`, so the throw surfaces during domain activation |
| `B08` | stale backend disposer ignored | the second call of an old register disposer removes nothing; `get(name)` still returns the re-registered backend | `if (this.backends.get(name) === backend) {` | `vendor/dsh-harness/packages/storage/storage/src/registry.ts:33` | HMR reloads `dsh-storage-json`, re-registers `json`, then the old disposer fires | records the false arm: a hot reload must not unhook the live backend |

Excluded, because no caller observes a difference: the `Storage` constructor's service name (`vendor/dsh-harness/packages/storage/storage/src/index.ts:54`), the `forms` map read at `vendor/dsh-harness/packages/storage/storage/src/index.ts:86` (the type already narrowed by `B03`), and the `it.each` case tables in `vendor/dsh-harness/packages/storage/storage/tests/contract.ts` — the conformance suite asserts a backend's behaviour, it takes no input of its own.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.storage.mount(form, facility)"])
  E2(["ctx.storage.form(form) / ctx.storage.domain"])
  E3(["ctx.storage.backend.register(name, backend)"])
  E4(["ctx.storage.backend.get(name)"])
  E5(["dispose() handed out by mount / register"])
  P1{"if (this.forms.has(form)) {<br/>vendor/dsh-harness/packages/storage/storage/src/index.ts:65"}
  P3{"if (!this.forms.has(form)) {<br/>vendor/dsh-harness/packages/storage/storage/src/index.ts:83"}
  P2{"if (this.forms.get(form) === facility) {<br/>vendor/dsh-harness/packages/storage/storage/src/index.ts:71"}
  P4{"if (this.backends.has(name)) {<br/>vendor/dsh-harness/packages/storage/storage/src/registry.ts:26"}
  P6{"if (!backend) {<br/>vendor/dsh-harness/packages/storage/storage/src/registry.ts:46"}
  P5{"if (this.backends.get(name) === backend) {<br/>vendor/dsh-harness/packages/storage/storage/src/registry.ts:33"}
  B01["B01 duplicate form mount"]
  B02["B02 form mounted and resolvable (default)"]
  B03["B03 form not mounted"]
  B04["B04 stale form disposer ignored"]
  B05["B05 duplicate backend registration"]
  B06["B06 backend registered and resolvable (default)"]
  B07["B07 unknown backend name"]
  B08["B08 stale backend disposer ignored"]
  E1 --> P1
  P1 -- "true" --> B01
  P1 -- "false" --> B02
  E2 --> P3
  P3 -- "true" --> B03
  P3 -- "false" --> B02
  E3 --> P4
  P4 -- "true" --> B05
  P4 -- "false" --> B06
  E4 --> P6
  P6 -- "true" --> B07
  P6 -- "false" --> B06
  E5 --> P2
  P2 -- "false" --> B04
  P2 -- "true" --> B03
  E5 --> P5
  P5 -- "false" --> B08
  P5 -- "true" --> B07
```

## Invariants and traps

- **A disposer is not teardown.** `register`'s disposer only deletes the map entry (`vendor/dsh-harness/packages/storage/storage/src/registry.ts:30`); it does not call `backend.close()`, and `mount`'s disposer does not dispose the facility. The owning plugin closes the backend after unregistering — a caller that treats the disposer as the close path leaves the medium and its open units behind.
- **Disposal is instance-guarded, not idempotent-by-handle.** Both disposers re-read the table and compare identity (`vendor/dsh-harness/packages/storage/storage/src/registry.ts:33`, `vendor/dsh-harness/packages/storage/storage/src/index.ts:71`), so dispose → re-register → stale dispose leaves the successor live. Removing that comparison would make HMR silently drop the live registration.
- **The lifecycle service key must equal the registration name.** `storageBackendServiceKey` derives `storage.backend.${name}` (`vendor/dsh-harness/packages/storage/storage/src/index.ts:27`), `storage-domain` injects exactly those keys (`vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:221`) and then resolves the backend by name through the registry (`vendor/dsh-harness/packages/storage/storage-domain/src/index.ts:110`). Nothing cross-checks the two: a backend that provides key `x` but registers as `y` makes the domain wait for `y` forever or resolve a different medium. not enforced.
- **One hub per Context.** `backend` and `forms` are instance fields of `Storage` (`vendor/dsh-harness/packages/storage/storage/src/index.ts:49`), not module globals; two contexts never share a registry. Nothing prevents a plugin from constructing its own `BackendRegistry`, which then no consumer can reach. not enforced.
- **`kv` and `backupRecord` are optional facets.** The hub never feature-detects them (`vendor/dsh-harness/packages/storage/storage/src/backend.ts:19`, `vendor/dsh-harness/packages/storage/storage/src/backend.ts:153`); a consumer must, or it dereferences `undefined` instead of failing with a code.
- **Names and layouts are validated by backends, not here.** `UNIT_NAME_RE` (`vendor/dsh-harness/packages/storage/storage/src/backend.ts:10`), the per-record key pattern `[a-zA-Z0-9_-]+` (`vendor/dsh-harness/packages/storage/storage/src/backend.ts:100`), the `single`-layout default (`vendor/dsh-harness/packages/storage/storage/src/backend.ts:64`) and the version accept/reject rules (`vendor/dsh-harness/packages/storage/storage/src/backend.ts:35`) are contract prose plus an unenforced regex export; the throw sites live in `storage-json` / `storage-sqlite`.
- **The unit does not serialize writes.** `KvUnit` states that write ordering is the caller's responsibility (`vendor/dsh-harness/packages/storage/storage/src/backend.ts:80`) and that concurrent `open` of one name rejects; the hub adds no lock around either, so a second opener is a caller bug that surfaces only inside the backend.
- **Default-export or nothing.** `Storage` must stay the default export with no plugin-shaped named export, or the Loader drops the plugin namespace (`vendor/dsh-harness/packages/storage/storage/src/index.ts:95`); no runtime check enforces it.

## Verify

```
pnpm vitest run packages/storage/storage/tests/registry.spec.ts
pnpm vitest run packages/storage/storage-json/tests/json-backend.spec.ts packages/storage/storage-sqlite/tests/sqlite-backend.spec.ts
pnpm run typecheck
```

The second line runs `runKvBackendContract` (`vendor/dsh-harness/packages/storage/storage/tests/contract.ts:32`) against both media; it is the suite a new backend must pass.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/` holds JSON message catalogs only, and `tests/` is the conformance suite. The sibling units `packages/storage/storage-json/`, `packages/storage/storage-sqlite/` and `packages/storage/storage-domain/` own their own rows and implement the `KvUnit` contract declared here.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only <base> HEAD -- vendor/dsh-harness/packages/storage/storage`
<!-- study:end -->
