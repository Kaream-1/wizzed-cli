'use strict';
// The page of a product plan and the owner's answer (Spec 03, section 7.3; R3-43, R3-44): `wz plan --page` and `--decide`. It takes at most ten minutes,
// whatever the length of the plan, and names the place of each statement. It is made from the plan, its check and the records of the two looks at
// it, never from what a session says about its own work. The yes counts for one exact commit.
const { EXIT, WzError } = require('./envelope.js');
const { ANSWERS, REASONS, chosen, person, allowed, decide } = require('./decide.js');
const { git } = require('./git.js');
const { oneLine } = require('./packet.js');
const { some } = require('./page.js');
const objectives = require('./objectives.js');
const order = require('./build-order.js');
const approval = require('./product-plan-approval.js');
const planCheck = require('./product-plan-check.js');
const looks = require('./product-plan-review.js');
const { plain, read, section, tablesOf } = require('./product-plan.js');
const qualities = require('./qualities.js');
const { short } = require('./state.js');

const DRAFT = 'wz/plan-draft', LONG = 200, SHOWN = 5;
const at = x => `${x.part.file}:${x.line}`;
const cut = (list, more) => list.length > SHOWN ? [...list.slice(0, SHOWN), { text: `${list.length - SHOWN} more: ${more}`, place: null }] : list;

// The plan that waits for an answer: the draft, if this commit does not hold it already, otherwise the present commit.
async function which({ root, commit, branch }) {
  const { stdout: draft } = await git(['for-each-ref', '--format=%(objectname)', `refs/heads/${DRAFT}`], { cwd: root });
  const held = draft && (await git(['merge-base', '--is-ancestor', draft, commit], { cwd: root, accept: [0, 1] })).exitCode === 0;
  return draft && !held ? { commit: draft, branch: DRAFT } : { commit, branch };
}

