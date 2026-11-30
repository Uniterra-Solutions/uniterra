# @deepseek-ai/dsh-experimental-computer-use-cua-driver-mcp

<!-- study:begin -->
## Scope

This package is the installed-driver adapter for the computer-use seam: mounting it claims the single `ctx.computerUse` provider slot as `cua-driver-mcp` and spawns the Cua Driver executable as a stdio MCP child, so the model gets that driver's own tools under `mcp__cua-driver-mcp__<tool>` instead of a DSH-defined action catalog. Callers get no operation API here — they get a validated executable argv (`command`, `args`), a per-call timeout override, a reconnect override, a registration held until the child finishes closing, and a rejection when the executable, its initial discovery, or a competing provider fails. Everything protocol-level (tool schemas, image admission, reconnect loop, teardown) is delegated to `@deepseek-ai/dsh-mcp-client`; the exclusivity rule to `@deepseek-ai/dsh-computer-use`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin `apply` | `ctx.plugin(Provider, { command, args, toolCallTimeoutMs, reconnect })`, or a `cordis.yml` row named `@deepseek-ai/dsh-experimental-computer-use-cua-driver-mcp` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:52` |
| exported `Config` schema (validation surface) | `ctx.plugin(Provider, config)` / loader config validation before `apply` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:32` |
| delegated MCP tool surface | model tool call `mcp__cua-driver-mcp__screenshot` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:67` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default executable | the child is launched from `PATH` as `cua-driver`; if no such executable exists, activation fails with the MCP client's startup error | `z.string().pattern(/[^\s]/u).default('cua-driver')` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:33` | `- name: '@deepseek-ai/dsh-experimental-computer-use-cua-driver-mcp'` with no `config` | default |
| `B02` | blank command rejected | config validation rejects the mount before any child spawns; `providerName` stays `undefined` | `pattern(/[^\s]/u)` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:33` | `config: { command: '  ' }` (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/tests/lifecycle.spec.ts:120`) | whitespace-only and `''` share the arm |
| `B03` | default argv | the child receives exactly `['mcp']`, passed without a shell | `z.array(String).default(['mcp'])` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:34` | `config: {}` → child argv `['mcp']` | default; `--direct` on macOS arrives only by config |
| `B04` | per-call timeout | omitted: child tool calls are bounded at 60 000 ms; supplied: the value is forwarded unchanged and bounds every MCP call | `config.toolCallTimeoutMs === undefined ? {} : { toolCallTimeoutMs: config.toolCallTimeoutMs }` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:56` | `config: { toolCallTimeoutMs: 1234 }` vs `config: {}` (→ `60_000`) | cross: `dsh-mcp-client` owns the default (`vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:46`); omitted side is default |
| `B05` | non-positive timeout rejected | activation rejects before a driver is acquired; no `providerName`, no tools | `z.number().min(1)` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:35` | `config: { toolCallTimeoutMs: 0 }` | `1` is accepted, `0` is not |
| `B06` | invalid reconnect override rejected | activation rejects; no reconnect loop is created | `maxAttempts: z.number().min(1).step(1)` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:40` | `config: { reconnect: { maxAttempts: 0 } }` | sibling fields use the same `z.number().min(1)` bound |
| `B07` | reconnect policy hand-off | omitted: the MCP client default policy applies (enabled, 500 ms → 30 000 ms, 10 attempts); `enabled: false`: a lost child is never respawned and its tools stay gone | `reconnect: config.reconnect,` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:57` | `config: { reconnect: { enabled: false } }` | cross: `dsh-mcp-client` `ReconnectSchema` supplies defaults (`vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:151-156`); boundary row, the loop is not here |
| `B08` | startup failure rolls back | the loader entry ends `FAILED`, `providerName` returns `undefined`, the namespace has no tools, and the child process is gone | `failOnStartupError: true,` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:60` | driver exits before `initialize` (`.../tests/installed-driver.e2e.ts` is the success counterpart; `.../tests/lifecycle.spec.ts:97-116` the failure) | cross: `dsh-mcp-client` decides at `vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:260`; here `true` is a constant, not a Config field |
| `B09` | reservation before spawn | `providerName` is already `cua-driver-mcp` while the driver is still starting, so a second provider — including a second instance of this package — rejects before a second child exists | `ctx.computerUse.register(ComputerUseProviderName('cua-driver-mcp'))` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:66` | `ctx.plugin(Provider, {})` twice while the first child is still starting (`.../tests/lifecycle.spec.ts:51-71`) | cross: the rejection text and the slot live in `dsh-computer-use` `B02`; the ordering is owned here |
| `B10` | release only after child teardown | during disposal `providerName` still answers `cua-driver-mcp` and a replacement rejects; after the child closes both the reservation and the tools are gone; a disconnect that is not a disposal keeps the reservation | `yield child.dispose` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:68` | dispose the loader entry (`.../tests/composition.spec.ts:160-165`) vs a `disconnect` tool call (`.../tests/composition.spec.ts:168-185`) | one effect makes teardown precede release; splitting it admits a second live driver |
| `B11` | activation waits for discovery | `apply` resolves only after the child's initial tool synchronization, so the caller's next step can already call the tools; a failed attempt rejects `apply` | `await child.await()` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:70` | `await ctx.plugin(Provider, {...}); ctx.tools.schemas()` is non-empty (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/tests/installed-driver.e2e.ts:43-46`) | default path of the plugin entry point |
| `B12` | inject gating | with no `computerUse` or no `tools` service in the composition the entry never activates; no child is spawned and no tools appear | `const inject = ['computerUse', 'tools']` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:17` | `cordis.yml` without a `@deepseek-ai/dsh-computer-use` row | Cordis inject semantics own the wait; this line owns the requirement |
| `B13` | fixed tool namespace | the model sees `mcp__cua-driver-mcp__<tool>`; no config key renames it, and a colliding `serverName` fails the child's own reservation | `serverName: 'cua-driver-mcp',` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:59` | tool call `mcp__cua-driver-mcp__screenshot` | not a Config field; `dsh-mcp-client` enforces name uniqueness |
| `B14` | stdio only | no configuration selects Streamable HTTP; the driver is always a spawned child process | `transport: 'stdio',` | `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:58` | any `cordis.yml` row — there is no `transport` key to set | not a Config field, so there is nothing to choose |

