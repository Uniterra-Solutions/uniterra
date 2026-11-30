# `@deepseek-ai/dsh` — the `dsh` CLI

<!-- study:begin -->
## Scope

One command turns argv into exactly one runner: boot a profile, manage a profile's plugins, or print a profile's composed configuration. The unit owns the launcher's own flag grammar (`--profile`, `--from-default-profile`, `--patch`, the three dump flags), the rule that everything after the first unrecognised token belongs to the booted app, the patch-layer order the profile composes in, the exit codes and signal semantics of the whole process, and the startup-diagnostics file. Everything a profile actually does is a bundle's business: this directory decides *which* tree mounts and with which layers, and stops at the mount.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| CLI `dsh` (shipped bin) | `dsh <name> [app-args...]` — `package.json` `bin` is `lib/bin.js`, built from `src/installed-bin.ts` | `vendor/dsh-harness/apps/cli/src/installed-bin.ts:15` |
| CLI source launcher | `pnpm dsh <args...>` — runs `src/bin.ts` through `node --import tsx/esm` | `vendor/dsh-harness/apps/cli/src/bin.ts:26` |
| Launcher parser | `parseDshArgs(argv, version, manageDesktopProfile?)` | `vendor/dsh-harness/apps/cli/src/args.ts:146` |
| Profile boot | `dsh --profile <name>` / `dsh <name>`; library form `runProfile(options)` | `vendor/dsh-harness/apps/cli/src/profile-boot.ts:282` |
| Profile reset | `dsh <name> --from-default-profile <template>` | `vendor/dsh-harness/apps/cli/src/profile-boot.ts:108` |
| Plugin management | `dsh plugin --profile <name> <pnpm-args...>` | `vendor/dsh-harness/apps/cli/src/plugin.ts:71` |
| Config dump | `dsh --profile <name> --dump-config` / `--dump-default-config` | `vendor/dsh-harness/apps/cli/src/dump-config.ts:32` |
| Schema dump | `dsh --profile <name> --dump-config-schema` | `vendor/dsh-harness/apps/cli/src/dump-config-schema.ts:25` |
| Shutdown controller | `createProcessShutdown(dispose, forceExit?, complete?, timeoutMs?)` | `vendor/dsh-harness/apps/cli/src/process-shutdown.ts:22` |
| Startup diagnostics | `reportStartupFailure(error, { home, version, profile })` | `vendor/dsh-harness/apps/cli/src/startup-diagnostics.ts:34` |
| Embedded carrier | `runCli({ packageManager, manageDesktopProfile: true })` from the Desktop-installed command | `vendor/dsh-harness/apps/cli/src/bin.ts:26` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | profile boot | the named profile's layers mount, the app takes over process lifetime, argv after the launcher flags reaches it through `ctx.cmdlineArgs` | `if (dumps.length === 0)` → `{ mode: 'profile', ... }`; profile from `--profile` or the shorthand; `$DSH_HOME` default `~/.dsh`, read at `vendor/dsh-harness/apps/cli/src/profile-boot.ts:333` | `vendor/dsh-harness/apps/cli/src/args.ts:116` | `dsh --profile web` | default of the parser: no dump flag selected |
| `B02` | `--dump-config` | pretty-printed YAML composition with one comment layer per bundle, profile patch, home patch, and each `--patch` | `const defaultOnly = options.dumpDefaultConfig === true` is false and `--dump-config-schema` is absent | `vendor/dsh-harness/apps/cli/src/args.ts:131` | `dsh --profile web --dump-config` | user layer is parsed |
| `B03` | `--dump-default-config` | bundle layers only; profile, home, and `--patch` files are never read | `options.dumpDefaultConfig === true` | `vendor/dsh-harness/apps/cli/src/args.ts:131` | `dsh --profile web --dump-default-config` | recovery diagnostic for a broken `cordis.patch.yml` |
| `B04` | `--dump-config-schema` | one JSON Schema 2020-12 document on stdout | `if (options.dumpConfigSchema === true)` | `vendor/dsh-harness/apps/cli/src/args.ts:128` | `dsh --profile web --dump-config-schema` | checked before `defaultOnly` |
| `B05` | competing dump flags | stderr `--dump-config, --dump-default-config, and --dump-config-schema are mutually exclusive`; exit 1 | `if (dumps.length > 1)` | `vendor/dsh-harness/apps/cli/src/args.ts:119` | `dsh web --dump-config --dump-default-config` | checked before B06 |
| `B06` | dump with app arguments | stderr `config dumps take no app arguments, got ...`; exit 1 | `if (args.length > 0)` | `vendor/dsh-harness/apps/cli/src/args.ts:125` | `dsh web --dump-config --port 8080` | a dump never runs app command-line providers |
| `B07` | default dump with `--patch` | stderr `--dump-default-config prints the bundle layers and takes no --patch`; exit 1 | `if (defaultOnly && patches.length > 0)` | `vendor/dsh-harness/apps/cli/src/args.ts:132` | `dsh web --dump-default-config --patch w.yml` | |
| `B08` | plugin forwarder | pnpm runs with the profile directory as cwd; its streams pass through and its exit code becomes `dsh`'s | `if (first === 'plugin')` registers the subcommand | `vendor/dsh-harness/apps/cli/src/args.ts:187` | `dsh plugin --profile tui add turtle-ui` | only a leading `plugin` selects it |
| `B09` | plugin with nothing to forward | stderr `plugin needs pnpm arguments to forward (e.g. add <package>)`; exit 1 | `if (args.length === 0)` | `vendor/dsh-harness/apps/cli/src/args.ts:200` | `dsh plugin --profile tui` | |
| `B10` | version | prints `getDshRuntimeVersion()` and exits 0 | `.version(version, '-V, --version', 'output the version number')` | `vendor/dsh-harness/apps/cli/src/args.ts:154` | `dsh -V` | forwarded as an app argument after the first positional: `dsh web task -V` |
| `B11` | bare launcher help | prints the launcher's own help; exit 0 | `if (args.some(argument => argument === '-h' \|\| argument === '--help')) program.help()` | `vendor/dsh-harness/apps/cli/src/args.ts:178` | `dsh -h` | only fires with no profile; `dsh web -h` is the web app's help |
| `B12` | missing `--profile` | stderr `error: --profile <name> is required`; exit 1 | `if (options.profile === undefined)` | `vendor/dsh-harness/apps/cli/src/args.ts:177` | `dsh` | default when nothing else matches; also catches `dsh --bogus` |
| `B13` | repeated `--profile` | commander error containing `select a profile only once`; exit 1 | `if (previous !== undefined) throw new InvalidArgumentError('select a profile only once')` | `vendor/dsh-harness/apps/cli/src/args.ts:79` | `dsh --profile web --profile tui` | a late `--profile` after a positional is an app argument instead |
| `B14` | empty option value | stderr `--patch needs a path` / `--from-default-profile needs a name` / `--profile needs a name`; exit 1 | `if (patches.includes(''))` | `vendor/dsh-harness/apps/cli/src/args.ts:113` | `dsh web --patch=` | same rejection at `:114`, `:182`, `:198` |
| `B15` | reserved `desktop` | stderr `profile "desktop" is managed exclusively by the Electron application`; exit 1 | `if (profile.toLowerCase() === 'desktop')` | `vendor/dsh-harness/apps/cli/src/args.ts:84` | `dsh --profile Desktop` | fires for boot and all three dumps; case-insensitive |
| `B16` | desktop plugins for the installed carrier | `manageDesktopProfile` lets `plugin` reach `desktop`; the profile name is normalised to `desktop` | `if (!manageDesktopProfile) rejectElectronProfile(plugin, options.profile)` | `vendor/dsh-harness/apps/cli/src/args.ts:199` | carrier `runCli({ manageDesktopProfile: true })` then `dsh plugin --profile DESKTOP add x` | boot and dump stay reserved for every carrier |
| `B17` | Windows 8.3 entry spelling | on win32 a non-canonical entry re-imports its canonical URL before running | `process.platform === 'win32' ? pathToFileURL(realpathSync.native(import.meta.filename)).href : import.meta.url` | `vendor/dsh-harness/apps/cli/src/installed-bin.ts:22` | run `dsh` from an 8.3 short path on Windows | other platforms, and canonical win32 paths, run in place |
| `B18` | profile reset before boot | target replaced by a fresh copy of the shipped template, then booted; no launcher output | `if (fromDefaultProfile !== undefined) initializeProfileFromDefault(name, fromDefaultProfile)` | `vendor/dsh-harness/apps/cli/src/profile-boot.ts:195` | `dsh rescue --from-default-profile web` | copies only the template's bundle list |
| `B19` | unknown reset template | stderr `unknown default profile ...; expected one of ...`; exit 1, target untouched | `if (template === undefined)` | `vendor/dsh-harness/apps/cli/src/profile-boot.ts:117` | `dsh rescue --from-default-profile nope` | |
| `B20` | shipped name as reset target | stderr `names shipped profile ... and cannot be a custom profile target`; exit 1 | `if (shipped !== undefined)` | `vendor/dsh-harness/apps/cli/src/profile-boot.ts:125` | `dsh Web --from-default-profile web` | compared case-insensitively |
| `B21` | concurrent reset | stderr `was recreated concurrently at <dir>`; the concurrent winner is kept and the previous copy removed | `if (existsSync(dir))` on a failed move | `vendor/dsh-harness/apps/cli/src/profile-boot.ts:149` | two `dsh rescue --from-default-profile web` racing | Windows reports `EPERM`, so the target's state decides |
| `B22` | failed move and failed restore | `AggregateError` naming the staging path that still holds the previous profile | `catch (restoreError)` | `vendor/dsh-harness/apps/cli/src/profile-boot.ts:157` | the profile directory becomes undeletable mid-replace | manual recovery from `.<name>.staging-*/previous` |
| `B23` | staging cleanup failure | one warning on stderr; the replacement still took effect and the boot continues | `} catch (error) {` around `rmSync(staging, ...)` | `vendor/dsh-harness/apps/cli/src/profile-boot.ts:173` | another process holds the staging directory open | leftover files only occupy space |
| `B24` | application-owned profile | `resolvedProfile.profile` and its `installAnchor` replace the named-profile load | `resolvedProfile?.profile ?? prepareProfile(name, true, fromDefaultProfile)` | `vendor/dsh-harness/apps/cli/src/profile-boot.ts:230` | Desktop host calling `runProfile` with `resolvedProfile` | root `cordis.yml` is rewritten here too (`:231`) |
| `B25` | shipped template auto-init | `dsh web` on an empty `$DSH_HOME` creates `profiles/web` from `PROFILE_TEMPLATES` and boots it | `if (!existsSync(join(dir, 'package.json')))` and `const template = PROFILE_TEMPLATES[name]` | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:733` | `DSH_HOME=$(mktemp -d) dsh web` | cross: packages/boot/app-boot owns the split; reached from `vendor/dsh-harness/apps/cli/src/profile-boot.ts:196` |
| `B26` | unknown profile | stderr `profile "x" does not exist; create it with 'dsh plugin --profile x add <package>'`; exit 1 | `if (template === undefined)` | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:735` | `dsh myplugin` | cross: packages/boot/app-boot |
| `B27` | startup failure | stderr shows the failure plus `Full diagnostics: <path>`; exit 1 | `if (!(error instanceof StartupError)) throw error` | `vendor/dsh-harness/apps/cli/src/bin.ts:44` | a required bundle fails to activate | any other error rethrows uncaught |
| `B28` | diagnostics file unwritable | the full report is printed to stderr instead of a saved path; exit 1 | `} catch (writeError) {` | `vendor/dsh-harness/apps/cli/src/startup-diagnostics.ts:63` | `$DSH_HOME/logs` not writable | |
| `B29` | SIGTERM | graceful dispose, then exit 0 | `process.on('SIGTERM', () => { interrupt(0) })` | `vendor/dsh-harness/apps/cli/src/profile-boot.ts:320` | `kill -TERM <pid>` | a supervisor's ordinary stop |
| `B30` | SIGINT | graceful dispose, then exit 130 | `process.on('SIGINT', () => { interrupt(130) })` | `vendor/dsh-harness/apps/cli/src/profile-boot.ts:321` | Ctrl-C | |
| `B31` | second signal | immediate force exit with the second signal's own code | `if (pending !== undefined)` → `forceExitOnce(code); return` (`:71`–`:73`) | `vendor/dsh-harness/apps/cli/src/process-shutdown.ts:70` | SIGTERM then Ctrl-C exits 130 | escalation, not a restart of the drain |
| `B32` | shutdown grace expiry | force exit after `PROCESS_SHUTDOWN_TIMEOUT_MS` = 5000 ms if disposal has not settled | `timeout = setTimeout(() => { forceExitOnce(code) }, timeoutMs)` | `vendor/dsh-harness/apps/cli/src/process-shutdown.ts:54` | a mounted plugin never resolves its dispose | |
| `B33` | desktop profile never initialised | stderr `Open DeepSeek Harness Desktop once to initialize its profile...`; exit 1 | `if (!existsSync(join(dir, 'package.json')))` | `vendor/dsh-harness/apps/cli/src/plugin.ts:12` | installed carrier `dsh plugin --profile desktop add x` before Desktop ran once | reachable only through B16 |
| `B34` | exemption subcommand dispatch | `allow-version`, `revoke-version`, `version-exemptions` handled in-process; every other argv goes to pnpm | `if (command !== 'allow-version' && command !== 'revoke-version' && command !== 'version-exemptions') return undefined` | `vendor/dsh-harness/apps/cli/src/plugin.ts:20` | `dsh plugin --profile tui why @deepseek-ai/cordis` | |
| `B35` | list exemptions | pretty-printed exemption JSON on stdout, recorded warnings on stderr; exit 0 | `if (request === undefined)` | `vendor/dsh-harness/apps/cli/src/plugin.ts:49` | `dsh plugin --profile tui version-exemptions` | pnpm is never spawned |
| `B36` | grant exemption | stderr risk warning first, then `dsh: allowed <pkg> for DSH <version>`; exit 0 | `command === 'allow-version'` passed to `setProfileVersionExemption` | `vendor/dsh-harness/apps/cli/src/plugin.ts:54` | `dsh plugin --profile tui allow-version x@1.2.3 --dsh-version 0.2.2-rc.5 --accept-risk` | warning at `:42` precedes the write |
| `B37` | revoke exemption | `dsh: revoked <pkg> for DSH <version>`; exit 0 | `setProfileVersionExemption(dir, request.packageVersion, request.runtimeVersion, command === 'allow-version', acceptRisk)` with the flag false | `vendor/dsh-harness/apps/cli/src/plugin.ts:54` | `dsh plugin --profile tui revoke-version x@1.2.3 --dsh-version=0.2.2-rc.5` | |
| `B38` | invalid exemption arguments | `dsh: usage: ...` or `dsh: unexpected argument ...`; exit 1, no file written, pnpm never spawned | ``else throw new Error(`unexpected argument ...`)`` | `vendor/dsh-harness/apps/cli/src/plugin.ts:31` | `dsh plugin --profile tui allow-version x@^1.2.3 --dsh-version 0.2.2` | usage checks at `:33`, `:36` |
| `B39` | exemption command failed | `dsh: <error>` on stderr; exit 1 | `} catch (error) {` | `vendor/dsh-harness/apps/cli/src/plugin.ts:59` | `--dsh-version` is not an exact version | |
| `B40` | exemption on a missing profile | the profile directory and manifest are created first, then the exemption is written | `else if (!existsSync(join(dir, 'package.json'))) initProfile(dir, PROFILE_TEMPLATES[profile]?.bundles ?? DEFAULT_PROFILE_BUNDLES)` | `vendor/dsh-harness/apps/cli/src/plugin.ts:48` | `dsh plugin --profile fresh version-exemptions` | `DEFAULT_PROFILE_BUNDLES` is `@deepseek-ai/dsh-base` |
| `B41` | pnpm forward, success | pnpm's stdout/stderr stream through; exit code 0 | the fallthrough of B34 → `await runPluginCommand(context, args, options)` | `vendor/dsh-harness/apps/cli/src/plugin.ts:98` | `dsh plugin --profile tui add turtle-ui` | desktop uses `runProfilePnpm` under the profile lock (`:93`) |
| `B42` | pnpm missing | stderr `pnpm was not found; install pnpm and make it available on PATH.` | `if (result.exitCode === 127)` | `vendor/dsh-harness/apps/cli/src/plugin.ts:99` | pnpm off `PATH` | co-fires with B43 |
| `B43` | pnpm failure | stderr `plugin command failed; diagnostics: <logPath>`; nonzero exit | `if (result.exitCode !== 0)` | `vendor/dsh-harness/apps/cli/src/plugin.ts:103` | `add` of a package that fails to install | |
| `B44` | incompatible plugin installed | one `dsh plugin ... allow-version <pkg> --dsh-version <v> --accept-risk` hint per incompatible plugin | `for (const { name, version, runtimeVersion } of result.incompatible ?? [])` | `vendor/dsh-harness/apps/cli/src/plugin.ts:100` | `add` a plugin whose `engines.dsh` excludes the runtime | |
| `B45` | git-hosted spec rejected | `allowBuilds` hint naming the profile's `pnpm-workspace.yaml` | `if (result.exitCode !== 0 && args.some(argument => /^git\+\|^github:\|\.git(?:#\|$)/.test(argument)))` | `vendor/dsh-harness/apps/cli/src/plugin.ts:104` | `dsh plugin --profile tui add github:org/repo` | pnpm blocks `prepare` until allowed |
| `B46` | dump layer stack | bundle layers, then the profile patch, then `$DSH_HOME/cordis.patch.yml`, then each `--patch` in argv order; later layers win per row | `if (!defaultOnly)` | `vendor/dsh-harness/apps/cli/src/dump-config.ts:60` | `dsh --profile web --patch ./extra.yml --dump-config` | schema dumps pass `defaultOnly=false` unconditionally (`dump-config-schema.ts:31`) |
| `B47` | profile patch layer absent | the profile's own `cordis.patch.yml` layer is omitted from the dump | `if (existsSync(loaded.patchPath))` | `vendor/dsh-harness/apps/cli/src/dump-config.ts:61` | a profile created without a user patch | `PROFILE_PATCH_FILENAME` is `cordis.patch.yml` |
| `B48` | home patch layer absent | `$DSH_HOME/cordis.patch.yml` is omitted from the dump | `if (homePatches !== undefined)` | `vendor/dsh-harness/apps/cli/src/dump-config.ts:66` | empty `$DSH_HOME` | |
| `B49` | default dump reads no user layers | `userLayer=false`; profile, home, and `--patch` files are not parsed, so a broken user patch cannot break it | `prepareProfile(profile, !defaultOnly, fromDefaultProfile)` with `defaultOnly` true | `vendor/dsh-harness/apps/cli/src/dump-config.ts:38` | `dsh --profile web --dump-default-config` | |
| `B50` | complete schema | schema on stdout, diagnostics on stderr, exit 0 | `if (!dump['x-cordis'].complete) process.exitCode = 1` is false | `vendor/dsh-harness/apps/cli/src/dump-config-schema.ts:47` | `dsh --profile web --dump-config-schema` | |
| `B51` | incomplete schema | the partial schema is still printed, then exit 1 | `if (!dump['x-cordis'].complete) process.exitCode = 1` | `vendor/dsh-harness/apps/cli/src/dump-config-schema.ts:47` | a plugin with an unsupported Config constraint | `complete` is false for any error, partial, unsupported, or error entry |
| `B52` | schema diagnostics | `dsh: <level>:<path> <message>` per diagnostic on stderr | `for (const diagnostic of dump['x-cordis'].diagnostics)` | `vendor/dsh-harness/apps/cli/src/dump-config-schema.ts:43` | a plugin whose Config projects partially | printed after the JSON document |

