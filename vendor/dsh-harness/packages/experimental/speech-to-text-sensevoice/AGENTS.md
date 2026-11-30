# @deepseek-ai/dsh-experimental-speech-to-text-sensevoice

<!-- study:begin -->
## Scope

A `speechToText` provider that turns one complete WAV recording into `{ text, audioSeconds, inferenceSeconds }` on the Host CPU, using SenseVoiceSmall ONNX plus Silero VAD inside a managed Node subprocess. Callers get three things: a registration whose metadata (id, name, languages, download origins, setup estimates) and preparation phase/steps/byte progress they can observe and act on; a `prepare`/`cancel` lifecycle that downloads revision-pinned, SHA-256-verified assets from Hugging Face-compatible origins into `dataRoot`; and a `transcribe` call that serializes inference through one authenticated loopback worker, with typed failures for unusable recordings and a fresh worker for everything else. Activation itself is offline: it only inspects the disk cache (`vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/index.ts:35`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin activation (`apply`) | `cordis.yml`: `@deepseek-ai/dsh-experimental-speech-to-text-sensevoice` with `dataRoot` | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/index.ts:20` |
| `speechToText` registration | `ctx.speechToText.register({ info, preparation, transcribe })`, consumed as a `SpeechProvider` | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/index.ts:28` |
| provider preparation | `preparation.prepare({ downloadSource })` / `cancel()` / `snapshot()` / `subscribe()` | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:183` |
| provider transcribe | `provider.transcribe({ audio, language }, signal)` | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:224` |

`./worker` (`vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/package.json:24`) is exported for this package's own `spawn` only (`src/recognizer.ts:262`); no importer calls it, and its readiness/exit contract is recorded under Invariants.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | relative path rejected | activation throws, the Loader drops the plugin, no provider is registered | `path !== undefined && !isAbsolute(path)` | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/index.ts:22` | `dataRoot: 'models/speech'` | checked for `dataRoot`, `modelDirectory`, `vadModelPath` |
| `B02` | registered with defaults | provider appears as `id: 'sensevoice-local'`, `location: 'host-local'`, `languages: ['auto','zh','en','yue','ja','ko']`, steps `check, model, vad, verify, load`; `inspect()` starts | default — no `B01` rejection | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/index.ts:28` | `{ dataRoot: '/home/u/.dsh/speech' }` | default; disposes unregister, `worker.dispose()` and the effect together (`index.ts:36-40`) |
| `B03` | precision selects weights | `setupEstimate` disk/memory becomes 1 GB or 2 GB and the `int8` or `fp32` ONNX file is the one resolved and downloaded | `config.precision === 'int8'` + config `precision=int8` (`config.ts:61`) | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/index.ts:26` | `precision: 'fp32'` → `model.onnx` (937 MB), `recommendedDiskBytes: 2_000_000_000` | asset chosen at `runtime.ts:61` from `runtime/assets.json` |
| `B04` | explicit paths make it offline | `downloadSources` is `[]` (the UI offers no choice) and preparation steps omit `model` and `vad` | `config.modelDirectory !== undefined && config.vadModelPath !== undefined` | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:117` | `modelDirectory: '/opt/sv'`, `vadModelPath: '/opt/vad.onnx'` | steps appended per path at `recognizer.ts:120-121` |
| `B05` | explicit origin only | one origin is probed/downloaded; a second configured origin is never tried | `config.modelOrigin === undefined ? config.modelOrigins : [config.modelOrigin]` + config `modelOrigins=['https://huggingface.co','https://hf-mirror.com']` (`config.ts:64`) | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/runtime.ts:163` | `modelOrigin: 'https://hf-mirror.com'` | overrides `modelOrigins` for every asset; also fires when the list has one entry |
| `B06` | unadvertised source rejected | `prepare()` throws `Speech download source is unavailable`; no task starts | `source !== undefined && !this.downloadSources.includes(source)` | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:185` | `prepare({ downloadSource: 'https://example.com' })` while the default two origins are advertised | `downloadSources` comes from `B04`/`B05` |
| `B07` | preparation joins or refuses | a call with the active source returns silently (no second task, no new state); a call with a different source throws `Cancel preparation before changing its download source` | `this.preparing && this.preparing.downloadSource !== downloadSource` | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:191` | `prepare()` then `prepare({ downloadSource: 'https://hf-mirror.com' })` while downloading | same-source join is the silent `return` at `recognizer.ts:192` |
| `B08` | download retries the next origin | a network/HTTP/certificate/integrity failure with an origin left downloads from the next URL; `storage`, `unknown`, the last origin, or caller cancellation stop preparation | `signal.aborted \|\| !(error instanceof SpeechDownloadError) \|\| error.download.reason === 'storage'` (continues at `runtime.ts:171`) | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/runtime.ts:170` | origin A answers `503`, origin B succeeds; `ENOSPC` on A fails preparation without asking B | partial files are re-downloaded from scratch (`runtime.ts:139`) |
| `B09` | cancelled versus failed | caller cancellation ends in `phase: 'cancelled'`; any other failure ends in `phase: 'failed'` with `message` and, for download errors, a `download` diagnostic | `abort.signal.aborted` | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:200` | `cancel()` mid-download → `cancelled`; hash mismatch on the last origin → `failed` + `download.reason: 'integrity'` | `download` attached at `recognizer.ts:202`; a timeout reason becomes `'timeout'` at `runtime.ts:142-145` |
| `B10` | idle worker reclaimed | the subprocess is terminated and the phase returns to `standby`; the next recording reloads the model and reports `waking` | `this.pending === 0 && !this.lifetime.signal.aborted && this.config.idleTimeoutMs > 0` + config `idleTimeoutMs=300000` (`config.ts:75`) | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:240` | one recording finishes, 5 idle minutes, then no transcribe arrives | `idleTimeoutMs: 0` keeps the worker warm until disposal; models stay cached |
| `B11` | cache decides ready or not | intact cache publishes `standby` and the first recording only loads; a missing or hash-mismatched managed asset publishes `unprepared` and requires `prepare()` | `await verifyRuntime(config, paths, lock, signal) ? paths : undefined` | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/runtime.ts:93` | one flipped byte in `model.int8.onnx` → `unprepared`, not `failed` | hash check at `runtime.ts:48`; explicit deployer paths are accessibility-only (`runtime.ts:76-79`) |
| `B12` | recording before readiness | `transcribe` rejects with `Prepare the local speech provider before recording`; no download and no worker start | `phase !== 'ready' && phase !== 'standby'` | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:287` | `transcribe` right after activation of an empty `dataRoot` | `unprepared`, `checking`, `loading`, `cancelling`, `failed` all reject |
| `B13` | queue limit | the call rejects with `Speech transcription queue is full`; nothing is queued and no worker is acquired | `this.pending >= this.config.maxPending` + config `maxPending=4` (`config.ts:76`) | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:231` | five concurrent `transcribe` calls against one provider | counted across running and waiting jobs (`recognizer.ts:233`) |
| `B14` | invalid input keeps the worker | rejects with `SpeechInputError` (400 or 413 `code: 'invalid-input'` from the worker) and the loaded worker stays reusable | `error instanceof SpeechInputError` | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:302` | `language: 'de'` → `Unsupported SenseVoice language`; next `zh` recording succeeds | worker maps it at `process-server.ts:42`; Host recognizes it at `recognizer.ts:93`; every other failure stops the worker (`recognizer.ts:303-304`) |
| `B15` | transcript returned | `{ text, audioSeconds, inferenceSeconds }`, `text` empty when no speech survived VAD, `audioSeconds` from the WAV header checks | default — neither `B12` nor `B13` rejected the call | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:291` | `'zh'` + 1 s 16 kHz mono WAV → `{ text: '你好', audioSeconds: 1, inferenceSeconds: 0.2 }` | default; response is bounded by `maxResponseBytes` (128 KiB) and parsed strictly (`recognizer.ts:98`) |

## Selection paths

```mermaid
flowchart TD
  E1(["activate: apply(ctx, config)<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/index.ts:20"]) --> P1{"path !== undefined && !isAbsolute(path)<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/index.ts:22"}
  P1 -- "yes" --> B01["B01 activation rejected: Error, plugin dropped"]
  P1 -- "no (default)" --> B02["B02 provider registered with defaults"]
  E2(["registered provider: inspect() / prepare()<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:183"]) --> P3{"config.precision === 'int8'<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/index.ts:26"}
  P3 -- "int8 (default) or fp32" --> B03["B03 weights and setup estimate"]
  E2 --> P11{"await verifyRuntime(config, paths, lock, signal) ? paths : undefined<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/runtime.ts:93"}
  P11 -- "paths" --> B11["B11 standby: cached and ready"]
  P11 -- "undefined" --> B11
  E2 --> P4{"config.modelDirectory !== undefined && config.vadModelPath !== undefined<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:117"}
  P4 -- "yes" --> B04["B04 offline: no sources, no download steps"]
  P4 -- "no" --> P5{"source !== undefined && !this.downloadSources.includes(source)<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:185"}
  P5 -- "yes" --> B06["B06 prepare() throws: source unavailable"]
  P5 -- "no" --> P6{"this.preparing && this.preparing.downloadSource !== downloadSource<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:191"}
  P6 -- "yes" --> B07["B07 prepare() throws: cancel first"]
  P6 -- "no" --> P7{"config.modelOrigin === undefined ? config.modelOrigins : [config.modelOrigin]<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/runtime.ts:163"}
  P7 -- "modelOrigin set" --> B05["B05 one origin, no probe, no fallback"]
  P7 -- "origins list (default)" --> P8{"error.download.reason === 'storage'<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/runtime.ts:170"}
  P8 -- "retryable reason, origin left" --> B08["B08 next origin downloaded"]
  P8 -- "storage, unknown or last origin" --> B08
  B08 --> P9{"abort.signal.aborted<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:200"}
  P9 -- "yes" --> B09["B09 phase cancelled"]
  P9 -- "no" --> B09
```

```mermaid
flowchart TD
  E4(["provider.transcribe(input, signal)<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:224"]) --> P12{"phase !== 'ready' && phase !== 'standby'<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:287"}
  P12 -- "yes" --> B12["B12 rejected: prepare before recording"]
  P12 -- "no" --> P13{"this.pending >= this.config.maxPending<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:231"}
  P13 -- "yes" --> B13["B13 rejected: queue is full"]
  P13 -- "no (default)" --> W["POST http://127.0.0.1:port/transcribe<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:291"]
  W -- "400 or 413 with code invalid-input" --> P14{"error instanceof SpeechInputError<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:302"}
  P14 -- "yes" --> B14["B14 SpeechInputError, worker stays warm"]
  P14 -- "no" --> R["worker terminated, phase standby<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:303"]
  W -- "200 with strict JSON" --> B15["B15 transcript returned"]
  W --> P10{"this.pending === 0 && !this.lifetime.signal.aborted && this.config.idleTimeoutMs > 0<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:240"}
  P10 -- "yes" --> B10["B10 idle: worker reclaimed"]
  P10 -- "no" --> B15
```

## Invariants and traps

- An input rejection never costs the worker: `SpeechInputError` is re-thrown before the `stop()` fallback, so the worker survives a bad language or malformed WAV — enforced at `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:302`. Every other failure calls `stop()` and publishes `standby` (`recognizer.ts:303-304`); reordering these two statements silently turns every bad recording into a cold model load.
- Inference is strictly serial: one `this.tail` promise chains every admitted job (`vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:234`), and `B13` counts running and waiting jobs together (`recognizer.ts:233`). Nothing else may start a second worker while `this.worker` is set (`recognizer.ts:252`).
- The worker's only stdout line is `{"port":N}` with a trailing newline (`vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/worker.ts:21`); `readReady` accepts the first `\n`-terminated frame up to `maxLogBytes` and treats an early exit as a readiness failure carrying the collected stderr text (`recognizer.ts:50-61`). A worker that prints anything else before readiness fails preparation with `Invalid speech worker readiness`.
- Activation is offline: `apply` only calls `worker.inspect()` inside the effect (`vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/index.ts:35`), and `inspectRuntime` never writes or downloads (`runtime.ts:91`). Disposal awaits `unregister()`, `worker.dispose()` and the queued tail, in that order (`index.ts:36-40`, `recognizer.ts:320-326`).
- Only managed assets are integrity-checked. Explicit `modelDirectory`/`vadModelPath` files are checked for accessibility only and skip the size/SHA-256 comparison (`vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/runtime.ts:76-79`); the deployer owns that content.
- `maxAudioBytes` gates three times and the three bounds must stay ordered: the config default 4 MiB (`config.ts:72`), the worker's `length < 46 || length > maxAudioBytes` (`process-server.ts:30`), and `audio.byteLength > maxAudioBytes` in `validateInput` (`input.ts:19`). A looser worker bound is the only way a recording reaches native inference with an impossible length.
- The download probe is best-effort: a failed `HEAD` probe is swallowed (`vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/model-sources.ts:25-31`) and every probe settles before the caller returns (`model-sources.ts:34`), so preparation still downloads in the configured order. A single origin returns before probing (`model-sources.ts:18`). Response latency is never used as throughput (`modelProbeTimeoutMs=3000`, `config.ts:65`).
- Progress notifications are throttled: a `downloading` publish is dropped while the resource is unchanged, bytes are not final, and `progressIntervalMs` (default 100, `config.ts:80`) has not elapsed (`vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:159-160`); a new resource always publishes.
- The worker path depends on the Host's own extension: `import.meta.url.endsWith('.ts')` selects `worker.ts` (`vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/runtime.ts:64`), which makes `start` add `--import tsx/esm` (`recognizer.ts:263`). Source launches therefore need tsx resolvable from the Host, and a renamed module breaks worker resolution.
- Unsupported hosts fail at preparation, not at activation: ``!supported.includes(`${process.platform}-${process.arch}`)`` (`vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/runtime.ts:57`) surfaces as `phase: 'failed'` with `Local speech is unavailable for <platform>-<arch>`, because `B11` runs inside a preparation task. Supported: `darwin-arm64`, `darwin-x64`, `linux-arm64`, `linux-x64`, `win32-x64`.
- The `new URL(origin)` loop at `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/index.ts:24` cannot fire for validated config: `modelOrigin`/`modelOrigins` already match `^https?:\/\/[^/\s?#@]+\/?$` (`config.ts:62-63`). Do not cite it as the origin validator.
- An idle-reclaimed worker is not idle at the phase level: `standby` still admits recordings and the next call passes `B12` and then publishes `waking` instead of `loading` (`const cached = this.runtime !== undefined`, `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/recognizer.ts:254`, phase chosen at `recognizer.ts:259`).
- Verified cache files stay usable after cancellation or failure; partial downloads are removed by the `finally` at `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/runtime.ts:139` and a retry starts from zero.

## Verify

```
pnpm exec vitest run packages/experimental/speech-to-text-sensevoice/tests/model-sources.spec.ts packages/experimental/speech-to-text-sensevoice/tests/download-error.spec.ts
pnpm exec vitest run packages/experimental/speech-to-text-sensevoice/tests
pnpm exec vitest run --config vitest.e2e.config.ts packages/experimental/speech-to-text-sensevoice/tests/local.e2e.ts
```

The last command needs real downloaded models and an x86/arm64 CPU host; the first two are keyless and offline.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `package.json` and `tsconfig.json` are the only manifests, `runtime/assets.json` is pinned data read at `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/runtime.ts:58`, and `tests/` holds the unit, protocol and e2e specs.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice`
<!-- study:end -->
