'use strict';
// The command wz commission and what wz does by itself under one (Spec 03, section 3.13; R3-63, R3-64). --check, --page and --status only read. --decide is
// the owner's signature, at a terminal. --contract makes a contract with its mandate from a draft; the loop accepts a milestone. Both leave a record.
const fs = require('fs'), path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const accepted = require('./accepted.js');
const { approvals } = require('./approval.js');
const assumptions = require('./assumptions.js');
const { present } = require('./check.js');
const commission = require('./commission.js');
const { ANSWERS, chosen, person, decide } = require('./decide.js');
const { heads } = require('./history.js');
const milestonePage = require('./milestone-page.js');
const objectives = require('./objectives.js');
const { oneLine } = require('./packet.js');
const { commitOn } = require('./product-plan-adopt.js');
const productPlan = require('./product-plan.js');
const planPage = require('./product-plan-page.js');
const { linked } = require('./product-plan-status.js');
const { short } = require('./state.js');
const steps = require('./steps.js');

const { FILE } = commission, today = () => new Date().toISOString().slice(0, 10), HINT = 'wz commission --status';
const missing = where => new WzError(EXIT.notReady, 'NO_COMMISSION', `There is no commission ${where}`, `${FILE}, see the reference of the formats`);
const gapFaults = list => list.map(g => ({ code: 'KIT_INCOMPLETE', message: `${g.part}: ${g.message}`, hint: null }));
const ALWAYS = ['Its goal and its limits', 'New accounts, contracts and sign-ins', 'More money', 'Messages to others in your name', 'Deleting real data', 'Law, tax and medicine', 'Who receives the product', 'The first use of real people\'s data or money by protected parts'];

// The commission on the target branch, which must be readable: { known, com }
async function there(at) {
  const known = await approvals(at), com = known.commission;
  if (!com) throw missing(`on ${at.target.branch}`);
  if (!com.value) throw new WzError(EXIT.wrongUse, 'INVALID_FILE', `The commission on ${at.target.branch} cannot be used: ${com.why.join('; ')}`, 'wz commission --check');
  return { known, com };
}
const kitOf = ({ profile }, value, files) => commission.gaps(value, { profile, files, day: today() });

// The file as it lies in the worktree, before anybody signs it.
async function check({ root, profile }) {
  const here = await objectives.inWorktree(root), text = (await here.read([FILE])).get(FILE);
  if (text === undefined) throw missing('here');
  const value = commission.parse(text), errors = gapFaults(kitOf({ profile }, value, here.files));
  return { data: { commission: value, missing: errors.map(e => e.message) }, errors, exitCode: errors.length ? EXIT.problems : EXIT.done, text: errors.length ? `${value.id}: ${errors.length} ${errors.length === 1 ? 'part is' : 'parts are'} missing. Nothing starts before they are there` : `${value.id}: the kit is complete. The owner signs it on the target branch: wz commission --decide accept` };
}

