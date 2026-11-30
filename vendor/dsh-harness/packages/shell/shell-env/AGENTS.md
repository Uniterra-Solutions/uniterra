# shell-env (`@deepseek-ai/dsh-shell-env`)

<!-- study:begin -->
## Scope

Owns `ctx.shellEnv`, the registry that produces the trusted `DSH_*` environment every model shell call runs with. A caller gets one frozen snapshot per execution (`collect`): the registry-owned facts (`DSH_HOME`, `DSH_SHELL`, and conditionally `DSH_SESSION_ID`, `DSH_NODE_EXECUTABLE`, `DSH_PROFILE`, `DSH_PROFILE_DIR`, `DSH_INSTALL_DIR`) plus every plugin-contributed fact whose keys were declared at registration. It also owns the ownership rules that make a duplicate or reserved `DSH_*` key fail plugin load instead of silently overwriting another contributor, and the `SHELL_ENV_CONTRIBUTION_INVALID` failure that stops a shell command when a resolver returns a key or value it did not declare. It does not schematize or prompt the shell tools; it only supplies the environment overlay.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin load `apply(ctx, config)` | `ctx.plugin(shellEnvPlugin, { dshHome })` — installs the service, `inject` is empty | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:225` |
| `ShellEnvRegistry.register(contributor)` | `ctx.shellEnv.register({ name, variables, resolve })` returns a disposer | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:122` |
| `ShellEnvRegistry.collect(execution)` | `ctx.shellEnv.collect(exec)` from `dsh-tool-bash` / `dsh-tool-pwsh`, result passed as `ShellExecRequest.dshEnv` | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:164` |
| `ShellEnvRegistry.list()` | `ctx.shellEnv.list()` — declarations only, no resolver runs | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:209` |
| `ShellEnvError` (exported class + `ShellEnvErrorCode`) | `catch (error) { if (error.code === 'SHELL_ENV_CONTRIBUTION_INVALID') … }` | `vendor/dsh-harness/packages/shell/shell-env/src/error.ts:16` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | always-on facts | every execution's snapshot contains `DSH_HOME` and `DSH_SHELL=1`, frozen and key-sorted | default: no profile context, no `node:sea`, every resolver valid; the seeded map is `const values: Record<DshEnvironmentKey, string> = {` | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:165` | `ctx.shellEnv.collect(exec)` with a bare `Context` returns `{ DSH_HOME, DSH_NODE_EXECUTABLE, DSH_SHELL }` | default |
| `B02` | home source | `DSH_HOME` is the configured `dshHome`, else ambient `$DSH_HOME`, else `~/.dsh`; blank ambient is ignored | `const selected = configured ?? (fromEnv !== undefined && fromEnv.trim().length > 0 ? fromEnv : fallback())` (`vendor/dsh-harness/packages/util/home-paths/src/index.ts:108`), config `dshHome` has no schema default (`vendor/dsh-harness/packages/shell/shell-env/src/index.ts:41`) | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:108` | `new ShellEnvRegistry(ctx, { dshHome: './test-dsh-home' })` yields `DSH_HOME=/abs/test-dsh-home` | delegates to `@deepseek-ai/dsh-home-paths`; local call site `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:113`; default is `~/.dsh` |
| `B03` | node executable | ordinary Node adds `DSH_NODE_EXECUTABLE=process.execPath`; inside a single-executable application the key is omitted | `if (sea === undefined \|\| !sea.isSea())` with `const sea = process.getBuiltinModule('node:sea')` (`vendor/dsh-harness/packages/shell/shell-env/src/index.ts:171`) | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:172` | browser worker image where `node:sea` is not a builtin → key absent, so a command must not assume it | the presence arm is the default; absence is the SEA arm |
| `B04` | session id | agent executions add `DSH_SESSION_ID`; agent-less executions omit it | `if (execution.agent !== undefined)` | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:173` | tool call from an agent with `session.header.id = 'session-a'` → `DSH_SESSION_ID=session-a` | precedence: session fact comes from the execution, not from `profileContext` |
| `B05` | profile facts | `profileContext` present adds `DSH_PROFILE`, `DSH_PROFILE_DIR`, and `DSH_INSTALL_DIR=dirname(profile.installAnchor)`; absent, all three are omitted | `if (profile !== undefined)` over `this.ctx.get('profileContext')` | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:177` | profile `{ name: 'web', dir: '/profiles/web', installAnchor: '/dsh/package.json' }` → `DSH_PROFILE=web`, `DSH_INSTALL_DIR=/dsh` | `cross: @deepseek-ai/dsh-app-boot` supplies `profileContext`; profile-less compositions get none of the three |
| `B06` | contribution merged | each registered contributor's declared values appear in the snapshot; `undefined`-free partial maps are allowed (absent key stays absent) | `for (const contributor of [...this.contributors.values()].sort((left, right) => left.name.localeCompare(right.name)))` | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:183` | contributor `always-available-fact` declaring `DSH_ALWAYS_AVAILABLE` → `collect(exec).DSH_ALWAYS_AVAILABLE === 'yes'` | resolvers run once per `collect`, sorted by contributor name so the first offender is deterministic |
| `B07` | undeclared key | `collect` throws `ShellEnvError` with code `SHELL_ENV_CONTRIBUTION_INVALID`; the shell command never runs | `if (!Object.hasOwn(contributor.variables, key))` | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:187` | resolver declared only `DSH_DECLARED` but returns `{ DSH_UNDECLARED: 'bad' }` → tool call fails | message names contributor and key; no partial environment is returned |
| `B08` | non-string value | same `ShellEnvError` / `SHELL_ENV_CONTRIBUTION_INVALID`, message says non-string | `if (typeof value !== 'string')` | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:190` | resolver returns `{ DSH_STRING: 42 }` → tool call fails | check runs after the declaration check, per key |
| `B09` | invalid key shape | registration throws `declared invalid key`, the plugin fails to load and owns nothing | `if (!key.startsWith(DSH_ENV_PREFIX)` and `\|\| !BASH_ENV_KEY_SUFFIX.test(key.slice(DSH_ENV_PREFIX.length)))` with `const BASH_ENV_KEY_SUFFIX = /^[A-Z][A-Z0-9_]*$/` (`vendor/dsh-harness/packages/shell/shell-env/src/index.ts:91`) | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:133` | `variables: { dsh_invalid: … }` → throws | predicate spans `:133`–`:134`; a suffix starting with a digit is rejected too |
| `B10` | reserved key | registration throws `cannot own reserved key`; built-ins cannot be shadowed | `if (RESERVED_BASH_ENV_KEYS.has(key))` with the seven-key set at `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:82` | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:137` | contributor declaring `DSH_PROFILE` or `DSH_NODE_EXECUTABLE` → throws | reserved: `DSH_HOME`, `DSH_SHELL`, `DSH_SESSION_ID`, `DSH_PROFILE`, `DSH_PROFILE_DIR`, `DSH_INSTALL_DIR`, `DSH_NODE_EXECUTABLE` |
| `B11` | duplicate owner | registration throws `already owned by contributor "<owner>"`; neither contributor gains the key | `if (owner !== undefined)` over `this.keyOwners.get(key)` | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:144` | `first` declares `DSH_SHARED`, `second` declares `DSH_SHARED` → second `register` throws | detection is up front, so no command observes an overwrite |
| `B12` | duplicate contributor name | registration throws `already registered`, even for a disjoint key set | `if (this.contributors.has(contributor.name))` | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:127` | registering `name: 'declared'` twice → throws | one name is one contribution, whatever it declares |
| `B13` | blank contributor name | registration throws `bash env contributor name must be non-empty` | `if (contributor.name.trim().length === 0)` | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:124` | `name: ' '` → throws | whitespace-only counts as blank |
| `B14` | blank description | registration throws `must describe "<key>"`; a declaration without prose is rejected | `if (variable.description.trim().length === 0)` | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:140` | `{ DSH_BLANK_DESCRIPTION: { description: ' ' } }` → throws | last check per key, after shape and ownership |
| `B15` | enumeration | `list()` returns only plugin-contributed declarations, sorted by key; with no contributors it returns `[]` | default: registry-owned built-ins are never enumerated (TODO at `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:203`) | `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:210` | fresh plugin load → `ctx.shellEnv.list()` is `[]` | default path of the `list` entry point; diagnostics must not treat it as an exhaustive catalog |

