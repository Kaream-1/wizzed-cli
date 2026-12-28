'use strict';
// How much of the plan is used (Spec 02, section 3.9). The number comes from the agent's maker. wz never adds up its own (AR-09),
// and what it cannot read is "unavailable" with a reason, never zero (R4-19).
const fs = require('fs'), path = require('path');
const { randomUUID } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { clean } = require('./clean-env.js');
const { capture } = require('./process.js');
const { controller } = require('./process-tree.js');
const schemaCheck = require('./schema-check.js');

const LIMIT = 90_000; // The agent of this device needed up to 21 seconds.

async function ask(adapter, env, limit, control, place) {
  const { words, input } = adapter.usageQuery(), cwd = place ?? home('state', 'agents', adapter.id), { keep, set } = adapter.manifest.environment;
  const [given, log, errors] = ['input', 'output', 'errors'].map(name => path.join(cwd, `${randomUUID()}.${name}`));
  fs.mkdirSync(cwd, { recursive: true }); // A folder without a project, so none is read.
  try {
    fs.writeFileSync(given, input);
    const r = await control.run(words, { cwd, env: clean(env, { keep, set }).env, input: given, log, errors, seconds: limit / 1000 });
    if (r.ended !== 'normal') return { reason: `the program gave no answer in ${limit / 1000} seconds` };
    if (r.exitCode !== 0) return { reason: `the program ended with exit code ${r.exitCode}` };
    return adapter.usage(fs.readFileSync(log, 'utf8'));
  } finally { for (const file of [given, log, errors]) fs.rmSync(file, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
}

// The same question while a session runs. The controller of that session ends everything that this wz started, so it cannot ask a second time.
async function askBeside(adapter, env, limit, signal) {
  const { words, input } = adapter.usageQuery(), cwd = home('state', 'agents', adapter.id), { keep, set } = adapter.manifest.environment;
  fs.mkdirSync(cwd, { recursive: true });
  let timer;
  // Not only the time limit of the start: a program behind a script can outlive the script and keep its output open.
  const late = new Promise(resolve => { timer = setTimeout(resolve, limit + 1000, { exitCode: null }); });
  try {
    const r = await Promise.race([capture(words, { cwd, env: clean(env, { keep, set }).env, input, timeout: limit, signal }), late]);
    if (r.exitCode === null) return { reason: `the program gave no answer in ${limit / 1000} seconds` };
    return r.exitCode === 0 ? adapter.usage(r.stdout) : { reason: `the program ended with exit code ${r.exitCode}` };
  } finally { clearTimeout(timer); }
}

const unavailable = (source, at, reason) => ({ schemaVersion: 1, status: 'unavailable', reason, windows: [], session: null, source, at });

// `control` is an open controller (core/process-tree.js), so that a session needs only one. `beside`: a signal, for a question while a session runs.
// `place`: another empty folder than the usual one.
async function read(adapter, { env = process.env, limit = LIMIT, control, beside, place } = {}) {
  const at = new Date().toISOString(), not = reason => unavailable(adapter.id, at, reason), holder = beside ? null : control ?? await controller();
  let said;
  try { said = await (beside ? askBeside(adapter, env, limit, beside) : ask(adapter, env, limit, holder, place)); } catch (e) { return not(e.message); } finally { if (!control) await holder?.close(); }
  if (said.reason) return not(said.reason);
  const reading = { ...not(null), status: 'ok', windows: said.windows }, problems = schemaCheck.check(schemaCheck.load('usage'), reading);
  if (problems.length) return not(`the report has another form than expected at: ${problems.map(p => p.path).join(', ')}`); // Without the values: they come from outside.
  if (!reading.windows.length) return not('the report names no window of the plan');
  const old = reading.windows.find(w => w.resetsAt !== null && !(Date.parse(w.resetsAt) > Date.parse(at)));
  return old ? not(`the value of the window ${old.windowKey} is older than its last reset`) : reading;
}

// Before a session: without a reading nothing starts (R4-07).
async function required(adapter, options) {
  const reading = await read(adapter, options);
  if (reading.status === 'ok') return reading;
  throw new WzError(EXIT.notReady, 'USAGE_UNREADABLE', `The usage of the agent "${adapter.id}" cannot be read: ${reading.reason}`, 'No session starts without it. wz doctor names the version of the agent', { data: { usage: reading } });
}

module.exports = { read, required };
