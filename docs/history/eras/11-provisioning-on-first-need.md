# E11 — provisioning moves from mount to first need

- **date**: 2026-12-02
- **before**: provisioning began as soon as the runtime bundle's row mounted, so a start refused later still paid
  the download, kept printing runtime lines after its own refusal, and the bench's last diagnostic line became a
  runtime line
- **after**: provisioning begins on first need — a consumer awaiting `ready`, or the launcher's `appReady` — so a
  refused start never provisions; a host that supplies no readiness signal provisions at mount, as before
- **driven by**: `D037`
- **evidence**: `AMENDMENTS.md:39-53` (A3), `RUN.md:78-98`
- **cost accepted**: none stated as a cost — the one limit recorded is that "a host that supplies no readiness
  signal provisions at mount, as before" (`AMENDMENTS.md:50-51`), which preserves an existing behaviour
- **source plan**: `.plan/02-12-2026/isolated-dependency-environment` — deleted; resolves at `d1f60347`

## Why this is its own era

E10 decided *what the application runs on* (ownership); A3 decided *when the environment is made* (trigger). A3
arrived as its own dated ruling after the flow model measured the eager start, with its own measured cost; merging
it into E10 would hide that reversal inside the ownership phase. The date is the plan's own, not rounded.

## Decisions

### D037 — the environment is made on first need, not when the row mounts

- **date**: 2026-12-02
- **subject**: `provisioning-on-first-need`
- **status**: accepted
- **decided**: `ready` is a lazy getter in `packages/uniterra-runtime/src/index.js`; the one `ensure` call starts
  when a consumer first awaits `ready` (the desktop verb, before it builds) or when the launcher commits
  `appReady`, so a refused start never provisions; a host that supplies no readiness signal provisions at mount.
- **rejected**: starting provisioning as a promise at mount (T01's design sentence) — lost because the runtime
  bundle spent a 56 MB download on a start that refused later, printed its lines after the refusal, and the last
  diagnostic line the terminal read was a runtime line.
- **because**: "at order 25 had already started provisioning at mount, so the same start spent a 56 MB download,
  kept printing `uniterra-runtime:` lines after the refusal, and the bench's `failure.message` — the last
  diagnostic line — became a runtime line rather than the refusal." — `AMENDMENTS.md:42-45`
- **conflict**: `tasks/T01-environment-bundle.md:54` said the plugin should "start provisioning as a promise" at
  mount; A3 changed the trigger to first need (`AMENDMENTS.md:39-53`). A3 records the supersession itself ("this
  supersedes that sentence", `AMENDMENTS.md:51-52`), so this is a closed supersession, not an open dispute. The
  older claim is an unnumbered design sentence, so no `D` row collapses; it is cited here.
- **source**: `AMENDMENTS.md:48-53` (A3)
- **commit**: `d1f60347`
- **eras**: E11
