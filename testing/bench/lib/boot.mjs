/**
 * One boot of the application on a machine, and the one state it leaves.
 *
 * The bench starts the application the way a user's shell does — the `dsh`
 * launcher with a profile name and a `DSH_HOME` — and waits for an observable
 * state instead of assuming one:
 *
 *   started   the tree mounted and reached its ready state. Observed through the
 *             launcher's own readiness service, which a bench-owned observer row
 *             subscribes to (the observer contributes no plugin and writes only
 *             a marker file). The bench then lets the application settle for the
 *             grace period, ends it, and reclaims it.
 *   failed    the launcher exited before the tree reached ready. The exit code,
 *             the signal and the output are the result; the message is the
 *             application's own last diagnostic.
 *
 * A launcher that neither becomes ready nor exits inside the boot window is a
 * bench failure, not a failed start: it is reported as a `BenchFault` and never
 * as a sample result. The same holds for a launcher that cannot be run at all,
 * and for an observer row the launcher rejects.
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fault } from './fault.mjs';

/** The row the bench inserts to observe readiness; it contributes no plugin. */
const observerId = 'bench-readiness-observer';

/** The observer's own source, written into the scratch machine, never into the repository. */
const observerSource = `/**
 * The bench's readiness observer: one row that subscribes to the launcher's
 * readiness service and writes a marker file when the tree has mounted.
 * It provides nothing, changes no config and touches no plugin state.
 */
import { writeFileSync } from 'node:fs';

export const name = ${JSON.stringify(observerId)};

export const inject = ['appReady'];

export function apply(ctx, config) {
  ctx.appReady.onReady(() => {
    try {
      writeFileSync(config.marker, String(Date.now()));
    } catch {
      // A marker that cannot be written is a bench failure the taker sees as a
      // boot that never became ready; it must not be able to break the tree.
    }
  });
}
`;

/** How much of one output stream a result keeps. */
const streamLimit = 256 * 1024;

/**
 * Wait for a number of milliseconds.
 * @param ms - the delay.
 * @returns a promise resolving after the delay.
 */
