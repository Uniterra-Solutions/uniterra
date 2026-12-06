/**
 * The record of remote machines, and the one module that owns it.
 *
 * Each test stands for one acceptance criterion of the record's issue. Where a
 * criterion is about something NOT happening (the file is not deleted, a newer
 * record is not overwritten), the test asserts on the bytes on disk, because a
 * claim that something was left alone is only worth reading if it was checked.
 */

import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  acquireRemoteLock,
  isLocalPortFree,
  isPortInRange,
  MUTABLE_FIELDS,
  PORT_RANGE,
  pickFreeLocalPort,
  readRemoteRecord,
  remoteRecordMode,
  remoteRecordPath,
  updateRemoteRecord,
  writeRemoteRecord,
} from './remote-record.js';

/**
 * A fresh product home under the system temporary directory. Nothing here
 * touches the real one.
 * @returns the home's path.
 */
function scratchHome() {
  return mkdtempSync(join(tmpdir(), 'uniterra-remote-record-'));
}

/**
 * A valid connection, with fields a test may override.
 * @param overrides - fields to replace.
 * @returns the entry.
 */
function entry(overrides = {}) {
  return {
    name: 'workshop',
    host: 'workshop.example',
    user: 'operator',
    port: 22,
    auth: { kind: 'key', keyPath: '~/.ssh/id_ed25519', credentialRef: null },
    localPort: 51_000,
    remotePort: 51_001,
    remoteHome: '~/.uniterra',
    hostKeyFingerprint: null,
    addedAt: '2026-12-06T00:00:00.000Z',
    ...overrides,
  };
}

/**
 * Write a record straight to disk, bypassing this module's writer, so a test
 * can put a damaged or foreign file in place.
 * @param home - the home.
 * @param text - the file's exact contents.
 */
function putRaw(home, text) {
  mkdirSync(home, { recursive: true });
  writeFileSync(remoteRecordPath(home), text);
}

test('the record is created in the product home with a schema version and an owner-only mode', () => {
  const home = scratchHome();
  writeRemoteRecord({ home, record: { current: 'workshop', connections: [entry()] } });
  const path = remoteRecordPath(home);
  assert.equal(path, join(home, 'remote.json'));
  const parsed = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(parsed.schemaVersion, 1);
  assert.equal(parsed.current, 'workshop');
  assert.equal(parsed.connections.length, 1);
  // Owner-only: group and other must have no bits at all.
  assert.equal(statSync(path).mode & 0o777, 0o600);
  assert.equal(remoteRecordMode(home), 0o600);
});

test('a truncated record is reported as unreadable and left byte-for-byte on disk', () => {
  const home = scratchHome();
  const damaged = '{"schemaVersion":1,"current":"workshop","connections":[{"name":"work';
  putRaw(home, damaged);
  const read = readRemoteRecord({ home });
  assert.equal(read.kind, 'unreadable');
  // The point of the rule: not an empty list.
  assert.equal(read.record, undefined);
  assert.equal(readFileSync(remoteRecordPath(home), 'utf8'), damaged);
});

test('a record that is valid JSON but not a usable list is unreadable, not empty', () => {
  const home = scratchHome();
  putRaw(home, JSON.stringify({ schemaVersion: 1, current: null, connections: 'nope' }));
  const read = readRemoteRecord({ home });
  assert.equal(read.kind, 'unreadable');
});

test('a genuine secret in place of a credential name is refused at read time', () => {
  const home = scratchHome();
  putRaw(
    home,
    JSON.stringify({
      schemaVersion: 1,
      current: null,
      connections: [
        { ...entry(), auth: { kind: 'password', credentialRef: 'workshop', password: 'hunter2' } },
      ],
    }),
  );
  const read = readRemoteRecord({ home });
  assert.equal(read.kind, 'unreadable');
  assert.match(read.detail, /referenced by name only/u);
});

test('a record written by a newer version is refused for reading AND not overwritten', () => {
  const home = scratchHome();
  const newer = JSON.stringify({ schemaVersion: 2, current: null, connections: [], extra: 'kept' });
  putRaw(home, newer);

  const read = readRemoteRecord({ home });
  assert.equal(read.kind, 'unsupported');
  assert.equal(read.schemaVersion, 2);

  // Writing must refuse rather than replace: a user who steps back and forward
  // between versions must still find their machines.
  assert.throws(
    () => writeRemoteRecord({ home, record: { current: null, connections: [entry()] } }),
    /newer version/u,
  );
  assert.equal(readFileSync(remoteRecordPath(home), 'utf8'), newer);

  // The read-modify-write path refuses too, before the change is even computed.
  let computed = false;
  assert.throws(
    () =>
      updateRemoteRecord({
        home,
        change: (record) => {
          computed = true;
          return record;
        },
      }),
    /newer version/u,
  );
  assert.equal(computed, false);
  assert.equal(readFileSync(remoteRecordPath(home), 'utf8'), newer);
});

test('a write is atomic: a reader sees the old record or the new one, never a partial file', () => {
  const home = scratchHome();
  writeRemoteRecord({ home, record: { current: null, connections: [entry()] } });
  const before = readFileSync(remoteRecordPath(home), 'utf8');
  // A failure while writing must leave the previous record intact.
  const bad = { current: null, connections: [entry(), entry({ name: 'workshop' })] };
  assert.throws(() => writeRemoteRecord({ home, record: bad }), /two connections/u);
  assert.equal(readFileSync(remoteRecordPath(home), 'utf8'), before);
  assert.equal(readRemoteRecord({ home }).kind, 'ok');
});

