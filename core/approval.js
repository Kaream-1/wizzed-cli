'use strict';
// What the owner approved (Spec 03, section 3.1; R1-09, E3-01). A yes counts only from the target branch: nobody who works on another
// branch can give it. A contract also needs the owner's decision record (Spec 02, section 3.3) for exactly this text.
const fs = require('fs'), path = require('path');
const { isDeepStrictEqual } = require('util');
const { home } = require('./config.js');
const { readFiles } = require('./files.js');
const history = require('./history.js');
const objectives = require('./objectives.js');
const packages = require('./packages.js');
const { grantsOf } = require('./grants.js');
const { outside, packagesOf, widened } = require('./plan-check.js');
const { unchanged } = require('./records.js');
const commission = require('./commission.js');
const steps = require('./steps.js');
const schemaCheck = require('./schema-check.js');

const OWNER = 'owner', PACKAGE = /^\.wizzed\/packages\/([^/]+)\.json$/;
const SUMMED = /-[0-9a-f]{8}-[0-9a-f]{16}\.json$/; // The name of a record that core/decide.js wrote ends with its checksum.
const today = () => new Date().toISOString().slice(0, 10);

// A level is that of one pack or of one component.
const levelFaults = ({ pack, component, from, to }) => [
  ...([pack, component].filter(x => typeof x === 'string').length === 1 ? [] : [{ path: 'details', message: 'needs either pack or component' }]),
  ...Object.entries({ from, to }).filter(([, n]) => ![0, 1, 2, 3].includes(n)).map(([field]) => ({ path: `details.${field}`, message: 'must be a level from 0 to 3' })),
];

const parseDecision = (text, label) => schemaCheck.parse('decision', text, label, d => [
  ...(d.type === 'change' ? ['package', 'class'].flatMap(f => d[f] === null ? [{ path: f, message: 'is missing: a decision about a change names it' }] : []) : []),
  ...(d.type === 'contract' && typeof d.details.objective !== 'string' ? [{ path: 'details.objective', message: 'is missing: a decision about a contract names its objective' }] : []),
  ...(d.type === 'mandate' && d.details.grants && !(typeof d.details.objective === 'string' && typeof d.details.card === 'string') ? [{ path: 'details', message: 'needs objective and card: what widens a mandate names both' }] : []),
  ...(d.type === 'mandate' && d.details.commission !== undefined && typeof d.details.commission !== 'string' ? [{ path: 'details.commission', message: 'must be the ID of a commission' }] : []),
  ...(d.type === 'level' ? levelFaults(d.details) : []),
  // Whatever was decided: of a milestone the class is the highest of its packages (R2-21).
  ...(d.decision === 'accept' && d.class === 'protected' && d.qualifiedReviewer === null ? [{ path: 'qualifiedReviewer', message: 'is missing: a protected change needs the name of the qualified person' }] : []),
  ...(Number.isNaN(Date.parse(d.at)) ? [{ path: 'at', message: `"${d.at}" is not a time` }] : []),
]);

