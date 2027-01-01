'use strict';
// The page of a milestone and the owner's answer (Spec 03, section 8; E3-11): `wz objective --page` and `--decide`. It is made from the record of the
// last look, the plan, the evidence and the reviews, and never from what somebody says about the work. A part that a later version brings is named as
// missing. Of the hidden checks it shows only the result for each item, because everybody can read this page, also who builds (E3-08).
const { EXIT, WzError } = require('./envelope.js');
const accepted = require('./accepted.js');
const assumptions = require('./assumptions.js');
const deviations = require('./deviations.js');
const gapsOfPacks = require('./gaps.js');
const scope = require('./scope.js');
const trace = require('./trace.js');
const { dependents } = require('./missing.js');
const { ANSWERS, REASONS, chosen, person, allowed, decide } = require('./decide.js');
const { git } = require('./git.js');
const milestones = require('./milestone.js');
const objectives = require('./objectives.js');
const { oneLine } = require('./packet.js');
const pictures = require('./pictures.js');
const { gather, some, sentence, LONG } = require('./page.js');
const { packagesOf } = require('./plan-check.js');
const productPlan = require('./product-plan-status.js');
const review = require('./review.js');
const { see } = require('./scheduler.js');
const { short } = require('./state.js');

const LATER = 'not part of this version yet', ORDER = ['protected', 'careful', 'ordinary'];
const missing = what => `${what}: ${LATER}`;

// The milestone that the page is about: the first one that waits, otherwise the one that was offered last.
async function chosenOne(at, id) {
  const seen = await see(at), known = seen.known.objectives.find(o => o.id === id), worked = seen.objectives.find(o => o.objective === id);
  if (!known) throw new WzError(EXIT.wrongUse, 'NO_OBJECTIVE', `There is no objective "${id}" on ${at.target.branch}`, objectives.contractFile(id));
  const offered = worked.milestones.filter(m => m.offer), m = offered.find(x => x.offer.state === 'waiting') ?? offered.sort((a, b) => a.offer.at < b.offer.at ? 1 : -1)[0];
  if (!m) throw new WzError(EXIT.notReady, 'NO_MILESTONE', `No milestone of ${id} is finished yet, so there is nothing to decide`, `wz objective --status ${id}`);
  if (!known.contract || !known.plan) throw new WzError(EXIT.notReady, 'NO_PLAN', `The contract or the plan of ${id} cannot be read`, `wz objective --check ${id}`);
  return { seen, contract: known.contract, plan: known.plan, planned: known.plan.milestones.find(x => x.id === m.id), offer: m.offer, others: offered.filter(x => x !== m && x.offer.state === 'waiting').map(x => x.id) };
}

// What each package brought, from its own evidence and review.
async function packagesAt(at, id, { seen, plan }, record) {
  const { moves } = seen.stands.get(id), last = moves.findIndex(m => m.commit === record.commit), before = moves.slice(0, last + 1), values = new Map(packagesOf(plan).map(p => [p.id, p])), list = [];
  for (const name of record.packages) {
    const merge = before.findLast(m => m.kind === 'integrate' && m.package === name), out = before.filter(m => m.kind === 'take-out' && m.package === name).length;
    if (!merge || !values.has(name)) { list.push({ package: name, title: name, page: null, fault: 'the plan or the branch does not name it any more', out }); continue; }
    const own = { ...at, commit: merge.tip, branch: null, claims: [{ package: name }], objective: id, planned: values, against: { commit: merge.before, branch: objectives.branchOf(id) } };
    const sessions = seen.state.journals.flatMap(j => j.entries).filter(e => e.action === 'session-start' && e.phase === 'result' && e.package === name && e.result?.step === 'build').length;
    const base = { package: name, title: values.get(name).title, merge: merge.commit, tip: merge.tip, milestone: plan.milestones.find(m => m.packages.some(p => p.id === name)).id, sessions, out };
    // One package that cannot be shown any more must not hide the rest.
    try { list.push({ ...base, page: await gather(own, { package: name }, review.whole, { inside: true }), fault: null }); } catch (e) { if (!(e instanceof WzError)) throw e; list.push({ ...base, page: null, fault: e.message }); }
  }
  return list.sort((a, b) => ORDER.indexOf(a.page?.class.class ?? 'protected') - ORDER.indexOf(b.page?.class.class ?? 'protected'));
}

