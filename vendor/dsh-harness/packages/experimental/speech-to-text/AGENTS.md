# speech-to-text

<!-- study:begin -->
## Scope

A Cordis service (`ctx.speechToText`) that is the provider-neutral registry and dispatcher for speech recognition. An importer registers recognizer objects, observes their readiness, persists the default `providerId`/`language` selection into the plugin's own profile entry, and then gets exactly one provider's `Transcript` for one complete recording — or an explicit rejection, never a fallback to another provider. A second exported surface, `validateWave`, admits a browser recording only if it is a canonical 16 kHz mono PCM16 WAV within a caller-supplied duration limit. Providers themselves (e.g. `packages/experimental/speech-to-text-sensevoice/`) and the HTTP/UI consumers (`packages/experimental/api-speech-to-text/`, `packages/experimental/client-ui-voice-input/`) own their own decisions; this directory owns admission, selection, lifetime, and cancellation.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis service `speechToText` | `ctx.get('speechToText')` / `ctx.speechToText` after the plugin mounts | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:48` |
| Plugin config | `cordis.yml` `config: { defaultProvider, language }`, resolved by `SpeechToText.Config` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:36` |
| `register(provider)` | `const dispose = speech.register(provider)` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:63` |
| registration disposer | `await dispose()` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:70` |
| `listProviders()` | `speech.listProviders()` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:86` |
| `follow(caller)` | `for await (const snapshot of speech.follow(signal))` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:97` |
| `snapshot()` | `speech.snapshot()` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:123` |
| `configure(patch)` | `await speech.configure({ language: 'zh' })` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:134` |
| `prepare(id, options?)` | `speech.prepare(id, { downloadSource })` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:158` |
| `cancelPreparation(id)` | `await speech.cancelPreparation(id)` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:169` |
| `resolve(request)` | `const spec = speech.resolve({ audio })` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:180` |
| `transcribe(spec, signal)` | `await speech.transcribe(spec, signal)` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:192` |
| `validateWave(audio, maxDurationSeconds)` | `validateWave(bytes, 120)` from `@deepseek-ai/dsh-experimental-speech-to-text/wave` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/wave.ts:9` |

Excluded, because no caller-visible decision sits here: `listProviders()` (linear map over the roster, `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:87`), `changed()` fan-out (`vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:90`), the `wake`/`listeners` bookkeeping inside `follow()` (`vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:100`), and `locale/*.json` (product copy data, no branch).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | duplicate registration | `register()` throws `` `Speech provider already registered: ${id}` ``; the original registration, its observers and its pending work are untouched | `this.providers.has(provider.info.id)` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:65` | `register(sameProvider)` twice | admission check runs after the disposal guard `this.lifetime.signal.throwIfAborted()` (`:64`), which throws `Speech service disposed` instead |
| `B02` | stale disposer | calling an old disposer after its registration was replaced is a no-op: the replacement stays listed and its work is not aborted | `this.providers.get(registration.provider.info.id) !== registration` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:74` | `await remove(); register(sameIdAgain); await remove()` → roster still has the new provider | the guard makes the disposer idempotent; double-dispose also returns here |
| `B03` | provider without preparation | `snapshot()`/`follow()` report `preparation: { phase: 'ready' }`, the UI shows no preparation control, and `prepare()`/`cancelPreparation()` silently succeed instead of erroring | `provider.preparation?.snapshot() ?? { phase: 'ready' }` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:125` | `register({ info, transcribe })` with no `preparation` → `snapshot().providers[0].preparation` is `{ phase: 'ready' }` | providers *with* preparation subscribe at `:67`, so each state change wakes observers; the optional-call sites are `:161` and `:172` |
| `B04` | observer stream | the first `next()` resolves immediately with a full `SpeechSnapshot`, each later change yields one more, and the iterator finishes `{ done: true }` when the caller aborts or the service is disposed | `!changed` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:108` | `for await` a `follow(signal)` with no changes → exactly one snapshot, then nothing until a registration or `configure()` happens | initial `changed = true` (`:101`) is why it does not wait; termination signal is `AbortSignal.any([caller, this.lifetime.signal])` (`:98`) and `if (aborted()) break` (`:109`); woken also by `loader/volatile-update` (`:50`) |
| `B05` | configure without Settings/Loader | `configure()` rejects with `Speech selection requires the settings service and a profile entry`; nothing is persisted and the live selection is unchanged | `settings === undefined \|\| entry === undefined` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:137` | mount via `ctx.plugin(SpeechToText, …)` with no `settings` service → `configure({ language: 'zh' })` rejects | the second half of the predicate comes from `this.entryId = ctx.fiber.entry?.options.id` (`:49`), so a bare mount can never configure; `settings` is read through `ctx.get('settings')` (`:135`) |
| `B06` | unknown provider id | rejection `` `Speech provider is unavailable: ${id}` `` from every method that takes an id; no audio is sent anywhere | `!registration` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:146` | `configure({ providerId: 'missing' })`, `resolve({ audio, providerId: 'missing' })`, `prepare('missing')`, `cancelPreparation('missing')` | same message re-issued by `resolve`/`configure` through `selectedProvider` (`:146`) and by the duplicated guards in `prepare` (`:160`) and `cancelPreparation` (`:171`) |
| `B07` | unsupported language | rejection `` `Speech provider ${id} does not support language: ${language}` `` before any profile write, so the stored selection keeps its previous language | `!registration.provider.info.languages.includes(language)` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:147` | provider `languages: ['auto','zh','en','ja']`, then `configure({ language: 'fr' })` → rejects, `settings.update` never called | the check reads the *selected* provider's list, so `configure({ providerId })` can fail on the currently stored language (test `tests/service.spec.ts:185`); `languages` comes from provider metadata (`vendor/dsh-harness/packages/experimental/speech-to-text/src/types.ts:21`) |
| `B08` | partial selection write | only the fields present in the patch reach the profile entry; the omitted field keeps its live value and is not rewritten | `patch.providerId === undefined ? {} : { defaultProvider: patch.providerId }` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:140` | `configure({ providerId: 'cloud' })` then `configure({ language: 'en' })` → profile patches `{ defaultProvider: 'cloud' }` then `{ language: 'en' }` | the language half mirrors it on `:141`; omitted values are filled from live config at `:138`–`:139` before validation, then `settings.update` (`:140`) re-publishes through `loader/volatile-update` |
| `B09` | composition defaults (default) | the request's missing `providerId`/`language` are filled from the plugin's config, so `resolve({ audio })` returns the configured default recognizer and language | `request.providerId ?? this.config.defaultProvider.get() as SpeechProviderId` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:181` | config `{ defaultProvider: 'local', language: 'zh' }`, `resolve({ audio })` → `{ provider: local, language: 'zh' }` | language arm is `request.language ?? this.config.language.get()` (`:182`); `defaultProvider` is `required()` so a composition that omits it fails at config resolution (`:37`), `language` defaults to `'auto'` (`:38`); explicit ids win over config |
| `B10` | transcript returned (default) | the provider's resolved `Transcript` is returned unchanged (`text`, `audioSeconds`, `inferenceSeconds`); no retry, no second provider | default — none of `signal.throwIfAborted()` (`:193`), `registration?.provider !== spec.provider` (`:195`) or `combined.throwIfAborted()` (`:198`, `:204`) fires | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:199` | `transcribe(resolve({ audio }), signal)` with a live registration → `{ text: 'hello', audioSeconds: 1, inferenceSeconds: 0.1 }` | the spec pins the provider *instance*, which is why `transcribe` takes no request and cannot re-resolve |
| `B11` | aborted before start | the call rejects with the abort reason and the provider's `transcribe` is never invoked | `combined.throwIfAborted()` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:198` | `transcribe(spec, AbortSignal.abort(new Error('cancelled')))` → rejects `cancelled`, provider call count stays 0 | the earlier `signal.throwIfAborted()` (`:193`) covers a pre-aborted caller signal; `combined` adds the registration lifetime (`:196`), so a removal between `resolve` and the microtask also lands here |
| `B12` | withdrawn or replaced registration | rejection `Resolved speech provider is no longer registered`; the replacement registered under the same id never receives the audio | `registration?.provider !== spec.provider` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:195` | `spec = resolve({ audio })`; `await removeA(); await transcribe(spec, input)` → rejects, no fallback | identity comparison, not id comparison — this is the "no fallback sends audio elsewhere" guarantee |
| `B13` | unloaded mid-flight | a removal during a running transcription aborts it and the caller sees a rejection (`Speech provider unloaded`) instead of the transcript the provider may still return | `combined.throwIfAborted()` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:204` | provider waiting on `signal` for abort, caller `await remove()` → in-flight `transcribe` rejects `unloaded` | the post-settlement re-check is what makes a race return a failure rather than a transcript; the registration's lifetime is aborted at `:78` before `Promise.allSettled(registration.pending)` (`:79`) |
| `B14` | non-canonical WAV | `validateWave` throws `Audio must be a canonical 16 kHz mono PCM16 WAV recording`; nothing is retained or forwarded | `data.length < 46 \|\| data.toString('ascii', 0, 4) !== 'RIFF'` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/wave.ts:11` | a 44-byte header-only WAV, a stereo file (`readUInt16LE(22) !== 1`), or an odd-length data chunk (`(data.length - 44) % 2 !== 0`) | one long conjunction through `:17` pins RIFF/WAVE/`fmt `/16-byte fmt/PCM/mono/16000 Hz/32000 B/s/16-bit/`data`, `readUInt32LE(4) !== data.length - 8` and `readUInt32LE(40) !== data.length - 44`; extra trailing chunks are rejected, not tolerated |
| `B15` | recording too long | throws `` `Audio exceeds ${maxDurationSeconds} seconds` ``; duration is `(data.length - 44) / 32000` | `seconds > maxDurationSeconds` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/wave.ts:21` | `validateWave(bytes, 120)` with 121 s of PCM → throws `Audio exceeds 120 seconds` | the limit is a caller argument, not plugin config — the consuming HTTP layer owns the quota; boundary is exclusive (`seconds === max` is admitted) |

## Selection paths

```mermaid
flowchart TD
  S(["ctx.speechToText (Cordis service)"])
  W(["validateWave(audio, maxDurationSeconds)"])
  REG(["register(provider)"])
  DIS(["returned disposer"])
  OBS(["snapshot() / follow(caller)"])
  CFG(["configure(patch)"])
  RES(["resolve(request)"])
  TR(["transcribe(spec, signal)"])
  PRE(["prepare(id) / cancelPreparation(id)"])

  S --> REG
  S --> DIS
  S --> OBS
  S --> CFG
  S --> RES
  S --> PRE
  W --> P14{"data.length < 46 || data.toString('ascii', 0, 4) !== 'RIFF'<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/wave.ts:11"}
  RES --> TR

  REG --> P1{"this.providers.has(provider.info.id)<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:65"}
  P1 -- "true" --> B01["B01 duplicate id rejected"]
  P1 -- "false" --> L1(["registered; roster and snapshot change"])

  DIS --> P2{"this.providers.get(registration.provider.info.id) !== registration<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:74"}
  P2 -- "true" --> B02["B02 stale disposer no-op"]
  P2 -- "false" --> L2(["removed, lifetime aborted, pending joined"])

  OBS --> P3{"provider.preparation?.snapshot() ?? { phase: 'ready' }<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:125"}
  P3 -- "preparation absent" --> B03["B03 provider without preparation"]
  P3 -- "preparation present" --> L3(["Host-owned preparation state published"])
  OBS --> P4{"!changed<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:108"}
  P4 -- "false (initial or woke)" --> B04["B04 observer stream"]
  P4 -- "true (waiting)" --> P5{"if (aborted()) break<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:109"}
  P5 -- "aborted" --> L4(["done: iterator finishes"])
  P5 -- "live" --> L5(["next snapshot yielded"])

  CFG --> P6{"settings === undefined || entry === undefined<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:137"}
  P6 -- "true" --> B05["B05 configure without Settings/Loader"]
  P6 -- "false" --> P7{"!registration<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:146"}
  P7 -- "true" --> B06["B06 unknown provider id"]
  P7 -- "false" --> P8{"!registration.provider.info.languages.includes(language)<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:147"}
  P8 -- "true" --> B07["B07 unsupported language"]
  P8 -- "false" --> B08["B08 partial selection write"]

  PRE --> P9{"!registration<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:160"}
  P9 -- "true" --> L6(["rejects: Speech provider is unavailable"])
  P9 -- "false" --> L7(["preparation started or cancelled; no-op when preparation is absent"])

  RES --> P10{"request.providerId ?? this.config.defaultProvider.get()<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:181"}
  P10 -- "omitted" --> B09["B09 composition defaults (default)"]
  P10 -- "explicit" --> L8(["provider and language pinned into a SpeechSpec"])

  TR --> P11{"registration?.provider !== spec.provider<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:195"}
  P11 -- "true" --> B12["B12 withdrawn or replaced registration"]
  P11 -- "false" --> P12{"combined.throwIfAborted()<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:198"}
  P12 -- "throws" --> B11["B11 aborted before start"]
  P12 -- "passes" --> P13{"combined.throwIfAborted()<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:204"}
  P13 -- "throws" --> B13["B13 unloaded mid-flight"]
  P13 -- "passes" --> B10["B10 transcript returned (default)"]

  P14 -- "true" --> B14["B14 non-canonical WAV"]
  P14 -- "false" --> P15{"seconds > maxDurationSeconds<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/wave.ts:21"}
  P15 -- "true" --> B15["B15 recording too long"]
  P15 -- "false" --> L9(["duration in seconds returned"])
```

## Invariants and traps

- **Registration admission is refused after service disposal.** `register()` calls `this.lifetime.signal.throwIfAborted()` before the duplicate check, so a late registration throws `Speech service disposed` rather than leaking a provider into a dead registry — enforced at `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:64`.
- **A registration is three lifetimes in one object.** Its `AbortController` aborts accepted work, its `pending` set is joined before the disposer resolves, and its `unsubscribe` releases the provider's preparation subscription — in that order at `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:78`–`:79`. An innocent edit that resolves the disposer before `Promise.allSettled(registration.pending)` lets a caller unload a provider whose transcription is still running.
- **Observing is not owning.** `follow()` builds its own signal from the caller and the service lifetime and never calls `preparation.cancel()`, so closing a browser stream must not cancel a Host-owned download — `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:98`, with cancellation reachable only through `cancelPreparation` (`vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:172`).
- **Validate before persist.** `selectedProvider()` runs at `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:139`, before `settings.update` at `:140`, so a rejected provider or language leaves the profile byte-identical; the tests assert the write list is empty.
- **`transcribe()` routes by identity, never by id.** `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:195` compares the pinned `SpeechProvider` object; a replacement registered under the same id must be rejected, which is what makes "no fallback" true across a reload.
- **`defaultProvider` has no default.** `z.string().min(1).required()` at `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:37` means a composition that omits it fails at config resolution; `language` is `default('auto')` at `:38`. A provider whose `languages` lacks `'auto'` therefore cannot be the default under the default language.
- **`entryId` is captured once from the Loader entry** (`vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:49`); mounting the class directly makes `configure()` permanently unavailable even after `ctx.provide('settings', …)`. Not enforced beyond that read — the service does not retry the capture.
- **`snapshot()` and `listProviders()` return detached copies** (`vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:124`, `:87`); a consumer mutating the returned array or viewer objects cannot corrupt the registry. Providers' `info.languages`/`downloadSources` arrays are *not* copied — those are borrowed from the provider.
- **`validateWave` requires the 44-byte layout exactly.** `data.readUInt32LE(4) !== data.length - 8` and `data.readUInt32LE(40) !== data.length - 44` (`vendor/dsh-harness/packages/experimental/speech-to-text/src/wave.ts:16`–`:17`) reject RIFF files carrying extra `LIST`/`fact` chunks, which many browsers and ffmpeg write; the audio must be re-encoded, not trimmed.
- **The duration limit is not configuration.** `maxDurationSeconds` is a parameter of `validateWave` (`vendor/dsh-harness/packages/experimental/speech-to-text/src/wave.ts:9`); the HTTP consumer owns the quota. A provider-facing change here cannot be tuned from `cordis.yml`.

## Verify

```
pnpm run typecheck
pnpm run test -- packages/experimental/speech-to-text/tests/service.spec.ts
pnpm run test -- packages/experimental/speech-to-text/tests
```

`package.json` declares no `scripts` of its own; both specs run under the workspace runner. The configuration spec boots a temp profile through the Loader, so it exercises the Settings/persist path (`tests/configuration.spec.ts:12`) rather than a hand-built `ctx.plugin`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/` and `tests/fixtures/` hold data only.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/speech-to-text`
<!-- study:end -->
