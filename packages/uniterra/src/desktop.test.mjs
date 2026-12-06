/**
 * The launch boundary: the installed application receives the environment
 * service's variables, with the Electron and loader markers removed, so it
 * cannot start as plain Node and report a window it never opened.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launchEnvironment, openApplication } from './desktop.js';

/** A spawner that records its arguments and returns a chosen ending. */
function recordingSpawn(ending = { status: 0, error: undefined, stderr: '' }) {
  const calls = [];
  const spawn = (command, args, options) => {
    calls.push({ command, args, options });
    return ending;
  };
  return { calls, spawn };
}

test('a launch environment drops the Electron and loader variables and keeps the home', () => {
  const environment = launchEnvironment({
    PATH: '/bin',
    DSH_HOME: '/home',
    ELECTRON_RUN_AS_NODE: '1',
    electron_enable_logging: '1',
    NODE_OPTIONS: '--require /tmp/hook.js',
    NODE_PATH: '/tmp/modules',
  });
  assert.equal(environment.ELECTRON_RUN_AS_NODE, undefined);
  assert.equal(environment.electron_enable_logging, undefined);
  assert.equal(environment.NODE_OPTIONS, undefined);
  assert.equal(environment.NODE_PATH, undefined);
  assert.equal(environment.DSH_HOME, '/home');
  assert.equal(environment.PATH, '/bin');
});

test('a launch without an environment is refused instead of inheriting this process', () => {
  assert.throws(() => launchEnvironment(undefined), /launch environment is required/u);
});

test('the application is launched without the marker that runs it as Node', () => {
  const { calls, spawn } = recordingSpawn();
  const outcome = openApplication(
    '/tmp/uniterra.app',
    {
      PATH: '/bin',
      DSH_HOME: '/home',
      ELECTRON_RUN_AS_NODE: '1',
    },
    spawn,
  );
  assert.equal(outcome.status, 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, 'open');
  assert.deepEqual(calls[0].args, ['/tmp/uniterra.app']);
  assert.equal(calls[0].options.env.ELECTRON_RUN_AS_NODE, undefined);
  assert.equal(calls[0].options.env.DSH_HOME, '/home');
});

test('a refused launch reports the command status and its own detail', () => {
  const { spawn } = recordingSpawn({
    status: 3,
    error: undefined,
    stderr: 'no such application\n',
  });
  const outcome = openApplication('/tmp/uniterra.app', { PATH: '/bin' }, spawn);
  assert.equal(outcome.status, 3);
  assert.equal(outcome.error, undefined);
  assert.equal(outcome.detail, 'no such application');
});
