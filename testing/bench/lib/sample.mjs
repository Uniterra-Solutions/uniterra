/**
 * One sample's description, normalised into the machine states the bench can
 * place.
 *
 * A description is a single flat statement of a machine, never one of two fixed
 * variants:
 *
 *   set          the machine before the first boot: the bundled set the manifest
 *                declares, with named deviations — members absent, at another
 *                version, with files removed, with declared requirements that
 *                conflict, or not selected; plus the user-installed plugins on
 *                the machine;
 *   advance      an optional move from that machine to a second one on the same
 *                scratch home: a second state, and/or the app's own install
 *                phase (what an update does to a home);
 *   userAction   an optional thing the user does after the last boot: remove a
 *                user-installed plugin, or keep a disabled one;
 *   checkout     an optional checkout the machine carries: the build entry it
 *                carries and how that entry ends, the launch artifacts already on
 *                the machine, and a build record placed before the first boot.
 *                This is the machine the `desktop` verb needs to reach its build,
 *                and it is orthogonal to `set` because a checkout is not a plugin;
 *   application  an optional desktop application the machine carries: what has
 *                been published (record and bundle), what is installed under the
 *                boot's `HOME`, what the packaging stand-in does, what the
 *                stand-in `open` does, and which development bundle sits in the
 *                applications directory. It is placed after the home exists and
 *                is orthogonal to `set` because an application is not a plugin;
 *   icon         an optional stand-in for the app-icon service: the placed bundle
 *                still imports, and the artwork it answers is not on disk, so a
 *                publication that reads it must refuse by name. It is orthogonal
 *                to `set` because it changes a service's answer, not the set;
 *   environment  an optional environment the machine already carries: a record
 *                whose pieces are missing (`environment-broken`), so a consumer
 *                that awaits `ready` is refused. Without it the boot provisions
 *                the environment like every other machine.
 *
 * An empty `set` is the declared bundled set exactly: every member present at
 * the version the manifest pins, every member selected, no user plugins. A
 * field the description does not carry is not a deviation. An `advance.set` is
 * the second machine described the same way and replaces the first one's
 * description entirely (that is how a member removed from the machine is put
 * back by an update); an `advance` without a `set` leaves the machine as the
 * first boot left it and only runs the install phase.
 *
 * Nothing here decides whether a machine is *startable*: it only decides whether
 * it can be built. A description that cannot be placed is a bench fault, not a
 * business failure.
 */

import { ownPackageDir } from './bundled-manifest.mjs';
import { describeApplication, describeIcon } from './desktop-app.mjs';
import { describeEnvironment } from './environment.mjs';
import { fault } from './fault.mjs';

/** The fields a set description may carry; anything else is a typo the bench must not swallow. */
const setFields = ['absent', 'version', 'files', 'declares', 'notComposed', 'user'];

/** The declared-requirement fields a member may be given; the ones the check compares. */
const declaredFields = ['engines', 'peerDependencies', 'dependencies'];

/** What a user may do to a disabled plugin: the two dispositions the PRD gives them. */
const userActions = ['keep', 'remove'];

/** How the application is started: through the launcher's profile flag, or through the terminal entry. */
const launchModes = ['profile', 'shell'];

/** The fields a checkout description may carry. */
const checkoutFields = ['build', 'artifacts', 'record'];

/** The fields the build entry's description may carry. */
const buildFields = ['outcome', 'status', 'signal', 'produces'];

/** How a build entry may end: exit 0, exit a non-zero code, or be killed by a signal. */
const buildOutcomes = ['ok', 'exit', 'signal'];

/** The signals a stand-in build entry can raise against itself. */
const buildSignals = ['SIGKILL', 'SIGTERM', 'SIGINT', 'SIGQUIT', 'SIGABRT', 'SIGSEGV'];

/** Whether the two launch artifacts are on the machine before the first boot. */
const artifactStates = ['present', 'absent'];

/** Whether the build entry leaves the two launch artifacts behind. */
const artifactProductions = ['artifacts', 'none'];

