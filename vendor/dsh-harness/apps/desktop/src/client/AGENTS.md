# src/client — desktop welcome renderer

<!-- study:begin -->
## Scope

The React renderer that fills the native welcome window: the first-run screen where a person either signs in
with the official account or stores an API key before the workspace opens. It runs only inside that window —
the parent's welcome-window decision has already opened the document — and it decides three things: which of
three pages is on screen (entry, API key, sign-in status), what each button sends over the welcome IPC
surface, and what the person sees when a key write, a skip, a sign-in attempt, or a clipboard copy succeeds or
fails. The bundle is an IIFE built from `welcome.tsx` into `lib/welcome/welcome.js`
(`vendor/dsh-harness/apps/desktop/tsdown.config.ts:81`, `vendor/dsh-harness/apps/desktop/tsdown.config.ts:84`)
and loaded by the shell-owned document (`vendor/dsh-harness/apps/desktop/renderer/welcome.html:11`). The IPC
surface it consumes (`window.dshWelcome`, `WELCOME_IPC`) is declared one level up at
`vendor/dsh-harness/apps/desktop/src/welcome-api.ts:8` and bound by
`vendor/dsh-harness/apps/desktop/src/preload-welcome.ts:29`; this directory owns the decisions, not the
channels. There is no Node access and no network: the document's CSP is `default-src 'none'`
(`vendor/dsh-harness/apps/desktop/renderer/welcome.html:6`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| IIFE bundle module evaluation | the welcome document's deferred `<script src="../lib/welcome/welcome.js">`; build entry `vendor/dsh-harness/apps/desktop/tsdown.config.ts:81` | `vendor/dsh-harness/apps/desktop/src/client/welcome.tsx:15` |
| Exported React component `Welcome` | `<Welcome api={window.dshWelcome} />`; imported by the bundle as `./WelcomePage.tsx` and by the spec | `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:17` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | welcome mount | the entry page is painted synchronously into `#root` before the window is shown; `pagehide` unmounts the React root | `flushSync(() => { root.render(<Welcome api={window.dshWelcome} />) })` | `vendor/dsh-harness/apps/desktop/src/client/welcome.tsx:18` | the document loads and the entry page is already there on the first paint | default of the bundle entry; `loadFile` resolves after the deferred script has run (`vendor/dsh-harness/apps/desktop/src/welcome-window.ts:120`), then the window is shown (`vendor/dsh-harness/apps/desktop/src/welcome-window.ts:128`); unmount at `vendor/dsh-harness/apps/desktop/src/client/welcome.tsx:19` |
| `B02` | entry page | the tagline and the `Sign in` / `API key` buttons; no form, no status section | `useState<Page>('entry')` | `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:20` | opening the welcome window on a fresh launch | default of `Welcome`; also returned to by `Back` (`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:220`) and by `B06`; the visible arms are `hidden={page !== 'entry'}` at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:179` and `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:211` |
| `B03` | API-key page | the key form replaces the tagline; the password input is focused; `Save` stays disabled while the draft is empty | `hidden={page !== 'key'}` | `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:183` | clicking `API key` on the entry page | entered from `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:206` and `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:213`; focus at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:75`; actions at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:215`, disabled rule at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:216` |
| `B04` | sign-in status page | the status section (title, spinner, `Cancel`, `Copy link`) replaces the entry choices | `hidden={page !== 'account'}` | `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:194` | clicking `Sign in` | entered by `navigate('account')` at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:129` and by the active-attempt arm at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:49`; action row at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:201`; the attempt phases it renders are owned by `packages/credentials/deepseek-account` (`vendor/dsh-harness/packages/credentials/deepseek-account/src/types.ts:27`) — cross |
| `B05` | account notification ignored on the key page | the notification does not navigate; the key form and the typed draft stay | `if (pageRef.current === 'key' \|\| (state.attempt === null && pageRef.current === 'entry')) return` | `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:44` | a sign-in attempt expires while the person is typing an API key | the null-attempt half also stops a sign-out from resetting the entry page |
| `B06` | settled attempt returns to entry | after sign-out or a cancelled attempt the entry choices return; otherwise the status page stays | `navigate(state.attempt === null \|\| state.attempt.phase === 'cancelled' ? 'entry' : 'account')` | `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:49` | signing out of a completed sign-in shows the entry page again | the other arm keeps `account`; `pageRef` is written before `setPage` (`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:40`) so later guards see the new page |
| `B07` | failed or expired attempt | the status title reads sign-in failed/expired; `Retry` and `API key` are offered; the spinner and `Cancel` are hidden | `const failed = phase === 'expired' \|\| phase === 'failed'` | `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:168` | the browser callback never arrives and the attempt expires | a null attempt also renders as failed — `attempt?.phase ?? 'failed'` at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:166`; `Retry`/`API key` at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:205` and `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:206`, spinner hidden at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:202`, `Cancel` hidden at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:207` |
| `B08` | copy the sign-in link | the authorization URL reaches the clipboard; the button reads copied (disabled for 2 s) or copy-failed (retry allowed); a response for a superseded attempt changes nothing | `if (mounted.current && attemptRef.current === current) setCopyFeedback({ status: 'copied' })` | `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:160` | clicking `Copy link` while the attempt waits for the browser | rejection arm `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:162`; label reset `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:83`–`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:85`; disabled while busy or copied at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:197` |
| `B09` | invalid key rejected before IPC | an inline alert appears, the input keeps the text and focus, and no `dsh-welcome:save-api-key` call is made | `if (!/^[\x21-\x7e]+$/.test(value) \|\| /^[A-Z][A-Z0-9_]*=[^=]/.test(value)` | `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:93` | `DEEPSEEK_API_KEY=sk-example`, `"sk-example"`, or `bad key` | the test continues at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:94` (a fully quoted or backticked key is rejected too); blank vs invalid copy at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:95`; alert at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:190` |
| `B10` | key write outcome | accepted: the field clears and the main process opens the workspace; refused or thrown: `welcomeKeyFailed` shows and the draft stays for retry | `if (result.ok) setDraft('')` | `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:105` | `saveApiKey` answers `{ ok: false }` versus `{ ok: true }` | `else setError(m.welcomeKeyFailed)` at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:106`; a thrown rejection shows the same error (`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:107`–`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:108`) |
| `B11` | skip refused | `welcomeContinueFailed` appears in the key form and the person can retry | `if (mounted.current) setError(m.welcomeContinueFailed)` | `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:122` | the Host refuses the skip while the app is entering the workspace | the arm is selected by the `catch` at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:121`; the success arm clears the draft at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:120` and the main process opens the workspace |
| `B12` | one busy action at a time | a second submit, `Later`, or `Back` while a write is in flight sends no IPC and the buttons stay disabled | `if (busyRef.current) return` | `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:90` | double-clicking `Save key` | the same guard at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:115` and `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:219`; buttons disabled while busy at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:216`–`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:218` |
| `B13` | start response guarded by revision | the answer is applied only while it is still current; a superseded answer is dropped and the newer notification's page state stands | `if (mounted.current && revision.current === current) showAccount(state)` | `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:136` | a notification reports the attempt expired while the start response is still in flight | `revision` is bumped by each notification (`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:65`) and by each start or cancel (`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:133`, `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:144`); the applied arm is `showAccount`, which routes by the ternary at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:49` |
| `B14` | session-expired toast | a toast with the session-expired copy appears above the page; a failed `takeNotice` leaves the page usable | `if (mounted.current && notice === 'session-expired') setExpiryNotice(true)` | `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:58` | the welcome window reopens after the session expired | a rejection is swallowed so a closed channel cannot break the page (`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:59`); the toast is `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:175`; `takeNotice` clears the notice in the main process (`vendor/dsh-harness/apps/desktop/src/welcome-api.ts:34`) |
| `B15` | entry page-view analytics | one `auth_page_view` event per return to the entry page; none on the first paint and none while the page stays elsewhere | `if (page === 'entry' && visiblePage.current !== 'entry')` | `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:73` | `Back` from the key page, or a settled attempt returning to the entry | the first paint is emitted by the main process instead (`vendor/dsh-harness/apps/desktop/src/welcome-window.ts:130`); click events at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:91`, `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:205`, `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:206`, `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:212`, `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:213`; `api.analytics` is optional |

Excluded, each for one reason: the missing-`#root` throw at
`vendor/dsh-harness/apps/desktop/src/client/welcome.tsx:16` (the shipped
`vendor/dsh-harness/apps/desktop/renderer/welcome.html:15` always provides the container, so no input reaches
it — the trap below is the contract); the copy-click guard
`if (current?.phase !== 'waiting-browser' || (copyState === 'busy' || copyState === 'copied')) return` at
`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:156` (the button is hidden unless waiting and
disabled while busy or copied, `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:197`, and `B08`
carries the outcome); the cancel guard `if (cancelling || attemptRef.current === null) return` at
`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:142` (`Cancel` is already hidden in the failed
phase and disabled while cancelling, `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:207`–`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:208`);
the locale and title effects at `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:54`–`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:55`
(presentation of locale-owned copy); and the post-unmount `mounted.current` guards at
`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:104`, `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:110`,
`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:120`, `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:151`
(nothing is observable once the document is gone).

## Selection paths

```mermaid
flowchart TD
  E1(["loadFile of renderer/welcome.html on a file:// base (vendor/dsh-harness/apps/desktop/src/welcome-window.ts:120) loads ../lib/welcome/welcome.js; via dsh-app://shell/welcome.html that script 404s — only /design-platform.css maps into lib/welcome (vendor/dsh-harness/apps/desktop/src/main.ts:801)"])
  B01["B01 mount into the React root, unmount on pagehide (default)"]
  E2(["Welcome mounted with window.dshWelcome"])
  P1{"page state, initial 'entry'<br/>vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:20"}
  B02["B02 entry page (default)"]
  B03["B03 API-key page"]
  B04["B04 sign-in status page"]
  E3(["main process publishes an account state"])
  P2{"pageRef.current === 'key' || (state.attempt === null && pageRef.current === 'entry')<br/>vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:44"}
  B05["B05 notification ignored, draft kept"]
  P3{"state.attempt === null || state.attempt.phase === 'cancelled'<br/>vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:49"}
  B06["B06 settled attempt returns to entry"]
  P8{"failed = phase === 'expired' || phase === 'failed'<br/>vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:168"}
  B07["B07 Retry and API key offered"]
  N1(["status page: spinner or copy action"])
  E4(["submit the key form"])
  P4{"busyRef.current<br/>vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:90"}
  B12["B12 second action ignored"]
  P5{"key regex rejects the draft<br/>vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:93"}
  B09["B09 invalid key rejected before IPC"]
  P6{"result.ok<br/>vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:105"}
  B10["B10 key write: accepted clears, refused errors"]
  E5(["click Later on the key page"])
  P7{"mounted.current, after api.skip() rejected<br/>vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:122"}
  B11["B11 skip refused: welcomeContinueFailed"]
  N2(["no error: the window proceeds"])
  E6(["click Sign in, Retry, or Cancel"])
  P10{"mounted.current && revision.current === current<br/>vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:136"}
  B13["B13 superseded start response dropped"]
  E7(["click Copy link while waiting"])
  P9{"mounted.current && attemptRef.current === current<br/>vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:160"}
  B08["B08 copy result: copied or copy-failed"]
  E8(["Welcome mounts or an account state arrives: takeNotice resolves"])
  P11{"mounted.current && notice === 'session-expired'<br/>vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:58"}
  B14["B14 session-expired toast"]
  N3(["no toast"])
  E9(["page returns to the entry"])
  P12{"page === 'entry' && visiblePage.current !== 'entry'<br/>vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:73"}
  B15["B15 one auth_page_view per return"]
  N4(["no event"])

  E1 --> B01
  E2 --> P1
  P1 -- "initial, after Back, or after a settled attempt" --> B02
  P1 -- "'key'" --> B03
  P1 -- "'account'" --> B04
  E3 --> P2
  P2 -- "yes" --> B05
  P2 -- "no" --> P3
  P3 -- "yes" --> B06
  P3 -- "no: on the account page" --> P8
  P8 -- "yes" --> B07
  P8 -- "no: waiting or exchanging" --> N1
  E4 --> P4
  P4 -- "yes" --> B12
  P4 -- "no" --> P5
  P5 -- "yes" --> B09
  P5 -- "no" --> P6
  P6 -- "yes: accepted" --> B10
  P6 -- "no: refused" --> B10
  E5 --> P7
  P7 -- "yes" --> B11
  P7 -- "no" --> N2
  E6 --> P10
  P10 -- "yes: response applied" --> P3
  P10 -- "no: superseded" --> B13
  E7 --> P9
  P9 -- "resolved" --> B08
  P9 -- "rejected" --> B08
  E8 --> P11
  P11 -- "yes" --> B14
  P11 -- "no" --> N3
  E9 --> P12
  P12 -- "yes" --> B15
  P12 -- "no" --> N4
```

## Invariants and traps

- The first paint must happen during module evaluation: `flushSync` at
  `vendor/dsh-harness/apps/desktop/src/client/welcome.tsx:18` is what makes the page ready when the main
  process shows the window, which it does right after `loadFile` resolves
  (`vendor/dsh-harness/apps/desktop/src/welcome-window.ts:120`, `vendor/dsh-harness/apps/desktop/src/welcome-window.ts:128`).
  A plain `root.render` shows an empty frame first — enforced at `vendor/dsh-harness/apps/desktop/src/client/welcome.tsx:18`.
- Every asynchronous continuation checks `mounted.current` before writing state
  (`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:58`, `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:104`,
  `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:110`, `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:120`,
  `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:136`, `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:151`,
  `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:160`), because the root is unmounted on
  `pagehide` (`vendor/dsh-harness/apps/desktop/src/client/welcome.tsx:19`). A new `await` without the check
  sets state on a disposed renderer.
- Handlers read refs, not state: `page`/`pageRef`, `attempt`/`attemptRef`, `busy`/`busyRef`
  (`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:20`–`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:24`,
  `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:31`–`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:32`).
  The `onAccountState` subscription
  (`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:64`) closes over the first render, so a
  state-only update makes `showAccount` decide on a stale page. The mirror is written by hand at
  `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:40` and
  `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:45` — not enforced.
- The API key is a local draft only: it is sent once through `api.saveApiKey`
  (`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:103`) and cleared on success
  (`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:105`); no credential is ever received back
  (`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:1`,
  `vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:14`). The renderer-side regex is a pre-check, not
  the write authority — not enforced beyond the preload.
- All copy is locale-owned: `api.messages` and `api.id` come from the preload-provided `DesktopLocale`, and
  `document.documentElement.lang` is set from `api.id`
  (`vendor/dsh-harness/apps/desktop/src/client/WelcomePage.tsx:54`). The document itself carries no visible
  text, asserted at `vendor/dsh-harness/apps/desktop/tests/welcome-renderer.client.spec.tsx:153`; a hard-coded
  string here is a test and i18n-gate failure.
- Element ids are the spec contract: `#sign-in`, `#api-key`, `#key-form`, `#key-input`, `#save-key`,
  `#skip-key`, `#back-to-login`, `#auth-copy`, `#auth-retry`, `#auth-api-key`, `#auth-cancel` are queried by
  id (`vendor/dsh-harness/apps/desktop/tests/welcome-renderer.client.spec.tsx:31`) and the visible copy is
  snapshotted under `vendor/dsh-harness/apps/desktop/tests/expected/welcome/`. Renaming one is a silent test
  failure, not a compile error — not enforced.
- The renderer has neither Node nor network: the document's CSP is `default-src 'none'; script-src 'self'`
  (`vendor/dsh-harness/apps/desktop/renderer/welcome.html:6`), so all Host contact goes through
  `window.dshWelcome`. A direct `fetch` or `node:*` import fails in the packaged window, not at build time —
  not enforced by the compiler.
- `#root` is the bundle's contract with the document
  (`vendor/dsh-harness/apps/desktop/renderer/welcome.html:15`); the bundle throws a named error instead of
  mounting nowhere — enforced at `vendor/dsh-harness/apps/desktop/src/client/welcome.tsx:16`.

## Verify

```sh
cd vendor/dsh-harness
# the renderer lane: jsdom, localized copy snapshots, IPC-call counts
pnpm vitest run apps/desktop/tests/welcome-renderer.client.spec.tsx
# the client compiler face for this directory
pnpm exec tsc -b apps/desktop/tsconfig.client.json
# rebuild the bundle under test: lib/welcome/welcome.js and welcome.css
pnpm --filter @deepseek-ai/dsh-desktop run bundle
```

Snapshot expectations for this unit live in `vendor/dsh-harness/apps/desktop/tests/expected/welcome/` (ten
files, `zh-CN` and `en`). The built-app flow that exercises the same pages through the real Host is
`vendor/dsh-harness/apps/desktop/tests/welcome-flow.e2e.ts` (no provider credentials needed).

## Nested package roots

None — `src/client/` is a leaf; no deeper directory owns an entry point. The three files are the whole unit:
`welcome.tsx` (the bundle entry), `WelcomePage.tsx` (the pages), and `styles.d.ts` (a
`declare module '*.css'` shim with no behaviour).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `2`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/apps/desktop/src/client`
<!-- study:end -->
