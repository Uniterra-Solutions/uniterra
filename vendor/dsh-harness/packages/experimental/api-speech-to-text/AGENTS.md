# api-speech-to-text

<!-- study:begin -->
## Scope

The authenticated `speech` Remote namespace: browser clients read provider choices and limits, follow readiness, persist a selection, drive Host preparation, and submit one complete recording for transcription. Every method re-publishes `ctx.speechToText` over Typert; the only business decisions owned here are audio intake limits and rejection classification, applied before any provider runs. Audio is transient — no Session event, attachment or transcript history — so what a caller observes is a JSON catalog, a stream of catalogs, or a `Transcript` / `RemoteError` pair.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Remote unary `speech.catalog` | `await remote.speech.catalog()` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:44` |
| Remote stream `speech.follow` | `remote.speech.follow(signal)` (async iterable) | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:53` |
| Remote unary `speech.configure` | `await remote.speech.configure(patch)` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:63` |
| Remote unary `speech.prepare` | `remote.speech.prepare(providerId, options?)` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:71` |
| Remote unary `speech.cancelPreparation` | `await remote.speech.cancelPreparation(providerId)` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:79` |
| Remote unary `speech.transcribe` | `await remote.speech.transcribe({ audioBase64, providerId?, language? }, signal)` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:88` |
| Plugin default export | `ctx.plugin(SpeechController, { maxAudioBytes, maxDurationSeconds })`; injects `speechToText`, `typert` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:28` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | catalog read | one detached JSON catalog: provider snapshot merged with `maxAudioBytes`/`maxDurationSeconds`; no provider is driven | `return { ...this.ctx.speechToText.snapshot(), ...this.config }` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:45` | `api.catalog()` with one registered provider → `selection`, `providers`, `maxAudioBytes: 32044` (`tests/controller.spec.ts:29`) | single path; default for `catalog`; the limits win over any snapshot field of the same name |
| `B02` | readiness stream | caller gets an initial catalog then a new complete catalog per change; aborting `signal` ends the iterable | `@Remote({ mode: 'stream' })` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:53` | `api.follow(signal)` → one `next()`, then `lifetime.abort()` settles it (`tests/controller.spec.ts:33-35`) | cross: `speech-to-text` owns the snapshot/coalescing loop (`speech-to-text/src/index.ts:97-117`); a disconnect does not cancel preparation |
| `B03` | persist selection | resolves after the profile write and live update; rejects when settings/profile is absent, or provider/language unsupported | `return this.ctx.speechToText.configure(patch)` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:64` | `await api.configure({ language: 'zh' })` on a bare `Context` rejects `Speech selection requires the settings service…` (`tests/controller.spec.ts:70`) | delegates to `speech-to-text/src/index.ts:137` (settings guard), `:146`/`:148` (provider, language) |
| `B04` | start/join preparation | returns `void` synchronously once the Host task is started or joined; unknown provider rejects; omitted `options` keeps the provider's configured download policy | `this.ctx.speechToText.prepare(providerId, options)` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:72` | `api.prepare(id, { downloadSource: 'https://hf-mirror.com' })` forwards that source (`tests/controller.spec.ts:52-53`) | cross: `speech-to-text/src/index.ts:158-161`; success is observable through `follow`, not through this call's return |
| `B05` | cancel preparation | resolves only after the provider's task settles; unknown provider rejects | `return this.ctx.speechToText.cancelPreparation(providerId)` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:80` | `await api.cancelPreparation(id)` (`tests/controller.spec.ts:32`) | cross: `speech-to-text/src/index.ts:169-173` |
| `B06` | aborted before intake | rejects with the caller's abort reason; no decode, no provider call | `signal.throwIfAborted()` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:90` | `transcribe({ audioBase64: recording() }, AbortSignal.abort(new Error('cancel')))` rejects `cancel` (`tests/controller.spec.ts:71`) | the abort reason crosses the Remote unwrapped, unlike `B15` |
| `B07` | encoded size pre-screen | `RemoteError` code `speech/invalid-audio` with `details.reason: 'encoding-or-size'`, before base64 decoding | `if (encoded.length > Math.ceil(this.config.maxAudioBytes / 3) * 4) {` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:92` | `'x'.repeat(50000)` against the fixture limit `32044` (`tests/controller.spec.ts:11,58`) | default `maxAudioBytes: z.natural().min(46).default(4 * 1024 * 1024)` (`index.ts:31`); limit is `ceil(bytes/3)*4` characters, i.e. the base64 encoding of the byte limit |
| `B08` | non-canonical base64 | rejects `speech/transcription-failed` whose message/reason is `Audio must use canonical base64 encoding` | `if (audio.toString('base64') !== encoded) throw new Error('Audio must use canonical base64 encoding')` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:97` | `'AAAA?'` — `Buffer.from` silently drops `?`, re-encoding yields `'AAAA'` (`tests/controller.spec.ts:58`) | classified as `transcription-failed`, not `invalid-audio`: the code a caller switches on differs from `B07` |
| `B09` | decoded byte limit | rejects `speech/transcription-failed` with `Audio exceeds the configured byte limit` | `if (audio.length > this.config.maxAudioBytes) throw new Error('Audio exceeds the configured byte limit')` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:98` | the 32044-byte `recording()` plus 2 zero bytes → 32046 decoded bytes vs `maxAudioBytes: 32044` (`tests/controller.spec.ts:62-63`) | narrow overshoot only: the pre-screen bucket `ceil(bytes/3)*4` is shared by `max`, `max+1`, `max+2` when `max % 3 !== 0`, so only those sizes reach this check; a newline-sized overshoot is caught earlier by `B07` |
| `B10` | WAV header / duration | rejects `speech/transcription-failed` with the WAV validator's message (`canonical 16 kHz mono PCM16 WAV` or `Audio exceeds {n} seconds`) | `validateWave(audio, this.config.maxDurationSeconds)` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:99` | `maxDurationSeconds: 0.5` with a 1-second recording (`tests/controller.spec.ts:64`) | cross: `speech-to-text/src/wave.ts:11-18` (header), `:21` (duration); default `maxDurationSeconds: z.number().min(1).default(120)` (`index.ts:32`) |
| `B11` | provider omitted | provider resolved from the persisted default selection, not from the request | `...request.providerId === undefined ? {} : { providerId: request.providerId },` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:101` | `api.transcribe({ audioBase64: recording() })` uses the configured `defaultProvider` (`tests/controller.spec.ts:38`) | cross: `speech-to-text/src/index.ts:181`; an unknown id resolves to a rejection inside the `B15` wrapper |
| `B12` | language omitted | language resolved from the persisted selection; the provider must list it | `...request.language === undefined ? {} : { language: request.language },` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:102` | omitted `language` arrives as `'auto'` (`tests/controller.spec.ts:39`) | cross: `speech-to-text/src/index.ts:182` and its language check `:148` |
| `B13` | transcript returned | resolves the provider's final `Transcript`; no Session event or attachment is appended | `return await this.ctx.speechToText.transcribe(spec, signal)` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:104` | `api.transcribe({ audioBase64: recording(), providerId: id, language: 'zh' })` → `{ text: '你好' }` (`tests/controller.spec.ts:36`) | default for `transcribe`; cross: `speech-to-text/src/index.ts:192-208` pins one provider, no fallback |
| `B14` | abort after work began | rejection is the caller's abort reason; abort is not converted into a `RemoteError` | `signal.throwIfAborted()` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:106` | abort the `signal` while the provider's `transcribe` is pending | the catch re-checks abort before wrapping, so cancellation wins over the failure code |
| `B15` | failure normalized | rejects `RemoteError` code `speech/transcription-failed`, message = provider message or `String(error)`, `details.reason` the same string | `const reason = error instanceof Error ? error.message : String(error)` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:107` | `recognize` rejecting with `'failed'` → message `failed` (`tests/controller.spec.ts:74-75`); reject `new Error('offline')` → `code: 'speech/transcription-failed'` (`:73`) | also the landing spot for `resolve` failures (unavailable provider, unsupported language) from `speech-to-text/src/index.ts:146,148`; the `RemoteError` throw is at `index.ts:108` |

Excluded, because no caller can tell the difference: the constructor's `super(ctx, 'speechController', { namespace: 'speech' })` (`src/index.ts:36`, registration/naming only), `static inject` (`:29`, load-time wiring: a missing service fails at plugin load, not per request), the schema guards `z.natural().min(46)` / `z.number().min(1)` (`:31-32`, an invalid `cordis.yml` value fails at load), and `Buffer.from(encoded, 'base64')` (`:95`, base64 decoding of arbitrary characters never throws — `B08` is the actual guard).

## Selection paths

```mermaid
flowchart TD
  E1(["speech.catalog()<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:44"])
  E2(["speech.follow(signal)<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:54"])
  E3(["speech.configure(patch)<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:64"])
  E4(["speech.prepare(id, options?)<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:72"])
  E5(["speech.cancelPreparation(id)<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:80"])
  E6(["speech.transcribe(request, signal)<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:89"])

  E1 --> B01["B01 catalog read<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:45"]
  E2 --> B02["B02 readiness stream<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:53"]
  E3 --> B03["B03 persist selection<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:64"]
  E4 --> B04["B04 start/join preparation<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:72"]
  E5 --> B05["B05 cancel preparation<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:80"]

  E6 --> P6{"signal.throwIfAborted()<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:90"}
  P6 -- "aborted" --> B06["B06 aborted before intake<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:90"]
  P6 -- "not aborted" --> P7{"encoded.length > Math.ceil(this.config.maxAudioBytes / 3) * 4<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:92"}
  P7 -- "yes" --> B07["B07 encoded size pre-screen<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:92"]
  P7 -- "no" --> P8{"audio.toString('base64') !== encoded<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:97"}
  P8 -- "true" --> B08["B08 non-canonical base64<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:97"]
  P8 -- "false" --> P9{"audio.length > this.config.maxAudioBytes<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:98"}
  P9 -- "yes" --> B09["B09 decoded byte limit<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:98"]
  P9 -- "no" --> P10{"validateWave(audio, this.config.maxDurationSeconds)<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:99"}
  P10 -- "throws" --> B10["B10 WAV header / duration<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:99"]
  P10 -- "passes" --> P11{"request.providerId === undefined<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:101"}
  P11 -- "true" --> B11["B11 provider omitted<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:101"]
  P11 -- "false" --> P12{"request.language === undefined<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:102"}
  P12 -- "true" --> B12["B12 language omitted<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:102"]
  P12 -- "false" --> P13{"this.ctx.speechToText.transcribe(spec, signal)<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:104"}
  P13 -- "resolves" --> B13["B13 transcript returned<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:104"]
  P13 -- "rejects" --> P14{"signal.throwIfAborted()<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:106"}
  P14 -- "aborted" --> B14["B14 abort after work began<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:106"]
  P14 -- "not aborted" --> B15["B15 failure normalized<br/>vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:107"]
