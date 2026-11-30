# native-command

<!-- study:begin -->
## Scope

This package is the Host's only door to the desktop: callers get one shell-free command runner (utf8 output, cancellation through an `AbortSignal`, explicit Windows window visibility), a WSL/desktop probe, and platform-dispatched actions that open a path, reveal it in the native file manager, list the applications registered for a file, and launch one of them by identifier. Every failure mode is a rejection the caller can classify (`code`, `stdout`, `stderr` attached), and every platform it cannot serve rejects instead of silently doing nothing. It is a library: no `ctx`, no events, no state, and no path authorization — callers own which absolute path may be handed to the OS.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `runNativeCommand` | `runNativeCommand(command, args, signal, 'hidden' \| 'visible')` | `vendor/dsh-harness/packages/util/native-command/src/runner.ts:25` |
| `isWsl` | `isWsl({ platform, env, osRelease })` | `vendor/dsh-harness/packages/util/native-command/src/host-environment.ts:16` |
| `openNativePath` / `openNativeAssociatedPath` / `openNativeTextFile` | `openNativePath(path, signal, internals?)` (three intents, one dispatcher) | `vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:223` (also `:238`, `:251`) |
| `canOpenNativePath` | `canOpenNativePath(internals?)` | `vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:208` |
| `nativeFileManager` / `revealNativePath` | `revealNativePath(path, signal, internals?)`, labelled by `nativeFileManager()` | `vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:281` (also `:267`) |
| `nativeFileApplications` | `nativeFileApplications(path, signal, internals?)` | `vendor/dsh-harness/packages/util/native-command/src/file-applications.ts:56` |
| `openNativeFileApplication` | `openNativeFileApplication(path, application, signal, internals?)` | `vendor/dsh-harness/packages/util/native-command/src/file-applications.ts:171` |
| `desktopEntryFields` / `desktopDataDirectories` / `desktopApplicationIcon` | `desktopApplicationIcon(name, directories)` (XDG helpers reused by the Host) | `vendor/dsh-harness/packages/util/native-command/src/desktop-entry.ts:59` (also `:16`, `:35`) |

