# @deepseek-ai/dsh-experimental-voice-input-bundle

<!-- study:begin -->
## Scope

A composition-only bundle: four loader rows and nothing else. A profile that enables it gets `ctx.speechToText`, a local SenseVoice provider, an authenticated browser Remote (`ctx.remote.speech`), and a microphone control in the composer; a profile that leaves it disabled gets none of those, and the package still appears in the Plugins list as a disabled card. This directory owns only the row list and the config literals passed to it (`defaultProvider`, `dataRoot`); the recognition, download and UI behaviour behind each row belongs to the four sibling packages it names, each with its own `AGENTS.md`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Bundle manifest field | `dsh.bundle.patch: "./cordis.patch.yml"` in the package manifest; a profile that lists the bundle applies it | `vendor/dsh-harness/packages/experimental/voice-input-bundle/package.json:55` |
| Patch insert list | `- insert:` — four rows applied when the bundle is enabled | `vendor/dsh-harness/packages/experimental/voice-input-bundle/cordis.patch.yml:1` |
| `speechToText` service row | `id: speech-to-text`; `ctx.speechToText` exists after enable | `vendor/dsh-harness/packages/experimental/voice-input-bundle/cordis.patch.yml:2` |
| Local provider row | `id: speech-to-text-sensevoice`; provider `sensevoice-local` in the roster | `vendor/dsh-harness/packages/experimental/voice-input-bundle/cordis.patch.yml:6` |
| Speech Remote row | `id: api-speech-to-text`; browser calls `ctx.remote.speech.catalog/transcribe/configure/...` | `vendor/dsh-harness/packages/experimental/voice-input-bundle/cordis.patch.yml:10` |
| Microphone UI row | `id: ui-voice-input`; `conversation.input.activity` slot plus two bundle-details slots | `vendor/dsh-harness/packages/experimental/voice-input-bundle/cordis.patch.yml:12` |
| Package import | `import '@deepseek-ai/dsh-experimental-voice-input-bundle'` | `vendor/dsh-harness/packages/experimental/voice-input-bundle/src/index.ts:2` |

