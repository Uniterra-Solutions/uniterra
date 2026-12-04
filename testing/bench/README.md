# testing/bench — the shared sampling bench

Seven flows (`V01`–`V07`) each need the same action: put a named plugin set on a
clean machine, start the application once, optionally move to a second set or
perform one user action, read back what happened, and throw the machine away.
They all take that action here instead of building their own fixtures
(`REQ-A-C-3`). The flow models own their decision tables; this directory owns the
machine, the start, the observation and the cleanup.

```
node testing/bench/run.mjs testing/bench/samples/first-start-complete-set.json
```

```js
import { takeSample, BenchFault } from '../bench/index.mjs';

const sample = await takeSample({ id: 'first-start' });
const boot = sample.boots[0];
// boot.outcome      'started' | 'exited' | 'failed'
// boot.failure       null unless the launcher failed before the tree was ready; else the application's own failure message
// boot.installed     the profile's dsh.profile.bundles, dependencies and uniterra.ownVersions, read after this boot
// boot.answers       the plugin manager's answer file: which disablements the user has answered
// boot.manager       the two classes and each plugin's disabled marking
// boot.desktopBuild  what the machine's checkout left behind (null when it carries none)
// boot.dialog        what the application named, and whether a popup is owed
```

The launcher is `dsh` from `PATH`; set `UNITERRA_BENCH_DSH` to another one.

## What a sample is

A **single flat description** of one machine, never one of two fixed variants:

```json
{
  "id": "conflicting-user-plugin-kept",
  "note": "why this sample exists",
  "profile": "uniterra",
  "launch": "profile",
  "args": [],
  "set": {
    "absent": ["dsh-pet"],
    "version": { "dshmarket": "1.85.0" },
    "files": { "@uniterra-solutions/uniterra": ["src/desktop.js"] },
    "notComposed": ["ds-bot"],
    "user": [{ "name": "acme-notes", "version": "1.2.0", "declares": { "engines": { "dsh": ">=0.3.0" } } }]
  },
  "advance": { "install": true, "set": { "user": [] } },
  "userAction": { "bundle": "acme-notes", "do": "keep" },
  "checkout": { "artifacts": "absent", "build": { "outcome": "ok", "produces": "artifacts" } },
  "application": {
    "published": "absent",
    "installed": "absent",
    "packaging": { "outcome": "ok", "bundle": "product" },
    "open": { "outcome": "ok" },
    "legacy": "absent"
  },
  "icon": { "assets": "unreadable" },
  "environment": { "record": "broken" },
  "delivery": "staged"
}
```

### `launch` — how the application is started

`profile` (the default) spawns the launcher itself: `dsh --profile <profile>
--patch <the bench's readiness overlay> <args>`. A caller may pass
`launcher: 'vendored'` (the F6 harness does): the bench copies the repository's
built vendored launcher into the machine (`stageVendoredLauncher`), so its
installation anchor is the scratch directory rather than this repository. That is
what lets a machine that carries a checkout resolve **its own** checkout, and a
machine that carries none find no checkout at all; running the launcher from the
repository would make every `locateRepository` search find this repository. `shell` spawns the terminal
entry, `bin/uniterra <args>`, with `DSH_HOME` pointing at the scratch home — the
same route a user takes, so the entry's own handover is what runs. The shell runs
the installer before it hands over, so its boot gets the same window as any other
boot; an installer or handover that exits non-zero is a normal `failed` boot with
the shell's own message, not a bench fault. The readiness observer is added the
same way in both modes: for `shell`, the bench puts one `dsh` shim on the boot's
`PATH` that execs the real launcher with the overlay, then hands it the shell's
call unchanged. A sample that asks for `shell` with a profile other than
`uniterra` is a sample fault: the entry boots one profile. Nothing defaults to
`shell`; `profile` is what every existing sample uses.

### `delivery` — which terminal entry a shell sample runs

`repository` (the default) runs this checkout's `bin/uniterra`. Its installation
root is the checkout, so the installer's takeover rule relinks the machine's own
bundles there and the desktop verb finds a checkout where the machine may have
been meant to have none. `staged` copies the delivery (`bin/`, the six bundles,
`scripts/install-uniterra.mjs`, `scripts/build-bundled.mjs`, `manifests/`,
`profiles/`, `package.json`) into the machine and runs that entry: its
installation root is the scratch directory, it carries no `vendor/` and no build
entry, so the installer links the machine's bundles to the copy and the verb
finds no checkout. Only a `shell` sample may ask for it.

