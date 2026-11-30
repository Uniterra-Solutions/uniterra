# plugin-market-bundle

<!-- study:begin -->
## Scope

This package is a composition bundle, not a service: importing it yields no runtime API (`src/index.ts:2`), and everything a caller observes comes from the two Loader rows its `cordis.patch.yml` inserts when a profile enables the bundle — the Host `pluginMarket` service (`@deepseek-ai/dsh-plugin-market`) and the Web Discover tab of the Plugins page (`@deepseek-ai/dsh-client-ui-plugin-market`). Enabling it therefore gives the user a Discover tab that lists, searches, and installs from plugin indexes they add, and gives Creator sessions the read-only `plugin_market` tool through the service; disabling it takes both away while keeping the configured index sources. Shipped profiles leave it off.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Bundle composition overlay | profile lists `@deepseek-ai/dsh-experimental-plugin-market-bundle` in its `bundles`; the Loader follows `dsh.bundle.patch` | `vendor/dsh-harness/packages/experimental/plugin-market-bundle/package.json:51` |
| Host row `plugin-market` | `{ id: plugin-market, name: '@deepseek-ai/dsh-plugin-market' }` inserted by the overlay | `vendor/dsh-harness/packages/experimental/plugin-market-bundle/cordis.patch.yml:6` |
| Web row `ui-plugin-market` | `{ id: ui-plugin-market, name: '@deepseek-ai/dsh-client-ui-plugin-market' }` inserted by the overlay | `vendor/dsh-harness/packages/experimental/plugin-market-bundle/cordis.patch.yml:9` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | host index service starts | `pluginMarket` is mounted for this load: Discover can list and search configured indexes, and the Creator preset's `tool-plugin-market` row registers `plugin_market` because the service exists | `disabled: !!js "!ctx.get('profileContext')"` is false — bundle enabled and a profile is loaded (`cordis.patch.yml:8`) | `vendor/dsh-harness/packages/experimental/plugin-market-bundle/cordis.patch.yml:8` | web scaffold profile `{ packages: [], bundles: ['@deepseek-ai/dsh-experimental-plugin-market-bundle'] }` (`vendor/dsh-harness/apps/web/tests/plugin-manager.e2e.ts:255`) | default for a profile-launched app; cross: `dsh-plugin-market` owns the service, the tool row is `vendor/dsh-harness/packages/bundle/web-app/presets/cordis.patch.yml:138` |
| `B02` | host row inserted disabled | the row exists in the composition but never starts: no `pluginMarket` service, so no Discover index data and no `plugin_market` tool; the Web row is still inserted | `disabled: !!js "!ctx.get('profileContext')"` is true — no `profileContext` in this load (`cordis.patch.yml:8`) | `vendor/dsh-harness/packages/experimental/plugin-market-bundle/cordis.patch.yml:8` | a raw `cordis.yml` load that names this bundle outside a dsh profile | cross: identical expression to `plugin-manager` and to the Creator tool row `vendor/dsh-harness/packages/bundle/web-app/presets/cordis.patch.yml:140`; no local test asserts it |
| `B03` | Discover tab registered | the Plugins page gains a Discover tab (`plugins.tab` id `discover`, label from this bundle's locale) where index sources are added and their bundles installed | `export const inject = ['slots', 'locale', 'remote', 'remote.pluginMarket', 'remote.pluginRegistryProbe']` (`vendor/dsh-harness/packages/client/ui-plugin-market/src/client/index.ts:32`) and this row carries no `disabled` (`cordis.patch.yml:9`) | `vendor/dsh-harness/packages/experimental/plugin-market-bundle/cordis.patch.yml:10` | bundle enabled in a Web profile: `getByRole('tab', { name: '发现', exact: true })` opens Discover (`vendor/dsh-harness/apps/web/tests/plugin-market-toolbar.e2e.ts:82`) | cross: `dsh-client-ui-plugin-market` owns registration at `src/client/index.ts:55`; the row's absence of `disabled` leaves tab visibility to that `inject` |
| `B04` | bundle off in shipped profiles | neither row exists: no Discover tab and no `plugin_market` tool; the Plugins page shows the bundle card off, so the feature is opt-in | `Shipped profiles leave it disabled.` — the profile's `bundles` omits the package (`README.md:12`) | `vendor/dsh-harness/packages/experimental/plugin-market-bundle/cordis.patch.yml:5` | default `dsh web` profile: More list shows the card with the 实验性 badge and no Discover tab (`vendor/dsh-harness/apps/web/tests/plugin-manager.e2e.ts:876`) | default path; cross: `plugin-manager` and `official-bundles` own the card fields (`enabled: false, optional: true, availability: 'installation'`) |
| `B05` | switching off keeps index sources | the tab and the tool disappear on the next load, but the index URLs the user added remain in the profile, so re-enabling lists them again | "Switching the bundle off removes the Discover tab and the `plugin_market` tool; the saved index sources stay in the profile." (`README.md:27`) — `pluginMarket.indexes` survives row removal | `vendor/dsh-harness/packages/experimental/plugin-market-bundle/cordis.patch.yml:5` | install a plugin from Discover, switch Custom plugin indexes off, switch it on: the same index is still listed | cross: `dsh-plugin-market` persists `indexes` through Settings; toggling also adds or removes one tool schema and changes the cached prefix (`README.md:50`) |

Excluded, because no caller can observe a difference: `tsconfig.json` and `tsdown.config.ts` (build-only), `README.i18n.yaml` and `docs/DETAIL.*` (doc pairing and the card preview image), `locale/*.json` beyond the title/description the card shows (`vendor/dsh-harness/packages/experimental/plugin-market-bundle/locale/en.json:3`), and the `exports` map entries other than the patch path (checked by `hygiene`, not by a runtime branch).

## Selection paths

```mermaid
flowchart TD
  E0{"profile lists the package<br/>vendor/dsh-harness/packages/experimental/plugin-market-bundle/package.json:51"}
  P1{"!ctx.get('profileContext')<br/>vendor/dsh-harness/packages/experimental/plugin-market-bundle/cordis.patch.yml:8"}
  P2{"export const inject = ['slots', 'locale', 'remote', 'remote.pluginMarket', 'remote.pluginRegistryProbe']<br/>vendor/dsh-harness/packages/client/ui-plugin-market/src/client/index.ts:32"}
  B01["B01 host index service starts<br/>vendor/dsh-harness/packages/experimental/plugin-market-bundle/cordis.patch.yml:8"]
  B02["B02 host row inserted disabled<br/>vendor/dsh-harness/packages/experimental/plugin-market-bundle/cordis.patch.yml:8"]
  B03["B03 Discover tab registered<br/>vendor/dsh-harness/packages/experimental/plugin-market-bundle/cordis.patch.yml:10"]
  B04["B04 bundle off in shipped profiles<br/>vendor/dsh-harness/packages/experimental/plugin-market-bundle/cordis.patch.yml:5"]
  B05["B05 switching off keeps index sources<br/>vendor/dsh-harness/packages/experimental/plugin-market-bundle/cordis.patch.yml:5"]
  E0 -->|"not listed — Shipped profiles leave it disabled."| B04
  E0 -->|listed| P1
  E0 -->|listed| P2
  P1 -->|"true, no profile context"| B02
  P1 -->|"false, profile loaded"| B01
  P2 -->|"remote.pluginMarket available"| B03
  B01 -->|"bundle switched off"| B05
```

## Invariants and traps

- `disabled` is the one entry metadata field whose `!!js` expression the Loader interpolates; every other metadata field must stay static, and a disabled expression must parse — enforced at `vendor/dsh-harness/scripts/verify-cordis-config.spec.ts:2`; the local use is `vendor/dsh-harness/packages/experimental/plugin-market-bundle/cordis.patch.yml:8`.
- The `disabled` expression reads `ctx.get('profileContext')`, never `ctx.profileContext`: the property proxy would make the row wait for the service instead of being inserted disabled, which turns B02 into "never loaded". — the idiom is required by `vendor/dsh-harness/packages/AGENTS.md`.
- The two inserted names must stay in `dependencies` (`vendor/dsh-harness/packages/experimental/plugin-market-bundle/package.json:40-41`), because the overlay names packages the Loader resolves from this manifest; a name removed on one side only fails at profile load, and `pnpm run hygiene` is what catches the drift.
- `cordis.patch.yml` must stay in both `files` and `exports` (`package.json:32`, `package.json:24`); the published bundle is resolved through this manifest, so dropping either ships a bundle whose patch cannot be read.
- Structural asymmetry, deliberate: the host row has `disabled` and the Web row does not (`cordis.patch.yml:8-10`). Adding `disabled: !!js "!ctx.get('profileContext')"` to the Web row for symmetry removes the Discover tab from every Web profile; the tab's own visibility already follows the client plugin's `inject` (B03).
- Both dependency versions are `workspace:*` and `@deepseek-ai/cordis` stays a `workspace:~` peer and dev dependency (`package.json:43-48`); the experimental naming exemption for the `experimental`-prefixed name is listed in `vendor/dsh-harness/scripts/experimental-package-policy.ts:62`.
- Nothing imports the package main at load — the only load-time inputs are the patch path in `dsh.bundle.patch` (`package.json:51`) and the locale JSON — not enforced.

## Verify

```
pnpm run verify-cordis-config                            # parses the disabled expression and the patch rows
pnpm run hygiene                                         # published exports/files, dependency and naming checks
pnpm run test:web:built -- plugin-market-toolbar         # Discover toolbar against a local index fixture (needs a build)
```

## Nested package roots

None — this directory is a leaf; its two runtime rows and the `plugins.tab` registrations live in the sibling packages it depends on, not below it.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/plugin-market-bundle`
<!-- study:end -->
