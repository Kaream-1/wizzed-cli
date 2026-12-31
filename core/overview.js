'use strict';
// "wz state --all": one look over all projects of this device (R4-65; Spec 04, section 6), for people and for programs. It reads what is there, keeps
// nothing, asks no agent and changes nothing. Each fact has the time at which it became true or was written, and what is not known is "unknown".
const fs = require('fs'), path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const config = require('./config.js');
const adapters = require('./adapters.js');
const bans = require('./bans.js');
const budget = require('./budget.js');
const { present } = require('./check.js');
const focus = require('./focus.js');
const { git } = require('./git.js');
const go = require('./go-on.js');
const guard = require('./guard.js');
const { startedByWz } = require('./guide.js');
const { isRunning } = require('./running.js');
const planApproval = require('./product-plan-approval.js');
const productPlan = require('./product-plan.js');
const { see } = require('./scheduler.js');
const halt = require('./stop.js');

const UNKNOWN = 'unknown', AT_ONCE = 3, SESSIONS = 5; // So many projects are read at the same time, and so many sessions of each are named.
const IN_WORK = ['building', 'checking', 'reviewing', 'repairing', 'stopped'];
const names = (...parts) => { try { return fs.readdirSync(config.home(...parts)); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };

// --- Limits: the last reading that somebody made, from the ledger of the budget or from the usage guard. A window that began again since says nothing any more.
function limitsOf(adapter, now) {
  const found = [], faults = [], stored = guard.lastReading(adapter.id);
  if (stored?.status === 'ok') for (const w of stored.windows) found.push({ window: w.windowKey, usedPercent: w.usedPercent, resetsAt: w.resetsAt, at: stored.at });
  try { found.push(...budget.last(adapter.id)); } catch (e) { if (!(e instanceof WzError)) throw e; faults.push(e.message); }
  const newest = new Map();
  for (const w of found) if (!(Date.parse(newest.get(w.window)?.at) >= Date.parse(w.at))) newest.set(w.window, w);
  const windows = [...newest.values()].map(w => w.resetsAt !== null && Date.parse(w.resetsAt) <= now ? { ...w, usedPercent: UNKNOWN } : w);
  return { agent: adapter.id, windows: windows.length ? windows : UNKNOWN, reason: faults[0] ?? (windows.length ? null : 'nobody has read them on this device yet') };
}

// --- One project ---
async function timesOf(root, commits) {
  if (!commits.length) return new Map();
  const { stdout } = await git(['show', '-s', '--no-show-signature', '--format=%H %ct', ...new Set(commits)], { cwd: root });
  return new Map(stdout.split('\n').filter(Boolean).map(l => l.split(' ')).map(([sha, seconds]) => [sha, new Date(seconds * 1000).toISOString()]));
}

// The packages in work. Who holds one stands in its claim; the last sign is the newest entry of its journal.
function inWork({ packages, state }) {
  const gone = new Set(state.differences.filter(d => d.kind === 'claim_without_session').map(d => d.package)), shown = packages.filter(p => IN_WORK.includes(p.state));
  // One that is held and stands in no plan on the target branch is work too.
  for (const [name, p] of state.packages) if (p.living && !shown.some(s => s.package === name)) shown.push(packages.find(q => q.package === name) ?? { package: name, title: p.file?.title ?? null, objective: null, state: 'building', why: [] });
  return shown.map(({ package: name, title, objective, state: now, why }) => {
    const p = state.packages.get(name), claim = p?.living?.claim ?? null, entries = p?.last ? state.journals.filter(j => j.claimId === p.last.claimId).flatMap(j => j.entries) : [];
    return {
      package: name, title, objective, state: now, why, proven: p?.proven ?? null,
      heldBy: claim && { agent: claim.agent, session: claim.session, device: claim.device, branch: claim.branch, at: claim.claimedAt, running: gone.has(name) ? false : claim.process ? true : UNKNOWN },
      lastSign: entries.map(e => e.at).sort().at(-1) ?? claim?.claimedAt ?? null,
    };
  }).sort((a, b) => a.package < b.package ? -1 : 1);
}

// What only the owner can settle, each with the command that shows it. `commit`: its time is the age of the fact.
async function forOwner(at, { packages, objectives, cards, known, state }) {
  const { profile, root } = at, found = [], add = (kind, about, text, command, when = {}) => found.push({ kind, about, text, command, at: null, commit: null, ...when });
  const severe = await halt.open(profile.project);
  if (severe.length) add('stopped', null, `the project is stopped: ${severe.map(e => e.result.message).join('; ')}`, 'wz run --restart', { at: severe[0].at });
  for (const c of cards) if (!c.answer) add('question', c.package ?? c.objective ?? null, c.question, `wz objective --cards${c.objective ? ` ${c.objective}` : ''}`, { at: c.at });
  const com = known.commission;
  if (com?.why.length) add('commission', com.value?.id ?? null, `the commission does not count: ${com.why.join('; ')}`, 'wz commission --page');
  for (const o of objectives) {
    for (const m of o.milestones) if (m.offer?.state === 'waiting') add('milestone', m.id, `the milestone ${m.id} of ${o.objective} is offered`, `wz objective --page ${o.objective}`, { at: m.offer.at });
    if (o.state === 'draft' && known.objectives.find(k => k.id === o.objective)?.contract) add('contract', o.objective, `the contract of ${o.objective} does not count: ${o.why.join('; ')}`, `wz objective --status ${o.objective}`);
    const held = [...new Set(o.milestones.flatMap(m => m.held))];
    if (held.length) add('assumption', o.objective, `the work of ${o.objective} rests on what nobody confirmed: ${held.join(', ')}`, `wz objective --assumptions ${o.objective}`);
  }
  for (const p of packages) {
    const m = known.packages.find(k => k.package === p.package && k.objective === p.objective), commit = state.packages.get(p.package)?.at.commit ?? null;
    if (p.state === 'finished') add('change', p.package, `${p.package} is finished, and you decide about it`, 'wz review --page', { commit });
    if (p.state === 'accepted') add('merge', p.package, `${p.package} is accepted, and not merged yet`, `wz state ${p.package}`, { commit });
    if (p.state === 'proposed' && !p.objective && m?.value) add('package', p.package, `${p.package} is not approved: ${p.why.join('; ')}`, `wz state ${p.package}`);
    if (p.state === 'stopped' && !p.kind && !(p.card && !p.card.answer)) add('stopped', p.package, `${p.package} stopped: ${p.why.join('; ')}`, `wz state ${p.package}`, { at: p.stop?.at ?? null });
  }
  const plan = await productPlan.read(known.view, profile), open = plan ? planApproval.open(plan, await planApproval.answers(root, profile)) : [];
  if (open.length) add('plan', null, `the plan of the product does not count: ${open.join('; ')}`, 'wz plan --page');
  for (const d of state.differences) if (!d.clear && (d.answer === 'owner' || (d.owner && d.answer === null))) add('difference', d.key, d.message, 'wz state', { commit: d.commit ?? null });
  return found;
}

function warningsOf(at, { known, state }) {
  const found = known.faults.map(f => ({ code: f.code ?? 'INVALID_FILE', message: f.message, at: null, commit: null }));
  for (const d of state.differences) if (!d.clear && !d.owner && d.answer === null) found.push({ code: 'DIFFERENCE', message: `${d.message} [${d.key}]`, at: null, commit: d.commit ?? null });
  for (const c of state.arrived.strange) found.push({ code: 'NOT_ACCEPTED', message: `On ${at.target.branch} without the owner's yes: ${c.message.split('\n')[0]}`, at: null, commit: c.commit });
  for (const file of halt.placesOf(at.profile.project)) {
    let stat; try { stat = fs.statSync(file); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    found.push({ code: 'STOP_REQUESTED', message: `A stop was asked for: ${file} is there`, at: stat.mtime.toISOString(), commit: null });
  }
  return found;
}

// The run that works here, from its own record. One that was ended by force leaves the record behind.
async function runOf(project) {
  let text;
  try { text = fs.readFileSync(config.home('state', 'runs', `${project}.json`), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  let r; try { r = JSON.parse(text); } catch { return null; } // It is being written just now.
  return { package: r.package, at: r.at, running: await isRunning(r.process, r.at) };
}

// What the agents themselves list for the folders of a project, and what the journal of wz knows. That a session is listed says nothing about whether it still works.
function sessionsOf(root, { worktrees, journals }, all, env) {
  const entries = journals.flatMap(j => j.entries).filter(e => e.action === 'session-start'), ends = new Map(entries.filter(e => e.phase === 'result').map(e => [e.key, e]));
  const own = entries.filter(e => e.phase === 'intent').map(e => ({ agent: ends.get(e.key)?.result?.agent ?? UNKNOWN, session: e.key, at: ends.get(e.key)?.at ?? e.at }));
  const folders = [...new Set([root, ...worktrees.filter(w => !w.gone).map(w => w.path)].map(f => path.resolve(f)))];
  const found = [...all.flatMap(a => folders.flatMap(folder => go.list(a, { folder, env }).map(({ id, at }) => ({ agent: a.id, session: id, at })))), ...own].sort((a, b) => a.at < b.at ? 1 : -1);
  const once = found.filter((s, i) => found.findIndex(x => x.session === s.session) === i);
  return { newest: once.slice(0, SESSIONS), more: Math.max(0, once.length - SESSIONS) };
}

async function projectOf({ project, path: folder }, all, env) {
  const readAt = new Date().toISOString(), not = (code, message, hint = null) => ({ project, path: folder, readable: false, readAt, reason: { code, message, hint } });
  try {
    if (!path.isAbsolute(folder)) return not('PATH_NOT_WHOLE', `"${folder}" is no whole path, so it means another folder in each terminal`, 'Write the whole path into config.json');
    if (!fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory()) return not('FOLDER_GONE', `The folder ${folder} is not there`, 'Correct the path in config.json, or take the project out there');
    const at = await present(folder);
    if (at.profile.project !== project) return not('PROJECT_DIFFERS', `In ${folder} lies the project "${at.profile.project}"`, 'Correct the entry in config.json');
    const seen = await see(at), waiting = await forOwner(at, seen), warnings = warningsOf(at, seen), run = await runOf(project), sessions = sessionsOf(at.root, seen.state, all, env);
    const times = await timesOf(at.root, [at.target.commit, ...[...waiting, ...warnings].map(x => x.commit).filter(Boolean)]);
    const aged = ({ commit, at: when, ...x }) => ({ ...x, at: when ?? times.get(commit) ?? null });
    return { project, path: folder, readable: true, readAt, target: { branch: at.target.branch, commit: at.target.commit, at: times.get(at.target.commit) ?? null }, inWork: inWork(seen), run, waiting: waiting.map(aged), warnings: warnings.map(aged), sessions };
  } catch (e) {
    // Whatever is wrong with one project, the others are shown. A fault in wz itself keeps its place in the text.
    return not(e instanceof WzError ? e.code : 'UNEXPECTED', e.message, e instanceof WzError ? e.hint : String(e.stack).split('\n')[1]?.trim() ?? null);
  }
}

// --- All of them ---
async function pooled(list, work) {
  const done = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, list.length) }, async () => { while (next < list.length) { const i = next++; done[i] = await work(list[i]); } }));
  return done;
}

