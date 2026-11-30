# ui-settings-account

<!-- study:begin -->
## Scope

Owns everything the DeepSeek account shows outside the chat transcript: the sidebar launcher (avatar, sign-in / sign-out, contact-us), the Account section of the Settings dialog, the desktop first-run onboarding overlay, the frame-wide quota notice when it is about account balance, and the single native Platform page (`usage` / `top-up`) that Desktop embeds instead of opening tabs. It also owns the `accountUi` service and the `account-ui/change` / `account-ui/refresh` events that other client plugins consume, and it is the client-side owner of the account state stream — credential status, sign-in attempts, profile and balance reads — so what a caller gets is: a rendered signed-in/signed-out surface, a disabled control while a sign-in attempt is in flight, an emitted snapshot change, or an onboarding step that either persisted or refused.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin `apply()` | cordis loads `@deepseek-ai/dsh-client-ui-settings-account` (package `main`) | `vendor/dsh-harness/packages/client/ui-settings-account/src/index.ts:44` |
| Client plugin `apply()` | cordis loads the `./client` export inside the web bundle | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:47` |
| Service `accountUi` | `ctx.get('accountUi').getSnapshot()` / `.clientMetadata(locale)` by another plugin | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:65` |
| Event `account-ui/change(state, reset)` | emitted after every accepted stream frame and on failure/revocation | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:139` |
| Event `account-ui/refresh()` | `ctx.parallel('account-ui/refresh')` from a settings entry or returned Platform page | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:166` |
| Slot `settings.launcher` | settings shell renders the account launcher | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:314` |
| Slot `settings.section` (id `account`) | Settings dialog nav entry | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:318` |
| Slot `shell.overlay` (id `desktop-onboarding`) | Desktop first-run overlay | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:278` |
| Slot `shell.overlay` (id `account.platform-page`) | native Platform page host | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:306` |
| Slot `shell.quota-notice` | frame-wide quota notice claim | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:297` |
| Slot `settings.models.sign-in` | sign-in prompt inside the Models settings section | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:294` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | contact form published to the page | the browser receives `__DSH_CONTACT_CONFIG__` with the deployment's form URL and source; a non-HTTPS value fails host load instead of publishing | `z.string().pattern(/^https:\/\/[^/\s]+\//)` site `vendor/dsh-harness/packages/client/ui-settings-account/src/contact-config.ts:13`, pushed at `vendor/dsh-harness/packages/client/ui-settings-account/src/index.ts:48` | `vendor/dsh-harness/packages/client/ui-settings-account/src/contact-config.ts:13` | no `contactFormUrl` in `cordis.yml` | default is the built-in Feishu form (`vendor/dsh-harness/packages/client/ui-settings-account/src/contact-config.ts:13`); the host half also disables settings auto-write (`vendor/dsh-harness/packages/client/ui-settings-account/src/index.ts:46`) |
| `B02` | access-gated registration | no launcher, no Account section, no quota claim, no stream: the account surfaces simply do not exist, and an existing grant being revoked resets the snapshot and emits `account-ui/change` with `reset=true` | `ctx.remoteAccess.whenAccess('account/watch', function* () {` (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:99`) | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:99` | remote access policy denies `account/watch` for this host | default: every other row sits below this grant; `cross:` `dsh-api-remote-access` owns the grant |
| `B03` | desktop native surfaces | Desktop additionally registers the onboarding overlay and the single native Platform host; sign-in starts the attempt without preopening a tab | `'dshDesktop' in globalThis` (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:48`) | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:48` | the Electron shell sets `globalThis.dshDesktop` | environment branch: governs `B09`/`B10` (they are registered only on this side, `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:259`) |
| `B04` | plain-browser default | no `openPlatformPage` is injected, so Usage/top-up stay ordinary links and every surface opens a new tab; the onboarding overlay and the native host are never registered | `nativePlatform === undefined` (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:184`) | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:184` | dsh web in a normal browser tab | default of `B03`; same guard re-selects the hosted Platform entry (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:305`) |
| `B05` | Account nav section present | the Settings dialog shows the Account nav item and page; when the state stops being signed-in the registration is removed, so the nav item disappears | `if (snapshot.view?.status === 'credential-stored') {` (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:321`) | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:321` | stream frame reports `credential-stored` | registration is driven from the `listeners` set, so the item appears without a reload (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:331`) |
| `B06` | quota notice takeover | an `ACCOUNT_QUOTA` quota notice renders the account balance modal (or a top-up toast) instead of the generic warning; notices with any other code fall through to the chat plugin's chain | `select: owner => owner.code === 'ACCOUNT_QUOTA' ? owner : null` (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:299`) | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:299` | a turn fails with `code: 'ACCOUNT_QUOTA'` | the claimed surface needs account state: signed-out/without native host it degrades to a Toast (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/AccountQuotaNotice.tsx:63`) |
| `B07` | `account-ui/change` reset flag | listening plugins are told to discard per-account view state; `reset=false` means an ordinary detail update | `const reset = credentialsChanged \|\| generationChanged \|\| snapshot.view?.status !== view.status \|\| snapshot.failed` (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:129`) | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:129` | second balance frame of the same attempt | emitted on the frame path and twice more with a hard `true` on stream failure/revocation (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:104`, `:119`) |
| `B08` | signed-out account page | a card with the signed-out title, description and a Sign in button that starts an attempt; no balance rows, no Account info link | `if (!signedIn && !active) return (` (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/AccountSection.tsx:141`) | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/AccountSection.tsx:141` | state turns `signed-out` (or `failed`) while the section is still mounted | normally superseded in the same `publish` by the removed `B05` registration; the sign-in button is disabled while the first state is unknown (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/AccountSection.tsx:150`) |
| `B09` | onboarding overlay covers the workspace | the first-run overlay is rendered and the shell reports `desktopOnboardingVisible=true`, so layouts must keep rendering `shell.overlay`; once done, unsigned, or settings are unwritable it hides | `visible: !done && signedIn && !unavailable` (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/onboarding-state.ts:221`) | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/onboarding-state.ts:221` | fresh Desktop install, settings document `ready` and writable, `step: 'welcome'` | the surface also shows while `status === 'loading'` (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/DesktopOnboardingEntry.tsx:58`) |
| `B10` | onboarding completion policy | finishing from `purpose: 'office'` collapses process to `compact` and leaves developer tools off; the development path requires a chosen process, applies it to Chat's `transcriptView`, sets `performanceUsage: 'detailed'` and enables developer tools; `skipped` writes `standard`/`compact` | `const office = reason === 'completed' && current.purpose === 'office'` (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/onboarding-state.ts:117`) | `vendor/dsh-harness/packages/client/ui-settings-account/src/client/onboarding-state.ts:117` | continue from Purpose with `office` selected | the write order is preferences first, then the `done` marker (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/onboarding-state.ts:164`); refusing when `development && current.process === null` is this row's other arm (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/onboarding-state.ts:119`); `cross:` ui-chat owns `transcriptView`/`performanceUsage` |

Excluded, because the caller cannot tell them apart: the coalescing of concurrent `refresh()` calls behind `refreshing` (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:70`), the avatar image `onload`/`onerror` pair (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/account-avatar.ts:73`) — its observable outcome is the `avatar.status` already shown by `B08`'s card — and `formatBalance`'s decimal thresholds (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/formatBalance.ts:12`), which are pure formatter selection.

## Selection paths

```mermaid
flowchart TD
  E1(["apply() host — vendor/dsh-harness/packages/client/ui-settings-account/src/index.ts:44"])
  E2(["apply() client — vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:47"])
  G0{"ctx.remoteAccess.whenAccess('account/watch', function* () {<br/>vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:99"}
  G1{"'dshDesktop' in globalThis<br/>vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:48"}
  J0(["one account stream frame<br/>vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:123"])
  G2{"select: owner => owner.code === 'ACCOUNT_QUOTA' ? owner : null<br/>vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:299"}
  G3{"const reset = credentialsChanged || generationChanged || snapshot.view?.status !== view.status || snapshot.failed<br/>vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:129"}
  G4{"if (snapshot.view?.status === 'credential-stored') {<br/>vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:321"}
  G5{"visible: !done && signedIn && !unavailable<br/>vendor/dsh-harness/packages/client/ui-settings-account/src/client/onboarding-state.ts:221"}
  G6{"const office = reason === 'completed' && current.purpose === 'office'<br/>vendor/dsh-harness/packages/client/ui-settings-account/src/client/onboarding-state.ts:117"}
  N1(["development / skipped: process kept, detailed usage, developer tools on"])
  B01["B01 contact form published"]
  B02["B02 access-gated registration"]
  B03["B03 desktop native surfaces"]
  B04["B04 plain-browser default"]
  B05["B05 Account nav section"]
  B06["B06 quota notice takeover"]
  B07["B07 change event reset flag"]
  B08["B08 signed-out account page"]
  B09["B09 onboarding overlay"]
  B10["B10 office completion"]
  E1 --> B01
  E2 --> G0
  G0 -- "no grant, or grant revoked" --> B02
  G0 -- "grant" --> G1
  G1 -- "yes" --> B03
  G1 -- "no" --> B04
  B03 --> G5
  B03 --> J0
  B04 --> J0
  J0 --> G2
  G2 -- "match" --> B06
  G2 -- "no match" --> G3
  G3 -- "true" --> B07
  G3 -- "false" --> G4
  G4 -- "yes" --> B05
  G4 -- "no" --> B08
  G5 -- "true" --> B09
  G5 -- "false" --> G6
  G6 -- "office" --> B10
  G6 -- "development or skipped" --> N1
```

## Invariants and traps

- Everything the account surface shows hangs off one stream grant: the registrations and the stream live inside the same `ctx.remoteAccess.whenAccess('account/watch')` callback, so dropping the grant removes the UI and the stream together (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:99`, revocation at `:111`).
- A stream frame that arrives after revocation must not be applied: `grant.ended` is set by the disposer and re-checked before every publish (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:112`, `:125`). Reading it across closures is deliberate — a local flag would not see the disposer.
- Read ordering: the snapshot is published *before* `frame.accept()` and `account-ui/change`, so listeners never see a state the stream has not been acknowledged for (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:136`).
- Profile and balance reads are generation-guarded: `revision++` on every frame and on teardown makes an in-flight read discard itself instead of publishing stale details (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:78`, `:97`).
- Onboarding persists preferences *before* the durable `done` marker, and re-verifies the Host echo of each write instead of trusting the mutate call (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/onboarding-state.ts:164`, `:171`, `:181`); a refused write stores `failedWrite` for `retry()` (`:190`).
- The native Platform page has exactly one owner: `open()` retires the previous owner with `'superseded'` after installing the new request, and the returned release is token-checked so a stale owner cannot clear a newer page (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/platform-pages.ts:64`, `:73`).
- Sign-out must clear the shared avatar *without* publishing, because the owner publishes the empty avatar together with the replacement frame (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:115`, `vendor/dsh-harness/packages/client/ui-settings-account/src/client/account-avatar.ts:50`).
- Client-side account identity is not a credential: `clientMetadata` sends version, locale and timezone only, and throws when `DSH_CLIENT_VERSION` is missing rather than sending an empty version (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/client-metadata.ts:17`).
- Copy is locale-owned: every visible string comes from `ctx.locale.bind('settings.account')` and the typed `AccountKey` dictionary, and the plugin declares its `LocaleNamespaceMap` entry (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/index.ts:41`, `:49`) — adding a raw string instead is rejected by `verify-client-ui-i18n`.

## Verify

```
pnpm run test:gui
pnpm exec vitest run packages/client/ui-settings-account
pnpm run typecheck
```

Cheapest single spec for the registration branches: `pnpm exec vitest run packages/client/ui-settings-account/tests/onboarding.client.spec.tsx` (onboarding state machine) and `.../tests/account.client.spec.tsx` (rendering, balance and Platform links). Neither was run for this study.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` Its `tests/` directory is spec-only, and `locale/*.json` is data consumed through `src/client/locales.ts`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-settings-account`
<!-- study:end -->
