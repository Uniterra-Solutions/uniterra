# uniterra-runtime

<!-- study:begin -->
## Scope

The product's environment bundle. On every start it decides whether the product's own Node runtime and
package manager, installed inside the product home, are usable; if they are not it installs them, and it
provides the `uniterraRuntime` service that every other bundle's child processes take their environment from.
One judgement, one provisioning, one record: the record at `<home>/runtime/record.json` is the only claim that
the environment is configured, so it is deleted before the first provisioning step and written only after the
last one, atomically. A configured environment is verified piece by piece and reused with no network at all; a
record the start can read but cannot honour is refused as `environment-broken` and never repaired in place; a
provisioning step that fails ends the start as `provision-failed`, naming the step and the direction, and leaves
no record, so the next start tries again. The bundle owns the pins, the download, the archive verification, the
lock, the layout, the variable scrubbing and the service, and nothing else — it does not start the launcher,
does not know the build, and does not read the profile's bundle list. The shell repeats one literal of the
layout (`runtime/bin`), and no other module names a version or a path under the home.

## Entry points

| Entry point                                        | Invocation                                                                                                                    | Site                                              |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| the start (bundle row)                             | the profile's third bundle layer mounting; `profileContext` decides whether the row is mounted                                | `packages/uniterra-runtime/cordis.patch.yml:13`   |
| exported `apply(ctx)`                              | the loader applying the row; it provides the service and makes this start's environment ready on first need                   | `packages/uniterra-runtime/src/index.js:70`       |
| exported `ensure(home, options)`                   | `ensure(home, { onLine, fetcher })`, a configured judgement or a provisioning; resolves `{ record, provisioned }`             | `packages/uniterra-runtime/src/provision.js:122`  |
| exported `assertConfigured(home, record)`          | the truth of a record the start says is configured: every piece runs at the record's version                                  | `packages/uniterra-runtime/src/provision.js:218`  |
| exported `provision(home, options)`                | the provisioning alone; `ensure` calls it when the record cannot be honoured                                                  | `packages/uniterra-runtime/src/provision.js:149`  |
| exported `environment(home, extra)`                | one child's environment: the ambient one with the machine's overrides removed, the home's layout applied, `extra` merged last | `packages/uniterra-runtime/src/environment.js:77` |
| `record.read` / `matchesPins` / `write` / `remove` | the record's four operations; nothing else writes the record                                                                  | `packages/uniterra-runtime/src/record.js:30`      |

## Branches

Rows are ordered by entry point: `B01`–`B07` and `B50`–`B52` the start (the last three were added after the
lazy-start fix of 2026-12-02 and keep their ids rather than renumbering the 49 rows below), `B08`–`B19` `ensure` and `assertConfigured`,
`B20`–`B41` `provision`, `B42`–`B49` `environment`. The four refusal classes are the product's vocabulary
(`docs/history/eras/10-the-environment-is-ours.md:186`–`:200`): `provision-failed` and `environment-broken` are this bundle's, `environment-not-configured` and
`machine-tool-missing` belong to the desktop verb (`packages/uniterra/AGENTS.md`).

