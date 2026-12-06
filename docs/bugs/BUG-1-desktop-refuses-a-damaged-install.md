# BUG-1 — `uniterra desktop` refuses forever when the installed path is a directory but not a bundle

| Field         | Value                                                                                                                                                                                                                                                                             |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bug           | `BUG-1`                                                                                                                                                                                                                                                                           |
| Plan          | `docs/`                                                                                                                                                                                                                                                                           |
| Status        | `fixed in f41ea0b3`                                                                                                                                                                                                                                                               |
| First seen    | 2026-12-05, the owner's terminal transcript after updating 1.0.2 → 1.1.0 (`uniterra desktop`)                                                                                                                                                                                     |
| Fingerprint   | stderr contains `foreign-application: no Info.plist at <dest>/Contents/Info.plist. Nothing was replaced.`; exit 1; no `installed` line and no `opened` line; `<dest>` unchanged                                                                                                   |
| Red commit    | `9c6e09f6` — 1.1.0, the release the owner was on                                                                                                                                                                                                                                  |
| Green commit  | `f41ea0b3` — the fix below                                                                                                                                                                                                                                                        |
| Reproducer    | `testing/bugs/bug-1-damaged-installation/repro.mjs` at `f41ea0b3` — `node …/repro.mjs` exits 1 red, 0 green; `--search` prints the record in `search-red.json`. The file is gone: the whole `testing/` tree was removed on 2026-12-06, so read it with `git show f41ea0b3:<path>` |
| Search record | `testing/bugs/bug-1-damaged-installation/search-red.json` at `f41ea0b3` — enumeration, 8 destination states, no seed, one run each (same removal)                                                                                                                                 |

## 1. What the bug looks like

The owner updated to 1.1.0 and ran `uniterra desktop`. The publication was found and
skipped packaging (`the application recorded at ~/.uniterra/uniterra/desktop-app.json is
present (0.2.2-rc.5); using it without packaging`), and then the verb stopped:

```text
uniterra: foreign-application: no Info.plist at /Users/tszkinlai/Applications/uniterra.app/Contents/Info.plist. Nothing was replaced.
```

Exit code 1, no application installed, no window. Every later run prints the same two
lines, because the refusal happens before the install step and nothing on the path removes
the thing it is refusing.

The destination was a tree of five empty directories:

```text
~/Applications/uniterra.app/Contents/Resources/app.asar.unpacked/dsh/node_modules
```

All five were born at `21:19:01`, each one second apart from nothing — created together,
in one recursive `mkdir`, and never written to. `~/Applications` itself is dated the same
second. `com.apple.provenance` on the directories carries the identifier of the then
installed 1.0.2 application's own processes, not the 1.1.0 delivery's, so whatever wrote
them ran under the old app. The 1.1.0 delivery was fetched at 22:41 and its application was
published at 22:44; the damaged path is older than both.

## 2. What the bug is

`installedAppState` treated **any destination that is not a readable bundle** as **another
product's application**, so `ensureApplication` refused instead of repairing it
(`packages/uniterra/src/install-app.js:94` before the fix; the refusal is
`packages/uniterra/src/desktop.js:319`).

The invariant the refusal stands for is narrower than the code that enforces it: _a bundle
that is this product's identifier's peer is never replaced_ (D13,
`docs/history/eras/14-the-product-is-an-application.md`). A directory with no `Info.plist`
cannot launch anything, belongs to no application, and is exactly what this product's own
replacement can leave behind. Reading it as foreign makes the product unable to repair
itself, and no command can: `removeApplication`, which `uninstall` uses, refuses the same
unreadable destination (`packages/uniterra/src/install-app.js:153`–`:156`).

The mechanism that produces such a destination is in the replacement path itself: before
this fix `installApplication` did

```js
rmSync(destination, { recursive: true, force: true });
renameSync(staging, destination);
```

(`packages/uniterra/src/install-app.js:127`–`:128`; the rename is `:128`). The copy was staged, but the
_replacement_ deleted the installed copy in place first. A delete that fails or is
interrupted — a closed terminal, a killed process, a directory the system will not remove —
leaves the installed copy partially deleted; the catch then removes the staging directory
and reports `app-missing`. The next run sees a directory, not a bundle, and refuses as
foreign. That is the state the owner's machine is in. The module's own claim — _"a failed or
interrupted copy leaves the previous installation in place instead of a partial one under
the name the Finder opens"_ — was false for exactly the window between those two lines.

