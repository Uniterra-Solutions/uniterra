# @deepseek-ai/dsh-experimental-forge-session

<!-- study:begin -->
## Scope

Binds change requests (GitHub pull requests) to the Session that created, pushed, referenced, or tracked them, and keeps those bindings polled for clients. A caller mounts the plugin and gets `ctx.forgeSession`: a list of the Session's visible bindings with their `origin` and latest provider update, plus `track`, `dismiss`, `discoverBranch`, and `watch`. Bindings are durable: they are `plugin:forge-session/binding` records in the Session log, and the `forgeChangeRequests` projection (which the Session summary carries to clients such as `client-ui-forge`) folds those records together with recognized `bash`/`pwsh` shell results. Recognition, remote parsing, and polling are delegated to `@deepseek-ai/dsh-experimental-forge`; this package owns the Session side — which URLs belong to a Session, what the caller is shown, and when a lookup happens.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Service `ctx.forgeSession.changeRequests` | `ctx.forgeSession.changeRequests(session)` | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:76` |
| Service `ctx.forgeSession.track` | `ctx.forgeSession.track(session, url)` | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:88` |
| Service `ctx.forgeSession.discoverBranch` | `ctx.forgeSession.discoverBranch(session, remote, branch)` | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:106` |
| Service `ctx.forgeSession.dismiss` | `ctx.forgeSession.dismiss(session, url)` | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:117` |
| Service `ctx.forgeSession.watch` | `const stop = ctx.forgeSession.watch(session, list => …)` inside an effect | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:133` |
| Projection `forgeChangeRequests` | `sessionProjections.register(forgeChangeRequestsProjection)` at mount, then read through the Session summary | `vendor/dsh-harness/packages/experimental/forge-session/src/projection.ts:71` |
| Session record `plugin:forge-session/binding` | durable record `{ action, url }` appended to the Session log by any caller | `vendor/dsh-harness/packages/experimental/forge-session/src/projection.ts:13` |
| Config `discoveryTimeoutMs` | cordis.yml `config.discoveryTimeoutMs`, default `30_000` | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:46` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | invalid discovery timeout | the plugin mount throws, so no `ctx.forgeSession` service is published and the composition fails at load | `!Number.isSafeInteger(discoveryTimeoutMs) \|\| discoveryTimeoutMs <= 0 \|\| discoveryTimeoutMs > MAX_TIMER_DELAY_MS` + config `discoveryTimeoutMs=30_000` (`vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:46`) | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:60` | `config: { discoveryTimeoutMs: 0 }` | bound is `MAX_TIMER_DELAY_MS` from `@deepseek-ai/dsh-timeout` |
| `B02` | track rejects an unknown URL | `track` throws `forge-session: no forge provider recognizes …`; the log and the visible list are unchanged | `ref === undefined` | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:90` | `track(session, 'https://example.com/o/r/pull/1')` with only the GitHub provider mounted | `cross:` `ctx.forge.changeRequestFromUrl` owns recognition |
| `B03` | track of an already visible URL (default) | no `plugin:forge-session/binding` record is appended; the binding and its `origin` stay as they were | `existing === undefined \|\| existing.dismissed` | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:93` | `track(session, pullUrl(3))` twice in a row | default: second call is a silent no-op |
| `B04` | track restores a dismissed binding | the binding becomes visible again with its original `origin`, and the projection view flips `dismissed` to `false` | `existing.dismissed` | `vendor/dsh-harness/packages/experimental/forge-session/src/projection.ts:132` | `dismiss(session, pullUrl(1))` then `track(session, pullUrl(1))` | the `track` record appended at `src/index.ts:93` is what carries it |
| `B05` | dismiss hides a visible binding | the URL leaves `changeRequests()` and stops being polled, but stays in the projection view with `dismissed: true`; a later discovery does not restore it | `existing !== undefined` | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:119` | `dismiss(session, pullUrl(1))` after a `gh pr create` | the panel calls this at `packages/experimental/client-ui-forge/src/index.ts:270` |
| `B06` | dismiss of an unbound or already dismissed URL (default) | no record is appended; log, visible list, and polling are unchanged | `existing !== undefined` (with `!binding.dismissed` in the lookup, `src/index.ts:118`) | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:119` | `dismiss(session, pullUrl(9))` for a URL never bound | default: the failed arm |
| `B07` | visible entry without a provider | the entry is still listed, with `ref: null` and `update: null`; served URLs are the default and carry both non-null | `this.home.forge.changeRequestFromUrl(binding.url) ?? null` | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:186` | `changeRequests()` after the GitHub provider was disposed | dismissed entries are skipped before this at `src/index.ts:185`; consumers must handle `null` (`client-ui-forge/src/index.ts:935`) |
| `B08` | discoverBranch on an unserved remote (default) | the promise resolves at once and nothing is appended | `repository === undefined` | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:236` | `discoverBranch(session, 'example.com:o/r.git', 'feat')` under the `fake.test` provider | default; `cross:` `ctx.forge.repositoryFromRemote` owns remote parsing |
| `B09` | lookup skips an already bound URL | no new record; the binding keeps its first `origin` | `this.state(session).bindings.some(binding => sameChangeRequestUrl(binding.url, url))` | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:258` | push a branch whose pull request was already `track`ed | identity ignores scheme, case, query, fragment, trailing slashes (`src/commands.ts:133`) |
| `B10` | lookup stopped by Session lifecycle | only the refs handled before cancellation are recorded; the rest get no binding | `signal.aborted \|\| this.home.sessions.get(session.id) !== session` | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:256` | dispose the Session while `findByHead` is in flight | `session/disposed` aborts the per-Session controller (`src/index.ts:166`); reopening does not retry |
| `B11` | lookup fails or times out | a warning is logged and no binding is added; `discoverBranch` still resolves | `signal.aborted` | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:244` | `findByHead` rejects, or exceeds the deadline set at `src/index.ts:253` | aborted (true arm) is silent on purpose |
| `B12` | a second watcher joins an existing watch (default) | no extra polling and no immediate callback; the new listener shares the Session's forge watches and receives the full list on the next change | `watch === undefined` | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:136` | `watch(session, fn)` while another fiber already watches that Session | default: `sync` runs only when the watch is created |
| `B13` | last watcher disposed | polling for that Session stops and later binding changes notify nobody; the watcher entry and forge watches are dropped | `owned.listeners.size > 0` | `vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:145` | call the disposer returned by the only `watch` | the subscription is an effect on the calling fiber (`src/index.ts:134`) |
| `B14` | ineligible shell call (default) | the call adds no pending entry, so its result can bind nothing | `!SHELL_TOOLS.has(call.name) \|\| !EVIDENCE_HINT.test(call.arguments)` | `vendor/dsh-harness/packages/experimental/forge-session/src/projection.ts:95` | `bash` with `{"command":"ls -la"}` — arguments do not contain `gh` or `push` text | default; eligible tools are `bash` and `pwsh` (`src/projection.ts:16`), the raw-JSON hint is `src/projection.ts:24` |
| `B15` | binding origin: created vs referenced | a printed URL is bound as `created` for `gh pr create`, as `referenced` for `gh pr view`/`edit`/`checkout`, and not at all for a push-only command | `urls: create ? 'created' : reference ? 'referenced' : null` | `vendor/dsh-harness/packages/experimental/forge-session/src/commands.ts:61` | `gh pr create --fill` prints the PR URL vs `gh pr view 3 --repo o/r` | command forms at `src/commands.ts:14` and `src/commands.ts:15`; a command with both binds as `created` |

