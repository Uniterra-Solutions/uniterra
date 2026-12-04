/**
 * The disposable machine one sample is taken on.
 *
 * A sample gets its own directory under the operating system's temporary
 * directory, holding a Harness home (`<root>/home`) and a user home
 * (`<root>/user-home`) the boot is told to use as `HOME`. Nothing is written
 * into the repository, and no real home is read or touched: the launcher is told
 * where its home is, the boot's `HOME` is the scratch user home (so the desktop
 * application the verb installs lands there), and the directory is removed when
 * the sample is done with it.
 *
 * The removal is guarded: a path that is not a bench scratch directory directly
 * under the temporary directory is never deleted, even if it arrived here by a
 * caller's mistake.
 */

import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fault } from './fault.mjs';

/** Every scratch directory starts with this, so the guard can recognise its own. */
const scratchPrefix = 'uniterra-bench-';

/**
 * Create one disposable machine.
 * @param sampleId - the sample's id, carried only for diagnostics.
 * @returns {{ root: string, home: string, userHome: string, sampleId: string, discard: (options?: { keep?: boolean }) => boolean }}
 *   the machine's directory, its Harness home, the boot's user home, and the one
 *   way to remove it (`discard` returns whether the directory was removed).
 */
export function createScratch(sampleId) {
  const root = join(tmpdir(), scratchPrefix + String(process.pid) + '-' + randomUUID().slice(0, 8));
  const home = join(root, 'home');
  const userHome = join(root, 'user-home');
  mkdirSync(home, { recursive: true });
  mkdirSync(userHome, { recursive: true });
  return {
    sampleId,
    root,
    home,
    userHome,
    discard({ keep = false } = {}) {
      if (keep) return false;
      const temporaryRoot = tmpdir() + sep;
      if (!root.startsWith(temporaryRoot) || !basename(root).startsWith(scratchPrefix)) {
        throw fault('scratch-outside-temporary-directory', 'refusing to remove a directory that is not a bench scratch directory: ' + root, {
          temporaryRoot,
        });
      }
      // A boot the bench just killed can still be flushing a log or a link when
      // the sample is discarded; the retries let that write finish instead of
      // failing the whole model on ENOTEMPTY. The guard above still decides what
      // may be removed.
      rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      return true;
    },
  };
}

/**
 * Refuse a home that is not this machine's: the launcher is pointed at it by
 * environment variable, so one wrong value would sample the wrong machine.
 * @param scratchRoot - the machine's root directory.
 * @param home - the home the caller is about to use.
 */
export function assertInsideScratch(scratchRoot, home) {
  if (home !== scratchRoot && !home.startsWith(scratchRoot + sep)) {
    throw fault('home-outside-scratch', 'the Harness home is not inside this sample\'s scratch directory: ' + home, {
      scratchRoot,
    });
  }
}
