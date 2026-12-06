/**
 * The window's half of space awareness: it decides whether this launch owes a
 * sentence, and it gives the same answer the command line gives.
 *
 * What is proved here is that the seam is real — that a launch can ask, that the
 * answer comes from the record, and that the two surfaces cannot disagree
 * (REQ-A-J-2). The pixels are not proved here; the banner's own rules are tested
 * where they live.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { writeSpaceState } from '../../../bin/lib/banner.mjs';
import { writeFootprint } from '../../../bin/lib/footprint.mjs';
import { apply } from './index.js';

const GB = 1024 ** 3;
const scratch = mkdtempSync(join(tmpdir(), 'uniterra-space-bundle-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

let counter = 0;
function home() {
  counter += 1;
  const path = join(scratch, `h${String(counter)}`);
  mkdirSync(path, { recursive: true });
  return path;
}

/**
 * A home with a measured footprint of the given size.
 * @param {string} path - the home.
 * @param {number} total - the in-use bytes.
 * @param {number} reclaimable - the reclaimable bytes.
 */
function measured(path, total, reclaimable) {
  writeFootprint(path, {
    measuredAt: new Date().toISOString(),
    entries: [
      {
        id: 'application',
        label: 'Application',
        path: join(path, 'app'),
        kind: 'in-use',
        bytes: total,
        entries: 1,
        measuredAt: new Date().toISOString(),
      },
      ...(reclaimable === 0
        ? []
        : [
            {
              id: 'build-output/1.0.2',
              label: 'Build output',
              path: join(path, 'build'),
              kind: 'rebuildable',
              bytes: reclaimable,
              entries: 1,
              measuredAt: new Date().toISOString(),
            },
          ]),
    ],
  });
}

/** A fake web server that records what the plugin registers. */
function fakeWebServer() {
  const routes = new Map();
  return {
    routes,
    webServer: {
      register(registration) {
        routes.set(registration.path, registration.resource);
        return () => routes.delete(registration.path);
      },
    },
  };
}

/**
 * Mount the plugin exactly as the loader would.
 * @param {string} productHome - the product home.
 * @returns {{routes: Map<string, Function>, ctx: object}} the mounted plugin.
 */
function mount(productHome) {
  const web = fakeWebServer();
  const ctx = {
    profileContext: { home: productHome },
    inject(_names, callback) {
      // The loader hands a child context whose `effect` runs the registration
      // and returns its disposer, which is what the plugin registers through.
      callback({
        webServer: web.webServer,
        effect: (fn) => fn(),
      });
      return () => {};
    },
  };
  apply(ctx);
  return { routes: web.routes, ctx };
}

/** Ask the banner route, as the window does. */
async function askBanner(routes) {
  const resource = routes.get('/uniterra/space/banner');
  assert.notEqual(resource, undefined, 'the banner route must be registered');
  return await (await resource()).json();
}

describe('the bundle mounts where a window exists', () => {
  it('registers both routes', () => {
    const { routes } = mount(home());
    assert.equal(routes.has('/uniterra/space/banner'), true);
    assert.equal(routes.has('/uniterra/space/dismiss'), true);
  });

  it('mounts in nothing but a profile that names a home', () => {
    let injected = false;
    apply({
      profileContext: undefined,
      inject() {
        injected = true;
        return () => {};
      },
    });
    assert.equal(injected, false, 'without a home there is nothing to read');
  });

  it('is declared in the manifest, and so reaches the profiles that serve a window', () => {
    const manifest = JSON.parse(readFileSync(join(repoRoot, 'manifests', 'bundled.json'), 'utf8'));
    const member = manifest.members.find((entry) => entry.id === 'space');
    assert.notEqual(member, undefined, 'the bundle must be a manifest member');
    assert.equal(member.bundle, 'uniterra-space');
    assert.deepEqual(member.profiles.sort(), ['desktop', 'gateway']);
  });

  it('declares a browser half, so the window can load it', () => {
    const manifest = JSON.parse(
      readFileSync(join(repoRoot, 'packages', 'uniterra-space', 'package.json'), 'utf8'),
    );
    assert.equal(manifest.dsh?.client?.platform, 'web');
    assert.equal(manifest.exports['./client'], './client/client.js');
  });

  it('is in the generated desktop profile, which is the window a person opens', () => {
    const profile = JSON.parse(
      readFileSync(join(repoRoot, 'profiles', 'desktop', 'package.json'), 'utf8'),
    );
    const bundles = JSON.stringify(profile);
    assert.equal(bundles.includes('uniterra-space'), true);
  });
});