/** What a pre-existing build record may say: this checkout, another one, or nothing usable. */
const recordKinds = ['this-checkout', 'foreign', 'unreadable'];

/** The version a stand-in for a workspace package declares when the tree carries none. */
const standInVersion = '0.0.0';

/**
 * Whether a value is a plain JSON object.
 * @param value - the value.
 * @returns whether it is a non-null, non-array object.
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * A list of bundle names from a set description.
 * @param value - the parsed value.
 * @param where - the field, for a failure message.
 * @returns the names.
 */
function requireNameList(value, where) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(name => typeof name === 'string' && name !== '')) {
    throw fault('sample-unreadable', where + ' must be a list of bundle names, got ' + JSON.stringify(value));
  }
  return [...value];
}

/**
 * A map from bundle name to a value, from a set description.
 * @param value - the parsed value.
 * @param where - the field, for a failure message.
 * @returns the map.
 */
function requireNameMap(value, where) {
  if (value === undefined) return {};
  if (!isPlainObject(value)) {
    throw fault('sample-unreadable', where + ' must be an object keyed by bundle name, got ' + JSON.stringify(value));
  }
  return { ...value };
}

/**
 * The declared requirements one member is given, validated.
 * @param value - the parsed value.
 * @param where - the field, for a failure message.
 * @returns the requirements, keyed by field.
 */
function requireDeclares(value, where) {
  if (value === undefined) return {};
  if (!isPlainObject(value)) {
    throw fault('sample-unreadable', where + ' must be an object, got ' + JSON.stringify(value));
  }
  const declares = {};
  for (const field of Object.keys(value)) {
    if (!declaredFields.includes(field)) {
      throw fault(
        'sample-unreadable',
        where + ' names ' + JSON.stringify(field) + ', which the bench cannot write; accepted: ' + declaredFields.join(', '),
      );
    }
    if (!isPlainObject(value[field]) || Object.values(value[field]).some(entry => typeof entry !== 'string')) {
      throw fault('sample-unreadable', where + '.' + field + ' must be an object of package name to version range');
    }
    declares[field] = { ...value[field] };
  }
  return declares;
}

/**
 * One member's description as a placement.
 * @param member - the manifest member.
 * @param set - the set description.
 * @param profile - the profile being placed.
 * @param startupCheck - the id of the member that judges the start; it is linked,
 *   never copied, so the bundled manifest it reads stays the application's.
 * @returns the normalised member entry.
 */
function describeMember(member, set, profile, startupCheck) {
  const present = !set.absent.includes(member.bundle);
  const source = member.origin === 'installation'
    ? 'installation'
    : member.origin === 'own'
      ? (ownPackageDir(member.bundle) === undefined ? 'synthetic' : 'tree')
      : 'synthetic';
  const override = set.version[member.bundle];
  if (member.origin === 'installation') {
    if (set.absent.includes(member.bundle)) {
      throw fault(
        'impossible-placement',
        'the sample asks for ' + JSON.stringify(member.bundle) + ' to be absent, but it is the installation member: only the installed DeepSeek Harness carries it, so no machine can be made without it',
        { profile, member: member.bundle },
      );
    }
    if (override !== undefined) {
      throw fault(
        'impossible-placement',
        'the sample asks for a version of ' + JSON.stringify(member.bundle) + ', but it is carried by the installation and its version is the installation\'s, not a machine\'s',
        { profile, member: member.bundle, version: override },
      );
    }
  }
  let version = override;
  if (version !== undefined && typeof version !== 'string') {
    throw fault('sample-unreadable', 'set.version[' + JSON.stringify(member.bundle) + '] must be a version string');
  }
  if (version === undefined) {
    version = source === 'tree' ? undefined : (member.origin === 'own' ? standInVersion : member.version);
  }
  const removeFiles = requireNameList(set.files[member.bundle], 'set.files[' + JSON.stringify(member.bundle) + ']');
  return {
    bundle: member.bundle,
    origin: member.origin,
    source,
    version,
    present,
    composed: !set.notComposed.includes(member.bundle),
    linked: member.id === startupCheck,
    removeFiles,
    declares: requireDeclares(set.declares[member.bundle], 'set.declares[' + JSON.stringify(member.bundle) + ']'),
  };
}

