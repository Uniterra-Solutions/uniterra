# uniterra-startup-check

The startup check as a profile bundle: one judgement at the start of a profile,
before the plugins it judges are loaded, and the state the plugin manager reads
afterwards.

The package is `origin: "own"` in `manifests/bundled.json` and both generated
profiles list it as the **second** bundle layer, directly after
`@deepseek-ai/dsh-base`. Its substance is the row in `cordis.patch.yml` plus
`src/`, which reads `package.json` files from disk. It imports no plugin it
judges, and it depends on no package outside Node's standard library.

## What it judges

The authority is `manifests/bundled.json` (`schemaVersion` 2), the file the
profile generator writes both profiles from. The check reads it at runtime and
searches for it above its own module directory, then above the installation
anchor the launcher hands over. If it cannot find one, the start is refused with
a reason that names the missing authority.

### Bundled members

For the running profile, every manifest member must be composed, installed and a
bundle:

- **composed** — named in the profile's `dsh.profile.bundles`, which is what the
  host composes the profile from;
- **installed** — resolvable from the installation anchor first and the profile
  directory second, the same order the host resolves a selected bundle in;
- **a bundle** — its `package.json` declares `dsh.bundle.patch`;
- **at the pinned version** — for `origin: "third-party"` and
  `origin: "installation"` the installed `version` must equal the manifest's
  `version`. An `origin: "own"` member pins the sentinel
  `0.0.0-workspace`, so its own `package.json` carries the version and only
  presence is compared (this is the generator's rule, stated in
  `scripts/build-bundled.mjs`).

One failure refuses the start. The refusal prints the check's own diagnostic —
naming the check, the profile, the manifest and every failed member — and then
ends the start through the launcher's own exit request (`ctx.get('appExit')`).
Nothing is repaired: no member is installed, substituted, downgraded or
rewritten, and the profile manifest is not written on a refusal.

### User-installed plugins

An installed plugin is a package in the profile's `dependencies` that is not a
bundled member of that profile and that declares `dsh.bundle.patch`. Its
declared requirements are compared with the versions on disk:

