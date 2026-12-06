/**
 * What an uninstall says, and what a purge refuses to do without.
 *
 * An uninstall that ends by saying "removed" while leaving several gigabytes in
 * hidden directories is the same silent charge this feature exists to end; a
 * purge that deletes them without asking is worse. Both halves are asserted here.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import {
  PURGE_WORD,
  purgeListingOf,
  purgePathsOf,
  purgeRefusalLinesOf,
  purgeVerdictOf,
  residualLinesOf,
  tooDangerousToRemove,
} from './uninstall.mjs';

const scratch = mkdtempSync(join(tmpdir(), 'uniterra-uninstall-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

describe('the residual list', () => {
  it('names every remaining path with its size and what it is', () => {
    const lines = residualLinesOf(
      [
        {
          id: 'home',
          path: '/u/.uniterra',
          bytes: 1.4 * 1024 ** 3,
          description: 'your conversations, settings and credentials',
        },
        {
          id: 'source-root',
          path: '/u/.local/share/uniterra/source',
          bytes: 5.5 * 1024 ** 3,
          description: 'the source this was built from',
        },
      ],
      '/u/.uniterra',
    );
    const text = lines.join('\n');
    assert.match(text, /1\.4 GB/u);
    assert.match(text, /5\.5 GB/u);
    assert.match(text, /conversations, settings and credentials/u);
    assert.match(text, /source this was built from/u);
    assert.match(text, /uninstall --purge/u);
  });

  it('says nothing is left rather than printing an empty table', () => {
    const lines = residualLinesOf([], '/u/.uniterra');
    assert.equal(lines.length, 1);
    assert.match(lines[0], /nothing is left on disk/u);
  });
});

describe('the purge listing', () => {
  it('lists every path and its size, and how to confirm', () => {
    const lines = purgeListingOf([
      {
        id: 'home',
        path: '/u/.uniterra',
        bytes: 1024 ** 3,
        description: 'your conversations, settings and credentials — not recoverable',
      },
    ]);
    const text = lines.join('\n');
    assert.match(text, /1\.0 GB/u);
    assert.match(text, /not recoverable/u);
    assert.match(text, new RegExp(PURGE_WORD, 'u'));
  });

  it('says nothing would be deleted when there is nothing left', () => {
    assert.deepEqual(purgeListingOf([]), ['Nothing would be deleted.']);
  });
});

describe('who may purge', () => {
  it('refuses an unconfirmed purge in a terminal', () => {
    assert.deepEqual(purgeVerdictOf({ terminal: true, confirmedFlag: false, answer: '' }), {
      proceed: false,
      reason: 'cancelled',
    });
  });

  it('refuses a wrong word', () => {
    assert.deepEqual(purgeVerdictOf({ terminal: true, confirmedFlag: false, answer: 'delete' }), {
      proceed: false,
      reason: 'cancelled',
    });
  });

  it('proceeds on the exact word', () => {
    assert.deepEqual(
      purgeVerdictOf({ terminal: true, confirmedFlag: false, answer: `${PURGE_WORD}\n` }),
      { proceed: true },
    );
  });

  it('refuses with no terminal and no explicit flag', () => {
    assert.deepEqual(purgeVerdictOf({ terminal: false, confirmedFlag: false }), {
      proceed: false,
      reason: 'needs-confirmation',
    });
  });

  it('proceeds with the explicit non-interactive flag', () => {
    assert.deepEqual(purgeVerdictOf({ terminal: false, confirmedFlag: true }), { proceed: true });
  });

  it('says nothing was deleted when it was cancelled', () => {
    const lines = purgeRefusalLinesOf('cancelled', ['This will delete 1.0 GB:']);
    assert.match(lines[0], /Nothing was deleted/u);
    assert.match(lines[0], /still registered/u);
  });

  it('names the two ways forward when no terminal can ask', () => {
    const lines = purgeRefusalLinesOf('needs-confirmation', ['This will delete 1.0 GB:']);
    assert.match(lines.join('\n'), /needs a confirmation/u);
    assert.match(lines.join('\n'), /non-interactive flag/u);
  });

  it('says nothing was deleted when no terminal could ask', () => {
    // The requirement is that a refused purge says it deleted nothing, in both
    // arms: a person who is told only "this needs confirmation" cannot tell
    // whether anything happened.
    const lines = purgeRefusalLinesOf('needs-confirmation', ['This will delete 1.0 GB:']);
    assert.match(lines.join('\n'), /Nothing was deleted/u);
    assert.match(lines.join('\n'), /still registered/u);
  });

  it('says nothing was deleted in every refusal arm', () => {
    for (const reason of ['cancelled', 'needs-confirmation']) {
      const text = purgeRefusalLinesOf(reason, ['This will delete 1.0 GB:']).join('\n');
      assert.match(text, /Nothing was deleted/u, reason);
    }
  });
});

describe('where a purge looks', () => {
  it('uses the delivery record when there is one', () => {
    const paths = purgePathsOf({
      home: '/u/.uniterra',
      delivery: { root: '/u/.local/share/uniterra/source' },
      defaultSourceRoot: '/elsewhere',
    });
    assert.deepEqual(
      paths.map((path) => path.path),
      ['/u/.uniterra', '/u/.local/share/uniterra/source'],
    );
    assert.equal(
      paths.every((path) => path.fromRecord),
      true,
    );
  });

  it('marks a guess as a guess when the record cannot be read', () => {
    // The old behaviour silently fell back to a computed root, which is how a
    // purge left gigabytes behind. The fallback still happens, but the caller
    // can see that it is not proven.
    const paths = purgePathsOf({
      home: '/u/.uniterra',
      delivery: undefined,
      defaultSourceRoot: '/u/.local/share/uniterra/source',
    });
    assert.equal(paths[1].fromRecord, false);
  });

  it('refuses the filesystem root and the user home', () => {
    assert.equal(tooDangerousToRemove('/', '/u'), true);
    assert.equal(tooDangerousToRemove('/u', '/u'), true);
  });

  it('allows a product path', () => {
    assert.equal(tooDangerousToRemove('/u/.uniterra', '/u'), false);
  });
});

describe('measuring what is left', () => {
  it('measures a real directory rather than trusting a record', async () => {
    const { measure } = await import('./walk.mjs');
    const dir = join(scratch, 'left-behind');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'a.bin'), 'x'.repeat(2048));
    assert.equal(measure(dir).bytes, 2048);
  });
});

describe('an uninstall on a machine with no application', () => {
  it('does not fail when there is no applications directory at all', async () => {
    // The residual listing is printed after the legacy-bundle sweep, so a sweep
    // that throws takes the whole listing with it — and the machines that hit
    // that are the ones that never had an application installed.
    const { removeLegacyApplications } = await import('../../packages/uniterra/src/install-app.js');
    const { mkdtempSync: temp, rmSync: remove } = process.getBuiltinModule('node:fs');
    const { tmpdir: tmp } = process.getBuiltinModule('node:os');
    const empty = temp(join(tmp(), 'uniterra-no-app-'));
    try {
      assert.doesNotThrow(() => removeLegacyApplications());
      assert.doesNotThrow(() => removeLegacyApplications({}));
      assert.doesNotThrow(() => removeLegacyApplications({ base: empty }));
      assert.deepEqual(removeLegacyApplications({ base: empty }), []);
    } finally {
      remove(empty, { recursive: true, force: true });
    }
  });
});
