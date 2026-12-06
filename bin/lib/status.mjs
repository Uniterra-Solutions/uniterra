/**
 * What `status` tells a person, and an agent, about what is running.
 *
 * The old answer was a pid and an address, and a clean "stopped" when the record
 * was missing — even if something was in fact served. That answer is not wrong,
 * it is incomplete, and the incompleteness is exactly the part a person cannot
 * see. So this module phrases the reading the way the question is asked:
 * "how many of these are running, and who started them".
 *
 * Three rules shape it:
 *
 *   - one service is one sentence; several are one line each, and only then is a
 *     suggestion worth making (REQ-F-F9-1, REQ-F-F9-3);
 *   - a service the product knows about but cannot inspect is named, never
 *     dropped (I5, REQ-F-F9-2);
 *   - nothing here signals anything.
 */

/** How each way of starting a backend is said in a sentence. */
const ORIGINS = Object.freeze({
  cli: 'the command line',
  desktop: 'the desktop app',
  unknown: 'something this product cannot name',
});

/**
 * A moment as the user reads it: today at 16:15, yesterday at 09:02, or a date.
 * @param {string} iso - the moment.
 * @param {Date} [now] - the clock.
 * @returns {string} the text.
 */
export function momentTextOf(iso, now = new Date()) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return 'at an unknown time';
  const clock = at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(at, now)) return `today at ${clock}`;
  const yesterday = new Date(now.getTime() - 86_400_000);
  if (sameDay(at, yesterday)) return `yesterday at ${clock}`;
  return `${at.toISOString().slice(0, 10)} at ${clock}`;
}

/**
 * The sentence for one service.
 * @param {object} service - a service entry.
 * @param {Date} now - the clock.
 * @returns {string} the text.
 */
export function serviceLineOf(service, now = new Date()) {
  const origin = ORIGINS[service.startedBy] ?? ORIGINS.unknown;
  return `${momentTextOf(service.startedAt, now)}, opened by ${origin}`;
}

/**
 * The whole reading as the lines a person reads.
 * @param {object} options - the reading.
 * @param {{services: object[], unseen: object[], count: number}} options.services - the services.
 * @param {string} [options.recordState] - the gateway record's state, for the stopped case.
 * @returns {string[]} the lines.
 */
export function serviceLinesOf({ services, recordState }) {
  const now = new Date();
  const lines = [];
  if (services.count === 0 && services.unseen.length === 0) {
    lines.push(
      recordState === 'stopped'
        ? 'uniterra is not running a background service'
        : 'uniterra is not running a background service',
    );
    return lines;
  }
  if (services.count === 1 && services.unseen.length === 0) {
    lines.push('uniterra is running 1 background service');
    lines.push(`  ${serviceLineOf(services.services[0], now)}`);
    return lines;
  }
  if (services.count > 0) {
    lines.push(`uniterra is running ${String(services.count)} background services`);
    for (const service of services.services) lines.push(`  ${serviceLineOf(service, now)}`);
  }
  for (const missed of services.unseen) {
    // Named, not dropped: the product sees the record and cannot see inside it.
    lines.push('  another one is known to be running, and this product cannot inspect it');
  }
  if (services.count > 1) {
    lines.push(
      '  Suggestion: closing an extra one frees memory. This product never closes anything for you.',
    );
  }
  return lines;
}

/**
 * The reading as JSON, carrying the same fields an agent needs to answer
 * "how many are running" without parsing prose (REQ-F-F9-1, REQ-A-J-2).
 * @param {object} options - the reading.
 * @param {object} options.status - the gateway status.
 * @param {{services: object[], unseen: object[], count: number}} options.services - the services.
 * @returns {object} the JSON body.
 */
export function statusJsonOf({ status, services }) {
  return {
    ...status,
    services: {
      count: services.count,
      entries: services.services.map((service) => ({
        pid: service.pid,
        startedAt: service.startedAt,
        startedBy: service.startedBy,
        ...(service.origin === undefined ? {} : { origin: service.origin }),
        ...(service.version === undefined ? {} : { version: service.version }),
      })),
      unseen: services.unseen.map((missed) => ({ pid: missed.pid, reason: missed.reason })),
    },
  };
}
