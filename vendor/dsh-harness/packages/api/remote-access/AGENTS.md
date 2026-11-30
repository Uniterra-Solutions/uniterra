# @deepseek-ai/dsh-api-remote-access

<!-- study:begin -->
## Scope

Callers get method-level access control for non-owner Peers. The Host service `remoteAccess` decides one Remote call or forwarded event (`decide`), filters list results inside a Remote method (`allows`), computes the page's opening baseline (`snapshotFor`), streams each Peer its own access snapshot (`follow`), and hosts the per-principal-kind policy registry business packages register into (`registerPolicy`, `invalidate`). The Client face turns that snapshot into identity-stable boolean sources and effect guards, so UI code reads access without issuing a request. The package never sees a model request and registers nothing model-facing. Two exports are build artifacts with no tracked source here — `./typert` (`lib/typert.host.js`) and `./remote` (`lib/typert.remote-client.js`) — and `./types` is type-only; the rows below cover the tracked Host and Client sources. There are no cordis config keys: the service reads no `Config`, and the only fixed constant is `FOLLOW_ACTION = 'remoteAccess/follow'` (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:44`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host service `remoteAccess` | `ctx.remoteAccess.decide(request)`, `.allows(resource)`, `.registerPolicy(kind, policy)`, `.invalidate(principal?)`, `.snapshotFor(principal)` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:125` |
| Remote stream `remoteAccess/follow` | Remote call `remoteAccess/follow` (`@Remote({ mode: 'stream' })`), or `ctx.remoteAccess.follow(signal)` in-process | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:270` |
| `webserver/index-inject` hook | every index render emitted by `@deepseek-ai/dsh-host-webserver`; the unit appends one row per render | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:139` |
| Client plugin `apply` | `ctx.plugin('@deepseek-ai/dsh-api-remote-access/client')` | `vendor/dsh-harness/packages/api/remote-access/src/client/index.ts:34` |
| Client service `remoteAccess` | `ctx.remoteAccess.source(kind, id, action)`, `.whenAccess(action, callback)`, `.whenResourceAccess(kind, id, action, callback)` | `vendor/dsh-harness/packages/api/remote-access/src/client/mount.ts:95` |