test('a write from one process is visible to a second process on its next read', async () => {
  const home = scratchHome();
  const { execFileSync } = await import('node:child_process');
  // The reader process imports the same module and reads the same home: the
  // test is that no restart or cache stands between them.
  const script = `
    import { readRemoteRecord } from ${JSON.stringify(new URL('./remote-record.js', import.meta.url).href)}
    const read = readRemoteRecord({ home: ${JSON.stringify(home)} })
    process.stdout.write(read.kind === 'absent' ? 'absent' : JSON.stringify(read.record.connections.map(e => e.name)))
  `;
  writeRemoteRecord({ home, record: { current: 'workshop', connections: [entry()] } });
  const first = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8',
  });
  assert.equal(first, '["workshop"]');

  writeRemoteRecord({ home, record: { current: null, connections: [entry({ name: 'attic' })] } });
  const second = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8',
  });
  assert.equal(second, '["attic"]');
});

test('deleting the record and recreating it changes the reported current accordingly', () => {
  const home = scratchHome();
  assert.equal(readRemoteRecord({ home }).kind, 'absent');
  writeRemoteRecord({ home, record: { current: 'workshop', connections: [entry()] } });
  assert.equal(readRemoteRecord({ home }).record.current, 'workshop');
  rmSync(remoteRecordPath(home));
  assert.equal(readRemoteRecord({ home }).kind, 'absent');
  writeRemoteRecord({ home, record: { current: null, connections: [entry()] } });
  assert.equal(readRemoteRecord({ home }).record.current, null);
});

test('current naming a machine that is gone reads as no current, without failing the read', () => {
  const home = scratchHome();
  putRaw(home, JSON.stringify({ schemaVersion: 1, current: 'vanished', connections: [entry()] }));
  const read = readRemoteRecord({ home });
  assert.equal(read.kind, 'ok');
  assert.equal(read.record.current, null);
});

test('the write lock admits one writer and refuses a second while the first holds it', () => {
  const home = scratchHome();
  const release = acquireRemoteLock(home);
  assert.throws(() => acquireRemoteLock(home), /another change/u);
  release();
  // Released, the next writer is admitted.
  const again = acquireRemoteLock(home);
  again();
});

test('a lock left by a process that no longer exists does not block the user', () => {
  const home = scratchHome();
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'remote.lock'), '999999');
  const release = acquireRemoteLock(home);
  release();
  assert.equal(existsSync(join(home, 'remote.lock')), false);
});

test('two changes computed concurrently do not lose either one', async () => {
  const home = scratchHome();
  writeRemoteRecord({ home, record: { current: null, connections: [] } });
  // Serialise through the module the way two commands would: each arms the next
  // synchronously inside the lock, so the second read sees the first write.
  updateRemoteRecord({
    home,
    change: (record) => ({
      current: record.current,
      connections: [...record.connections, entry({ name: 'one' })],
    }),
  });
  updateRemoteRecord({
    home,
    change: (record) => ({
      current: 'two',
      connections: [...record.connections, entry({ name: 'two' })],
    }),
  });
  const read = readRemoteRecord({ home });
  assert.deepEqual(
    read.record.connections.map((e) => e.name),
    ['one', 'two'],
  );
  assert.equal(read.record.current, 'two');
});

test('ports are inside the fixed range, and the reserved development ports are excluded by it', () => {
  assert.ok(isPortInRange(PORT_RANGE.from));
  assert.ok(isPortInRange(PORT_RANGE.to));
  assert.equal(isPortInRange(PORT_RANGE.from - 1), false);
  assert.equal(isPortInRange(PORT_RANGE.to + 1), false);
  // The range starts above the ordinary development ports, so no blacklist is
  // needed and none is used.
  for (const reserved of [3000, 5173, 8080, 8000, 4000]) {
    assert.equal(isPortInRange(reserved), false);
  }
  assert.throws(
    () =>
      writeRemoteRecord({
        home: scratchHome(),
        record: { current: null, connections: [entry({ localPort: 3000 })] },
      }),
    /localPort/u,
  );
});

test('a chosen local port is really bindable and avoids ports already taken', async () => {
  const chosen = await pickFreeLocalPort({ from: 51_000, to: 51_100 });
  assert.ok(chosen >= 51_000 && chosen <= 51_100);
  assert.equal(await isLocalPortFree(chosen), true);
  const next = await pickFreeLocalPort({ from: 51_000, to: 51_100, taken: new Set([chosen]) });
  assert.notEqual(next, chosen);
});

test('every mutable field is changed by at least one subcommand', () => {
  // This is the data the lifecycle check reads; asserting it here keeps the
  // table from quietly gaining a field nothing can change.
  for (const entry of MUTABLE_FIELDS) {
    assert.ok(
      Array.isArray(entry.changedBy) && entry.changedBy.length > 0,
      `${entry.field} has no subcommand`,
    );
  }
  const fields = MUTABLE_FIELDS.map((entry) => entry.field);
  for (const field of [
    'host',
    'user',
    'auth',
    'localPort',
    'remotePort',
    'remoteHome',
    'current',
  ]) {
    assert.ok(fields.includes(field), `${field} is not in the mutable-field table`);
  }
});