Excluded conditionals, with the reason each earns no row (all sites opened):

- `vendor/dsh-harness/apps/cli/src/args.ts:206` — the shorthand rewrite is an alias: `dsh web` becomes `--profile web`, so the caller observes no difference; recorded under Entry points.
- `vendor/dsh-harness/apps/cli/src/args.ts:164` — `.allowUnknownOption()`, `.passThroughOptions()`, and `.enablePositionalOptions()` each have one outcome (forward the token); kept as an invariant, not a branch.
- `vendor/dsh-harness/apps/cli/src/args.ts:76` — `collect` only accumulates repeated `--patch` values; the resulting order is covered by B46.
- `vendor/dsh-harness/apps/cli/src/args.ts:211` — the `catch` that calls `process.exit` is the exit path of every rejection row, not a decision of its own.
- `vendor/dsh-harness/apps/cli/src/bin.ts:31` — the `switch (invocation.mode)` mirrors the parse result; every arm already has a row, and the `default` arm (`:70`–`:72`) is unreachable by `satisfies never`.
- `vendor/dsh-harness/apps/cli/src/bin.ts:76` — `if (import.meta.main)` is the module-entry guard; it is true for both launched entries.
- `vendor/dsh-harness/apps/cli/src/profile-boot.ts:44` — `createAppReady` only signals readiness to mounted plugins; no launcher-visible output.
- `vendor/dsh-harness/apps/cli/src/profile-boot.ts:296` — the memoised `dispose` and its failure aggregation run after the exit code is already decided.
- `vendor/dsh-harness/apps/cli/src/profile-boot.ts:354` — the `AppReady` commit gate depends on the shutdown signal, fiber state, and `loader`; it gates a plugin-facing signal only.
- `vendor/dsh-harness/apps/cli/src/profile-boot.ts:334` — `DSH_TELEMETRY_DISABLED` is passed through to `ProfileContext`; the row that acts on it is owned by `packages/bundle/base`.
- `vendor/dsh-harness/apps/cli/src/dump-config.ts:56` — layer labelling is a mechanical map over `loaded.layers`.
- `vendor/dsh-harness/apps/cli/src/dump-config-schema.ts:36` — the stdout redirect has no alternative arm; it is a trap, recorded below.
- `vendor/dsh-harness/apps/cli/src/startup-diagnostics.ts:40` — report rendering only formats the outcome B27 already selects.
- `vendor/dsh-harness/apps/cli/src/process-shutdown.ts:38` — `forceExitOnce`/`completeOnce` are once-only guards; their observable variants are B29–B32.
- `vendor/dsh-harness/apps/cli/src/plugin.ts:81` — compatibility warnings are replayed before a pnpm run; the outcome that matters is B44.
- `vendor/dsh-harness/apps/cli/src/plugin.ts:46` — the profile `package.json` lock is serialisation, recorded as an invariant.
- `vendor/dsh-harness/apps/cli/src/plugin.ts:45` — `mkdir` for a non-Desktop profile only enables B40; it changes no caller-visible state on its own.

