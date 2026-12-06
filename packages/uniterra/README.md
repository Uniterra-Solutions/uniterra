# uniterra

The product's desktop verbs as a profile bundle: one row of the `uniterra` profile
that reads the first inner argument the shell handed over and, when that word is
`desktop` or `install-app`, publishes this checkout's application when it is not
current, installs it where macOS launches it from, and — for `desktop` — opens it.

The package is `origin: "own"` in `manifests/bundled.json` and belongs to the
`uniterra` profile only; `desktop` does not mount it. Its substance is
the row in `cordis.patch.yml` plus `src/`, which runs the repository's own build
and packaging entries and keeps two small records. It depends on no package
outside Node's standard library.

It has a second face, and it is the package's `bin`: `npx
@uniterra-solutions/uniterra` installs this version on a machine that has no
checkout yet. That entry does not open a window and does not route a verb: it
downloads the version's source from its tag archive, builds the vendored backend,
and then runs the source tree's own `bin/uniterra install`, which prepares the
home and registers the command. Every other command is forwarded to the installed
CLI, so the lifecycle has one owner (`bin/uniterra`) and this entry is its
delivery. `--from DIR` builds a checkout instead of downloading, and
`--no-build` accepts one whose backend is built.

## What the verb reads

The launcher hands the tree every argument after its own flags as one immutable
snapshot (`@deepseek-ai/dsh-cmdline`'s `cmdlineArgs`). `bin/uniterra` execs
`dsh --profile uniterra desktop …` for the verb, so the snapshot's first element
is the word:

| Invocation                    | Inner arguments             | What this bundle does                                                                                |
| ----------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------- |
| `uniterra desktop`            | `['desktop']`               | publishes and installs when needed, opens the installed application, ends the start 0                |
| `uniterra install --app`      | `['install-app']`           | publishes and installs when needed, opens nothing                                                    |
| `uniterra desktop --anything` | `['desktop', '--anything']` | the same as `desktop`, with one line saying the verb takes no arguments; the flags are not forwarded |
| `uniterra`                    | `[]`                        | nothing                                                                                              |
| `uniterra plugin …`           | `['plugin', '…']`           | nothing; the launcher receives those arguments as they stand                                         |
| `uniterra --version`          | `['--version']`             | nothing; a flag is not a verb                                                                        |

Only an exact first word acts. The plugin parses no option, consumes nothing, and
requests no exit on any other word, so the rows that own those arguments still see
them. The row mounts only where a launcher provided a command line
(`disabled: !!js "!ctx.get('cmdlineArgs')"`), the same guard the base layer and
`uniterra-startup-check` use. It declares the two services it cannot run without
(`uniterraRuntime`, `uniterraAppIcon`), so the loader mounts it only once both
exist: reading them without that declaration raced the profile's other rows and
refused a home whose environment was provisioned.

## The build

The build is the repository's one entry point into the vendored tree's install
and build, `scripts/build-vendored-dsh.mjs`, run on the environment's Node with
the environment's variables. It is not reimplemented here: install, upstream's own
artifact build (which bundles `apps/desktop` and `apps/desktop-host`), and the
profile regeneration stay that script's steps. It runs only when the application
has to be packaged and the tree is not built.

- The child inherits this terminal's streams, so the build's output is what the
  user watches while it runs; nothing is captured and replayed at the end.
- A build that exits zero but leaves the application it should have produced
  without `apps/desktop/lib/main.js` or `apps/desktop-host/lib/index.js` is a
  failed build here: those two files are the packaging entry's own precondition.

## The build record

"We are built" is answered by a record, not by the artifacts:

```
$DSH_HOME/uniterra/desktop-build.json
{
  "schemaVersion": 1,
  "repository": "/path/to/the/checkout",
  "entry": "/path/to/the/checkout/scripts/build-vendored-dsh.mjs",
  "completedAt": "2026-12-01T07:00:00.000Z"
}
```

- It is written, atomically, only after the build entry returned zero and both
  artifacts are on disk. An interrupted build writes nothing, so the next run
  builds again instead of packaging a half-written application.
- It lives in the Harness home because the checkout — this repository's files and
  the vendored tree — is not something the product writes to. Two homes sharing
  one checkout therefore each record their own build; the second builds again,
  and a build is idempotent.
- It names the checkout, so a second checkout is never mistaken for a built one.
- An unreadable, foreign, or stale record is a rebuild, never a publication.

## The application record

"We are published" is a second record, over a different question:

```
$DSH_HOME/uniterra/desktop-app.json
{
  "schemaVersion": 1,
  "productName": "uniterra",
  "identifier": "com.uniterra.desktop",
  "version": "0.2.2-rc.5",
  "shellDigest": "<sha256 of the built apps/desktop/lib/main.js>",
  "repository": "/path/to/the/checkout",
  "appPath": "<checkout>/vendor/dsh-harness/apps/desktop/.desktop-build/targets/mac-arm64/unsigned-artifacts/mac-arm64/uniterra.app",
  "publishedAt": "2026-12-04T02:52:37.000Z",
  "installedPath": "<home>/Applications/uniterra.app",
  "installedFrom": "2026-12-04T02:52:37.000Z"
}
```

- It is written only after the packaging run returned zero **and** the bundle's own
  `Info.plist` names this product, this identifier, a version and an executable.
  A bundle that kept another identity is refused (`package-failed`) and no record
  is written.
- `shellDigest` is the digest of the shell the packaging run would package. A
  change to the shell with the same version still republishes, because the record
  no longer describes the checkout's build.
- `installedPath`/`installedFrom` say which copy came from which publication, so
  an install after a new publication replaces the copy and a second run does not.
- The record and the build record are never substituted for each other: a tree can
  be built without an application having been packaged, and a packaged application
  can outlive a rebuilt tree.

## The publication

The packaging run is the vendored tree's own entry, never a copy of it:

```
pnpm --filter @deepseek-ai/dsh-desktop exec tsx scripts/package-target.ts <target> --dir --unsigned
```

It runs through the environment's package manager with the environment's variables
plus the product's brand (`brand.js` → `DSH_DESKTOP_BRAND_*`), in the vendored
root. The script path is package-relative because `pnpm --filter … exec` starts in
the package directory. The run builds and packages the whole application —
including the runtime tree and the packaged `dsh` — which is why the first run is
minutes and later runs are not.

The brand is the product's, declared once: `src/brand.js` states the name, the
identifier, the home, the URL schemes (`dsh` and `uniterra`), the installed bundle
name and the packaging environment. The vendored packaging path reads those
variables, the packaged shell carries the same literals, and
`scripts/check-cli-lifecycle.mjs` refuses a tree where the three disagree.

## The install and the open

The published bundle is not yet an application the system starts: it sits under
the vendored tree's build output. The verb copies it to
`~/Applications/uniterra.app` with `ditto` (staged beside the destination, then
renamed into place), registers that copy with LaunchServices (`lsregister -f`),
and removes the development bundle an earlier delivery staged there
(`Harness Dev.app`, identified by its `com.deepseek.harness.dev.` identifier).

A bundle at the destination that carries another identifier is never replaced
(`foreign-application`). The open is `open <app>`, resolved through the
environment's `PATH`, and it returns as soon as LaunchServices launches: the
window is the application's, and the verb does not wait for it to close. The
application itself ensures the backend — it attaches to a running gateway or
starts one — so a launch from the Dock, the Finder or Spotlight needs no terminal.

## Known limits

- **The first run is minutes.** The build and the packaging run together take
  minutes on a warm cache and longer on a cold one, and they leave roughly a
  gigabyte in `~/Applications` plus the vendored build output.
- **The application is ad-hoc signed, not notarized.** The product ships a local
  build; `uniterra` does not run a release signing or notarization step.
- **`dsh://` is shared with an independently installed Harness.** Both register
  the scheme; LaunchServices decides which application a link raises.
