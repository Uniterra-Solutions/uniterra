# @deepseek-ai/dsh-cmdline

<!-- study:begin -->
## Scope

This package is the launcher-to-app command-line handoff for dsh app bins. `provideCmdline` publishes, on the host context before any tree entry mounts, the invocation's inner arguments as an immutable snapshot (`ctx.cmdlineArgs`), a bounded process-exit request (`ctx.appExit`), and — when the launcher has one — a successful-startup signal (`ctx.appReady`). `parseCmdline` runs an app plugin's own commander program against that snapshot and routes help, version, and every rejection back through `ctx.appExit` instead of `process.exit`; `exitOnStdinEnd` binds a stdio app's EOF to a bounded successful-shutdown exit. The package owns no Loader row and no service ownership semantics: the caller's action is where an app publishes whatever its dependent rows inject, so a rejected or help invocation publishes nothing and dependent rows never activate. It adds no prompt, schema, or model-visible content. Exported runtime surface: `provideCmdline`, `parseCmdline`, `exitOnStdinEnd`, plus the mutable `internals` test seam (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:102`), which has no branch; type-only exports are `CmdlineArgs`, `AppExit`, `AppReady`, `CmdlineHost`, `AppStdin`, and the `Context` augmentation declaring `cmdlineArgs`, `appExit`, `appReady` as optional services (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:55-64`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `provideCmdline` | `provideCmdline(ctx, { args, exit, ready? })`, from the launcher's boot callback before tree entries mount (`vendor/dsh-harness/apps/cli/src/profile-boot.ts:347`) | `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:84` |
| exported fn `parseCmdline` | `parseCmdline(ctx, program)`, from an app startup plugin's `apply`, e.g. `dsh --profile web --port 8080` (`vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:123`) | `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:165` |
| exported fn `exitOnStdinEnd` | `exitOnStdinEnd(ctx, label)`, from a stdio app's command action, e.g. `dsh --profile sdk` (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:58`) | `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:123` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | readiness published | `ctx.appReady` exists on the tree; a stdio app that reaches `exitOnStdinEnd` binds instead of throwing | `if (host.ready !== undefined)` — true arm; `ready?: AppReady` defaults to absent (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:73`) | `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:88` | launcher boots with `ready: appReady.service` (`vendor/dsh-harness/apps/cli/src/profile-boot.ts:350`) | provided on the host context before any tree entry mounts (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:84-89`) |
| `B02` | readiness absent (default) | no `ctx.appReady`: `ctx.get('appReady')` is `undefined`, and a stdio app that later calls `exitOnStdinEnd` throws (`B08`) | default: `host.ready` is omitted, the false arm of the quoted `if (host.ready !== undefined)` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:88`); `cmdlineArgs` and `appExit` are provided unconditionally (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:86-87`) | `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:88` | an embedding host calls `provideCmdline(ctx, { args: [], exit })` with no `ready` (`vendor/dsh-harness/apps/cli/tests/web-agent-presets.e2e.ts:229`) | default; the launcher's own path always passes `ready` |
| `B03` | launcher values missing | `parseCmdline` throws before configuring output and before parsing: no grammar run, no action, nothing published, no exit requested | `if (args === undefined \|\| exit === undefined)` — true arm; reads `ctx.cmdlineArgs` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:168`) and `ctx.appExit` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:169`) | `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:170` | `parseCmdline(new Context(), demoCommand())` on a context never touched by `provideCmdline` (`vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:255`) | throws the fixed message at `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:171`; checked before `B04` |
| `B04` | no action declared | throws after `B03` and before parsing: no text written, no exit requested, no action to run | `if (!hasAction(program))` — true arm | `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:173` | `new Command().name('demo').option('--port <port>')` with no `.action(...)` (`vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:231-235`) | `hasAction` accepts an action anywhere in the tree (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:199-202`), so a root with only a subcommand action passes (`vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:237-251`) |
| `B05` | action runs, no exit (default) | the app's action runs synchronously against the frozen args and publishes its service (for Web: `webStartup`); `parseCmdline` returns and `ctx.appExit` is not called, so dependent rows start | default: `B03`/`B04`/`B06`/`B07` do not fire and `program.parse(args.get(), { from: 'user' })` completes without throwing — the `catch` at `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:179` is not entered | `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:178` | `dsh --profile web --port 8080` publishes `webStartup`, the server starts, the process keeps running (`vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:166-170`) | default; the success arm of the same `try` that owns `B06`/`B07`; publishing is the caller's action, not this package |
| `B06` | commander control-flow exit | commander has already written help/version/error text through `internals.stdout`/`internals.stderr`; `exit(error.exitCode)` is requested; parsing stops, so dependents that inject the unpublished service never activate | `if (!isCommanderError(error)) throw error` — false arm, so `exit(error.exitCode)` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:184`) runs | `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:183` | `dsh --profile web --help` prints usage and requests `exit(0)`; `--port abc` prints the app's error and requests `exit(1)` (`vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:182-194`) | covers help, version, grammar rejection, and the action's own `program.error(...)`; `cross: commander` supplies `code`/`exitCode`, classified structurally at `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:234-238` |
| `B07` | foreign failure propagates | the thrown value leaves `parseCmdline` (and the plugin's `apply`), so the Loader reports a load failure; no exit request is made | `if (!isCommanderError(error)) throw error` — true arm | `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:183` | an action throws `new Error('action exploded')` (`vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:196-200`) or throws a string (`vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:202-209`) | not swallowed; a non-object throw is rejected as non-commander at `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:235` |
| `B08` | stdio binding without launcher readiness | `exitOnStdinEnd` throws at the call site before installing any listener; no `exit(0)` can follow | `if (exit === undefined \|\| ready === undefined)` — true arm; `exit` from `ctx.get('appExit')` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:124`), `ready` from `ctx.get('appReady')` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:125`) | `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:126` | `exitOnStdinEnd(new Context(), 'test.stdin')` with neither service (`vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:360-362`) | throws the fixed message at `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:127`; the usual cause is `provideCmdline` called without `ready` (`B02`) |
| `B09` | EOF exits 0 after readiness (default) | stdin's `end` requests `appExit(0)` once the launcher commits readiness; the process then shuts down through the launcher's controller | `if (!active \|\| ended) return` — false arm, then `ended = true` and `cancelReady = ready.onReady(() => { exit(0) })` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:135-136`) | `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:134` | `dsh --profile sdk` with the client disconnecting: `stdin.end()` → `exits == [0]` (`vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:276-288`) | default; `cross: apps/cli` owns the readiness commit (`createAppReady`, `vendor/dsh-harness/apps/cli/src/profile-boot.ts:44-64`), so a startup rejection before `commit()` requests no exit |
| `B10` | duplicate or post-disposal EOF ignored | no second `exit(0)`; after the fiber is disposed an `end` event requests nothing, and a pending readiness listener is cancelled | `if (!active \|\| ended) return` — true arm | `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:134` | a second `end` after the first exit (`vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:285-287`) or `stdin.emit('end')` after `ctx.fiber.dispose()` (`vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:276-288`) | `active` is cleared and `stdin.off('end', onEnd)` runs in the effect cleanup (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:138-142`); `cancelReady()` cancels a pending `onReady` (`vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:303-320`) |
| `B11` | EOF before binding still exits | stdin that already ended at bind time still requests `exit(0)` through a queued handler, instead of the app hanging with no EOF to see | `if (stdin.readableEnded)` — true arm; `stdin` is `internals.stdin` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:129`) | `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:144` | `stdin.readableEnded = true` before `exitOnStdinEnd` (`vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:290-300`) | the queued handler still passes the `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:134` guard, so disposal before the microtask cancels the exit (`vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:303-320`) |

Excluded, because they decide nothing a caller can tell apart:

- `Object.freeze([...host.args])` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:85`) — an immutable copy, not a decision; its effect is recorded under Invariants.
- `configureExitAndOutput`'s recursion over `command.commands` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:220`) — applies unconditionally to every command; there is no caller-visible alternative arm.
- `hasAction`'s structural details: the `_actionHandler` type test (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:200`) and `commands.some` recursion (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:201`) — the observable decision is the single `!hasAction(program)` guard `B04`; these two lines are how it is answered.
- `typeof error !== 'object' || error === null` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:235`) and `code.startsWith('commander.')` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:237`) — the classification that selects between `B06` and `B07`, already reported there; no third outcome exists.
- `ctx.effect` registration and cleanup body (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:138-142`) — folded into `B10`'s `active` half; it has no predicate of its own.
- `internals` stream substitution (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:102-110`) — exported test seam; it changes where commander writes and which stdin is bound, but decides no branch.
- Type-only exports and the `Context` augmentation (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:27-99`) — declarations; they make `B01`/`B08` reachable but branch nowhere.

## Selection paths

```mermaid
flowchart TD
  E1(["launcher boot: provideCmdline ctx, host"])
  P1{"host.ready !== undefined<br/>vendor/dsh-harness/packages/boot/cmdline/src/index.ts:88"}
  B01["B01 readiness published: ctx.appReady"]
  B02["B02 readiness absent (default)"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> B02
```

```mermaid
flowchart TD
  E2(["dsh --profile &lt;name&gt; &lt;app flags&gt;"])
  P2{"args === undefined || exit === undefined<br/>vendor/dsh-harness/packages/boot/cmdline/src/index.ts:170"}
  P3{"!hasAction(program)<br/>vendor/dsh-harness/packages/boot/cmdline/src/index.ts:173"}
  P4{"!isCommanderError(error)<br/>vendor/dsh-harness/packages/boot/cmdline/src/index.ts:183"}
  B03["B03 throw: cmdlineArgs/appExit missing"]
  B04["B04 throw: no command declares an action"]
  B05["B05 action runs, no exit (default)"]
  B06["B06 commander text written, exit(error.exitCode)"]
  B07["B07 foreign throw propagates to Loader"]
  E2 --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  P3 -- "yes" --> B04
  P3 -- "no; program.parse returns" --> B05
  P3 -- "no; program.parse throws" --> P4
  P4 -- "false" --> B06
  P4 -- "true" --> B07
```

```mermaid
flowchart TD
  E3(["stdio app action: exitOnStdinEnd ctx, label"])
  P5{"exit === undefined || ready === undefined<br/>vendor/dsh-harness/packages/boot/cmdline/src/index.ts:126"}
  P6{"stdin.readableEnded<br/>vendor/dsh-harness/packages/boot/cmdline/src/index.ts:144"}
  P7{"!active || ended<br/>vendor/dsh-harness/packages/boot/cmdline/src/index.ts:134"}
  B08["B08 throw: appExit/appReady missing"]
  B09["B09 EOF requests exit(0) after readiness (default)"]
  B10["B10 duplicate or post-disposal EOF ignored"]
  B11["B11 EOF before bind still exits (queued)"]
  E3 --> P5
  P5 -- "yes" --> B08
  P5 -- "no" --> P6
  P6 -- "yes" --> B11
  P6 -- "no, end arrives" --> P7
  P7 -- "true" --> B10
  P7 -- "false" --> B09
```

## Invariants and traps

- `cmdlineArgs` is an immutable snapshot: `Object.freeze([...host.args])` copies before providing, and `get()` returns that one frozen array, so a caller mutating its own array after `provideCmdline` changes nothing the app reads — enforced at `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:85-86` (test `vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:223-229`).
- `exitOverride()` and `configureOutput` are applied to every command in the tree before `parse`, because commander copies those settings into a subcommand only at registration — enforced at `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:205-207` and `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:213-221`. A root-only override would let an already-registered subcommand's rejection write to the process streams and call `process.exit` directly, bypassing `ctx.appExit` (test `vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:237-251`).
- `isCommanderError` compares structure — `code` a `string` starting `commander.` and `exitCode` a `number` — never `instanceof`: an out-of-tree plugin brings its own commander copy whose `CommanderError` class identity differs, and an identity check would rethrow printed help as a fatal load failure — enforced at `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:234-238` (rationale at `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:225-231`).
- The action must reject before it publishes: `parseCmdline` cannot roll back what an action already did before `program.error(...)`, so a service published and then rejected leaves dependents activated — stated at `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:155-158`; not enforced.
- All commander text goes through `internals.stdout`/`internals.stderr` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:216-219`); neither `process.exit` nor the process streams are used directly — the only process handles read are the three in `internals` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:102-110`).
- `exitOnStdinEnd` installs exactly one `end` listener and never reads or resumes stdin (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:143`), so bytes buffered before the protocol transport mounts are still delivered to it (test `vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:322-342`).
- Exit after EOF is deferred until `ctx.appReady` commits (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:136`); a startup rejection that races EOF therefore remains the process outcome. The commit is the launcher's, not this package's (`vendor/dsh-harness/apps/cli/src/profile-boot.ts:44-64`).
- Disposal must leave no listener and no pending exit: the effect cleanup clears `active`, cancels a pending readiness listener, and removes the `end` listener (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:138-142`); without it a disposed app would still exit on EOF.
- `internals` is one mutable module-level object shared by every importer in the process (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:102-110`); tests reassign and restore it (`vendor/dsh-harness/packages/boot/cmdline/tests/cmdline.spec.ts:66-68`), so two suites substituting it concurrently race — not enforced.
- The package owns no Loader row and no service ownership: `parseCmdline` runs the caller's action and the caller publishes (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:147-158`). A bundle that omits the provider surfaces as pending entries naming the missing service, not as a load failure (README Known Limitations).

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/boot/cmdline/tests/cmdline.spec.ts
pnpm run typecheck
```

Composition smoke, no API key needed (prints the app's own help and exits 0 without starting the app):

```
pnpm dsh --profile web --help
pnpm dsh --profile sdk --help
```

## Nested package roots

None — this directory is a leaf; `src/` holds only `index.ts` and no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/boot/cmdline`
<!-- study:end -->
