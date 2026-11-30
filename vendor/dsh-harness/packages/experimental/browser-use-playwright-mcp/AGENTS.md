# browser-use-playwright-mcp

<!-- study:begin -->
## Scope

This package is one Cordis plugin whose only job is to turn `config` into a Playwright MCP child process and hand that process to the shared browser runtime, so every live Session gets `mcp__playwright-mcp__*` tools. The caller chooses launch-a-new-isolated-Chromium or attach-to-an-existing-browser; everything else (per-Session serialization, ownership checks, prompt masking, cleanup) belongs to `@deepseek-ai/dsh-experimental-browser-use-runtime/mcp`, which this file calls at `vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:43`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin `apply(ctx, config)` | `- name: '@deepseek-ai/dsh-experimental-browser-use-playwright-mcp'` in a profile composition / `cordis.yml` | `vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:27` |
| Schemastery `Config` (re-exported `BrowserMcpConfig`) | `config:` block with `mode: launch \| attach` and their fields | `vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:19` |
| Plugin namespace `name` / `inject` | Loader reads both at mount; module exports are the registration surface | `vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:10` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | activation gate | No `mcp__playwright-mcp__*` tools, no MCP child, no provider registration until every service resolves; the plugin stays pending | `export const inject = ['browserUse', 'agents', 'tools', 'systemPrompt', 'workingDirectory']` | `vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:13` | a composition that mounts this provider but omits `@deepseek-ai/dsh-working-directory` | cross: Cordis owns pending-until-resolved; runtime re-checks and throws (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:104`) |
| `B02` | endpoint rejected | `apply` throws `browser endpoint must be a valid HTTP(S) or WS(S) URL...`; nothing is registered and no child spawns (`mountSessionMcp` not reached) | `if (!['http:', 'https:', 'ws:', 'wss:'].includes(endpoint.protocol) \|\| /\s/u.test(config.endpoint))` | `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:68` | `Config({ mode: 'attach', endpoint: 'http://localhost:bad/path' })` | cross: predicate owned by `browser-use-runtime`, called from `src/index.ts:28`; schema pattern at `vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:51` lets this URL through to the runtime check |
| `B03` | launch (default) | child args end `--browser chromium --isolated`; each live Session gets its own throwaway browser and `exclusive: false`, so concurrent Sessions do not block each other | `} else {` | `vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:38` | `config: { mode: launch, headless: true }` (README quick-start) | default: mode `launch` comes from `Schema.const('launch')` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:44`) |
| `B04` | headless launch | `--headless` appended to the child args (window hidden); absent when `false`, so Chromium opens a visible window | `if (config.headless) args.push('--headless')` | `vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:40` | `Config({ mode: 'launch', headless: false })` → args `['--browser','chromium','--isolated']` | config `headless` default `true` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:45`); launch-only |
| `B05` | custom executable | `--executable-path <path>` appended, so the child runs that Chromium instead of the server's discovery | `if (config.executablePath !== undefined) args.push('--executable-path', config.executablePath)` | `vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:41` | `Config({ mode: 'launch', executablePath: '/custom/chromium' })` | config `executablePath` has no default (omission = upstream discovery); launch-only |
| `B06` | attach to existing browser | child args are `--browser chromium --cdp-endpoint <endpoint>` and never `--isolated`/`--headless`/`--executable-path`; `exclusive: true`, so a second live Session's activation is blocked and gets no browser tools rather than a browser | `if (config.mode === 'attach') {` | `vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:36` | `config: { mode: attach, endpoint: 'http://127.0.0.1:9222' }` | `exclusive` derives from the same predicate at `vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:45`; blocked activations are not retried (README §Use this package) |
| `B07` | inherited env neutralized | Every inherited `PLAYWRIGHT_MCP_*` key reaches the child as `''`, so upstream reads it as absent; an ambient `PLAYWRIGHT_MCP_CDP_ENDPOINT` cannot override the configured launch/attach choice | `.filter(key => key.toUpperCase().startsWith('PLAYWRIGHT_MCP_'))` | `vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:33` | export `PLAYWRIGHT_MCP_CDP_ENDPOINT=http://invalid.example:1`, then launch | keys are blanked, not deleted (`vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:34`) |
| `B08` | per-call timeout forwarded | `toolCallTimeoutMs` is passed to the MCP client only when set; omission leaves the MCP client's own default | `config.toolCallTimeoutMs === undefined ? {} : { toolCallTimeoutMs: config.toolCallTimeoutMs }` | `vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:49` | `Config({ mode: 'launch', toolCallTimeoutMs: 123 })` | schema floor `Schema.number().min(1)` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:47`) |

Excluded on purpose: the empty `try`/`catch` around `new URL` (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:63`) only re-throws a different failure object, not a different observable; `Object.fromEntries`/`join`/`dirname` are pure construction; `ctx.effect` and the `agent/created` wiring live in the runtime unit.

## Selection paths

```mermaid
flowchart TD
  E1(["profile mounts @deepseek-ai/dsh-experimental-browser-use-playwright-mcp<br/>vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:27"])
  P1{"export const inject = ['browserUse', 'agents', 'tools', 'systemPrompt', 'workingDirectory']<br/>vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:13"}
  P2{"if (!['http:', 'https:', 'ws:', 'wss:'].includes(endpoint.protocol) || /\s/u.test(config.endpoint))<br/>vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:68"}
  P3{"if (config.mode === 'attach') {<br/>vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:36"}
  P4{"} else {<br/>vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:38"}
  P5{"if (config.headless) args.push('--headless')<br/>vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:40"}
  P6{"if (config.executablePath !== undefined) args.push('--executable-path', config.executablePath)<br/>vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:41"}
  P7{".filter(key => key.toUpperCase().startsWith('PLAYWRIGHT_MCP_'))<br/>vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:33"}
  P8{"config.toolCallTimeoutMs === undefined ? {} : { toolCallTimeoutMs: config.toolCallTimeoutMs }<br/>vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:49"}
  B01["B01 activation gate"]
  B02["B02 endpoint rejected"]
  B03["B03 launch (default)"]
  B04["B04 headless launch"]
  B05["B05 custom executable"]
  B06["B06 attach to existing browser"]
  B07["B07 inherited env neutralized"]
  B08["B08 per-call timeout forwarded"]
  E1 --> P1
  P1 -- "one service missing" --> B01
  P1 -- "all five resolved" --> P2
  P2 -- "yes (attach mode)" --> B02
  P2 -- "no" --> P3
  P3 -- "no" --> P4
  P3 -- "yes" --> B06
  P4 -- "reached" --> B03
  B03 --> P5
  P5 -- "true" --> B04
  P5 -- "false" --> P6
  B04 --> P6
  P6 -- "defined" --> B05
  P6 -- "undefined" --> P7
  B05 --> P7
  B06 --> P7
  P7 -- "always applied" --> B07
  B07 --> P8
  P8 -- "undefined" --> B08
  P8 -- "set" --> B08
```

## Invariants and traps

- **Function plugin, never a default export.** A `default` export makes the Loader discard `name`/`inject`/`Config` and the plugin mounts without its service gate — proven by `expect('default' in Provider).toBe(false)` at `vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/tests/provider.spec.ts:24`, not by a line in `src/`.
- **The MCP entry is resolved at activation, not at first tool call.** `import.meta.resolve('@playwright/mcp/package.json')` then `join(..., 'cli.js')` (`vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:29`) means a missing pinned dependency fails Session creation/resume; the test asserts the resolved file exists (`vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/tests/provider.spec.ts:20`).
- **Scrubbed env keys are blanked to `''`, never deleted** (`vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:34`); the upstream parser treats empty as absent, and `provider.spec.ts:22` pins the `''`. Deleting the keys instead re-opens the ambient-override path.
- **Validation runs before any registration** (`vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:28`): a bad endpoint must not leave a reserved provider or a child process, which is why `mountSessionMcp` is asserted uncalled (`vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/tests/provider.spec.ts:38`).
- **`mode` is a discriminated union, so attach cannot carry launch fields** (`vendor/dsh-harness/packages/experimental/browser-use-runtime/src/mcp.ts:39`); an edit that widens the type would make `headless`/`executablePath` silently ignored on the attach path, because `vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:38` is the only place they are read.
- **`exclusive` is derived, never configured** (`vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp/src/index.ts:45`); a hardcoded `true` would blind launch mode to concurrent Sessions, `false` would let two Sessions share one CDP attachment.
- **One browser runtime configuration per activation**: `mode` is fixed at mount and a busy attachment does not retry on later turns (README §Use this package). Re-reading config at tool time is not implemented and not enforced.

## Verify

```sh
pnpm vitest run packages/experimental/browser-use-playwright-mcp
DSH_BROWSER_EXECUTABLE=/path/to/chrome pnpm run test:e2e -- packages/experimental/browser-use-playwright-mcp
pnpm run build:check
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. Its behaviour continues in the sibling `packages/experimental/browser-use-runtime`, which owns the cross-member predicates cited above.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/browser-use-playwright-mcp`
<!-- study:end -->
