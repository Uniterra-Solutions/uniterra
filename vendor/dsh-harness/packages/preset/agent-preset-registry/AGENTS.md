# @deepseek-ai/dsh-agent-preset-registry

<!-- study:begin -->
## Scope

Callers get a roster of declaratively declared Agent presets and a way to bind a live Agent's composition to one retained revision of one of them. `register` mounts each declaration as its own scoped Cordis plugin tree; a declaration that fails validation or activation stays visible in the roster with a `broken` diagnostic rather than disappearing, while `resolve`/`readDocument`/`list`/`select` expose that state to the remote client and to `dsh-agent`. The registry owns revision lifetimes (Agents and temporary reads retain a tree), the `agentPreset` session projection that records which preset a session actually runs, and the display fold that localizes shipped preset copy. It does not scan directories or write declarations: definitions arrive as plugin rows from `dsh-agent-preset` rows in a profile.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service `ctx.agentPresets` | `ctx.plugin(AgentPresets, { default: 'standard' })` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:54` |
| register a declaration | `await ctx.agentPresets.register({ id, name?, description?, order?, plugins })` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:97` |
| roster (local) | `await ctx.agentPresets.list()` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:193` |
| remote `list` | `remoteExportList()` → `{ presets: [{ id, isDefault, broken? }] }` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:210` |
| resolve an identity | `await ctx.agentPresets.resolve(id?)` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:220` |
| remote `read` | `readDocument(agentPreset)` → entry-list YAML | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:233` |
| remote `select` | `await ctx.agentPresets.select(agent, agentPreset)` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:364` |
| bind / rebind an Agent | `await ctx.agentPresets.mount(ctx, id?)`, `await ctx.agentPresets.recompose(ctx, id)` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:297` |
| inherit a parent revision | `ctx.agentPresets.composeFrom(ctx, parent)` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:313` |
| read a bound preset / service | `composedPreset(ctx)`, `serviceFor(agent, name)` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:333` |
| retained-revision lease | `await ctx.agentPresets.acquireScope(id?)` (async-disposable) | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:389` |
| retained revisions | `inspectCompositions(ctx?)` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:180` |
| composition rows | `compositionInventory()` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:403` |
| recorded session preset | `presetForSession(session)`, `defaultId` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:89` |
| session projection | `sessionProjections.register(agentPresetProjectionDefinition)` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/session.ts:37` |
| display fold (subpath `./display`) | `presetDisplayText(preset, t)`, `isBuiltInPreset(preset)` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/display.ts:63` |
| mount primitives (subpath `.`) | `mountPreset(ctx, id, plugins)`, `auditRows(tree)`, `leakedServices(ctx, fiber)` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/mount.ts:204` |
| inventory primitives | `definitionComposition(rows, eval)`, `mountedCompositionRows(tree)` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/composition-inventory.ts:174` |
| event `agent-preset/selected` | emitted `(sessionId, agentPreset)` after a committed selection | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:77` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | empty id rejected | `register` rejects; no roster row appears | `!definition.id.trim()` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:99` | `register({ id: '  ', plugins: [] })` | plain `Error`, not a `RemoteError` |
| `B02` | duplicate id rejected | second `register` throws `Duplicate agent preset: <id>`; the first stays live | `this.definitions.has(definition.id)` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:100` | two declarations both with `id: 'standard'` | the check reads the map before the row is inserted (:102) |
| `B03` | invalid declaration kept visible | roster/`resolve`/`compositionInventory` row carries `broken` = validation message; no generation retained | `problem !== undefined` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:124` | `plugins: [1]` → `row 1 is not a plugin row (expected a map with a "name")` | `register` still resolves with its disposer; message from `entryListProblem` (`src/definition.ts:18`) |
| `B04` | failed composition rows | same `broken` field, one line per row; bindings to the definition refuse | `audit.failed.length > 0` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/mount.ts:212` | a plugin whose `apply` throws `refused` | `auditRows` also marks a row with no fiber `never started` (`src/mount.ts:141`) |
| `B05` | leaked service rejected | definition is broken; the service never reaches `agent.ctx`; message names the leaks | `leaked.length > 0` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/mount.ts:213` | `global-service` publishing `fixtureService` without `isolate` | `leakedServices` compares root-realm symbols; isolate realms are excluded (`src/mount.ts:69-83`) |
| `B06` | pending Host service | `broken` reads `... waiting for <name>`; a still-activating Host provider clears it on a later read; new bindings refuse meanwhile | `audit.pending.length > 0` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:156` | plugin injecting `serviceThatDoesNotExist` that the composition does not supply | awaits `owner.loader.await()` then re-audits (:157-159); the tree stays mounted, unlike `B04`/`B05` |
| `B07` | saved default wins | every omitted id resolves to the Settings-edited `selectedDefault`, else deployment `default`; remote `list` marks that row `isDefault` | `this.config.selectedDefault.get() ?? this.config.default` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:82` | live config `{ default: 'standard' }` + `selectedDefault: 'minimal'` → `resolve()` returns `minimal` | default path for `resolve` (:221), `retain` (:249), remote `list` (:212); `selectedDefault` is `volatile` (`src/preset.ts:17`) |
| `B08` | unknown id | `agent-preset/not-found` RemoteError carrying `available` ids | `record === undefined` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:223` | `resolve('nope')` | same error from `readDocument` (:236) and `retain` (:251) |
| `B09` | selection locked | `agent-preset/locked`; nothing mounted, nothing logged | `boundary.openTurnStartSeq !== null \|\| boundary.lastTurn > 0` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:368` | `select(agent, 'minimal')` after one turn | boundary from `agents.turnBoundaryOf` (:367) |
| `B10` | selection no-op | returns the id; appends no `agent-preset/selected` and emits no `tools/change` | `current !== undefined && this.generationFor(agent.ctx) === current` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:372` | blank session already records `standard` and runs that revision, then `select(agent, 'standard')` | also requires `this.agentPresetProjectionHandle.stateOf(agent.session) === agentPreset` (:373) |
| `B11` | broken preset refuses binding | `agent-preset/invalid` with `reason` = diagnostic text; `mount`/`select`/`acquireScope` fail | `broken !== undefined \|\| generation === undefined` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:257` | `mount(scope.ctx, 'invalid')` on a preset blocked by `B04` or `B06` | retries while the definition object was replaced (:255); `reason` is the `broken` text |
| `B12` | preset-free child | `composeFrom` returns `undefined`; no binding and no error | `generation === undefined` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:315` | subagent child whose parent Agent has no retained revision | throws `Parent preset revision is unavailable` when the parent reports a preset (:316); throws `Child already joined a preset` when the child already has a binding (:324) |
| `B13` | roster order | `list` and remote `list` return ascending `order`, unnumbered rows last, ties by id | `(a.order ?? Infinity) - (b.order ?? Infinity) \|\| a.id.localeCompare(b.id)` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:204` | presets `{ id:'b', order:2 }`, `{ id:'a' }` → `b` before `a` | `order` is optional in `PresetDefinition` (`src/definition.ts:9`) |
| `B14` | localized shipped copy | a shipped id without a published `name` renders dictionary copy; anything else passes declaration metadata through untranslated | `isBuiltInPreset(preset) ? BUILT_IN_PRESET_KEYS[preset.id] : undefined` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/display.ts:67` | preset `{ id: 'standard' }` (no `name`) → `t('presetStandardName')` | key table at `src/display.ts:40-45`; fallback is `preset.name ?? preset.id` (:70) |
| `B15` | composition rows source | `compositionInventory` rows come from flattened declaration YAML before any mount, from the live tree afterwards (evaluated `enabled`, `fiberState`) | `record.generation === undefined ? ('rows' in read ? read.rows : []) : mountedCompositionRows(record.generation.mount.tree)` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:411` | never-mounted preset with `disabled: !!js process.platform !== 'win32'` → `enabled: 'conditional'` | declared path calls `definitionComposition` with an evaluator that throws `Inactive definition` (:407); flattening at `src/composition-inventory.ts:174` |

## Selection paths

Default precedence, in the order the code applies it: an omitted id becomes `B07` (saved default over deployment default) before any lookup can miss (`B08`); a pending row (`B06`) is reported as `broken` before `retain` turns the same text into `B11`; `select` checks the turn boundary (`B09`) before the idempotent shortcut (`B10`). A definition that failed validation (`B03`) or activation (`B04`, `B05`) keeps its roster row and reaches callers through `broken`.

```mermaid
flowchart TD
  E1(["ctx.agentPresets.register(definition)<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:97"]) --> P1
  P1{"!definition.id.trim()<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:99"} -->|"yes"| B01["B01 empty id rejected"]
  P1 -->|"no"| P2{"this.definitions.has(definition.id)<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:100"}
  P2 -->|"yes"| B02["B02 duplicate id rejected"]
  P2 -->|"no"| P3{"problem !== undefined<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:124"}
  P3 -->|"yes"| B03["B03 invalid declaration kept visible"]
  P3 -->|"no"| MP{"audit.failed.length > 0<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/mount.ts:212"}
  MP -->|"yes"| B04["B04 failed composition rows"]
  MP -->|"no"| LK{"leaked.length > 0<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/mount.ts:213"}
  LK -->|"yes"| B05["B05 leaked service rejected"]
  LK -->|"no"| OK(["generation retained; register resolves with its disposer"])
