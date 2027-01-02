'use strict';
// `wz review` (Spec 02, sections 3.2, 8 and 9): a new session without write access reads a ready commit and answers; wz checks the
// answer and writes the record. The reviewer works in a copy of the target branch, so the change cannot tell it what to do (R2-26).
// A change with a reason for it also gets a security pass, whose serious findings another session tries to refute (R2-28, R2-29).
const fs = require('fs'), path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const { git, readObjects } = require('./git.js');
const { cleanCopy, scratch } = require('./copy.js');
const { FILE } = require('./profile.js');
const config = require('./config.js');
const adapters = require('./adapters.js');
const { choose } = require('./models.js');
const checks = require('./check.js');
const evidence = require('./evidence.js');
const records = require('./records.js');
const packages = require('./packages.js');
const pictures = require('./pictures.js');
const packet = require('./review-packet.js');
const approval = require('./page.js');
const outcome = require('./outcome.js');
const lessons = require('./lessons.js');
const lessonProof = require('./lesson-proof.js');
const answers = require('./review-answer.js');
const { skill } = require('./skill.js');
const pass = require('./security-pass.js');
const design = require('./design.js');
const security = require('./security-answer.js');
const knownFindings = require('./known-findings.js');
const recovery = require('./recovery.js');
const journal = require('./journal.js');
const schemaCheck = require('./schema-check.js');
const bans = require('./bans.js');
const register = require('./register.js');
const decisionRegister = require('./decision-register.js');
const cards = require('./cards.js');
const { decisions } = require('./approval.js');
const { oneLine } = require('./packet.js');
const session = require('./session.js');
const { classOf } = require('./failure.js');
const { protectedOf } = require('./class.js');
const { impactAt } = require('./impact.js');
const shared = require('./shared-claim.js');

const KIND = 'reviews', GENERAL = 'general', SECURITY = 'security', SECONDS = 1800, TRIES = 2;

const parse = (file, text) => schemaCheck.parse('review', records.unchanged(file, text), file);
const read = (project, name, commit, kind = GENERAL) => records.files(KIND, project, commit).filter(f => path.basename(path.dirname(f)) === name).map(f => parse(f, fs.readFileSync(f, 'utf8')))
  .filter(r => r.kind === kind && (!commit || r.commit === commit)).sort((a, b) => a.at < b.at ? -1 : 1);

const changed = async (root, from, to) => (await git(['diff', '--name-only', '-z', '--no-renames', '--no-ext-diff', from, to, '--'], { cwd: root })).stdout.split('\0').filter(Boolean);
// Whether the rules that a review was made with are still those of the target branch.
const sameRules = async ({ root, target }, r) => r.rulesCommit === target.commit || !(await changed(root, r.rulesCommit, target.commit)).some(f => f === FILE || packet.isInstruction(f));

// A security pass beside the list of known findings as it is now (R2-32, R2-33): the record, or null if it has to be made again, because the
// owner has added an entry that could be about one of its findings. A finding whose entry ended or is gone counts again, without a new pass.
async function withList({ root, target }, r) {
  if (!r.findings.some(f => f.status === 'known' || answers.counts(f))) return r;
  const name = e => JSON.stringify([e.id, e.key, e.severity, e.claim, e.entry]), own = l => l.entries.filter(e => e.source === knownFindings.SECURITY);
  const [now, then] = (await Promise.all([target, { ...target, commit: r.rulesCommit }].map(t => knownFindings.load(root, t)))).map(own);
  const before = then.filter(e => e.until >= r.at.slice(0, 10)).map(name); // The reviewer saw those that counted on that day.
  const added = now.filter(e => knownFindings.counts(e) && !before.includes(name(e)));
  if (added.some(e => r.findings.some(f => f.known === e.id || (answers.counts(f) && e.key.startsWith(`${f.path} `))))) return null;
  const findings = r.findings.map(f => f.status !== 'known' || now.some(e => e.id === f.known && knownFindings.counts(e)) ? f : { ...f, status: 'hypothesis' });
  return { ...r, findings, verdict: findings.some(answers.counts) ? 'fail' : r.verdict };
}

