'use strict';
// What of a product plan is proven, in work and open (Spec 03, sections 3.12 and 9; R3-45), and how a contract is tied to it. Everything is worked
// out from contracts on the target branch, evidence and the owner's decisions. Nobody types a status in.
const accepted = require('./accepted.js');
const { approvals } = require('./approval.js');
const order = require('./build-order.js');
const { git } = require('./git.js');
const objectives = require('./objectives.js');
const { packagesOf } = require('./plan-check.js');
const approval = require('./product-plan-approval.js');
const { disproved, stepped, waitingFor } = require('./product-plan-check.js');
const { idsIn, read } = require('./product-plan.js');
const { rebuild } = require('./state.js');

const phaseOf = contract => contract.phase === undefined ? null : +(/\d+/.exec(contract.phase)?.[0] ?? NaN);

// How a contract and the packages of its plan name the product plan: { errors, warnings }, each { code, message, hint }
function linked(id, contract, own, plan) {
  const errors = [], warnings = [], error = (code, message, hint = null) => errors.push({ code, message, hint }), warn = (code, message, hint = null) => warnings.push({ code, message, hint });
  if (!plan) {
    if (contract.phase !== undefined || contract.acceptance.some(a => a.requirements)) warn('NO_PRODUCT_PLAN', `${id} names a phase or requirements, but this project has no product plan`);
    return { errors, warnings };
  }
  const known = new Set(plan.requirements.map(r => r.id)), there = ids => ids.filter(r => !known.has(r));
  if (contract.phase === undefined) warn('NO_PHASE', `${id} names no phase of the product plan`);
  else if (!plan.phases.has(phaseOf(contract))) error('UNKNOWN_PHASE', `${id} names the phase "${contract.phase}", which the product plan does not have`);
  for (const a of contract.acceptance) {
    if (!a.requirements) warn('ITEM_WITHOUT_REQUIREMENT', `${id}: the acceptance item ${a.id} names no requirement of the product plan: "${a.statement}"`, 'Name the requirement, or propose one to the owner');
    for (const r of there(a.requirements ?? [])) error('UNKNOWN_REQUIREMENT', `${id}: the acceptance item ${a.id} names ${r}, which the product plan does not have`);
  }
  for (const p of own ? packagesOf(own) : []) for (const r of there(idsIn(p.source ?? ''))) error('UNKNOWN_REQUIREMENT', `${p.id} names ${r} as its source, which the product plan does not have`);
  return { errors, warnings };
}

const isIn = async (root, commit, target) => (await git(['merge-base', '--is-ancestor', commit, target], { cwd: root, accept: [0, 1, 128] })).exitCode === 0;

// The milestones that the owner accepted, also with a commission, and that are in the target branch: "objective milestone" → the decision. The newest answer about one decides.
async function acceptedMilestones({ root, profile, target }) {
  const last = new Map();
  for (const d of await accepted.answers(profile.project)) if (d.type === 'milestone') last.set(`${d.details.objective} ${d.details.milestone}`, d);
  const yes = [...last].filter(([, d]) => d.decision === 'accept'), there = await Promise.all(yes.map(([, d]) => isIn(root, d.commit, target.commit)));
  return new Map(yes.filter((x, i) => there[i]));
}

