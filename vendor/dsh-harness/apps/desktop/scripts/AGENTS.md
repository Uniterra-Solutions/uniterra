# apps/desktop/scripts

<!-- study:begin -->
## Scope

The release toolchain for the desktop app: argv CLIs that turn a source checkout into a signed
installer, upload it to COS, and publish it into the update feeds. Its callers are a developer terminal
and GitHub Actions jobs; what they observe is the process exit status, the `desktop package:` /
`desktop upload:` / `desktop publish:` lines on stdout and stderr, the artifacts and records under
`apps/desktop/.desktop-build/`, the COS objects and git tags they create, and the `GITHUB_OUTPUT` keys
CI reads afterwards. Most files here are libraries; the five entry points below are the ones whose
argv changes what a release contains or where it lands.
`desktop-publish.ts` is one of the libraries despite its verb — it exports `publishDesktopRelease` and
is reached from `vendor/dsh-harness/apps/desktop/scripts/publish-desktop-ci.ts:117`, never from a
terminal.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Packaging CLI | `tsx scripts/package-target.ts [target] [--check\|--prepare-only\|--unsigned\|--dir\|--skip-notarization] [--build-version v]` | `vendor/dsh-harness/apps/desktop/scripts/package-target.ts:570` |
| Upload / purge CLI | `tsx scripts/upload-target.ts <target> [--latest [--purge-only]] [--credential-launcher --environment e --bucket b]` | `vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:175` |
| Publication CI CLI | `node --import tsx apps/desktop/scripts/publish-desktop-ci.ts --check\|--publish` | `vendor/dsh-harness/apps/desktop/scripts/publish-desktop-ci.ts:65` |
| Windows signing preflight | `node --import tsx apps/desktop/scripts/windows-signing-preflight.ts` | `vendor/dsh-harness/apps/desktop/scripts/windows-signing-preflight.ts:106` |
| Windows runtime signing CLI | `tsx scripts/sign-primary-runtime.ts [--dsh]` | `vendor/dsh-harness/apps/desktop/scripts/sign-primary-runtime.ts:96` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | `--check` dry run | validates release configuration and toolchain, prints `desktop package: <target> would publish <version>`, exits 0 without building, signing or notarizing | `if (invocation.check) {` | `vendor/dsh-harness/apps/desktop/scripts/package-target.ts:357` | `pnpm --filter @deepseek-ai/dsh-desktop run check:package` | returns before `createPackagingRun`, so no run directory appears (`vendor/dsh-harness/apps/desktop/scripts/package-target.ts:367`) |
| `B02` | signed release build (default) | electron-builder emits the target's artifacts (macOS notarized and stapled) and writes the release record into the target's artifacts directory; with no positional the target is the build host's | `const name = positionals[0] ?? hostTargetName(hostPlatform, hostArch)` | `vendor/dsh-harness/apps/desktop/scripts/package-target.ts:240` | bare `pnpm --filter @deepseek-ai/dsh-desktop run package` on an Apple Silicon host picks `mac-arm64` | default; the record is written only when `!invocation.directory && !invocation.unsigned && !invocation.skipNotarization` (`vendor/dsh-harness/apps/desktop/scripts/package-target.ts:564`) |
| `B03` | `--prepare-only` | stops after `prepare:packages` and `prepare:dsh`; no electron-builder invocation, no artifact, no release record | `if (invocation.prepareOnly) return` | `vendor/dsh-harness/apps/desktop/scripts/package-target.ts:527` | `pnpm --filter @deepseek-ai/dsh-desktop run prepare:package` | signed Windows still runs `sign:primary-runtime` twice before returning (`vendor/dsh-harness/apps/desktop/scripts/package-target.ts:523`, `vendor/dsh-harness/apps/desktop/scripts/package-target.ts:526`) |
| `B04` | unsigned build | every signing stage is skipped and the build uses the local profile; the artifact is not qualified for distribution or publication | `const signPrimaryRuntime = target.platform === 'win32' && !invocation.unsigned && !invocation.prepareOnly` | `vendor/dsh-harness/apps/desktop/scripts/package-target.ts:452` | `pnpm --filter @deepseek-ai/dsh-desktop run package:win:x64:unsigned` | also `build --profile local` (`vendor/dsh-harness/apps/desktop/scripts/package-target.ts:481`), `CSC_IDENTITY_AUTO_DISCOVERY: 'false'` (`vendor/dsh-harness/apps/desktop/scripts/package-target.ts:110`), no release record (`vendor/dsh-harness/apps/desktop/scripts/package-target.ts:564`); publication throws the qualification diagnostic (`vendor/dsh-harness/apps/desktop/scripts/publish-desktop-ci.ts:47`) |
| `B05` | `--purge-only` without `--latest` | usage error naming the required flag; nothing is uploaded, purged or tagged | `if (values['purge-only'] && !values.latest) {` | `vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:83` | `tsx scripts/upload-target.ts mac-arm64 --purge-only` | message at `vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:84`; exit status set at `vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:171` |
| `B06` | purge only | one production EdgeOne cache-purge submission; no COS write and no tag | `if (values['purge-only']) {` | `vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:109` | `pnpm --filter @deepseek-ai/dsh-desktop run purge:latest` | still resolves the production bucket and COS keys first (`vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:110`) |
| `B07` | production upload records the release tag | after a production upload without `--latest`, the commit the package was built from is tagged; a dirty tree or an absent commit prints a manual instruction instead | `if (plan.environment === 'production' && !values.latest) recordProductionRelease(plan)` | `vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:125` | `tsx scripts/upload-target.ts mac-arm64` with `DSH_DESKTOP_AUTO_UPDATE_ENV=production` | dirty tree refused at `vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:138`; a failed tag keeps the published upload and prints `git tag` recovery (`vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:144`) |
| `B08` | upload (default) | the planned binaries and channel feeds are uploaded; the installer cache purge runs only for a production plan with `--latest` | `const plan = await createDesktopUploadPlan(name, { environment, latest: values.latest === true })` | `vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:113` | `pnpm --filter @deepseek-ai/dsh-desktop run upload:mac:arm64` against the test dotenv | default; purge arm `plan.environment === 'production' && values.latest` (`vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:114`); records under `.desktop-build/upload-records` (`vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:108`) |
| `B09` | publication `--check` | verifies retained bytes, destination, machine and signatures, writes `attempt`/`approval`/`website-*` lines to `GITHUB_OUTPUT`, reads no upload credential and makes no COS request | `if (mode === '--check') {` | `vendor/dsh-harness/apps/desktop/scripts/publish-desktop-ci.ts:77` | `node --import tsx apps/desktop/scripts/publish-desktop-ci.ts --check` | approval digest is `sha256(JSON.stringify({manifest, plan}))` (`vendor/dsh-harness/apps/desktop/scripts/publish-desktop-ci.ts:60`) |
| `B10` | publication `--publish` | takes the channel lock, journals each event, uploads bytes and feeds, and for production also creates the release tag; a tag failure exits 1 after the bytes are public | `if (mode === '--publish' && !env.DESKTOP_APPROVED_PACKAGE) throw new Error('desktop publish: approved package digest is required')` | `vendor/dsh-harness/apps/desktop/scripts/publish-desktop-ci.ts:72` | `node --import tsx apps/desktop/scripts/publish-desktop-ci.ts --publish` with `DESKTOP_APPROVED_PACKAGE` set | `published-tag-pending` sets `process.exitCode = 1` (`vendor/dsh-harness/apps/desktop/scripts/publish-desktop-ci.ts:124`) |
| `B11` | no publication mode (default) | `Usage: publish-desktop-ci.ts --check\|--publish` reported as a JSON failure, exit 1 | `if (process.argv.length !== 3 \|\| (mode !== '--check' && mode !== '--publish')) throw new Error('Usage: publish-desktop-ci.ts --check\|--publish')` | `vendor/dsh-harness/apps/desktop/scripts/publish-desktop-ci.ts:69` | `node --import tsx apps/desktop/scripts/publish-desktop-ci.ts` | default; the catch prints `desktopPublicationFailure` JSON (`vendor/dsh-harness/apps/desktop/scripts/publish-desktop-ci.ts:137`) |
| `B12` | non-Windows host | error before any probe is compiled or signed | `if (process.platform !== 'win32') throw new Error('Windows signing preflight requires Windows')` | `vendor/dsh-harness/apps/desktop/scripts/windows-signing-preflight.ts:96` | the preflight on a Linux runner | a supervised run is also required (`vendor/dsh-harness/apps/desktop/scripts/windows-signing-preflight.ts:98`) |
| `B13` | signing probe verified (default) | one unsigned probe is compiled, signed and inspected; a matching public identity, a currently valid certificate and a valid timestamp are required, and the probe is never executed | `if (identity !== 'matched') throw new Error(windowsTokenIdentityFailure(identity))` | `vendor/dsh-harness/apps/desktop/scripts/windows-signing-preflight.ts:81` | `pnpm --filter @deepseek-ai/dsh-desktop run package:win:x64` on a signing host | default; success event at `vendor/dsh-harness/apps/desktop/scripts/windows-signing-preflight.ts:91`, `probeExecuted: false` at `vendor/dsh-harness/apps/desktop/scripts/windows-signing-preflight.ts:92` |
| `B14` | `--dsh` runtime signing | signs and seals the packaged `dsh` dependency tree under the `dsh-runtime` stage, then smokes the signed runtime | `if (process.argv.includes('--dsh')) {` | `vendor/dsh-harness/apps/desktop/scripts/sign-primary-runtime.ts:76` | `tsx scripts/sign-primary-runtime.ts --dsh` | called from `vendor/dsh-harness/apps/desktop/scripts/package-target.ts:526`; Windows x64 only (`vendor/dsh-harness/apps/desktop/scripts/sign-primary-runtime.ts:49`) |
| `B15` | primary-runtime signing (default) | signs `runtime/primary-runtime` under the `primary-runtime` stage and runs `smokePrimaryRuntime` | `await signWindowsPrimaryRuntime(join(paths.runtime, 'primary-runtime'), { ...options, smoke: smokePrimaryRuntime })` | `vendor/dsh-harness/apps/desktop/scripts/sign-primary-runtime.ts:82` | `pnpm --filter @deepseek-ai/dsh-desktop run sign:primary-runtime` | default; called from `vendor/dsh-harness/apps/desktop/scripts/package-target.ts:523` |

