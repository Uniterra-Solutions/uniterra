# skill-office

<!-- study:begin -->
## Scope

The bundled skill provider for Office work: it reads four `SKILL.md` files from `assets/` (`office` plus `office-docx`, `office-pptx`, `office-xlsx`) and registers them as `dsh-office` catalog candidates, so a model can load Office routing and authoring instructions on demand. At load it resolves one assets root and one Python-environment variant; at discovery it decides per file whether that skill appears and whether the catalog may be cached; at load it returns the frontmatter-stripped body, appends a Python-environment section for the three authoring skills, and degrades a stale skill by invalidating the catalog. It resolves no executable and runs no Office operation.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply` | `cordis.yml` entry `name: '@deepseek-ai/dsh-skill-office'`; the Loader calls `apply(ctx, config)` | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:80` |
| Config schema `Config` | the Loader validates the entry's `config` against `Config` | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:40` |
| provider `list()` | `ctx.skills.snapshot()` / `ctx.skills.list()` on the `skills` registry | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:113` |
| provider `get()` | `ctx.skills.get('office-docx')` and the `skill` tool | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:128` |
| locale metadata JSON | `@deepseek-ai/dsh-skill-office/locale/en.json` (each file carries `meta.title` / `meta.description` for the plugin inventory) | `vendor/dsh-harness/packages/skill/skill-office/package.json:21` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | packaged assets root | provider reads the four `SKILL.md` files shipped in `assets/` | `config.assetRoot ?? fileURLToPath(new URL('../assets/', import.meta.url))` | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:81` | plugin entry with no `config` | default; the URL resolves from built `lib/index.js` to the package's `assets/`, shipped via `package.json:24-32` |
| `B02` | relative `assetRoot` rejected | `apply` throws `skill-office: assetRoot must be an absolute directory` before registering; catalog stays empty | `!isAbsolute(assetRoot)` | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:82` | `assetRoot: 'assets'` | failure is at plugin load, so no provider exists to recover |
| `B03` | workspace Python environment | the three Python skills' content ends with `## Python environment` naming `load_workspace_dependencies` | `z.union([z.const('workspace-dependencies'), z.const('user')]).default('workspace-dependencies')` | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:42` | plugin entry with no `config` | default; an out-of-enum value is rejected by the same schema at load |
| `B04` | user Python environment | the three Python skills' content ends with the section telling the model to use existing `python3` on PATH | same union, second member `z.const('user')` | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:42` | `pythonEnvironment: 'user'` | required when `dsh-tool-workspace-dependencies` is not mounted |
| `B05` | complete catalog | four candidates, `complete: true`, cached by the registry until a change | `reads.every(({ read }) => read.kind === 'loaded' \|\| read.persistent)` | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:126` | stock `assets/` | default for `list()` |
| `B06` | missing skill file omitted | skill absent from candidates, catalog still `complete: true`, so the catalog is cached and not retried | `code === 'ENOENT' \|\| code === 'ENOTDIR'` | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:68` | `rm assets/office-docx/SKILL.md` | persistence is decided per error code, not per skill |
| `B07` | invalid metadata omitted | skill absent from candidates, catalog still `complete: true`; a later `get` for it invalidates the catalog instead of retrying | `frontmatter?.[1] === undefined` | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:52` | `SKILL.md` starting `# Missing frontmatter` | `typeof description !== 'string' \|\| description.length === 0` at `:56` and every YAML error share this persistent classification (`:98`) |
| `B08` | unclassified read error | skill absent and catalog `complete: false`; the registry does not cache it and rediscovery happens on the next read, while `get` for that skill rejects | `reads.every(({ read }) => read.kind === 'loaded' \|\| read.persistent)` | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:126` | `office-docx/SKILL.md` replaced by a directory (`EISDIR`) | same expression as `B05`, false arm |
| `B09` | aborted discovery | `list()` rejects with the `AbortError` rather than reporting a degraded catalog | `signal?.aborted === true` | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:90` | caller passes an already-aborted signal | also covers `get()`: an abort during load rejects instead of returning `undefined` |
| `B10` | skill content returned | `{...summary, content}`: body without frontmatter, `rank` and `locator` stripped | `read.kind === 'failed'` at `:131` did not match | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:138` | `get('office')` | default for `get()` |
| `B11` | Python section appended | the returned `content` gains `\n\n## Python environment\n\n` plus the section `B03`/`B04` selected | `PYTHON_SKILLS.includes(candidate.name)` | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:137` | `get('office-docx')` | `office` (the router) never gets the section; `PYTHON_SKILLS` is `office-docx`, `office-pptx`, `office-xlsx` (`:12`) |
| `B12` | stale persistent skill invalidated | `get()` returns `undefined` and calls `control.invalidate()`, so the next catalog read drops the skill | `read.kind === 'failed'` | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:131` | delete `SKILL.md` after a successful discovery, then `get('office-docx')` | reached when `!read.persistent` at `:132` is false; the registry then notifies catalog consumers |
| `B13` | transient load failure rejects | `get()` rejects with the original error and leaves the catalog entry in place | `!read.persistent` | `vendor/dsh-harness/packages/skill/skill-office/src/index.ts:132` | `EISDIR` on `office-docx/SKILL.md` at load time | the caller can retry; nothing is invalidated |

Excluded: the `reportedFailures` map (`:83`, `:100`, `:105`) only deduplicates warning lines, `ctx.logger.warn` at `:107` is logging, and the `!isAbsolute` check is listed above only because it aborts registration rather than degrading it.

## Selection paths

```mermaid
flowchart TD
  E1(["cordis.yml: name '@deepseek-ai/dsh-skill-office'"])
  E1 --> P1{"config.assetRoot ?? fileURLToPath(new URL('../assets/', import.meta.url))<br/>vendor/dsh-harness/packages/skill/skill-office/src/index.ts:81"}
  P1 -- "unset" --> B01["B01 packaged assets root"]
  P1 -- "set" --> P2{"!isAbsolute(assetRoot)<br/>vendor/dsh-harness/packages/skill/skill-office/src/index.ts:82"}
  P2 -- "true" --> B02["B02 relative assetRoot throws"]
  P2 -- "false" --> R(["ctx.skills.registerProvider('dsh-office')  :111"])
  B01 -. "same registration, packaged root" .-> R
  R --> E2(["ctx.skills.snapshot()"])
  E2 --> P9{"signal?.aborted === true<br/>vendor/dsh-harness/packages/skill/skill-office/src/index.ts:90"}
  P9 -- "true" --> B09["B09 aborted discovery"]
  P9 -- "false" --> P8{"read.kind === 'failed'<br/>vendor/dsh-harness/packages/skill/skill-office/src/index.ts:117"}
  P8 -- "true" --> P7{"code === 'ENOENT' || code === 'ENOTDIR'<br/>vendor/dsh-harness/packages/skill/skill-office/src/index.ts:68"}
  P7 -- "true" --> B06["B06 missing file omitted, catalog complete"]
  P7 -- "false" --> M1{"frontmatter?.[1] === undefined<br/>vendor/dsh-harness/packages/skill/skill-office/src/index.ts:52"}
  M1 -- "true" --> B07["B07 invalid metadata omitted, catalog complete"]
  M1 -- "false" --> B08["B08 unclassified read error"]
  P8 -- "false" --> P6{"reads.every(({ read }) => read.kind === 'loaded' || read.persistent)<br/>vendor/dsh-harness/packages/skill/skill-office/src/index.ts:126"}
  P6 -- "true" --> B05["B05 complete catalog"]
  P6 -- "false" --> B08
