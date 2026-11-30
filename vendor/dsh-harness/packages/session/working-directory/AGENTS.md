# @deepseek-ai/dsh-working-directory

<!-- study:begin -->
## Scope

One value per Session — the effective working directory — plus everything the caller can observe about it. The service resolves a requested path through the injected `fs` provider, commits the result as a `working-directory/change` Session event, folds that event into the `workingDirectory` Session projection (so cold readers and replay see it without an Agent), and queues exactly one user-context notice per transition. `ensure` re-validates the recorded directory before every prompt assembly and restores the original project when the chosen directory disappeared; `set` performs an explicit change. The Session header's `cwd` is never rewritten — it keeps identifying the original project. Existing shells, subprocesses, and sandbox grants keep their own directories (`cross: dsh-shell`, `cross: dsh-sandbox-policy`); the model-facing `working_directory` tool is a separate consumer package (`@deepseek-ai/dsh-tool-working-directory`), not part of this unit.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported service `ensure` | `await ctx.workingDirectory.ensure(agent, signal?)` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:154` |
| exported service `set` | `await ctx.workingDirectory.set(agent, path, signal?)` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:188` |
| exported service `get` | `ctx.workingDirectory.get(session)` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:141` |
| Config `defaultDirectory` | `ctx.plugin(WorkingDirectory, { defaultDirectory: '/abs/dir' })` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:79` |
| waterfall `working-directory/access` | `ctx.on('working-directory/access', async (request, next) => next())` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:32` |
| context `working-directory:current` | `ctx.systemPrompt.assemble({ agent, scope: agent })` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:109` |
| Session event `working-directory/change` | `session.append('working-directory/change', { cwd })` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:222` |
| failure codes | `catch (error) { error.code }` — `WORKING_DIRECTORY_INVALID`, `WORKING_DIRECTORY_NOT_FOUND`, `WORKING_DIRECTORY_UNAVAILABLE` | `vendor/dsh-harness/packages/session/working-directory/src/error.ts:11` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | ensure: directory still exists | resolves the recorded absolute directory; appends nothing and queues no notice | `if (info?.type === 'directory')` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:161` | `ensure(agent)` where the recorded cwd still exists | default of `ensure`; nested `this.workingDirectoryProjectionHandle.stateOf(agent.session) === null` (`:162`) appends the first `working-directory/change`, so a Session with no origin records the fallback on first use |
| `B02` | ensure: restore after disappearance | appends `working-directory/change` for the restored directory, queues the "is unavailable … now" notice, resolves the restored path | `agent.session.header.cwd ?? this.defaultDirectory` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:167` | `ensure(agent)` after the chosen `temporary/` directory was `rm -rf`'d | commits via `commit(agent, restored, true, control)` at `:172`; `header.cwd` undefined → recovery target is `defaultDirectory` and `header.cwd` stays undefined |
| `B03` | ensure: nothing recoverable | rejects `WorkingDirectoryError` code `WORKING_DIRECTORY_UNAVAILABLE`, message names both paths and "is also unavailable"; no event, no notice | `if (info?.type !== 'directory') throw missing()` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:213` | original project also removed, then `ensure(agent)` | custom `missing` factory at `:168-171` is what maps this predicate to `UNAVAILABLE` instead of `NOT_FOUND`; every prompt assembly then rejects until `set` names an existing directory |
| `B04` | set: empty path | rejects code `WORKING_DIRECTORY_INVALID`, message `working-directory: cd must not be empty`; recorded directory unchanged | `path.length === 0` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:190` | `set(agent, '')` | checked before any filesystem call |
| `B05` | set: target is not a directory | rejects code `WORKING_DIRECTORY_NOT_FOUND`, message `directory does not exist: "<path>"`; no event | `if (info?.type !== 'directory') throw missing()` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:213` | `set(agent, 'file')` where `file` is a regular file | default `missing` factory `:205-208`; a deleted path and a non-directory path land here alike |
| `B06` | set: no-op change | resolves the canonical path; no `working-directory/change`, no notice | `if (previous === directory) return` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:221` | `ensure(agent)` then `set(agent, f.root)` while already there → zero claimed messages | this guard is what keeps repeated `ensure` calls from queueing a notice per turn |
| `B07` | set: committed change | appends `working-directory/change` and queues one user message (source `working-directory`) with "changed from … to …" (or the recovery wording when `recovered`); resolves the canonical path | `text: recovered` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:226` | `set(agent, 'child')` → resolves `<root>/child`, one user message claimed | default success path of `set`; the ternary at `:226-228` is the only wording switch |
| `B08` | commit: notice could not be queued | resolves the committed path anyway and logs a warning; the durable state and the next request's context are unaffected | `catch (error)` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:234` | `agent.inject` throws `inbox unavailable` during `set(agent, 'child')` | `agent.session.append` at `:222` already happened; a replayed Session still assembles the new directory |
| `B09` | per-Session serialization | concurrent relative changes resolve in call order, each resolved against the previous committed directory; a rejected change does not block the next one | `this.pending.get(session) ?? Promise.resolve()` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:244` | `Promise.all([set(agent, 'a'), set(agent, 'b')])` → `[<root>/a, <root>/a/b]` | the queue stores a settled, error-swallowing promise (`:251`); ordering is per `Session`, not per context |
| `B10` | cancellation source | without a caller signal the operation is bound to the service lifecycle; with one, aborting either the caller's signal or disposal rejects with that reason (disposal: `working-directory service disposed`, code `UNAVAILABLE`) and nothing is committed | `signal === undefined` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:241` | `set(agent, root, controller.signal)` after `controller.abort(new Error('cancelled'))` → rejects, no event | the combined `AbortSignal.any([this.lifecycle.signal, signal])` at `:243` is what lets `dispose()` drain pending work (`:130-133`); aborts are re-checked at `:159`, `:212`, `:218`, `:245` |
| `B11` | Agent disposed mid-flight | rejects with the fiber's `inactive context` error; the pending change is not published and later calls also reject | `agent.ctx.fiber.assertActive()` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:219` | dispose `agent.ctx.fiber` while the directory `stat` is parked, then release it | same guard inside `ensure` (`:160`) and inside `serialize` (`:246`); the check runs after filesystem inspection and again before committing |
| `B12` | assembly: required directory context | the assembled `contexts` always carries `working-directory:current` with fresh text and `interpolate: false`; a listener that removed it gets it unshifted, one that replaced the text gets it overwritten | `contribution === undefined` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:123` | assemble with a later listener returning `contexts: []` | listener registered `{ prepend: true }` (`:129`), text from `:114`; `interpolate: false` keeps `{{project}}`-looking directory names literal; `ensure` runs before `next()` (`:118`) |
| `B13` | access listener holds or vetoes | a rejecting listener fails `set`/`ensure` with that rejection and leaves the recorded directory unchanged (no fallback); a listener returning without `next()` short-circuits the built-in validate-and-commit and the caller gets the listener's own value | `if (!callback) return inner()` | `vendor/dsh-harness/vendor/cordis/src/events.ts:251` | a checkout-removal listener awaits its operation, then calls `next()`; if removal fails the access rejects | `cross: @deepseek-ai/cordis` owns the dispatch; local dispatch sites `src/index.ts:155` (`path: null`, ensure) and `src/index.ts:189` (requested `path`, set); every listener must call `next()` |
| `B14` | get: recorded value or fallback | returns the folded directory when the projection has a value, otherwise `defaultDirectory`; no filesystem I/O | `this.workingDirectoryProjectionHandle.stateOf(session) ?? this.defaultDirectory` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:142` | Session created with no `meta.cwd` → `sessionProjections.snapshot(...).values.workingDirectory` is `null` and `get` returns the launch directory | default of `get`; the projection is registered at `:101-108` with `init: header => header.cwd ?? null` |
| `B15` | config: deployment fallback | `defaultDirectory` is the launch directory when the key is omitted; the value is absolute-validated at construction and exposed as `ctx.workingDirectory.defaultDirectory` | `config.defaultDirectory ?? process.cwd()` | `vendor/dsh-harness/packages/session/working-directory/src/index.ts:93` | `ctx.plugin(WorkingDirectory, {})` launched from `/repo` → `defaultDirectory === '/repo'` | default of the config entry point; a relative value throws at `:94` before any Session is served |