## Selection paths

```mermaid
flowchart TD
  E0(["built dsh entry lib/bin.js"])
  P18{"process.platform === 'win32'<br/>vendor/dsh-harness/apps/cli/src/installed-bin.ts:22"}
  P19{"entry === import.meta.url<br/>vendor/dsh-harness/apps/cli/src/installed-bin.ts:23"}
  B17["B17 entry re-imported from its canonical URL"]

  E1(["dsh argv, launcher flags first"])
  P0v{"-V/--version before the app-argument boundary<br/>vendor/dsh-harness/apps/cli/src/args.ts:154"}
  P0r{"previous !== undefined on a second --profile<br/>vendor/dsh-harness/apps/cli/src/args.ts:79"}
  P1{"first === 'plugin'<br/>vendor/dsh-harness/apps/cli/src/args.ts:187"}
  P2{"args.length === 0<br/>vendor/dsh-harness/apps/cli/src/args.ts:200"}
  P3{"!manageDesktopProfile<br/>vendor/dsh-harness/apps/cli/src/args.ts:199"}
  P4{"profile.toLowerCase() === 'desktop'<br/>vendor/dsh-harness/apps/cli/src/args.ts:84"}
  P5{"options.profile === undefined<br/>vendor/dsh-harness/apps/cli/src/args.ts:177"}
  P6{"args.some(argument === -h or --help)<br/>vendor/dsh-harness/apps/cli/src/args.ts:178"}
  P6e{"profile === ''<br/>vendor/dsh-harness/apps/cli/src/args.ts:182"}
  P7{"patches.includes('')<br/>vendor/dsh-harness/apps/cli/src/args.ts:113"}
  P8{"profile.toLowerCase() === 'desktop'<br/>vendor/dsh-harness/apps/cli/src/args.ts:84"}
  P9{"dumps.length === 0<br/>vendor/dsh-harness/apps/cli/src/args.ts:116"}
  P10{"dumps.length > 1<br/>vendor/dsh-harness/apps/cli/src/args.ts:119"}
  P11{"args.length > 0<br/>vendor/dsh-harness/apps/cli/src/args.ts:125"}
  P12{"options.dumpConfigSchema === true<br/>vendor/dsh-harness/apps/cli/src/args.ts:128"}
  P13{"defaultOnly && patches.length > 0<br/>vendor/dsh-harness/apps/cli/src/args.ts:132"}
  P14{"options.dumpDefaultConfig === true<br/>vendor/dsh-harness/apps/cli/src/args.ts:131"}

  B01["B01 profile boot"]
  B02["B02 dump-config with user layers"]
  B03["B03 dump-default-config, bundle layers only"]
  B04["B04 dump-config-schema"]
  B05["B05 competing dump flags rejected"]
  B06["B06 dump with app arguments rejected"]
  B07["B07 default dump with patch rejected"]
  B08["B08 plugin forwarder"]
  B09["B09 plugin with nothing to forward rejected"]
  B10["B10 version printed"]
  B11["B11 bare launcher help"]
  B12["B12 missing profile rejected"]
  B13["B13 repeated profile rejected"]
  B14["B14 empty option value rejected"]
  B15["B15 reserved desktop rejected"]
  B16["B16 desktop plugins for the installed carrier"]

  E0 --> P18
  P18 -- "yes" --> P19
  P18 -- "no, run in place" --> E1
  P19 -- "yes, already canonical" --> E1
  P19 -- "no, 8.3 spelling" --> B17

  E1 --> P0v
  P0v -- "yes" --> B10
  P0v -- "no" --> P0r
  P0r -- "yes" --> B13
  P0r -- "no" --> P1
  P1 -- "yes" --> P2
  P2 -- "yes" --> B09
  P2 -- "no" --> P3
  P3 -- "yes" --> P4
  P4 -- "yes" --> B15
  P4 -- "no" --> B08
  P3 -- "no" --> B16
  P1 -- "no" --> P5
  P5 -- "yes" --> P6
  P6 -- "yes" --> B11
  P6 -- "no" --> B12
  P5 -- "no" --> P6e
  P6e -- "yes" --> B14
  P6e -- "no" --> P7
  P7 -- "yes" --> B14
  P7 -- "no" --> P8
  P8 -- "yes" --> B15
  P8 -- "no" --> P9
  P9 -- "yes" --> B01
  P9 -- "no" --> P10
  P10 -- "yes" --> B05
  P10 -- "no" --> P11
  P11 -- "yes" --> B06
  P11 -- "no" --> P12
  P12 -- "yes" --> B04
  P12 -- "no" --> P13
  P13 -- "yes" --> B07
  P13 -- "no" --> P14
  P14 -- "yes" --> B03
  P14 -- "no" --> B02
```