async function planAt(root, commit, id) {
  const [text] = await objectives.blobs(root, [[commit, objectives.planFile(id)]]);
  return text === null ? null : objectives.attempt(() => objectives.parsePlan(text, 'the first plan', id)).value ?? null;
}

async function phaseOf(at, contract) {
  if (contract.phase === undefined) return null;
  const { plan, phases } = await productPlan.status(at), here = plan && phases.find(p => p.phase === +(/\d+/.exec(contract.phase)?.[0] ?? NaN));
  return here ? { phase: here.phase, proven: here.proven.length, of: here.proven.length + here.inWork.length + here.open.length + here.withoutObjective.length } : null;
}

async function collect(at, id) {
  const found = await chosenOne(at, id), { seen, contract, plan, planned, offer } = found, record = milestones.recordOf(at.profile.project, id, offer), stand = seen.stands.get(id);
  const list = await packagesAt(at, id, found, record), [first, phase] = await Promise.all([planAt(at.root, stand.moves[0].commit, id), phaseOf(at, contract)]);
  const secret = record.hidden.length > 0, statement = item => contract.acceptance.find(a => a.id === item)?.statement ?? item;
  // A session that used the product with hidden results may repeat them in its own words, so these stay in the record.
  const items = record.acceptance.map(a => ({ ...a, statement: statement(a.id), why: secret ? null : a.why, how: secret ? null : a.how, hidden: record.hidden.filter(h => h.item === a.id).map(h => h.result) }));
  const unproven = items.filter(a => a.met === 'unproven' && a.proof !== 'owner'), warnings = [], warn = (text, grave = true) => { const t = oneLine(text, 2 * LONG); if (!warnings.some(w => w.text === t)) warnings.push({ text: t, grave }); };
  const assumed = assumptions.ordered(await assumptions.at(at.root, offer.commit, id)).map(a => ({ ...a, packages: dependents(plan, a).map(p => p.id) }));
  for (const a of assumed.filter(x => x.status === 'wrong')) warn(`${a.id} was assumed and is wrong: ${a.text}. It depends on it: ${a.packages.join(', ') || 'no package'}`);
  if (!record.started) warn('The accept session could not start the product, so nobody saw it work');
  if (unproven.length) warn(`Not proven: ${some(unproven.map(a => a.id), 5)}`);
  if (offer.state === 'waiting' && seen.known.heads.get(`refs/heads/${offer.branch}`) !== offer.commit) warn(`The branch ${offer.branch} does not stand at the commit that was looked at`);
  // A journey that could not run stands before everything else (R3-37).
  for (const w of [...record.warnings].sort((a, b) => (b.code === 'JOURNEY_NOT_RUN') - (a.code === 'JOURNEY_NOT_RUN'))) warn(w.message);
  // The way from each commit to an item, and back (R4-38). What cannot be followed stands here.
  const { gaps } = await trace.trace(at, id, seen), left = await deviations.at(at.root, offer.commit, id), drift = scope.last(stand.entries);
  for (const g of gaps) warn(g.message);
  if (record.session?.sameVendor) warn('The accept session comes from the same maker as the author', record.class === 'protected');
  if (found.others.length) warn(`More milestones wait for you: ${found.others.join(', ')}`, false);
  for (const p of list) { if (p.fault) warn(`${p.package} cannot be shown: ${p.fault}`); for (const w of p.page?.warnings ?? []) warn(/^(No CI|not_run|Known findings|The reviewer comes|Left out in the profile)/.test(w.text) ? w.text : `${p.package}: ${w.text}`, w.grave); }
  for (const l of await gapsOfPacks.without(at.root, at)) warn(gapsOfPacks.sayWithout(l), false);
  for (const g of record.documents.untouched) warn(`${g.component}, which this milestone did not change, has no documentation of the kind ${g.kind}`, false);
  const sessions = seen.state.journals.flatMap(j => j.entries).filter(e => e.action === 'session-start' && e.phase === 'result' && (e.objective === id || packagesOf(plan).some(p => p.id === e.package)));
  const week = sessions.reduce((sum, e) => sum + ((e.result?.budget?.used ?? e.result?.budget?.reserved)?.week ?? 0), 0), given = seen.state.given.filter(d => d.type === 'milestone' && d.details.objective === id);
  return {
    objective: id, project: at.profile.project, title: contract.title, milestone: planned.id, milestoneTitle: planned.title, commit: offer.commit, branch: offer.branch, base: record.base, target: { branch: at.target.branch, commit: record.target }, round: offer.round, state: offer.state,
    class: record.class, started: record.started, items, unproven: unproven.map(a => a.id), hidden: { of: record.hidden.length, passed: record.hidden.filter(h => h.result === 'passed').length }, phase, checks: record.checks, documents: record.documents, warnings,
    journeys: record.journeys === undefined ? null : record.journeys.map(j => ({ ...j, pictures: j.pictures.map(x => pictures.placeOf(at.profile.project, x)) })), walks: { asUser: walkOf(at, record.asUser), following: walkOf(at, record.following) },
    packages: list.map(({ page: p, ...x }) => ({ ...x, class: p?.class.class ?? null, verdict: p?.review?.verdict ?? null, reviewer: p?.review?.reviewer ?? null, protectedPaths: p?.class.reasons.filter(r => r.class === 'protected').flatMap(r => r.paths) ?? [], findings: p?.findings.length ?? null, base: p?.base ?? null })),
    changes: plan.changes.filter(c => c.revision > (first?.revision ?? 1)), gaps, deviations: left, scope: drift, criteria: record.criteria ?? null, size: { first: first ? packagesOf(first).length : null, now: packagesOf(plan).length },
    assumed, forNextCommission: assumptions.questions(assumed), exclusions: contract.exclusions, open: contract.assumptions.filter(a => a.status === 'open' && !a.id).map(a => a.text), notChecked: secret ? [] : record.notChecked, withheld: secret && (record.notChecked.length > 0 || items.length > 0), later: plan.milestones.filter(m => m.id !== planned.id && !seen.objectives.find(o => o.objective === id).milestones.find(x => x.id === m.id)?.offer).map(m => `${m.id}, ${m.title}`),
    cost: { sessions: sessions.length, week: Math.round(week * 10) / 10 }, decisions: given.map(d => ({ milestone: d.details.milestone, decision: d.decision, at: d.at, reason: d.reason, ...(d.allowedBy && { allowedBy: d.allowedBy }) })), decided: offer.decision && { decision: offer.decision.decision, at: offer.decision.at, reason: offer.decision.reason, ...(offer.decision.allowedBy && { allowedBy: offer.decision.allowedBy }) },
  };
}