Excluded, because they decide nothing a caller can act on here:

- `if (!isAbsolute(directory))` (`src/index.ts:94`) — load-time misconfiguration only; fails the plugin mount instead of selecting a per-Session arm.
- `if (context.agent === undefined) return next()` (`src/index.ts:117`) — an Agent-less assembly yields an empty snapshot; no directory decision is observable, and B12 owns the contributor.
- `apply: (state, event) => event.type === 'working-directory/change' ? event.data.cwd : state` (`src/index.ts:106`) — `cross: dsh-session-projection` owns the fold; this package only registers the projection (`src/index.ts:101-108`).
- `signal.throwIfAborted()` at `:159`, `:212`, `:218`, `:245` — folded into B10 instead of one row per guard.

## Selection paths

```mermaid
flowchart TD
  E1(["ensure(agent, signal?)"])
  E2(["set(agent, path, signal?)"])
  P161{"if (info?.type === 'directory')<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:161"}
  P167{"agent.session.header.cwd ?? this.defaultDirectory<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:167"}
  P213a{"if (info?.type !== 'directory') throw missing()<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:213"}
  P190{"path.length === 0<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:190"}
  P213b{"if (info?.type !== 'directory') throw missing()<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:213"}
  P221{"if (previous === directory) return<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:221"}
  P226{"text: recovered<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:226"}
  P234{"catch (error)<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:234"}
  B01["B01 current directory valid"]
  B02["B02 recovery committed"]
  B03["B03 both unavailable"]
  B04["B04 empty path rejected"]
  B05["B05 not a directory"]
  B06["B06 unchanged no-op"]
  B07["B07 committed change and notice"]
  B08["B08 notice failure swallowed"]
  E1 --> P161
  P161 -- "true" --> B01
  P161 -- "false" --> P167
  P167 -- "recovery target" --> P213a
  P213a -- "throw" --> B03
  P213a -- "directory" --> B02
  E2 --> P190
  P190 -- "true" --> B04
  P190 -- "false" --> P213b
  P213b -- "throw" --> B05
  P213b -- "directory" --> P221
  P221 -- "true" --> B06
  P221 -- "false" --> P226
  P226 -- "recovered=false" --> P234
  P226 -- "recovered=true" --> P234
  P234 -- "inject throws" --> B08
  P234 -- "notice queued" --> B07
```

