# @deepseek-ai/dsh-api-workspace-files/client

<!-- study:begin -->
## Scope

This directory is the browser half of the package: the plugin published as `./client` registers one `file` resource provider into `ctx.resources` for the plugin's lifetime and owns the Client-side subscription state that follows one file's metadata. An address is resolved to a Session and a path, the path is followed through one Host `changes` stream shared by every follower of that Session and requested path, and Host frames are filtered by the absolute path the first successful `stat` returned and turned into `RemoteResult` metadata frames by re-stat'ing; a resource therefore receives metadata, never file content. The address grammar, the first-frame choice and the notice-map decisions are the parent's rows for this directory (`B48`–`B62`); this file records the lifecycle decisions after that handoff — abort, refresh, feed sharing, one stream per target, close and teardown. `remote.ts` is the structural Remote slice and `types.ts` the protocol declarations, both type-only and branch-free.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin `apply` (published as `./client`) | `import { apply, inject } from '@deepseek-ai/dsh-api-workspace-files/client'`, then `ctx.plugin({ inject, apply })`; `inject = ['resources', 'remote', 'remote.workspaceFiles']` (`vendor/dsh-harness/packages/api/workspace-files/src/client/index.ts:17`) | `vendor/dsh-harness/packages/api/workspace-files/src/client/index.ts:23` |
| `file` resource provider `open` | `ctx.resources` opens `dsh-resource://file/session/<sessionId>/<path>`; the provider's `open(address, { signal })` | `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:52` |
| `ChangeFeed.follow` | `changes.follow(sessionId, path, signal)`, called before the first `stat` | `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:252` |
| `ChangeFeed.settle` | `await changes.settle()` from the plugin's disposer | `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:274` |

## Branches

