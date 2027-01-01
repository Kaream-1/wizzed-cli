'use strict';
// The approval page and the owner's answer (Spec 02, section 5; R2-19 to R2-21): `wz review --page` and `--decide`. The page is made from the
// package, the evidence and the review, and never from what the author says about the work. It needs no claim: the owner decides later.
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const known = require('./known-findings.js');
const checks = require('./check.js');
const gapsOfPacks = require('./gaps.js');
const packages = require('./packages.js');
const documents = require('./documents.js');
const { counts } = require('./review-answer.js');
const { wayOf } = require('./review-packet.js');
const { oneLine } = require('./packet.js');
const { short } = require('./state.js');
const { approvals } = require('./approval.js');
const accepted = require('./accepted.js');
const { ANSWERS, REASONS, chosen, person, allowed, decide } = require('./decide.js');
const outcome = require('./outcome.js');
const lessons = require('./lessons.js');

const LONG = 150;
const some = (list, most = 3) => list.length > most ? `${list.slice(0, most).join(', ')} and ${list.length - most} more` : list.join(', ');
const sentence = text => oneLine(oneLine(text, 1000).match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text, LONG);

// Everything that the page says. `standing(at, package, data)` gives the review that counts, with its security pass, or null. `inside`: for the page of a
// milestone; the package passed when it was merged, and the look at the milestone says what the product does.
async function gather(at, claim, standing, { inside = false } = {}) {
  const { root, profile, target, commit } = at, state = await checks.status(at), { data } = state;
  const name = claim?.package ?? (data.packages.length === 1 ? data.packages[0] : null);
  if (!name) throw new WzError(EXIT.notReady, 'NO_CLAIM', data.packages.length ? `This commit has evidence of several packages: ${data.packages.join(', ')}` : 'Nobody says which package this is, and there is no evidence for this commit', 'wz claim <package>, then wz check --final');
  const file = at.planned?.get(name) ?? await packages.read(root, commit, name);
  if (!file) throw new WzError(EXIT.notReady, 'NO_PACKAGE_FILE', `${name} has no file in this commit, so nobody can say what was asked`, `.wizzed/packages/${name}.json`);
  const [review, gaps, left, all, given, without] = await Promise.all([standing(at, name, data), documents.gapsOf(root, profile, commit, data.changed), known.summary(root, target), approvals(at), accepted.answers(profile.project), gapsOfPacks.without(root, at)]);
  const acceptance = file.acceptance.map(c => ({ ...c, met: 'unproven', evidence: [], ...review?.acceptance.find(a => a.id === c.id) }));
  const reasons = review?.security.reasons ?? [], secure = review?.security.record ?? null, noPass = reasons.length > 0 && !secure;
  const found = [...(review?.findings ?? []), ...(secure?.findings ?? [])], findings = found.filter(f => f.status !== 'refuted'), refuted = found.filter(f => f.status === 'refuted'), open = findings.filter(counts), unmet = acceptance.filter(a => a.met === 'no'), unproven = acceptance.filter(a => a.met === 'unproven');

  // `grave`: something about this change that a person should look at. The others say how far the proof reaches in this project.
  const warnings = [], warn = (text, grave = true) => warnings.push({ text: oneLine(text, 2 * LONG), grave });
  if (!data.ready && !inside) warn(`This commit is not ready: ${some(state.errors.map(e => e.message))}`);
  if (!review) warn('Nobody has reviewed this commit');
  else if (unproven.length && !inside) warn(`Not shown in the started product: ${some(unproven.map(a => a.id))}`);
  if (noPass) warn(`The security pass is missing: ${some(reasons.map(r => r.rule))}`);
  if (refuted.length) warn(`Refuted by a second session, so they do not count: ${some(refuted.map(f => `${where(f)}: ${f.claim}`))}`, false);
  if (!data.ci) warn('No CI: every check ran only on this computer', false);
  else if (data.ci.state !== 'passed') warn(`The CI did not confirm it: ${data.ci.state}${data.ci.message ? `, ${data.ci.message}` : ''}`);
  // The checks that fail or are missing stand in the first line already. What the whole project lacks says nothing about this change.
  for (const w of [...state.warnings, ...documents.report(gaps).warnings]) warn(`${w.message}${w.hint?.startsWith('Reason: ') ? `. ${w.hint}` : ''}`, !['NO_DOCUMENT', 'NO_PROOF'].includes(w.code));
  for (const n of documents.notNamed(profile)) warn(`not_run: ${n}`, false);
  for (const l of without) warn(gapsOfPacks.sayWithout(l), false);
  if (review?.reviewer.sameVendor) warn('The reviewer comes from the same maker as the author', review.class === 'protected');
  if (left.fault) warn(left.fault);
  if (left.count) warn(`Known findings that are left for now: ${left.count}, the next one ends on ${left.until}`, false);
  if (left.ended.length) warn(`Known findings whose end date is over, so they count again: ${some(left.ended)}`, false);
  for (const n of review?.notChecked ?? []) warn(`Not checked by the reviewer: ${n}`, false);
  if (secure) warn(`Not checked by the security pass: ${some(secure.notChecked)}`, false);

  const own = all.packages.find(p => p.package === name && p.objective !== null) ?? null;
  return {
    package: name, title: file.title, goal: file.goal, commit, base: data.base, target: { branch: target.branch, commit: target.commit }, branch: at.branch, objective: own?.objective ?? null, changed: data.changed.length, class: data.class,
    protectedUsers: review?.protectedUsers ?? { result: 'not_run', reason: review ? 'this review did not ask' : 'nobody has reviewed this commit' }, ready: data.ready, review, noPass, warnings, checks: [...data.scans, ...data.checks], findings, open, unmet, acceptance, decided: given.filter(d => d.commit === commit).at(-1) ?? null, project: profile.project,
  };
}

