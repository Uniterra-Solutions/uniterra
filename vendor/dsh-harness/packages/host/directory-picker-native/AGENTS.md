# @deepseek-ai/dsh-host-directory-picker-native

<!-- study:begin -->
## Scope

The native-OS-chooser backend of the directory-picker seam. A caller that picks gets exactly one platform chooser opened on the host's display and a promise that resolves to the chosen absolute path or `null` on cancel; every other outcome is a rejection (`native directory picker aborted`, `no supported native directory picker found (install zenity or kdialog)`, `native directory picker is unsupported on {platform}`, `win32 folder dialog failed: …`). The chooser always runs out of process — `osascript`, `zenity`, `kdialog`, or the koffi/COM dialog child — so the host event loop never blocks on the modal dialog. Only viable when an operator sits at the host's screen; remote deployments compose the browse backend instead.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis service `ctx.directoryPicker` (plugin default export `NativeDirectoryPicker`) | `ctx.plugin(NativeDirectoryPicker)` then `ctx.get('directoryPicker').capability().pick(signal)` | `vendor/dsh-harness/packages/host/directory-picker-native/src/index.ts:23` |
| exported fn `pickNativeDirectory(signal, internals?)` | `import { pickNativeDirectory } from '@deepseek-ai/dsh-host-directory-picker-native'` | `vendor/dsh-harness/packages/host/directory-picker-native/src/native-picker.ts:93` |
| exported fn `pickWin32Directory(signal, internals?)` | `import { pickWin32Directory } from '@deepseek-ai/dsh-host-directory-picker-native/src/win32-dialog.ts'` | `vendor/dsh-harness/packages/host/directory-picker-native/src/win32-dialog.ts:66` |
| exported fn `runFolderDialog(bindings, title, onShowing)` | imported by the dialog child only (also `src/*` subpath export) | `vendor/dsh-harness/packages/host/directory-picker-native/src/win32-dialog-logic.ts:119` |
| package export `./worker` (CJS dialog child) | `node lib/worker.cjs` with `DSH_DIALOG_TITLE` set and an IPC channel | `vendor/dsh-harness/packages/host/directory-picker-native/src/win32-dialog-worker.ts:44` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | stable `native` capability | consumers get `kind === 'native'` and the same object on every `capability()` call, so a flow may capture it once | `kind: 'native',` | `vendor/dsh-harness/packages/host/directory-picker-native/src/index.ts:25` | workspace flow reads `capability().kind` to label the interaction as a host-display pick | `pick` is a one-line forward to `pickNativeDirectory(signal)` (`src/index.ts:27`); registration lives with the fiber, so `ctx.get('directoryPicker')` is `undefined` after dispose |
| `B02` | macOS scripted panel | one AppKit `NSOpenPanel` opens via `osascript -l JavaScript`; resolves the selected path | `platform === 'darwin'` + `internals.platform ?? process.platform` (`src/native-picker.ts:97`) | `vendor/dsh-harness/packages/host/directory-picker-native/src/native-picker.ts:100` | `pick(signal)` on macOS, operator picks `/Users/me/work` | the panel installs an Edit menu so ⌘C/⌘V/⌘A/⌘X work in its text fields; a cancel prints an empty line and only an OK response reads `URLs` (`src/native-picker.ts:62`) |
| `B03` | Windows child dialog | delegates the pick to `pickWin32Directory(signal)`; the host event loop stays live | `platform === 'win32'` | `vendor/dsh-harness/packages/host/directory-picker-native/src/native-picker.ts:105` | `pick(signal)` on win32 | delegates to `src/win32-dialog.ts` (B10–B14); no PowerShell fallback tier — every child failure surfaces as-is (`src/native-picker.ts:107-110`) |
| `B04` | zenity chooser | a Zenity directory dialog opens and resolves its stdout path | `platform === 'linux'` | `vendor/dsh-harness/packages/host/directory-picker-native/src/native-picker.ts:115` | `pick(signal)` on Linux with zenity installed | default Linux tier; runs without a shell (`runNativeCommand`, `src/native-picker.ts:117`) |
| `B05` | zenity cancel | resolves `null`, not an error | `errorCode(error) === 1` | `vendor/dsh-harness/packages/host/directory-picker-native/src/native-picker.ts:123` | operator presses Cancel/Esc in zenity | exit code 1 is the cancel vocabulary of both Linux tools; an aborted signal re-throws first (`src/native-picker.ts:122`) |
| `B06` | kdialog fallback | a KDialog chooser opens instead of failing when zenity is absent | `errorCode(error) === 'ENOENT'` | `vendor/dsh-harness/packages/host/directory-picker-native/src/native-picker.ts:80` | Linux host with KDialog but no zenity | predicate factored into `isMissingCommand`; the local call site is `src/native-picker.ts:124` |
| `B07` | kdialog cancel | resolves `null` | `errorCode(error) === 1` | `vendor/dsh-harness/packages/host/directory-picker-native/src/native-picker.ts:134` | operator presses Cancel in the kdialog fallback | second copy of the cancel predicate, so a change to one must change both (B05) |
| `B08` | no Linux chooser installed | rejects with `no supported native directory picker found (install zenity or kdialog)` | `isMissingCommand(error)` | `vendor/dsh-harness/packages/host/directory-picker-native/src/native-picker.ts:135` | minimal Linux container with neither binary on `PATH` | documented as an actionable rejection, not a typed-path fallback (README "Known Limitations") |
| `B09` | unsupported platform | rejects with `native directory picker is unsupported on {platform}`; no chooser opens | `native directory picker is unsupported on ${platform}` | `vendor/dsh-harness/packages/host/directory-picker-native/src/native-picker.ts:142` | `pickNativeDirectory(signal, { platform: 'freebsd' })` | **default of `pickNativeDirectory`**: reached when no platform arm matched |
| `B10` | win32 pre-aborted pick | rejects `native directory picker aborted` and spawns no child at all | `if (signal.aborted) throw new Error('native directory picker aborted')` | `vendor/dsh-harness/packages/host/directory-picker-native/src/win32-dialog.ts:70` | a connection already torn down calls `pick(signal)` | **default guard of `pickWin32Directory`**: the only path that returns before `spawnWorker` (`src/win32-dialog.ts:75`) |
| `B11` | win32 dialog result | resolves the selected path, or `null` when the child reports a cancelled dialog | `case 'done':` | `vendor/dsh-harness/packages/host/directory-picker-native/src/win32-dialog.ts:132` | operator picks a folder in the `IFileOpenDialog` | child maps `HRESULT_CANCELLED` to `path: null` (B15), so cancel and pick share this arm |
| `B12` | win32 abort raced a pick | rejects `native directory picker aborted` even though the child returned a path | `if (signal.aborted)` | `vendor/dsh-harness/packages/host/directory-picker-native/src/win32-dialog.ts:134` | caller aborts while the operator is clicking OK | abort wins over the returned path in this arm; the reverse order settles at `B11` |
| `B13` | win32 abort budget exhausted | kills the child and rejects `native directory picker aborted (dialog unresponsive; worker killed)` after ~20 × 150 ms | `attempts > CLOSE_MAX_ATTEMPTS` | `vendor/dsh-harness/packages/host/directory-picker-native/src/win32-dialog.ts:108` | child wedged in COM init and never sent `showing` | the retry loop is unconditional, so an abort before `showing` still terminates (`src/win32-dialog.ts:106`); `WM_CLOSE` is posted to the thread id from `case 'showing'` (`src/win32-dialog.ts:127`) |
| `B14` | win32 dialog failure | rejects `win32 folder dialog failed: {message}` (stack string from the child) | `case 'error':` | `vendor/dsh-harness/packages/host/directory-picker-native/src/win32-dialog.ts:138` | `CoCreateInstance(FileOpenDialog)` refuses, or `Show` returns a failing HRESULT | a child that exits without reporting (missing `DSH_DIALOG_TITLE`, IPC sever) rejects with `worker exited before reporting a result` instead (`src/win32-dialog.ts:153`) |
| `B15` | dismissed Windows dialog | `runFolderDialog` returns `null`, which the child posts as `{kind:'done',path:null}` | `shown === HRESULT_CANCELLED` | `vendor/dsh-harness/packages/host/directory-picker-native/src/win32-dialog-logic.ts:136` | operator presses Cancel/Esc in the COM dialog | **default of `runFolderDialog`** — the dismiss path; `WM_CLOSE` from B13 lands here, so an aborted dialog unwinds as a cancel |