// The review that counts for the present commit, or null (R2-18).
async function standing(at, name, kind = GENERAL) {
  for (const r of read(at.profile.project, name, at.commit, kind).reverse()) if (await sameRules(at, r)) return kind === SECURITY ? withList(at, r) : r;
  return null;
}

// The review that counts together with its security pass, or null: { …review, security: { reasons, record } }. With reasons and without a
// record a pass is missing, and nobody may decide yet (Spec 02, section 9). `data` comes from `wz check --status`.
async function whole(at, name, data) {
  const review = await standing(at, name);
  if (!review) return null;
  const reasons = pass.reasons(data.class.class, await packet.difference(at.root, data.base, at.commit), at.profile);
  return { ...review, security: { reasons, record: reasons.length ? await standing(at, name, SECURITY) : null } };
}

// An earlier review after which only files changed that it asked to correct, or null. Then a short second review is enough (R2-18).
async function earlier(at, name, kind = GENERAL) {
  for (const r of read(at.profile.project, name, undefined, kind).reverse()) {
    if (r.commit === at.commit || (await git(['merge-base', '--is-ancestor', r.commit, at.commit], { cwd: at.root, accept: [0, 1, 128] })).exitCode) continue;
    const asked = r.findings.filter(f => !['refuted', 'known'].includes(f.status)).map(f => f.path), since = await changed(at.root, r.commit, at.commit);
    return since.length && since.every(f => asked.includes(f)) && await sameRules(at, r) ? r : null; // Only the last one counts: it saw the most.
  }
  return null;
}

// --- Who reviews (R2-14, R2-16) ---

const vendorOf = a => a.manifest.vendor ?? a.id;
// An own memory would bring the reviewer something that nobody sees (R12-03).
const canReview = a => ['readOnly', 'memoryOff'].every(c => a.manifest.capabilities[c]?.status === 'supported');

// { adapter, model, strength, by, sameVendor }. A protected change goes to another maker's agent, if one is on this device and the owner
// allows it for this project. Without that permission no change goes to another maker.
async function reviewer({ project, level, author, cwd }, { all = adapters.list(), settings = config.load(), versionOf = adapters.versionOf, first = () => choose('review', level), able = canReview } = {}) {
  const maker = all.filter(a => a.id === author).map(vendorOf)[0] ?? null, allowed = settings?.projects.some(p => p.project === project && p.secondVendor) ?? false;
  // An unknown author could have the same maker, so nothing better is said.
  const same = a => maker === null || vendorOf(a) === maker;
  if (level === 'protected' && allowed && maker !== null) {
    for (const a of all.filter(x => !same(x) && able(x) && x.manifest.trial)) if (['tested', 'newer'].includes((await versionOf(a, { cwd })).state)) return { adapter: a, model: a.manifest.models.strong, strength: 'strong', by: 'another maker', sameVendor: false };
  }
  const choice = first();
  register.tried(choice.adapter);
  if (!able(choice.adapter)) throw able !== canReview ? new WzError(EXIT.notReady, 'CANNOT_ACCEPT', `The agent "${choice.adapter.id}" cannot use a product without tools that write files and without its own memory, so it cannot accept a milestone`, 'Choose another one for the step "accept" in the settings of this device') : new WzError(EXIT.notReady, 'CANNOT_REVIEW', `The agent "${choice.adapter.id}" cannot be started without write access and without its own memory, so it may not review`, 'Choose another one for the step "review" in the settings of this device');
  if (!same(choice.adapter) && !allowed) throw new WzError(EXIT.notReady, 'VENDOR_NOT_ALLOWED', `This change would go to another maker, "${vendorOf(choice.adapter)}", and nobody has allowed that for ${project}`, 'In the settings of this device: "secondVendor": true for the project');
  return { ...choice, sameVendor: same(choice.adapter) };
}

// --- The packet ---

