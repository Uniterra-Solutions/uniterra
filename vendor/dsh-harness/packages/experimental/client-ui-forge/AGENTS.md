# @deepseek-ai/dsh-experimental-client-ui-forge

<!-- study:begin -->
## Scope

The forge panel of the GUI: a Host Remote service named `forgePanel` (32 `@Remote` methods, two of them streams) plus the Client plugin that mounts it. A caller of the Remote gets, for one Session, live panel state (checkout, recognized code host, sign-in readiness, bound change requests, worktree facts), the local Git diff of a scope, the change request diff and review threads as the code host computes them with typed failures, the write actions (merge, ready, review, viewed marks, rerun), and a worktree branch created and checked out before the Session's first message runs. A caller of the Client gets the sidebar forge tab, the changes view, the header button, the New Session worktree option, the creation/removal card, Session-list glyphs, and the toasts. The package owns decisions about *what to read, what to reuse, and what to refuse*; Git mechanics live in `vendor/dsh-harness/packages/experimental/client-ui-forge/src/git.ts` and `vendor/dsh-harness/packages/experimental/client-ui-forge/src/local-diff.ts`, and the code-host conversation lives in `@deepseek-ai/dsh-experimental-forge` (peer dependency).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host Remote stream `forgePanel.follow` | `ctx.remote.forgePanel.follow(sessionId, signal)` | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:180` |
| Host Remote stream `forgePanel.changeRequestStates` | `ctx.remote.forgePanel.changeRequestStates(signal)` | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:197` |
| Host Remote local reads `localDiff` / `localCommits` / `localText` | `ctx.remote.forgePanel.localDiff(sessionId, scope, signal)` | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:300` |
| Host Remote code-host reads `changeRequestDiff` / `changeRequestReview` / `changeRequestChecks` / `changeRequestText` | `ctx.remote.forgePanel.changeRequestDiff(sessionId, url, commits, signal)` | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:412` |
| Host Remote url-keyed actions `merge` / `dismiss` / `markReady` / `setFileViewed` / `submitReview` / `changeRequestReviewWrite` / `rerunChecks` / `requestReviews` / `updateBranch` | `ctx.remote.forgePanel.merge(sessionId, url, method, headSha)` | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:628` |
| Host Remote worktree requests `requestWorktree` / `cancelWorktree` / `stopCreation` / `retryWorktree` / `restoreWorktree` / `continueInProject` / `worktreeCleanup` | `ctx.remote.forgePanel.requestWorktree(sessionId, from)` | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:728` |
| Client plugin `mountForgePanel` (the `./client` export) | `mountForgePanel(ctx, contribution)` | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/client/mount.ts:425` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | panel stream | the follower gets the current panel state at once, then only states that differ from the one it already holds; the stream ends when `signal` aborts or the panel stops | `this.current !== delivered` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/panel.ts:117`) | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/panel.ts:117` | open the forge tab on a Session whose panel already published | default for `follow`; deep-equal publications never reach a follower (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/panel.ts:235`) |
| `B02` | Session-list states | frames carry the change request states of the Sessions the caller may read; with no `remoteAccess` service every listed Session is included | `access === undefined \|\| access.allows({ kind: 'session', id })` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:200`) | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:200` | a Guest streams `changeRequestStates` while another user's Session is listed | cross: `remoteAccess` owns `allows`; baseline frame built by `visible(allowed)` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/states.ts:297`) |
| `B03` | base of a local read | `base: null` uses the automatic fork point (the created worktree's base, else the code host default branch's merge base); a named base compares with that ref and refuses with `forgePanel/base-missing` | `base === null` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:328`) | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:328` | `localCommits(session, null, signal)` for the changes view's default base | default for `localCommits` and the `branch` scope of `localDiff` |
| `B04` | change request diff, whole request | returns files with their layer, `fileUrls`, and `localAhead`; the first read of a `[headSha, baseBranch]` version reads the host, a later read of the same version returns the kept patch without a host call | `read === undefined` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:426`) | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:426` | close and reopen the same change request tab at the same head | default: `commits` is null; config `maxCachedDiffBytes=16_777_216` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:86`) |
| `B05` | kept review threads | returns the threads kept at the same head commit and update time without a host read; `fresh`, an entry older than `reviewRefreshMs`, or one dropped by a review write forces a host read that replaces them | `kept !== undefined` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:540`) | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:540` | reopen the changes view 20 s after the first read at the same head | default for `changeRequestReview`; config `reviewRefreshMs=60_000` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:91`); age gate `vendor/dsh-harness/packages/experimental/client-ui-forge/src/review-cache.ts:46` |
| `B06` | moved head | `forgePanel/stale-head` instead of threads when the polled head is not the head whose threads the user saw | `update.snapshot.headSha !== headSha` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:533`) | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:533` | a commit lands while the diff is open, then the reviewer opens the threads | |
| `B07` | unbound URL | `forgePanel/not-bound` for every url-keyed read and action whose URL is not a visible binding of that Session that a provider serves | `entry?.ref == null` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:936`) | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:936` | call `merge` on a URL dismissed in another tab | default refusal of the url-keyed entry point |
| `B08` | requested worktree holds the message | the message entering the inbox waits, and its turn starts only after the branch and checkout exist | `state.request !== null && state.created === null && !state.locked` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:850`) | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:850` | tick New worktree, then send the first message | default for the worktree entry point; cross: the `forgeWorktree` projection owns `request`/`created`/`locked` |
| `B09` | worktree can no longer change | `forgePanel/session-started`; the request is not recorded, and the toggle maps it to its own toast | `state.locked \|\| state.created !== null` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:954`) | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:954` | tick New worktree after the first turn ran | creation-in-flight arm refuses with `forgePanel/session-busy` at `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:958`; toast map at `vendor/dsh-harness/packages/experimental/client-ui-forge/src/client/mount.ts:339` |
| `B10` | archive notice for a cleanup | a `failed` cleanup replaces the archive notice with the warning toast; `scheduled` reports success and later emits `workspace/archive-followup-failed` or `workspace/archive-followup-settled`; any other status keeps the ordinary notice | `status === 'failed'` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/client/mount.ts:89`) | `vendor/dsh-harness/packages/experimental/client-ui-forge/src/client/mount.ts:89` | archive a Session whose worktree cleanup fails | delegates to `vendor/dsh-harness/packages/experimental/client-ui-forge/src/client/`; cross: the worktree service owns `cleanupOf` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:211`) |