```mermaid
flowchart TD
  E2(["dsh name, optional --from-default-profile template"])
  P20{"fromDefaultProfile !== undefined<br/>vendor/dsh-harness/apps/cli/src/profile-boot.ts:195"}
  P21{"template === undefined<br/>vendor/dsh-harness/apps/cli/src/profile-boot.ts:117"}
  P22{"a shipped name matches the target<br/>vendor/dsh-harness/apps/cli/src/profile-boot.ts:125"}
  P23{"existsSync(dir) after a failed move<br/>vendor/dsh-harness/apps/cli/src/profile-boot.ts:149"}
  P24{"catch (restoreError)<br/>vendor/dsh-harness/apps/cli/src/profile-boot.ts:157"}
  P25{"resolvedProfile?.profile supplied<br/>vendor/dsh-harness/apps/cli/src/profile-boot.ts:230"}
  P26{"existsSync(join(dir, package.json))<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:733"}
  P27{"template === undefined<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:735"}
  P25b{"rmSync(staging) threw<br/>vendor/dsh-harness/apps/cli/src/profile-boot.ts:173"}

  B18["B18 profile reset before boot"]
  B19["B19 unknown reset template"]
  B20["B20 shipped name as reset target"]
  B21["B21 concurrent reset"]
  B22["B22 failed move and failed restore"]
  B23["B23 staging cleanup failure"]
  B24["B24 application-owned profile"]
  B25["B25 shipped template auto-init"]
  B26["B26 unknown profile"]

  E2 --> P20
  P20 -- "yes" --> P21
  P20 -- "no" --> P25
  P21 -- "yes" --> B19
  P21 -- "no" --> P22
  P22 -- "yes" --> B20
  P22 -- "no" --> P23
  P23 -- "yes" --> B21
  P23 -- "no" --> P24
  P24 -- "yes" --> B22
  P24 -- "no" --> P25b
  P25b -- "yes" --> B23
  P25b -- "no" --> B18
  P25 -- "yes" --> B24
  P25 -- "no" --> P26
  P26 -- "no" --> P27
  P27 -- "yes" --> B26
  P27 -- "no" --> B25
  P26 -- "yes, profile exists" --> E3

  P28{"error instanceof StartupError<br/>vendor/dsh-harness/apps/cli/src/bin.ts:44"}
  P29{"the diagnostics file was written<br/>vendor/dsh-harness/apps/cli/src/startup-diagnostics.ts:63"}
  B27["B27 startup failure, report saved, exit 1"]
  B28["B28 diagnostics file unwritable"]

  E3(["boot outcome"])
  E3 --> P28
  P28 -- "yes" --> P29
  P29 -- "yes" --> B27
  P29 -- "no" --> B28

  E4(["SIGTERM or SIGINT while a profile is mounted"])
  P30{"pending !== undefined, so a drain is already running<br/>vendor/dsh-harness/apps/cli/src/process-shutdown.ts:70"}
  P31{"the signal is SIGTERM<br/>vendor/dsh-harness/apps/cli/src/profile-boot.ts:320"}
  P32{"disposal settled within 5000 ms<br/>vendor/dsh-harness/apps/cli/src/process-shutdown.ts:54"}
  B29["B29 SIGTERM, graceful exit 0"]
  B30["B30 SIGINT, graceful exit 130"]
  B31["B31 second signal, immediate exit"]
  B32["B32 grace expiry, forced exit"]

  E4 --> P30
  P30 -- "yes" --> B31
  P30 -- "no" --> P31
  P31 -- "yes" --> P32
  P32 -- "yes" --> B29
  P32 -- "no" --> B32
  P31 -- "no" --> P33
  P33{"disposal settled within 5000 ms<br/>vendor/dsh-harness/apps/cli/src/process-shutdown.ts:54"}
  P33 -- "yes" --> B30
  P33 -- "no" --> B32
```

