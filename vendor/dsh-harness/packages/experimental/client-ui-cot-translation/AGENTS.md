# client-ui-cot-translation

<!-- study:begin -->
## Scope

Optional machine translation of expanded reasoning for the Web GUI. A browser plugin mounts two slot contributions — one on `conversation.chat.reasoning.body` that renders the reasoning body translated and offers a view toggle, and one on `plugins.bundle.config` that edits the accepted provider and target language — and delegates every outbound request to a Host Remote service (`cotTranslation.limits` / `cotTranslation.translate`). Host code owns the accepted preferences, the request-size limit, Session-bound activation on a cache miss, and the coded failure; the browser owns fragmenting, request ordering, the view state, and cancellation. Original reasoning stays in the Session and in model context; only displayed reasoning travels to the selected translation service.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host service class `CotTranslationController` (default export, `ctx.cotTranslation`) | `ctx.plugin(CotTranslationController, { provider, targetLanguage })` | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:29` |
| Host Remote `cotTranslation.limits` | `ctx.cotTranslation.limits(signal)` → `CotTranslationSnapshot` | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:47` |
| Host Remote `cotTranslation.translate` | `ctx.cotTranslation.translate({ text, provider, targetLanguage, sessionId }, signal)` → `string` | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:64` |
| Host config schema | `provider` (default `bing`), `targetLanguage` (default `auto`) | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:31` |
| Client plugin `apply` (named export, `./client` subpath) | `apply(ctx)` → disposer; requires `inject = ['remote', 'slots', 'locale', 'configForms']` (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:20`) | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/index.ts:21` |
| Client slot contribution `conversation.chat.reasoning.body` | mounted by `mountTranslation(ctx, remote)` | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:101` |
| Client slot contribution `plugins.bundle.config` for key `@deepseek-ai/dsh-experimental-cot-translation-bundle` | mounted by `mountTranslation(ctx, remote)` | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:105` |
| Package subpath exports | `.` → `lib/index.js`, `./client`, `./remote`, `./typert`, `./locale/*.json` | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/package.json:16` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | limits snapshot | resolves with `maxTextChars`, the accepted `preferences`, and `availableProviders`; nothing is sent to any provider | no predicate before the return; an aborted signal rejects at `signal.throwIfAborted()` (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:48`) | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:51` | `limits(signal)` with unset config → `{ preferences: { provider: 'bing', targetLanguage: 'auto' }, ... }` | default for this entry point; `availableProviders` is `translator.availableProviders` — cross: `dsh-experimental-translator` |
| `B02` | accepted translation | resolves with the translated string for the accepted provider and target language; the fragment is cached by the browser for the disclosed lifetime | request matches the accepted `provider` and (`targetLanguage === 'auto'` or equal value), translator returns | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:69` | config `{ provider: 'bing', targetLanguage: 'zh' }`, request `{ provider: 'bing', targetLanguage: 'zh' }` | default for this entry point; translation content and paid/anonymous routing are owned by `dsh-experimental-translator` |
| `B03` | unaccepted provider or language | rejects `RemoteError` with code `cotTranslation/failed` and empty details; the source text never reaches a translation provider | `if (provider !== accepted)` (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:97`) or `if (targetLanguage !== 'auto' && request.targetLanguage !== targetLanguage)` (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:99`) | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:97` | accepted `targetLanguage: 'ja'`, request `targetLanguage: 'fr'` | both are checked in `resolveSelected` before `translator.resolve`; the browser repeats the check before sending (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:93`) |
| `B04` | inactive-Session activation | the first provider call throws, the Host joins ordinary Session activation (`sessionController.resolveAgent`) and retries once; the caller still receives text, or the failure is masked as `cotTranslation/failed` | `if (!(error instanceof TranslationError) \|\| error.code !== 'TRANSLATION_SESSION_INACTIVE' \|\| spec.sessionId === undefined) throw error` | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:71` | Session persisted but not active, fragment has no saved translation record | the only retry; activation is shared, so the caller's abort ends only this wait (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:85`); a subagent Session cannot be restored this way |
| `B05` | masked failure | any non-abort failure becomes `RemoteError('cotTranslation/failed', 'Translation failed', {})`; no source text, provider, or provider response is included | no abort at `signal.throwIfAborted()` on a thrown error | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:90` | provider returns HTTP 429 or the network drops | default failure mode of `translate`; code declared at `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/types.ts:26` |
| `B06` | cancelled request | the promise rejects with the caller's own abort reason instead of a coded `RemoteError` | `signal.throwIfAborted()` | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:65` | caller aborts before `resolveSelected`; mid-flight aborts hit the same guard at `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:73` and `:89` | cancellation precedence: an aborted request never surfaces as `cotTranslation/failed` |
| `B07` | mount succeeds | `apply()` mounts the generated Remote contribution and registers both slots, registers the `cotTranslation` locale namespace, and returns a disposer that removes UI before the Remote | absence of the above predicates on the mount path (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:57`) | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:128` | Web GUI boot with the bundle enabled and the translator service present | default for `apply`; the Host `limits` read completes before any slot registers (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:52`) |
| `B08` | mount aborts | `apply()` rejects with the Remote failure and the already-mounted Remote contribution is withdrawn, so no partial UI survives | `if (!initial.ok) throw initial.error` | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:57` | translator service absent, so `limits` returns not-ok at activation | rollback site `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:127` |
| `B09` | auto target language | the requested language is the active browser UI locale, not a Host value | `preferences.targetLanguage === 'auto'` | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/TranslationBody.tsx:35` | config `targetLanguage: 'auto'`, UI locale `ja` → every fragment requests `ja` | browser-owned; the Host accepts any language while accepted value is `auto` (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:99`) |
| `B10` | translated view | completed fragments render their translations; one always-visible button switches to the original text; the reasoning content Factory keeps typography | absence of the above predicates (a completed fragment translates and the request succeeds) | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/TranslationBody.tsx:59` | expanded reasoning, accepted provider, translation succeeds → `data-translation-state="ready"`, `data-translation-view="translated"` | default for the reasoning slot; the view toggle is the only control this plugin adds (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/TranslationBody.tsx:53`) |
| `B11` | long paragraph split | one paragraph longer than `maxTextChars` becomes several sequential requests, cut at whitespace and never inside a UTF-16 surrogate pair; the inter-fragment whitespace is carried in `suffix` | `while (remaining.length > maxTextChars)` | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/translation.ts:27` | 9000-character paragraph with `maxTextChars: 5000` → two requests | split pieces are marked `complete: true`; surrogate guard at `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/translation.ts:29`; limit is Host-owned `translator.maxTextChars` |
| `B12` | fragment stays original | the unfinished tail paragraph, whitespace-only fragments, and already-cached text are never requested and render verbatim | `fragment.complete && fragment.text.trim() !== '' && !this.cache.has(fragment.text)` | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/translation.ts:95` | streaming reasoning with `running: true`; the final paragraph grows and stays original | browser cache is per mounted disclosure; durable reuse is the translator's (`README.md:44`) |
| `B13` | failure stops the queue | after one request fails, remaining fragments stay original, the original view is forced, the view toggle is disabled, and Retry re-enables requests | `disabled={state.failed}` | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/TranslationBody.tsx:53` | provider rejects the second fragment → `data-translation-state="failed"`, `data-translation-view="original"` | `const showOriginal = original \|\| state.failed` (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/TranslationBody.tsx:48`); `retry()` clears the flag (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/translation.ts:77`) |
| `B14` | settings form | the bundle's Plugins page renders a staged provider/target-language form; Save applies both, Reset restores the accepted value, and the disclosure names where reasoning is sent | absence of the above predicate, with `state.writable` and not `state.saving` (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/TranslationSettings.tsx:43`) | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/TranslationSettings.tsx:43` | bundle enabled with `provider: 'bing'` available → editable form, anonymous-service notice | default for the settings slot; controls disabled when `!state.writable \|\| state.saving`; `paidNotice` vs `anonymousNotice` selected at `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/TranslationSettings.tsx:42` |
| `B15` | unavailable provider | the select shows a disabled `{provider} — unavailable` option plus a status line, and the saved value is not silently replaced | `state.provider.text !== '' && !availableProviders.some(provider => provider === state.provider.text)` | `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/TranslationSettings.tsx:41` | saved `provider: 'google'` while the translator reports only `bing` and the DeepSeek routes | option rendered at `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/TranslationSettings.tsx:55`, notice at `:61`; requests never fall back to another provider (`README.md:74`) |

Excluded, because they change no caller-observable result: `isDisposed()` publication guards (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/translation.ts:82`), the revision-consistency re-read loop (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:48`), the `while (updating !== undefined) await updating` wait (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:90`), the six `invalidate` event subscriptions (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:32`) and the `connection/reset` hook (`:40`) — they only shorten staleness of the same snapshot; `providerLabel`'s `default: return provider` (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/TranslationSettings.tsx:26`) is unreachable for an accepted provider; form `parse` rejections (`vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/preferences-form.ts:30`) only set the shared invalid flag already rendered by `TranslationSettings`.