Not rowed, each for one reason: `--dir` (unpacked application only — the same signing skip as `B04`
plus no release record, `vendor/dsh-harness/apps/desktop/scripts/package-target.ts:564`);
`--skip-notarization` (prints an internal-debug warning at
`vendor/dsh-harness/apps/desktop/scripts/package-target.ts:345` and relies on the publication
qualification check to reject the artifact); `--build-version`/`auto` (a version label, not a branch,
`vendor/dsh-harness/apps/desktop/scripts/package-target.ts:48`); `--credential-launcher` (a
deployment/bucket cross-check at `vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:43` that
reports through the same usage-error path as `B05`); `render-tray-icon.ts` (a one-shot asset renderer
whose only decision is the `tray-glyph` guard at
`vendor/dsh-harness/apps/desktop/scripts/render-tray-icon.ts:103`); and the electron-builder hooks in
`electron-builder-config.mjs` (invoked by electron-builder rather than by a terminal, and their output
is the packaging artifacts `B02` already describes).

## Selection paths

```mermaid
flowchart TD
  E1(["tsx scripts/package-target.ts, target plus flags"])
  P1{"invocation.check<br/>package-target.ts:357"}
  B01["B01 --check: validate only"]
  P2{"invocation.prepareOnly<br/>package-target.ts:527"}
  B03["B03 --prepare-only: stop before electron-builder"]
  P3{"invocation.unsigned<br/>package-target.ts:452"}
  B04["B04 unsigned: no signing, local profile"]
  B02["B02 signed release build (default)"]

  E2(["tsx scripts/upload-target.ts, target plus flags"])
  P4{"purge-only and not latest<br/>upload-target.ts:83"}
  B05["B05 --purge-only needs --latest"]
  P5{"values purge-only<br/>upload-target.ts:109"}
  B06["B06 purge only, no upload"]
  P6{"production and not latest<br/>upload-target.ts:125"}
  B07["B07 production upload tags the commit"]
  B08["B08 upload (default)"]

  E3(["publish-desktop-ci.ts --check or --publish"])
  P7{"not exactly one valid mode<br/>publish-desktop-ci.ts:69"}
  B11["B11 usage error (default)"]
  P8{"mode is --check<br/>publish-desktop-ci.ts:77"}
  B09["B09 --check: verify, write outputs"]
  B10["B10 --publish: lock, upload, tag"]

  E4(["windows-signing-preflight.ts"])
  P9{"platform is not win32<br/>windows-signing-preflight.ts:96"}
  B12["B12 non-Windows error"]
  B13["B13 signed probe verified (default)"]

  E5(["sign-primary-runtime.ts, optionally --dsh"])
  P10{"argv includes --dsh<br/>sign-primary-runtime.ts:76"}
  B14["B14 sign and seal the dsh tree"]
  B15["B15 sign primary-runtime (default)"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B03
  P2 -- "no" --> P3
  P3 -- "yes" --> B04
  P3 -- "no" --> B02
  E2 --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  P6 -- "yes" --> B07
  P6 -- "no" --> B08
  E3 --> P7
  P7 -- "yes" --> B11
  P7 -- "no" --> P8
  P8 -- "yes" --> B09
  P8 -- "no" --> B10
  E4 --> P9
  P9 -- "yes" --> B12
  P9 -- "no" --> B13
  E5 --> P10
  P10 -- "yes" --> B14
  P10 -- "no" --> B15
```