/**
 * One user-installed plugin's description as a placement.
 * @param entry - `set.user[]` entry.
 * @param set - the set description, for the selection and the maps keyed by name.
 * @param index - the entry's index, for a failure message.
 * @returns the normalised user entry.
 */
function describeUserMember(entry, set, index) {
  const where = 'set.user[' + String(index) + ']';
  if (!isPlainObject(entry)) throw fault('sample-unreadable', where + ' must be an object');
  for (const field of Object.keys(entry)) {
    if (!['name', 'version', 'files', 'declares'].includes(field)) {
      throw fault('sample-unreadable', where + ' carries ' + JSON.stringify(field) + '; accepted: name, version, files, declares');
    }
  }
  if (typeof entry.name !== 'string' || entry.name === '') {
    throw fault('sample-unreadable', where + '.name must be the package name a user installed');
  }
  if (typeof entry.version !== 'string' || entry.version === '') {
    throw fault('sample-unreadable', where + ' (' + entry.name + ').version must be the version on the machine');
  }
  return {
    bundle: entry.name,
    origin: 'user',
    source: 'synthetic',
    version: entry.version,
    present: true,
    composed: !set.notComposed.includes(entry.name),
    linked: false,
    removeFiles: requireNameList(entry.files, where + '.files'),
    declares: requireDeclares(entry.declares, where + '.declares'),
  };
}

/**
 * One set description as the complete machine state it names.
 * @param description - the `set` (or `advance.set`) value.
 * @param manifest - the read bundled manifest.
 * @param profile - the profile being placed.
 * @param where - the field name, for failure messages.
 * @returns {{ members: object[], user: object[] }} the placement for every declared member
 *   of the profile, and for every user-installed plugin, in that order.
 */
export function describeSet(description, manifest, profile, where) {
  if (description !== undefined && !isPlainObject(description)) {
    throw fault('sample-unreadable', where + ' must be an object');
  }
  const set = { absent: [], version: {}, files: {}, declares: {}, notComposed: [], user: [], ...(description ?? {}) };
  for (const field of Object.keys(set)) {
    if (!setFields.includes(field)) {
      throw fault('sample-unreadable', where + ' carries ' + JSON.stringify(field) + '; accepted: ' + setFields.join(', '));
    }
  }
  const declared = manifest.members.filter(member => member.profiles.includes(profile));
  const declaredNames = new Set(declared.map(member => member.bundle));
  set.absent = requireNameList(set.absent, where + '.absent');
  set.notComposed = requireNameList(set.notComposed, where + '.notComposed');
  set.version = requireNameMap(set.version, where + '.version');
  set.files = requireNameMap(set.files, where + '.files');
  set.declares = requireNameMap(set.declares, where + '.declares');
  if (!Array.isArray(set.user)) {
    throw fault('sample-unreadable', where + '.user must be a list of user-installed plugins');
  }
  const userNameSet = new Set(set.user.filter(entry => isPlainObject(entry)).map(entry => entry.name));
  // `notComposed` speaks about any plugin on the machine; the other maps only
  // describe a bundled member, because a user-installed plugin is described once,
  // in its own entry under `user`.
  for (const [field, names, acceptsUser] of [
    ['absent', set.absent, false],
    ['notComposed', set.notComposed, true],
    ['version', Object.keys(set.version), false],
    ['files', Object.keys(set.files), false],
    ['declares', Object.keys(set.declares), false],
  ]) {
    for (const name of names) {
      if (declaredNames.has(name)) continue;
      if (acceptsUser && userNameSet.has(name)) continue;
      throw fault(
        'sample-unreadable',
        where + '.' + field + ' names ' + JSON.stringify(name) + ', which profile ' + JSON.stringify(profile) + ' does not declare as a bundled member; ' +
          (userNameSet.has(name)
            ? 'a user-installed plugin is described in its own entry under ' + where + '.user (and is absent by not being named there)'
            : 'a plugin that is not bundled belongs in ' + where + '.user'),
      );
    }
  }
  // A member that is not on the machine cannot be given a version, a removed
  // file or a declared requirement, and the installation member cannot be
  // changed by any machine: both would be silently ignored, so both are refused.
  for (const name of set.absent) {
    for (const [field, map] of [['version', set.version], ['files', set.files], ['declares', set.declares]]) {
      if (Object.hasOwn(map, name)) {
        throw fault('sample-unreadable', where + '.' + field + ' names ' + JSON.stringify(name) + ', which ' + where + '.absent takes off the machine; a member that is not there cannot carry it');
      }
    }
  }
  for (const member of declared.filter(entry => entry.origin === 'installation')) {
    for (const [field, map] of [['files', set.files], ['declares', set.declares]]) {
      if (Object.hasOwn(map, member.bundle)) {
        throw fault('impossible-placement', where + '.' + field + ' changes ' + JSON.stringify(member.bundle) + ', which is carried by the installation and cannot be changed by a machine', {
          profile,
          member: member.bundle,
        });
      }
    }
  }
  const user = set.user.map((entry, index) => describeUserMember(entry, set, index));
  for (const entry of user) {
    if (declaredNames.has(entry.bundle)) {
      throw fault('sample-unreadable', where + '.user names ' + JSON.stringify(entry.bundle) + ', which is a bundled member; a bundled member is placed from the manifest, not installed by a user');
    }
  }
  return {
    members: declared.map(member => describeMember(member, set, profile, manifest.startupCheck)),
    user,
  };
}