## Selection paths

```mermaid
flowchart TD
  E1(["forgePanel.follow(session, signal)"]) --> P1{"this.current !== delivered<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/panel.ts:117"}
  P1 -- "yes" --> B01["B01 panel stream"]
  P1 -- "no" --> N1(["follower waits for the next publication<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/panel.ts:122"])

  E2(["forgePanel.changeRequestStates(signal)"]) --> P2{"access === undefined \|\| access.allows({ kind: 'session', id })<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:200"}
  P2 -- "yes" --> B02["B02 Session-list states"]
  P2 -- "no" --> N2(["Session omitted from every frame<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/states.ts:198"])

  E3(["forgePanel.localDiff / localCommits / localText"]) --> P3{"base === null<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:328"}
  P3 -- "yes" --> B03["B03 base of a local read"]
  P3 -- "no" --> N3(["chosenForkPoint(base) refuses with forgePanel/base-missing<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:308"])

  E4(["forgePanel.changeRequestDiff(session, url, commits, signal)"]) --> P4a{"commits !== null<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:421"}
  P4a -- "yes" --> N4a(["commitsDiff: compare(parent, to), uncached, localAhead null<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:421"])
  P4a -- "no" --> P4{"read === undefined<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:426"}
  P4 -- "yes" --> B04["B04 change request diff, whole request"]
  P4 -- "no" --> N4(["kept patch returned, localAhead recomputed<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:425"])

  E5(["forgePanel.changeRequestReview(session, url, headSha, fresh, signal)"]) --> P6{"update.snapshot.headSha !== headSha<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:533"}
  P6 -- "yes" --> B06["B06 moved head"]
  P6 -- "no" --> P5{"kept !== undefined<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:540"}
  P5 -- "yes" --> B05["B05 kept review threads"]
  P5 -- "no" --> N5(["forge.readReview, then reviews.set<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:542"])

  E6(["forgePanel.merge / dismiss / markReady / setFileViewed / ..."]) --> P7{"entry?.ref == null<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:936"}
  P7 -- "yes" --> B07["B07 unbound URL"]
  P7 -- "no" --> N7(["action forwarded to ctx.forge<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:631"])

  E7(["forgePanel.requestWorktree(session, from, signal)"]) --> P9{"state.locked \|\| state.created !== null<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:954"}
  P9 -- "yes" --> B09["B09 worktree can no longer change"]
  P9 -- "no" --> P8{"state.request !== null && state.created === null && !state.locked<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:850"}
  P8 -- "yes" --> B08["B08 requested worktree holds the message"]
  P8 -- "no" --> N8(["no hold; the request is recorded and nothing is created yet<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:851"])

  E8(["mountForgePanel(ctx, contribution)"]) --> P10{"status === 'failed'<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/client/mount.ts:89"}
  P10 -- "yes" --> B10["B10 archive notice for a cleanup"]
  P10 -- "no" --> N10(["fallback notice, or the success notice for scheduled<br/>vendor/dsh-harness/packages/experimental/client-ui-forge/src/client/mount.ts:90"])
```

