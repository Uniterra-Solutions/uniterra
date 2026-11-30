# @deepseek-ai/dsh-subprocess (Service Definition)

<!-- study:begin -->
## Scope

This package is the Service Definition half of the subprocess capability seam: it declares `ctx.subprocess`
as an abstract `SubprocessRuntime` over a fully specified spawn spec, plus the vocabulary (`types.ts`) every
provider and consumer speaks, the one child-environment scrub, the inherited control-channel opener, and the
coded error taxonomy. It executes nothing: `resolveExecutable`, `spawn`, `spawnTerminal`, and
`terminalEnvironment` are abstract, implemented by a sibling provider (`subprocess-local`, with
`win32-process` for Windows process trees) configured per composition. Callers get a live handle
synchronously, offset-based collected output, exit facts with no timeout classification, and errors whose
`code` routes; they do not get defaults, shell interpretation, deadlines, or target ids.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `scrubbedParentEnv()` | `import { scrubbedParentEnv } from '@deepseek-ai/dsh-subprocess'` → pass result as `spawn({ env })` | `vendor/dsh-harness/packages/subprocess/subprocess/src/index.ts:73` |
| default export `SubprocessRuntime` | `ctx.plugin(LocalSubprocessRuntime)` in a composition; registers `ctx.subprocess` | `vendor/dsh-harness/packages/subprocess/subprocess/src/index.ts:124` |
| `ctx.subprocess` methods | `ctx.subprocess.spawn(spec)` / `.resolveExecutable(name, env?, signal?)` / `.spawnTerminal(spec)` / `.terminalEnvironment(signal?)` | `vendor/dsh-harness/packages/subprocess/subprocess/src/index.ts:140` |
| `SubprocessHandle` | `handle.done`, `handle.terminate()`, `handle.waitForExit(signal?)`, `handle.collected.stdout?.readFrom(off)` | `vendor/dsh-harness/packages/subprocess/subprocess/src/types.ts:169` |
| `SubprocessTerminalHandle` | `spawnTerminal(spec)` then `write/resize/inspectForeground/inspectActivity/signalForeground/terminate` | `vendor/dsh-harness/packages/subprocess/subprocess/src/types.ts:257` |
| subpath `./control` `openInheritedControlChannel()` | `import { openInheritedControlChannel } from '@deepseek-ai/dsh-subprocess/control'`, once, in the child before app code | `vendor/dsh-harness/packages/subprocess/subprocess/src/control.ts:19` |
| exported fn `subprocessSpawnFailure(error, program)` | a consumer's `catch` around `spawn`/`done` rejection, re-reporting it as its own failure | `vendor/dsh-harness/packages/subprocess/subprocess/src/error.ts:70` |
| `SubprocessError` / `SUBPROCESS_ERROR_CODES` | inspect `error.code` to route a failure | `vendor/dsh-harness/packages/subprocess/subprocess/src/error.ts:29` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | env scrub | credential-shaped and `DSH_*` names are absent from the returned env, so a child never inherits the harness's own key | `value !== undefined && !SENSITIVE_ENV_PATTERN.test(key) && !key.toUpperCase().startsWith(DSH_ENV_PREFIX)` with `SENSITIVE_ENV_PATTERN = /KEY\|PASSWORD\|SECRET\|TOKEN/i` (`vendor/dsh-harness/packages/subprocess/subprocess/src/index.ts:54`) | `vendor/dsh-harness/packages/subprocess/subprocess/src/index.ts:76` | parent exports `DEEPSEEK_API_KEY` and `dsh_scrub_probe_lower`: neither appears in `scrubbedParentEnv()` | both tests match case-insensitively, so `MONKEY` and `dsh_*` are dropped too; `PATH`/`HOME` survive |
| `B02` | no proxy overlay | the child env is the scrubbed ambient env alone: no `NODE_USE_ENV_PROXY`, no proxy names added or removed | `policy === undefined \|\| policy.source === 'none' \|\| inherited === undefined` (`vendor/dsh-harness/packages/util/http-proxy/src/install.ts:290`) | `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:290` | `scrubbedParentEnv()` in a process where `installProxyFromEnvironment` never ran: result has no `NODE_USE_ENV_PROXY` | default; cross: `dsh-http-proxy` owns the policy, local call is the loop at `.../subprocess/src/index.ts:82` |
| `B03` | proxy overlay applied | each name the overlay carries replaces the inherited value in the user's own casing; a name the overlay marks `undefined` is deleted from the child env | `value === undefined` (`vendor/dsh-harness/packages/subprocess/subprocess/src/index.ts:83`) | `vendor/dsh-harness/packages/subprocess/subprocess/src/index.ts:83` | user exports only `https_proxy=socks5://127.0.0.1:1080`: child gets `https_proxy` verbatim and no `HTTPS_PROXY` | the `else` sets `env[name] = value` (`index.ts:84`) |
| `B04` | node proxy flag withheld | `NODE_USE_ENV_PROXY` is absent from the child env, so a child Node ignores the inherited proxy names and connects directly; non-Node children (`curl`, `git`) still read the kept value | `parsedByNode.some(name => overlay[name] !== undefined && !isSupportedProxyUrl(overlay[name]))` (`vendor/dsh-harness/packages/util/http-proxy/src/install.ts:300`) | `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:300` | `https_proxy=socks5://127.0.0.1:1080` kept for `curl`: child Node starts instead of exiting on the non-http scheme | cross: `dsh-http-proxy`; local call is the same loop at `.../subprocess/src/index.ts:82`; without this the child Node exits before running the program |
| `B05` | control channel not inherited | throws `Error` with message `subprocess control channel was not inherited`; fd 7 is never opened and the marker is already gone, so a retry also throws | `marker !== 'pipe'` (`vendor/dsh-harness/packages/subprocess/subprocess/src/control.ts:22`) | `vendor/dsh-harness/packages/subprocess/subprocess/src/control.ts:22` | a plain `node -e` importing `@deepseek-ai/dsh-subprocess/control` in a process the provider did not launch with `stdio.control: 'pipe'` | default; the marker is deleted before the check (`control.ts:21`) |
| `B06` | control channel requested | `handle.control` is a separate byte `Duplex`; the child-side opener returns a connected `Socket` on fd 7. Omitted → `control: undefined` and no control bytes exist | `control?: 'pipe'` (`vendor/dsh-harness/packages/subprocess/subprocess/src/types.ts:68`) | `vendor/dsh-harness/packages/subprocess/subprocess/src/types.ts:68` | `stdio: { stdin: 'ignore', stdout: 'inherit', stderr: 'inherit', control: 'pipe' }` | the provider sets `DSH_SUBPROCESS_CONTROL=pipe` and passes fd 7; native startup failure may still leave it absent (`types.ts:177`) |
| `B07` | stdout/stderr disposition | `'pipe'` exposes the raw `Readable` and no reader; `'inherit'` exposes nothing (child writes to the parent's descriptor); a collect object exposes only `handle.collected.<stream>` offset readers | `'pipe' \| 'inherit' \| SubprocessCollect` (`vendor/dsh-harness/packages/subprocess/subprocess/src/types.ts:60`) | `vendor/dsh-harness/packages/subprocess/subprocess/src/types.ts:60` | LSP host passes `stdout: 'pipe'` to frame JSON-RPC; bash executor passes `{ maxBytes: 65536, spill: { maxBytes: … } }` and calls `readFrom(0)` | dispatch is the provider's; `stdio` is required, so the seam has no unset default (`types.ts:62`) |
| `B08` | stdin disposition | `'pipe'` makes `handle.stdin` a `Writable`; `{ data }` writes the bytes and closes before the outcome; `'ignore'` leaves fd 0 on `/dev/null` | `'ignore' \| 'pipe' \| { readonly data: string }` (`vendor/dsh-harness/packages/subprocess/subprocess/src/types.ts:36`) | `vendor/dsh-harness/packages/subprocess/subprocess/src/types.ts:36` | `stdin: { data: 'y\n' }` for an unattended prompt | dispatch is the provider's; `handle.stdin` is `undefined` for the other two |
| `B09` | non-spawn rejection passthrough | the value is returned unchanged, so the caller's own classification (abort, sandbox, coded failure) survives | `!(error instanceof Error) \|\| error instanceof HarnessError` (`vendor/dsh-harness/packages/subprocess/subprocess/src/error.ts:71`) | `vendor/dsh-harness/packages/subprocess/subprocess/src/error.ts:71` | `subprocessSpawnFailure(abortError, 'bash')` returns the same `DOMException`; a raw string is returned as-is | first arm; a validator that runs before any errno inspection |
| `B10` | errno not a string | returned unchanged, so a non-errno rejection is never relabelled a spawn failure | `typeof errno !== 'string'` (`vendor/dsh-harness/packages/subprocess/subprocess/src/error.ts:73`) | `vendor/dsh-harness/packages/subprocess/subprocess/src/error.ts:73` | `Object.assign(new Error('exit'), { code: 1 })` | errno is read as `(error as { code?: unknown }).code` (`error.ts:72`) |
| `B11` | executable/cwd missing | a `SubprocessError` with `code: 'SUBPROCESS_SPAWN_NOT_FOUND'`, message `cannot start "<program>": the program or the working directory does not exist (<original message>)`, original kept as `cause` | `errno === 'ENOENT'` (`vendor/dsh-harness/packages/subprocess/subprocess/src/error.ts:75`) | `vendor/dsh-harness/packages/subprocess/subprocess/src/error.ts:75` | `spawn(['pwsh', …])` on a host without `pwsh` | `ENOENT` covers both the program and the `cwd`; the message names only the program |
| `B12` | other spawn failure | a `SubprocessError` with `code: 'SUBPROCESS_SPAWN_FAILED'`, message `cannot start "<program>": <original message>`, original kept as `cause` | falls through `if (errno === 'ENOENT')` (`vendor/dsh-harness/packages/subprocess/subprocess/src/error.ts:75`) with any other string `errno` | `vendor/dsh-harness/packages/subprocess/subprocess/src/error.ts:82` | `spawn` rejected with `EACCES` | default of the classifier; the last arm |

## Selection paths

```mermaid
flowchart TD
  E1(["scrubbedParentEnv()"])
  E2(["openInheritedControlChannel()"])
  E3(["subprocessSpawnFailure(error, program)"])
  E4(["ctx.subprocess.spawn(spec)"])
  P1{"value !== undefined && !SENSITIVE_ENV_PATTERN.test(key) && !key.toUpperCase().startsWith(DSH_ENV_PREFIX)<br/>vendor/dsh-harness/packages/subprocess/subprocess/src/index.ts:76"}
  P2{"policy === undefined || policy.source === 'none' || inherited === undefined<br/>vendor/dsh-harness/packages/util/http-proxy/src/install.ts:290"}
  P3{"value === undefined<br/>vendor/dsh-harness/packages/subprocess/subprocess/src/index.ts:83"}
  P4{"parsedByNode.some(name => overlay[name] !== undefined && !isSupportedProxyUrl(overlay[name]))<br/>vendor/dsh-harness/packages/util/http-proxy/src/install.ts:300"}
  P5{"marker !== 'pipe'<br/>vendor/dsh-harness/packages/subprocess/subprocess/src/control.ts:22"}
  P7{"!(error instanceof Error) || error instanceof HarnessError<br/>vendor/dsh-harness/packages/subprocess/subprocess/src/error.ts:71"}
  P8{"typeof errno !== 'string'<br/>vendor/dsh-harness/packages/subprocess/subprocess/src/error.ts:73"}
  P9{"errno === 'ENOENT'<br/>vendor/dsh-harness/packages/subprocess/subprocess/src/error.ts:75"}
  B01["B01 scrub: name dropped"]
  B02["B02 default: scrubbed ambient env, no proxy names"]
  B03["B03 overlay applied: set, or delete when undefined"]
  B04["B04 NODE_USE_ENV_PROXY withheld"]
  B05["B05 default: throws, marker consumed"]
  B06["B06 control Duplex on fd 7"]
  B07["B07 stdout/stderr: 'pipe' | 'inherit' | SubprocessCollect"]
  B08["B08 stdin: 'ignore' | 'pipe' | { data }"]
  B09["B09 rejection returned unchanged"]
  B10["B10 non-string errno returned unchanged"]
  B11["B11 SUBPROCESS_SPAWN_NOT_FOUND"]
  B12["B12 SUBPROCESS_SPAWN_FAILED"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P3
  P3 -- "yes: delete / no: set" --> B03
  E2 --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> B06
  E3 --> P7
  P7 -- "yes" --> B09
  P7 -- "no" --> P8
  P8 -- "yes" --> B10
  P8 -- "no" --> P9
  P9 -- "yes" --> B11
  P9 -- "no" --> B12
  E4 --> B06
  E4 --> B07
  E4 --> B08
```

## Invariants and traps

- The scrub is the single source of child environment for every spawner, including ones that cannot route
  through the service (MCP stdio transports, SDK-managed backends) — `scrubbedParentEnv` is a plain exported
  function for that reason (`vendor/dsh-harness/packages/subprocess/subprocess/src/index.ts:65`). A second
  scrub definition elsewhere is a divergence.
- Explicit `env` merges **after** the scrub, so a deliberately supplied credential or current `DSH_*` fact
  survives, and `undefined` acts as a tombstone removing an ambient entry
  (`vendor/dsh-harness/packages/subprocess/subprocess/src/types.ts:100`). The scrub itself only sees ambient
  environment; enforcement of the merge order is the provider's, not this file's.
- The `DSH_SUBPROCESS_CONTROL` marker is reserved: a caller-supplied value is rejected (`throw`) by the local
  provider at `vendor/dsh-harness/packages/subprocess/subprocess-local/src/control-spawn.ts:30`, and the
  marker is deleted on every open attempt (`.../subprocess/src/control.ts:21`), so a failed open is not
  retryable and the channel can never be reopened inside one process.
- `SENSITIVE_ENV_PATTERN` matches `KEY`, `PASSWORD`, `SECRET`, `TOKEN` anywhere in the name
  (`.../subprocess/src/index.ts:54`), so `MONKEY`, `KEYSTONE`, and `TOKENIZER_*` are also dropped; false
  positives are the deliberate cost and must be carried by an explicit `env` entry.
- Both scrubs are case-insensitive (`key.toUpperCase()` at `.../subprocess/src/index.ts:76`) because Windows
  environment names are; a lowercase `dsh_*` name on POSIX is dropped as well.
- One implementation per context: `super(ctx, 'subprocess')`
  (`vendor/dsh-harness/packages/subprocess/subprocess/src/index.ts:126`) makes a second provider load reject
  with `service "subprocess" has been registered`; there is no provider selection inside the seam.
- Collected readers are offset-based and non-consuming, and stay readable after exit
  (`.../subprocess/src/types.ts:142`); a read whose offset slid out of the tail returns `lossy: true` and
  `spillPath` only when a spill file was configured and is intact — with no `spill`, the lost head is
  unrecoverable (`.../subprocess/src/types.ts:48`).
- `SubprocessOutcome` deliberately carries no timeout/cancellation classification and no output
  (`.../subprocess/src/types.ts:116`); a consumer that needs a cause reads the abort signal it owns.
- `graceMs` must be positive, finite, and no greater than `MAX_TIMER_DELAY_MS`
  (`.../subprocess/src/types.ts:92`); `waitForExit` resolves `false` when its signal aborts first and rejects
  when the provider can no longer observe the range (`.../subprocess/src/types.ts:195`). The validating and
  observing code is the provider's.
- `argv` is never shell-interpreted here (`.../subprocess/src/types.ts:78`); a consumer wanting shell
  semantics passes `['bash', '-c', command]` itself.

## Verify

```
pnpm vitest run packages/subprocess/subprocess/tests
pnpm run typecheck
node --import tsx -e "import('./packages/subprocess/subprocess/src/index.ts').then(m => console.log(Object.keys(m.scrubbedParentEnv()).filter(k => /PROXY/i.test(k))))"
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The implementations live in sibling
units `vendor/dsh-harness/packages/subprocess/subprocess-local/` (POSIX/portable spawn, runner, control
channel) and `vendor/dsh-harness/packages/subprocess/win32-process/` (Windows process trees); their branches
are theirs, recorded here only at the boundary rows `B06`, `B07`, `B08`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/subprocess/subprocess`
<!-- study:end -->
