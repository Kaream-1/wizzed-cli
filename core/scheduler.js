'use strict';
// What can start now (Spec 03, sections 4 and 6; R1-10, R10-05). States and progress are worked out each time from Git, records and journal, and none is
// stored. Nothing here writes. A package waits until everything it needs is finished: integrated into the branch of the same objective, or accepted
// by the owner and merged into the target branch.
const accepted = require('./accepted.js');
const assumptions = require('./assumptions.js');
const cards = require('./cards.js');
const register = require('./decision-register.js');
const { approvals } = require('./approval.js');
const failure = require('./failure.js');
const journal = require('./journal.js');
const { entriesOf, lastOf } = require('./last-run.js');
const objectives = require('./objectives.js');
const { look } = require('./objective-branch.js');
const { offer, isDue } = require('./offers.js');
const planCheck = require('./plan-check.js');
const same = require('./same-failure.js');
const { packageFileOf } = require('./planned.js');
const { count, madeOf } = require('./replan.js');
const { acceptedMilestones } = require('./product-plan-status.js');
const { rebuild, short } = require('./state.js');
const workflow = require('./workflow.js');

// Finishing comes before starting. The kinds of an offer, in this order.
// `ask` writes a card, `replan` corrects the plan (F5), `pattern` looks for the one cause of three similar failures (AR-05).
const ORDER = ['pattern', 'ask', 'replan', 'go-on', 'repair', 'integrate', 'new'];
const DONE = ['integrated', 'merged'], ALONE = 2;
// Nothing that wz could do alone opens a package again that stopped for one of these.
const FOR_THE_OWNER = ['PLAN_FAULT', 'NEEDS_OWNER', 'NEW_DEPENDENCY', 'PACKAGE_TOO_LARGE', 'REQUEST'];
// In an objective these correct the plan. The others are a question for the owner.
const PLANNED_AGAIN = ['PLAN_FAULT', 'PACKAGE_TOO_LARGE', 'REQUEST'];

// How many packages wait behind this one, one after the other: the longest chain that needs it.
function chains(members) {
  const behind = new Map(members.map(m => [m.package, []])), known = new Map();
  for (const m of members) for (const n of m.value?.needs ?? []) behind.get(n)?.push(m.package);
  const length = (name, open = new Set()) => {
    if (known.has(name)) return known.get(name);
    if (open.has(name)) return 0; // A circle. The check of the plan names it.
    const found = Math.max(0, ...behind.get(name).map(n => 1 + length(n, new Set([...open, name]))));
    known.set(name, found);
    return found;
  };
  return new Map(members.map(m => [m.package, length(m.package)]));
}

