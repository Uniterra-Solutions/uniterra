/**
 * The environment a child process the product starts receives.
 *
 * This is the only module in the bundle that reads `process.env`. It takes the
 * ambient environment, removes the machine's overrides, puts the environment's
 * bin directory first on PATH, sets the environment's package store and cache,
 * and merges the caller's own additions last. Every child the product's
 * bundles start runs with this object (`REQ-F-F2-2`), and nothing outside the
 * bundle assembles one of its own (`REQ-A-C-1`).
 *
 * The machine's directories stay on PATH behind the environment's (`PRD.md`
 * §7 D8): the build needs the machine's version-control client and compiler,
 * and hiding them would turn a named `machine-tool-missing` failure into an
 * unnamed one. What is removed is not a directory but a setting — every one
 * below would change which node, which package manager or which module a child
 * resolves, and the environment's own value replaces it.
 */

import { delimiter } from 'node:path';
import { binDir, cacheDir, storeDir } from './pin.js';

/**
 * The ambient variables removed before a child runs, each with what it breaks
 * when it is inherited. A pattern, not a fixed list, for the package manager:
 * npm and pnpm read their whole configuration from these variables, so a
 * machine setting the product has never heard of must go too.
 */
const SCRUBBED = [
  {
    // A process that sees one of these believes it is Electron.
    // `ELECTRON_RUN_AS_NODE=1` makes the packaged application run as plain
    // Node and refuse to open — the first installation of 2026-12-02 ended
    // with exit 9 this way; the others make an Electron process log, attach or
    // report itself differently from the application the product launches.
    pattern: /^ELECTRON_/i,
    breaks: 'a process that believes it is Electron',
  },
  {
    // The machine's loader flags (`--require`, `--import`, `--loader`) would be
    // injected into every node process the build and the launch start.
    pattern: /^NODE_OPTIONS$/,
    breaks: 'an injected loader option or an intercepted module',
  },
  {
    // The machine's module path would resolve a package from outside the home
    // before the profile's own copy.
    pattern: /^NODE_PATH$/,
    breaks: 'a module resolved from a machine directory',
  },
  {
    // Both spellings of every npm/pnpm configuration variable: an inherited
    // cache, store, prefix, registry, node linker or user/global config file
    // would redirect resolution away from the home (`REQ-F-F3-2`).
    pattern: /^(?:npm|pnpm)_config_/i,
    breaks: 'a package manager redirected to a machine cache, store, prefix or registry',
  },
  {
    // pnpm's global bin directory and corepack's package-manager cache: either
    // one would put a package manager the machine installed on the child's path.
    pattern: /^PNPM_HOME$/,
    breaks: "a globally installed package manager on the child's path",
  },
  {
    pattern: /^COREPACK_HOME$/,
    breaks: "a machine package manager's download cache on the child's path",
  },
];

/**
 * Build the environment one child process runs with.
 * @param home - the product home.
 * @param extra - the caller's own additions, merged last: a supplied fact
 *   (the packaged application's own package-manager environment), not the
 *   ambient environment.
 * @returns the complete environment, every value a string.
 */
export function environment(home, extra) {
  const next = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (SCRUBBED.some((entry) => entry.pattern.test(name))) continue;
    next[name] = value;
  }
  const ambientPath = next.PATH;
  next.PATH =
    ambientPath === undefined ? binDir(home) : `${binDir(home)}${delimiter}${ambientPath}`;
  // The environment's own store and cache, in both spellings: npm's
  // configuration is case-sensitive in the environment, pnpm reads the
  // lower-case form.
  next.npm_config_store_dir = storeDir(home);
  next.NPM_CONFIG_STORE_DIR = storeDir(home);
  next.npm_config_cache = cacheDir(home);
  next.NPM_CONFIG_CACHE = cacheDir(home);
  return { ...next, ...extra };
}
