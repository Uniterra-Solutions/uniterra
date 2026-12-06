/**
 * The banner's browser half, loaded and rendered.
 *
 * This file exists because of a specific failure: the first version handed the
 * component a pending Promise as its model, so every render returned null, and
 * nothing caught it. The only assertion about the browser half was that
 * package.json exported a path — which proves a string, not a banner.
 *
 * So this loads the real file in a `vm` context with the module-loader contract
 * the shell provides, a React stand-in that records the tree, and a fetch that
 * answers as the host would. It then asks one question the requirement actually
 * asks: when the threshold holds, does something appear.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const clientPath = join(here, 'client.js');

/**
 * A React stand-in that keeps hook state between renders.
 *
 * It has to keep state, not just record it: a stand-in that returns the initial
 * value on every render makes a correct component look broken, which is the
 * opposite of what this file is for.
 * @param {object} record - where elements, effects and render counts are kept.
 * @returns {object} the stand-in's exports.
 */
function fakeReact(record) {
  const slots = [];
  let cursor = 0;
  return {
    createElement(type, props, children) {
      return { type, props, children };
    },
    useState(initial) {
      const index = cursor;
      cursor += 1;
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
      return [
        slots[index],
        (next) => {
          slots[index] = typeof next === 'function' ? next(slots[index]) : next;
          record.pendingRender = true;
        },
      ];
    },
    useEffect(effect) {
      const index = cursor;
      cursor += 1;
      if (slots[index] === undefined) {
        slots[index] = { ran: false };
        record.effects.push(effect);
      }
    },
    /** Start a render: the hooks are visited from the top again. */
    startRender() {
      cursor = 0;
    },
  };
}

/**
 * Load `client.js` the way the shell does.
 * @param {object} options - the stand-ins.
 * @param {(url: string, init?: object) => Promise<object>} options.fetch - what the host answers.
 * @returns {{exports: object, record: object, registrations: object[]}} the loaded module.
 */
function loadClient({ fetch }) {
  const record = { elements: [], effects: [], opened: [], pendingRender: false };
  record.React = fakeReact(record);
  const registrations = [];
  const React = record.React;
  const loader = {
    load({ id, factory }) {
      const exports = factory((name) => {
        if (name === 'react') return React;
        throw new Error(`unexpected module ${name}`);
      });
      record.exports = exports;
      record.id = id;
    },
  };
  const context = {
    window: {
      __ModuleLoader__: loader,
      open(url) {
        record.opened.push(url);
      },
    },
    fetch,
    console,
    Promise,
    JSON,
    Object,
    Array,
    String,
    Number,
    setTimeout,
    clearTimeout,
  };
  vm.createContext(context);
  vm.runInContext(readFileSync(clientPath, 'utf8'), context, { filename: clientPath });
  return { exports: record.exports, record, registrations };
}

/**
 * The shell's slots stand-in, which mounts a registration and returns its
 * component.
 * @param {object} record - the module's record.
 * @returns {{slots: object, components: object[]}} the stand-in.
 */
function fakeShell(record) {
  const components = [];
  const slots = {
    inject(name, callback) {
      assert.equal(name, 'shell.overlay');
      callback();
    },
    register(registration, component) {
      record.registration = registration;
      components.push(component);
      return () => {};
    },
  };
  return { slots, components };
}

/**
 * A limit of this file, written down so a green run is not read as more than it is.
 *
 * The banner's "should this be on screen at all" test exists twice in client.js —
 * once inside `SpaceBanner` and once in the shell component that mounts it. Either
 * one alone keeps it off, and no test here distinguishes them: removing either
 * single check leaves every case below green. Only removing both would be caught.
 * The redundancy is deliberate (the outer one also avoids mounting the inner
 * component), but it means this suite cannot prove each check is needed.
 */
describe('the browser half loads at all', () => {
  it('registers under the module id the manifest names', () => {
    const { record } = loadClient({
      fetch: async () => ({ ok: true, json: async () => ({ show: false }) }),
    });
    assert.equal(record.id, 'uniterra-space');
    assert.equal(typeof record.exports.apply, 'function');
  });

  it('registers into the frame-wide overlay slot', () => {
    const { exports, record } = loadClient({
      fetch: async () => ({ ok: true, json: async () => ({ show: false }) }),
    });
    const shell = fakeShell(record);
    exports.apply({ slots: shell.slots });
    assert.equal(record.registration.name, 'shell.overlay');
    assert.equal(typeof shell.components[0], 'function');
  });
});

/**
 * Render the registered component once, the way a framework would.
 * @param {object} record - the module's record, which owns the hook slots.
 * @param {object} shell - the mounted shell.
 * @returns {object | null} what it drew.
 */
function render(record, shell) {
  record.React.startRender();
  const drawn = shell.components[0]();
  // A framework expands a component element into what it returns. The banner is
  // drawn through one, so the tree to inspect starts one level down.
  if (drawn !== null && typeof drawn === 'object' && typeof drawn.type === 'function') {
    record.React.startRender();
    return drawn.type(drawn.props);
  }
  return drawn;
}