Excluded, because the caller cannot observe a difference: the `Config` schema object wrapping `reconnect` (`.../src/index.ts:36`, it adds no default or bound beyond the fields), the effect label `'computer-use-cua-driver-mcp.connection'` (`.../src/index.ts:69`, diagnostics only), and the `name` export `'experimental-computer-use-cua-driver-mcp'` (`.../src/index.ts:14`, it labels the loader entry and nothing else).

## Selection paths

```mermaid
flowchart TD
  E1(["cordis.yml row / ctx.plugin(Provider, config)"])
  P0{"const inject = ['computerUse', 'tools']<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:17"}
  B12["B12 inject gating"]
  X1(["entry stays inactive: no driver, no tools"])
  P1{"pattern(/[^\s]/u)<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:33"}
  B01["B01 default executable"]
  B02["B02 blank command rejected"]
  X2(["activation rejects; no child spawned"])
  P2{"z.array(String).default(['mcp'])<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:34"}
  B03["B03 default argv"]
  P3{"z.number().min(1)<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:35"}
  B05["B05 non-positive timeout rejected"]
  P4{"maxAttempts: z.number().min(1).step(1)<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:40"}
  B06["B06 invalid reconnect override rejected"]
  P5{"config.toolCallTimeoutMs === undefined ? {} : { toolCallTimeoutMs: config.toolCallTimeoutMs }<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:56"}
  B04["B04 per-call timeout"]
  P6{"reconnect: config.reconnect,<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:57"}
  B07["B07 reconnect policy hand-off"]
  P7{"failOnStartupError: true,<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:60"}
  B08["B08 startup failure rolls back"]
  P8{"ctx.computerUse.register(ComputerUseProviderName('cua-driver-mcp'))<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:66"}
  B09["B09 reservation before spawn"]
  P9{"yield child.dispose<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:68"}
  B10["B10 release only after child teardown"]
  P10{"await child.await()<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:70"}
  B11["B11 activation waits for discovery"]
  P11{"serverName: 'cua-driver-mcp',<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:59"}
  B13["B13 fixed tool namespace"]
  P12{"transport: 'stdio',<br/>vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:58"}
  B14["B14 stdio only"]
  E1 --> P0
  P0 -- "services absent" --> B12
  B12 --> X1
  P0 -- "both present" --> P1
  P1 -- "omitted" --> B01
  P1 -- "present, blank" --> B02
  B02 --> X2
  P1 -- "present, non-blank" --> P2
  B01 --> P2
  P2 -- "omitted" --> B03
  P2 -- "supplied" --> P3
  B03 --> P3
  P3 -- "below 1" --> B05
  B05 --> X2
  P3 -- "1 or more, or omitted" --> P4
  P4 -- "below 1 or fractional" --> B06
  B06 --> X2
  P4 -- "valid, or omitted" --> P5
  P5 -- "undefined" --> B04
  P5 -- "supplied" --> B04
  B04 --> P6
  P6 -- "omitted or partial override" --> B07
  B07 --> P7
  P7 -- "initial attempt fails" --> B08
  P7 -- "initial discovery succeeds" --> P8
  P8 -- "slot free" --> B09
  P8 -- "slot held" --> X2
  B09 --> P9
  P9 -- "disposal or final unload" --> B10
  B10 --> P10
  P10 --> B11
  B11 --> P11
  P11 --> B13
  B13 --> P12
  P12 --> B14
```

