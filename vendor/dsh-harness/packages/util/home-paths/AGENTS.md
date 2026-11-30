# home-paths

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-home-paths` answers one question for every other harness package: where does user data live? Callers get three things — an absolute harness home or shared agent root chosen by a fixed precedence (explicit path, then environment, then `~/`-default), child paths joined onto that root without touching the disk (`cache`, `settings`, …), and a symbolic label (`~/.dsh`, `$DSH_HOME`) safe to show a user. One extra helper canonicalizes a filesystem-watch target whose final components do not exist yet. The package holds no state, registers no Cordis service, and reads no config beyond the environment mapping its caller passes.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Exported fn `resolveDshHome` | `resolveDshHome(configured?, env = process.env)` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:135` |
| Exported fn `resolveAgentsHome` | `resolveAgentsHome(configured?, env = process.env)` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:151` |
| Exported fn `dshHomePath` | `dshHomePath(...segments)` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:160` |
| Exported fn `dshCachePath` | `dshCachePath(optionsOrSegment?, ...segments)` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:170` |
| Exported fn `dshHomeDisplay` | `dshHomeDisplay(resolvedHome)` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:183` |
| Exported fn `agentsHomeDisplay` | `agentsHomeDisplay(resolvedHome)` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:195` |
| Exported fn `expandHomePath` | `expandHomePath(path)` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:87` |
| Exported fn `canonicalizeWatchPath` | `await canonicalizeWatchPath(path)` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:42` |
| Exported fn `defaultDshHome` / `defaultAgentsHome` | `defaultDshHome()` → `join(homedir(), '.dsh')` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:70` |
| Exported constants | `DSH_HOME_DIR_NAME`, `DEFAULT_DSH_HOME_DISPLAY`, `DSH_HOME_ENV`, `AGENTS_HOME_DIR_NAME`, `DEFAULT_AGENTS_HOME_DISPLAY`, `AGENTS_HOME_ENV` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:12` |

## Branches

Examples below are the inputs asserted in `vendor/dsh-harness/packages/util/home-paths/tests/home-paths.spec.ts`; the `site` column is the predicate line itself.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | explicit configured root | returned root is the caller's explicit path, tilde-expanded and made absolute; environment is never read | `configured ?? (fromEnv !== undefined && fromEnv.trim().length > 0 ? fromEnv : fallback())` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:108` | `resolveDshHome('/tmp/explicit-dsh', { DSH_HOME: '~/env-dsh' })` → `/tmp/explicit-dsh` | highest precedence; `??` short-circuits, so a set `configured` hides `$DSH_HOME` entirely; shared by `resolveAgentsHome` via `src/index.ts:136`, `src/index.ts:152` |
| `B02` | environment override root | returned root comes from the env key, tilde-expanded; the default under the OS home is not used | `fromEnv !== undefined && fromEnv.trim().length > 0 ? fromEnv : fallback()` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:108` | `resolveDshHome(undefined, { DSH_HOME: '~/env-dsh' })` → `<homedir>/env-dsh` | wins over the default, loses to `configured`; second precedence level for both roots |
| `B03` | default root | `~/.dsh` for the harness home, `~/.agents` for the agent root; a blank env value behaves exactly like an absent one | `fallback()` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:108` | `resolveDshHome(undefined, {})` and `resolveDshHome(undefined, { DSH_HOME: '   ' })` both → `<homedir>/.dsh` | default path; fallbacks are `vendor/dsh-harness/packages/util/home-paths/src/index.ts:71` and `:79` |
| `B04` | bare tilde | returns the OS home directory itself | `if (path === '~') return homedir()` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:88` | `expandHomePath('~')` → `<homedir>` | entry point `expandHomePath` |
| `B05` | tilde with separator | returns the home directory joined with the remainder, for both `/` and `\` separators | `if (path.startsWith('~/') \|\| path.startsWith('~\\'))` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:89` | `expandHomePath('~\\.dsh')` → `<homedir>/.dsh` | the `~\` arm exists so Windows-style user input expands |
| `B06` | no supported prefix | path is returned byte for byte, unexpanded and unresolved | `return path` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:90` | `expandHomePath('~other/.dsh')` → `~other/.dsh` unchanged | default path; named-user, `$VAR`, and shell forms stay literal by design |
| `B07` | cache path from a string segment | returns `<resolved home>/cache/<segment>/…`; the string is a child, never a home override | `if (typeof optionsOrSegment === 'string')` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:171` | `dshCachePath('models')` under `DSH_HOME=~/env-dsh` → `<homedir>/env-dsh/cache/models` | delegates to `dshHomePath` at `src/index.ts:161` |
| `B08` | cache path from an options object | returns `<resolveDshHome(opts.dshHome)>/cache/…`, honouring env and default when `dshHome` is absent, and no directory is created | `return join(resolveDshHome(optionsOrSegment.dshHome), 'cache', ...segments)` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:172` | `dshCachePath({ dshHome: '~/explicit-dsh' })` → `<homedir>/explicit-dsh/cache`; `dshCachePath()` → `<home>/cache` | default path; the default parameter `= {}` (`src/index.ts:170`) makes the no-argument call land here |
| `B09` | display label for the default root | returns the literal `~/.dsh` or `~/.agents`; no absolute machine path appears | `resolvedRoot === resolve(defaultRoot)` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:121` | `dshHomeDisplay(resolve(defaultDshHome()))` → `~/.dsh` | call sites `src/index.ts:184`, `src/index.ts:196`; comparison is against `resolve(defaultRoot)`, so an unnormalized default still matches |
| `B10` | display label for a configured root | returns `$DSH_HOME` or `$DSH_AGENTS_HOME`; the real path is never shown | `resolvedRoot === resolve(defaultRoot)` (false arm of the same ternary) | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:121` | `dshHomeDisplay('/some/other/root')` → `$DSH_HOME` | default arm of the ternary; any non-default root collapses to one label, so two configured roots are indistinguishable in UI |
| `B11` | watch path with a missing suffix | deepest existing ancestor is resolved through `realpath`, proved enumerable, then the missing suffix is restored in order | `if (missing.length > 0)` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:48` | `canonicalizeWatchPath(join(alias, 'later', 'config.yml'))` where `alias` is a symlink → `<realpath of target>/later/config.yml` | the `opendir` probe at `src/index.ts:51` is what makes this an enumerable-directory proof |
| `B12` | watch path that already exists | returns the target's canonical path with no suffix appended | `missing.length > 0` (false: the first `realpath(current)` at `src/index.ts:47` succeeds with no suffix collected) | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:48` | `canonicalizeWatchPath(alias)` where `alias` is a symlink to a directory → `<realpath of target>` | default path; symlink alias and short-name alias both collapse to the canonical spelling |
| `B13` | non-absence failure | the promise rejects with the underlying error code instead of walking further up | `if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:56` | `canonicalizeWatchPath(join(file, 'child'))` where `file` is a regular file → rejects `{ code: 'ENOTDIR' }` from the `opendir` probe | caller sees a failure, not a bogus path; any `EACCES` on an ancestor takes the same arm |
| `B14` | filesystem-root guard | none — no input reaches it; the guard would rethrow the original `ENOENT` at the filesystem root | `if (parent === current) throw error` | `vendor/dsh-harness/packages/util/home-paths/src/index.ts:59` | none: traversal reaches an existing root and resolves at `src/index.ts:47` first | `unreachable`; the source says so with `/* v8 ignore next -- a filesystem root exists, so traversal resolves before this guard */` |

