# skill-filesystem

<!-- study:begin -->
## Scope

This package is the `ctx.skills` provider that turns on-disk skill files into the agent's skill catalog. Its caller is the skill registry `dsh-skill` (or a consumer of it such as `tool-skill`): the provider answers a cwd-sensitive `list()` with ranked candidates discovered from project, custom, user, and bundled roots, and a `get()` with the current file body plus a resource base. It also watches those roots and invalidates the registry when the catalog may have changed, and it lets a first-party `write`/`edit` invalidate immediately. It does not render, rank-merge, or invoke skills — `dsh-skill` owns merge and precedence, `dsh-tool-skill` owns model-facing presentation.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin (mount) | `- name: '@deepseek-ai/dsh-skill-filesystem'` (named `name` / `inject` / `Config` / `apply`, no default export) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:133` |
| Provider catalog | `ctx.skills.list({ cwd, signal })` → `SkillCandidate[]` or `{ candidates, complete }` | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:185` |
| Skill body load | `ctx.skills.get(candidate, { signal })` → `SkillDefinition \| undefined` | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:216` |
| First-party mutation invalidation | `ctx.emit('fs/observed', target, _observation, actor)` from `dsh-fs` | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:142` |
| Teardown | provider effect disposer / `control.signal` abort → `dispose()` | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:139` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | default root set | candidates carry `source`/`rank` from `<project>/.dsh/skills` (100), `<project>/.agents/skills` (200), each `customSkillDirs` entry (300), `<dshHome>/skills` (400), `<agentsHome>/skills` (500) | `config.includeDefaultRoots ?? true` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:165`) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:165` | mount `{}`, lookup `{ cwd: '/repo' }` with `/repo/.git` and `~/.dsh/skills/foo/SKILL.md` | default; the `user-dsh` root skips its `.system` child (`:741`); project rows additionally require a cwd (`:253`) |
| `B02` | isolated provider | only `customSkillDirs` (plus an explicit `bundledSkillDir`) feed the catalog; project and user skills disappear and `$DSH_BUNDLED_SKILL_DIR` is ignored | `if (this.includeDefaultRoots)` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:261`) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:261` | `{ includeDefaultRoots: false, customSkillDirs: ['/opt/skills'] }` | the env bundled default is gated by the same flag at `:175`; this is the isolation path for a second provider name |
| `B03` | bundled root | an extra root `source: 'bundled'`, rank 600 (`BUNDLED_SKILL_RANK`) appears and is read through Node fs, not `ctx.fs` | `if (this.bundledSkillDir !== undefined)` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:267`) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:267` | `{ bundledSkillDir: '/app/skills', includeDefaultRoots: false }` | `config.bundledSkillDir ?? (this.includeDefaultRoots ? process.env.DSH_BUNDLED_SKILL_DIR : undefined)` (`:174`); `trustedHost: true` at `:268` bypasses `ctx.fs` |
| `B04` | discovery shape | `<root>/<name>/SKILL.md` becomes a candidate at that file with `resourceBase` = the bundle dir; a flat `<root>/<name>.md` becomes a candidate at the file with `resourceBase` = the root dir; everything else produces nothing | `entry.type === 'directory'` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:742`) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:742` | `<root>/deploy/SKILL.md` vs `<root>/deploy.md` vs `<root>/deploy/notes.txt` | one level deep only: `if (locator === undefined) continue` (`:747`); nested `**/SKILL.md` and manifests are never discovered |
| `B05` | frontmatter rejection | the whole file is omitted from the catalog and from `get()` — no candidate, no per-skill diagnostic reaches the model, only a warning on the host log | `if (!parsed)` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:824`) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:824` | `SKILL.md` starting with `# Title` instead of `---` | same omission for invalid YAML (`:821`), missing `name`/`description` (`:830`), non-kebab name (`:834`) |
| `B06` | invocation-key rejection | skill dropped from the catalog with a warning naming the canonical key, so a mistyped legacy key cannot silently widen a surface | `if (Object.hasOwn(data, legacy))` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:1027`) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:1027` | `disableModelInvocation: true` in frontmatter | `rejectLegacyInvocationKey` covers `disableModelInvocation`, `modelInvocable`, `userInvocable` (`:1015`–`:1017`); non-boolean values throw `TypeError` (`:1050`) and reach the same omission |
| `B07` | surface flags | skill hidden from model catalogs/loaders, from human commands, or both; omitted keys permit both surfaces | `modelInvocable: disableModelInvocation !== true` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:1021`) and `userInvocable: userInvocable !== false` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:1022`) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:1021` | `user-invocable: false` → present in the model catalog, absent from user command listings | boolean grammar also accepts `yes`/`no`/`on`/`off`/`1`/`0` (`:1036`–`:1047`); `dsh-skill` owns filtering, this file only sets the flags |
| `B08` | read backend | with `ctx.fs` present the root is listed and read through the filesystem service and `path` is `fs.processPath(target)` (display path); otherwise Node `readdir`/`realpath`/`readFile` run and `path` is the resolved realpath | `if (fs !== undefined && root.trustedHost !== true)` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:769`) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:769` | a symlinked skill `~/.agents/skills/tool -> /opt/tool`: with `ctx.fs` the catalog path is the display path, without it the realpath | read-side twin `if (fs !== undefined && !trustedHost)` (`:863`); the bundled root always takes the Node path; `get()` copies the resolved path into the definition |
| `B09` | load result | `get()` returns the full definition (`content` re-read from disk, current `source`, `provider`, `resourceBase`), or `undefined` with no error when the file vanished or no longer parses | `if (parsed === undefined) return undefined` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:219`) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:219` | delete `SKILL.md` after `list()` then `get()` the cached candidate → `undefined` | default is success; absent paths are mapped to `undefined` at `:871` (Node) and `:885`/`:894` (ctx.fs); there is no body cache |
| `B10` | non-text skill file | a bundled skill whose body is not text is skipped with a warning; siblings, other roots, and the rest of the catalog are unaffected | `if (!hasErrorCode(error, 'FS_NOT_TEXT')) throw error` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:903`) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:903` | `SKILL.md` with invalid UTF-8 bytes under a `ctx.fs` provider | any other read error propagates (→ B11); non-file targets are filtered earlier by `if (info === undefined \|\| info.type !== 'file') return undefined` (`:897`) |
| `B11` | incomplete observation | `list()` returns `{ candidates, complete: false }` instead of a bare array, so the registry refuses to cache the result; found candidates stay usable and a lower-rank duplicate can supply a name | `return complete ? candidates : { candidates, complete }` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:207`) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:207` | `chmod 000 ~/.agents/skills` → other roots still listed, observation incomplete | the default path returns the bare array (complete); watcher-startup failure also marks incomplete unless disposing (`:191`); warn at `:204` |
| `B12` | watch relevance | only direct bundle add/remove, flat `.md` add/remove, and direct `SKILL.md` add/remove/change invalidate the catalog; edits under `references/`, `scripts/`, `assets/` do not | `return segments.length === 2 && segments[1] === 'SKILL.md' && event !== 'addDir' && event !== 'unlinkDir'` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:689`) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:689` | write `<skill>/references/a.md` → no catalog refresh; rewrite `<skill>/SKILL.md` → refresh | watchers exist only when `enabled: config.watch ?? true` (`:634`, gate `:370`); invalidations coalesce per microtask (`:597`) |
| `B13` | project cap | the oldest project's roots are released and one provider invalidation is queued; that project is re-watched only on its next lookup | `while (this.projects.size > this.config.maxProjects)` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:328`) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:328` | 129 distinct lookup cwds with the default `watchMaxProjects: 128` | default constant at `:42`; eviction invalidates (`:339`) but does not change the catalog contents |
| `B14` | first-party invalidation | a `write`/`edit` whose target could be a skill path invalidates the provider synchronously, so the next catalog reflects the model's own mutation without waiting for the host watcher; other tools and unrelated paths do nothing | `if (mutationToolName(actor) === undefined) return` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:143`) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:143` | `edit` on `~/.agents/skills/foo/SKILL.md` while `watch: false` → skill visible on the next step | path filter `isPotentialSkillPath` (`:345`, `:695`), tool-name filter (`:714`); needs `dsh-fs` to emit `fs/observed` |
| `B15` | invalid watch tunable | mount fails with `TypeError: skill-filesystem: <field> must be a positive integer` and no provider is registered | `if (!Number.isInteger(value) \|\| value < 1)` (`vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:718`) | `vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:718` | `watchMaxProjects: 0` | validated for `watchStabilityThresholdMs`, `watchPollIntervalMs`, `watchMaxProjects` (`:630`–`:632`); defaults 200/100/128 (`:40`–`:42`) |

Excluded, because each one is unobservable or already covered: the `.system` hide (`root.skipSystem && entry.name === '.system'`, `:741`) is real but is recorded in B01 instead of spending a row; `sameWatchMode` re-probes (`:410`, `:454`) only prevent a stale handle, no caller-visible output; watcher retry (`:583`) and close-failure logging (`:608`) change nothing the caller receives beyond a later refresh already covered by B12; `settleWatcherOpening` (`:617`) contains startup rejection; `invalidationQueued` (`:598`) suppresses duplicate refreshes; `findProjectRoot`'s `if (parent === current) return cwd` (`:966`) picks the cwd fallback, which is only visible as the project roots of B01.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.skills.list({ cwd, signal })"])
  P1{"config.includeDefaultRoots ?? true<br/>vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:165"}
  P2{"if (this.bundledSkillDir !== undefined)<br/>vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:267"}
  P3{"entry.type === 'directory'<br/>vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:742"}
  P4{"if (!parsed)<br/>vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:824"}
  P5{"if (Object.hasOwn(data, legacy))<br/>vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:1027"}
  P6{"modelInvocable: disableModelInvocation !== true<br/>vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:1021"}
  P7{"userInvocable: userInvocable !== false<br/>vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:1022"}
  B01["B01 default root set: ranks 100/200/300/400/500"]
  B02["B02 isolated provider: customSkillDirs only"]
  B03["B03 bundled root rank 600"]
  B04["B04 bundle SKILL.md vs flat .md locator"]
  B05["B05 skill omitted from catalog and load"]
  B06["B06 skill omitted, canonical key named"]
  B07["B07 surface flags resolved"]
  E1 --> P1
  P1 -- "true" --> B01
  P1 -- "false" --> B02
  E1 --> P2
  P2 -- "true" --> B03
  P2 -- "false" --> P3
  P3 -- "directory" --> B04
  P3 -- "flat .md" --> B04
  P3 -- "other" --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  P6 -- "false" --> P7
  P6 -- "true" --> B07
  P7 -- "resolved" --> B07
```