| id    | branch                                                            | behaviour (observable)                                                                                                                                                                                                                                      | trigger (quoted)                                                                                                                               | site                                              | example                                                                                           | notes                                                                                                                                                                                                                                                                                                            |
| ----- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `B01` | row not mounted                                                   | no environment is made, no service is provided, and the profile starts with whatever the machine gives                                                                                                                                                      | `disabled: !!js "!ctx.get('profileContext')"`                                                                                                  | `packages/uniterra-runtime/cordis.patch.yml:13`   | an embedding host that mounts the bundle without the launcher's `profileContext`                  | the same guard the base layer and the startup check use for their launcher-only rows                                                                                                                                                                                                                             |
| `B02` | service provided before it settles                                | a consumer that runs before the environment is ready still finds `uniterraRuntime` and awaits the same work the start waits for                                                                                                                             | `ctx.provide('uniterraRuntime', service)`                                                                                                      | `packages/uniterra-runtime/src/index.js:116`      | the desktop verb's `apply` runs later in the same profile and reads the service                   | the lazy `ready` getter is defined before `provide` (`packages/uniterra-runtime/src/index.js:115`) so a consumer cannot miss it                                                                                                                                                                                  |
| `B03` | one `ensure` per start                                            | the start's environment is one promise, shared by every consumer: a second consumer awaits the first start's work, never a second provisioning                                                                                                              | `if (started !== undefined) return started`                                                                                                    | `packages/uniterra-runtime/src/index.js:95`       | two bundles reading `uniterraRuntime` in one start                                                | the one `ensure` call is `packages/uniterra-runtime/src/index.js:96`; the promise is stored on the service as `ready`; the plugin provides it synchronously and starts no launcher work of its own                                                                                                               |
| `B04` | configured start                                                  | `ready` resolves, `node` and `packageManager` are filled from the record, and one line names the kernel's node and path; no network is touched                                                                                                              | `started = ensure(home, { onLine: print }).then(result => {`                                                                                   | `packages/uniterra-runtime/src/index.js:96`       | the second start on a home whose record is complete                                               | the configured line itself is `packages/uniterra-runtime/src/provision.js:130`; the kernel line is `packages/uniterra-runtime/src/index.js:102`                                                                                                                                                                  |
| `B05` | refused start                                                     | one `uniterra-runtime:` line carries the refusal, then the start ends; no build and no launcher work follows                                                                                                                                                | `refuseStart(ctx, \`uniterra-runtime: ${describe(error)}\`)`                                                                                   | `packages/uniterra-runtime/src/index.js:105`      | a provisioning step that failed, or a broken environment                                          | `describe` keeps a refusal's one-line message and an ordinary error's stack (`packages/uniterra-runtime/src/index.js:35`)                                                                                                                                                                                        |
| `B06` | refusal ends the start through the launcher                       | the launcher's own `exit(1)`, so a refused start is non-zero                                                                                                                                                                                                | `if (typeof exit === 'function') {`                                                                                                            | `packages/uniterra-runtime/src/index.js:58`       | a `dsh` launch that provides `appExit`                                                            | the service is read as `ctx.get('appExit')` (`packages/uniterra-runtime/src/index.js:57`)                                                                                                                                                                                                                        |
| `B07` | refusal thrown                                                    | an embedding host with no exit request gets the refusal as a throw                                                                                                                                                                                          | `throw new Error(message)`                                                                                                                     | `packages/uniterra-runtime/src/index.js:62`       | a host that mounts the profile without `appExit`                                                  | a throw is the only stop such a host offers                                                                                                                                                                                                                                                                      |
| `B50` | the environment is made on first need, not at mount               | the row provides the service and returns; nothing is downloaded until something awaits `ready` or the launcher commits readiness, so a start that refuses before it needs an environment spends no network and prints no runtime line after its own refusal | `Object.defineProperty(service, 'ready', { enumerable: true, get: startThisStart })`                                                           | `packages/uniterra-runtime/src/index.js:115`      | a desktop verb with no checkout: it refuses without touching `ready`, and no provisioning runs    | measured 2026-12-02 on the flow model: with eager provisioning the F6 and F5 desktop refusals carried a 56 MB download whose last line replaced the verb's refusal in the bench's `failure.message` (F6 4 rows, F1 18, F5 12 red); with the lazy start the same machines refuse clean and F1/F6 return to exit 0 |
| `B51` | an ordinary start provisions after the launcher commits readiness | the launcher commits `appReady` only after boot and host setup succeeded, so the environment is made once the profile has started, and a start the startup check refused never reaches the commit                                                           | `ctx.effect(() => appReady.onReady(() => { void startThisStart() }))`                                                                          | `packages/uniterra-runtime/src/index.js:124`      | `uniterra` with no arguments on a fresh home: the TUI mounts, then the environment is provisioned | the signal is provided by the launcher (`vendor/dsh-harness/packages/boot/cmdline/src/index.ts:88`) and committed only after boot (`vendor/dsh-harness/apps/cli/src/profile-boot.ts:355`); a consumer awaiting `ready` starts the work earlier, which is how the desktop verb provisions before it builds        |
| `B52` | no readiness signal: provision at mount                           | a host that provides no `appReady` gets the environment made during the row's mount, because nothing will ever commit a readiness the host does not have                                                                                                    | `if (appReady === undefined                                                                                                                    |                                                   | typeof appReady.onReady !== 'function') {`                                                        | `packages/uniterra-runtime/src/index.js:118`                                                                                                                                                                                                                                                                     | a host that mounts the profile without the launcher's cmdline service                                                                                       | the same fallback a host without `appExit` gets at `B07` |
| `B08` | record unreadable or invalid                                      | the start is refused as `environment-broken` naming the record and why it is unusable; nothing is repaired and nothing is provisioned                                                                                                                       | `if (recorded.invalid !== undefined) {`                                                                                                        | `packages/uniterra-runtime/src/provision.js:125`  | a truncated or hand-edited `record.json`, or a `schemaVersion` this bundle does not know          | the read's reasons are `packages/uniterra-runtime/src/record.js:37`, `:43`, `:46`; the refusal direction is "the environment has to be provisioned again; nothing was repaired"                                                                                                                                  |
| `B09` | record matches the pins and every piece runs                      | the environment is inherited: `assertConfigured` verifies it, one line names the node and pnpm, and `ensure` resolves with `provisioned: false`                                                                                                             | `if (recorded.record !== undefined && matchesPins(recorded.record)) {`                                                                         | `packages/uniterra-runtime/src/provision.js:128`  | the second start after a successful provisioning                                                  | `matchesPins` compares both versions (`packages/uniterra-runtime/src/record.js:79`); the verification is `B13`–`B19`                                                                                                                                                                                             |
| `B10` | record absent                                                     | the start provisions the pinned environment; the absence is the only "not configured"                                                                                                                                                                       | `if (error.code === 'ENOENT') return { absent: true }`                                                                                         | `packages/uniterra-runtime/src/record.js:36`      | a fresh home, or one whose provisioning was interrupted                                           | `ensure` falls through to `provision` (`packages/uniterra-runtime/src/provision.js:133`); an interrupted provisioning leaves the record absent by construction (`B41`)                                                                                                                                           |
| `B11` | record made for another version                                   | a pin change, not a broken environment: the pinned version is provisioned over it                                                                                                                                                                           | `return record.node.version === NODE_VERSION &&`                                                                                               | `packages/uniterra-runtime/src/record.js:79`      | the product moved from Node `24.21.0` to another pin                                              | `matchesPins` also requires the pnpm name and version (`packages/uniterra-runtime/src/record.js:80`–`:81`); `ensure`'s fall-through is the same `provision` call as `B10`                                                                                                                                        |
| `B12` | provisioned by this start                                         | the record is written, then one line names the provisioned node and pnpm and the home                                                                                                                                                                       | `onLine(\`uniterra-runtime: provisioned node ${NODE_VERSION} at ${nodeRoot(home)} and pnpm ${PNPM_VERSION} at ${pnpmShim(home)} in ${home}\`)` | `packages/uniterra-runtime/src/provision.js:198`  | the first start on a fresh home                                                                   | the second line says the next start runs on the provisioned node (`packages/uniterra-runtime/src/provision.js:199`); `provision` returns `{ record, provisioned: true }` (`:200`)                                                                                                                                |
| `B13` | the record names another node root                                | `environment-broken`, naming the recorded root and this home's root; nothing is repaired                                                                                                                                                                    | `if (record.node.root !== nodeRoot(home)) {`                                                                                                   | `packages/uniterra-runtime/src/provision.js:220`  | a home moved or copied from another path, leaving an absolute record                              | the refusal builder is `packages/uniterra-runtime/src/provision.js:219`; every broken verdict names the piece and points at provisioning again                                                                                                                                                                   |
| `B14` | the configured environment's path entry is incomplete             | `environment-broken`, naming the missing entries; a child would otherwise fall back to the machine's copy                                                                                                                                                   | `if (missing.length > 0) {`                                                                                                                    | `packages/uniterra-runtime/src/provision.js:224`  | `<home>/runtime/bin/pnpm` deleted                                                                 | `missingBinEntries` counts a dangling symlink as missing (`packages/uniterra-runtime/src/provision.js:733`)                                                                                                                                                                                                      |
| `B15` | the recorded node does not run                                    | `environment-broken`, carrying the reason the node could not be started                                                                                                                                                                                     | `if (nodeRun.failed !== undefined) throw broken('node', nodeRun.failed)`                                                                       | `packages/uniterra-runtime/src/provision.js:229`  | the unpacked distribution is the wrong platform's                                                 | `runPiece` runs the piece with the environment's own variables (`packages/uniterra-runtime/src/provision.js:675`)                                                                                                                                                                                                |
| `B16` | the recorded node answers another version                         | `environment-broken`, naming the answer and the recorded version                                                                                                                                                                                            | `if (nodeRun.output !== \`v${record.node.version}\`) {`                                                                                        | `packages/uniterra-runtime/src/provision.js:230`  | a `record.json` naming `24.21.0` while the binary is another release                              | the answer is compared with the record, not with the pin; a pin change is `B11`, not this row                                                                                                                                                                                                                    |
| `B17` | the recorded pnpm does not run                                    | `environment-broken`, naming the pnpm shim                                                                                                                                                                                                                  | `if (pnpmRun.failed !== undefined) throw broken('pnpm', pnpmRun.failed)`                                                                       | `packages/uniterra-runtime/src/provision.js:235`  | the `runtime/pnpm` prefix deleted                                                                 | the shim execs the environment's node (`packages/uniterra-runtime/src/provision.js:608`)                                                                                                                                                                                                                         |
| `B18` | the recorded pnpm answers another version                         | `environment-broken`, naming the answer and the recorded version                                                                                                                                                                                            | `if (pnpmRun.output !== record.packageManager.version) {`                                                                                      | `packages/uniterra-runtime/src/provision.js:236`  | the pnpm tarball replaced by hand                                                                 | the recorded version is the one the record claims, so this cannot fire on a pin change                                                                                                                                                                                                                           |
| `B19` | the store or the cache is missing                                 | `environment-broken`, naming the directory that is not there                                                                                                                                                                                                | `if (isDirectory(dir) === false) throw broken(piece, \`${dir} is not a directory; the environment's ${piece} is missing\`)`                    | `packages/uniterra-runtime/src/provision.js:240`  | `runtime/store` deleted to force a fresh resolution                                               | the pair is `[['store', storeDir(home)], ['cache', cacheDir(home)]]` (`packages/uniterra-runtime/src/provision.js:239`)                                                                                                                                                                                          |
| `B20` | platform not provisionable                                        | `provision-failed`, naming the platform and the supported set; nothing is written                                                                                                                                                                           | `if (NODE_PLATFORMS.includes(NODE_PLATFORM) === false) {`                                                                                      | `packages/uniterra-runtime/src/provision.js:152`  | Windows, which the product does not ship (`docs/history/index.md:111`)                            | the refusal is `resolve the platform` (`packages/uniterra-runtime/src/provision.js:153`–`:158`); `NODE_PLATFORMS` is `packages/uniterra-runtime/src/pin.js:32`                                                                                                                                                   |
| `B21` | the runtime directories cannot be made                            | `provision-failed`, naming the directory and the write check                                                                                                                                                                                                | `throw refusal('provision-failed', 'prepare the home'`                                                                                         | `packages/uniterra-runtime/src/provision.js:253`  | a read-only home                                                                                  | the directories are `runtime/`, `runtime/bin`, `store`, `cache`, `tmp` (`packages/uniterra-runtime/src/provision.js:249`)                                                                                                                                                                                        |
| `B22` | the lock is free                                                  | this start owns the lock and provisions; the lock is a file created with the exclusive flag                                                                                                                                                                 | `if (fd !== undefined) return { fd }`                                                                                                          | `packages/uniterra-runtime/src/provision.js:277`  | the first start on a fresh home                                                                   | the lock's content is `{ pid, startedAt }` (`packages/uniterra-runtime/src/provision.js:315`); `releaseLock` will not remove another start's lock (`:336`)                                                                                                                                                       |
| `B23` | another start provisioned while this one waited                   | the waiting start uses the environment the other start made and provisions nothing                                                                                                                                                                          | `if (lock.record !== undefined) {`                                                                                                             | `packages/uniterra-runtime/src/provision.js:162`  | two terminals started on a fresh home                                                             | the line says `another start provisioned the environment; using it` (`packages/uniterra-runtime/src/provision.js:163`)                                                                                                                                                                                           |
| `B24` | the lock is held and a configured record appears                  | the waiting start observes the record and never a partially made environment; it returns the environment the other start made                                                                                                                               | `if (seen.record !== undefined && matchesPins(seen.record)) return { record: seen.record }`                                                    | `packages/uniterra-runtime/src/provision.js:285`  | the second terminal polls `runtime/record.json` every 250 ms                                      | the poll interval is `packages/uniterra-runtime/src/provision.js:72`; the wait announces itself once (`:291`)                                                                                                                                                                                                    |
| `B25` | the lock is stale                                                 | the lock older than fifteen minutes is removed and this start tries again                                                                                                                                                                                   | `if (stat !== undefined && Date.now() - stat.mtimeMs > LOCK_STALE_MS) {`                                                                       | `packages/uniterra-runtime/src/provision.js:279`  | a provisioning killed by a reboot                                                                 | the age limit is `packages/uniterra-runtime/src/provision.js:66`; the line says so (`:280`)                                                                                                                                                                                                                      |
| `B26` | the lock was held for fifteen minutes                             | `provision-failed`: start again after the other start ends                                                                                                                                                                                                  | `if (Date.now() - startedAt > LOCK_WAIT_MS) {`                                                                                                 | `packages/uniterra-runtime/src/provision.js:287`  | a wedged provisioning the stale rule cannot age out                                               | the wait bound is `packages/uniterra-runtime/src/provision.js:69`                                                                                                                                                                                                                                                |
| `B27` | the lock cannot be created                                        | `provision-failed` naming the lock path; nothing was provisioned                                                                                                                                                                                            | `throw refusal('provision-failed', 'take the lock'`                                                                                            | `packages/uniterra-runtime/src/provision.js:312`  | the home is read-only but already has a `runtime/` directory                                      | a second refusal on the same path comes from writing the lock's content (`packages/uniterra-runtime/src/provision.js:319`)                                                                                                                                                                                       |
| `B28` | the record was re-read under the lock                             | a record that matches the pins under the lock is used instead of deleted: the environment a waited start made must not be deleted                                                                                                                           | `if (existing.record !== undefined && matchesPins(existing.record)) {`                                                                         | `packages/uniterra-runtime/src/provision.js:170`  | this start waited on the lock, and the other start finished between the first read and the lock   | this is the re-read's only outcome; otherwise the record is removed (`packages/uniterra-runtime/src/provision.js:174`)                                                                                                                                                                                           |
| `B29` | the record cannot be deleted                                      | `provision-failed`, naming the record path; nothing is downloaded                                                                                                                                                                                           | `throw refusal('provision-failed', 'delete the record'`                                                                                        | `packages/uniterra-runtime/src/provision.js:176`  | the home became read-only after the lock was taken                                                | delete-first is what makes `B41` true: a failed step leaves no claim                                                                                                                                                                                                                                             |
| `B30` | the node archive does not verify                                  | `provision-failed`, naming the archive, the published digest and the computed one; nothing is unpacked                                                                                                                                                      | `if (actual !== expected) {`                                                                                                                   | `packages/uniterra-runtime/src/provision.js:447`  | a proxy that rewrites the archive                                                                 | the digest list is `SHASUMS256.txt` (`packages/uniterra-runtime/src/provision.js:438`); a list with no entry is refused first (`:443`)                                                                                                                                                                           |
| `B31` | the node distribution is moved into the layout                    | the verified archive is unpacked under `runtime/tmp/`, checked for the distribution directory, and moved whole into `runtime/node/<version>/`                                                                                                               | `renameSync(extracted, root)`                                                                                                                  | `packages/uniterra-runtime/src/provision.js:534`  | the first provisioning on a supported platform                                                    | moved whole, never copied file by file: no reader observes a half-made runtime (`packages/uniterra-runtime/src/provision.js:518`–`:519`)                                                                                                                                                                         |
| `B32` | the unpacked archive has no distribution directory                | `provision-failed`, naming the archive and the directory the pin names                                                                                                                                                                                      | `if (existsSync(extracted) === false) {`                                                                                                       | `packages/uniterra-runtime/src/provision.js:527`  | an archive from a mirror with a different layout                                                  | the expected directory comes from the pin (`packages/uniterra-runtime/src/pin.js:41`)                                                                                                                                                                                                                            |
| `B33` | the pnpm registry document is unusable                            | `provision-failed`, naming the registry URL and the reason                                                                                                                                                                                                  | `if (typeof tarballUrl !== 'string' \|\| tarballUrl === '') {`                                                                                 | `packages/uniterra-runtime/src/provision.js:473`  | a registry answer that is not the package document                                                | the document's tarball URL is the authority for where the tarball lives, so a mirror is still held to the document (`:457`–`:458`); the JSON read is `:467`–`:471`                                                                                                                                               |
| `B34` | the pnpm tarball does not verify                                  | `provision-failed`, naming the algorithm and both digests; nothing is unpacked                                                                                                                                                                              | `if (actual !== match[2]) {`                                                                                                                   | `packages/uniterra-runtime/src/provision.js:499`  | a proxy that rewrites the tarball                                                                 | `dist.integrity` is preferred and `dist.shasum` is the fallback; neither is refused (`packages/uniterra-runtime/src/provision.js:514`)                                                                                                                                                                           |
| `B35` | pnpm is unpacked and its shim written                             | the tarball's `package/` directory is moved under `runtime/pnpm/lib/node_modules/pnpm`, and a `sh` shim is generated that execs the environment's node on the entry point                                                                                   | `writePnpmShim(home, entry)`                                                                                                                   | `packages/uniterra-runtime/src/provision.js:566`  | the first provisioning                                                                            | the entry point is read from the tarball's own `package.json` `bin` field (`packages/uniterra-runtime/src/provision.js:586`), and the shim quotes both paths for a home with spaces (`:748`)                                                                                                                     |
| `B36` | the unpacked pnpm is not the product's pnpm                       | `provision-failed`: no `package/` directory, or no entry point among the declared and fallback candidates                                                                                                                                                   | `if (existsSync(extracted) === false) {`                                                                                                       | `packages/uniterra-runtime/src/provision.js:554`  | a tarball whose layout differs from the one the pin names                                         | the entry-point refusal is `packages/uniterra-runtime/src/provision.js:593`; the fallbacks are `bin/pnpm.cjs`, `bin/pnpm.mjs`, `dist/pnpm.cjs` (`:588`)                                                                                                                                                          |
| `B37` | tar cannot unpack a verified archive                              | `provision-failed`, naming the piece and the machine's `tar`; the machine is told to install one                                                                                                                                                            | `if (result.error !== undefined) {`                                                                                                            | `packages/uniterra-runtime/src/provision.js:704`  | a machine without `tar`                                                                           | the extractor is the machine's POSIX `tar`, the one machine tool provisioning uses (`packages/uniterra-runtime/src/provision.js:685`–`:688`); a non-zero exit is refused at `:707`                                                                                                                               |
| `B38` | the provisioned node does not answer its pin                      | `provision-failed`: the unpacked node does not run, or answers another version                                                                                                                                                                              | `if (nodeRun.output !== \`v${NODE_VERSION}\`) {`                                                                                               | `packages/uniterra-runtime/src/provision.js:647`  | the wrong platform's distribution                                                                 | the run failure is refused first (`packages/uniterra-runtime/src/provision.js:646`)                                                                                                                                                                                                                              |
| `B39` | the provisioned pnpm does not answer its pin                      | `provision-failed`: the shim does not run, or answers another version                                                                                                                                                                                       | `if (pnpmRun.output !== PNPM_VERSION) {`                                                                                                       | `packages/uniterra-runtime/src/provision.js:653`  | a tarball that is not the pinned release                                                          | the run failure is refused first (`packages/uniterra-runtime/src/provision.js:652`)                                                                                                                                                                                                                              |
| `B40` | the path entry is incomplete after provisioning                   | `provision-failed`: the layout is incomplete                                                                                                                                                                                                                | `if (missing.length > 0) {`                                                                                                                    | `packages/uniterra-runtime/src/provision.js:657`  | a symlink removed between `B35` and the check                                                     | the entry list is `PATH_ENTRIES` (`packages/uniterra-runtime/src/provision.js:84`–`:89`)                                                                                                                                                                                                                         |
| `B41` | the record is the provisioning's last step                        | the record is written only after every piece ran, so a failed step leaves no claim; a failed write is `provision-failed`                                                                                                                                    | `write(home, next)`                                                                                                                            | `packages/uniterra-runtime/src/provision.js:194`  | a successful first provisioning                                                                   | the write failure is `packages/uniterra-runtime/src/provision.js:196`; the record is deleted first at `:174`, so the next start provisions again                                                                                                                                                                 |
| `B42` | an ordinary ambient variable is kept                              | the child receives it unchanged; the environment is the machine's, less the overrides below                                                                                                                                                                 | `next[name] = value`                                                                                                                           | `packages/uniterra-runtime/src/environment.js:82` | `HOME`, `TMPDIR`, `SHELL` in a build child                                                        | this is the fall-through of every scrub row; the machine's directories stay on PATH behind the environment's (`D034` at `docs/history/decisions.md:57`)                                                                                                                                                          |
| `B43` | Electron overrides are removed                                    | every `ELECTRON_*` variable is dropped, so no child believes it is the packaged application                                                                                                                                                                 | `pattern: /^ELECTRON_/i,`                                                                                                                      | `packages/uniterra-runtime/src/environment.js:35` | `ELECTRON_RUN_AS_NODE=1` inherited from a terminal                                                | the recorded failure is the first installation of 2026-12-02, which ended with exit 9 (`packages/uniterra-runtime/src/environment.js:32`–`:33`)                                                                                                                                                                  |
| `B44` | the machine's node overrides are removed                          | `NODE_OPTIONS` and `NODE_PATH` are dropped, so no loader flag or machine module path reaches a child                                                                                                                                                        | `pattern: /^NODE_OPTIONS$/,`                                                                                                                   | `packages/uniterra-runtime/src/environment.js:41` | `NODE_OPTIONS=--require /usr/local/lib/intercept.js`                                              | `NODE_PATH` is the next entry (`packages/uniterra-runtime/src/environment.js:47`); both are listed in `SCRUBBED`                                                                                                                                                                                                 |
| `B45` | the package manager's configuration is removed                    | every `npm_config_*` and `pnpm_config_*` variable is dropped, both cases, so a machine cache, store, prefix, registry or linker cannot redirect resolution                                                                                                  | `pattern: /^(?:npm                                                                                                                             | pnpm)_config_/i,`                                 | `packages/uniterra-runtime/src/environment.js:54`                                                 | `npm_config_registry=https://a-mirror` in a shell profile                                                                                                                                                                                                                                                        | a pattern, not a fixed list, because npm and pnpm read their whole configuration from these names (`packages/uniterra-runtime/src/environment.js:24`–`:26`) |
| `B46` | the machine's package-manager locations are removed               | `PNPM_HOME` and `COREPACK_HOME` are dropped, so a package manager the machine installed is not on the child's path                                                                                                                                          | `pattern: /^PNPM_HOME$/,`                                                                                                                      | `packages/uniterra-runtime/src/environment.js:60` | `PNPM_HOME=~/.local/share/pnpm`                                                                   | `COREPACK_HOME` is the next entry (`packages/uniterra-runtime/src/environment.js:64`)                                                                                                                                                                                                                            |
| `B47` | the environment's bin is first on PATH                            | `runtime/bin` is prepended to the ambient PATH, or becomes the whole PATH when the ambient one is unset                                                                                                                                                     | `next.PATH = ambientPath === undefined ? binDir(home) : \`${binDir(home)}${delimiter}${ambientPath}\``                                         | `packages/uniterra-runtime/src/environment.js:85` | every child the product starts after provisioning                                                 | the machine's directories stay behind the environment's, which is what keeps `git` and a compiler reachable (`D034` at `docs/history/decisions.md:57`)                                                                                                                                                           |
| `B48` | the environment's store and cache are set                         | both spellings are set for npm and pnpm, so resolution and downloads land in the home                                                                                                                                                                       | `next.npm_config_store_dir = storeDir(home)`                                                                                                   | `packages/uniterra-runtime/src/environment.js:89` | a build child running pnpm                                                                        | the four assignments are `packages/uniterra-runtime/src/environment.js:89`–`:92`; the comment explains why both spellings (`:86`–`:88`)                                                                                                                                                                          |
| `B49` | the caller's additions are merged last                            | a supplied fact — the packaged application's own package-manager environment — wins over the environment's own value                                                                                                                                        | `return { ...next, ...extra }`                                                                                                                 | `packages/uniterra-runtime/src/environment.js:93` | the desktop verb passing `profile.packageManager?.env`                                            | `extra` is a supplied fact, not the ambient environment; the service's `environment(extra)` is the only caller-facing form (`packages/uniterra-runtime/src/index.js:81`)                                                                                                                                         |

