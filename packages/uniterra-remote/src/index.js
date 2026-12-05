/**
 * The remote bundle's entry.
 *
 * The bundle carries no plugin rows of its own: reaching another machine is a
 * command and a tunnel, not a service the launcher mounts. It is a bundle so the
 * dependency on an SSH client lives in the profile that needs it rather than in
 * the core.
 */

export * from './tunnel.js'
export * from './remote-lifecycle.js'
export * from './credentials.js'
