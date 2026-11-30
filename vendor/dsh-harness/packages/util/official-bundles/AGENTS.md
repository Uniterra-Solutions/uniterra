<!-- study:begin -->
## Scope

`@deepseek-ai/dsh-official-bundles` is the installation's set of answers to "which bundle packages does this installation select, offer, protect, hide, order, or retire" — held as data only, so a caller gets a list, a set, or a record and nothing else. It owns no predicates: every selection is made by a consumer that reads the literal this package exports ([`dsh-app-boot`](../../boot/app-boot/README.md), the plugin manager, the CLI, the Web plugin page), so each row's `site` names the line that carries the decision — the exported literal where the answer is fixed in data, or the consumer predicate where the answer is a membership test — and the row's `notes` carry the other half. Changing a literal is a release-level behaviour change for every one of those consumers; changing consumer code leaves this package untouched.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Exported data (`PROFILE_TEMPLATES`, `DEFAULT_PROFILE_BUNDLES`, `INSTALLATION_OWNED_PROFILE_TUPLES`, `RETIRED_BUNDLES`, `OPTIONAL_BUNDLES`, `ON_DEMAND_BUNDLES`, `OFFICIAL_ON_DEMAND_CATALOG`, `PROTECTED_PLUGINS`, `HIDDEN_BUNDLES`, `EXTENSION_BUNDLES`, `MORE_BUNDLES`, `EXPERIMENTAL_BUNDLES`) | `import { … } from '@deepseek-ai/dsh-official-bundles'` | `vendor/dsh-harness/packages/util/official-bundles/src/index.ts:8` |
| Shipped-profile initialization (app-boot) | `loadProfile()` when the profile has no `package.json` | `vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:10` |
| Shipped-profile tuple normalization (app-boot) | `normalizeShippedProfile()` on every profile load | `vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:32` |
| Retired-bundle pruning (app-boot) | `dropRetiredBundles()` while reading the profile manifest | `vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:37` |
| Profile init fallback (CLI) | `dsh plugin --profile <name>` on a directory with no `package.json` | `vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:45` |
| Protected-plugin refusal (plugin manager) | plugin manager disable/remove of a row | `vendor/dsh-harness/packages/util/official-bundles/src/plugin-manager.ts:8` |
| Web plugin page listing, ranking, badge | plugin page render of an official optional bundle | `vendor/dsh-harness/packages/util/official-bundles/src/plugin-manager.ts:24` |
| On-demand offline catalog (plugin manager) | catalog merge before install | `vendor/dsh-harness/packages/util/official-bundles/src/catalog.generated.ts:6` |

## Branches