function sleep(ms) {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

/**
 * The lines of a captured stream, without the trailing blank.
 * @param text - the captured stream.
 * @returns the lines, capped to the tail of the stream.
 */
function lines(text) {
  const kept = text.length <= streamLimit ? text : text.slice(-streamLimit);
  return kept.split('\n').filter((line, index, all) => !(line.trim() === '' && index === all.length - 1));
}

/**
 * Render the patch overlay that inserts the readiness observer.
 * @param observerPath - the observer module's absolute path.
 * @param markerPath - the marker file the observer writes on ready.
 * @returns the overlay file's text.
 */
function renderOverlay(observerPath, markerPath) {
  return [
    '# The bench\'s one overlay: a row that writes a readiness marker. It is not',
    '# part of the machine\'s plugin set and contributes no plugin.',
    '- insert:',
    '    - id: ' + observerId,
    '      name: ' + JSON.stringify(observerPath),
    '      config:',
    '        marker: ' + JSON.stringify(markerPath),
    '',
  ].join('\n');
}

/**
 * Compose one profile without mounting it, so a machine that cannot even be
 * composed is told apart from a bench overlay the launcher rejects.
 * @param options - the launcher, home, profile and optional overlay.
 * @returns {{ status: number | null, signal: string | null, output: string }} the run.
 */
function composeWithoutMounting({ launcher, home, profile, patchPath }) {
  const args = ['--profile', profile, '--dump-config'];
  if (patchPath !== undefined) args.push('--patch', patchPath);
  const result = spawnSync(launcher, args, {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    timeout: 60000,
    env: { ...process.env, DSH_HOME: home, DSH_TELEMETRY_DISABLED: '1' },
  });
  return {
    status: result.status,
    signal: result.signal,
    output: String(result.stdout ?? '') + String(result.stderr ?? ''),
  };
}

/**
 * Start one boot and observe it.
 * @param options - the machine, the launcher and the budget for this boot.
 * @param options.launcher - the `dsh` executable (a path or a `PATH` name).
 * @param options.home - the absolute Harness home.
 * @param options.profile - the profile to boot.
 * @param options.scratchRoot - the machine's scratch directory (cwd, overlay, markers).
 * @param options.phase - the boot's phase label (`A`, `B`, `C`).
 * @param options.windowMs - how long the boot may take to become observable.
 * @param options.args - the inner arguments the launcher hands to the booted application.
 * @param options.limits - the bench's timing constants.
 * @returns {Promise<object>} the boot result.
 * @throws {import('./fault.mjs').BenchFault} when the bench cannot observe the boot.
 */
export async function bootProfile({ launcher, home, profile, scratchRoot, phase, windowMs, limits, args = [] }) {
  const observerPath = join(scratchRoot, 'readiness-observer.mjs');
  const overlayPath = join(scratchRoot, 'boot-' + phase + '.patch.yml');
  const markerPath = join(scratchRoot, 'boot-' + phase + '.ready');
  writeFileSync(observerPath, observerSource);
  writeFileSync(overlayPath, renderOverlay(observerPath, markerPath));

  const plain = composeWithoutMounting({ launcher, home, profile });
  if (plain.status === 0) {
    const patched = composeWithoutMounting({ launcher, home, profile, patchPath: overlayPath });
    if (patched.status !== 0) {
      throw fault(
        'overlay-rejected',
        'the launcher rejects the bench\'s readiness overlay on a machine it can otherwise compose, so no boot can be observed: ' +
          launcher + ' --profile ' + profile + ' --dump-config --patch ' + overlayPath,
        { exitCode: patched.status, signal: patched.signal, output: patched.output.slice(-4000) },
      );
    }
  }

  rmSync(markerPath, { force: true });
  const startedAt = Date.now();
  const child = spawn(launcher, ['--profile', profile, '--patch', overlayPath, ...args], {
    cwd: scratchRoot,
    env: { ...process.env, DSH_HOME: home, DSH_TELEMETRY_DISABLED: '1' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    stdout += chunk;
    if (stdout.length > 2 * streamLimit) stdout = stdout.slice(-streamLimit);
  });
  child.stderr.on('data', chunk => {
    stderr += chunk;
    if (stderr.length > 2 * streamLimit) stderr = stderr.slice(-streamLimit);
  });

  let exit = null;
  const exited = new Promise(resolve => {
    child.once('exit', (code, signal) => {
      if (exit === null) exit = { code, signal };
      resolve('exit');
    });
    child.once('error', error => {
      if (exit === null) exit = { error };
      resolve('error');
    });
  });

  let settled = false;
  const becameReady = (async () => {
    const deadline = startedAt + windowMs;
    for (;;) {
      if (settled) return 'settled';
      if (existsSync(markerPath)) return 'ready';
      if (Date.now() >= deadline) return 'timeout';
      await sleep(limits.pollMs);
    }
  })();

  const first = await Promise.race([becameReady, exited.then(() => 'exit')]);
  settled = true;
  const ready = first === 'ready' || (first === 'exit' && existsSync(markerPath));
  let readyAfterMs = null;

  if (first === 'error' || (first === 'exit' && exit?.error !== undefined)) {
    throw fault(
      'launcher-unavailable',
      'the launcher could not be run, so no boot was observed: ' + launcher,
      { error: String(exit?.error?.message ?? 'unknown spawn failure'), stderr: lines(stderr) },
    );
  }

  let terminatedBy = 'itself';
  let elapsedMs = Date.now() - startedAt;
  if (ready) {
    readyAfterMs = Date.now() - startedAt;
    await sleep(limits.graceMs);
    if (exit === null) {
      child.kill('SIGTERM');
      const ended = await Promise.race([exited, sleep(limits.killMs).then(() => 'still-running')]);
      if (ended === 'still-running') {
        child.kill('SIGKILL');
        await exited;
        terminatedBy = 'bench-sigkill';
      } else {
        terminatedBy = 'bench-sigterm';
      }
    }
    elapsedMs = Date.now() - startedAt;
  } else if (first === 'timeout') {
    child.kill('SIGKILL');
    await exited;
    throw fault(
      'boot-not-observable',
      'the application neither reached its ready state nor exited within ' + String(windowMs) + 'ms, so the boot could not be observed: ' +
        launcher + ' --profile ' + profile + ' (home ' + home + ')',
      {
        phase,
        windowMs,
        stdout: lines(stdout),
        stderr: lines(stderr),
        exitCode: exit?.code ?? null,
        signal: exit?.signal ?? null,
      },
    );
  }
  child.stdin?.end();

  const code = exit?.code ?? null;
  const signal = exit?.signal ?? null;
  const outcome = ready ? 'started' : 'failed';
  const stderrLines = lines(stderr);
  const diagnosticLines = stderrLines.filter(line => line.trim() !== '' && !line.startsWith('dsh: skipping profile bundle '));
  const message = outcome === 'failed'
    ? (diagnosticLines.at(-1) ?? lines(stdout).at(-1) ?? 'the launcher exited before the tree reached its ready state and wrote nothing')
    : null;
  return {
    phase,
    outcome,
    ready,
    readyAfterMs,
    exitCode: code,
    signal,
    elapsedMs,
    terminatedBy,
    windowMs,
    stdout: lines(stdout),
    stderr: stderrLines,
    failure: outcome === 'failed' ? { message, lines: diagnosticLines } : null,
  };
}
