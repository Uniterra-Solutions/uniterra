# @deepseek-ai/dsh-experimental-worktree

<!-- study:begin -->
## Scope

Gives a caller one isolated, retained Git checkout and moves the calling Session into it. `ctx.worktrees.create` resolves a local commit, creates a branch and checkout under the source repository's pool, enters it through the working-directory service, and logs the creation in the Session; `ctx.worktrees.restore` checks a recorded checkout out again at its recorded directory; archive of the creating Session reclaims the checkout (never the branch) when nothing else uses it. The package owns the `worktree` projection fold, the exported name rule `generatedWorktreeName` (`vendor/dsh-harness/packages/experimental/worktree/src/name.ts:16`), and the `worktree/cleanup` event that reports each attempt's status. Every Git and Node command runs under the caller's existing sandbox policy; this package widens no write grant.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported service `ctx.worktrees.create` | `await ctx.worktrees.create(exec.agent, { name?, from? }, exec.signal, onPhase)` | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:159` |
| exported service `ctx.worktrees.restore` | `await ctx.worktrees.restore(agent, { path, branch, baseCommit, repositoryRoot }, signal, onPhase)` | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:190` |
| exported service `ctx.worktrees.cleanupOf` | `await ctx.worktrees.cleanupOf(session, revision)` | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:214` |
| emitted event `worktree/cleanup` | `ctx.on('worktree/cleanup', ({ sessionId, path, cleanup }) => …)` | `vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:145` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | create default | returns `{ path, branch, baseCommit, repositoryRoot }`, the Session's working directory becomes `path`, and a `plugin:worktree/created` record is appended | `request.name ?? generatedWorktreeName(this.config.namePrefix, agent.session.id)` and `request.from ?? 'HEAD'` (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:244`) | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:244` | `ctx.worktrees.create(agent, {})` → branch `dsh-6b1f02c4-9a3e` at HEAD | default; `namePrefix=dsh-` (`index.ts:92`) and `directory=.agents/worktrees` (`index.ts:91`) |
| `B02` | create name rejected | throws `worktree name must be a relative Git branch name`; no branch, no directory | `!relativePath(branch) \|\| branch.startsWith('-')` (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:245`) | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:245` | `create(agent, { name: '..' })` | `relativePath` (`index.ts:76`) also rejects `\`, `:`, and empty or `.`/`..` segments \|
| `B03` | create branch exists | throws `worktree branch already exists: <branch>`; nothing is allocated | `existing.exitCode === 0` (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:268`) | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:268` | `create(agent, { name: 'taken' })` with `refs/heads/taken` present | the check runs after the base revision resolves, so a bad `from` fails first |
| `B04` | create path exists | throws `worktree path already exists: <path>`; no branch created | `await this.ctx.fs.lstat(path, undefined, signal) !== undefined` (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:273`) | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:273` | leftover `.agents/worktrees/x/` with no branch `x` | `path` is the branch name resolved under the pool (`index.ts:271`) |
| `B05` | filters disabled | checked-out files keep their stored representation (Git LFS pointer, encrypted blob); no repository-configured filter program runs | `separator > 'filter.'.length && ['clean', 'smudge', 'process', 'required'].includes(key.slice(separator + 1))` (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:372`) | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:372` | repository with `filter.lfs.clean` set, then `create(agent, {})` | overrides built at `index.ts:376`, passed to `reset --hard` at `index.ts:279`; repository config is unchanged |
| `B06` | restore default | returns `{ path, branchRecreated: false }`; worktree added from the branch as it stands | `existing.exitCode !== 0` — false arm (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:313`) | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:313` | delete the checkout directory, then `restore(agent, recorded)` | default; the calling Session's working directory does not change |
| `B07` | restore recreates branch | returns `{ path, branchRecreated: true }`; the branch is recreated at `baseCommit` and commits it gained are gone | `existing.exitCode !== 0` — true arm (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:313`) | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:313` | remove the checkout and `git branch -D` it, then restore | argv switches to `['-b', branch, '--', path, baseCommit]` at `index.ts:319` |
| `B08` | restore identity rejected | throws `worktree restoration must use a canonical directory inside the configured pool of the source checkout root`; nothing mutated | `identity === null` (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:302`) | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:302` | request whose `path` is `/tmp/hand-made` | null produced by `checkoutIdentity` (`removal.ts:48`) when the root, pool, or target is non-canonical |
| `B09` | restore locked registration | throws `worktree is locked: <path>`; the registration and directory are kept | `fields.some(field => field === 'locked' \|\| field.startsWith('locked '))` (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:308`) | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:308` | `git worktree lock .agents/worktrees/x`, then restore | an unlocked stale registration of the same target is removed first (`index.ts:310`) |
| `B10` | restore path exists | throws `worktree path already exists: <path>` | `await this.ctx.fs.lstat(path, undefined, signal) !== undefined` (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:298`) | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:298` | restoring twice without deleting in between | the check repeats after registration inspection (`index.ts:309`) |
| `B11` | retain switch | no `worktree/cleanup` event, `cleanupOf` stays null, checkout and branch stay | `this.host.retainOnArchive()` (`vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:119`) | `vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:119` | `retainOnArchive: true`, then archive the creating Session | `retainOnArchive` default `false` (`index.ts:90`), volatile and read per archive (`index.ts:137`) |
| `B12` | cleanup retained | `worktree/cleanup` fires `{ revision, status: 'retained' }`; directory and registration stay | `session === undefined \|\| attempt.cancelled \|\| ctx.sandboxPolicy.resolve({ session }).mode === 'read-only'` `\|\| !await this.unused(candidate, sessionId)` (`vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:149`) | `vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:149` | another unarchived Session's working directory is inside the checkout; or the creator's policy is `read-only` | `inspectRemoval` false (`removal.ts:102`) and the false arm at `archive.ts:153` also settle as `retained` |
| `B13` | cleanup removed | `status: 'removed'`; directory and registration gone, branch and its commits kept | `await this.remove(session, candidate, attempt)` (`vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:153`) | `vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:153` | archive a Session whose clean checkout no other Session refers to | removal is non-force (`removal.ts:105`); needs `inspectRemoval` true (`removal.ts:102`) and `admit()` (`removal.ts:104`) |
| `B14` | cleanup failed | `status: 'failed'`; a partial directory may remain, branch kept | `} catch (error: unknown) {` (`vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:155`) | `vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:155` | checkout holds a committed embedded repository, so Git refuses the removal | warning logged at `archive.ts:157`; the attempt stays readable through `cleanupOf` |
| `B15` | cleanup unavailable | `cleanupOf` returns null | `this.reclamation?.cleanupOf(session, revision) ?? null` (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:215`) | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:215` | headless profile composed without `workspaceRegistry` | default; also null for a superseded `revision` (`archive.ts:110`) and after disposal (`archive.ts:113`) |

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.worktrees.create(agent, request?)<br/>vendor/dsh-harness/packages/experimental/worktree/src/index.ts:159"])
  P1{"request.name ?? generatedWorktreeName(this.config.namePrefix, agent.session.id)<br/>vendor/dsh-harness/packages/experimental/worktree/src/index.ts:244"}
  P2{"!relativePath(branch) || branch.startsWith('-')<br/>vendor/dsh-harness/packages/experimental/worktree/src/index.ts:245"}
  P3{"existing.exitCode === 0<br/>vendor/dsh-harness/packages/experimental/worktree/src/index.ts:268"}
  P4{"await this.ctx.fs.lstat(path, undefined, signal) !== undefined<br/>vendor/dsh-harness/packages/experimental/worktree/src/index.ts:273"}
  P5{"separator > 'filter.'.length && ['clean', 'smudge', 'process', 'required'].includes(key.slice(separator + 1))<br/>vendor/dsh-harness/packages/experimental/worktree/src/index.ts:372"}
  E2(["ctx.worktrees.restore(agent, { path, branch, baseCommit, repositoryRoot })<br/>vendor/dsh-harness/packages/experimental/worktree/src/index.ts:190"])
  P6{"await this.ctx.fs.lstat(path, undefined, signal) !== undefined<br/>vendor/dsh-harness/packages/experimental/worktree/src/index.ts:298"}
  P7{"identity === null<br/>vendor/dsh-harness/packages/experimental/worktree/src/index.ts:302"}
  P8{"fields.some(field => field === 'locked' || field.startsWith('locked '))<br/>vendor/dsh-harness/packages/experimental/worktree/src/index.ts:308"}
  P9{"existing.exitCode !== 0<br/>vendor/dsh-harness/packages/experimental/worktree/src/index.ts:313"}
  B01["B01 create default"]
  B02["B02 create name rejected"]
  B03["B03 create branch exists"]
  B04["B04 create path exists"]
  B05["B05 filters disabled"]
  B06["B06 restore default"]
  B07["B07 restore recreates branch"]
  B08["B08 restore identity rejected"]
  B09["B09 restore locked registration"]
  B10["B10 restore path exists"]
  E1 --> P1
  P1 --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> B01
  E2 --> P6
  P6 -- "yes" --> B10
  P6 -- "no" --> P7
  P7 -- "yes" --> B08
  P7 -- "no" --> P8
  P8 -- "yes" --> B09
  P8 -- "no" --> P9
  P9 -- "yes" --> B07
  P9 -- "no" --> B06
```

