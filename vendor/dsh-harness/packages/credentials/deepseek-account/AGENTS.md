# @deepseek-ai/dsh-deepseek-account

<!-- study:begin -->
## Scope

The `DeepSeekAccount` Cordis service: it owns the browser sign-in flow, the one stored Platform grant, the account RPC surface (`getState`, `getProfile`, `getBalance`, the notification methods, `startSignIn`, `cancelSignIn`, `signOut`, `hasRunningAccountTasks`, `watchState`, `watchExpiry`), and the Host-only readers (`resolveToken`, `rejectToken`, `getPlatformSession`, `getDeviceIdentity`). What callers get is a client-safe projection of account state plus a grant string that only the configured inference origin can obtain; credentials never cross the Remote namespace, and a Platform rejection removes the local grant and emits an event rather than throwing at the Remote caller. Configuration validation, PKCE, callback verification and the retry policy live here rather than in consuming plugins.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Remote unary RPC set (namespace `account`) | `ctx.remote.account.getState()`, `.getProfile(client)`, `.getBalance(client)`, `.getNotifications(client)`, `.getNotificationContent(id, client)`, `.reportNotificationEvent(id, event, client)`, `.startSignIn(client, callbackOrigin, loginSource)`, `.cancelSignIn(attemptId)`, `.signOut(client)`, `.hasRunningAccountTasks()` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:136` |
| Remote stream `watch` | `ctx.remote.account.watch(signal)` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:621` |
| Remote stream `watchExpiry` | `ctx.remote.account.watchExpiry(signal)` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:587` |
| Host method `resolveToken` | `account.resolveToken(url)` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:454` |
| Host method `getPlatformSession` | `account.getPlatformSession()` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:423` |
| Host method `getDeviceIdentity` | `account.getDeviceIdentity()` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:405` |
| Host method `rejectToken` | `account.rejectToken(token)` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:377` |
| Host subscription `watch` | `account.watch(signal, includeIdentityChanges)` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:612` |
| Event `deepseek-account/session-expired` | `ctx.on('deepseek-account/session-expired', ...)` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:392` |
| Event `deepseek-account/signed-out` | `ctx.on('deepseek-account/signed-out', ...)` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:394` |
| Event `deepseek-account/model-sign-in-required` | emitted on a `LlmError` with code `ACCOUNT_SIGN_IN_REQUIRED` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/account-tasks.ts:24` |
| HTTP `GET /oauth/callback` on the web server | browser redirect from the Platform authorize page | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:701` |
| Registered authorization flow `deepseek-account-platform`/`default`, method `browser` | `ctx.authorization.begin({ key, ... })` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:162` |
| Plugin `Config` | `cordis.yml` plugin config validated by `DeepSeekAccount.Config` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:73` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | join a live attempt | `startSignIn` returns the running snapshot; the caller's `callbackOrigin`, `client` and `loginSource` are discarded and no second callback route is registered | `if (this.attempt !== undefined && ['initializing', 'waiting-browser', 'exchanging', 'committing'].includes(this.attempt.view.phase)) {` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:484` | second `startSignIn` while `attempt.phase === 'waiting-browser'` | a *terminal* attempt is awaited first and the whole call re-enters from the top (`...src/index.ts:489`); flow `run` with no attempt rejects `protocol` (`...src/index.ts:166`) |
| `B02` | start a new attempt (default) | returns `{ status, links, attempt }` with a fresh `attempt.id` and `attempt.phase: 'initializing'`; a `/oauth/callback` route is registered for the attempt's lifetime | `const attempt: Attempt = {` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:495` | `startSignIn(client, 'http://127.0.0.1:5134', 'web')` with `attempt === undefined` | default; `loginOrigin` rejects any non-loopback or portless `callbackOrigin` before this point (`...src/protocol.ts:269`) |
| `B03` | failed sign-in classification | `attempt.phase` becomes `'expired'` or `'failed'` and `attempt.errorCode` carries the `SignInErrorCode`; the waiting browser is settled by `B04` | `code === 'expired' ? 'expired' : 'failed'` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:514` | `auth_init` answers an `authorize_url` that is not a URL → phase `'failed'`, `errorCode: 'protocol'` | `expired` arises only from `B06`'s deadline (`...src/index.ts:765`); `succeeded`/`cancelled` come from the `begin` outcome (`...src/index.ts:507`) |
| `B04` | callback settlement | `302` with `location` to the Platform completion page carrying `login_source` when the grant was committed and a completion URL exists; otherwise `204` with `cache-control: no-store` | `if (outcome.status === 'authorized' && attempt.completionUrl !== undefined) {` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:508` | user approves; the open browser tab receives `302` to `.../dsh/authorized?login_source=web` | a failed attempt with `loginSource === 'web'` instead returns `200` HTML with a nonce CSP and `window.close()` (`...src/index.ts:800`), desktop gets `204` (`...src/index.ts:812`) |
| `B05` | callback rejected | empty `400` with `cache-control: no-store`; a callback that arrives after the code was claimed, after abort, or outside `waiting-browser` gets empty `410` | `if (req.method !== 'GET' \|\| url.pathname !== '/oauth/callback' \|\| !validState \|\| !receivedCode` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:709` | `/oauth/callback?code=x&state=y` where `state` does not equal the attempt's state → `400` | the same call continues on the next line with `\|\| url.searchParams.getAll('state').length !== 1`; the `410` arm is `...src/index.ts:713` |
| `B06` | attempt deadline | `attempt.expiresAt` is the earlier of `attemptTimeoutMs` and the server's `expires_in`; expiry rejects the attempt with `PlatformAuthError('expired')` and phase `'expired'` | `expiresAt = Math.min(expiresAt, now + init.data.expires_in * 1000)` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:731` | `attemptTimeoutMs: 600000` and `auth_init` answering `expires_in: 120` → `expiresAt` 120 s out | a deadline already in the past aborts before the browser phase (`...src/index.ts:733`); the check is repeated before commit (`...src/index.ts:752`) |
| `B07` | cancel during commit | `cancelSignIn` does not abort; it awaits `attempt.done` and returns the state, whose `phase` may already be `'succeeded'` | `if (attempt.view.phase !== 'committing') {` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:537` | `cancelSignIn(id)` issued while the exchange response is being written to credentials | an unknown `attemptId` is a no-op that still returns `getState()`; disposal uses the same guard (`...src/index.ts:182`) |
| `B08` | sign-out with stored grant | returns `status: 'signed-out'` with `attempt: null`, emits `deepseek-account/signed-out`, and starts a background `POST /auth-api/v0/users/logout` whose failures never restore the grant | `if (record !== undefined) {` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:557` | signed-in user calls `signOut` → local record gone, one revocation in flight | revocation loop `...src/logout.ts:23` (at most `logoutMaxRetries` + 1 attempts), delay `...src/logout.ts:26` (`logoutRetryDelayMs` doubling); a non-`grant`/unparsable/foreign-issuer record throws `storage` or `protocol` instead (`...src/index.ts:558`) |
| `B09` | sign-out with no stored grant (default) | returns `status: 'signed-out'` with `attempt: null` and emits `deepseek-account/signed-out`; no logout request is sent | `this.attempt = undefined` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:565` | `signOut` on a Host that never signed in | default — the `record !== undefined` block is skipped, so no `x-dsh-auth-token` reaches Platform |
| `B10` | credential rejected by Platform | the stored grant is deleted once per credential generation, `deepseek-account/session-expired` then `deepseek-account/signed-out` are emitted, and the calling RPC resolves `null`/`false` instead of throwing | `if (response.status === 401 && new Headers(init.headers).has('x-dsh-auth-token')) {` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/protocol.ts:199` | `GET /auth-api/v0/users/current` answers `401` → `getProfile` resolves `null` and the credential is gone | top-level `code: 40003` takes the same path (`...src/protocol.ts:231`); other HTTP failures keep the grant and surface `{ status: 'failed' }` (`...src/details.ts:77`); concurrent readers share one removal (`...src/index.ts:385`) |
| `B11` | profile refresh failure served from cache | `getProfile` returns the last `status: 'ready'` profile read with the *same* grant token instead of the failed outcome | `const cached = this.lastProfile?.token === stored.token ? this.lastProfile.profile : undefined` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:237` | profile endpoint down after one successful read → `getProfile` still answers `{ status: 'ready', value }` | any credential write clears the cache and aborts in-flight reads (`...src/index.ts:667`); after a re-login the tokens differ, so `{ status: 'failed' }` is returned |
| `B12` | token withheld for another origin | `resolveToken` returns `undefined` and never reads the credential store | `if (destination.origin !== this.inferenceOrigin \|\| destination.username \|\| destination.password) return undefined` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:457` | `resolveToken('https://evil.example/v1')` with default `inferenceOrigin` → `undefined` | also `undefined` while closed or while a sign-out/expiry removal is in flight (`...src/index.ts:455`) |
| `B13` | token released for the inference origin (default) | returns the stored grant token string | `return result.data.token` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:469` | `resolveToken('https://api.deepseek.com/v1/chat/completions')` with an issuer of `https://platform.deepseek.com` | default; pre-empted by the `dsh_mock_` prefix guard (`...src/index.ts:465`) and by the issuer cross-environment guard (`...src/index.ts:466`, `...src/index.ts:468`) |
| `B14` | session snapshot without a known account id | `getPlatformSession` returns `{ origin, token, userId, requestHeaders }` with `userId: null` until a profile read for the same token supplied an id, or `null` when signed out / credential changed mid-read | `userId: this.lastProfile?.token === stored.token ? this.lastProfile.profile.value.id \|\| null : null` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:432` | fresh login, then `getPlatformSession()` before any `getProfile` → `userId: null`, token present | `embeddedPageDist` appears only when configured (`...src/index.ts:433`); `requestHeaders` is deployment headers only, never client identity (`...src/index.ts:428`) |
| `B15` | subscription stream notification set | `watchState(signal)` and `watch(signal, false)` never yield identity changes; `watch(signal, true)` does; a coalesced credential change is delivered as type `credentials-changed` | `if (kind === 'identity' && !includeIdentityChanges) return` | `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:630` | `watchState(signal)` across a profile whose `id` changed → no update; `watch(signal, true)` → one `snapshot` update | priority rule: `credentials-changed` wins over a pending `snapshot` (`...src/index.ts:631`); ending the signal never cancels login (`...src/index.ts:640`) |

Excluded, because each is a field-presence or single-value path rather than a caller-visible decision: `getDeviceIdentity` omits `deviceId` when the `deepseek-account-platform`/`device` record is absent or fails `device.safeParse`, and omits `userId` unless a same-token profile read supplied one (`...src/index.ts:410`, `...src/index.ts:413`); `rejectToken` removes nothing unless the reported token still matches the stored login (`...src/index.ts:380`); `watchExpiry` has one yield value and its only guard is the abort check (`...src/index.ts:596`); `Config` validation failures are load-time errors, recorded under traps.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.remote.account.startSignIn(client, callbackOrigin, loginSource)"])
  E2(["GET /oauth/callback"])
  E3(["ctx.authorization.begin(...) settlement"])
  E4(["ctx.remote.account.cancelSignIn(attemptId)"])
  E5(["ctx.remote.account.signOut(client)"])
  E6(["ctx.remote.account.getProfile(client) / getBalance(client)"])
  E7(["account.resolveToken(url)"])
  E8(["account.getPlatformSession()"])
  E9(["ctx.remote.account.watch(signal) / watchState(signal)"])
  E10(["ctx.remote.account.getNotifications(client) / getNotificationContent / reportNotificationEvent"])

  P1{"if (this.attempt !== undefined && ['initializing', 'waiting-browser', 'exchanging', 'committing'].includes(this.attempt.view.phase)<br/>vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:484"}
  P2{"code === 'expired' ? 'expired' : 'failed'<br/>vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:514"}
  P3{"if (outcome.status === 'authorized' && attempt.completionUrl !== undefined)<br/>vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:508"}
  P4{"if (req.method !== 'GET' || url.pathname !== '/oauth/callback' || !validState || !receivedCode<br/>vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:709"}
  P5{"expiresAt = Math.min(expiresAt, now + init.data.expires_in * 1000)<br/>vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:731"}
  P6{"if (attempt.view.phase !== 'committing')<br/>vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:537"}
  P7{"if (record !== undefined)<br/>vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:557"}
  P9{"if (response.status === 401 && new Headers(init.headers).has('x-dsh-auth-token'))<br/>vendor/dsh-harness/packages/credentials/deepseek-account/src/protocol.ts:199"}
  P10{"const cached = this.lastProfile?.token === stored.token ? this.lastProfile.profile : undefined<br/>vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:237"}
  P11{"if (destination.origin !== this.inferenceOrigin || destination.username || destination.password) return undefined<br/>vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:457"}
  P12{"return result.data.token<br/>vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:469"}
  P13{"userId: this.lastProfile?.token === stored.token ? this.lastProfile.profile.value.id || null : null<br/>vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:432"}
  P14{"if (kind === 'identity' && !includeIdentityChanges) return<br/>vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:630"}

  B01["B01 join live attempt"]
  B02["B02 start new attempt (default)"]
  B03["B03 failed: expired / failed"]
  B04["B04 callback settle: 302 / 204"]
  B05["B05 callback rejected: 400 / 410"]
  B06["B06 attempt deadline capped by server TTL"]
  B07["B07 cancel during committing waits"]
  B08["B08 sign out, revoke in background"]
  B09["B09 sign out, no grant (default)"]
  B10["B10 Platform rejected the credential"]
  B11["B11 profile failure served from cache"]
  B12["B12 token withheld for other origin"]
  B13["B13 token released (default)"]
  B14["B14 session snapshot, userId null"]
  B15["B15 stream omits identity changes"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> B02
  E1 --> P5
  P5 -- "server TTL sooner" --> B06
  E3 --> P2
  P2 -- "either code" --> B03
  E3 --> P3
  P3 -- "authorized with completion URL" --> B04
  E2 --> P4
  P4 -- "malformed / stale" --> B05
  E4 --> P6
  P6 -- "not committing" --> B07
  E5 --> P7
  P7 -- "yes" --> B08
  P7 -- "no" --> B09
  E10 --> P9
  E6 --> P9
  P9 -- "401 or 40003" --> B10
  E6 --> P10
  P10 -- "same token" --> B11
  E7 --> P11
  P11 -- "foreign origin" --> B12
  E7 --> P12
  P12 -- "default" --> B13
  E8 --> P13
  P13 -- "no bound profile" --> B14
  E9 --> P14
  P14 -- "identity suppressed" --> B15
```

## Invariants and traps

- The stored record must be `kind: 'grant'` and parse as `{ version: 1, token, issuer: url }`; at startup a foreign `issuer` is silently deleted (`vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:197`, `...src/index.ts:198`), but at any later read the same condition throws `PlatformAuthError('protocol')` (`...src/index.ts:445`) and a bad kind or payload throws `storage` (`...src/index.ts:441`).
- One removal at a time: `this.removing ??=` makes concurrent `signOut`, `expireCredential` and `startSignIn` share a single deletion-and-emit sequence, so `deepseek-account/signed-out` fires once per generation (`...src/index.ts:385`, `...src/index.ts:553`).
- `invalidateDetails` aborts *and replaces* `detailsLifetime` (`...src/index.ts:667`); every RPC compares its captured controller before publishing, which is what stops a stale response from reporting a replaced credential's account (`...src/index.ts:265`, `...src/index.ts:320`, `...src/index.ts:359`).
- Emission order on rejection is `session-expired` then `signed-out` (`...src/index.ts:392`, `...src/index.ts:394`); consumers that treat `signed-out` as terminal must not need the expiry event.
- The attempt's `initialProfile` is consumed exactly once and deleted before the value is returned, so a second `getProfile` re-reads Platform (`...src/index.ts:351`).
- A response body over 65 536 bytes is rejected as `protocol` and never parsed (`...src/protocol.ts:220`); the reader is cancelled in `finally` (`...src/protocol.ts:256`).
- `platformHeaders` rejects reserved names (`authorization`, `x-dsh-auth-token`, `host`, `content-length`, `transfer-encoding`, `connection`, `content-type`) and case-insensitive duplicates at construction (`...src/protocol.ts:69`); `accountRequestHeaders` merges over `requestHeaders` with cookie pairs merged by name (`...src/index.ts:152`, `...src/index.ts:154`).
- `allowLoopbackHttp` is the only way an `http:` `platformOrigin`/`harnessOrigin` is accepted, and only for `localhost`/`127.0.0.1`/`[::1]` (`...src/protocol.ts:27`); `inferenceOrigin` must be a bare HTTP(S) origin (`...src/index.ts:143`).
- PKCE state comparison is byte-length-checked before `timingSafeEqual`, which would otherwise throw on unequal lengths (`...src/index.ts:707`).
- Two grants must never mix: a credential read for inference additionally rejects a `dsh_mock_` token and a grant whose issuer belongs to another environment (`...src/index.ts:465`, `...src/index.ts:466`).
- `attemptTimeoutMs` is an upper bound, not the deadline: the server's `expires_in` shortens it (`...src/index.ts:731`), and the timer is re-armed with the remaining time (`...src/index.ts:735`).
- `getDeviceIdentity` returns `deviceId` only when the device record parses and `userId` only from a same-token cached profile, but it never fetches a profile itself (`...src/index.ts:406`, `...src/index.ts:413`).
- The authorization flow's `run` rejects with code `protocol` when no attempt exists, so an external `ctx.authorization` caller cannot start a login bypassing `startSignIn` (`...src/index.ts:166`) — not enforced by a type.
- `watchExpiry` has no replay: an expiry emitted while no subscriber exists is lost, and ordering against `watchState` snapshots is unspecified — not enforced.

## Verify

```
pnpm vitest run packages/credentials/deepseek-account/tests
pnpm run typecheck
```

`tests/account.spec.ts` exercises the login, expiry and sign-out paths against a local web server; `tests/expected/web-exchange-failure.txt` is the owner-local expected output for the failed-exchange browser page.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` `src/` is flat and `locale/*.json` is data, not code.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/credentials/deepseek-account`
<!-- study:end -->