## Selection paths

```mermaid
flowchart TD
  E_LIMITS(["cotTranslation.limits(signal)"])
  E_TRANSLATE(["cotTranslation.translate(request, signal)"])
  E_MOUNT(["client apply() → mountTranslation"])
  E_BODY(["slot conversation.chat.reasoning.body"])
  E_SETTINGS(["slot plugins.bundle.config"])

  P_ABORT{"`signal.throwIfAborted()`<br/>vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:65"}
  P_PROV{"`if (provider !== accepted)`<br/>vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:97"}
  P_LANG{"`if (targetLanguage !== 'auto' && request.targetLanguage !== targetLanguage)`<br/>vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:99"}
  P_INACTIVE{"`error.code !== 'TRANSLATION_SESSION_INACTIVE'`<br/>vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:71"}
  P_INIT{"`if (!initial.ok) throw initial.error`<br/>vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:57"}
  P_AUTO{"`preferences.targetLanguage === 'auto'`<br/>vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/TranslationBody.tsx:35"}
  P_FRAG{"`fragment.complete && fragment.text.trim() !== '' && !this.cache.has(fragment.text)`<br/>vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/translation.ts:95"}
  P_SPLIT{"`while (remaining.length > maxTextChars)`<br/>vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/translation.ts:27"}
  P_FAILED{"`disabled={state.failed}`<br/>vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/TranslationBody.tsx:53"}
  P_MISS{"`state.provider.text !== '' && !availableProviders.some(provider => provider === state.provider.text)`<br/>vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/TranslationSettings.tsx:41"}

  B01["B01 limits snapshot"]
  B02["B02 accepted translation"]
  B03["B03 unaccepted provider or language"]
  B04["B04 inactive-Session activation"]
  B05["B05 masked failure"]
  B06["B06 cancelled request"]
  B07["B07 mount succeeds"]
  B08["B08 mount aborts"]
  B09["B09 auto target language"]
  B10["B10 translated view"]
  B11["B11 long paragraph split"]
  B12["B12 fragment stays original"]
  B13["B13 failure stops the queue"]
  B14["B14 settings form"]
  B15["B15 unavailable provider"]

  E_LIMITS --> B01
  E_TRANSLATE --> P_ABORT
  P_ABORT -- "aborted" --> B06
  P_ABORT -- "not aborted" --> P_PROV
  P_PROV -- "fires" --> B03
  P_PROV -- "passes" --> P_LANG
  P_LANG -- "fires" --> B03
  P_LANG -- "passes" --> B02
  P_LANG -- "provider call threw" --> P_INACTIVE
  P_INACTIVE -- "no (inactive Session)" --> B04
  P_INACTIVE -- "yes (other error)" --> B05
  E_MOUNT --> P_INIT
  P_INIT -- "yes" --> B08
  P_INIT -- "no" --> B07
  E_BODY --> P_AUTO
  P_AUTO -- "yes" --> B09
  P_AUTO -- "no" --> P_FRAG
  P_FRAG -- "no" --> B12
  P_FRAG -- "yes" --> P_SPLIT
  P_SPLIT -- "yes" --> B11
  P_SPLIT -- "no" --> P_FAILED
  P_FAILED -- "yes" --> B13
  P_FAILED -- "no" --> B10
  E_SETTINGS --> P_MISS
  P_MISS -- "yes" --> B15
  P_MISS -- "no" --> B14
```

