# @deepseek-ai/dsh-experimental-cua-macos

<!-- study:begin -->
## Scope

The macOS implementation of the shared Computer Use capability: it registers the `cua` tool set, model-facing guidance, permission-page parameters, and one native byte channel per Agent, all backed by a signed `dsh-cua-native` helper application that owns Accessibility and Screen Recording. Callers get either a mounted CUA backend whose operation set is the capability list at `src/index.ts:16`, or a load-time failure that names why the helper could not be resolved. The capability definitions, the tool schemas, application consent, and the AX/screenshot/input behavior live in `@deepseek-ai/dsh-cua` and in the Swift helper; this package owns selection of *which* executable runs, how the host connects to it, and what the model and the permission page are told.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin `apply` | `cordis.yml` entry `name: <package or src/index.ts>`; requires injected services `computerUse`, `tools`, `systemPrompt`, `subprocess`, `agents` (`src/index.ts:32`) | `vendor/dsh-harness/packages/experimental/cua-macos/src/index.ts:66` |
| Exported `createSharedNativeChannel` | `backend.createChannel(owner, config)` — one connection per Agent, called by `installCua` | `vendor/dsh-harness/packages/experimental/cua-macos/src/shared-native.ts:292` |
| Exported `installHeldKeys` | `backend.sendKeyEvent(client, params, execution)` | `vendor/dsh-harness/packages/experimental/cua-macos/src/held-keys.ts:13` |
| Exported `createPermissionParameters` | `backend.permissionParameters(method, permission, locale)` | `vendor/dsh-harness/packages/experimental/cua-macos/src/permission-guide.ts:100` |
| Exported `prepareNativeExecutable` / `buildNativeExecutable` | `apply` on activation, or `pnpm --dir packages/experimental/cua-macos run build:native` | `vendor/dsh-harness/packages/experimental/cua-macos/src/native-build.ts:102` |
| Exported `GUIDANCE` | model-facing system-prompt prefix contributed by the CUA bundle | `vendor/dsh-harness/packages/experimental/cua-macos/src/guidance.ts:14` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | explicit `helperPath` override | the backend is installed with that executable and `apply` returns before any preparation; a relative path rejects plugin load | `if (config.helperPath !== undefined)` (`vendor/dsh-harness/packages/experimental/cua-macos/src/index.ts:70`) with `if (!isAbsolute(config.helperPath)) throw new Error('dsh-cua helperPath must be absolute')` (`…/src/index.ts:71`) | `vendor/dsh-harness/packages/experimental/cua-macos/src/index.ts:70` | `helperPath: /Applications/DSH Computer Use.app/Contents/MacOS/dsh-cua-native` | `sourceSigning` is ignored on this arm; a bare binary is rejected later by the helper as `NATIVE_APPLICATION_REQUIRED` |
| `B02` | default: prepare on activation | `apply` awaits a resolved executable (source build or installed receipt) and installs the backend with it; a preparation failure rejects `apply`, so the plugin never mounts and no CUA tool appears | `config.helperPath` unset — the override arm does not match; preparation at `const helperPath = await prepared` (`…/src/index.ts:87`) | `vendor/dsh-harness/packages/experimental/cua-macos/src/index.ts:87` | `examples/macos.cordis.yml` mounted with no `helperPath` | default; disposal aborts preparation and awaits quiescence (`…/src/index.ts:82-86`) |
| `B03` | host platform gate | plugin load fails with a message instead of registering any operation | `if (platform !== 'darwin' \|\| (architecture !== 'arm64' && architecture !== 'x64')) throw new Error('The macOS Computer Use provider requires macOS on Apple silicon or Intel')` (`…/src/native-build.ts:30`) | `vendor/dsh-harness/packages/experimental/cua-macos/src/native-build.ts:30` | the bundle mounted on a `linux` / `x64` host | called at `…/src/index.ts:75`, so `B01` bypasses it |
| `B04` | source checkout builds a dev app | side effect: `xcrun python3 native/build_app.py` compiles and signs `DSH Computer Use Dev.app` under `native/.build/prepared/<arch>/`, bounded by `buildTimeoutMs` (300000) | `if (await isSourcePackage(spec.packageRoot)) return buildNativeExecutable(spec)` (`…/src/native-build.ts:103`) | `vendor/dsh-harness/packages/experimental/cua-macos/src/native-build.ts:103` | `pnpm dsh headless --patch packages/experimental/cua-macos/examples/macos.cordis.yml` from the repo | cross: `@deepseek-ai/dsh-cua/native-build` owns the build lock and `resolveExecutable`; `sourceSigning` selects `--identity -` or the certificate (`…/src/native-build.ts:81-83`) |
| `B05` | default for an installed package | reads `native/bin/darwin-<arch>/current.json` and returns the digest-addressed `DSH Computer Use.app` executable; a missing receipt fails load naming the expected directory | `const application = variant === 'dev' ? 'DSH Computer Use Dev.app' : 'DSH Computer Use.app'` (`…/src/native-build.ts:55`) over the receipt `NativeApplication.parse(...)` (`…/src/native-build.ts:54`) | `vendor/dsh-harness/packages/experimental/cua-macos/src/native-build.ts:55` | npm-installed package on `darwin-arm64` | the app variant decides which bundle must hold the Accessibility grant; `app.asar` is rewritten to `app.asar.unpacked` (`…/src/native-build.ts:104`) and the receipt bundle must match `/^[a-f0-9]{64}$/` (`…/src/native-build.ts:9`) |
| `B06` | English guide copy for an unsupported locale | the permission page and floating guide render English text for a language with no dictionary | `const text = dictionaries.get(language) ?? en` (`…/src/permission-guide.ts:103`) after `const language = locale.toLowerCase().replace(/-.*/, '')` (`…/src/permission-guide.ts:102`) | `vendor/dsh-harness/packages/experimental/cua-macos/src/permission-guide.ts:103` | Client locale `ko-KR` reduces to `ko`, which is absent from the eight-entry map (`…/src/permission-guide.ts:93`) | default is the localized hit; `{permission}` and `{application}` placeholders are substituted before return (`…/src/permission-guide.ts:104`) |
| `B07` | settings-only permission request | returns `{ permission, settingsMessage }` with no guide fields, so the native side opens System Settings without the floating guide | `if (method === 'openPermissionSettings') return { permission, settingsMessage }` (`…/src/permission-guide.ts:105`) | `vendor/dsh-harness/packages/experimental/cua-macos/src/permission-guide.ts:105` | a permission that is already granted, opened from the permission page | every other method returns the full guide set including `pollIntervalMs` (`…/src/permission-guide.ts:106-108`) |
| `B08` | launcher refusal keeps its own code | the caller sees the native refusal code and message (for example `APPLICATION_UNAVAILABLE`) rather than a generic startup failure | `if (outcome.value.exitCode !== 0 \|\| outcome.value.signal !== null)` (`…/src/shared-native.ts:168`) | `vendor/dsh-harness/packages/experimental/cua-macos/src/shared-native.ts:168` | helper launched for a cached generation whose signature verification fails | only when stdout parses as a strict `{type:'error',code,message}` frame (`…/src/shared-native.ts:171-174`); anything else becomes `NATIVE_STARTUP` carrying stderr (`…/src/shared-native.ts:176`) |
| `B09` | refused socket retried | the connection relaunches the helper and retries every 25 ms until `connectTimeoutMs` (default 5000) expires, so a socket that appears slightly late still connects | `if (admission.status === 'pending' && error instanceof Error && 'code' in error` (`…/src/shared-native.ts:259`) and `['ENOENT', 'ECONNREFUSED', 'ECONNRESET', 'NATIVE_EOF'].includes(String(error.code))` (`…/src/shared-native.ts:260`) | `vendor/dsh-harness/packages/experimental/cua-macos/src/shared-native.ts:259` | first `--ensure-shared` exits before the listen loop is ready | default: any other error is rethrown (`…/src/shared-native.ts:261`); the retry budget is the startup timer that aborts with `NATIVE_CONNECT_TIMEOUT` (`…/src/shared-native.ts:79`) |
| `B10` | directional keys owned by `run_code` | `sendKeyEvent` is accepted only from a call whose `execution.parent` is a live `run_code`, and exactly one `releaseHeldKeys` request fires per run on abort and on return | `if (execution.name !== RUN_CODE_NAME) return next()` (`…/src/held-keys.ts:16`) | `vendor/dsh-harness/packages/experimental/cua-macos/src/held-keys.ts:16` | `W down` inside `run_code`, then the program returns → `releaseHeldKeys { runId }` | other tools pass through untracked; a request with no registered run throws `INVALID_ARGUMENT` (`…/src/held-keys.ts:38`); `cleanup ??=` keeps the release single-shot (`…/src/held-keys.ts:22`) |

