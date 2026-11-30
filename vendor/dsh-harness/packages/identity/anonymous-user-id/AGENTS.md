# @deepseek-ai/dsh-anonymous-user-id

<!-- study:begin -->
## Scope

One exported function, `getOrCreateAnonymousUserId`, returns the anonymous identity of a harness home: a random UUID persisted as a bare line in `$DSH_HOME/.anonymous-user-id` (`ANONYMOUS_USER_ID_FILE_NAME`, `vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:29`), memoized for the process and never derived from host or account data. Callers get a branded `AnonymousUserId` (`src/index.ts:26`) that they put on the wire: the `x-deepseek-harness-user-id` request header (`vendor/dsh-harness/packages/llm/llm-deepseek/src/host.ts:55`), the feedback acknowledgement text (`vendor/dsh-harness/packages/feedback/command-feedback/src/index.ts:80`), and the OpenTelemetry `user.id` resource attribute (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:198`). What this unit decides is therefore *which* UUID those three surfaces report, and whether a fresh one is minted, adopted from disk, or only held in memory. Reads and writes are synchronous; the file path is the memo key, so the identity is per harness home, not per machine and not per process.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Exported function `getOrCreateAnonymousUserId` (only behaviour-bearing export) | `getOrCreateAnonymousUserId({ env?, randomUUID? })` | `vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:68` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | memo hit | the id resolved earlier in this process is returned again; the file is not read, so a deleted file still yields the old id | `if (cached !== undefined) return cached` | `vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:71` | call twice with the same `DSH_HOME`, deleting `.anonymous-user-id` between calls: second call returns the first id | default for repeat calls; memo keyed by resolved file path (`:42`, `:69`) |
| `B02` | persisted id reused | the trimmed on-disk UUID is returned; no write happens | `UUID_PATTERN.test(value) ? (value as AnonymousUserId) : undefined` + default `process.env` (`src/index.ts:69`) | `vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:54` | file contains `  01234567-89ab-4cde-8f01-23456789abcd\n\n` → that UUID is returned | default path; reached via `readPersistedId(file)` at `:73`. The pattern is shape-only, not UUID-version-checked (`:31`) |
| `B03` | absent or unreadable file → mint | a fresh UUID is generated and returned (and normally persisted) | `} catch {` | `vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:49` | a home with no `.anonymous-user-id` yet | the catch of `readFileSync(file, 'utf8')` at `:48`; ENOENT and EACCES both land here, which is why an unreadable home silently rotates the id |
| `B04` | fresh id persisted | a new `.anonymous-user-id` is created containing `<uuid>\n`; that UUID is returned | `flag: 'wx'` | `vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:79` | first launch in an empty `$DSH_HOME` | exclusive create is the concurrency guard; the home directory is created first at `:78` |
| `B05` | concurrent winner adopted | the on-disk winner's UUID is returned; the locally generated UUID is discarded and never persisted | `if (id === undefined)` — false arm after the reread | `vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:87` | a second process writes the id between this process's read at `:73` and its `wx` write at `:79` | reread at `:86`; the test drives it by planting the file inside the `randomUUID` hook |
| `B06` | corrupt file replaced | the invalid file is overwritten with `<uuid>\n`; the fresh UUID is returned | `if (id === undefined)` — true arm after the reread | `vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:87` | file contains `not-a-uuid\n` | rewrite without `wx` at `:89`; a format change to this file would silently rotate every existing home's identity |
| `B07` | unwritable home tolerated | a usable UUID is returned and nothing is persisted; no error escapes | `} catch {` | `vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:90` | `DSH_HOME` points at a regular file, so `mkdirSync`/`writeFileSync` fail | best-effort block `:89-93`; the same run's id is stable, the next launch mints another |
| `B08` | `env` seam | the home, and therefore the file and the returned id, is resolved from the caller's map instead of `process.env` | `options.env ?? process.env` | `vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:69` | `getOrCreateAnonymousUserId({ env: { DSH_HOME: '/tmp/a' } })` while `process.env.DSH_HOME` names another home | default is `process.env`; this is the leverage both the spec and the two-home invariant use |
| `B09` | `randomUUID` seam | the returned (and, when persisted, stored) id is exactly what the hook returns | `options.randomUUID ?? randomUUID` | `vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:75` | `randomUUID: () => 'ffffffff-0000-4000-8000-000000000000'` | default is `crypto.randomUUID` (`:19`); doc comment calls it a test hook |
| `B10` | home precedence | a non-blank `$DSH_HOME` selects the file and hence the identity; blank/unset falls back to `~/.dsh` | `fromEnv !== undefined && fromEnv.trim().length > 0` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:108` | `DSH_HOME=/tmp/a` → `/tmp/a/.anonymous-user-id`; unset → `~/.dsh/.anonymous-user-id` | cross: `dsh-home-paths` owns the precedence and the blank-is-unset rule; local call is `src/index.ts:69`, which passes `undefined` as the configured override, so only the env arm is reachable here |

Excluded, because no caller can tell the difference: `mkdirSync(dirname(file), { recursive: true })` (`:78`) is unconditional on the mint path and its failure is the same `catch` as `B04`; `text.trim()` (`:53`) is normalization, not a branch; `memo.set(file, id)` (`:98`) is the storage of the decision `B01` reads; the `resolve(expandHomePath(selected))` normalization inside `dsh-home-paths` (`vendor/dsh-harness/packages/util/home-paths/src/index.ts:109`) changes the string but not which file is opened.

## Selection paths

```mermaid
flowchart TD
  E1(["getOrCreateAnonymousUserId(options?)<br/>vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:68"])
  P8{"options.env ?? process.env<br/>vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:69"}
  B08["B08 env seam: home from the caller's map"]
  P10{"fromEnv !== undefined && fromEnv.trim().length > 0<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:108"}
  B10["B10 non-blank $DSH_HOME selects the file"]
  P11{"cached !== undefined<br/>vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:71"}
  B01["B01 memo hit: same id, no disk read"]
  R1(["readPersistedId(file)<br/>vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:73"])
  P3{"} catch {<br/>vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:49"}
  B03["B03 absent or unreadable file: mint"]
  P2{"UUID_PATTERN.test(value)<br/>vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:54"}
  B02["B02 persisted id reused"]
  M1(["mint: generate()<br/>vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:76"])
  P9{"options.randomUUID ?? randomUUID<br/>vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:75"}
  B09["B09 injected generator"]
  P4{"flag: 'wx'<br/>vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:79"}
  B04["B04 fresh id persisted"]
  R2(["reread readPersistedId(file)<br/>vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:86"])
  P5{"if (id === undefined)<br/>vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:87"}
  B05["B05 concurrent winner adopted"]
  B06["B06 corrupt file overwritten"]
  P7{"} catch {<br/>vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:90"}
  B07["B07 unwritable home: memory only"]
  E1 --> P8
  P8 -- "options.env given" --> B08
  P8 -- "undefined" --> P10
  B08 --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> P11
  B10 --> P11
  P11 -- "yes" --> B01
  P11 -- "no" --> R1
  R1 --> P3
  P3 -- "no" --> P2
  P3 -- "yes, threw" --> B03
  B03 --> M1
  P2 -- "yes" --> B02
  P2 -- "no, corrupt" --> M1
  M1 --> P9
  P9 -- "hook given" --> B09
  P9 -- "undefined" --> P4
  B09 --> P4
  P4 -- "created" --> B04
  P4 -- "refused" --> R2
  R2 --> P5
  P5 -- "no" --> B05
  P5 -- "yes" --> P6(["overwrite writeFileSync(file, created)<br/>vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:89"])
  P6 --> P7
  P7 -- "threw" --> B07
  P7 -- "wrote" --> B06
```

## Invariants and traps

- The memo key is the resolved file path, not the caller's `env` object and not the raw `DSH_HOME` string: two different env maps that resolve to the same home share one id, and two homes never do — enforced at `vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:42` and `:69`. A spec that swaps `DSH_HOME` between calls in one process sees the first home's id unless the resolved paths differ.
- The memo is read before the disk and never invalidated: deleting `.anonymous-user-id` mid-run changes nothing, only the next process mints — enforced at `vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:71`. This is a documented product behaviour (README: "the running process keeps its current id until it exits"), not a cache bug.
- The on-disk format is a bare UUID line, trimmed on read — `vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:53` and `:79`. Any other content is classified corrupt and overwritten (`B06`), so changing the file format silently rotates every existing home's identity instead of failing.
- `UUID_PATTERN` is shape-only (`vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:31`): it accepts any hex UUID-shaped string regardless of version, which is why the spec can plant `aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee` and have it adopted.
- Persistence is best-effort by design: no filesystem failure may escape, because telemetry, feedback, and provider requests must never be blocked by identity — the swallowing catch is `vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:90-93`. Consequence: a read-only home yields an unpersisted id that differs on the next launch.
- `flag: 'wx'` (`vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:79`) is the only concurrency guard; the loser rereads at `:86`. The documented narrow window between the winner's create and write can still return two different per-process ids for that one run — stated in the doc comment at `:59-62`, not enforced.
- No machine identity is read: the value comes from `crypto.randomUUID` or the injected generator only (`vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:19`, `:75`). A future edit that seeds the id from hostname, network address, or git remote would break the anonymity promise this package exists for; no test enforces it.
- `AnonymousUserId` is branded, so a bare `string` cannot be passed where an id is expected (`vendor/dsh-harness/packages/identity/anonymous-user-id/src/index.ts:26`) — a type-level guarantee only.

## Verify

```sh
cd vendor/dsh-harness
pnpm vitest run packages/identity/anonymous-user-id/tests/anonymous-user-id.spec.ts
DSH_HOME=$(mktemp -d) pnpm exec tsx -e "import('./packages/identity/anonymous-user-id/src/index.ts').then(m => console.log(m.getOrCreateAnonymousUserId()))"
```

Not run in this study (read-only snapshot). The spec covers every row above: create/persist (`B04`), whitespace tolerance (`B02`), corrupt overwrite (`B06`), concurrent winner (`B05` + `B09`), unwritable home (`B07`), memoization and deletion-proofing (`B01`), distinct homes (`B08`), and the `process.env` default (`B08`).

## Nested package roots

None — this directory is a leaf; `tests/` holds the spec only and owns no entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/identity/anonymous-user-id`
<!-- study:end -->