Excluded, with reasons: `case 'showing'` (`src/win32-dialog.ts:127`) is the abort lever, observable only through `B13`; `default: assertNever` (`src/win32-dialog.ts:145`) is a compile-time backstop; `settle()`'s re-entry guard (`src/win32-dialog.ts:82`) is an unobservable once-only guard; `check(hr, what)` (`src/win32-dialog-logic.ts:104`) is the shared HRESULT-to-error helper counted by `B14`; the DPI cascade (`src/win32-dialog-bindings.ts:136`) is best-effort and cosmetic, with no caller-visible outcome.

## Selection paths

```mermaid
flowchart TD
  E0(["ctx.plugin(NativeDirectoryPicker)<br/>vendor/dsh-harness/packages/host/directory-picker-native/src/index.ts:23"])
  E1(["capability().pick(signal)<br/>vendor/dsh-harness/packages/host/directory-picker-native/src/index.ts:27"])
  B01["B01 kind: 'native',<br/>vendor/dsh-harness/packages/host/directory-picker-native/src/index.ts:25"]
  P1{"platform === 'darwin'<br/>vendor/dsh-harness/packages/host/directory-picker-native/src/native-picker.ts:100"}
  P2{"platform === 'win32'<br/>src/native-picker.ts:105"}
  P3{"platform === 'linux'<br/>src/native-picker.ts:115"}
  B02["B02 macOS NSOpenPanel"]
  B03["B03 Win32 child dialog"]
  B09["B09 unsupported platform reject"]
  Z(["run('zenity', ...) src/native-picker.ts:117"])
  P4{"errorCode(error) === 1<br/>src/native-picker.ts:123"}
  P5{"errorCode(error) === 'ENOENT'<br/>src/native-picker.ts:80"}
  B04["B04 zenity path"]
  B05["B05 zenity cancel null"]
  B06["B06 kdialog fallback"]
  K(["run('kdialog', ...) src/native-picker.ts:128"])
  P6{"errorCode(error) === 1<br/>src/native-picker.ts:134"}
  P7{"isMissingCommand(error)<br/>src/native-picker.ts:135"}
  B07["B07 kdialog cancel null"]
  B08["B08 no picker installed reject"]
  E0 --> B01
  E1 --> P1
  P1 -- "yes" --> B02
  P1 -- "no" --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  P3 -- "yes" --> Z
  P3 -- "no" --> B09
  Z -- "ok" --> B04
  Z -- "throw" --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> P5
  P5 -- "yes" --> B06
  P5 -- "yes" --> K
  P5 -- "no" --> RW(["rethrow: zenity failure surfaces"])
  K -- "ok" --> B04
  K -- "throw" --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> P7
  P7 -- "yes" --> B08
  P7 -- "no" --> RW
```