// { objectives, packages, offered, known, state, stands, patterns, cards }
//   packages   [{ package, title, objective, milestone, state, step, why, waits, priority, chain }]
//   offered    those that can go on or start, the first one first: { package, objective, kind }
async function see(at) {
  const { root, profile } = at, known = await approvals(at), journals = await journal.readAll(profile.project), given = { heads: known.heads, journals };
  const planned = new Map(known.packages.filter(m => m.objective && m.value).map(m => [m.package, m.value]));
  const stands = new Map(await Promise.all(known.objectives.map(async o => [o.id, await look(at, o.id, given)]))), state = await rebuild(at, { planned });
  const faults = new Map();
  for (const { id, contract, plan, planAt } of known.objectives) if (contract && plan) {
    const interfaces = objectives.interfacesIn(await objectives.atCommit(root, planAt.commit, planAt.ref));
    faults.set(id, planCheck.check(plan, contract, { profile, interfaces, grants: known.grants.get(id), elsewhere: planCheck.elsewhere(known, id) }));
  }
  // What each objective assumed, and which stand-ins on its branch still wait for an answer.
  const assumed = new Map();
  for (const { id, contract, approved } of known.objectives) if (approved && contract) {
    const { head } = stands.get(id), stored = await assumptions.at(root, head, id), list = [...stored, ...contract.assumptions.filter(a => a.id && !stored.some(x => x.id === a.id)).map(a => ({ ...a, standIn: null }))];
    const left = new Set(assumptions.open(list).filter(a => a.standIn).map(a => a.id));
    assumed.set(id, { list, held: left.size ? [...new Set((await assumptions.standIns(root, head)).map(m => m.id).filter(n => left.has(n)))] : [] });
  }
  // Decisions that contradict each other, as they stand on the branch of each objective.
  const asked = cards.all(profile.project, known.decisions), conflicts = new Map(), settled = register.settledBy(asked);
  for (const { id, approved } of known.objectives) if (approved) conflicts.set(id, register.conflicts(await register.at(root, stands.get(id).head ?? at.target.commit, settled)));
  const said = accepted.newest(state.given), landed = new Set(state.arrived.landed.map(l => l.package)), milestones = await acceptedMilestones(at), chain = chains(known.packages);
  const offers = new Map(known.objectives.map(({ id, plan }) => [id, new Map((plan?.milestones ?? []).map(m => [m.id, offer(stands.get(id).entries, state.given, id, m.id)]))]));
  const seen = { target: at.target, cards: asked, assumed, known, state, stands, faults, said, landed, milestones, offers }, packages = known.packages.map(m => stateOf(seen, m, chain.get(m.package))), byName = new Map(packages.map(p => [p.package, p]));

  // The owner said that an objective has grown enough: what has begun is finished, and nothing new begins.
  const ended = new Map(asked.filter(c => c.about === 'growth' && c.answer?.option === 'stop' && !known.decisions.some(d => d.type === 'contract' && d.by === 'owner' && d.details.objective === c.objective && d.at > c.answer.at)).map(c => [c.objective, c]));

  for (const p of packages) {
    const needs = known.packages.find(m => m.package === p.package && m.objective === p.objective).value?.needs ?? [];
    p.waits = needs.filter(n => { const q = byName.get(n); return !q || !(q.state === 'merged' || (q.state === 'integrated' && q.objective === p.objective)); });
    const open = p.kind === 'new' && assumed.has(p.objective) ? assumptions.holding(assumed.get(p.objective).list, known.packages.find(m => m.package === p.package && m.objective === p.objective).value) : [];
    if (open.length) { Object.assign(p, { state: 'waiting', kind: null, why: open.map(a => `it needs your answer about ${a.id}: ${a.text}`) }); continue; }
    const [conflict] = ['go-on', 'repair', 'new'].includes(p.kind) && p.objective ? register.touching(conflicts.get(p.objective) ?? [], known.packages.find(m => m.package === p.package && m.objective === p.objective).value.touches) : [];
    if (conflict) { Object.assign(p, { conflict, state: 'waiting', kind: null, why: [`two decisions about "${conflict.topic}" contradict each other: ${conflict.files.join(' and ')}`] }); continue; }
    if (p.kind === 'new' && ended.has(p.objective)) { Object.assign(p, { state: 'waiting', kind: null, why: [`you said to stop here (${ended.get(p.objective).id}): ${ended.get(p.objective).question}`] }); continue; }
    // A corrected plan can give a new need to a package that was begun already.
    if (p.state !== 'ready' && !(p.objective && ['go-on', 'repair'].includes(p.kind))) continue;
    if (p.waits.length) Object.assign(p, { state: 'waiting', kind: null, why: [`it needs ${p.waits.map(n => `${n} (${byName.get(n)?.state ?? 'unknown'})`).join(', ')}`] });
  }
  // Three packages with one failure: nothing of this objective begins or is repaired before its cause is known.
  const patterns = new Map();
  for (const o of known.objectives) {
    const mine = packages.filter(p => p.objective === o.id), found = o.approved && ![...offers.get(o.id).values()].some(x => x?.state === 'rejected') && same.due(state.journals, o.id, new Set(mine.map(p => p.package)));
    if (!found) continue;
    patterns.set(o.id, found);
    for (const p of mine) if (['go-on', 'repair', 'new'].includes(p.kind)) p.kind = null, p.why = [`${found.packages.join(', ')} failed in the same way, and the cause comes first`];
    const p = mine.findLast(x => found.packages.includes(x.package) && !DONE.includes(x.state)) ?? mine.find(x => found.packages.includes(x.package));
    p.kind = 'pattern';
  }
  // So many results wait for the owner that nothing of a further milestone begins (profile, limits.undecided). What has begun is finished.
  const undecided = [...offers.values()].flatMap(o => [...o.values()]).filter(o => o?.state === 'waiting').length, limit = profile.limits.undecided;
  const begun = p => offers.get(p.objective)?.get(p.milestone) || packages.some(q => q.objective === p.objective && q.milestone === p.milestone && !['ready', 'waiting'].includes(q.state));
  if (undecided >= limit) for (const p of packages.filter(x => x.kind === 'new' && x.objective && !begun(x))) Object.assign(p, { state: 'waiting', kind: null, why: [`${undecided} ${undecided === 1 ? 'milestone waits' : 'milestones wait'} for your decision, and the profile allows ${limit}`] });
  const offered = packages.filter(p => p.kind).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.priority - a.priority || b.chain - a.chain).map(({ package: name, objective, kind }) => ({ package: name, objective, kind }));
  return { packages, offered, objectives: known.objectives.map(o => progress(seen, o, packages.filter(p => p.objective === o.id))), known, state, stands, patterns, conflicts, cards: asked, assumed };
}

