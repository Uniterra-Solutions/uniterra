/**
 * Where a password or a passphrase lives, and the fact that it never lives in
 * the list of machines.
 *
 * The record holds a NAME. This module turns that name into a secret, and puts a
 * secret back under a name, using the operating system's own credential store:
 *
 *   macOS  `security add-generic-password` / `find-generic-password` /
 *          `delete-generic-password`
 *   Linux  `secret-tool store` / `lookup` / `clear`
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
 */

import { spawn } from 'node:child_process'

/** The service name the stored secrets are filed under. */
const SERVICE = 'uniterra'

/**
 * Run one program with its arguments, feeding it text on its input.
 * @param options.command - the program.
 * @param options.args - its arguments.
 * @param options.input - what to write to its input.
 * @returns the status and output.
 */
function run({ command, args, input }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', chunk => { stdout += chunk.toString() })
    child.stderr.on('data', chunk => { stderr += chunk.toString() })
    child.on('error', (error) => resolve({ status: 127, stdout: '', stderr: String(error?.message ?? error) }))
    child.on('close', (status) => resolve({ status: status ?? 1, stdout, stderr }))
    if (input !== undefined) child.stdin.end(input)
    else child.stdin.end()
  })
}

/**
 * Store a secret under a name, replacing any earlier value.
 * @param options.ref - the credential name.
 * @param options.secret - the secret.
 * @returns whether it was stored.
 */
export async function storeCredential({ ref, secret }) {
  if (process.platform === 'darwin') {
    const result = await run({ command: 'security', args: ['add-generic-password', '-U', '-a', ref, '-s', SERVICE, '-w', '-'], input: `${secret}\n` })
    return { stored: result.status === 0, detail: result.stderr.trim() }
  }
  if (process.platform === 'linux') {
    const result = await run({ command: 'secret-tool', args: ['store', '--label', `uniterra ${ref}`, 'service', SERVICE, 'account', ref], input: secret })
    return { stored: result.status === 0, detail: result.stderr.trim() }
  }
  return { stored: false, detail: 'this system has no credential store' }
}

/**
 * Read a secret by name.
 * @param options.ref - the credential name.
 * @returns the secret, or undefined when there is none.
 */
export async function readCredential({ ref }) {
  if (process.platform === 'darwin') {
    const result = await run({ command: 'security', args: ['find-generic-password', '-a', ref, '-s', SERVICE, '-w'] })
    if (result.status !== 0) return undefined
    return result.stdout.replace(/\n$/u, '')
  }
  if (process.platform === 'linux') {
    const result = await run({ command: 'secret-tool', args: ['lookup', 'service', SERVICE, 'account', ref] })
    if (result.status !== 0) return undefined
    return result.stdout.replace(/\n$/u, '')
  }
  return undefined
}

/**
 * Delete a secret by name.
 * @param options.ref - the credential name.
 * @returns whether something was deleted.
 */
export async function deleteCredential({ ref }) {
  if (process.platform === 'darwin') {
    const result = await run({ command: 'security', args: ['delete-generic-password', '-a', ref, '-s', SERVICE] })
    return result.status === 0
  }
  if (process.platform === 'linux') {
    const result = await run({ command: 'secret-tool', args: ['clear', 'service', SERVICE, 'account', ref] })
    return result.status === 0
  }
  return false
}

/**
 * The secret a recorded connection needs, if it needs one.
 *
 * A connection that references no credential gets none, which is the ordinary
 * case for a key that needs no passphrase and for a key held by the agent.
 *
 * `supplied` is what the person typed for this one attempt. It is used and then
 * forgotten: a secret typed for one connection is not written anywhere unless
 * the person separately asked for it to be kept, and "not remembered" has to
 * mean nothing is stored rather than something hidden.
 *
 * @param options.entry - the recorded connection.
 * @param options.supplied - a secret typed for this attempt, if one was.
 * @returns the secret, or undefined when none is stored or needed.
 */
export async function resolveCredential({ entry, supplied }) {
  if (typeof supplied === 'string' && supplied !== '') return supplied
  const ref = entry?.auth?.credentialRef
  if (typeof ref !== 'string' || ref === '') return undefined
  return await readCredential({ ref })
}