Excluded, because the caller cannot tell them apart from a row above: the handshake byte cap (`…/src/shared-native.ts:223`) and the `runtimeKey` mismatch check (`…/src/shared-native.ts:239`) both surface as `NATIVE_PROTOCOL` refusals of the same connection; the runtime-directory ownership check (`…/src/shared-native.ts:147`) is another connection-refusal variant (`NATIVE_RUNTIME_DIRECTORY`); `close()` before readiness versus grace-timer teardown (`…/src/shared-native.ts:89`) differ only in which `NATIVE_*` code the already-failing connection reports; the `pressKey` line rewrite (`…/src/guidance.ts:17`) is text generation with no branch — its output is pinned by `tests/guidance.spec.ts:13`.

## Selection paths

```mermaid
flowchart TD
  E1(["apply(ctx, config)"])
  P1{"if (config.helperPath !== undefined)<br/>vendor/dsh-harness/packages/experimental/cua-macos/src/index.ts:70"}
  P2{"if (!isAbsolute(config.helperPath))<br/>vendor/dsh-harness/packages/experimental/cua-macos/src/index.ts:71"}
  X1["throw 'dsh-cua helperPath must be absolute'"]
  P3{"if (platform !== 'darwin' || (architecture !== 'arm64' && architecture !== 'x64'))<br/>vendor/dsh-harness/packages/experimental/cua-macos/src/native-build.ts:30"}
  B01["B01 helperPath override"]
  B02["B02 default: prepare on activation"]
  B03["B03 unsupported host"]
  E1 --> P1
  P1 -- "yes" --> P2
  P2 -- "yes" --> X1
  P2 -- "no" --> B01
  P1 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> B02
```

