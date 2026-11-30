# @deepseek-ai/dsh-acp-app

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-acp-app` is the automation-only ACP profile bundle. Its callers are the `dsh` launcher, which applies the bundle patch as a profile layer over `dsh-base`, and the `dsh-acp` bridge row, which waits for this package's startup service. What a user gets from `dsh --profile acp` is a stdio process whose stdout carries only newline-delimited ACP v1 JSON-RPC frames: a zero-option command provider parses the invocation and, only when the invocation is accepted, binds stdin EOF to the launcher's bounded shutdown and publishes `acpAppStartup` (`vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:43-46`); the bridge row injects that service, mounts `@deepseek-ai/dsh-acp` with `provider: deepseek-official` and `model: deepseek-v4-flash`, and serves the client (`vendor/dsh-harness/packages/bundle/acp-app/cordis.patch.yml:15-20`). The same patch sets the coding-agent persona `You are a coding agent powered by the {{model}} model.`, disables model-generated session titles, and disables the `hmr` reload row (`vendor/dsh-harness/packages/bundle/acp-app/cordis.patch.yml:3-23`). The package is not a bin: its runtime exports are the plugin entry (`name`, `inject`, `ACP_APP_STARTUP_SERVICE`, `apply`) and the `./cordis.patch.yml` profile layer (`vendor/dsh-harness/packages/bundle/acp-app/package.json:16-25`, `vendor/dsh-harness/packages/bundle/acp-app/package.json:36-40`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin row `acp-app-startup` (function plugin `apply`) | `dsh --profile acp [args]` — the row is inserted by this bundle's patch (`vendor/dsh-harness/packages/bundle/acp-app/cordis.patch.yml:12-13`) and mounted by the Loader, which also applies the patch (`vendor/dsh-harness/packages/bundle/acp-app/package.json:38`) | `vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:41` |

The bundle patch itself is configuration, not an invocation: the launcher applies it over `dsh-base` by row id, last write winning per row (`vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:1-10`). It therefore has no branch row of its own; the arms its rows fix, and the way another layer can move them, are recorded under Invariants and traps.

## Branches

This unit declares no `if`, `match`, or default-valued config read. The only two predicates on its public path are the commander grammar it declares and the loader's service-availability gate, so each trigger below quotes the deciding line verbatim and names the arm; `cross:` names the member that owns the shared machinery.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | accepted invocation (default) | `acpAppStartup` is published; the `acp` row's injected service now exists, so `dsh-acp` mounts and answers the client over stdio; a later stdin EOF requests the launcher's bounded `exit(0)` | default: no argument is `-h`/`--help` (the only declared option, `vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:29`) and no argument is rejected, so `program.parse(args.get(), { from: 'user' })` returns and the action registered at `vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:43` runs | `vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:43` | `dsh --profile acp` with nothing after the profile flag: `ctx.get('acpAppStartup')` equals `{ accepted: true }` and `stdin.end()` yields `exits == [0]` (`vendor/dsh-harness/packages/bundle/acp-app/tests/startup.spec.ts:49-55`) | default; `cross: dsh-cmdline` owns the `program.parse` success arm (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:178`) and the EOF-to-`exit(0)` binding (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:133-144`); if `exitOnStdinEnd` throws (launcher without `appExit`/`appReady`, cmdline `B08`), the publish at `vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:45` never runs and the bridge stays inactive |
| `B02` | help | `Usage: dsh --profile acp [options]`, the description, and the `Example:` block are written to stdout, `exit(0)` is requested, and the action never runs: no `acpAppStartup`, the `acp` row never mounts, no transport claims stdin | `helpOption('-h, --help', 'show this help')` (`vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:29`) matches `-h` or `--help`; commander raises `commander.helpDisplayed` and `dsh-cmdline`'s `if (!isCommanderError(error)) throw error` false arm requests `exit(error.exitCode)` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:183-184`) | `vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:29` | `dsh --profile acp --help` prints `dsh --profile acp`, leaves `ctx.get('acpAppStartup')` undefined, requests `exit(0)`, and a later `stdin.end()` adds no exit (`vendor/dsh-harness/packages/bundle/acp-app/tests/startup.spec.ts:57-64`; documented text at `vendor/dsh-harness/docs/cli-help.md:85-98`) | `cross: dsh-cmdline` `B06` owns the commander-error-to-exit mapping and `cross: commander` supplies the error; this row is the app-level consequence (which text, no service, stdin unbound) |
| `B03` | rejected option | commander writes its message to stderr and `exit(1)` is requested; no action runs, so `acpAppStartup` is never published and no bridge mounts | no match in the only declared option `helpOption('-h, --help', 'show this help')` (`vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:29`): `acpCommand` adds no `.option(...)`, so a `-`-prefixed argument such as `--bogus` is an unknown option and `dsh-cmdline` exits with `error.exitCode` (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:183-184`) | `vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:29` | `dsh --profile acp --bogus` prints an error, exits 1, and leaves `ctx.get('acpAppStartup')` undefined (grammar-rejection path shaped as in `vendor/dsh-harness/apps/plugin-market-generator/tests/cli.spec.ts:57`) | `cross: dsh-cmdline` `B06` owns the exit mapping and `cross: commander` the message; the app's own decision is the empty option list, so every option except `-h`/`--help` is unknown once it reaches the app (launcher flags are consumed before that, `vendor/dsh-harness/apps/cli/src/args.ts:162-166`) |

Excluded, because they decide nothing a caller of this unit can tell apart:

- `export const inject = ['cmdlineArgs']` (`vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:16`) — a loader prerequisite the launcher satisfies before any tree entry mounts (`vendor/dsh-harness/apps/cli/src/profile-boot.ts:347-352`); `cross: dsh-cmdline` owns `cmdlineArgs`, and no argument of this unit selects an alternative arm.
- `export const name = 'acp-app-startup'` (`vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:13`) — plugin identity used for loader and effect-log naming, not a decision.
- The `{ accepted: true }` payload (`vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:45`) — the bridge requires the service by name only (`vendor/dsh-harness/packages/bundle/acp-app/cordis.patch.yml:17`), so no consumer reads a field of this object.
- `exitOnStdinEnd`'s own predicates (`vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:44` call site) — `cross: dsh-cmdline` `B08`-`B11` own missing-launcher, duplicate-EOF, post-disposal, and already-ended branches.
- The `cordis.patch.yml` row values — `personaPrefix` (`vendor/dsh-harness/packages/bundle/acp-app/cordis.patch.yml:3-6`), `disabled: true` on `session-title-llm` (`vendor/dsh-harness/packages/bundle/acp-app/cordis.patch.yml:8-9`) and on `hmr` (`vendor/dsh-harness/packages/bundle/acp-app/cordis.patch.yml:22-23`), and the `acp` row's `provider`/`model` (`vendor/dsh-harness/packages/bundle/acp-app/cordis.patch.yml:18-20`) — are constants this layer writes; which layer's value wins is the launcher's row merge (`cross: apps/cli`), and their observable effects are listed under Invariants and traps.
- `locale/en.json` and its seven siblings — plugin-market display text (`meta.title`, `meta.description`) read by `vendor/dsh-harness/packages/boot/app-boot/src/package-meta.ts:159-179`; nothing in the profile reads them at runtime.
- `tsconfig.json`, `README.md`, `README.zh.md`, `README.i18n.yaml` — build and documentation inputs, no runtime branch.

## Selection paths

```mermaid
flowchart TD
  E1(["dsh --profile acp [args]"])
  P1{"helpOption('-h, --help', 'show this help') matches?<br/>vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:29"}
  P2{"argument is an option the program declares?<br/>vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:26"}
  B01["B01 accepted (default): acpAppStartup published, bridge mounts"]
  B02["B02 help: usage and Example on stdout, exit 0, no acpAppStartup"]
  B03["B03 rejected option: message on stderr, exit 1, no acpAppStartup"]
  E1 --> P1
  P1 -- "yes" --> B02
  P1 -- "no" --> P2
  P2 -- "no, unknown option" --> B03
  P2 -- "yes; parse succeeds" --> B01
```

## Invariants and traps

- The service name is a bare string with no type link to its consumer: `ACP_APP_STARTUP_SERVICE = 'acpAppStartup'` (`vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:19`) must equal the patch's `inject: [acpAppStartup]` (`vendor/dsh-harness/packages/bundle/acp-app/cordis.patch.yml:17`). A required injection that never appears keeps the fiber inactive (`vendor/dsh-harness/docs/cordis-primer.md:11`), so a rename on one side leaves `dsh-acp` silently waiting with no peer — not enforced by any check.
- The row's `inject:` metadata is resolved *into* the plugin's own inject map, not in place of it (`vendor/dsh-harness/vendor/loader/src/index.ts:133`, `vendor/dsh-harness/vendor/cordis/src/registry.ts:71-86`); `dsh-acp` keeps requiring `agents`, `llm`, `sessionPersistence`, and `sessions` (`vendor/dsh-harness/packages/acp/acp/src/index.ts:61`). A profile patch that restates `inject` must repeat `acpAppStartup` (as `vendor/dsh-harness/apps/cli/tests/profiles/acp/tests/stdout.expected.e2e.ts:67` does) or the bridge stops waiting for this provider.
- Publish comes after the EOF binding on purpose: `exitOnStdinEnd` at `vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:44` can throw (missing `appExit`/`appReady`), while `ctx.provide` at `vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:45` is the publish. Reversing the two would publish a service whose dependent bridge mounts and then loses its provider row; the order is not enforced by a test.
- `ctx.provide` is a fiber-scoped effect owned by the `acp-app-startup` row (`vendor/dsh-harness/vendor/cordis/src/reflect.ts:291-326`): disposing the row retires `acpAppStartup` and unloads the dependent `acp` fiber. Any HMR reload of that row therefore replaces the bridge under a live stdio connection, which is why the bundle disables `hmr` (`vendor/dsh-harness/packages/bundle/acp-app/cordis.patch.yml:22-23`; `vendor/dsh-harness/packages/boot/hmr/README.md:27`).
- Keep the function-plugin export form: `name`, `inject`, and `apply` are named exports with no default export (`vendor/dsh-harness/packages/bundle/acp-app/src/index.ts:13-41`). A default export makes the Loader discard the namespace and drop `inject` (`vendor/dsh-harness/packages/AGENTS.md:5`; `vendor/dsh-harness/docs/postmortem/0001-acp-default-export-drops-inject.md:27-36`, `vendor/dsh-harness/docs/postmortem/0001-acp-default-export-drops-inject.md:54`).
- Stdout belongs to the protocol: this package writes nothing to stdout, and both help and errors go through `dsh-cmdline`'s stream seam (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:216-219`). An inserted plugin that prints would corrupt the JSON-RPC stream and the bundle cannot contain it (`vendor/dsh-harness/packages/bundle/acp-app/README.md:62`).
- The persona and model route are layer values, not code: a later profile layer replaces the whole row config (`vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:7-10`). The ACP snapshot profile does exactly that — `vendor/dsh-harness/apps/cli/tests/profiles/acp/cordis.yml:33-43` swaps both the `acp` config and the `system-prompt` persona, so the shipped persona string is readable only from the bundle patch, not from a running test profile.
- The app's grammar is reachable only because the launcher hands unknown tokens through: it disables its own help option and enables unknown options with pass-through (`vendor/dsh-harness/apps/cli/src/args.ts:162-166`), which is why `-h`, `--help`, and `--bogus` after the profile flag arrive as inner arguments (`vendor/dsh-harness/docs/cli-help.md:85`). A launcher flag spelled like an app flag would be consumed by the launcher instead, and `B02`/`B03` would never see it — not enforced.
- `ACP_APP_STARTUP_SERVICE` is a value export on a plugin entry, recorded as existing debt in `vendor/dsh-harness/scripts/plugin-entry-existing-exports.ts:10`; removing or renaming the export without removing that line fails `verify-plugin-entry-exports` (`vendor/dsh-harness/scripts/verify-plugin-entry-exports.ts:41`).
- A profile can drop the bridge without any error from this unit: the patch comment and README warn that a custom ACP profile which omits the `acp` row leaves the client with no peer (`vendor/dsh-harness/packages/bundle/acp-app/README.md:61`), and the `acp` row's `disabled`/`inject` state is the loader's, not this package's.
- Configuration changes need a restart: with `hmr` disabled in this layer, a patch edit applies on the next launch only (`vendor/dsh-harness/packages/boot/hmr/README.md:27`; `vendor/dsh-harness/packages/bundle/acp-app/README.md:63`). A later layer can re-enable it with `- id: hmr` / `disabled: false`, which reintroduces the live-replacement risk above.

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/bundle/acp-app/tests/startup.spec.ts packages/bundle/acp-app/tests/acp-app.spec.ts
pnpm run typecheck
```

Composition smoke, no API key needed (writes the app's own help and exits 0, starting no bridge):

```
pnpm dsh --profile acp --help
```

Real client behaviour (keyless, drives the shipped profile through the public ACP SDK): `pnpm exec vitest run apps/cli/tests/profiles/acp/tests/control-surface.e2e.ts`.

## Nested package roots

None — this directory is a leaf; `src/` holds only `index.ts`, and no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/bundle/acp-app`
<!-- study:end -->