- **No file lock on either record.** Two starts racing each other write the same
  bytes; a start racing a build of a second checkout can replace the record with
  the other checkout's.
- **macOS only** (PRD `D009`): the packaging target selects `mac-arm64`/`mac-x64`
  only because the host architecture does; the install and the open are macOS
  commands. Nothing here branches on another platform.
- **The records describe this checkout, not the user's intent.** Deleting the
  installed copy makes the next run install again; deleting the packaged bundle
  makes it republish; neither touches the other.

## Files

| File                  | Role                                                                                                                               |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `package.json`        | The package; `dsh.bundle.patch` points at `cordis.patch.yml`, and `bin` is the remote entry.                                       |
| `bin/uniterra.js`     | The remote entry's command: installs the version, then forwards every other command.                                               |
| `bootstrap/main.js`   | The delivery: source, build, home, registration, and the forwarded command.                                                        |
| `bootstrap/cli.js`    | The entry's argument surface and usage text; pure.                                                                                 |
| `bootstrap/source.js` | The tag archive, the source root, extraction, and the tree's verification.                                                         |
| `bootstrap/build.js`  | The tree's pinned pnpm, provisioned into the source root, and the one build entry.                                                 |
| `cordis.patch.yml`    | Inserts the verbs' row; the row is disabled outside a profile launcher.                                                            |
| `src/index.js`        | The plugin: reads the first inner argument, routes `desktop`/`install-app`, requests the exit, declares its two required services. |
| `src/desktop.js`      | The verbs: the shared ensure path (published → build → publish → install), the open, and the install-app ending.                   |
| `src/publish.js`      | The packaging run, the bundle verification and the application record.                                                             |
| `src/app-record.js`   | The application record, its verdict and its removal.                                                                               |
| `src/bundle.js`       | The `Info.plist` reader, the executable path and the shell digest.                                                                 |
| `src/install-app.js`  | The installed copy: verdict, `ditto` install, LaunchServices registration, removal, legacy cleanup, the running check.             |
| `src/brand.js`        | The product identity and the packaging environment declared once.                                                                  |
| `src/repository.js`   | Locates the checkout and names the build entry, the packaging entry and its output.                                                |
| `src/build-state.js`  | The build record and the "built" verdict.                                                                                          |
| `src/process.js`      | Runs one child on this terminal and reports how it ended.                                                                          |