## Invariants and traps

- The Remote never forwards a provider or explicit language the Host has not accepted: `resolveSelected` throws before `translator.resolve`, so a compromised browser cannot pick another route — enforced at `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:97` and `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:99`.
- Defaults live in the config schema, not in the code paths: `provider` is `z.union(PROVIDER_PREFERENCES).default('bing').volatile()` and `targetLanguage` is `.default('auto').volatile()`, so an omitted config still yields a working provider and a change applies without a plugin reload — enforced at `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:32`.
- The Host does not verify that `request.text` belongs to `request.sessionId`; the authenticated Client is trusted for that binding (`README.md:44`) — not enforced.
- Abort is the only failure that escapes the coded error: the catch calls `signal.throwIfAborted()` before throwing `RemoteError`, so a cancelled caller must not be reported as a translation failure — enforced at `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/index.ts:89`.
- The browser re-checks the accepted revision, provider, language, and length before every Remote call and throws `Translation preferences or limits changed` without sending anything; a refresh in flight blocks the request until `updating` settles — enforced at `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:93`.
- Unmount ordering is UI first, generated Remote second, so no slot can call a withdrawn Remote during teardown — enforced at `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:128`.
- Fragment boundaries are recomputed on every `update(text, running)`, so the browser cache is keyed by exact fragment text and is discarded with the disclosure; durable reuse belongs to the translator — enforced at `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/translation.ts:71`.
- Locale dictionaries are key-checked against English with `satisfies Record<keyof typeof en, string>`, so a missing translation is a type error; adding a key requires every locale — enforced at `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/locales.ts:89`.
- The settings slot is registered for exactly the bundle key `@deepseek-ai/dsh-experimental-cot-translation-bundle`; a differently named bundle shows no translation settings — enforced at `vendor/dsh-harness/packages/experimental/client-ui-cot-translation/src/client/mount.ts:106`.

## Verify

From `vendor/dsh-harness/`:

```
pnpm vitest run packages/experimental/client-ui-cot-translation/tests
pnpm exec tsc -b packages/experimental/client-ui-cot-translation/tsconfig.json
```

Six suites cover this unit: `activation.host.spec` and `controller.host.spec` (Host Remotes), `translation.client.spec` and `translation-body.client.spec` (fragmenting and view state), `preferences-form.client.spec`, `mount.client.spec` (slot registration and lifecycle).

## Nested package roots

None — this directory is a leaf; no deeper `package.json` or package root owns an entry point (`src/client/` is a second compiler face of the same package, not a separate unit).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/client-ui-cot-translation`
<!-- study:end -->
