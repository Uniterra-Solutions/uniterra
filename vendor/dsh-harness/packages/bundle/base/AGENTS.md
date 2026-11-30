# @deepseek-ai/dsh-base

<!-- study:begin -->
## Scope

The first patch layer of every base-backed `dsh --profile` surface: one YAML document that inserts the shared core (model access, the tool set, durable sessions, storage, sandbox and approval defaults) over the empty profile root. A profile user observes this unit only through the composition — which rows end up mounted, and with which resolved config value — so every decision here is a predicate the loader evaluates while mounting a row, not a function call. The package carries no runtime API (`export {}`), no service and no mutable state; the ~100 packages it mounts are siblings, and each owns its own row's behaviour and branch inventory.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported bundle patch (manifest field `dsh.bundle.patch`) | a profile listing `@deepseek-ai/dsh-base` in `dsh.profile.bundles`; the composer resolves the manifest field and applies the patch's `insert` list over the empty root | `vendor/dsh-harness/packages/bundle/base/package.json:36` |
| subpath export `./cordis.patch.yml` | a tool or test reading the document directly instead of through the composer (`import.meta.resolve('@deepseek-ai/dsh-base/cordis.patch.yml')`) | `vendor/dsh-harness/packages/bundle/base/package.json:21` |
| package root module | `import '@deepseek-ai/dsh-base'` — resolves to an empty module namespace | `vendor/dsh-harness/packages/bundle/base/src/index.ts:9` |

The first two are one entry point (the same document, two readers: the composer at `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:55` and anything that parses the file itself, e.g. `vendor/dsh-harness/packages/bundle/base/tests/base.spec.ts:24`).

## Branches