```mermaid
flowchart TD
  E5(["dsh plugin --profile name, then pnpm args"])
  P40{"profile === 'desktop'<br/>vendor/dsh-harness/apps/cli/src/plugin.ts:72"}
  P41{"existsSync(join(dir, package.json))<br/>vendor/dsh-harness/apps/cli/src/plugin.ts:12"}
  P42{"command is not allow-version, revoke-version, or version-exemptions<br/>vendor/dsh-harness/apps/cli/src/plugin.ts:20"}
  P43{"an exemption argument is invalid<br/>vendor/dsh-harness/apps/cli/src/plugin.ts:31"}
  P44{"!existsSync(join(dir, package.json))<br/>vendor/dsh-harness/apps/cli/src/plugin.ts:48"}
  P45{"request === undefined<br/>vendor/dsh-harness/apps/cli/src/plugin.ts:49"}
  P46{"command === 'allow-version'<br/>vendor/dsh-harness/apps/cli/src/plugin.ts:54"}
  P47{"the exemption store rejects the pair<br/>vendor/dsh-harness/apps/cli/src/plugin.ts:59"}
  P48{"result.exitCode === 127<br/>vendor/dsh-harness/apps/cli/src/plugin.ts:99"}
  P49{"result.exitCode !== 0<br/>vendor/dsh-harness/apps/cli/src/plugin.ts:103"}
  P50{"args match the git spec pattern<br/>vendor/dsh-harness/apps/cli/src/plugin.ts:104"}
  P51{"result.incompatible is non-empty<br/>vendor/dsh-harness/apps/cli/src/plugin.ts:100"}

  B33["B33 desktop profile never initialised"]
  B34["B34 exemption subcommands versus pnpm"]
  B35["B35 exemptions listed"]
  B36["B36 exemption granted"]
  B37["B37 exemption revoked"]
  B38["B38 invalid exemption arguments"]
  B39["B39 exemption command failed"]
  B40["B40 missing profile initialised first"]
  B41["B41 pnpm forward, success"]
  B42["B42 pnpm missing"]
  B43["B43 pnpm failure"]
  B44["B44 incompatible plugin hint"]
  B45["B45 git-hosted spec hint"]

  E5 --> P40
  P40 -- "yes" --> P41
  P41 -- "no" --> B33
  P41 -- "yes" --> P42
  P40 -- "no" --> P42
  P42 -- "yes, pnpm" --> P48
  P42 -- "no, a DSH-owned command" --> B34
  B34 -- "in-process handler" --> P43
  P43 -- "yes" --> B38
  P43 -- "no" --> P47
  P47 -- "yes" --> B39
  P47 -- "no" --> P44
  P44 -- "yes" --> B40
  P44 -- "no" --> P45
  P45 -- "yes" --> B35
  P45 -- "no" --> P46
  P46 -- "yes" --> B36
  P46 -- "no" --> B37
  P48 -- "yes" --> B42
  P48 -- "no" --> P49
  P49 -- "yes" --> P50
  P50 -- "yes" --> B45
  P50 -- "no" --> B43
  P49 -- "no" --> P51
  P51 -- "yes" --> B44
  P51 -- "no" --> B41
```

