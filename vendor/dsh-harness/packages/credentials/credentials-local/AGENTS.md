# credentials-local

<!-- study:begin -->
## Scope

This provider is the harness's writable credential store. It answers `CredentialRef` lookups over one fixed precedence ladder — managed YAML document, launch environment, project `.env`, harness-home `.env` — owns the only durable writes for both references (`refs`) and plugin records (`records`), and keeps the `credentials` seam live across processes by watching that one YAML document. A caller gets, per reference, a value plus the layer id that supplied it or `configured: false`; per credential key, the stored record verbatim; and, after every committed change, a `credentials/reference-updated` or `credentials/record-updated` event. No other directory writes the document.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin (default export) | `ctx.plugin(LocalCredentialProvider, { path?, dshHome?, watch?, debounceMs? })` / `cordis.yml` entry | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:531` |
| Config resolution | `resolveSpec(config)` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:88` |
| Document parse (boot, reload, write) | `parseCredentialsDocument(text, filename)` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:192` |
| Pre-release layout recognizer | `renderFlatLayoutMigration(text)` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:245` |
| Reference read half | `ctx.credentials.resolve(ref)` / `describe(ref)` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:638` |
| Reference write half | `ctx.credentials.set(ref, value)` / `unset(ref)` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:659` |
| Record half | `ctx.credentials.readRecord(key)` / `describeRecord` / `listRecords` / `modifyRecord(key, mutate)` / `deleteRecord` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:670` |
| Emitted events | `credentials/reference-updated`, `credentials/record-updated` on `ctx.events` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:787` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | stored file wins | `resolve` returns `{ value, source: 'file' }`; `describe` adds `masked` | `stored !== undefined` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:640` | document holds `DEEPSEEK_API_KEY: sk-stored`, process env holds `sk-env` → `source: 'file'` | the managed store outranks every layer (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:2-10`) |
| `B02` | inherited launch environment | `resolve` returns `source: 'env'`; `describe` reports no `masked` | `entry !== undefined && entry.value.length > 0` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:574` | `DEEPSEEK_API_KEY=sk-ci dsh` with no stored entry → `{ value: 'sk-ci', source: 'env' }` | an empty var reads as absent and falls through; the layer is the launcher's snapshot, not live `process.env` |
| `B03` | `.env` fallback | `resolve`/`describe` report `source: 'project-env'` or `'user-env'` | `entry !== undefined && entry.value.length > 0` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:584` | `<cwd>/.env` and `$DSH_HOME/.env` both define the key → `project-env` wins | `cross: dsh-launch-environment` owns the layering; empty values are absent here too |
| `B04` | unconfigured | `resolve` resolves `undefined`; `describe` returns `{ configured: false, writable: true }` | no stored value, no non-empty inherited value, no `.env` entry | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:645` | fresh home, clean env → the reference is absent but every reference stays writable | default; `describe`'s unconfigured arm is `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:656` |
| `B05` | explicit document path | every read/write goes to the configured file instead of the harness home | `config.path ?? join(resolveDshHome(config.dshHome), CREDENTIALS_FILENAME)` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:90` | `{ path: '/tmp/creds.yaml' }` → that file is read, migrated, watched and rewritten | default is `<DSH home>/.credentials.yaml`; `dshHome` only feeds `resolveDshHome` |
| `B06` | watching disabled | external edits never publish; `resolve` keeps serving the boot snapshot until restart | `if (!this.spec.watch) return` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:595` | `{ watch: false }` then hand-edit the value → no event, old value served | config default is `true` at `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:91`; the boot read already ran at `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:594`, so boot still sees the file |
| `B07` | empty store at boot | activation succeeds with empty snapshots; every reference is unconfigured | `isENOENT(error)` — `readFile` rejected, no file at the resolved path | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:807` | first run with no `$DSH_HOME/.credentials.yaml` | default of the boot path; an empty or comment-only document also yields the empty store at `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:211` |
| `B08` | untrusted document | activation fails, so the plugin never injects with a half-read store; the message carries only parser code/line, never the source line | `document.errors.length > 0` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:199` | hand-edit `refs: [` (YAML error) or `version: 2` (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:219`) or drop `version` (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:212`) → boot fails by name | a value that must fail live gets refused (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:281-286`, `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:333-361`) fails the same way; an empty value is refused, not skipped |
| `B09` | pre-release layout migrated | the file is rewritten under the writer lock to `version: 1` + `refs:` with the original lines indented, an info log names it, and its keys then serve | `renderFlatLayoutMigration(text) !== undefined` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:809` | `DEEPSEEK_API_KEY: sk-x` with no `version` → rewritten in place, values byte-identical | boot only; a live reload never migrates (`vendor/dsh-harness/packages/credentials/credentials-local/README.md:159`); the recognizer declines directives and non-credential keys (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:253`, `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:256`) |
| `B10` | document readable beyond owner | activation fails with the mode in octal and a `chmod 600` instruction | `mode & GROUP_OTHER_BITS` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:139` | `chmod 644 .credentials.yaml` before start | re-checked on every reload and before every write at `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:874`, so a loosened mode fails the next write too; skipped on `win32` at `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:137` |
| `B11` | write committed | the document is rewritten atomically at `0600`/`0700`, comments and untouched entries survive, and exactly one `credentials/reference-updated` fires | neither of the two write rejections below holds | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:781` | `set('DEEPSEEK_API_KEY', 'sk-new')` on a commented document → one line changed, one event | default of `set`/`unset`; the read-modify-write re-reads under the lock at `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:776`, event after commit at `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:787` |
| `B12` | empty value rejected | `set` rejects with an error naming the reference; the document is not touched | `value.length === 0` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:660` | `set('DEEPSEEK_API_KEY', '')` → throws, previous value still served | `unset` is the supported removal; enforced by the seam contract too |
| `B13` | unset of an absent reference | the promise resolves, no file write, no event, no error | `value === undefined && existing === undefined` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:778` | `unset('NOT_CONFIGURED')` twice | the second call is silent; a stored entry is still deleted under the lock |
| `B14` | record absence | `describeRecord` returns `{ configured: false, writable: true }`; `readRecord` resolves `undefined`; `listRecords` omits it | `stored === undefined` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:680` | `describeRecord('provider/account')` with no entry | default of the record read half; a stored api-key with neither `key` nor `env` is `configured: true` (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:681`), presence is the whole fact |
| `B15` | reload no-op | an unchanged document keeps the last good snapshot and emits nothing, which is how this provider's own writes avoid a second event | `text === this.text \|\| this.isClosed()` | `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:882` | `set(...)` commits, the watcher fires on the new mtime, nothing is emitted | the differing side replaces both snapshots wholesale and emits one event per changed ref/record (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:885`, `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:892-893`); a failed reload warns and keeps the last good snapshot (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:858`) |

Excluded, because the caller cannot tell them apart: `debounceMs` write-settle coalescing (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:599`, timing only), the watcher-error and ignored-key warnings (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:618`, `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:861`, `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:899`, logging only), the `v8 ignore` narrowing guards in `deleteSectionEntry` (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:485-491`), and the in-memory `isClosed()` re-check inside the queue (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:765`), which only turns a disposal race into a reject.

## Selection paths

```mermaid
flowchart TD
  E1(["resolve(ref) / describe(ref)"]) --> P0{"config.path ?? join(resolveDshHome(config.dshHome), CREDENTIALS_FILENAME)<br/>vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:90"}
  P0 -- "explicit path" --> B05["B05 explicit document path"]
  P0 -- "unset: harness home" --> P1{"stored !== undefined<br/>vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:640"}
  P1 -- "yes" --> B01["B01 stored file wins"]
  P1 -- "no" --> P2{"entry !== undefined && entry.value.length > 0<br/>vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:574"}
  P2 -- "yes" --> B02["B02 inherited launch environment"]
  P2 -- "no" --> P3{"entry !== undefined && entry.value.length > 0<br/>vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:584"}
  P3 -- "yes" --> B03["B03 .env fallback"]
  P3 -- "no" --> B04["B04 unconfigured (default)"]
```

```mermaid
flowchart TD
  E2(["plugin activation: [Service.init]"]) --> Q1{"mode & GROUP_OTHER_BITS<br/>vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:139"}
  Q1 -- "nonzero" --> B10["B10 activation fails: mode too open"]
  Q1 -- "zero" --> Q2{"isENOENT(error)<br/>vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:806"}
  Q2 -- "absent" --> B07["B07 empty store at boot (default)"]
  Q2 -- "exists" --> Q3{"renderFlatLayoutMigration(text) !== undefined<br/>vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:809"}
  Q3 -- "yes" --> B09["B09 pre-release layout migrated"]
  Q3 -- "no" --> Q4{"document.errors.length > 0<br/>vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:199"}
  Q4 -- "yes" --> B08["B08 untrusted document: activation fails"]
  Q4 -- "no" --> Q5{"if (!this.spec.watch) return<br/>vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:595"}
  Q5 -- "watch: false" --> B06["B06 watching disabled"]
  Q5 -- "watch: true (default)" --> Q6{"text === this.text || this.isClosed()<br/>vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:882"}
  Q6 -- "same text or disposed" --> B15["B15 reload no-op"]
  Q6 -- "differs" --> A1["publish: both snapshots replaced, one event per changed ref/record<br/>vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:885"]
  E3(["set(ref, value) / unset(ref)"]) --> W1{"value.length === 0<br/>vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:660"}
  W1 -- "yes" --> B12["B12 empty value rejected"]
  W1 -- "no" --> W2{"value === undefined && existing === undefined<br/>vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:778"}
  W2 -- "yes" --> B13["B13 unset of absent reference"]
  W2 -- "no" --> B11["B11 write committed (default)"]
  E4(["readRecord / describeRecord / listRecords"]) --> R1{"stored === undefined<br/>vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:680"}
  R1 -- "yes" --> B14["B14 record absent"]
  R1 -- "no" --> A4["present: configured true, kind reported<br/>vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:681"]
```

## Invariants and traps

- A stored secret is never printed: diagnostics quote key names, parser code and position only — `error.message` is deliberately unused because the parser embeds the offending source line (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:196-198`, `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:159-163`).
- Every write is read-modify-write inside `withFileLock` on the document path, with `waitMs` = `DOCUMENT_LOCK_WAIT_MS` (30 s), because `modifyRecord`'s callback may hold the lock across a provider network round trip; refs and records share one file and one lock, so reference writes wait that long too (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:112`, `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:702-723`). Re-entering the same file's lock from inside a `mutate` callback deadlocks.
- A write fails loud instead of overwriting a document it cannot parse (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:776` → `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:885`); a reload of the same broken document only warns and keeps the last good snapshot (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:858`). The two policies differ on purpose.
- A record mutation is validated before it is rendered — `assertJsonValue` for grants, `assertStorableApiKey` for api-keys (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:713-714`) — so a value refused there was never stored, and the document is never left in a state the next boot rejects.
- Events fire only after the durable commit and one event per changed subject; a listener that throws or rejects is logged and cannot make the write look failed (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:786-787`, `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:892-893`; the fan-out lives in `vendor/dsh-harness/packages/credentials/credentials/src/index.ts:283`). `credentials/record-updated` is emitted for delete as well (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:741`).
- The reference and record snapshots are replaced wholesale on every reload, so a deleted entry cannot linger in memory (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:890-891`); a self-write is suppressed by comparing text against the cache, not by a flag (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:882`).
- Disposal sets `closed` first, then drains the queued operation chain; entry checks reject with `disposed` and queued operations re-check and reject (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:591-592`, `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:761-766`). The watcher re-attaches its error listener across `close()` so a straggler write-settle stat cannot surface as an uncaught exception (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:631-633`).
- The owner-only mode is re-verified on every reload and before every write, so loosening the mode after boot fails the next write rather than being remembered (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:874`, `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:139-144`).
- `maskCredential` hides at least eight code points or masks all (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:526`) — a three-character value therefore masks to three bullets and leaks its length, not its content. Not enforced beyond that.
- Every edit stamps `version: 1` (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:436`), and a foreign top-level key survives a rewrite byte-for-byte including integers beyond 2^53 (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:228`, `vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:432`). A hand-written document without `version` that is not the recognised flat layout is refused, not treated as empty (`vendor/dsh-harness/packages/credentials/credentials-local/src/index.ts:212-218`).

## Verify

```
pnpm vitest run packages/credentials/credentials-local/tests/local.spec.ts
pnpm vitest run packages/credentials/credentials-local
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The seam this plugin implements (`CredentialProvider`, `CredentialRef`, `CredentialKey`, the two events) is owned by the sibling `vendor/dsh-harness/packages/credentials/credentials`, not by a directory below this one.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/credentials/credentials-local`
<!-- study:end -->