```mermaid
flowchart TD
  A(["workspace/session-archived<br/>vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:86"])
  A1{"this.host.retainOnArchive()<br/>vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:119"}
  A2{"owned !== undefined && owned.length === 0<br/>vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:123"}
  A3["session === undefined || attempt.cancelled || ctx.sandboxPolicy.resolve({ session }).mode === 'read-only'<br/>vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:149"]
  A4{"!await this.unused(candidate, sessionId)<br/>vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:150"}
  A5{"await this.remove(session, candidate, attempt)<br/>vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:153"}
  A6["} catch (error: unknown) {<br/>vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:155"]
  Q(["ctx.worktrees.cleanupOf(session, revision)<br/>vendor/dsh-harness/packages/experimental/worktree/src/index.ts:214"])
  Q1{"this.reclamation?.cleanupOf(session, revision) ?? null<br/>vendor/dsh-harness/packages/experimental/worktree/src/index.ts:215"}
  B11["B11 retain switch"]
  B12["B12 cleanup retained"]
  B13["B13 cleanup removed"]
  B14["B14 cleanup failed"]
  B15["B15 cleanup unavailable"]
  A --> A1
  A1 -- "yes" --> B11
  A1 -- "no" --> A2
  A2 -- "yes" --> B15
  A2 -- "no" --> A3
  A3 -- "yes" --> B12
  A3 -- "no" --> A4
  A4 -- "yes" --> B12
  A4 -- "no" --> A5
  A5 -- "yes" --> B13
  A5 -- "no" --> B12
  A3 -- "throws" --> A6
  A5 -- "throws" --> A6
  A6 --> B14
  Q --> Q1
  Q1 -- "null" --> B15
```