// The protected files that use a changed one, directly or over others (R2-39): { found, open }. `found` goes into the record: a list, the nearest
// first, or { result: "not_run", reason }. `open`: what stays unknown although there is an answer. A deleted file has no users any more to look for.
async function usersOf({ root, profile, target, unattended, commit }, files, signal) {
  const changed = new Set(files.map(f => f.path)), r = await impactAt({ root, profile, target, unattended, commit }, all => all.filter(f => changed.has(f)), { clean: checks.neutral, signal });
  if (r.result === 'not_run') return { found: { result: 'not_run', reason: oneLine(`${r.message} (${r.reason})`) }, open: [] };
  const guarded = new Set(protectedOf(profile, [...new Set(r.users.map(u => u.file))])), unknown = [...r.unknown, ...r.notAsked];
  const found = r.users.filter(u => guarded.has(u.file)).map(u => ({ changed: u.of, protected: u.file, steps: u.steps, way: u.way })).sort((a, b) => (a.steps ?? Infinity) - (b.steps ?? Infinity));
  return { found, open: unknown.length ? [`Whether a protected file uses ${unknown.slice(0, 5).join(', ')}${unknown.length > 5 ? ` or ${unknown.length - 5} more files` : ''}: ${r.unknown.length ? 'the impact engine cannot read all of them' : 'too many files changed to ask about each'}`] : [] };
}

async function prepare(at, claim, signal) {
  const { root, profile, target, commit } = at, state = await checks.status(at), { data } = state;
  if (!data.ready) throw new WzError(EXIT.notReady, 'NOT_READY', `${commit.slice(0, 12)} is not ready, so there is nothing to review yet`, 'wz check --final', { errors: [{ code: 'NOT_READY', message: `${commit.slice(0, 12)} is not ready, so there is nothing to review yet`, hint: 'wz check --final' }, ...state.errors] });
  const name = claim?.package ?? (data.packages.length === 1 ? data.packages[0] : null);
  if (!name) throw new WzError(EXIT.notReady, 'NO_CLAIM', 'Nobody says which package this is', 'wz claim <package>');
  const file = at.planned?.get(name) ?? await packages.read(root, commit, name);
  if (!file) throw new WzError(EXIT.notReady, 'NO_PACKAGE_FILE', `${name} has no file in this commit, so nobody could say whether it does what was asked`, `.wizzed/packages/${name}.json`);
  const all = await packet.difference(root, data.base, commit), docs = await packet.documentsFor(at, all), before = await changedTree(root, target.commit);
  const view = async kind => { const previous = await earlier(at, name, kind); return { previous, ...packet.split(previous ? await packet.difference(root, previous.commit, commit) : all) }; };
  const reasons = pass.reasons(data.class.class, all, profile), general = await view(GENERAL), secure = reasons.length ? await view(SECURITY) : null, list = secure ? await knownFindings.load(root, target) : null;
  const left = list ? await knownFindings.securityEntries(root, target, commit, list) : [];
  // Only a clean copy proves something about the commit, and only what passed.
  const passed = evidence.read(profile.project, commit).filter(r => r.ranIn === 'clean_copy' && r.result === 'passed' && !r.repeated);
  const active = decisionRegister.about(await decisionRegister.at(root, (at.against ?? target).commit, decisionRegister.settledBy(cards.all(profile.project, await decisions(profile.project)))), all.flatMap(f => [f.path, f.from]).filter(Boolean)).map(e => ({ topic: e.topic, file: e.file, chosen: e.why && oneLine(e.why, 300) }));
  const kept = design.forReview(await reviewed(root, target.commit), all.flatMap(f => [f.path, f.from]).filter(Boolean)), delicate = design.sensitive(profile), threats = before.includes(design.THREATS) ? design.THREATS : null;
  const gap = threats || !delicate.length ? [] : [`The project has no ${design.THREATS} on ${target.branch}, although ${delicate.join(' and ')}, so nobody has said what is worth protecting and from whom`];
  const users = await usersOf(at, all, signal);
  const p = { name, file, docs, users, kept, active, passed, rules: before.filter(f => profile.rules.read.includes(f) || packet.isInstruction(f)), base: data.base, class: data.class, states: [...data.scans, ...data.checks], weakened: data.weakened, warnings: [...state.warnings, ...(list ? knownFindings.faultOf(list) : [])] };
  return { ...p, general: { ...p, ...general }, security: secure && { ...p, ...secure, reasons, threats, gap, left, known: left.map(({ entry: { id, severity, claim, entry }, path: file, lines }) => ({ id, path: file, line: lines[0], severity, claim, entry })) } };
}
const changedTree = async (root, commit) => (await git(['ls-tree', '-r', '-z', '--name-only', '--full-tree', commit], { cwd: root })).stdout.split('\0').filter(Boolean);

