# plugin-recommendations

<!-- study:begin -->
## Scope

Callers get an official-plugin recommendation path that cannot change a profile by itself. The plugin registers one `enable_official_plugin` card kind with the shared action-card service, a model-only `official-plugins` skill whose load returns policy plus the live eligible catalog, and a `pluginRecommendations` Remote that reads card text from the current catalog. A recommendation becomes a card only through the card service's `propose_action` tool; a human click on Enable performs the single profile mutation through Plugin Manager and records `enabled`, `already-enabled`, `failed` or `unconfirmed` on the card, which the next request reconstructs from the Session. The directory owns no model tool, no system prompt, no config, and no turn wake-up.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported plugin `apply` (function plugin, no default export) | `recommendations:` entry in a profile cordis.yml resolving to `@deepseek-ai/dsh-plugin-recommendations` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:164` |
| card kind `enable_official_plugin` (Enable click) | `ctx.actionCards.act(agent, callId, 'enable')`, and `'dismiss'` which first runs `reconcile` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:72` |
| Remote `pluginRecommendations.describe(agent, callId)` | `ctx.pluginRecommendations.describe(agent, callId)` (typert Remote, Gateway resolves the Agent) | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:88` |
| skill provider `dsh-official-plugins` | model `skill` tool load of `official-plugins` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/skill.ts:34` |

`apply` has no decision of its own: it mounts the Remote service unconditionally (`vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:165`), and disposal removes the skill, the card kind and the Remote (`vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:74-78`) — stated here rather than as a row.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | skill catalog | `skills.get('official-plugins')` returns the shipped policy followed by a JSON catalog of eligible plugins; absent metadata falls back to name and empty description | `bundle.meta?.title ?? bundle.name` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/skill.ts:19` | bundle `official-search` with no `meta` → `{"name":"official-search","title":"official-search","description":""}` | default of the skill entry point; content assembled at `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/skill.ts:42` |
| `B02` | skill load aborted | the `skill` tool call fails and no skill message is appended | `signal?.throwIfAborted()` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/skill.ts:40` | abort the signal while `listBundles()` is pending → `skills.get(...)` rejects | no branch when the caller passes no signal |
| `B03` | ineligible plugin | the plugin is absent from the catalog, `describe` answers `{"status":"refused","reason":"unavailable"}`, and a click is refused before any profile change | `bundle.official && bundle.optional && bundle.availability !== 'missing' && bundle.readOnlyReason === undefined && bundle.error === undefined` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/skill.ts:12` | a bundle with `optional: false`, `official: false`, `availability: 'missing'`, `readOnlyReason: 'management-required'` or an `error` | cross: `dsh-plugin-manager` owns these fields; the same predicate gates `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:95` and `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:134` |
| `B04` | describe while unloading | `{"status":"refused","reason":"closing"}` | `this.isStopping()` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:89` | call `describe` on the service after its fiber was disposed | checked before the catalog read, unlike `enable` |
| `B05` | describe for a non-live root | `{"status":"refused","reason":"not-live-root"}` | `this.ctx.agents.get(agent.id) !== agent \|\| agent.session.header.origin === 'subagent'` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:90` | a card id passed with a subagent's Agent, or an Agent the registry no longer holds | cross: `dsh-agent` owns `session.header.origin` |
| `B06` | describe an unknown card | `{"status":"refused","reason":"unknown"}`; no catalog read happens | `proposal?.action === ACTION ? detailsSchema.safeParse(proposal.details) : undefined` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:92` | `callId` of a `create_personalized_page` card, `details: {}`, or `ToolCallId('toString')` | refusal raised by `if (details?.success !== true)` at `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:93`; `ownEntry` (`vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:33`) is why `toString` refuses |
| `B07` | describe available | `{"status":"available","title":...,"description":...,"enabled":...}` from the current catalog | default — none of the refusals above matched | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:96` | logged card for `official-search` → `{"title":{"en":"Search","zh":"搜索"},"description":"Search past conversations.","enabled":false}` | default path of the Remote |
| `B08` | repeated click | the recorded decision is returned unchanged and no second profile change runs | `previous !== undefined && previous.phase !== 'failed' && previous.phase !== 'unconfirmed'` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:132` | click Enable twice on an enabled card → both results `{"status":"settled","decision":{"phase":"enabled"}}` | covers `enabled`, `already-enabled`, `dismissed` and any phase action-cards recorded |
| `B09` | already enabled elsewhere | records `already-enabled` and never calls `setBundleEnabled` | `if (bundle.enabled)` with `previous?.phase === 'unconfirmed'` false | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:138` | plugin turned on from the Plugins page, then Enable clicked on a fresh card | the other arm of the same line is `B10` |
| `B10` | unconfirmed enable landed | records `enabled` (not `already-enabled`) and calls no profile change | `previous?.phase === 'unconfirmed' ? 'enabled' : 'already-enabled'` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:138` | card phase `unconfirmed`, catalog now reports `enabled: true` → decision `{"phase":"enabled"}` | claims this card's own interrupted change, asserted at `vendor/dsh-harness/packages/experimental/plugin-recommendations/tests/recommendations.spec.ts:264` |
| `B11` | enable cut off by unload | result `{"status":"unconfirmed","reason":"closing"}` and the card records `unconfirmed`, retryable by a later click | `if (result === undefined)` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:149` | dispose the plugin fiber while `setBundleEnabled` is pending | Plugin Manager may still land the change; the plugin stops waiting at `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:143` and records nothing afterwards |
| `B12` | change rejected | records `failed` with `data.errorCode` of `operation-error`; the click returns rather than throwing | `} catch (error)` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:144` | `setBundleEnabled` rejects with `Error('profile lock timed out')` | diagnostic text reaches only the log (`vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:146`) |
| `B13` | change reported failed | records `failed` with the management `errorCode` | `result.application === 'failed'` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:153` | `{"application":"failed","error":{"code":"incompatible-version","diagnostic":"/private/profile/path"}}` → data `{"errorCode":"incompatible-version"}` | only the code is stored; the diagnostic path is dropped at `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:154` |
| `B14` | change applied | records `enabled`; adds `data.application` of `restart-required` when the saved selection waits for a restart | `result.application === 'restart-required'` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:154` | `{"application":"applied"}` → `{"phase":"enabled"}`; `{"application":"restart-required"}` → `{"phase":"enabled","data":{"application":"restart-required"}}` | default of the Enable click: the `'applied'` arm of `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:153` |
| `B15` | Not now reconciles an unconfirmed card | an `unconfirmed` card whose plugin is now on records `enabled` instead of `dismissed` | `ownEntry(cards.view(agent.session).decisions, proposal.callId)?.phase !== 'unconfirmed'` returns early, then `if (bundle?.enabled === true)` | `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:114` | card `unconfirmed`, plugin now enabled, user clicks Not now → decision `{"phase":"enabled"}` | `reconcile` runs before every action, Enable included (`vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:71`) |

Excluded, because no caller can tell: the `tracked()` bookkeeping set (`vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:105-108`, only bounds unload waits), the logger call in the catch (`vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:146`), and the `Object.entries(...).filter` that drops undefined decision data (`vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:124`, visible only as an absent `data` key).

## Selection paths

```mermaid
flowchart TD
  E1(["skill tool: load official-plugins<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/skill.ts:34"])
  A1{"signal?.throwIfAborted()<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/skill.ts:40"}
  A2{"bundle.official && bundle.optional && bundle.availability !== 'missing' && bundle.readOnlyReason === undefined<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/skill.ts:12"}
  B01["B01 catalog entry with meta fallbacks"]
  B02["B02 skill load rejected"]
  B03["B03 ineligible: absent, refused unavailable"]
  E2(["Remote describe(agent, callId)<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:88"])
  D1{"this.isStopping()<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:89"}
  D2{"agent.session.header.origin === 'subagent'<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:90"}
  D3{"proposal?.action === ACTION<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:92"}
  D4{"!eligible(bundle)<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:95"}
  B04["B04 refused closing"]
  B05["B05 refused not-live-root"]
  B06["B06 refused unknown"]
  B07["B07 available: title, description, enabled"]
  E3(["Enable click: actionCards.act(agent, callId, 'enable')<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:72"])
  K1{"previous.phase !== 'failed' && previous.phase !== 'unconfirmed'<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:132"}
  K2{"!eligible(bundle)<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:134"}
  K3{"bundle.enabled<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:138"}
  K4{"catch (error)<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:144"}
  K5{"result === undefined<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:149"}
  K6{"result.application === 'failed' ? 'failed' : 'enabled'<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:153"}
  B08["B08 replay recorded decision"]
  B09["B09 already-enabled"]
  B10["B10 unconfirmed landed: enabled"]
  B11["B11 unconfirmed: closing"]
  B12["B12 failed: operation-error"]
  B13["B13 failed: errorCode"]
  B14["B14 enabled, maybe restart-required"]
  E4(["Not now / any action: reconcile<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:71"])
  R1{"?.phase !== 'unconfirmed'<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:114"}
  R2{"bundle?.enabled === true<br/>vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:116"}
  B15["B15 unconfirmed card records enabled"]
  T1["no record here; action-cards records dismissed"]
  E1 --> A1
  A1 -- "yes" --> B02
  A1 -- "no" --> A2
  A2 -- "yes" --> B01
  A2 -- "no" --> B03
  E2 --> D1
  D1 -- "yes" --> B04
  D1 -- "no" --> D2
  D2 -- "yes" --> B05
  D2 -- "no" --> D3
  D3 -- "no" --> B06
  D3 -- "yes" --> D4
  D4 -- "not eligible" --> B03
  D4 -- "eligible" --> B07
  E3 --> K1
  K1 -- "yes" --> B08
  K1 -- "no" --> K2
  K2 -- "not eligible" --> B03
  K2 -- "eligible" --> K3
  K3 -- "phase unconfirmed" --> B10
  K3 -- "other phase" --> B09
  K3 -- "off" --> K4
  K4 -- "rejected" --> B12
  K4 -- "resolved" --> K5
  K5 -- "undefined" --> B11
  K5 -- "result" --> K6
  K6 -- "failed" --> B13
  K6 -- "applied" --> B14
  E4 --> R1
  R1 -- "not unconfirmed" --> T1
  R1 -- "unconfirmed" --> R2
  R2 -- "on" --> B15
  R2 -- "off" --> T1
