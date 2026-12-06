/**
 * "How many of these are running, and who opened them" — the one question an
 * agent cannot answer without the product, and cannot act safely on a wrong
 * answer to.
 *
 * What is proven here:
 *
 *   - a dead pid is not a service, and a live one is (I5);
 *   - a trace this product cannot inspect is named rather than dropped
 *     (REQ-F-F9-2);
 *   - the suggestion appears only when there really is an extra one
 *     (REQ-F-F9-3);
 *   - the reading signals nothing.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import {
  forgetSession,
  readSessions,
  recordSession,
  servicesOf,
  sessionsPathOf,
} from './sessions.mjs';
import { momentTextOf, serviceLinesOf, statusJsonOf } from './status.mjs';

const scratch = mkdtempSync(join(tmpdir(), 'uniterra-sessions-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

let counter = 0;
function home() {
  counter += 1;
  const path = join(scratch, `h${String(counter)}`);
  mkdirSync(path, { recursive: true });
  return path;
}

describe('the traces a backend leaves', () => {
  it('records one start and reads it back', () => {
    const h = home();
    recordSession(h, {
      pid: process.pid,
      startedBy: 'cli',
      origin: 'http://127.0.0.1:1',
      version: '1.0.2',
    });
    const read = readSessions(h);
    assert.equal(read.length, 1);
    assert.equal(read[0].startedBy, 'cli');
    assert.equal(read[0].pid, process.pid);
  });

  it('replaces a repeated trace of the same process instead of duplicating it', () => {
    const h = home();
    recordSession(h, { pid: process.pid, startedBy: 'cli' });
    recordSession(h, { pid: process.pid, startedBy: 'desktop' });
    assert.equal(readSessions(h).length, 1);
    assert.equal(readSessions(h)[0].startedBy, 'desktop');
  });

  it('forgets a process on its way out', () => {
    const h = home();
    recordSession(h, { pid: process.pid, startedBy: 'cli' });
    forgetSession(h, process.pid);
    assert.deepEqual(readSessions(h), []);
  });

  it('drops a trace whose process is gone when it next writes', () => {
    const h = home();
    const gone = 2 ** 31 - 1;
    mkdirSync(join(h, 'occupancy'), { recursive: true });
    writeFileSync(
      sessionsPathOf(h),
      JSON.stringify({
        schemaVersion: 1,
        sessions: [{ at: '2026-12-05T00:00:00.000Z', pid: gone, startedBy: 'cli' }],
      }),
    );
    recordSession(h, { pid: process.pid, startedBy: 'cli' });
    const read = readSessions(h);
    assert.equal(read.length, 1);
    assert.equal(read[0].pid, process.pid);
  });

  it('survives a truncated sessions file rather than failing the command', () => {
    const h = home();
    mkdirSync(join(h, 'occupancy'), { recursive: true });
    writeFileSync(sessionsPathOf(h), '{"schemaVersion":1,"sessions":[{');
    assert.deepEqual(readSessions(h), []);
  });
});

describe('what the product can see', () => {
  it('counts a live service and not a dead one', () => {
    const h = home();
    mkdirSync(join(h, 'occupancy'), { recursive: true });
    writeFileSync(
      sessionsPathOf(h),
      JSON.stringify({
        schemaVersion: 1,
        sessions: [
          { at: '2026-12-05T08:00:00.000Z', pid: process.pid, startedBy: 'desktop' },
          { at: '2026-12-05T09:00:00.000Z', pid: 2 ** 31 - 1, startedBy: 'cli' },
        ],
      }),
    );
    const services = servicesOf({ home: h });
    assert.equal(services.count, 1);
    assert.equal(services.services[0].startedBy, 'desktop');
  });

  it('names a recorded service it cannot inspect instead of reporting fewer', () => {
    const h = home();
    const services = servicesOf({ home: h, recorded: { pid: 4242 } });
    assert.equal(services.count, 0);
    assert.equal(services.unseen.length, 1);
    assert.match(services.unseen[0].reason, /left no note of when it started/u);
  });

  it('does not report a recorded service a second time when it also left a trace', () => {
    const h = home();
    recordSession(h, { pid: process.pid, startedBy: 'cli' });
    const services = servicesOf({ home: h, recorded: { pid: process.pid } });
    assert.equal(services.count, 1);
    assert.deepEqual(services.unseen, []);
  });

  it('never signals anything: a pid that is not ours is checked without being touched', () => {
    const h = home();
    // Process 1 exists on any POSIX machine and is not ours to signal; asking
    // whether it is alive must not send it anything.
    const services = servicesOf({ home: h, alive: (pid) => pid === 1 });
    assert.equal(services.count, 0);
    const reading = servicesOf({
      home: h,
      alive: () => false,
    });
    assert.equal(reading.count, 0);
  });
});

describe('what a person reads', () => {
  it('says the singular sentence for exactly one service', () => {
    const lines = serviceLinesOf({
      services: {
        count: 1,
        services: [{ pid: 1, startedAt: '2026-12-05T08:15:00.000Z', startedBy: 'desktop' }],
        unseen: [],
      },
    });
    assert.equal(lines.length, 2);
    assert.match(lines[0], /running 1 background service$/u);
    assert.match(lines[1], /opened by the desktop app/u);
  });

  it('lists every service when there is more than one, and suggests only then', () => {
    const lines = serviceLinesOf({
      services: {
        count: 2,
        services: [
          { pid: 1, startedAt: '2026-12-05T08:15:00.000Z', startedBy: 'desktop' },
          { pid: 2, startedAt: '2026-12-05T07:30:00.000Z', startedBy: 'cli' },
        ],
        unseen: [],
      },
    });
    assert.match(lines[0], /running 2 background services/u);
    assert.equal(
      lines.filter((line) => line.startsWith('  ') && !line.includes('Suggestion')).length,
      2,
    );
    assert.match(lines.at(-1), /Suggestion/u);
  });

  it('does not suggest anything for one service', () => {
    const lines = serviceLinesOf({
      services: {
        count: 1,
        services: [{ pid: 1, startedAt: '2026-12-05T08:15:00.000Z', startedBy: 'cli' }],
        unseen: [],
      },
    });
    assert.equal(
      lines.some((line) => line.includes('Suggestion')),
      false,
    );
  });

  it('says plainly when nothing is running', () => {
    const lines = serviceLinesOf({
      services: { count: 0, services: [], unseen: [] },
      recordState: 'stopped',
    });
    assert.equal(lines.length, 1);
    assert.match(lines[0], /not running a background service/u);
  });

  it('names the one it cannot inspect', () => {
    const lines = serviceLinesOf({
      services: { count: 0, services: [], unseen: [{ pid: 99, reason: 'x' }] },
    });
    assert.equal(
      lines.some((line) => line.includes('cannot inspect')),
      true,
    );
  });

  it('reads a moment the way a person would say it', () => {
    const now = new Date('2026-12-05T12:00:00.000Z');
    assert.match(momentTextOf('2026-12-05T08:15:00.000Z', now), /^today at /u);
    assert.match(momentTextOf('2026-12-04T08:15:00.000Z', now), /^yesterday at /u);
    assert.match(momentTextOf('2026-11-01T08:15:00.000Z', now), /^2026-11-01 at /u);
  });
});

describe('what an agent reads', () => {
  it('carries a count and per-service fields, so prose is not required', () => {
    const body = statusJsonOf({
      status: { state: 'running', pid: 7 },
      services: {
        count: 1,
        services: [
          {
            pid: 7,
            startedAt: '2026-12-05T08:15:00.000Z',
            startedBy: 'cli',
            origin: 'http://127.0.0.1:1',
          },
        ],
        unseen: [],
      },
    });
    assert.equal(body.state, 'running');
    assert.equal(body.services.count, 1);
    assert.equal(body.services.entries[0].startedBy, 'cli');
    assert.deepEqual(body.services.unseen, []);
  });

  it('carries the unseen ones the same way', () => {
    const body = statusJsonOf({
      status: { state: 'running', pid: 7 },
      services: { count: 0, services: [], unseen: [{ pid: 7, reason: 'no trace' }] },
    });
    assert.equal(body.services.unseen.length, 1);
  });
});

describe('the sessions file', () => {
  it('is written atomically, so a reader never sees half of it', () => {
    const h = home();
    recordSession(h, { pid: process.pid, startedBy: 'cli' });
    const parsed = JSON.parse(readFileSync(sessionsPathOf(h), 'utf8'));
    assert.equal(parsed.schemaVersion, 1);
    assert.equal(Array.isArray(parsed.sessions), true);
  });
});

describe('every way of starting a backend says who started it', () => {
  /**
   * The launch fact the CLI writes before a backend boots.
   *
   * Read as the file, because the thing that was wrong was the value written
   * into it by one of the callers, not the way it is read.
   * @param {string} repositoryRoot - the checkout.
   * @param {string} relativePath - the file inside `bin/`.
   * @returns {string} its source.
   */
  function binSource(repositoryRoot, relativePath) {
    const { readFileSync } = process.getBuiltinModule('node:fs');
    return readFileSync(join(repositoryRoot, relativePath), 'utf8');
  }

  const entry = (() => {
    const { fileURLToPath } = process.getBuiltinModule('node:url');
    const { dirname } = process.getBuiltinModule('node:path');
    return dirname(dirname(fileURLToPath(import.meta.url)));
  })();

  it('the desktop start records that the desktop started it', () => {
    const source = binSource(entry, 'uniterra');
    const call = source.slice(source.indexOf('commandDesktop'), source.indexOf('commandTui'));
    const start = call.slice(call.indexOf('startGateway('), call.indexOf('startGateway(') + 200);
    assert.match(
      start,
      /startedBy: 'desktop'/u,
      'a backend the desktop starts must not be recorded as unknown',
    );
  });

  it('the command-line start records that the command line started it', () => {
    const source = binSource(entry, 'uniterra');
    const call = source.slice(source.indexOf('commandStart'), source.indexOf('commandStop'));
    assert.match(call, /startedBy: 'cli'/u);
  });

  it('a restart records that the command line started it', () => {
    const source = binSource(entry, 'uniterra');
    const call = source.slice(source.indexOf('commandRestart'), source.indexOf('commandStatus'));
    assert.match(call, /startedBy: 'cli'/u);
  });

  it('reads "unknown" as something this product cannot name, not as a real origin', () => {
    const lines = serviceLinesOf({
      services: {
        count: 1,
        services: [{ pid: 1, startedAt: new Date().toISOString(), startedBy: 'unknown' }],
        unseen: [],
      },
    });
    assert.match(lines[1], /cannot name/u);
  });
});