## Invariants and traps

- A URL-keyed read re-checks the binding after the awaited host call, so a binding dismissed mid-flight still fails with `forgePanel/not-bound` — enforced at `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:367`.
- A chosen-commit diff (`commits !== null`, `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:421`) never reads or writes the patch cache and reports `localAhead: null`; only the whole-change-request read is cached — `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:888`.
- In `patchAt` the patch's failure wins: a failed patch read aborts the `.gitattributes` read, and an attributes failure is raised only after the patch resolved, so the outcome never depends on which read finishes first — `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:911`–`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:914`.
- Every review write through the panel drops the kept threads for that change request in `finally`, including a write that threw, so the next read shows the host — `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:568`.
- Configuration is validated in the constructor and throws, so a bad value fails plugin load rather than the first request: empty `gitCommand` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:109`), timers above `MAX_TIMER_DELAY_MS` (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:112`), non-positive byte or count limits (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:117`), and a `worktreePrefix` that cannot start a Git branch name (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:119`).
- `worktrees` is read through `ctx.get` and is optional; every other member of `static inject` is required for the service to load — `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:73`, `vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:945`.
- The panel never reports the same state twice: `publish` drops deep-equal states and `follow` drops states a follower already holds, so a caller must not use the stream as a heartbeat — `vendor/dsh-harness/packages/experimental/client-ui-forge/src/panel.ts:235`, `vendor/dsh-harness/packages/experimental/client-ui-forge/src/panel.ts:117`.
- Not enforced: the stream contract "Intermediate states may be skipped when the reader is slower than the updates" (`vendor/dsh-harness/packages/experimental/client-ui-forge/src/index.ts:174`) rests on the single-slot `current` field, not on queueing.

## Verify

```
pnpm exec vitest run packages/experimental/client-ui-forge/tests/parse.host.spec.ts
pnpm exec vitest run packages/experimental/client-ui-forge
pnpm run typecheck
```

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/experimental/client-ui-forge/src/client/` | own bundle export (`./client`, `vendor/dsh-harness/packages/experimental/client-ui-forge/package.json:21`), own compiler face (`tsconfig.client.json`), own entry point `mountForgePanel`, and the whole React surface | 2 |

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/client-ui-forge`
<!-- study:end -->