```

Both omitted-field arms are terminals of their own predicate: `B11` and `B12` change which selection `resolve` receives, not whether transcription runs, so an explicit id or language follows the same branch to the provider call.

## Invariants and traps

- The encoded-length pre-screen (`src/index.ts:92`) and the decoded-length check (`:98`) must stay ordered and consistent: the pre-screen bound is the base64 length of `maxAudioBytes` (`ceil(bytes/3)*4`), so a request can pass `B07` and still fail `B09` only through the padding round-trip, and any edit to one constant alone silently changes which code the caller sees. — enforced at `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:92` and `:98`
- Two different `RemoteError` codes carry intake failures: `speech/invalid-audio` exists only for `B07` (`:93`), while `B08`, `B09`, `B10` and every provider failure leave as `speech/transcription-failed` (`:108`). A client that branches on `speech/invalid-audio` will not catch non-canonical base64. — enforced at `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:93` and `:108`
- The catch re-checks the abort signal (`:106`) before constructing the error: cancellation must surface the abort reason even when the provider rejected first. Deleting that line turns every cancel into a `speech/transcription-failed`. — enforced at `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:106`
- Validation precedes resolution (`:97-99` before `:100`): a malformed recording never reaches `ctx.speechToText.resolve`, so no provider is selected and no preparation is started by an invalid request. The tests assert this with `expect(recognize).not.toHaveBeenCalled()` (`tests/controller.spec.ts:65`). — enforced at `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:97-100`
- The service forwards `signal` into `ctx.speechToText.transcribe` and never wraps it in its own `AbortSignal`: cancelling the Remote contribution disposes the caller's signal, which is the only cancellation path. — enforced at `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:104`
- `catalog()` spreads `this.config` last (`:45`), so the controller's limits always shadow a same-named field in the provider snapshot; reversing the spread order would let provider state override the advertised intake bound. — enforced at `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:45`
- The browser-side `./remote` and `./typert` entry points declared in the manifest are build-generated targets with no source in this directory (`package.json:28-35`); changing a `@Remote` method signature is a wire change for the Web client even though nothing here looks like a protocol file. — not enforced (generated at build; see `README.md:28`)
- The default-provider fallback is only checked through `resolve`, i.e. after the audio is already validated and decoded: `B07`–`B10` rejections win over any provider/language misconfiguration. — cross: `speech-to-text/src/index.ts:181-183`

## Verify

```sh
pnpm exec vitest run packages/experimental/api-speech-to-text   # both specs; root vitest include, vitest.config.ts:138
pnpm run typecheck                                              # tsconfig references: speech-to-text, typert/protocol
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The delegated behaviour lives in the sibling package `packages/experimental/speech-to-text` (`src/index.ts`, `src/wave.ts`), which owns the rows this file only reaches at the boundary.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/api-speech-to-text`
<!-- study:end -->