```

```mermaid
flowchart TD
  C1(["Config.pythonEnvironment<br/>vendor/dsh-harness/packages/skill/skill-office/src/index.ts:42"])
  C1 -- "unset or 'workspace-dependencies'" --> B03["B03 workspace Python section"]
  C1 -- "'user'" --> B04["B04 user Python section"]
  E3(["ctx.skills.get('office-docx')"])
  E3 --> G1{"read.kind === 'failed'<br/>vendor/dsh-harness/packages/skill/skill-office/src/index.ts:131"}
  G1 -- "true" --> G2{"!read.persistent<br/>vendor/dsh-harness/packages/skill/skill-office/src/index.ts:132"}
  G2 -- "true" --> B13["B13 transient load failure rejects"]
  G2 -- "false" --> B12["B12 stale skill invalidated, undefined"]
  G1 -- "false" --> G3{"PYTHON_SKILLS.includes(candidate.name)<br/>vendor/dsh-harness/packages/skill/skill-office/src/index.ts:137"}
  G3 -- "true" --> B11["B11 content plus Python section"]
  G3 -- "false" --> B10["B10 content returned"]
```

## Invariants and traps

- `assetRoot` is resolved once per `apply` and must already be absolute; the packaged fallback is a URL relative to the built module, so moving `assets/` out of the published `files` list silently yields four `ENOENT` omissions and a *complete* empty catalog (`vendor/dsh-harness/packages/skill/skill-office/src/index.ts:81`).
- `parseSkill` anchors frontmatter at byte 0 with `^---`; a BOM or one leading blank line turns a valid skill into `B07` (omitted, catalog still complete), not into a retried error (`vendor/dsh-harness/packages/skill/skill-office/src/index.ts:51`).
- The model never sees frontmatter: content is `raw.slice(frontmatter[0].length).trim()`, so `name` and `description` exist only in the candidate summary the registry builds (`vendor/dsh-harness/packages/skill/skill-office/src/index.ts:57`).
- Persistence is decided by origin, not by error text: read errors are persistent only for `ENOENT`/`ENOTDIR` (`:68`), while every parse error is hardcoded `persistent: true` (`:98`), so a YAML error carrying its own `code` can never be retried.
- `get()` re-reads the file by `candidate.name` and ignores the discovery `locator`; a rename between discovery and load returns `undefined` through the registry's own name check rather than this package's (`vendor/dsh-harness/packages/skill/skill-office/src/index.ts:130`).
- `get()` returns `summary` without `rank` and `locator`; callers cannot reorder or re-read by the opaque locator (`vendor/dsh-harness/packages/skill/skill-office/src/index.ts:129`).
- Candidates are fixed at `source: 'bundled'`, `rank: BUNDLED_SKILL_RANK` (600) and `modelInvocable: true, userInvocable: true`; per-invocation hiding is the consumer's job, not a config key here (`vendor/dsh-harness/packages/skill/skill-office/src/index.ts:121`). Within one layer the lowest rank wins, so a project skill directory shadows a bundled skill of the same name — cross: `dsh-skill` (`vendor/dsh-harness/packages/skill/skill/src/index.ts:807`).
- `resourceBase` is the skill directory with `sep` rewritten to `/`, so the model-facing resource hint stays POSIX on Windows (`vendor/dsh-harness/packages/skill/skill-office/src/index.ts:123`).
- The plugin exports `name`, `inject`, `Config` and `apply` as named exports with no default export, and `inject = ['skills']`; adding a default export makes the Loader discard the namespace, and removing the injection changes when `apply` runs (`vendor/dsh-harness/packages/skill/skill-office/src/index.ts:46`).
- `Config` is both an interface and a runtime schema of the same name (`:26`, `:40`); the schema's enum is the only validation of `pythonEnvironment`.
- The eight `locale/*.json` files are a published surface (`package.json:21`) and each must keep the `{ "meta": { "title", "description" } }` object the plugin inventory reads; nothing in `src/` validates them — not enforced.

## Verify

```
sed -n '82p' vendor/dsh-harness/packages/skill/skill-office/src/index.ts
pnpm vitest run packages/skill/skill-office/tests/skill-office.spec.ts
pnpm vitest run packages/skill/skill-office/tests/progressive-loading.spec.ts
pnpm run test:e2e -- packages/skill/skill-office/tests/docx-validation.e2e.ts   # needs DEEPSEEK_API_KEY
```

The spec file is the branch oracle above: `skill-office.spec.ts:171` covers `B06`/`B07`, `:247` covers `B08`/`B13`, `:281` covers `EISDIR`, `:116` covers `B03`/`B04`/`B11`, `:160` covers `B02`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `assets/*/SKILL.md` are model-facing instructions read through the provider, not code with branches of their own.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/skill/skill-office`
<!-- study:end -->