```

```mermaid
flowchart TD
  E2(["resolve(id?) / list() / mount(ctx, id?) / acquireScope(id?)<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:193"]) --> D1{"this.config.selectedDefault.get() ?? this.config.default<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:82"}
  D1 -->|"override recorded"| B07["B07 saved default wins"]
  D1 -->|"no override"| DFLT(["deployment default<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:82"])
  DFLT --> NF{"record === undefined<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:223"}
  NF -->|"yes"| B08["B08 agent-preset/not-found"]
  NF -->|"no"| DG{"audit.pending.length > 0<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:156"}
  DG -->|"yes"| B06["B06 pending Host service"]
  DG -->|"no"| RB{"broken !== undefined || generation === undefined<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:257"}
  RB -->|"yes"| B11["B11 broken preset refuses binding"]
  RB -->|"no"| OK(["revision retained"])
  E3(["ctx.agentPresets.select(agent, agentPreset)<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:364"]) --> LOCK{"boundary.openTurnStartSeq !== null || boundary.lastTurn > 0<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:368"}
  LOCK -->|"yes"| B09["B09 selection locked"]
  LOCK -->|"no"| NO{"current !== undefined && this.generationFor(agent.ctx) === current<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:372"}
  NO -->|"yes"| B10["B10 selection no-op"]
  NO -->|"no"| SEL(["recompose, then append agent-preset/selected"])
  E4(["ctx.agentPresets.composeFrom(ctx, parent)<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:313"]) --> CG{"generation === undefined<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:315"}
  CG -->|"yes"| B12["B12 preset-free child"]
  CG -->|"no"| JOIN(["child joins the parent's revision"])
  E5(["ctx.agentPresets.list()<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:193"]) --> SO{"(a.order ?? Infinity) - (b.order ?? Infinity) || a.id.localeCompare(b.id)<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:204"}
  SO --> B13["B13 roster order"]
  E6(["presetDisplayText(preset, t)<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/display.ts:63"]) --> BI{"isBuiltInPreset(preset) ? BUILT_IN_PRESET_KEYS[preset.id] : undefined<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/display.ts:67"}
  BI -->|"keys defined"| B14["B14 localized shipped copy"]
  BI -->|"keys undefined"| OWN(["declaration name/id, untranslated"])
  E7(["ctx.agentPresets.compositionInventory()<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:403"]) --> CI{"record.generation === undefined ? ('rows' in read ? read.rows : []) : mountedCompositionRows(record.generation.mount.tree)<br/>vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:411"}
  CI --> B15["B15 composition rows source"]