Excluded, with the reason each leaves nothing for the caller to distinguish: `turn/end` clearing pending calls (`src/projection.ts:87`) only discards a call that never got a result; a failed tool result drops its pending entry and binds nothing (`src/projection.ts:107`); a malformed binding record is ignored (`src/projection.ts:121`) and only a hand-written or future-version record can reach it; a `git push` `[new tag]` line and destinations outside `refs/heads/` are skipped (`src/commands.ts:113`, `src/commands.ts:115`); the numeric-selector lookup runs only for a completed, non-parented, exit-0 foreground `bash` that printed no URL of its own (`src/reference-lookup.ts:52`, `src/reference-lookup.ts:57`) — its only caller-visible effect is the `referenced` binding already covered by `B15`.

## Selection paths

```mermaid
flowchart TD
  CFG["Config discoveryTimeoutMs default 30_000<br/>vendor/dsh-harness/packages/experimental/forge-session/src/index.ts:46"]
  P0{"!Number.isSafeInteger(discoveryTimeoutMs) || discoveryTimeoutMs <= 0 || discoveryTimeoutMs > MAX_TIMER_DELAY_MS<br/>forge-session/src/index.ts:60"}
  B01["B01 load-time reject"]
  MOUNT(["ctx.forgeSession mounted"])
  CFG --> P0
  P0 -- "yes" --> B01
  P0 -- "no" --> MOUNT

  TRACK(["track(session, url)"])
  P1{"ref === undefined<br/>forge-session/src/index.ts:90"}
  B02["B02 track throws"]
  P2{"existing === undefined || existing.dismissed<br/>forge-session/src/index.ts:93"}
  B03["B03 already visible: no record"]
  B04["B04 restore dismissed"]
  MOUNT --> TRACK
  TRACK --> P1
  P1 -- "yes" --> B02
  P1 -- "no" --> P2
  P2 -- "no" --> B03
  P2 -- "yes" --> B04

  DISMISS(["dismiss(session, url)"])
  P3{"existing !== undefined<br/>forge-session/src/index.ts:119"}
  B05["B05 hide binding"]
  B06["B06 unchanged"]
  MOUNT --> DISMISS
  DISMISS --> P3
  P3 -- "yes" --> B05
  P3 -- "no" --> B06

  DISC(["discoverBranch(session, remote, branch)"])
  P4{"repository === undefined<br/>forge-session/src/index.ts:236"}
  B08["B08 resolve, nothing recorded"]
  P5{"signal.aborted || sessions.get(session.id) !== session<br/>forge-session/src/index.ts:256"}
  B10["B10 stop recording"]
  P6{"signal.aborted<br/>forge-session/src/index.ts:244"}
  B11["B11 warn, no binding"]
  P7{"bindings.some(binding => sameChangeRequestUrl(...))<br/>forge-session/src/index.ts:258"}
  B09["B09 skip duplicate URL"]
  MOUNT --> DISC
  DISC --> P4
  P4 -- "yes" --> B08
  P4 -- "no" --> P5
  P5 -- "yes" --> B10
  P5 -- "no" --> P6
  P6 -- "no, lookup failed" --> B11
  P6 -- "no throw" --> P7
  P7 -- "yes" --> B09

  REQ(["changeRequests(session)"])
  P8{"changeRequestFromUrl(binding.url) ?? null<br/>forge-session/src/index.ts:186"}
  B07["B07 ref/update null"]
  DEFREQ["default: ref and update non-null"]
  MOUNT --> REQ
  REQ --> P8
  P8 -- "null" --> B07
  P8 -- "resolved" --> DEFREQ

  WATCH(["watch(session, listener)"])
  P9{"watch === undefined<br/>forge-session/src/index.ts:136"}
  B12["B12 second listener shares polling"]
  P10{"owned.listeners.size > 0<br/>forge-session/src/index.ts:145"}
  B13["B13 last disposer stops polling"]
  MOUNT --> WATCH
  WATCH --> P9
  P9 -- "no" --> B12
  P9 -- "yes" --> P10
  P10 -- "yes" --> B13

  PROJ(["tool/call event into forgeChangeRequests"])
  P11{"!SHELL_TOOLS.has(call.name) || !EVIDENCE_HINT.test(call.arguments)<br/>forge-session/src/projection.ts:95"}
  B14["B14 no pending entry"]
  P12{"urls: create ? 'created' : reference ? 'referenced' : null<br/>forge-session/src/commands.ts:61"}
  B15["B15 origin created or referenced"]
  MOUNT --> PROJ
  PROJ --> P11
  P11 -- "yes" --> B14
  P11 -- "no" --> P12
  P12 -- "created / referenced" --> B15
```