- `engines.dsh`, when declared, decides alone and `peerDependencies` are then
  ignored; otherwise every `@deepseek-ai/dsh` / `@deepseek-ai/dsh-*` peer is
  compared with the installation's runtime version. This is the host's own rule
  (`@deepseek-ai/dsh-app-boot`'s `evaluatePluginCompatibility`);
- `workspace:^`, `workspace:~`, `workspace:*` peers mean the running runtime;
- every other declared `dependencies` / `peerDependencies` entry is compared
  with the version provided by the installation or by a bundled member (a
  bundled member's own bundle name, or a package the bundled member's
  `package.json` resolves). A requirement neither of them declares has no
  declared provider, so there is nothing to disagree with and it is not
  compared.

A requirement that is not met **temporarily disables** the plugin: the name
stays in `dependencies` and leaves `dsh.profile.bundles`, which is how the host
itself expresses an installed bundle that is not selected
(`readProfilePlugins` reports `enabled: false`; `setBundleEnabled(false)`
filters the name out; enabling appends it back). The plugin is recorded with
the requirement that failed. On a later start the plugin is selected again only
when every requirement is met — a user's decision to keep it is not a condition
for recovery, and a plugin the user disabled itself (installed but neither
selected nor recorded) is never adopted or re-enabled by the check.

## What it writes

The profile manifest, atomically and only when something changed. Nothing else
is written. Under the generator's own `uniterra` field, next to
`uniterra.bundled`, the check keeps one record that the plugin manager reads
instead of keeping a second list:

```json
{
  "uniterra": {
    "generatedBy": "scripts/build-bundled.mjs",
    "bundled": ["@deepseek-ai/dsh-base", "uniterra-startup-check"],
    "startupCheck": {
      "schemaVersion": 1,
      "profile": "uniterra",
      "plugins": [
        { "name": "@deepseek-ai/dsh-base", "version": "0.2.2-rc.5", "source": "bundled", "enabled": true },
        { "name": "acme-notes", "version": "1.2.0", "source": "user", "enabled": false, "reason": "engines.dsh@>=0.3.0 is not met by the installation at 0.2.2-rc.5" }
      ],
      "disabled": [
        { "name": "acme-notes", "version": "1.2.0", "reason": "engines.dsh@>=0.3.0 is not met by the installation at 0.2.2-rc.5", "disabledAt": "2026-12-01T07:00:00.000Z" }
      ],
      "unsupported": [
        { "subject": "bundled-file-contents", "reason": "bundled-file-contents-not-checked", "detail": "…" }
      ]
    }
  }
}
```

`plugins` holds one row per plugin, `source` being the only field that separates
the two categories. The check's own start diagnostic tells a newly disabled
plugin (`temporarily disabled`) from one it disabled on an earlier start
(`still disabled`); that distinction is not persisted, because the record must
not change when nothing did. `disabled` is the check's own record: it is the only reason
an installed bundle that is not selected may be selected again. `unsupported`
names every judgement the check did not make.

## Judgements this check does not make

| reason | meaning |
| --- | --- |
| `bundled-file-contents-not-checked` | A bundled file whose **content** changed is not judged. The PRD (§10) leaves that decision open; the check compares presence and the pinned version only, and says so in the record instead of guessing. |
| `range-unsupported: …` | A declared range outside the implemented forms (hyphen ranges, `!=`, wildcards inside a strict bound, protocol specifiers). Reported, never resolved either way. |
| `workspace-protocol-outside-an-installation` | A `workspace:` dependency, which only an installation checkout can resolve. |
| `requirement-not-a-string`, `engines-not-an-object`, `peerDependencies-not-an-object`, `dependencies-not-an-object` | A declaration the check cannot read as a range. |
| `installed-package-missing`, `installed-package-unreadable`, `installed-package-unversioned` | A profile dependency the check cannot inspect. It is never disabled on missing data, and a recorded one stays disabled. |
| `not-a-bundle` | A profile dependency that declares no `dsh.bundle.patch`; it contributes no plugins. |
| `state-record-invalid` | The previous record cannot be read. The check does not adopt any plugin from it: nothing is re-enabled on a record it cannot trust, and a newly disabled plugin is still recorded. |

## Known limits

- **A refusal ends the start through the launcher's exit request.** The plugin
  prints the refusal and calls `ctx.get('appExit')(1)`; the launcher's own
  shutdown disposes the tree before the profile reaches its ready state. A host
  that provides no `appExit` (an embedding host, not a launch) gets the refusal
  thrown instead, because a throw is the only stop such a host offers.
- **The check cannot judge its own absence.** It is one of the bundled members,
  so a profile that lacks `uniterra-startup-check` loads without any check
  running: app-boot skips the layer and prints its own `skipping profile bundle`
  line. Only a launcher-side preflight (or the shell's bundled sync) can cover
  that case.
- **No file lock.** The host locks `profile/package.json` while the plugin
  manager writes it (`withFileLock`); this package has no dependency that would
  give it the same lock, so a start racing a manager write can lose one of the
  two writes. Two starts racing each other compute the same bytes.
- **Installation-first resolution.** A user-installed bundle whose name is also
  carried by the installation resolves to the installation copy, exactly as the
  host resolves a selected bundle. The inventory therefore follows the host, not
  the profile's `node_modules`.
- **Own-member versions are not pinned.** The manifest carries
  `0.0.0-workspace` for `origin: "own"`, so the check can only require that the
  package is present and declares a version.

## Files

| File | Role |
| --- | --- |
| `package.json` | The bundle package; `dsh.bundle.patch` points at `cordis.patch.yml`. |
| `cordis.patch.yml` | Inserts the check's row; the row is disabled outside a profile launcher. |
| `src/index.js` | The plugin: runs the check, prints a refusal, requests the exit. |
| `src/startup-check.js` | The judgement and the one write. |
| `src/manifest.js` | Reads `manifests/bundled.json` and locates it. |
| `src/profile-manifest.js` | Reads and writes the profile manifest and its `uniterra.startupCheck` record. |
| `src/packages.js` | Resolves a package directory and reads its `package.json`. |
| `src/compatibility.js` | Judges one plugin's declared requirements. |
| `src/semver.js` | The supported version-range forms. |
