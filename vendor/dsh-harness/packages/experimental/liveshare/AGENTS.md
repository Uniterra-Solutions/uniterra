# @deepseek-ai/dsh-experimental-liveshare

<!-- study:begin -->
## Scope

An opt-in owner-side bundle that publishes a running Session through a separate Relay, and serves the browsers that open the share link. Callers get three surfaces: an owner page carries the share-management Remote and the Session-header Share action; a Relay forwards unread viewer requests to the owner host, which answers each one under a `share-viewer` remote-access policy (read, prompt, fork, page assets); and a viewer page mounts a reduced client face that can read the shared Session, drive its loop, and run a forked child under a per-request ceiling. Nothing here is in a shipped profile: `cordis.patch.yml` inserts the bundle and every decision fails closed when its address, credential, or access layer is missing.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis host plugin `liveshare-share-host` | `apply(ctx, Config)` from a `cordis.patch.yml` insert | `vendor/dsh-harness/packages/experimental/liveshare/src/host/share-host.ts:130` |
| `liveshareShares` Typert Remote (owner page) | `shares.create(...)`, `.list()`, `.stop(...)`, `.updatePermissions(...)` | `vendor/dsh-harness/packages/experimental/liveshare/src/host/share-remote.ts:44` |
| Owner HTTP `POST /api/liveshare.ownerCredential`, `/ownerLoginStart`, `/ownerLoginRedeem`, `/ownerLoginCancel` | owner sign-in posts from the Web shell | `vendor/dsh-harness/packages/experimental/liveshare/src/host/owner-http-routes.ts:139` |
| Viewer channel `ViewerRequest` (`op`: `call`, `stream-open`, `stream-next`, `stream-cancel`, `asset`) | Relay forwards one JSON request, owner returns `{status, body}` | `vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-dispatch.ts:113` |
| Client browser plugin `apply` | Web client mounts the package; the page global picks the face | `vendor/dsh-harness/packages/experimental/liveshare/src/client/index.ts:66` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | host with no saved Relay address | host mounts and keeps serving the sharing surfaces plus expiry cancels, but contacts no Relay; shares stay unconnected until an address is saved | `effectiveRelay !== undefined` | `vendor/dsh-harness/packages/experimental/liveshare/src/host/share-host.ts:528` | owner state file with no `relayUrl` and no saved credential | default of the host bundle; `apply` still returns a working disposer |
| `B02` | create refused without an address | `liveshareShares/create` throws `RemoteError` code `liveshareShares/relay-url-required`; no share stored | `relayAddress === undefined` | `vendor/dsh-harness/packages/experimental/liveshare/src/host/owner-share-operations.ts:300` | `shares.create({ sessionId: 's1' })` on a fresh host | same cause as `B01`; keeps a dead link out of the manager |
| `B03` | create defaults | new share is `view` tier with forking off and no deadline; `ttlMinutes` is accepted only as an integer `1..MAX_SHARE_TTL_MINUTES` (7 days) | `request.sessionMode ?? 'view'` and `request.allowsFork === true` | `vendor/dsh-harness/packages/experimental/liveshare/src/host/owner-share-operations.ts:326` | `create({ sessionId: 's1' })` — no `sessionMode`, no `allowsFork` | default path of the Remote; ceiling constant at `:43`, bounds check at `:318` |
| `B04` | owner sign-in completion refused | `{ ok: false, code: 'owner-login-mismatch' }` when the Relay, host instance, or origin changed; `'owner-login-expired'` otherwise | `refusal === 'origin-mismatch' \|\| refusal === 'relay-changed' \|\| refusal === 'instance-changed'` | `vendor/dsh-harness/packages/experimental/liveshare/src/host/owner-http-routes.ts:68` | owner changes the Relay address while a login tab is mid-flight | routes at `:139`, `:183`, `:225`, `:273` |
| `B05` | viewer page versus owner page | viewer page mounts six viewer plugins and no owner Remote; owner page mounts the `liveshareShares` Remote and the header Share action | `(globalThis as Record<string, unknown>)[LIVESHARE_VIEWER_GLOBAL] !== undefined` | `vendor/dsh-harness/packages/experimental/liveshare/src/client/index.ts:54` | page served by the Relay with `__DSH_LIVESHARE_VIEWER__` installed | default is the owner page (global absent); readers also see an unknown tier as `view` (`src/client/viewer-capabilities.ts:123`) |
| `B06` | share stops serving the reader | one refusal reason, checked in page order: `share-not-found`, `share-stopped`, `share-expired`, then `viewer-not-authorized`; nothing is read from the owner gateway | `if (share === undefined) return { refusal: 'share-not-found' }` | `vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-access-policy.ts:291` | share deleted while a viewer page is polling a stream | chain at `:292`–`:294`; the same order is reused before every await |
| `B07` | source prompt refused | `403 source-write-unavailable`; neither tier drives the share's own Session without a usable confined layer | `mode === undefined \|\| !confined` | `vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-access-policy.ts:313` | restarted host whose source Session has no layer installed yet | turned into the 403 body at `src/host/viewer-dispatch.ts:223` and `:250` |
| `B08` | fork refused | policy denies `session/fork` with reason `fork-not-permitted`; no child created | `share.allowsFork ? undefined : 'fork-not-permitted'` | `vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-access-policy.ts:469` | share created without `allowsFork` (the default, see `B03`) | fork is its own switch, independent of tier; second binding for the reader's own children at `:490` |
| `B09` | ordinary read forwarded | the owner gateway's answer and status are passed through unchanged; lineage and the branch annotation are added for `session/page` and `session/list` | `{the absence of the fork and prompt/cancel predicates}` | `vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-dispatch.ts:350` | `session/page` call for a visible Session | default of the viewer channel; the excluded predicates are at `:333`, `:334`, `:340`, and the pre-dispatch refusal at `:348` |
| `B10` | child prompt refused | `403` with `fork-ceiling-uninstalled`, `fork-unknown-child`, `fork-viewer-mismatch`, or `fork-source-revoked`; the child is not prompted | `if (!this.enforced.has(childSessionId))` | `vendor/dsh-harness/packages/experimental/liveshare/src/host/fork-registry.ts:303` | viewer prompts a cold fork before this host installed its ceiling | decision order at `:292`, `:295`, `:298`; 403 body at `src/host/viewer-dispatch.ts:300` |