async function look({ env = process.env } = {}) {
  if (startedByWz(env.WZ_SESSION)) throw new WzError(EXIT.refused, 'STARTED_BY_WZ', 'wz started this session for one package, so it gets only its own project', 'Do only what your task says');
  const settings = config.load(), readAt = new Date().toISOString(), all = adapters.list(), listing = all.filter(a => adapters.addition(a, 'list') === 'supported');
  const listed = settings?.projects ?? [], projects = await pooled(listed, p => projectOf(p, listing, env));
  const found = bans.look(), waiting = found.state === 'accepted' ? [] : [{ kind: 'bans', about: null, text: `no session starts before you have looked at the bans (${found.state})`, command: 'wz profile --bans', at: null }];
  // What works here and stands in no list would otherwise be missing without a word.
  const others = [...new Set([...names('state', 'claims').filter(n => names('state', 'claims', n).some(f => f.endsWith('.json'))), ...names('state', 'runs').filter(f => f.endsWith('.json')).map(f => f.slice(0, -5))])].filter(n => !listed.some(p => p.project === n)).sort();
  return { device: config.deviceName(), readAt, limits: all.map(a => limitsOf(a, Date.parse(readAt))), budget: focus.lines(settings?.budget ?? null), waiting, projects, notListed: others };
}