function pageOf(c, { gaps, why, signature, branch, commit }) {
  const list = (title, lines) => [title, ...(lines.length ? lines : ['none is named']).map(l => `   ${l}`)], yes = x => x ? 'yes' : 'no', a = c.alone ?? {};
  return [
    `Commission ${c.id}, commit ${short(commit)} on ${branch}`, '',
    ...list('1  Goal, in your words', [oneLine(c.goal ?? 'missing', 4000)]), ...list('2  What must not happen', (c.mustNotHappen ?? []).map(x => oneLine(x, 1000))), ...list('3  Sources', c.sources ?? []),
    ...list('4  Limits', [`Until ${c.until ?? 'missing'}`, `At most ${c.budget?.weeklySharePercent ?? 'missing'} % of the weekly limit, for everything together`, `Money: ${c.budget?.usd === 0 ? 'none' : `${c.budget?.usd ?? 'missing'} USD. No agent tells wz what a session cost, so wz cannot keep this limit`}`]),
    ...list('5  Places', (c.places ?? []).map(p => `${p.id}${p.production ? ', the real one' : ''}${p.firstRelease ? ', with a first release' : ''}`)),
    ...list('6  What wz may do alone', [`Work of the class ${a.maxClass ?? 'missing'} at most; protected parts with invented data: ${yes(a.protectedWithInventedData)}`, ...(a.paths ? [`Only in ${a.paths.join(', ')}`] : ['In all components of the profile']), `Merge into ${branch}: ${yes(a.merge)}; first release: ${yes(a.firstRelease)}. Not part of this version yet: a person does both`, `You want to see the product plan first: ${yes(c.showPlanFirst)}`]),
    ...list('7  Accounts', (c.accounts ?? []).map(x => `${x.for}: ${x.notNeeded ? `not needed, ${oneLine(x.notNeeded, 400)}` : `${x.name ?? 'missing'}; key in: ${x.keyIn ?? 'missing'}`}`)), ...list('8  Who judges', (c.judges ?? []).map(j => `${j.for}: ${j.who ?? 'missing'}`)),
    ...list('9  How to reach you', [`Messages: ${c.reach?.messages ?? 'missing'}`, `Answers: ${c.reach?.answersOn ?? 'missing'}`]),
    ...list('10 What stays yours, also with this yes', [...ALWAYS, ...(c.showPlanFirst ? ['The product plan: you want to see it first'] : [])]),
    ...list(`11 Missing: ${gaps.length}`, gaps.length ? gaps.map(g => `${g.part}: ${g.message}`) : ['Nothing. The kit is complete']),
    ...list('12 Sign it?', [why.length ? `It does not count now: ${why.join('; ')}` : `It counts, with your yes to ${short(signature)}`, 'Your yes is the yes to the product plan if its two looks find nothing, to each contract that wz makes from it, and to each finished milestone without a grave warning. You can end or lower it at any time, from the next step on',
      ...(gaps.length ? ['Advice: first answer what is missing'] : why.length ? ['Advice: accept it if every line above is what you want'] : []), 'Answer: wz commission --decide accept, or return or reject with --reason "<reason>: <your words>"']),
  ].join('\n');
}
async function shown(at) {
  const { known, com } = await there(at), gaps = kitOf(at, com.value, known.view.files);
  return { com, gaps, text: pageOf(com.value, { ...com, gaps, branch: at.target.branch, commit: at.target.commit }) };
}
const page = async at => { const { com, gaps, text } = await shown(at); return { data: { commission: com.value, counts: !com.why.length, why: com.why, signature: com.signature, missing: gaps }, text }; };

async function answer(at, decision, { reason = '' }) {
  if (!ANSWERS.includes(decision)) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `"${decision}" is no decision. Use ${ANSWERS.join(', ')}`);
  person();
  const why = chosen(decision, reason.trim()), { com: { value }, gaps, text } = await shown(at);
  if (decision === 'accept' && gaps.length) throw new WzError(EXIT.refused, 'KIT_INCOMPLETE', `${value.id} cannot be signed yet. Missing: ${gaps.map(g => `${g.part}: ${g.message}`).join(' · ')}`, 'wz commission --check', { data: { missing: gaps } });
  const { record, file } = await decide({ project: at.profile.project, type: 'mandate', commit: at.target.commit, decision, reason: reason.trim(), details: { commission: value.id, ...(why && { reason: why }) } }, text);
  return { data: { decision: record, file }, text: `Recorded: ${decision} for the commission ${value.id} at ${short(at.target.commit)}${decision === 'accept' ? '\nwz makes the contracts from it: wz commission --contract <draft>' : '\nFrom the next step on nothing goes on under it'}` };
}

// What the sessions of all objectives under the commission used in the last seven days, in percent. `shareOf`: of core/objective-run.js
const usedBy = (seen, id, shareOf) => seen.known.objectives.filter(o => o.contract?.commission === id).reduce((sum, o) => sum + shareOf(seen.state.journals, new Set(seen.packages.filter(p => p.objective === o.id).map(p => p.package)), o.id), 0);

async function status(at) {
  const { known, com } = await there(at), { shareOf } = require('./objective-run.js'), seen = await require('./scheduler.js').see(at), used = usedBy(seen, com.value.id, shareOf); // Here, because the loop needs this file.
  const mine = known.objectives.filter(o => o.contract?.commission !== undefined), done = (await steps.all(at.profile.project)).filter(s => s.allowedBy === com.value.id), gaps = kitOf(at, com.value, known.view.files), day = s => s.at.slice(0, 10);
  const contracts = mine.map(o => ({ objective: o.id, title: o.contract.title, counts: o.approved, why: o.why, allowedBy: o.allowedBy, budget: o.contract.mandate.budget })), round = n => Math.round(n * 10) / 10;
  return {
    data: { commission: com.value.id, counts: !com.why.length, why: com.why, signature: com.signature, missing: gaps, until: com.value.until ?? null, budget: com.value.budget ?? null, given: com.used, left: com.left, usedThisWeek: round(used), planFirst: com.planFirst, contracts, steps: done.map(({ details, ...s }) => ({ kind: s.kind, objective: details.objective ?? null, milestone: details.milestone ?? null, commit: s.commit, at: s.at })) },
    warnings: known.faults,
    text: [
      `Commission ${com.value.id}: ${com.why.length ? `does not count: ${com.why.join('; ')}` : `counts until ${com.value.until}, with the yes to ${short(com.signature)}`}`, ...gaps.map(g => `  missing: ${g.part}: ${g.message}`),
      ...(com.used ? [`Given to contracts: ${com.used.week} of ${com.value.budget.weeklySharePercent} % of the weekly limit, ${com.used.usd} of ${com.value.budget.usd} USD. Used in seven days: ${round(used)} %`] : []), ...(com.planFirst.length ? [`The product plan is wanted first: ${com.planFirst.join('; ')}`] : []),
      `Contracts: ${contracts.length}`, ...contracts.map(o => `  ${o.objective}: ${oneLine(o.title, 200)}; ${o.counts ? 'counts' : `does not count: ${o.why.join('; ')}`}`),
      `Steps that wz took: ${done.length}`, ...done.map(s => `  ${day(s)} ${s.kind}${s.details.objective ? ` ${s.details.objective}` : ''}${s.details.milestone ? ` ${s.details.milestone}` : ''} at ${short(s.commit)}`),
    ].join('\n'),
  };
}