// What a session saw that used the whole product, without its defects: with one of them nothing is offered.
const walkOf = (at, w) => w ? { by: w.by, walks: w.walks, notChecked: w.notChecked, taste: w.findings.filter(f => f.kind === 'taste').map(f => ({ ...f, picture: f.picture && pictures.placeOf(at.profile.project, f.picture) })) } : null;
const reached = (w, what) => w ? `${what}: ${w.walks.filter(x => x.reached === 'yes').length} of ${w.walks.length}` : null;
function journeyLines({ journeys, walks: { asUser, following } }) {
  if (!journeys) return ['User journeys: this record is older than they are'];
  const passed = journeys.filter(j => j.result === 'passed').length, shown = j => j.result !== 'passed' || j.fresh || j.replaced.length;
  return [
    journeys.length ? `User journeys: ${passed} of ${journeys.length} passed` : 'User journeys: none are listed',
    ...journeys.filter(shown).flatMap(j => [`   ${j.result.padEnd(9)}${j.id}: ${oneLine(j.title, LONG)}${j.fresh ? ' (new or changed)' : ''}${j.result === 'passed' ? '' : `: ${oneLine(j.message, LONG)}`}`,
      ...(j.replaced.length ? [`            With a test version of: ${some(j.replaced.map(x => oneLine(x, LONG)))}`] : []), ...(j.fresh ? [j.pictures.length ? `            To look at: ${some(j.pictures)}` : '            No recording: its check took no picture'] : [])]),
    ...[reached(asUser, 'Goals that a session reached as a user, without knowing the way'), reached(following, 'Documents that a session followed word for word')].filter(Boolean),
  ];
}