## Selection paths

The start (`apply`): the mount guard, the service, then the one promise's two endings and the exit choice.

```mermaid
flowchart TD
  E1(["profile start: the bundle row mounts"])
  P1{"profileContext present?<br/>packages/uniterra-runtime/cordis.patch.yml:13"}
  B01["B01 row not mounted: no environment, no service"]
  B02["B02 service provided before it settles"]
  B03["B03 one ensure call per start"]
  B50["B50 ready is a lazy getter: nothing is fetched at mount"]
  P5{"appReady provided by the host?<br/>packages/uniterra-runtime/src/index.js:118"}
  B51["B51 provision when the launcher commits readiness"]
  B52["B52 no readiness signal: provision at mount"]
  P2{"ready resolves?<br/>packages/uniterra-runtime/src/index.js:96"}
  B04["B04 configured: node and packageManager filled, kernel line printed"]
  P3{"ready rejects?<br/>packages/uniterra-runtime/src/index.js:105"}
  B05["B05 refused: the refusal line is printed"]
  P4{"typeof appExit === 'function'?<br/>packages/uniterra-runtime/src/index.js:58"}
  B06["B06 exit 1 through the launcher"]
  B07["B07 refusal thrown"]
  E1 --> P1
  P1 -- "no" --> B01
  P1 -- "yes" --> B02
  B02 --> B50
  B50 --> P5
  P5 -- "yes: an ordinary start" --> B51
  P5 -- "no: an embedding host" --> B52
  B51 --> B03
  B52 --> B03
  B03 --> P2
  P2 -- "yes" --> B04
  P2 -- "no" --> P3
  P3 -- "yes" --> B05
  B05 --> P4
  P4 -- "yes" --> B06
  P4 -- "no" --> B07
```

