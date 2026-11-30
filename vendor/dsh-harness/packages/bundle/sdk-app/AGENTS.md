# @deepseek-ai/dsh-sdk-app

<!-- study:begin -->
## Scope

This package is the `sdk` `dsh` profile's application shell: the function plugin that accepts one stdio SDK invocation and the bundle patch that composes that profile over `dsh-base`. A caller gets a process that parses its own zero-option command line, publishes `sdkAppStartup` only for an accepted invocation so the `sdk-jsonrpc-server` row can claim stdin/stdout, and binds stdin EOF to the launcher's bounded exit; `--help` prints the command grammar named after the configured profile and exits without starting a transport. It introduces no tool and no model-visible text of its own — the patch selects which SDK profile rows are mounted and how the Office/workspace-runtime rows are configured.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Exported function plugin `apply` (package root `.` → `lib/index.js`) | `dsh --profile sdk` — the launcher publishes `cmdlineArgs`, then the `sdk-app-startup` row mounts this plugin | `vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:55` |
| Service registration `sdkAppStartup` | `inject: [sdkAppStartup, loader]` on the `sdk-jsonrpc-server` row; `ctx.get('sdkAppStartup')` | `vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:20` |
| Bundle patch `cordis.patch.yml` | `dsh --profile sdk` — the Loader composes `dsh.bundle.patch` over `dsh-base` | `vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:1` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | configured profile name in help | `-h`/`--help` prints `Usage: dsh --profile {profile}` and the example line with the configured name | `config.profile ?? 'sdk'` — left arm: `config.profile` is defined; the mounting row supplies it (`profile: sdk` at `vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:15`) | `vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:56` | the `sdk-minimal` bundle mounts the provider with `{profile: 'sdk-minimal'}` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:9`), so its help prints `Usage: dsh --profile sdk-minimal` | shares the `profile` key with `B02`; the grammar is built once per invocation by `sdkCommand` (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:38`) |
| `B02` | default profile name `sdk` | help prints `Usage: dsh --profile sdk` | `config.profile ?? 'sdk'` — right arm: `config.profile` is nullish; through the Loader the schema default `profile: z.string().default('sdk')` (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:30`) fills it first, so the `??` fires only for a direct `apply(ctx)` call | `vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:56` | `dsh sdk --help` → stdout contains `Usage: dsh --profile sdk`, exit 0, empty stderr (`vendor/dsh-harness/apps/cli/tests/built-bin.e2e.ts:408`); direct call `apply(ctx, {})` (`vendor/dsh-harness/packages/bundle/sdk-app/tests/startup.spec.ts:50`) | default; both defaults must stay `sdk` (see Invariants) |
| `B03` | accepted invocation publishes startup and binds EOF | `ctx.get('sdkAppStartup')` is `{ accepted: true }`; the hard-injecting `sdk-jsonrpc-server` row activates and serves JSON-RPC over stdio; a later stdin `end` requests exit 0 through the launcher | default: `program.parse(args.get(), { from: 'user' })` returns without a commander error (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:178`) and the action registered at `vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:57` runs; the program declares only `-h, --help` (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:42`) and no arguments, so every other invocation takes this arm | `vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:57` | `dsh --profile sdk` then close stdin: the service is published and `exits == [0]` (`vendor/dsh-harness/packages/bundle/sdk-app/tests/startup.spec.ts:49-54`) | default; the rejecting arm (help, version, unknown argument, action `program.error`) is `cross: @deepseek-ai/dsh-cmdline` B06 — the action never runs, so no service and no stdin binding; not duplicated here |
| `B04` | max-token termination accepted | the SDK JSON-RPC server reports token-limited turn/subagent completion as a successful result | `process.env.DSH_MAX_TOKENS_AS_SUCCESS === undefined ? true : JSON.parse(process.env.DSH_MAX_TOKENS_AS_SUCCESS)` — the `=== undefined` arm yields `true` | `vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:21` | `dsh --profile sdk` with `DSH_MAX_TOKENS_AS_SUCCESS` unset | default; `cross: @deepseek-ai/dsh-sdk-jsonrpc-server` interprets the value, and its own `Config` default is `false` (`vendor/dsh-harness/packages/sdk/server/src/index.ts:36`) |
| `B05` | max-token termination per env value | JSON `true` keeps the accepted mapping; JSON `false` reports token-limited completion as an error | same expression — the `JSON.parse(process.env.DSH_MAX_TOKENS_AS_SUCCESS)` arm | `vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:21` | `DSH_MAX_TOKENS_AS_SUCCESS=false dsh --profile sdk` → a max-token completion is an error | `cross: @deepseek-ai/dsh-sdk-jsonrpc-server`; a value that is not JSON fails the row's config evaluation, and `@deepseek-ai/dsh-app-boot` leaves the `sdk-jsonrpc-server` row inactive with a warning (`vendor/dsh-harness/packages/boot/app-boot/tests/app-boot.spec.ts:1181-1189`) |
| `B06` | workspace-dependencies row disabled | the model has no `load_workspace_dependencies` tool; Python package work needs `pnpm` on `PATH` | `!process.env.DSH_PRIMARY_RUNTIME` — true arm: the variable is unset or empty | `vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:47` | `dsh --profile sdk` with `DSH_PRIMARY_RUNTIME` unset | default; `cross: @deepseek-ai/dsh-tool-workspace-dependencies` owns the tool; same key as `B07`-`B09` |
| `B07` | workspace-dependencies row enabled | the row loads with `source` resolved from the env path, and the tool is registered | `!process.env.DSH_PRIMARY_RUNTIME` — false arm: the variable is non-empty | `vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:47` | `DSH_PRIMARY_RUNTIME=/opt/dsh-runtime dsh --profile sdk` | `cross: @deepseek-ai/dsh-tool-workspace-dependencies`; the `?? ''` inside `source` (`vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:49`) only feeds the disabled arm |
| `B08` | skills use the workspace runtime's Python | `skill-office` receives `pythonEnvironment: 'workspace-dependencies'`, so the Office skills point the model at the bundled Python environment | `process.env.DSH_PRIMARY_RUNTIME ? 'workspace-dependencies' : 'user'` — true arm: the variable is non-empty | `vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:54` | `DSH_PRIMARY_RUNTIME=/opt/dsh-runtime dsh --profile sdk` | `cross: @deepseek-ai/dsh-skill-office` renders the environment in the skill catalog; same key as `B06`/`B07` |
| `B09` | skills use the user's Python | `skill-office` receives `pythonEnvironment: 'user'`; the skills direct the model to the user's existing Python | `process.env.DSH_PRIMARY_RUNTIME ? 'workspace-dependencies' : 'user'` — false arm: the variable is unset or empty | `vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:54` | `dsh --profile sdk` with `DSH_PRIMARY_RUNTIME` unset | default; `cross: @deepseek-ai/dsh-skill-office` |

Excluded, because they decide nothing this unit's caller can tell apart:

- **Help, version, and grammar rejection** — `cross: @deepseek-ai/dsh-cmdline` B06; the predicate is `if (!isCommanderError(error)) throw error` at `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:183`. This unit contributes only the declared option (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:42`) and the delegate call (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:61`); the observable consequence here is "the `B03` action never runs", already noted on `B03`.
- **Launcher missing `appExit`/`appReady`** — `cross: @deepseek-ai/dsh-cmdline` B08; `exitOnStdinEnd` throws at `vendor/dsh-harness/packages/boot/cmdline/src/index.ts:126`. In this unit it shows only as "no `sdkAppStartup` published because the throw precedes `ctx.provide`", which is the ordering invariant below.
- **EOF → exit 0** — `cross: @deepseek-ai/dsh-cmdline` B09/B10, bound by the call at `vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:58`; the launcher owns the readiness commit (`vendor/dsh-harness/apps/cli/src/profile-boot.ts:357`), so the exit is deferred and the SDK server's own `shutdown` handling stays authoritative.
- **Unconditional patch rows** — `personaPrefix` (`vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:3-7`), `session-title-llm` disabled (`vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:8-9`), `hmr` disabled (`vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:23-24`), `tool-plugin-manager` re-enabled (`vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:26-27`), and the tool/context inserts (`vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:35-87`): one arm, no predicate, so no caller observes a selection; their consequences are in Invariants.
- **Computations inside a row** — `dshHomePath('office-kit', 'outputs')` (`vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:39`) and the `?? ''` in `source` (`vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:49`): defaults of rows whose selection is already `B07` or unconditional, with no alternative arm.
- **Data and identity exports** — `locale/*.json` metadata such as `locale/en.json:2-5`, the `./src/*` and `./package.json` export paths (`vendor/dsh-harness/packages/bundle/sdk-app/package.json:16-25`), `README.md`, `README.i18n.yaml`, `tsconfig.json`: data, docs, and packaging, no branch.
- **Declarations** — `name` (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:14`), `inject` (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:17`), and the `Config` interface/schema (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:23-31`): they make `B01`-`B03` reachable and branch nowhere themselves.

## Selection paths

The exported plugin's two invocations are drawn together: the plain invocation is the transport arm, the `--help` invocation only renders the profile name.

```mermaid
flowchart TD
  E1(["dsh --profile &lt;p&gt; --help"])
  E2(["dsh --profile &lt;p&gt;"])
  P1{"config.profile ?? 'sdk'<br/>vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:56"}
  B01["B01 help names the configured profile"]
  B02["B02 help names the default sdk"]
  B03["B03 publish sdkAppStartup and bind stdin EOF (default)"]
  E1 --> P1
  P1 -- "left: config.profile defined" --> B01
  P1 -- "right: nullish" --> B02
  E2 -- "no -h/--help, parse accepted" --> B03
```

The bundle patch's three environment selections, read independently by the Loader while composing the profile:

```mermaid
flowchart TD
  E3(["dsh --profile sdk: Loader composes cordis.patch.yml"])
  P2{"process.env.DSH_MAX_TOKENS_AS_SUCCESS === undefined ? true : JSON.parse(...)<br/>vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:21"}
  P3{"!process.env.DSH_PRIMARY_RUNTIME<br/>vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:47"}
  P4{"process.env.DSH_PRIMARY_RUNTIME ? 'workspace-dependencies' : 'user'<br/>vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:54"}
  B04["B04 max-token termination accepted (default)"]
  B05["B05 max-token termination per env value"]
  B06["B06 load_workspace_dependencies absent (default)"]
  B07["B07 load_workspace_dependencies present"]
  B08["B08 skill Python = workspace-dependencies"]
  B09["B09 skill Python = user (default)"]
  E3 --> P2
  P2 -- "unset" --> B04
  P2 -- "set: JSON value" --> B05
  E3 --> P3
  P3 -- "true: unset or empty" --> B06
  P3 -- "false: non-empty" --> B07
  E3 --> P4
  P4 -- "workspace-dependencies" --> B08
  P4 -- "user" --> B09
```

## Invariants and traps

- **Bind before publish.** `exitOnStdinEnd(ctx, 'sdk-app.stdin')` (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:58`) runs before `ctx.provide(SDK_APP_STARTUP_SERVICE, { accepted: true })` (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:59`); a launcher without `appExit`/`appReady` throws at the first call, so the `sdk-jsonrpc-server` row stays pending instead of serving a runtime that could never exit on EOF. Swapping the two lines is not a cosmetic edit — enforced by statement order.
- **The service name is a wire between two files.** `SDK_APP_STARTUP_SERVICE = 'sdkAppStartup'` (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:20`) must equal the `inject` list `[sdkAppStartup, loader]` of the `sdk-jsonrpc-server` row (`vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:19`); the bundle test asserts that list (`vendor/dsh-harness/packages/bundle/sdk-app/tests/sdk-app.spec.ts:31`). A rename on either side leaves the row pending, not an error at load.
- **Two `profile` defaults must agree.** Schema `profile: z.string().default('sdk')` (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:30`) and API fallback `config.profile ?? 'sdk'` (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:56`): through the Loader only the schema default is reachable, while a direct `apply(ctx)` reaches the `??` (`vendor/dsh-harness/packages/bundle/sdk-app/tests/startup.spec.ts:50` and `vendor/dsh-harness/packages/bundle/sdk-app/tests/startup.spec.ts:67`). Changing one changes help on only one path.
- **The patch inverts the server's own default.** `maxTokensAsSuccess` defaults to `true` here (`vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:21`) while `@deepseek-ai/dsh-sdk-jsonrpc-server` declares `Schema.boolean().default(false)` (`vendor/dsh-harness/packages/sdk/server/src/index.ts:36`); a profile that mounts the server without this patch reports token-limited completion as an error.
- **Composition is restart-only.** `hmr` disabled (`vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:23-24`) and `session-title-llm` disabled (`vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:8-9`) are literal YAML rows, so saved plugin changes report `restart-required` and one stdio connection never observes a replaced server. A user patch can re-enable either — not enforced.
- **Stdout purity is by convention.** This unit writes no stdout; help and errors go through the output configured by `parseCmdline` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:216-219`), and the patch comment reserves stdout for JSON-RPC frames (`vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:1`). An arbitrary inserted plugin can still write there — not enforced.
- **`inject = ['cmdlineArgs']`** (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:17`) means the plugin does not apply until the launcher publishes the argument snapshot (`vendor/dsh-harness/apps/cli/src/profile-boot.ts:347`); reading `process.argv` here instead would break every embedding host that supplies its own arguments.

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/bundle/sdk-app/tests/startup.spec.ts packages/bundle/sdk-app/tests/sdk-app.spec.ts
pnpm dsh --profile sdk --help        # prints help, exit 0, claims no stdin/stdout
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; `src/` holds only `index.ts`, `locale/` is data, and no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/bundle/sdk-app`
<!-- study:end -->
