'use strict';
// `wz review` (Spec 02, sections 3.2, 8 and 9): a new session without write access reads a ready commit and answers; wz checks the
// answer and writes the record. The reviewer works in a copy of the target branch, so the change cannot tell it what to do (R2-26).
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
const answers = require('./review-answer.js');
const recovery = require('./recovery.js');
const journal = require('./journal.js');
const schemaCheck = require('./schema-check.js');
const session = require('./session.js');
const shared = require('./shared-claim.js');

const KIND = 'reviews', SECONDS = 1800, TRIES = 2;

const parse = (file, text) => schemaCheck.parse('review', records.unchanged(file, text), file);
const read = (project, name, commit) => records.files(KIND, project, commit).filter(f => path.basename(path.dirname(f)) === name).map(f => parse(f, fs.readFileSync(f, 'utf8')))
  .filter(r => r.kind === 'general' && (!commit || r.commit === commit)).sort((a, b) => a.at < b.at ? -1 : 1);

const changed = async (root, from, to) => (await git(['diff', '--name-only', '-z', '--no-renames', '--no-ext-diff', from, to, '--'], { cwd: root })).stdout.split('\0').filter(Boolean);
// Whether the rules that a review was made with are still those of the target branch.
const sameRules = async ({ root, target }, r) => r.rulesCommit === target.commit || !(await changed(root, r.rulesCommit, target.commit)).some(f => f === FILE || packet.isInstruction(f));

// The review that counts for the present commit, or null (R2-18).
async function standing(at, name) {
  for (const r of read(at.profile.project, name, at.commit).reverse()) if (await sameRules(at, r)) return r;
  return null;
}

