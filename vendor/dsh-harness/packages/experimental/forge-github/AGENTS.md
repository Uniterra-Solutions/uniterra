<!-- study:begin -->
## Scope

The GitHub Service Provider of the experimental forge registry: it makes `ctx.forge` answer GitHub and GitHub Enterprise questions by running the host's `gh` CLI. Read entry points return provider-neutral values (`ChangeRequestSnapshot`, `ForgeReviewData`, patch text, commit lists, viewed marks) or a coded `ForgeFailure`; write entry points send exactly one GraphQL mutation and answer `undefined` (applied), `{ code: 'failed' }` (GitHub refused, nothing changed), `unknown` (may have been applied), or `stale` (the head moved). Nothing here renders UI: each snapshot field that hides a control (`mergeReady`, `branchUpdates`, `canRequestReviews`, `canRerunChecks`, `viewerCanReview`) is a permission or GitHub-state decision the consumer reads.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply` | `ctx.plugin(ForgeGitHub, { hosts, ghCommand, timeoutMs, maxOutputBytes, maxReviewThreads, maxCommits, maxViewedFiles })`; registers at `vendor/dsh-harness/packages/experimental/forge-github/src/index.ts:59` | `vendor/dsh-harness/packages/experimental/forge-github/src/index.ts:46` |
| `repositoryFromRemote` | `ctx.forge.repositoryFromRemote(url)` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:96` |
| `changeRequestFromUrl` | `ctx.forge.changeRequestFromUrl(url)` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:102` |
| `changeRequestUrl`, `fileUrl` | pure URL builders on the provider | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:108` |
| `fetch` (poll) | `provider.fetch(refs, signal)` — batched by host | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:113` |
| `fetchChecks` | `provider.fetchChecks(ref, signal)` — complete check read | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:135` |
| `findByHead` | `provider.findByHead(repository, branch, signal)` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:148` |
| `readiness` | `provider.readiness(host, signal)` → `ready` / `unauthenticated` / `unavailable` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:343` |
| `submitReview` | `provider.submitReview(ref, request, signal)` — one REST review/comment | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:58` |
| `readReview` | `provider.readReview(ref, headSha, signal)` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:68` |
| `writeReview` | `provider.writeReview(ref, write, signal)` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:79` |
| `markReady` | `provider.markReady(ref, signal)` — `gh pr ready` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:164` |
| `merge` | `provider.merge(ref, request, signal)` — REST merge with `sha=` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:177` |
| `diff` | `provider.diff(ref, headSha, signal, base?)` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:198` |
| `fileText` | `provider.fileText(ref, commit, path, signal)` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:234` |
| `commits` | `provider.commits(ref, signal)` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:246` |
| `compare` | `provider.compare(ref, base, head, signal)` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:254` |
| `viewedFiles`, `setViewed` | `provider.viewedFiles(ref, headSha, signal)` / `provider.setViewed(ref, request, signal)` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:261` |
| `rerunChecks` | `provider.rerunChecks(ref, request, signal)` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:280` |
| `requestReviews`, `reviewerCandidates` | `provider.requestReviews(...)` / `provider.reviewerCandidates(ref, query, signal)` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:316` |
| `updateBranch` | `provider.updateBranch(ref, { method, headSha }, signal)` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:332` |