```mermaid
flowchart TD
  W1(["pickWin32Directory(signal)<br/>vendor/dsh-harness/packages/host/directory-picker-native/src/win32-dialog.ts:66"])
  P10{"if (signal.aborted) throw new Error('native directory picker aborted')<br/>src/win32-dialog.ts:70"}
  B10["B10 pre-aborted reject"]
  M(["worker.on('message')<br/>src/win32-dialog.ts:125"])
  P11{"case 'done':<br/>src/win32-dialog.ts:132"}
  P12{"if (signal.aborted)<br/>src/win32-dialog.ts:134"}
  B11["B11 resolve path or null"]
  B12["B12 aborted-race reject"]
  P14{"case 'error':<br/>src/win32-dialog.ts:138"}
  B14["B14 dialog failed reject"]
  P13{"attempts > CLOSE_MAX_ATTEMPTS<br/>src/win32-dialog.ts:108"}
  B13["B13 kill and reject"]
  C1(["runFolderDialog(bindings, title, onShowing)<br/>src/win32-dialog-logic.ts:119"])
  P15{"shown === HRESULT_CANCELLED<br/>src/win32-dialog-logic.ts:136"}
  B15["B15 dismissed dialog returns null"]
  C1 --> P15
  P15 -- "yes" --> B15
  P15 -- "no" --> OK(["GetResult path, then release()"])
  W1 --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> M
  M --> P11
  P11 -- "yes" --> P12
  P12 -- "yes" --> B12
  P12 -- "no" --> B11
  P11 -- "no" --> P14
  P14 -- "yes" --> B14
  M -. "signal 'abort'" .-> P13
  P13 -- "yes" --> B13
  P13 -- "no" --> M
```