## Selection paths

```mermaid
flowchart TD
  E1(["apply(ctx, config)"])
  P02{"const selected = configured ?? (fromEnv !== undefined && fromEnv.trim().length > 0 ? fromEnv : fallback())<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:108"}
  B02["B02 DSH_HOME = config / ambient / ~/.dsh"]
  E3(["collect(execution)"])
  B01["B01 always-on facts: DSH_HOME, DSH_SHELL=1"]
  P03{"if (sea === undefined || !sea.isSea())<br/>vendor/dsh-harness/packages/shell/shell-env/src/index.ts:172"}
  B03["B03 DSH_NODE_EXECUTABLE set, or omitted under SEA"]
  P04{"if (execution.agent !== undefined)<br/>vendor/dsh-harness/packages/shell/shell-env/src/index.ts:173"}
  B04["B04 DSH_SESSION_ID added"]
  P05{"if (profile !== undefined)<br/>vendor/dsh-harness/packages/shell/shell-env/src/index.ts:177"}
  B05["B05 DSH_PROFILE, DSH_PROFILE_DIR, DSH_INSTALL_DIR added"]
  P07{"if (!Object.hasOwn(contributor.variables, key))<br/>vendor/dsh-harness/packages/shell/shell-env/src/index.ts:187"}
  B07["B07 ShellEnvError undeclared key"]
  P08{"if (typeof value !== 'string')<br/>vendor/dsh-harness/packages/shell/shell-env/src/index.ts:190"}
  B08["B08 ShellEnvError non-string value"]
  P06{"for (const contributor of [...this.contributors.values()].sort((left, right) => left.name.localeCompare(right.name)))<br/>vendor/dsh-harness/packages/shell/shell-env/src/index.ts:183"}
  B06["B06 contributed values merged"]
  E2(["ctx.shellEnv.register(contributor)"])
  R13{"if (contributor.name.trim().length === 0)<br/>vendor/dsh-harness/packages/shell/shell-env/src/index.ts:124"}
  B13["B13 blank name throws"]
  R12{"if (this.contributors.has(contributor.name))<br/>vendor/dsh-harness/packages/shell/shell-env/src/index.ts:127"}
  B12["B12 duplicate name throws"]
  R09{"if (!key.startsWith(DSH_ENV_PREFIX) || !BASH_ENV_KEY_SUFFIX.test(key.slice(DSH_ENV_PREFIX.length)))<br/>vendor/dsh-harness/packages/shell/shell-env/src/index.ts:133"}
  B09["B09 invalid key throws"]
  R10{"if (RESERVED_BASH_ENV_KEYS.has(key))<br/>vendor/dsh-harness/packages/shell/shell-env/src/index.ts:137"}
  B10["B10 reserved key throws"]
  R11{"if (owner !== undefined)<br/>vendor/dsh-harness/packages/shell/shell-env/src/index.ts:144"}
  B11["B11 duplicate owner throws"]
  R14{"if (variable.description.trim().length === 0)<br/>vendor/dsh-harness/packages/shell/shell-env/src/index.ts:140"}
  B14["B14 blank description throws"]
  E4(["list()"])
  B15["B15 contributed declarations only"]

  E1 --> P02
  P02 -- "configured, else non-blank $DSH_HOME, else ~/.dsh" --> B02
  E1 --> E3
  E3 --> B01
  E3 --> P03
  P03 -- "yes" --> B03
  P03 -- "no (isSea)" --> P04
  P04 -- "yes" --> B04
  P04 -- "no" --> P05
  P05 -- "yes" --> B05
  P05 -- "no" --> P06
  P06 --> P07
  P07 -- "yes" --> B07
  P07 -- "no" --> P08
  P08 -- "yes" --> B08
  P08 -- "no" --> B06
  E2 --> R13
  R13 -- "yes" --> B13
  R13 -- "no" --> R12
  R12 -- "yes" --> B12
  R12 -- "no" --> R09
  R09 -- "yes" --> B09
  R09 -- "no" --> R10
  R10 -- "yes" --> B10
  R10 -- "no" --> R11
  R11 -- "yes" --> B11
  R11 -- "no" --> R14
  R14 -- "yes" --> B14
  R14 -- "no" --> B06
  E4 --> B15
```

