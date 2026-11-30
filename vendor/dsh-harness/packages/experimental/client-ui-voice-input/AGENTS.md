# @deepseek-ai/dsh-experimental-client-ui-voice-input

<!-- study:begin -->
## Scope

Callers get one optional browser plugin that turns speech into editable draft text: an outline microphone between the model selector and Send, a recording toolbar with waveform, and the transcript inserted at the editor selection the user held when recording started. The same plugin owns the voice bundle's details page (recognition provider/language preferences, microphone picker with live level, per-provider preparation) and its activation prompt. All provider state arrives through one Host readiness stream; the package never sends anything to a model, so nothing it does is model-visible and nothing is logged.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin `apply(ctx)` (export `./client`) | DSH client loader mounts `@deepseek-ai/dsh-experimental-client-ui-voice-input/client`; requires `remote`, `slots`, `locale` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/index.ts:13` |
| Client `inject` (loader contract) | loader reads the named export before calling `apply` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:19` |
| Slot `conversation.input.activity` | composer toolbar renders `VoiceInput` with `sessionId`, `inputActions`, `locked` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:54` |
| Slot `plugins.bundle.config` | bundle details page for `@deepseek-ai/dsh-experimental-voice-input-bundle` renders `VoicePreparation` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:57` |
| Slot `plugins.bundle.activation` | bundle activation prompt renders `VoiceSetupPrompt` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:60` |
| Injected actions `transcribe` / `configure` / `prepare` / `cancelPreparation` | component calls `ctx.remote.speech.*` through `VoiceInputInjected` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:45` |
| Host plugin `apply()` (package main) | loader calls the host face; no-op marker | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/index.ts:3` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | mount default | Speech Remote is mounted and all three slot contributions appear; the returned disposer removes both | `ctx.inject(['remote.speech', 'slots', 'locale'], registerUi)` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:74` | client boot with `remote`, `slots`, `locale` all present | default; registration failure disposes UI and Remote first (`mount.ts:75`) |
| `B02` | optional plugin navigation | Setup dialog shows the Details action while the Plugins navigation service exists, and only Later when it does not | `ctx.inject(['pluginNavigation'], (scope: Context) => {` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:30` | host without `dsh-client-ui-plugin-manager` → no Details button | cross: `dsh-client-ui-plugin-manager`; navigation read through `ctx.get('pluginNavigation')?.openBundle(...)` (`mount.ts:37`), button site `VoiceInput.tsx:163` |
| `B03` | transcript inserted | The transcript text appears in the draft at the captured span; phase returns to idle | every finish guard passes — `setPhase('idle')` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:123` | 3 s of speech, ready local provider, untouched draft | default outcome of a finished capture |
| `B04` | setup dialog | The compact trigger is replaced by a modal (install or unavailable wording) and no capture starts | `open={setupOpen && !usable}` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:160` | first click while readiness is still `checking` | default for the composer slot; variant selected at `VoiceInput.tsx:161`; tooltip disabled and `aria-haspopup="dialog"` at `:154`/`:156` |
| `B05` | details page before catalog | Details shows only a `loading` status — no provider select, language select, picker or preparation card | `{!catalog && <p role="status">{props.t('loading')}</p>}` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/PreparationCard.tsx:162` | details opened before the readiness stream delivers its first item | default for the bundle.config slot; initial snapshot `{ catalog: null, connected: false, error: null }` (`readiness.ts:21`) |
| `B06` | recording over the byte limit | Feedback text "recording exceeds the service limit"; no transcription request, no insertion, retry microphone instead | `if (audio.byteLength > active.maxAudioBytes) { feedback(t('tooLarge')); return }` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:117` | 60 s recording while `catalog.maxAudioBytes` is sized for 30 s | `maxAudioBytes` copied from `catalog` at `VoiceInput.tsx:134`; duration truncation at `audio.ts:152`; retry button `VoiceInput.tsx:179` |
| `B07` | transcription refused | Feedback text "Speech recognition failed: {message}" from the Host error; no insertion; retry microphone | `if (!result.ok) { feedback(t('failed', { message: result.error.message })); return }` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:120` | Host rejects the request for an unsupported language | thrown transport failures reach the same feedback through `failureText` (`VoiceInput.tsx:126`) |
| `B08` | no speech recognised | Feedback text "No speech recognized"; no insertion; retry microphone | `if (result.value.text === '') { feedback(t('empty')); return }` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:121` | microphone muted for the whole recording | empty text is still a successful Remote result |
| `B09` | draft moved during transcription | Feedback text "Your draft was changed…" plus an Insert button that replays the retained transcript at the current cursor | `if (!inputActions.insertText(result.value.text, active.span)) { setPending(result.value.text); feedback(t('conflict')); return }` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:122` | user types in the composer while the transcription is in flight | span captured at `VoiceInput.tsx:133`, explicit insert at `:177`; the pending text is also the cancel button's title |
| `B10` | page hidden during capture | Capture is discarded and tracks released; a transcribing request is not cancelled and still inserts | `if (document.hidden && current.current && current.current.phase !== 'transcribing') cancel()` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:90` | tab switched away while recording | blur cancels only while recording (`VoiceInput.tsx:88`); Escape cancels any active phase (`:93`) |
| `B11` | remote mutation rejected | `configure`, `prepare`, `cancelPreparation` reject with the Host error; the details card renders it in a `role="alert"` paragraph | `if (!result.ok) throw result.error` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:46` | prepare a provider the Host no longer offers | also at `mount.ts:48` and `mount.ts:51`; catch sites `PreparationCard.tsx:63`, `:127`, `:138`; `transcribe` instead returns `RemoteResult` (`mount.ts:45`, see `B07`) |
| `B12` | activation prompt dismissed | The activation modal closes without user action once readiness settles; it stays only while the selected local provider is `unprepared` or the phase is `checking` | `if (phase !== undefined && phase !== 'checking' && !needsSetup) onDismiss()` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceSetupPrompt.tsx:24` | cached model already prepared → prompt disappears after the first readiness item | default for the bundle.activation slot; `needsSetup` predicate at `VoiceSetupPrompt.tsx:22`; dialog always opened with `needsInstallation` (`:26`) |
| `B13` | prepare / retry with source choice | Prepare (unprepared) or Retry (failed/cancelled) button, Cancel while preparing, and a download-source select when the provider advertises sources | `const canPrepare = ['unprepared', 'cancelled', 'failed'].includes(state.phase)` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/PreparationCard.tsx:52` | local provider `unprepared` with two origins → Automatic plus both origins | source resolution `PreparationCard.tsx:51`; select disabled when `sources.length === 1` (`:111`); manual origin sent as `{ downloadSource: selectedSource }` (`:123`); select hidden unless `canPrepare && sources.length > 0` (`:110`) |
| `B14` | malformed microphone preference | The saved input device is reset to the system default instead of a stale id; every later recording follows the system input | `if (!saved \|\| typeof saved !== 'object' \|\| !('id' in saved) \|\| typeof saved.id !== 'string'` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/microphone-device.ts:17` | persisted `dsh.voice-input.microphone` = `{"id":5}` | persistence key at `microphone-device.ts:15`; id `''` means system input everywhere |
| `B15` | selected microphone missing | The selected input stays in the list, disabled, with its name and position and an "Unavailable" suffix; the level meter is released and no other input is chosen silently | `const missing = selected.id === '' ? inputs.length === 0 : known && !inputs.some(device => device.deviceId === selected.id)` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/MicrophonePicker.tsx:79` | Bluetooth headset switched off while details stay open | reinserted at `MicrophonePicker.tsx:93`; disabled option and label at `:132`/`:133`; meter hidden at `:136`; reconnection restores preview via `devicechange` (`:109`) |

Excluded, because no caller-observable decision: `src/index.ts:3` `apply()` returns `void` unconditionally (host marker); `disposeRecording` swallow at `VoiceInput.tsx:59` and the error-handler `console.error` at `audio.ts:106` are logging/lifecycle plumbing; the `generation`/`enumeration` guards discard stale results without changing any single outcome the caller sees; `Waveform` and `InputLevel` animation loops only redraw geometry.

## Selection paths

Plugin mount and composer dictation:

```mermaid
flowchart TD
  E0(["apply(ctx) — package export ./client<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/index.ts:13"])
  P0{"ctx.inject(['remote.speech', 'slots', 'locale'], registerUi)<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:74"}
  S["Remote mounted, three slot contributions registered<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:76"]
  X["apply rejects after disposing UI and Remote<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:75"]
  E2(["slot conversation.input.activity<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:54"])
  PNAV{"navigable = usePluginNavigation(present => present)<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:68"}
  P2{"onClick={() => { if (usable) void start(); else setSetupOpen(true) }}<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:158"}
  C1["capture row rendered, data-voice-activity=recording<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:165"]
  P4{"audio.byteLength > active.maxAudioBytes<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:117"}
  P5{"if (!result.ok)<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:120"}
  P6{"result.value.text === ''<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:121"}
  P7{"!inputActions.insertText(result.value.text, active.span)<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:122"}
  P8{"document.hidden && current.current && current.current.phase !== 'transcribing'<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:90"}
  B01["B01 mount default<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:74"]
  B02["B02 optional plugin navigation<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:30"]
  B03["B03 transcript inserted<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:123"]
  B04["B04 setup dialog<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:160"]
  B06["B06 over the byte limit<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:117"]
  B07["B07 transcription refused<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:120"]
  B08["B08 no speech recognised<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:121"]
  B09["B09 draft moved — retained transcript<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:122"]
  B10["B10 page hidden during capture<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceInput.tsx:90"]
  E0 --> P0
  P0 -- "resolves" --> S
  P0 -- "rejects" --> X
  S --> B01
  S --> E2
  E2 --> PNAV
  PNAV -- "service present → Details action, absent → hidden" --> B02
  E2 --> P2
  P2 -- "usable" --> C1
  P2 -- "no usable provider" --> B04
  C1 --> P4
  P4 -- "over limit" --> B06
  P4 -- "within limit" --> P5
  P5 -- "refused" --> B07
  P5 -- "accepted" --> P6
  P6 -- "empty text" --> B08
  P6 -- "non-empty text" --> P7
  P7 -- "span stale" --> B09
  P7 -- "inserted" --> B03
  E2 --> P8
  P8 -- "hidden page" --> B10
```

Bundle details and activation prompt:

```mermaid
flowchart TD
  E3(["slot plugins.bundle.config<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:57"])
  E4(["slot plugins.bundle.activation<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:60"])
  PCAT{"!catalog<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/PreparationCard.tsx:162"}
  P13{"const canPrepare = ['unprepared', 'cancelled', 'failed'].includes(state.phase)<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/PreparationCard.tsx:52"}
  P9{"if (!result.ok) throw result.error<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:46"}
  P14{"if (!saved #124;#124; typeof saved !== 'object' #124;#124; !('id' in saved) #124;#124; typeof saved.id !== 'string'<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/microphone-device.ts:17"}
  P15{"const missing = selected.id === '' ? inputs.length === 0 : known && !inputs.some(device => device.deviceId === selected.id)<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/MicrophonePicker.tsx:79"}
  P12{"const needsSetup = phase === 'unprepared' && provider?.location === 'host-local'<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceSetupPrompt.tsx:22"}
  B05["B05 details page before catalog<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/PreparationCard.tsx:162"]
  B11["B11 remote mutation rejected<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:46"]
  B13["B13 prepare / retry with source choice<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/PreparationCard.tsx:52"]
  B14["B14 malformed microphone preference reset<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/microphone-device.ts:17"]
  B15["B15 selected microphone missing<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/MicrophonePicker.tsx:79"]
  B12["B12 activation prompt dismissed<br/>vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/VoiceSetupPrompt.tsx:24"]
  E3 --> PCAT
  PCAT -- "no catalog yet" --> B05
  PCAT -- "catalog present" --> P13
  E3 --> P14
  E3 --> P15
  E3 --> P9
  P13 -- "canPrepare" --> B13
  P9 -- "refused" --> B11
  P14 -- "persisted value invalid" --> B14
  P15 -- "selected id absent" --> B15
  E4 --> P12
  P12 -- "settled and not needsSetup" --> B12
```

## Invariants and traps

- Every async step after an `await` in `start`/`finish` re-checks the generation token (`run !== generation.current` at `VoiceInput.tsx:116`, `:119`, `:144`) because cancel, session change and unmount bump it (`:80`, `:100`); adding an `await` without that check lets a cancelled recording insert text.
- `disposeRecording` swallows a close failure on purpose — tracks stop before `AudioContext.close()`, so a rejected close must not hide the transcript result (`VoiceInput.tsx:59-61`); `Recording.dispose()` returns one shared promise, so concurrent cancel/failure/disposal release once (`audio.ts:167-174`).
- The insertion span is captured before recording starts (`VoiceInput.tsx:133`) and a conflicted transcript is re-inserted only on an explicit click, at a freshly captured span (`:177`); never insert pending text at the live cursor automatically.
- `connected: false` is transport state only: the failure path keeps the last `catalog` (`readiness.ts:25`) and the success path clears `error` (`:34`), so provider data and the microphone stay rendered while reconnecting.
- Mount is transactional: a registration throw disposes the injected UI and the mounted Remote before rethrowing (`mount.ts:75`), and the returned disposer joins both (`mount.ts:76`).
- The Remote carrier is JSON, so audio crosses as base64 of a fixed 16 kHz mono PCM16 WAV (`audio.ts:17-21`, chunked `audioBase64` at `:34-38`); the Host limit truncates duration at `Math.min(decoded.duration, maxDurationSeconds)` (`audio.ts:152`) and the client byte check (`VoiceInput.tsx:117`) is a second gate, not the authority.
- `inject` (`mount.ts:19`) must name every service read as `ctx.<name>` inside `registerUi`; the only optional service is read through `ctx.get('pluginNavigation')` (`mount.ts:37`) and the plugin must start without it.
- Locale copy is owned by the dictionaries: `NS = 'voice-input'` and `zh` is the key source (`locales.ts:5-6`); every other dictionary is checked with `satisfies Record<keyof typeof en, string>`, so a new key must land in all eight locales.
- The microphone preference validates its persisted value on load and falls back to `{ id: '', label: '' }` (`microphone-device.ts:17-18`); labels are stored verbatim and localized only at render (`MicrophonePicker.tsx:120-122`).

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/experimental/client-ui-voice-input/tests
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The speech Remote and its types belong to sibling packages `packages/experimental/api-speech-to-text/` and `packages/experimental/speech-to-text/`, not to a subdirectory here.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/client-ui-voice-input`
<!-- study:end -->