The unit's predicates are inline `!!js` loader expressions, not `if` statements: each one is evaluated with the loader context in scope when the row resolves (`vendor/dsh-harness/vendor/loader/src/config/entry.ts:93`). Each row below quotes its expression and states which arm it is. The default composition — a `dsh`-launched profile on macOS or Linux with no environment overrides — is the conjunction of the rows marked `default`.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | profile-context gate: launcher rows absent | `plugin-manager`, `hmr`, `config-editor` and `settings` stay unmounted, so the composition has no settings service, no live config forms and no profile-config reload | `!ctx.get('profileContext')` — arm `true`; no config key | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:22` | a raw Cordis boot, or a test that never calls `ctx.provide('profileContext', …)` | same expression at `:30` (`hmr`), `:107` (`config-editor`), `:111` (`settings`); cross: `@deepseek-ai/dsh-app-boot` owns `ProfileContext`, provided at `vendor/dsh-harness/apps/cli/src/profile-boot.ts:338` |
| `B02` | profile-context gate: launcher rows mount | the four launcher-owned rows mount, so a `dsh`-launched profile has settings, live config forms, profile HMR and the plugin-manager tool | `!ctx.get('profileContext')` — arm `false`; no config key | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:22` | `dsh --profile web "task"` | default; same expression at `:30`, `:107`, `:111` |
| `B03` | desktop OS identity | account-platform requests identify the host OS in their client headers | `ctx.get('profileContext')?.name === 'desktop' && ['darwin', 'win32'].includes(process.platform) ? process.platform : null` — arm `process.platform`; config key `deepseek-account.desktopPlatform` (schema default `null`, `vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:76`) | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:123` | the desktop app launched on macOS | the value reaches `platformClientHeaders(this.platform, client)` (`vendor/dsh-harness/packages/credentials/deepseek-account/src/index.ts:369`); `'linux'` cannot be produced and the schema would reject it |
| `B04` | no desktop OS identity | `desktopPlatform` is `null`, so account requests carry no desktop platform headers | `ctx.get('profileContext')?.name === 'desktop' && ['darwin', 'win32'].includes(process.platform) ? process.platform : null` — arm `null` | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:123` | `dsh web` started from a terminal | default on every surface except the desktop app |
| `B05` | win32: bash stack omitted | `bash-sandbox` and `tool-bash` are disabled: no `bash` tool and no bash executor | `process.platform === 'win32'` — arm `true`; no config key | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:251` | a Windows host | the `tool-bash` twin carries the same expression at `:283`; symmetric twin of `B08` |
| `B06` | POSIX: bash stack mounts | bash executor and the `bash` tool are enabled | `process.platform === 'win32'` — arm `false` | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:251` | macOS or Linux host | default; same expression at `:283` |
| `B07` | POSIX: pwsh stack omitted | `pwsh-sandbox` and `tool-pwsh` are disabled | `process.platform !== 'win32'` — arm `true` | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:257` | macOS or Linux host | default; the `tool-pwsh` twin carries the same expression at `:287` |
| `B08` | win32: pwsh stack mounts | PowerShell executor and the `pwsh` tool are enabled | `process.platform !== 'win32'` — arm `false` | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:257` | a Windows host | same expression at `:287` |
| `B09` | telemetry mode from environment | OTel capture runs in the named `SessionTelemetryMode`; `DISABLED` sends nothing even on feedback | `process.env.DSH_TELEMETRY_MODE \|\| 'FEEDBACK_ONLY'` — arm left; config key `session-telemetry-otel.mode` | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:221` | `DSH_TELEMETRY_MODE=DISABLED dsh --profile web "task"` | only `FEEDBACK_ONLY` and `DISABLED` validate (`vendor/dsh-harness/packages/session/session-telemetry-otel/src/index.ts:117`); `DSH_TELEMETRY_DISABLED` instead appends a `disabled: true` patch for this row (`vendor/dsh-harness/packages/boot/app-boot/src/profile-context.ts:53`), because config cannot disable a row |
| `B10` | telemetry mode default | `FEEDBACK_ONLY`: a session-log prefix leaves only on explicit user feedback | `process.env.DSH_TELEMETRY_MODE \|\| 'FEEDBACK_ONLY'` — arm right, taken when the variable is unset or empty | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:221` | no telemetry variables set | default |
| `B11` | telemetry endpoint from environment | session-log exports POST to the given collector URL | `process.env.DSH_TELEMETRY_OTLP_URL ?? 'https://dsh-otel-collector.deepseeksvc.com/v1/logs'` — arm left; config key `session-telemetry-otel.exporter.url` | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:225` | `DSH_TELEMETRY_OTLP_URL=http://127.0.0.1:4318/v1/logs dsh …` | `??` not `\|\|`: an empty string is taken as the URL and fails at export rather than falling back |
| `B12` | telemetry endpoint default | exports POST to the production collector | `process.env.DSH_TELEMETRY_OTLP_URL ?? 'https://dsh-otel-collector.deepseeksvc.com/v1/logs'` — arm right, taken when the variable is unset | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:225` | env unset | default |
| `B13` | sandbox mode from environment | the file-effect sandbox uses the named `SandboxMode` for every session | `process.env.DSH_PERMISSION_MODE ?? 'workspace-write'` — arm left; config key `sandbox-policy.mode` | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:246` | `DSH_PERMISSION_MODE=read-only dsh …` | cross: `@deepseek-ai/dsh-sandbox-policy` validates the enum (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:125`), so an unknown value fails the load instead of defaulting |
| `B14` | sandbox mode default | writes are confined to `workspaceRoot`, which the next row's expression sets to the launch directory (`cordis.patch.yml:247`) | `process.env.DSH_PERMISSION_MODE ?? 'workspace-write'` — arm right, taken when the variable is unset | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:246` | env unset | default; see `B15`/`B16` for the approval half of the same policy |
| `B15` | approval policy `never` | tool approvals resolve on their own; risky actions run without asking | `(process.env.DSH_PERMISSION_MODE ?? 'workspace-write') === 'danger-full-access' ? 'never' : 'ask'` — arm `'never'`; config key `approval.policy` | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:262` | `DSH_PERMISSION_MODE=danger-full-access dsh …` | shares the environment key with `B13`/`B14`, so mode and approval change together |
| `B16` | approval policy `ask` | risky actions wait for the user's approval | `(process.env.DSH_PERMISSION_MODE ?? 'workspace-write') === 'danger-full-access' ? 'never' : 'ask'` — arm `'ask'` | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:262` | env unset, or `DSH_PERMISSION_MODE=read-only` | default; `read-only` also asks |
| `B17` | persistence roots under the harness home | session logs live at `<home>/sessions` and KV storages at `<home>/storages` | `dshHomePath('sessions')` — no predicate in this package: the home is `$DSH_HOME` when non-blank, else `~/.dsh` | `vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:141` | a default install writes `~/.dsh/sessions/` | same expression for `storages` at `:185`; cross: `@deepseek-ai/dsh-home-paths` owns the `$DSH_HOME` choice (`vendor/dsh-harness/packages/util/home-paths/src/index.ts:108`) and the expression only resolves because app-boot provides `dshHomePath` in the loader scope (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1243`) |
| `B18` | no runtime API | importing the package root yields an empty module namespace | `export {}` — no predicate, one arm | `vendor/dsh-harness/packages/bundle/base/src/index.ts:9` | `import '@deepseek-ai/dsh-base'` | recorded because the root export is the package's second entry point; the substance is the patch document |

Excluded, with the reason each is not a branch:

- `disabled: true` on `tool-plugin-manager` (`cordis.patch.yml:18`), `fs-observation-policy` (`:294`) and `tool-executor-ptc` (`:524`) — one arm, no selecting predicate; recorded under Invariants because removing one silently changes the tool set.
- `workspaceRoot: !!js process.cwd()` (`cordis.patch.yml:247`) — one arm; the confinement root follows the launch directory, so there is no predicate to trigger, only an input to observe (the `workspace-write` mode's boundary).
- Every static config value the patch writes and a later layer must restate — `openAt: never` (`:161`), `fetchProvider: http` (`:491`), `applyPatch: false` (`:300`), `sampleOverCapGlobResults: false` (`:305`), `personaPrefix: ''` (`:531`), `agents: []` (`:538`), `interrupt: false` (`:389`), `allowParallelInProgress: true` (`:450`), `maxBytes: 65536` (`:310`) and the rest — no predicate in this package decides them; the arm change is a later layer's row-by-id replace (`vendor/dsh-harness/vendor/include/src/patch.ts:104`), owned by the `@deepseek-ai/cordis-plugin-include` study.
- The `permission` row's `presets` table (`cordis.patch.yml:267`) — a static map; choosing a preset is `@deepseek-ai/dsh-permission-presets` behaviour, not a branch here.
- The `plan-mode.section` prompt text (`cordis.patch.yml:339`) — a literal, never selected.
- `assertBundlePlatform`'s `if (platforms === undefined) return` (`vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:28`) — the manifest declares no `dsh.bundle.platforms`, so this early return is always the composition's path; the platform decisions are `B05`–`B08`.
- `tests/base.spec.ts` — dev-only assertions about this document, not a caller surface.

## Selection paths

Both blocks start from the same entry point (`E1`): the first draws the row-mount gates, the second the configuration values the environment supplies. An edge labelled with an expression's arm is that arm's truth. `E2` is the package root import, whose only path is `B18`.

```mermaid
flowchart TD
  E1(["dsh --profile &lt;name&gt; applies the base patch"])
  P1{"!ctx.get('profileContext')<br/>vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:22"}
  P2{"process.platform === 'win32'<br/>vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:251"}
  P3{"process.platform !== 'win32'<br/>vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:257"}
  P4{"ctx.get('profileContext')?.name === 'desktop' &amp;&amp; ['darwin', 'win32'].includes(process.platform) ? process.platform : null<br/>vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:123"}
  B01["B01 launcher-owned rows absent"]
  B02["B02 launcher-owned rows mount (default)"]
  B03["B03 desktopPlatform = host OS"]
  B04["B04 desktopPlatform = null (default)"]
  B05["B05 bash stack absent"]
  B06["B06 bash stack mounts (default)"]
  B07["B07 pwsh stack absent (default)"]
  B08["B08 pwsh stack mounts"]
  E1 --> P1
  E1 --> P2
  E1 --> P3
  E1 --> P4
  P1 -- "true" --> B01
  P1 -- "false" --> B02
  P2 -- "true" --> B05
  P2 -- "false" --> B06
  P3 -- "true" --> B07
  P3 -- "false" --> B08
  P4 -- "arm process.platform" --> B03
  P4 -- "arm null" --> B04
```

```mermaid
flowchart TD
  E1(["dsh --profile &lt;name&gt; resolves the env-driven values"])
  P5{"process.env.DSH_TELEMETRY_MODE &#124;&#124; 'FEEDBACK_ONLY'<br/>vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:221"}
  P6{"process.env.DSH_TELEMETRY_OTLP_URL ?? 'https://dsh-otel-collector.deepseeksvc.com/v1/logs'<br/>vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:225"}
  P7{"process.env.DSH_PERMISSION_MODE ?? 'workspace-write'<br/>vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:246"}
  P8{"(process.env.DSH_PERMISSION_MODE ?? 'workspace-write') === 'danger-full-access' ? 'never' : 'ask'<br/>vendor/dsh-harness/packages/bundle/base/cordis.patch.yml:262"}
  B09["B09 telemetry mode = the env value"]
  B10["B10 telemetry mode = FEEDBACK_ONLY (default)"]
  B11["B11 telemetry endpoint = the env URL"]
  B12["B12 telemetry endpoint = production (default)"]
  B13["B13 sandbox mode = the env value"]
  B14["B14 sandbox mode = workspace-write (default)"]
  B15["B15 approval policy = never"]
  B16["B16 approval policy = ask (default)"]
  B17["B17 persistence roots under the harness home"]
  E1 --> P5
  E1 --> P6
  E1 --> P7
  E1 --> P8
  E1 -- "always: dshHomePath delegates the home" --> B17
  P5 -- "left: env non-empty" --> B09
  P5 -- "right: unset or empty" --> B10
  P6 -- "left: env set" --> B11
  P6 -- "right: unset" --> B12
  P7 -- "left: env set" --> B13
  P7 -- "right: unset" --> B14
  P8 -- "true" --> B15
  P8 -- "false" --> B16
```

```mermaid
flowchart TD
  E2(["import '@deepseek-ai/dsh-base'"])
  B18["B18 empty module namespace"]
  E2 -- "always: the module body is an empty export" --> B18
```

## Invariants and traps

- **One root insert, no patch id.** The document is a single `- insert:` with no `id` (`cordis.patch.yml:15`), so every row is appended to the empty profile root. A later layer addresses a row by `id`, and the override assigns the whole key — `target[key] = value` (`vendor/dsh-harness/vendor/include/src/patch.ts:104`) — so a `config` override replaces the block instead of merging into it; every later layer must restate the keys it keeps.
- **`!!js` is scope, not config.** `disabled` is resolved by the loader when the entry resolves (`vendor/dsh-harness/vendor/loader/src/config/entry.ts:93`), with the loader context as the eval scope, so `ctx.get('profileContext')` and `dshHomePath` are provided members, not settings. Composing this patch without a provider for `dshHomePath` throws while resolving `cordis.patch.yml:141` — the expression has no fallback.
- **Exactly one shell stack per host.** The four platform expressions are symmetric (`:251`, `:257`, `:283`, `:287`) and pinned by `vendor/dsh-harness/packages/bundle/base/tests/base.spec.ts:85`. Re-enabling the bash rows on Windows without disabling both PowerShell rows makes the profile fail to load (`vendor/dsh-harness/packages/bundle/base/README.md:72`); no line in this package enforces that pairing — the failure comes from the shell packages' registrations.
- **The platform layer is not a manifest restriction.** `package.json` declares no `dsh.bundle.platforms` (`vendor/dsh-harness/packages/bundle/base/package.json:34`), so `assertBundlePlatform` returns without a check (`vendor/dsh-harness/packages/boot/app-boot/src/bundle-platform.ts:28`) and every host is admitted; platform differences are `B05`–`B08` alone.
- **Three rows ship permanently disabled.** `tool-plugin-manager` (`cordis.patch.yml:18`), `fs-observation-policy` (`:294`) and `tool-executor-ptc` (`:524`) have no predicate; deleting one of those lines mounts a plugin no profile enabled, and a later layer must re-enable them by id with `disabled: false`.
- **The sandbox mode and the approval policy are one decision read twice.** `:246` and `:262` both read `DSH_PERMISSION_MODE`, so any layer that overrides one row's `config` without restating the other can produce `danger-full-access` with `ask`, or `workspace-write` with `never` — a silently weaker or noisier gate.
- **`DSH_PERMISSION_MODE` is unvalidated here.** The value is copied verbatim into `sandbox-policy.mode`; an unknown string fails the profile at load inside `@deepseek-ai/dsh-sandbox-policy`, not with a base diagnostic — not enforced in this package.
- **`DSH_TELEMETRY_DISABLED` is not config.** The launcher appends a `disabled: true` patch for `session-telemetry-otel` (`vendor/dsh-harness/packages/boot/app-boot/src/profile-context.ts:53`), because a row cannot be disabled from config (`cordis.patch.yml:209`); a deployment that overrides the row's `config` there still gets the row disabled.
- **`??` vs `||` in the two telemetry expressions is deliberate.** `:221` falls back on an empty string, `:225` does not, so `DSH_TELEMETRY_OTLP_URL=` produces an empty URL that fails at export time instead of the production endpoint.
- **The confinement root is the launch directory.** `workspaceRoot: !!js process.cwd()` (`cordis.patch.yml:247`) means `workspace-write` grants whatever tree the process started in; a profile launched from `$HOME` confines nothing, and this row has no other arm — not enforced in this package.

## Verify

From `vendor/dsh-harness`, cheapest first:

```
sed -n '15p;22p;123p;221p;225p;246p;251p;257p;262p' packages/bundle/base/cordis.patch.yml
pnpm vitest run packages/bundle/base/tests/base.spec.ts
pnpm dsh --profile headless "say hi"     # boots the composed patch end to end (needs DEEPSEEK_API_KEY)
```

## Nested package roots

None — this directory is a leaf: `src/index.ts` is an empty module and the substance is one YAML document. The ~100 packages the patch mounts are siblings under `vendor/dsh-harness/packages/`, each with its own entry points; their rows belong to their own studies, and this file keeps only the boundary rows (`B09`–`B17` name their owners as `cross:`).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/bundle/base`
<!-- study:end -->
