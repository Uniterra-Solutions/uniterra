# @deepseek-ai/dsh-client-ui-account-notifications

<!-- study:begin -->
## Scope

Shows server-authored account notifications beside the account menu of the Web client: while an account is signed in it polls the account API, renders one foreground card plus a stack behind it, localizes card copy through the content endpoint when the interface language changes, and reports `displayed`, `cta_clicked` and `dismissed` back to the account API. The Host half publishes the single polling setting into the page bootstrap; the Client half owns card lifecycle, polling, expiry and interaction reporting. Nothing here is model-visible: no notification state enters a Session log.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin `apply` (package root export) | `apply(ctx, config)` from the `ui-account-notifications` profile row; `Config` is the validated `notificationPollIntervalMs` | `vendor/dsh-harness/packages/client/ui-account-notifications/src/index.ts:8` |
| Client plugin `apply` (`./client` export) | `apply(ctx)` after `inject = ['slots', 'locale', 'remote', 'remote.account', 'accountUi']` | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:17` |
| Slot contribution `settings.launcher.notifications` | `ctx.slots.inject('settings.launcher.notifications', () => ctx.slots.register({ ... }, AccountNotifications))` | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:64` |
| Controller command surface (deep import; tests only) | `createNotificationController({ read, readContent, reportEvent, publish, pollIntervalMs, locale })` → `begin` / `end` / `refresh` / `setLocale` / `shown` / `ctaClicked` / `dismiss` | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:104` |
| Card stack component (deep import; tests only) | `<AccountNoticeStack notices closeLabel onOpenAccount onShown onCtaClicked onDismiss />` | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:78` |
| Close transition (deep import) | `dismissNotice(card, dismiss)` from the close icon and the `dismiss` action | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notice-transition.ts:9` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | config rejected | the profile row fails to load with the schema error; no polling starts | `Schema.natural().min(1).max(2_147_483_647).default(600_000)` — arm: value outside `min(1)`/`max(2_147_483_647)` | `vendor/dsh-harness/packages/client/ui-account-notifications/src/config.ts:11` | `notificationPollIntervalMs: 0` | the Host `apply` itself has no predicate; it pushes the row on every index render (`vendor/dsh-harness/packages/client/ui-account-notifications/src/index.ts:9`) |
| `B02` | bootstrap fallback | client polls at the schema default `600000` ms | `page[NOTIFICATIONS_CONFIG_GLOBAL] ?? {}` — arm: global absent | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:19` | `./client` booted in a page whose bootstrap carried no config global | the global is written by this package's own Host half (`vendor/dsh-harness/packages/client/ui-account-notifications/src/index.ts:10`); key `__DSH_ACCOUNT_NOTIFICATIONS_CONFIG__` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/config.ts:14`) |
| `B03` | signed-out cleanup | cards cleared, polling stopped, in-flight replies discarded | `reset \|\| !signedIn` → true through `!signedIn` | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:46` | `account/watch` snapshot with `status: 'signed-out'`, or `failed: true` | `signedIn` is `state.view?.status === 'credential-stored' && !state.failed` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:45`); cross: `ui-settings-account` owns `AccountUiState` and emits `account-ui/change` (`vendor/dsh-harness/packages/client/ui-settings-account/src/client/account-ui.ts:38`) |
| `B04` | signed-in start | new poll cycle with an immediate list read; previous cards are already cleared | `signedIn && reset` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:47` | startup snapshot with `status: 'credential-stored'` and `reset: true` | the `end()` at `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:46` runs first for a reset, so a credential replacement starts empty; re-entry keeps one lifecycle (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:217`) |
| `B05` | login-progress retain | cards and the active poll are untouched | absence: `reset \|\| !signedIn` → false and `signedIn && reset` → false | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:46`, `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:47` | sign-in `attempt.phase` `committing` → `succeeded` with `reset: false` | default for `account-ui/change`; the boot call (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:53`) passes `reset = true` |
| `B06` | Settings entry read | immediate list read, poll restarted, cards retained | `ctx.on('account-ui/refresh', () => controller.refresh())` and `scope === undefined` → false | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:51`, `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:222` | Settings opened while signed in | cross: `ui-settings-account` emits `account-ui/refresh`; the delay resets to the configured value (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:189`) |
| `B07` | refresh while ended | resolves without a read | `scope === undefined` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:222` | `account-ui/refresh` after sign-out | |
| `B08` | locale unchanged | no content request | `value === locale` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:226` | `locale/change` to the language already active | cross: the `locale` plugin owns the value handed to `setLocale` |
| `B09` | locale changed | current cards re-read through `readContent`; copy replaced, id and order kept | `value === locale` → false | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:226` | en → zh with one card on screen | delegates to `refreshContent` (`B19`–`B22`); no list query and no second `displayed` |
| `B10` | read failed | cards kept, one diagnostic logged, next poll at the previous delay | `catch (_error)` | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:168` | `getNotifications` rejects | the adapter throws on `!result.ok` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:28`); a superseded failure returns at `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:169` |
| `B11` | superseded reply | no publish, no reschedule | `poll !== pollAtRead` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:173` | `refresh()` while the first read is still pending | the same guard runs after a failed read (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:169`) |
| `B12` | no batch | nothing published; previous delay kept | `batch !== null` → false | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:174` | `read` answers `null` (no signed-in account) | the next read is still scheduled (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:180`) |
| `B13` | server delay adopted | next poll starts `nextPollAfterSeconds * 1_000` ms after the read settles | `batch !== null` → true, then `pollAtRead.intervalMs = batch.nextPollAfterSeconds * 1_000` | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:174` (assignment at `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:175`) | server answers `nextPollAfterSeconds: 300` with a new notice | the server delay is in seconds, the configured fallback in milliseconds; a failed read keeps the previous value (`B10`) |
| `B14` | locale race | the current-language copy is not overwritten; content is re-read | `requestedLocale !== locale` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:176` | read started in en, `setLocale('zh')` before it answers | the same expression is the `preserveCopy` argument (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:128`); `refreshContent()` runs after the batch is applied (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:177`) |
| `B15` | expired notice | never published; a retained card that expired is dropped | `!Number.isNaN(expires) && expires <= at` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:96` | `displayUntil: '2000-01-01T00:00:00Z'` | filters candidates (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:136`) and the retained card (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:137`); `displayUntil === null` and unparsable timestamps stay live (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:93`) |
| `B16` | displayed card retained | front card keeps its place even when the read omits or reorders it | `foreground !== undefined && reported.has(foreground.id)` → true and `retained !== undefined && !expired(retained.displayUntil, at)` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:132`, `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:137` | read answers `['second','third']` after `first` reported `displayed` | retention requires a prior `displayed` (`B25`); the retained card is re-found in the batch (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:133`) |
| `B17` | unreported foreground not retained | the published list is the batch's live candidates in server order; a card the read omits is withdrawn | `foreground !== undefined && reported.has(foreground.id)` → false | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:132` | read answers `[]` before the front card ever reported | default of the retention predicate; precedence in one apply: retention (`B16`/`B17`) → expiry (`B15`) → republish suppression (`B18`) |
| `B18` | no republish | subscribers are not notified; the snapshot reference is unchanged | `notices.length === current.length && notices.every((notice, index) => {` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:114` | refresh returns the identical notice | compares `JSON.stringify` of each notice; `reported` is pruned first (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:117`) |
| `B19` | content refresh skipped | no content request | `scopeAtCall === undefined \|\| current.length === 0` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:145` | `setLocale` after sign-out, or with no cards | |
| `B20` | stale content reply | previous language/account copy kept | `scope !== scopeAtCall \|\| generation !== contentGeneration` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:149` | zh reply lands after a second `setLocale('en')` | `contentGeneration` is bumped by `setLocale` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:228`) and by `end()` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:210`) |
| `B21` | content read failed | card keeps its title, body and actions | `response.status === 'fulfilled' && response.value !== null` → false | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:151` | `getNotificationContent` rejects | one diagnostic (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:150`); the merge keeps the old notice (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:154`); per card, so one failure does not block the others |
| `B22` | content applied | card copy replaced; id, order and focus kept | `response.status === 'fulfilled' && response.value !== null` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:151` | zh content for the card on screen | cross: `deepseek-account` types own the content fields copied (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:154`) |
| `B23` | non-foreground interaction ignored | no event sent and no card change | `current[0]?.id !== id` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:238` | `ctaClicked` on the second card | the same guard runs for `shown` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:233`) and `dismiss` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:243`); `scopeAtReport === undefined` is the report-time variant (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:196`) |
| `B24` | duplicate display suppressed | second `displayed` not sent | `(event === 'displayed' && reported.has(id))` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:196` | card calls `shown` twice before a refresh | `reported.add(id)` runs before the await (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:197`), so the dedupe survives a failed report |
| `B25` | display reported | `displayed` sent once for the foreground card | `current[0]?.id !== id` → false, then the display report at `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:234` | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:233` | foreground card paints its first frame | this is the only event that marks a card retained (`B16`) |
| `B26` | CTA click reported | `cta_clicked` sent; the card stays | `current[0]?.id !== id` → false, then the click report at `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:239` | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:238` | click an `app_route` action | the report does not wait for the action and does not close the card |
| `B27` | dismissal reported | `dismissed` sent, card removed, next card promoted | `current[0]?.id !== id` → false, then the removal at `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:245` | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:243` | close icon or `dismiss` action | the report fires before the removal; expiry and account cleanup never send `dismissed` |
| `B28` | report failure | diagnostic only; local state kept, no retry | `catch (_error)` | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:199` | event RPC rejects | a scope change during the await suppresses the log (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:200`); a `false` acknowledgement is not a failure |
| `B29` | inactive extension | nothing rendered; cards retained for later | `active` → false on `return active && <AccountNoticeStack` | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:29` | onboarding still running while a read already published a card | cross: `ui-settings-account` owns the `active` owner prop |
| `B30` | render-time expiry | an expired notice is not rendered at all, so it can never report | `notices.filter(notice => live(notice.displayUntil))` | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:90` | `displayUntil` passes while the menu is closed | the same rule is re-checked per card (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:113`, `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:121`, `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:125`) |
| `B31` | no frame clock | `displayed` reported from the following task instead of a frame | `typeof requestAnimationFrame !== 'function'` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:55` | host without `requestAnimationFrame` | |
| `B32` | visible-frame report | `displayed` sent after one painted frame | `intersecting && document.visibilityState !== 'hidden' && !element.closest('[hidden], [inert]')` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:119` | expanded sidebar, visible document, card in the viewport | also requires the foreground card and a live notice (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:113`, `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:121`) |
| `B33` | hidden card | no `displayed` while hidden or scrolled out; retried on the next visibility/intersection event | `intersecting && document.visibilityState !== 'hidden' && !element.closest('[hidden], [inert]')` → false | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:119` | sidebar collapsed, or document `hidden` | default until the card becomes visible |
| `B34` | app-route action | `cta_clicked` sent, Account settings opens, card retained | `action.target.type !== 'dismiss'` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:163` | click "View balance" | `onOpenAccount()` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:165`); cross: `deepseek-account` owns the action union |
| `B35` | dismiss action | `dismissed` sent as the card closes; no `cta_clicked` | `action.target.type !== 'dismiss'` → false | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:163` | click "Got it" | closes through `dismissNotice` (`B36`/`B37`); the `default: assertNever` arm is `v8`-ignored and unreachable (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:168`) |
| `B36` | close without animation | the card is removed immediately | `typeof card.animate !== 'function' \|\| getComputedStyle(card).transitionDuration === '0s'` → true | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notice-transition.ts:10` | `prefers-reduced-motion` sets `transition-duration: 0s` | used by the close icon (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:173`) and the `dismiss` action (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:166`) |
| `B37` | animated promotion | surviving cards animate from their previous rectangles for 250 ms | `typeof card.animate !== 'function' \|\| getComputedStyle(card).transitionDuration === '0s'` → false | `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notice-transition.ts:10` (duration at `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notice-transition.ts:31`) | default motion, close the front card | interrupted transitions are cancelled first (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notice-transition.ts:18`); elements that left the DOM are skipped (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notice-transition.ts:23`) |

Excluded, because the caller cannot observe which way they went: the Host `apply` has no conditional (one row pushed per index render, `vendor/dsh-harness/packages/client/ui-account-notifications/src/index.ts:9`); `end()`'s early return is an idempotent re-entry guard on already-empty state (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:207`); `stopPolling`'s timer check only releases a timer (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:184`); `scope ??= {}` is lifecycle identity bookkeeping (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:217`); `reported.add` and the `reported` / `actionSlots` maps are bookkeeping behind `B24` and the React key (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:197`, `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:158`); the `console.error` calls are diagnostics already carried by `B21`, `B10` and `B28` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:150`, `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:170`, `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:201`); the card-null guard is `v8`-ignored and unreachable under React's ref protocol (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:116`); `!element.isConnected` skips an element that already left the DOM, so no animation could be seen (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notice-transition.ts:23`); `action.style === 'primary'` selects a button variant and both arms run the same handler (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:161`); `notice.actions.length > 0` only omits an empty action row (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:155`); `depth === 0` derives `aria-hidden` and `tabIndex` from the position already reported through `B32` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:108`, `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:144`).

## Selection paths

Boot, configuration and lifecycle commands:

```mermaid
flowchart TD
  E1(["host apply(ctx, config) publishes the config on webserver/index-inject"])
  E2(["client apply(ctx) — ./client plugin boot"])
  E3(["account-ui/refresh from Settings — controller.refresh()"])
  E4(["locale/change — controller.setLocale(state.active)"])
  P1{"Schema.natural().min(1).max(2_147_483_647).default(600_000)<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/config.ts:11"}
  P2{"page[NOTIFICATIONS_CONFIG_GLOBAL] ?? {}<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:19"}
  P3{"state.view?.status === 'credential-stored' &amp;&amp; !state.failed<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:45"}
  P4{"reset<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:47"}
  P5{"scope === undefined<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:222"}
  P6{"value === locale<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:226"}
  B01["B01 config rejected at load"]
  B02["B02 poll at the schema default 600000 ms"]
  B03["B03 signed-out cleanup: cards cleared, polling stopped"]
  B04["B04 signed-in start: new cycle, immediate read"]
  B05["B05 login-progress: retain cards and poll"]
  B06["B06 Settings entry: immediate read, poll restarted"]
  B07["B07 no read while signed out"]
  B08["B08 unchanged locale: no request"]
  B09["B09 changed locale: content refresh"]
  E1 --> P1
  P1 -- "value outside 1..2147483647" --> B01
  P1 -- "absent or in bounds" --> P2
  E2 --> P2
  P2 -- "bootstrap global absent" --> B02
  P2 -- "global present" --> P3
  P3 -- "no" --> B03
  P3 -- "yes" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> B05
  E3 --> P5
  P5 -- "yes" --> B07
  P5 -- "no" --> B06
  E4 --> P6
  P6 -- "yes" --> B08
  P6 -- "no" --> B09
```

One read cycle, the applied batch, and content refresh:

```mermaid
flowchart TD
  E5(["read cycle runRead(pollAtRead) — first task after begin() or refresh()"])
  E6(["refreshContent() — locale change, mixed-language read, or B09"])
  P7{"options.read rejects — catch (_error)<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:168"}
  P8{"poll !== pollAtRead<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:169"}
  P9{"poll !== pollAtRead<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:173"}
  P10{"batch !== null<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:174"}
  P11{"requestedLocale !== locale<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:176"}
  P12{"foreground !== undefined &amp;&amp; reported.has(foreground.id)<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:132"}
  P13{"retained !== undefined &amp;&amp; !expired(retained.displayUntil, at)<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:137"}
  P14{"!Number.isNaN(expires) &amp;&amp; expires <= at<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:96"}
  P15{"notices.length === current.length &amp;&amp; notices.every(...)<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:114"}
  P16{"scopeAtCall === undefined &#124;&#124; current.length === 0<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:145"}
  P17{"scope !== scopeAtCall &#124;&#124; generation !== contentGeneration<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:149"}
  P18{"response.status === 'fulfilled' &amp;&amp; response.value !== null<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:151"}
  B10["B10 read failed: cards kept, retry next poll"]
  B11["B11 superseded reply: no publish, no reschedule"]
  B12["B12 no batch: nothing published, previous delay"]
  B13["B13 server delay adopted for the next poll"]
  B14["B14 locale race: copy preserved, content re-read"]
  B15["B15 expired notice dropped"]
  B16["B16 displayed card retained in front"]
  B17["B17 unreported foreground not retained: candidates published"]
  B18["B18 deep-equal list not republished"]
  B19["B19 no content request"]
  B20["B20 stale content reply discarded"]
  B21["B21 failed content read: previous copy kept"]
  B22["B22 content applied"]
  E5 --> P7
  P7 -- "yes" --> P8
  P7 -- "no" --> P9
  P8 -- "yes" --> B11
  P8 -- "no" --> B10
  P9 -- "yes" --> B11
  P9 -- "no" --> P10
  P10 -- "no" --> B12
  P10 -- "yes: server delay" --> B13
  P10 -- "yes: apply batch" --> P11
  P11 -- "yes" --> B14
  P11 -- "no" --> P12
  P12 -- "yes" --> P13
  P12 -- "no" --> P14
  P13 -- "yes" --> B16
  P13 -- "no" --> B15
  P14 -- "yes" --> B15
  P14 -- "no" --> P15
  P15 -- "yes" --> B18
  P15 -- "no" --> B17
  E6 --> P16
  P16 -- "yes" --> B19
  P16 -- "no" --> P17
  P17 -- "yes" --> B20
  P17 -- "no" --> P18
  P18 -- "no" --> B21
  P18 -- "yes" --> B22
```

Interaction reporting and card presentation:

```mermaid
flowchart TD
  E7(["foreground card interaction — shown / ctaClicked / dismiss"])
  E8(["slot settings.launcher.notifications renders AccountNotifications"])
  E9(["close gesture — close icon or dismiss action"])
  E10(["action button click on the foreground card"])
  P19{"current[0]?.id !== id<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:238"}
  P20{"(event === 'displayed' &amp;&amp; reported.has(id))<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:196"}
  P21{"event dispatch — shown / ctaClicked / dismiss"}
  P22{"options.reportEvent rejects — catch (_error)<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:199"}
  P23{"active<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:29"}
  P24{"live(notice.displayUntil)<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:90"}
  P25{"typeof requestAnimationFrame !== 'function'<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:55"}
  P26{"intersecting &amp;&amp; document.visibilityState !== 'hidden' &amp;&amp; !element.closest('[hidden], [inert]')<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:119"}
  P27{"action.target.type !== 'dismiss'<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:163"}
  P28{"typeof card.animate !== 'function' &#124;&#124; getComputedStyle(card).transitionDuration === '0s'<br/>vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notice-transition.ts:10"}
  B23["B23 non-foreground interaction ignored"]
  B24["B24 duplicate displayed suppressed"]
  B25["B25 displayed reported once"]
  B26["B26 cta_clicked reported, card kept"]
  B27["B27 dismissed reported, card removed and next promoted"]
  B28["B28 report failure: diagnostic only, no retry"]
  B29["B29 inactive: nothing rendered, cards retained"]
  B30["B30 expired notice not rendered"]
  B31["B31 no frame clock: report from the next task"]
  B32["B32 displayed after a visible presented frame"]
  B33["B33 hidden or scrolled out: no report yet"]
  B34["B34 app-route action: cta_clicked and Account settings opens"]
  B35["B35 dismiss action: dismissed as the card closes"]
  B36["B36 close without animation"]
  B37["B37 animated promotion, 250 ms"]
  E7 --> P19
  P19 -- "yes (back card or no card)" --> B23
  P19 -- "no" --> P21
  P21 -- "displayed" --> P20
  P21 -- "cta_clicked" --> P22
  P21 -- "dismissed" --> P22
  P20 -- "yes" --> B24
  P20 -- "no" --> P22
  P22 -- "yes (any event)" --> B28
  P22 -- "no (displayed)" --> B25
  P22 -- "no (cta_clicked)" --> B26
  P22 -- "no (dismissed)" --> B27
  E8 --> P23
  P23 -- "false" --> B29
  P23 -- "true" --> P24
  P24 -- "expired" --> B30
  P24 -- "live" --> P25
  P25 -- "absent" --> B31
  P25 -- "present" --> P26
  P26 -- "false" --> B33
  P26 -- "true" --> B32
  E10 --> P27
  P27 -- "yes" --> B34
  P27 -- "no" --> B35
  E9 --> P28
  P28 -- "yes" --> B36
  P28 -- "no" --> B37
```

## Invariants and traps

- One lifecycle covers one signed-in session; plugin disposal ends it, so a disposed plugin fiber leaves no poll behind (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:49`).
- `reported` is cleared by `end()` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:211`), so a later sign-in reports `displayed` again; nothing about a notice survives sign-out, and the server owns consumption.
- A signed-in reset runs `end()` before `begin()` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:46`): a credential replacement clears the cards even though the account stays signed in. `B05` is the only `account-ui/change` arm that keeps them.
- A card is retained only after `reported.has(id)` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:132`); an unreported card is withdrawn by the next read that omits it. Do not add a "seen" cache — the contract is per lifecycle.
- Content refresh maps over the published list and copies only `title`, `body` and `actions` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:152`): id, order and focus must survive a language change.
- A reply is adopted only by the poll that issued it (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:173`); content only by the latest generation in the same account scope (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:149`). Account changes bump the generation in `end()`.
- `reported.add(id)` runs before the RPC await (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:197`), so one mount can never send `displayed` twice even when the report fails; interaction reports never change the card.
- `dismissed` is sent before the card is removed (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:244`), so exactly one event describes the close.
- Only the foreground card is interactive: back cards carry `aria-hidden` and `tabIndex={-1}` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:144`), and the display effect returns for `depth !== 0` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:113`).
- Display is recorded once per mount and only after the presentation task: `reported.current = true` precedes `onShown` (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:126`); the effect's cleanup cancels a pending frame (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:138`).
- `nextPollAfterSeconds` is seconds and the config value is milliseconds (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:175`); the delay starts only after a read settles (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:180`), so a read that never settles stops polling until `refresh()` or `begin()`.
- An unparsable `displayUntil` is not evidence of expiry and the notice stays live (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:96`, `vendor/dsh-harness/packages/client/ui-account-notifications/src/client/AccountNotifications.tsx:47`) — not a bug to "fix".
- The published list is a stable source over one listener set (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:55`); `publish` is the only writer (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/index.ts:42`), and a deep-equal list is not republished (`vendor/dsh-harness/packages/client/ui-account-notifications/src/client/notification-controller.ts:114`), so a test that mutates a notice in place observes no notification.
- Browser timer bounds are the schema bounds (`vendor/dsh-harness/packages/client/ui-account-notifications/src/config.ts:11`); raising the maximum would not make longer timeouts fire.

## Verify

From `vendor/dsh-harness`:

```
pnpm vitest run packages/client/ui-account-notifications
pnpm run test:gui
```

The first command runs the package's six suites (`config`, `apply`, `notification-controller`, `notice`, `view`, `notice-transition`); the second is the client + host aggregate. No build, install or test was run while producing this file.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/client/` is the second export face of the same package (`./client` in `vendor/dsh-harness/packages/client/ui-account-notifications/package.json`), not a separate unit: same manifest, same `dsh.client` row, and its branch rows are the ones above.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-account-notifications`
<!-- study:end -->
