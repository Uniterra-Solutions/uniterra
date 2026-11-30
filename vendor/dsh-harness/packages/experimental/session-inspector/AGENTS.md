# session-inspector

<!-- study:begin -->
## Scope

A Client-only developer panel: it contributes a Session-bound Sidebar page that renders the selected
Session's **raw event log** or its **Chat group/node structure** as a virtualized, foldable table, plus a
raw-data detail pane, a type filter, and a crosshair picker that maps a Chat element back to a table row.
Callers are the Developer-tools bundle that mounts the plugin, the Sidebar slot host that mounts the pane per
`SessionId`, and the GUI developer reading rows. The package takes no configuration, exposes no tool and
mutates no Session data; its Host half is deliberately empty, so every observable behaviour is a browser-side
projection of snapshots owned by `dsh-session`, `dsh-api-session-controller`, `dsh-client-ui-chat` and
`dsh-client-ui-conversation`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn: Host `apply()` | Host discovery imports the package root (`lib/index.js`) | `vendor/dsh-harness/packages/experimental/session-inspector/src/index.ts:4` |
| exported fn: Client `apply(ctx)` | Cordis calls the `./client` entry once per profile; `inject` names the six required services | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/index.ts:16` |
| event: Sidebar page type `session-inspector-log` | Sidebar new-tab menu / guide entry titled `tab.title`, `order: 60` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/index.ts:28` |
| event: slot `sidebar.right.pane.tab` key `@deepseek-ai/dsh-experimental-session-inspector` | Sidebar mounts the pane for one `SessionId` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/index.ts:33` |
| component: `SessionInspectorView` | the pane body: presentation `<select>` + crosshair button + `InspectorTable` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/View.tsx:47` |
| component: `InspectorTable` | row table, detail pane, type filter, Load earlier | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/InspectorTable.tsx:112` |
| fn: `sessionLogChatTarget` | log row → Chat coordinates for reveal | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/chat-target.ts:25` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | Host half inert | Host loading contributes no service, tool, command or event; the panel exists only in the Client bundle | `export function apply(): void {}` | `vendor/dsh-harness/packages/experimental/session-inspector/src/index.ts:4` | a Host profile resolving the package root export | default of the Host entry; `dsh.client.platform: "web"` (`vendor/dsh-harness/packages/experimental/session-inspector/package.json:38`) is what loads the other half |
| `B02` | Session log tab | the Sidebar offers a page of kind `session-inspector-log` titled `tab.title` (and a guide item at `order: 60`); removing the plugin removes the page | `ctx.effect(() => ctx.sidebarRightTabs.register({` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/index.ts:28` | opening the sidebar's new-tab menu in a web profile with the Developer-tools bundle | default of the Client entry; the localized title comes from `ctx.locale.bind(NS)` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/index.ts:26`) |
| `B03` | Unknown Session error | the pane fails with `session-inspector: unknown Session <id>` instead of rendering an empty table | ``if (binding === undefined) throw new Error(`session-inspector: unknown Session ${sessionId}`)`` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/index.ts:37` | the page is restored for a Session the controller has already dropped | failure path; the throw is inside the slot `inject`, so it surfaces per pane, not per plugin |
| `B04` | No main Chat for this Session | `chatRoot` resolves `undefined`, so picking and reveal have no target even though the table renders | `ctx.uiSession.adapter.current.getSnapshot().key === sessionId ? mainChatRoot() : undefined` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/index.ts:43` | Inspector tab open for Session A while Session B is displayed in the main column | cross: `dsh-client-ui-session` owns `adapter.current`; the gate is re-read per pick, so switching the main Session takes effect without remount |
| `B05` | Pick refused | no mask is installed, the crosshair toggles back off and the panel shows `picker.noChat` | `if (root === undefined \|\| !displayed(root) \|\| !displayed(this.owner)) return false` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/chat-node/picker.ts:35` | clicking the crosshair while the Chat column is CSS-hidden behind another View | the `false` return reaches `if (stopPicking === undefined) { setPicking(false); setPickFailed(true) }` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/View.tsx:74`) |
| `B06` | Pick misses the table | the mask stays armed, the panel shows `picker.noMatch`, and the next click may still match | `if (key === undefined) { setPickFailed(true); return false }` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/View.tsx:68` | picking a tool-call box whose log row is outside the loaded window | `pickRow` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/index.ts:61`) and `InspectorChatPicker.click` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/chat-node/picker.ts:148`) both treat `false` as "keep picking", not "cancel" |
| `B07` | Raw log default | the pane opens in `session-log`; the selector labels it `view.sessionLog` and the table has the UTC time column | `const [mode, setMode] = useState<InspectorPresentation>('session-log')` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/View.tsx:48` | first open of the tab for any Session | default of the View entry; any selector value other than `'chat-node'` maps back to `session-log` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/View.tsx:80`), and `<InspectorTable key={mode}` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/View.tsx:91`) remounts the table, so switching clears selection, filter, disclosure and reserved space |
| `B08` | Turn/Step grouping | records between `turn/start` and `turn/end`, and nested `step/start`–`step/end`, get a parent key and depth; the start record is the sticky header and the end record stays a child | `switch (event.type) {` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/groups.ts:19` | `turn/start` → `step/start` → `tool/call` → `step/end` → `turn/end` | the non-matching arm inherits the open range: `return this.child(row, this.step ?? this.turn)` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/groups.ts:40`), which leaves depth 0 when neither is open; starts are never synthesized, so loading an earlier start adds ancestry to existing rows |
| `B09` | Block folds at end | a `block-start` row opens, its deltas nest under it, and `block-end` flips that header to collapsed; a folded reasoning header shows `blockType: reasoning · <joined deltas>` | `if (chunk.type === 'block-end') {` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/stream.ts:66` | a reasoning block whose `block-end` arrives while the user watches | opening is `if (chunk.type === 'block-start') {` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/stream.ts:48`); the summary is bounded by `INSPECTOR_PREVIEW_LIMIT` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/stream.ts:75`) and updates the block-start record only (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/model.ts:214`) |
| `B10` | Append or rebuild | a contiguous append keeps existing row objects, the grouping cursor and fold state; any other revision drops the hierarchy and rebuilds every root | `const append = window.revision === this.revision + 1 && window.change.kind === 'append'` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/model.ts:138` | Load earlier (a pagination revision) after a few live appends | rebuild branch is `if (!append) { this.roots.length = 0; ... }` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/model.ts:139`); settlement is a pre-step that maps a durable `seq` onto its `attempt:` root (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/model.ts:136`) and is pruned when the row leaves the window (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/model.ts:150`) |
| `B11` | Log pick precedence | a picked Chat element resolves to the first available of: matching `tool/call`, exact `anchorSeq`, owning Assistant row, `step/start`, `turn/start`, any event in the same Turn/Step | `const entry = call ?? anchor ?? assistant ?? step ?? turn ?? entries.find(sameStep)` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/model.ts:82` | picking a tool-call box in Chat while the Raw log table is shown | order is precedence, not scoring; a reasoning `groupPart` then re-targets the owning stream's first reasoning `block-start` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/model.ts:93`), and `undefined` at `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/model.ts:83` is what surfaces `picker.noMatch` |
| `B12` | Unlisted Chat nodes as roots | materialized Nodes that no loaded group lists appear as depth-0 rows inserted at their `anchorSeq`, not appended after the last Turn | `const unlisted = (nodes ?? []).filter(node => !included.has(node.key))` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/chat-node/model.ts:159` | a hidden Node between two grouped Turns | insertion loop is `while (node !== undefined && node.anchorSeq <= anchor)` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/chat-node/model.ts:164`), flushed by `addUnlistedBefore(Infinity)` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/chat-node/model.ts:195`); group membership is never invented under a group row |
| `B13` | Type filter | empty or all-stars query lists every row; a non-empty fragment keeps matching rows plus their ancestors, expands those ancestors, mutes context rows and changes the count to `matches / total` | `return !this.active \|\| (type !== undefined && type.toLowerCase().includes(this.needle))` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/type-filter.ts:35` | `delta` typed into the Type header, confirmed with Enter | default is the inactive arm, and quoting `*delta*` equals `delta` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/type-filter.ts:19`); count text at `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/InspectorTable.tsx:282`; confirming resets selection, disclosure and reserved space (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/InspectorTable.tsx:246`), and revealing a row outside the filter clears it (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/InspectorTable.tsx:160`) |
| `B14` | Load earlier control | the button exists only while the Session reports more history and is disabled while a page loads; a rejected load becomes a `role="alert"` paragraph instead of an unhandled rejection | `{hasMore && <button` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/InspectorTable.tsx:283` | a Session whose window is fully loaded: no button at all | the disabled predicate is `disabled={loading}` on the same line; the catch is `void loadOlder().catch((error: unknown) => { setFailure(String(error)) })` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/InspectorTable.tsx:286`) |
| `B15` | Serialization failure | the detail pane shows `table.rawError` plus the error message, the row stays selected and the table keeps rendering | `return { text: error instanceof Error ? error.message : String(error), failed: true }` | `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/raw-json.ts:42` | a record holding a throwing `toJSON` | `failed` drives the text at `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/InspectorTable.tsx:329` and `role="alert"` at `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/InspectorDetails.tsx:72`; Map/Set, bigint and cycles are handled before the throw (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/raw-json.ts:16`, `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/raw-json.ts:27`) |

Excluded, with reason: the Chat-model re-render guard `if (!force && chat?.order === this.order`
(`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/chat-node/model.ts:115`) is
render suppression with no caller-visible field; the per-binding source cache `if (sources === undefined) {`
(`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/index.ts:39`) is an internal memo
(a new binding builds new models, the same binding reuses them); `settledRoots` write-then-prune is a mapping,
not a branch the caller can see; and the React keys on the object-tree subtrees
(`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/InspectorTable.tsx:332`,
`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/InspectorTable.tsx:341`) only
choose remount timing.

## Selection paths

```mermaid
flowchart TD
  H(["Host discovery imports the package root"])
  H --> PH{"export function apply(): void {}<br/>vendor/dsh-harness/packages/experimental/session-inspector/src/index.ts:4"}
  PH -- "inert" --> B01["B01 host half inert"]

  C(["Client plugin apply(ctx)"])
  C --> PC{"ctx.effect(() => ctx.sidebarRightTabs.register({<br/>vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/index.ts:28"}
  PC -- "registers" --> B02["B02 Session log tab"]

  S(["sidebar.right.pane.tab inject(sessionId)"])
  S --> P3{"if (binding === undefined) throw new Error(`session-inspector: unknown Session ${sessionId}`)<br/>vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/index.ts:37"}
  P3 -- "yes" --> B03["B03 unknown Session error"]
  P3 -- "no" --> P4{"ctx.uiSession.adapter.current.getSnapshot().key === sessionId ? mainChatRoot() : undefined<br/>vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/index.ts:43"}
  P4 -- "undefined" --> B04["B04 no main Chat"]
  P4 -- "element" --> V(["SessionInspectorView"])

  V --> P7{"const [mode, setMode] = useState<InspectorPresentation>('session-log')<br/>vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/View.tsx:48"}
  P7 -- "initial" --> B07["B07 Raw log default"]

  V --> P5{"if (root === undefined || !displayed(root) || !displayed(this.owner)) return false<br/>vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/chat-node/picker.ts:35"}
  P5 -- "true" --> B05["B05 pick refused"]
  P5 -- "false" --> P6{"if (key === undefined) { setPickFailed(true); return false }<br/>vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/View.tsx:68"}
  P6 -- "yes" --> B06["B06 pick miss"]
  P6 -- "no" --> R(["row revealed"])

  L(["SessionLogModel.accept(window)"])
  L --> P10{"const append = window.revision === this.revision + 1 && window.change.kind === 'append'<br/>vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/model.ts:138"}
  P10 -- "append" --> B10["B10 incremental append"]
  P10 -- "rebuild" --> B10
  L --> PG{"switch (event.type) {<br/>vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/groups.ts:19"}
  PG -- "turn/start, step/start" --> B08["B08 Turn/Step grouping"]
  PG -- "default: open range" --> B08
  L --> P11{"const entry = call ?? anchor ?? assistant ?? step ?? turn ?? entries.find(sameStep)<br/>vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/model.ts:82"}
  P11 -- "resolved" --> B11["B11 log pick precedence"]
  P11 -- "undefined" --> NOMATCH(["picker.noMatch path"])

  ST(["AssistantLogStream.append(chunk)"])
  ST --> P9{"if (chunk.type === 'block-end') {<br/>vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/stream.ts:66"}
  P9 -- "yes" --> B09["B09 block folds"]
  P9 -- "no" --> B09

  N(["ChatNodeModel.refresh()"])
  N --> P12{"const unlisted = (nodes ?? []).filter(node => !included.has(node.key))<br/>vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/chat-node/model.ts:159"}
  P12 -- "non-empty" --> B12["B12 unlisted nodes as roots"]

  T(["InspectorTable"])
  T --> P13{"return !this.active || (type !== undefined && type.toLowerCase().includes(this.needle))<br/>vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/type-filter.ts:35"}
  P13 -- "needle non-empty" --> B13["B13 type filter"]
  P13 -- "inactive" --> ALLROWS(["every row listed"])
  T --> P14{"{hasMore && <button<br/>vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/InspectorTable.tsx:283"}
  P14 -- "hasMore" --> B14["B14 Load earlier shown"]

  D(["InspectorDetails"])
  D --> P15{"return { text: error instanceof Error ? error.message : String(error), failed: true }<br/>vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/raw-json.ts:42"}
  P15 -- "throws" --> B15["B15 serialization failure message"]
```

## Invariants and traps

- A manual fold is valid only for the lifecycle state in which it was made: `return choice !== undefined && choice.state === row.disclosure ? choice.collapsed : row.disclosure === 'closed'` — so the automatic `block-end` collapse silently overrides an earlier user expansion. Enforced at `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/table-model.ts:28`.
- Property descriptors are read, never invoked: `'value' in descriptor ? {} : { accessor: true }` labels a getter/setter without calling it, and the tree prints that label instead of a value. Enforced at `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/object-value.ts:32` and `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/InspectorObjectTree.tsx:69`.
- Chat objects are matched by `data-chat-*` attributes only, most specific first: `const box = call ?? node ?? group ?? turnElement`. Rendered text is never compared, so changing copy in Chat cannot move a pick or a reveal. Enforced at `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/chat-node/pick-match.ts:34`.
- A pick or reveal must not load history or switch the active View: the revealer returns immediately when the Chat column is absent (`if (root === undefined) return`), and no caller calls `loadOlder` from these paths. Enforced at `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/chat-node/reveal.ts:39`.
- Reduced motion changes the reveal, not the target: smooth scroll plus flash is skipped in favour of `scrollIntoView({ behavior: 'instant' })` when the media query matches. Enforced at `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/chat-node/reveal.ts:54`.
- Only the selected presentation subscribes: the View passes one `useRows`/`useRecord` pair per mode (`chat ? props.useChatRows : props.useLogRows`, `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/View.tsx:94`), and `ChatNodeModel` activates the Chat view only on its first subscriber — subscribing both doubles Session work and re-opens a View nobody is looking at. Enforced at `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/chat-node/model.ts:83`.
- Plugin unload must not call panel callbacks: `disposed` makes `pickChat` return `undefined` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/index.ts:46`) and `InspectorChatPicker.dispose` releases DOM without invoking `cancelled` (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/chat-node/picker.ts:67`); only the explicit `cancel` path calls the panel. Enforced at `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/chat-node/picker.ts:119`.
- One picker per plugin instance: the previous gesture is cancelled before a new mask is installed (`activePicker?.cancel()`), while two separate plugin loads do not cancel each other. Enforced at `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/index.ts:47`.
- A log row keeps its identity only while it is inside the loaded window: `settledRoots` maps a settled `seq` to its `attempt:` key and `prune` deletes the mapping with the row — re-deriving a key from `attempt:` after pagination produces a row that no longer exists. Enforced at `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/session-log/model.ts:150`.
- Automatic closure keeps the viewport: the surviving row is re-anchored and freed space is reserved below the data (`bottomPadding`), not above it. Enforced at `vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/table-layout.ts:56`.
- Not enforced: nothing checks that `data-chat-node-key` / `data-chat-call-id` values are still registered Chat identities. The Inspector treats DOM strings as untrusted coordinates and resolves them against current snapshots, so a stale attribute degrades to "no match" rather than an error (`vendor/dsh-harness/packages/experimental/session-inspector/src/client/views/objects.ts:8`).

## Verify

```
pnpm vitest run packages/experimental/session-inspector/tests
pnpm --filter @deepseek-ai/dsh-experimental-session-inspector run bundle
```

The suites are `*.client.spec.ts(x)` under `tests/` (table geometry, grouping, picker, reveal, filter, object
tree). They mount through `@deepseek-ai/dsh-client-test-runtime` and need no build of the package.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/` and `locale/` carry no
`package.json`, and every `src/**` module is imported by this package's own entry points.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/session-inspector`
<!-- study:end -->
