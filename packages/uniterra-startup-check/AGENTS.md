# uniterra-startup-check

<!-- study:begin -->
## Scope

The product's admission gate. One judgement at the start of a profile decides whether the profile boots: every bundled member of the running profile must be installed, a bundle, carrying every patch file it declares, composed in `dsh.profile.bundles` and at the version its origin pins, or the start is refused with the reason named and every failed member listed. A user-installed plugin whose declared requirements nothing on disk meets is disabled the way the host expresses a disabled bundle — the name stays in `dependencies`, leaves `dsh.profile.bundles` — and recorded with the requirement that failed; it is re-enabled when a later start meets that requirement. The check repairs nothing, imports no plugin it judges, and writes exactly one file: the profile manifest, atomically, and only when the state it would record differs from the state already there. That record in `uniterra.startupCheck` is the plugin manager's only inventory, so a refusal and a silently changed record are both caller-visible.

## Entry points

| Entry point                | Invocation                                                                                                          | Site                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| the start (bundle row)     | the profile's second bundle layer mounting; the row is the loader's, `profileContext` decides whether it is mounted | `packages/uniterra-startup-check/cordis.patch.yml:8-11`    |
| exported `apply`           | the loader applying the row; `config.manifestPath` optionally overrides the bundled manifest path                   | `packages/uniterra-startup-check/src/index.js:57`          |
| exported `runStartupCheck` | `runStartupCheck({ profile, manifestPath, now, persist })`, a judgement or a dry run with `persist: false`          | `packages/uniterra-startup-check/src/startup-check.js:118` |
| exported `judgePlugin`     | `judgePlugin(manifest, { runtimeVersion, providerOf })`, one user plugin's `package.json`                           | `packages/uniterra-startup-check/src/compatibility.js:94`  |
| exported `evaluateRange`   | `evaluateRange(providerVersion, declaredRange)`, one version against one range                                      | `packages/uniterra-startup-check/src/semver.js:266`        |

## Branches

Rows are ordered by entry point: `B01`–`B10` the start, `B11`–`B27` the authority, profile and bundled-member preflight, `B28`–`B42` the user-plugin judgement and the write, `B43`–`B58` `judgePlugin`, `B59`–`B74` `evaluateRange`. The refusal `reason` strings are the product's vocabulary and the README's table (`packages/uniterra-startup-check/README.md:119-130`); renaming one changes what every operator sees.