`internals` (`PathOpenerInternals`) is the seam: `platform`, `env`, `osRelease`, and a `run` replacement for the runner. Production callers pass nothing.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | runner failure | promise rejects with `code`, `stdout`, `stderr` and the original error as `cause` | `if (error !== null)` (`vendor/dsh-harness/packages/util/native-command/src/runner.ts:32`) | `vendor/dsh-harness/packages/util/native-command/src/runner.ts:32` | `runNativeCommand('no-such-tool', [], signal, 'hidden')` → `ENOENT` | cancellation surfaces as `code: 'ABORT_ERR'` because `signal` is passed to `execFile` (`runner.ts:30`) |
| `B02` | runner success (default) | resolves `{ stdout, stderr }` on exit 0 | `resolve({ stdout, stderr })` | `vendor/dsh-harness/packages/util/native-command/src/runner.ts:41` | `runNativeCommand('wslpath', ['-w', '/home/a'], signal, 'hidden')` | default when `error === null`; `window` only maps to `windowsHide: window === 'hidden'` (`runner.ts:30`) |
| `B03` | not WSL (default) | `false`; callers keep the local Linux path | `if ((facts.platform ?? process.platform) !== 'linux') return false` | `vendor/dsh-harness/packages/util/native-command/src/host-environment.ts:17` | `isWsl({ platform: 'darwin' })` → `false` | also `false` on a marker-less Linux desktop, which is what keeps `B08` off |
| `B04` | WSL host | `true`; path openers translate through `wslpath -w` | `Boolean(env.WSL_DISTRO_NAME \|\| env.WSL_INTEROP)` | `vendor/dsh-harness/packages/util/native-command/src/host-environment.ts:19` | `isWsl({ platform: 'linux', env: { WSL_DISTRO_NAME: 'Ubuntu' } })` → `true` | kernel fallback `.includes('microsoft')` (`host-environment.ts:20`); true even with interoperation disabled |
| `B05` | browser-rendered document | the default browser receives the file instead of the association | `if (!wsl && intent === 'default' && BROWSER_DOCUMENTS.has(extname(path).toLowerCase())` (`vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:172`) | `vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:172` | `openNativePath('/tmp/report.html', signal)` on macOS whose default browser is Chrome | extension set `.html .htm .xhtml .svg` (`path-opener.ts:34`); wins only when `openInBrowser` returns true — macOS `defaults read` bundle (`:69`), Linux `$BROWSER` (`:77`), Windows never (`:82`) |
| `B06` | macOS open | `open -t` for the text-editor intent, `open <path>` otherwise | `if (platform === 'darwin')` | `vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:175` | `openNativeTextFile('/tmp/a.yaml', signal)` → `open -t /tmp/a.yaml` | the intent ternary is the real difference (`path-opener.ts:176`); text intent bypasses a browser association |
| `B07` | Windows Explorer | Explorer resolves the association; exit 1 is accepted | `if (platform === 'win32')` | `vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:180` | `openNativePath('C:\\x\\a.pdf', signal)` | target is one encoded file URI (`explorerTarget`, `path-opener.ts:109`); runner is called with `'visible'` (`:132`) |
| `B08` | WSL handoff | `wslpath -w` then Explorer; an empty translation rejects | `if (wsl)` | `vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:186` | `openNativePath('/home/a/r.pdf', signal)` inside WSL | `wslpath returned no Windows path` (`path-opener.ts:156`); abort re-checked after translation (`:154`) |
| `B09` | desktop Linux | `xdg-open <path>` | `await run('xdg-open', [path], signal, 'hidden')` | `vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:190` | plain Linux with `DISPLAY=:0` | default for Linux that is not WSL |
| `B10` | unsupported platform | rejects `native path opener is unsupported on <platform>` | ``throw new Error(`native path opener is unsupported on ${platform}`)`` | `vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:194` | `openNativePath('/tmp/a', signal, { platform: 'freebsd' })` | the default arm: darwin/win32/linux cover the mainstream hosts, so `aix`/`freebsd`/`sunos` reject rather than degrade |
| `B11` | desktop probe | `false` → the surface renders the path as text instead of an opener button | `return isWsl(internals) \|\| present(env.DISPLAY) \|\| present(env.WAYLAND_DISPLAY)` | `vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:213` | `canOpenNativePath({ platform: 'linux', env: {} })` → `false` | `true` for darwin/win32 (`path-opener.ts:210`), `false` for every other platform (`:211`); probe only — it does not prove a desktop answers |
| `B12` | reveal in Explorer | `/select,` on the encoded target; Explorer exit 1 counts as a delegated handoff | `if (manager === 'explorer')` | `vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:292` | `revealNativePath('C:\\x\\a.txt', signal)` | WSL translates first (`:295`); exit-1 acceptance at `path-opener.ts:136` with cancellation rethrown before it (`:134`); finder `open -R` (`:288`), Linux parent `xdg-open <dirname>` (`:303`), unsupported throw (`:307` via `nativeFileManager` `:267`) |
| `B13` | macOS duplicate collapse | one list row per application; the surviving copy supplies the `id` and `icon` | `if (app.default \|\| compareVersions(app.version, held.version) > 0) order[index] = app` | `vendor/dsh-harness/packages/util/native-command/src/file-applications.ts:145` | two staged copies of the same bundle id and name, one of them default | key `bundle\u0000name` (`file-applications.ts:135`); `bundle === null` entries never collapse (`:131`); a held default is never replaced (`:144`); launch validation sees every copy (`:76`, `:180`) |
| `B14` | unregistered handler | rejects `Application is not registered for this file` | `if (!apps.some(app => app.id === application)) throw new Error('Application is not registered for this file')` | `vendor/dsh-harness/packages/util/native-command/src/file-applications.ts:181` | `openNativeFileApplication(path, 'old-app-id', signal)` after that app was removed | checks the full registered list, not the deduped one; Windows rejects inside the adapter instead (`file-applications-windows.ts:234`) |
| `B15` | missing icon | `icon: null`, so the caller draws a placeholder | `if (contentType === null) return null` | `vendor/dsh-harness/packages/util/native-command/src/desktop-entry.ts:43` | desktop entry with `Icon=myapp` and no installed `myapp.png`/`myapp.svg` | absolute `Icon=` is read directly (`desktop-entry.ts:60`); search is 512→32 hicolor, then scalable, then pixmaps (`:62`–`:72`); any miss returns `null` (`:75`); a non-null icon must be a `data:image/…;base64,` URL (`types.ts:28`) |

