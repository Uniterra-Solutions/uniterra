# packages/bundle/sdk-minimal

<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-sdk-minimal` is the standalone profile bundle for `dsh --profile sdk-minimal`: selecting that profile gives the caller a complete coding-agent runtime (SDK stdio startup and JSON-RPC serving, one environment-configured DeepSeek adapter, a platform-selected persistent shell, image reading, Session working-directory state, automatic compaction, uncompressed JSONL sessions) without the shared `dsh-base` layer. The package's runtime module is empty — `src/index.ts` ends in `export {}` (`vendor/dsh-harness/packages/bundle/sdk-minimal/src/index.ts:9`) — so every decision a caller can observe is a row or a config value in `cordis.patch.yml`, which the profile composer resolves through the manifest's `dsh.bundle.patch` field.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Profile bundle layer (the only surface with behaviour) | `dsh --profile sdk-minimal` — the launcher seeds the shipped template `bundles: ['@deepseek-ai/dsh-sdk-minimal']` (`vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:24`) and composes this bundle's one patch file over an empty tree | `vendor/dsh-harness/packages/bundle/sdk-minimal/package.json:36` |
| ESM import of `.` | `import '@deepseek-ai/dsh-sdk-minimal'` — resolves to `lib/index.js` and yields an empty module | `vendor/dsh-harness/packages/bundle/sdk-minimal/src/index.ts:9` |
| Resource subpaths | `@deepseek-ai/dsh-sdk-minimal/cordis.patch.yml`, `@deepseek-ai/dsh-sdk-minimal/src/*` — imported as files, never executed | `vendor/dsh-harness/packages/bundle/sdk-minimal/package.json:21` |

The string-vs-list dispatch on `dsh.bundle.patch` belongs to the composer (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:55`), not to this unit: `patch` is the string `./cordis.patch.yml` here.

## Branches

`B01`–`B05` are selected by predicates this file evaluates. `B06`–`B09` are the two `??` arms of the values the composition resolves. `B10`–`B16` are declared pins: the line fixes a value and the predicate that reads it lives in the named member (`cross:`), so the row records what this layer decides and the other member owns the read.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | ungated rows mount | 33 of the 37 rows load on every platform: app startup, JSON-RPC, the DeepSeek adapter, agent core, tools, sessions | absence of a `disabled` key on the row (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:5`); the loader then falls back to `Boolean(options.disabled)` = `false` (`vendor/dsh-harness/vendor/loader/src/config/entry.ts:94`) | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:5` | `dsh --profile sdk-minimal` on any platform | default path |
| `B02` | bash terminal backend | the `pty` terminal service gets a bash backend; command timeout 300 s (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:86`) | `process.platform === 'win32'` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:84`) — the `false` arm: `disabled` false, so the `terminal-bash` row mounts | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:84` | launch on macOS or Linux | the `true` arm disables this row; its sibling is gated by the exact complement (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:90`), so exactly one backend mounts. cross: `dsh-terminal-bash` |
| `B03` | pwsh terminal backend | the `pty` terminal service gets a PowerShell backend (`shellDialect: pwsh`, `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:92`), timeout 300 s (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:93`) | `process.platform !== 'win32'` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:90`) — the `false` arm: `disabled` false, so the `terminal-pwsh` row mounts | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:90` | launch on Windows | same module as `B02`: `name: '@deepseek-ai/dsh-terminal-bash'` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:89`), so no separate pwsh terminal package appears in `dependencies`. `shellDialect` defaults to `bash` (`vendor/dsh-harness/packages/terminal/terminal-bash/src/config.ts:79`) |
| `B04` | bash tool | the model gets one tool named `bash` (`vendor/dsh-harness/packages/shell/tool-bash-persistent/src/index.ts:418`), 300 s timeout (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:148`) | `process.platform === 'win32'` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:146`) — the `false` arm: `disabled` false, so the `persistent-bash` row mounts | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:146` | launch on Linux, prompt lists `bash` | the `true` arm disables it; `B05` covers Windows. cross: `dsh-tool-bash-persistent` |
| `B05` | pwsh tool | the model gets one tool named `pwsh` (`vendor/dsh-harness/packages/shell/tool-pwsh-persistent/src/index.ts:428`), 300 s timeout (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:162`) | `process.platform !== 'win32'` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:160`) — the `false` arm: `disabled` false, so the `persistent-pwsh` row mounts | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:160` | launch on Windows, prompt lists `pwsh` | the `true` arm disables it on macOS/Linux. cross: `dsh-tool-pwsh-persistent` |
| `B06` | context window from env | `defaultContextWindow` becomes `Number(<env>)`; a model with no exact `contextWindow` is budgeted at that value | `process.env.DSH_CONTEXT_WINDOW ?? 1000000` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:30`) — the left arm: env defined | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:30` | `DSH_CONTEXT_WINDOW=200000 dsh --profile sdk-minimal` | a non-integer or non-positive value throws at `vendor/dsh-harness/packages/llm/llm-deepseek/src/config.ts:237`. cross: `dsh-llm-deepseek` |
| `B07` | context window fallback | `defaultContextWindow` = 1,000,000 | `process.env.DSH_CONTEXT_WINDOW ?? 1000000` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:30`) — the right arm: env unset | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:30` | launch with `DSH_CONTEXT_WINDOW` unset | default; equals the adapter's own default (`vendor/dsh-harness/packages/llm/llm-deepseek/src/defaults.ts:6`), so this arm changes nothing. cross: `dsh-llm-deepseek` |
| `B08` | persona from env | the system prompt's leading persona is the env text | `process.env.DSH_SYSTEM_PROMPT ?? 'You are a helpful software engineer assistant.'` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:118`) — the left arm: env defined | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:118` | `DSH_SYSTEM_PROMPT='You are a terse reviewer.' dsh --profile sdk-minimal` | the value is `personaPrefix`; cross: `dsh-system-prompt` |
| `B09` | persona default | the system prompt opens with `You are a helpful software engineer assistant.` | `process.env.DSH_SYSTEM_PROMPT ?? 'You are a helpful software engineer assistant.'` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:118`) — the right arm: env unset | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:118` | launch with `DSH_SYSTEM_PROMPT` unset | default; the consumer's own `personaPrefix` default is `''` (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:440`), so this arm still adds text. cross: `dsh-system-prompt` |
| `B10` | image-only fs tools | from the filesystem suite only `read_image` registers; there is no `read`, `write`, `edit` or `apply_patch` tool | `read: false` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:47`) with `readImage: true` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:48`), `write: false` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:49`), `edit: false` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:50`) — declared value, no local predicate | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:47` | prompt lists `read_image` and no `read` | consumer defaults are all `true` (`vendor/dsh-harness/packages/fs/tool-fs/src/index.ts:49`), so the three `false`s are this layer's decision; `applyPatch` stays off by default (`vendor/dsh-harness/packages/fs/tool-fs/src/index.ts:53`); `read_image` also needs a mounted attachment store (`vendor/dsh-harness/packages/fs/tool-fs/src/index.ts:89`), supplied by the `attachment-local` row (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:41`). cross: `dsh-tool-fs` |
| `B11` | no Harness identity | the system prompt carries no Harness identity section | `includeHarnessIdentity: false` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:116`) — declared value, no local predicate | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:116` | inspect the prompt; no identity paragraph | consumer default is `true` (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:438`). cross: `dsh-system-prompt` |
| `B12` | no runtime context | the runtime-context block is suppressed; user context (the current directory) still arrives | `includeRuntimeContext: false` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:117`) — declared value, no local predicate | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:117` | inspect the prompt; no runtime-context paragraph | consumer default is `true` (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:439`). cross: `dsh-system-prompt` |
| `B13` | danger-full-access | file operations are not confined to a workspace root, so the shell may modify any path the process can reach | `mode: danger-full-access` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:73`) — declared value, no local predicate | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:73` | `rm -rf` outside the launch directory succeeds | consumer default is `read-only` (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:138`); `workspaceRoot` is pinned to `process.cwd()` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:74`). cross: `dsh-sandbox-policy` |
| `B14` | uncompressed JSONL | session logs are plain `.jsonl` generations under `<harness home>/sessions` | `compression: none` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:176`) — declared value, no local predicate | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:176` | open a session file; it is readable text | consumer default is `zstd` (`vendor/dsh-harness/packages/session/session-persistence-jsonl/src/index.ts:69`); the root comes from `dshHomePath('sessions')` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:175`), whose `DSH_HOME` resolution is `@deepseek-ai/dsh-home-paths`'. cross: `dsh-session-persistence-jsonl` |
| `B15` | 300 s shell timeout | one shell command may run five minutes before the backend times out | `timeoutMs: 300000` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:86`, repeated at `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:93`, `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:148`, `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:162`) — declared value, no local predicate | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:86` | `sleep 200` inside one `bash` call completes | consumer default is 30,000 ms (`vendor/dsh-harness/packages/terminal/terminal-bash/src/config.ts:108`), so the pin is a 10× change. cross: `dsh-terminal-bash`, `dsh-tool-bash-persistent` |
| `B16` | 48 h stream idle timeout | one stuck upstream stream read may stall two days before the adapter raises `TIMEOUT` | `streamIdleTimeoutMs: 172800000` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:31`) — declared value, no local predicate | `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:31` | a provider that accepts the request and never streams | consumer default is 300,000 ms (`vendor/dsh-harness/packages/llm/llm-deepseek/src/defaults.ts:4`). cross: `dsh-llm-deepseek` |

## Selection paths

```mermaid
flowchart TD
  E1(["dsh --profile sdk-minimal"])
  P1{"process.platform === 'win32'<br/>vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:84"}
  P2{"process.platform !== 'win32'<br/>vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:90"}
  P3{"process.platform === 'win32'<br/>vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:146"}
  P4{"process.platform !== 'win32'<br/>vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:160"}
  B01["B01 ungated rows mount"]
  B02["B02 bash terminal backend"]
  B03["B03 pwsh terminal backend"]
  B04["B04 bash tool"]
  B05["B05 pwsh tool"]

  E1 --> B01
  E1 --> P1
  P1 -- "no: terminal-bash row mounts" --> B02
  P1 -- "yes: terminal-bash row disabled" --> P2
  P2 -- "no: terminal-pwsh row mounts (Windows)" --> B03
  E1 --> P3
  P3 -- "no: persistent-bash row mounts" --> B04
  P3 -- "yes: persistent-bash row disabled" --> P4
  P4 -- "no: persistent-pwsh row mounts (Windows)" --> B05
```

The two gates of each pair are exact complements, so `B02` and `B03` (and `B04` and `B05`) partition the platform: on macOS/Linux `P1` is `no` and `P2` is `yes`; on Windows both invert.

```mermaid
flowchart TD
  E2(["dsh --profile sdk-minimal"])
  P5{"process.env.DSH_CONTEXT_WINDOW ?? 1000000<br/>vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:30"}
  P6{"process.env.DSH_SYSTEM_PROMPT ?? 'You are a helpful software engineer assistant.'<br/>vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:118"}
  P7{"read: false / readImage: true / write: false / edit: false<br/>vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:47"}
  P8{"includeHarnessIdentity: false<br/>vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:116"}
  P9{"includeRuntimeContext: false<br/>vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:117"}
  B06["B06 context window from env"]
  B07["B07 context window fallback"]
  B08["B08 persona from env"]
  B09["B09 persona default"]
  B10["B10 image-only fs tools"]
  B11["B11 no Harness identity"]
  B12["B12 no runtime context"]

  E2 --> P5
  P5 -- "defined: Number(env)" --> B06
  P5 -- "undefined: 1000000" --> B07
  E2 --> P6
  P6 -- "defined: env text" --> B08
  P6 -- "undefined: built-in sentence" --> B09
  E2 --> P7
  P7 -- "declared by this layer" --> B10
  E2 --> P8
  P8 -- "declared by this layer" --> B11
  E2 --> P9
  P9 -- "declared by this layer" --> B12
```

`B10`–`B12` have one arm because the decision was made when this file was written; the other side of each comparison is the consuming plugin's default, owned by the `cross:` member named in the table.

```mermaid
flowchart TD
  E3(["dsh --profile sdk-minimal"])
  P10{"mode: danger-full-access<br/>vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:73"}
  P11{"compression: none<br/>vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:176"}
  P12{"timeoutMs: 300000<br/>vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:86"}
  P13{"streamIdleTimeoutMs: 172800000<br/>vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:31"}
  B13["B13 danger-full-access"]
  B14["B14 uncompressed JSONL"]
  B15["B15 300 s shell timeout"]
  B16["B16 48 h stream idle timeout"]

  E3 --> P10
  P10 -- "declared by this layer" --> B13
  E3 --> P11
  P11 -- "declared by this layer" --> B14
  E3 --> P12
  P12 -- "declared by this layer" --> B15
  E3 --> P13
  P13 -- "declared by this layer" --> B16
```

## Invariants and traps

- **The insert is the whole tree.** There is no `dsh-base` layer under this bundle (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:1`), and the shipped `sdk-minimal` template lists only this bundle (`vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:23`). A capability that is not a row here does not exist in this profile — enforced by the single `- insert:` list at `vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:5`.
- **Row ids are the patch address.** Profile, home and invocation patches replace a row by id above this layer (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:3`). Renaming an id detaches every downstream patch — not enforced locally; the spec freezes the 37 id/name pairs (`vendor/dsh-harness/packages/bundle/sdk-minimal/tests/sdk-minimal.spec.ts:28`).
- **Every `name:` must be a `dependencies` entry.** The spec compares the deduplicated row names with the manifest (`vendor/dsh-harness/packages/bundle/sdk-minimal/tests/sdk-minimal.spec.ts:92`), so a new row without its dependency fails the suite rather than the loader.
- **`!!js` is a serialized expression, not evaluated YAML.** The tag produces `{__jsExpr}` (`vendor/dsh-harness/vendor/include/src/index.ts:19`) and the loader evaluates it with `with (ctx)` (`vendor/dsh-harness/vendor/loader/src/config/utils.ts:5`), so only `process`, `process.env`, `process.cwd()` and the injected `dshHomePath` (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1243`) are in scope; any other name throws.
- **A throwing `disabled` expression disables the row instead of failing boot** (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:507`), and `disabled` is coerced with `Boolean(...)` (`vendor/dsh-harness/vendor/loader/src/config/entry.ts:93`). A typo in one of the four gates removes a capability silently.
- **Both terminal rows are one module.** `shellDialect: pwsh` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:92`) is the only difference from the bash row, whose module is the same `@deepseek-ai/dsh-terminal-bash` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:89`); `shellDialect` defaults to `bash` (`vendor/dsh-harness/packages/terminal/terminal-bash/src/config.ts:79`). There is no pwsh terminal package in `dependencies`.
- **`read_image` needs the flag and the store.** `readImage: true` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:48`) registers the tool only when `attachments` is mounted (`vendor/dsh-harness/packages/fs/tool-fs/src/index.ts:89`); the `attachment-local` row supplies it (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:41`). Deleting that row drops the tool while `tool-fs` config still says `true`.
- **Pins that restate a consumer default change nothing today.** `maxTokensAsSuccess: false` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:15`) vs `vendor/dsh-harness/packages/sdk/server/src/index.ts:36`; `agents: []` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:142`) vs `vendor/dsh-harness/packages/core/agent-loop/src/index.ts:305`; `apiKeyEnv: DEEPSEEK_API_KEY` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:29`) vs `vendor/dsh-harness/packages/llm/llm-deepseek-api-key/src/config.ts:25`; the 1,000,000 fallback (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:30`) vs `vendor/dsh-harness/packages/llm/llm-deepseek/src/defaults.ts:6`; `workspaceRoot: !!js process.cwd()` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:74`) vs `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:164`. A cleanup that deletes them looks behaviour-preserving only while the consumer's default stays put.
- **The profile name in the usage line is cosmetic.** `profile: sdk-minimal` (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:9`) only feeds `sdkCommand(...)` for help text (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:56`) and its schema default is `sdk` (`vendor/dsh-harness/packages/bundle/sdk-app/src/index.ts:30`); it does not select behaviour.
- **Whether MCP contributes anything is not this bundle's branch.** `mcp-resources` mounts unconditionally (`vendor/dsh-harness/packages/bundle/sdk-minimal/cordis.patch.yml:126`), but with no server configured it contributes no prompt text and no tools — a decision owned by `@deepseek-ai/dsh-mcp-resources`.

## Verify

```
pnpm vitest run packages/bundle/sdk-minimal                          # exact tree, profile name, platform gates
DSH_HOME=/tmp/dsh-home dsh --profile sdk-minimal                     # boot the composed tree (needs DEEPSEEK_API_KEY)
DSH_CONTEXT_WINDOW=200000 DSH_HOME=/tmp/dsh-home dsh --profile sdk-minimal   # the env arm of B06
```

These commands were not executed by this study (the tree is read-only here); they are the cheapest paths that exercise the rows above.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` `src/` holds only the empty `index.ts` and `tests/` holds one spec.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/bundle/sdk-minimal`
<!-- study:end -->