## Invariants and traps

- Upload credentials are stripped from every packaging child process, not merely withheld from the
  upload CLI: `withoutDesktopUploadCredentials` filters `DOWNLOAD_TEST_COS_SECRET_ID`,
  `DOWNLOAD_TEST_COS_SECRET_KEY`, `DOWNLOAD_PROD_COS_SECRET_ID` and `DOWNLOAD_PROD_COS_SECRET_KEY` —
  enforced at `vendor/dsh-harness/apps/desktop/scripts/package-target.ts:122`; a subprocess added with
  the unmodified environment would hand the COS secret pair to electron-builder.
- Unsigned mode also strips signing material, not just the signing step: the name filter removes
  `WIN_*/CSC_*/APPLE_*/DSH_DESKTOP_MACOS_SIGNING_*` and forces
  `CSC_IDENTITY_AUTO_DISCOVERY: 'false'` — enforced at
  `vendor/dsh-harness/apps/desktop/scripts/package-target.ts:110`.
- `parseDesktopPackageInvocation` drops a literal `--` before `parseArgs` — enforced at
  `vendor/dsh-harness/apps/desktop/scripts/package-target.ts:228`. `pnpm run <script> -- --build-version
  x` forwards the separator itself, and without this filter the separator's trailing words are read as
  target positionals.