| id    | branch                                               | behaviour (observable)                                                                                                                                                                             | trigger (quoted)                                                                                                                                           | site                                                          | example                                                                                     | notes                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `B01` | row not mounted                                      | no judgement, no stderr line, the profile starts with whatever it ships                                                                                                                            | `disabled: !!js "!ctx.get('profileContext')"`                                                                                                              | `packages/uniterra-startup-check/cordis.patch.yml:11`         | an embedding host that mounts the bundle without the launcher's `profileContext`            | the same guard on the plugin side is `export const inject = ['profileContext']` (`packages/uniterra-startup-check/src/index.js:22`)                                                                                                                                                                                                                                                                                                    |
| `B02` | config refused                                       | start refused before any file is read, naming `config.manifestPath` and the value                                                                                                                  | `typeof manifestPath !== 'string'` or `manifestPath.trim() === ''` when `manifestPath !== undefined`                                                       | `packages/uniterra-startup-check/src/index.js:60`             | the row configured `manifestPath: ""`                                                       | a non-empty string naming no file is not this row: it reaches `readBundledManifest` and refuses as `manifest-unavailable` (`B12`)                                                                                                                                                                                                                                                                                                      |
| `B03` | check threw                                          | refusal naming the profile and the thrown value, with its stack when it is an `Error`                                                                                                              | `} catch (error) {`                                                                                                                                        | `packages/uniterra-startup-check/src/index.js:67`             | `profile.dir` is `undefined`, so `readProfileManifest` throws on `join`                     | `describe` prints `error.stack ?? error.message` (`packages/uniterra-startup-check/src/index.js:30`)                                                                                                                                                                                                                                                                                                                                   |
| `B04` | judgement refused                                    | one stderr block naming the profile, the manifest path and every failure detail joined with `; `, ending "Nothing was repaired; rebuild the application to restore its bundled members."           | `if (!result.ok)`                                                                                                                                          | `packages/uniterra-startup-check/src/index.js:71`             | any refusal of `B12`, `B14`, `B15`, `B16`–`B24`, `B25`                                      | delegates to `runStartupCheck`; the message is assembled at `packages/uniterra-startup-check/src/index.js:72-76`                                                                                                                                                                                                                                                                                                                       |
| `B05` | profile not declared                                 | stderr `is not one of the bundled manifest's profiles (profile-not-declared); nothing to judge`, and the start continues                                                                           | `if (result.skipped !== undefined)`                                                                                                                        | `packages/uniterra-startup-check/src/index.js:79`             | a profile named `uniterra-dev`                                                              | the judgement behind it is `B13`                                                                                                                                                                                                                                                                                                                                                                                                       |
| `B06` | disabled diagnostics                                 | one line per disabled plugin, `temporarily disabled` when the name is in `newlyDisabled` and `still disabled` otherwise, followed by the reason                                                    | `const verb = result.newlyDisabled.includes(entry.name) ? 'temporarily disabled' : 'still disabled'`                                                       | `packages/uniterra-startup-check/src/index.js:84`             | a plugin whose `engines.dsh` is unmet                                                       | `newlyDisabled` is filled at `packages/uniterra-startup-check/src/startup-check.js:397`                                                                                                                                                                                                                                                                                                                                                |
| `B07` | re-enabled diagnostics                               | one line per re-enabled plugin: `re-enabled "name@version": its declared requirements are met again`                                                                                               | `for (const entry of result.recovered) {`                                                                                                                  | `packages/uniterra-startup-check/src/index.js:87`             | an installation upgrade that meets a recorded plugin's range                                | `recovered` is filled at `packages/uniterra-startup-check/src/startup-check.js:409`                                                                                                                                                                                                                                                                                                                                                    |
| `B08` | refusal ends the start                               | the launcher's own `exit(1)`, so the start ends non-zero                                                                                                                                           | `if (typeof exit === 'function') {`                                                                                                                        | `packages/uniterra-startup-check/src/index.js:45`             | a `dsh` launch that provides `appExit`                                                      | the service is read through `ctx.get('appExit')` (`packages/uniterra-startup-check/src/index.js:44`)                                                                                                                                                                                                                                                                                                                                   |
| `B09` | refusal thrown                                       | the refusal is thrown instead of exiting                                                                                                                                                           | `throw new Error(message)`                                                                                                                                 | `packages/uniterra-startup-check/src/index.js:49`             | an embedding host with no `appExit` service                                                 | a throw is the only stop such a host offers (`packages/uniterra-startup-check/README.md:136-138`)                                                                                                                                                                                                                                                                                                                                      |
| `B10` | default: silent success                              | nothing on stderr, the start proceeds                                                                                                                                                              | none of `B02`–`B07`: `result.ok` is true, `skipped` is absent, `disabled` and `recovered` are empty                                                        | `packages/uniterra-startup-check/src/index.js:83`             | a healthy start with no user plugin in conflict                                             | default                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `B11` | manifest not found                                   | `ok:false`, reason `manifest-unavailable`, detail naming this module's directory and the installation anchor                                                                                       | `if (manifestPathResolved === undefined)`                                                                                                                  | `packages/uniterra-startup-check/src/startup-check.js:122`    | a home with no `manifests/bundled.json` above either search root                            | the search is `[HERE, dirname(profile.installAnchor)]` (`packages/uniterra-startup-check/src/startup-check.js:121`), and `locateBundledManifest` walks to the filesystem root (`packages/uniterra-startup-check/src/manifest.js:142-150`)                                                                                                                                                                                              |
| `B12` | manifest unreadable or structurally invalid          | `ok:false`, reason `manifest-unavailable`, detail naming the field                                                                                                                                 | `if (manifestRead.kind === 'unavailable')`                                                                                                                 | `packages/uniterra-startup-check/src/startup-check.js:134`    | `schemaVersion: 1`, or two members sharing an `order`                                       | every structural rejection collapses here: read error or bad JSON (`packages/uniterra-startup-check/src/manifest.js:75`, `:81`), non-object, `schemaVersion !== 2` (`:85-86`), empty `profiles` or `members`, a non-string `profiles[i]` or `startupCheck` (`:88-95`), `origin` outside the three (`:105-107`), non-integer `order` (`:108`), duplicate id, bundle or order (`:118-120`), `startupCheck` naming no member (`:126-127`) |
| `B13` | profile not in the manifest                          | `ok:true` with `skipped: 'profile-not-declared'`; nothing judged, nothing written                                                                                                                  | `if (!bundled.profiles.includes(profile.name))`                                                                                                            | `packages/uniterra-startup-check/src/startup-check.js:143`    | `profile.name = 'uniterra-dev'`                                                             | the default for an unknown profile is a skip, not a refusal; the stderr line is `B05`                                                                                                                                                                                                                                                                                                                                                  |
| `B14` | profile manifest unusable                            | `ok:false`, reason `profile-manifest-unavailable`, detail saying `the file is absent` or naming the read error                                                                                     | `if (profileRead.kind !== 'ok')`                                                                                                                           | `packages/uniterra-startup-check/src/startup-check.js:160`    | `profiles/uniterra/package.json` deleted                                                    | `missing` is `ENOENT`, everything else `unreadable` (`packages/uniterra-startup-check/src/profile-manifest.js:119-128`)                                                                                                                                                                                                                                                                                                                |
| `B15` | `dependencies` not an object                         | `ok:false`, reason `profile-dependencies-unreadable`, detail quoting the value                                                                                                                     | `dependencies === null \|\| typeof dependencies !== 'object' \|\| Array.isArray(dependencies)`                                                             | `packages/uniterra-startup-check/src/startup-check.js:174`    | `"dependencies": []`                                                                        | an absent `dependencies` defaults to `{}` (`packages/uniterra-startup-check/src/startup-check.js:173`) and is not this row                                                                                                                                                                                                                                                                                                             |
| `B16` | bundled member not resolvable                        | `ok:false`, reason `member-missing`, naming the member and both anchors                                                                                                                            | `if (dir === undefined)`                                                                                                                                   | `packages/uniterra-startup-check/src/startup-check.js:205`    | an install that omitted `@uniterra-solutions/uniterra` from the `uniterra` profile          | resolution is installation first, then the profile (`packages/uniterra-startup-check/src/startup-check.js:197`; `resolvePackageDir` at `packages/uniterra-startup-check/src/packages.js:52-59`), and an absent anchor is skipped (`packages/uniterra-startup-check/src/packages.js:54`)                                                                                                                                                |
| `B17` | member manifest missing or unreadable                | `ok:false`, reason `member-unreadable`                                                                                                                                                             | `if (read.kind !== 'ok')`                                                                                                                                  | `packages/uniterra-startup-check/src/startup-check.js:213`    | a package whose `package.json` is truncated JSON                                            | `missing` reads "its package.json is absent", `unreadable` carries the read error (`packages/uniterra-startup-check/src/startup-check.js:216`)                                                                                                                                                                                                                                                                                         |
| `B18` | member declares no bundle                            | `ok:false`, reason `member-not-a-bundle`                                                                                                                                                           | `if (bundlePatchOf(read.manifest) === undefined)`                                                                                                          | `packages/uniterra-startup-check/src/startup-check.js:220`    | a package that ships only `src/`                                                            | `bundlePatchOf` returns undefined unless `dsh.bundle` is an object (`packages/uniterra-startup-check/src/packages.js:92-98`)                                                                                                                                                                                                                                                                                                           |
| `B19` | a declared patch file is absent                      | `ok:false`, reason `member-patch-missing`, naming every missing file                                                                                                                               | `if (missingPatchFiles.length > 0)`                                                                                                                        | `packages/uniterra-startup-check/src/startup-check.js:228`    | `cordis.patch.yml` deleted from this package                                                | the list is `dsh.bundle.patch` as a string or a string list, resolved against the package directory (`packages/uniterra-startup-check/src/packages.js:114-120`); the wording turns singular or plural on the count (`packages/uniterra-startup-check/src/startup-check.js:231`)                                                                                                                                                        |
| `B20` | member declares no version                           | `ok:false`, reason `member-unversioned`                                                                                                                                                            | `if (installedVersion === undefined)`                                                                                                                      | `packages/uniterra-startup-check/src/startup-check.js:236`    | a `package.json` with no `version`                                                          | `versionOf` accepts any non-empty string (`packages/uniterra-startup-check/src/packages.js:127-128`), so a non-semver version is not this row                                                                                                                                                                                                                                                                                          |
| `B21` | member at a version other than its pin               | `ok:false`, reason `member-version-mismatch`; an own member's detail names `uniterra.ownVersions`, a third-party or installation member's names the manifest pin                                   | `if (pinnedVersion !== undefined && installedVersion !== pinnedVersion)`                                                                                   | `packages/uniterra-startup-check/src/startup-check.js:246`    | `@uniterra-solutions/uniterra` built at `0.0.1` while the generated profile records `1.0.2` | the pin is chosen at `packages/uniterra-startup-check/src/startup-check.js:243-245`: `own` reads `uniterra.ownVersions[member.bundle]`, every other origin reads `member.version`; the two detail strings are `:249-251`                                                                                                                                                                                                               |
| `B22` | own member unnamed in the record                     | the member is accepted at whatever version it declares; no mismatch is invented                                                                                                                    | `Object.hasOwn(ownVersions, member.bundle) ? ownVersions[member.bundle] : undefined`, which leaves `pinnedVersion !== undefined` false                     | `packages/uniterra-startup-check/src/startup-check.js:243`    | an own member added to the manifest after the profile was generated                         | the not-built state of `packages/uniterra-startup-check/README.md:42-45`; `uniterra.ownVersions` absent altogether is `B27`                                                                                                                                                                                                                                                                                                            |
| `B23` | member installed but not selected                    | `ok:false`, reason `member-not-composed`                                                                                                                                                           | `if (!selection.includes(member.bundle))`                                                                                                                  | `packages/uniterra-startup-check/src/startup-check.js:255`    | `uniterra-startup-check` removed from `dsh.profile.bundles`                                 | a missing or malformed `dsh.profile.bundles` reads as an empty selection (`packages/uniterra-startup-check/src/profile-manifest.js:151-154`), so this fires for every member                                                                                                                                                                                                                                                           |
| `B24` | every member failure is reported                     | `ok:false` carrying every failure in manifest order; the start is refused and nothing is written                                                                                                   | `if (failures.length > 0)`                                                                                                                                 | `packages/uniterra-startup-check/src/startup-check.js:264`    | two missing members produce two `member-missing` failures in one refusal                    | each failing member `continue`s (`packages/uniterra-startup-check/src/startup-check.js:210`, `:218`, `:225`, `:233`, `:241`, `:253`, `:260`), so the first failure never hides the rest                                                                                                                                                                                                                                                |
| `B25` | manifest names no installation member                | `ok:false`, reason `manifest-unavailable`, detail "the runtime version to compare against is unknown"                                                                                              | `if (installationMember === undefined)`                                                                                                                    | `packages/uniterra-startup-check/src/startup-check.js:269`    | a manifest whose members are all `own`                                                      | that member's version becomes `runtimeVersion` (`packages/uniterra-startup-check/src/startup-check.js:280`), the version every `engines.dsh` and dsh-family requirement is compared with (`packages/uniterra-startup-check/src/compatibility.js:135`)                                                                                                                                                                                  |
| `B26` | `uniterra.ownVersions` unreadable                    | `ok:true`; no own member's version is compared, and an `own-versions-unreadable` entry is recorded                                                                                                 | `if (ownVersionsRead.kind === 'invalid')`                                                                                                                  | `packages/uniterra-startup-check/src/startup-check.js:316`    | `"ownVersions": { "@uniterra-solutions/uniterra": 0 }`                                      | the invalid read is replaced by `{}` (`packages/uniterra-startup-check/src/startup-check.js:194`), which is why this is not a mismatch; the read itself is `packages/uniterra-startup-check/src/profile-manifest.js:220-236`                                                                                                                                                                                                           |
| `B27` | `uniterra.ownVersions` absent                        | no own member's version is compared and nothing is recorded                                                                                                                                        | `if (!isPlainObject(uniterra) \|\| uniterra[OWN_VERSIONS_FIELD] === undefined) return { kind: 'absent' }`                                                  | `packages/uniterra-startup-check/src/profile-manifest.js:218` | a profile generated before the field existed                                                | distinct from `B26`: absent is silent, invalid is recorded                                                                                                                                                                                                                                                                                                                                                                             |
| `B28` | bundled dependency not judged as a user plugin       | the dependency is skipped: no requirement read, no `source: 'user'` row                                                                                                                            | `if (bundledNames.has(name)) continue`                                                                                                                     | `packages/uniterra-startup-check/src/startup-check.js:335`    | `@deepseek-ai/dsh-base` in `dependencies`                                                   | `bundledNames` is the set expected for _this_ profile (`packages/uniterra-startup-check/src/startup-check.js:330`), so a bundled member of the other profile is judged as a user plugin                                                                                                                                                                                                                                                |
| `B29` | user dependency not installed                        | unsupported `installed-package-missing`; the plugin is neither judged nor disabled                                                                                                                 | `if (dir === undefined)`                                                                                                                                   | `packages/uniterra-startup-check/src/startup-check.js:337`    | a name in `dependencies` with no copy under the profile                                     | recorded, never a disablement on missing data (`packages/uniterra-startup-check/README.md:127`)                                                                                                                                                                                                                                                                                                                                        |
| `B30` | user dependency unreadable                           | unsupported `installed-package-unreadable`                                                                                                                                                         | `if (read.kind !== 'ok')`                                                                                                                                  | `packages/uniterra-startup-check/src/startup-check.js:346`    | a truncated `package.json` under `node_modules`                                             | the same `missing` / `unreadable` split as `B17`                                                                                                                                                                                                                                                                                                                                                                                       |
| `B31` | user dependency is not a bundle                      | unsupported `not-a-bundle`                                                                                                                                                                         | `if (bundlePatchOf(read.manifest) === undefined)`                                                                                                          | `packages/uniterra-startup-check/src/startup-check.js:354`    | a plain library dependency                                                                  | it contributes no plugins to judge                                                                                                                                                                                                                                                                                                                                                                                                     |
| `B32` | user dependency declares no version                  | unsupported `installed-package-unversioned`                                                                                                                                                        | `if (version === undefined)`                                                                                                                               | `packages/uniterra-startup-check/src/startup-check.js:363`    | a `package.json` with no `version`                                                          |                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `B33` | previous record unreadable                           | unsupported `state-record-invalid`; nothing is adopted from it, so nothing is re-enabled and no `disabledAt` is inherited                                                                          | `if (stored.kind === 'invalid')`                                                                                                                           | `packages/uniterra-startup-check/src/startup-check.js:375`    | `uniterra.startupCheck.schemaVersion: 2`                                                    | the record's disabled list is read as `[]` (`packages/uniterra-startup-check/src/startup-check.js:378`); a conflict still disables and records (`B34`)                                                                                                                                                                                                                                                                                 |
| `B34` | unmet requirement, plugin selected                   | disabled: the name leaves `dsh.profile.bundles`, stays in `dependencies`, gains a `disabled` record with the reason and `disabledAt: now` or the earlier one, and a `plugins` row `enabled: false` | `if (enabled)` under `if (judgement.conflicts.length > 0)` (`packages/uniterra-startup-check/src/startup-check.js:393`)                                    | `packages/uniterra-startup-check/src/startup-check.js:394`    | `engines.dsh: '>=0.3.0'` against `0.2.2-rc.5`                                               | `newlyDisabled` gains the name only when there was no earlier record (`packages/uniterra-startup-check/src/startup-check.js:397`); that list drives `B06`'s verb                                                                                                                                                                                                                                                                       |
| `B35` | unmet requirement, already unselected and recorded   | still disabled: the earlier `disabledAt` is kept and the reason re-recorded                                                                                                                        | `} else if (recorded !== undefined) {`                                                                                                                     | `packages/uniterra-startup-check/src/startup-check.js:399`    | the second start with the same plugin and the same unmet range                              |                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `B36` | unmet requirement, already unselected and unrecorded | no change and no record: the user's own disablement is not adopted, so the check will never re-enable it                                                                                           | the last `} else {` of the conflict branch                                                                                                                 | `packages/uniterra-startup-check/src/startup-check.js:402`    | a plugin the manager disabled whose declared requirements are also unmet                    | the rule of `packages/uniterra-startup-check/README.md:78-79`                                                                                                                                                                                                                                                                                                                                                                          |
| `B37` | requirements met and previously disabled             | re-enabled: appended back to `dsh.profile.bundles`, dropped from `disabled`, listed in `recovered`, `plugins` row `enabled: true`                                                                  | `} else if (recorded !== undefined && judgement.unsupported.length === 0) {`                                                                               | `packages/uniterra-startup-check/src/startup-check.js:406`    | the installation upgraded so `engines.dsh` is met                                           | `nextSelection.push` appends (`packages/uniterra-startup-check/src/startup-check.js:408`), so the bundle returns at the end of the generated order; already selected means no `recovered` entry and only the record dropping it                                                                                                                                                                                                        |
| `B38` | recorded but a declaration cannot be decided         | stays disabled with the recorded reason; an undecidable requirement never re-enables                                                                                                               | `} else if (recorded !== undefined) {`                                                                                                                     | `packages/uniterra-startup-check/src/startup-check.js:412`    | a recorded plugin that now declares `workspace:^` on a non-dsh dependency                   |                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `B39` | nothing recorded, nothing unmet                      | the `plugins` row follows the current selection and nothing is written for it                                                                                                                      | the last `} else {`                                                                                                                                        | `packages/uniterra-startup-check/src/startup-check.js:416`    | a healthy user plugin that is selected                                                      |                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `B40` | stale record for a removed dependency                | the entry leaves `disabled`; an entry still declared keeps its record                                                                                                                              | `if (Object.hasOwn(dependencies, entry.name)) disabled.push({ ...entry })`                                                                                 | `packages/uniterra-startup-check/src/startup-check.js:429`    | a plugin uninstalled from `package.json` after the check disabled it                        | three skips precede it: already re-disabled (`:427`), still a readable user plugin (`:428`), still declared (`:429`)                                                                                                                                                                                                                                                                                                                   |
| `B41` | state unchanged, or a dry run                        | no write, `changed: false`, the profile manifest keeps its mtime                                                                                                                                   | `if (persist && changed)` with `changed = selectionChanged \|\| recordChanged` (`packages/uniterra-startup-check/src/startup-check.js:442-445`)            | `packages/uniterra-startup-check/src/startup-check.js:445`    | a second identical start, or any `persist: false` call                                      | `recordChanged` compares serialized JSON (`:443`), stable because every list is sorted deterministically (`:105-107`, `:435-440`)                                                                                                                                                                                                                                                                                                      |
| `B42` | state changed                                        | the profile manifest is rewritten atomically with the new `dsh.profile.bundles` and `uniterra.startupCheck`, every other field preserved                                                           | the same gate, `if (persist && changed)`                                                                                                                   | `packages/uniterra-startup-check/src/startup-check.js:445`    | the first start after a plugin's requirement became unmet                                   | `writeProfileManifest` writes `<path>.uniterra-startup-check.tmp` then renames, preserving the mode (`packages/uniterra-startup-check/src/profile-manifest.js:138-144`); `withSelection` and `withRecord` spread the existing fields (`:165`, `:277`)                                                                                                                                                                                  |
| `B43` | no declared provider                                 | the requirement is not compared: neither a conflict nor a recorded unsupported                                                                                                                     | `if (provider === undefined) return`                                                                                                                       | `packages/uniterra-startup-check/src/compatibility.js:107`    | a requirement on a package neither the installation nor a bundled member declares           | `providerOf` returns undefined only after the installation and every judged member were tried (`packages/uniterra-startup-check/src/startup-check.js:289-308`)                                                                                                                                                                                                                                                                         |
| `B44` | requirement is not a string                          | unsupported `requirement-not-a-string`, quoting the value                                                                                                                                          | `if (typeof range !== 'string') {`                                                                                                                         | `packages/uniterra-startup-check/src/compatibility.js:108`    | `"peerDependencies": { "dsh-pet": 1 }`                                                      |                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `B45` | range satisfied                                      | nothing recorded                                                                                                                                                                                   | `if (verdict.kind === 'satisfied') return`                                                                                                                 | `packages/uniterra-startup-check/src/compatibility.js:117`    | `engines.dsh: '>=0.2.0'` against `0.2.2-rc.5`                                               |                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `B46` | range unsupported                                    | unsupported `range-unsupported: <reason>`; the plugin is not disabled for it                                                                                                                       | `if (verdict.kind === 'unsupported') {`                                                                                                                    | `packages/uniterra-startup-check/src/compatibility.js:118`    | `"@deepseek-ai/dsh": "1.0.0 - 2.0.0"`                                                       | an undecidable requirement never disables; on a recorded plugin it keeps the disablement (`B38`)                                                                                                                                                                                                                                                                                                                                       |
| `B47` | range unsatisfied                                    | a conflict naming the requirement, the range and the provider with its version; the plugin is disabled by `B34` or `B35`                                                                           | `conflicts.push({`                                                                                                                                         | `packages/uniterra-startup-check/src/compatibility.js:126`    | `engines.dsh: '>=0.3.0'` against `0.2.2-rc.5`                                               | the reason string is built at `packages/uniterra-startup-check/src/compatibility.js:131`                                                                                                                                                                                                                                                                                                                                               |
| `B48` | `engines` unusable                                   | unsupported `engines-not-an-object`; the `engines.dsh` decision is skipped                                                                                                                         | `if (engines !== undefined && !isPlainObject(engines)) {`                                                                                                  | `packages/uniterra-startup-check/src/compatibility.js:140`    | `"engines": ">=24"`                                                                         | dependencies and non-dsh peers are still judged below (`:157`, `:178`)                                                                                                                                                                                                                                                                                                                                                                 |
| `B49` | `engines.dsh` declares the runtime requirement       | it decides alone: `peerDependencies` naming dsh packages are ignored                                                                                                                               | `if (dshRange !== undefined) {`                                                                                                                            | `packages/uniterra-startup-check/src/compatibility.js:144`    | `"engines": {"dsh": "^0.2.0"}, "peerDependencies": {"@deepseek-ai/dsh": "^1.0.0"}`          | only the dsh-family peers are skipped; non-dsh peers are still compared at `packages/uniterra-startup-check/src/compatibility.js:178-191`                                                                                                                                                                                                                                                                                              |
| `B50` | `engines.dsh` is not a string                        | unsupported `requirement-not-a-string`, the detail naming the value (`engines.dsh is declared as ...`)                                                                                             | `else unsupported.push({ subject: 'engines.dsh', reason: 'requirement-not-a-string',` with the detail naming `JSON.stringify(dshRange)`                    | `packages/uniterra-startup-check/src/compatibility.js:146`    | `"engines": { "dsh": 2 }`                                                                   |                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `B51` | `peerDependencies` unusable                          | unsupported `peerDependencies-not-an-object`                                                                                                                                                       | `} else if (peers !== undefined && !isPlainObject(peers)) {`                                                                                               | `packages/uniterra-startup-check/src/compatibility.js:147`    | `"peerDependencies": ["@deepseek-ai/dsh"]`                                                  | non-dsh peers are still compared at `packages/uniterra-startup-check/src/compatibility.js:178`                                                                                                                                                                                                                                                                                                                                         |
| `B52` | dsh-family peer                                      | compared with the installation's runtime version; `workspace:^`, `workspace:~` and `workspace:*` read as `*`                                                                                       | `judge(name, RUNTIME_WORKSPACE_RANGES.has(range) ? '*' : range, installation)`                                                                             | `packages/uniterra-startup-check/src/compatibility.js:152`    | `"@deepseek-ai/dsh-app-boot": "workspace:^"` becomes `*` and is satisfied                   | the family test is `isDshPackageName` (`packages/uniterra-startup-check/src/compatibility.js:65-67`)                                                                                                                                                                                                                                                                                                                                   |
| `B53` | `dependencies` unusable                              | unsupported `dependencies-not-an-object`                                                                                                                                                           | `if (dependencies !== undefined && !isPlainObject(dependencies)) {`                                                                                        | `packages/uniterra-startup-check/src/compatibility.js:157`    | `"dependencies": "{}"`                                                                      |                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `B54` | `workspace:` outside an installation                 | unsupported `workspace-protocol-outside-an-installation`; nothing is compared                                                                                                                      | `typeof range === 'string' && RUNTIME_WORKSPACE_RANGES.has(range)` and `if (!dshPackage)` (`packages/uniterra-startup-check/src/compatibility.js:162-163`) | `packages/uniterra-startup-check/src/compatibility.js:163`    | `"dependencies": { "acme-lib": "workspace:^" }`                                             | one row for both fields: the dependency branch at `packages/uniterra-startup-check/src/compatibility.js:162-170`, the peer branch at `:181-188`                                                                                                                                                                                                                                                                                        |
| `B55` | `workspace:` on a dsh dependency                     | the range is read as `*` and compared with the installation                                                                                                                                        | `judge(name, '*', installation)`                                                                                                                           | `packages/uniterra-startup-check/src/compatibility.js:171`    | `"@deepseek-ai/dsh": "workspace:*"`                                                         |                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `B56` | dsh-family dependency                                | compared with the installation's runtime version                                                                                                                                                   | `const dshPackage = isDshPackageName(name)` selecting the `installation` arm                                                                               | `packages/uniterra-startup-check/src/compatibility.js:161`    | `"@deepseek-ai/dsh": "^0.2.0"`                                                              | the comparison itself is the ternary at `packages/uniterra-startup-check/src/compatibility.js:174`                                                                                                                                                                                                                                                                                                                                     |
| `B57` | other dependency                                     | compared with the version the installation or a bundled member provides                                                                                                                            | `judge(name, range, dshPackage ? installation : providerOf(name))`                                                                                         | `packages/uniterra-startup-check/src/compatibility.js:174`    | `"dsh-pet": "0.4.9"` against the bundled `dsh-pet`                                          | the provider lookup is `packages/uniterra-startup-check/src/startup-check.js:289-308`                                                                                                                                                                                                                                                                                                                                                  |
| `B58` | other peer                                           | compared with the version the installation or a bundled member provides                                                                                                                            | `judge(name, range, providerOf(name))`                                                                                                                     | `packages/uniterra-startup-check/src/compatibility.js:189`    | `"dsh-context": "^0.90.0"`                                                                  |                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `B59` | provider version is not a version                    | unsupported `provider version "<v>" is not a version`                                                                                                                                              | `if (parsed === undefined)`                                                                                                                                | `packages/uniterra-startup-check/src/semver.js:268`           | `evaluateRange('banana', '*')`                                                              | reachable with a real install, because `versionOf` accepts any non-empty string (`packages/uniterra-startup-check/src/packages.js:128`)                                                                                                                                                                                                                                                                                                |
| `B60` | range is not a string                                | unsupported `range is not a string`                                                                                                                                                                | `if (typeof text !== 'string') return { kind: 'unsupported', reason: 'range is not a string' }`                                                            | `packages/uniterra-startup-check/src/semver.js:218`           | a direct caller passing a number                                                            | `judge` filters non-strings first (`B44`), so this needs a direct `evaluateRange` caller                                                                                                                                                                                                                                                                                                                                               |
| `B61` | empty range                                          | unsatisfied `empty-range`, which the caller records as a conflict and disables for                                                                                                                 | `if (trimmed === '') return { kind: 'empty' }` and `case 'empty':`                                                                                         | `packages/uniterra-startup-check/src/semver.js:220`           | `"@deepseek-ai/dsh": ""`                                                                    | an empty range is unsatisfied, not unsupported (`packages/uniterra-startup-check/src/semver.js:12-15`); the arm is `:271`                                                                                                                                                                                                                                                                                                              |
| `B62` | protocol specifier                                   | unsupported `protocol specifier "<range>"`                                                                                                                                                         | `if (PROTOCOL.test(trimmed))`                                                                                                                              | `packages/uniterra-startup-check/src/semver.js:221`           | `"npm:acme-lib@^2"`, `"file:../acme"`                                                       | the pattern names `workspace`, `npm`, `file`, `link`, `portal`, `catalog`, `git`, `git+`, `github`, `http` and `https` (`packages/uniterra-startup-check/src/semver.js:51`)                                                                                                                                                                                                                                                            |
| `B63` | empty alternative                                    | unsupported `empty alternative`                                                                                                                                                                    | `if (candidate === '')`                                                                                                                                    | `packages/uniterra-startup-check/src/semver.js:225`           | `">=1.0.0 \|\| "`                                                                           |                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `B64` | hyphen range                                         | unsupported `hyphen range "<range>"`                                                                                                                                                               | `if (HYPHEN.test(candidate))`                                                                                                                              | `packages/uniterra-startup-check/src/semver.js:226`           | `"1.0.0 - 2.0.0"`                                                                           | the test needs whitespace around the hyphen (`packages/uniterra-startup-check/src/semver.js:52`)                                                                                                                                                                                                                                                                                                                                       |
| `B65` | a token outside the supported set                    | unsupported `range token "<token>"`, for the whole range                                                                                                                                           | `if (expanded === undefined)`                                                                                                                              | `packages/uniterra-startup-check/src/semver.js:230`           | `">=1.x"`, `"=1.2"`, `"!=1.0.0"`, `"1.2-alpha"`                                             | one bad token makes every alternative undecidable; the forms reaching it are `=` on a partial (`:188`), a wildcard inside a strict bound (`:208`), a prerelease on a partial (`:136`), a wildcard before a definite component (`:131`), and any text the partial pattern rejects (`:124-125`)                                                                                                                                          |
| `B66` | wildcard range                                       | satisfied by any version                                                                                                                                                                           | `if (/^(?:\*\|x\|X)$/.test(token)) return []`                                                                                                              | `packages/uniterra-startup-check/src/semver.js:174`           | `"*"` and `"x"`                                                                             | an empty comparator list is what `every` makes true at `:278`                                                                                                                                                                                                                                                                                                                                                                          |
| `B67` | bare partial                                         | satisfied inside the partial's band: `1` is at least `1.0.0` and below `2.0.0`, `1.2` is at least `1.2.0` and below `1.3.0`                                                                        | `if (minor === undefined \|\| patch === undefined) {`                                                                                                      | `packages/uniterra-startup-check/src/semver.js:187`           | `"0.2"` against `0.2.2-rc.5`                                                                | the band is built at `packages/uniterra-startup-check/src/semver.js:189-190`; `"=1.2"` is not this row (`B65`)                                                                                                                                                                                                                                                                                                                         |
| `B68` | exact version                                        | satisfied on equality only                                                                                                                                                                         | `return [comparator('=', lower.text)]`                                                                                                                     | `packages/uniterra-startup-check/src/semver.js:192`           | `"1.2.3"` and `"=1.2.3"`                                                                    | a bare three-part version takes this arm (`:186`)                                                                                                                                                                                                                                                                                                                                                                                      |
| `B69` | caret range                                          | satisfied from the version to the caret's upper bound                                                                                                                                              | `if (operator === '^') {`                                                                                                                                  | `packages/uniterra-startup-check/src/semver.js:194`           | `"^0.2.0"` against `0.2.2-rc.5`                                                             | the upper bound depends on the leftmost non-zero component (`packages/uniterra-startup-check/src/semver.js:195-201`): `^0.2.3` ends below `0.3.0`, `^0.0.3` below `0.0.4`, `^0.0` below `0.1.0`, `^0` below `1.0.0`                                                                                                                                                                                                                    |
| `B70` | tilde range                                          | satisfied from the version to the next minor, or to the next major for `~1`                                                                                                                        | `if (operator === '~') {`                                                                                                                                  | `packages/uniterra-startup-check/src/semver.js:203`           | `"~0.2.2"` against `0.2.2-rc.5` is unsatisfied, because the prerelease sorts below `0.2.2`  | the upper bound is `packages/uniterra-startup-check/src/semver.js:204`                                                                                                                                                                                                                                                                                                                                                                 |
| `B71` | strict comparator                                    | satisfied by that one bound                                                                                                                                                                        | `return [comparator(operator, lower.text)]`                                                                                                                | `packages/uniterra-startup-check/src/semver.js:209`           | `">=0.2.0"` satisfied, `">0.2.2"` unsatisfied                                               | operators are `>`, `>=`, `<`, `<=`; a wildcard inside one is `B65` (`:208`)                                                                                                                                                                                                                                                                                                                                                            |
| `B72` | some alternative holds                               | satisfied, and the caller records no conflict                                                                                                                                                      | `return parsedRange.sets.some(set => set.every(bound => holds(bound, parsed)))`                                                                            | `packages/uniterra-startup-check/src/semver.js:278`           | `">=0.2.0 <1.0.0"`, `">=1.0.0 \|\| ^0.2.0"`                                                 | comparators within one alternative are a conjunction, alternatives a union; the verdict arm is `:279`                                                                                                                                                                                                                                                                                                                                  |
| `B73` | no alternative holds                                 | unsatisfied `range-not-met`, which the caller records as a conflict and disables for                                                                                                               | `: { kind: 'unsatisfied', reason: 'range-not-met' }`                                                                                                       | `packages/uniterra-startup-check/src/semver.js:280`           | `"1.2"` against `0.2.2-rc.5`                                                                |                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `B74` | prerelease ordering                                  | a prerelease sorts below its release, and two prereleases compare identifier by identifier with numeric below alphanumeric                                                                         | `if (left.length === 0) return 1` and `const leftNumeric = /^\d+$/.test(leftIdentifier)`                                                                   | `packages/uniterra-startup-check/src/semver.js:95`            | `">=1.0.0"` does not satisfy `1.0.0-rc.1`, while `"^0.2.0"` satisfies `0.2.2-rc.5`          | prereleases participate in ranges, the host's own reading (`packages/uniterra-startup-check/src/semver.js:11-15`); the identifier comparison is `:97-113`                                                                                                                                                                                                                                                                              |

