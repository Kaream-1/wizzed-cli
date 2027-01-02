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
const isolation = require('./isolation.js');
const behind = require('./walled.js');
const files = require('./isolation-files.js');
const { repositoryRoot } = require('./git.js');
const { known } = require('./git-settings.js');
const { git } = require('./git.js');
const { version: WIZZED } = require('../package.json');

const RIGHTS = ['read', 'edit', 'use']; // "use": run the product, without a tool that writes files (Spec 03, section 7).
// While the program runs, its output grows in `log`. Anything else that it says goes into `errors`.
const placeOf = id => { const folder = home('state', 'sessions', id); return { folder, task: path.join(folder, 'task.txt'), log: path.join(folder, 'output.jsonl'), errors: path.join(folder, 'errors.txt') }; };

const NO_FLOOR = 'PERMISSION_FLOOR_MISSING';
function planOf(adapter, { rights, forbidden, folders, model, sessionId, goesOn, talks, env, inside = null }) {
  // What is forbidden to every session on every device. Without it nothing starts (Spec 02, section 4.2).
  if (!adapter.manifest.permissionFloor?.length) throw new WzError(EXIT.notReady, NO_FLOOR, `The adapter "${adapter.id}" does not say what is always forbidden, so no session starts`, 'Install Wizzed again');
  const place = placeOf(sessionId);
  let plan;
  try { plan = adapter.session({ rights, forbidden, folders, model, sessionId, goesOn, talks, folder: inside ?? place.folder, env }); } catch (e) {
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
//                 It then works in an isolation that was proven right before, or it does not start (R4-23, R4-24). `isolated` asks for the same while a person watches
// found           { profile, target } of the project, for its workplace and its addresses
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
  let wall = null;
  try {
    // Before anything is reserved or read: without a proven isolation nothing starts by itself, whoever asks for it.
    const use = await usual(asked, choice.adapter);
    if (use.warning) control.warnings.push(use.warning);
    if (use.adapter) wall = await enter(asked, choice.adapter);
    return await held(asked, choice, banned, control, wall);
  } finally { const left = await wall?.leave(); if (left) control.warnings.push(left); await control.close(); }
}

// While a person watches, the isolation is the usual way as soon as it was proven here (R4-89). Without it the session says so.
async function usual({ unattended, isolated, goesOn, rights, trial, cwd, found }, adapter) {
  if (unattended || isolated) return { adapter };
  if (isolated === false || trial || !isolation.wayOf(adapter) || !isolation.tried(adapter)) return { adapter: null };
  let project = found; try { project ??= await require('./profile.js').load(await repositoryRoot(cwd)); } catch (e) { if (!(e instanceof WzError)) throw e; return { adapter: null }; }
  return behind.decide(project.profile, { adapter, except: goesOn ? 'the session goes on in the conversation of another one, which is on this device' : rights === 'use' ? 'the session uses the started product with programs of this device' : null });
}

// The isolation with a copy of the project in it. `leave` removes it and returns a warning if that failed.
async function enter({ cwd, found, goesOn, folders = [], env = process.env }, adapter) {
  if (goesOn) throw new WzError(EXIT.notReady, 'ISOLATION_FAILED', 'In an isolation no session goes on in the conversation of another one: its home folder is new each time', 'Start a new session, which reads the handoff');
  const root = await repositoryRoot(cwd), project = found ?? await require('./profile.js').load(root), wall = await isolation.open({ adapter, purpose: 'session', root, found: project, env });
  const id = randomUUID(), folder = home('state', 'isolation', id);
  let out = false;
  const leave = async () => {
    if (!out) await files.forget(root, id); // If the way out failed, what came stays.
    fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    const why = await wall.end();
    return why && { code: 'ISOLATION_LEFT', message: `The isolation ${wall.name} could not be removed: ${why}`, hint: 'It holds a copy of the project. Remove it with the program that made it' };
  };
  try {
    fs.mkdirSync(folder, { recursive: true });
    const settings = await known(project.profile.project) ?? undefined, packed = await files.pack({ id, place: root, settings, folder }), file = `${wall.inside.folder}/in.bundle`;
    const of = async name => (await git(['config', '--get', name], { cwd: root, accept: [0, 1] })).stdout;
    await wall.put(file, fs.readFileSync(packed.bundle));
    await wall.shell(files.unpack(packed, { file, folder: wall.inside.work, name: await of('user.name'), email: await of('user.email') }));
    if (project.profile.prepare?.length) await behind.installed({ adapter, root, found: project, env, into: { wall, folder: wall.inside.work } });
    const more = [];
    for (const [i, from] of folders.entries()) { const to = `${wall.inside.home}/read/${i}`; await copyIn(wall, from, to); more.push(to); }
    return { ...wall, leave, folders: more, async bring() { out = true; await files.takeBack(packed, { place: root, bundle: await wall.shell(files.repack(packed, { folder: wall.inside.work }), { binary: true }), settings, folder }); } };
  } catch (e) { await leave(); throw e; }
}
async function copyIn(wall, from, to) {
  for (const e of fs.readdirSync(from, { recursive: true, withFileTypes: true })) if (e.isFile()) { const file = path.join(e.parentPath, e.name); await wall.put(`${to}/${path.relative(from, file).split(path.sep).join('/')}`, fs.readFileSync(file)); }
}

async function held({ step, kind = null, task, cwd, rights, folders = [], seconds, signal, where, commit = null, before: given, set = {}, had = null, unattended = false, id = null, goesOn = null, talk = null, beside, env = process.env }, { adapter, model, by }, banned, control, wall) {
  // A person can take long to say yes, and others use the plan meanwhile.
  const before = given && Date.now() - Date.parse(given.at) < budget.LIMITS.fresh ? given : await usage.required(adapter, { env, control }), sessionId = id ?? randomUUID();
  const own = { ...set, WZ_SESSION: sessionId, WZ_AGENT: adapter.id, WZ_MODEL: model, WZ_PROCESS: String(process.pid) };
  const { env: cleaned, removed } = clean(env, { keep: adapter.manifest.environment.keep, set: { ...adapter.manifest.environment.set, ...own } });
  const { words, files: ownFiles, place } = planOf(adapter, { rights, forbidden: banned.rules, folders: wall?.folders ?? folders, model, sessionId, goesOn, talks: Boolean(talk), env: cleaned, inside: wall?.inside.folder });
  fs.mkdirSync(place.folder, { recursive: true });
  for (const [file, text] of Object.entries(wall ? {} : ownFiles)) fs.writeFileSync(file, text, { mode: 0o600 });
  if (wall) for (const [file, text] of Object.entries(ownFiles)) await wall.put(file, text);
  fs.writeFileSync(place.task, wall ? isolation.wordsFor(wall) + task : task, { mode: 0o600 });
  // Inside, the session gets none of the variables of this device: only those that wz sets.
  const start = wall ? { words: wall.words(words, { cwd: wall.inside.work, env: { ...adapter.manifest.environment.set, ...adapter.manifest.isolation.environment, ...own } }), env: wall.env } : { words, env: cleaned };

  const about = { session: sessionId, agent: adapter.id, model, step, class: kind, rights, chosenBy: by, removed, wizzed: WIZZED, had, ...(goesOn && { goesOn }), ...(wall && { isolation: { name: wall.name, image: wall.image, addresses: wall.addresses, tried: wall.proof.tried } }), bans: { version: banned.version, sha256: banned.sha256 } };
  if (adapter.manifest.capabilities.memoryOff?.status !== 'supported') control.warnings.push({ code: 'AGENT_MEMORY', message: `The agent "${adapter.id}" keeps its own memory, and wz cannot switch that off. It may bring something into the session that nobody sees`, hint: null });
  const reserved = await budget.reserve(adapter, before, { step, model, unattended, project: where?.project ?? null });
  let after = null, counted = false;
  // A fault here must not hide how the session ended. The reserve then stays until this wz has ended.
  const correct = async reading => {
    counted = true;
    try { return await budget.settle(adapter, reserved, reading); } catch (e) { control.warnings.push({ code: 'BUDGET_NOT_CORRECTED', message: `What the session used was not written down: ${e.message}`, hint: null }); return null; }
  };
  try { return await journal.around(where, { action: 'session-start', key: sessionId, commit, about: { step, ...(goesOn && { goesOn }) } }, async () => {
    const outer = wall && isolation.watch(wall), guard = budget.watch(adapter, { signal: outer ? AbortSignal.any([outer.signal, ...(signal ? [signal] : [])]) : signal, env, unattended, project: where?.project ?? null });
    let end, over, other, seen = null, net = null, kept = null;
    const talks = talk?.({ id: sessionId, log: place.log });
    try {
      other = beside?.({ adapter, log: place.log, signal: guard.signal });
      end = await control.run(start.words, { cwd, env: start.env, ...(talks ? { talk: talks } : { input: place.task }), log: place.log, errors: place.errors, seconds, signal: other?.signal ?? guard.signal, settle: async () => { guard.settle(); await outer?.rest(); await other?.settle(); } });
    } finally { await talks?.end(); over = await guard.end(); seen = await other?.end() ?? null; net = await outer?.end() ?? null; }
    // What it did comes out in any case, also after a stop. If it does not, the session has not finished, whatever it says.
    if (wall && rights === 'edit') try { await wall.bring(); } catch (e) { if (!(e instanceof WzError)) throw e; kept = e.message; }
    const { session, tokens, model: usedModel, answer, ...said } = adapter.result(fs.readFileSync(place.log, 'utf8'), { rights, sessionId });
    after = { ...await usage.read(adapter, { env, control }), session: tokens && { tokens, usd: null } };
    const done = { ...about, began: session !== null, usedModel, ...said, refused: said.refused ?? seen?.said?.refused ?? null, ...endOf(said, end, seconds, seen, over, net, kept), ...(net && { network: { refused: net.refused } }), ended: end.ended, durationMs: end.durationMs };
    const exitCode = ['finished', 'changed'].includes(done.outcome) ? EXIT.done : done.outcome === 'limit' || done.overBudget || end.ended === 'timeout' || done.silent ? EXIT.limit : EXIT.outside;
    const share = await correct(after);
    // The answer of the agent is not written into the journal: it holds no conversation (R4-32).
    return { ...done, exitCode, answer, seen, usage: { before, after }, budget: share, overBudget: over, log: place.log, warnings: control.warnings, entry: { ...done, usageBefore: before, budget: share }, spent: after };
  }); } finally { if (!counted) await correct(after ?? await usage.read(adapter, { env, control })); }
}

// A session that was cut off, or whose program failed, did not finish, whatever it said before. "changed" is a planned change of session and no failure (R4-33).
function endOf(said, end, seconds, seen, over, net = null, kept = null) {
  if (said.excess) return {}; // A severe error (F7). However the session ended, this is what counts.
  if (kept) return { outcome: 'failed', reason: kept };
  if (end.ended === 'stopped' && net?.why) return { outcome: 'stopped', reason: net.why, refusedAgain: true };
  if (end.ended === 'stopped' && over) return { outcome: 'stopped', reason: over.reason, overBudget: true };
  if (end.ended === 'stopped' && seen?.change) return { outcome: 'changed', reason: seen.change, ...(seen.called && { called: true }) };
  if (end.ended === 'stopped' && seen?.silent) return { outcome: 'stopped', reason: `no output for ${Math.round(seen.silent / 1000)} seconds`, silent: true };
  if (end.ended === 'timeout') return { outcome: 'stopped', reason: `stopped after ${seconds} seconds` };
  if (end.ended === 'stopped') return { outcome: 'stopped', reason: 'stopped from outside' };
  return said.outcome === 'finished' && end.exitCode !== 0 ? { outcome: 'failed', reason: `the program ended with exit code ${end.exitCode}` } : {};
}

module.exports = { run, placeOf };