// An earlier review after which only files changed that it asked to correct, or null. Then a short second review is enough (R2-18).
async function earlier(at, name) {
  for (const r of read(at.profile.project, name).reverse()) {
    if (r.commit === at.commit || (await git(['merge-base', '--is-ancestor', r.commit, at.commit], { cwd: at.root, accept: [0, 1, 128] })).exitCode) continue;
    const asked = r.findings.filter(f => f.status !== 'refuted').map(f => f.path), since = await changed(at.root, r.commit, at.commit);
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
async function reviewer({ project, level, author, cwd }, { all = adapters.list(), settings = config.load(), versionOf = adapters.versionOf, first = () => choose('review', level) } = {}) {
  const maker = all.filter(a => a.id === author).map(vendorOf)[0] ?? null, allowed = settings?.projects.some(p => p.project === project && p.secondVendor) ?? false;
  // An unknown author could have the same maker, so nothing better is said.
  const same = a => maker === null || vendorOf(a) === maker;
  if (level === 'protected' && allowed && maker !== null) {
    for (const a of all.filter(x => !same(x) && canReview(x))) if (['tested', 'newer'].includes((await versionOf(a, { cwd })).state)) return { adapter: a, model: a.manifest.models.strong, strength: 'strong', by: 'another maker', sameVendor: false };
  }
  const choice = first();
  if (!canReview(choice.adapter)) throw new WzError(EXIT.notReady, 'CANNOT_REVIEW', `The agent "${choice.adapter.id}" cannot be started without write access and without its own memory, so it may not review`, 'Choose another one for the step "review" in the settings of this device');
  if (!same(choice.adapter) && !allowed) throw new WzError(EXIT.notReady, 'VENDOR_NOT_ALLOWED', `This change would go to another maker, "${vendorOf(choice.adapter)}", and nobody has allowed that for ${project}`, 'In the settings of this device: "secondVendor": true for the project');
  return { ...choice, sameVendor: same(choice.adapter) };
}

// --- The packet ---

async function prepare(at, claim) {
  const { root, profile, target, commit } = at, state = await checks.status(at), { data } = state;
  if (!data.ready) throw new WzError(EXIT.notReady, 'NOT_READY', `${commit.slice(0, 12)} is not ready, so there is nothing to review yet`, 'wz check --final', { errors: [{ code: 'NOT_READY', message: `${commit.slice(0, 12)} is not ready, so there is nothing to review yet`, hint: 'wz check --final' }, ...state.errors] });
  const name = claim?.package ?? (data.packages.length === 1 ? data.packages[0] : null);
  if (!name) throw new WzError(EXIT.notReady, 'NO_CLAIM', 'Nobody says which package this is', 'wz claim <package>');
  const file = await packages.read(root, commit, name);
  if (!file) throw new WzError(EXIT.notReady, 'NO_PACKAGE_FILE', `${name} has no file in this commit, so nobody could say whether it does what was asked`, `.wizzed/packages/${name}.json`);
  const previous = await earlier(at, name), all = await packet.difference(root, data.base, commit), now = previous ? await packet.difference(root, previous.commit, commit) : all;
  const [parts, docs, before] = [packet.split(now), await packet.documentsFor(at, all), await changedTree(root, target.commit)];
  // Only a clean copy proves something about the commit, and only what passed.
  const passed = evidence.read(profile.project, commit).filter(r => r.ranIn === 'clean_copy' && r.result === 'passed' && !r.repeated);
  return { name, file, previous, docs, passed, ...parts, rules: before.filter(f => profile.rules.read.includes(f) || packet.isInstruction(f)), base: data.base, class: data.class, states: [...data.scans, ...data.checks], weakened: data.weakened, warnings: state.warnings };
}
const changedTree = async (root, commit) => (await git(['ls-tree', '-r', '-z', '--name-only', '--full-tree', commit], { cwd: root })).stdout.split('\0').filter(Boolean);

const textOf = (p, places) => packet.write({ ...p, package: p.file, ...places });

// The skill stands in the release and goes into the task as text: the agent loads no skill by itself, and none of the change.
const skill = () => fs.readFileSync(path.join(__dirname, '..', 'skills', 'review', 'SKILL.md'), 'utf8').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').trim();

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

async function perform(at, claim, p, who, { signal, run = session.run }) {
  const { root, profile, target, commit } = at, where = await places(at, p.passed, signal), counter = await lineCounter(at, p.base);
  const form = `Your last message is only this JSON object, filled in:\n\n${JSON.stringify(answers.EXAMPLE, null, 1)}`;
  const text = skill(), had = { skills: [{ name: 'review', sha256: records.sha256(text) }], packs: [], lessons: [] }, task = `${text}\n\n${form}\n\n${textOf(p, where)}`, criteria = p.file.acceptance;
  try {
    let said, wrong = [];
    for (let n = 1; n <= TRIES; n++) {
      // Again in a new session: one session, one result (AR-11).
      const s = await run({ step: 'review', kind: p.class.class, choice: who, rights: 'read', cwd: where.before, folders: [where.after, where.pictures], seconds: SECONDS, signal, commit, had, where: { project: profile.project, claim },
        task: n === 1 ? task : `${task}\n\nAn earlier answer could not be used:\n${wrong.map(w => `- ${w}`).join('\n')}\nReview again, and avoid these faults.\n` });
      if (s.outcome !== 'finished') throw new WzError(s.exitCode, 'NO_REVIEW', `The review did not finish: ${s.reason}`, `Output: ${s.log}`);
      if (s.session === claim.session) throw new WzError(EXIT.outside, 'SAME_SESSION', 'The review ran in the session of the author, so it does not count');
      await counter.load(pathsIn(s.answer));
      said = { ...answers.read(s.answer, { criteria, lines: counter.lines }), session: s };
      wrong = [...said.faults, ...said.homeless.map(h => `the finding "${h.claim}" does not count: ${h.why}`)];
      if (!wrong.length) break;
    }
    if (said.faults.length) throw new WzError(EXIT.notReady, 'NO_VALID_ANSWER', `The reviewer gave no valid answer in ${TRIES} sessions: ${said.faults.join('; ')}`, `Output: ${said.session.log}`);
    const { session: number, agent, model, usedModel } = said.session, judged = answers.judge(said, { criteria, profile, passed: p.passed, unseen: p.unseen });
    const record = { schemaVersion: 1, project: profile.project, package: p.name, commit, rulesCommit: target.commit, basedOn: p.previous?.commit ?? null, claimId: claim.claimId, at: new Date().toISOString(), kind: 'general', class: p.class.class,
      ...judged, reviewer: { session: number, agent, model: usedModel ?? model ?? null, sameVendor: who.sameVendor } };
    const line = JSON.stringify(record);
    schemaCheck.parse('review', line, 'review');
    await shared.guard(at, claim); // A review takes long: the package may have another holder by now.
    await journal.around({ project: profile.project, claim }, { action: 'record', key: `review@${commit}`, commit }, async () => { await records.add(KIND, claim, { commit, label: 'general', text: line }); return { entry: { verdict: record.verdict } }; });
    return record;
  } finally { where.remove(); }
}

// --- The command ---

const placeOf = f => `${f.path}${f.line ? `:${f.line}` : ''}`;
function shown(record, { again, warnings = [] }) {
  const open = record.findings.filter(answers.counts), not = record.acceptance.filter(a => a.met === 'no'), unproven = record.acceptance.filter(a => a.met === 'unproven');
  const errors = [...open.map(f => ({ code: 'FINDING', message: `${f.severity}, ${placeOf(f)}: ${f.claim}`, hint: f.why })), ...not.map(a => ({ code: 'NOT_MET', message: `Criterion ${a.id} is not met: ${a.why}` }))];
  return {
    exitCode: errors.length ? EXIT.problems : EXIT.done, errors, data: { review: record, again },
    warnings: [...warnings, ...(unproven.length ? [{ code: 'UNPROVEN', message: `Nobody has shown this in the started product: ${unproven.map(a => a.id).join(', ')}`, hint: 'A check of the stage "journey", or one that takes pictures' }] : []),
      ...(record.class === 'protected' && record.reviewer.sameVendor ? [{ code: 'SAME_VENDOR', message: 'A protected change was reviewed by an agent of the same vendor as its author' }] : [])],
    text: [`Review of ${record.commit.slice(0, 12)} for ${record.package}: ${record.verdict}${again ? ' (made before; this commit is not reviewed twice)' : ''}${record.basedOn ? `, only what changed since ${record.basedOn.slice(0, 12)}` : ''}`,
      `Does it do what was asked? ${record.answers.asOrdered}`, `Is it well built? ${record.answers.wellBuilt}`,
      ...record.acceptance.map(a => `${a.met.padEnd(9)}${a.id}  ${a.why}`), ...record.findings.filter(f => !answers.counts(f)).map(f => `${f.severity}, ${placeOf(f)}: ${f.claim}`), ...record.notChecked.map(n => `Not checked: ${n}`)].join('\n'),
  };
}

const reviewCommand = {
  usage: 'wz review [--packet | --page | --decide accept | return | reject [--reason <text>] [--reviewer <name>] | --outcomes]',
  summary: 'Has a ready commit reviewed by a new session without write access, checks the answer and writes the record. --packet prints what the reviewer gets, for an agent that wz cannot start; --page prints the approval page; --decide records what the owner decides about this commit, at a terminal only; --outcomes shows what became of each decided package and stores what is new',
  words: [0, 0],
  options: { packet: { type: 'boolean' }, page: { type: 'boolean' }, outcomes: { type: 'boolean' }, decide: { type: 'string' }, reason: { type: 'string' }, reviewer: { type: 'string' } },
  async run({ options, cwd }) {
    const deciding = options.decide !== undefined, wrong = message => new WzError(EXIT.wrongUse, 'WRONG_USE', message, this.usage);
    if ([options.packet, options.page, options.outcomes, deciding].filter(Boolean).length > 1) throw wrong('Use one of --packet, --page, --outcomes and --decide');
    if (!deciding && (options.reason !== undefined || options.reviewer !== undefined)) throw wrong('--reason and --reviewer belong to --decide');
    const at = await checks.present(cwd), claim = checks.ownClaim(at);
    if (options.outcomes) { const done = await outcome.settle(at); return { data: done, text: outcome.textOf(done) }; }
    if (options.page) return approval.page(at, claim, standing);
    if (deciding) return approval.answer(at, claim, standing, options);
    if (options.packet) {
      const p = await prepare(at, claim);
      const text = textOf(p, { before: `commit ${at.target.commit}`, after: `commit ${at.commit}`, pictures: null });
      return { data: { package: p.name, commit: at.commit, class: p.class, basedOn: p.previous?.commit ?? null, documents: p.docs, unseen: p.unseen, packet: text }, warnings: p.warnings, text };
    }
    if (!claim) throw new WzError(EXIT.notReady, 'NO_CLAIM', 'This session holds no package on this branch, so the review could not be recorded', 'wz claim <package>');
    const known = await standing(at, claim.package);
    // Asking again until the answer is pleasant would make the review worthless.
    if (known) return shown(known, { again: true });
    return shared.whileHeld(at, claim, () => checks.interruptible(async signal => {
      await recovery.ensure(at, claim);
      const p = await prepare(at, claim), who = await reviewer({ project: at.profile.project, level: p.class.class, author: claim.agent, cwd: at.root });
      return shown(await perform(at, claim, p, who, { signal }), { again: false, warnings: p.warnings });
    }));
  },
};

module.exports = { read, standing, earlier, reviewer, reviewCommand };
