# @deepseek-ai/dsh-util-ripgrep

<!-- study:begin -->
## Scope

Resolves the packaged ripgrep executable and runs it through the composed subprocess provider, so a search consumer can start `rg` without a shell, a system `rg` install, or an ambient rg config. Callers get one of three things: an absolute executable path; a live `SubprocessHandle` whose argv has the executable and `--no-config` prepended; or newline-/NUL-framed UTF-8 records delivered to a synchronous callback with a `stopped` fact when that callback asked to stop. The package never classifies exit codes, owns deadlines, or cancels work — the consumer (`packages/fs/tool-fs-search`, `packages/api/workspace-files`) does.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `resolveRgPath` | `await resolveRgPath(): Promise<string>` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:14` |
| exported fn `spawnRipgrep` | `await spawnRipgrep(subprocess, { argv: ['--files'], cwd, graceMs, stdio, signal })` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:38` |
| exported fn `readRipgrepLines` | `await readRipgrepLines(handle, '\0', (path) => boolean)` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:61` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | memoized resolution | the returned path is fixed for the process lifetime; a rejection is cached too, so a later call rejects with the first error and never retries | `rgPathPromise ??=` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:15` | call `resolveRgPath()` twice with `@vscode/ripgrep` unresolvable: both reject, one resolution attempt | cache hit is observable only through the sticky failure |
| `B02` | sidecar executable | resolves to `<execPath>-rg` beside the running executable instead of the node_modules binary | `'pkg' in process && existsSync(executableSidecar)` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:20` | single-file SDK runtime at `/runtime/dsh` with `/runtime/dsh-rg` present returns the sidecar | `tests/path.spec.ts:36` |
| `B03` | Windows sidecar name | the sidecar path is `<executable.dir>/<executable.name>-rg.exe` | `process.platform === 'win32'` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:17` | `process.execPath = 'C:\\runtime\\…-win-x64.exe'` resolves `…-win-x64-rg.exe` | pairs with `B02`; the name is parsed from `process.execPath`, not from a literal |
| `B04` | packaged without sidecar | a `pkg` runtime whose sidecar file is absent silently falls through to the `@vscode/ripgrep` path | `existsSync(executableSidecar)` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:20` | `pkg` defined, `existsSync` false returns `dependency.rgPath` | `tests/path.spec.ts:68`; the Electron rewrite at `:22` still applies to this fallback |
| `B05` | Electron unpacked path | the resolved path has `.asar` rewritten to `.asar.unpacked`, so the spawn targets a real file outside the archive | `process.versions.electron === undefined` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:22` | Electron app whose dependency path contains `app.asar/dsh/node_modules/@vscode/ripgrep/bin/rg` | `tests/path.spec.ts:81`; the false arm is the rewrite |
| `B06` | plain dependency path | returns the `@vscode/ripgrep` `rgPath` byte-for-byte | `process.versions.electron === undefined` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:22` | ordinary Node host with no `pkg` and no Electron | default; `tests/path.spec.ts:60` |
| `B07` | argv rewrite | the spawned process runs `<executable> --no-config <caller argv…>`, so ambient config cannot enable a preprocessor | `argv: [executable, '--no-config', ...spec.argv]` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:40` | `spawnRipgrep({spawn}, { argv: ['--files'], … })` calls `spawn` with `[rgPath, '--no-config', '--files']` | default; `tests/stream.spec.ts:16`; `cwd`, `stdio`, `env`, `graceMs` and `signal` are forwarded untouched |
| `B08` | resolution fails before spawn | the call rejects and no process is started; importing the package still succeeds | `(await import('@vscode/ripgrep')).rgPath` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:21` | platform package missing from `node_modules` | delegated to the dependency; local call site is `await resolveRgPath()` at `:39` |
| `B09` | synchronous spawn failure | the provider's error propagates unchanged, not wrapped | `subprocess.spawn({ ...spec, argv: [executable, '--no-config', ...spec.argv] })` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:40` | provider `spawn()` throws `new Error('cannot spawn')`; caller receives that same object | delegated to `@deepseek-ai/dsh-subprocess`; local call site is the `return` at `:40` |
| `B10` | stdout not piped | terminates the handle, awaits its outcome, then rejects `ripgrep requires piped stdout` | `stdout === undefined` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:67` | caller passed `stdout: 'ignore'` and then called `readRipgrepLines` | `tests/stream.spec.ts:61`; the terminate happens before the throw |
| `B11` | separator framing | one record per separator; `'\0'` keeps a path containing `\n` in one record, `'\n'` splits it | `(end = pending.indexOf(separator)) !== -1` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:81` | `'雪\0two\0tail'` with `'\0'` yields three callbacks | `tests/stream.spec.ts:33`; separators are literal, `\r` is not stripped |
| `B12` | early termination | result has `stopped: true`, the process is terminated, and no further record reaches the callback while buffered chunks drain | `!onLine(line)` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:84` | workspace-files returns false at `spec.maxEntries` (`packages/api/workspace-files/src/search.ts:91`) | drain guard is `if (stopped) continue` at `:78`; `tests/stream.spec.ts:43` |
| `B13` | unterminated tail | a non-empty final record with no trailing separator is still delivered, and its false return also stops | `pending.length > 0` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:92` | stream emits `'last'` with no newline: one callback | `tests/stream.spec.ts:51`; an empty tail emits no `''` record |
| `B14` | failure cleanup | rejects only after `terminate()`, `stdout.destroy()` and `waitForExit()`, so the consumer sees a quiescent range | `!completed` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:102` | callback throws `new Error('consumer failed')` on the first record | `tests/stream.spec.ts:68`, `:76`; a provider rejection settles even with stdout open |
| `B15` | completed read | resolves `{ outcome, stopped: false }` after stdout, `handle.done` and `waitForExit()` all settle | `const [, outcome] = await Promise.all([reading, handle.done])` | `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:98` | empty stream: `{ stopped: false, outcome: { exitCode: 0, signal: null } }` | default; exit codes and cancellation remain consumer-owned |

## Selection paths

```mermaid
flowchart TD
  E1(["await resolveRgPath()"])
  P1{"rgPathPromise ??=<br/>vendor/dsh-harness/packages/util/ripgrep/src/index.ts:15"}
  B01["B01 memoized resolution (cached failure)"]
  P2{"'pkg' in process<br/>vendor/dsh-harness/packages/util/ripgrep/src/index.ts:20"}
  P3{"existsSync(executableSidecar)<br/>vendor/dsh-harness/packages/util/ripgrep/src/index.ts:20"}
  B04["B04 packaged without sidecar"]
  P4{"process.platform === 'win32'<br/>vendor/dsh-harness/packages/util/ripgrep/src/index.ts:17"}
  B03["B03 Windows sidecar name"]
  B02["B02 sidecar executable"]
  P5{"process.versions.electron === undefined<br/>vendor/dsh-harness/packages/util/ripgrep/src/index.ts:22"}
  B05["B05 Electron unpacked path"]
  B06["B06 plain dependency path (default)"]
  E2(["await spawnRipgrep(subprocess, spec)"])
  P6{"(await import('@vscode/ripgrep')).rgPath<br/>vendor/dsh-harness/packages/util/ripgrep/src/index.ts:21"}
  B08["B08 resolution fails before spawn"]
  P7{"argv: [executable, '--no-config', ...spec.argv]<br/>vendor/dsh-harness/packages/util/ripgrep/src/index.ts:40"}
  B09["B09 synchronous spawn failure"]
  B07["B07 argv rewrite (default)"]
  E3(["await readRipgrepLines(handle, separator, onLine)"])
  P8{"stdout === undefined<br/>vendor/dsh-harness/packages/util/ripgrep/src/index.ts:67"}
  B10["B10 stdout not piped"]
  P9{"(end = pending.indexOf(separator)) !== -1<br/>vendor/dsh-harness/packages/util/ripgrep/src/index.ts:81"}
  P12{"!onLine(line)<br/>vendor/dsh-harness/packages/util/ripgrep/src/index.ts:84"}
  B12["B12 early termination"]
  B11["B11 separator framing"]
  P13{"pending.length > 0<br/>vendor/dsh-harness/packages/util/ripgrep/src/index.ts:92"}
  B13["B13 unterminated tail"]
  P14{"!completed<br/>vendor/dsh-harness/packages/util/ripgrep/src/index.ts:102"}
  B14["B14 failure cleanup"]
  B15["B15 completed read (default)"]
  E1 --> P1
  P1 -- "set" --> B01
  P1 -- "unset" --> P2
  P2 -- "true" --> P3
  P2 -- "false" --> P5
  P3 -- "true" --> P4
  P3 -- "false" --> B04
  P4 -- "true" --> B03
  P4 -- "false" --> B02
  P5 -- "false" --> B05
  P5 -- "true" --> B06
  E2 --> P6
  P6 -- "rejects" --> B08
  P6 -- "resolves" --> P7
  P7 -- "throws" --> B09
  P7 -- "returns" --> B07
  E3 --> P8
  P8 -- "true" --> B10
  P8 -- "false" --> P9
  P9 -- "true" --> P12
  P9 -- "false" --> P13
  P12 -- "true" --> B12
  P12 -- "false" --> B11
  P13 -- "true" --> B13
  P13 -- "false" --> P14
  P14 -- "true" --> B14
  P14 -- "false" --> B15
