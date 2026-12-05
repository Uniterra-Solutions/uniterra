/**
 * The keys this computer already has, and the one sentence a machine without
 * any needs to read.
 *
 * Choosing a key must not mean typing a path to a file the person has to go and
 * find: the keys are where the key tools put them, and this file lists them the
 * way `ssh-keygen -l` describes them, so the fingerprint a person reads here is
 * the fingerprint the far machine shows them.
 *
 * Three rules shape it:
 *
 *   A fingerprint is only comparable if it is the same form both sides print.
 *   `ssh-keygen -l` prints `SHA256:` plus base64 with the padding removed, over
 *   the key's own wire bytes — the same string `fingerprintOf` builds for a host
 *   key. Both come from one function here so the two cannot drift.
 *
 *   A key whose passphrase is missing still has a name and a fingerprint. Its
 *   public half is readable even when its private half is not, so it is listed
 *   with the fact that it needs a passphrase, instead of vanishing from the list
 *   the moment it is encrypted.
 *
 *   A machine with no keys is not shown an empty list. It is told how to make
 *   one and offered the way to point at another file, in the product's own
 *   words.
 *
 * The directory is a parameter, not `homedir()`, so a test — and a run in a
 * scratch directory — lists the keys it was pointed at and never the owner's.
 */

import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

import ssh2 from 'ssh2'

const { utils } = ssh2

/** Where the key tools keep keys when nothing says otherwise. */
export function defaultKeyDirectory() {
  return join(homedir(), '.ssh')
}

/**
 * The fingerprint of a key's public bytes, in the form `ssh-keygen -l` prints.
 *
 * The form matters: a person comparing this against the far machine's own list
 * must see the same text, and this computer's key tools print `SHA256:` base64
 * without padding. Anything else cannot be compared.
 *
 * @param publicBytes - the key's wire-format public blob.
 * @returns the fingerprint.
 */
export function fingerprintOf(publicBytes) {
  return `SHA256:${createHash('sha256').update(publicBytes).digest('base64').replace(/=+$/u, '')}`
}

/**
 * The files in a key directory that are worth offering.
 *
 * A `.pub` file is the public half of a key whose private half may be
 * encrypted, so it is read first: it gives the fingerprint whether or not the
 * private half can be opened. A directory has no key in it, and the files an
 * SSH client keeps beside keys — `known_hosts`, `config`, `authorized_keys` —
 * are not keys a person could choose.
 *
 * @param options.directory - the directory to read.
 * @returns the file names, or an empty list when there is no such directory.
 */
function candidateNames({ directory }) {
  let entries
  try {
    entries = readdirSync(directory, { withFileTypes: true })
  } catch {
    // A machine that has never used SSH has no such directory at all. That is
    // the ordinary "no keys" state, not an error to report.
    return { names: [], readable: false }
  }
  const names = entries
    .filter(entry => entry.isFile() || entry.isSymbolicLink())
    .map(entry => entry.name)
  const publicOnes = names.filter(name => name.endsWith('.pub'))
  const privateOnes = names.filter(name => {
    if (name.endsWith('.pub')) return false
    return /^(id_|identity)/u.test(name)
  })
  return { names: [...privateOnes, ...publicOnes], readable: true }
}

/**
 * The fingerprint a `.pub` file names, or undefined when it names none.
 * @param path - the file.
 * @returns the fingerprint and the key's type.
 */
function fromPublicFile({ path }) {
  let text
  try {
    text = readFileSync(path, 'utf8').trim()
  } catch {
    return undefined
  }
  // The line is `type base64 comment`, which is the wire format in text form.
  const field = text.split(/\s+/u)[1]
  if (field === undefined) return undefined
  let bytes
  try {
    bytes = Buffer.from(field, 'base64')
  } catch {
    return undefined
  }
  return { fingerprint: fingerprintOf(bytes), type: text.split(/\s+/u)[0] ?? 'key' }
}

/** The only two things `ssh2` says when a key is protected by a passphrase. */
const PASSPHRASE_MESSAGES = [
  'Encrypted private OpenSSH key detected, but no passphrase given',
  'OpenSSH key integrity check failed -- bad passphrase?',
]

/**
 * The fingerprint of a private key, read the way the connection reads it.
 *
 * A key whose passphrase is not known is still a key: `parseKey` resolves an
 * `Error` rather than throwing, and that error says whether the file is
 * encrypted. That is the one case where the key still belongs in the list, with
 * the passphrase marked as needed, because hiding it is how a person with a
 * protected key sees an empty list.
 *
 * @param path - the file.
 * @returns the fingerprint and the key's type, or undefined when it cannot be read.
 */
function fromPrivateFile({ path }) {
  let parsed
  try {
    parsed = utils.parseKey(readFileSync(path))
  } catch {
    return undefined
  }
  if (parsed instanceof Error) {
    return PASSPHRASE_MESSAGES.includes(parsed.message)
      ? { needsPassphrase: true }
      : undefined
  }
  const key = Array.isArray(parsed) ? parsed[0] : parsed
  if (key === undefined || typeof key.getPublicSSH !== 'function') return undefined
  return { fingerprint: fingerprintOf(key.getPublicSSH()), type: key.type, needsPassphrase: false }
}

/**
 * The keys this computer has, with the name and fingerprint a person chooses by.
 *
 * A key whose private half is encrypted is listed with its public half's
 * fingerprint and with `needsPassphrase`, because a key that disappears from the
 * list as soon as it is protected is the worst possible list.
 *
 * @param options.directory - where to look; the standard key location by default.
 * @returns the keys, and whether the directory could be read at all.
 */
export function listKeys({ directory = defaultKeyDirectory() } = {}) {
  const { names, readable } = candidateNames({ directory })
  const seen = new Set()
  const keys = []
  for (const name of names) {
    const path = join(directory, name)
    try {
      if (!statSync(path).isFile()) continue
    } catch {
      continue
    }
    const isPublic = name.endsWith('.pub')
    const read = isPublic ? fromPublicFile({ path }) : fromPrivateFile({ path })
    if (read === undefined) continue
    // The private half is read first. Its public half is the same key and the
    // same fingerprint, so the `.pub` only fills in what the private file could
    // not say — the fingerprint of a key nobody can open without its passphrase.
    const stem = name.replace(/\.pub$/u, '')
    const held = keys.find(one => one.stem === stem)
    if (held !== undefined) {
      if (isPublic && (held.fingerprint === undefined || held.fingerprint === null)) {
        held.fingerprint = read.fingerprint
        held.type = read.type ?? held.type
      }
      continue
    }
    const identity = read.fingerprint ?? stem
    if (seen.has(identity)) continue
    seen.add(identity)
    keys.push({
      name,
      stem,
      path,
      type: read.type ?? 'key',
      fingerprint: read.fingerprint ?? null,
      needsPassphrase: read.needsPassphrase === true,
    })
  }
  return {
    keys: keys.map(one => ({
      name: one.name,
      path: one.path,
      type: one.type,
      fingerprint: one.fingerprint,
      needsPassphrase: one.needsPassphrase,
    })),
    readable,
  }
}

/**
 * The sentence a machine with no keys reads.
 *
 * It says what is true (there are none here), what to do (make one), and that
 * pointing at another file is allowed — the three things an empty list leaves a
 * person without.
 *
 * @returns the sentence and the action it names.
 */
export function noKeysSentence() {
  return {
    sentence: '這台機器上找不到 SSH key。你可以先建立一個，或指定既有的 key 檔。',
    hint: '建立一個 key，或指定既有的 key 檔',
    nextStep: '建立一個 key，或指定既有的 key 檔',
  }
}