`ensure` and `assertConfigured`: the record's four meanings and the configured environment's verification. The
configured path is a chain — every piece checked before the next — so a broken environment is refused at the
first piece that fails, naming it.

```mermaid
flowchart TD
  E2(["ensure(home): a configured environment or a provisioned one"])
  P1{"record readable and well formed?<br/>packages/uniterra-runtime/src/provision.js:125"}
  B08["B08 record invalid: environment-broken, nothing repaired"]
  P2{"record matches the pins?<br/>packages/uniterra-runtime/src/provision.js:128"}
  PN{"record absent?<br/>packages/uniterra-runtime/src/record.js:36"}
  B10["B10 absent: this start provisions"]
  B11["B11 another version: a pin change, this start provisions"]
  PR(["provision(home, options)"])
  B12["B12 provisioned: record written and reported"]
  PA{"record.node.root is this home's?<br/>packages/uniterra-runtime/src/provision.js:220"}
  B13["B13 record names another node root"]
  PB{"runtime/bin carries every entry?<br/>packages/uniterra-runtime/src/provision.js:224"}
  B14["B14 path entry incomplete"]
  PC{"recorded node runs?<br/>packages/uniterra-runtime/src/provision.js:229"}
  B15["B15 node does not run"]
  PD{"node answers the recorded version?<br/>packages/uniterra-runtime/src/provision.js:230"}
  B16["B16 node answers another version"]
  PE{"recorded pnpm runs?<br/>packages/uniterra-runtime/src/provision.js:235"}
  B17["B17 pnpm does not run"]
  PF{"pnpm answers the recorded version?<br/>packages/uniterra-runtime/src/provision.js:236"}
  B18["B18 pnpm answers another version"]
  PG{"store and cache are directories?<br/>packages/uniterra-runtime/src/provision.js:240"}
  B19["B19 store or cache missing"]
  B09["B09 configured: pieces verified, inherited with no network"]
  DONE(["ready resolves"])
  E2 --> P1
  P1 -- "no" --> B08
  P1 -- "yes" --> P2
  P2 -- "yes" --> PA
  P2 -- "no" --> PN
  PN -- "yes" --> B10
  PN -- "no" --> B11
  B10 --> PR
  B11 --> PR
  PR --> B12
  B12 --> DONE
  PA -- "no" --> B13
  PA -- "yes" --> PB
  PB -- "no" --> B14
  PB -- "yes" --> PC
  PC -- "no" --> B15
  PC -- "yes" --> PD
  PD -- "no" --> B16
  PD -- "yes" --> PE
  PE -- "no" --> B17
  PE -- "yes" --> PF
  PF -- "no" --> B18
  PF -- "yes" --> PG
  PG -- "no" --> B19
  PG -- "yes" --> B09
  B09 --> DONE
```

