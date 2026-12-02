# bin — the terminal entry

<!-- study:begin -->
## Scope

`bin/` holds one file, `bin/uniterra`, the POSIX `sh` script that the manifest installs as the `uniterra` command (`package.json:8`). A caller gets exactly three things from it: a bundled sync of the Harness home by running `scripts/install-uniterra.mjs`, one PATH prefix for the environment that home carries (the product's own node and package manager, made by the runtime bundle), and a handover of one profile name to the `dsh` launcher through `exec`. The prefix is guarded — it runs only when `$DSH_HOME/runtime/bin/node` is executable — so a first start, the one that provisions the environment, still hands over on whatever node the machine gave. The shell interprets exactly one word — `desktop` — and passes every other word, including its own first word, to the launcher unchanged; it does not parse application behaviour, look for build output, or judge compatibility (`bin/uniterra:33-34`; `D023` at `docs/history/decisions.md:40`). Both the two-job count and the sync-then-handover order are enforced by `scripts/check-shell-handover.mjs`, which also judges the one environment change (`environment-prefix`), and `scripts/check-runtime-environment.mjs` refuses a third mention of the layout the shell repeats — so an edit that adds a working command, moves the sync, or copies the environment block fails a gate, not a review.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| CLI `uniterra` (bare) | `uniterra` | `bin/uniterra:86` |
| CLI `uniterra desktop` | `uniterra desktop [args...]` | `bin/uniterra:85` |
| CLI `uniterra <word>` (default) | `uniterra <first word> [args...]`, e.g. `uniterra plugin --profile uniterra add <pkg>` | `bin/uniterra:87` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | self is a symlink | the installation root becomes the link target's tree, so that tree's `scripts/install-uniterra.mjs` runs and that tree's manifest is what syncs | `while [ -L "$self" ]` with `self=$0` and `root=$(cd -P "${self%/*}/.." 2>/dev/null && pwd -P)` (`bin/uniterra:50`, `bin/uniterra:51`, `bin/uniterra:58`) | `bin/uniterra:51` | `/usr/local/bin/uniterra` is a symlink to `/opt/uniterra/bin/uniterra` → the run syncs `/opt/uniterra`, not `/usr/local` | the loop follows one hop per iteration and has no cycle guard: a link that resolves back to itself hangs the command |
| `B02` | refusal: no installation root | stderr `uniterra: cannot locate the installation root of $self`, exit `1`; nothing is synced and no profile starts | `if [ -z "$root" ]; then` after `root=$(cd -P "${self%/*}/.." 2>/dev/null && pwd -P)` (`bin/uniterra:58`, `bin/uniterra:59`) | `bin/uniterra:59` | `cd bin && sh uniterra` — `$0` carries no `/`, so `${self%/*}` stays `uniterra` and `cd -P uniterra/..` fails | also the dangling-link case: `readlink` yields a target whose parent directory does not exist |
| `B03` | bundled sync on every path | this product's home (`$DSH_HOME`, else `$HOME/.uniterra`, declared at `bin/uniterra:45`) is created or reconciled from `manifests/bundled.json` before anything boots — including for `uniterra plugin …` and `uniterra --help` | no predicate: `node "$root/scripts/install-uniterra.mjs"` (`bin/uniterra:68`) is unconditional and the `case` (`bin/uniterra:84`) is the last statement, so every invocation pays it | `bin/uniterra:68` | `uniterra desktop` on a fresh machine seeds `~/.uniterra/profiles/{uniterra,desktop}` before the launcher starts | cross: `scripts/install-uniterra.mjs` owns every write and resolves `$DSH_HOME`; the order is enforced at `scripts/check-shell-handover.mjs:912` |
| `B04` | refusal: installer failed | stderr `uniterra: installer failed (exit $status); no profile was started`; the shell exits with the installer's own status and never execs the launcher | `if [ "$status" -ne 0 ]; then` with `node "$root/scripts/install-uniterra.mjs" \|\| status=$?` and `status=0` (`bin/uniterra:67`, `bin/uniterra:68`, `bin/uniterra:69`) | `bin/uniterra:69` | `node` not on `PATH` → `status` is `127` → the refusal, and the caller sees exit `127` | the exit code is the installer's, not `1`, so a caller can tell the failure classes apart by it |
| `B05` | `desktop` verb | `exec dsh --profile uniterra desktop …`: the process is replaced and the caller's words, `desktop` included, become the `uniterra` profile's first inner argument | `desktop) exec dsh --profile "$profile" "$@"` with `profile=uniterra` (`bin/uniterra:41`, `bin/uniterra:85`) | `bin/uniterra:85` | `uniterra desktop --port 8080` → `dsh --profile uniterra desktop --port 8080` | cross: `vendor/dsh-harness/apps/cli` owns the passthrough (`vendor/dsh-harness/apps/cli/src/args.ts:206` leaves a `-`-leading first word alone), and `desktop` is not the `profiles/desktop` profile |
| `B06` | bare | `exec dsh --profile uniterra` with no inner words | `'') exec dsh --profile "$profile"` (`bin/uniterra:86`), the arm reached when `${1:-}` (`bin/uniterra:84`) is unset or empty | `bin/uniterra:86` | `uniterra` → `dsh --profile uniterra` | the unset and empty cases are one arm because of `${1:-}` |
| `B07` | default: any other first word | the whole argv reaches the launcher unchanged and the shell selects no profile: `uniterra plugin --profile uniterra add <pkg>` stays plugin management, and a bare word becomes a profile name at the launcher | `*) exec dsh "$@"` (`bin/uniterra:87`), the arm taken when the first word is neither `desktop` nor empty | `bin/uniterra:87` | `uniterra extra` → `dsh extra` → the launcher rewrites it to `--profile extra` and refuses the missing profile | default path; cross: `vendor/dsh-harness/apps/cli` owns the shorthand (`vendor/dsh-harness/apps/cli/src/args.ts:206-208`), the unknown-profile refusal (`vendor/dsh-harness/packages/boot/app-boot/src/profile.ts:735`), and the reserved `desktop` profile (`vendor/dsh-harness/apps/cli/src/args.ts:84`) |
| `B08` | home declaration | an explicit `$DSH_HOME` is used as given, otherwise the run uses `$HOME/.uniterra`; the value is exported, so the installer's child and the launcher's boot resolve the same directory and every write of the run lands there — the two profiles, their packages, sessions, credentials and the desktop build record — instead of in `~/.dsh` | `DSH_HOME=${DSH_HOME:-$HOME/.uniterra}` then `export DSH_HOME` (`bin/uniterra:45`, `bin/uniterra:46`) | `bin/uniterra:45` | `DSH_HOME=/tmp/h ./bin/uniterra` installs and boots under `/tmp/h`; a bare `./bin/uniterra` uses `~/.uniterra` | `~/.dsh` is the home an independently installed dsh owns; `scripts/check-shell-handover.mjs` refuses a shell that declares no home, declares `~/.dsh`, omits the export, or exports it after the sync |
| `B09` | environment prefix | when `$DSH_HOME/runtime/bin/node` is executable, `$DSH_HOME/runtime/bin` becomes the first entry of `PATH` and is exported, so the booted launcher and every child it starts run on the environment's node; when it is not, `PATH` is left exactly as the machine gave it | `if [ -x "$DSH_HOME/runtime/bin/node" ]; then` | `bin/uniterra:77` | the second start on a home whose `runtime/record.json` names a provisioned node; the first start on a fresh home takes the absent arm | the shell judges nothing else: it does not read `record.json`, compare a version or name a piece (`README.md` of the runtime bundle owns the layout); `scripts/check-shell-handover.mjs` enforces shape, value, guard and order (`environment-prefix`, `environment-prefix-order`) and `scripts/check-runtime-environment.mjs` enforces that `runtime/bin` appears exactly twice (`layout-shell`) |

Excluded conditionals, with the reason each earns no row (all sites opened):

- `bin/uniterra:39` — `set -u` cannot fire on the public surface: `$1` is read as `${1:-}` (`bin/uniterra:84`), and `profile` (`bin/uniterra:41`), `self` (`bin/uniterra:50`), `root` (`bin/uniterra:58`), `status` (`bin/uniterra:67`) and `target` (`bin/uniterra:52`) are all assigned before use. A defensive setting, not an observable branch.
- `bin/uniterra:53-56` — the two `case` arms, `/*) self=$target ;;` (`bin/uniterra:54`) and `*) self=${self%/*}/$target ;;` (`bin/uniterra:55`), both continue the same symlink walk, and `cd -P` at `bin/uniterra:58` canonicalises the result, so which arm ran is not observable. Folded into `B01`.
- `bin/uniterra:58` — the `2>/dev/null` and the `&&` only keep `cd -P`'s diagnostic suppressed and `pwd -P` from running after a failed `cd`; the observable outcome is `B02`.
- `bin/uniterra:84-88` — `esac` and the `*` glob are syntax and the default arm is `B07`; there is no separate decision.
- `bin/uniterra:80` — the `fi` that closes the environment block is syntax; the guarded arm is `B09`.
- The two `runtime/bin` strings in the block are not two decisions: one is the `-x` test (`bin/uniterra:77`) and the other the PATH entry it guards (`bin/uniterra:78`). They are one branch, `B09`, and the two gates above refuse a third copy.
- The `exec` failure path has no predicate and therefore no row: with no `dsh` on `PATH` the shell dies inside `exec` without its own refusal line. Recorded under Invariants as an absent guard rather than documented as a branch the code selects.

## Selection paths

One graph, because the three invocation forms are arms of the same `case` (`bin/uniterra:84`) and pass the same prefix; splitting would draw that prefix three times for no predicate of its own. `B03` sits on the shared path rather than at a terminal because no predicate selects it — its row is its unconditionality; `B09` sits between the sync and the `case` because the prefix is made after the installer wrote the environment and before the handover reads `PATH`.

```mermaid
flowchart TD
  E1(["uniterra"])
  E2(["uniterra desktop ..."])
  E3(["uniterra other word ..."])
  P1{"-L $self<br/>bin/uniterra:51"}
  B01["B01 symlink followed: the target tree's installer runs"]
  P2{"-z $root<br/>bin/uniterra:59"}
  B02["B02 refusal: cannot locate the installation root"]
  B03["B03 bundled sync on every path"]
  P3{"$status -ne 0<br/>bin/uniterra:69"}
  B04["B04 refusal: installer failed, no profile started"]
  P4{"case $1 in desktop)<br/>bin/uniterra:85"}
  P5{"first word unset or empty<br/>bin/uniterra:84"}
  P7{"-x $DSH_HOME/runtime/bin/node<br/>bin/uniterra:77"}
  B05["B05 exec dsh --profile uniterra desktop ..."]
  B06["B06 exec dsh --profile uniterra"]
  B07["B07 default: exec dsh, argv unchanged"]
  B09["B09 environment first on PATH, then hand over"]
  E1 --> P1
  E2 --> P1
  E3 --> P1
  P1 -- "yes" --> B01
  B01 -- "next hop" --> P1
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P6{"DSH_HOME set?<br/>bin/uniterra:45"}
  B08["B08 home: $DSH_HOME, else $HOME/.uniterra"]
  P2 -- "no" --> P6
  P6 -- "explicit" --> B08
  P6 -- "unset" --> B08
  B08 --> B03
  B03 --> P3
  P3 -- "yes" --> B04
  P3 -- "no" --> P7
  P7 -- "yes" --> B09
  P7 -- "no" --> P4
  B09 --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> B07
```

## Invariants and traps

- The home belongs to this product, not to a dsh the user installed: `DSH_HOME=${DSH_HOME:-$HOME/.uniterra}` then `export DSH_HOME` (`bin/uniterra:45`, `bin/uniterra:46`), ahead of the sync (`bin/uniterra:68`). `dsh` resolves `$DSH_HOME` first, so an unexported or absent declaration sends both the installer and the boot to `~/.dsh` — another installation's profiles, packages, sessions and credentials — while the shell still looks correct. Enforced as `home-isolation` at `scripts/check-shell-handover.mjs:124`.
- The sync precedes the handover on every path: `node "$root/scripts/install-uniterra.mjs"` (`bin/uniterra:68`) is the second-to-last statement and the `case` (`bin/uniterra:84`) is last, so a handover moved above the sync would never run it. Enforced at `scripts/check-shell-handover.mjs:912`, with one handover per execution path at `scripts/check-shell-handover.mjs:1054`.
- The handover must be an `exec` (`bin/uniterra:85-87`): stdin, signals and the exit code belong to the booted process, and the shell must not survive to print anything after it. Enforced at `scripts/check-shell-handover.mjs:792`.
- The only profile the shell can name is `uniterra` (`profile=uniterra` at `bin/uniterra:41`, used at `bin/uniterra:85-86`); `profiles/desktop` is never selected by the shell — `desktop` is a verb that boots `uniterra` and is passed through. The checker resolves the name against `profiles/*` at `scripts/check-shell-handover.mjs:353`, so renaming the profile breaks the gate as well as the boot.
- The `desktop` arm re-passes `"$@"` and so re-includes the verb (`bin/uniterra:85`): dropping `"$@"` boots the profile with no inner word and is caught by the F5 flow's negative control (`testing/flows/F5.md:220`).
- `exec` has no `command -v dsh` guard (`bin/uniterra:85-87`): with `dsh` off `PATH` the shell exits non-zero from the failed `exec` and never prints its own refusal line — no launcher-presence guard exists, not enforced.
- `node` is whatever `PATH` resolves, not the repository's pin (`bin/uniterra:68`; `.nvmrc:1` is `24.21.0`, engines `>=24.9.0` at `package.json:12`). A wrong `node` first on `PATH` is what the installer runs, and its failure surfaces as `B04` carrying that exit code.
- `set -u` together with `${1:-}` (`bin/uniterra:39`, `bin/uniterra:84`): a bare `uniterra` must not abort on an unset `$1`; replacing `${1:-}` with `$1` turns the default invocation into an unset-variable exit. `$HOME` (`bin/uniterra:45`) is the one variable the shell cannot invent: with it unset, the run aborts on the shell's own diagnostic before any write, which is the honest ending for a machine with no home directory.
- The environment is the home's, not the machine's, after the first start: the guarded block (`bin/uniterra:77-80`) puts `$DSH_HOME/runtime/bin` first on `PATH` and exports it, so the launcher and every child get the environment's node and package manager. The environment bundle owns the layout and the record; the shell repeats one literal (`runtime/bin`) and learns nothing else — no version, no digest, no piece. `scripts/check-shell-handover.mjs` (rule `environment-prefix`) and `scripts/check-runtime-environment.mjs` (rule `layout-shell`) refuse a prefix that is unguarded, derived from another directory, second, or formed before the sync. Not enforced by any test beyond those two gates.
- A symlink cycle is not detected (`bin/uniterra:51-57`): the `while [ -L "$self" ]` loop has no visited set, so a link that resolves back to itself hangs rather than reaching `B02`.

## Verify

```
sh -n bin/uniterra
node scripts/check-shell-handover.mjs
node testing/bench/run.mjs testing/bench/samples/desktop-verb-without-checkout.json
```

The bench sample with `launch: 'shell'` spawns `bin/uniterra` against a scratch `DSH_HOME` (`testing/bench/README.md:54`), so the entry's own sync and handover are what runs — the same route a user takes.

## Nested package roots

None — `bin/` holds one file; no deeper unit owns an entry point.

## Provenance

- generated: `9bd074d5b6281d66df23e4f9a46309372e469af3` @ `2026-12-02`
- re-check: at the home-isolation change (2026-12-02) — `B03` reworded, `B08` added, every `bin/uniterra:` citation re-mapped by hunk, and the observation recorded: an isolated home (`$HOME/.uniterra`) is seeded and installed on a first start while `~/.dsh` keeps its three profile manifests at their pre-change checksums.
- re-check: at the isolated-dependency-environment change (2026-12-02, committed in `9bd074d5`) — `B09` added; every `bin/uniterra:` citation re-mapped from `git diff -U0`'s hunks (74 → 88 lines); the excluded paragraph's stale shorthand citations for the assignments corrected to the lines they name; `B09` verified against its guard, its one PATH entry and both gates (`node scripts/check-shell-handover.mjs`, `node scripts/check-runtime-environment.mjs`, both exit 0).
- by: `pdd-study` round `1`
<!-- study:end -->