```mermaid
flowchart TD
  E2(["prepareNativeExecutable(spec)"])
  P4{"if (await isSourcePackage(spec.packageRoot))<br/>vendor/dsh-harness/packages/experimental/cua-macos/src/native-build.ts:103"}
  B04["B04 source build of DSH Computer Use Dev.app"]
  B05["B05 installed: variant === 'dev' ? 'DSH Computer Use Dev.app' : 'DSH Computer Use.app'<br/>vendor/dsh-harness/packages/experimental/cua-macos/src/native-build.ts:55"]
  E3(["createPermissionParameters(pollIntervalMs)"])
  P5{"dictionaries.get(language) ?? en<br/>vendor/dsh-harness/packages/experimental/cua-macos/src/permission-guide.ts:103"}
  X2["localized guide copy"]
  B06["B06 English guide copy"]
  P6{"if (method === 'openPermissionSettings')<br/>vendor/dsh-harness/packages/experimental/cua-macos/src/permission-guide.ts:105"}
  B07["B07 settings-only permission request"]
  X3["full guide parameters incl. pollIntervalMs<br/>vendor/dsh-harness/packages/experimental/cua-macos/src/permission-guide.ts:106"]
  E4(["createSharedNativeChannel(owner, config)"])
  P7{"if (outcome.value.exitCode !== 0 || outcome.value.signal !== null)<br/>vendor/dsh-harness/packages/experimental/cua-macos/src/shared-native.ts:168"}
  B08["B08 launcher refusal keeps its own code"]
  P8{"if (admission.status === 'pending' && error instanceof Error && 'code' in error<br/>vendor/dsh-harness/packages/experimental/cua-macos/src/shared-native.ts:259"}
  B09["B09 refused socket retried"]
  X4["throw the connection failure<br/>vendor/dsh-harness/packages/experimental/cua-macos/src/shared-native.ts:261"]
  E5(["installHeldKeys(ctx) sendKeyEvent"])
  P9{"if (execution.name !== RUN_CODE_NAME)<br/>vendor/dsh-harness/packages/experimental/cua-macos/src/held-keys.ts:16"}
  B10["B10 directional keys owned by run_code"]
  X5["no run registered: INVALID_ARGUMENT<br/>vendor/dsh-harness/packages/experimental/cua-macos/src/held-keys.ts:38"]
  E2 --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> B05
  E3 --> P5
  P5 -- "miss" --> B06
  P5 -- "hit" --> X2
  E3 --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> X3
  E4 --> P7
  P7 -- "yes" --> B08
  P7 -- "no" --> P8
  P8 -- "yes" --> B09
  P8 -- "no" --> X4
  E5 --> P9
  P9 -- "no (run_code)" --> B10
  P9 -- "yes (any other tool)" --> X5
```