Excluded, because each changes only internal work or duplicates a row: the Linux `Hidden=true`/missing-`Name` skip and the `id === preferred` default flag (`file-applications-linux.ts:60`, `:62` — picker contents already covered by `B13`/`B15`); `desktopEntryFields`' main-section-only filter and key split (`desktop-entry.ts:21`–`:24` — data shaping with no caller-visible failure); the Windows `seen`/`opened` guards and COM lifetime drain (`file-applications-windows.ts:205`, `:218`, `:79` — protocol plumbing behind `B07`/`B14`); `parseNativeFileApplications` validation (`types.ts:20`, `:24` — rejects host-supplied metadata before any caller sees it, same throw family as `B14`).

## Selection paths

```mermaid
flowchart TD
  E1(["runNativeCommand(command, args, signal, window)"])
  P1{"if (error !== null)<br/>vendor/dsh-harness/packages/util/native-command/src/runner.ts:32"}
  B01["B01 runner rejection"]
  B02["B02 resolved stdout/stderr"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> B02

  E2(["isWsl({ platform, env, osRelease })"])
  P2{"if ((facts.platform ?? process.platform) !== 'linux') return false<br/>vendor/dsh-harness/packages/util/native-command/src/host-environment.ts:17"}
  P3{"Boolean(env.WSL_DISTRO_NAME || env.WSL_INTEROP)<br/>vendor/dsh-harness/packages/util/native-command/src/host-environment.ts:19"}
  B03["B03 not WSL"]
  B04["B04 WSL host"]
  E2 --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  P3 -- "yes, or osRelease contains microsoft" --> B04
  P3 -- "no" --> B03

  E3(["openNativePath / openNativeAssociatedPath / openNativeTextFile"])
  P4{"if (!wsl && intent === 'default' && BROWSER_DOCUMENTS.has(extname(path).toLowerCase())<br/>vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:172"}
  P5{"if (platform === 'darwin')<br/>vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:175"}
  P6{"if (platform === 'win32')<br/>vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:180"}
  P7{"if (platform === 'linux')<br/>vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:185"}
  P8{"if (wsl)<br/>vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:186"}
  B05["B05 default browser takes the document"]
  B06["B06 macOS open / open -t"]
  B07["B07 Windows Explorer open"]
  B08["B08 WSL wslpath handoff"]
  B09["B09 xdg-open"]
  B10["B10 unsupported platform rejects"]
  E3 --> P4
  P4 -- "yes and openInBrowser returned true" --> B05
  P4 -- "no, or no browser was named" --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> P7
  P7 -- "yes" --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> B09
  P7 -- "no" --> B10

  E4(["canOpenNativePath(internals)"])
  P9{"if (platform === 'darwin' || platform === 'win32') return true<br/>vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:210"}
  P10{"return isWsl(internals) || present(env.DISPLAY) || present(env.WAYLAND_DISPLAY)<br/>vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:213"}
  XT["true: opener button offered"]
  B11["B11 headless Linux hides the opener"]
  E4 --> P9
  P9 -- "yes" --> XT
  P9 -- "no" --> P10
  P10 -- "yes" --> XT
  P10 -- "no, or a non-linux platform" --> B11

  E5(["revealNativePath(path, signal)"])
  P11{"if (manager === 'explorer')<br/>vendor/dsh-harness/packages/util/native-command/src/path-opener.ts:292"}
  XF["finder open -R / Linux xdg-open parent"]
  B12["B12 Explorer /select, handoff"]
  E5 --> P11
  P11 -- "yes" --> B12
  P11 -- "no" --> XF
```