`provision`: the lock, then the record, then the pieces. A step that refuses ends the flow; the record is the
last step and the only claim.

```mermaid
flowchart TD
  E3(["provision(home, options)"])
  P1{"the platform has a pinned distribution?<br/>packages/uniterra-runtime/src/provision.js:152"}
  B20["B20 provision-failed: resolve the platform"]
  P2{"runtime directories made?<br/>packages/uniterra-runtime/src/provision.js:253"}
  B21["B21 provision-failed: prepare the home"]
  PL{"the lock is free?<br/>packages/uniterra-runtime/src/provision.js:277"}
  B22["B22 this start owns the lock"]
  P3{"EEXIST, the lock is held?<br/>packages/uniterra-runtime/src/provision.js:311"}
  B27["B27 provision-failed: take the lock"]
  P4{"stale?<br/>packages/uniterra-runtime/src/provision.js:279"}
  B25["B25 stale lock removed, try again"]
  P5{"record configured while waiting?<br/>packages/uniterra-runtime/src/provision.js:285"}
  B24["B24 use the environment it made"]
  P6{"waited fifteen minutes?<br/>packages/uniterra-runtime/src/provision.js:287"}
  B26["B26 provision-failed: wait for the provisioning lock"]
  P7{"another start's environment already there?<br/>packages/uniterra-runtime/src/provision.js:162"}
  B23["B23 use it, provisioned: false"]
  P8{"record re-read under the lock matches?<br/>packages/uniterra-runtime/src/provision.js:170"}
  B28["B28 use it: the waited environment is not deleted"]
  P9{"record deleted before the first step?<br/>packages/uniterra-runtime/src/provision.js:176"}
  B29["B29 provision-failed: delete the record"]
  P11{"node archive verified?<br/>packages/uniterra-runtime/src/provision.js:447"}
  B30["B30 provision-failed: verify node"]
  P10{"tar unpacked the archive?<br/>packages/uniterra-runtime/src/provision.js:704"}
  B37["B37 provision-failed: unpack"]
  P12{"distribution directory present?<br/>packages/uniterra-runtime/src/provision.js:527"}
  B32["B32 provision-failed: unpack node"]
  B31["B31 node distribution moved into the layout"]
  P13{"pnpm registry document usable?<br/>packages/uniterra-runtime/src/provision.js:473"}
  B33["B33 provision-failed: read the pnpm registry document"]
  P14{"pnpm tarball verified?<br/>packages/uniterra-runtime/src/provision.js:499"}
  B34["B34 provision-failed: verify pnpm"]
  P15{"pnpm package/ directory present?<br/>packages/uniterra-runtime/src/provision.js:554"}
  B36["B36 provision-failed: install pnpm"]
  B35["B35 pnpm unpacked and shim written"]
  P16{"node answers its pin?<br/>packages/uniterra-runtime/src/provision.js:647"}
  B38["B38 provision-failed: check node"]
  P17{"pnpm answers its pin?<br/>packages/uniterra-runtime/src/provision.js:653"}
  B39["B39 provision-failed: check pnpm"]
  P18{"runtime/bin carries every entry?<br/>packages/uniterra-runtime/src/provision.js:657"}
  B40["B40 provision-failed: check the path entry"]
  B41["B41 the record is the last step"]
  DONE(["provisioned: record, provisioned: true"])
  E3 --> P1
  P1 -- "no" --> B20
  P1 -- "yes" --> P2
  P2 -- "no" --> B21
  P2 -- "yes" --> PL
  PL -- "yes" --> B22
  PL -- "no" --> P3
  P3 -- "no: the lock cannot be created" --> B27
  P3 -- "yes: another start holds it" --> P4
  P4 -- "yes" --> B25
  B25 --> PL
  P4 -- "no" --> P5
  P5 -- "yes" --> B24
  P5 -- "no" --> P6
  P6 -- "yes" --> B26
  P6 -- "no" --> PL
  B22 --> P7
  P7 -- "yes" --> B23
  P7 -- "no" --> P8
  P8 -- "yes" --> B28
  P8 -- "no" --> P9
  P9 -- "no" --> B29
  P9 -- "yes" --> P11
  P11 -- "no" --> B30
  P11 -- "yes" --> P10
  P10 -- "no" --> B37
  P10 -- "yes" --> P12
  P12 -- "no" --> B32
  P12 -- "yes" --> B31
  B31 --> P13
  P13 -- "no" --> B33
  P13 -- "yes" --> P14
  P14 -- "no" --> B34
  P14 -- "yes" --> P15
  P15 -- "no" --> B36
  P15 -- "yes" --> B35
  B35 --> P16
  P16 -- "no" --> B38
  P16 -- "yes" --> P17
  P17 -- "no" --> B39
  P17 -- "yes" --> P18
  P18 -- "no" --> B40
  P18 -- "yes" --> B41
  B41 --> DONE
```