```mermaid
flowchart TD
  E6(["dsh --dump-config or --dump-default-config"])
  P60{"!defaultOnly<br/>vendor/dsh-harness/apps/cli/src/dump-config.ts:60"}
  P61{"existsSync(loaded.patchPath)<br/>vendor/dsh-harness/apps/cli/src/dump-config.ts:61"}
  P62{"homePatches !== undefined<br/>vendor/dsh-harness/apps/cli/src/dump-config.ts:66"}
  B46["B46 full layer stack printed"]
  B47["B47 profile patch layer omitted"]
  B48["B48 home patch layer omitted"]
  B49["B49 default dump reads no user layers"]

  E6 --> P60
  P60 -- "yes" --> P61
  P61 -- "yes" --> P62
  P62 -- "yes" --> B46
  P62 -- "no" --> B48
  P61 -- "no" --> B47
  P60 -- "no" --> B49

  E7(["dsh --dump-config-schema"])
  P63{"!dump['x-cordis'].complete<br/>vendor/dsh-harness/apps/cli/src/dump-config-schema.ts:47"}
  P64{"dump['x-cordis'].diagnostics is non-empty<br/>vendor/dsh-harness/apps/cli/src/dump-config-schema.ts:43"}
  B50["B50 complete schema, exit 0"]
  B51["B51 incomplete schema, exit 1"]
  B52["B52 schema diagnostics on stderr"]

  E7 --> P63
  P63 -- "yes" --> B51
  P63 -- "no" --> B50
  E7 --> P64
  P64 -- "yes" --> B52
```