### `set` — the machine before the first boot

The bundled set is the one `manifests/bundled.json` declares for `profile`
(`uniterra` by default). A field the description does not carry is not a
deviation; an empty `set` is that declared set exactly — every member present at
the pinned version, every member selected, no user-installed plugin.

| Field | What it puts on the machine |
| --- | --- |
| `absent: [bundle]` | the member is not on disk; its dependency and its selection stay as the installer wrote them. Bundled members only — a user-installed plugin is absent by not being named in `user` |
| `version: { bundle: version }` | the member is placed at another version (a copy of this tree's package gets that `version`; a stand-in is written at it) |
| `files: { bundle: [path] }` | those files are removed from the placed package, after placement (paths are relative to the package) |
| `declares: { bundle: { engines, peerDependencies, dependencies } }` | those declared requirements are merged into that member's `package.json`, the sample's entries winning per key (a user-installed plugin declares its own, inside its `user` entry) |
| `notComposed: [bundle]` | the member is installed but not selected in `dsh.profile.bundles` |
| `user: [{ name, version, files?, declares? }]` | a user-installed plugin: installed, declared in `dependencies` and selected |

A field that could not be applied — a version for a member the same set removes,
a changed file or declaration of the installation member — is refused as a bench
fault, not silently dropped.

### `advance` — the same machine, moved

* `set` — the complete state after the move, described exactly like `set`. It
  replaces the first state's description entirely, which is how a member the
  first state left absent is put back by an update. A user-installed plugin the
  second state does not name is uninstalled (package, dependency and selection).
* `install: true` — run the app's own install phase
  (`scripts/install-uniterra.mjs`), which is what an update does to a home: the
  generated bundle list is synced in, a member the manifest no longer carries
  leaves, a user-installed plugin stays.

The order is `set` first, then `install`, then the boot (phase `B`).

### `args` — what the application is asked to do

The inner arguments the launcher hands to the booted application. The launcher's
own flags stay the launcher's (`--profile`, `--patch`, the config dumps); anything
else reaches the tree, which is how `uniterra desktop` arrives as `["desktop"]`
and `install-app` as `["install-app"]`. A benched machine carries no checkout
unless the sample places one (`checkout` below), so the desktop verb refuses
there before publishing anything — see `samples/desktop-verb-without-checkout.json`.
A machine with a checkout and an `application` below reaches build, packaging,
install and open (`samples/desktop-app-publishes.json`).

### `checkout` — the checkout the machine carries

Optional. A machine without one is the machine a bench has always had: nothing
carries `scripts/build-vendored-dsh.mjs`, so the `desktop` verb finds no checkout
and refuses. When the field is present the bench places one at the machine's
scratch root — an ancestor of both directories the verb searches from, the
profile's copy of the verb plugin and the home — and the field names, exactly, the
three things the verb's own branches read:

| Field | What it places |
| --- | --- |
| `build.outcome` | how the checkout's build entry ends: `ok` (exit 0), `exit` (a non-zero `status`, 1–255), or `signal` (killed by `signal`, one of `SIGKILL` `SIGTERM` `SIGINT` `SIGQUIT` `SIGABRT` `SIGSEGV`) |
| `build.produces` | `artifacts` — the entry leaves the two launch artifacts (`vendor/dsh-harness/apps/desktop/lib/main.js`, `.../apps/desktop-host/lib/index.js`); `none` — it leaves neither |
| `artifacts` | whether the two launch artifacts are on the machine **before the first boot**: `present` or `absent` |
| `record` | optional pre-existing `$DSH_HOME/uniterra/desktop-build.json`: `{ "of": "this-checkout" }` names this checkout (the verb still checks the two artifacts before it trusts the record), `{ "of": "foreign" }` names another checkout, `{ "of": "unreadable" }` is a torn file no reader can use |

```json
"checkout": {
  "artifacts": "absent",
  "build": { "outcome": "exit", "status": 1, "produces": "none" }
}
```

The build entry is a stand-in the bench writes into the scratch machine; the
vendored tree is not built and the repository is not touched. What runs is the
product's own `desktop` verb, on the machine those stand-ins make, so the
build-record answers and the build's endings are cells this contract can place.
None of that is implied by a default: a missing `build`, `outcome`, `produces` or
`artifacts` is a sample fault. The build entry reports the node it runs on and its
environment (interpreter and the scrubbed `ELECTRON_RUN_AS_NODE`), so an
environment claim can be read from the child itself.

`checkout` is a machine fact, not a plugin, so it sits beside `set` and not inside
it; it also survives an `advance` (the checkout is the machine's, not the state's).
Only the `desktop` verb reads it, and the manifest declares that verb for the
`uniterra` profile.

Once the build is judged present — recorded, or just built and recorded — the
verb packages the application with the environment's package manager
(`pnpm --filter @deepseek-ai/dsh-desktop exec tsx scripts/package-target.ts`), and
the next section places the stand-in that command runs.

### `application` — the desktop application the machine carries

Optional. The publication record under `$DSH_HOME/uniterra/desktop-app.json`, the
published bundle under the checkout's `.desktop-build`, the installed copy under
the boot's scratch `HOME`, and the two commands the verb reaches for are placed
after the home exists. The field names each part:

| Field | What it places |
| --- | --- |
| `published` | `absent` (no record, no bundle), `present` (a record naming this checkout and the placed shell's SHA-256, with the product bundle), `unreadable` (a torn record), `foreign-product` (the record says another product), `foreign-repository` (the record says another checkout), `shell-changed` (the record's digest is not the placed `apps/desktop/lib/main.js`), `app-path-differs` (the record names another app path), `app-gone` (the record is valid, the bundle is not on disk) |
| `installed` | `absent`, `current` (the installed copy's `installedFrom` is this record's `publishedAt`), `another-publication` (`installedFrom` is an earlier stamp), `foreign` (the copy's Info.plist says `com.example.other`), `unreadable-info` (the copy has no Info.plist) |
| `packaging` | the stand-in command at `apps/desktop/node_modules/.bin/tsx`, which `pnpm --filter … exec` resolves: `{ "outcome": "ok", "bundle": "product" \| "foreign-identity" \| "no-executable" \| "no-plist" }` or `{ "outcome": "exit", "status": 1..255 }`. The `ok` variants write the bundle the product verifies; `exit` makes the packaging run end non-zero |
| `open` | the stand-in `open` first on the boot's `PATH`: `{ "outcome": "ok" }` or `{ "outcome": "exit", "status": 1..255 }`. It records its arguments in `<scratch>/open.log`; the verb captures its output, so a line on stdout would not be observable |
| `legacy` | `absent`, `legacy` (a `Harness Dev.app` with a `com.deepseek.harness.dev.` identifier, which an install removes), or `foreign` (the same name with another identifier, which an install must leave alone) |

```json
"application": {
  "published": "present",
  "installed": "current",
  "packaging": { "outcome": "ok", "bundle": "product" },
  "open": { "outcome": "ok" }
}
```

A sample that names a published record needs a checkout whose `artifacts` are
`present`: the record's `shellDigest` is taken from the placed
`apps/desktop/lib/main.js`, and the bench refuses a machine that asks for a
publication of a shell it did not place. A sample that names an installed copy
needs a published record (the verb judges the copy against the record). The
defaults are `published: absent`, `installed: absent`, a packaging stand-in that
writes the product bundle, an `open` that succeeds, and no legacy bundle; the F6
harness names each one explicitly.

### `icon` — a stand-in app-icon service

Optional. The app-icon bundle is placed from the tree as usual, and its
`src/index.js` is replaced by a stand-in whose `assets()` returns two paths that
do not exist (`{ "assets": "unreadable" }`). The bundle still imports and provides
the service, so the CLI row mounts; a publication that reads the artwork must
refuse by name (`app-icon-unavailable: the app-icon service names no readable …`),
not package an unbranded application. Removing the bundle's entry instead would
leave the CLI row unmounted (both services are required), which is a different
observation.

### `environment` — an environment the machine already claims to have

Optional. `{ "record": "broken" }` writes `<home>/runtime/record.json` naming the
pinned Node and pnpm and creates the runtime directories, but no piece runs. The
runtime service is provided, so the CLI row mounts; `await runtime.ready` rejects
with `environment-broken`, and the desktop verb refuses with its own
`environment-not-configured: … is not ready (…)` sentence. Without the field the
boot provisions the environment on its first run, which is every other sample.

### `userAction` — what the user does after the last boot

* `keep` — the user answers a disablement the way the product's manager does: the
  bench reads the disablement's `disabledAt` stamp out of the check's record (the
  manager keys its answer by that stamp, so a new disablement is a new question)
  and records the answer in `<profile>/uniterra-plugin-manager.json`. That write
  goes through the plugin manager's own `writeAnswer` when
  `packages/uniterra-plugin-manager/src/decisions.js` is importable, else through
  the bench's own writer of the same file with the same shape; `action.answer.via`
  says which. **It writes no plugin state**: the plugin stays disabled, and that
  state was produced by booting. A plugin the boot did not disable has no question
  to answer — the product's manager refuses that `keep` with `not-disabled` — so
  the result is `answer.kind: "nothing-to-answer"` and nothing is written.
* `remove` — the user's own removal, performed through the product's own
  disposition path: the bench calls the plugin manager's `decide(bundle,
  'remove')` (importing `packages/uniterra-plugin-manager/src/index.js`) with a
  narrow context, and that decision drives the host `removeBundle` write on the
  benched machine. `action.via` says `manager` when that happened; when the
  module cannot be imported the bench performs the same three writes itself and
  says `bench`. Either way `writes` names only what actually changed — a package
  path, `dependencies.<name>`, `dsh.profile.bundles` — so a removal the product
  did not perform reports none. A plugin that is neither a package on the machine
  nor a declared dependency has nothing to remove: `writes` is `[]` and
  `answer.kind` is `nothing-to-remove` with `reason: "not-installed"`. The check's
  record is not touched; the next boot rebuilds it, which is where this action
  becomes observable.

The boot after the action (phase `C`) reads the answer file back: `boot.answers`
says which disablements are answered, and `boot.manager.disabled[].disabledAt` is
the stamp the manager compares against, so "kept, so not asked again" is
expressible as the two stamps being equal.

A bundled member cannot be the subject of an action: the product exposes no
operation on it (PRD §3 `refuse:無入口`), so a description that asks for one is a
bench fault, not a sample.

## What a result is

| Field | Meaning |
| --- | --- |
| `sample`, `note`, `profile`, `launch`, `args` | the description's identity, how the application was started (`profile` or `shell`), and the inner arguments the booted application received |
| `declared` | the manifest's declared members for the profile (`id`, `bundle`, `version`, `origin`) — the authority the machine was built against, handed over so no flow parses the manifest a seventh time |
| `budgetMs` | the whole-sample budget that was in force |
| `machine` | the scratch root and home, and whether it was discarded |
| `steps` | every preparation and boot, with commands and tails, in order |
| `sets` | what the machine held after each placement: per member `placedFrom`, `version`, `present`, `composed`, `removedFiles`, `declares`; plus the selected list |
| `boots` | one entry per boot (below) |
| `checkout` | the checkout the machine carries: its `root`, `buildEntry`, `vendoredRoot`, the `build` it was placed with, the artifacts it placed (`{ placed, files }`) and the `record` it placed (`{ of, file }`, or `null`) — or `null` when the sample placed none |
| `application` | the desktop application state the bench placed: `published`, `installed`, `packaging`, `open`, `legacy`, the record path, the published/installed/legacy paths, the app version and the two publication stamps (see `application` above) |
| `icon` | the stand-in app-icon service the bench placed: `{ assets, file, macIcon, smallIcon }`, or `null` |
| `environment` | the environment record the bench placed: `{ record, recordPath, node, pnpm }`, or `null` |
| `action` | the user action performed: `{ bundle, do, writes, answer, via? }`, or `null`. `writes` is the **plugin-state** writes that actually changed (a package path, `dependencies.<name>`, `dsh.profile.bundles`), so `keep` writes none and a remove with nothing on the machine writes none; `answer` is what the action did to the manager's answer file (`null` for a completed `remove`, `nothing-to-remove` when there was nothing to take off); `via` is `manager` or `bench` for `remove`, naming which code performed it |

One boot:

| Field | Meaning |
| --- | --- |
| `phase` | `A` (first boot), `B` (after the advance), `C` (after the user action) |
| `after` | what happened on the machine just before this boot |
| `outcome` | `started` — the tree mounted and reached its ready state; `exited` — the launcher exited zero without becoming ready (a verb that launches the application and ends the start with its code, e.g. `uniterra desktop`); `failed` — the launcher exited non-zero before that |
| `ready`, `readyAfterMs`, `exitCode`, `signal`, `elapsedMs`, `terminatedBy` | the observable start |
| `windowMs` | how long this boot was allowed to become observable |
| `profileManifestChanged` | whether this boot wrote the profile manifest (the check writes it only when something changed) |
| `installed` | the profile's declaration **after this boot**: `dsh.profile.bundles`, `dependencies`, and `uniterra.ownVersions` when the generator wrote one (below) |
| `answers` | the plugin manager's answer file after this boot (below) |
| `stdout`, `stderr` | the boot's output, as lines |
| `failure` | `null` when started or exited; for `failed`, `{ message, lines }` — the application's own last diagnostic, with the launcher's `skipping profile bundle` notices left in `stderr` |
| `manager` | the inventory the plugin manager reads (below) |
| `desktopBuild` | what the machine's checkout left behind after this boot (below), or `null` when the sample placed none |
| `desktopApp` | the application record, the published bundle, the installed copy, the development bundle and the stand-in `open`'s calls after this boot (below) |
| `dialog` | the announcement (below) |

### `installed` — the profile as the boot left it

```json
{
  "file": "<home>/profiles/uniterra/package.json",
  "source": "profiles/uniterra/package.json · dsh.profile.bundles, dependencies and uniterra.ownVersions, read after boot A",
  "bundles": ["@deepseek-ai/dsh-base", "uniterra-startup-check", "…"],
  "dependencies": { "dshmarket": "1.85.1", "…": "…" },
  "ownVersions": { "@uniterra-solutions/uniterra": "0.24.0", "…": "…" }
}
```

The two fields an installation, a selection and a disablement change —
`dsh.profile.bundles` (what the profile selects, in load order) and `dependencies`
(what it declares as installed) — read off the machine after the boot, plus
`uniterra.ownVersions` (`null` when the profile carries none). This is the read a
flow used to keep the whole machine for: `boots.at(-1).installed` is the profile
the last boot left, with the machine thrown away behind it.

### `answers` — the manager's own file

```json
{
  "kind": "ok",
  "file": "<home>/profiles/uniterra/uniterra-plugin-manager.json",
  "entries": [{ "name": "acme-notes", "disabledAt": "2026-12-01T09:43:47.224Z" }]
}
```

The plugin manager's answer file, read after the boot. It is **not** plugin state:
whether a plugin is disabled is in the check's record (`manager` below), and this
file only says which disablement the user has answered. `kind: "absent"` is
reported as absent with `entries: []` — never as "nothing is disabled" — and
`kind: "unreadable"` carries the `why`. An entry whose `disabledAt` equals the
`disabledAt` of a `manager.disabled` entry is an answered question: the manager's
own rule (`answeredStampOf(answers, name) !== disabledAt`) is exactly that
comparison, so a flow reads "not asked again" off these two fields.

### `desktopBuild` — what the checkout left behind

```json
{
  "checkout": "/…/uniterra-bench-…",
  "buildEntry": "/…/uniterra-bench-…/scripts/build-vendored-dsh.mjs",
  "record": { "file": "<home>/uniterra/desktop-build.json", "kind": "object",
              "schemaVersion": 1, "repository": "/…/uniterra-bench-…",
              "entry": "/…/scripts/build-vendored-dsh.mjs", "completedAt": "2026-12-01T…Z" },
  "artifacts": [{ "file": "…/apps/desktop/lib/main.js", "present": true },
                { "file": "…/apps/desktop-host/lib/index.js", "present": true }]
}
```

Read after each boot, because a boot is what builds: the completion record as it
is on disk (`kind: "object"` with each named field as it was found, `"absent"`, or
`"unreadable"` with its `why`), and each launch artifact's presence. The record's
`repository` is compared by the verb against the checkout root, so both are
reported in the checkout's own (real) path; a record naming another checkout is
`"object"` with that other path, not a different kind — the judgement is the
model's, the read is the bench's. `desktopBuild` is `null` on a machine the
sample gave no checkout.

### `desktopApp` — the application the boot left behind

```json
{
  "record": { "file": "<home>/uniterra/desktop-app.json", "kind": "object",
              "schemaVersion": 1, "productName": "uniterra",
              "identifier": "com.uniterra.desktop", "version": "0.0.0-bench",
              "shellDigest": "<sha256 of apps/desktop/lib/main.js>",
              "repository": "/…/uniterra-bench-…",
              "appPath": "/…/…/uniterra.app",
              "publishedAt": "2026-12-04T00:00:00.000Z",
              "installedPath": "<user-home>/Applications/uniterra.app",
              "installedFrom": "2026-12-04T00:00:00.000Z" },
  "published": { "path": "…/uniterra.app", "present": true,
                 "info": { "identifier": "com.uniterra.desktop", "name": "uniterra",
                           "displayName": "uniterra", "version": "0.0.0-bench",
                           "executable": "uniterra" }, "executablePresent": true },
  "installed": { "path": "<user-home>/Applications/uniterra.app", "present": true, "info": { "…": "…" }, "executablePresent": true },
  "legacy": { "path": "<user-home>/Applications/Harness Dev.app", "present": false, "info": null, "executablePresent": false },
  "open": { "log": "<scratch>/open.log", "calls": ["<user-home>/Applications/uniterra.app"] },
  "paths": { "appPath": "…", "installedPath": "…", "legacyPath": "…", "recordPath": "…",
             "version": "0.0.0-bench", "publishedAt": "…", "earlierAt": "…",
             "packagingTarget": "mac-arm64", "desktopPackage": "…/apps/desktop" }
}
```

Read after each boot, because a boot is what publishes, installs and opens: the
application record as it is on disk (`kind: "object"` with each field as found,
`"absent"`, or `"unreadable"` with its `why`), the published and installed
bundles' own `Info.plist` fields, the development bundle, and the stand-in
`open`'s calls. The published bundle lives under the checkout; the installed copy
and the development bundle live under the boot's scratch `HOME`, never the real
one. The `open` log is an append-only file the stand-in writes; the verb captures
the command's output, so this is the only observable of its invocation.

### `manager` — the two classes and the disabled marking

The plugin manager keeps no second list: it reads the state the startup check
wrote into the profile manifest, under `uniterra.startupCheck` (PRD §5). The
bench reads that record after the boot — it never writes it — and reports it as:

```json
{
  "kind": "record",
  "file": "<home>/profiles/uniterra/package.json",
  "source": "profiles/uniterra/package.json · uniterra.startupCheck (written by the boot, read by the plugin manager)",
  "bundled": [{ "name": "dshmarket", "version": "1.85.1", "source": "bundled", "enabled": true }],
  "user": [{ "name": "acme-notes", "version": "1.2.0", "source": "user", "enabled": false,
             "reason": "engines.dsh@>=0.3.0 is not met by the installation at 0.2.2-rc.5" }],
  "disabled": [{ "name": "acme-notes", "version": "1.2.0", "reason": "…", "disabledAt": "2026-12-01T…Z" }],
  "unsupported": [{ "subject": "bundled-file-contents", "reason": "bundled-file-contents-not-checked", "detail": "…" }]
}
```

When there is no record — the check is not on the machine, or it refused the
start before writing — the inventory is `{ "kind": "absent", "why": "…" }`. It is
never an empty list in that case: "nothing is disabled" and "nothing was judged"
are different answers, and the bench does not answer the second one with the
first.

The manager's other read is its own answer file, reported separately as
`answers` above: `disabled` is what the boot produced, and `answers` is what the
user has answered about it.

### `dialog` — what the application told the user

The popup is a window, and this bench renders no window. What it can observe, and
does, is:

* `owed` — this boot disabled a plugin for the first time, so a popup naming it is
  due (`REQ-F-F3-4`);
* `named` — exactly what the application announced, `{ name, version, reason }`,
  from the startup check's own start diagnostic (`temporarily disabled "name@version"`,
  `still disabled …`, `re-enabled …`); `evidence` keeps the raw lines.

`popup.observable` is `false` on every machine, with the reason, and is never
guessed — see the next section.

## What is observed, and what is not

The bench owns the start and the read-back, and it assumes nothing it cannot see:

* **start** — the `dsh` launcher is spawned with `DSH_HOME` pointing at the
  scratch home, and readiness is observed through the launcher's own readiness
  service: a bench-owned row (inserted with the launcher's `--patch` overlay, kept
  in the scratch machine) subscribes to it and writes a marker file. That row
  contributes no plugin and changes no config. The application is left alone for
  the grace period, then `SIGTERM`, then reclaimed.
* **inventory** — the profile manifest's `uniterra.startupCheck` record, read off
  disk after the boot; and, beside it, the manager's own answer file and the
  profile's `dsh.profile.bundles` / `dependencies` / `uniterra.ownVersions`.
* **announcement** — the check's start diagnostic on the boot's stderr.

**Not observable here, and not faked:**

| Not observable | Why | What the bench reports instead |
| --- | --- | --- |
| a rendered popup | the bench carries no renderer; the bundled set also carries no UI application row on a benched machine | `dialog.owed` and `dialog.named` (the set the popup must name), and `dialog.popup.observable: false` with the reason |
| the manager's rendered page and which controls it draws | same reason; the manager's data is the state record, but its drawing is a UI fact | the state record's two classes and each plugin's `enabled`, and the answer file's answers; a flow that needs the drawing needs a machine-readable manager surface first |
| a different bundled manifest | the manifest is the application's: the check finds it above its own module directory, which is this repository. A machine cannot carry another one | a set move is expressible as a machine change (`set`, `advance.set`, the install phase) but a declaration change (members added, dropped or re-pinned by a release) is not |
| the real third-party packages | they are not vendored, and the product's own install path cannot run in a benched home (`dsh plugin` re-installs the profile's `file:` dependencies, which resolve from `<home>/packages` — see `AMENDMENTS.md` A7) | a stand-in with the pinned name and version (`placedFrom: "synthetic"`), which can be judged but contributes no plugin rows |
| a file removed from the check itself | the check is linked from this tree so the manifest it reads stays the application's; a copy would move that search into the scratch machine | name its whole absence (`set.absent: ["uniterra-startup-check"]`), which is the launcher's known "the check cannot judge its own absence" case (`AMENDMENTS.md` A8) |
| the real desktop build, and the window it opens | the build is the repository's own entry into the vendored tree's install and build (minutes, a network-free install and a whole Electron application); the bench renders no window either way | a checkout the machine carries (`checkout`) whose build entry is a stand-in the bench runs, and whose launch is a stand-in script: every branch of the verb is reachable, the real build is not run, and no window is claimed |

## Guarantees

* **One disposable machine per sample**, under the operating system's temporary
  directory, removed when the sample ends (`discard`, guarded so it can only
  delete its own directory). Nothing is written into the repository; `--keep`
  keeps the machine for inspection instead.
* **No real home is read or touched**: `DSH_HOME` is always the scratch home.
* **The bench never writes a plugin's disabled state.** Disabling is produced by
  really booting the app; the bench reads it back. The only profile fields it
  writes are the two an installation writes — `dependencies` (a plugin is on the
  machine) and `dsh.profile.bundles` (it is selected) — plus removing a
  user-installed package when the user removes it.
* **A `keep` is a user action, not plugin state.** It writes the plugin manager's
  answer file (`<profile>/uniterra-plugin-manager.json`) through the manager's own
  write path when that module is importable, and never the check's record: the
  plugin stays disabled, and only "the user answered this disablement" is added.
* **The home is made by the app's own installer** (`scripts/install-uniterra.mjs`),
  not re-implemented here.
* **No business rule is decided here**: no compatibility judgement, no assertion,
  no branching on what "should" happen. The bench samples; the flow models judge.

## Budget and failure

The budget is written at the entry (`index.mjs`, `limits`): one sample may take
180 s, one boot may take 45 s to become observable, a started application is left
alone for 750 ms and gets 5 s to exit after `SIGTERM`. Exceeding any of them ends
the sample; nothing is retried. There is no second budget: the boot receives the
sample's absolute deadline and both compose pre-flights (`--dump-config`, before
the observation window) are bounded by the time remaining, so the compose timeout
is derived from `limits` and never from a constant of its own. A compose that
outlives the deadline, or a boot whose observation window was the remaining
budget and is used up, throws `budget-exhausted` rather than returning a result.
A checkout's build entry runs inside the booted application, so it has no timer of
its own: a build that outlives the boot's window makes the sample a
`boot-not-observable` fault, never a result.

A sample that cannot be taken **throws** a `BenchFault` (the runner prints
`benchFault` and exits 1) and prints no result. A boot that ended without
becoming ready is a **result**: `outcome: "exited"` when the launcher exited zero
(a launch that ends the start, with `failure: null`), `outcome: "failed"` with
`failure.message` when it exited non-zero. That is the distinction the contract
requires, and it is visible in the exit status:

| Runner exit | Meaning |
| --- | --- |
| 0 | a sample was taken; look at `boots[].outcome` for what the application did |
| 1 | the bench could not take the sample; `benchFault.code` names why |

Fault codes: `manifest-unusable`, `sample-unreadable`, `impossible-placement`,
`not-a-user-operation`, `profile-manifest-absent`, `profile-manifest-unreadable`,
`placement-unreadable`, `machine-not-prepared`, `answer-unwritable`,
`launcher-unavailable`, `overlay-rejected`, `boot-not-observable`,
`budget-exhausted`, `scratch-outside-temporary-directory`,
`home-outside-scratch`.

`testing/bench/samples/bench-fault-impossible-machine.json` is the demonstration:
it asks for the installation member to be absent, which no machine can satisfy.

## The samples in this directory

| Sample | What it shows |
| --- | --- |
| `first-start-complete-set.json` | a machine that starts: every declared member present at the pinned version, no user plugin |
| `bundled-member-absent.json` | one bundled member missing: the check refuses, and the message names it |
| `bundled-member-wrong-version.json` | a bundled member at a version the manifest does not pin: a refusal naming both versions |
| `judge-absent.json` | the check itself absent: the tree starts with no judgement, and the inventory is reported absent, not empty |
| `conflicting-user-plugin-kept.json` | a conflicting user plugin disabled and named on boot A, an update, then the user keeps it: the answer is recorded in the manager's own file, and boots B and C still find it disabled, name nothing new, and boot C reads the disablement back as answered |
| `conflicting-user-plugin-removed.json` | the same conflict, then the user removes it: the boot after it has no such plugin and no disablement |
| `update-replaces-the-set.json` | the same scratch machine before and after an update's install phase: the old set refuses the start, the new set starts and keeps the user plugin |
| `desktop-app-publishes.json` | the normal first run: a checkout with no build, whose build entry leaves the artifacts, a packaging stand-in that writes the product bundle, no installed copy — the verb builds, packages, records, installs and opens; the second boot uses the record and the copy |
| `desktop-app-published.json` | a published, installed machine: the record's digest matches the placed shell, the installed copy is current — the verb skips build, packaging and install and opens |
| `desktop-app-installs.json` | a published machine with no installed copy: the verb installs the publication and opens it; the second boot only opens |
| `desktop-app-foreign.json` | another product's bundle at the applications path: the verb refuses `foreign-application`, replaces nothing and opens nothing |
| `desktop-app-unreadable-artwork.json` | the app-icon service answers two paths that do not exist: the verb refuses `app-icon-unavailable` before the packaging run |
| `desktop-app-no-service.json` | the runtime bundle did not load: the CLI row never applies, the tree mounts, and no `uniterra:` line or record is produced |
| `desktop-app-broken-environment.json` | a valid environment record whose pieces do not run: the service's `ready` rejects and the verb refuses `environment-not-configured: … is not ready (…)` |
| `desktop-verb-without-checkout.json` | the `desktop` inner argument on a machine with no checkout: the verb refuses before publishing, and the boot fails with its message |
| `desktop-verb-already-built.json` | a checkout with a completed-build record of its own and both artifacts on disk, and no publication: the new verb packages, installs and opens (the build is skipped) |
| `desktop-verb-builds-and-launches.json` | the same checkout with no record and no artifacts: the new verb builds, packages, installs and opens |
| `desktop-verb-build-fails.json` | the build entry exits non-zero: no publication, no install, no open; the next run builds again |
| `desktop-verb-build-interrupted.json` | the build entry is killed by `SIGKILL` after leaving the two artifacts: a half-written build is still not a build, so no publication |
| `desktop-verb-build-leaves-no-artifact.json` | the build entry exits 0 and produces nothing: the verb refuses and names the missing application |
| `desktop-verb-foreign-record.json` | a completed-build record naming another checkout, with the artifacts present: the verb builds again and then packages |
| `desktop-verb-unreadable-record.json` | a build record that exists but cannot be read (a torn write): the verb never trusts it and builds again |
| `desktop-verb-recorded-build-gone.json` | a completed-build record naming this checkout while the artifacts are gone: the record alone is not a build, so the verb builds again |
| `bench-fault-impossible-machine.json` | a description no machine can satisfy: a bench fault, with no result printed |