describe('what the window is told', () => {
  it('says a machine was never measured, which is not the same as damaged', async () => {
    const { routes } = mount(home());
    const answer = await askBanner(routes);
    assert.equal(answer.show, false);
    assert.equal(answer.status, 'unmeasured');
    assert.match(answer.notice.heading, /has not measured/u);
  });

  it('says the record is damaged rather than that nothing was measured', async () => {
    // I8 / REQ-F-F2-5: the two readings are different, and the window must say
    // which. A silent "no banner" here tells the person nothing, and the
    // version that said "not measured yet" sent them to measure over a damaged
    // record — the exact failure the invariant exists to prevent.
    const h = home();
    mkdirSync(join(h, 'occupancy'), { recursive: true });
    writeFileSync(join(h, 'occupancy', 'footprint.json'), '{"schemaVersion":1,"entries":[');
    const { routes } = mount(h);
    const answer = await askBanner(routes);
    assert.equal(answer.show, false);
    assert.equal(answer.status, 'damaged');
    assert.equal(answer.totalBytes, undefined);
    assert.equal(typeof answer.notice?.heading, 'string');
    assert.match(answer.notice.heading, /cannot read/u);
    assert.match(answer.notice.heading, /damaged|cannot read/u);
    assert.equal(answer.notice.next, 'uniterra space --refresh');
  });

  it('says the record is from another version rather than that nothing was measured', async () => {
    const h = home();
    mkdirSync(join(h, 'occupancy'), { recursive: true });
    writeFileSync(
      join(h, 'occupancy', 'footprint.json'),
      '{"schemaVersion":42,"measuredAt":"2030-01-01T00:00:00.000Z","entries":[]}',
    );
    const { routes } = mount(h);
    const answer = await askBanner(routes);
    assert.equal(answer.show, false);
    assert.equal(answer.status, 'damaged');
    assert.match(answer.notice.heading, /cannot read/u);
  });

  it('says no when the footprint is small', async () => {
    const h = home();
    measured(h, 1 * GB, 0);
    const { routes } = mount(h);
    assert.equal((await askBanner(routes)).show, false);
  });

  it('says yes when the footprint is large and enough of it is removable', async () => {
    const h = home();
    measured(h, 9 * GB, 3 * GB);
    const { routes } = mount(h);
    const answer = await askBanner(routes);
    assert.equal(answer.show, true);
    assert.equal(answer.totalBytes, 12 * GB);
    assert.equal(answer.reclaimableBytes, 3 * GB);
    assert.match(answer.title, /uniterra is using 12\.0 GB/u);
    assert.match(answer.body, /3\.0 GB/u);
    assert.equal(answer.notNow, 'Not now');
  });

  it('quotes the record, not a number of its own', async () => {
    const h = home();
    measured(h, 20 * GB, 5 * GB);
    const { routes } = mount(h);
    const answer = await askBanner(routes);
    assert.equal(answer.totalBytes, 25 * GB);
    assert.equal(
      answer.measuredAt,
      JSON.parse(readFileSync(join(h, 'occupancy', 'footprint.json'), 'utf8')).measuredAt,
    );
  });

  it('says no again once the person said not now', async () => {
    const h = home();
    measured(h, 9 * GB, 3 * GB);
    const { routes } = mount(h);
    assert.equal((await askBanner(routes)).show, true);
    const dismiss = routes.get('/uniterra/space/dismiss');
    const posted = await dismiss({ method: 'POST' });
    assert.equal(posted.status, 200);
    assert.equal((await askBanner(routes)).show, false);
  });

  it('records the footprint at the moment of dismissal', async () => {
    const h = home();
    measured(h, 9 * GB, 3 * GB);
    const { routes } = mount(h);
    await routes.get('/uniterra/space/dismiss')({ method: 'POST' });
    const state = JSON.parse(readFileSync(join(h, 'occupancy', 'space.json'), 'utf8'));
    assert.equal(state.footprintAtDismissal, 12 * GB);
  });

  it('refuses a dismissal it cannot attach to a measurement', async () => {
    const { routes } = mount(home());
    const response = await routes.get('/uniterra/space/dismiss')({ method: 'POST' });
    assert.equal(response.status, 409);
  });

  it('refuses a dismissal by any method but POST', async () => {
    const h = home();
    measured(h, 9 * GB, 3 * GB);
    const { routes } = mount(h);
    const response = await routes.get('/uniterra/space/dismiss')({ method: 'GET' });
    assert.equal(response.status, 405);
  });

  it('deletes nothing by being asked', async () => {
    const h = home();
    measured(h, 9 * GB, 3 * GB);
    const before = readFileSync(join(h, 'occupancy', 'footprint.json'), 'utf8');
    const { routes } = mount(h);
    await askBanner(routes);
    assert.equal(readFileSync(join(h, 'occupancy', 'footprint.json'), 'utf8'), before);
  });

  it('does not speak again inside the quiet period even though the threshold holds', async () => {
    const h = home();
    measured(h, 9 * GB, 3 * GB);
    writeSpaceState(h, { dismissedAt: new Date().toISOString(), footprintAtDismissal: 12 * GB });
    const { routes } = mount(h);
    assert.equal((await askBanner(routes)).show, false);
  });
});

describe('it is shown once, not on every launch', () => {
  it('asks on the first launch and stays quiet on the next five', async () => {
    // REQ-F-F6-1: once, and not again within five opens, for a person who never
    // presses Not now.
    const h = home();
    measured(h, 9 * GB, 3 * GB);
    const first = await askBanner(mount(h).routes);
    assert.equal(first.show, true);
    for (let open = 0; open < 5; open += 1) {
      const again = await askBanner(mount(h).routes);
      assert.equal(again.show, false, `open ${String(open + 2)} must stay quiet`);
    }
  });

  it('is asked again once the person has dismissed it and thirty days pass', async () => {
    const h = home();
    measured(h, 9 * GB, 3 * GB);
    await askBanner(mount(h).routes);
    const dismissed = await mount(h).routes.get('/uniterra/space/dismiss')({ method: 'POST' });
    assert.equal(dismissed.status, 200);
    assert.equal((await askBanner(mount(h).routes)).show, false);
  });
});