- The packaging target set is exactly `mac-arm64`, `mac-x64`, `win-x64` and each is host-checked —
  enforced at `vendor/dsh-harness/apps/desktop/scripts/package-target.ts:181`. `win-x64` on a
  non-Windows host, any macOS target off macOS, or `mac-arm64` on Intel throws instead of
  cross-building.
- A release record exists only for a signed, non-`--dir`, non-unsigned run — enforced at
  `vendor/dsh-harness/apps/desktop/scripts/package-target.ts:564`. Upload reads that record for the
  commit, channel and environment (`vendor/dsh-harness/apps/desktop/scripts/desktop-upload-plan.ts:204`),
  so an unsigned or `--dir` artifact cannot be published even though it uploads from the same
  directory.
- Upload never mints a tag from a tree with uncommitted changes — enforced at
  `vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:138`. A tag failure is printed and does not
  roll the upload back (`vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:144`), so re-running
  the upload is the wrong recovery.
- `--credential-launcher` refuses a deployment or bucket that differs from the packaged destination —
  enforced at `vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:43`; the launcher's injected
  `DSH_DESKTOP_AUTO_UPDATE_ENV` and `*_COS_BUCKET` must agree with its own argv as well
  (`vendor/dsh-harness/apps/desktop/scripts/upload-target.ts:46`).
