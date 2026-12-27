'use strict';
// The command wz plan (Spec 03, section 9): the product plan as code. Drafting, the page and the owner's answer come with WP3.12.
const fs = require('fs'), path = require('path');
const { isDeepStrictEqual } = require('util');
const { EXIT, WzError } = require('./envelope.js');
const { present } = require('./check.js');
const objectives = require('./objectives.js');
const { adopt } = require('./product-plan-adopt.js');
const approval = require('./product-plan-approval.js');
const planCheck = require('./product-plan-check.js');
const { arrange } = require('./product-plan-order.js');
const { MARK, placesOf, read, writeIndex } = require('./product-plan.js');
const { status } = require('./product-plan-status.js');
const profiles = require('./profile.js');

const WAYS = ['check', 'index', 'order', 'status', 'adopt'], some = (list, most = 12) => `${list.slice(0, most).join(', ')}${list.length > most ? ` and ${list.length - most} more` : ''}`;

// The plan as it lies in the worktree. The place may come from the profile there, because a draft of a plan can bring its place along.
async function here(at) {
  const view = await objectives.inWorktree(at.root), file = path.join(at.root, profiles.FILE), warnings = [];
  let profile = at.profile;
  if (fs.existsSync(file)) {
    const own = profiles.parse(fs.readFileSync(file, 'utf8'), `${profiles.FILE} in the worktree`);
    if (!isDeepStrictEqual(placesOf(own), placesOf(profile))) { profile = { ...profile, productPlan: own.productPlan }; warnings.push({ code: 'PROFILE_DIFFERS', message: `The ${profiles.FILE} here names another place for the product plan than the one on ${at.target.branch}`, hint: `It counts as soon as it is merged into ${at.target.branch}` }); }
  }
  const plan = await read(view, profile), { scope, specification } = placesOf(profile);
  if (!plan) throw new WzError(EXIT.wrongUse, 'NO_PRODUCT_PLAN', `This project has no product plan in ${scope} and ${specification}`, 'One that lies elsewhere is taken over with wz plan --adopt <path>');
  return { plan, profile, view, warnings };
}

async function check(at) {
  const { plan, profile, view, warnings } = await here(at), [given, second] = await Promise.all([approval.answers(at.root, profile), planCheck.others(view, profile)]), yes = approval.accepted(given);
  const r = planCheck.check(plan, { approved: yes.filter(a => a.plan).map(a => a.plan), second });
  for (const a of yes) if (!a.plan) r.errors.push({ code: 'APPROVED_COMMIT_GONE', message: `The owner accepted the plan at ${a.commit.slice(0, 12)}, but ${a.there ? 'it has no plan at this place' : 'this commit is not there any more'}, so nobody can compare it`, hint: 'The plan needs a new yes' });
  return {
    data: { requirements: plan.requirements.length, scopeItems: plan.items.length, packages: plan.packages.length, phases: [...plan.phases.keys()], decisions: plan.decisions.length }, warnings: [...warnings, ...r.warnings], errors: r.errors, exitCode: r.errors.length ? EXIT.problems : EXIT.done,
    text: `${plan.requirements.length} requirements, ${plan.items.length} scope items and ${plan.packages.length} work packages in ${plan.phases.size} phases: ${r.errors.length ? `${r.errors.length} faults` : 'no fault'}`,
  };
}

async function index(at) {
  const { plan, warnings } = await here(at), { index: file } = plan.places, text = writeIndex(plan), now = plan.indexText?.replace(/\r\n/g, '\n');
  if (now !== undefined && !now.includes(MARK)) throw new WzError(EXIT.refused, 'NOT_OUR_INDEX', `${file} was not written by wz plan --index, so it is not overwritten`, 'Another tool of the project writes it, or the profile needs another place under productPlan.index');
  if (now !== text) { fs.mkdirSync(path.dirname(path.join(at.root, file)), { recursive: true }); fs.writeFileSync(path.join(at.root, file), text); }
  return { data: { file, requirements: plan.requirements.length, changed: now !== text }, warnings, text: `${file}: ${plan.requirements.length} requirements${now === text ? ', nothing changed' : ''}` };
}