Excluded, because nothing a caller observes is decided here: `icon.svg` (card artwork, read by `package.json:5`), `locale/*.json` and `README*.md` (copy data), `tsdown.config.ts` (bundle build), and `docs/DETAIL.md` (a single image reference).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | bundle disabled (default) | no `speechToText` service, no `remote.speech` namespace, no microphone button; the only trace is the disabled bundle card under Plugins | `const bundles = manifest.dsh?.profile?.bundles ?? []` (enable test `enabled: bundles.includes(name)`, `vendor/dsh-harness/packages/boot/app-boot/src/profile-plugins.ts:74`) | `vendor/dsh-harness/packages/boot/app-boot/src/profile-plugins.ts:67` | a shipped profile whose `dsh.profile.bundles` omits `@deepseek-ai/dsh-experimental-voice-input-bundle` | default; cross: `dsh-app-boot` owns `dsh.profile.bundles`, this unit only supplies the patch; `vendor/dsh-harness/packages/experimental/voice-input-bundle/README.md:12` is the prose statement that shipped profiles leave it disabled |
| `B02` | manageable bundle | the package is listed as a bundle with its icon and details page, not as an inert dependency | `bundle: bundleManifest(location, name)?.dsh?.bundle?.patch !== undefined` | `vendor/dsh-harness/packages/boot/app-boot/src/profile-plugins.ts:73` | install the package into a profile, open Plugins → Voice Input card with the blue waveform icon | the field read is `vendor/dsh-harness/packages/experimental/voice-input-bundle/package.json:55`; deleting that field demotes the package to a plain dependency with no enable control |
| `B03` | enable applies the patch | four loader entries appear together — `speech-to-text`, `speech-to-text-sensevoice`, `api-speech-to-text`, `ui-voice-input`; disable removes all four | `- insert:` | `vendor/dsh-harness/packages/experimental/voice-input-bundle/cordis.patch.yml:1` | toggle Voice Input on in the Plugins page, then off | insert-only: a profile overlay adding a second `speech-to-text` row collides on the entry id instead of overriding; on disable the service aborts registration lifetimes (`vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:52`) while downloaded models stay in `dataRoot` |
| `B04` | no-op import | importing the package registers nothing and exposes no API; a plugin that imports it instead of enabling the bundle gets no speech capability | `export {}` | `vendor/dsh-harness/packages/experimental/voice-input-bundle/src/index.ts:2` | `import '@deepseek-ai/dsh-experimental-voice-input-bundle'` in a plugin body | the package substance is the patch file; `main` (`vendor/dsh-harness/packages/experimental/voice-input-bundle/package.json:15`) points at that empty module — default path for this import |
| `B05` | default recognizer | a request that omits `providerId` routes to `sensevoice-local`; an explicit id wins | `defaultProvider: sensevoice-local` | `vendor/dsh-harness/packages/experimental/voice-input-bundle/cordis.patch.yml:5` | `remote.speech.transcribe({ audio })` with no provider → SenseVoice | cross: `speech-to-text` B09; the value is `required()` there (`vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:37`), so an empty string fails at config resolution, not at first recording |
| `B06` | id must agree | the row still registers a provider, but every omitted-id call rejects `Speech provider is unavailable` | `providerId: z.string().min(1).default('sensevoice-local')` | `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/config.ts:57` | change `defaultProvider` to `cloud` while only SenseVoice registers | this unit never sets `providerId`; agreement with `vendor/dsh-harness/packages/experimental/voice-input-bundle/cordis.patch.yml:5` is the whole contract and nothing checks it |
| `B07` | language default | an omitted language resolves to `auto`; the details page can persist another value that then applies to later recordings | `language: z.string().min(1).default('auto').volatile()` | `vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:38` | transcription request without `language` → `auto`; pick `zh` in the bundle details → stored as `defaultProvider`/`language` in the profile entry | cross: the bundle sets only `defaultProvider`, so this default holds until `configure()` writes the entry (`vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:140`) |
| `B08` | model cache root | cache lives at `$DSH_HOME/speech-to-text/sensevoice`; empty it → provider `unprepared` and the setup prompt offers Download and prepare; populated → the first recording only loads | `dataRoot: !!js dshHomePath('speech-to-text', 'sensevoice')` | `vendor/dsh-harness/packages/experimental/voice-input-bundle/cordis.patch.yml:9` | fresh profile → `unprepared`; second run after prepare → `standby` | cross: `dshHomePath` joins `resolveDshHome()` (`vendor/dsh-harness/packages/util/home-paths/src/index.ts:160`); dropping the `!!js` tag leaves a literal string that is not absolute and activation throws `SenseVoice paths must be absolute` (`vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/index.ts:22`) |
| `B09` | speech request limits | the browser may send at most 4 MiB decoded WAV and 120 s of PCM; a larger or longer recording is rejected before any model load | `maxAudioBytes: z.natural().min(46).default(4 * 1024 * 1024)` | `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:31` | a 121 s microphone recording → rejection, worker never starts | this unit passes no config to the row (`vendor/dsh-harness/packages/experimental/voice-input-bundle/cordis.patch.yml:10`), so these defaults are the effective limits; duration default 120 at `vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:32` |
| `B10` | microphone surface | enabling adds the mic button to `conversation.input.activity` (composer, between model selector and Send), the preparation card to `plugins.bundle.config` and the setup prompt to `plugins.bundle.activation`; all three disappear on disable | `ctx.slots.inject('conversation.input.activity', () => ctx.slots.register({` | `vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:54` | enable, then the mic is visible while the provider is `ready` or `standby` | cross: the two details slots are keyed by the exact package name (`vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:58`), so a rename keeps the patch loading while detaching the preparation card and setup prompt |

## Selection paths

```mermaid
flowchart TD
  R(["install the package into a profile"])
  R --> P0{"bundle: bundleManifest(location, name)?.dsh?.bundle?.patch !== undefined<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-plugins.ts:73"}
  P0 -- "false" --> X0(["plain dependency: no enable control"])
  P0 -- "true" --> B02["B02 manageable bundle"]
  B02 --> P1{"const bundles = manifest.dsh?.profile?.bundles ?? []<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile-plugins.ts:67"}
  P1 -- "name absent" --> B01["B01 bundle disabled (default)"]
  P1 -- "name present" --> E1(["four rows inserted<br/>vendor/dsh-harness/packages/experimental/voice-input-bundle/cordis.patch.yml:1"])
  E1 --> B03["B03 enable applies the patch"]
  E1 --> B08["B08 model cache root"]
  E1 --> B09["B09 speech request limits"]
  E1 --> B10["B10 microphone surface"]
  E1 --> P2{"defaultProvider: sensevoice-local<br/>vendor/dsh-harness/packages/experimental/voice-input-bundle/cordis.patch.yml:5"}
  P2 -- "request omits providerId" --> B05["B05 default recognizer"]
  P2 --> P3{"providerId: z.string().min(1).default('sensevoice-local')<br/>vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/config.ts:57"}
  P3 -- "differs from defaultProvider" --> B06["B06 omitted-id calls reject"]
  P3 -- "matches" --> P4{"language: z.string().min(1).default('auto').volatile()<br/>vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:38"}
  P4 -- "omitted" --> B07["B07 language auto"]
  P4 -- "configured" --> L1(["stored language used (cross: speech-to-text)"])
  I(["import '@deepseek-ai/dsh-experimental-voice-input-bundle'"]) --> P5{"export {}<br/>vendor/dsh-harness/packages/experimental/voice-input-bundle/src/index.ts:2"}
  P5 -- "always" --> B04["B04 no-op import"]
```