`environment`: the scrub, then the layout, then the caller's additions. Every ambient variable is either kept or
matched by one of the four scrub patterns; the PATH entry is the only change to a kept variable's value.

```mermaid
flowchart TD
  E4(["environment(home, extra): one child's environment"])
  PD{"a next value of process.env?<br/>packages/uniterra-runtime/src/environment.js:79"}
  P1{"the name matches a scrubbed pattern?<br/>packages/uniterra-runtime/src/environment.js:81"}
  B42["B42 kept: an ordinary ambient variable"]
  PS{"which machine override?"}
  B43["B43 ELECTRON_* removed"]
  B44["B44 NODE_OPTIONS and NODE_PATH removed"]
  B45["B45 npm/pnpm configuration removed"]
  B46["B46 PNPM_HOME and COREPACK_HOME removed"]
  B47["B47 the environment's bin first on PATH"]
  B48["B48 the environment's store and cache set"]
  B49["B49 the caller's extra merged last"]
  DONE(["the complete environment"])
  E4 --> PD
  PD -- "yes" --> P1
  PD -- "no" --> B47
  P1 -- "no" --> B42
  P1 -- "yes" --> PS
  PS -- "Electron" --> B43
  PS -- "node and loader" --> B44
  PS -- "npm/pnpm config" --> B45
  PS -- "package-manager locations" --> B46
  B42 --> PD
  B43 --> PD
  B44 --> PD
  B45 --> PD
  B46 --> PD
  B47 --> B48
  B48 --> B49
  B49 --> DONE
```