## Invariants and traps

- A dismissal never deletes a binding; it only flips `dismissed`, and only the `track` action flips it back — enforced at `vendor/dsh-harness/packages/experimental/forge-session/src/projection.ts:132`, while `discover` and `reference` return the state unchanged for an existing URL (`src/projection.ts:127`, `src/projection.ts:129`).
- `changeRequests()` returns entries in first-recorded order and keeps that order across dismiss/restore cycles; a "sort by updated" change would move visible entries under a watching client.
- Discovery fires only for the push whose sequence number equals the triggering event: `push.seq === event.seq` (`src/index.ts:198`). Re-delivering an old `tool/result` discovers nothing, and a `git push` result with no new refs records nothing.
- The projection keeps the `bindings` array reference while only pending calls and pushes change (`src/projection.ts:112`), and the service's watcher short-circuits on `watch.bindings === state.bindings` (`src/index.ts:201`). Allocating a new bindings array on unrelated events would call every listener on every tool result.
- All URL comparisons — dedupe, dismiss, restore, discovery — go through `sameChangeRequestUrl`, which ignores scheme, letter case, query, fragment, and trailing slashes (`src/commands.ts:133`). Comparing raw strings would bind the same pull request twice.
- In-flight lookups for one Session share a controller held in a `WeakMap` keyed by the `Session` (`src/index.ts:237`–`src/index.ts:241`), and `session/disposed` aborts it (`src/index.ts:166`). Disposing the service aborts every lookup and awaits them (`src/index.ts:65`–`src/index.ts:68`).
- The numeric-selector reference observer needs `tools`, `shell`, and `shellEnv` (`src/reference-lookup.ts:35`, injected through `ctx.inject`), so a projection-only composition silently binds only recorded URLs and never resolves `gh pr view 3 --repo o/r`.
- `ownChangeRequestUrls` stops at the first `--` line (`src/commands.ts:84`): a URL printed only inside a PR description is not bound, which is the intended reading of `gh pr view`.
- An unqualified tag update is indistinguishable from a branch update and is recorded as a pushed branch (`src/commands.ts:114`–`src/commands.ts:115`) — the resulting lookup then finds no open pull request and appends nothing.
- `discoveryTimeoutMs` must be a positive safe integer no greater than `MAX_TIMER_DELAY_MS` (`src/index.ts:60`); no other value shape is accepted at load.
- Binding records are the durable surface (`src/types.ts:99`): fork and resume carry them with the shell events, so a change to `BINDING_RECORD`'s `action` union or URL regex (`src/projection.ts:33`) breaks replay of existing logs rather than failing loudly.

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/experimental/forge-session/tests/service.spec.ts        # track, dismiss, discoverBranch, watch
pnpm exec vitest run packages/experimental/forge-session/tests                        # + projection, commands, references, reference-lookup, loader-composition
pnpm run typecheck                                                                    # Config, projection state schema, record map
```

## Nested package roots

None — this directory is a leaf; `src/` holds one module set with no entry point of its own.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/forge-session`
<!-- study:end -->
