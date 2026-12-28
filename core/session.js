'use strict';
// One session of an agent: read the usage, clean the environment, start, wait, read the usage again. One session, one step, one result
// (AR-11). It does not judge the work: "finished" says only that the session came to its end. The supervisor of WP2.02 builds on it.
const fs = require('fs'), path = require('path');
const { randomUUID } = require('crypto');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { clean } = require('./clean-env.js');
const { choose } = require('./models.js');
const { controller } = require('./process-tree.js');
const usage = require('./usage.js');
const journal = require('./journal.js');
const { version: WIZZED } = require('../package.json');

const RIGHTS = ['read', 'edit'];
// While the program runs, its output grows in `log`. Anything else that it says goes into `errors`.
const placeOf = id => { const folder = home('state', 'sessions', id); return { folder, task: path.join(folder, 'task.txt'), log: path.join(folder, 'output.jsonl'), errors: path.join(folder, 'errors.txt') }; };

const NO_FLOOR = 'PERMISSION_FLOOR_MISSING';
function planOf(adapter, { rights, refuse, folders, model, sessionId, env }) {
  // What is forbidden to every session on every device. Without it nothing starts (Spec 02, section 4.2).
  if (!adapter.manifest.permissionFloor?.length) throw new WzError(EXIT.notReady, NO_FLOOR, `The adapter "${adapter.id}" does not say what is always forbidden, so no session starts`, 'Install Wizzed again');
  const place = placeOf(sessionId);
  try { return { ...adapter.session({ rights, refuse, folders, model, sessionId, folder: place.folder, env }), place }; } catch (e) {
    throw new WzError(EXIT.notReady, 'SESSION_NOT_READY', `The rights of the session could not be set: ${e.message}`, 'Look at the settings of the agent on this device');
  }
}

// step, kind      which step, and the class of the change (core/models.js)       task     the text that the session gets
// cwd, rights     where it works; "read" or "edit"                                refuse   commands that stay forbidden, as word lists
// folders         more folders that it may read
// seconds, signal how long at most; ends it early                                 where    { project, claim } for the journal
// before, set     a usage reading that was just taken; more variables for the session
// had             { skills, packs, lessons } that its task holds, each a list of { name, version or sha256 }, for the outcome (R12-01)
// beside          ({ adapter, log, signal }) → { signal, settle, end }: stands beside the session, and can end it early (core/watch.js)
// Returns { session, agent, model, outcome, reason, ended, answer, refused, subagents, removed, usage: { before, after }, log, … }
async function run(asked) {
  if (!RIGHTS.includes(asked.rights)) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `"${asked.rights}" is not a right of a session. There are: ${RIGHTS.join(', ')}`);
  const choice = asked.choice ?? choose(asked.step, asked.kind ?? null), control = await controller();
  try { return await held(asked, choice, control); } finally { await control.close(); }
}

async function held({ step, kind = null, task, cwd, rights, refuse = [], folders = [], seconds, signal, where, commit = null, before: reading, set = {}, had = null, beside, env = process.env }, { adapter, model, by }, control) {
  const before = reading ?? await usage.required(adapter, { env, control }), sessionId = randomUUID();
  const own = { ...set, WZ_SESSION: sessionId, WZ_AGENT: adapter.id, WZ_MODEL: model, WZ_PROCESS: String(process.pid) };
  const { env: cleaned, removed } = clean(env, { keep: adapter.manifest.environment.keep, set: { ...adapter.manifest.environment.set, ...own } });
  const { words, files, place } = planOf(adapter, { rights, refuse, folders, model, sessionId, env: cleaned });
  fs.mkdirSync(place.folder, { recursive: true });
  for (const [file, text] of Object.entries({ ...files, [place.task]: task })) fs.writeFileSync(file, text, { mode: 0o600 });

  const about = { session: sessionId, agent: adapter.id, model, step, class: kind, rights, chosenBy: by, removed, wizzed: WIZZED, had };
  if (adapter.manifest.capabilities.memoryOff?.status !== 'supported') control.warnings.push({ code: 'AGENT_MEMORY', message: `The agent "${adapter.id}" keeps its own memory, and wz cannot switch that off. It may bring something into the session that nobody sees`, hint: null });
  return journal.around(where, { action: 'session-start', key: sessionId, commit, about: { step } }, async () => {
    const other = beside?.({ adapter, log: place.log, signal });
    let end, seen = null;
    try { end = await control.run(words, { cwd, env: cleaned, input: place.task, log: place.log, errors: place.errors, seconds, signal: other?.signal ?? signal, settle: other?.settle }); } finally { seen = await other?.end() ?? null; }
    const { session, tokens, model: usedModel, answer, ...said } = adapter.result(fs.readFileSync(place.log, 'utf8'), { rights, sessionId });
    const after = { ...await usage.read(adapter, { env, control }), session: tokens && { tokens, usd: null } };
    const done = { ...about, usedModel, ...said, refused: said.refused ?? seen?.said?.refused ?? null, ...endOf(said, end, seconds, seen), ended: end.ended, durationMs: end.durationMs };
    const exitCode = ['finished', 'changed'].includes(done.outcome) ? EXIT.done : done.outcome === 'limit' || end.ended === 'timeout' || done.silent ? EXIT.limit : EXIT.outside;
    // The answer of the agent is not written into the journal: it holds no conversation (R4-32).
    return { ...done, exitCode, answer, seen, usage: { before, after }, log: place.log, warnings: control.warnings, entry: { ...done, usageBefore: before }, spent: after };
  });
}

// A session that was cut off, or whose program failed, did not finish, whatever it said before. "changed" is a planned change of session and no failure (R4-33).
function endOf(said, end, seconds, seen) {
  if (end.ended === 'stopped' && seen?.change) return { outcome: 'changed', reason: seen.change };
  if (end.ended === 'stopped' && seen?.silent) return { outcome: 'stopped', reason: `no output for ${Math.round(seen.silent / 1000)} seconds`, silent: true };
  if (end.ended === 'timeout') return { outcome: 'stopped', reason: `stopped after ${seconds} seconds` };
  if (end.ended === 'stopped') return { outcome: 'stopped', reason: 'stopped from outside' };
  return said.outcome === 'finished' && end.exitCode !== 0 ? { outcome: 'failed', reason: `the program ended with exit code ${end.exitCode}` } : {};
}

module.exports = { run, placeOf };
