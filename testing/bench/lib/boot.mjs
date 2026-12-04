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
 *   exited    the launcher exited zero without the tree reaching ready. That is
 *             not a failed start: a verb that launches the application and ends
 *             the start with its code (`uniterra desktop`) is a start that
 *             deliberately ends this way, so it gets its own outcome and no
 *             failure message.
 *   failed    the launcher exited non-zero before the tree reached ready. The
 *             exit code, the signal and the output are the result; the message is
 *             the application's own last diagnostic.
 *
 * A launcher that neither becomes ready nor exits inside the boot window is a
 * bench failure, not a failed start: it is reported as a `BenchFault` and never
 * as a sample result. The same holds for a launcher that cannot be run at all,
 * for an observer row the launcher rejects, and for a sample whose budget runs
 * out — the compose pre-flight and the observation window are both bounded by
 * the sample's deadline, so a slow machine is a `budget-exhausted` fault rather
 * than a result that looks complete.
 */

import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join, sep } from 'node:path';
import { repoRoot } from './bundled-manifest.mjs';
import { fault } from './fault.mjs';

/** The row the bench inserts to observe readiness; it contributes no plugin. */
const observerId = 'bench-readiness-observer';

/** The terminal entry the `shell` launch mode runs, exactly as a user runs it. */
const shellEntryPath = join(repoRoot, 'bin', 'uniterra');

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
 * Stage a copy of the repository's vendored launcher inside one scratch machine.
 *
 * The launcher's installation anchor is derived from its own `package.json`
 * (`INSTALL_ANCHOR` in `apps/cli/src/profile-boot.ts`), and the product's
 * `locateRepository` searches above it. Running the launcher from the repository
 * would make every machine's search find this repository as a checkout, so a
 * machine that carries no checkout would build the real one, and a profile whose
 * own bundle is linked from the tree would resolve the tree rather than the
 * machine. The copy puts the anchor in the scratch directory: the machine's own
 * checkout is the only one above it, and the startup check resolves the profile's
 * copies rather than a global install.
 * @param root - the machine's scratch root.
 * @returns the staged launcher's absolute entry path.
 * @throws {import('./fault.mjs').BenchFault} when the vendored launcher is not built.
 */
export function stageVendoredLauncher(root) {
  const source = join(repoRoot, 'vendor', 'dsh-harness', 'apps', 'cli');
  const entry = join(source, 'lib', 'bin.js');
  if (!existsSync(entry)) {
    throw fault('launcher-unavailable', 'the repository\'s vendored launcher is not built, so the machine cannot be booted from a copy outside the checkout: ' + entry);
  }
  const directory = join(root, 'launcher');
  mkdirSync(directory, { recursive: true });
  cpSync(join(source, 'lib'), join(directory, 'lib'), { recursive: true });
  cpSync(join(source, 'package.json'), join(directory, 'package.json'));
  symlinkSync(join(source, 'node_modules'), join(directory, 'node_modules'), 'dir');
  chmodSync(join(directory, 'lib', 'bin.js'), 0o755);
  return join(directory, 'lib', 'bin.js');
}

/**
 * Stage a copy of the product's delivery inside one scratch machine.
 *
 * The terminal entry derives its installation root from its own path
 * (`bin/uniterra` → the directory above `bin/`), and that root is what its
 * installer links profiles to and what the desktop verb's `locateRepository`
 * searches above. Running the entry from the repository therefore relinks every
 * machine's own bundles to this checkout, and the verb finds a checkout where
 * the machine was meant to have none. This copy puts the entry's root in the
 * scratch directory: the installer links the machine's own bundles to the copy,
 * and no checkout exists above it. Only the delivery is copied — no
 * `vendor/dsh-harness` and no `scripts/build-vendored-dsh.mjs` — because that is
 * exactly the difference between a delivery and a checkout.
 * @param root - the machine's scratch root.
 * @returns the staged delivery's root and its terminal entry.
 * @throws {import('./fault.mjs').BenchFault} when the repository's entry is absent.
 */
export function stageDeliveryCli(root) {
  const delivery = join(root, 'delivery');
  const entry = join(repoRoot, 'bin', 'uniterra');
  if (!existsSync(entry)) {
    throw fault('launcher-unavailable', 'the repository carries no terminal entry, so the machine cannot be booted from a delivery copy: ' + entry);
  }
  const skipNodeModules = (source) => !source.split(sep).includes('node_modules');
  for (const relative of ['bin', 'scripts/install-uniterra.mjs', 'scripts/build-bundled.mjs', 'manifests', 'profiles', 'packages', 'package.json']) {
    cpSync(join(repoRoot, relative), join(delivery, relative), { recursive: true, filter: skipNodeModules });
  }
  chmodSync(join(delivery, 'bin', 'uniterra'), 0o755);
  return { root: delivery, entry: join(delivery, 'bin', 'uniterra') };
}

/**
 * Quote one string as a POSIX shell word.
 * @param text - the string.
 * @returns the quoted word.
 */