Data rows quote the literal that fixes the answer at the site; the predicate that reads it is cited in `notes` as `cross:`. Membership rows quote the consumer predicate verbatim and name the exported literal in `notes`.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | `web` shipped template | a first-run profile is initialized with `@deepseek-ai/dsh-base` then `@deepseek-ai/dsh-web-app`, in that order | `web: {` | `vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:14` | `dsh web` on a machine with no `~/.dsh/profiles/web/package.json` | `acp: {` (`vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:11`) and `sdk: {` (`vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:20`) are the same shape with `dsh-acp-app` / `dsh-sdk-app`; cross: `loadProfile` reads it (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:734`) |
| `B02` | `headless` shipped template | profile initialized with `@deepseek-ai/dsh-base` then `@deepseek-ai/dsh-headless` | `headless: {` | `vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:17` | `dsh --profile headless "task"` first run | the same name also has an installation-owned tuple, `B05` |
| `B03` | `sdk-minimal` shipped template | profile initialized with only `@deepseek-ai/dsh-sdk-minimal` — no `dsh-base` layer | `'sdk-minimal': {` | `vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:23` | `dsh --profile sdk-minimal` first run | the only template that does not stack on `dsh-base`; cross: `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:734` |
| `B04` | default profile bundle list | an unshipped profile name from the CLI is initialized with exactly `['@deepseek-ai/dsh-base']` | `export const DEFAULT_PROFILE_BUNDLES: readonly string[] = ['@deepseek-ai/dsh-base']` | `vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:45` | `dsh plugin --profile myprofile init` | default for `PROFILE_TEMPLATES` misses on the CLI path (`vendor/dsh-harness/apps/cli/src/plugin.ts:48`); precedence trap: app-boot instead throws for the same miss (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:735`) |
| `B05` | installation-owned tuple normalized | a profile whose bundle list is exactly the old three-bundle headless tuple is rewritten on disk to the current template, other manifest fields preserved | `headless: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@deepseek-ai/dsh-headless'],` | `vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:33` | a `headless` profile carried over from a release that wrote base + web-app + headless | cross: `normalizeShippedProfile` compares with `sameBundles` (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:601`), so any other list is left byte-identical |
| `B06` | retired bundle dropped | the retired package name disappears from the profile's `bundles` and the manifest is written back | `'@deepseek-ai/dsh-experimental-schedule-bundle',` | `vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:40` | a v0.2.0-rc.1 profile listing `@deepseek-ai/dsh-experimental-schedule-bundle` | cross: `RETIRED_BUNDLES.has(bundle)` filter (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:614`); second name is `@deepseek-ai/dsh-experimental-agent-team-profile` (`vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:41`) |
| `B07` | profile with no retired bundle | profile loads unchanged; no manifest write happens | `if (kept.length === bundles.length) return manifest` | `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:615` | any current profile | default of the retired-bundle entry point; the data that makes it fire is `vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:37` |
| `B08` | protected plugin refused | the plugin manager refuses to disable or remove the row, and a bundle containing one is read-only | `if (PROTECTED_PLUGINS.has(entry.moduleName) \|\| entry.entryId === this.ownerEntryId) {` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:483` | disable request for `@deepseek-ai/dsh-plugin-manager` | data: `PROTECTED_PLUGINS` (`vendor/dsh-harness/packages/util/official-bundles/src/plugin-manager.ts:8`); bundle-level refusal at `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:1307`; default: any name outside the set stays mutable |
| `B09` | optional bundle marked | the plugin manager reports the package as `optional` — shipped switched off, switchable by the person | `const optional = OPTIONAL_BUNDLES.includes(name)` | `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:521` | `@deepseek-ai/dsh-experimental-voice-input-bundle` | data: `OPTIONAL_BUNDLES` (`vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:56`); default: every name outside the set is not `optional` |
| `B10` | hidden bundle absent from page | the Web plugin page's listed set omits the package entirely; Host availability and activation stay intact | `const listed = state.packages.filter(pkg => !HIDDEN_BUNDLES.has(pkg.name)` | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/PluginManagerPage.tsx:1598` | `@deepseek-ai/dsh-base`, `@deepseek-ai/dsh-experimental-terminal-bundle` | data: `HIDDEN_BUNDLES` (`vendor/dsh-harness/packages/util/official-bundles/src/plugin-manager.ts:24`); default: a bundle outside the set is listed |
| `B11` | More-only bundle held back | the bundle is left off the main list until the profile enables it; it still appears on the More list | `return !MORE_BUNDLES.includes(pkg.name) \|\| pkg.enabled` | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/PluginManagerPage.tsx:120` | `@deepseek-ai/dsh-experimental-inspector-profile` while disabled | data: `MORE_BUNDLES` (`vendor/dsh-harness/packages/util/official-bundles/src/plugin-manager.ts:49`); default: enabled bundles and names outside the list stay on the main list |
| `B12` | extension bundles ranked first | the package sorts ahead of every unranked optional bundle on both lists, in the array's order | `const ranked = EXTENSION_BUNDLES.indexOf(name)` | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/PluginManagerPage.tsx:130` | `@deepseek-ai/dsh-experimental-voice-input-bundle` appears before `@deepseek-ai/dsh-cua-bundle` | data: `EXTENSION_BUNDLES` (`vendor/dsh-harness/packages/util/official-bundles/src/plugin-manager.ts:39`); rank is presentation only — `MORE_BUNDLES` decides main-list membership (`B11`) |
| `B13` | Experimental badge | the row is rendered with the Experimental badge instead of the plain official presentation | `beta: EXPERIMENTAL_BUNDLES.has(pkg.name),` | `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/presentation.ts:126` | `@deepseek-ai/dsh-experimental-liveshare` | data: `EXPERIMENTAL_BUNDLES` (`vendor/dsh-harness/packages/util/official-bundles/src/plugin-manager.ts:64`); default: no badge |
| `B14` | on-demand catalog entry | an offline entry (package name, localized title/description, icon, optional `platforms`) exists before anything is installed or the registry is reached | `export const OFFICIAL_ON_DEMAND_CATALOG: readonly OfficialBundleCatalogEntry[] = [` | `vendor/dsh-harness/packages/util/official-bundles/src/catalog.generated.ts:6` | `@deepseek-ai/dsh-subagent-codex` shown on a machine that never installed it | generated file — edit `vendor/dsh-harness/scripts/gen-official-bundle-catalog.ts` output, not this literal; order must equal `ON_DEMAND_BUNDLES` (`vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:76`), asserted at `vendor/dsh-harness/packages/util/official-bundles/tests/official-bundles.spec.ts:9`; consumed at `vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:515` |

## Selection paths

```mermaid
flowchart TD
  E1(["dsh web / dsh --profile headless first run<br/>vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:10"])
  P1{"web: {<br/>vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:14"}
  B01["B01 web template"]
  B02["B02 headless template"]
  B03["B03 sdk-minimal template"]
  B04["B04 default profile bundle list"]
  E2(["normalizeShippedProfile()<br/>vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:32"])
  P2{"const isRetiredTuple = installationOwned !== undefined && sameBundles(bundles, installationOwned)<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:601"}
  B05["B05 installation-owned tuple normalized"]
  E3(["dropRetiredBundles()<br/>vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:37"])
  P3{"const kept = bundles.filter(bundle => !RETIRED_BUNDLES.has(bundle))<br/>vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:614"}
  B06["B06 retired bundle dropped"]
  B07["B07 profile with no retired bundle"]
  E4(["plugin manager disable/remove<br/>vendor/dsh-harness/packages/util/official-bundles/src/plugin-manager.ts:8"])
  P4{"if (PROTECTED_PLUGINS.has(entry.moduleName) || entry.entryId === this.ownerEntryId) {<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:483"}
  B08["B08 protected plugin refused"]
  E5(["plugin manager row build<br/>vendor/dsh-harness/packages/util/official-bundles/src/bundles.ts:56"])
  P5{"const optional = OPTIONAL_BUNDLES.includes(name)<br/>vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:521"}
  B09["B09 optional bundle marked"]
  E6(["Web plugin page render<br/>vendor/dsh-harness/packages/util/official-bundles/src/plugin-manager.ts:24"])
  P6{"const listed = state.packages.filter(pkg => !HIDDEN_BUNDLES.has(pkg.name)<br/>vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/PluginManagerPage.tsx:1598"}
  B10["B10 hidden bundle absent from page"]
  P7{"return !MORE_BUNDLES.includes(pkg.name) || pkg.enabled<br/>vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/PluginManagerPage.tsx:120"}
  B11["B11 More-only bundle held back"]
  P8{"const ranked = EXTENSION_BUNDLES.indexOf(name)<br/>vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/PluginManagerPage.tsx:130"}
  B12["B12 extension bundles ranked first"]
  P9{"beta: EXPERIMENTAL_BUNDLES.has(pkg.name),<br/>vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/presentation.ts:126"}
  B13["B13 Experimental badge"]
  E7(["plugin manager catalog merge<br/>vendor/dsh-harness/packages/util/official-bundles/src/catalog.generated.ts:6"])
  B14["B14 on-demand catalog entry"]
  E1 --> P1
  P1 -- "web" --> B01
  P1 -- "headless" --> B02
  P1 -- "sdk-minimal" --> B03
  P1 -- "no key (CLI init only)" --> B04
  E2 --> P2
  P2 -- "yes" --> B05
  E3 --> P3
  P3 -- "kept.length === bundles.length" --> B07
  P3 -- "removed a retired name" --> B06
  E4 --> P4
  P4 -- "yes" --> B08
  E5 --> P5
  P5 -- "yes" --> B09
  E6 --> P6
  P6 -- "yes" --> P7
  P6 -- "no" --> B10
  P7 -- "yes" --> P8
  P7 -- "no" --> B11
  P8 -- "found in the array" --> B12
  P8 -- "not found" --> P9
  P9 -- "yes" --> B13
  E7 --> B14
```

## Invariants and traps

- Everything this package exports is a data literal — repo checks parse `src/bundles.ts` as text without executing it (`vendor/dsh-harness/packages/util/official-bundles/README.md:54`). Wrapping a list in a function or a computed value breaks those gates, not the type.
- `PROFILE_TEMPLATES` and `OPTIONAL_BUNDLES` are disjoint, and each `OPTIONAL_BUNDLES` name must be a runtime dependency of the `dsh` app declaring `dsh.bundle.patch`, an icon, and `./locale/*.json` — enforced by `vendor/dsh-harness/scripts/verify-default-product-isolation.ts:368`, which requires `PROFILE_TEMPLATES` and `DEFAULT_PROFILE_BUNDLES` to exist (`vendor/dsh-harness/scripts/verify-default-product-isolation.ts:361`).
- `PROFILE_TEMPLATES` is the only source a shipped profile is initialized from; adding a key here makes `dsh --profile <key>` launchable (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:734`), while a name that is not a key fails the launch instead of falling back (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:735`). The CLI's fallback (`vendor/dsh-harness/apps/cli/src/plugin.ts:48`) is a different entry point, not a safety net for app-boot.
- Tuple normalization is exact-set equality, not subset: `sameBundles` (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:601`) means a user who added one bundle to the old headless tuple keeps their list and never receives the template.
- `RETIRED_BUNDLES` writes to disk only when something was removed (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:615`); a name left in the set after its bundle stops being reachable is harmless, a name removed from the set re-admits the bundle to profiles that still list it.
- `MORE_BUNDLES` decides main-list membership and `EXTENSION_BUNDLES` only ranks (`vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/PluginManagerPage.tsx:120`, `vendor/dsh-harness/packages/client/ui-plugin-manager/src/client/PluginManagerPage.tsx:130`) — a name added to `EXTENSION_BUNDLES` alone does not reach the main list.
- The catalog carries no install target or version (`vendor/dsh-harness/packages/util/official-bundles/tests/official-bundles.spec.ts:17`); installation state and the requested version belong to the running host (`vendor/dsh-harness/packages/util/official-bundles/src/index.ts:14`).
- `HIDDEN_BUNDLES` hides a bundle from the page without touching Host availability or activation (`vendor/dsh-harness/packages/util/official-bundles/src/plugin-manager.ts:22`); do not use it as a disable switch — not enforced, the comment is the only guard.

## Verify

```sh
# from vendor/dsh-harness/
pnpm vitest run packages/util/official-bundles/tests/official-bundles.spec.ts
pnpm run verify-product-use          # composes shipped + on-demand selections without executing providers
pnpm tsx scripts/verify-default-product-isolation.ts
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/util/official-bundles`
<!-- study:end -->
