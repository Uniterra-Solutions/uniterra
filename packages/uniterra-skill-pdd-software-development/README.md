# uniterra-skill-pdd-software-development

The PDD (proposition-driven development) skill set as an Uniterra bundle. The bundle carries no
behaviour of its own: it exists so that `manifests/bundled.json` can list the skill set as a bundled
member and every profile that loads it gets the thirteen skills.

## What it registers

`dsh/cordis.patch.yml` inserts one loader row named `uniterra-skill-pdd-software-development`. Its
plugin (`dsh/index.js`, the package's `main`) registers a skill provider on `ctx.skills` that exposes
the thirteen directories under `dsh-skills/` as `pdd-<name>`:

`pdd-antiformalism`, `pdd-archive`, `pdd-brainstorm`, `pdd-decompose`, `pdd-explain`,
`pdd-implement`, `pdd-perf-optimize`, `pdd-plan`, `pdd-report`, `pdd-reproduce`, `pdd-review`,
`pdd-study`, `pdd-visualize`.

The provider registers at `BUNDLED_SKILL_RANK` (600), so a skill of the same name placed by the user
under `<DSH_HOME>/skills` (rank 400) wins; the bundle never removes that override path.

## Where the content comes from

`dsh-skills/` is a verbatim copy of the generated dsh mirror in
`pdd-software-development@1.17.0` (`dsh-skills/` in that package, itself generated from its `skills/`
tree). It is copied rather than referenced because a bundle has to install on its own: the profile
loader resolves this package from the dsh installation, and a submodule or a path outside the package
would not survive that install.

Two deliberate differences from the copied original, and no others:

- the skill provider is labelled `uniterra-skill-pdd-software-development` (the package's name)
  instead of `pdd`, so mounting the standalone plugin beside this bundle shadows a duplicate skill
  name instead of throwing a duplicate-provider error;
- the cordis plugin name is this package's name, so a loader diagnostic names the bundle.

To refresh the skills, copy that package's `dsh-skills/` over this one and bump this package's
`version` to the version copied from.

## How the profile loads it

A profile names this package in `dsh.profile.bundles` (generated from `manifests/bundled.json`).
The loader resolves the package, reads `dsh.bundle.patch` from its `package.json` and applies the
patch's rows — see `vendor/dsh-harness/packages/boot/app-boot/src/profile.ts`
(`resolveBundleDir`, `bundlePatchFiles`, `bundlePatchPaths`) and
`vendor/dsh-harness/packages/skill/skill/src/index.ts` (`registerProvider`).