Ids continue the parent's sequence because the parent's `B48`–`B62` already name decisions inside this directory; those rows stay in the parent file and are not restated here.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B63` | abort before the next Host call | the frame stream ends with no frame and no `stat` call | `aborted()` | `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:75` | a ready observer aborts between `notices.ready` resolving and the first `stat` | the same guard returns at `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:70`, `:77`, `:86`, `:97`; the guard at `:86` keeps a change queued before cancellation from starting a stat (`vendor/dsh-harness/packages/api/workspace-files/tests/provider.client.spec.ts:158`, `vendor/dsh-harness/packages/api/workspace-files/tests/provider.client.spec.ts:411`) |
| `B64` | refresh notice bypasses dedupe | a `refresh` notice stats and yields a metadata frame even at the version already held | `notice.kind === 'changed'` (arm: `false`) | `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:90` | the reconnect `ready` pushes `{ kind: 'refresh' }` (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:163`), so an unchanged file is re-stat'ed and re-emitted | the changed arm at the held version is dropped by `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:93` (parent's row); `refresh` is Client-only, never a Host frame (`vendor/dsh-harness/packages/api/workspace-files/src/client/types.ts:50`) |
| `B65` | follow on an aborted signal | no Host `changes` call is made, `ready` resolves `false`, the iterator ends empty | `signal.aborted` | `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:253` | a resource opened with a signal aborted before `follow` | test `vendor/dsh-harness/packages/api/workspace-files/tests/change-feed.client.spec.ts:254`; the abort listener is not registered on this path (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:264`) |
| `B66` | follow registers the follower on call | the follower joins its target at the call, not at the first pull; a change delivered while `stat` is pending is queued, then re-stat'ed after the opening frame | `signal.aborted` (arm: `false`) | `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:253` | a write arrives while the opening `stat` is unresolved; after the opening frame the queued change yields the newer version | default path of `follow`; queue at `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:64`, listener at `:264`, test `vendor/dsh-harness/packages/api/workspace-files/tests/provider.client.spec.ts:322` |
| `B67` | same Session and path share one feed | n followers of one Session and requested path receive frames from one Host `changes` stream | `existing !== undefined` | `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:281` | two `file` resources open `a.txt` of one Session, and the Host sees one `changes` call | test `vendor/dsh-harness/packages/api/workspace-files/tests/change-feed.client.spec.ts:35`; the key is the pair `JSON.stringify([sessionId, path])` (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:279`) |
| `B68` | follower added after acknowledgement | its `ready` resolves `true` at once, with no further `ready` frame and no second stream | `this.started` | `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:141` | a resource opened after the target stream already acknowledged | test `vendor/dsh-harness/packages/api/workspace-files/tests/change-feed.client.spec.ts:35`; `started` is reset on every generation open (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:126`) |
| `B69` | last follower closes the target | the target's Host stream is disposed; the next follower opens a new generation | `this.followers.size === 0` | `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:150` | both open resources of `a.txt` abort, the Host stream is disposed, and a later open reopens | test `vendor/dsh-harness/packages/api/workspace-files/tests/change-feed.client.spec.ts:69`; disposal at `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:188` |
| `B70` | repeated close is a no-op | one stream dispose, one end per follower, one closing entry | `this.closed` | `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:186` | the last follower's removal closes the feed, then the pump's `finally` closes it again | both call sites exist: `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:181` and `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:150` |
| `B71` | unknown wire frame kind ends the feed | every follower of the target ends and the stream is disposed; the pump itself does not throw | `default:` | `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:173` | a Host frame decodes to `{"kind":"future-frame"}` | test `vendor/dsh-harness/packages/api/workspace-files/tests/change-feed.client.spec.ts:224`; `assertNever` throws at `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:216` and the pump's `catch` at `:177` closes the feed |
| `B72` | stale close leaves the newer close tracked | `settle()` keeps waiting for the newest close of a target; an older close settling does not clear its entry | `this.closing.get(key) === tracked` (arm: `false`) | `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:286` | two closes of one target overlap while the first dispose is gated | tests `vendor/dsh-harness/packages/api/workspace-files/tests/change-feed.client.spec.ts:115`; `settle()` snapshots the map at `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:275`; a rejected dispose still counts as settled (`:285`) |

### Excluded, because the outcome is not a caller decision

- `apply` (`vendor/dsh-harness/packages/api/workspace-files/src/client/index.ts:26`) — no predicate: one registration, one teardown; the ordering is an invariant, not a selection.
- `ChangeFeed.settle` (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:274`) — one path over the closing snapshot; its only observable is when it resolves, owned by `B72` and the rejected-dispose invariant.
- `Follower.start` / `Follower.end` / `Follower.dispose` (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:54`, `:69`, `:76`) — settlement of one subscriber, reached through `B68`, `B69` and `B71`.
- The provider's address, first-frame and notice-map selections — the parent's rows, not restated here.
- `remote.ts` and `types.ts` — type-only modules, no runtime branch.

## Selection paths

One graph: the provider's post-handoff gates, then the follow-to-feed-to-close chain. A `B` node with an outgoing `then` edge is a mode the call continues past; every other `B` node is a leaf. `N` nodes are steps and the arms the parent's rows own.

```mermaid
flowchart TD
  E1(["file resource: provider.open(address, { signal })"])
  E2(["ChangeFeed.follow(sessionId, path, signal)"])

  P63{"aborted()<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:75"}
  B63["B63 abort ends the frame stream"]
  P64{"notice.kind === 'changed'<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:90"}
  B64["B64 refresh notice restats regardless of version"]
  N1["changed-notice arm: the parent's rows"]
  N2["provider.open ends, finally disposing the follower"]

  E1 --> P63
  P63 -- "yes" --> B63
  P63 -- "no" --> P64
  P64 -- "no: refresh" --> B64
  P64 -- "yes: changed" --> N1
  B63 -- "then" --> N2
  B64 -- "then" --> N1
  N1 -- "then" --> N2

  P65{"signal.aborted<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:253"}
  B65["B65 follow on an aborted signal"]
  B66["B66 follow registers the follower on call"]
  P67{"existing !== undefined<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:281"}
  B67["B67 same Session and path share one feed"]
  N3["new feed: opens the Host changes stream"]
  P68{"this.started<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:141"}
  B68["B68 follower added after acknowledgement"]
  N4["ready at the target's next ready frame"]
  P71{"default:<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:173"}
  B71["B71 unknown wire frame kind ends the feed"]
  N5["ready or change frame: the parent's delivery rows"]
  N6["follower leaves: abort listener or consumer return"]
  P69{"this.followers.size === 0<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:150"}
  B69["B69 last follower closes the target stream"]
  N7["target stream stays open"]
  P70{"this.closed<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:186"}
  B70["B70 repeated close is a no-op"]
  N8["first close: dispose the stream, end followers, track the close"]
  P72{"this.closing.get(key) === tracked<br/>vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:286"}
  B72["B72 stale close leaves the newer close tracked"]
  N9["this close clears its own entry"]

  E2 --> P65
  P65 -- "yes: already aborted" --> B65
  P65 -- "no" --> B66
  B66 -- "then" --> P67
  P67 -- "yes: live feed" --> B67
  P67 -- "no" --> N3
  B67 -- "then, add" --> P68
  N3 -- "then, add" --> P68
  P68 -- "yes: acknowledged" --> B68
  P68 -- "no" --> N4
  N3 -- "pump: Host frames" --> P71
  B68 -- "then" --> N5
  N4 -- "then, at the next ready" --> N5
  P71 -- "ready or change" --> N5
  P71 -- "no known kind" --> B71
  N5 -- "target stream ends or fails" --> P70
  N5 -- "follower leaves" --> N6
  N6 -- "then" --> P69
  P69 -- "yes: last follower" --> B69
  P69 -- "no" --> N7
  B69 -- "then" --> P70
  B71 -- "then" --> P70
  P70 -- "yes: already closed" --> B70
  P70 -- "no: first close" --> N8
  N8 -- "then" --> P72
  P72 -- "no: a newer close owns the key" --> B72
  P72 -- "yes" --> N9
```

## Invariants and traps

- The provider disposes its follower on every exit (`vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:108`), so abort, Host close and failure all unregister the subscription; the last follower's removal is what closes the target stream (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:150`).
- Each successful `stat` rebinds the follower's key (`vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:79`, `vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:103`), so a file that now resolves to a different absolute path is followed at the new path and frames for the old path stop matching, including an `absent` frame for the old path.
- The provider reads `signal.aborted` through a call (`vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:64`) on purpose: a direct read would be narrowed to `false` by the first check and every later guard would be dead (`vendor/dsh-harness/packages/api/workspace-files/src/client/provider.ts:62-63`).
- Queued notices are filtered when pulled, not when pushed (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:84-86`), so a change delivered before the first `stat`'s `bind` is judged against the path that `stat` returns; before binding every notice passes.
- A follower that ends still delivers what it already queued before its iterator returns (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:69-73`, `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:84-89`; test `vendor/dsh-harness/packages/api/workspace-files/tests/change-feed.client.spec.ts:244`).
- One target never has two Host streams: the next generation awaits the predecessor's dispose (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:202`, predecessor looked up at `vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:282`), while an independent target opens immediately (test `vendor/dsh-harness/packages/api/workspace-files/tests/change-feed.client.spec.ts:89`).
- A dispose that rejects is still a settled close (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:285`), so `settle()` never rejects and the promise a successor awaits never throws.
- A normal Host end is terminal for the target stream while a carrier loss reconnects: `ended` returns a plain `Error` (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:130`) and only a carrier error is retried (`vendor/dsh-harness/packages/api/gateway/src/client/remote-stream.ts:132`); a reopened generation's `ready` becomes a `refresh` (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:163`). cross: `packages/api/gateway`.
- The pump swallows every error (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:177`), so a thrown `assertNever` and a carrier failure take the same close path; nothing distinguishes them for a follower.
- The plugin's teardown releases the provider and then awaits `settle()` (`vendor/dsh-harness/packages/api/workspace-files/src/client/index.ts:31-32`), and `settle()` awaits only the closes registered when it is called (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:275`); the "no Host stream behind" claim at `vendor/dsh-harness/packages/api/workspace-files/src/client/index.ts:28-29` therefore depends on the resource registry's disposer aborting the open signals before `settle()` reads the map — the client spec's stub does (`vendor/dsh-harness/packages/api/workspace-files/tests/apply.client.spec.ts:26-33`). Not enforced in this directory.
- A notice is either a Host frame mapped to exactly `absent` or `changed` (`vendor/dsh-harness/packages/api/workspace-files/src/client/change-feed.ts:212`) or the Client-only `refresh` (`vendor/dsh-harness/packages/api/workspace-files/src/client/types.ts:50`); `refresh` is the only notice that re-stats at a held version (`B64`).

## Verify

```sh
cd vendor/dsh-harness && pnpm vitest run packages/api/workspace-files/tests/apply.client.spec.ts packages/api/workspace-files/tests/change-feed.client.spec.ts packages/api/workspace-files/tests/provider.client.spec.ts packages/api/workspace-files/tests/host-path.client.spec.ts
cd vendor/dsh-harness && pnpm vitest run packages/api/workspace-files/tests
```

The four client specs need no filesystem backend: they drive the Client half through a scripted Remote (`vendor/dsh-harness/packages/api/workspace-files/tests/fake-remote.client.ts:95`), which is the only way to gate a dispose or push an out-of-union frame. The whole-member run adds the real-backend suites the parent's Verify names.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.`

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `2` for `vendor/dsh-harness/packages/api/workspace-files`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/api/workspace-files/src/client`
<!-- study:end -->