```

## Invariants and traps

- Every spawn prepends the executable and `--no-config`; a caller cannot opt out, and `spec.argv` must therefore contain only rg arguments — enforced at `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:40`.
- Resolution is memoized per process *including its rejection*: one bad `@vscode/ripgrep` install poisons every later search in that process until restart — enforced at `vendor/dsh-harness/packages/util/ripgrep/src/index.ts:15` (`tests/path.spec.ts:34` asserts both calls reject).
- `--no-config` is the only defence against an ambient `rg` preprocessor; there is no `--no-ignore` and no environment scrubbing here — the subprocess provider owns env, the caller owns ignore flags (`packages/api/workspace-files/src/search.ts:81`).
- Records are decoded as UTF-8 (`stdout.setEncoding('utf8')` at `:72`), so a filename that is not valid UTF-8 arrives with U+FFFD and cannot be opened by that string; newline-bearing names require the `'\0'` separator, not `'\n'`.
- After the callback returns false, chunks are drained but not parsed (`if (stopped) continue` at `:78`); replacing that drain with an early `return` would leave `handle.done` unobserved and hang the promise at `:98`.
- Every settle path — success, callback throw, stream error, provider rejection — awaits `handle.waitForExit()` (`:107`) and the two `Promise.allSettled` calls; a caller that assumes `readRipgrepLines` returns before the process range is gone will leak.
- `spawnRipgrep` does not classify the outcome: `exitCode`, `signal` and `stopped` are facts the consumer interprets (workspace-files treats `stopped` as success and suppresses the exit-code check).
- Resolution has no system-`rg` lookup and no remote fallback, so a remote subprocess provider without the co-located binary fails at spawn — not enforced, by design (README "Known Limitations").

## Verify

```
pnpm vitest run packages/util/ripgrep/tests/path.spec.ts
pnpm vitest run packages/util/ripgrep/tests/stream.spec.ts
```

Both run from `vendor/dsh-harness`; they mock the subprocess provider and `node:fs`, so no rg binary is needed.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds one module (`index.ts`) and the tests live at package level under `tests/`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/util/ripgrep`
<!-- study:end -->