/**
 * One checkout description: the build entry a machine's checkout carries, the two
 * launch artifacts already on the machine, and the build record placed before the
 * first boot.
 *
 * A checkout is a machine fact, not a plugin, so it lives beside `set` rather
 * than inside it: it is placed at the machine's scratch root, an ancestor of both
 * places the `desktop` verb searches from. The description cannot name the entry's
 * path (the verb looks for one path), cannot name the record's path (it is the
 * home's), and cannot leave any of its three pieces implicit: exit 0, exit a code
 * and a signal are three different cells, whether the artifacts are there is
 * another, and a field the sample does not carry is not a default.
 * @param value - the parsed `checkout` value.
 * @returns {null | {
 *   build: { outcome: 'ok' | 'exit' | 'signal', status: number | null, signal: string | null, produces: 'artifacts' | 'none' },
 *   artifacts: 'present' | 'absent',
 *   record: null | { of: 'this-checkout' | 'foreign' | 'unreadable' },
 * }} the checkout to place, or null when the machine carries none.
 * @throws {import('./fault.mjs').BenchFault} when the description asks for a
 *   checkout, or a build ending, the bench cannot make.
 */
function describeCheckout(value) {
  if (value === undefined) return null;
  if (!isPlainObject(value)) {
    throw fault('sample-unreadable', 'checkout must be an object describing the checkout the machine carries');
  }
  for (const field of Object.keys(value)) {
    if (!checkoutFields.includes(field)) {
      throw fault('sample-unreadable', 'checkout carries ' + JSON.stringify(field) + '; accepted: ' + checkoutFields.join(', '));
    }
  }
  if (!isPlainObject(value.build)) {
    throw fault('sample-unreadable', 'checkout.build must be an object: it describes the build entry the checkout carries (outcome, produces, and status or signal)');
  }
  for (const field of Object.keys(value.build)) {
    if (!buildFields.includes(field)) {
      throw fault('sample-unreadable', 'checkout.build carries ' + JSON.stringify(field) + '; accepted: ' + buildFields.join(', '));
    }
  }
  if (!buildOutcomes.includes(value.build.outcome)) {
    throw fault('sample-unreadable', 'checkout.build.outcome must be one of ' + buildOutcomes.join(', ') + ', got ' + JSON.stringify(value.build.outcome));
  }
  if (!artifactProductions.includes(value.build.produces)) {
    throw fault(
      'sample-unreadable',
      'checkout.build.produces must be one of ' + artifactProductions.join(', ') + ': whether the build entry leaves the two launch artifacts, got ' + JSON.stringify(value.build.produces),
    );
  }
  if (value.build.outcome === 'ok') {
    if (value.build.status !== undefined || value.build.signal !== undefined) {
      throw fault('sample-unreadable', 'checkout.build.outcome "ok" is exit 0: it carries no status and no signal');
    }
  } else if (value.build.outcome === 'exit') {
    if (!Number.isInteger(value.build.status) || value.build.status < 1 || value.build.status > 255) {
      throw fault(
        'sample-unreadable',
        'checkout.build.status must be the non-zero code (1-255) a failing build exits with; exit 0 is the outcome "ok", got ' + JSON.stringify(value.build.status),
      );
    }
    if (value.build.signal !== undefined) {
      throw fault('sample-unreadable', 'checkout.build.outcome "exit" carries no signal');
    }
  } else {
    if (!buildSignals.includes(value.build.signal)) {
      throw fault(
        'sample-unreadable',
        'checkout.build.signal must be one of ' + buildSignals.join(', ') + ' (the signals the stand-in build entry can raise against itself), got ' + JSON.stringify(value.build.signal),
      );
    }
    if (value.build.status !== undefined) {
      throw fault('sample-unreadable', 'checkout.build.outcome "signal" carries no status');
    }
  }
  if (!artifactStates.includes(value.artifacts)) {
    throw fault(
      'sample-unreadable',
      'checkout.artifacts must be one of ' + artifactStates.join(', ') + ' (whether the two launch artifacts are on the machine before the first boot), got ' + JSON.stringify(value.artifacts),
    );
  }
  let record = null;
  if (value.record !== undefined) {
    if (!isPlainObject(value.record)) throw fault('sample-unreadable', 'checkout.record must be an object naming whose build record it is');
    for (const field of Object.keys(value.record)) {
      if (field !== 'of') throw fault('sample-unreadable', 'checkout.record carries ' + JSON.stringify(field) + '; accepted: of');
    }
    if (!recordKinds.includes(value.record.of)) {
      throw fault('sample-unreadable', 'checkout.record.of must be one of ' + recordKinds.join(', ') + ', got ' + JSON.stringify(value.record.of));
    }
    record = { of: value.record.of };
  }
  return {
    build: {
      outcome: value.build.outcome,
      status: typeof value.build.status === 'number' ? value.build.status : null,
      signal: typeof value.build.signal === 'string' ? value.build.signal : null,
      produces: value.build.produces,
    },
    artifacts: value.artifacts,
    record,
  };
}

