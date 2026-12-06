/**
 * The manager page, asserted where it is drawn.
 *
 * `client.js` is the only file that turns a row's `controls` into buttons, and
 * nothing asserted what it draws: the bench drops `controls` and the model test
 * judges `src/view.js` only. `REQ-F-F7-2` — a plugin Uniterra brought presents
 * no remove and no close — is therefore checked here, at the last step: load
 * the browser half through its documented seam (`window.__ModuleLoader__.load`
 * with `{ id, factory }`), hand its factory a two-function `react` stub, apply
 * it to a fake context, and walk the element tree the registered `main` page
 * returns. `createElement` output is the tree, so no DOM is needed.
 *
 * The fixture is the real model (`viewOf`) for a profile with one bundled row
 * and one user-installed row, not a hand-written snapshot: a regression in the
 * model and a regression in the drawing both land on the same assertion.
 */
import assert from 'node:assert/strict';
import { before, test } from 'node:test';

import { viewOf } from '../src/view.js';

const CLIENT_URL = new URL('./client.js', import.meta.url);

/** The only React surface this page uses, with an element tree that can be walked. */
const react = {
  createElement(type, props, ...children) {
    return { type, props: { ...(props ?? {}), children } };
  },
  useEffect() {},
  useState(initial) {
    return [initial, () => {}];
  },
  useSyncExternalStore(subscribe, getSnapshot) {
    void subscribe;
    return getSnapshot();
  },
};

/** The profile model the page is given: one of ours, one the user installed. */
const MODEL = viewOf({
  profile: 'uniterra',
  record: {
    schemaVersion: 1,
    profile: 'uniterra',
    plugins: [
      { name: 'uniterra-plugin-manager', version: '0.0.0', source: 'bundled', enabled: true },
      { name: 'left-pad', version: '1.3.0', source: 'user', enabled: true },
    ],
    disabled: [],
    unsupported: [],
  },
  bundled: ['uniterra-plugin-manager'],
  dependencies: { 'left-pad': '1.3.0' },
  answers: [],
});

/** Every host element of a rendered tree, function components expanded. */
function walk(node, out = []) {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, out);
    return out;
  }
  if (node === null || typeof node !== 'object') return out;
  if (typeof node.type === 'function') return walk(node.type(node.props), out);
  out.push(node);
  walk(node.props?.children, out);
  return out;
}

/** The `data-control` names drawn inside the given elements. */
function controlNames(nodes) {
  return nodes.flatMap((node) =>
    node.props?.['data-control'] === undefined ? [] : [node.props['data-control']],
  );
}

/** The first element matching a predicate, or a failure naming what was missing. */
function find(nodes, predicate, what) {
  const found = nodes.find(predicate);
  assert.ok(found, `the rendered page has no ${what}`);
  return found;
}

let page;

before(async () => {
  const registrations = [];
  globalThis.window = {
    __ModuleLoader__: {
      load(registration) {
        registrations.push(registration);
      },
    },
  };
  await import(CLIENT_URL.href);
  assert.equal(registrations.length, 1, 'client.js registers exactly one browser module');
  const [registration] = registrations;
  assert.equal(registration.id, 'uniterra-plugin-manager');
  const plugin = registration.factory((spec) => {
    if (spec === 'react') return react;
    throw new Error(`the client asked for an unexpected module: ${spec}`);
  });

  const dictionaries = new Map();
  const components = new Map();
  const ctx = {
    effect(run) {
      return run();
    },
    locale: {
      register(namespace, dictionary) {
        dictionaries.set(namespace, dictionary);
      },
      bind(namespace) {
        return (key) => dictionaries.get(namespace)?.en?.[key] ?? key;
      },
    },
    slots: {
      inject(name, install) {
        void name;
        install();
      },
      register(entry, component) {
        components.set(entry.name, component);
        return () => {};
      },
    },
  };
  plugin.apply(ctx);
  const Page = components.get('main');
  assert.equal(
    typeof Page,
    'function',
    'the client registers the manager page against the main slot',
  );
  const view = {
    subscribe() {
      return () => {};
    },
    getSnapshot() {
      return MODEL;
    },
  };
  assert.equal(MODEL.status, 'ok');
  page = walk(react.createElement(Page, { t: ctx.locale.bind('uniterraPluginManager'), view }));
});

test('a bundled row with controls [] draws no remove and no close control', () => {
  const section = find(page, (node) => node.props?.['data-class'] === 'bundled', 'bundled section');
  const row = find(
    page,
    (node) => node.props?.['data-plugin'] === 'uniterra-plugin-manager',
    'bundled row',
  );
  assert.deepEqual(controlNames(walk(row)), [], 'a bundled row must draw no control at all');
  assert.deepEqual(controlNames(walk(section)), [], 'nothing in the bundled class draws a control');
});

test("a user row with controls ['remove'] does render the remove control", () => {
  const row = find(page, (node) => node.props?.['data-plugin'] === 'left-pad', 'user row');
  assert.deepEqual(controlNames(walk(row)), ['remove']);
  assert.deepEqual(
    controlNames(page),
    ['remove'],
    "the page draws no control but the user row's remove",
  );
});