```mermaid
flowchart TD
  E2(["ctx.skills.get(candidate, options)"])
  C0{"if (fs !== undefined && !trustedHost)<br/>vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:863"}
  C1{"if (!hasErrorCode(error, 'FS_NOT_TEXT')) throw error<br/>vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:903"}
  C2{"if (parsed === undefined) return undefined<br/>vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:219"}
  B08["B08 ctx.fs backend: path = fs.processPath(target)"]
  B09["B09 vanished or unparseable skill -> undefined"]
  B10["B10 non-text skill skipped, siblings intact"]
  E2 --> C0
  C0 -- "true" --> C1
  C0 -- "false" --> B08
  C1 -- "FS_NOT_TEXT" --> B10
  C1 -- "other error" --> C2
  C2 -- "yes" --> B09
  E3(["ctx.emit('fs/observed') / chokidar event / list()"])
  D0{"if (mutationToolName(actor) === undefined) return<br/>vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:143"}
  D1{"return segments.length === 2 && segments[1] === 'SKILL.md'<br/>vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:689"}
  D2{"while (this.projects.size > this.config.maxProjects)<br/>vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:328"}
  D3{"return complete ? candidates : { candidates, complete }<br/>vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:207"}
  B11["B11 incomplete observation, registry must not cache"]
  B12["B12 relevant change invalidates catalog"]
  B13["B13 evicted project unwatched until next lookup"]
  B14["B14 synchronous invalidation after write/edit"]
  E3 --> D0
  D0 -- "write or edit" --> B14
  D0 -- "other actor" --> D1
  D1 -- "SKILL.md or flat .md" --> B12
  D1 -- "resource subtree" --> D2
  D2 -- "over cap" --> B13
  D2 -- "within cap" --> D3
  D3 -- "root or watcher failed" --> B11
  E4(["apply(ctx, config) at mount"])
  D4{"if (!Number.isInteger(value) || value < 1)<br/>vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts:718"}
  B15["B15 mount fails with TypeError"]
  E4 --> D4
  D4 -- "non-positive tunable" --> B15
```

