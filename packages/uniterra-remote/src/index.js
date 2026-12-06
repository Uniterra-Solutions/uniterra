/**
 * The remote bundle's entry.
 *
 * Answering "does the remote feature still exist without this bundle?" — yes,
 * partly, and the part that goes is the part that reaches another machine:
 * listing machines, choosing one, listing this computer's keys and the sentences
 * every failure is written in are the core's and work with this bundle absent.
 * Everything here is replaceable behind the one port `bin/lib/remote-transport.js`
 * defines, and `ssh2` is the whole reason this is a bundle at all: the profile
 * that needs an SSH client declares it here rather than the core carrying one.
 *
 * The bundle carries no plugin rows of its own: reaching another machine is a
 * command and a tunnel, not a service the launcher mounts.
 */

export * from './credentials.js';
export * from './remote-lifecycle.js';
export * from './tunnel.js';
