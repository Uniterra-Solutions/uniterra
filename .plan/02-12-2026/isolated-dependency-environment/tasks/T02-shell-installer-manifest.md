# T02 — construction · the shell, the install step, the manifest, the profiles

| Field | Value |
| --- | --- |
| Task | `T02` — hand the launcher over on the environment's node, refuse a broken one before boot, and make the bundle a member |
| Class | construction |
| Requirements | `REQ-F-F2-1`, `REQ-F-F2-3`, `REQ-A-J-2` |
| Depends on | — (T01 defines the layout and the record; this task needs only the contract) |
| Owned files | `bin/uniterra`, `scripts/install-uniterra.mjs`, `manifests/bundled.json`, `profiles/uniterra/package.json`, `profiles/desktop/package.json` |
| Plan | `.plan/02-12-2026/isolated-dependency-environment/` |

## What it does

Four small edits that make the environment reachable from both ends of the shell's one run: the manifest gains the
new member (so both generated profiles load it at order 25), the shell prefixes PATH with the home's environment
before the handover, and the install step refuses before boot when the home carries a record it cannot honour. The
install step gains no provisioning and no repair.

## Why it exists

`REQ-F-F2-1`: in every start after the provisioning one the kernel itself runs on the environment's node. The
launcher's entry point is a script whose interpreter line resolves `node` from PATH, so the shell's PATH prefix is
what makes the launcher run on the environment's node — no second handover shape, no `exec` of a binary.
`REQ-F-F2-3`: a configured environment with a piece missing is refused as `environment-broken` before the launcher
starts. `REQ-A-J-2`: the install step refuses but never provisions.

## How it is done

**Manifest** — `manifests/bundled.json` gains, between the `startup-check` member (order 20) and the
`plugin-manager` member (order 30):

```json
{ "id": "runtime", "bundle": "uniterra-runtime", "version": "0.0.0", "origin": "own", "order": 25,
  "profiles": ["uniterra", "desktop"] }
```

Then `node /opt/homebrew/bin/node scripts/build-bundled.mjs` regenerates both profiles. Do not hand-edit a profile.

**Shell** — `bin/uniterra`, between the installer call (`bin/uniterra:62-66`) and the handover `case`
(`bin/uniterra:70-74`), one guarded block:

```sh
if [ -x "$DSH_HOME/runtime/bin/node" ]; then
  PATH="$DSH_HOME/runtime/bin:$PATH"
  export PATH
fi
```

The test is the whole judgement: the record's presence is the environment bundle's claim and the shell does not read
it (T01 owns the claim; `REQ-A-J-1`). The block sits after the sync so a start that provisions on this run still
hands over on the node that was there when the run began — the PRD's one exception. Extend the shell's header
comment with one short paragraph: the environment is the product's own, the shell only puts it first on the path,
and the first start is the one that runs on the machine's node.

**Install step** — `scripts/install-uniterra.mjs`: after the home and profile paths are judged
(`scripts/install-uniterra.mjs:642-667`) and before any plan runs, add `judgeEnvironment(home)` returning a refusal
detail or `undefined`. It reads `<home>/runtime/record.json`; no record means nothing to judge. When a record
exists it must parse with `schemaVersion` 1, the recorded node binary must exist and answer `--version` with the
recorded version (spawn it, do not assume), and the recorded package-manager command must exist. Any failure is
`[install] environment-broken: <what> — …` and exit 1, in the installer's existing diagnostic voice
(`scripts/install-uniterra.mjs:167`, `:393`). It writes nothing and downloads nothing.

Traps:

- The shell must stay within `scripts/check-shell-handover.mjs`'s rules: one sync, one `exec dsh` per path, no
  application launch. A bare assignment and `export` are plumbing; check with the gate (below) and report rather
  than edit the gate — V04 owns it.
- Keep the installer diff small and local: its lines are cited by `scripts/AGENTS.md`, and T06 re-maps them. Report
  the line numbers you added.
- `profiles/*` are generated; the manifest and the generator are the only sources. A hand-edited profile
  disappears on the next start.
- Do not touch `packages/*`, `testing/*`, `scripts/check-*.mjs`.

## Acceptance

- `sh -n bin/uniterra` exits 0, and `PATH=/usr/bin:/bin sh bin/uniterra --help` fails only where it does today.
- `node scripts/build-bundled.mjs` reports both profiles written, and both name `uniterra-runtime` third.
- A scratch home: `node scripts/install-uniterra.mjs --home <scratch>` twice; the second run still exits 0. Then
  write a record by hand pointing at a node that is not there and confirm the next run exits 1 with
  `environment-broken` naming the piece, and that nothing under the home changed.
- `node scripts/check-shell-handover.mjs` — pass, or a report of the exact rule that refuses the new block.
- The report lists every line added to each file, with the reasons, and the commands run with their output.
