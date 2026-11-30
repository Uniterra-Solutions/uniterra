# liveshare-protocol

<!-- study:begin -->
## Scope

This package is the one copy of what the Liveshare owner bundle and the Relay must agree on: the IPC frames between the owner host and its gateway worker, the gateway frames the Relay forwards without reading, the viewer carrier script the Relay injects into the served page, and the provider-neutral identity triple with its canonical ACL key. Callers get *codecs that answer `undefined` instead of throwing* — a caller's win is knowing that a bad peer frame became a dropped frame rather than a broken socket, and which answer (400, 501, none) this build owes the peer. There is no mutable state, no registration, and no profile mounts it ([README.md](README.md), "When to use it"). The Relay never loads owner code, so this package is the only seam either side may depend on.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `parseGatewayFrame` | `parseGatewayFrame(text)` — gateway-to-Relay text | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:313` |
| exported fn `parseRelayFrame` | `parseRelayFrame(text)` — Relay-to-gateway text | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:358` |
| exported fn `unsupportedFrameRefusal` | `unsupportedFrameRefusal(text)` — the answer to send back, or `undefined` | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:381` |
| exported fn `parseTunnelWorkerCommand` | `parseTunnelWorkerCommand(value)` — host-to-worker IPC payload | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:440` |
| exported fn `parseTunnelWorkerEvent` | `parseTunnelWorkerEvent(value)` — worker-to-host IPC payload | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:479` |
| exported fn `normalizeIdentity` | `normalizeIdentity(identity, tenantFallback?)` | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/identity/keys.ts:53` |
| exported fn `installViewerCarrier` | `installViewerCarrier({ basePath, shareId, sessionId, readTimeoutMs })` in the page | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:43` |