// A contract with its mandate, made from a draft: on a branch of its own, because only a person merges into the target branch until WP7.12.
async function contract(at, file, cwd) {
  steps.controllerOnly('make a contract', 'wz makes it, outside of a session');
  const { root, profile, target } = at, { known, com } = await there(at), full = path.resolve(cwd, file);
  if (com.why.length) throw new WzError(EXIT.refused, 'COMMISSION_NOT_VALID', `The commission ${com.value.id} does not count: ${com.why.join('; ')}`, HINT);
  let draft;
  try { draft = JSON.parse(fs.readFileSync(full, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { throw new WzError(EXIT.wrongUse, e.code === 'ENOENT' ? 'NOT_FOUND' : 'INVALID_FILE', `The draft ${file} cannot be read: ${e.message}`); }
  if (typeof draft?.id !== 'string' || (draft.mandate !== undefined && (typeof draft.mandate !== 'object' || draft.mandate === null || Array.isArray(draft.mandate))) || (draft.exclusions !== undefined && !Array.isArray(draft.exclusions))) throw new WzError(EXIT.wrongUse, 'INVALID_FILE', `The draft ${file} needs an "id", and "mandate" and "exclusions" in the form of a contract`);
  // The present contract of the same objective makes way for the new one, so what it took is free again.
  const others = known.objectives.filter(o => o.id !== draft.id && o.contract?.commission !== undefined);
  const { used, left } = commission.judge(com.value, others.map(o => ({ id: o.id, contract: o.contract, finished: com.finished(o.id) })), (await steps.all(profile.project)).filter(s => s.kind === 'contract'), profile);
  const value = commission.complete(com.value, draft, profile, left), text = `${JSON.stringify(value, null, 2)}\n`, place = objectives.contractFile(value.id);
  const parsed = objectives.parseContract(text, `the contract made from ${file}`, value.id);
  const over = commission.exceeds(com.value, parsed, profile, used);
  if (!(parsed.mandate.budget.weeklySharePercent > 0)) over.push('nothing of the weekly share is left for it');
  if (over.length) throw new WzError(EXIT.refused, 'EXCEEDS_COMMISSION', `${value.id} exceeds the commission ${com.value.id}: ${over.join('; ')}`, 'Make it smaller, or the owner signs a new commission', { data: { why: over } });
  const strange = linked(value.id, parsed, null, await productPlan.read(known.view, profile)).errors;
  if (strange.length) throw new WzError(EXIT.refused, 'PLAN_MISFIT', strange.map(e => e.message).join('; '), 'wz plan --status');
  const branch = commission.contractBranch(value.id);
  if ((await heads(root)).has(`refs/heads/${branch}`)) throw new WzError(EXIT.refused, 'BRANCH_EXISTS', `The branch ${branch} is there already, with an earlier contract`, 'Merge it or remove it first');
  const commit = await commitOn(root, branch, target.commit, `Contract ${value.id}, made from the commission ${com.value.id}\n`, new Map([[place, text]]));
  steps.write({ kind: 'contract', project: profile.project, allowedBy: com.value.id, signature: com.signature, commit, details: { objective: value.id, sha256: commission.sumOf(parsed) } });
  return { data: { contract: parsed, branch, commit, file: place }, text: `${value.id} was made from the commission ${com.value.id}, on ${branch} at ${short(commit)}.\nIt counts as soon as it is on ${target.branch}. Merge it: git merge ${branch}` };
}

// The yes to a milestone that waits, if the commission gives it: { taken, why }. It says yes only where the page would advise the owner to.
async function acceptMilestone(at, id) {
  steps.controllerOnly('accept a milestone');
  const known = await approvals(at), com = known.commission, o = known.objectives.find(x => x.id === id);
  if (!com || !com.value || o?.contract?.commission === undefined) return { taken: false, why: null };
  const no = why => ({ taken: false, why });
  if (com.why.length) return no(`the commission does not count: ${com.why.join('; ')}`);
  if (!o.approved || o.contract.commission !== com.value.id) return no(`its contract does not count: ${o.why.join('; ')}`);
  const p = await milestonePage.collect(at, id), { decision, text } = milestonePage.advice(p), left = await assumptions.standIns(at.root, p.commit);
  if (decision !== 'accept') return no(text);
  if (left.length) return no(`it still holds a stand-in: ${left.map(s => s.id).join(', ')}`);
  if (p.class === 'protected' && !com.value.alone.protectedWithInventedData) return no('it is protected, and the commission does not allow that');
  const unseen = p.items.filter(a => a.proof === 'owner').map(a => a.id);
  const details = { objective: id, milestone: p.milestone, target: p.target.commit, base: p.base, branch: p.branch, warnings: p.warnings.length, items: p.items.map(a => ({ id: a.id, met: a.met })), files: await accepted.patchOf(at.root, p.base, p.commit),
    ...(unseen.length && { notJudged: unseen }), ...(p.class === 'protected' && { stillNeeded: 'A qualified person looks at the protected parts before real data or money is used' }), page: milestonePage.textOf(p) };
  steps.write({ kind: 'milestone', project: p.project, allowedBy: com.value.id, signature: com.signature, commit: p.commit, class: p.class, details });
  return { taken: true, milestone: p.milestone, commission: com.value.id, branch: p.branch, why: null, unseen };
}

// The yes to the product plan that waits, by the same rule: { taken, why }. `why` is null if there is no commission.
async function acceptPlan(at) {
  steps.controllerOnly('accept a product plan');
  const { commission: com } = await approvals(at), no = why => ({ taken: false, why });
  if (!com?.value) return no(null);
  if (com.why.length) return no(`the commission does not count: ${com.why.join('; ')}`);
  if (com.value.showPlanFirst) return no('the commission says that you want to see it first');
  const p = await planPage.collect(at), { decision, text } = planPage.advice(p);
  if (p.decided) return no('it has an answer already');
  if (decision !== 'accept') return no(text);
  steps.write({ kind: 'plan', project: p.project, allowedBy: com.value.id, signature: com.signature, commit: p.commit, details: { plan: p.plan, branch: p.branch, target: p.target.commit, warnings: p.warnings.length, openDecisions: p.decisions.map(d => d.id), page: planPage.textOf(p) } });
  return { taken: true, why: null, commission: com.value.id, commit: p.commit, branch: p.branch };
}

const MODES = ['check', 'page', 'status', 'decide', 'contract'];
const commissionCommand = {
  usage: 'wz commission --check | --page | --status | --decide accept | return | reject [--reason <text>] | --contract <draft>',
  summary: 'One signed file above all contracts: goal, limits, places, accounts and judges of a whole product. --check names in one list what is missing in the file as it lies here, --page prints the one on the target branch for the owner, --status shows what was made from it. These change nothing. --decide records the answer of the owner, at a terminal only, and --contract makes a contract with its mandate from a draft, on a branch of its own',
  words: [0, 1],
  options: { ...Object.fromEntries(MODES.map(m => [m, { type: 'boolean' }])), reason: { type: 'string' } },
  async run({ words: [word], options, cwd }) {
    const at = await present(cwd), wrong = message => new WzError(EXIT.wrongUse, 'WRONG_USE', message, this.usage), [mode, ...more] = MODES.filter(m => options[m]);
    if (!mode || more.length) throw wrong('Use one of --check, --page, --status, --decide and --contract');
    if ((mode === 'decide' || mode === 'contract') !== (word !== undefined)) throw wrong(word === undefined ? mode === 'decide' ? 'Name your answer: accept, return or reject' : 'Name the file with the draft' : `--${mode} takes no name`);
    if (options.reason !== undefined && mode !== 'decide') throw wrong('--reason belongs to --decide');
    return { check: () => check(at), page: () => page(at), status: () => status(at), decide: () => answer(at, word, options), contract: () => contract(at, word, cwd) }[mode]();
  },
};

module.exports = { commissionCommand, acceptMilestone, acceptPlan, usedBy };