## Selection paths

```mermaid
flowchart TD
  E1(["resolveDshHome() / resolveAgentsHome()<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:135"])
  P1{"configured ?? (fromEnv !== undefined && fromEnv.trim().length > 0 ? fromEnv : fallback())<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:108"}
  P2{"fromEnv !== undefined && fromEnv.trim().length > 0 ? fromEnv : fallback()<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:108"}
  P3{"fallback()<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:108"}
  B01["B01 explicit configured root"]
  B02["B02 environment override root"]
  B03["B03 default root"]
  E1 --> P1
  P1 -- "configured set" --> B01
  P1 -- "configured nullish" --> P2
  P2 -- "non-blank env value" --> B02
  P2 -- "env absent or whitespace-only" --> P3
  P3 --> B03

  E2(["expandHomePath(path)<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:87"])
  P4{"if (path === '~') return homedir()<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:88"}
  P5{"path.startsWith('~/') || path.startsWith('~\\')<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:89"}
  B04["B04 bare tilde"]
  B05["B05 tilde with separator"]
  B06["B06 no supported prefix"]
  E2 --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> B06

  E3(["dshCachePath(optionsOrSegment, ...segments)<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:170"])
  P7{"typeof optionsOrSegment === 'string'<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:171"}
  B07["B07 cache path from a string segment"]
  B08["B08 cache path from an options object"]
  E3 --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> B08

  E4(["dshHomeDisplay() / agentsHomeDisplay()<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:183"])
  P9{"resolvedRoot === resolve(defaultRoot)<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:121"}
  B09["B09 display label for the default root"]
  B10["B10 display label for a configured root"]
  E4 --> P9
  P9 -- "match" --> B09
  P9 -- "no match" --> B10

  E5(["canonicalizeWatchPath(path)<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:42"])
  P11{"missing.length > 0<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:48"}
  P12{"(error as NodeJS.ErrnoException).code !== 'ENOENT'<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:56"}
  P14{"parent === current<br/>vendor/dsh-harness/packages/util/home-paths/src/index.ts:59"}
  B11["B11 watch path with a missing suffix"]
  B12["B12 watch path that already exists"]
  B13["B13 non-absence failure"]
  B14["B14 filesystem-root guard"]
  E5 -- "first realpath(current) succeeds" --> P11
  E5 -- "realpath(current) rejects" --> P12
  P11 -- "no missing entries" --> B12
  P11 -- "missing entries collected" --> B11
  P12 -- "code is not ENOENT" --> B13
  P12 -- "code is ENOENT" --> P14
  P14 -- "parent === current" --> B14
  P14 -- "parent !== current" --> P11
```

