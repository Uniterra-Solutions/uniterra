# @deepseek-ai/dsh-client-ui-subagent

<!-- study:begin -->
## Scope

This is the browser half of the subagent presentation plugin: for a web client it registers the `subagent` locale dictionary, one session-header lineage slot, one session-header actions contribution (`id: 'subagent-catalog'`, order 10), a read-only composer seat, a `subagentchat` resource protocol plus its builtin right-sidebar tab, and the `sidebar.chat.conversation` slot. Callers get: a breadcrumb switcher that re-roots navigation at the child's parent, a count trigger that opens the direct subagent catalog tree with per-row open/Sidebar-open actions, a read-only replacement composer for children whose address mode is `unknown` or `one-shot`, and an embedded child conversation in the right Sidebar addressed as `dsh-resource://subagentchat/session/<child>?parent=<parent>&mode=<mode>`. The Node half is an empty `apply` whose only job is to appear in the loader.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Node plugin `apply` | Cordis loads `@deepseek-ai/dsh-client-ui-subagent` from a profile | `vendor/dsh-harness/packages/client/ui-subagent/src/index.ts:9` |
| Client plugin `apply` | browser half from `exports["./client"]` / `package.json` `dsh.client`; needs services `sessions`, `uiWorkspace`, `slots`, `locale`, `sidebarRight` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:50` |
| Slot `conversation.session.header.lineage` | parent conversation renders the lineage seat → `SubagentHeaderLineage` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:86` |
| Slot `conversation.session.header.actions` | `id: 'subagent-catalog'`, `order: 10` → `SubagentCatalogAction` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:94` |
| Slot `conversation.composer` | `priority: -10` + `select: selectReadOnlySubagent` → `SubagentReadOnlyComposer` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:108` |
| Slot `conversation.session.header.actions.subagent.footer` | declared list child of the header action; any plugin may contribute | `vendor/dsh-harness/packages/client/ui-subagent/src/client/slots.ts:6` |
| Resource `subagentchat` + tab kind | `ctx.resources.register` / `ctx.sidebarRightTabs.register` inside `registerSidebarChat` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx:173` |
| Exported address helpers | `subagentChatAddress(address)` / `parseSubagentChatAddress(value)` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx:51` |
| Slots `sidebar.right.pane.tab` + `sidebar.chat.conversation` | tab body → `SidebarChatTab`; child conversation host → `ConversationSlotPanel` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx:191` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | lineage hidden on a root | the lineage slot renders nothing; the root conversation gets no breadcrumb switcher | `if (parentId === undefined) return null` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:901` | open a root conversation: no `subagent.address`, no catalog entry for it, `origin !== 'subagent'` | default of the lineage entry point |
| `B02` | parent from the live address | the switcher is rooted at `address.parentSessionId` and marks the current child | `if (address?.childSessionId === lineageSessionId) return address.parentSessionId` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:891` | child opened with `{ parentSessionId, childSessionId, mode }` from the catalog | first arm of the parent-resolution chain |
| `B03` | parent from the projected catalog | a breadcrumb appears for a child that has no address, rooted at the session whose `subagentCatalog` lists it | `if (snapshot.values.subagentCatalog?.some(entry => entry.id === lineageSessionId)) return parentId as SessionId` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:893` | reload a page where only the parent's projection lists the child | second arm; third arm is `summary?.origin === 'subagent' ? summary.parentId : undefined` at `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:896` → B01 |
| `B04` | header count hidden on a child | the `subagent-catalog` control is absent from the header actions band | `if (addressedChild \|\| listedChild) return null` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:848` | open a subagent conversation (addressed or `origin === 'subagent'`) | |
| `B05` | header count on a root (default) | the count trigger renders after the preset label and opens the tree over the root's direct catalog | absence of the predicates above — `return <RootCatalogAction {...props} />` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:849` | root conversation with two catalogued children | default of the header-actions entry point |
| `B06` | trigger hidden when nothing to show | neither the count trigger nor the dropdown renders; an open menu is closed | `if (!visible) return null` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:680` | idle, entry-less catalog without a Team board (`visible` computed at `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:666`) | switcher variant is always visible, so it never takes this path |
| `B07` | catalog read failed | rows are replaced by the error text plus a Retry button that re-reads the projection | `catalog.state === 'error' && (` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:268` | parent projection read fails | Retry calls `refreshProjection(parentSessionId)` at `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:274`; a collapsed child keeps its own alert at `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:429` |
| `B08` | disclosure only for confirmed children | the chevron button exists and ArrowRight/ArrowLeft toggles the branch; otherwise a blank space is reserved | `return entry.mode !== 'external' && (catalogs[entry.id]?.entries.length ?? 0) > 0` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:210` | a child whose own catalog already lists one grandchild | also requires `formatStatus !== 'migration-required'` and `state !== 'migration-required'` (`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:211`-`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:212`) |
| `B09` | external row is inert | the row renders `aria-disabled`, `tabIndex={-1}`, carries no open action, and contributes no activity or completion state | `if (external) return` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:325` | an `entry.mode === 'external'` task | activity label suppressed at `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:297`; external never counts as completed (`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:233`) |
| `B10` | current row shows a check | the trailing column shows a decorative check and no open-in-Sidebar button; external rows get an empty spacer | `const isCurrent = entry.id === currentSessionId` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:284` | the child whose conversation is already displayed | control switch at `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:403`-`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:426`; check is `aria-hidden` (`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:405`) |
| `B11` | catalog refresh scope | only ready, local, non-migrating children get their projection read; nothing else is loaded or replaced | `if (parent?.state !== 'ready') return` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:68` | activate the menu on a parent whose own projection is `loading` | per-child filters: `if (entry.mode === 'external') continue` (`vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:70`), `migration-required`/`error` `continue` at `vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:72`-`vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:74`; reads are sequential, never recursive |
| `B12` | composer claimed read-only | the normal composer is replaced by a `role="status"` panel; title/body come from `readonly.*` for `unknown` or `readonly.oneShot.*` for `one-shot` | `if (subagent.address.mode === 'unknown') return { reason: 'unknown' }` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:41` | open a historical one-shot child (or one whose mode never resolved) | second claim arm `vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:42`; copy switch at `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentReadOnlyComposer.tsx:22`, rendered at `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentReadOnlyComposer.tsx:24` |
| `B13` | composer left alone (default) | the caller keeps its own composer; no read-only panel is rendered | no `reason` claimed — `return null` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:43` | a `continuable` child, or a non-subagent session (`vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:40`) | default of the composer entry point |
| `B14` | chat tab accepted (default) | the resource yields `{ address, reference }`, the tab opens, and the child conversation renders inside `SessionProvider` | `canOpen: address => parseSubagentChatAddress(address) !== undefined` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx:183` | `dsh-resource://subagentchat/session/s-1?parent=p-1&mode=continuable` | reference retained from the address, released in `finally` at `vendor/dsh-harness/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx:114` |
| `B15` | chat address rejected | the tab type reports `canOpen` false so no tab opens; a direct resource open throws | `if (parts.length !== 2 \|\| parts[0] !== 'session') return undefined` | `vendor/dsh-harness/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx:73` | `dsh-resource://subagentchat/session/a/b` | other rejections: wrong protocol/host `vendor/dsh-harness/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx:71`, missing `parent` or non-enumerated `mode` `vendor/dsh-harness/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx:76`; throw at `vendor/dsh-harness/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx:107` |

Not rows, and why: the 1 s `running` ticker (`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:253`-`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:257`) is refresh cadence only; the 150 ms/120 ms hover timers and `pinnedRef` (`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:591`-`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:612`) are pointer timing for the same dropdown; the token/duration formatter thresholds (`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:74`-`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:77`, `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:132`-`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:165`) format one already-chosen value; the singular/plural count key choice (`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:555`) is one count with two strings; `console.error` in `prepareLevel` (`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:530`) is logging; `isAbortRequested` (`vendor/dsh-harness/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx:108`) is an unobservable cancellation guard.

## Selection paths

```mermaid
flowchart TD
  E1(["slot conversation.composer"])
  E2(["slot conversation.session.header.actions"])
  E3(["slot conversation.session.header.lineage"])
  E4(["resource dsh-resource://subagentchat/session/..."])

  E1 --> C1["if (subagent === undefined || subagent === null) return null<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:40"]
  C1 -- "yes" --> B13["B13 composer left alone (default)"]
  C1 -- "no" --> C2["if (subagent.address.mode === 'unknown') return { reason: 'unknown' }<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:41"]
  C2 -- "yes" --> B12["B12 composer claimed read-only"]
  C2 -- "no" --> C3["if (subagent.address.mode === 'one-shot') return { reason: 'one-shot' }<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:42"]
  C3 -- "yes" --> B12
  C3 -- "no" --> B13

  E2 --> H1["if (addressedChild || listedChild) return null<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:848"]
  H1 -- "yes" --> B04["B04 header count hidden"]
  H1 -- "no" --> H2["if (!visible) return null<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:680"]
  H2 -- "yes" --> B06["B06 trigger hidden when empty"]
  H2 -- "no" --> B05["B05 count trigger + direct catalog (default)"]
  B05 -- "activate menu" --> P68["if (parent?.state !== 'ready') return<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:68"]
  P68 -- "not ready" --> B11["B11 refresh scope"]
  P68 -- "ready" --> P70["if (entry.mode === 'external') continue<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:70"]
  P70 -- "external / migration-required / error" --> B11
  P70 -- "local child" --> P268["catalog.state === 'error'<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:268"]
  P268 -- "yes" --> B07["B07 error notice + Retry"]
  P268 -- "no" --> P282["entry.mode === 'external'<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:282"]
  P282 -- "yes" --> B09["B09 external row inert"]
  P282 -- "no" --> P284["entry.id === currentSessionId<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:284"]
  P284 -- "yes" --> B10["B10 current row shows a check"]
  P284 -- "no" --> P210["entry.mode !== 'external' && (catalogs[entry.id]?.entries.length ?? 0) > 0<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:210"]
  P210 -- "yes" --> B08["B08 disclosure toggles branch"]
  P210 -- "no" --> LEAF["row without disclosure"]

  E3 --> L1["if (parentId === undefined) return null<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:901"]
  L1 -- "yes" --> B01["B01 lineage hidden on a root"]
  L1 -- "no" --> L2["address?.childSessionId === lineageSessionId<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:891"]
  L2 -- "yes" --> B02["B02 parent from the live address"]
  L2 -- "no" --> L3["snapshot.values.subagentCatalog?.some(entry => entry.id === lineageSessionId)<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:893"]
  L3 -- "yes" --> B03["B03 parent from the projected catalog"]
  L3 -- "no" --> L4["summary?.origin === 'subagent'<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:896"]
  L4 -- "yes" --> SW["switcher rooted at summary.parentId"]
  L4 -- "no" --> B01

  E4 --> A1["canOpen: address => parseSubagentChatAddress(address) !== undefined<br/>vendor/dsh-harness/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx:183"]
  A1 -- "yes" --> B14["B14 chat tab accepted (default)"]
  A1 -- "no" --> B15["B15 chat address rejected"]
```

## Invariants and traps

- The composer selector must only claim `unknown` and `one-shot`; returning a reason for `continuable` silently removes the caller's composer — enforced at `vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:41`-`vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:43`.
- The footer slot only renders because it is declared in the header action registration's `children` (`vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:105`) *and* declared in `SlotMap` (`vendor/dsh-harness/packages/client/ui-subagent/src/client/slots.ts:6`); registering either one alone fails at load or renders nothing.
- `footerAvailable` is the reason the Subagents section header exists at all: it is a live `HostObservable` over the footer slot (`vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:82`-`vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:85`) gated into `hasSharedTasks`/`hasBoardContent` at `vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:866`-`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:867`.
- Row identity is the Session id for navigation and Sidebar addresses; only the visible name switches to `entry.name` for `continuable`/`external` (`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:217`), so a labelled row never changes what gets opened.
- A `migration-required` projection that still carries `subagentCatalog` is presented as `ready` (`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:515`), while a `migration-required` child suppresses its disclosure (`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:211`-`vendor/dsh-harness/packages/client/ui-subagent/src/client/SubagentHeaderLineage.tsx:212`) and its refresh (`vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:72`-`vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:74`); all three must move together.
- The Sidebar chat resource retains the child's `SessionReference` from the address alone and releases it in `finally` (`vendor/dsh-harness/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx:109`-`vendor/dsh-harness/packages/client/ui-subagent/src/client/sidebar-chat/index.tsx:115`); keeping the release out of `finally` leaks a reference when the tab closes mid-stream.
- `zh` is the key-set source of truth (`vendor/dsh-harness/packages/client/ui-subagent/src/client/locales.ts:7`, `vendor/dsh-harness/packages/client/ui-subagent/src/client/locales.ts:109`) and the other seven dictionaries are typed against it, so a new copy key is a compile error until all eight are filled; register them together at `vendor/dsh-harness/packages/client/ui-subagent/src/client/index.ts:51`.
- The package description and `vendor/dsh-harness/packages/client/ui-subagent/README.md:12` advertise an `@` reference source, but no code in `src/` implements one while `dsh.client.inject` still lists `@deepseek-ai/dsh-client-ui-input-trigger` (`vendor/dsh-harness/packages/client/ui-subagent/package.json:39`) — not enforced; treat the `@` claim as stale.

## Verify

```
cd vendor/dsh-harness
pnpm exec vitest run packages/client/ui-subagent/tests   # 3 specs: apply wiring, catalog UI, sidebar chat
pnpm --filter @deepseek-ai/dsh-client-ui-subagent bundle # rebuild lib/client.js before probing a live server
```

Not run in this study (read-only snapshot).

## Nested package roots

None — this directory is a leaf; `src/client/sidebar-chat/` owns a tab and a resource but has no manifest, so no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-subagent`
<!-- study:end -->
