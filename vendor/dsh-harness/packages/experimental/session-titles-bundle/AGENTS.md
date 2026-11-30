# session-titles-bundle

<!-- study:begin -->
## Scope

This directory is a profile bundle, not a runtime module: it ships no code (`export {}` at `vendor/dsh-harness/packages/experimental/session-titles-bundle/src/index.ts:2`) and its entire contract is the patch list at `vendor/dsh-harness/packages/experimental/session-titles-bundle/cordis.patch.yml`, which the profile composer applies when the bundle is selected in a profile. Selecting the layer swaps the session-title provider: the row `session-title-llm` is disabled and a second provider row, `optional-session-title-all-prompts`, is inserted with five numeric limits. The caller-visible result is a different title per Session — written from all eligible human prompts and refreshed as the conversation's main task moves, instead of from the first prompt only — plus a Plugins catalog entry ("Conversation-following titles") whose copy comes from `locale/*.json` and whose detail page media comes from `docs/DETAIL.md`. Deselecting the layer is a profile-level act that restores the first-prompt provider; nothing in this directory decides selection.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Package bundle layer | a profile lists this package in `dsh.profile.bundles`; the composer reads `dsh.bundle.patch` | `vendor/dsh-harness/packages/experimental/session-titles-bundle/package.json:41` |
| Inserted provider row | Loader instantiates `@deepseek-ai/dsh-session-title-all-prompts-llm` with the patch's `config` after the patch list is merged | `vendor/dsh-harness/packages/experimental/session-titles-bundle/cordis.patch.yml:5` |
| Plugin catalog metadata | client reads `locale/<lang>.json` `meta` to render the Official plugin entry and its detail page | `vendor/dsh-harness/packages/experimental/session-titles-bundle/locale/en.json:3` |
| Package import | `import '@deepseek-ai/dsh-experimental-session-titles-bundle'` returns an empty module namespace | `vendor/dsh-harness/packages/experimental/session-titles-bundle/src/index.ts:2` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | first-prompt provider disabled | the `session-title-llm` row is inactive, so titles no longer come from the first human prompt | `- id: session-title-llm` with `disabled: true` on the next line | `vendor/dsh-harness/packages/experimental/session-titles-bundle/cordis.patch.yml:1` | enable the bundle in a Web profile that ships `session-title-llm` | the disable is applied before the insert in the same list; when the target row is absent the composer emits a per-entry warning and still loads the layer, so this is not a guard (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:583`) |
| `B02` | replacement provider inserted | a second provider row exists in the merged tree; Session titles are generated from all eligible human prompts and refreshed on later prompts | no predicate in this file: the row is inserted on every activation of the layer | `vendor/dsh-harness/packages/experimental/session-titles-bundle/cordis.patch.yml:4` | any profile with the bundle selected | default; the inserted id `optional-session-title-all-prompts` is the handle later profile patches use to override its settings |
| `B03` | non-CJK length target | non-CJK titles are aimed at 5 words; the model prompt carries that number | `targetWords: 5` | `vendor/dsh-harness/packages/experimental/session-titles-bundle/cordis.patch.yml:8` | an English session titled after ten prompts | delegates to `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:86` |
| `B04` | CJK length target | Chinese, Japanese, or Korean titles are aimed at 10 characters | `targetCjkCharacters: 10` | `vendor/dsh-harness/packages/experimental/session-titles-bundle/cordis.patch.yml:9` | a Chinese session titled after ten prompts | delegates to the same prompt line as `B03` |
| `B05` | input budget | a prompt set over 4096 bytes fails title generation instead of having history truncated, so the previous title remains | `maxInputBytes: 4096` | `vendor/dsh-harness/packages/experimental/session-titles-bundle/cordis.patch.yml:10` | a session whose current title plus new messages exceeds 4096 bytes | the budget includes the supplied current title, so it is the whole request payload (`vendor/dsh-harness/packages/experimental/session-titles-bundle/README.md:66`) |
| `B06` | output cap | an answer longer than 64 output tokens ends in a max-token finish, the title is rejected, and the previous title remains | `maxOutputTokens: 64` | `vendor/dsh-harness/packages/experimental/session-titles-bundle/cordis.patch.yml:11` | a model that answers with a title plus an explanation | child-owned execution and error |
| `B07` | title request timeout | a request that does not finish within 60 s fails, and the previous title remains | `timeoutMs: 60000` | `vendor/dsh-harness/packages/experimental/session-titles-bundle/cordis.patch.yml:12` | a slow or stalled provider route | child-owned execution |
| `B08` | catalog copy per UI language | the Plugins list shows a localized title and description for this layer | `"title": "Conversation-following titles"` | `vendor/dsh-harness/packages/experimental/session-titles-bundle/locale/en.json:3` | Web UI in Japanese reads `locale/ja.json` copy | cross: the client locale loader; eight locales ship and the file name must match the export pattern `./locale/*.json` (`vendor/dsh-harness/packages/experimental/session-titles-bundle/package.json:23`) |
| `B09` | detail page media | the plugin detail page renders the before/after preview image | `"detail": "docs/DETAIL.md"` | `vendor/dsh-harness/packages/experimental/session-titles-bundle/locale/en.json:5` | open **Conversation-following titles** in Plugins | `docs/DETAIL.md` is one image line and `docs` is in `files`, so it ships in the tarball (`vendor/dsh-harness/packages/experimental/session-titles-bundle/package.json:30`) |
| `B10` | patch shipped in the published package | the composer reads the patch from the installed package directory, so the layer loads | `"cordis.patch.yml",` in `files` | `vendor/dsh-harness/packages/experimental/session-titles-bundle/package.json:32` | install the package from npm and boot a profile | resolution is a directory join, not the export map: `bundlePatchPaths` joins the declared relative path onto the package directory (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:69`), read at `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:701`; the export at `vendor/dsh-harness/packages/experimental/session-titles-bundle/package.json:22` is not consulted, and an absent file skips the bundle with a reason |
| `B11` | empty runtime module | importing or loading the package as a plugin registers no service, tool, or event | `export {}` | `vendor/dsh-harness/packages/experimental/session-titles-bundle/src/index.ts:2` | `ctx.plugin(import('@deepseek-ai/dsh-experimental-session-titles-bundle'))` | unconditional; `main` and `types` point at the compiled empty module (`vendor/dsh-harness/packages/experimental/session-titles-bundle/package.json:15`) |
| `B12` | capability package installed with the bundle | the provider package lands in the profile's dependencies, so the inserted bare `name` resolves | `"@deepseek-ai/dsh-session-title-all-prompts-llm": "workspace:*"` | `vendor/dsh-harness/packages/experimental/session-titles-bundle/package.json:45` | install or upgrade the bundle → the capability package appears beside it | the insert `name` is bare, so it resolves through profile dependencies, not beside the patch file (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:567`) |

## Selection paths

```mermaid
flowchart TD
  E1(["enable the bundle in a profile<br/>vendor/dsh-harness/packages/experimental/session-titles-bundle/package.json:41"])
  P1{"`files` lists `cordis.patch.yml`<br/>vendor/dsh-harness/packages/experimental/session-titles-bundle/package.json:32"}
  P2{"`- id: session-title-llm`<br/>vendor/dsh-harness/packages/experimental/session-titles-bundle/cordis.patch.yml:1"}
  P3{"`- insert:`<br/>vendor/dsh-harness/packages/experimental/session-titles-bundle/cordis.patch.yml:4"}
  P4{"`config:` values<br/>vendor/dsh-harness/packages/experimental/session-titles-bundle/cordis.patch.yml:8-12"}
  E1 --> P1
  P1 -- "file present in package dir" --> P2
  P1 -- "absent" --> B10["B10 patch missing, bundle skipped"]
  P2 -- "row present, warning when absent" --> B01["B01 first-prompt provider off"]
  P2 -- "list continues in file order" --> P3
  P3 -- "unconditional" --> B02["B02 replacement provider inserted, default"]
  B02 --> P4
  P4 -- "`targetWords: 5`" --> B03["B03 non-CJK length target"]
  P4 -- "`targetCjkCharacters: 10`" --> B04["B04 CJK length target"]
  P4 -- "`maxInputBytes: 4096`" --> B05["B05 oversized input rejected"]
  P4 -- "`maxOutputTokens: 64`" --> B06["B06 capped output rejected"]
  P4 -- "`timeoutMs: 60000`" --> B07["B07 title request times out"]
  B02 --> P5{"bare `name:` for the provider row<br/>vendor/dsh-harness/packages/experimental/session-titles-bundle/cordis.patch.yml:6"}
  P5 -- "declared as dependency" --> B12["B12 capability package installed with the bundle"]
  E2(["open the Plugins catalog or detail page<br/>vendor/dsh-harness/packages/experimental/session-titles-bundle/locale/en.json:3"]) --> P6{"catalog `meta` block<br/>vendor/dsh-harness/packages/experimental/session-titles-bundle/locale/en.json:3-5"}
  P6 -- "`title` and `description`" --> B08["B08 localized title and description"]
  P6 -- "`detail: docs/DETAIL.md`" --> B09["B09 preview image on detail page"]
  E3(["import the package<br/>vendor/dsh-harness/packages/experimental/session-titles-bundle/src/index.ts:2"]) --> B11["B11 empty runtime module"]
```

## Invariants and traps

- **No code path is local.** Every behaviour is either the patch list or the inserted package; adding a service or a listener here would need a real entry point, because the module is `export {}` and the Loader would see a plugin with no `name`, `apply`, or `inject` (`vendor/dsh-harness/packages/experimental/session-titles-bundle/src/index.ts:2`).
- **The disable row warns instead of failing.** A profile whose tree no longer has `session-title-llm` does not error out; the composer keeps the patch as a per-entry warning and the insert still runs (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:583`). Do not add a guard that assumes the disable succeeded.
- **Order inside the list is the precedence.** The disable entry is first and the insert second (`vendor/dsh-harness/packages/experimental/session-titles-bundle/cordis.patch.yml:1`); a later profile patch that re-enables `session-title-llm` brings the first-prompt provider back alongside this one — the composer merges layers in `dsh.profile.bundles` order, not in this file (`vendor/dsh-harness/packages/experimental/session-titles-bundle/README.md:40`).
- **Config here is a shipped default, not a schema.** Later patches override individual keys by targeting `optional-session-title-all-prompts`; the five keys are all required by the provider's own schema, so removing one from this file is a load error rather than a silent fallback (`vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/src/index.ts:37`).
- **`maxInputBytes` covers the whole title request.** The supplied current title counts toward the 4096 bytes; it is not a budget for the new messages alone (`vendor/dsh-harness/packages/experimental/session-titles-bundle/README.md:66`).
- **The insert name resolves through profile dependencies.** Only `./`, `../`, and absolute names are anchored beside the patch file (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:567`); this bare name is why the dependency declaration at `vendor/dsh-harness/packages/experimental/session-titles-bundle/package.json:45` must not be dropped.
- **Catalog paths are package-relative.** `docs/DETAIL.md` (`vendor/dsh-harness/packages/experimental/session-titles-bundle/locale/en.json:5`) must stay listed in `files` so the published tarball keeps the detail page (`vendor/dsh-harness/packages/experimental/session-titles-bundle/package.json:30`); the `./locale/*.json` export pattern fixes the locale file naming (`vendor/dsh-harness/packages/experimental/session-titles-bundle/package.json:23`).
- **Selection is profile-owned.** This package never enables itself and carries no `disabled` expression of its own; the "ships switched off" state is written by the shipped profile, not by the files here (`vendor/dsh-harness/packages/experimental/session-titles-bundle/README.md:12`).

## Verify

```
# from vendor/dsh-harness — no package-local test tree exists in this unit
pnpm run hygiene          # manifest, export map, files list, workspace and dependency checks
pnpm run constraints      # experimental naming and publication policy
pnpm run test:snapshot -t session-title   # keyless replay; titles are user- and model-visible output
```

Cheapest citation check (each row's site opens at the quoted line):

```
sed -n '1,12p' vendor/dsh-harness/packages/experimental/session-titles-bundle/cordis.patch.yml
sed -n '22,45p' vendor/dsh-harness/packages/experimental/session-titles-bundle/package.json
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. Its one capability boundary points sideways to `vendor/dsh-harness/packages/experimental/session-title-all-prompts-llm/`, which owns the prompt, parsing, and error rows delegated from `B03`–`B07`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/session-titles-bundle`
<!-- study:end -->
