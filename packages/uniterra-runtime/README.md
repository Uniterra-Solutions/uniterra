# uniterra-runtime

The environment bundle: on every start it makes the product's own Node runtime and package
manager usable inside the product home, and it provides the `uniterraRuntime` service every
other bundle's child processes take their environment from. It owns the pins, the download,
the record, the lock and the variable scrubbing; it owns nothing else — no launcher, no
build, no profile.

The package is `origin: "own"` in `manifests/bundled.json` and both generated profiles list
it as the **third** bundle layer, after `@deepseek-ai/dsh-base` and `uniterra-startup-check`
and before every member that can use the environment. It depends on no package outside
Node's standard library; the global `fetch` is the whole download mechanism.

## The pins

The one module that names a version or a layout path is `src/pin.js`:

| Pin  | Value     | Source                                                             |
| ---- | --------- | ------------------------------------------------------------------ |
| Node | `24.21.0` | the repository's `.nvmrc` — the version the repository builds with |
| pnpm | `11.28.5` | the repository's `packageManager`                                  |

The environment lives in the product home, under a layout no file outside this bundle names
(the shell repeats only the `runtime/bin` prefix, because it must find the path entry
without loading a bundle):

| Path                      | What it is                                                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `runtime/bin/`            | the PATH entry: `node`, `npm`, `npx` symlinked to the distribution's own bin, `pnpm` symlinked to the package prefix's bin |
| `runtime/node/<version>/` | the unpacked Node distribution                                                                                             |
| `runtime/pnpm/`           | the npm prefix holding `pnpm` (`bin/pnpm`, `lib/node_modules/pnpm`)                                                        |
| `runtime/store/`          | the package store the package manager is told to use                                                                       |
| `runtime/cache/`          | the cache the package manager is told to use                                                                               |
| `runtime/tmp/`            | download and unpack scratch, emptied after use                                                                             |
| `runtime/lock`            | the provisioning lock; its existence means a provisioning is running                                                       |
| `runtime/record.json`     | the record: written last, deleted first, and the only claim that the environment is configured                             |

## The record

```json
{
  "schemaVersion": 1,
  "node": { "version": "24.21.0", "root": "<absolute unpacked distribution root>" },
  "packageManager": { "name": "pnpm", "version": "11.28.5", "command": "<absolute pnpm>" },
  "completedAt": "<ISO 8601>"
}
```

The record's absence is the only "not configured". A record for another version is a pin
change, not a broken environment: the pinned version is provisioned. A record that exists
but is unreadable, or whose pieces are missing or do not run, is refused as
`environment-broken` and is never repaired in place. The write is a temporary in the same
directory and a rename; the record is deleted before the first provisioning step and written
only after the last one, so a failed step leaves no claim.

## The service

```js
ctx.get('uniterraRuntime');
// {
//   home,                    // the product home
//   ready,                   // Promise<void>: resolves when the environment is configured, rejects otherwise
//   node,                    // absolute node binary (after ready)
//   packageManager,          // { command, args } (after ready)
//   environment(extra)       // Record<string, string>: the scrubbed environment, `extra` merged last
// }
```

`ready` is exposed before it settles, so a consumer that runs before the provisioning
finishes awaits the same work the start waits for instead of racing it. A configured start
resolves it with no network at all.

## Provisioning

Each step either completes or throws a refusal whose message carries the class, the step and
the direction (`provision-failed: verify node: …`):

1. prepare the home's `runtime/` directories;
2. take the lock (`openSync(lockPath, 'wx')`); a second start waits for the record rather
   than provisioning twice, and a lock older than fifteen minutes is treated as abandoned;
3. delete the record;
4. fetch the pinned Node archive and its `SHASUMS256.txt`, verify the SHA-256 before
   unpacking;
5. fetch the pnpm registry document, fetch the tarball it names, verify its integrity
   before unpacking;
6. unpack both under `runtime/tmp/`, move each tree whole into the layout;
7. write the generated `sh` shim at `runtime/pnpm/bin/pnpm` and the relative symlinks in
   `runtime/bin/`;
8. check that node and pnpm both run at the pinned versions;
9. write the record.

The package manager is **unpacked, not installed by a package manager**: npm and every npm
setting stay out of the provisioning path. The shim execs the environment's node on the
entry point the tarball's own `package.json` `bin` field names — the registry's layout, not
an assumption about `bin/pnpm.cjs`.

## The environment a child receives

`environment(extra)` is the only reader of `process.env` in the bundle. From the ambient
environment it removes:

- every `ELECTRON_*` variable — a process that sees one believes it is Electron
  (`ELECTRON_RUN_AS_NODE=1` made the first installation of 2026-12-02 end with exit 9);
- `NODE_OPTIONS` and `NODE_PATH` — an injected loader option or a machine module path;
- every `npm_config_*` / `NPM_CONFIG_*` / `pnpm_config_*` variable, both spellings — a
  machine cache, store, prefix, registry or config file would redirect resolution away from
  the home;
- `PNPM_HOME` and `COREPACK_HOME` — a globally installed package manager on the child's path.

Then it puts `runtime/bin` first on `PATH` (the machine's directories stay behind it, because
the build needs the machine's version-control client and compiler), sets the environment's
store and cache in both spellings, and merges `extra` last.

## Files

| File                 | Role                                                                              |
| -------------------- | --------------------------------------------------------------------------------- |
| `package.json`       | The bundle package; `dsh.bundle.patch` points at `cordis.patch.yml`.              |
| `cordis.patch.yml`   | Inserts the environment row; the row is disabled outside a profile launcher.      |
| `src/pin.js`         | The pinned versions and every home-derived path.                                  |
| `src/record.js`      | Reads, validates, writes and deletes the record; never checks the pieces.         |
| `src/provision.js`   | The provisioning steps, the lock, the integrity checks, the configured judgement. |
| `src/environment.js` | The environment a child receives: scrubbing, PATH, store and cache.               |
| `src/index.js`       | The plugin: provides the service, starts the work, refuses the start.             |
| `README.md`          | This file.                                                                        |

## Known limits

- **The provisioning start's kernel runs on the machine's node.** The environment does not
  exist yet; every start after it runs on the environment's node, because the shell puts
  `runtime/bin` first on PATH before the handover. This bundle cannot move the kernel the
  provisioning start is already running on.
- **Unpacking uses the machine's `tar`.** Downloading is Node-only, but POSIX tar is the one
  machine utility provisioning uses. A missing or broken `tar` is a `provision-failed` naming
  the step; it is not repaired.
- **The pnpm entry point follows the tarball, not a fixed path.** It is read from the
  unpacked package's `package.json` `bin` field (pnpm 11.28.5 names `bin/pnpm.mjs`; older
  pins named `bin/pnpm.cjs`), with those two and `dist/pnpm.cjs` as fallbacks.
- **A broken environment is refused, never repaired.** Provisioning again is the only way
  back, and only an absent or other-version record is provisioned.
- **POSIX only.** The product's shell and desktop do not run on Windows, so the bundle
  refuses an unsupported platform by name rather than half-provisioning.