## Selection paths

```mermaid
flowchart TD
  E5(["browser plugin apply<br/>vendor/dsh-harness/packages/experimental/liveshare/src/client/index.ts:66"])
  P5{"(globalThis as Record<string, unknown>)[LIVESHARE_VIEWER_GLOBAL] !== undefined<br/>vendor/dsh-harness/packages/experimental/liveshare/src/client/index.ts:54"}
  B05["B05 viewer plugins, else owner Remote + Share action"]
  E1(["host bundle apply<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/share-host.ts:130"])
  P1{"effectiveRelay !== undefined<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/share-host.ts:528"}
  B01["B01 no Relay contact: shares served locally only"]
  E2(["liveshareShares.create<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/share-remote.ts:59"])
  P2{"relayAddress === undefined<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/owner-share-operations.ts:300"}
  B02["B02 RemoteError liveshareShares/relay-url-required"]
  B03["B03 view tier, fork off, no expiry: request.sessionMode ?? 'view'<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/owner-share-operations.ts:326"]
  E3(["POST /api/liveshare.ownerLoginRedeem<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/owner-http-routes.ts:225"])
  P4{"refusal === 'origin-mismatch' || refusal === 'relay-changed' || refusal === 'instance-changed'<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/owner-http-routes.ts:68"}
  B04["B04 owner-login-mismatch or owner-login-expired"]
  E5 --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> E1
  E1 --> P1
  P1 -- "yes" --> E2
  P1 -- "no" --> B01
  E2 --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> B03
  E3 --> P4
  P4 -- "any refusal" --> B04
```

