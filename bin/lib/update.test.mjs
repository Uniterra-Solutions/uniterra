/**
 * The update command's decisions: the refusal order, the home sync, and the
 * application replacement that a recorded publication adds.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { retentionMayRun, updateProduct } from './update.mjs';

/**
 * An update with every effect recorded.
 * @param overrides - the effects a case replaces.
 * @returns the options, the call log and the printed lines.
 */
function fixture(overrides = {}) {
  const calls = [];
  const lines = [];
  const options = {
    home: '/home',
    root: '/root',
    version: '1.0.0',
    runningApplication: () => false,
    installedAppPath: () => '/Applications/uniterra.app',
    readGateway: async () => ({ kind: 'absent' }),
    prepareHome: () => {
      calls.push('prepare');
      return 0;
    },
    stopGateway: async () => {
      calls.push('stop');
    },
    startGateway: async (settings) => {
      calls.push(`start:${settings.host}:${String(settings.port)}`);
    },
    readAppRecord: () => ({ kind: 'absent' }),
    appRecordPath: () => '/home/uniterra/desktop-app.json',
    refreshApplication: () => {
      calls.push('refresh');
      return 0;
    },
    stdout: (line) => lines.push(line),
    ...overrides,
  };
  return { options, calls, lines };
}

test('an update refuses before reading the gateway while the application runs', async () => {
  const { options, calls } = fixture({ runningApplication: () => true });
  await assert.rejects(
    () => updateProduct(options),
    (error) => error.code === 'app-running',
  );
  assert.deepEqual(calls, []);
});

test('an update refuses an unverified gateway before the installer', async () => {
  const { options, calls } = fixture({
    readGateway: async () => ({ kind: 'unverified', detail: 'process 7 could not be asked' }),
  });
  await assert.rejects(
    () => updateProduct(options),
    (error) => error.code === 'gateway-unverified',
  );
  assert.deepEqual(calls, []);
});

test('an update with no recorded application only syncs the home', async () => {
  const { options, calls, lines } = fixture();
  const result = await updateProduct(options);
  assert.deepEqual(calls, ['prepare']);
  assert.equal(result.refreshed, false);
  // The first line is the disk statement an update owes the user before it
  // writes anything (REQ-F-F4-1).
  assert.deepEqual(lines, [
    'uniterra: this update replaces the current version in place.',
    'uniterra: uniterra is up to date with this delivery',
  ]);
});

test('an update restarts the gateway and then replaces a recorded application', async () => {
  const { options, calls, lines } = fixture({
    readGateway: async () => ({ kind: 'running', state: { origin: 'http://127.0.0.1:6123' } }),
    readAppRecord: () => ({ kind: 'ok' }),
  });
  const result = await updateProduct(options);
  assert.deepEqual(calls, ['stop', 'prepare', 'start:127.0.0.1:6123', 'refresh']);
  assert.equal(lines.at(-1), 'uniterra: uniterra is up to date with this delivery');
  assert.equal(lines[0], 'uniterra: this update replaces the current version in place.');
  assert.equal(result.refreshed, true);
  assert.deepEqual(lines, [
    'uniterra: this update replaces the current version in place.',
    'uniterra: gateway restarted at http://127.0.0.1:6123',
    'uniterra: the desktop application was replaced from this delivery',
    'uniterra: uniterra is up to date with this delivery',
  ]);
});

test('a recorded application is replaced without a gateway restart when none runs', async () => {
  const { options, calls } = fixture({ readAppRecord: () => ({ kind: 'ok' }) });
  const result = await updateProduct(options);
  assert.deepEqual(calls, ['prepare', 'refresh']);
  assert.equal(result.refreshed, true);
});

test('a failed application replacement is named after the home was synced', async () => {
  let refreshed = false;
  const { options, calls, lines } = fixture({
    readGateway: async () => ({ kind: 'running', state: { origin: 'http://127.0.0.1:6123' } }),
    readAppRecord: () => ({ kind: 'ok' }),
    refreshApplication: () => {
      refreshed = true;
      return 1;
    },
  });
  await assert.rejects(
    () => updateProduct(options),
    (error) => {
      assert.equal(error.code, 'app-update-failed');
      assert.match(error.message, /could not be replaced/u);
      assert.match(error.hint, /install --app/u);
      return true;
    },
  );
  assert.equal(refreshed, true);
  assert.deepEqual(calls, ['stop', 'prepare', 'start:127.0.0.1:6123']);
  assert.equal(
    lines.includes('uniterra: the desktop application was replaced from this delivery'),
    false,
  );
});

test('a sync failure stops before the gateway is restarted or the application touched', async () => {
  const { options, calls } = fixture({
    readGateway: async () => ({ kind: 'running', state: { origin: 'http://127.0.0.1:6123' } }),
    readAppRecord: () => ({ kind: 'ok' }),
    prepareHome: () => 2,
  });
  await assert.rejects(
    () => updateProduct(options),
    (error) => error.code === 'update-failed',
  );
  assert.deepEqual(calls, ['stop']);
});

// --- the retention gate (D4, REQ-F-F5-7) --------------------------------

test('the retention rule does not run when the newest start is an older version', () => {
  // The user updated but has not started the new version yet: whatever else is
  // true, this is not the moment to delete gigabytes.
  const verdict = retentionMayRun({
    launches: { current: { version: '1.0.1' } },
    version: '1.0.2',
  });
  assert.equal(verdict.mayRun, false);
  assert.match(verdict.reason, /has not been started yet/u);
});

test('the retention rule runs once the new version has been started', () => {
  const verdict = retentionMayRun({
    launches: { current: { version: '1.0.2' } },
    version: '1.0.2',
  });
  assert.equal(verdict.mayRun, true);
});

test('a machine with no start history at all does not tidy up', () => {
  // D4 is a conjunction, and this is the case where neither half holds. A machine
  // upgraded into this feature has never been seen to start the new version, so
  // nothing may be deleted on the strength of it.
  const verdict = retentionMayRun({ launches: { current: undefined }, version: '1.0.2' });
  assert.equal(verdict.mayRun, false);
  assert.match(verdict.reason, /has not been seen to start/u);
});

test('an update refuses with plain words that name the next step and the data', async () => {
  const { options } = fixture({ runningApplication: () => true });
  await assert.rejects(
    () => updateProduct(options),
    (error) => {
      assert.match(error.message, /Close the uniterra window/u);
      assert.match(error.message, /will not be lost/u);
      return true;
    },
  );
});

test('a failed sync says what the version trees now occupy', async () => {
  const { options } = fixture({ prepareHome: () => 7, sourceRoot: '/src' });
  await assert.rejects(
    () => updateProduct({ ...options, measureAt: () => ({ bytes: 3 * 1024 ** 3 }) }),
    (error) => {
      assert.match(error.message, /could not finish this update/u);
      assert.match(error.message, /3\.0 GB/u);
      assert.match(error.message, /conversations and settings are unchanged/u);
      return true;
    },
  );
});