Reviewed and excluded (not missed): `sendFrame` (one `readyState === SOCKET_OPEN` guard, `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:265`), `rawText` (three representations of one buffer, `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:274`), `viewerRequestFields` (log-only correlation fields, `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:200`), `identityKeyOf` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/identity/keys.ts:14`), `identityFromKey` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/identity/keys.ts:27`), `requireIdentityTenant` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/identity/keys.ts:68`), `viewerCarrierScript` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:302`), `VIEWER_STATE_REACH` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-states.ts:40`), `rejectedCommandShareId` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:424`), `parseShareAccessState` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:588`, but reached through B03 and B12), and the `LIVESHARE_PROTOCOL_VERSION` / `LIVESHARE_CAPABILITIES` constants — each has at most one caller-visible outcome and no configuration or cross-field interaction.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | gateway answer accepted | a `share-rpc-res` frame comes back with `id`, `status`, and `body` when the Relay sent one, so the caller can correlate and settle its request | `if (value.type === 'share-rpc-res')` and the status guard is false: `!Number.isSafeInteger(value.status) \|\| Number(value.status) < 100 \|\| Number(value.status) > 599` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:318`) | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:318` | `{"type":"share-rpc-res","id":7,"status":200,"body":{"ok":true}}` — `vendor/dsh-harness/packages/experimental/liveshare-protocol/tests/frames/v1/gateway-to-relay--share-rpc-res.json` | `body` is copied only when present (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:325`) |
| `B02` | gateway frame dropped | `parseGatewayFrame` returns `undefined`; the caller reads no frame and the socket is untouched | the absence of any arm above — non-JSON, non-record, `id` not a positive safe integer, another `type`, or a status outside 100–599 | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:328` | `vendor/dsh-harness/packages/experimental/liveshare-protocol/tests/frames/unknown/gateway-to-relay--status-out-of-range.json` | default; `frameEnvelope` drops a non-integer or `<= 0` id (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:289`) |
| `B03` | Relay authority snapshot accepted | `parseRelayFrame` returns the committed `share-access-state` without requiring an `id`, because authority is parsed before the envelope | `if (state !== undefined) return state` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:338`) | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:338` | `{"type":"share-access-state","version":3,"accessMode":"selected","allowedSubjectIds":["p:t:s"],"sessionMode":"view"}` | ordering is the branch: `parseShareAccessState` runs first, `frameEnvelope` second |
| `B04` | anonymous `share-rpc` refused | a forwarded viewer request without the Relay's asserted actor is dropped, so the owner never sees a request it cannot attribute | `if (!isShareRpcActor(frame.actor)) return undefined` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:346`) | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:346` | `vendor/dsh-harness/packages/experimental/liveshare-protocol/tests/frames/unknown/relay-to-gateway--share-rpc-without-actor.json` | actor needs non-empty `providerId`, `tenantId`, `subjectId` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:557`) |
| `B05` | `share-rpc-cancel` accepted | the caller gets `{ type: 'share-rpc-cancel', id }` and stops the in-flight request it owns | `if (frame.type === 'share-rpc-cancel') return { type: 'share-rpc-cancel', id }` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:349`) | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:349` | `vendor/dsh-harness/packages/experimental/liveshare-protocol/tests/frames/v1/relay-to-gateway--share-rpc-cancel.json` | carries no `body` and no actor |
| `B06` | Relay frame dropped | `parseRelayFrame` returns `undefined`; the gateway reads nothing and holds no state | the absence of any arm above — bad JSON, no usable envelope, a `share-rpc` without `body` or without actor, or an unknown `type` | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:350` | `vendor/dsh-harness/packages/experimental/liveshare-protocol/tests/frames/unknown/relay-to-gateway--future-frame-type.json` | default |
| `B07` | unknown frame answered `501` | the peer receives `{"type":"share-rpc-res","id":N,"status":501,"body":{"error":"unsupported-frame"}}` instead of waiting for a timeout, so a version mismatch reaches it as a fact | `if (typeof type !== 'string' \|\| type === '') return undefined` is false (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:405`) and the type is not an answer or cancel: `if (type === 'share-rpc-res' \|\| type === 'share-rpc-cancel') return undefined` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:404`) | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:405` | `vendor/dsh-harness/packages/experimental/liveshare-protocol/tests/frames/unknown/relay-to-gateway--future-frame-type.json` | `status: 501` at `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:411`; only a frame with a usable envelope is answerable at all |
| `B08` | refused request answered `400` | the peer receives `{"type":"share-rpc-res","id":N,"status":400,"body":{"error":"invalid-request"}}` — it sent a request this build read and rejected | `if (type === 'share-rpc')` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:394`) after `if (parseRelayValue(value) !== undefined) return undefined` did not fire (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:390`) | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:394` | `vendor/dsh-harness/packages/experimental/liveshare-protocol/tests/frames/unknown/relay-to-gateway--share-rpc-without-actor.json` | reaching B06 in `parseRelayFrame` while reaching B08 here is the point: the peer is told |
| `B09` | no refusal sent | `unsupportedFrameRefusal` returns `undefined` and the caller sends nothing, because there is no request to answer | `if (parseRelayValue(value) !== undefined) return undefined` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:390`) | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:390` | a well-formed `share-rpc-cancel` | default; also non-JSON (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:386`), no usable envelope (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:392`), and answer/cancel frames (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:404`) |
| `B10` | `add-share` defaults the transport | the parsed `TunnelShareSpec` reaches the worker with `connection.mode === 'relay'` even though the IPC payload omitted `connection`; the worker never branches on an absent transport | `isRegistrationToken(value.registrationToken) && isTunnelShareSpec(value.share)` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:450`), then `connection` absent reads as `{ mode: 'relay' }` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:454`) | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:454` | `vendor/dsh-harness/packages/experimental/liveshare-protocol/tests/frames/v1/host-to-worker--add-share-minimal.json` | config default: `connection?: ShareConnection` absent means relay (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:56`) |
| `B11` | IPC command dropped | `parseTunnelWorkerCommand` returns `undefined` and the host's command is silently lost — an interactive share then fails after its own wait | the absence of any arm above: `value.type` is not `shutdown`, `remove-share`, `add-share`, or `share-rpc-response`, or that arm's fields failed validation | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:470` | `vendor/dsh-harness/packages/experimental/liveshare-protocol/tests/frames/unknown/host-to-worker--future-command.json` | default; `rejectedCommandShareId` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:424`) exists so the worker can name the share in its `share-error` reply instead |
| `B12` | worker authority event accepted | the host receives the committed `share-access-state` *plus* `registrationToken` and `shareId`, so it can route authority to the right share | `state !== undefined && isTunnelRegistrationIdentity(value)` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:493`) | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:493` | `{"type":"share-access-state","version":1,"accessMode":"open","allowedSubjectIds":[],"sessionMode":"write","registrationToken":"3f2a...","shareId":"s1"}` | both halves are mandatory: authority alone loses its share |
| `B13` | tenant placeholder filled | the caller gets the same triple back with `tenantId` replaced by `tenantFallback` (default `'default'`) when the provider issued none; `undefined` when the provider, subject, or fallback is empty | `if (identity.tenantId !== '') return identity` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/identity/keys.ts:58`) and `if (tenantFallback === '') return undefined` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/identity/keys.ts:59`) | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/identity/keys.ts:58` | `normalizeIdentity({ providerId: 'mock', tenantId: '', subjectId: 'alice', displayName: 'Alice' })` → `tenantId: 'default'` | default `tenantFallback: string = IDENTITY_TENANT_PLACEHOLDER` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/identity/keys.ts:55`); `cross:` the Relay's adapters own the placeholder |
| `B14` | carrier loss marked retryable | the caller's promise rejects with `dshRemoteStreamFailure = { kind: 'carrier' }`, which a supervisor re-opens instead of reporting | `answer.status !== 401 && answer.status !== 403` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:111`) and `carrierStatus.has(answer.status) \|\| (code !== undefined && carrierCodes.has(code))` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:112`) | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:112` | the Relay answers `502` | sets and statuses: `carrierStatus = new Set([408, 429, 502, 503, 504])` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:45`), `carrierCodes = new Set(['stream-not-found', 'gateway/cancelled'])` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:49`) |
| `B15` | owner refusal marked terminal | the caller's promise rejects with `.name = code` and `dshRemoteStreamFailure = { kind: 'remote', code, details: { status } }`, which is reported once and never re-opened | the 401/403 arm `answer.status !== 401 && answer.status !== 403` is false (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:111`), or any code `if (carrierCodes.has(code)) return carrier(message)` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:122`) falls through | `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:115` | `{"failure":{"code":"remote-access/denied"}}` | default; a refused open throws before any poll, so a terminal code is never re-opened forever (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:265`) |