```

## Invariants and traps

- Every outcome is written to the card before the result returns, and nothing wakes the conversation: no `followup` or `steer` call exists in the unit — enforced at `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:128` and `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:116`.
- Only an `errorCode` is recorded, never the management diagnostic, because the diagnostic can carry a private profile path — enforced at `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:154` (asserted at `vendor/dsh-harness/packages/experimental/plugin-recommendations/tests/recommendations.spec.ts:146`).
- The refusal order differs between the two read paths: `describe` checks closure before the catalog (`vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:89`), `enable` checks eligibility and closure after reading it (`vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:133-136`) — a click during unload therefore answers `unavailable` when the catalog no longer holds the plugin and `closing` only when it does.
- `unconfirmed` never resolves itself; only a later action reconciles it, and only while the plugin is on — `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:114-116`.
- Unload drains in-flight operations but does not wait for a profile mutation queued behind HMR: `stopped` is raced, not awaited — `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:143` with the drain effect at `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:74-78`.
- The card registration must keep `openPhases: ['failed', 'unconfirmed']` (`vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:66`) for a failed or cut-off card to stay clickable, and `verbs: { enable: { global: true } }` (`vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:65`) for Enable to require global Remote access; the `access-denied` and `replaced` decisions are the card service's, not this plugin's.
- The skill description must stay at or under the skill catalog's 500-character cut, or trailing exclusions are silently dropped (`vendor/dsh-harness/packages/experimental/plugin-recommendations/src/skill.ts:30`, asserted at `vendor/dsh-harness/packages/experimental/plugin-recommendations/tests/recommendations.spec.ts:18`) — not enforced in code.
- Catalog reads are per use, never cached: `describe` and `enable` and every skill load call `listBundles()` (`vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:94`, `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/index.ts:133`, `vendor/dsh-harness/packages/experimental/plugin-recommendations/src/skill.ts:39`), which is why eligibility changes after a proposal are honoured at click time — not enforced.

## Verify

```
pnpm vitest run packages/experimental/plugin-recommendations/tests
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The browser half of the card is the sibling workspace package `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/`, not a child of this root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/plugin-recommendations`
<!-- study:end -->