## Invariants and traps

- **The configured default id and the provider's registration id must stay equal.** `defaultProvider: sensevoice-local` at `vendor/dsh-harness/packages/experimental/voice-input-bundle/cordis.patch.yml:5` matches the provider default at `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/config.ts:57`; no check compares them, and a divergence surfaces only as a rejected transcription — not enforced.
- **`dsh.bundle.patch` is what makes this a bundle.** The plugin manager classifies the package by that field alone (`vendor/dsh-harness/packages/boot/app-boot/src/profile-plugins.ts:73`, field at `vendor/dsh-harness/packages/experimental/voice-input-bundle/package.json:55`); removing it leaves the four rows unreachable with no error.
- **The patch is insert-only.** `- insert:` (`vendor/dsh-harness/packages/experimental/voice-input-bundle/cordis.patch.yml:1`) never replaces an existing row, so a duplicate `speech-to-text` id from a profile overlay is a Loader conflict, and a second provider registered under `sensevoice-local` throws `Speech provider already registered` (`vendor/dsh-harness/packages/experimental/speech-to-text/src/index.ts:65`).
- **`!!js` is required on `dataRoot`.** Only the `!!js` tag evaluates `dshHomePath(...)` (`vendor/dsh-harness/packages/experimental/voice-input-bundle/cordis.patch.yml:9`); as a plain scalar the value is not absolute and activation throws at `vendor/dsh-harness/packages/experimental/speech-to-text-sensevoice/src/index.ts:22`.
- **The Remote row requires the service row.** `static inject = ['speechToText', 'typert']` (`vendor/dsh-harness/packages/experimental/api-speech-to-text/src/index.ts:29`) means dropping the `speech-to-text` row breaks load of `api-speech-to-text` rather than degrading to a missing method.
- **Nothing in this directory is runtime code.** `export {}` at `vendor/dsh-harness/packages/experimental/voice-input-bundle/src/index.ts:2` and `main: lib/index.js` at `vendor/dsh-harness/packages/experimental/voice-input-bundle/package.json:15` mean an importer cannot obtain the composition by importing; only the profile's bundle list does that.
- **The details UI is bound to the package name string.** Both extra slots and the setup prompt's navigation target use the literal `@deepseek-ai/dsh-experimental-voice-input-bundle` (`vendor/dsh-harness/packages/experimental/client-ui-voice-input/src/client/mount.ts:37`, `:58`, `:61`); a package rename must move those literals in the same change.

## Verify

```
pnpm run build
pnpm exec vitest run --config vitest.web.config.ts apps/web/tests/voice-input.e2e.ts
pnpm exec vitest run packages/experimental/client-ui-voice-input/tests
```

The unit has no spec of its own; the first command is the artifact build the web snapshot needs, the second boots a real profile with `profile: { packages: [{ dir: bundle, enabled: true }] }` (`vendor/dsh-harness/apps/web/tests/voice-input.e2e.ts:34`) and drives the recording path, and the third covers the slot registrations. `apps/web/tests/voice-download.e2e.ts` and `apps/web/tests/voice-setup.e2e.ts` exercise the preparation and setup-prompt paths.

## Nested package roots

None — this directory is a leaf; `src/` holds only the empty module. The four rows it inserts are implemented by sibling packages that own their own entry points: `packages/experimental/speech-to-text`, `packages/experimental/speech-to-text-sensevoice`, `packages/experimental/api-speech-to-text` and `packages/experimental/client-ui-voice-input`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/voice-input-bundle`
<!-- study:end -->