## Invariants and traps

- The snapshot is immutable and key-sorted; consumers may pass it around without copying, and iteration order is stable across calls — enforced at `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:200`.
- Built-in keys can never be shadowed: `RESERVED_BASH_ENV_KEYS` is checked before any ownership bookkeeping, so a contributor claiming a built-in fails instead of overwriting — `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:82` and `:137`.
- Ambient `DSH_*` is dropped by the executor and `dshEnv` merges after the scrub, so a registry value always wins over an inherited one and `process.env` is never mutated — cross: `vendor/dsh-harness/packages/subprocess/subprocess/src/index.ts:76` (scrub), carried at `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:141`, layered last at `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:172`.
- Registration is effect-scoped: the `yield` teardown deletes the contributor from `contributors` **and** every key it owned from `keyOwners` — `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:151`. Removing only one map would leave keys permanently unclaimable after an HMR cycle. Not stated in the type.
- `collect` validates all contributions before returning anything, so a bad resolver fails the tool call rather than yielding a partial environment — `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:187`.
- Resolvers run on every `collect` and receive the live `ToolExecution`; they must be pure and cheap because `list()` deliberately never runs them — `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:184`.
- `list()` omits the seven registry-owned built-ins (tracked TODO at `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:203`); diagnostics, prompts, or UI code that treat it as an exhaustive catalog will under-report.
- `profileContext` is read through `this.ctx.get(...)`, not `this.ctx.profileContext`, because the dependency is optional and the proxy is topology-sensitive — `vendor/dsh-harness/packages/shell/shell-env/src/index.ts:176`. `inject` is empty (`vendor/dsh-harness/packages/shell/shell-env/src/index.ts:31`), so the plugin loads even when `profileContext` is absent.

## Verify

```
pnpm vitest run packages/shell/shell-env/tests/shell-env.spec.ts
pnpm run typecheck
```

Both suites are read-only with respect to the vendored snapshot: the spec stubs `process.getBuiltinModule`, `DSH_HOME`, and `profileContext` rather than touching the host environment.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds only `index.ts` and `error.ts`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/shell/shell-env`
<!-- study:end -->