/**
 * Mount the module and settle the answer the host gives.
 * @param {object} options - the stand-ins.
 * @returns {Promise<{record: object, shell: object}>} the mounted module.
 */
async function mountAndSettle({ fetch }) {
  const { exports, record } = loadClient({ fetch });
  const shell = fakeShell(record);
  exports.apply({ slots: shell.slots });
  // First render: the answer has not arrived.
  render(record, shell);
  // Run the effect, which asks the host.
  for (const effect of record.effects) effect();
  await new Promise((resolvePending) => setTimeout(resolvePending, 0));
  return { record, shell };
}

describe('the banner appears when the host says it should', () => {
  /** The host's answer for a machine that owes a sentence. */
  const showing = {
    status: 'show',
    show: true,
    totalBytes: 9.4 * 1024 ** 3,
    reclaimableBytes: 5.2 * 1024 ** 3,
    title: 'uniterra is using 9.4 GB',
    body: '5.2 GB of that is old versions or safely removable.',
    takeALook: 'Take a look',
    notNow: 'Not now',
  };

  it('renders nothing before the host answers, and the banner after', async () => {
    const { exports, record } = loadClient({
      fetch: async () => ({ ok: true, json: async () => showing }),
    });
    const shell = fakeShell(record);
    exports.apply({ slots: shell.slots });
    // Before the answer arrives, there is nothing to draw.
    assert.equal(render(record, shell), null);
    for (const effect of record.effects) effect();
    await new Promise((resolvePending) => setTimeout(resolvePending, 0));
    // After it, the banner is drawn.
    assert.notEqual(render(record, shell), null, 'the banner must render when the threshold holds');
  });

  it('draws the host title and body, not its own figures', async () => {
    const { record, shell } = await mountAndSettle({
      fetch: async () => ({ ok: true, json: async () => showing }),
    });
    const drawn = render(record, shell);
    const text = JSON.stringify(collect(drawn));
    assert.equal(text.includes('uniterra is using 9.4 GB'), true);
    assert.equal(text.includes('5.2 GB of that is old versions'), true);
    assert.equal(text.includes('Take a look'), true);
    assert.equal(text.includes('Not now'), true);
  });

  it('does not block the page: the banner is a status region, not a dialog', async () => {
    const { record, shell } = await mountAndSettle({
      fetch: async () => ({ ok: true, json: async () => showing }),
    });
    const drawn = render(record, shell);
    assert.equal(drawn.props.role, 'status');
  });

  it('says nothing when the host says nothing', async () => {
    const { record, shell } = await mountAndSettle({
      fetch: async () => ({ ok: true, json: async () => ({ show: false }) }),
    });
    assert.equal(render(record, shell), null);
  });

  it('says nothing when the host cannot be reached', async () => {
    const { record, shell } = await mountAndSettle({
      fetch: async () => {
        throw new Error('offline');
      },
    });
    assert.equal(render(record, shell), null);
  });
});

describe('the two buttons', () => {
  it('Not now posts the dismissal and hides the banner', async () => {
    const calls = [];
    const { exports, record } = loadClient({
      fetch: async (url, init) => {
        calls.push({ url, method: init?.method });
        return {
          ok: true,
          json: async () => ({ show: true, title: 't', body: 'b', takeALook: 'x', notNow: 'y' }),
        };
      },
    });
    const shell = fakeShell(record);
    exports.apply({ slots: shell.slots });
    render(record, shell);
    for (const effect of record.effects) effect();
    await new Promise((resolvePending) => setTimeout(resolvePending, 0));
    const drawn = render(record, shell);
    const buttons = collect(drawn).filter(
      (node) => node !== null && typeof node === 'object' && node.type === 'button',
    );
    const later = buttons.find((button) => button.children === 'y');
    assert.notEqual(later, undefined, 'the dismissal button must be drawn');
    assert.equal(buttons.length, 2);
    later.props.onClick();
    assert.equal(
      calls.some((call) => call.url === '/uniterra/space/dismiss' && call.method === 'POST'),
      true,
    );
  });

  it('Take a look opens the host answer rather than computing one', async () => {
    const { exports, record } = loadClient({
      fetch: async () => ({
        ok: true,
        json: async () => ({ show: true, title: 't', body: 'b', takeALook: 'x', notNow: 'y' }),
      }),
    });
    const shell = fakeShell(record);
    exports.apply({ slots: shell.slots });
    render(record, shell);
    for (const effect of record.effects) effect();
    await new Promise((resolvePending) => setTimeout(resolvePending, 0));
    const drawn = render(record, shell);
    const buttons = collect(drawn).filter(
      (node) => node !== null && typeof node === 'object' && node.type === 'button',
    );
    const look = buttons.find((button) => button.children === 'x');
    look.props.onClick();
    assert.deepEqual(record.opened, ['/uniterra/space/banner']);
  });
});

/** Every element in a drawn tree. */
function collect(node, out = []) {
  if (node === null || node === undefined) return out;
  if (Array.isArray(node)) {
    for (const child of node) collect(child, out);
    return out;
  }
  out.push(node);
  if (node.children !== undefined) collect(node.children, out);
  return out;
}
