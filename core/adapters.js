'use strict';
// The adapters of the agents (Spec 02, section 3.1). An adapter translates; how a session runs is decided in core/session.js.
// adapters/index.js lists them; each has its folder with adapter.json and index.js:
//   session({ rights, forbidden, folders, model, sessionId, folder, env }) → { words, files, forbids }   result(text, { rights, sessionId }) → what happened
//   forbid({ kind, words or path }) → the rules of the agent for one ban, or a text: why it cannot enforce it. `forbidden` is a list of such rules, and `forbids` what the session really holds
//   settingsBans(env) → { bans, other }: what the settings of the agent forbid already (core/bans.js); `partly` of a ban: they hold less of it. An adapter may leave it out
//   secretPlaces() → the places that the floor forbids to read, as "~/…" or "**/…", for the proof of the isolation (core/isolation.js). `isolation` of the manifest names the way
//   toolServers({ folder, env }) → [{ name, where }]: the tool servers that a session started by hand gets, by name only (core/doctor.js). An adapter may leave it out
//   Going on, a word of the owner, the list (R4-62, R4-63), each only if the manifest names it: `session` then also takes { goesOn, talks }
//     input(text, id) → what is written to a session that talks      heard(text) → { began, ids }: whether it began, and which ids arrived
//     conversation(text) → [{ who, text }] without what the model thought      sessions({ folder, env }) → [{ id, at }], the newest first
//   follower() → { read(text), said() }: what a session does while it runs
//   usageQuery() → { words, input }                                                  usage(text) → { windows } or { reason }
//   signIn(text) → { signedIn: true, false or "unknown", endsAt }: the answer to the words `signInReader` of the manifest. Never who is signed in. An adapter may leave it out
//   early: { settings() → { file, text }, read(text) → { kind: "start", folder } or { kind: "edit", files } or null, answer(kind, text) → what the program reads }
//     for sessions that a person starts by hand (core/early-warning.js). An adapter may leave it out.
//   guard: for the usage guard (core/guard.js, core/guard-place.js), with the entry of the release in guard.json beside it. An adapter may leave it out.
//     { file(env) → the settings for all projects, look(settings) → { entry: ours or null, foreign, off }, put(settings, entry or null) → the settings with only ours changed,
//       foreign(folder, env) → whether another guard works there, read(text) → { kind, session, folder, record } or null }
//     kind: "begin" of a turn, "work" in it, its "end", "cut" by a limit, "back" after a pause, "over". `record`: a file that grows while the session works
//     size(record) → how many tokens the context holds while a turn runs, or null: unknown, or the turn is at its end. Without it nobody is told of a full context
//     successor: how a session of this agent starts a new one with an empty context, as a sentence for it. Without it the person gets a line to paste
//   startSkillFolder(env) → the folder for skills of all projects if a setting of the device moved it, else null. An adapter may leave it out.
const fs = require('fs'), path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const { capture } = require('./process.js');
const schemaCheck = require('./schema-check.js');
const translators = require('../adapters/index.js');

// The three additions of version 2 (Spec 04, section 5.1). An adapter says each of them, so that nobody has to guess whether the reserve works.
const ADDITIONS = { goOn: ['supported', 'unavailable'], message: ['running', 'restart', 'queued'], list: ['supported', 'unavailable'] };
const CONTRACT = 2, LIMIT = 30_000;

function get(id) {
  if (!Object.hasOwn(translators, id)) throw new WzError(EXIT.notReady, 'UNKNOWN_AGENT', `wz has no adapter for the agent "${id}"`, `There is one for: ${Object.keys(translators).join(', ')}`);
  const file = path.join(__dirname, '..', 'adapters', id, 'adapter.json');
  const manifest = schemaCheck.parse('adapter', fs.readFileSync(file, 'utf8'), file, m => [
    ...(m.adapterId === id ? [] : [{ path: 'adapterId', message: `must be "${id}", like the folder` }]),
    ...(m.contractVersion === CONTRACT ? [] : [{ path: 'contractVersion', message: `must be ${CONTRACT}` }]),
    ...Object.entries(ADDITIONS).filter(([name, values]) => !values.includes(m.capabilities[name]?.status)).map(([name, values]) => ({ path: `capabilities.${name}`, message: `must be one of: ${values.join(', ')}` })),
  ]);
  return { id, manifest, ...translators[id] };
}
const list = () => Object.keys(translators).sort().map(get);

const numbers = text => text.split('.').map(Number);
const compare = (a, b) => { const [x, y] = [a, b].map(numbers), i = x.findIndex((n, at) => n !== y[at]); return i < 0 ? 0 : x[i] - y[i]; };

// Which version is on this device: { version, state }. state: "tested", "newer", "older", "absent" or "unknown".
async function versionOf({ manifest }, { cwd, env = process.env }) {
  let said;
  try { said = await capture([...manifest.program, ...manifest.version], { cwd, env, timeout: LIMIT }); } catch (e) {
    if (!(e instanceof WzError)) throw e;
    return { version: null, state: e.code === 'COMMAND_NOT_FOUND' ? 'absent' : 'unknown' };
  }
  const version = said.exitCode === 0 ? said.stdout.match(/\d+\.\d+\.\d+/)?.[0] ?? null : null, { min, maxTested } = manifest.agentVersions;
  return { version, state: !version ? 'unknown' : compare(version, min) < 0 ? 'older' : compare(version, maxTested) > 0 ? 'newer' : 'tested' };
}

// The value of an addition: what the adapter names, if it brings what that needs.
const NEEDED = { goOn: () => true, message: a => a.manifest.capabilities.message?.status !== 'running' || (a.input && a.heard && a.follower), list: a => a.sessions };
const RESERVE = { goOn: 'unavailable', message: 'queued', list: 'unavailable' };
function addition(adapter, name) {
  const value = adapter.manifest.capabilities[name]?.status;
  if (name === 'message' && value === 'restart' && addition(adapter, 'goOn') !== 'supported') return RESERVE.message; // A stop without going on would lose the thread.
  return ADDITIONS[name].includes(value) && NEEDED[name](adapter) ? value : RESERVE[name];
}

module.exports = { ADDITIONS, addition, list, get, versionOf };