## Selection paths

```mermaid
flowchart TD
  GW(["parseGatewayFrame(text)"])
  RELAY(["parseRelayFrame(text)"])
  REF(["unsupportedFrameRefusal(text)"])
  CMD(["parseTunnelWorkerCommand(value)"])
  EVT(["parseTunnelWorkerEvent(value)"])

  GW --> G1{"`value.type === 'share-rpc-res'`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:317"}
  G1 -- "yes" --> G2{"`!Number.isSafeInteger(value.status) || Number(value.status) < 100 || Number(value.status) > 599`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:318"}
  G1 -- "no" --> B02
  G2 -- "false" --> B01["B01 gateway answer accepted"]
  G2 -- "true" --> B02["B02 gateway frame dropped"]

  RELAY --> R1{"`if (state !== undefined) return state`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:338"}
  R1 -- "yes" --> B03["B03 Relay authority snapshot accepted"]
  R1 -- "no" --> R2{"`if (envelope === undefined) return undefined`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:340"}
  R2 -- "yes" --> B06["B06 Relay frame dropped"]
  R2 -- "no" --> R3{"`frame.type === 'share-rpc'`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:342"}
  R3 -- "yes" --> R4{"`if (!isShareRpcActor(frame.actor)) return undefined`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:346"}
  R4 -- "true" --> B06
  R4 -- "false" --> B04["B04 anonymous share-rpc refused"]
  R3 -- "no" --> R5{"`frame.type === 'share-rpc-cancel'`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:349"}
  R5 -- "yes" --> B05["B05 share-rpc-cancel accepted"]
  R5 -- "no" --> B06

  REF --> F1{"`if (parseRelayValue(value) !== undefined) return undefined`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:390"}
  F1 -- "yes" --> B09["B09 no refusal sent"]
  F1 -- "no" --> F2{"`if (envelope === undefined) return undefined`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:392"}
  F2 -- "yes" --> B09
  F2 -- "no" --> F3{"`if (type === 'share-rpc')`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:394"}
  F3 -- "yes" --> B08["B08 refused request answered 400"]
  F3 -- "no" --> F4{"`type === 'share-rpc-res' || type === 'share-rpc-cancel'`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:404"}
  F4 -- "yes" --> B09
  F4 -- "no" --> F5{"`if (typeof type !== 'string' || type === '') return undefined`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:405"}
  F5 -- "yes" --> B09
  F5 -- "no" --> B07["B07 unknown frame answered 501"]

  CMD --> C1{"`isRegistrationToken(value.registrationToken) && isTunnelShareSpec(value.share)`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:450"}
  C1 -- "yes" --> C2{"`value.share.connection` absent, default `mode: 'relay'`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:454"}
  C2 -- "relay" --> B10["B10 add-share defaults the transport"]
  C1 -- "no" --> C3{"`default:`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:470"}
  C3 -- "dropped" --> B11["B11 IPC command dropped"]

  EVT --> E1{"`state !== undefined && isTunnelRegistrationIdentity(value)`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:493"}
  E1 -- "yes" --> B12["B12 worker authority event accepted"]
  E1 -- "no" --> E2(["dropped: undefined"])
```

