'use strict';
// The one register of agents (R4-61; Spec 04, section 3.6): what each agent on this device is and can do. The adapters fill it, and it is worked
// out anew when somebody asks, so it is no second source. What an agent does not tell is "unknown", never "no" and never zero.
// It never says who is signed in, and it chooses no agent.
const fs = require('fs'), os = require('os'), path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { clean } = require('./clean-env.js');
const { replaceFile } = require('./files.js');
const { capture } = require('./process.js');
const adapters = require('./adapters.js');
const usage = require('./usage.js');

const UNKNOWN = 'unknown', LIMIT = 60_000;
// What an agent can or cannot do. A manifest that leaves one out has not said "no".
const ABILITIES = ['start', 'stop', 'readOnly', 'usage', 'memoryOff', 'subagents', 'bans', 'contextReport', 'hooks', 'goOn', 'message', 'list'];

const abilitiesOf = ({ manifest: { capabilities } }) => Object.fromEntries([...new Set([...ABILITIES, ...Object.keys(capabilities)])].map(name => [name, capabilities[name]?.status ?? UNKNOWN]));
const trialOf = adapter => adapter.manifest.trial ?? null;

// { signedIn, endsAt, reason }. Nothing of the answer itself is passed on, also not in the reason: it can name the account.
async function signIn(adapter, env, cwd) {
  const not = reason => ({ signedIn: UNKNOWN, endsAt: null, reason });
  const { program, signInReader, environment: { keep, set } } = adapter.manifest;
  if (!signInReader || !adapter.signIn) return not('its adapter knows no question about the sign-in');
  try {
    // Not judged by its exit code: a program can end with another one than 0 to say "signed out".
    const { exitCode, stdout } = await capture([...program, ...signInReader], { cwd, env: clean(env, { keep, set }).env, timeout: LIMIT });
    if (exitCode === null) return not(`the program gave no answer in ${LIMIT / 1000} seconds`);
    const { signedIn, endsAt } = adapter.signIn(stdout);
    return typeof signedIn === 'boolean' ? { signedIn, endsAt: endsAt ?? null, reason: null } : not('the program gave no answer that its adapter can read');
  } catch (e) { return not(e instanceof WzError ? `the program could not be asked (${e.code})` : 'the answer of the program could not be read'); }
}

// The agent said that it can go on, and could not (Spec 04, section 8). The mark stays until it worked once.
const markOf = adapter => home('state', 'agents', adapter.id, 'cannot-go-on.json');
function couldNot(adapter, { session, reason }) { fs.mkdirSync(path.dirname(markOf(adapter)), { recursive: true }); replaceFile(markOf(adapter), JSON.stringify({ at: new Date().toISOString(), session, reason })); }
const could = adapter => fs.rmSync(markOf(adapter), { force: true });
function untrue(adapter) { try { return JSON.parse(fs.readFileSync(markOf(adapter), 'utf8')); } catch { return null; } }

// One agent. `versionState`: "tested", "newer", "older" or "unknown". `trial` is null without a passed trial. `reasons` says why something is unknown.
// It is asked in a folder without a project, so none is read. On a device without Wizzed that folder is gone afterwards.
async function row(adapter, options) {
  const known = fs.existsSync(home()), place = known ? home('state', 'agents', adapter.id) : fs.mkdtempSync(path.join(os.tmpdir(), 'wizzed-'));
  if (known) fs.mkdirSync(place, { recursive: true });
  try { return await asked(adapter, place, options); } finally { if (!known) fs.rmSync(place, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
}
async function asked(adapter, place, { env = process.env, cwd = process.cwd() } = {}) {
  const { version, state } = await adapters.versionOf(adapter, { cwd, env }), installed = state !== 'absent', reasons = {};
  const sign = installed ? await signIn(adapter, env, place) : { signedIn: UNKNOWN, endsAt: null, reason: null };
  if (sign.reason) reasons.signedIn = sign.reason;
  // Nobody is signed in: then the plan of nobody is asked for.
  const reading = installed && sign.signedIn !== false ? await usage.read(adapter, { env, place }) : null;
  if (reading?.reason) reasons.limits = reading.reason;
  if (untrue(adapter)) reasons.goOn = notTrue(adapter);
  return {
    agent: adapter.id, installed, version: version ?? UNKNOWN, versionState: installed ? state : UNKNOWN, signedIn: sign.signedIn, signInEnds: sign.endsAt ?? UNKNOWN, trial: trialOf(adapter), abilities: abilitiesOf(adapter),
    models: [...new Set(Object.values(adapter.manifest.models))], limits: reading?.status === 'ok' ? { windows: reading.windows } : UNKNOWN, reasons, readAt: new Date().toISOString(),
  };
}

// One after the other: what holds the programs of one question would also end those of another one.
async function read(all = adapters.list(), options) {
  const rows = [];
  for (const a of all) rows.push(await row(a, options));
  return rows;
}

// Before a session. `trial`: it is the trial itself.
function tried(adapter, trial = false) {
  if (trial || trialOf(adapter)) return;
  throw new WzError(EXIT.notReady, 'AGENT_NOT_TRIED', `The agent "${adapter.id}" has not passed a trial yet, so it gets no session`, 'Choose another agent for this step in the settings of this device');
}

const notTrue = adapter => { const { at, reason } = untrue(adapter); return `it says that it can go on in a session, and on ${at} it could not: ${reason}`; };

module.exports = { couldNot, could, untrue, notTrue, UNKNOWN, read, row, tried, trialOf };