// What wz advises. It never says that all is good as long as there is a warning.
function advice({ ready, review, noPass, open, unmet, warnings }) {
  const grave = warnings.filter(w => w.grave).length, rest = warnings.length - grave;
  if (!ready) return { decision: null, text: 'Do not decide yet. First: wz check --final' };
  if (!review || noPass) return { decision: null, text: 'Do not decide yet. First: wz review' };
  if (open.length || unmet.length) return { decision: 'return', text: 'Return it: the review found something that has to be repaired' };
  if (grave) return { decision: null, text: `Look at ${grave === 1 ? 'the warning marked' : `the ${grave} warnings marked`} "!" first. Accept only if ${grave === 1 ? 'it is' : 'they are'} right for you` };
  return { decision: 'accept', text: rest ? 'Accept it. The warnings say how far the proof reaches; none is about this change' : 'Accept it. There is no warning' };
}

const where = f => `${f.path}${f.line ? `:${f.line}` : ''}`;
// Each with its way (R2-39). An index that collects many files can bring dozens, so the record holds the rest.
const PROTECTED = 10;
const users = u => !Array.isArray(u) ? [`Protected parts that use a changed file: not_run, ${oneLine(u.reason, LONG)}`] : !u.length ? ['Protected parts that use a changed file: none seen']
  : ['Protected parts that use a changed file:', ...u.slice(0, PROTECTED).map(x => `  ${wayOf(x)}`), ...(u.length > PROTECTED ? [`  and ${u.length - PROTECTED} more, in the record`] : [])];
const evidenceOf = a => a.evidence.length ? some(a.evidence.map(e => e.name ?? e.kind)) : a.proof;

// The page as text. Of a package of an objective only what the milestone page takes over, without a question (E3-11).
function textOf(p) {
  const { review, objective } = p, part = (n, title, lines) => [`${n}  ${title}`, ...lines.map(l => `   ${l}`)], none = (list, text) => list.length ? list : [text];
  const reasons = Map.groupBy(p.class.reasons, r => r.class).get(p.class.class) ?? [], passed = p.checks.filter(c => c.state === 'passed');
  return [
    `${p.package}: ${oneLine(p.title, LONG)}`, `Commit ${short(p.commit)}${p.branch ? ` on ${p.branch}` : ''}, for ${p.target.branch}, changed files: ${p.changed}`,
    ...part(1, 'What changes', [p.goal.trim() ? sentence(p.goal) : oneLine(p.title, LONG), ...(review ? [`The reviewer: ${oneLine(review.answers.asOrdered, LONG)}`] : [])]),
    ...part(2, `Class: ${p.class.class}`, [...none(reasons.map(r => `${r.rule}: ${some(r.paths)}`), 'No rule for more care applies'), ...users(p.protectedUsers)]),
    ...part(3, `Warnings: ${p.warnings.length}`, none([...p.warnings].sort((a, b) => b.grave - a.grave).map(w => `${w.grave ? '!' : '-'} ${w.text}`), 'None')),
    ...part(4, `Checks: ${passed.length} of ${p.checks.length} passed`, none(p.checks.map(c => `${c.state.padEnd(9)}${c.check}${c.known ? `, known and left for now: ${c.known.map(k => `${k.id} until ${k.until}`).join(', ')}` : ''}`), 'None, so no command has proven anything')),
    ...part(5, `Findings that remain: ${p.findings.length}`, none(p.findings.map(f => `${f.severity}${f.status === 'known' ? `, known as ${f.known}` : ''}, ${where(f)}: ${oneLine(f.claim, LONG)}`), review ? 'None' : 'Not known without a review')),
    ...part(6, 'Acceptance criteria', p.acceptance.map(a => `${a.met.padEnd(9)}${a.id}: ${oneLine(a.statement, LONG)} (${evidenceOf(a)})`)),
    ...part(7, 'How to undo it', [`Before the merge there is nothing to undo. After it: git revert <commit>, for a merge git revert -m 1 <merge>`, 'That brings back the files, not data that the product has changed in the meantime']),
    ...(objective ? part(8, 'No question', [`It belongs to the objective ${objective}, and you decide about the milestone`]) : part(8, 'Accept this commit?', [
      ...(p.decided ? [`Decided already: ${p.decided.decision}, ${p.decided.at.slice(0, 10)}${p.decided.reason ? `: ${oneLine(p.decided.reason, LONG)}` : ''}`] : []),
      `Advice: ${advice(p).text}`, 'Without an answer nothing happens. Accepting does not merge',
      `Answer: wz review --decide accept${p.class.class === 'protected' ? ' --reviewer "<name>"' : ''}, or return or reject with --reason "<reason>: <your words>"`, `Reasons: ${REASONS.join(', ')}`])),
    '', `Diff:    git diff ${short(p.base)} ${short(p.commit)}`, `Records: ${home('records', 'evidence', p.project, p.package)}`, ...(review ? [`         ${home('records', 'reviews', p.project, p.package)}`] : []),
  ].join('\n');
}