// What wz advises. As long as a warning needs a look, it does not say yes.
function advice(p) {
  if (p.state !== 'waiting') return { decision: null, text: p.decided?.allowedBy ? 'wz accepted it under your commission. You can still return it' : 'You have decided about it already' };
  if (p.unproven.length) return { decision: null, text: `Look at what is not proven first (${some(p.unproven, 5)}). Accept only if you have seen it work yourself, and say so with --reason` };
  const grave = p.warnings.filter(w => w.grave).length;
  if (grave) return { decision: null, text: `Look at ${grave === 1 ? 'the warning marked' : `the ${grave} warnings marked`} "!" first. Accept only if ${grave === 1 ? 'it is' : 'they are'} right for you` };
  return { decision: 'accept', text: p.warnings.length ? 'Accept it, if the points that only you can judge are right. The warnings say how far the proof reaches' : 'Accept it, if the points that only you can judge are right. There is no warning' };
}

const none = (list, text) => list.length ? list : [text];
const evidence = a => a.proof === 'owner' ? 'you judge it' : a.proof === 'session' ? 'seen by the accept session' : `${a.proof} and the accept session`;
const hiddenOf = a => a.hidden.length ? `; independent checks: ${a.hidden.filter(r => r === 'passed').length} of ${a.hidden.length} passed` : '';
function able(p) {
  const yes = p.items.filter(a => a.met === 'yes').map(a => oneLine(a.statement, LONG));
  if (!p.started) return ['The product could not be started, so nothing here was seen in use.'];
  return [yes.length ? `Shown to work: ${some(yes, 3)}.` : 'Nothing of it is shown to work yet.', `This is the milestone "${oneLine(p.milestoneTitle, LONG)}" of "${oneLine(p.title, LONG)}".`];
}
const STATUS = { open: '', confirmed: ' (confirmed)', wrong: ' (wrong)' };
const assumedLines = a => [`   ${a.id}${STATUS[a.status]}: ${oneLine(a.text, LONG)}`, `      If wrong: ${oneLine(a.ifWrong, LONG)}. Way back: ${oneLine(a.howToChange, LONG)}${a.canUndo ? '' : '. It cannot be undone'}`];
function textOf(p) {
  const part = (n, title, lines) => [`${n}  ${title}`, ...lines.map(l => `   ${l}`)], met = p.items.filter(a => a.met === 'yes').length, passed = p.checks.filter(c => c.result === 'passed').length;
  const shielded = p.packages.filter(x => x.class === 'protected'), diff = x => `git diff ${short(x.base)} ${short(x.tip)}`, day = at => at.slice(0, 10);
  return [
    `${p.objective} ${p.milestone}: ${oneLine(p.milestoneTitle, LONG)}`, `Commit ${short(p.commit)} on ${p.branch}, for ${p.target.branch}${p.round > 1 ? `; offered for the ${p.round}. time` : ''}`,
    ...(p.assumed.length ? [`What was assumed: ${p.assumed.length}. The one that you would most likely change stands first`, ...p.assumed.slice(0, assumptions.SHOWN).flatMap(a => assumedLines(a)), ...(p.assumed.length > assumptions.SHOWN ? [`   ${p.assumed.length - assumptions.SHOWN} more: wz objective --assumptions ${p.objective}`] : [])] : []),
    ...part(1, 'What users can do now', able(p)),
    ...part(2, `Acceptance: ${met} of ${p.items.length}`, [
      ...p.items.flatMap(a => [`${a.met.padEnd(9)}${a.id}: ${oneLine(a.statement, LONG)} (${evidence(a)}${hiddenOf(a)})`, ...(a.why ? [`         ${oneLine(a.why, LONG)}${a.how ? `. Seen like this: ${oneLine(a.how, LONG)}` : ''}`] : [])]),
      ...(p.withheld ? ['The words of the accept session stay in its record, because they can tell what the independent checks do'] : []),
      `All checks together: ${passed} of ${p.checks.length} passed`, ...(p.criteria ? [`Criteria of the packages, proven again at this commit: ${p.criteria.filter(c => c.result === 'passed').length} of ${p.criteria.length}`] : []), ...journeyLines(p), ...(p.phase ? [`Requirements of phase ${p.phase.phase} that are proven: ${p.phase.proven} of ${p.phase.of}. What this milestone adds counts after your yes and the merge`] : [])]),
    ...part(3, `Protected changes: ${shielded.length}`, none(shielded.flatMap(x => [`${x.package}: ${some([...new Set(x.protectedPaths)])}; reviewed by ${x.reviewer ? `${x.reviewer.agent}${x.reviewer.model ? ` (${x.reviewer.model})` : ''}` : 'nobody'}`, `   ${diff(x)}`]), p.class === 'protected' && p.packages.every(x => x.class) ? `None in a package. But the plan of ${p.objective} changed, and its file is protected too` : 'None')),
    ...part(4, `Warnings: ${p.warnings.length}`, none([...p.warnings].sort((a, b) => b.grave - a.grave).map(w => `${w.grave ? '!' : '-'} ${w.text}`), 'None')),
    ...part(5, `Packages: ${p.packages.length}`, p.packages.map(x => x.fault ? `${x.package}: cannot be shown` : `${x.package}: ${sentence(x.title)}; ${x.class}, review: ${x.verdict ?? 'none'}, sessions: ${x.sessions}${x.out ? `, taken out ${x.out} ${x.out === 1 ? 'time' : 'times'}` : ''}${x.milestone === p.milestone ? '' : `, of ${x.milestone}`}; ${diff(x)}`)),
    ...part(6, 'Changes of the plan', [...none(p.changes.map(c => `${oneLine(c.what, LONG)}: ${oneLine(c.why, LONG)}`), 'None'), ...(p.size.first === null ? [] : [`Packages: ${p.size.now}, in the first plan ${p.size.first}`]),
      ...(p.scope ? scope.lines(p.scope).map(l => oneLine(l, LONG)) : ['The work was not compared with the contract yet']), p.deviations.length ? `Deviations: ${p.deviations.length}` : 'Deviations: none',
      ...p.deviations.flatMap(d => [`   ${d.package} leaves ${deviations.label(d.from)}: ${oneLine(d.what, LONG)}`, `      Why: ${oneLine(d.why, LONG)}. Effect: ${oneLine(d.effect, LONG)}. Allowed by: ${d.allowedBy === 'mandate' ? 'the mandate' : `you, ${d.allowedBy}`}`]), missing('The trend of the code')]),
    ...part(7, 'Open points', [...p.open.map(t => `Not confirmed: ${oneLine(t, LONG)}`), ...p.notChecked.map(t => `Not checked by the accept session: ${oneLine(t, LONG)}`), ...[p.walks.asUser, p.walks.following].filter(Boolean).flatMap(w => [...w.taste.map(f => `A matter of taste, for you to decide: ${oneLine(f.what, LONG)}`), ...w.notChecked.map(t => `Not tried by the session that used the product: ${oneLine(t, LONG)}`)]), ...p.documents.leftOut.map(g => `Left out in the profile: ${g.component}, documentation of the kind ${g.kind}: ${oneLine(g.reason, LONG)}`), ...p.later.map(m => `Still to come: ${oneLine(m, LONG)}`), `Not part of the objective: ${p.exclusions.length ? some(p.exclusions.map(e => oneLine(e, LONG)), 5) : 'nothing is named'}`, missing('Decisions and goals whose day has come, and lessons')]),
    ...part(8, 'Cost and decisions so far', [`${p.cost.sessions} sessions, together about ${p.cost.week} % of a weekly limit`, ...p.decisions.map(d => `${day(d.at)} ${d.milestone}: ${d.decision}${d.allowedBy ? ` by wz, under the commission ${d.allowedBy}` : ''}${d.reason ? `, ${oneLine(d.reason, LONG)}` : ''}`)]),
    ...part(9, 'How to undo it', ['Before the merge there is nothing to undo. After it: git revert -m 1 <merge>', 'That brings back the files, not data that the product has changed in the meantime']),
    ...part(10, 'Accept this milestone?', [
      ...(p.decided ? [`Decided already: ${p.decided.decision}, ${day(p.decided.at)}${p.decided.allowedBy ? `, by wz under the commission ${p.decided.allowedBy}` : ''}${p.decided.reason ? `: ${oneLine(p.decided.reason, LONG)}` : ''}`] : []),
      `Advice: ${advice(p).text}`, 'Without an answer nothing happens. Accepting does not merge',
      `Answer: wz objective --decide ${p.objective} accept${p.class === 'protected' ? ' --reviewer "<name>"' : ''}, or return or reject with --reason "<reason>: <your words>"`, `Reasons: ${REASONS.join(', ')}`]),
    '', `Diff:    git diff ${short(p.base)} ${short(p.commit)}`,
  ].join('\n');
}