## Invariants and traps

- **One effect owns registration and child, in that order.** `ctx.computerUse.register(...)` runs before `ctx.plugin(McpClient, connection)` inside a single generator effect (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:65-69`); the in-code reason is that separate fiber effects unload concurrently and could admit another live driver (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:62-63`). Splitting the two lines into two `ctx.effect()` calls is the innocent edit that breaks `B10`.
- **The reservation must precede the child, or the slot has a window.** Moving `ctx.plugin(...)` above `register(...)` would let a second provider reserve while a driver is already running — the ordering, not the registration call, is what makes `B09` true (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:66-67`).
- **`child` is assigned inside the generator, read outside it.** `let child!: Fiber` (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:64`) is filled at `:67` and awaited at `:70`; the definite-assignment assertion is a promise that the effect body reached the mount, so any early throw after `register` (but before the assignment) turns activation into a `TypeError` rather than the registration error. Not enforced by types.
- **The child's namespace, transport and startup strictness are constants, not config.** `transport: 'stdio'`, `serverName: 'cua-driver-mcp'`, `failOnStartupError: true` (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:58-60`); a caller who writes `transport:` or `serverName:` in `cordis.yml` gets no validation error and no effect, so `B13`/`B14` are unchangeable from configuration. Not enforced.
- **The exported `Config` interface marks `reconnect` required while the schema does not.** `reconnect: McpClient.ReconnectConfig` (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:28`) versus the schema's `reconnect: z.object({...})` (`:36-41`) with no `.required()`; the plugin passes the value through to `McpClient.Config(...)` (`:53`) where `ReconnectSchema` fills defaults. Omitting it is valid at the seam and invalid per the type — `vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/tests/lifecycle.spec.ts:55` passes `{}` and observes the default policy.
- **Registry contributions are effects.** The registration disposer is the `ctx.effect` return value, so an HMR reload disposes the old fiber and re-registers; the child is disposed first because it is `yield`-ed inside the same body (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/src/index.ts:65-69`).
- **Locale copy is part of the package surface.** `./locale/*.json` is exported (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/package.json:23`) and eight locales carry the plugin record title/description (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/locale/en.json:2-3`); the source has no user-visible string of its own.
- **Sessions share one desktop.** The README states the registration does not serialize Session actions (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/README.md:114`); nothing in `src/` enforces or relaxes it — not enforced.

## Verify

From `vendor/dsh-harness` (needs `pnpm install`, node >= 24.9; the repository forbids running installs/builds from this study):

```
pnpm vitest run packages/experimental/computer-use-cua-driver-mcp/tests
DSH_COMPUTER_USE_MCP_EXECUTABLE=/absolute/path/to/cua-driver pnpm run test:e2e packages/experimental/computer-use-cua-driver-mcp/tests/installed-driver.e2e.ts
```

The unit specs use a real stdio child (`vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp/tests/fixtures/driver.mjs`) through the Loader, so they cover `B08`–`B11` and the tool namespace; `lifecycle.spec.ts` pins the reservation-before-spawn and teardown ordering with barriers. The e2e run is opt-in and self-skips without `DSH_COMPUTER_USE_MCP_EXECUTABLE`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. Its decisions are delegated to two sibling packages, which own the rows for what happens inside them: `vendor/dsh-harness/packages/mcp/mcp-client/` (stdio transport, tool discovery, image admission, reconnect loop, teardown) and `vendor/dsh-harness/packages/computer-use/computer-use/` (the exclusive provider slot, `B02` there owns the "already registered" rejection).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/computer-use-cua-driver-mcp`
<!-- study:end -->
