# launch-environment

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-launch-environment` gives a consumer one frozen answer to "what value does this variable have at launch, and which layer supplied it", instead of a flattened `process.env`. It builds an immutable snapshot from the inherited process environment plus the invocation directory's `.env` and the Harness home's `.env`, ranks the three layers in a fixed trust order, and lets a caller drop a layer it must never trust. It also names the Cordis context slot the `dsh` launcher fills before any config entry mounts, and answers the single SSH question (was this run inherited from an SSH session) from the process layer only. It reads no files itself, starts no process, and is not a subprocess boundary.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `createLaunchEnvironmentSnapshot` | `createLaunchEnvironmentSnapshot([{ source: 'process', values: { K: 'v' } }])` | `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:78` |
| snapshot method `get` | `snapshot.get('DEEPSEEK_BASE_URL')` | `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:100` |
| snapshot method `getFrom` | `snapshot.getFrom('DEEPSEEK_API_KEY', ['process'])` | `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:88` |
| exported fn `launchEnvironmentOf` | `launchEnvironmentOf(ctx).get(name)?.value` | `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:114` |
| exported fn `launchedThroughSsh` | `launchedThroughSsh(launchEnvironmentOf(ctx))` | `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:125` |
| exported const + context slot `DSH_LAUNCH_ENVIRONMENT_KEY` | `ctx.provide(DSH_LAUNCH_ENVIRONMENT_KEY, snapshot)` (launcher side) | `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:106` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | platform name folding | names match case-insensitively on Windows (`deepseek_api_key` finds `DEEPSEEK_API_KEY`) and exactly on POSIX; POSIX is the default arm | `process.platform === 'win32'` | `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:62` | Windows: layer `{ deepseek_api_key: 'k' }`, `get('DEEPSEEK_API_KEY')` → `{ value: 'k', source: 'process' }`; same call on macOS → `undefined` | applied both at storage (`vendor/dsh-harness/packages/util/launch-environment/src/index.ts:85`) and at lookup (`vendor/dsh-harness/packages/util/launch-environment/src/index.ts:89`); folding also collapses two spellings inside one layer, last `Object.entries` entry winning |
| `B02` | canonical trust precedence | the entry comes from the highest layer that carries the name, regardless of the order the layers were passed in; `source` names the winner | `for (const source of SOURCE_ORDER) {` | `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:90` | `createLaunchEnvironmentSnapshot([{ source: 'user-env', values: { K: 'u' } }, { source: 'process', values: { K: 'p' } }]).get('K')` → `{ value: 'p', source: 'process' }` | order constant is `['process', 'project-env', 'user-env']` (`vendor/dsh-harness/packages/util/launch-environment/src/index.ts:19`); construction order is irrelevant |
| `B03` | omitted layer unreachable | `getFrom` never consults a layer missing from `sources`, so a value that layer supplies cannot be reached through this call | `if (!sources.includes(source)) continue` | `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:91` | with project layer `{ ONLY_PROJECT: 'j' }`, `getFrom('ONLY_PROJECT', ['process', 'user-env'])` → `undefined` | the caller's list is a filter, not an order: `getFrom('SHARED', ['user-env', 'process'])` still returns the process entry |
| `B04` | no layer supplies the name (default for `get` / `getFrom`) | `undefined`, never an empty entry; an empty string is a *present* value and is returned | `if (value === undefined) continue` | `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:94` | `layered.get('ABSENT')` → `undefined`; `get('EMPTY')` for layer `{ EMPTY: '' }` → `{ value: '', source: 'process' }` | default path; `return undefined` after the loop is `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:97`; consumers must test `.value.length > 0`, never truthiness |
| `B05` | `path` only on file-sourced entries | the returned entry carries `path` (absolute file path) for `project-env` / `user-env`, and omits the field for `process` | `layer?.path === undefined` | `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:95` | `get('ONLY_PROJECT')` → `{ value: 'j', source: 'project-env', path: '/work/.env' }`; `get('ONLY_PROCESS')` → `{ value: 'p', source: 'process' }` | `path` is optional on the input layer too (`vendor/dsh-harness/packages/util/launch-environment/src/index.ts:69`), so an absent `path` is not proof of the process layer; read `source` |
| `B06` | launcher snapshot wins | returns the launcher's own snapshot object (identity), so project/user layers are visible through it | `ctx.get(DSH_LAUNCH_ENVIRONMENT_KEY)` | `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:115` | profile boot provided a snapshot; `launchEnvironmentOf(ctx) === thatSnapshot` → true | cross: `vendor/dsh-harness/apps/cli/src/profile-boot.ts:341` provides the slot before any entry mounts; no runtime check that the slot holds a snapshot (typed only by declaration merging at `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:132`) |
| `B07` | process-only fallback (default for `launchEnvironmentOf`) | a freshly built snapshot over `process.env` with no `project-env` / `user-env` layer; `getFrom(name, ['project-env'])` can only return `undefined` | `?? createLaunchEnvironmentSnapshot([{ source: 'process', values: process.env as Record<string, string> }])` | `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:116` | bare `new Context()` in a test host or SDK composition: `launchEnvironmentOf(ctx).get('DSH_ENV_SPEC_FALLBACK')` → `{ value: 'ambient', source: 'process' }` | default path; the SDK host or bare `cordis.yml` never discovered `.env` files, so everything it has is the inherited environment |
| `B08` | SSH detected | `true` only when the inherited process layer carries a non-empty `SSH_CONNECTION` or `SSH_TTY`; empty or absent marker → `false` | `value !== undefined && value !== ''` | `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:128` | inherited `SSH_TTY=/dev/ttys003` → `true`; `{ SSH_CONNECTION: '', SSH_TTY: '' }` → `false` | `false` is the default for `launchedThroughSsh`; the two marker names are the array at `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:126` |
| `B09` | SSH markers from `.env` layers ignored | a marker that exists only in `project-env` or `user-env` still yields `false`; those layers never establish an SSH session | `environment.getFrom(name, ['process'])` | `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:127` | project `.env` `SSH_CONNECTION='stale-connection'` → `false` | cross: the source filter itself is `B03`; this row records the narrowed call. Callers observe the mode switch: `vendor/dsh-harness/packages/host/open-in-app/src/index.ts:139` and `vendor/dsh-harness/packages/host/directory-picker-auto/src/index.ts:74` pass this boolean into their route/handoff selection |

## Selection paths

```mermaid
flowchart TD
  E1(["createLaunchEnvironmentSnapshot(layers)<br/>vendor/dsh-harness/packages/util/launch-environment/src/index.ts:78"])
  P1{"process.platform === 'win32'<br/>vendor/dsh-harness/packages/util/launch-environment/src/index.ts:62"}
  B01["B01 Windows case folding"]
  E2(["snapshot.get(name) / snapshot.getFrom(name, sources)<br/>vendor/dsh-harness/packages/util/launch-environment/src/index.ts:100 and :88"])
  P2{"for (const source of SOURCE_ORDER) {<br/>vendor/dsh-harness/packages/util/launch-environment/src/index.ts:90"}
  P3{"if (!sources.includes(source)) continue<br/>vendor/dsh-harness/packages/util/launch-environment/src/index.ts:91"}
  P4{"if (value === undefined) continue<br/>vendor/dsh-harness/packages/util/launch-environment/src/index.ts:94"}
  B02["B02 canonical trust precedence"]
  B03["B03 omitted layer unreachable"]
  B04["B04 no layer supplies name (default)"]
  B05["B05 path only on file-sourced entries"]
  E1 --> P1
  P1 -- "win32" --> B01
  P1 -- "POSIX" --> E2
  E2 --> P2
  P2 -- "next source in canonical order" --> P3
  P3 -- "omitted layer" --> B03
  P3 -- "listed layer" --> P4
  P4 -- "value present: highest layer wins" --> B02
  P4 -- "value present: file layer carries path" --> B05
  P4 -- "every layer skipped" --> B04
  P4 -- "yes, next source" --> P2
```

```mermaid
flowchart TD
  E3(["launchEnvironmentOf(ctx)<br/>vendor/dsh-harness/packages/util/launch-environment/src/index.ts:114"])
  P6{"ctx.get(DSH_LAUNCH_ENVIRONMENT_KEY)<br/>vendor/dsh-harness/packages/util/launch-environment/src/index.ts:115"}
  B06["B06 launcher snapshot"]
  B07["B07 process-only fallback (default)"]
  E4(["launchedThroughSsh(environment)<br/>vendor/dsh-harness/packages/util/launch-environment/src/index.ts:125"])
  P7{"environment.getFrom(name, ['process'])<br/>vendor/dsh-harness/packages/util/launch-environment/src/index.ts:127"}
  B09["B09 project/user markers ignored"]
  P8{"value !== undefined && value !== ''<br/>vendor/dsh-harness/packages/util/launch-environment/src/index.ts:128"}
  B08["B08 SSH detected"]
  E3 --> P6
  P6 -- "provided" --> B06
  P6 -- "undefined, ?? builds fallback" --> B07
  E4 --> P7
  P7 -- "marker only in project-env or user-env" --> B09
  P7 -- "process-layer value" --> P8
  P8 -- "non-empty marker" --> B08
```

## Invariants and traps

- Every layer is copied at construction, so mutating the input object after the call cannot change any lookup — enforced at `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:85`.
- One layer per `source`: passing two inputs with the same `source` silently keeps only the later one; there is no merge across duplicates — `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:83`.
- Windows folding happens inside each layer's own map, so `{ FOO: 'a', foo: 'b' }` becomes one key and the last `Object.entries` element wins on Windows; `source`/`path` still name the layer, not the spelling — `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:85`.
- Empty string is a present value, not absence: a consumer testing `.value` truthiness reads an empty credential as configured — callers must test `.length > 0` (`vendor/dsh-harness/packages/llm/llm-deepseek/src/credential.ts:34`) — `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:94`.
- `get` can never exclude a layer; refusal is only expressible through `getFrom` with a narrowed list — `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:100`.
- The snapshot is not a subprocess boundary: the launcher also materializes accepted layer values into `process.env` without replacing inherited names (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:269`), so a project value reaches children under the subprocess scrub.
- The launcher's slot is provided before any config entry mounts (`vendor/dsh-harness/apps/cli/src/profile-boot.ts:341`), so a consumer that resolves at mount time always sees the boot snapshot; nothing re-reads `.env` later.
- The fallback snapshot is built on every `launchEnvironmentOf` call when the slot is absent (`vendor/dsh-harness/packages/util/launch-environment/src/index.ts:116`) — callers comparing snapshot identity in that composition compare fresh objects each time.
- Not enforced: nothing validates that the context value at `launchEnvironment` is actually a `LaunchEnvironmentSnapshot`; the declaration merging at `vendor/dsh-harness/packages/util/launch-environment/src/index.ts:132` is the only contract.

## Verify

```
cd vendor/dsh-harness && pnpm exec vitest run packages/util/launch-environment/tests/launch-environment.spec.ts
cd vendor/dsh-harness && pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; the whole package is `src/index.ts` plus its spec, and no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/util/launch-environment`
<!-- study:end -->