// The words of a part as lines with their place, without its tables' heads and without what is still a form.
function lines(p, title) {
  const s = p && section(p, title);
  if (!s) return [];
  const rows = tablesOf(s.lines).flatMap(t => t.rows.map(r => ({ text: r.cells.map(plain).filter(Boolean).join(': '), place: `${p.file}:${r.line}` })));
  return rows.length ? rows : s.lines.filter(l => l.text.trim() && !/^\s*[#|]/.test(l.text)).map(l => ({ text: plain(l.text).replace(/^[-*] /, ''), place: `${p.file}:${l.n}` }));
}

// The assumptions, first the one with the most requirements behind the package that tests it.
function hurting(plan, all) {
  return plan.assumptions.filter(a => !a.wrong).map(a => {
    const row = a.part.lines.find(l => l.n === a.line)?.text ?? '', tests = [...all.keys()].filter(id => new RegExp(`\\b${id.replace('.', '\\.')}\\b`).test(row));
    const behind = [...all.values()].filter(p => tests.some(id => p.id === id || p.behind.has(id))).map(p => p.id);
    return { id: a.id, text: a.text, tested: tests, requirements: plan.packages.filter(p => behind.includes(p.id)).flatMap(p => p.requirements).length, place: at(a) };
  }).sort((a, b) => b.requirements - a.requirements);
}

async function collect(where) {
  const { root, profile, target } = where, { commit, branch } = await which(where), view = await objectives.atCommit(root, commit, commit.slice(0, 12)), plan = await read(view, profile);
  if (!plan) throw new WzError(EXIT.wrongUse, 'NO_PRODUCT_PLAN', `${branch ?? short(commit)} has no product plan`, 'wz plan --draft <files or folder> begins one');
  const [given, second] = await Promise.all([approval.answers(root, profile), planCheck.others(view, profile)]), yes = approval.accepted(given), checked = planCheck.check(plan, { approved: yes.filter(a => a.plan).map(a => a.plan), second });
  const arranged = order.arrange(planCheck.stepped(plan)), index = plan.parts.find(p => p.role === 'index'), first = [...plan.phases.keys()][0] ?? null, strengths = qualities.ofPlan(plan);
  const review = looks.newest(profile.project, plan, looks.REVIEW), understanding = first === null ? null : looks.newest(profile.project, plan, looks.UNDERSTANDING, first), warnings = [], warn = (text, grave = true) => warnings.push({ text: oneLine(text, 2 * LONG), grave });
  if (checked.errors.length) warn(`The check finds ${checked.errors.length} ${checked.errors.length === 1 ? 'fault' : 'faults'}: ${some(checked.errors.map(e => e.message))}`);
  if (!review) warn('Nobody but its authors has compared this plan with your sources');
  if (review?.unread.length) warn(`Not read to the end: ${some(review.unread, SHOWN)}`);
  if (!understanding && first !== null) warn(`No two builders have read phase ${first}, so nobody knows whether it can be misunderstood`);
  for (const [look, what] of [[review, 'the comparison with your sources'], [understanding, 'the understanding test']]) if (look?.since) warn(`After ${what} the plan was corrected, and nobody looked again: ${some(look.since.changed.length ? look.since.changed : ['only texts outside the requirements'])}`, false);
  if (review?.by.some(b => b.sameVendor)) warn('The review comes from the same maker as the plan', false);
  for (const n of review?.notChecked ?? []) warn(`Not checked by the review: ${n}`, false);
  for (const w of checked.warnings) warn(w.message, false);
  const decisions = planCheck.waitingFor(plan, arranged).map(d => ({ ...d, place: at(plan.decisions.find(x => x.id === d.id)) })), findings = [...(review?.findings ?? []).map(f => ({ ...f, place: `${f.file}:${f.line}` })), ...(understanding?.findings ?? []).filter(f => f.review === null || f.review === undefined)];
  return {
    project: profile.project, commit, branch, target: { branch: target.branch, commit: target.commit }, faults: checked.errors, product: lines(index, /^product$/i), strengths: strengths && { strong: strengths.strong, weaker: strengths.weaker, place: strengths.place },
    phases: [...plan.phases].map(([n, both]) => ({ phase: n, title: both.scope[0]?.heads[0]?.title ?? `Phase ${n}`, objective: lines(both.scope[0], /objective/i)[0] ?? null, packages: plan.packages.filter(p => p.phase === n).length, requirements: plan.requirements.filter(r => r.phase === n).length })),
    leftOut: [...lines(index, /^never/i), ...[...plan.phases.values()].flatMap(b => lines(b.scope[0], /^out of scope/i))], decisions, assumptions: hurting(plan, arranged.all), findings, warnings, reviewed: Boolean(review), understood: Boolean(understanding),
    decided: given.filter(a => a.commit === commit).at(-1) ?? null, plan: looks.sumOf(plan),
  };
}

function advice(p) {
  if (p.faults.length) return { decision: null, text: 'Do not decide yet. First: wz plan --check' };
  if (!p.reviewed || !p.understood) return { decision: null, text: 'Do not decide yet. First: wz plan --draft goes on with what is missing' };
  if (p.findings.length || p.warnings.some(w => w.grave)) return { decision: null, text: 'Look at the findings and at each warning marked "!" first. Accept only if they are right for you' };
  return { decision: 'accept', text: p.decisions.length ? 'Accept it, if this is the product that you want. The open decisions can be answered until something needs them' : 'Accept it, if this is the product that you want' };
}

const placed = x => `${oneLine(x.text, LONG)}${x.place ? ` (${x.place})` : ''}`;
function textOf(p) {
  const part = (n, title, list, none = 'None') => [`${n}  ${title}`, ...(list.length ? list : [none]).map(l => `   ${l}`)];
  return [
    `The plan of ${p.project}`, `Commit ${short(p.commit)}${p.branch ? ` on ${p.branch}` : ''}. You do not have to read the whole plan: each line here names its place in it`,
    ...part(1, 'What will exist at the end', [...cut(p.product, 'the first file of the scope').map(placed), ...(p.strengths ? [`Especially good at: ${p.strengths.strong.map(s => `${oneLine(s.what, LONG)} (${s.proof})`).join('; ')} (${p.strengths.place})`, oneLine(p.strengths.weaker, LONG).replace(/^(?!May be weaker)/, 'May be weaker: ')] : [])], 'The plan does not say it'),
    ...part(2, 'The phases', p.phases.map(x => `${oneLine(x.title, LONG).replace(/^(?!Phase)/, `Phase ${x.phase}: `)}${x.objective ? `. ${placed(x.objective)}` : ''}`)),
    ...part(3, 'What is left out', cut(p.leftOut, 'under "Never" and "Out of scope"').map(placed), 'The plan names nothing'),
    ...part(4, `Decisions that only you can make: ${p.decisions.length}`, p.decisions.map(d => `${d.id}: ${oneLine(d.text, 2 * LONG)}. ${d.requirements.length} ${d.requirements.length === 1 ? 'requirement waits' : 'requirements wait'} (${d.place})`)),
    ...part(5, 'What was assumed and would hurt most if wrong', cut(p.assumptions.map(a => ({ text: `${a.id}: ${a.text}. ${a.tested.length ? `Tested by ${a.tested.join(', ')}` : 'No package tests it'}`, place: a.place })), 'in the architecture').map(placed)),
    ...part(6, `Findings that remain: ${p.findings.length}`, p.findings.map(f => `${f.kind}, ${f.place}: ${oneLine(f.claim, LONG)}. Proposed: ${oneLine(f.suggestion, LONG)}`), p.reviewed ? 'None' : 'Not known without a review'),
    ...part(7, `Warnings: ${p.warnings.length}`, [...p.warnings].sort((a, b) => b.grave - a.grave).map(w => `${w.grave ? '!' : '-'} ${w.text}`)),
    ...part(8, 'Size', [...p.phases.map(x => `Phase ${x.phase}: ${x.packages} work packages for ${x.requirements} requirements`), 'This is no promise of time']),
    ...part(9, 'After a yes', ['Nothing starts by itself. Each objective still needs its own contract, and your yes to that', 'No session changes a requirement, its test or the limits of a phase any more. It proposes the change, and you decide']),
    ...part(10, 'Accept this plan?', [...(p.decided ? [`Decided already: ${p.decided.decision}, ${p.decided.at.slice(0, 10)}${p.decided.allowedBy ? `, by wz under the commission ${p.decided.allowedBy}. You can still return it` : ''}`] : []), `Advice: ${advice(p).text}`, 'Without an answer nothing happens. Accepting does not merge',
      'Answer: wz plan --decide accept, or return or reject with --reason "<reason>: <your words>"', `Reasons: ${REASONS.join(', ')}`]),
  ].join('\n');
}

async function page(where) {
  const p = await collect(where), { decision, text } = advice(p);
  return { data: { ...p, advice: { decision, text } }, text: textOf(p) };
}

async function answer(where, { decide: decision, reason = '' }) {
  if (!ANSWERS.includes(decision)) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `"${decision}" is no decision. Use ${ANSWERS.join(', ')}`);
  person(); // Before the work, and again where the record is written.
  const given = { decision, reason: reason.trim(), reviewer: null }, why = chosen(decision, given.reason), p = await collect(where);
  allowed({ ...given, level: null });
  if (decision === 'accept') {
    if (p.faults.length) throw new WzError(EXIT.refused, 'PLAN_REFUSED', `The check finds ${p.faults.length} faults in this plan, so it cannot be accepted: ${some(p.faults.map(f => f.message))}`, 'wz plan --check');
    if ((!p.reviewed || !p.understood || p.findings.length) && !given.reason) throw new WzError(EXIT.refused, 'REASON_NEEDED', !p.reviewed || !p.understood ? 'This plan was not looked at by sessions that did not write it' : `Findings remain: ${p.findings.length}`, 'If you accept it all the same, say why: --reason "<text>"');
  }
  const details = { plan: p.plan, branch: p.branch, target: p.target.commit, reviewed: p.reviewed, understood: p.understood, findings: p.findings.length, warnings: p.warnings.length, ...(why && { reason: why }) };
  const { record, file } = await decide({ project: p.project, type: 'plan', commit: p.commit, level: null, ...given, details }, textOf(p));
  const next = { accept: `The plan counts as soon as it is in ${p.target.branch}. Then wz plan --status shows what can start`, return: 'The next session works your words into the plan', reject: 'The plan rests. Its branch is left as it is' }[decision];
  return { data: { decision: record, file }, text: `Recorded: ${decision} for the plan at ${short(p.commit)}\n${next}` };
}

module.exports = { DRAFT, collect, page, answer, textOf, advice, which };