## Invariants and traps

- **The record is the only claim of configured-ness, and it is written last.** It is deleted before the first
  provisioning step (`packages/uniterra-runtime/src/provision.js:174`) and written after the last one
  (`packages/uniterra-runtime/src/provision.js:194`), through a per-run temporary and a rename
  (`packages/uniterra-runtime/src/record.js:93`–`:96`). A reader sees the previous record or the next one, never
  a partial file. An edit that writes the record earlier makes `provision-failed` a lie the next start acts on.
- **A broken environment is refused, never repaired.** The refusal is `environment-broken` at
  `packages/uniterra-runtime/src/provision.js:126` and at every `broken(...)` in `assertConfigured`
  (`:219`–`:241`); no branch provisions from a readable record with bad pieces, and `provision` is only reached
  when the record is absent or names another version (`:128`–`:132`). Repairing in place would make the named
  refusal unreachable (`D032` at `docs/history/decisions.md:55`).
- **A record for another version is a pin change, not broken.** `matchesPins` compares the record with
  `NODE_VERSION`/`PNPM_VERSION` (`packages/uniterra-runtime/src/record.js:78`–`:82`); when it is false the start
  provisions the pinned version. Do not fold the version comparison into `assertConfigured`.
- **The lock is the existence of a file; the environment is never half-shared.** `openSync(lockPath, 'wx')`
  (`packages/uniterra-runtime/src/provision.js:309`) is the whole lock; a second start polls the record
  (`:284`–`:294`), and the downloads, unpacks and moves all happen under `runtime/tmp/` and are moved into the
  layout whole (`:518`–`:519`). A start that observed a partial environment would have to be granted a path the
  code never takes.
- **The lock survives nobody: the holder removes it.** `releaseLock` reads the lock's owner and removes it only
  when the pid is this process's (`packages/uniterra-runtime/src/provision.js:330`–`:341`), so a lock that went
  stale while this start held it is not removed by the start that lost it. The `finally` at `:204`–`:206` is what
  guarantees the release; a return added before it leaks the lock.
