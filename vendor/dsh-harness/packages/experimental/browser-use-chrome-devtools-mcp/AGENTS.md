# browser-use-chrome-devtools-mcp

<!-- study:begin -->
## Scope

This package is one browser-use provider: it turns a validated launch-or-attach selection into exactly one `chrome-devtools-mcp` connector per live Session, and exposes the pinned server's upstream Chrome DevTools tools to the model under `mcp__chrome-devtools-mcp__<tool>` names. It owns no browser lifecycle of its own — `mountSessionMcp` (from `@deepseek-ai/dsh-experimental-browser-use-runtime/mcp`) owns per-Session ownership, attachment exclusivity, and teardown; `@deepseek-ai/dsh-mcp-client` owns the stdio transport, discovery, and result projection. What this directory contributes is the argument vector: which browser the server drives, whether it launches an isolated Chromium or attaches to an existing one, and the upstream flags that decide it.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin `apply` | loader entry `@deepseek-ai/dsh-experimental-browser-use-chrome-devtools-mcp` with `config: {mode, headless?, executablePath?, endpoint?, toolCallTimeoutMs?}` | `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:26` |
| Required services (`inject`) | composition must supply `browserUse`, `agents`, `tools`, `systemPrompt`, `workingDirectory` | `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:12` |
| Exported `Config` schema | `Config({ mode: 'launch' \| 'attach', … })`, validated by the loader before `apply` | `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:18` |
| Locale metadata | plugin list title/description from `locale/*.json` | `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/locale/en.json:3` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | attach dispatch | the server is started pointing at the configured browser instead of launching one; the live Session claims the attachment for its lifetime, and a second live Session that finds it busy continues without browser tools | `config.mode === 'attach'` | `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:30` | `Config({ mode: 'attach', endpoint: 'http://127.0.0.1:9222' })` | the same predicate also sets `exclusive` at `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:38`; the wait/release behaviour is `SessionResources`' (cross: `browser-use-runtime`) |
| `B02` | launch arm (default) | the server is started with `--isolated --headless=<bool>`: every live Session gets a fresh Chromium profile instead of an existing browser and its tabs | `Schema.const('launch').required()` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:44` | `Config({ mode: 'launch' })` → args after the CLI path are `['--no-usage-statistics', '--isolated', '--headless=true']` | default path: `mode` is required by the schema and must be one of the two consts, so the dispatch at `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:30` takes the launch arm whenever config says `launch`; args built at `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:33` |
| `B03` | attach endpoint flag | the endpoint is forwarded to the upstream server as `--ws-endpoint <url>` when it is a WS(S) URL, as `--browser-url <url>` otherwise | `/^wss?:/u.test(config.endpoint)` | `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:31` | `Config({ mode: 'attach', endpoint: 'wss://browser.example/devtools/browser/id' })` → `--ws-endpoint`; `http://127.0.0.1:9222` → `--browser-url` | only reachable through `B01`; the test pins both flags at `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/tests/provider.spec.ts:24` |
| `B04` | explicit Chromium binary | `--executable-path <path>` is appended and the upstream server launches that binary; with the key omitted, launch uses the upstream installation discovery | `config.executablePath !== undefined` | `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:34` | `Config({ mode: 'launch', executablePath: '/custom/chrome' })` | launch arm only; the key is absent from the attach schema arm |
| `B05` | per-call timeout | the mount options carry no `toolCallTimeoutMs` key, so the MCP client default applies; when set, the override reaches the MCP client | `config.toolCallTimeoutMs === undefined` | `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:41` | `Config({ mode: 'launch', toolCallTimeoutMs: 456 })` → `options.toolCallTimeoutMs === 456` | the key is omitted rather than set to `undefined`; the schema admits only `min(1)` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:47`) |
| `B06` | headless default | omitting `headless` renders `--headless=true`; an explicit `headless: false` renders `--headless=false` | `headless: Schema.boolean().default(true)` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:45` | `Config({ mode: 'launch' })` versus `Config({ mode: 'launch', headless: false })` | cross: `browser-use-runtime` owns the schema; the value is rendered into args at `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:33` |
| `B07` | rejected attach endpoint | activation throws `browser endpoint must be a valid HTTP(S) or WS(S) URL…` before any MCP process or browser resource exists; Session creation or resume fails | `!['http:', 'https:', 'ws:', 'wss:'].includes(endpoint.protocol) \|\| /\s/u.test(config.endpoint)` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:68` | `Config({ mode: 'attach', endpoint: 'http://127.0.0.1:9222/a b' })` | ordering is this directory's: `validateBrowserMcpConfig(config)` is the first statement of `apply` (`vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:27`); an unparseable URL throws the same message prefix from `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:66`; the spec asserts nothing was mounted (`vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/tests/provider.spec.ts:36`) |
| `B08` | missing required service | the plugin stays `PENDING`: `apply` never runs, so no browser-use registration and no browser tools appear for any Session, and no error is raised | `export const inject = ['browserUse', 'agents', 'tools', 'systemPrompt', 'workingDirectory']` | `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:12` | compose the provider without `@deepseek-ai/dsh-browser-use` | the trigger is a declaration rather than a predicate because Cordis reads the list itself; `PENDING` means "waiting for required services" (`vendor/dsh-harness/vendor/cordis/src/fiber.ts:142`, `vendor/dsh-harness/vendor/cordis/src/fiber.ts:584`) |

## Selection paths

```mermaid
flowchart TD
  E1(["apply(ctx, Config({ mode, headless?, executablePath?, endpoint?, toolCallTimeoutMs? }))<br/>vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:26"])
  P8{"export const inject = ['browserUse', 'agents', 'tools', 'systemPrompt', 'workingDirectory']<br/>vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:12"}
  Q5{"config.toolCallTimeoutMs === undefined<br/>vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:41"}
  P1{"config.mode === 'attach'<br/>vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:30"}
  P7{"/\s/u.test(config.endpoint)<br/>vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:68"}
  P3{"/^wss?:/u.test(config.endpoint)<br/>vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:31"}
  P2{"Schema.const('launch').required()<br/>vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:44"}
  P6{"headless: Schema.boolean().default(true)<br/>vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:45"}
  P4{"config.executablePath !== undefined<br/>vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:34"}
  B01["B01 attach dispatch"]
  B02["B02 launch arm (default)"]
  B03["B03 attach endpoint flag"]
  B04["B04 explicit Chromium binary"]
  B05["B05 per-call timeout omitted"]
  B06["B06 headless default true"]
  B07["B07 rejected attach endpoint"]
  B08["B08 missing required service"]
  E1 --> P8
  P8 -- "any one absent" --> B08
  P8 -- "all five present" --> Q5
  Q5 -- "true" --> B05
  Q5 -- "false" --> P1
  P1 -- "true" --> P7
  P7 -- "rejected" --> B07
  P7 -- "accepted" --> B01
  P7 -- "accepted, scheme test" --> P3
  P3 -- "true" --> B03
  P3 -- "false" --> B03
  P1 -- "false" --> P2
  P2 -- "launch arm" --> P6
  P6 -- "omitted" --> B06
  P6 -- "explicit" --> P4
  P4 -- "defined" --> B04
  P4 -- "undefined" --> B02