async function page(at, claim, standing) {
  const p = await gather(at, claim, standing), { decision, text } = advice(p);
  return { data: { ...p, warnings: p.warnings, advice: { decision, text } }, text: textOf(p) };
}

async function answer(at, claim, standing, { decide: decision, reason = '', reviewer = null }) {
  const no = (code, message, hint) => { throw new WzError(EXIT.notReady, code, message, hint); };
  if (!ANSWERS.includes(decision)) throw new WzError(EXIT.wrongUse, 'WRONG_USE', `"${decision}" is no decision. Use ${ANSWERS.join(', ')}`);
  person(); // Before the work, and again where the record is written.
  const given = { decision, reason: reason.trim(), reviewer: reviewer?.trim() || null }, p = await gather(at, claim, standing), level = p.class.class;
  if (p.objective) throw new WzError(EXIT.refused, 'OF_OBJECTIVE', `${p.package} belongs to the objective ${p.objective}. You decide about its milestone, not about each package`);
  const why = chosen(decision, given.reason);
  allowed({ ...given, level });
  if (decision === 'accept') {
    if (!p.ready) no('NOT_READY', `${short(p.commit)} is not ready, so it cannot be accepted`, 'wz check --final');
    if (!p.review) no('NOT_REVIEWED', `Nobody has reviewed ${short(p.commit)}, so it cannot be accepted`, 'wz review');
    if (p.noPass) no('SECURITY_MISSING', `${short(p.commit)} needs a security pass, and there is none, so it cannot be accepted`, 'wz review');
    if ((p.open.length || p.unmet.length) && !given.reason) throw new WzError(EXIT.refused, 'REASON_NEEDED', `The review asks for repairs: ${some([...p.open.map(f => `${where(f)}: ${f.claim}`), ...p.unmet.map(a => `${a.id} is not met`)])}`, 'If you accept it all the same, say why: --reason "<text>"');
  }
  const details = { target: p.target.commit, base: p.base, branch: p.branch, warnings: p.warnings.length, findings: p.open.length, files: await accepted.patchOf(at.root, p.base, p.commit), ...(why && { reason: why }) };
  const { record, file } = await decide({ project: p.project, type: 'change', name: p.package, commit: p.commit, level, ...given, details }, textOf(p));
  const next = { accept: `Merge it into ${p.target.branch}. wz state then shows whether exactly this arrived there`, return: `wz run ${p.package} --watch starts the next session, which gets your reason`, reject: 'The package stays closed. Its branch is left as it is' }[decision];
  // The decision stands, whatever happens now. What is missing is worked out the next time.
  const warnings = [];
  let learn = '';
  try {
    const { added, due } = await lessons.settle(p.project, (await outcome.settle(at)).outcomes);
    if (added.length || due.length) learn = `\nThere is something to learn from ${[...added.map(l => l.package), ...due.map(x => x.outcome.package)].join(', ')}: wz review --lessons`;
  } catch (e) { if (!(e instanceof WzError)) throw e; warnings.push({ code: 'OUTCOME_OPEN', message: `The outcome of ${p.package} was not worked out: ${e.message}`, hint: 'wz review --outcomes' }); }
  return { data: { decision: record, file }, warnings, text: `Recorded: ${decision} for ${p.package} at ${short(p.commit)}\n${next}${learn}` };
}

module.exports = { page, answer, textOf, gather, some, sentence, LONG };