- Publication `--publish` requires `DESKTOP_APPROVED_PACKAGE` and compares it to
  `sha256(JSON.stringify({ manifest, plan }))` — enforced at
  `vendor/dsh-harness/apps/desktop/scripts/publish-desktop-ci.ts:60` and
  `vendor/dsh-harness/apps/desktop/scripts/publish-desktop-ci.ts:61`. Editing the destination after the
  check step aborts the publish instead of publishing an unapproved feed.
- The `scripts/` → `../src/` dependency runs one way: `scripts/prepare-dsh.ts:26` imports
  `writeDesktopRuntime`, while `src/` names this directory only in a JSDoc comment
  (`vendor/dsh-harness/apps/desktop/src/tray.ts:8`) — not enforced, so an import added under `src/`
  would pull the release toolchain into the app bundle.
- The preflight refuses to start when a previous failure or interlock file exists rather than resuming
  — `dsh-desktop-signing/attempt.json` and `runDirectory/fatal.json` are checked at
  `vendor/dsh-harness/apps/desktop/scripts/windows-signing-preflight.ts:52`; there is no automatic
  recovery path.
- `--skip-notarization` is accepted without a guard in `package-target.ts`; only the explicit stdout
  warning at `vendor/dsh-harness/apps/desktop/scripts/package-target.ts:345` and the qualification
  throw at `vendor/dsh-harness/apps/desktop/scripts/publish-desktop-ci.ts:47` stop the artifact from
  being distributed.
- Outside this table entirely, and therefore unrowed: the runtime-preparation CLIs
  (`prepare-runtime.ts`, `prepare-dsh.ts`, `prepare-package-set.ts`, `prepare-primary-runtime.ts`), CI
  retention, routing and archiving (`retain-desktop-ci.ts`, `archive-desktop-ci.ts`,
  `resolve-desktop-publish-ci.ts`, `resolve-retained-desktop-publish-ci.ts`), rollout and website
  publication (`publish-desktop-rollout-ci.ts`, `publish-website-ci.ts`), the installed-update
  qualification chain (`package-installed-update.ts`, `verify-installed-update-package.ts`),
  development launch (`dev.ts`) and the update smoke scripts (`test-*.mjs`). Each is an argv entry
  point of its own and a later round should row it.

## Verify

```sh
cd vendor/dsh-harness
pnpm vitest run apps/desktop/tests/package-target.spec.ts \
  apps/desktop/tests/package-target-errors.spec.ts \
  apps/desktop/tests/package-target-stages.spec.ts \
  apps/desktop/tests/upload-target.spec.ts \
  apps/desktop/tests/desktop-publish.spec.ts \
  apps/desktop/tests/desktop-publication-preflight.spec.ts \
  apps/desktop/tests/windows-signing-preflight.spec.ts \
  apps/desktop/tests/tray-icon.spec.ts
# dry run of the packaging CLI: validates config and toolchain, builds nothing
pnpm --filter @deepseek-ai/dsh-desktop run check:package
```

`check:package` still needs the release configuration the script validates, so it fails where the
target dotenv is absent — the vitest files above are the keyless exercise.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The only subdirectory,
`vendor/dsh-harness/apps/desktop/scripts/node-bin/`, holds a `node`/`node.cmd` shim pair and declares
no package of its own (`vendor/dsh-harness/apps/desktop/scripts/node-bin/node:1`).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `2`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/apps/desktop/scripts`
<!-- study:end -->