// --- For people ---
const MINUTE = 60_000, UNITS = [[24 * 60 * MINUTE, 'day'], [60 * MINUTE, 'hour'], [MINUTE, 'minute']];
function age(at, now) {
  const ms = now - Date.parse(at ?? NaN);
  if (Number.isNaN(ms)) return 'age unknown';
  const [size, unit] = UNITS.find(([s]) => ms >= s) ?? [];
  if (!size) return 'just now';
  const n = Math.floor(ms / size);
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}
const oneLine = (text, most = 300) => { const s = String(text).replace(/[\s\p{Cc}]+/gu, ' ').trim(); return s.length > most ? `${s.slice(0, most - 1)}…` : s; };

function shown({ device, readAt, limits, budget: own, waiting, projects, notListed }) {
  const now = Date.parse(readAt), ago = at => age(at, now), section = (title, list, line) => list.length ? [`  ${title}: ${list.length}`, ...list.flatMap(line)] : [];
  const wait = w => [`    ${oneLine(w.text)} (${ago(w.at)})`, `        ${w.command}`];
  const held = h => h ? `, ${h.agent}, session ${oneLine(h.session, 60)} on ${h.device}, held since ${ago(h.at)}${h.running === false ? ', and nobody works there' : h.running === UNKNOWN ? ', whether it works is unknown' : ''}` : ', held by nobody';
  const one = p => !p.readable ? [`${p.project}  ${p.path}`, `  Cannot be read: ${oneLine(p.reason.message, 600)}`] : [
    `${p.project}  ${p.path}`, `  ${p.target.branch} at ${p.target.commit.slice(0, 12)}, ${ago(p.target.at)}`,
    ...(p.run ? [`  Run: ${p.run.package}, begun ${ago(p.run.at)}${p.run.running ? '' : ', and it was ended by force'}`] : []),
    ...section('Waits for you', p.waiting, wait),
    ...section('In work', p.inWork, w => [`    ${w.package}${w.title ? ` "${oneLine(w.title, 80)}"` : ''}: ${w.state}${held(w.heldBy)}; last sign ${ago(w.lastSign)}`, ...(w.state === 'stopped' ? [`        ${oneLine(w.why.join('; '))}`] : [])]),
    ...section('Warnings', p.warnings, w => [`    ${w.code}: ${oneLine(w.message)} (${ago(w.at)})`]),
    ...section('Newest sessions', p.sessions.newest, s => [`    ${s.agent} ${s.session}, last written ${ago(s.at)}`]), ...(p.sessions.more ? [`    and ${p.sessions.more} older`] : []),
    ...(p.waiting.length || p.inWork.length ? [] : ['  Nothing is in work, and nothing waits for you']),
  ];
  return [
    `${device}, ${projects.length} ${projects.length === 1 ? 'project' : 'projects'}, looked at ${readAt}`,
    ...limits.flatMap(l => l.windows === UNKNOWN ? [`Limits of ${l.agent}: unknown, ${l.reason}`] : [`Limits of ${l.agent}:`, ...l.windows.map(w => `  ${w.window}: ${w.usedPercent === UNKNOWN ? 'unknown, it began again since' : `${w.usedPercent} %`}, read ${ago(w.at)}${w.resetsAt ? `, starts again at ${w.resetsAt}` : ''}`)]),
    ...own, ...waiting.flatMap(w => [`Waits for you: ${w.text}`, `    ${w.command}`]),
    ...projects.flatMap(p => ['', ...one(p)]),
    ...(notListed.length ? ['', `In work, but not in the list of this device: ${notListed.join(', ')}`] : []),
  ].join('\n');
}

async function command() {
  const data = await look(), broken = data.projects.filter(p => !p.readable), warnings = [];
  if (!data.projects.length) warnings.push({ code: 'NO_PROJECTS', message: 'The device settings name no project', hint: `Add each one under "projects" in ${config.home('config.json')}: { "project": "<name>", "path": "<whole path>" }` });
  if (data.notListed.length) warnings.push({ code: 'PROJECT_NOT_LISTED', message: `Wizzed works in projects that the device settings do not name: ${data.notListed.join(', ')}`, hint: `They are shown as soon as they stand under "projects" in ${config.home('config.json')}` });
  return { exitCode: broken.length ? EXIT.problems : EXIT.done, data, text: shown(data), warnings, errors: broken.map(p => ({ code: 'PROJECT_UNREADABLE', message: `${p.project}: ${p.reason.message}`, hint: p.reason.hint })) };
}

module.exports = { look, command, age };