```

## Invariants and traps

- **Named exports only, no default export.** A function plugin that also default-exports loses the namespace the Loader reads (`name`/`inject`/`Config`/`apply`); the absence is asserted at `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/tests/provider.spec.ts:21`.
- **`--no-usage-statistics` is unconditional and sits at argument index 1** (`vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:29`). The spec compares `args.slice(1)` exactly (`vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/tests/provider.spec.ts:18`), so any added or reordered flag is a caller-visible change.
- **The tool namespace comes from the literal `'chrome-devtools-mcp'`** (`vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:37`): it becomes the prefix `mcp__chrome-devtools-mcp__` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:107`) and the prompt section name `mcp:chrome-devtools-mcp` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:218`). Renaming it renames every model-visible tool and breaks prompt `toolOrder` configuration.
- **The server is located by package resolution, not by PATH.** `import.meta.resolve('chrome-devtools-mcp/build/src/bin/chrome-devtools-mcp.js')` at `vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:28` runs under `process.execPath` (`vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:39`); a missing or moved dependency throws before `mountSessionMcp`, so no partial registration survives.
- **Validation precedes mounting.** `validateBrowserMcpConfig(config)` is the first statement of `apply` (`vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:27`), so an invalid attach endpoint leaves zero browser resources and zero MCP processes (`vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/tests/provider.spec.ts:36`).
- **Attachment exclusivity is not enforced here.** This directory only forwards the flag (`vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/src/index.ts:38`); a busy attachment yields a `blocked` activation with browser tools withheld rather than an error (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:182`), and tool calls from another Session are denied downstream (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:203`).
- **`headless` and `executablePath` exist only on the launch schema arm.** Supplying either with `mode: 'attach'` falls outside the union (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:49`), so the value is rejected at load rather than silently ignored.
- **This module keeps no state.** Every activation rebuilds `args` and delegates ownership to `mountSessionMcp`; loading or reloading the provider does not adopt Sessions that are already active (`vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/README.md:28`).

## Verify

```
pnpm vitest run packages/experimental/browser-use-chrome-devtools-mcp/tests/provider.spec.ts
pnpm run typecheck
DSH_BROWSER_EXECUTABLE=/path/to/chrome pnpm run test:e2e -- packages/experimental/browser-use-chrome-devtools-mcp
```

The unit suite mocks `mountSessionMcp` and asserts the exact argv for launch (headed/headless, executable path, timeout) and for attach (`--browser-url`/`--ws-endpoint`, `exclusive: true`), plus that a trailing-garbage endpoint mounts nothing (`vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/tests/provider.spec.ts:13`). The e2e case self-skips when `DSH_BROWSER_EXECUTABLE` is unset and exercises both modes against a loopback page (`vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp/tests/upstream.e2e.ts:5`).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The behaviour behind `mountSessionMcp` lives in the sibling `vendor/dsh-harness/packages/experimental/browser-use-runtime/` (`mcp.ts`), which owns its own rows for per-Session lifecycle, blocked activations, and teardown; this file records only the boundary (`B07`, `B08`, and the `cross:` notes).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/browser-use-chrome-devtools-mcp`
<!-- study:end -->