```mermaid
flowchart TD
  E4(["viewer request op=call / stream-open / stream-next / stream-cancel / asset<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-dispatch.ts:113"])
  P6{"share === undefined (then stopped, expired, not admitted)<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-access-policy.ts:291"}
  B06["B06 share-not-found / share-stopped / share-expired / viewer-not-authorized"]
  P9{"endpoint === 'session/prompt' || endpoint === 'session/cancel'<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-dispatch.ts:334"}
  P7{"endpoint === 'session/fork'<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-dispatch.ts:333"}
  P8{"share.allowsFork ? undefined : 'fork-not-permitted'<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-access-policy.ts:469"}
  B08["B08 fork-not-permitted"]
  OK1(["fork orchestration continues"])
  P12{"requested !== undefined && sources.includes(requested)<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-dispatch.ts:340"}
  P13{"mode === undefined || !confined<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-access-policy.ts:313"}
  B07["B07 403 source-write-unavailable"]
  OK2(["source prompt under the confined layer"])
  P14{"if (!this.enforced.has(childSessionId))<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/fork-registry.ts:303"}
  B10["B10 403 fork-ceiling-uninstalled / fork-unknown-child / fork-viewer-mismatch / fork-source-revoked"]
  OK3(["child prompt dispatched"])
  P10{"const refused = lifecycle.shareRefusal(shareId, actor)<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-dispatch.ts:348"}
  B09["B09 ordinary read forwarded (default): no fork or prompt/cancel endpoint matched<br/>vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-dispatch.ts:350"]
  E4 --> P6
  P6 -- "refused" --> B06
  P6 -- "serving" --> P9
  P9 -- "yes" --> P12
  P12 -- "source Session" --> P13
  P13 -- "yes" --> B07
  P13 -- "no" --> OK2
  P12 -- "viewer's child" --> P14
  P14 -- "yes" --> B10
  P14 -- "no" --> OK3
  P9 -- "no" --> P7
  P7 -- "yes" --> P8
  P8 -- "no" --> B08
  P8 -- "yes" --> OK1
  P7 -- "no" --> P10
  P10 -- "refused" --> B06
  P10 -- "clear" --> B09
```

## Invariants and traps

- The share policy's action whitelist has one source: the `reader-*` entries of `VIEWER_ENDPOINT_CLASSES` are derived into `POLICY_DECIDED_ACTIONS`, and a load-time assertion fails loudly if the roles and the table drift — `vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-access-policy.ts:219`, `vendor/dsh-harness/packages/experimental/liveshare/src/endpoint-classification.ts:294`.
- An execution this host cannot attribute to an Agent is treated as viewer-started, not owner-started: `if (typeof id !== 'string') return true` — `vendor/dsh-harness/packages/experimental/liveshare/src/host/share-host.ts:310`.
- The first admitted step of a turn fixes whether that turn is confined, and a later viewer step can only narrow an owner turn, never widen one: `if (!current.confined && viewerStarted) current.confined = true` — `vendor/dsh-harness/packages/experimental/liveshare/src/host/share-host.ts:331`. The answer lives in memory only, never in the Session log.
- Every share-level decision is re-read after each await: preparation (`vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-dispatch.ts:220`), dispatch (`:247`), and the source write path's second confinement read (`:249`). A grant that ends mid-flight is refused, not reported after the request ran.
- A stream id belongs to the identity that opened it: a poll from another identity is refused read-only rather than served — `vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-dispatch.ts:464` and `:388`.
- Read budgets form an ordering (owner hold `10_000`, Relay below it, page `25_000`); inverting it turns a healthy read into `signal timed out` in the page — `vendor/dsh-harness/packages/experimental/liveshare/src/read-budgets.ts:16`, `:49`, with the batch window at `:34` and cap `64` at `:26`.
- A child's ceiling is per child, not per host: a sibling's successful install must not open this child's prompt gate — `if (!this.enforced.has(childSessionId))` at `vendor/dsh-harness/packages/experimental/liveshare/src/host/fork-registry.ts:303`.
- The client never upgrades on an unreadable answer: an unknown `sessionMode` and an absent one both hold `view` — `vendor/dsh-harness/packages/experimental/liveshare/src/client/viewer-capabilities.ts:123`, `:126`.
- Two viewer pages that number a stream identically collide silently: the older stream is replaced and only a warning names it — not enforced, observed at `vendor/dsh-harness/packages/experimental/liveshare/src/host/viewer-dispatch.ts:381`.

## Verify

```
cd vendor/dsh-harness
pnpm run test -- packages/experimental/liveshare
pnpm run typecheck
```

Per-row citation check, from the project root (`sed -n '{n}p' {file}`): `vendor/dsh-harness/packages/experimental/liveshare/src/host/share-host.ts:528`, `owner-share-operations.ts:300`, `:326`, `owner-http-routes.ts:68`, `src/client/index.ts:54`, `viewer-access-policy.ts:291`, `:313`, `:469`, `viewer-dispatch.ts:350`, `fork-registry.ts:303`.

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/experimental/liveshare/src/client/` | own browser compiler face (`tsconfig.client.json`) and its own plugin entry, `src/client/index.ts:66` | 2 |
| `vendor/dsh-harness/packages/experimental/liveshare/src/owner-gateway/` | own long-running owner-side worker process, packaged separately (`lib/owner-gateway/cli.js`), with its own heartbeat, retry backoff, and IPC RPC | 2 |

`src/host/` stays in this file: it owns the policy, dispatch, and persistence decisions recorded above.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/liveshare`
<!-- study:end -->
