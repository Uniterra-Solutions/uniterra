# skill-badge

<!-- study:begin -->
## Scope

One fixed, non-configurable skill provider: enabling the plugin makes the `dsh-badge` skill appear in the session skill catalog of the mounting scope, and loading it returns the packaged body `assets/dsh-badge.md` together with a directory resource base at `assets/`, so the body's relative links (`dsh-badge.png`, 726×120 source rendered at 121×20) resolve on disk. There is nothing to configure: one candidate, one body, one resource base, re-read from disk on every load. The sibling `icon.svg`/`locale/*.json` exist only for the client plugin card and are not read by this provider.

`vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts` (60 lines) contains **no conditional**: every row below is either a fixed constant that a caller can observe in the catalog entry or definition, or the single unconditional arm of `list()`/`get()`. Excluded, because no caller observes a difference: the `locator` field (`vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:33`, handed back verbatim to this same provider) and the `as const` assertions.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin | a profile row `- id: skill-badge` / `name: '@deepseek-ai/dsh-skill-badge'`, or `ctx.plugin(SkillBadge)` | `vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:58` |
| `SkillProvider.list()` | reached through `ctx.skills.list({ cwd })` | `vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:38` |
| `SkillProvider.get()` | reached through `ctx.skills.get('dsh-badge')` | `vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:39` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | not mounted | `ctx.skills.list()` is unchanged; no `dsh-badge` catalog entry and `ctx.skills.get('dsh-badge')` is `undefined` | `The default composition omits the plugin; installation and an explicit active row are required.` | `vendor/dsh-harness/packages/experimental/skill-badge/README.md:34` | a profile that omits the plugin row | default for the plugin entry point; the code side it skips is `export function apply(ctx: Context): void {` (`vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:58`) |
| `B02` | registered | the catalog of the mounting scope gains one entry: `name: 'dsh-badge'`, `provider: 'dsh-badge'`, `source: 'bundled'`, `resourceBase` = the package `assets/` directory | `ctx.skills.registerProvider(() => provider)` | `vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:59` | `await ctx.plugin(SkillBadge); await ctx.skills.list()` returns `[dsh-badge]` | cross: `dsh-skill` files the row into the calling context's layer, so a preset-mounted row is visible only inside that preset (`vendor/dsh-harness/packages/skill/skill/src/index.ts:352`) |
| `B03` | no `skills` service | `apply()` never runs; nothing registers and no failure is reported | `export const inject = ['skills']` | `vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:55` | `ctx.plugin(SkillBadge)` on a `new Context()` without `SkillRegistry` | the plugin stays pending until a `skills` service exists |
| `B04` | single complete candidate | every lookup, for any `cwd` and any `signal`, resolves exactly one candidate and never an incomplete-observation shorthand | `list: () => Promise.resolve([CANDIDATE])` | `vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:38` | `ctx.skills.list({ cwd: '/tmp/nonexistent' })` still returns one entry | default (only) arm of `list()`; lookup options are ignored, so `cwd` cannot add or remove candidates |
| `B05` | fixed definition | `ctx.skills.get('dsh-badge')` resolves a definition whose `name`, `description`, `invocation`, `provider`, `source` come from `CANDIDATE`, not from the argument | `async get(_candidate): Promise<SkillDefinition> {` | `vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:39` | `ctx.skills.get('dsh-badge')` returns `content` containing `Preserve the badge's 121×20 dimensions` | default (only) arm of `get()`; never resolves `undefined`; the registry accepts it because `definition.name` equals the listed candidate name (`vendor/dsh-harness/packages/skill/skill/src/index.ts:512`) |
| `B06` | body read fails | `get()` rejects with the `readFile` error (e.g. `ENOENT`) instead of resolving `undefined`, so the caller sees a load failure, not a missing skill | `content: await readFile(SKILL_BODY_URL, 'utf8'),` | `vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:47` | a profile tree whose `assets/dsh-badge.md` was not shipped | `assets` is in `files` (`vendor/dsh-harness/packages/experimental/skill-badge/package.json:29`), so only a torn install reaches it; the body is re-read on every load with no cache |
| `B07` | directory resource base | the loaded definition's `resourceBase` is `{ kind: 'directory', path: <package>/assets/ }`, so relative links in the body resolve on disk instead of over the network | `kind: 'directory',` | `vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:20` | the body's `[dsh-badge.png](dsh-badge.png)` resolves to `assets/dsh-badge.png` | the `{ kind: 'url' }` alternative of `SkillResourceBase` is not used |
| `B08` | rank 600 | when another provider in the same layer also lists `dsh-badge`, the lower rank wins; an equal rank falls back to provider registration order, so an earlier-registered competitor wins | `rank: BUNDLED_SKILL_RANK,` | `vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:32` | a project-local bundled root that also defines a `dsh-badge` skill | cross: constant `600` at `vendor/dsh-harness/packages/skill/skill/src/index.ts:28`, comparator at `vendor/dsh-harness/packages/skill/skill/src/index.ts:808`; `source: 'bundled'` is metadata and not precedence (`vendor/dsh-harness/packages/skill/skill/src/index.ts:39`) |
| `B09` | model and user invocable | the entry is offered to the model and listed for the user; neither flag hides it | `modelInvocable: true, userInvocable: true` | `vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:23` | `dsh-badge` appears in the catalog and is loadable by name | neither flag is configurable, so a deployment cannot hide this skill without removing the plugin row |
| `B10` | second mount in one layer | the plugin load throws `a skill provider named "dsh-badge" is already registered`, so the second fiber fails instead of shadowing the first | `const PROVIDER_NAME = 'dsh-badge'` | `vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:17` | mounting `SkillBadge` twice on the same `Context` | cross: duplicate check in the registry layer (`vendor/dsh-harness/packages/skill/skill/src/index.ts:334`); a different layer (another preset) does not collide |

