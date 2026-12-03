# uniterra

The `desktop` verb as a profile bundle: one row of the `uniterra` profile that
reads the first inner argument the shell handed over and, when that word is
`desktop`, builds this checkout's desktop application if it has not been built
and then launches it.

The package is `origin: "own"` in `manifests/bundled.json` and belongs to the
`uniterra` profile only; `desktop` does not mount it. Its substance is
the row in `cordis.patch.yml` plus `src/`, which runs two of the repository's own
entry points and writes one small record. It depends on no package outside Node's
standard library.

It has a second face, and it is the package's `bin`: `npx
@uniterra-solutions/uniterra` installs this version on a machine that has no
checkout yet. That entry does not open a window and does not route the verb: it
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

| Invocation | Inner arguments | What this bundle does |
| --- | --- | --- |
| `uniterra desktop` | `['desktop']` | builds when needed, then launches, then ends the start with the launch's code |
| `uniterra desktop --anything` | `['desktop', '--anything']` | the same, with one line saying the verb takes no arguments; the flags are not forwarded |
| `uniterra` | `[]` | nothing |
| `uniterra plugin …` | `['plugin', '…']` | nothing; the launcher receives those arguments as they stand |
| `uniterra --version` | `['--version']` | nothing; a flag is not the verb |

Only an exact first word `desktop` acts. The plugin parses no option, consumes
nothing, and requests no exit on any other word, so the rows that own those
arguments still see them. The row mounts only where a launcher provided a
command line (`disabled: !!js "!ctx.get('cmdlineArgs')"`), the same guard the
base layer and `uniterra-startup-check` use.

## The build

The build is the repository's one entry point into the vendored tree's install
and build, `scripts/build-vendored-dsh.mjs`, run with the Node that runs the
harness. It is not reimplemented here: install, upstream's own artifact build
(which bundles `apps/desktop` and `apps/desktop-host`), and the profile
regeneration stay that script's steps.

- The child inherits this terminal's streams, so the build's output is what the
  user watches while it runs; nothing is captured and replayed at the end.
- This process's directory is not the build's: its `PATH` carries the running
  Node first, and a launcher-supplied package-manager environment ahead of that,
  because the entry starts its own package manager through the shell and the
  vendored tree refuses a Node older than 24.9.
- A build that exits zero but leaves the application it should have produced
  without `apps/desktop/lib/main.js` or `apps/desktop-host/lib/index.js` is a
  failed build here: those two files are the upstream launch entry's own
  precondition (`apps/desktop/scripts/dev.ts` refuses to start Electron without
  them).

## The completion record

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
  builds again instead of launching a half-written application.
- It lives in the Harness home because the checkout — this repository's files and
  the vendored tree — is not something the product writes to. Two homes sharing
  one checkout therefore each record their own build; the second builds again,
  and a build is idempotent.
- It names the checkout, so a second checkout is never mistaken for a built one.
- An unreadable, foreign, or stale record is a rebuild, never a launch.
- Only this file is written. The profile manifest, the bundled list, and the
  vendored tree are untouched.

## The launch

The launch is the vendored root's `start:desktop`, which is the desktop
application's own launcher (`apps/desktop/scripts/dev.ts`) with its build step
skipped — the upstream command for starting a desktop that is already built. The
verb runs it through the launcher's package manager when the launcher supplies
one (`profileContext.packageManager`, as a packaged application does), else
through `pnpm` from PATH, which is what the rest of this repository's scripts
assume. The verb then waits for the application and ends the start with its
exit code; on macOS the application is the upstream Electron shell, so no shell
of our own is built (PRD `D1`).

## Known limits

- **The build entry resolves its own package manager from PATH.** It starts
  `pnpm` itself, so the build needs `pnpm` on PATH (this repository's other
  scripts, including `bin/uniterra`'s `node`, make the same assumption); a
  launcher that carries a bundled pnpm supplies it for the launch, not for the
  build.
- **The launch is the upstream development loader, not a signed application.**
  Packaging (electron-builder, notarization) is a release operation with
  certificates, not something this verb runs; the verb builds and starts the
  application from this checkout.
- **The launch prepares its runtime on first use.** The upstream launcher
  prepares `.desktop-build/targets/<target>/runtime/primary-runtime` before it
  starts Electron, which may download locked dependencies; that is part of the
  launch entry, not a rebuild of this checkout.
- **The verb blocks the start.** It owns the terminal for the whole build and
  for the whole application lifetime, so no other row of the profile contributes
  a surface while it runs.
- **No file lock on the record.** Two starts racing each other write the same
  bytes; a start racing a build of a second checkout can replace the record with
  the other checkout's.
- **macOS only** (PRD `D9`): the verb makes no platform judgement, and nothing
  here branches on one.

## Files

| File | Role |
| --- | --- |
| `package.json` | The package; `dsh.bundle.patch` points at `cordis.patch.yml`, and `bin` is the remote entry. |
| `bin/uniterra.js` | The remote entry's command: installs the version, then forwards every other command. |
| `bootstrap/main.js` | The delivery: source, build, home, registration, and the forwarded command. |
| `bootstrap/cli.js` | The entry's argument surface and usage text; pure. |
| `bootstrap/source.js` | The tag archive, the source root, extraction, and the tree's verification. |
| `bootstrap/build.js` | The tree's pinned pnpm, provisioned into the source root, and the one build entry. |
| `cordis.patch.yml` | Inserts the verb's row; the row is disabled outside a profile launcher. |
| `src/index.js` | The plugin: reads the first inner argument, routes `desktop`, requests the exit. |
| `src/desktop.js` | The verb: build state, build, completion record, launch, exit code. |
| `src/repository.js` | Locates the checkout and names the build entry, the vendored tree, and the launch entry. |
| `src/build-state.js` | The completion record and the "built" verdict. |
| `src/process.js` | Runs one child on this terminal and reports how it ended. |