```

## Invariants and traps

- A generation is disposed only when it is both retired and unused (`if (!generation.retired || generation.users !== 0) return`, `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:165`); an outstanding `acquireScope` lease or Agent binding therefore keeps a retired tree alive. `mount` decrements its own reference in `finally`, so the binding must hold the surviving one (`vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:302-305`).
- A rebind moves the child's parent scope link before releasing the old generation (`vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:271-278`). Reversing that order would dispose a scope the child still points at.
- `select` serializes per Agent id on the `switches` promise chain (`vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:366`, cleanup at :380-382); two concurrent selections of one Agent therefore run in order, and the later append is the recorded one.
- `recompose` emits `tools/change` after a successful mount and only logs a throwing observer (`vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:352-353`): a selection can succeed while a tools listener failed.
- `diagnostic` waits on `record.ready` before reading `record.generation` (`vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:151-153`); the comment at :146-147 warns callers not to run it inside a Host row's own activation, whose settlement it awaits.
- `auditRows` awaits the tree before classifying rows (`vendor/dsh-harness/packages/preset/agent-preset-registry/src/mount.ts:135`), and only a row whose `inject` names a service absent from `fiber.ctx` becomes `pending` (`:152`). Treating that as failed would turn a late Host provider into a permanent failure.
- `PresetTree.commit` is a no-op (`vendor/dsh-harness/packages/preset/agent-preset-registry/src/mount.ts:23`): mounting never writes preset declarations, so the profile configuration editor remains the only persistence path.
- `presetForSession` reads the projection, not the creation header (`vendor/dsh-harness/packages/preset/agent-preset-registry/src/session.ts:40`): a committed selection supersedes the header's `agentPreset`, and `agent-preset/selected` is the only event that advances the projection (`:41-43`).
- `readDocument` dumps with the Loader's `entryListSchema` (`vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:242`), so `!!js` disabled conditions round-trip as expressions rather than serialized objects.
- `serviceFor` answers `undefined` when the context is not under a retained revision (`vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:342`); ordinary `ctx.get` lookup still selects the Host realm, so preset services are visible only through `serviceFor` and only when they were published inside an `isolate` realm.
- `inspectCompositions(ctx)` returns `[]` for an Agent context with no binding in this registry (`vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:182`), not the list of all revisions.
- Only `agent-preset/selected` session events are re-emitted on the registry context (`vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:77`); every other session event passes through unforwarded.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/preset/agent-preset-registry/tests/display.spec.ts   # pure display fold, cheapest
pnpm vitest run packages/preset/agent-preset-registry/tests                   # registry, mount, session, inventory, tool executors
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/preset/agent-preset-registry`
<!-- study:end -->
