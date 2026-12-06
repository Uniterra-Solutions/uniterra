/**
 * The help surface is a product promise: it answers without a home, a gateway
 * or a launcher. These tests pin the command list and the refusal that lets a
 * typo be acted on.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMMANDS, commandHelp, suggestCommands, topLevelHelp } from './help.mjs';

test('the top-level help names every lifecycle command', () => {
  const text = topLevelHelp();
  for (const command of COMMANDS) assert.match(text, new RegExp(`\\b${command}\\b`), command);
});

test('every command has its own usage, and an unknown one falls back to the list', () => {
  for (const command of COMMANDS) {
    assert.match(commandHelp(command), /Usage:/u, command);
  }
  assert.match(commandHelp('no-such-command'), /uniterra — run the product/u);
});

test('a typo suggests the nearest command rather than a launcher flag', () => {
  assert.deepEqual(suggestCommands('strat'), ['start']);
  const near = suggestCommands('stat');
  assert.ok(near.includes('start'), near.join(','));
  assert.ok(near.includes('status'), near.join(','));
  assert.deepEqual(suggestCommands('zzzzzz'), []);
});