// One package, still without its needs. `kind` is null if it is not offered.
function stateOf({ target, cards: asked, known, state, stands, faults, said, landed, milestones, offers }, m, chain) {
  const { package: name, objective: id, value } = m, p = state.packages.get(name), here = id && stands.get(id), there = here?.packages.get(name);
  const milestone = id ? known.objectives.find(o => o.id === id).plan?.milestones.find(x => x.packages.some(q => q.id === name)) : null, flow = workflow.load(there?.state === 'out' ? 'repair' : 'package');
  const answer = (now, kind = null, why = [], results = null) => ({ package: name, title: m.title, objective: id, milestone: milestone?.id ?? null, state: now, kind, step: results && workflow.position(flow, { results })?.step.id || null, why, waits: [], priority: value?.priority ?? 0, chain });
  const decided = said.get(name), about = decided && decided.commit === p?.at.commit ? decided : null;

  // What is over stays over, also if the plan or the contract changed since.
  if (there?.state === 'in') return answer(milestones.has(`${id} ${milestone?.id}`) ? 'merged' : 'integrated');
  if (!id && landed.has(name) && p?.known !== 'contradicted' && decided?.decision === 'accept') return answer('merged');
  if (about?.decision === 'reject') return answer('rejected', null, [about.reason]);
  if (!id && about?.decision === 'accept') return answer('accepted', null, ['the owner accepted it, and it is not merged yet']);
  if (p?.living) {
    const gone = state.differences.some(d => d.kind === 'claim_without_session' && d.package === name);
    if (!gone) return { ...answer('building', null, [`session ${p.living.claim.session} works on it`]), held: true };
    // A run takes over only what another run left.
    if (!p.living.claim.session.startsWith('run-')) return { ...answer('building', null, [`session ${p.living.claim.session} holds it, and nobody works there: wz state ${name}`]), held: true };
  }

  if (!m.approved) return answer('proposed', null, m.why);
  if (id && faults.get(id)?.length) return answer('blocked', null, [`the plan of ${id} has faults: ${faults.get(id).map(f => f.message).join('; ')}`]);
  if (here?.foreign) return answer('blocked', null, [here.foreign.message]);
  const refused = id && [...offers.get(id)].find(([, o]) => o?.state === 'rejected');
  if (refused) return answer('blocked', null, [`the owner rejected the milestone ${refused[0]}: ${refused[1].decision.reason}`]);
  if (value.waitsFor) return answer('waiting', null, [`it waits for ${value.waitsFor}`]);
  if (milestone?.detail === 'rough') return answer('waiting', null, [`the milestone ${milestone.id} is not planned in full yet`]);

  const returned = about?.decision === 'return', entries = p?.last ? entriesOf(state.journals, p.last.claimId) : [], ran = entries.some(e => ['session-start', 'record'].includes(e.action)), last = lastOf(entries);
  const used = failure.history(state.journals, name, id ? packageFileOf(value) : p?.blobs(p.last?.branch ?? '').target ?? null, returned ? Date.parse(about.at) : 0).findLast(f => f.used);
  if (!returned && used) return answer('stopped', null, [`it failed too often: ${used.used}`]);
  if (!returned && FOR_THE_OWNER.includes(last.stop?.code)) {
    const open = id ? afterStop({ known, state, asked }, m, entries, last.stop) : { kind: null, why: [last.stop.message] };
    if (open) return { ...answer('stopped', open.kind, open.why), stop: open.stop, card: open.card ?? null };
  }
  // Work that was taken out counts as proven on its own branch. The newer work begins with the commit that takes the removal back.
  if (there?.state === 'out' && !workAfter(state, p, here)) return answer('repairing', 'repair', [`it was taken out: ${there.why}`], {});
  const started = p?.last && p.at.ref !== target.branch && p.at.commit !== p.last.start;
  if (p?.known === 'verified' && !returned && (!ran || last.next === 'nothing')) return id ? answer('reviewing', 'integrate', [], { build: 'passed', cause: 'passed', fix: 'passed', final: 'passed', review: 'passed' }) : answer('finished', null, [`the owner decides about ${short(p.at.commit)}`]);
  if (started || p?.living || ran) return answer(last.next === 'check' ? 'checking' : 'building', 'go-on', [returned ? `the owner returned it: ${about.reason}` : last.stop?.message ?? 'its last session ended before it was finished'], last.next === 'check' ? { build: 'passed', cause: 'passed', fix: 'passed' } : {});
  return answer('ready', 'new', [], {});
}
// What follows when a package of an objective stopped for something that it cannot solve: { kind, why, stop, card }, or null if the way is open again.
function afterStop({ known, state, asked }, { package: name, objective: id }, entries, last) {
  const noted = entries.findLast(e => e.action === 'stop' && e.key === last.code), stop = { ...last, at: noted?.at ?? entries.at(-1).at, about: noted?.result.about ?? null }, { contract, plan } = known.objectives.find(o => o.id === id);
  if (madeOf(state.journals, id, plan).some(e => e.at > stop.at && e.result.changed.includes(name))) return null;
  // A question without one of the six reasons is none for the owner (R3-67): twice the package goes on and decides itself, then the plan is at fault.
  if (last.code === 'NEEDS_OWNER' && !asked.some(c => c.package === name && c.objective === id && c.at >= stop.at) && cards.unfit(stop.about ?? {}, contract)) {
    const times = state.journals.filter(j => j.package === name).flatMap(j => j.entries).filter(e => e.action === 'stop' && e.key === last.code).length;
    return times <= ALONE ? null : { kind: 'replan', why: [last.message], stop };
  }
  const card = asked.findLast(c => c.objective === id && c.package === name && c.at >= stop.at) ?? null, again = PLANNED_AGAIN.includes(last.code) || (last.code === 'NEW_DEPENDENCY' && contract.mandate.newDependencies === 'refuse');
  if (!card) return { kind: again ? 'replan' : 'ask', why: [last.message], stop };
  if (!card.answer) return { kind: null, why: [`${card.id} waits for your answer: ${card.question}`], stop, card };
  if (card.answer.option === 'stop') return { kind: null, why: [`you said to leave it (${card.id}): ${last.message}`], stop, card };
  return ['dependency', 'owner'].includes(card.about) ? null : { kind: 'replan', why: [`you answered ${card.id}: ${card.answer.option}`], stop, card };
}
// Whether a session took the package up again after it was taken out.
const workAfter = (state, p, here) => Boolean(p?.last) && entriesOf(state.journals, p.last.claimId)[0]?.at > here.moves.findLast(m => m.kind === 'take-out' && m.package === p.id).at;