## Selection paths

```mermaid
flowchart TD
  E1(["profile row @deepseek-ai/dsh-skill-badge or ctx.plugin(SkillBadge)"])
  P1{"export const inject = ['skills']<br/>vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:55"}
  P2{"ctx.skills.registerProvider(() => provider)<br/>vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:59"}
  D7{"kind: 'directory',<br/>vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:20"}
  D8{"rank: BUNDLED_SKILL_RANK,<br/>vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:32"}
  D9{"modelInvocable: true, userInvocable: true<br/>vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:23"}
  P3{"list: () => Promise.resolve([CANDIDATE])<br/>vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:38"}
  P4{"async get(_candidate)<br/>vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:39"}
  P5{"content: await readFile(SKILL_BODY_URL, 'utf8'),<br/>vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:47"}
  B01["B01 not mounted (default)"]
  B02["B02 registered in the mounting scope layer"]
  B03["B03 no skills service - plugin inert"]
  B04["B04 one complete candidate for any cwd"]
  B05["B05 fixed definition returned (default)"]
  B06["B06 body read rejects with ENOENT"]
  B07["B07 directory resource base"]
  B08["B08 rank 600 duplicate precedence"]
  B09["B09 model and user invocable"]
  B10["B10 duplicate mount throws"]
  E1 -- "no row" --> B01
  E1 --> P1
  P1 -- "yes" --> P2
  P1 -- "no" --> B03
  P2 -- "name free in layer" --> B02
  P2 -- "name already registered" --> B10
  P2 --> D7
  P2 --> D8
  P2 --> D9
  P2 --> P3
  D7 --> B07
  D8 --> B08
  D9 --> B09
  P3 --> B04
  P3 --> P4
  P4 --> P5
  P5 -- "read ok" --> B05
  P5 -- "read fails" --> B06
```

## Invariants and traps

- `list()` and `get()` must keep agreeing on the name `dsh-badge`: the registry discards a definition whose `name` differs from the listed candidate and reports the skill as absent, so echoing the argument back from `get()` would silently turn every load into a not-found (`vendor/dsh-harness/packages/skill/skill/src/index.ts:512`).
- The asset path is derived from `import.meta.url` one directory above the module (`vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:18-21`), so the built entry must stay at `lib/index.js` (`vendor/dsh-harness/packages/experimental/skill-badge/package.json:14`) with `assets/` beside it. Flattening the build output or moving the entry one level deeper breaks both the body and the resource base — not enforced by any check.
- `assets` and `locale/*.json` must stay in the published `files` list (`vendor/dsh-harness/packages/experimental/skill-badge/package.json:25-34`); dropping `assets` turns every load into B06, and dropping `locale/*.json` breaks the client card while the provider keeps working.
- The skill name must remain kebab-case: `ctx.skills.get(name)` returns `undefined` for a non-matching name before the provider is consulted (`vendor/dsh-harness/packages/skill/skill/src/index.ts:501`), so renaming to anything else makes the provider unreachable with no error.
- The `description` is prompt-visible, byte-pinned by the test, and is what makes the model select this skill (`vendor/dsh-harness/packages/experimental/skill-badge/tests/skill-badge.spec.ts:18`); editing it changes catalog text and the pinned expectation together.
- `icon.svg` must be byte-identical to `vendor/dsh-harness/packages/experimental/badge-skill-bundle/icon.svg` (`vendor/dsh-harness/packages/experimental/skill-badge/tests/skill-badge.spec.ts:41-42`), and `assets/dsh-badge.png` is pinned to 726×120 with a fixed sha256 (`vendor/dsh-harness/packages/experimental/skill-badge/tests/skill-badge.spec.ts:47-50`). Re-encoding either file fails the suite.
- The badge dimensions `121×20` are prose the model must follow, in the body itself (`vendor/dsh-harness/packages/experimental/skill-badge/assets/dsh-badge.md:29`), while the shipped PNG is 726×120 — two different numbers on purpose; changing one without the other contradicts the instructions the model reads.
- `resourceBase` is a frozen object reused for the candidate and every definition (`vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:19-22`, `vendor/dsh-harness/packages/experimental/skill-badge/src/index.ts:46`); giving `get()` a per-call copy would be harmless, but mutating it would leak into all later loads.

## Verify

```
pnpm exec vitest run packages/experimental/skill-badge/tests/skill-badge.spec.ts
pnpm run typecheck
```

`vendor/dsh-harness/packages/experimental/skill-badge/tests/skill-badge.spec.ts` is the only unit suite; it registers the plugin, loads the body, asserts disposal empties the catalog, and pins the icon, locale title and PNG bytes. Nothing here was executed for this study (read-only unit).

## Nested package roots

None — this directory is a leaf; `assets/` and `locale/` are data files, and no deeper unit owns an entry point. The sibling `vendor/dsh-harness/packages/experimental/badge-skill-bundle/` is referenced only by the icon-equality test (`vendor/dsh-harness/packages/experimental/skill-badge/tests/skill-badge.spec.ts:42`) and is a separate unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/skill-badge`
<!-- study:end -->
