'use strict';
// The command wz plan (Spec 03, section 9): the product plan as code. The page and the owner's answer are in core/product-plan-page.js.
const fs = require('fs'), path = require('path');
const { isDeepStrictEqual } = require('util');
const { EXIT, WzError } = require('./envelope.js');
const { interruptible, present } = require('./check.js');
const objectives = require('./objectives.js');
const { adopt } = require('./product-plan-adopt.js');
const approval = require('./product-plan-approval.js');
const planCheck = require('./product-plan-check.js');
const { arrange } = require('./product-plan-order.js');
const drafting = require('./product-plan-draft.js');
const planPage = require('./product-plan-page.js');
const { acceptPlan } = require('./commission-work.js');
const looks = require('./product-plan-review.js');
const { MARK, placesOf, read, writeIndex } = require('./product-plan.js');
const { status } = require('./product-plan-status.js');
const profiles = require('./profile.js');
const terminal = require('./terminal.js');

const WAYS = ['check', 'index', 'order', 'status', 'adopt', 'page'], some = (list, most = 12) => `${list.slice(0, most).join(', ')}${list.length > most ? ` and ${list.length - most} more` : ''}`;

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

// The draft goes on until it needs the owner: the size, the questions, or the page.
async function write(at, words, options, cwd) {
  const { state, commit, draft: d } = await interruptible(signal => drafting.draft(at, words, { answers: options.answers, whole: options.whole, signal, cwd, tell: step => terminal.tell(`Done: ${step}`) }));
  const unread = d.sources.filter(s => s.unread), data = { state, branch: planPage.DRAFT, commit, size: d.size, why: d.why, steps: d.done, unread, contradictions: d.contradictions, questions: d.questions, assumptions: d.assumptions, open: d.open };
  const warnings = unread.map(s => ({ code: 'SOURCE_NOT_READ', message: `${s.name} was not read: ${s.unread}`, hint: 'Save it as text or Markdown' }));
  if (state === 'too-small') return { data, warnings, text: `This is ${d.size === 'package' ? 'one small task' : 'one objective'}, so it needs no plan of a whole product: ${d.why}\n${d.size === 'package' ? 'Write a work package: wz --guide create' : 'Next: wz objective --draft <file with the request>'}\nIf you want a plan all the same: wz plan --draft --whole` };
  if (state === 'questions') return { data, warnings, text: ['Before the plan is written, these answers change what is built:', ...d.questions.flatMap((q, i) => ['', `${i + 1}. ${q.question}`, `   Why: ${q.why}`, `   Recommended: ${q.recommendation}`]), ...(d.contradictions.length ? ['', 'What does not fit together in your sources:', ...d.contradictions.map(c => `  ${c.what}. Proposed: ${c.proposal}`)] : []), '', 'Write your answers into a file, in your own words, then: wz plan --draft --answers <file>', 'A question without an answer stays open as your decision, with the recommendation. With an empty file all of them do'].join('\n') };
  if (state === 'accepted') return { data, warnings, text: `This plan is accepted already. It counts as soon as ${planPage.DRAFT} is in ${at.target.branch}` };
  // A signed commission is the yes to the plan too (R3-63), where the page would advise it.
  const under = await acceptPlan(at), page = await planPage.page(at);
  const told = under.taken ? `Accepted under the commission ${under.commission}. It counts as soon as ${planPage.DRAFT} is in ${at.target.branch}` : under.why && `It waits for you, also with the commission: ${under.why}`;
  return { data: { ...data, page: page.data, commission: under }, warnings, text: told ? `${page.text}\n\n${told}` : page.text };
}

// A later phase before it starts (R3-49). The same words are tested once. What it finds in a plan with a yes becomes a proposal, so nothing is changed here.
async function understand(at, given, run) {
  const phase = /^[1-9]\d*$/.test(given) ? +given : null;
  if (!phase) throw new WzError(EXIT.wrongUse, 'WRONG_USE', '--understand needs the number of a phase', planCommand.usage);
  const { commit, branch } = await planPage.which(at), plan = await read(await objectives.atCommit(at.root, commit, commit.slice(0, 12)), at.profile);
  if (!plan) throw new WzError(EXIT.wrongUse, 'NO_PRODUCT_PLAN', `${branch ?? commit.slice(0, 12)} has no product plan`, 'wz plan --draft <files or folder> begins one');
  const known = looks.newest(at.profile.project, plan, looks.UNDERSTANDING, phase), record = known ?? await interruptible(signal => looks.understand(at, { commit, plan, phase, signal, ...(run && { run }) })), { findings } = record;
  return { data: { phase, commit, branch, tested: record.at, again: !known, findings }, warnings: record.since ? [{ code: 'TESTED_BEFORE', message: `The words of phase ${phase} were corrected after this test, and nobody looked again`, hint: null }] : [],
    text: [`Phase ${phase} at ${commit.slice(0, 12)}: ${findings.length ? `${findings.length} unclear ${findings.length === 1 ? 'place' : 'places'}` : 'no unclear place'}${known ? ` (tested on ${record.at.slice(0, 10)})` : ''}`, ...findings.flatMap(f => [`  ${f.place}: ${f.claim}`, `     It can be read as: ${f.why}`, `     Proposed: ${f.suggestion}`]), ...(findings.length ? ['In a plan with a yes each correction is a change under "Proposed changes", and the owner decides'] : [])].join('\n') };
}

const planCommand = {
  usage: 'wz plan --draft [<files or folder>] [--answers <file>] [--whole] | --check | --index | --order | --status | --adopt <path> | --understand <phase> | --page | --decide accept | return | reject [--reason <text>]',
  summary: 'The product plan. --draft writes it from what you said, step by step on a branch, asks what only you can answer and goes on where it stopped; --check looks for faults, --index writes the index of requirements, --order sorts the work packages, --status shows what is proven and what can start, --adopt takes over a plan that exists, --understand lets two sessions read one phase and names what they understand differently, --page prints the page for the owner, and --decide records what the owner decides about exactly this plan, at a terminal only',
  words: [0, 200],
  options: { ...Object.fromEntries(WAYS.map(w => [w, { type: 'boolean' }])), draft: { type: 'boolean' }, answers: { type: 'string' }, whole: { type: 'boolean' }, understand: { type: 'string' }, decide: { type: 'string' }, reason: { type: 'string' } },
  async run({ words, options, cwd }) {
    const [place] = words;
    const at = await present(cwd), chosen = [...WAYS, 'draft', 'understand', 'decide'].filter(w => options[w] !== undefined && options[w] !== false);
    if (chosen.length !== 1 || (chosen[0] === 'adopt' ? words.length !== 1 : chosen[0] !== 'draft' && words.length)) throw new WzError(EXIT.wrongUse, 'WRONG_USE', chosen.length === 1 ? (chosen[0] === 'adopt' ? 'Name one path, that of the plan' : 'Only --draft and --adopt take a path') : 'Choose one of the options', this.usage);
    if (options.reason !== undefined && chosen[0] !== 'decide') throw new WzError(EXIT.wrongUse, 'WRONG_USE', '--reason belongs to --decide', this.usage);
    for (const o of ['answers', 'whole']) if (options[o] !== undefined && chosen[0] !== 'draft') throw new WzError(EXIT.wrongUse, 'WRONG_USE', `--${o} belongs to --draft`, this.usage);
    return { draft: a => write(a, words, options, cwd), understand: a => understand(a, options.understand), page: planPage.page, decide: a => planPage.answer(a, options), check, index, order, status: show, adopt: a => takeOver(a, place) }[chosen[0]](at);
  },
};

module.exports = { planCommand, understand };
