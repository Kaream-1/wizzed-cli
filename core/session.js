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
const bans = require('./bans.js');
const register = require('./register.js');
const budget = require('./budget.js');
const journal = require('./journal.js');
const { version: WIZZED } = require('../package.json');

const RIGHTS = ['read', 'edit', 'use']; // "use": run the product, without a tool that writes files (Spec 03, section 7).
// While the program runs, its output grows in `log`. Anything else that it says goes into `errors`.
const placeOf = id => { const folder = home('state', 'sessions', id); return { folder, task: path.join(folder, 'task.txt'), log: path.join(folder, 'output.jsonl'), errors: path.join(folder, 'errors.txt') }; };

const NO_FLOOR = 'PERMISSION_FLOOR_MISSING';
function planOf(adapter, { rights, forbidden, folders, model, sessionId, goesOn, talks, env }) {
  // What is forbidden to every session on every device. Without it nothing starts (Spec 02, section 4.2).
  if (!adapter.manifest.permissionFloor?.length) throw new WzError(EXIT.notReady, NO_FLOOR, `The adapter "${adapter.id}" does not say what is always forbidden, so no session starts`, 'Install Wizzed again');
  const place = placeOf(sessionId);
  let plan;
  try { plan = adapter.session({ rights, forbidden, folders, model, sessionId, goesOn, talks, folder: place.folder, env }); } catch (e) {
    throw new WzError(EXIT.notReady, 'SESSION_NOT_READY', `The rights of the session could not be set: ${e.message}`, 'Look at the settings of the agent on this device');
  }
  const lost = forbidden.filter(rule => !plan.forbids?.includes(rule));
  if (lost.length) throw new WzError(EXIT.notReady, 'BAN_NOT_ENFORCED', `The adapter for "${adapter.id}" left out ${lost.length} rules of what is forbidden: ${lost.slice(0, 5).join(', ')}`, 'This is a fault in wz. The agent gets no session');
  return { ...plan, place };
}

// step, kind      which step, and the class of the change (core/models.js)       task     the text that the session gets
// cwd, rights     where it works; "read", "edit", "use"                              refuse   commands that stay forbidden, as word lists
// folders         more folders that it may read
// seconds, signal how long at most; ends it early                                 where    { project, claim } for the journal
// before, set     a usage reading that was just taken; more variables for the session
// unattended      it starts by itself, without a person: then the device settings must name a budget and this project, and the share holds (core/budget.js)
// had             { skills, packs, lessons } that its task holds, each a list of { name, version or sha256 }, for the outcome (R12-01)
// trial           this session is the trial of the agent itself: the only one that starts without a passed trial (R4-61)
// id, goesOn      its number, if the caller chose one; the number of the session that was cut off, with whose conversation it goes on (core/go-on.js)
// talk            ({ id, log }) → what gives its input while it runs (core/message.js)
// beside          ({ adapter, log, signal }) → { signal, settle, end }: stands beside the session, and can end it early (core/watch.js)
// `began`: the agent reported the start of the session.
// Returns { session, agent, model, outcome, reason, ended, answer, refused, subagents, removed, usage: { before, after }, budget, log, … }
async function run(asked) {
  if (!RIGHTS.includes(asked.rights)) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `"${asked.rights}" is not a right of a session. There are: ${RIGHTS.join(', ')}`);
  const choice = asked.choice ?? choose(asked.step, asked.kind ?? null);
  register.tried(choice.adapter, asked.trial);
  const banned = bans.forSession(choice.adapter, asked.refuse), control = await controller();
  try { return await held(asked, choice, banned, control); } finally { await control.close(); }
}