**On the owner's hypothesis.** The suspicion was that 1.1.0's new deletion-of-old-artifacts
logic removed the old app before the new desktop was installed. The code does not support
that: E15's retention removes only delivered version trees under the source root
(`bin/lib/reclaim.mjs:1`–`:40`), and D072 makes the application explicitly unreclaimable
(`bin/lib/locations.mjs:123`–`:130`); `updateProduct` runs the retention pass only after the
application refresh has succeeded (`bin/lib/update.mjs:132`, `:144`–`:145`). The only deletion on
the product that can consume `~/Applications/uniterra.app` before its replacement exists is
the installer's in-place `rmSync` above. The two are the same hazard the E15 decision
rejected for trees — _"deleting in place — an interrupted run leaves a tree that still looks
complete"_ (`docs/history/eras/15-the-product-knows-what-it-occupies.md`, D076) — and it was
never applied to the application.

## 3. Why it happens

1. A publication is recorded and the installed copy is current, so `uniterra desktop` skips
   packaging and reaches `installedAppState` (`packages/uniterra/src/desktop.js:301`).
2. A replacement starts: the new copy is `ditto`-ed to `<dest>.installing`
   (`packages/uniterra/src/install-app.js:131`).
3. The replacement deletes the destination in place (`:145` before the fix). If that delete
   does not finish — killed process, closed terminal, a directory the system refuses to
   remove — the destination is left as the directories the delete had not reached, and the
   catch removes the staging directory (`:130`–`:132`).
4. The next run finds a destination that exists and has no readable `Info.plist`.
   `bundleFacts` fails (`packages/uniterra/src/bundle.js:37`), and the old verdict mapped
   that failure to `foreign: true` — the same answer as a readable bundle carrying
   `com.example.other`.
5. The verb prints the foreign refusal and returns, before any install. The state is stable:
   the refusal does not remove the thing it refuses, and `uninstall` refuses it too.

Why every earlier check lets it through: `publishedAppState` only checks that the _published_
bundle exists (`packages/uniterra/src/app-record.js:195`); the installed copy's verdict was
the only place the two cases could be told apart, and it had no state for "our own copy is
damaged". The flow model could not catch it because its only foreign sample writes a
readable bundle with another identifier (`testing/bench/samples/desktop-app-foreign.json`, since removed
with the rest of `testing/`), and no sample places a directory that is not a bundle at the destination. The search found
that gap: of the eight destination states it enumerates, four are refused as foreign on the
red commit and three of them raise this fingerprint, while only one is the case F6 models.

## 4. Suggested fix

Landed:

- **The verdict gains the missing state.** `installedAppState` returns
  `damaged: true` for a destination that exists and has no readable `Info.plist`, and keeps
  `foreign: true` for a readable bundle carrying another identifier
  (`packages/uniterra/src/install-app.js:98`–`:114`). `ensureApplication` prints what it
  found and installs a fresh copy (`packages/uniterra/src/desktop.js:323`–`:328`).
- **The replacement stops deleting the installed copy in place.** The old copy is renamed
  aside (`<dest>.previous-<pid>`), the staged copy is renamed into the destination, and only
  then is the old copy removed; a failed rename restores the old copy
  (`packages/uniterra/src/install-app.js:146`–`:174`). A failure can now leave the previous
  installation in place or the complete new one, never a half-deleted directory under the
  name the Finder opens.

The declarative guard, in two layers:

- `packages/uniterra/src/install-app.test.mjs` — five cases: a directory is damaged and not
  foreign; a foreign bundle stays foreign; a damaged destination is replaced; a replacement
  that cannot delete the old copy still installs the new one (an immutable directory makes
  the delete fail deterministically, no race). Four of the five fail at `9c6e09f6`.
- `testing/bugs/bug-1-damaged-installation/repro.mjs` (removed 2026-12-06; read it at `f41ea0b3`) — the
  report's machine, rebuilt and
  driven through the product's own `runDesktopVerb`: exits 1 at `9c6e09f6` with the exact
  sentence above, exits 0 with the fix, and its negative control proves a readable foreign
  bundle is still refused and untouched.

Verification at `f41ea0b3`: the reproducer (red → green),
`node --test packages/uniterra/src/install-app.test.mjs`, and the unit suite (360 pass). The reproducer no
longer exists; the two `install-app.test.mjs` layers are what `pnpm test:unit` still runs.

**What it does not cover.** `uninstall` still refuses a non-bundle destination, because
`removeApplication` keeps its identifier check; a wedged machine is repaired by the next
`uniterra desktop` / `install --app`, not by `uninstall`. And a _non-bundle_ directory at the
destination is now treated as a damaged copy and removed after the replacement succeeds —
preserving it instead (renaming it to `.damaged-<time>`) would need a policy for what such a
directory is; it can never be another product's application, but it could be the user's own
folder that happens to carry the name. The flow model should gain a `damaged` installed
state in the bench (`testing/bench/lib/desktop-app.mjs`, `desktop-app-foreign.json`'s
neighbours) so F6 keeps the case after this record is archived. That bench was removed on 2026-12-06, so the
case is carried only by `packages/uniterra/src/install-app.test.mjs` until a replacement suite exists.
