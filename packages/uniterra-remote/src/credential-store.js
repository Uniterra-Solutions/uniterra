/**
 * Where a secret is really kept, and the fact that it is kept in the operating
 * system's own store rather than in a file this product can read.
 *
 * Answering "does the remote feature still exist without this file?" — no part
 * of the feature a person does on purpose is here: the name a secret is filed
 * under is decided in the core (`bin/lib/remote/credential.mjs`), and so is the
 * question of whether to keep one at all. What is here is the I/O: one program
 * per platform, called the same way.
 *
 * That is exactly why it is a component. A store on a different system — a
 * different keychain, a user-space secret service, an age-encrypted file — would
 * replace this file and nothing else. The feature would go on asking for a
 * password, storing it under a name, and reading it back.
 *
 * Two details are the whole reason this file exists rather than a one-line call
 * to a shell:
 *
 *   The secret goes in on standard input, never as an argument. A command line is
 *   visible to every process on the machine through `ps`, so a secret passed as
 *   an argument is a secret published.
 *
 *   Nothing is cached. A resolved secret is returned to the caller and forgotten
 *   here, so there is no second copy in this process to leak or to go stale.
 *
 *   macOS  `security add-generic-password` / `find-generic-password` /
 *          `delete-generic-password`
 *   Linux  `secret-tool store` / `lookup` / `clear`
 */

import { spawn } from 'node:child_process';

/** The service name the stored secrets are filed under. */
const SERVICE = 'uniterra';

/**
 * Run one program with its arguments, feeding it text on its input.
 * @param options.command - the program.
 * @param options.args - its arguments.
 * @param options.input - what to write to its input.
 * @returns the status and output.
 */
function run({ command, args, input }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (error) =>
      resolve({ status: 127, stdout: '', stderr: String(error?.message ?? error) }),
    );
    child.on('close', (status) => resolve({ status: status ?? 1, stdout, stderr }));
    if (input !== undefined) child.stdin.end(input);
    else child.stdin.end();
  });
}

/**
 * Store a secret under a name, replacing any earlier value.
 * @param options.ref - the credential name.
 * @param options.secret - the secret.
 * @returns whether it was stored.
 */
export async function storeCredential({ ref, secret }) {
  if (process.platform === 'darwin') {
    const result = await run({
      command: 'security',
      args: ['add-generic-password', '-U', '-a', ref, '-s', SERVICE, '-w', '-'],
      input: `${secret}\n`,
    });
    return { stored: result.status === 0, detail: result.stderr.trim() };
  }
  if (process.platform === 'linux') {
    const result = await run({
      command: 'secret-tool',
      args: ['store', '--label', `uniterra ${ref}`, 'service', SERVICE, 'account', ref],
      input: secret,
    });
    return { stored: result.status === 0, detail: result.stderr.trim() };
  }
  return { stored: false, detail: 'this system has no credential store' };
}

/**
 * Read a secret by name.
 * @param options.ref - the credential name.
 * @returns the secret, or undefined when there is none.
 */
export async function readCredential({ ref }) {
  if (process.platform === 'darwin') {
    const result = await run({
      command: 'security',
      args: ['find-generic-password', '-a', ref, '-s', SERVICE, '-w'],
    });
    if (result.status !== 0) return undefined;
    return result.stdout.replace(/\n$/u, '');
  }
  if (process.platform === 'linux') {
    const result = await run({
      command: 'secret-tool',
      args: ['lookup', 'service', SERVICE, 'account', ref],
    });
    if (result.status !== 0) return undefined;
    return result.stdout.replace(/\n$/u, '');
  }
  return undefined;
}

/**
 * Delete a secret by name.
 * @param options.ref - the credential name.
 * @returns whether something was deleted.
 */
export async function deleteCredential({ ref }) {
  if (process.platform === 'darwin') {
    const result = await run({
      command: 'security',
      args: ['delete-generic-password', '-a', ref, '-s', SERVICE],
    });
    return result.status === 0;
  }
  if (process.platform === 'linux') {
    const result = await run({
      command: 'secret-tool',
      args: ['clear', 'service', SERVICE, 'account', ref],
    });
    return result.status === 0;
  }
  return false;
}