```mermaid
flowchart TD
  E3(["get(session)"])
  E4(["Config defaultDirectory"])
  E5(["system-prompt/assemble"])
  E6(["ctx.on('working-directory/access', handler)"])
  E7(["ensure(agent) or set(agent, path) inside serialize()"])
  P142{"this.workingDirectoryProjectionHandle.stateOf(session) ?? this.defaultDirectory<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:142"}
  P93{"config.defaultDirectory ?? process.cwd()<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:93"}
  P123{"if (contribution === undefined)<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:123"}
  P251{"if (!callback) return inner()<br/>vendor/dsh-harness/vendor/cordis/src/events.ts:251"}
  P241{"signal === undefined<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:241"}
  P244{"this.pending.get(session) ?? Promise.resolve()<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:244"}
  P219{"agent.ctx.fiber.assertActive()<br/>vendor/dsh-harness/packages/session/working-directory/src/index.ts:219"}
  B09["B09 per-session serialization"]
  B10["B10 signal joins lifecycle"]
  B11["B11 disposed Agent rejected"]
  B12["B12 required directory context"]
  B13["B13 access listener short-circuit"]
  B14["B14 recorded directory or fallback"]
  B15["B15 configured fallback"]
  E3 --> P142
  P142 -- "either arm" --> B14
  E4 --> P93
  P93 -- "either arm" --> B15
  E5 --> P123
  P123 -- "either arm" --> B12
  E6 --> P251
  P251 -- "no next()" --> B13
  E7 --> P241
  P241 -- "caller signal present" --> B10
  E7 --> P244
  P244 -- "pending call exists" --> B09
  E7 --> P219
  P219 -- "fiber inactive" --> B11
```

## Invariants and traps

- **Event before notice.** `agent.session.append('working-directory/change', …)` (`src/index.ts:222`) precedes `agent.inject(notice)` (`src/index.ts:233`), and the `catch` at `:234` never unwinds the append. Reordering these two makes a notice failure lose the committed directory.
- **The projection owns the effective directory; the header does not.** `init: header => header.cwd ?? null` (`src/index.ts:105`) plus the fold at `:106` are the only replay inputs; `header.cwd` is read solely as the recovery target (`:167`). An edit that writes `header.cwd` on change would destroy the "header keeps the original project" contract.
- **One notice per transition.** The `if (previous === directory) return` guard (`src/index.ts:221`) is the only thing preventing a user-context message on every `ensure`; the `ensure` path calls it on every assembly.
- **The queue must not poison itself.** `serialize` chains on `pending` and stores a promise whose rejection is swallowed (`src/index.ts:251`); storing the raw operation would make one failed `set` reject every later change for that Session.
- **Nothing outlives the service.** Disposal aborts `lifecycle` and awaits `operations` (`src/index.ts:130-133`), and every operation's control signal includes `lifecycle.signal` (`:241-243`) — a signal-less call must not run on the caller's signal alone, or `dispose()` hangs on a parked `stat`.
- **`interpolate: false` is load-bearing.** Set at `:113`, `:123`, and `:126`; a directory literally named `{{project}}` must not be prompt-variable-substituted, otherwise the model is told about a different directory than the one recorded.
- **Notice attribution.** `source: { kind: 'working-directory' }` (`src/index.ts:230`) matches the declared `MessageSourceMap` entry at `:48`; replay and projection consumers key on it, and nothing enforces it at runtime.
- **`set` changes no process state.** Shells, subprocesses, and sandbox grants keep their own directories — not enforced in this unit (`cross: dsh-shell`, `cross: dsh-sandbox-policy`); a caller that expects the change to reach a running process is wrong.

## Verify

```
pnpm vitest run packages/session/working-directory/tests/working-directory.spec.ts
pnpm vitest run packages/session/working-directory
pnpm run typecheck
```

The package has no `test` script of its own; the root vitest config collects both specs. `tests/working-directory.spec.ts` exercises every row above, including the cancellation, disposal, and notice-failure paths; `tests/admission.spec.ts` checks that a change made during `pre-step` or `prepareCall` reaches the next admitted request's context.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds only `index.ts` and `error.ts`; `locale/*.json` and `tests/*.spec.ts` own no entry point of their own, and the model-facing `working_directory` tool lives in a separate package (`@deepseek-ai/dsh-tool-working-directory`).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/session/working-directory`
<!-- study:end -->