### Excluded, and one finding

- **Finding — unreachable arm.** `case 'any':` at `packages/uniterra-startup-check/src/semver.js:275-276` can never run: `parseRange` returns only `empty`, `unsupported` and `comparators` (`packages/uniterra-startup-check/src/semver.js:217-236`), and a wildcard token becomes an empty comparator list (`:174`) that `sets.some` already satisfies. The arms are not deleted here; the finding is routed for removal with its own acceptance. `evaluateRange`'s `switch` is exhaustive over the kinds `parseRange` can return.
- `holds`'s operator `switch` has no `default` (`packages/uniterra-startup-check/src/semver.js:246-257`) — no caller can observe a missing arm, because `expandToken` only emits the five operators of the `Comparator` type.
- `manifest.js`'s structural guards (`requireString`, `isPlainObject`, the duplicate sets) are folded into `B12` rather than given one row each: every one of them produces the same `manifest-unavailable` verdict and differs only in the detail text.
- `packages.js`'s `ENOENT` split (`packages/uniterra-startup-check/src/packages.js:72`) is folded into `B17` and `B30`, which report `missing` and `unreadable` in their detail.
- `index.js`'s `describe` (`packages/uniterra-startup-check/src/index.js:29-32`) is folded into `B03`: its two outcomes (`stack` and `String(value)`) differ only inside one refusal message.
- `sortedBy` (`packages/uniterra-startup-check/src/startup-check.js:105-107`) and `sameList` (`packages/uniterra-startup-check/src/startup-check.js:93-95`) are recorded as the determinism invariant below, not as branches: no caller observes them except through `B41` and `B42`.
- The always-recorded `bundled-file-contents-not-checked` entry (`packages/uniterra-startup-check/src/startup-check.js:311-315`) has no predicate, so it is the record's shape, not a branch; the id `B01` is not spent on it.
- `startup-check.js` never reads `manifest.startupCheck`; the field is validated for membership at `packages/uniterra-startup-check/src/manifest.js:126-127` and then unused. That is the trap below, not a branch.