async function held({ step, kind = null, task, cwd, rights, folders = [], seconds, signal, where, commit = null, before: given, set = {}, had = null, unattended = false, id = null, goesOn = null, talk = null, beside, env = process.env }, { adapter, model, by }, banned, control) {
  // A person can take long to say yes, and others use the plan meanwhile.
  const before = given && Date.now() - Date.parse(given.at) < budget.LIMITS.fresh ? given : await usage.required(adapter, { env, control }), sessionId = id ?? randomUUID();
  const own = { ...set, WZ_SESSION: sessionId, WZ_AGENT: adapter.id, WZ_MODEL: model, WZ_PROCESS: String(process.pid) };
  const { env: cleaned, removed } = clean(env, { keep: adapter.manifest.environment.keep, set: { ...adapter.manifest.environment.set, ...own } });
  const { words, files, place } = planOf(adapter, { rights, forbidden: banned.rules, folders, model, sessionId, goesOn, talks: Boolean(talk), env: cleaned });
  fs.mkdirSync(place.folder, { recursive: true });
  for (const [file, text] of Object.entries({ ...files, [place.task]: task })) fs.writeFileSync(file, text, { mode: 0o600 });

  const about = { session: sessionId, agent: adapter.id, model, step, class: kind, rights, chosenBy: by, removed, wizzed: WIZZED, had, ...(goesOn && { goesOn }), bans: { version: banned.version, sha256: banned.sha256 } };
  if (adapter.manifest.capabilities.memoryOff?.status !== 'supported') control.warnings.push({ code: 'AGENT_MEMORY', message: `The agent "${adapter.id}" keeps its own memory, and wz cannot switch that off. It may bring something into the session that nobody sees`, hint: null });
  const reserved = await budget.reserve(adapter, before, { step, model, unattended, project: where?.project ?? null });
  let after = null, counted = false;
  // A fault here must not hide how the session ended. The reserve then stays until this wz has ended.
  const correct = async reading => {
    counted = true;
    try { return await budget.settle(adapter, reserved, reading); } catch (e) { control.warnings.push({ code: 'BUDGET_NOT_CORRECTED', message: `What the session used was not written down: ${e.message}`, hint: null }); return null; }
  };
  try { return await journal.around(where, { action: 'session-start', key: sessionId, commit, about: { step, ...(goesOn && { goesOn }) } }, async () => {
    const guard = budget.watch(adapter, { signal, env, unattended, project: where?.project ?? null });
    let end, over, other, seen = null;
    const talks = talk?.({ id: sessionId, log: place.log });
    try {
      other = beside?.({ adapter, log: place.log, signal: guard.signal });
      end = await control.run(words, { cwd, env: cleaned, ...(talks ? { talk: talks } : { input: place.task }), log: place.log, errors: place.errors, seconds, signal: other?.signal ?? guard.signal, settle: async () => { guard.settle(); await other?.settle(); } });
    } finally { await talks?.end(); over = await guard.end(); seen = await other?.end() ?? null; }
    const { session, tokens, model: usedModel, answer, ...said } = adapter.result(fs.readFileSync(place.log, 'utf8'), { rights, sessionId });
    after = { ...await usage.read(adapter, { env, control }), session: tokens && { tokens, usd: null } };
    const done = { ...about, began: session !== null, usedModel, ...said, refused: said.refused ?? seen?.said?.refused ?? null, ...endOf(said, end, seconds, seen, over), ended: end.ended, durationMs: end.durationMs };
    const exitCode = ['finished', 'changed'].includes(done.outcome) ? EXIT.done : done.outcome === 'limit' || done.overBudget || end.ended === 'timeout' || done.silent ? EXIT.limit : EXIT.outside;
    const share = await correct(after);
    // The answer of the agent is not written into the journal: it holds no conversation (R4-32).
    return { ...done, exitCode, answer, seen, usage: { before, after }, budget: share, overBudget: over, log: place.log, warnings: control.warnings, entry: { ...done, usageBefore: before, budget: share }, spent: after };
  }); } finally { if (!counted) await correct(after ?? await usage.read(adapter, { env, control })); }
}

// A session that was cut off, or whose program failed, did not finish, whatever it said before. "changed" is a planned change of session and no failure (R4-33).
function endOf(said, end, seconds, seen, over) {
  if (said.excess) return {}; // A severe error (F7). However the session ended, this is what counts.
  if (end.ended === 'stopped' && over) return { outcome: 'stopped', reason: over.reason, overBudget: true };
  if (end.ended === 'stopped' && seen?.change) return { outcome: 'changed', reason: seen.change, ...(seen.called && { called: true }) };
  if (end.ended === 'stopped' && seen?.silent) return { outcome: 'stopped', reason: `no output for ${Math.round(seen.silent / 1000)} seconds`, silent: true };
  if (end.ended === 'timeout') return { outcome: 'stopped', reason: `stopped after ${seconds} seconds` };
  if (end.ended === 'stopped') return { outcome: 'stopped', reason: 'stopped from outside' };
  return said.outcome === 'finished' && end.exitCode !== 0 ? { outcome: 'failed', reason: `the program ended with exit code ${end.exitCode}` } : {};
}

module.exports = { run, placeOf };
