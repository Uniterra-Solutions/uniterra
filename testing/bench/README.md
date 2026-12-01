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
// boot.outcome      'started' | 'failed'
// boot.failure       null, or the application's own failure message
// boot.manager       the two classes and each plugin's disabled marking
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
  "args": [],
  "set": {
    "absent": ["dsh-pet"],
    "version": { "dshmarket": "1.85.0" },
    "files": { "uniterra-cli": ["src/desktop.js"] },
    "notComposed": ["ds-bot"],
    "user": [{ "name": "acme-notes", "version": "1.2.0", "declares": { "engines": { "dsh": ">=0.3.0" } } }]
  },
  "advance": { "install": true, "set": { "user": [] } },
  "userAction": { "bundle": "acme-notes", "do": "keep" }
}
```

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
else reaches the tree, which is how `uniterra desktop` arrives as `["desktop"]`.
A benched machine carries no checkout, so the desktop verb refuses there before
building anything — see `samples/desktop-verb-without-checkout.json`.

### `userAction` — what the user does after the last boot

* `keep` — writes nothing at all: the state the boot persisted stands. The
  result's `action.writes` is empty, and the boot after it (`C`) shows whether the
  plugin is still disabled.
* `remove` — the user's own removal: the package leaves the machine and its
  dependency and selection are dropped. The check's record is not touched; the
  next boot rebuilds it, which is where this action becomes observable.

A bundled member cannot be the subject of an action: the product exposes no
operation on it (PRD §3 `refuse:無入口`), so a description that asks for one is a
bench fault, not a sample.

## What a result is

| Field | Meaning |
| --- | --- |
| `sample`, `note`, `profile`, `args` | the description's identity and the inner arguments the booted application received |
| `declared` | the manifest's declared members for the profile (`id`, `bundle`, `version`, `origin`) — the authority the machine was built against, handed over so no flow parses the manifest a seventh time |
| `budgetMs` | the whole-sample budget that was in force |
| `machine` | the scratch root and home, and whether it was discarded |
| `steps` | every preparation and boot, with commands and tails, in order |
| `sets` | what the machine held after each placement: per member `placedFrom`, `version`, `present`, `composed`, `removedFiles`, `declares`; plus the selected list |
| `boots` | one entry per boot (below) |
| `action` | the user action performed: `{ bundle, do, writes }`, or `null` |

One boot:

| Field | Meaning |
| --- | --- |
| `phase` | `A` (first boot), `B` (after the advance), `C` (after the user action) |
| `after` | what happened on the machine just before this boot |
| `outcome` | `started` — the tree mounted and reached its ready state; `failed` — the launcher exited before that |
| `ready`, `readyAfterMs`, `exitCode`, `signal`, `elapsedMs`, `terminatedBy` | the observable start |
| `windowMs` | how long this boot was allowed to become observable |
| `profileManifestChanged` | whether this boot wrote the profile manifest (the check writes it only when something changed) |
| `stdout`, `stderr` | the boot's output, as lines |
| `failure` | `null` when started; else `{ message, lines }` — the application's own last diagnostic, with the launcher's `skipping profile bundle` notices left in `stderr` |
| `manager` | the inventory the plugin manager reads (below) |
| `dialog` | the announcement (below) |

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
  disk after the boot.
* **announcement** — the check's start diagnostic on the boot's stderr.

**Not observable here, and not faked:**

| Not observable | Why | What the bench reports instead |
| --- | --- | --- |
| a rendered popup | the bench carries no renderer; the bundled set also carries no UI application row on a benched machine | `dialog.owed` and `dialog.named` (the set the popup must name), and `dialog.popup.observable: false` with the reason |
| the manager's rendered page and which controls it draws | same reason; the manager's data is the state record, but its drawing is a UI fact | the state record's two classes and each plugin's `enabled`; a flow that needs the drawing needs a machine-readable manager surface first |
| a different bundled manifest | the manifest is the application's: the check finds it above its own module directory, which is this repository. A machine cannot carry another one | a set move is expressible as a machine change (`set`, `advance.set`, the install phase) but a declaration change (members added, dropped or re-pinned by a release) is not |
| the real third-party packages | they are not vendored, and the product's own install path cannot run in a benched home (`dsh plugin` re-installs the profile's `file:` dependencies, which resolve from `<home>/packages` — see `AMENDMENTS.md` A7) | a stand-in with the pinned name and version (`placedFrom: "synthetic"`), which can be judged but contributes no plugin rows |
| a file removed from the check itself | the check is linked from this tree so the manifest it reads stays the application's; a copy would move that search into the scratch machine | name its whole absence (`set.absent: ["uniterra-startup-check"]`), which is the launcher's known "the check cannot judge its own absence" case (`AMENDMENTS.md` A8) |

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
* **The home is made by the app's own installer** (`scripts/install-uniterra.mjs`),
  not re-implemented here.
* **No business rule is decided here**: no compatibility judgement, no assertion,
  no branching on what "should" happen. The bench samples; the flow models judge.

## Budget and failure

The budget is written at the entry (`index.mjs`, `limits`): one sample may take
180 s, one boot may take 45 s to become observable, a started application is left
alone for 750 ms and gets 5 s to exit after `SIGTERM`. Exceeding any of them ends
the sample; nothing is retried.

A sample that cannot be taken **throws** a `BenchFault` (the runner prints
`benchFault` and exits 1) and prints no result. A boot that the application
itself failed is a **result**: `outcome: "failed"` with `failure.message`. That is
the distinction the contract requires, and it is visible in the exit status:

| Runner exit | Meaning |
| --- | --- |
| 0 | a sample was taken; look at `boots[].outcome` for what the application did |
| 1 | the bench could not take the sample; `benchFault.code` names why |

Fault codes: `manifest-unusable`, `sample-unreadable`, `impossible-placement`,
`not-a-user-operation`, `profile-manifest-absent`, `profile-manifest-unreadable`,
`placement-unreadable`, `machine-not-prepared`, `launcher-unavailable`,
`overlay-rejected`, `boot-not-observable`, `budget-exhausted`,
`scratch-outside-temporary-directory`, `home-outside-scratch`.

`testing/bench/samples/bench-fault-impossible-machine.json` is the demonstration:
it asks for the installation member to be absent, which no machine can satisfy.

## The samples in this directory

| Sample | What it shows |
| --- | --- |
| `first-start-complete-set.json` | a machine that starts: every declared member present at the pinned version, no user plugin |
| `bundled-member-absent.json` | one bundled member missing: the check refuses, and the message names it |
| `bundled-member-wrong-version.json` | a bundled member at a version the manifest does not pin: a refusal naming both versions |
| `judge-absent.json` | the check itself absent: the tree starts with no judgement, and the inventory is reported absent, not empty |
| `conflicting-user-plugin-kept.json` | a conflicting user plugin disabled and named on boot A, an update, then the user keeps it: boots B and C still find it disabled and name nothing new |
| `conflicting-user-plugin-removed.json` | the same conflict, then the user removes it: the boot after it has no such plugin and no disablement |
| `update-replaces-the-set.json` | the same scratch machine before and after an update's install phase: the old set refuses the start, the new set starts and keeps the user plugin |
| `desktop-verb-without-checkout.json` | the `desktop` inner argument on a machine with no checkout: the verb refuses before building, no window, and the boot fails with its message |
| `bench-fault-impossible-machine.json` | a description no machine can satisfy: a bench fault, with no result printed |