async function order(at) {
  const { plan, profile, warnings } = await here(at), [given, target] = await Promise.all([approval.answers(at.root, profile), objectives.atCommit(at.root, at.target.commit, at.target.branch).then(v => read(v, profile))]);
  // IDs stay after the owner's first yes, and as soon as others can know them from the target branch.
  const fresh = !approval.accepted(given).length && !target?.packages.length, r = arrange(plan, { ids: fresh });
  if (r.faults.length) return { data: { files: [], renamed: [] }, warnings, errors: r.faults.map(message => ({ code: 'PLAN_FAULT', message })), exitCode: EXIT.problems, text: 'The packages cannot be sorted' };
  for (const [file, text] of r.texts) fs.writeFileSync(path.join(at.root, file), text);
  return { data: { files: [...r.texts.keys()], renamed: r.renamed.map(([from, to]) => ({ from, to })) }, warnings,
    text: [r.texts.size ? `Sorted: ${[...r.texts.keys()].join(', ')}` : 'The packages stand in the right order already', ...r.renamed.map(([a, b]) => `  ${a} is ${b} now`), ...(r.renamed.length ? ['The index is out of date now: wz plan --index'] : [])].join('\n') };
}

async function show(at) {
  const s = await status(at);
  if (!s.plan) return { data: { plan: null }, text: `This project has no product plan on ${at.target.branch}` };
  const { plan, warnings, ...data } = s, waits = w => [...w.needs, ...w.conditions].join(', '), soon = data.waiting.filter(w => data.next.includes(w.package)), titles = new Map(plan.packages.map(p => [p.id, p.text]));
  return {
    data: { plan: { places: plan.places, target: at.target }, ...data }, warnings,
    text: [
      `Product plan on ${at.target.branch}: ${data.approved ? 'approved' : `not approved: ${data.why.join('; ')}`}`,
      ...data.phases.map(p => `  Phase ${p.phase}: ${p.proven.length} proven, ${p.inWork.length} in work, ${p.open.length} open, ${p.withoutObjective.length} without an objective`), ...(data.outsidePhases.length ? [`  Outside the phases: ${data.outsidePhases.length} requirements`] : []),
      ...(data.decisions.length ? ['Open decisions, first the one that most requirements wait for:', ...data.decisions.map(d => `  ${d.id}: ${d.text.slice(0, 100)}. It holds up ${d.requirements.length} ${d.requirements.length === 1 ? 'requirement' : 'requirements'}${d.requirements.length ? `: ${some(d.requirements)}` : ''}`)] : ['No decision is open']),
      `Can start now: ${data.start.length}`, ...data.start.map(id => `  ${id}: ${titles.get(id).slice(0, 100)}`),
      ...(data.held.length ? ['Waits only for a condition:', ...data.held.map(w => `  ${w.package}: ${waits(w)}`)] : []), ...(soon.length ? ['Next after these:', ...soon.map(w => `  ${w.package} waits for ${waits(w)}`)] : []),
      ...(data.waiting.length > soon.length ? [`${data.waiting.length - soon.length} more wait. --json names for each what it waits for`] : []),
    ].join('\n'),
  };
}

async function takeOver(at, place) {
  const r = await adopt(at, place), { warnings, ...data } = r;
  return { data, warnings, text: [`${r.requirements.length} requirements in ${[...new Set([r.places.scope, r.places.specification])].join(' and ')}, with their IDs as they are`, r.branch ? `Proposed on the branch ${r.branch} at ${r.commit.slice(0, 12)}: ${r.files.join(', ')}` : 'Nothing to add', ...(r.missing.length ? [`Still missing: ${r.missing.length}`, ...r.missing.map(m => `  ${m}`)] : ['Nothing is missing'])].join('\n') };
}

const planCommand = {
  usage: 'wz plan --check | --index | --order | --status | --adopt <path>',
  summary: 'The product plan. --check looks for faults, --index writes the index of requirements, --order sorts the work packages, --status shows what is proven and what can start, --adopt takes over a plan that exists',
  words: [0, 1],
  options: Object.fromEntries(WAYS.map(w => [w, { type: 'boolean' }])),
  async run({ words: [place], options, cwd }) {
    const at = await present(cwd), chosen = WAYS.filter(w => options[w]);
    if (chosen.length !== 1 || (chosen[0] === 'adopt') !== (place !== undefined)) throw new WzError(EXIT.wrongUse, 'WRONG_USE', chosen.length === 1 ? (place === undefined ? 'Name the path of the plan' : 'Only --adopt takes a path') : 'Choose one of the options', this.usage);
    return { check, index, order, status: show, adopt: a => takeOver(a, place) }[chosen[0]](at);
  },
};

module.exports = { planCommand };