## Invariants and traps

- Catalog and body have separate lifecycles: `list()` parses frontmatter only, and every `get()` re-reads the file (`parseSkillFile` at `:218`, `readSkillText` at `:812`), so body edits need no cache invalidation. A body cache added in `get()` would resurrect stale content the registry already believes is fresh.
- The candidate's `locator` is the only handle `get()` accepts: `{ path, directory }` is built at `:743`/`:745` and cast back at `:217`. Changing its fields breaks reload of candidates still cached from an earlier `list()`.
- `rank` is copied from the root (`:757`, `:268`) and ranked by the registry, not here; two mounts sharing the default `providerName` (`filesystem`, `:164`) merge under one name and a consumer cannot tell the two providers apart.
- Discovery is exactly one level deep (`:740`–`:747`); a nested `<root>/<group>/<name>/SKILL.md` is silently invisible, and no error is raised for it.
- The bundled root is read through Node fs (`trustedHost`, `:268`, `:769`) on purpose, so bundled skills stay visible when a sandboxed `ctx.fs` cannot reach them — inverting that check would hide the app's own skills behind a backend policy.
- `observeHostMutation` compares `resolve(path)` against root paths (`:344`) using the `displayPath` supplied by `fs/observed` (`:144`). A filesystem backend whose display path is not host-absolute makes the filter never match, silently degrading B14 to watcher-only refresh — not enforced anywhere.
- Watcher handles must be closed at teardown and late callbacks contained: `closing`/`lifecycle` (`:297`, `:350`) plus the error listener re-attached across `watcher.close()` (`:530`–`:531`) exist because Chokidar rethrows an unlistened `error` during a Windows `EPERM` straggler; removing that re-attach turns a teardown into an uncaught exception.
- `list()` must not cache an incomplete result: incompleteness is reported per call (`:207`) because the registry (`dsh-skill`) refuses to cache non-complete observations; swallowing the root error and returning a bare array would pin an empty catalog over a transient I/O fault.
- Watch tunables are validated at mount, not on use (`:630`–`:632`); `providerName` is constrained only by `z.string().min(1)` (`:76`), so an empty-after-trim or duplicate name is accepted here and surfaces later as a registry collision.

## Verify

```sh
sed -n '207p' vendor/dsh-harness/packages/skill/skill-filesystem/src/index.ts   # spot-check one B row site
cd vendor/dsh-harness && pnpm exec vitest run packages/skill/skill-filesystem/tests/skill-filesystem.spec.ts
cd vendor/dsh-harness && pnpm exec vitest run packages/skill/skill-filesystem/tests/skill-filesystem-watcher.spec.ts
cd vendor/dsh-harness && pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; `tests/` and `locale/` carry no entry point of their own (`locale/*.json` are the plugin's translated README strings, not runtime config).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/skill/skill-filesystem`
<!-- study:end -->
