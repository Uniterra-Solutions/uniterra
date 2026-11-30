# @deepseek-ai/dsh-win32-process

<!-- study:begin -->
## Scope

A leaf library, not a Cordis service: the caller is an importer, and what it gets is typed Win32 process, pipe, stdio, and Job Object operations over the repository's single Koffi binding table. Two consumers split it: the Windows ACL sandbox creates restricted-token children (`spawnPipedProcess` at `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/spawn.ts:34`, `spawnInheritedJobProcess` at `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/spawn.ts:49`), and the ordinary subprocess runner creates current-token children in a kill-on-close Job (`vendor/dsh-harness/packages/subprocess/subprocess-local/src/spawn-runner.ts:62`). Neither policy nor public child behaviour lives here: cancellation, output limits, async scheduling, and final handle closure stay with the consumer. Importing the types is portable; resolving the binding table loads `kernel32.dll` and `advapi32.dll` (`vendor/dsh-harness/packages/subprocess/win32-process/src/ffi.ts:260`) and fails off Windows.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Exported spawn — restricted token, inherited stdio | `spawnInheritedJobProcess(api, options)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:532` |
| Exported spawn — current token, runner fds | `spawnCurrentTokenJobProcess(api, options)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:554` |
| Exported spawn — restricted token, anonymous pipes | `spawnPipedProcess(api, options)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:209` |
| Exported pipe drain | `drainPipe(api, handle)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:287` |
| Exported exit poll | `pollProcessExit(api, process)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:590` |
| Exported Job quiescence | `isJobEmpty(api, job)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:609` |
| Command-line builder (subpath `./src/*` only, absent from the barrel `src/index.ts`) | `quoteArg(argument)`, `buildCommandLine(program, args)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:26` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | empty argv entry | command line carries `""` for that slot | `argument === ''` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:27` | `quoteArg('')` → `""` | a space-only argument would instead take the quoted path |
| `B02` | bare argv entry | argument returned verbatim, no quotes added | `!/[\s"]/u.test(argument)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:28` | `quoteArg('C:/tmp/a')` → `C:/tmp/a` | default for ordinary arguments |
| `B03` | piped spawn create failure | throws `Win32Error('CreateProcessAsUserW')` with `command:`/`cwd:` detail; every pipe end created so far is closed | `if (created === 0)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:247` | restricted token without `SeAssignPrimaryTokenPrivilege` | same class as `B05`; this path never reaches a Job |
| `B04` | piped spawn null handle result | terminates the returned process, closes both handles, throws plain `Error` naming the pid | `if (info.hProcess === null \|\| info.hThread === null)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:252` | `CreateProcessAsUserW` returns 1 with `hThread` NULL | no `Win32Error`: the call succeeded |
| `B05` | Job spawn create failure | throws `Win32Error` named by `createName`, after closing the Job and freeing the structs | `if (created === 0)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:480` | `CreateProcessW` rejected for a missing `applicationName` | identical shape to `B03` on the Job path |
| `B06` | Job spawn null handle result | terminates the process, closes the Job, throws `Error` naming pid and `createName` | `if (info.hProcess === null \|\| info.hThread === null)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:496` | suspended child created with a null process handle | Job never receives a member |
| `B07` | Job assignment rejected | suspended child terminated, thread/process/Job handles closed, `Win32Error('AssignProcessToJobObject')` | `if (api.assignProcessToJobObject(job, info.hProcess) === 0)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:503` | runner already inside a non-breakaway Job | target never runs; the suspended child is killed first |
| `B08` | resume rejected | `Win32Error('ResumeThread')`; child and Job handles closed, no process returned | `if (api.resumeThread(info.hThread) === 0xFFFFFFFF)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:511` | thread handle revoked between create and resume | the caller gets no handle, so it cannot settle the child |
| `B09` | no control pipe | child's CRT table gets only stdin/stdout/stderr; `cbReserved2`/`lpReserved2` stay unset | `descriptors.control === undefined` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:408` | `spawnCurrentTokenJobProcess` without `stdio.control` | the inherited path's counterpart is `controlFileDescriptor === undefined` at `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:382` |
| `B10` | control descriptor is not a pipe | throws `Error('subprocess control descriptor is not a Windows pipe')` before any child exists | `fd === stdio.control.fileDescriptor && kind !== FILE_TYPE_PIPE` | `vendor/dsh-harness/packages/subprocess/win32-process/src/control-stdio.ts:40` | fd 7 wired to a console handle | raised while encoding the CRT table, so the Job is closed by the caller |
| `B11` | carrier descriptor unreadable | throws `Error` naming the selector and fd; nothing is spawned | `isNullPtr(handle)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:391` | `stdio.stdout` closed before the runner spawns | also fires for the two `uv_get_osfhandle` sentinel values on the next lines |
| `B12` | pipe drained to EOF | resolves the complete `Buffer`, closes the read handle; previously accumulated chunks are returned, not discarded | `if (win32Code === abi.ERROR_BROKEN_PIPE \|\| win32Code === abi.ERROR_NO_DATA) break` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:299` | child exits and the write end closes | default of `drainPipe` |
| `B13` | pipe read rejected | rejects `Win32Error('ReadFile', 'drain failure after N chunk(s)')`; read handle still closed | `if (api.readFile(handle, chunk, chunk.length, countSlot, null) === 0)` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:305` | broken pipe races `PeekNamedPipe` | partial chunks are lost with the rejection |
| `B14` | process still running | returns `undefined`; the caller's process handle stays open | `if (waitResult === abi.WAIT_TIMEOUT) return undefined` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:592` | zero-time poll of a live child | default of `pollProcessExit`; the signalled arm returns the exit code |
| `B15` | Job has no active processes | returns `true` once `ActiveProcesses` is zero; `false` while any member lives | `information.readUInt32LE(abi.JOBOBJECT_BASIC_ACCOUNTING_ACTIVE_PROCESSES_OFFSET) === 0` | `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:620` | direct child exited and no grandchild remains | the true arm is what lets the runner release the Job |

Excluded, because the caller cannot tell the branches apart: `if (available > 0)` (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:303`) is a drain loop guard — the caller sees the same bytes either way; `if (!owned.delete(handle)) return` (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:167`) is internal ownership bookkeeping; `if (api.setHandleInformation(handle, abi.HANDLE_FLAG_INHERIT, abi.HANDLE_FLAG_INHERIT) === 0)` (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:225`, `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:438`) and `if (api.createPipe(readSlot, writeSlot, null, 0) === 0)` (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:148`) surface the same `ok` versus `Win32Error` as `B03`; `waitForProcessExit` (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:325`), `terminateJob` (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:629`), `closeHandleChecked` (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:639`) and `probeCurrentTokenJobSupport` (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:579`) are one checked Win32 call each, with no field or state besides success and `Win32Error`; `loadWin32ProcessBindings` and `extendWin32ProcessBindings` (`vendor/dsh-harness/packages/subprocess/win32-process/src/ffi.ts:331`, `vendor/dsh-harness/packages/subprocess/win32-process/src/ffi.ts:321`) differ only in which cached table they return; `if (cachedTypes !== undefined) return cachedTypes` (`vendor/dsh-harness/packages/subprocess/win32-process/src/ffi.ts:142`) is a cache hit; `return length === 0 ? '' : buffer.subarray(0, length * 2).toString('utf16le').trim()` (`vendor/dsh-harness/packages/subprocess/win32-process/src/ffi.ts:353`) only chooses `Win32Error` message text; `compareWindowsEnvironmentKeys` (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:63`) is a total order over folded keys, so every key order is deterministic.

## Selection paths

Spawn lifecycle — the piped path ends at the pipes, the Job paths end at assignment and resume.

```mermaid
flowchart TD
  E1(["spawnPipedProcess(api, options)"])
  A1{"if (created === 0)<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:247"}
  A2{"if (info.hProcess === null || info.hThread === null)<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:252"}
  OK1(["pid, process, stdoutRead, stderrRead"])
  B03["B03 piped spawn create failure"]
  B04["B04 piped spawn null handle result"]
  E1 --> A1
  A1 -- "yes" --> B03
  A1 -- "no" --> A2
  A2 -- "yes" --> B04
  A2 -- "no" --> OK1

  E2(["spawnCurrentTokenJobProcess(api, options)"])
  A4{"isNullPtr(handle)<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:391"}
  B11["B11 carrier descriptor unreadable"]
  E2 --> A4
  A4 -- "yes" --> B11
  A4 -- "no" --> A5

  E3(["spawnInheritedJobProcess(api, options)"])
  A5{"descriptors.control === undefined<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:408"}
  B09["B09 no control pipe"]
  A6{"fd === stdio.control.fileDescriptor && kind !== FILE_TYPE_PIPE<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/control-stdio.ts:40"}
  B10["B10 control descriptor is not a pipe"]
  E3 --> A5
  A5 -- "yes" --> B09
  A5 -- "no" --> A6
  A6 -- "yes" --> B10
  A6 -- "no" --> A7

  A7{"if (created === 0)<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:480"}
  B05["B05 Job spawn create failure"]
  A8{"if (info.hProcess === null || info.hThread === null)<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:496"}
  B06["B06 Job spawn null handle result"]
  A9{"if (api.assignProcessToJobObject(job, info.hProcess) === 0)<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:503"}
  B07["B07 Job assignment rejected"]
  A10{"if (api.resumeThread(info.hThread) === 0xFFFFFFFF)<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:511"}
  B08["B08 resume rejected"]
  OK2(["pid, process, job"])
  A7 -- "yes" --> B05
  A7 -- "no" --> A8
  A8 -- "yes" --> B06
  A8 -- "no" --> A9
  A9 -- "yes" --> B07
  A9 -- "no" --> A10
  A10 -- "yes" --> B08
  A10 -- "no" --> OK2
```

Command line, drain, poll, and quiescence.

```mermaid
flowchart TD
  Q0(["quoteArg(argument)"])
  Q1{"argument === ''<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:27"}
  B01["B01 empty argv entry"]
  Q2{"!/[\s&quot;]/u.test(argument)<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:28"}
  B02["B02 bare argv entry"]
  Q3["quoted, backslashes doubled (:29-44)"]
  Q0 --> Q1
  Q1 -- "yes" --> B01
  Q1 -- "no" --> Q2
  Q2 -- "yes" --> B02
  Q2 -- "no" --> Q3

  D0(["drainPipe(api, handle)"])
  D1{"peeked === 0<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:297"}
  D2{"if (win32Code === abi.ERROR_BROKEN_PIPE || win32Code === abi.ERROR_NO_DATA) break<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:299"}
  B12["B12 pipe drained to EOF"]
  ERR1(["throwLastError PeekNamedPipe (:300)"])
  D4{"if (api.readFile(handle, chunk, chunk.length, countSlot, null) === 0)<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:305"}
  B13["B13 pipe read rejected"]
  D0 --> D1
  D1 -- "yes" --> D2
  D2 -- "yes" --> B12
  D2 -- "no" --> ERR1
  D1 -- "no" --> D4
  D4 -- "yes" --> B13
  D4 -- "no" --> D1

  P0(["pollProcessExit(api, process)"])
  P1{"if (waitResult === abi.WAIT_TIMEOUT) return undefined<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:592"}
  B14["B14 process still running"]
  P2(["signalled: exit code (:597)"])
  P0 --> P1
  P1 -- "yes" --> B14
  P1 -- "no" --> P2

  J0(["isJobEmpty(api, job)"])
  J1{"information.readUInt32LE(abi.JOBOBJECT_BASIC_ACCOUNTING_ACTIVE_PROCESSES_OFFSET) === 0<br/>vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:620"}
  B15["B15 Job has no active processes"]
  J2(["false: a member is still running"])
  J0 --> J1
  J1 -- "yes" --> B15
  J1 -- "no" --> J2
```

## Invariants and traps

- Handle ownership transfers exactly once: the two pipe read ends are removed from `owned` before the return (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:263-264`) so the catch-all close in the `catch` cannot close what the caller now owns; every other pipe end is closed first (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:258-261`), and the process handle is closed only by the caller or by `waitForProcessExit`.
- Target code must not run before the Job exists: `CREATE_SUSPENDED` is set on both Job paths (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:542`, `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:567`), the assign (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:503`) precedes the resume (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:511`), and a rejected assign terminates the still-suspended child first (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:505`). Not enforced: an external kill of the runner between create and assign leaves a suspended child behind.
- `CreateProcessAsUserW` must receive a NULL environment block: `lpEnvironment` is passed as `null` at `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:195` and typed `environment: null` at `vendor/dsh-harness/packages/subprocess/win32-process/src/ffi.ts:82`; an explicit block through Koffi fails with `ERROR_INVALID_PARAMETER`, so the sandbox mutates its own environment instead. The ordinary path is the opposite: it must pass a sorted, double-NUL-terminated UTF-16LE block (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:66-70`, sort at `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:67`) because it sets `CREATE_UNICODE_ENVIRONMENT` (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:567`).
- Temporary handle inheritability is restored in a `finally` and that restoration is deliberately swallowed so cleanup cannot mask the child's outcome (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:475-478`); Node clears stdio inheritability at startup through `uv_disable_stdio_inheritance`, so an early return that skips the restore leaves the runner's own handles inheritable.
- Windows start hidden without changing console inheritance: `STARTF_USESTDHANDLES | STARTF_USESHOWWINDOW` with `SW_HIDE` (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:455-456`); adding `CREATE_NO_WINDOW` or `CREATE_NEW_CONSOLE` can fail restricted-token DLL initialization.
- The CRT descriptor-table buffer must outlive `CreateProcess`: allocated at `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:448` and freed only in the `finally` at `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:474`. The control descriptor is fixed at fd 7 by the type (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:97`, `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:105`) and must resolve to a pipe (`vendor/dsh-harness/packages/subprocess/win32-process/src/control-stdio.ts:40`).
- `quoteArg` doubles trailing backslashes and escapes an embedded quote with an odd backslash count (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:36-39`), and `buildCommandLine` joins entries with one space (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:54`); every child's argv depends on it, and the bare-argument fast path at `vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:28` returns a value no quoting ever touches.
- Settlement ownership is split and asymmetric: `drainPipe` closes its read handle unconditionally (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:315`) and `waitForProcessExit` closes the process handle (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:336`), while `pollProcessExit` deliberately does not (`vendor/dsh-harness/packages/subprocess/win32-process/src/process.ts:598-600`). A second drain, wait, or close on the same handle is a use-after-close; nothing guards it.
- The Koffi struct layouts are asserted against the header-probe sizes on first native use (`vendor/dsh-harness/packages/subprocess/win32-process/src/ffi.ts:157`, `vendor/dsh-harness/packages/subprocess/win32-process/src/ffi.ts:160` against `vendor/dsh-harness/packages/subprocess/win32-process/src/abi.ts:50-51`); the throw happens on the first allocation, not at import.

## Verify

```sh
pnpm run test -- packages/subprocess/win32-process   # unit specs, fake binding tables on non-Windows hosts
pnpm run typecheck
# header evidence for src/abi.ts, from this package directory, Windows only:
g++ -std=c++20 -municode -O2 -o abi-probe.exe verify/abi-probe.cpp && ./abi-probe.exe
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `vendor/dsh-harness/packages/subprocess/win32-process/verify/abi-probe.cpp` is header evidence for `src/abi.ts`, not a package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/subprocess/win32-process`
<!-- study:end -->