async function page(at, id) {
  const p = await collect(at, id), { decision, text } = advice(p);
  return { data: { ...p, advice: { decision, text } }, text: textOf(p) };
}

async function answer(at, id, { decide: decision, reason = '', reviewer = null }) {
  if (!ANSWERS.includes(decision)) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `"${decision}" is no decision. Use ${ANSWERS.join(', ')}`);
  person(); // Before the work, and again where the record is written.
  const given = { decision, reason: reason.trim(), reviewer: reviewer?.trim() || null }, why = chosen(decision, given.reason), p = await collect(at, id);
  allowed({ ...given, level: p.class });
  const { stdout: there } = await git(['for-each-ref', '--format=%(objectname)', `refs/heads/${p.branch}`], { cwd: at.root });
  if (decision === 'accept') {
    const left = await assumptions.standIns(at.root, p.commit);
    if (left.length) throw new WzError(EXIT.refused, 'STAND_IN_LEFT', `This commit still holds a stand-in, so it is not finished: ${left.map(s => `${s.id} in ${s.path}`).join(', ')}`, 'Answer its card (wz objective --cards), or return the milestone');
    if (there !== p.commit) throw new WzError(EXIT.refused, 'MILESTONE_MOVED', `${p.branch} ${there ? `stands at ${short(there)}` : 'is gone'}, and wz looked at ${short(p.commit)}. Only that can be accepted`, `git branch -f ${p.branch} ${p.commit}`);
    if (p.unproven.length && !given.reason) throw new WzError(EXIT.refused, 'REASON_NEEDED', `Not proven: ${p.unproven.join(', ')}`, 'If you accept it all the same, say why: --reason "<text>"');
  }
  const details = { objective: id, milestone: p.milestone, target: p.target.commit, base: p.base, branch: p.branch, warnings: p.warnings.length, items: p.items.map(a => ({ id: a.id, met: a.met })), files: await accepted.patchOf(at.root, p.base, p.commit), ...(why && { reason: why }) };
  const { record, file } = await decide({ project: p.project, type: 'milestone', commit: p.commit, level: p.class, ...given, details }, textOf(p));
  const next = { accept: `Merge ${p.branch} into ${p.target.branch}. wz state then shows whether exactly this arrived there`, return: `wz run --objective ${id} --watch makes a package of your words and repairs it`, reject: `${id} rests. Its branches are left as they are` }[decision];
  return { data: { decision: record, file }, text: `Recorded: ${decision} for ${id} ${p.milestone} at ${short(p.commit)}\n${next}` };
}

module.exports = { page, answer, collect, textOf, advice, assumedLines };