// The decisions of a project on this device, the oldest first. Of two at the same moment the yes comes first, so that the other one counts.
// A damaged record is an error and never "no decision": it could be a no.
async function decisions(project) {
  const place = home('records', 'decisions', project);
  let names;
  try { names = fs.readdirSync(place); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const files = names.filter(n => n.endsWith('.json')).sort().map(n => path.join(place, n)), yes = d => d.decision === 'accept' ? 0 : 1;
  return (await readFiles(files)).map((data, i) => { const text = data.toString('utf8'); return parseDecision(SUMMED.test(files[i]) ? unchanged(files[i], text) : text, files[i]); }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || yes(a) - yes(b));
}

// The same agreement. "approved" is left out: the owner sees a draft, and it becomes true with the yes.
const same = (a, b) => isDeepStrictEqual({ ...a, approved: null }, { ...b, approved: null });

// Why a contract on the target branch does not count: a list of sentences, empty if it does.
// `answers`: the decisions about it, the oldest first: [{ decision, contract }], the contract as it was at the commit that was decided, or null
function open(contract, answers, day) {
  const found = [], yes = answers.findLastIndex(a => a.decision === 'accept');
  if (!contract.approved) found.push('"approved" is not true there');
  if (yes < 0) found.push('no decision of the owner accepts it');
  else if (!answers[yes].contract) found.push('the commit that the owner accepted is not there any more, so nobody can compare it');
  else if (!same(answers[yes].contract, contract)) found.push('it changed after the owner\'s yes');
  else if (answers.slice(yes + 1).some(a => a.contract === null || same(a.contract, contract))) found.push('the owner took the yes back');
  if (contract.mandate.until < day) found.push(`its mandate ended on ${contract.mandate.until}`);
  return found;
}

// Where the plan of an objective lies: on its own branch, here before the remote one, otherwise on the target branch.
function planPlaces(heads, id, target) {
  const branch = objectives.branchOf(id), far = [...heads.keys()].filter(r => r.startsWith('refs/remotes/') && r.replace(/^refs\/remotes\/[^/]+\//, '') === branch).sort();
  return [`refs/heads/${branch}`, ...far].filter(r => heads.has(r)).map(ref => ({ ref, commit: heads.get(ref) })).concat({ ref: target.ref, commit: target.commit });
}

// The first plan of each objective that is there: id → { text, ref, commit }
async function plansOf(root, heads, ids, target) {
  const all = ids.flatMap(id => planPlaces(heads, id, target).map(p => ({ id, ...p }))), texts = await objectives.blobs(root, all.map(p => [p.commit, objectives.planFile(p.id)])), found = new Map();
  all.forEach(({ id, ref, commit }, i) => { if (texts[i] !== null && !found.has(id)) found.set(id, { text: texts[i], ref, commit }); });
  return found;
}

// The commission on the target branch: { value, signature, why }, or null if there is none. `value` is null if it cannot be read.
// `texts`: the present one, and those at the commits that the owner decided about, which are `given`.
function commissionOf([text, ...before], given, { profile, files, day }) {
  if (text === null || text === undefined) return null;
  const now = objectives.attempt(() => commission.parse(text)), old = given.map((d, i) => ({ decision: d.decision, commit: d.commit, value: before[i] === null ? null : objectives.attempt(() => commission.parse(before[i], 'decided')).value ?? null }));
  if (now.faults) return { value: null, signature: null, why: [`its file is not valid: ${now.faults.map(f => f.message).join('; ')}`], faults: now.faults };
  return { value: now.value, ...commission.open(now.value, old.filter((a, i) => given[i].details.commission === now.value.id), { profile, files, day }), faults: [] };
}

// Whether the owner accepted the product plan personally, for a commission that wants that first: a list of sentences, empty if so.
async function planFirst(root, profile, view) {
  const plans = require('./product-plan-approval.js'), plan = await require('./product-plan.js').read(view, profile); // Here, because both ask this file for the decisions.
  return plan ? plans.open(plan, (await plans.answers(root, profile)).filter(a => !a.allowedBy)) : ['there is no product plan yet'];
}

// Everything that waits for a yes or has one. A package counts as approved
//   alone:          if its file is on the target branch and says so there
//   of an objective: if the contract counts and the package lies inside the mandate
// A contract counts with the owner's yes, or because wz made it from a commission that counts, and it stays inside that (R3-63).
// → { objectives: [{ id, contract, plan, planAt, approved, why }], packages: [{ package, title, objective, value, approved, why }], goals, faults, view, heads, plans, grants, decisions, commission }
async function approvals({ root, profile, target, commit }, day = today()) {
  const all = await decisions(profile.project); // First and alone: if it ends with an error, no Git may still be at work here.
  const [view, present, heads] = await Promise.all([objectives.atCommit(root, target.commit, target.branch), commit === target.commit ? null : objectives.atCommit(root, commit, 'the present commit'), history.heads(root)]), here = present ?? view;
  const ids = objectives.objectivesIn(view), drafts = objectives.objectivesIn(here).filter(id => !ids.includes(id)), notThere = `it is not on ${target.branch}`;
  const own = v => v.files.flatMap(f => PACKAGE.exec(f)?.[1] ?? []), alone = own(view);
  const signed = all.filter(d => d.type === 'mandate' && d.by === OWNER && d.details.commission !== undefined), hasOne = view.files.includes(commission.FILE), asked = hasOne ? [target.commit, ...signed.map(d => d.commit)].map(c => [c, commission.FILE]) : [];
  const about = all.filter(d => d.type === 'contract' && d.by === OWNER && ids.includes(d.details.objective));
  const there = [objectives.GOALS, ...ids.map(objectives.contractFile), ...alone.map(id => `.wizzed/packages/${id}.json`)];
  // Everything in one question, because starting Git is slow on some computers.
  const [[blobs, made], plans] = await Promise.all([objectives.blobs(root, [...there.map(f => [target.commit, f]), ...about.map(d => [d.commit, objectives.contractFile(d.details.objective)]), ...asked]).then(async b => [b, hasOne ? await steps.all(profile.project) : []]), plansOf(root, heads, ids, target)]);
  const texts = new Map(there.map((f, i) => [f, blobs[i]]).filter(([, text]) => text !== null)), decided = blobs.slice(there.length), faults = [], com = hasOne ? commissionOf(blobs.slice(there.length + about.length), signed, { profile, files: view.files, day }) : null;
  const read = work => { const r = objectives.attempt(work); if (r.faults) faults.push(...r.faults); return r; };

  const goals = texts.has(objectives.GOALS) ? read(() => objectives.parseGoals(texts.get(objectives.GOALS), `${objectives.GOALS} on ${target.branch}`)).value?.goals ?? null : [];
  const answers = about.map((d, i) => ({ id: d.details.objective, decision: d.decision, contract: decided[i] === null ? null : objectives.attempt(() => objectives.parseContract(decided[i], 'decided', d.details.objective)).value ?? null }));

  const found = [], members = [], grants = new Map(ids.map(id => [id, grantsOf(all, id)]));
  if (com) faults.push(...com.faults);
  const contracts = new Map(ids.map(id => { const file = objectives.contractFile(id); return [id, read(() => objectives.parseContract(texts.get(file), `${file} on ${target.branch}`, id)).value ?? null]; }));
  const planned = new Map([...plans].map(([id, at]) => [id, read(() => objectives.parsePlan(at.text, `${objectives.planFile(id)} on ${at.ref}`, id)).value ?? null]));
  // A share counts for a week, so an objective whose milestones are all accepted takes none of it any more.
  const finished = id => { const ms = planned.get(id)?.milestones ?? [], last = m => [...all.filter(d => d.type === 'milestone' && d.by === OWNER), ...made.filter(s => s.kind === 'milestone').map(s => ({ ...s, decision: 'accept' }))].filter(d => d.details.objective === id && d.details.milestone === m.id).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).at(-1); return ms.length > 0 && ms.every(m => last(m)?.decision === 'accept'); };
  const under = ids.filter(id => contracts.get(id)?.commission !== undefined), waits = under.length && com?.value?.showPlanFirst && !com.why.length ? await planFirst(root, profile, view) : [];
  if (com) Object.assign(com, com.why.length ? { used: null, left: null } : commission.judge(com.value, under.map(id => ({ id, contract: contracts.get(id), finished: finished(id) })), made.filter(s => s.kind === 'contract'), profile), { planFirst: waits, finished });
  // Why a contract does not count as made from the commission.
  const notUnder = (id, contract) => {
    const name = contract.commission;
    if (!com) return [`it was made from the commission ${name}, and ${target.branch} has none`];
    if (com.why.length) return [`the commission ${com.value?.id ?? name} does not count: ${com.why.join('; ')}`];
    const back = answers.filter(a => a.id === id).at(-1);
    return [...com.found.get(id), ...(waits.length ? [`the commission wants the product plan first, and that does not count: ${waits.join('; ')}`] : []), ...(back && back.decision !== 'accept' && (back.contract === null || same(back.contract, contract)) ? ['the owner took it back'] : []), ...(contract.mandate.until < day ? [`its mandate ended on ${contract.mandate.until}`] : [])];
  };
  for (const id of ids) {
    const contract = contracts.get(id), at = plans.get(id) ?? null, plan = planned.get(id) ?? null;
    let why = contract ? open(contract, answers.filter(a => a.id === id), day) : ['its contract is not valid'], allowedBy = why.length ? null : OWNER;
    if (contract?.commission !== undefined && why.length) { why = notUnder(id, contract); if (!why.length) allowedBy = contract.commission; }
    found.push({ id, contract, approved: !why.length, why, allowedBy, plan, planAt: at && { ref: at.ref, commit: at.commit } });
    for (const p of plan ? packagesOf(plan) : []) {
      const reasons = why.length ? [`the contract of ${id} does not count: ${why.join('; ')}`] : outside(widened(contract.mandate, grants.get(id), p, profile), p, profile);
      members.push({ package: p.id, title: p.title, objective: id, value: p, why: reasons });
    }
  }
  for (const id of drafts) found.push({ id, contract: null, approved: false, why: [notThere], allowedBy: null, plan: null, planAt: null });

  for (const id of alone) {
    const file = `.wizzed/packages/${id}.json`, value = read(() => packages.parse(texts.get(file), `${file} on ${target.branch}`, id)).value ?? null;
    members.push({ package: id, title: value?.title ?? null, objective: null, value, why: !value ? ['its file is not valid'] : value.approved ? [] : [`"approved" is not true on ${target.branch}`] });
  }
  for (const id of own(here)) if (!alone.includes(id)) members.push({ package: id, title: null, objective: null, value: null, why: [notThere] });
  // Two packages with one name: nobody can say which of them the yes meant.
  for (const m of members) if (members.some(x => x !== m && x.package === m.package)) m.why = [...m.why, 'its ID is used twice in this project'];
  return { objectives: found, packages: members.map(m => ({ ...m, approved: !m.why.length })), goals, faults, view, heads, plans, grants, decisions: all, commission: com };
}

// Work without a goal of the owner (R10-04). It is listed and never refused. `goals` is null if the file cannot be read.
function withoutGoal({ objectives: list, packages: members, goals }) {
  const names = goals?.map(g => g.id) ?? [];
  return [
    ...list.filter(o => o.contract && !names.includes(o.contract.goal)).map(o => ({ kind: 'objective', id: o.id, why: o.contract.goal === null ? 'it names no goal' : `it names ${o.contract.goal}, which is not in ${objectives.GOALS}` })),
    ...members.filter(m => m.objective === null && m.value && !m.value.goal.trim()).map(m => ({ kind: 'package', id: m.package, why: 'it stands alone and says no goal' })),
  ];
}

module.exports = { OWNER, parseDecision, decisions, open, same, plansOf, approvals, withoutGoal };