// { plan: null } if there is none, otherwise everything that wz plan --status shows.
async function status(at) {
  const { root, profile, target } = at, known = await approvals(at), plan = await read(known.view, profile);
  if (!plan) return { plan: null };
  const planned = new Map(known.packages.filter(m => m.objective !== null && m.value).map(m => [m.package, m.value])), mayCount = new Set(known.packages.filter(m => m.objective !== null && m.approved).map(m => m.package));
  const [state, agreed, given] = await Promise.all([rebuild(at, { planned }), acceptedMilestones(at), approval.answers(root, profile)]);

  // An acceptance item of a contract. What only a session can see counts if the accept session said yes, and the owner accepted that milestone.
  const now = id => { const p = state.packages.get(id); return p ? state.judge(p, target.commit) : null; };
  const items = known.objectives.filter(o => o.contract).flatMap(o => o.contract.acceptance.map(a => {
    const covering = o.plan?.milestones.filter(m => m.covers.includes(a.id)) ?? [], packs = o.plan ? packagesOf(o.plan).filter(p => p.acceptance.some(x => x.id === a.id)) : [];
    const whole = covering.length > 0 && covering.every(m => m.detail === 'full');
    const decided = said => covering.length > 0 && covering.every(m => { const d = agreed.get(`${o.id} ${m.id}`); return Boolean(d) && said(d); });
    const shown = a.proof === 'session' ? decided(d => d.details.items?.some(i => i.id === a.id && i.met === 'yes') ?? false) : a.proof === 'owner' ? decided(() => true)
      : whole && packs.some(p => p.acceptance.some(x => x.id === a.id && x.proof === a.proof)) && packs.every(p => { const j = mayCount.has(p.id) ? now(p.id) : null; return j?.known === 'verified' && j.included; });
    return { objective: o.id, id: a.id, statement: a.statement, proof: a.proof, requirements: a.requirements ?? [], proven: o.approved && shown, begun: o.approved && packs.some(p => { const s = state.packages.get(p.id); return Boolean(s && (s.living || s.commits.size)); }) };
  }));
  const stateOf = r => {
    const mine = items.filter(i => i.requirements.includes(r.id));
    return !mine.length ? 'without' : mine.every(i => i.proven) ? 'proven' : mine.some(i => i.begun || i.proven) ? 'work' : 'open';
  };
  const requirements = new Map(plan.requirements.map(r => [r.id, stateOf(r)])), warnings = [];
  const list = known.objectives.filter(o => o.contract).map(o => ({ id: o.id, phase: phaseOf(o.contract), approved: o.approved, finished: items.filter(i => i.objective === o.id).every(i => i.proven) }));

  const phases = [...plan.phases.keys()].map(phase => {
    const mine = plan.requirements.filter(r => r.phase === phase).map(r => r.id), pick = s => mine.filter(id => requirements.get(id) === s), objectivesHere = list.filter(o => o.phase === phase), left = pick('without');
    const ended = objectivesHere.length > 0 && objectivesHere.every(o => o.finished);
    if (ended) for (const id of left) warnings.push({ code: 'REQUIREMENT_UNCOVERED', message: `Phase ${phase} is at its end, and no objective covers ${id}` });
    return { phase, proven: pick('proven'), inWork: pick('work'), open: pick('open'), withoutObjective: left, objectives: objectivesHere.map(o => o.id), ended };
  });
  const outside = plan.requirements.filter(r => r.phase === null).map(r => r.id);
  for (const o of known.objectives.filter(x => x.contract)) { const l = linked(o.id, o.contract, o.plan, plan); warnings.push(...l.warnings, ...l.errors); }
  for (const a of disproved(plan)) warnings.push({ code: 'ASSUMPTION_WRONG', message: `${a.id} is wrong ("${a.text.slice(0, 80)}"), and phase ${a.phases.join(', ')} still names it`, hint: 'Compare the files of the phase with what was learned before it starts' });

  // A package of the product plan is finished when all its requirements are proven.
  const arranged = order.arrange(stepped(plan)), done = new Set(plan.packages.filter(p => p.requirements.length && p.requirements.every(r => requirements.get(r) === 'proven')).map(p => p.id));
  const decided = new Set(plan.decisions.filter(d => d.decided).map(d => d.id)), start = order.startable(arranged.all, done, decided), near = new Set([...start.free, ...start.held].map(p => p.id));
  const waits = p => ({ package: p.id, needs: p.needs.filter(n => !done.has(n)), conditions: p.conditions.filter(c => !decided.has(c)) });
  const why = approval.open(plan, given);
  return {
    plan, approved: !why.length, why, warnings: [...known.faults, ...warnings], phases, outsidePhases: outside, items: items.map(({ begun, ...i }) => i), decisions: waitingFor(plan, arranged),
    start: start.free.map(p => p.id), held: start.held.map(waits), waiting: [...arranged.all.values()].filter(p => !done.has(p.id) && !near.has(p.id)).map(waits), finished: [...done], next: start.next.map(p => p.id),
  };
}

module.exports = { linked, status, acceptedMilestones };