function shellQuote(text) {
  return "'" + String(text).replace(/'/g, "'\\''") + "'";
}

/**
 * The absolute path of the launcher a boot names.
 *
 * The `shell` launch mode must not recurse into its own shim: the terminal entry
 * execs the launcher by name from PATH, and PATH is about to hold the bench's
 * shim under that name. The real executable is therefore resolved here, before
 * the shim exists.
 * @param launcher - a path, or a name to look up on PATH.
 * @returns the absolute path, or undefined when the name cannot be found.
 */
function resolveLauncher(launcher) {
  if (launcher.includes('/')) return launcher;
  const found = spawnSync('sh', ['-c', 'command -v -- "$1"', 'sh', launcher], { encoding: 'utf8' });
  const path = String(found.stdout ?? '').trim();
  return path === '' ? undefined : path;
}

/**
 * Write the launcher shim the `shell` launch mode needs.
 *
 * The terminal entry execs `dsh` from PATH, so the bench cannot hand it
 * `--patch`. It puts one `dsh` on the machine's PATH instead: that name resolves
 * to the real launcher plus the same readiness-observer row profile mode adds with
 * `--patch`, and the shell's own call is handed over unchanged. The shell still
 * runs as the user runs it — the shim adds an observation, not a behaviour.
 * @param options - where the shim goes and what it must add.
 * @param options.directory - the directory to put the name `dsh` in.
 * @param options.path - the shim's absolute path.
 * @param options.launcher - the real launcher, a path or a PATH name.
 * @param options.overlayPath - the readiness-observer overlay.
 * @throws {import('./fault.mjs').BenchFault} when the launcher cannot be resolved.
 */
function writeLauncherShim({ directory, path, launcher, overlayPath }) {
  const real = resolveLauncher(launcher);
  if (real === undefined) {
    throw fault(
      'launcher-unavailable',
      'the terminal entry hands over to ' + JSON.stringify(launcher) + ' from PATH, but no such launcher was found, so the bench cannot add its readiness observer: ' + shellEntryPath,
      { launcher },
    );
  }
  mkdirSync(directory, { recursive: true });
  writeFileSync(path, [
    '#!/bin/sh',
    '# The bench\'s launcher shim: the terminal entry execs `dsh` from PATH, and',
    '# this is that name. It adds the same readiness-observer row that profile mode',
    '# adds with --patch, then hands the launcher the shell\'s call unchanged.',
    'exec ' + shellQuote(real) + ' --patch ' + shellQuote(overlayPath) + ' "$@"',
    '',
  ].join('\n'));
  chmodSync(path, 0o755);
}

/**
 * Compose one profile without mounting it, so a machine that cannot even be
 * composed is told apart from a bench overlay the launcher rejects.
 *
 * The pre-flight is bounded by the sample's own deadline, not by a constant of
 * its own: it runs before the boot window starts, and a compose that outlives
 * the sample leaves no time to observe anything, so it is a `budget-exhausted`
 * fault rather than a pre-flight that came back non-zero.
 * @param options - the launcher, home, profile and optional overlay.
 * @param options.deadline - the sample's deadline, in epoch milliseconds.
 * @returns {{ status: number | null, signal: string | null, output: string }} the run.
 * @throws {import('./fault.mjs').BenchFault} when the sample's budget is used up.
 */
function composeWithoutMounting({ launcher, home, profile, patchPath, deadline }) {
  const args = ['--profile', profile, '--dump-config'];
  if (patchPath !== undefined) args.push('--patch', patchPath);
  const command = launcher + ' ' + args.join(' ');
  const remaining = deadline - Date.now();
  if (remaining <= 0) {
    throw fault(
      'budget-exhausted',
      'the sample\'s budget was used up before the compose pre-flight could run, so the boot could not be observed: ' + command,
      { command, remainingMs: remaining },
    );
  }
  const result = spawnSync(launcher, args, {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    timeout: remaining,
    env: { ...process.env, DSH_HOME: home, DSH_TELEMETRY_DISABLED: '1' },
  });
  if (result.error?.code === 'ETIMEDOUT') {
    throw fault(
      'budget-exhausted',
      'the sample\'s budget ran out while the compose pre-flight was still running after ' + String(remaining) + 'ms, so the boot could not be observed: ' + command,
      { command, timeoutMs: remaining, output: String(result.stdout ?? '') + String(result.stderr ?? '') },
    );
  }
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
 * @param options.deadline - the sample's deadline in epoch milliseconds; the
 *   compose pre-flight and the observation window are both bounded by it.
 * @param options.launch - `profile` (the launcher with a profile flag, the
 *   default) or `shell` (run the terminal entry, `bin/uniterra`).
 * @param options.shellEntry - the terminal entry a `shell` boot runs; the
 *   repository's by default, or a copy staged inside the machine so its
 *   installation root carries no checkout.
 * @param options.args - the inner arguments the launcher hands to the booted application.
 * @param options.userHome - the scratch directory the boot uses as `HOME`; the
 *   desktop application the verb installs lands there, never in the real home.
 * @param options.toolsDirectory - a directory first on the boot's `PATH` holding
 *   the bench's stand-in `open`, so the verb never launches a real application.
 * @param options.limits - the bench's timing constants.
 * @returns {Promise<object>} the boot result.
 * @throws {import('./fault.mjs').BenchFault} when the bench cannot observe the boot.
 */
export async function bootProfile({
  launcher, home, profile, scratchRoot, phase, windowMs, limits, deadline = Date.now() + windowMs,
  launch = 'profile', args = [], userHome, toolsDirectory, shellEntry = shellEntryPath,
}) {
  const observerPath = join(scratchRoot, 'readiness-observer.mjs');
  const overlayPath = join(scratchRoot, 'boot-' + phase + '.patch.yml');
  const markerPath = join(scratchRoot, 'boot-' + phase + '.ready');
  writeFileSync(observerPath, observerSource);
  writeFileSync(overlayPath, renderOverlay(observerPath, markerPath));

  let shimDirectory;
  if (launch === 'shell') {
    // The terminal entry runs the installer itself and then hands over; there is
    // no `--profile` call for the bench to compose, so a machine the installer
    // cannot prepare is the boot's own `failed` result (the shell's exit code and
    // message), never a bench fault.
    shimDirectory = join(scratchRoot, 'launcher-path');
    writeLauncherShim({ directory: shimDirectory, path: join(shimDirectory, 'dsh'), launcher, overlayPath });
  } else {
    const plain = composeWithoutMounting({ launcher, home, profile, deadline });
    if (plain.status === 0) {
      const patched = composeWithoutMounting({ launcher, home, profile, patchPath: overlayPath, deadline });
      if (patched.status !== 0) {
        throw fault(
          'overlay-rejected',
          'the launcher rejects the bench\'s readiness overlay on a machine it can otherwise compose, so no boot can be observed: ' +
            launcher + ' --profile ' + profile + ' --dump-config --patch ' + overlayPath,
          { exitCode: patched.status, signal: patched.signal, output: patched.output.slice(-4000) },
        );
      }
    }
  }

  rmSync(markerPath, { force: true });
  const startedAt = Date.now();
  const observeUntil = Math.min(startedAt + windowMs, deadline);
  if (observeUntil <= startedAt) {
    throw fault(
      'budget-exhausted',
      'the sample\'s budget was used up before the boot could start, so nothing was observed: ' +
        launcher + ' --profile ' + profile + ' (home ' + home + ')',
      { phase, windowMs, remainingMs: deadline - startedAt },
    );
  }
  const pathEntries = [toolsDirectory, shimDirectory, process.env.PATH]
    .filter(entry => typeof entry === 'string' && entry !== '');
  const env = {
    ...process.env,
    DSH_HOME: home,
    DSH_TELEMETRY_DISABLED: '1',
    // The product installs the application under the user's home, so the boot
    // is given a scratch one: the real `~/Applications` is never read or
    // written by a sample.
    ...(userHome === undefined ? {} : { HOME: userHome }),
    // The stand-in `open` is first, so the verb's own `spawnSync('open', …)`
    // (resolved through PATH) reaches the bench, not LaunchServices.
    PATH: pathEntries.join(delimiter),
    ...(shimDirectory === undefined ? {} : {
      // The shell resolves its launcher itself, and it prefers the delivery's
      // own vendored CLI to a name on PATH. Naming the shim explicitly keeps
      // this sample's launcher the bench's: the shim is the launcher seam, not
      // a machine default (`bin/lib/paths.mjs` `launcherOf`).
      UNITERRA_DSH: join(shimDirectory, 'dsh'),
    }),
  };
  const child = launch === 'shell'
    ? spawn(shellEntry, args, { cwd: dirname(shellEntry) === join(repoRoot, 'bin') ? scratchRoot : dirname(dirname(shellEntry)), env, stdio: ['pipe', 'pipe', 'pipe'] })
    : spawn(launcher, ['--profile', profile, '--patch', overlayPath, ...args], { cwd: scratchRoot, env, stdio: ['pipe', 'pipe', 'pipe'] });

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
    for (;;) {
      if (settled) return 'settled';
      if (existsSync(markerPath)) return 'ready';
      if (Date.now() >= observeUntil) return 'timeout';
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
    // The observation window is `min(the boot's own window, the sample's
    // deadline)`: when the two coincide, the sample's budget is what ran out,
    // not the boot's window, and the two faults are not the same failure.
    const exhausted = observeUntil === deadline;
    throw fault(
      exhausted ? 'budget-exhausted' : 'boot-not-observable',
      (exhausted
        ? 'the sample\'s budget ran out after ' + String(observeUntil - startedAt) + 'ms and the application had neither reached its ready state nor exited, so the boot could not be observed: '
        : 'the application neither reached its ready state nor exited within ' + String(windowMs) + 'ms, so the boot could not be observed: ') +
        launcher + ' --profile ' + profile + ' (home ' + home + ')',
      {
        phase,
        windowMs,
        ...(exhausted ? { remainingMs: deadline - Date.now() } : {}),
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
  // Zero exit without readiness is a launch that ended the start, not a failure:
  // `uniterra desktop` launches the application and returns its code, so the
  // tree never mounts under the CLI. Only a non-zero ending is a failed start.
  const outcome = ready ? 'started' : code === 0 ? 'exited' : 'failed';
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