// How far an objective is. A milestone that is finished here is looked at, and then waits for the owner: core/milestone.js.
function progress({ known, assumed, state: { journals }, faults, stands, milestones: ended, offers }, { id, contract, approved, why, plan }, members) {
  const here = stands.get(id), done = members.filter(p => DONE.includes(p.state)).map(p => p.package);
  const milestones = (plan?.milestones ?? []).map(m => ({ id: m.id, title: m.title, detail: m.detail, done: m.packages.filter(p => done.includes(p.id)).length, of: m.packages.length, offer: offers.get(id).get(m.id), held: assumed.get(id)?.held ?? [] }));
  const full = milestones.filter(m => m.detail === 'full' && m.of > 0), is = s => milestones.filter(m => m.offer?.state === s), rejected = is('rejected')[0];
  const ready = full.length > 0 && full.every(m => m.done === m.of), open = milestones.some(m => m.offer?.state === 'returned' && !m.offer.taken);
  const state = !approved ? 'draft' : here.foreign || faults.get(id)?.length ? 'blocked' : !here.started ? 'approved' : rejected ? 'rejected' : open ? 'returned'
    : !ready ? 'running' : full.some(m => isDue(m, m.offer)) ? 'verifying' : is('waiting').length ? 'waiting' : is('accepted').length === milestones.length ? 'accepted' : 'running';
  return { objective: id, title: contract?.title ?? null, state, why: approved ? [...here.foreign ? [here.foreign.message] : [], ...rejected ? [`the owner rejected ${rejected.id}: ${rejected.offer.decision.reason}`] : [], ...(faults.get(id) ?? []).map(f => f.message), ...(assumed.get(id)?.held ?? []).map(n => `the stand-in ${n} waits for your answer, and no milestone is offered before`), ...plan ? [] : ['it has no plan yet']] : why, done: done.length, of: members.length, milestones, replans: contract ? replans(count(journals, { id, contract, plan }, known.grants.get(id)), id, ended) : null };
}

// How often the plan was corrected, and how often that led to a milestone that the owner accepted (AR-07).
const replans = ({ tried, limit, made }, id, ended) => ({ tried, limit, made: made.length, accepted: made.filter(e => ended.has(`${id} ${e.result.milestone}`)).length });

module.exports = { ORDER, see, workAfter };