`&#124;` in a node label is a literal `|`; an unescaped pipe would end the label.

## Invariants and traps

- `helperPath` must be absolute, and the helper must be an executable inside an `.app`; `sourceSigning` is ignored on both the `helperPath` and installed-package arms, so a signing change only affects source builds — enforced at `vendor/dsh-harness/packages/experimental/cua-macos/src/index.ts:71` and `vendor/dsh-harness/packages/experimental/cua-macos/src/native-build.ts:103`.
- Tree budgets are capped at load time, not per read: `maxElements` defaults to 5000 and cannot exceed 100000, `maxDepth` defaults to 50 and cannot exceed 512 — enforced at `vendor/dsh-harness/packages/experimental/cua-macos/src/index.ts:47-48` against `vendor/dsh-harness/packages/experimental/cua-macos/src/ax-limits.ts:2`. A per-read raise is what the guidance advertises (`…/src/guidance.ts:8`).
- The socket identity is the helper file's SHA-256 plus uid (`/tmp/dsh-cua-<uid>/<sha256>.sock`); replacing the helper binary selects a different socket and never reuses a running older helper — enforced at `vendor/dsh-harness/packages/experimental/cua-macos/src/shared-native.ts:139` and `…/src/shared-native.ts:183`.
- The runtime directory must be a real directory, owned by the current uid, mode `0700`; a pre-created `/tmp/dsh-cua-<uid>` from another tool breaks every connection with `NATIVE_RUNTIME_DIRECTORY` — enforced at `vendor/dsh-harness/packages/experimental/cua-macos/src/shared-native.ts:147`.
- A launcher failure only keeps its native code when stdout is a single strict refusal frame with no extra keys (`…/src/shared-native.ts:18`); adding a field to the native error frame silently downgrades every client error to `NATIVE_STARTUP`.
- Held-key release is memoized (`cleanup ??=`) so abort and return both fire at most one `releaseHeldKeys`; dropping the memo sends two requests for one run — enforced at `vendor/dsh-harness/packages/experimental/cua-macos/src/held-keys.ts:22`.
- `sendKeyEvent` resolves its run through `execution.parent` (`…/src/held-keys.ts:37`), so a nested tool that forwards a flattened execution loses the authorization — not enforced beyond that lookup.
- Model-visible guidance must keep exactly three ordered headings from `COMMON_GUIDANCE` with `pressKey` rewritten to `sendKeyEvent`; the rewrite is a regex over the shared catalog, so a renamed method in `dsh-cua` silently drops the macOS paragraph — enforced by `vendor/dsh-harness/packages/experimental/cua-macos/src/guidance.ts:16-20` and asserted in `vendor/dsh-harness/packages/experimental/cua-macos/tests/guidance.spec.ts:13`.

## Verify

```
pnpm vitest run packages/experimental/cua-macos/tests/guidance.spec.ts packages/experimental/cua-macos/tests/permission-guide.spec.ts
pnpm vitest run packages/experimental/cua-macos/tests/provider-lifecycle.spec.ts
pnpm --dir packages/experimental/cua-macos run build:native   # macOS 14+ with Command Line Tools; writes native/.build and native/bin
```

The first two suites are keyless and need no helper. `tests/persistent-bridge.built.e2e.ts` and the native `tests/e2e.py` scripts need a signed helper and a logged-in desktop session.

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/experimental/cua-macos/native/` | own SwiftPM package (`native/Package.swift`) producing the `dsh-cua-native` executable, its own JSON-lines protocol (`native/protocol.schema.json`, `native/Sources/CuaNative/Protocol.swift`), its own build and signing CLI (`native/build_app.py`), and its own Swift/pytest suites | 2 |

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/cua-macos`
<!-- study:end -->
