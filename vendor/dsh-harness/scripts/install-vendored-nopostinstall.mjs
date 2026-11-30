#!/usr/bin/env node
/**
 * Replacement for upstream's `postinstall` (`scripts/install-lefthook.mjs`).
 *
 * Upstream's installer writes Git config into the repository it runs in
 * (`extensions.worktreeConfig`, `core.hooksPath`, worktree-level
 * `core.hooksPath`) so its lefthook hooks run on every commit. This vendored
 * copy lives INSIDE the uniterra worktree, so that installer would reconfigure
 * OUR repository's Git hooks and merge drivers. This no-op keeps
 * `pnpm install` honest in the vendored tree and never touches the parent
 * repository.
 *
 * Recorded as a local divergence in vendor/dsh-harness/VENDOR.md. Restore the
 * upstream script if this tree is ever extracted to a standalone clone.
 */
console.log(
  '[postinstall] vendor/dsh-harness: postinstall no-op (upstream lefthook install skipped)',
);