The `webserver/index-inject` event is emitted by `@deepseek-ai/dsh-host-webserver`; this unit only subscribes (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:139`) and pushes the snapshot row (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:140`).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | owner or own snapshot allowed unconditionally | `{ kind: 'allow' }` without reading any policy; the Gateway dispatches the call and any Peer may open `remoteAccess/follow` | `principal.kind === 'owner' \|\| action === FOLLOW_ACTION` (`FOLLOW_ACTION = 'remoteAccess/follow'`, `vendor/dsh-harness/packages/api/remote-access/src/index.ts:44`) | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:202` | `decide({ principal: { kind: 'owner' }, action: 'notes/hidden', resources: [ROOM] })` returns `{ kind: 'allow' }` | the second disjunct is the only action that needs no policy |
| `B02` | principal kind without a policy | `{ kind: 'deny', reason: 'no-allow' }`; the Gateway throws `remote-access/denied` for a call and drops an event | `entry === undefined` (after `this.policies.get(principal.kind)`, `vendor/dsh-harness/packages/api/remote-access/src/index.ts:203`) | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:204` | `test-guest` never registered: `notes/read` rejected with `details.reason: 'no-allow'` | default for an unregistered kind |
| `B03` | policy read failure | `{ kind: 'deny', reason: 'policy-failed' }`; the first failure of that policy is logged with the purpose | `bindings === undefined` — `bindingsOf` caught `entry.policy.bindings(principal)` throwing (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:304`) | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:206` | a policy whose `bindings()` throws `binding store unavailable` gives `policy-failed` | containment: one faulty rule cannot break a shared stream |
| `B04` | binding does not name the resource or role | binding skipped; the resource is denied unless another binding allows, so grants never cross resources | `!sameResource(binding.resource, resource) \|\| !binding.role.actions.includes(action)` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:322` | a `global` reader alone: `notes/read` on `{ kind: 'test-shelf', id: 'r1' }` is denied `no-allow` | `sameResource` compares kind and id only (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:405`) |
| `B05` | matching binding without a condition | the action is allowed on that binding's resource | `binding.condition === undefined` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:323` | `{ role: SHELF_WRITER, resource: ROOM }` allows `notes/write` on `ROOM` with no condition call | |
| `B06` | condition allows | the action is allowed on the resource | `decision.kind === 'allow'` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:331` | a condition returning `{ kind: 'allow' }` for `text === 'ok'` lets the call resolve | |
| `B07` | condition throws | `{ kind: 'deny', reason: 'policy-failed' }`; the failure is logged once for that policy | `catch (error)` (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:327`) leading to `case 'failed':` (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:212`) | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:327` | a condition throwing `condition failed` gives `policy-failed` | the policy's other bindings are not consulted once a condition throws |
| `B08` | first refusing condition names the reason | deny with that condition's `reason`; `explain()` is not called | `evaluation.refusal ?? this.explain(entry, request)` — refusal defined (left arm) | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:215` | a `paused` condition gives `details.reason: 'shelf-paused'`; a second denying binding's reason is not used | `refusal` keeps only the first refusal (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:332`) |
| `B09` | `explain()` names the reason | deny with `explain()`'s string | `reason === undefined` — false arm of `reason === undefined ? NO_ALLOW : { kind: 'deny', reason }` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:346` | `explain` returns `share-not-writable` for `notes/write` | called only after the decision is already a deny |
| `B10` | `explain()` declines | deny `no-allow` | `reason === undefined` — true arm of the same ternary | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:346` | `explain` returns `undefined` for `notes/hidden` → `details.reason: 'no-allow'` | |
| `B11` | `explain()` throws | deny `policy-failed`; logged | `return POLICY_FAILED` (thrown by `entry.policy.explain?.(request)`, catch at `vendor/dsh-harness/packages/api/remote-access/src/index.ts:342`) | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:344` | `explain` throwing `explain failed` gives `policy-failed` | |
| `B12` | every listed resource allowed | `{ kind: 'allow' }` after the resource loop completes | `return ALLOW` (the `for` loop at `vendor/dsh-harness/packages/api/remote-access/src/index.ts:207` finished without returning) | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:221` | `ROOM` and `DESK` each have a writer: the two-resource request is allowed | default; an empty `resources` array also allows, and the Gateway always lists at least `global` — the graph's `for (const resource of request.resources)` node summarizes the loop |
| `B13` | trusted caller outside a policy question | `allows()` returns true; the list item is kept | `invocation === undefined \|\| principal === undefined` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:238` | in-process `access.allows(ROOM)` returns true; the owner's `rooms` list keeps both items | cross: `@deepseek-ai/dsh-typert-protocol` — `principalOf` maps the owner to `undefined` (`vendor/dsh-harness/packages/typert/protocol/src/principal.ts:16`) |
| `B14` | no policy for the listing caller | false; the item is filtered out | `entry === undefined` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:241` | a `test-crew` call with no registered policy filters both items | |
| `B15` | item allowed on its resource | true; the item is kept | `bindings !== undefined && this.evaluate(entry, bindings, action, resource, undefined).kind === 'allow'` — both operands hold | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:243` | a reader granted on `ROOM` sees `['r1']` from `rooms` | bindings are read on every check, so a running stream sees changes from the next item |
| `B16` | item not allowed or policy failed | false; the item is filtered out | same expression — `bindings === undefined` or the evaluation is not `allow` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:243` | a throwing `bindings()` gives false; `ROOM2` without a binding gives false | |
| `B17` | owner page baseline | `{ type: 'baseline', owner: true }` in every index rendered for the owner; the page answers true before any frame | `principal.kind === 'owner'` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:255` | `render(OWNER)` yields the row `{ kind: 'global', name: '__DSH_REMOTE_ACCESS__', value: { type: 'baseline', owner: true } }` | reached from the index hook push at `vendor/dsh-harness/packages/api/remote-access/src/index.ts:140` |
| `B18` | non-owner page baseline lists grants | `{ type: 'baseline', owner: false, grants }`; one grant per resource with at least one allowed endpoint action, actions sorted | `owner: false` (default of `snapshotFor`; grants come from `grantsFor`, `vendor/dsh-harness/packages/api/remote-access/src/index.ts:355`) | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:256` | a guest holding `READER` on `global` gets `grants: [{ resource: { kind: 'global' }, actions: ['notes/read', 'notes/rooms', 'notes/write'] }]` | default; `event:` actions never appear (`B21`), and grants keep first-binding order |
| `B19` | no policy gives empty grants | `grants: []`; every answer on that page is false until a policy appears | `entry === undefined` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:357` | `snapshotFor(CREW)` with no `test-crew` policy returns `{ type: 'baseline', owner: false, grants: [] }` | |
| `B20` | policy read failure gives empty grants | `grants: []`; the failure is logged with purpose `a snapshot` | `bindings === undefined` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:359` | a policy whose `bindings()` throws leaves its principal with no grants | |
| `B21` | event actions stay out of the snapshot | the action is not a grant candidate; the grant lists endpoint actions only | `!action.startsWith('event:')` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:369` | a role with `['notes/read', 'event:notes/changed']` yields a grant listing only `notes/read` | events are decided per notification by `decide()` |
| `B22` | resource with no allowed action gets no grant | the resource is absent from the baseline; an open stream emits `remove` for it | `actions.length > 0` — false arm | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:373` | a desk writer whose condition throws leaves `DESK` out of the grants | |
| `B23` | owner or in-process snapshot stream | exactly one `{ type: 'baseline', owner: true }` frame, then the generation waits until the signal aborts | `principal === undefined` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:274` | the owner's `follow` stream yields one frame; `ctx.remoteAccess.follow(signal)` outside a Remote call yields the same | cross: `@deepseek-ai/dsh-typert-protocol` — `principalOf` returns `undefined` for the owner (`vendor/dsh-harness/packages/typert/protocol/src/principal.ts:14`) |
| `B24` | non-owner snapshot stream baseline | `{ type: 'baseline', owner: false, grants }` computed at connect, then increments | `grants: sent` (default after the owner branch) | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:283` | a guest follows and receives `{ type: 'baseline', owner: false, grants: [] }` | default |
| `B25` | changed grant is pushed as `upsert` | one `upsert` frame for a new resource or a changed action set | `before === undefined \|\| !sameActions(before.actions, grant.actions)` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:290` | `invalidate(GUEST)` after adding a `ROOM` writer emits `{ type: 'upsert', grant: { resource: ROOM, actions: ['notes/write'] } }` | the upsert scan runs before the removal scan, so one invalidation can emit both |
| `B26` | vanished grant is pushed as `remove` | `remove` frame once a resource has no allowed action left | `!next.some(other => sameResource(other.resource, grant.resource))` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:293` | a condition pausing `ROOM2` emits `{ type: 'remove', resource: ROOM2 }` | |
| `B27` | unchanged grant is not re-pushed | no frame for a recomputation that yields the same actions (coalescing) | `sameActions(before.actions, grant.actions)` — true arm of the `upsert` guard, and the resource is still in `next` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:290` | `invalidate()` with unchanged bindings leaves the other Peer's stream at one frame | default of the diff loop |
| `B28` | second policy for one kind | throws `Error('remote access: principal kind "<kind>" already has a policy')`; the first policy keeps serving | `policies.has(kind)` | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:155` | registering `test-guest` twice throws synchronously | |
| `B29` | policy registered in the caller's fiber | the policy serves decisions, and every open snapshot is recomputed, so open streams receive `upsert`/`remove` | `policies.set(kind, entry)` (then `this.invalidate()` at `vendor/dsh-harness/packages/api/remote-access/src/index.ts:159`) | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:158` | a following `test-crew` stream receives an `upsert` when its policy is registered mid-stream | default; the disposer deletes and recomputes (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:162`) |
| `B30` | `invalidate()` with no argument recomputes every generation | every open generation is marked dirty and wakes; the frames it emits are `B25`–`B27` | `key === undefined` — left disjunct | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:179` | `access.invalidate()` after a policy change pushes to every following Peer | default of `invalidate` |
| `B31` | another principal's generation untouched | the named principal's `invalidate` leaves other generations frame-less | `canonicalJson(follower.principal) === key` — false when a named principal differs, so `touch()` is skipped | `vendor/dsh-harness/packages/api/remote-access/src/index.ts:179` | `invalidate(GUEST)` while `OTHER` follows leaves `OTHER` at one frame | |
| `B32` | no injected baseline | every answer is false until the stream's baseline arrives; the mount still connects | `value === undefined` | `vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:39` | the Client mounted without an injected baseline answers false for `session/fork` | |
| `B33` | injected value is not a baseline frame | `apply` throws `TypeError('remote access: the injected access snapshot is not a baseline frame')`; the Client plugin fails to load | `!isRecord(value) \|\| value['type'] !== 'baseline'` | `vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:40` | the global holds `'baseline'` or `{ type: 'upsert' }` | |
| `B34` | injected owner baseline | every answer is true from mount, before any stream frame | `value['owner'] === true` | `vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:41` | `{ type: 'baseline', owner: true, extra: 1 }` is accepted and answers true | extra keys are ignored; only the fields read are validated |
| `B35` | injected grants malformed | `TypeError('remote access: the injected access snapshot carries malformed grants')` | `value['owner'] !== false \|\| !Array.isArray(grants) \|\| !grants.every(isGrant)` | `vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:43` | `{ type: 'baseline', owner: false }` without grants, or a grant whose `actions` is a string | `isGrant` and `isResource` (`vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:49`, `vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:55`) supply the field checks |
| `B36` | injected non-owner baseline | answers are seeded from the grants before the stream connects | `owner: false, grants` (default return) | `vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:46` | the `GRANTED` baseline makes `global('session/list')` true and `global('session/create')` false | default; each resource answers from its own grant only |
| `B37` | closed snapshot | false for every `(kind, id, action)` | `case 'closed':` | `vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:180` | a fresh `new ClientAccessState()` answers false | default before a baseline and after a non-owner terminal failure |
| `B38` | owner snapshot | true for every `(kind, id, action)`, ignoring grants | `case 'owner':` | `vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:182` | an owner state answers true for `resource('test-desk', 'd9', 'workspace/follow')` | |
| `B39` | granted snapshot and the action is listed | true | `allowed?.has(action) ?? false` — `allowed` found and lists the action | `vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:186` | shelf `s1`'s grant lists `session/fork`, so that source is true | no fallback: the `global` grant does not leak to a named resource |
| `B40` | granted snapshot and the action is absent | false | same expression — no grant for the resource, or the set does not list the action (`?? false`) | `vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:186` | `resource('test-shelf', 's2', 'session/fork')` is false while `s1` is true | default |
| `B41` | increment outside a non-owner generation | ignored; an owner's answers stay true and a closed state stays false | `current.kind !== 'granted'` | `vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:132` | an `upsert` for `global` before any baseline leaves the answer false | |
| `B42` | `upsert` replaces the resource's action set | subscribers are notified and that resource answers from the new set | `case 'upsert':` | `vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:134` | an upsert of `s1` with `['session/prompt']` makes `session/fork` false and `session/prompt` true | |
| `B43` | `remove` drops the resource | that resource answers false; other resources and kinds are unchanged | `case 'remove':` | `vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:137` | `remove` of `{ kind: 'test-desk', id: 'd2' }` makes `workspace/follow` false | |
| `B44` | stream fails terminally | a non-owner's answers all become false; the owner's answers are unaffected; one error report names the recovery | `this.snapshot.kind !== 'owner'` | `vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:153` | a non-owner carrier failure makes `global('session/list')` false; the owner's stays true | cross: `@deepseek-ai/dsh-api-gateway` — `RemoteSnapshotStream` owns reconnect-versus-terminal classification and keeps the last snapshot while retrying (`vendor/dsh-harness/packages/api/gateway/src/client/snapshot-stream.ts:31`) |
| `B45` | access answer unchanged | nothing is installed or disposed; the callback does not run again | `allowed === (installed !== undefined)` | `vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:44` | two frames that leave the `global` grant unchanged produce one `install` and no reuse | |
| `B46` | access answer becomes false | the installed effects dispose in reverse order | `!allowed` | `vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:45` | removing the `global` grant logs `dispose second`, then `dispose first` | |
| `B47` | access answer becomes true | the callback runs and its effects install as one nested effect | `ctx.effect(callback` (default arm; no guard after `B45`/`B46`) | `vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:51` | the first `global` grant logs `install`; an iterable callback installs transactionally | default; the callback also runs synchronously when the answer is already true, as it is for the owner |
| `B48` | caller's fiber is unloading | a grant arriving during unload installs nothing | `if (stopped) return` | `vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:42` | a caller disposed while a `global` grant frame arrives never calls its callback | the same guard is repeated in `stop` (`vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:58`) |
| `B49` | initial setup fails while allowed | the error is rethrown synchronously to the `whenAccess` caller and the controller retires | `catch (error)` around the initial `reconcile()` | `vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:78` | an owner mount plus a callback throwing `setup failed` makes `whenAccess` throw | the rethrow is `vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:80`; no retry on a later grant |
| `B50` | later setup fails with `INACTIVE_EFFECT` | the controller stops silently; no report and no retry | `code === 'INACTIVE_EFFECT'` — true arm | `vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:70` | a callback that throws while its fiber is already inactive produces no uncaught error | |
| `B51` | later setup fails otherwise | the error is rethrown in a microtask (`uncaughtException`) after the controller retires | `code === 'INACTIVE_EFFECT'` — false arm, reaching `queueMicrotask(() => { throw failure })` (`vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:72`) | `vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:70` | a callback throwing `late failure` on the first grant surfaces as an uncaught exception, and the next grant does not retry it | |

Excluded, because the caller cannot tell the branch apart: `AccessFollower.touch()`'s double wake (wake scheduling only); the `while (!this.dirty && !signal.aborted)` loop exit (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:108`, loop control); `canonicalJson`'s key sort (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:398`, encoding only — the equality is `B30`); `assertNever` backstops (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:389`, `vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:206`, closed-union checks); `report()`'s `reported.has(entry)` dedupe (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:380`, log volume only); the owner-versus-non-owner log wording in the mount's `failed` handler (`vendor/dsh-harness/packages/api/remote-access/src/client/mount.ts:166`, log text only — the answer difference is `B44`); `withGrant`'s `global`/per-kind split (`vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:196`, internal map update — the answers are `B39`/`B40`); `isSnapshot`'s `frame.type === 'baseline'` (`vendor/dsh-harness/packages/api/remote-access/src/client/mount.ts:161`, routing to `replace`/`update`, whose effects are `B36` and `B42`/`B43`).

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.remoteAccess.decide(request)"])
  P01{"principal.kind === 'owner' || action === FOLLOW_ACTION<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:202"}
  P02{"entry === undefined<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:204"}
  P03{"bindings === undefined<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:206"}
  P04{"for (const resource of request.resources)<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:207"}
  P05{"!sameResource(binding.resource, resource) || !binding.role.actions.includes(action)<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:322"}
  P06{"binding.condition === undefined<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:323"}
  P07{"decision.kind === 'allow'<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:331"}
  P08{"catch (error)<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:327"}
  P09{"evaluation.refusal ?? this.explain(entry, request)<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:215"}
  P10{"catch (error)<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:342"}
  P11{"reason === undefined<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:346"}
  B01["B01 allow owner or remoteAccess/follow"]
  B02["B02 deny no-allow because the kind has no policy"]
  B03["B03 deny policy-failed because bindings threw"]
  B04["B04 binding skipped, resource or action mismatch"]
  B05["B05 allow by a binding without a condition"]
  B06["B06 allow by a condition"]
  B07["B07 deny policy-failed because a condition threw"]
  B08["B08 deny with the first refusing condition's reason"]
  B09["B09 deny with the explain reason"]
  B10["B10 deny no-allow because explain declined"]
  B11["B11 deny policy-failed because explain threw"]
  B12["B12 allow, every listed resource allowed (default)"]
  E1 --> P01
  P01 -- "yes" --> B01
  P01 -- "no" --> P02
  P02 -- "yes" --> B02
  P02 -- "no" --> P03
  P03 -- "yes" --> B03
  P03 -- "no" --> P04
  P04 -- "another resource" --> P05
  P04 -- "none left" --> B12
  P05 -- "yes, this binding is skipped" --> B04
  P05 -- "no, the binding matches" --> P06
  P06 -- "yes" --> B05
  P06 -- "no" --> P07
  P07 -- "yes" --> B06
  P07 -- "no" --> P08
  P08 -- "yes, the condition threw" --> B07
  P08 -- "no, the condition denied" --> P09
  P09 -- "refusal defined" --> B08
  P09 -- "undefined, ask explain" --> P10
  P10 -- "explain threw" --> B11
  P10 -- "explain returned" --> P11
  P11 -- "reason" --> B09
  P11 -- "undefined" --> B10
```

The resource loop is summarized by `P04`: `B05`/`B06` allow one resource and the scan continues, and `B12` is reached only when no resource returned `failed` or `refuse`. The binding scan is summarized by `P05`: `B04` is one skipped binding, not a decision, and `B08` is the accumulated first refusal reported only after no binding allows.

```mermaid
flowchart TD
  E2(["ctx.remoteAccess.allows(resource)"])
  E3(["webserver/index-inject render"])
  E4(["remoteAccess/follow stream"])
  E5(["ctx.remoteAccess.registerPolicy(kind, policy)"])
  E6(["ctx.remoteAccess.invalidate(principal?)"])
  P12{"invocation === undefined || principal === undefined<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:238"}
  P13{"entry === undefined<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:241"}
  P14{"bindings !== undefined && this.evaluate(entry, bindings, action, resource, undefined).kind === 'allow'<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:243"}
  P15{"principal.kind === 'owner'<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:255"}
  P16{"entry === undefined<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:357"}
  P17{"bindings === undefined<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:359"}
  P18{"!action.startsWith('event:')<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:369"}
  P19{"actions.length > 0<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:373"}
  P20{"principal === undefined<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:274"}
  P21{"key === undefined || canonicalJson(follower.principal) === key<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:179"}
  P22{"before === undefined || !sameActions(before.actions, grant.actions)<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:290"}
  P23{"!next.some(other => sameResource(other.resource, grant.resource))<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:293"}
  P24{"policies.has(kind)<br/>vendor/dsh-harness/packages/api/remote-access/src/index.ts:155"}
  B13["B13 true, trusted caller outside a Remote call"]
  B14["B14 false, the kind has no policy"]
  B15["B15 true, the item is allowed"]
  B16["B16 false, not allowed or policy failed"]
  B17["B17 owner baseline"]
  B18["B18 non-owner baseline with grants (default)"]
  B19["B19 empty grants, no policy"]
  B20["B20 empty grants, policy read failed"]
  B21["B21 event action kept out of the snapshot"]
  B22["B22 resource omitted, no allowed action"]
  B23["B23 owner stream, one owner baseline"]
  B24["B24 non-owner stream baseline (default)"]
  B25["B25 upsert for a changed grant"]
  B26["B26 remove for a vanished grant"]
  B27["B27 no frame for an unchanged grant"]
  B28["B28 throw, the kind already has a policy"]
  B29["B29 policy registered and snapshots recomputed (default)"]
  B30["B30 no argument, every generation recomputed (default)"]
  B31["B31 another principal's generation untouched"]
  E2 --> P12
  P12 -- "yes" --> B13
  P12 -- "no" --> P13
  P13 -- "yes" --> B14
  P13 -- "no" --> P14
  P14 -- "yes" --> B15
  P14 -- "no" --> B16
  E3 --> P15
  P15 -- "yes" --> B17
  P15 -- "no" --> P16
  P16 -- "yes" --> B19
  P16 -- "no" --> P17
  P17 -- "yes" --> B20
  P17 -- "no" --> P18
  P18 -- "yes, excluded, next binding" --> B21
  P18 -- "no" --> P19
  P19 -- "yes" --> B18
  P19 -- "no" --> B22
  E4 --> P20
  P20 -- "yes" --> B23
  P20 -- "no" --> B24
  E5 --> P24
  P24 -- "yes" --> B28
  P24 -- "no" --> B29
  E6 --> P21
  P21 -- "yes, no argument" --> B30
  P21 -- "yes, this principal" --> P22
  P21 -- "no, another principal" --> B31
  P22 -- "yes" --> B25
  P22 -- "no" --> P23
  P23 -- "yes" --> B26
  P23 -- "no" --> B27
```

`B25`–`B27` are per-resource outcomes of one recomputation; the implementation scans the new grants for upserts and then the old grants for removals, so a single `invalidate()` can emit both an `upsert` and a `remove`.

```mermaid
flowchart TD
  E7(["ctx.plugin('@deepseek-ai/dsh-api-remote-access/client')"])
  E8(["ctx.remoteAccess.source(kind, id, action)"])
  E9(["remoteAccess/follow frame applied by the mount"])
  E10(["access snapshot stream fails"])
  E11(["ctx.remoteAccess.whenAccess(action, callback)"])
  P30{"value === undefined<br/>vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:39"}
  P31{"!isRecord(value) || value['type'] !== 'baseline'<br/>vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:40"}
  P32{"value['owner'] === true<br/>vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:41"}
  P33{"value['owner'] !== false || !Array.isArray(grants) || !grants.every(isGrant)<br/>vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:43"}
  P34{"case 'closed':<br/>vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:180"}
  P35{"case 'owner':<br/>vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:182"}
  P36{"allowed?.has(action) ?? false<br/>vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:186"}
  P37{"current.kind !== 'granted'<br/>vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:132"}
  P38{"case 'upsert':<br/>vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:134"}
  P39{"case 'remove':<br/>vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:137"}
  P40{"this.snapshot.kind !== 'owner'<br/>vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:153"}
  P41{"catch (error)<br/>vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:78"}
  P42{"if (stopped) return<br/>vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:42"}
  P43{"allowed === (installed !== undefined)<br/>vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:44"}
  P44{"!allowed<br/>vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:45"}
  P45{"code === 'INACTIVE_EFFECT'<br/>vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:70"}
  B32["B32 no baseline, answers false"]
  B33["B33 TypeError, not a baseline frame"]
  B34["B34 owner baseline, answers true"]
  B35["B35 TypeError, malformed grants"]
  B36["B36 non-owner baseline (default)"]
  B37["B37 false, closed snapshot"]
  B38["B38 true, owner snapshot"]
  B39["B39 true, the grant lists the action"]
  B40["B40 false, no grant or action absent"]
  B41["B41 increment ignored outside a granted generation"]
  B42["B42 upsert replaces the resource's actions"]
  B43["B43 remove drops the resource"]
  B44["B44 non-owner answers false, owner unaffected"]
  B45["B45 no-op, the answer is unchanged"]
  B46["B46 dispose the installed effects in reverse"]
  B47["B47 install the callback's effects (default)"]
  B48["B48 install nothing, the caller is unloading"]
  B49["B49 throw synchronously, the initial setup failed"]
  B50["B50 stop silently, INACTIVE_EFFECT"]
  B51["B51 rethrow in a microtask"]
  E7 --> P30
  P30 -- "yes" --> B32
  P30 -- "no" --> P31
  P31 -- "yes" --> B33
  P31 -- "no" --> P32
  P32 -- "yes" --> B34
  P32 -- "no" --> P33
  P33 -- "yes" --> B35
  P33 -- "no" --> B36
  E8 --> P34
  P34 -- "yes" --> B37
  P34 -- "no" --> P35
  P35 -- "yes" --> B38
  P35 -- "no" --> P36
  P36 -- "listed" --> B39
  P36 -- "absent" --> B40
  E9 --> P37
  P37 -- "yes" --> B41
  P37 -- "no" --> P38
  P38 -- "yes" --> B42
  P38 -- "no" --> P39
  P39 -- "yes" --> B43
  E10 --> P40
  P40 -- "yes, non-owner" --> B44
  E11 --> P41
  P41 -- "yes" --> B49
  P41 -- "no" --> P42
  P42 -- "yes" --> B48
  P42 -- "no" --> P43
  P43 -- "yes" --> B45
  P43 -- "no" --> P44
  P44 -- "yes" --> B46
  P44 -- "no, the install succeeds" --> B47
  P44 -- "no, the install throws" --> P45
  P45 -- "yes" --> B50
  P45 -- "no" --> B51
```

`P40`'s `no` arm is the owner, whose answers do not change, so it has no terminal; the report wording that differs is excluded as log-only. The Client graph's `E9` frames arrive through `@deepseek-ai/dsh-api-gateway`'s reconnecting stream, which is the `cross:` owner of reconnect behaviour.

## Invariants and traps

- `decide()` reads the policy's `bindings()` once per decision (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:205`) and `allows()` once per item check (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:242`); nothing is cached, so time-dependent policy state applies from the next question. Adding a cache makes `invalidate()` meaningless.
- Resources are independent: `sameResource` compares `kind` and `id` only (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:405`), and `evaluate` skips any binding that does not name the resource (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:322`). A `global` grant never authorizes an operation on a named resource, and no resource implies another.
- Grant actions are sorted at `vendor/dsh-harness/packages/api/remote-access/src/index.ts:372` and compared by index in `sameActions` (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:412`). Removing the sort makes every recomputation look changed and turns each `invalidate()` into a full re-push.
- Snapshot actions are computed with no `args` (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:372`). A condition that reads `args` can therefore refuse a call the snapshot lists as allowed; there are no arguments at snapshot time, so this is a documented limitation, not a missing parameter.
- Policy failures are contained: a throwing `bindings()`, condition, or `explain()` becomes `policy-failed` instead of escaping (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:305`, `vendor/dsh-harness/packages/api/remote-access/src/index.ts:327`, `vendor/dsh-harness/packages/api/remote-access/src/index.ts:342`). A faulty rule must not break the shared `$events` stream or page rendering.
- Failure logging is once per policy per access state: `reported` is keyed by the `PolicyEntry` object (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:380`) and cleared by `invalidate()` (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:176`). A re-registration creates a new entry, so its first failure logs again.
- The follower joins `followers` before its baseline is computed (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:280`, `vendor/dsh-harness/packages/api/remote-access/src/index.ts:282`), so an `invalidate()` during setup marks it dirty instead of being lost; `changed()` clears `dirty` and returns `!signal.aborted` (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:115`).
- The generation signal is `AbortSignal.any([signal, this.lifetime.signal])` (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:272`) and `lifetime` aborts when the service unloads (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:136`). Removing either leaves readers attached to a dead service or to a pre-reload baseline.
- `registerPolicy` is a Cordis effect of the caller's fiber (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:157`); disposal deletes the policy and recomputes snapshots (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:162`). The index row is installed only under `ctx.inject(['webServer'], ...)` (`vendor/dsh-harness/packages/api/remote-access/src/index.ts:138`), so a composition without `webServer` renders pages with no injected baseline.
- Client sources are cached per `(kind, id, action)` (`vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:156`); the cached object is what `getSnapshot`/`subscribe` read. Recreating a source breaks every Hook binding that holds the old one.
- A non-owner answer never falls back to the `global` grant for a named resource (`vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:185`), and increments outside a `granted` generation are dropped (`vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:132`), so an owner baseline cannot be corrupted by a stray `remove`.
- A terminal stream failure keeps the owner's answers true and turns a non-owner's false (`vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:153`); reconnect keeps the last snapshot and is `@deepseek-ai/dsh-api-gateway`'s job (`cross:` `vendor/dsh-harness/packages/api/gateway/src/client/snapshot-stream.ts:31`). Do not add a second copy of that policy here.
- `whenAllowed` installs each allowed period as a nested `ctx.effect` (`vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:51`), which is what makes an iterable callback transactional and reverse-ordered on dispose; a failed installation retires the controller (`vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:59`), so a later grant never retries it. `stopped` is checked in `reconcile` (`vendor/dsh-harness/packages/api/remote-access/src/client/when-allowed.ts:42`), so a grant arriving during fiber unload installs nothing.
- The Client baseline is read synchronously from `globalThis` before the stream connects (`vendor/dsh-harness/packages/api/remote-access/src/client/index.ts:35`), and a malformed value fails the mount with a `TypeError` (`vendor/dsh-harness/packages/api/remote-access/src/client/state.ts:40`) rather than answering false silently.

## Verify

```sh
pnpm exec vitest run packages/api/remote-access/tests/remote-access.host.spec.ts
pnpm exec vitest run packages/api/remote-access/tests/client-access.client.spec.ts
```

Both suites run under the root `vitest.config.ts`; the package has no bin and no config schema, so these two commands plus `pnpm run typecheck` cover its surface.

## Nested package roots

None — this directory is a leaf. `src/client/` has its own compiler face (`tsconfig.client.json`) and the `./client` export, but no `package.json` and no entry point of its own; it is part of this unit, not a separate one.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/api/remote-access`
<!-- study:end -->