/**
 * Normalise one sample description.
 * @param sample - the description, as a caller wrote it.
 * @param manifest - the read bundled manifest.
 * @returns {{ id: string, note: string | null, profile: string, launch: 'profile' | 'shell', set: object,
 *   advance: null | { install: boolean, set: object | null },
 *   userAction: null | { bundle: string, do: string },
 *   checkout: null | object, delivery: 'repository' | 'staged' }} the machine states to place.
 * @throws {import('./fault.mjs').BenchFault} when the description is not one this contract can express.
 */
export function normalizeSample(sample, manifest) {
  if (!isPlainObject(sample)) {
    throw fault('sample-unreadable', 'a sample must be an object');
  }
  for (const field of Object.keys(sample)) {
    if (!['id', 'note', 'profile', 'args', 'launch', 'set', 'advance', 'userAction', 'checkout', 'application', 'environment', 'icon', 'delivery'].includes(field)) {
      throw fault('sample-unreadable', 'the sample carries ' + JSON.stringify(field) + '; accepted: id, note, profile, args, launch, set, advance, userAction, checkout, application, environment, icon, delivery');
    }
  }
  if (sample.args !== undefined && (!Array.isArray(sample.args) || !sample.args.every(arg => typeof arg === 'string'))) {
    throw fault('sample-unreadable', 'args must be a list of strings: the inner arguments the launcher hands to the booted application');
  }
  if (typeof sample.id !== 'string' || sample.id === '') {
    throw fault('sample-unreadable', 'a sample needs an "id": it names the sample in every result and in the scratch machine');
  }
  const profile = sample.profile ?? manifest.profiles[0];
  if (!manifest.profiles.includes(profile)) {
    throw fault(
      'sample-unreadable',
      'profile ' + JSON.stringify(profile) + ' is not one of the bundled manifest\'s profiles (' + manifest.profiles.join(', ') + ')',
    );
  }
  const launch = sample.launch ?? 'profile';
  if (!launchModes.includes(launch)) {
    throw fault('sample-unreadable', 'launch must be one of ' + launchModes.join(', ') + ', got ' + JSON.stringify(sample.launch));
  }
  if (launch === 'shell' && profile !== 'uniterra') {
    throw fault(
      'sample-unreadable',
      'launch "shell" boots the terminal entry (bin/uniterra), which hands over to the uniterra profile; profile ' + JSON.stringify(profile) + ' cannot be started that way',
    );
  }
  const delivery = sample.delivery ?? 'repository';
  if (!['repository', 'staged'].includes(delivery)) {
    throw fault('sample-unreadable', 'delivery must be "repository" or "staged", got ' + JSON.stringify(sample.delivery));
  }
  if (delivery === 'staged' && launch !== 'shell') {
    throw fault('sample-unreadable', 'delivery "staged" stages the terminal entry (bin/uniterra), so it requires launch "shell"');
  }
  const set = describeSet(sample.set, manifest, profile, 'set');
  let advance = null;
  if (sample.advance !== undefined) {
    if (!isPlainObject(sample.advance)) throw fault('sample-unreadable', 'advance must be an object');
    for (const field of Object.keys(sample.advance)) {
      if (!['install', 'set'].includes(field)) {
        throw fault('sample-unreadable', 'advance carries ' + JSON.stringify(field) + '; accepted: install, set');
      }
    }
    if (sample.advance.install !== undefined && typeof sample.advance.install !== 'boolean') {
      throw fault('sample-unreadable', 'advance.install must be a boolean');
    }
    advance = {
      install: sample.advance.install === true,
      set: sample.advance.set === undefined ? null : describeSet(sample.advance.set, manifest, profile, 'advance.set'),
    };
    if (!advance.install && advance.set === null) {
      throw fault('sample-unreadable', 'advance names neither a second machine state ("set") nor the app\'s install phase ("install: true"), so it would move the machine nowhere');
    }
  }
  let userAction = null;
  if (sample.userAction !== undefined) {
    const action = sample.userAction;
    if (!isPlainObject(action)) throw fault('sample-unreadable', 'userAction must be an object');
    for (const field of Object.keys(action)) {
      if (!['bundle', 'do'].includes(field)) {
        throw fault('sample-unreadable', 'userAction carries ' + JSON.stringify(field) + '; accepted: bundle, do');
      }
    }
    if (typeof action.bundle !== 'string' || action.bundle === '') {
      throw fault('sample-unreadable', 'userAction.bundle must name the plugin the user acts on');
    }
    if (!userActions.includes(action.do)) {
      throw fault('sample-unreadable', 'userAction.do must be one of ' + userActions.join(', ') + ', got ' + JSON.stringify(action.do));
    }
    const bundled = manifest.members.some(member => member.bundle === action.bundle && member.profiles.includes(profile));
    if (bundled) {
      throw fault(
        'not-a-user-operation',
        'the sample asks the user to ' + action.do + ' ' + JSON.stringify(action.bundle) + ', but that is a bundled member: the product exposes no such operation (PRD §3 `refuse:無入口`), so there is no user action to perform',
        { bundle: action.bundle, do: action.do },
      );
    }
    userAction = { bundle: action.bundle, do: action.do };
  }
  const checkout = describeCheckout(sample.checkout);
  return {
    id: sample.id,
    note: typeof sample.note === 'string' ? sample.note : null,
    profile,
    launch,
    args: [...(sample.args ?? [])],
    set,
    advance,
    userAction,
    checkout,
    delivery,
    application: describeApplication(sample.application, checkout),
    environment: describeEnvironment(sample.environment),
    icon: describeIcon(sample.icon),
  };
}