The default result of every mutating entry point is `undefined` — `gh` exited 0, nothing to report (`vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:401`); the rows below are the deviations. The default result of every reading entry point is `unavailable` (B07).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | host not served | reads resolve `{ code: 'unavailable', message: 'forge-github: host "x" is not configured' }`, actions `{ code: 'failed' }`; no `gh` runs | `return this.hosts.has(host.toLowerCase()) ? undefined : {` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:419` | `fetch` for `ghe.corp.example` with the default config | default for unlisted hosts; config `hosts` defaults to `github.com` only (`vendor/dsh-harness/packages/experimental/forge-github/src/index.ts:36`), so Enterprise hosts must be configured |
| `B02` | misconfigured load | `ctx.plugin` rejects and no provider is registered; message names the key | `!Number.isSafeInteger(resolved.timeoutMs) \|\| resolved.timeoutMs <= 0 \|\| resolved.timeoutMs > MAX_TIMER_DELAY_MS` | `vendor/dsh-harness/packages/experimental/forge-github/src/index.ts:53` | `{ timeoutMs: 0 }`, `{ hosts: ['https://github.com'] }` | fails loud at load, not on first call; the same guard chain also rejects an empty `ghCommand` (line 48), empty `hosts` (49), a bad host name (51) and non-positive size limits (57) in this file |
| `B03` | URL outside the provider | `repositoryFromRemote` and `changeRequestFromUrl` return `undefined` | `if (location === undefined \|\| !this.hosts.has(location.host)) return undefined` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:98` | `https://gitlab.com/o/n.git`, or `git@github.com:o/n.git` with `hosts: ['ghe.corp.example']` | default of both URL entry points |
| `B04` | head lookup on the default branch | `[]` — no change request is claimed for that branch | `if (found.defaultBranchRef?.name === branch) return []` | `vendor/dsh-harness/packages/experimental/forge-github/src/graphql.ts:462` | `findByHead(repo, 'main', …)` | fork PRs also filtered out at `:463` |
| `B05` | authentication diagnostic | read resolves `{ code: 'unauthenticated', message }` | `if (AUTHENTICATION.test(output.stderr)) return { code: 'unauthenticated', message }` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:372` | `gh` not signed in: stderr mentions `gh auth login` | `AUTHENTICATION` regex at `:27` |
| `B06` | over GitHub's own limits | read resolves `{ code: 'too-large', message }` | `if (status === NOT_ACCEPTABLE \|\| TOO_LARGE.test(output.stderr) \|\| TOO_LARGE.test(output.stdout)) return { code: 'too-large', message }` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:373` | `fileText` of a file over the contents API limit: HTTP 406 or `too_large` | `NOT_ACCEPTABLE = '406'` (`:39`), `TOO_LARGE` (`:36`) |
| `B07` | default read failure | `{ code: 'not-found' }` for a missing pull request, else `{ code: 'unavailable' }` | `return { code: status === '404' \|\| /could not resolve to a pullrequest/i.test(output.stderr) ? 'not-found' : 'unavailable', message }` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:374` | `diff` for a deleted pull request number | default |
| `B08` | deadline exceeded | resolve `{ code: 'unavailable', message: 'gh api timed out after <timeoutMs>ms' }`; process killed | `if (result.timedOut) throw new GhTimeoutError(` | `vendor/dsh-harness/packages/experimental/forge-github/src/gh.ts:65` | `timeoutMs: 1` against a slow GitHub | config `timeoutMs=30_000` (`index.ts:37`); mapped at `provider.ts:366` |
| `B09` | mutation outcome | `failed` when every GraphQL error type is a refusal, `unknown` when GitHub did not confirm — the caller must reconcile | `const refused = errors.data.errors.every(error => error.type !== undefined && REFUSALS.has(error.type))` | `vendor/dsh-harness/packages/experimental/forge-github/src/mutation.ts:67` | `markFileAsViewed` answered by GitHub's "Something went wrong … may be the result of a timeout" | `REFUSALS` at `:14`; HTTP fallback at `:72`; never retried |
| `B10` | review write after a push | `{ ok: false, code: 'stale' }`, no mutation sent | `if (pull.headRefOid.toLowerCase() !== write.headSha.toLowerCase()) {` | `vendor/dsh-harness/packages/experimental/forge-github/src/review-writes.ts:111` | `writeReview` reply whose `headSha` a new commit replaced | the check read is at `:104` |
| `B11` | reply under a pending review | `{ ok: false, code: 'failed', message: 'GitHub adds a reply to the pending review while one exists; submit or discard it first' }`, no mutation | `if (!write.pending && pending !== null) {` | `vendor/dsh-harness/packages/experimental/forge-github/src/review-writes.ts:134` | `{ kind: 'reply', pending: false }` while the viewer has a draft review | GitHub folds such replies into the review |
| `B12` | merge refused with 409 | `{ code: 'stale' }` | `if (status === '409') return { code: 'stale', message }` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:403` | `merge` with a `headSha` a new commit superseded | REST `sha=` precondition (`:184`) |
| `B13` | diff head moved | `{ code: 'stale', message: 'the pull request head moved from X to Y' }` | `if (commits.head.toLowerCase() !== headSha.toLowerCase()) {` | `vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:222` | `diff` after a push, before the compare finishes | speculative early comparison aborted at `:211` |
| `B14` | older `gh`, escape sequences | the patch is returned: the read is repeated without `--allow-escape-sequences` | `if (typeof patch === 'string' \|\| !patch.message.startsWith(UNKNOWN_ALLOW_ESCAPES)) return patch` | `vendor/dsh-harness/packages/experimental/forge-github/src/compare.ts:41` | `gh` 2.90 diffing a file that contains ESC | `ALLOW_ESCAPES` at `:10`, rejection text at `:13` |
| `B15` | snapshot merge gate | `mergeReady: false` (and `mergeMethods: []` without repository settings), so the consumer hides merge | `mergeReady: settings !== undefined && MERGERS.has(settings.viewerPermission ?? '') && node.state === 'OPEN' && !node.isDraft` | `vendor/dsh-harness/packages/experimental/forge-github/src/graphql.ts:536` | a viewer with read permission on a clean open, non-draft pull request | line continues `&& MERGEABLE_NOW.has(node.mergeStateStatus)` (`:537`); `MERGERS` `:252` |

Excluded from this table (real branches, observable, but over the 15-row cap): nothing left to rerun → `failed` with one of two messages, `runs.length === 0` (`vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:300`); non-advancing pagination → `unavailable` (`threads.ts:191`, `commits.ts:98`, `viewed.ts:100`); review-read byte budget → `truncated: true` (`threads.ts:216`); complete check read over budget → `too-large` for every ref of the batch (`provider.ts:453`); `branchUpdates` emptied, `canRequestReviews`, `canRerunChecks` (`graphql.ts:543`, `:549`, `:553`); reviewer-candidate author exclusion and 20 cap (`overview.ts:192`, `:196`); empty reviewer list and malformed team name → `failed` (`overview.ts:81`, `:87`); `maxBuffer` exceeded → `too-large` (`gh.ts:66`). Excluded as unobservable: `attempt()`'s `GhUnavailableError` pass-through (`provider.ts:409`) — its outcomes are B01/B08/B09.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(ForgeGitHub, config) — vendor/dsh-harness/packages/experimental/forge-github/src/index.ts:46"])
  P1{"resolved.timeoutMs > MAX_TIMER_DELAY_MS<br/>vendor/dsh-harness/packages/experimental/forge-github/src/index.ts:53"}
  B02["B02 config rejected at load — plugin rejects"]
  REG(["provider registered on ctx.forge"])
  E2(["any GitHubProvider method — vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:54"])
  E3(["repositoryFromRemote / changeRequestFromUrl — vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:96"])
  P3{"location === undefined<br/>vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:98"}
  B03["B03 unserved or unparsable URL — undefined"]
  P2{"this.hosts.has(host.toLowerCase())<br/>vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:419"}
  B01["B01 host unconfigured — code 'unavailable'"]
  P4{"result.timedOut<br/>vendor/dsh-harness/packages/experimental/forge-github/src/gh.ts:65"}
  B08["B08 deadline — code 'unavailable'"]
  P5{"output.exitCode === 0<br/>vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:370"}
  OK(["stdout returned to the caller"])
  P6{"AUTHENTICATION.test(output.stderr)<br/>vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:372"}
  B05["B05 auth diagnostic — code 'unauthenticated'"]
  P7{"status === NOT_ACCEPTABLE<br/>vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:373"}
  B06["B06 406 or too_large — code 'too-large'"]
  B07["B07 default read failure — 404 'not-found', else 'unavailable'"]
  M1{"REFUSALS.has(error.type)<br/>vendor/dsh-harness/packages/experimental/forge-github/src/mutation.ts:67"}
  B09["B09 refused 'failed', unconfirmed 'unknown'"]
  UNK(["code 'unknown' — reconcile on GitHub"])
  W1{"pull.headRefOid !== write.headSha<br/>vendor/dsh-harness/packages/experimental/forge-github/src/review-writes.ts:111"}
  B10["B10 review write — stale, no mutation"]
  W2{"!write.pending && pending !== null<br/>vendor/dsh-harness/packages/experimental/forge-github/src/review-writes.ts:134"}
  B11["B11 reply under a pending review — failed, no mutation"]
  SENT(["one mutation sent, never retried"])
  A1{"status === '409'<br/>vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:403"}
  B12["B12 merge refused — stale"]
  F2(["code 'failed'"])
  D1{"commits.head !== headSha<br/>vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:222"}
  B13["B13 diff head moved — stale"]
  CMP(["compare from the recorded base"])
  C1{"patch.message.startsWith(UNKNOWN_ALLOW_ESCAPES)<br/>vendor/dsh-harness/packages/experimental/forge-github/src/compare.ts:41"}
  B14["B14 gh older than 2.97 — patch read again"]
  CMP2(["patch returned"])
  H1{"found.defaultBranchRef?.name === branch<br/>vendor/dsh-harness/packages/experimental/forge-github/src/graphql.ts:462"}
  B04["B04 default branch — no pull requests"]
  PRS(["open non-fork pull requests"])
  G1{"MERGERS.has(settings.viewerPermission ?? '')<br/>vendor/dsh-harness/packages/experimental/forge-github/src/graphql.ts:536"}
  B15["B15 mergeReady false — merge hidden"]
  MR(["mergeReady from mergeStateStatus"])
  E1 --> P1
  P1 -- "yes" --> B02
  P1 -- "no" --> REG
  REG --> E2
  E3 --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P2
  E2 --> P2
  P2 -- "no" --> B01
  P2 -- "yes" --> P4
  P4 -- "yes" --> B08
  P4 -- "no" --> P5
  P5 -- "yes" --> OK
  P5 -- "no" --> P6
  P6 -- "yes" --> B05
  P6 -- "no" --> P7
  P7 -- "yes" --> B06
  P7 -- "no" --> B07
  E2 --> M1
  M1 -- "yes" --> B09
  M1 -- "no" --> UNK
  E2 --> W1
  W1 -- "yes" --> B10
  W1 -- "no" --> W2
  W2 -- "yes" --> B11
  W2 -- "no" --> SENT
  E2 --> A1
  A1 -- "yes" --> B12
  A1 -- "no" --> F2
  E2 --> D1
  D1 -- "yes" --> B13
  D1 -- "no" --> CMP
  E2 --> C1
  C1 -- "yes" --> B14
  C1 -- "no" --> CMP2
  E2 --> H1
  H1 -- "yes" --> B04
  H1 -- "no" --> PRS
  E2 --> G1
  G1 -- "no" --> B15
  G1 -- "yes" --> MR
```

## Invariants and traps

- Host identity is lowercased twice — at construction (`vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:93`) and at every check (`:419`) — so `GitHub.com` in `hosts` matches, but a configured port must match the URL's port exactly.
- No write is ever retried: one mutation, one recorded outcome (`vendor/dsh-harness/packages/experimental/forge-github/src/mutation.ts:51`); `unknown` exists precisely so the caller checks GitHub instead of replaying. `submitGitHubReview` never flips to `unknown` for a `GhUnavailableError` (`review.ts:56`).
- Every mutating path re-reads the head immediately before writing — `review-writes.ts:111`, `pull-request-node.ts:38`, `review.ts:41`, `provider.ts:287` — because GitHub offers no atomic head precondition on these endpoints. A push in the window still leaves an outdated review or a mark on the new head.
- URL builders trust, requests validate: `changeRequestUrl` and `fileUrl` interpolate `host/owner/name` unchecked (`vendor/dsh-harness/packages/experimental/forge-github/src/provider.ts:108`, `:338`), while every API path calls `checkedRepository` first (`urls.ts:39`) and throws `forge-github: invalid repository …`. A hand-built ref therefore yields a URL and then throws.
- `fetch` isolates failures per ref and per host: a bad host is recorded for its own refs and the other hosts still run (`provider.ts:120`, `:129`); `fetchChecks` converts a throw into a failure only when the signal is not aborted (`:142`).
- Byte budgets count UTF-8 bytes of raw stdout, not characters (`provider.ts:434`, `threads.ts:158`); the complete check read shares one budget across the first page and every continuation page (`provider.ts:436`).
- A pending reply with no pending review first starts an empty review, and that empty review stays when the reply then fails (`review-writes.ts:122`). Two mutations, one visible artefact.
- The speculative early comparison in `diff` is observed at `provider.ts:209` and discarded in `finally` (`:229`); removing the observation creates unhandled rejections on every stale head.
- `readViewed` keys by `Map` and builds the result with `Object.fromEntries` so a `__proto__` path survives (`viewed.ts:74`, `:98`).
- A resolved thread reports its capability under a different field: `viewerCanResolve` is replaced by `viewerCanUnresolve` (`threads.ts:242`), so a consumer reading only `viewerCanResolve` disables unresolved-thread controls.
- Closed unions end in `assertNever` (`review-writes.ts:164`, `:179`): a new `ForgeReviewWrite.kind` throws at the switch instead of silently sending nothing.
- The plugin registers through `ctx.forge.register` inside `apply` (`index.ts:59`), so disposal removes the provider — a provider held outside the fiber survives `fiber.dispose()` and serves stale hosts.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/experimental/forge-github/tests/plugin.spec.ts   # registration, config rejection, disposal
pnpm vitest run packages/experimental/forge-github/tests                  # provider, review, threads, viewed, urls suites
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/` holds translated README strings only, and `tests/` is the package's own suite.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/forge-github`
<!-- study:end -->