## Selection paths

The start (`apply`): one refusal or one diagnostic set, then the exit choice. `B02`–`B04` converge on the exit predicate, so each of them has an outgoing edge.

```mermaid
flowchart TD
  E1(["profile start: the bundle row mounts"])
  P1{"profileContext present?<br/>packages/uniterra-startup-check/cordis.patch.yml:11"}
  P2{"config.manifestPath is a non-empty string when set?<br/>packages/uniterra-startup-check/src/index.js:60"}
  P3{"runStartupCheck threw?<br/>packages/uniterra-startup-check/src/index.js:67"}
  P4{"result.ok?<br/>packages/uniterra-startup-check/src/index.js:71"}
  P5{"result.skipped defined?<br/>packages/uniterra-startup-check/src/index.js:79"}
  P6{"result.disabled non-empty?<br/>packages/uniterra-startup-check/src/index.js:83"}
  P7{"result.recovered non-empty?<br/>packages/uniterra-startup-check/src/index.js:87"}
  P8{"typeof appExit === 'function'?<br/>packages/uniterra-startup-check/src/index.js:45"}
  B01["B01 row not mounted: no check, no message"]
  B02["B02 refused: config.manifestPath invalid"]
  B03["B03 refused: the check threw"]
  B04["B04 refused: every failure named in one block"]
  B05["B05 skipped: nothing to judge, start continues"]
  B06["B06 disabled plugin diagnostics"]
  B07["B07 re-enabled plugin diagnostics"]
  B08["B08 exit 1 through the launcher"]
  B09["B09 refusal thrown"]
  B10["B10 default: silent success, start proceeds"]

  E1 --> P1
  P1 -- "no" --> B01
  P1 -- "yes" --> P2
  P2 -- "invalid" --> B02
  P2 -- "absent or a string" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "no" --> B04
  P4 -- "yes" --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> B10
  B02 --> P8
  B03 --> P8
  B04 --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> B09
```