## Invariants and traps

- **The dialog title literal lives twice.** `'Select Workspace Directory'` is written in `src/native-picker.ts:18` and again in `src/win32-dialog.ts:46`; Windows passes its copy to the child through `DSH_DIALOG_TITLE` (`src/win32-dialog-host.ts:25`), so renaming one leaves the two platforms showing different prompts — enforced only by the two literals matching.
- **One `CoUninitialize` per successful `CoInitializeEx`, on every path.** The init is checked, then the whole conversation sits in a `try`/`finally` that uninitializes (`src/win32-dialog-logic.ts:125`, `:145`); `S_FALSE` re-entry still counts as success.
- **The dialog releases before the apartment uninitializes.** `dialog.release()` is the inner `finally` (`src/win32-dialog-logic.ts:142`), and `resultPath` releases the shell item before freeing the COM string (`src/win32-dialog-bindings.ts:174`).
- **Vtable slot numbers are frozen Windows ABI.** `SLOT_SET_OPTIONS = 9`, `SLOT_SET_TITLE = 17`, `SLOT_GET_RESULT = 20`, `SLOT_GET_DISPLAY_NAME = 5` (`src/win32-dialog-bindings.ts:64`) are offsets into the object's first pointer, scaled by `koffi.sizeof('void *')` (`src/win32-dialog-bindings.ts:102`); nothing at runtime validates them — a wrong slot calls an arbitrary COM method.
- **A settled pick never blocks host exit.** `settle()` calls `worker.unref?.()` exactly once (`src/win32-dialog.ts:86`), because the child may still be parked inside the native modal `Show`.
- **The abort budget is unconditional.** `postClose()` skips while `dialogThreadId === undefined` (`src/win32-dialog.ts:95`), but the interval still runs, so an abort that lands before `showing` ends in `kill()` rather than a dangling promise (`src/win32-dialog.ts:106-113`).
- **koffi is loaded lazily inside each function, never at module load.** `src/win32-dialog-bindings.ts:95` and `:192` import it dynamically, which is what lets the driver, host, and worker modules be imported (and unit-tested) on macOS and Linux.
- **The child needs an IPC channel and a title, or it throws before reporting.** `src/win32-dialog-worker.ts:28` and `:29` — the driver then observes it as an `exit` rejection, not as `B14`.
- **The worker artifact is CJS, so the source has no top-level await.** The async body is an IIFE (`src/win32-dialog-worker.ts:44`) and tsdown bundles `lib/worker.cjs` from the descriptive source entry (`tsdown.config.ts:20`).
- **Source plane and built plane are chosen by the module's own URL.** `src/win32-dialog-host.ts:28` spawns `lib/worker.cjs` when `import.meta.url` does not end in `.ts`, otherwise `--import tsx/esm` on the source file; the built arm never runs in the unit lane.
- **`Zenity`/`kdialog` receive no shell.** All platform tools go through `runNativeCommand` with a hidden window (`src/native-picker.ts:101`, `:117`, `:128`); a change to `spawn` semantics would change nothing visible but would break the no-shell guarantee — not enforced here, owned by `@deepseek-ai/dsh-native-command`.

## Verify

```
pnpm vitest run packages/host/directory-picker-native/tests
pnpm run typecheck
pnpm run test:e2e -- -t built-worker    # tests/built-worker.e2e.ts; needs a built lib/worker.cjs
```

The unit lane covers the driver against fakes (`tests/win32-dialog.spec.ts`), the COM sequencing on any platform (`tests/win32-dialog-logic.spec.ts`), the koffi bindings' math (`tests/win32-dialog-bindings.spec.ts`), the platform dispatch (`tests/native-picker.spec.ts`), and the cordis registration/disposal (`tests/service.spec.ts`). A real dialog cannot be opened in CI.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/host/directory-picker-native`
<!-- study:end -->