// The records on the target branch that no command keeps: Map file → text
async function reviewed(root, commit) {
  const { stdout } = await git(['grep', '-l', '-z', '-i', '-F', '-e', 'by review only', commit, '--', '*.md'], { cwd: root, accept: [0, 1] }), files = stdout.split('\0').filter(Boolean).map(f => f.slice(commit.length + 1));
  const found = await readObjects(root, files.map(f => `${commit}:${f}`));
  return new Map(files.flatMap((f, i) => found[i]?.type === 'blob' ? [[f, found[i].data.toString('utf8')]] : []));
}

const textOf = (p, places) => packet.write({ ...p, package: p.file, ...places });


// --- The session ---

// What the reviewer may read: the target branch, and beside it the changed state without anything that steers an agent, and without Git,
// whose messages are the author's explanation. { before, after, withheld, pictures, remove }
async function places({ root, profile, target, commit }, passed, signal) {
  const made = [];
  const remove = () => { for (const m of made) m.remove(); };
  try {
    for (const c of [target.commit, commit]) { made.push(await cleanCopy(root, c, signal)); fs.rmSync(path.join(made.at(-1).root, '.git'), { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
    const [before, after] = made.map(m => m.root), more = await scratch();
    made.push(more);
    const withheld = (await changedTree(root, commit)).filter(packet.isInstruction);
    for (const f of withheld) fs.rmSync(path.join(after, f), { recursive: true, force: true });
    for (const r of passed) for (const p of r.pictures ?? []) {
      const to = path.join(more.root, packet.label(r.check, p)), from = pictures.placeOf(profile.project, p);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      if (fs.existsSync(from)) fs.copyFileSync(from, to);
    }
    return { before, after, withheld, pictures: more.root, remove };
  } catch (e) { remove(); throw e; }
}

// How many lines a file has on either side of the change, or null if it is on neither.
async function lineCounter({ root, commit }, base) {
  const known = new Map();
  return { async load(files) { const names = files.flatMap(f => [`${base}:${f}`, `${commit}:${f}`]), found = await readObjects(root, names); files.forEach((f, i) => { const both = [found[2 * i], found[2 * i + 1]].filter(x => x?.type === 'blob'); known.set(f, both.length ? Math.max(...both.map(b => b.data.toString('utf8').split('\n').length)) : null); }); }, lines: f => known.get(f) ?? null };
}
const pathsIn = text => [...new Set([...(text ?? '').matchAll(/"path"\s*:\s*("(?:[^"\\\n]|\\.)+")/g)].map(m => { try { return JSON.parse(m[1]); } catch { return ''; } }))].filter(f => f && !/[\0\n]/.test(f));

// One opinion: { value, homeless, session }. `read` checks the answer. An answer that cannot be used gets one more session, and after that none is a pass.
// `used`: the sessions that may not give this opinion, because the change or the findings are theirs.
async function ask({ at, claim, p, who, where, counter, used, signal, run }, { name, text, example, view, read: readAnswer }) {
  const task = `${text}\n\nYour last message is only this JSON object, filled in:\n\n${JSON.stringify(example, null, 1)}\n\n${textOf(view, where)}`, had = { skills: [{ name, sha256: records.sha256(text) }], packs: [], lessons: [] };
  let said, wrong = [];
  for (let n = 1; n <= TRIES; n++) {
    // Again in a new session: one session, one result (AR-11).
    const s = await run({ step: 'review', kind: p.class.class, choice: who, rights: 'read', cwd: where.before, folders: [where.after, where.pictures], seconds: SECONDS, signal, commit: at.commit, had, where: { project: at.profile.project, claim },
      task: n === 1 ? task : `${task}\n\nAn earlier answer could not be used:\n${wrong.map(w => `- ${w}`).join('\n')}\nReview again, and avoid these faults.\n` });
    if (s.outcome !== 'finished') throw Object.assign(new WzError(s.exitCode, s.overBudget ? 'BUDGET_USED' : 'NO_REVIEW', `The review did not finish: ${s.reason}`, `Output: ${s.log}`), classOf(s));
    if (used.includes(s.session)) throw new WzError(EXIT.outside, 'SAME_SESSION', 'The review ran in the session whose work it should judge, so it does not count');
    await counter.load(pathsIn(s.answer));
    said = { ...readAnswer(s.answer, counter.lines), session: s };
    wrong = [...said.faults, ...said.homeless.map(h => `"${h.claim}" does not count: ${h.why}`)];
    if (!wrong.length) break;
  }
  if (said.faults.length) throw new WzError(EXIT.notReady, 'NO_VALID_ANSWER', `The reviewer gave no valid answer in ${TRIES} sessions: ${said.faults.join('; ')}`, `Output: ${said.session.log}`);
  return said;
}
const reviewerOf = ({ session: number, agent, model, usedModel }, who) => ({ session: number, agent, model: usedModel ?? model ?? null, sameVendor: who.sameVendor });

async function store({ at, claim, p, who }, kind, { previous }, by, parts) {
  const { profile, target, commit } = at;
  const record = { schemaVersion: 1, project: profile.project, package: p.name, commit, rulesCommit: target.commit, basedOn: previous?.commit ?? null, claimId: claim.claimId, at: new Date().toISOString(), kind, class: p.class.class, ...parts, reviewer: reviewerOf(by, who) };
  const text = JSON.stringify(record);
  schemaCheck.parse('review', text, 'review');
  await shared.guard(at, claim); // A review takes long: the package may have another holder by now.
  await journal.around({ project: profile.project, claim }, { action: 'record', key: `${kind === GENERAL ? 'review' : kind}@${commit}`, commit }, async () => { await records.add(KIND, claim, { commit, label: kind, text }); return { entry: { verdict: record.verdict } }; });
  return record;
}

async function reviewGeneral(about) {
  const { at: { profile }, p } = about, view = p.general, criteria = p.file.acceptance;
  const said = await ask(about, { name: 'review', text: skill('review'), example: answers.EXAMPLE, view, read: (answer, lines) => answers.read(answer, { criteria, lines }) });
  const judged = answers.judge(said, { criteria, profile, passed: p.passed, unseen: view.unseen });
  return store(about, GENERAL, view, said.session, { ...judged, notChecked: [...judged.notChecked, ...p.users.open], protectedUsers: p.users.found });
}

// These fields belong to every record. The criteria and both questions are answered by the general review.
const ELSEWHERE = 'Answered by the general review', NOT_ASKED = { acceptance: [], answers: { asOrdered: ELSEWHERE, wellBuilt: ELSEWHERE } };
async function reviewSecurity(about, texts = pass.texts()) {
  const view = about.p.security, found = await ask(about, { name: 'security', text: texts.find, example: security.exampleFor(view.known), view, read: (answer, lines) => security.read(answer, { lines, known: view.left }) });
  const asked = security.toTest(found.value.findings);
  // Another session, so that nobody defends a finding of their own.
  const tested = asked.length ? await ask({ ...about, used: [...about.used, found.session.session] }, { name: 'security/refute', text: texts.refute, example: security.TEST_EXAMPLE, read: (answer, lines) => security.readTest(answer, { asked, lines }),
    view: { ...view, claims: asked.map(({ id, finding: { severity, path: file, line, claim, entry, why, effect } }) => ({ id, severity, path: file, line, claim, entry, why, effect })) } }) : null;
  const { looked, ...parts } = security.judge(found, tested?.value ?? null, { unseen: view.unseen, leftOut: [...texts.leftOut, ...view.gap] });
  return store(about, SECURITY, view, found.session, { ...parts, ...NOT_ASKED, security: { reasons: view.reasons, looked, refuter: tested && reviewerOf(tested.session, about.who) } });
}

// What is still missing for this commit. What is recorded already is not asked again: that would only look for a more pleasant answer.
async function perform(at, claim, p, who, known, { signal, run = session.run }) {
  const where = await places(at, p.passed, signal);
  try {
    const about = { at, claim, p, who, where, counter: await lineCounter(at, p.base), used: [claim.session], signal, run };
    const general = known.general ?? await reviewGeneral(about);
    return { general, secure: p.security ? known.secure ?? await reviewSecurity(about) : null };
  } finally { where.remove(); }
}

// --- The command ---

// Entries for the open findings of a security pass that are not new.
const proposals = (at, secure) => knownFindings.proposalsFor(at.root, at.target, at.commit, secure?.findings.filter(answers.counts) ?? []);

const placeOf = f => `${f.path}${f.line ? `:${f.line}` : ''}`;
function shown({ general: record, secure }, { again, warnings = [], proposed = [] }) {
  const found = [...record.findings, ...(secure?.findings ?? [])], open = found.filter(answers.counts), not = record.acceptance.filter(a => a.met === 'no'), unproven = record.acceptance.filter(a => a.met === 'unproven');
  const errors = [...open.map(f => ({ code: 'FINDING', message: `${f.severity}, ${placeOf(f)}: ${f.claim}`, hint: f.why })), ...not.map(a => ({ code: 'NOT_MET', message: `Criterion ${a.id} is not met: ${a.why}` }))];
  return {
    exitCode: errors.length ? EXIT.problems : EXIT.done, errors, data: { review: record, security: secure, again, ...(proposed.length && { proposed }) },
    warnings: [...warnings, ...(unproven.length ? [{ code: 'UNPROVEN', message: `Nobody has shown this in the started product: ${unproven.map(a => a.id).join(', ')}`, hint: 'A check of the stage "journey", or one that takes pictures' }] : []),
      ...(record.class === 'protected' && record.reviewer.sameVendor ? [{ code: 'SAME_VENDOR', message: 'A protected change was reviewed by an agent of the same vendor as its author' }] : [])],
    text: [`Review of ${record.commit.slice(0, 12)} for ${record.package}: ${record.verdict}${again ? ' (made before; this commit is not reviewed twice)' : ''}${record.basedOn ? `, only what changed since ${record.basedOn.slice(0, 12)}` : ''}`,
      `Does it do what was asked? ${record.answers.asOrdered}`, `Is it well built? ${record.answers.wellBuilt}`,
      ...record.acceptance.map(a => `${a.met.padEnd(9)}${a.id}  ${a.why}`), ...found.filter(f => !answers.counts(f)).map(f => `${f.severity}${f.status === 'refuted' ? ', refuted' : f.status === 'known' ? `, known as ${f.known}` : ''}, ${placeOf(f)}: ${f.claim}`),
      ...(secure ? [`Security pass: ${secure.verdict}. Why: ${secure.security.reasons.map(r => r.rule).join(', ')}`, secure.security.looked] : []),
      ...(Array.isArray(record.protectedUsers) ? record.protectedUsers.map(u => `Protected: ${packet.wayOf(u)}`) : record.protectedUsers ? [`Protected files that use a changed one: not_run, ${record.protectedUsers.reason}`] : []),
      ...[...record.notChecked, ...(secure?.notChecked ?? [])].map(n => `Not checked: ${n}`), ...knownFindings.proposalLines(proposed, 'These lines are on the target branch already.')].join('\n'),
  };
}

// Works out the outcomes, writes the candidates that are proven already, and asks one session for each of the others.
async function learn(at, signal) {
  const { project } = at.profile, { outcomes } = await outcome.settle(at), active = await lessonProof.activate(at), ready = await lessons.settle(project, outcomes);
  if (ready.due.length) bans.required();
  const found = await lessons.look(at, ready.due, { signal }), all = lessons.read(project), due = (await lessons.settle(project, outcomes)).due;
  return { data: { lessons: [...all.values()], added: [...ready.added, ...found.added].map(l => l.id), activated: active.map(l => l.id), open: due.map(x => ({ package: x.outcome.package, trigger: x.found.trigger })) }, warnings: found.warnings, text: lessons.textOf(all.values(), due) };
}

const reviewCommand = {
  usage: 'wz review [--packet | --page | --decide accept | return | reject [--reason <text>] [--reviewer <name>] | --outcomes | --lessons | --lesson <id> --proof <form>:<check or file>]',
  summary: 'Has a ready commit reviewed by a new session without write access, checks the answer and writes the record. A protected change, and a careful one that touches sign-in, permissions, outside input, files, secrets or money, also gets a security pass. --packet prints what the reviewer gets, for an agent that wz cannot start; --page prints the approval page; --decide records what the owner decides about this commit, at a terminal only; --outcomes shows what became of each decided package and stores what is new; --lessons lists what was learned, and has one session look for the cause where a package went otherwise than planned; --lesson with --proof tries the form of a lesson, such as a new check, on the faulty, the repaired and the last accepted states',
  words: [0, 0],
  options: { packet: { type: 'boolean' }, page: { type: 'boolean' }, outcomes: { type: 'boolean' }, lessons: { type: 'boolean' }, lesson: { type: 'string' }, proof: { type: 'string' }, decide: { type: 'string' }, reason: { type: 'string' }, reviewer: { type: 'string' } },
  async run({ options, cwd }) {
    const deciding = options.decide !== undefined, wrong = message => new WzError(EXIT.wrongUse, 'WRONG_USE', message, this.usage);
    if ([options.packet, options.page, options.outcomes, options.lessons, options.lesson !== undefined, deciding].filter(Boolean).length > 1) throw wrong('Use one of --packet, --page, --outcomes, --lessons, --lesson and --decide');
    if ((options.lesson === undefined) !== (options.proof === undefined)) throw wrong('--lesson and --proof belong together');
    if (!deciding && (options.reason !== undefined || options.reviewer !== undefined)) throw wrong('--reason and --reviewer belong to --decide');
    const at = await checks.present(cwd), claim = checks.ownClaim(at);
    if (options.outcomes) { const done = await outcome.settle(at); return { data: done, text: outcome.textOf(done) }; }
    if (options.lessons) return checks.interruptible(signal => learn(at, signal));
    if (options.lesson !== undefined) {
      const { lesson, warnings } = await checks.interruptible(signal => lessonProof.prove(at, options.lesson, options.proof, { signal }));
      return { data: { lesson }, warnings, text: `${lesson.id} is on trial as ${lesson.formRef}${lesson.proof.quiet === null ? '' : `. Quiet on ${lesson.proof.quiet} accepted commits`}\nIt counts when the owner has accepted this change and it is on ${at.target.branch}` };
    }
    if (options.page) return approval.page(at, claim, whole);
    if (deciding) return approval.answer(at, claim, whole, options);
    if (options.packet) {
      const { security: secure, general: p } = await prepare(at, claim);
      const text = textOf(p, { before: `commit ${at.target.commit}`, after: `commit ${at.commit}`, pictures: null });
      return { data: { package: p.name, commit: at.commit, class: p.class, basedOn: p.previous?.commit ?? null, documents: p.docs, unseen: p.unseen, security: secure?.reasons ?? [], packet: text }, text,
        warnings: [...p.warnings, ...(secure ? [{ code: 'SECURITY_PASS', message: `This change also needs a security pass: ${secure.reasons.map(r => r.rule).join(', ')}. This packet is only for the general review`, hint: 'wz review makes both' }] : [])] };
    }
    if (!claim) throw new WzError(EXIT.notReady, 'NO_CLAIM', 'This session holds no package on this branch, so the review could not be recorded', 'wz claim <package>');
    const review = await whole(at, claim.package, (await checks.status(at)).data), known = { general: review, secure: review?.security.record ?? null };
    if (review) { const { security: s, ...general } = review; known.general = general; if (!s.reasons.length || s.record) return shown(known, { again: true, proposed: await proposals(at, known.secure) }); }
    return shared.whileHeld(at, claim, () => checks.interruptible(async signal => {
      bans.required(); // Before anything is prepared, but a lost claim is told first. The session asks again.
      await recovery.ensure(at, claim);
      const p = await prepare(at, claim, signal), who = await reviewer({ project: at.profile.project, level: p.class.class, author: claim.agent, cwd: at.root });
      const made = await perform(at, claim, p, who, known, { signal });
      return shown(made, { again: false, warnings: p.warnings, proposed: await proposals(at, made.secure) });
    }));
  },
};

module.exports = { read, standing, whole, earlier, reviewer, reviewCommand };