## Invariants and traps

- Restoration refuses an existing directory twice: once before validation (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:298`) and again after removing a stale registration (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:309`) — an edit that drops the second check restores over a live checkout.
- A failed creation is not rolled back: the branch and checkout are retained, and the error is rewritten to say so (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:285`). A retry must use a new name or it hits `B03`/`B04`.
- Removal never deletes a branch and never forces (`vendor/dsh-harness/packages/experimental/worktree/src/removal.ts:105`); ignored files and edits to skip-worktree or assume-unchanged files are discarded silently because the pre-check reads `git status` (`vendor/dsh-harness/packages/experimental/worktree/src/removal.ts:137`).
- A Session beneath an archived subagent ancestor counts as archived (`vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:202`), so a child's checkout can be reclaimed together with the parent's archive.
- `owned` is false for a record inside the fork-inherited prefix (`vendor/dsh-harness/packages/experimental/worktree/src/projection.ts:67`), so a fork never reclaims a checkout its ancestor created.
- Directory access into a checkout being removed waits for that removal through the `working-directory/access` waterfall (`vendor/dsh-harness/packages/experimental/worktree/src/archive.ts:77`) — the listener is installed before reclamation is reachable and withdrawn on disposal.
- Inherited Git selectors are stripped per command (`vendor/dsh-harness/packages/experimental/worktree/src/process.ts:22`) and hooks and fsmonitor are disabled (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:344`), so a caller's `GIT_DIR`/`GIT_CONFIG_PARAMETERS` cannot redirect a worktree operation.
- The pool `.gitignore` (`*`) is written only by the process that creates the pool (`vendor/dsh-harness/packages/experimental/worktree/src/directory.ts:20`); an existing pool's files and ignore rules are never touched.
- `maxOutputBytes` bounds stderr only for streamed scans: worktree listings and `git status` are read field by field (`vendor/dsh-harness/packages/experimental/worktree/src/process.ts:151`), which is why the service's own doc says it bounds only their stderr (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:54`).
- Constructor validation rejects a `directory` or `namePrefix` that could leave the pool (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:110`) — not enforced for the branch name at restore time other than by `relativePath` (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:299`).

## Verify

```sh
pnpm exec vitest run packages/experimental/worktree/tests/checkout-safety.spec.ts
pnpm exec vitest run packages/experimental/worktree/tests
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/worktree`
<!-- study:end -->