```mermaid
flowchart TD
  E6(["nativeFileApplications(path, signal)"])
  P12{"if (target.platform === 'linux')<br/>vendor/dsh-harness/packages/util/native-command/src/file-applications.ts:72"}
  P13{"if (target.platform === 'darwin')<br/>vendor/dsh-harness/packages/util/native-command/src/file-applications.ts:73"}
  P14{"if (app.default || compareVersions(app.version, held.version) > 0) order[index] = app<br/>vendor/dsh-harness/packages/util/native-command/src/file-applications.ts:145"}
  XL["GIO handlers with XDG names and icons"]
  XM["raw handler list, one entry per copy"]
  B13["B13 macOS duplicate collapse"]
  E6 --> P12
  P12 -- "yes" --> XL
  P12 -- "no" --> P13
  P13 -- "yes" --> P14
  P14 -- "yes: this copy replaces the shown one" --> B13
  P14 -- "no: earlier copy keeps the slot" --> B13
  P13 -- "no" --> XM

  E7(["openNativeFileApplication(path, application, signal)"])
  P15{"if (!apps.some(app => app.id === application)) throw new Error('Application is not registered for this file')<br/>vendor/dsh-harness/packages/util/native-command/src/file-applications.ts:181"}
  X2["open -a / gio launch"]
  B14["B14 unregistered handler rejects"]
  E7 --> P15
  P15 -- "yes" --> B14
  P15 -- "no" --> X2

  E8(["desktopApplicationIcon(name, directories)"])
  P16{"if (contentType === null) return null<br/>vendor/dsh-harness/packages/util/native-command/src/desktop-entry.ts:43"}
  X3["data:image/...;base64 icon bytes"]
  B15["B15 icon is null"]
  E8 --> P16
  P16 -- "yes: not .png/.svg, or no file found" --> B15
  P16 -- "no" --> X3
```

## Invariants and traps

- `explorerTarget` escapes only `,` and `=` and decodes Node's non-ASCII percent runs back to literal characters (`path-opener.ts:112`–`:115`). Replacing that with ordinary URI encoding makes Explorer open the user's Documents folder instead of the target — it rejects percent-encoded non-ASCII file URIs.
- Explorer's exit code 1 is a delegated handoff, not success: the runner's failure is rethrown unless `error.code === 1`, after `signal.throwIfAborted()` (`path-opener.ts:134`–`:136`). Cancellation therefore always wins, and a resolved reveal proves no more than "the shell accepted the request".
- Explorer is the one launcher called with `'visible'` (`path-opener.ts:132`): `windowsHide` would hide the folder window along with the console.
- Windows paths travel to PowerShell as base64 and to Explorer as `argv` elements, never interpolated into command text (`file-applications-windows.ts:250`–`:259`); the adapter script is written to a private temp file because `-EncodedCommand` overflowed the 32767-character `CreateProcess` limit, and it carries a BOM because PowerShell 5.1 decodes `-File` as ANSI (`file-applications-windows.ts:261`–`:268`). The temp directory is removed in `finally` (`:274`).
- A WSL path is translated before either desktop action, and an empty `wslpath` result is an error, not a fallback (`path-opener.ts:156`, `path-opener.ts:298`, `file-applications.ts:196`).
- Handler identifiers are opaque and must be revalidated before launch; `NativeFileApplication.id` is documented as such (`types.ts:5`) and `openNativeFileApplication` checks the full list before launching (`file-applications.ts:181`). The display list is deduped; the validation list is not (`file-applications.ts:76`), so a collapsed copy stays launchable.
- `parseNativeFileApplications` accepts an icon only as `null` or `data:image/(png|svg+xml);base64,…` (`types.ts:28`), so host-supplied `file:`/`http:` URLs are rejected rather than rendered.
- The opener never resolves or authorizes a path: callers own absolutization and permission (`path-opener.ts:219`, `path-opener.ts:276`). Not enforced here.
- XDG icon lookup is ordered and first-hit-wins: `XDG_DATA_HOME` then `XDG_DATA_DIRS` (`desktop-entry.ts:36`), sizes 512→32 then scalable then pixmaps (`desktop-entry.ts:62`–`:72`). A new size inserted anywhere but the end changes which icon callers see.
- `isWsl` is a marker test, not a capability test: it answers `true` even when Windows interoperation is disabled (`host-environment.ts:19`), so WSL handoff still needs the `wslpath` call to succeed.

## Verify

```
pnpm vitest run packages/util/native-command/tests
pnpm vitest run packages/util/native-command/tests/path-opener.spec.ts
```

Run from `vendor/dsh-harness`. The `*-native.spec.ts` files self-skip unless the matching platform is present (`gioAvailable` guard, `tests/file-applications-linux-native.spec.ts:11`), so a green suite on macOS does not exercise the GIO or Shell adapters. `pnpm typecheck` from the same root covers the package's `tsconfig.json`.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The platform adapters (`src/file-applications-linux.ts`, `src/file-applications-windows.ts`, `src/desktop-entry.ts`) are modules of this unit, not packages, and their decisions are recorded here.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/util/native-command`
<!-- study:end -->
