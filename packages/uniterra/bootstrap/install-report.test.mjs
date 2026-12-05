/**
 * What a first install owes the person running it.
 *
 * Every assertion here is about the first impression the product makes: the
 * cost stated before the download, the missing tool found before it, a stage
 * list a person can act on, and no half tree left behind when they stop.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  costLinesOf, missingToolLinesOf, missingToolsOf, requiredTools, STAGES, stageDoneLineOf, stageLineOf, stageReporter,
} from './install-report.mjs';

describe('the cost before anything is downloaded', () => {
  it('names disk, time and tools', () => {
    const text = costLinesOf().join('\n');
    assert.match(text, /Disk/u);
    assert.match(text, /GB/u);
    assert.match(text, /Time/u);
    assert.match(text, /minutes/u);
    assert.match(text, /Tools/u);
  });

  it('says how to stop, and that nothing has happened yet', () => {
    const text = costLinesOf().join('\n');
    assert.match(text, /Ctrl-C/u);
    assert.match(text, /Enter/u);
  });

  it('uses a range rather than a single figure it cannot know', () => {
    const text = costLinesOf().join('\n');
    assert.match(text, /10-20 minutes/u);
  });
});

describe('the tools a build needs', () => {
  it('checks git and a C compiler', () => {
    assert.deepEqual(requiredTools().map(tool => tool.command), ['git', 'cc']);
  });

  it('reports nothing missing on a machine that has both', () => {
    const { missing } = missingToolsOf(() => ({ status: 0 }));
    assert.deepEqual(missing, []);
  });

  it('names the missing tool, how to install it, and that nothing was downloaded', () => {
    const { missing } = missingToolsOf(command => (command === 'cc'
      ? { status: null, error: new Error('ENOENT') }
      : { status: 0 }));
    assert.equal(missing.length, 1);
    assert.equal(missing[0].command, 'cc');
    const text = missingToolLinesOf(missing).join('\n');
    assert.match(text, /needs a C compiler/u);
    assert.match(text, /Nothing was downloaded/u);
    assert.match(text, /xcode-select --install/u);
  });

  it('treats a tool that fails to run as missing', () => {
    const { missing } = missingToolsOf(() => ({ status: 127 }));
    assert.equal(missing.length, 2);
  });
});

describe('the stages a person watches', () => {
  it('has a fixed, small number of named stages', () => {
    assert.equal(STAGES.length, 4);
    assert.deepEqual(STAGES.map(stage => stage.id), ['download', 'unpack', 'dependencies', 'build']);
  });

  it('puts n of N on every stage', () => {
    for (let index = 0; index < STAGES.length; index += 1) {
      assert.match(stageLineOf(index, STAGES[index], STAGES.length), new RegExp(`^\\[${String(index + 1)}/4\\]`));
      assert.match(stageDoneLineOf(index, STAGES[index], STAGES.length), new RegExp(`^\\[${String(index + 1)}/4\\]`));
    }
  });

  it('states an estimate where there is one and says so where there is not', () => {
    const withEstimate = stageLineOf(0, STAGES[0], STAGES.length);
    assert.match(withEstimate, /about a minute/u);
    const withoutEstimate = stageLineOf(1, STAGES[1], STAGES.length);
    assert.match(withoutEstimate, /no estimate/u);
  });

  it('keeps build-tool jargon out of the stage names', () => {
    for (const stage of STAGES) {
      for (const word of ['pnpm', 'node_modules', 'vendor']) {
        assert.equal(stage.title.toLowerCase().includes(word), false);
      }
    }
  });

  it('leaves one line per finished stage in the scrollback', () => {
    const written = [];
    const reporter = stageReporter({ interactive: true, write: text => written.push(text) });
    reporter.stage(0);
    reporter.done(0);
    reporter.stage(1);
    reporter.done(1);
    assert.equal(written.filter(line => line.trimEnd().endsWith('done')).length, 2);
    assert.equal(written.every(line => line.endsWith('\n')), true);
    assert.equal(written.some(line => line.includes('\r')), false);
  });

  it('writes one plain line per stage to a pipe, with no cursor rewriting', () => {
    const written = [];
    const reporter = stageReporter({ interactive: false, write: text => written.push(text) });
    reporter.stage(0);
    reporter.stage(3);
    assert.equal(written.length, 2);
    assert.equal(written.some(line => line.includes('\r')), false);
  });
});