`runStartupCheck`, phase 1 — the authority, the profile, the own-version record and the member loop. The own-version record is read before the loop and its invalid outcome is recorded after it (`packages/uniterra-startup-check/src/startup-check.js:316`, which is `B26`'s site). A failing member `continue`s to the next member; the refusal is one aggregate at the end (`B24`), which is why the graph loops back to `PM` instead of ending at each failure.

```mermaid
flowchart TD
  E2(["runStartupCheck: judge the running profile"])
  P1{"bundled manifest located?<br/>packages/uniterra-startup-check/src/startup-check.js:122"}
  P2{"manifest readable and structurally valid?<br/>packages/uniterra-startup-check/src/startup-check.js:134"}
  P3{"profile.name in manifest.profiles?<br/>packages/uniterra-startup-check/src/startup-check.js:143"}
  P4{"profile package.json readable?<br/>packages/uniterra-startup-check/src/startup-check.js:160"}
  P5{"dependencies is a JSON object?<br/>packages/uniterra-startup-check/src/startup-check.js:174"}
  P6{"uniterra.ownVersions readable?<br/>packages/uniterra-startup-check/src/startup-check.js:193"}
  PM{"a next expected member?<br/>packages/uniterra-startup-check/src/startup-check.js:198"}
  P7{"resolves from the installation or the profile?<br/>packages/uniterra-startup-check/src/startup-check.js:205"}
  P8{"its package.json readable?<br/>packages/uniterra-startup-check/src/startup-check.js:213"}
  P9{"declares dsh.bundle.patch?<br/>packages/uniterra-startup-check/src/startup-check.js:220"}
  P10{"every declared patch file exists?<br/>packages/uniterra-startup-check/src/startup-check.js:228"}
  P11{"declares a version?<br/>packages/uniterra-startup-check/src/startup-check.js:236"}
  P12{"own member named in uniterra.ownVersions?<br/>packages/uniterra-startup-check/src/startup-check.js:243"}
  P13{"installed version equals its pin?<br/>packages/uniterra-startup-check/src/startup-check.js:246"}
  P14{"selected in dsh.profile.bundles?<br/>packages/uniterra-startup-check/src/startup-check.js:255"}
  P15{"failures.length &#62; 0?<br/>packages/uniterra-startup-check/src/startup-check.js:264"}
  P16{"an installation member was judged?<br/>packages/uniterra-startup-check/src/startup-check.js:269"}
  B11["B11 manifest not found"]
  B12["B12 manifest unreadable or invalid"]
  B13["B13 profile not declared: skip"]
  B14["B14 profile manifest unusable"]
  B15["B15 dependencies not an object"]
  B16["B16 member not resolvable"]
  B17["B17 member manifest unreadable"]
  B18["B18 member is not a bundle"]
  B19["B19 declared patch file absent"]
  B20["B20 member unversioned"]
  B21["B21 member at the wrong version"]
  B22["B22 own member unnamed: no version compared"]
  B23["B23 member installed but not selected"]
  B24["B24 refused with every member failure"]
  B25["B25 no installation member"]
  B26["B26 ownVersions unreadable: recorded, no version compared"]
  B27["B27 ownVersions absent: no version compared"]
  E2B(["phase 2: judge the user plugins"])

  E2 --> P1
  P1 -- "no" --> B11
  P1 -- "yes" --> P2
  P2 -- "no" --> B12
  P2 -- "yes" --> P3
  P3 -- "no" --> B13
  P3 -- "yes" --> P4
  P4 -- "no" --> B14
  P4 -- "yes" --> P5
  P5 -- "no" --> B15
  P5 -- "yes" --> P6
  P6 -- "invalid" --> B26
  P6 -- "absent" --> B27
  P6 -- "valid" --> PM
  B26 --> PM
  B27 --> PM
  PM -- "no" --> P15
  PM -- "yes" --> P7
  P7 -- "no" --> B16
  P7 -- "yes" --> P8
  P8 -- "no" --> B17
  P8 -- "yes" --> P9
  P9 -- "no" --> B18
  P9 -- "yes" --> P10
  P10 -- "no" --> B19
  P10 -- "yes" --> P11
  P11 -- "no" --> B20
  P11 -- "yes" --> P12
  P12 -- "own, unnamed" --> B22
  P12 -- "named, or not an own member" --> P13
  P13 -- "no" --> B21
  P13 -- "yes" --> P14
  P14 -- "no" --> B23
  P14 -- "yes" --> PM
  B16 --> PM
  B17 --> PM
  B18 --> PM
  B19 --> PM
  B20 --> PM
  B21 --> PM
  B22 --> P14
  B23 --> PM
  P15 -- "yes" --> B24
  P15 -- "no" --> P16
  P16 -- "no" --> B25
  P16 -- "yes" --> E2B
```

`runStartupCheck`, phase 2 — the user-plugin state machine and the one write. The inspection loop records an undecidable plugin and never disables on missing data; the state machine is drawn once and repeats per collected plugin.

```mermaid
flowchart TD
  E3(["runStartupCheck phase 2: user plugins, record, write"])
  PD{"a next profile dependency?<br/>packages/uniterra-startup-check/src/startup-check.js:334"}
  P1{"is it a bundled member of this profile?<br/>packages/uniterra-startup-check/src/startup-check.js:335"}
  P2{"resolves from the installation or the profile?<br/>packages/uniterra-startup-check/src/startup-check.js:337"}
  P3{"its package.json readable?<br/>packages/uniterra-startup-check/src/startup-check.js:346"}
  P4{"declares dsh.bundle.patch?<br/>packages/uniterra-startup-check/src/startup-check.js:354"}
  P5{"declares a version?<br/>packages/uniterra-startup-check/src/startup-check.js:363"}
  PJ(["judgePlugin: next diagram"])
  PU{"a next judged user plugin?<br/>packages/uniterra-startup-check/src/startup-check.js:388"}
  P6{"judgement.conflicts.length &#62; 0?<br/>packages/uniterra-startup-check/src/startup-check.js:393"}
  P7{"currently selected?<br/>packages/uniterra-startup-check/src/startup-check.js:394"}
  P8{"a record for it?<br/>packages/uniterra-startup-check/src/startup-check.js:399"}
  P9{"recorded, and no undecidable declaration?<br/>packages/uniterra-startup-check/src/startup-check.js:406"}
  P10{"recorded?<br/>packages/uniterra-startup-check/src/startup-check.js:412"}
  P11{"the stored record readable?<br/>packages/uniterra-startup-check/src/startup-check.js:375"}
  P12{"still declared in dependencies?<br/>packages/uniterra-startup-check/src/startup-check.js:429"}
  P13{"persist and changed?<br/>packages/uniterra-startup-check/src/startup-check.js:445"}
  B28["B28 bundled dependency: not a user plugin"]
  B29["B29 installed-package-missing"]
  B30["B30 installed-package-unreadable"]
  B31["B31 not-a-bundle"]
  B32["B32 installed-package-unversioned"]
  B33["B33 state-record-invalid"]
  B34["B34 temporarily disabled"]
  B35["B35 still disabled"]
  B36["B36 already unselected, unrecorded: not adopted"]
  B37["B37 re-enabled and recorded as recovered"]
  B38["B38 recorded but undecidable: stays disabled"]
  B39["B39 nothing recorded, nothing unmet"]
  B40["B40 stale record dropped"]
  B41["B41 no write: state unchanged or dry run"]
  B42["B42 profile manifest rewritten atomically"]

  E3 --> PD
  PD -- "yes" --> P1
  P1 -- "yes" --> B28
  P1 -- "no" --> P2
  P2 -- "no" --> B29
  P2 -- "yes" --> P3
  P3 -- "no" --> B30
  P3 -- "yes" --> P4
  P4 -- "no" --> B31
  P4 -- "yes" --> P5
  P5 -- "no" --> B32
  P5 -- "yes" --> PD
  PD -- "no" --> P11
  B28 --> PD
  B29 --> PD
  B30 --> PD
  B31 --> PD
  B32 --> PD
  P11 -- "invalid" --> B33
  P11 -- "ok or absent" --> PU
  B33 --> PU
  PU -- "yes" --> PJ
  PJ --> P6
  P6 -- "yes" --> P7
  P7 -- "yes" --> B34
  P7 -- "no" --> P8
  P8 -- "yes" --> B35
  P8 -- "no" --> B36
  P6 -- "no" --> P9
  P9 -- "yes" --> B37
  P9 -- "no" --> P10
  P10 -- "yes" --> B38
  P10 -- "no" --> B39
  B34 --> PU
  B35 --> PU
  B36 --> PU
  B37 --> PU
  B38 --> PU
  B39 --> PU
  PU -- "no" --> P12
  P12 -- "no" --> B40
  P12 -- "yes" --> P13
  B40 --> P13
  P13 -- "yes" --> B42
  P13 -- "no" --> B41
```

`judgePlugin` — which declaration is compared with which version. Every comparison funnels into the provider and range gates, so `B45`–`B47` are reachable from each declaration class; the loops over peers and dependencies are drawn once.

```mermaid
flowchart TD
  E4(["judgePlugin: one user plugin's package.json"])
  P1{"engines is a JSON object?<br/>packages/uniterra-startup-check/src/compatibility.js:140"}
  P2{"engines.dsh declared?<br/>packages/uniterra-startup-check/src/compatibility.js:143"}
  P3{"engines.dsh is a string?<br/>packages/uniterra-startup-check/src/compatibility.js:145"}
  P4{"peerDependencies is a JSON object?<br/>packages/uniterra-startup-check/src/compatibility.js:147"}
  P5{"a dsh-family peer name?<br/>packages/uniterra-startup-check/src/compatibility.js:151"}
  P6{"dependencies is a JSON object?<br/>packages/uniterra-startup-check/src/compatibility.js:157"}
  PD{"a next dependency?<br/>packages/uniterra-startup-check/src/compatibility.js:160"}
  P7{"is its range a workspace protocol?<br/>packages/uniterra-startup-check/src/compatibility.js:162"}
  P8{"a dsh-family name, inside the workspace branch?<br/>packages/uniterra-startup-check/src/compatibility.js:163"}
  P9{"a dsh-family name, for an ordinary range?<br/>packages/uniterra-startup-check/src/compatibility.js:161"}
  PP{"a next non-dsh peer?<br/>packages/uniterra-startup-check/src/compatibility.js:179"}
  P10{"is its range a workspace protocol?<br/>packages/uniterra-startup-check/src/compatibility.js:181"}
  P11{"a declared provider exists?<br/>packages/uniterra-startup-check/src/compatibility.js:107"}
  P12{"the declared range is a string?<br/>packages/uniterra-startup-check/src/compatibility.js:108"}
  PV{"evaluateRange verdict?<br/>packages/uniterra-startup-check/src/compatibility.js:117"}
  B43["B43 no provider: not compared"]
  B44["B44 requirement-not-a-string"]
  B45["B45 satisfied: nothing recorded"]
  B46["B46 range-unsupported: recorded, not disabled"]
  B47["B47 unsatisfied: conflict, plugin disabled"]
  B48["B48 engines-not-an-object"]
  B49["B49 engines.dsh decides alone: dsh peers ignored"]
  B50["B50 engines.dsh not a string"]
  B51["B51 peerDependencies-not-an-object"]
  B52["B52 dsh peer compared with the installation"]
  B53["B53 dependencies-not-an-object"]
  B54["B54 workspace-protocol-outside-an-installation"]
  B55["B55 dsh dependency: workspace range read as star"]
  B56["B56 dsh dependency compared with the installation"]
  B57["B57 other dependency compared with its provider"]
  B58["B58 other peer compared with its provider"]
  DONE(["judgePlugin returns conflicts and unsupported"])

  E4 --> P1
  P1 -- "no" --> B48
  P1 -- "yes" --> P2
  P2 -- "yes" --> P3
  P3 -- "yes" --> B49
  P3 -- "no" --> B50
  P2 -- "no" --> P4
  P4 -- "no" --> B51
  P4 -- "yes" --> P5
  P5 -- "yes" --> B52
  P5 -- "no: no dsh peer left" --> P6
  B48 --> P6
  B49 --> P6
  B50 --> P6
  B51 --> P6
  P6 -- "no" --> B53
  P6 -- "yes" --> PD
  PD -- "yes" --> P7
  PD -- "no" --> PP
  P7 -- "yes" --> P8
  P7 -- "no" --> P9
  P8 -- "yes" --> B55
  P8 -- "no" --> B54
  P9 -- "yes" --> B56
  P9 -- "no" --> B57
  B53 --> PP
  PP -- "yes" --> P10
  PP -- "no" --> DONE
  P10 -- "yes" --> B54
  P10 -- "no" --> B58
  B52 --> P11
  B55 --> P11
  B56 --> P11
  B57 --> P11
  B58 --> P11
  P11 -- "no" --> B43
  P11 -- "yes" --> P12
  P12 -- "no" --> B44
  P12 -- "yes" --> PV
  PV -- "satisfied" --> B45
  PV -- "unsupported" --> B46
  PV -- "unsatisfied" --> B47
```

`evaluateRange` — the verdict each range form produces. The token forms (`B66`–`B71`) all become comparators, then one set test decides; `B74` is entered whenever the cores are equal, and returns into the same test.

```mermaid
flowchart TD
  E5(["evaluateRange: one provider version against one range"])
  P1{"the provider version parses?<br/>packages/uniterra-startup-check/src/semver.js:268"}
  P2{"the range is a string?<br/>packages/uniterra-startup-check/src/semver.js:218"}
  P3{"the trimmed range is empty?<br/>packages/uniterra-startup-check/src/semver.js:220"}
  P4{"a protocol specifier?<br/>packages/uniterra-startup-check/src/semver.js:221"}
  P5{"an empty alternative?<br/>packages/uniterra-startup-check/src/semver.js:225"}
  P6{"a hyphen range?<br/>packages/uniterra-startup-check/src/semver.js:226"}
  P7{"every token expands?<br/>packages/uniterra-startup-check/src/semver.js:230"}
  P8{"which token operator?<br/>packages/uniterra-startup-check/src/semver.js:174-209"}
  P9{"some alternative holds all its comparators?<br/>packages/uniterra-startup-check/src/semver.js:278"}
  P10{"the cores are equal, so the prerelease list decides?<br/>packages/uniterra-startup-check/src/semver.js:94"}
  B59["B59 provider version is not a version"]
  B60["B60 range is not a string"]
  B61["B61 empty range: unsatisfied, empty-range"]
  B62["B62 protocol specifier"]
  B63["B63 empty alternative"]
  B64["B64 hyphen range"]
  B65["B65 range token outside the supported set"]
  B66["B66 wildcard: satisfied"]
  B67["B67 bare partial: its band"]
  B68["B68 exact version: equality"]
  B69["B69 caret range: its band"]
  B70["B70 tilde range: its band"]
  B71["B71 strict comparator: one bound"]
  B72["B72 satisfied by some alternative"]
  B73["B73 unsatisfied: range-not-met"]
  B74["B74 prerelease ordering decides"]

  E5 --> P1
  P1 -- "no" --> B59
  P1 -- "yes" --> P2
  P2 -- "no" --> B60
  P2 -- "yes" --> P3
  P3 -- "yes" --> B61
  P3 -- "no" --> P4
  P4 -- "yes" --> B62
  P4 -- "no" --> P5
  P5 -- "yes" --> B63
  P5 -- "no" --> P6
  P6 -- "yes" --> B64
  P6 -- "no" --> P7
  P7 -- "no" --> B65
  P7 -- "yes" --> P8
  P8 -- "star or x" --> B66
  P8 -- "bare partial" --> B67
  P8 -- "a definite version" --> B68
  P8 -- "caret" --> B69
  P8 -- "tilde" --> B70
  P8 -- "strict bound" --> B71
  B66 --> P9
  B67 --> P9
  B68 --> P9
  B69 --> P9
  B70 --> P9
  B71 --> P9
  P9 -- "yes" --> B72
  P9 -- "no" --> B73
  P9 -- "equal cores" --> P10
  P10 -- "the prerelease list orders them" --> B74
  B74 --> P9
```

## Invariants and traps

- **A refusal writes nothing.** `runStartupCheck` returns at `packages/uniterra-startup-check/src/startup-check.js:264` before the only write at `:445-447`, and the skip returns at `:144`. No member is installed, substituted or downgraded; the profile manifest is untouched on a refusal.
- **The write is atomic and keeps the file's mode.** A temporary `<path>.uniterra-startup-check.tmp` is written and then renamed over the manifest (`packages/uniterra-startup-check/src/profile-manifest.js:138-144`), so a reader sees the previous file or the new one, never a partial write.
- **The record is stable when the state is stable.** Every list is sorted deterministically (`packages/uniterra-startup-check/src/startup-check.js:105-107`, `:435-440`) and `recordChanged` compares serialized JSON (`:443`). Drop a sort and `changed` becomes permanently true, so the profile manifest is rewritten on every start — not enforced by any test.
- **`disabledAt` is the first disablement.** It is carried from the record on a repeat (`packages/uniterra-startup-check/src/startup-check.js:396`, `:400`) and set to `now` only for a plugin that had no record (`:396`).
- **Resolution is installation-first.** The anchors are `[profile.installAnchor, join(profile.dir, 'package.json')]` (`packages/uniterra-startup-check/src/startup-check.js:197`) and an absent anchor is skipped (`packages/uniterra-startup-check/src/packages.js:54`). A bundle whose name the installation also carries resolves to the installation copy, never to the profile's own `node_modules` (`packages/uniterra-startup-check/README.md:148-151`).
- **Re-enabling appends.** `nextSelection.push(plugin.name)` (`packages/uniterra-startup-check/src/startup-check.js:408`) puts the bundle at the end of `dsh.profile.bundles`, not back at its generated position, and the host composes in list order.
- **`withSelection` and `withRecord` spread the record's neighbours.** The generator's `uniterra.bundled`, `generatedBy` and `ownVersions` survive a rewrite (`packages/uniterra-startup-check/src/profile-manifest.js:165`, `:277`), but the whole file is re-serialized with two-space indent and a trailing newline (`:142`), so formatting and key order are normalized on the first write.
- **The check never uses the manifest's `startupCheck` field to decide whether to run.** It is validated for membership (`packages/uniterra-startup-check/src/manifest.js:126-127`) and read nowhere in `runStartupCheck`; which member is the check is decided by the patch row. A future edit that gates on the field changes nothing today and a great deal tomorrow.
- **A patch declaration that is neither a string nor a list of strings passes the patch check.** `bundlePatchOf` is still defined, so `B18` does not fire; `bundlePatchFilesOf` returns `[]` (`packages/uniterra-startup-check/src/packages.js:116-119`), so `B19` does not fire, and no file is probed. Not enforced.
- **Two schema versions, not one.** The bundled manifest is `schemaVersion: 2` (`packages/uniterra-startup-check/src/manifest.js:17`); the check's own record is `schemaVersion: 1` (`packages/uniterra-startup-check/src/profile-manifest.js:23`). Writing one number into the other's field refuses the start (`B12`) or discards the record (`B33`).
- **No file lock.** The check writes the same `profiles/<name>/package.json` the plugin manager writes, and its only read of the file is at `packages/uniterra-startup-check/src/startup-check.js:159`, so a start racing a manager write loses one of the two writes rather than merging them (`packages/uniterra-startup-check/README.md:144-147`). Not enforced.
- **The contents of a bundled file are never compared.** A `bundled-file-contents-not-checked` entry is recorded on every successful judgement (`packages/uniterra-startup-check/src/startup-check.js:310-315`); presence, declared patch files and the pinned version are the whole comparison.

## Verify

```sh
# syntax only, no tree touched
node --check packages/uniterra-startup-check/src/startup-check.js

# the judgement, read-only: persist:false is required against this tree, the default writes the profile
node --input-type=module -e "import { runStartupCheck } from './packages/uniterra-startup-check/src/startup-check.js'; console.log(JSON.stringify(runStartupCheck({ profile: { name: 'uniterra', dir: 'profiles/uniterra', installAnchor: 'profiles/uniterra/package.json' }, persist: false }), null, 2))"

# one range verdict, no filesystem at all
node --input-type=module -e "import { evaluateRange } from './packages/uniterra-startup-check/src/semver.js'; console.log(evaluateRange('0.2.2-rc.5', '^0.2.0'))"
```

The dry run reports every bundled member as `member-missing`, because this tree carries no `node_modules`: that exercises `B16` and `B24`, not the accept path. The accept path and the disable-and-recover cycle were measured by the flow suite's F1 model, which was removed on 2026-12-06; until a new suite exists they are exercised only by a real profile boot, so a change to `judgePlugin` needs one.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` `src/` holds modules of one package: no manifest, no second entry point, and every module is reached from `src/index.js` or from the exported surface listed above.

## Provenance

- generated: `4f5db206b6ba766d495dc7346827de1858bd9cf3` @ `2026-12-02`
- by: `pdd-study` round `1`
<!-- study:end -->