```mermaid
flowchart TD
  NORM(["normalizeIdentity(identity, tenantFallback?)"])
  CAR(["installViewerCarrier: readable(answer, subject)"])

  NORM --> N1{"`if (identity.tenantId !== '') return identity`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/identity/keys.ts:58"}
  N1 -- "non-empty: unchanged" --> B13["B13 tenant placeholder filled"]
  N1 -- "empty" --> N2{"`if (tenantFallback === '') return undefined`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/identity/keys.ts:59"}
  N2 -- "true" --> N3(["undefined"])
  N2 -- "false: fallback used" --> B13

  CAR --> V1{"`if (answer.status === 200) {`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:106"}
  V1 -- "yes, record body" --> V0(["body returned to the caller"])
  V1 -- "no" --> V2{"`answer.status !== 401 && answer.status !== 403`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:111"}
  V2 -- "yes" --> V3{"`carrierStatus.has(answer.status) || (code !== undefined && carrierCodes.has(code))`<br/>vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:112"}
  V3 -- "true" --> B14["B14 carrier loss marked retryable"]
  V3 -- "false" --> B15["B15 owner refusal marked terminal"]
  V2 -- "no: 401/403" --> B15
```

## Invariants and traps

- `share-access-state` is parsed **before** the frame envelope, so it carries no `id`; moving `parseRelayValue`'s two statements apart makes every authority frame unparseable — enforced at `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:337`.
- Every other accepted frame needs a positive safe-integer `id`; `id: 0`, a float, or a string drops the frame silently — enforced at `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:289`.
- A frame this build cannot serve must be answered, not dropped, or the Relay holds its read to its own timeout: 400 for a refused request, 501 for an unknown type, nothing for a frame that is itself an answer — enforced at `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:390`.
- The actor travels outside the opaque `body` and is the only viewer identity an owner may act on; a `share-rpc` without it is refused rather than forwarded — enforced at `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:346`.
- `registrationToken` is a strict RFC 4122 v4 UUID; a supervisor that mints any other shape makes `add-share` and every lifecycle event drop at the IPC parser — enforced at `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:565`.
- `expiresAt` must satisfy `Number.isFinite(Date.parse(...))` at both ingresses (IPC `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:546`, wire `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:595`), so a registration cannot carry a deadline no reader can enforce.
- `parseShareAccessState` copies `allowedSubjectIds` (`[...value.allowedSubjectIds]`, `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:599`); handing the array through by reference would let a caller mutate the authority snapshot.
- `TunnelShareSpec` re-declares `accessMode`, `allowedSubjectIds`, `sessionMode`, `allowsFork`, and `expiresAt` after `extends SharePermissions` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:55`); the two copies are separate authorities and a change to one does not reach the other.
- `installViewerCarrier` is shipped as `.toString()` and re-evaluated in the browser (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:305`), so its body must reference no module binding — a hoisted constant moved outside the function silently becomes a `ReferenceError` in the page and every carrier test still passes under tsx.
- `viewerCarrierScript` escapes `<` so no option value can close the script element (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:304`) — HTML contexts are the reason, not the URL path.
- The carrier replaces `globalThis.fetch` and diverts only `GET` requests on `forwardedRoutes` (`['/open-in-app/apps', '/api/present.host']`, `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:136`); every other request, and every cross-origin one, goes to the fetch it replaced (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:208`). A write route added to that list changes the page's fetch semantics for the whole shell.
- Each page numbers its streams in a random far-apart window (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:56`), so two pages reading one share never cancel each other's streams; `stream-cancel` is posted at most once per stream (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/viewer-carrier.ts:238`).
- `MockIdentityProvider` is deliberately absent from the package root — `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/identity/index.ts:1` re-exports only `types.ts` and `keys.ts`, and the exclusion is asserted at `vendor/dsh-harness/packages/experimental/liveshare-protocol/tests/entrypoints.spec.ts:21`. Exporting it would put a loopback provider on the published surface.
- `SharePermissions.allowedSubjectIds` is required even when `accessMode` is `'open'` (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/tunnel-protocol.ts:48`); an open share carries `[]`, not `undefined` — the Relay fills it, the protocol does not default it.

## Verify

```
pnpm run test -- packages/experimental/liveshare-protocol          # this unit's eight specs
pnpm run typecheck                                               # both compiler faces (tsconfig.host.json / tsconfig.client.json)
```

Not run during this study. The specs that pin each row: `vendor/dsh-harness/packages/experimental/liveshare-protocol/tests/protocol-frames.spec.ts` (B01–B12), `vendor/dsh-harness/packages/experimental/liveshare-protocol/tests/protocol-utilities.spec.ts` (B07–B12), `vendor/dsh-harness/packages/experimental/liveshare-protocol/tests/identity.spec.ts` (B13), `vendor/dsh-harness/packages/experimental/liveshare-protocol/tests/viewer-carrier.client.spec.ts` (B14, B15), `vendor/dsh-harness/packages/experimental/liveshare-protocol/tests/entrypoints.spec.ts` (published surface).

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` `src/identity/` is a sub-module with its own barrel (`vendor/dsh-harness/packages/experimental/liveshare-protocol/src/identity/index.ts:1`) but no `package.json` and no entry point of its own: `vendor/dsh-harness/packages/experimental/liveshare-protocol/src/index.ts:7` is the only publisher.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/liveshare-protocol`
<!-- study:end -->