## Invariants and traps

- Launcher flags end at the first token the parser does not recognise; everything from there is handed to the booted profile verbatim through `ctx.cmdlineArgs` (`.passThroughOptions()` at `vendor/dsh-harness/apps/cli/src/args.ts:165`, `provideCmdline(hostCtx, ...)` at `vendor/dsh-harness/apps/cli/src/profile-boot.ts:347`). A launcher flag written after that boundary is silently an app argument, so `--patch` must precede the app's first flag.
- `parseDshArgs` never returns on a parser error: `.exitOverride()` plus the catch at `vendor/dsh-harness/apps/cli/src/args.ts:211` turn every `program.error(...)` and commander validation failure into `process.exit(1)`; help and version exit 0. No caller can observe or recover from a partial parse.
- `--patch` is a repeatable single-value option (`collect` at `vendor/dsh-harness/apps/cli/src/args.ts:76`) precisely because a variadic option would swallow the app's arguments.
- The `switch (invocation.mode)` at `vendor/dsh-harness/apps/cli/src/bin.ts:31` is exhaustive and ends in `invocation satisfies never` + a throw (`:70`–`:72`); a new `DshInvocation` variant fails typecheck instead of falling through.
- The profile root `cordis.yml` is rewritten on every load (`vendor/dsh-harness/apps/cli/src/profile-boot.ts:198`, and `:231` for an application-owned profile) because the Loader's tree write-back can bake composed rows into it, which would duplicate every bundle insert on the next boot. The file exists only to anchor the include root's `baseUrl`.
- `--from-default-profile` copies only the template's bundle list (`vendor/dsh-harness/apps/cli/src/profile-boot.ts:136`): no dependencies, no user patch, no inheritance metadata. The staged new directory is moved into place before the previous target is deleted.
- Patch precedence is fixed and mirrored by both dumps: bundle layers in `dsh.profile.bundles` order, the profile's `cordis.patch.yml`, `$DSH_HOME/cordis.patch.yml`, then `--patch` in argv order; later layers win per row and a patch replaces a row's whole `config` value rather than deep-merging it (`vendor/dsh-harness/apps/cli/src/profile-boot.ts:212`, `vendor/dsh-harness/apps/cli/src/dump-config.ts:56`).
- `desktop` is reserved for boot and all dumps for every carrier (`vendor/dsh-harness/apps/cli/src/args.ts:183`); only the `plugin` path widens for `manageDesktopProfile` (`:199`), and it normalises `Desktop`/`DESKTOP` to `desktop` (`:201`).
- Every profile `package.json` write serialises on one file lock with `waitMs: 120000` (`vendor/dsh-harness/apps/cli/src/plugin.ts:46`, `:94`); `dsh plugin` and the in-process plugin manager share it.
- `-V/--version` and the startup report both use `getDshRuntimeVersion()`, the `@deepseek-ai/dsh-app-boot` package version rather than `apps/cli`'s own (`vendor/dsh-harness/apps/cli/src/bin.ts:27`).
- The first signal starts a bounded graceful drain and the second forces exit with *its own* code: a SIGTERM followed by Ctrl-C exits 130, not 0 (`vendor/dsh-harness/apps/cli/src/profile-boot.ts:320`, `vendor/dsh-harness/apps/cli/src/process-shutdown.ts:70`). The `exit` service handed to apps uses `shutdown()`, which sets `process.exitCode` instead of forcing exit.
- The proxy is installed from the frozen launch-environment snapshot before any plugin mounts (`vendor/dsh-harness/apps/cli/src/profile-boot.ts:289`); `NODE_USE_ENV_PROXY` cannot substitute because Node samples the environment at process start.
- Schema collection redirects `process.stdout.write` to stderr only for the duration of generation and restores it in `finally` (`vendor/dsh-harness/apps/cli/src/dump-config-schema.ts:36`); a plugin's direct file-descriptor write is not intercepted.
- Startup reports request modes `0700`/`0600` and the path is printed only after the write succeeds (`vendor/dsh-harness/apps/cli/src/startup-diagnostics.ts:61`). Raw plugin errors are not redacted.
- `package.json`'s `bin` is `lib/bin.js`, built from `src/installed-bin.ts`, not from `src/bin.ts` (`entry` in `vendor/dsh-harness/apps/cli/tsdown.config.ts:8`); `./profile-boot` is the Desktop host's entry. Editing `src/bin.ts` changes the source launcher and the built bundle only through `installed-bin.ts`'s re-export.
- `docs/cli-help.md` is generated from this parser (`pnpm run gen-cli-help`) and `pnpm run verify-cli-help` gates its freshness (`vendor/dsh-harness/apps/cli/reference/README.md:7`), so changing help, usage, or option text requires regenerating that file.

## Verify

```
pnpm vitest run apps/cli/tests/args.spec.ts
pnpm vitest run apps/cli/tests
pnpm run test:expected -- apps/cli
pnpm run build && node apps/cli/lib/bin.js --profile web --dump-default-config
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/profiles/*`, `tests/fixtures/*`, and `config/examples/*` are fixtures and overlays consumed by the suites above, not packages with their own entry points.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/apps/cli`
<!-- study:end -->
