/**
 * The completion record the remote entry leaves in a tree it downloaded and
 * built, and its adoption as the home's desktop build.
 *
 * `bootstrap/main.js` writes `.uniterra-source.json` beside the tree only after
 * the tree's one build entry (`scripts/build-vendored-dsh.mjs`) returned zero —
 * the same entry the desktop verb would run — so the record is completion proof
 * for the tree. An extracted archive carries no Git, so a rebuild of it cannot
 * be stamped; the record is what lets the verb use the build the delivery
 * already made instead of failing on `git rev-parse`.
 *
 * A checkout has no such record (`--from` never writes one), and `.git` is the
 * checkout's own authority, so a record found there is ignored.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readBuildRecord, writeBuildRecord } from './build-state.js';

/** The completion record the remote entry leaves in a tree it built. */
export const DELIVERY_RECORD = '.uniterra-source.json';

/**
 * Read the delivery record of a tree, when it is a delivered tree.
 * @param {string} root - the tree.
 * @returns {{version: string, installedAt: string, commit?: string} | undefined} the record, or undefined for a checkout or an unusable record.
 */
export function deliveryBuildOf(root) {
  if (existsSync(join(root, '.git'))) return undefined;
  try {
    const record = JSON.parse(readFileSync(join(root, DELIVERY_RECORD), 'utf8'));
    if (record === null || typeof record !== 'object' || Array.isArray(record)) return undefined;
    const { version, installedAt, commit } = record;
    if (typeof version !== 'string' || version === '') return undefined;
    if (typeof installedAt !== 'string' || installedAt === '') return undefined;
    return {
      version,
      installedAt,
      ...(typeof commit === 'string' && commit !== '' ? { commit } : {}),
    };
  } catch {
    return undefined;
  }
}

/**
 * Adopt the build the remote entry completed, when this tree carries its record
 * and the application is on disk: write the home's completion record so the
 * build decision sees a finished build. A record this checkout already owns is
 * left untouched, so a repeated desktop does not rewrite it.
 * @param {{repository: {root: string, buildEntry: string, artifacts: string[]}, recordPath: string}} options - the tree and the home record.
 * @returns {boolean} whether a delivered build is now recorded for this tree.
 */
export function adoptDeliveryBuild({ repository, recordPath }) {
  const delivery = deliveryBuildOf(repository.root);
  if (delivery === undefined) return false;
  if (!repository.artifacts.every((artifact) => existsSync(artifact))) return false;
  const current = readBuildRecord(recordPath);
  if (current.kind === 'ok' && current.record.repository === repository.root) return true;
  try {
    writeBuildRecord(recordPath, {
      repository: repository.root,
      entry: repository.buildEntry,
      completedAt: delivery.installedAt,
    });
  } catch {
    // The record could not be written; the caller's build path reports its own
    // failure (or rebuilds) rather than pretending the build was adopted.
    return false;
  }
  return true;
}