## Invariants and traps

- **Precedence lives in one function, not two.** `resolveDshHome` and `resolveAgentsHome` both route through `resolveRoot`, and both display helpers route through `rootDisplay` — enforced at `vendor/dsh-harness/packages/util/home-paths/src/index.ts:101` and `:120`. A third root added by hand-written resolution will drift from these two.
- **A blank env value must stay unset.** `resolve('')` is the current working directory, so the `fromEnv.trim().length > 0` test at `vendor/dsh-harness/packages/util/home-paths/src/index.ts:108` is the only thing standing between an empty `DSH_HOME` and a home rooted in whatever directory the process started in.
- **Every resolver returns an absolute path.** `return resolve(expandHomePath(selected))` at `vendor/dsh-harness/packages/util/home-paths/src/index.ts:109` means a relative configured value such as `./relative-dsh` is resolved against the *caller's* cwd, not against the home — so a plugin that passes a relative path gets cwd-dependent data. Not enforced anywhere; the doc comment only says "normalized absolute".
- **Display never leaks a machine path.** Both labels come from comparing against `resolve(defaultRoot)` and returning one of two constants (`vendor/dsh-harness/packages/util/home-paths/src/index.ts:121`); passing a hand-built path to `dshHomeDisplay` therefore yields a label, never an error and never the input.
- **`canonicalizeWatchPath` reads but never writes.** It only probes `realpath` and `opendir` (`vendor/dsh-harness/packages/util/home-paths/src/index.ts:47`, `:51`); directory creation, permissions, and trust policy remain the caller's. Nothing in the package creates a directory.
- **The `opendir` probe is not redundant.** Without it a regular-file ancestor would surface as `ENOENT` on Windows and be silently treated as absence; it is the line that converts that case into an `ENOTDIR` rejection — `vendor/dsh-harness/packages/util/home-paths/src/index.ts:51`, asserted at `vendor/dsh-harness/packages/util/home-paths/tests/home-paths.spec.ts:130`.
- **The default env mapping is `process.env`.** Both resolvers default their second parameter to the live process environment (`vendor/dsh-harness/packages/util/home-paths/src/index.ts:135`, `:151`); a caller that passes an explicit mapping such as `{}` disables the override for that call, which is what makes the resolvers testable.
- **Excluded, because unobservable or unconditional:** the `while (true)` loop's ENOENT bookkeeping (`missing.push` / `current = parent`, `src/index.ts:57`–`61`) only routes control to `B11`; `dshHomePath`'s `join(resolveDshHome(), ...segments)` (`src/index.ts:161`) and `defaultDshHome`/`defaultAgentsHome` (`:71`, `:79`) contain no conditional; the six exported constant strings (`:12`–`27`) are returned as-is.

## Verify

```
# from vendor/dsh-harness — the unit's own spec, 135 lines
pnpm exec vitest run packages/util/home-paths/tests/home-paths.spec.ts

# type-level face of the package, from vendor/dsh-harness
pnpm run typecheck
```

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |

None — this directory is a leaf; no deeper unit owns an entry point. `src/index.ts` is the only source file and `tests/` holds one spec.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/util/home-paths`
<!-- study:end -->