- **Every download is verified before anything is unpacked.** Node: `SHASUMS256.txt` plus the archive's sha256
  (`packages/uniterra-runtime/src/provision.js:436`–`:452`). pnpm: the registry document's `dist.integrity` (or
  `dist.shasum`) against the tarball (`:491`–`:515`). Nothing is unpacked before the check; the scratch tree is
  emptied at the start and end of every provisioning (`:178`, `:202`).
- **One owner for the ambient environment.** This bundle is the only code under `packages/` that reads
  `process.env` or `process.execPath`; `scripts/check-runtime-environment.mjs` enumerates every such read and
  refuses one outside `src/` (`ambient-environment`), and the shell repeats `runtime/bin` exactly twice
  (`layout-shell`). Every other bundle asks the service. The scrubbed list is a set of patterns, not a fixed
  list, because npm and pnpm read their configuration from any `*_config_*` name
  (`packages/uniterra-runtime/src/environment.js:28`–`:67`).
- **The machine's directories stay on PATH behind the environment's.** The environment is prepended, never
  substituted (`packages/uniterra-runtime/src/environment.js:84`–`:85`); the build needs the machine's
  version-control client and compiler, and hiding them would turn `machine-tool-missing` into an unnamed build
  error (`D034` at `docs/history/decisions.md:57`).
- **The layout's paths are absolute in the record but relative in the PATH entry.** `runtime/bin/*` are relative
  symlinks (`packages/uniterra-runtime/src/provision.js:621`–`:635`), so the home stays movable; the record's
  `node.root` and `packageManager.command` are absolute and `assertConfigured` refuses a root that is not this
  home's (`:220`). A home copied to another path is a broken environment, not a movable one — moving it means
  provisioning again.
- **`extra` is a supplied fact, not the ambient environment.** `environment(home, extra)` merges the caller's
  object last (`packages/uniterra-runtime/src/environment.js:93`); the only caller that uses it is the desktop
  launch, passing the packaged application's own package-manager environment. Passing a whole `process.env` as
  `extra` restores exactly the machine overrides this bundle exists to remove.
- **Failures that are not the environment's are only warnings.** Emptying `runtime/tmp/` never fails a
  provisioning (`packages/uniterra-runtime/src/provision.js:348`–`:356`); a scratch directory left behind is
  untidy, not a claim. Do not upgrade it to a refusal without deciding what the user should do.
- **The pnpm shim is generated output, recreated by every provisioning.** It execs the environment's node on the
  entry point read from the tarball's manifest (`packages/uniterra-runtime/src/provision.js:603`–`:618`); editing
  it by hand is undone by the next provisioning, and the entry-point fallbacks exist because the tarball layout
  moves with the pin (`:577`–`:594`).

## Verify

```sh
# syntax only, nothing written
node --check packages/uniterra-runtime/src/index.js packages/uniterra-runtime/src/pin.js \
  packages/uniterra-runtime/src/record.js packages/uniterra-runtime/src/provision.js \
  packages/uniterra-runtime/src/environment.js

# the one-owner gates
node scripts/check-runtime-environment.mjs    # packs/*/src reads of process.env/execPath, the seam, the shell and install layouts
node scripts/check-cli-lifecycle.mjs         # the CLI entry, the gateway profile, one record writer, one owned registration

# the scrub, with no filesystem and no network: the environment's bin first, the machine's overrides gone
node --input-type=module -e "import { environment } from './packages/uniterra-runtime/src/environment.js'; const e = environment('/tmp/h', { EXTRA: '1' }); console.log(e.PATH.split(':')[0], e.EXTRA, e.ELECTRON_RUN_AS_NODE === undefined)"
```

`node --check` is the cheapest read-only pass. The two gates are read-only; both exited 0 on this tree while
writing this file. The last one-liner prints `/tmp/h/runtime/bin 1 true` on a machine carrying
`ELECTRON_RUN_AS_NODE`; on a clean machine `ELECTRON_RUN_AS_NODE` is already undefined and the third value is
`true` either way. A real provisioning fetches the pinned archives from `nodejs.org` and `registry.npmjs.org`
and writes under the home; it is not part of a read-only check.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` holds five modules of one package
under one `main` (`packages/uniterra-runtime/package.json:7`): `pin.js` (the pins and the layout), `record.js`
(the record's four operations), `provision.js` (the judgement and the provisioning), `environment.js` (the
scrub and the PATH entry), and `index.js` (the profile plugin and the service). The only files outside `src/`
are the bundle patch (`cordis.patch.yml`) and the package manifest; there is no nested manifest and no second
entry point.

## Provenance

- generated: `9bd074d5b6281d66df23e4f9a46309372e469af3` @ `2026-12-02` — the commit that added this bundle; this map was read against that tree and
  lands beside it in the study commit, so every citation resolves in `HEAD` and on disk.
- by: `pdd-study` round `1` (this branch-level file written with the change it maps, per the repository's rule
  that a member's file is written before the member is edited)
- unit: `packages/uniterra-runtime` — the environment bundle, the third bundle layer of both profiles
  (`manifests/bundled.json:24`, `profiles/uniterra/package.json:19`, `profiles/desktop/package.json:18`)
- re-check: 2026-12-02, after the lazy-start fix — `B50`–`B52` added and every `packages/uniterra-runtime/src/index.js:` citation re-mapped (103 → 125 lines); the two gates and the flow model F6/F1 were re-run (exit 0).
- re-check: at the isolated-dependency-environment change (2026-12-02, committed in `9bd074d5`) — every
  `path:line` in this file opened from the repository root, and every quoted trigger in the branch table found
  verbatim on the line its row cites; the four mermaid blocks were rendered with `mermaid-cli` 11.4.2 in the
  archive delta.
- re-check: at the archive of the environment plan (2026-12-02, committed in `9bd074d5`) — the
  plan's `PRD.md` citations repointed: §3 to `docs/history/eras/10-the-environment-is-ours.md:186`–`:200`, §9 N2 to
  `docs/history/index.md:111`, §7 D8 to `D034` at `docs/history/decisions.md:57`, D6 to `D032` at
  `docs/history/decisions.md:55`; no row moved and every `path:line` re-resolved.
<!-- study:end -->
