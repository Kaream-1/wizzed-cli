'use strict';
// The branch of an objective, wz/obj/<id> (Spec 03, section 5; E3-05, E3-06): reviewed packages come together there. Only this file moves it.
// Every commit is made first, without a worktree, and stands in the journal before the branch moves. So a commit that the journal does not
// name came from somebody else, also if wz was ended by force. Then nothing moves any more until a person has looked.
const { EXIT, WzError } = require('./envelope.js');
const { git } = require('./git.js');
const { guard, known: programsBefore } = require('./git-settings.js');
const { matches } = require('./paths.js');
const { UNNAMED, caller } = require('./claim.js');
const { classify } = require('./class.js');
const { approvals } = require('./approval.js');
const { outside: notOf } = require('./branch.js');
const { status, changes, select, inCleanCopy, outcome } = require('./check.js');
const assumptions = require('./assumptions.js');
const cards = require('./cards.js');
const register = require('./decision-register.js');
const deviations = require('./deviations.js');
const history = require('./history.js');
const journal = require('./journal.js');
const objectives = require('./objectives.js');
const planCheck = require('./plan-check.js');
const review = require('./review.js');

const { MOVE, BEGIN } = objectives, CONFLICT = 'objective-conflict', TESTED = 'together@'; // Actions of the journal, and the start of a key.
const DAY = 24 * 60 * 60 * 1000, short = commit => commit.slice(0, 12);
const refOf = id => `refs/heads/${objectives.branchOf(id)}`;
const refused = (code, message, hint = null, more) => new WzError(EXIT.refused, code, message, hint, more);
const isPart = async (root, a, b) => !(await git(['merge-base', '--is-ancestor', a, b], { cwd: root, accept: [0, 1] })).exitCode;
const list = text => text.split('\0').filter(Boolean);

// A session knows these variables from the wz that started it. Only that wz itself may go on here.
function controllerOnly() {
  const who = caller(process.env);
  if (who.session !== UNNAMED && who.process !== process.pid) throw refused('NOT_THE_CONTROLLER', `Session ${who.session} cannot change the branch of an objective`, 'It commits on the branch of its package. wz merges that after the final check and the review');
}

// --- Commits without a worktree ---

const commitOf = async (root, tree, parents, message, set) => (await git(['commit-tree', tree, ...parents.flatMap(p => ['-p', p]), '-F', '-'], { cwd: root, input: `${message}\n`, set })).stdout;

// Merges two commits: { tree, files }. `files` have a conflict, and the tree holds them with its marks. A program for merges that a session
// wrote into the settings does not start: it could give any answer.
async function join({ root, profile: { project } }, one, other) {
  const { stdout } = await git(['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', one, other], { cwd: root, accept: [0, 1], set: await guard(root, await programsBefore(project)) }), [tree, ...files] = list(stdout);
  return { tree, files: [...new Set(files)] };
}

// What `commit` changed against its first parent, taken back at `head`: { tree, files } as above.
async function undo(at, head, commit) {
  const { root } = at;
  const trees = await history.trees(root, [head, commit, `${commit}^1`]), [now, after, before] = [head, commit, `${commit}^1`].map(c => trees.get(c));
  if (now === after) return { tree: before, files: [] };
  // Git merges from the point that two commits have in common, so it gets two that have the right one. No branch ever sees them.
  const set = { 'user.name': 'wz', 'user.email': 'wz@localhost' }, common = await commitOf(root, after, [], 'common', set);
  const [ours, theirs] = await Promise.all([commitOf(root, now, [common], 'now', set), commitOf(root, before, [common], 'before', set)]);
  return join(at, ours, theirs);
}

// --- What stands on the branch ---

// { id, started, head, expected, foreign, packages, moves, entries, untested }. Only reads. `given`: { heads, journals } that were read already.
//   packages   name → { state: "in" or "out", merge, tip, removal, why }
//   expected   where wz left the branch    foreign: null, or { message, commits } if it stands elsewhere
//   untested   the last integration, if nobody knows yet whether the fast checks pass there
async function look({ root, profile: { project } }, id, given = null) {
  const entries = (given?.journals ?? await journal.readAll(project)).filter(j => j.claimId === null).flatMap(j => j.entries).filter(e => e.objective === id);
  const head = (given ? given.heads.get(refOf(id)) : (await git(['for-each-ref', '--format=%(objectname)', refOf(id)], { cwd: root })).stdout) || null;
  const ended = (e, i) => entries.slice(i).find(x => x.action === MOVE && x.phase === 'result' && x.key === e.key), begun = entries.flatMap((e, i) => e.action === MOVE && e.phase === 'intent' ? [{ ...e.result, commit: e.commit, package: e.package, at: e.at, key: e.key, end: ended(e, i) }] : []);
  // Whether the last one happened is told by the branch, if its wz was ended before it could.
  const open = begun.at(-1)?.end ? null : begun.at(-1) ?? null, arrived = open !== null && head !== null && (head === open.commit || (head !== open.before && await contains(root, head, open.commit)));
  const moves = begun.filter(m => m.end ? m.end.exitCode === EXIT.done : m === open && arrived), expected = moves.at(-1)?.commit ?? null, packages = new Map();
  for (const m of moves) {
    if (m.kind === 'integrate') packages.set(m.package, { state: 'in', merge: m.commit, tip: m.tip, removal: null, why: null });
    if (m.kind === 'take-out') packages.set(m.package, { ...packages.get(m.package), state: 'out', removal: m.commit, why: m.why });
  }
  const last = moves.findLast(m => m.kind === 'integrate' || m.kind === 'take-out'), said = last && entries.findLast(e => e.key === TESTED + last.commit && e.phase === 'result' && e.exitCode === EXIT.done);
  return { id, started: moves.length > 0, head, expected, foreign: head === expected ? null : await foreignTo(root, id, head, expected), packages, moves, entries, unfinished: arrived ? open : null, untested: last?.kind === 'integrate' && !said ? last : null };
}
const contains = async (root, head, commit) => (await history.trees(root, [commit])).has(commit) && isPart(root, commit, head);

async function foreignTo(root, id, head, expected) {
  const branch = objectives.branchOf(id);
  if (!head) return { message: `The branch ${branch} is gone`, commits: [] };
  if (!expected) return { message: `The branch ${branch} is there, but wz did not make it`, commits: [] };
  const { stdout } = await git(['log', '--no-show-signature', '--no-color', '-z', '--format=%H %s', `${expected}..${head}`, '--'], { cwd: root }), commits = list(stdout).map(l => ({ commit: l.slice(0, l.indexOf(' ')), message: l.slice(l.indexOf(' ') + 1) }));
  const gone = !await isPart(root, expected, head);
  return { message: `The branch ${branch} was changed by somebody else${commits.length ? `. Not from wz: ${commits.map(c => `${short(c.commit)} ${c.message}`).join('; ')}` : ''}${gone ? `. Its last state ${short(expected)} is no longer part of it` : ''}`, commits };
}
const changedBySomebody = now => refused('OBJECTIVE_CHANGED', `${now.foreign.message}. ${now.id} stops here`, now.expected ? `Look at it, and keep what you need on another branch. Then: git branch -f ${objectives.branchOf(now.id)} ${now.expected}` : 'Give it another name', { data: { objective: now.id, head: now.head, expected: now.expected, commits: now.foreign.commits } });

// The commits stand under the name of the person whose wz it is. Asked before anything begins, so that no step stops half done.
async function named({ root }) {
  if ((await git(['var', 'GIT_COMMITTER_IDENT'], { cwd: root, accept: [0, 128] })).exitCode) throw new WzError(EXIT.notReady, 'NO_GIT_IDENTITY', 'Git does not know whose name belongs under the commits on the branch of an objective', 'git config user.name "<name>" and git config user.email "<address>"');
}

// The state before a step of the controller. What an earlier wz left half done is finished here.
async function ready(at, id) {
  controllerOnly();
  const now = await look(at, id);
  if (now.foreign) throw changedBySomebody(now);
  if (!now.started) throw new WzError(EXIT.notReady, 'OBJECTIVE_NOT_STARTED', `The branch ${objectives.branchOf(id)} does not exist yet`);
  await named(at);
  if (now.unfinished) await note(at, id, now.unfinished, 'result');
  return now;
}

// The objective with contract and plan, if the owner's yes counts: { known, contract, plan }
async function agreed(at, id) {
  const known = await approvals(at), o = known.objectives.find(x => x.id === id);
  if (!o) throw new WzError(EXIT.wrongUse, 'NO_OBJECTIVE', `There is no objective "${id}" on ${at.target.branch}`, objectives.contractFile(id));
  if (!o.approved) throw refused('OBJECTIVE_NOT_APPROVED', `The contract of ${id} does not count: ${o.why.join('; ')}`, 'wz objective --status');
  return { known, contract: o.contract, plan: o.plan };
}

// --- Moving it ---

const note = ({ profile: { project } }, id, { kind, before, commit, package: name = null, end: _, at: __, key: ___, ...more }, phase, exitCode = phase === 'result' ? EXIT.done : null) =>
  journal.append({ project, objective: id }, { action: MOVE, key: `${kind}@${commit}`, phase, package: name, commit, result: { kind, before, ...more }, exitCode });

// The branch goes from `before` to `commit`, or stays if it stands elsewhere by now.
async function move(at, id, step) {
  const { stdout: place } = await git(['for-each-ref', '--format=%(worktreepath)', refOf(id)], { cwd: at.root });
  if (place) throw refused('BRANCH_OPEN', `${objectives.branchOf(id)} is open in ${place}, so wz cannot move it`, 'Switch that folder to another branch');
  await note(at, id, step, 'intent');
  try { await git(['update-ref', '-m', `wz: ${step.kind}`, refOf(id), step.commit, step.before ?? '0'.repeat(step.commit.length)], { cwd: at.root }); } catch (e) {
    const now = await look(at, id);
    if (now.head === step.commit) throw e;
    await note(at, id, step, 'result', EXIT.refused);
    throw now.foreign ? changedBySomebody(now) : e;
  }
  await note(at, id, step, 'result');
}

// The fast checks of everything that the objective changed, in a clean copy: { failed, warnings }. The journal keeps the answer for this commit.
async function test(at, id, commit) {
  const { root, profile, target } = at, { paths } = await changes(root, target, commit), checks = select(profile, paths).filter(c => c.stage === 'fast');
  return journal.around({ project: profile.project, objective: id }, { action: 'check', key: TESTED + commit, commit }, async () => {
    const { results, warnings } = await inCleanCopy(at, commit, checks, async () => {}), failed = results.filter(r => r.result === 'failed').map(({ check, message, log }) => ({ check, message, log }));
    if (!checks.length && paths.length) warnings.push({ code: 'NO_CHECK', message: `No fast check matches what ${id} changed, so nothing shows whether its packages work together` });
    // A check that could not run says nothing about the package.
    if (!failed.length && results.some(r => r.result === 'not_run')) { const { errors, exitCode } = outcome(results); throw new WzError(exitCode, errors[0].code, `The packages of ${id} could not be tried together: ${errors[0].message}`, errors[0].hint, { errors }); }
    return { failed, warnings, entry: { failed: failed.map(f => f.check), of: checks.length } };
  });
}
const saidOf = failed => failed.map(f => `${f.check} ${f.message}`).join('; ');

// The branch starts at the target branch, where the approved contract lies. One that is there already is only looked at.
async function start(at, id) {
  controllerOnly();
  const { root, target } = at, now = await look(at, id);
  if (now.foreign) throw changedBySomebody(now);
  if (now.started) return now;
  const { known } = await agreed(at, id), far = [...known.heads.keys()].find(r => /^refs\/remotes\/[^/]+\/(.+)$/.exec(r)?.[1] === objectives.branchOf(id));
  if (far) throw refused('OBJECTIVE_ELSEWHERE', `${id} was started on another device: ${far}`, 'Go on there');
  if ((await git(['symbolic-ref', '--quiet', refOf(id)], { cwd: root, accept: [0, 1] })).stdout) throw refused('OBJECTIVE_CHANGED', `${objectives.branchOf(id)} leads to another branch`, 'Take it away');
  await move(at, id, { kind: 'start', before: null, commit: target.commit });
  return look(at, id);
}

// Merges a package after its final check and its review, then runs the fast checks on the result.
// { state: "in", commit } · { state: "out", failed, … }: taken out again by a new commit · { state: "conflict", files }: nothing moved
async function integrate(at, id, name, wanted) {
  const { root, target } = at, { now, warnings } = await settled(at, id), { contract, known, plan } = await agreed(at, id);
  const p = known.packages.find(x => x.package === name && x.objective === id), there = now.packages.get(name), no = (code, message, hint, more) => refused(code, `${name} is not merged into ${objectives.branchOf(id)}: ${message}`, hint, more);
  if (!p) throw new WzError(EXIT.wrongUse, 'NO_PACKAGE', `The plan of ${id} has no package ${name}`);
  if (!p.approved) throw no('PACKAGE_NOT_APPROVED', p.why.join('; '));
  const commit = (await git(['rev-parse', '--verify', '--quiet', '--end-of-options', `${wanted}^{commit}`], { cwd: root, accept: [0, 1, 128] })).stdout;
  if (!commit) throw new WzError(EXIT.wrongUse, 'NO_COMMIT', `There is no commit ${wanted}`);
  if (there?.state === 'in') { if (there.tip === commit) return { state: 'in', commit: there.merge, warnings }; throw no('ALREADY_INTEGRATED', `it is there with ${short(there.tip)}`); }
  const waits = p.value.needs.filter(n => planCheck.packagesOf(plan).some(x => x.id === n) && now.packages.get(n)?.state !== 'in');
  if (waits.length) throw no('NEED_NOT_INTEGRATED', `it needs ${waits.join(', ')}`);
  // Git takes the old work for known. Without the commit that takes the removal back, a merge would bring only what is new.
  if (there && !await isPart(root, there.removal, commit)) throw no('STARTS_BEFORE_REMOVAL', `it was taken out by ${short(there.removal)}, and ${short(commit)} does not begin after that`, 'The repair begins where wz says');

  const begun = conflictOf(now, name) && now.entries.findLast(e => e.action === BEGIN && e.package === name)?.commit, own = begun && await contains(root, commit, begun) ? begun : null;
  const { paths } = own ? { paths: list((await git(['diff', '--name-only', '-z', '--no-renames', '--no-ext-diff', own, commit, '--'], { cwd: root })).stdout) } : await changes(root, { commit: now.head, branch: objectives.branchOf(id) }, commit);
  const gate = await status({ ...at, commit, branch: null, claims: [{ package: name }], against: { commit: now.head, branch: objectives.branchOf(id) }, planned: new Map([[name, p.value]]) });
  if (!gate.data.ready) throw no('NOT_READY', `the final check of ${short(commit)} has not passed: ${gate.errors.map(e => e.message).join('; ')}`, 'wz check --final', { errors: gate.errors });
  // The class and the difference are those of what the package itself changed.
  const level = own ? classify(at.profile, paths).class : gate.data.class.class, seen = await review.whole({ ...at, commit }, name, { base: own ?? gate.data.base, class: { class: level } });
  if (seen?.verdict !== 'pass') throw no(seen ? 'REVIEW_FAILED' : 'REVIEW_MISSING', seen ? `the review of ${short(commit)} says ${seen.verdict}` : `nobody has reviewed ${short(commit)}`, 'wz review');
  const strange = notOf(paths, p.value), over = planCheck.outside(planCheck.widened(contract.mandate, known.grants.get(id), p.value, at.profile), { touches: paths, class: level }, at.profile);
  if (strange.length) throw no('OUTSIDE_PACKAGE', `these files do not belong to it: ${strange.join(', ')}`);
  if (over.length) throw no('OUTSIDE_MANDATE', over.join('; '));
  const { reasons, record } = seen.security;
  if (reasons.length && record?.verdict !== 'pass') throw no(record ? 'SECURITY_FAILED' : 'SECURITY_MISSING', record ? `the security pass of ${short(commit)} says ${record.verdict}` : `${short(commit)} needs a security pass, and there is none that counts: ${reasons.map(r => r.rule).join(', ')}`, 'wz review');

  let merged = await join(at, now.head, commit);
  if (merged.files.length) return { state: 'conflict', files: merged.files, warnings };
  const head = await recorded(at, id, now, { pack: p.value, contract, known, commit, base: own ?? now.head, paths, seen, no });
  if (head !== now.head) merged = await join(at, head, commit);
  const made = await commitOf(root, merged.tree, [head, commit], `Merge ${name} into ${id}\n\nAfter the final check and the review of ${commit}`);
  await move(at, id, { kind: 'integrate', before: head, commit: made, package: name, tip: commit, target: target.commit });
  const end = await tried(at, id, { package: name, commit: made });
  return { ...end, warnings: [...warnings, ...end.warnings] };
}

// What a package leaves needs a record that somebody allowed (section 3.10; R4-40). Returns the head after new records were stored: they get a commit of their own
// before the merge, so they stay if the package is taken out and comes back. Without such a record it refuses, and nothing moves.
async function recorded(at, id, now, { pack, contract, known, commit, base, paths, seen, no }) {
  const { root, profile: { project } } = at, { id: name } = pack, { decisions } = known;
  const [told, list, decided, before] = await Promise.all([deviations.said(root, base, commit, name), deviations.at(root, now.head, id), register.at(root, now.head, register.settledBy(cards.all(project, decisions))), objectives.atCommit(root, now.head, objectives.branchOf(id))]);
  const needs = [...(seen.deviations ?? []), ...deviations.seen(pack, paths, before.files, decided)], found = deviations.weigh({ project, id, name, contract, decided, needs, told, list, decisions, blocks: { blocks: [name], costOfWaiting: `${name} waits, and what needs it` } });
  if (found.faults.length || found.missing.length) throw no('DEVIATION_UNRECORDED', [...found.faults, ...found.missing.map(d => `it leaves ${deviations.label(d)}, and no record says so (${d.what})`)].join('; '), `A commit message with "${deviations.HOW}", and below it "Why:" and "Effect:"`);
  if (found.refused.length) throw no('DEVIATION_REFUSED', found.refused.map(d => `you refused that it leaves ${deviations.label(d)}${d.words ? `: ${d.words}` : ''}`).join('; '), `Take it back, and say so in a commit message: "${deviations.BACK}"`, { data: { leave: found.refused.some(d => d.option === 'stop') } });
  if (found.cards.length) throw no('DEVIATION_WAITS', `it leaves ${found.cards.map(c => deviations.label(c.deviation)).join(' and ')}, and only you can allow that`, 'wz objective --cards', { data: { cards: found.cards.map(c => c.card) } });
  return found.records.length ? store(at, id, now, 'deviations', deviations.fileOf(id), { schemaVersion: 1, objective: id, deviations: deviations.added(list, found.records, id) }, deviations.parse, `Deviations of ${name}: ${found.records.length}`) : now.head;
}

// The fast checks after an integration. A failure takes the package out again.
async function tried(at, id, { package: name, commit }) {
  const { failed, warnings } = await test(at, id, commit);
  if (!failed.length) return { state: 'in', commit, warnings };
  const { tree } = await undo(at, commit, commit), removal = await commitOf(at.root, tree, [commit], removalText(name, id, commit, saidOf(failed)));
  await move(at, id, { kind: 'take-out', before: commit, commit: removal, package: name, why: saidOf(failed), failed: failed.map(f => f.check) });
  return { state: 'out', commit: removal, failed, warnings };
}
const removalText = (name, id, merge, why) => `Take ${name} out of ${id}\n\nThis reverts commit ${merge}.\n\nBecause: ${why.replace(/\s+/g, ' ')}`;

// A wz that was ended between an integration and its checks left an open question. It is answered before anything else begins.
async function settled(at, id) {
  const now = await ready(at, id);
  if (!now.untested) return { now, warnings: [] };
  const { state, warnings } = await tried(at, id, now.untested);
  return { now: await look(at, id), warnings: [...warnings, ...(state === 'out' ? [{ code: 'TAKEN_OUT', message: `${now.untested.package} failed together with the others and was taken out again` }] : [])] };
}

// Takes out a package that is in, for example because a later check shows that it was wrong. With it go those that need it, those whose changes
// stand on its lines, and as long as the fast checks fail, the newest of the later ones. Nothing moves before a state is found that works.
// { taken: [names, the first taken out first], commit, warnings }
async function takeOut(at, id, name, why) {
  const { root } = at, { now, warnings } = await settled(at, id), known = await approvals(at), inside = now.moves.filter(m => m.kind === 'integrate' && now.packages.get(m.package)?.merge === m.commit && now.packages.get(m.package).state === 'in').map(m => m.package).reverse();
  if (!inside.includes(name)) throw new WzError(EXIT.wrongUse, 'NOT_INTEGRATED', `${name} is not on ${objectives.branchOf(id)}`);
  const needs = new Map(known.packages.filter(p => p.objective === id).map(p => [p.package, p.value.needs])), out = new Set([name]), later = inside.slice(0, inside.indexOf(name));
  for (;;) {
    for (let size = 0; size !== out.size;) { size = out.size; for (const n of later) if (needs.get(n)?.some(x => out.has(x))) out.add(n); }
    const { steps, files, at: stuck } = await removals(at, id, now, inside.filter(n => out.has(n)), name, why), rest = later.filter(n => !out.has(n));
    if (files) {
      const touched = await Promise.all(rest.map(async n => (await filesOf(root, now.packages.get(n).merge)).some(f => files.includes(f)))), next = rest[touched.indexOf(true)];
      if (!next) throw refused('REMOVAL_CONFLICT', `${stuck} cannot be taken out of ${id}: ${files.join(', ')} changed since, and by no package that could go too`, 'A person decides', { data: { files } });
      out.add(next);
      continue;
    }
    const { failed, warnings: more } = await test(at, id, steps.at(-1).commit);
    if (failed.length) {
      if (!rest.length) throw new WzError(EXIT.problems, 'OBJECTIVE_BROKEN', `Without ${[...out].join(', ')} the fast checks of ${id} fail too: ${saidOf(failed)}. Nothing was taken out`, failed[0].log && `Output: ${failed[0].log}`);
      out.add(rest[0]);
      continue;
    }
    for (const s of steps) await move(at, id, s);
    return { taken: steps.map(s => s.package), commit: steps.at(-1).commit, warnings: [...warnings, ...more] };
  }
}
const filesOf = async (root, commit) => list((await git(['diff', '--name-only', '-z', '--no-renames', '--no-ext-diff', `${commit}^1`, commit, '--'], { cwd: root })).stdout);

// One commit for each package, the newest first: { steps } or { files, at }: this one could not be taken out alone.
async function removals(at, id, now, names, cause, why) {
  const steps = [];
  for (const name of names) {
    const { merge } = now.packages.get(name), before = steps.at(-1)?.commit ?? now.head, { tree, files } = await undo(at, before, merge), reason = name === cause ? why : `it stands on ${cause}, which was taken out: ${why}`;
    if (files.length) return { files, at: name };
    steps.push({ kind: 'take-out', before, commit: await commitOf(at.root, tree, [before], removalText(name, id, merge, reason)), package: name, why: reason });
  }
  return { steps };
}

// --- The target branch ---

// How far the branch is behind the target branch: { behind, since, due }. It is due after a day.
async function freshness({ root, target }, now) {
  const behind = +(await git(['rev-list', '--count', `${now.head}..${target.commit}`, '--'], { cwd: root })).stdout, since = now.moves.findLast(m => ['start', 'refresh'].includes(m.kind) || (m.kind === 'integrate' && conflictOf(now, m.package)))?.at ?? null;
  const age = Date.now() - Date.parse(since);
  return { behind, since, due: behind > 0 && !(age >= 0 && age < DAY) };
}
const conflictOf = (now, name) => now.entries.findLast(e => e.action === CONFLICT && e.package === name)?.result ?? null;

// Merges the target branch in. The checks run before the branch moves: taking such a merge back would later take the work of others out of the
// target branch. { state: "fresh" or "merged", commit } · { state: "conflict", package, files, failed, faults }: a package has to solve it
async function refresh(at, id) {
  const { root, target } = at, { now, warnings } = await settled(at, id), agreement = await agreed(at, id);
  if (await isPart(root, target.commit, now.head)) return { state: 'fresh', commit: now.head, warnings };
  // It waits as long as its package stands in the plan. One that the check refused, or that a later plan left out, is looked at again.
  const waiting = now.entries.findLast(e => e.action === CONFLICT);
  if (waiting && now.packages.get(waiting.package)?.state !== 'in' && agreement.plan && planCheck.packagesOf(agreement.plan).some(p => p.id === waiting.package)) return { state: 'conflict', ...waiting.result, warnings };
  const { tree, files } = await join(at, now.head, target.commit);
  if (files.length) return { ...await solve(at, id, now, agreement, { files, failed: [] }), warnings };
  const commit = await commitOf(root, tree, [now.head, target.commit], `Merge ${target.branch} into ${id}`), { failed, warnings: more } = await test(at, id, commit);
  warnings.push(...more);
  if (!failed.length) { await move(at, id, { kind: 'refresh', before: now.head, commit, target: target.commit }); return { state: 'merged', commit, warnings }; }
  // If the target branch alone fails too, no package of this objective can repair that.
  const names = failed.map(f => f.check), alone = await inCleanCopy(at, target.commit, at.profile.checks.filter(c => names.includes(c.id)), async () => {});
  const theirs = alone.results.filter(r => r.result === 'failed').map(r => r.check);
  if (theirs.length) throw new WzError(EXIT.problems, 'TARGET_BROKEN', `${target.branch} fails by itself: ${theirs.join(', ')}. It was not merged into ${id}`, 'Repair it there first');
  const { paths } = await changes(root, target, now.head), checks = at.profile.checks.filter(c => names.includes(c.id));
  return { ...await solve(at, id, now, agreement, { files: paths.filter(f => f !== objectives.planFile(id) && checks.some(c => c.when.some(w => matches(w, f)))), failed }), warnings };
}

// A package is finished only if a check proves every criterion of it. So a package that wz makes itself gets, where no check fits, the first one that
// proves the other packages of its milestone. Without any there is a fault: such a package could never be finished.
const provenBy = (profile, place) => place.packages.flatMap(p => p.acceptance.map(a => a.proof)).find(p => profile.checks.some(c => p === `check:${c.id}`)) ?? null;
const UNPROVABLE = [{ path: 'milestones', message: 'no check proves anything in this milestone, so a package for it could never be finished' }];

// A conflict becomes a package at the front of the present milestone.
async function solve(at, id, now, { known, contract, plan }, { files, failed }) {
  const { profile, target } = at, name = `${id}-fresh-${now.entries.filter(e => e.action === CONFLICT).length + 1}`, checks = profile.checks.filter(c => c.stage === 'fast' && files.some(f => c.when.some(w => matches(w, f))));
  const next = structuredClone(plan ?? null), place = next && (next.milestones.find(m => m.packages.some(p => now.packages.get(p.id)?.state !== 'in')) ?? next.milestones.findLast(m => m.packages.length)), proof = place && provenBy(profile, place);
  const pack = {
    id: name, title: `Bring the changes of ${target.branch} into ${id}`, component: (profile.components.find(c => files.some(f => f.startsWith(`${c.path}/`))) ?? profile.components.find(c => c.path === '.') ?? profile.components[0]).id, goal: `${id} goes on from the present state of ${target.branch}`,
    acceptance: checks.length ? checks.map(c => ({ id: `fresh-${c.id}`, statement: `"${c.id}" passes with the changes of both sides`, proof: `check:${c.id}` })) : [{ id: 'fresh', statement: 'The files hold the changes of both sides', proof }],
    exclusions: ['Anything beyond joining both sides'], source: null, needs: [], touches: files, environment: [], size: 'S', priority: 100, class: classify(profile, files).class, waitsFor: null,
  };
  const why = failed.length ? `together they fail: ${saidOf(failed)}` : `both sides changed ${files.join(', ')}`;
  let faults = [{ path: 'milestones', message: 'there is no plan that could take the package' }];
  if (place && !checks.length && !proof) faults = UNPROVABLE;
  else if (place) { place.packages.unshift(pack); next.revision++; next.changes.push({ revision: next.revision, at: new Date().toISOString(), what: `${name} added`, why }); faults = faultsOf(at, id, next, { known, contract }, await interfacesAt(at, id, now)); }
  if (!faults.length) await commitPlan(at, id, now, next, `${name} added: ${why}`);
  // The names of the checks are enough here; the output stays in the logs of this device.
  const result = { package: name, files, failed, faults, target: target.commit };
  await journal.append({ project: profile.project, objective: id }, { action: CONFLICT, key: `${name}@${target.commit}`, phase: 'note', package: name, commit: target.commit, result, exitCode: EXIT.done });
  return { state: 'conflict', ...result };
}

// --- The plan ---

const interfacesAt = async ({ root }, id, now) => objectives.interfacesIn(await objectives.atCommit(root, now.head, objectives.branchOf(id)));
const faultsOf = ({ profile }, id, plan, { known, contract }, interfaces) => planCheck.check(plan, contract, { profile, interfaces, grants: known.grants.get(id), elsewhere: planCheck.elsewhere(known, id) });

async function commitPlan(at, id, now, plan, message) {
  const { root } = at, file = objectives.planFile(id), { stdout: blob } = await git(['hash-object', '-w', '--stdin'], { cwd: root, input: `${JSON.stringify(plan, null, 2)}\n` });
  await move(at, id, { kind: 'plan', before: now.head, commit: await commitOf(root, await withFile(root, `${now.head}^{tree}`, file.split('/'), blob), [now.head], `Plan of ${id}, revision ${plan.revision}\n\n${message}`), revision: plan.revision });
}
// The tree with one file changed, folder by folder, so that no index and no worktree is needed.
async function withFile(root, tree, [name, ...rest], blob) {
  const lines = tree ? list((await git(['ls-tree', '-z', tree], { cwd: root })).stdout) : [], nameOf = l => l.slice(l.indexOf('\t') + 1), old = lines.find(l => nameOf(l) === name);
  const entry = rest.length ? `040000 tree ${await withFile(root, old?.startsWith('040000') ? old.split(/[ \t]/)[2] : null, rest, blob)}\t${name}` : `100644 blob ${blob}\t${name}`;
  return (await git(['mktree', '-z'], { cwd: root, input: [...lines.filter(l => l !== old), entry].map(l => `${l}\0`).join('') })).stdout;
}

// Stores the register of assumptions (section 3.14). It grants nothing, so nothing is asked.
async function saveAssumptions(at, id, list) {
  const { now } = await settled(at, id);
  await store(at, id, now, 'assumptions', assumptions.fileOf(id), { schemaVersion: 1, objective: id, assumptions: list }, assumptions.parse, `Assumptions of ${id}: ${list.length}`);
}
// One file of the objective in a commit of its own. Returns the commit.
async function store({ root, ...at }, id, now, kind, file, value, parse, message) {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  parse(text, file, id);
  const { stdout: blob } = await git(['hash-object', '-w', '--stdin'], { cwd: root, input: text }), commit = await commitOf(root, await withFile(root, `${now.head}^{tree}`, file.split('/'), blob), [now.head], message);
  await move({ root, ...at }, id, { kind, before: now.head, commit });
  return commit;
}

// Stores the next revision of the plan. Only the controller does, and only a plan that the check accepts: { commit } or { faults }
async function savePlan(at, id, plan, message) {
  const { now } = await settled(at, id), agreement = await agreed(at, id), next = objectives.parsePlan(JSON.stringify(plan), `the new plan of ${id}`, id);
  if (next.revision !== (agreement.plan?.revision ?? 0) + 1) throw refused('PLAN_OUTDATED', `The plan of ${id} is at revision ${agreement.plan?.revision ?? 0} by now, so revision ${next.revision} does not follow it`, 'Begin from the present plan');
  const faults = faultsOf(at, id, next, agreement, await interfacesAt(at, id, now));
  if (faults.length) return { faults };
  await commitPlan(at, id, now, next, message);
  return { commit: (await look(at, id)).head };
}

// Puts a package that wz makes itself at the front of a milestone: { package, faults }. With faults nothing was stored. It may change its own `touches`
// and what the packages of the milestone may. A criterion that no check proves by itself (`proof: null`) is looked at again by the next accept session.
async function addFirst(at, id, milestone, { title, goal, acceptance, touches }, why) {
  const { profile } = at, { now } = await settled(at, id), { known, contract, plan } = await agreed(at, id), next = structuredClone(plan), place = next.milestones.find(m => m.id === milestone), used = new Set(known.packages.map(p => p.package));
  let n = 1;
  while (used.has(`${id}-${milestone}-fix-${n}`)) n++;
  const name = `${id}-${milestone}-fix-${n}`, paths = [...new Set([...place.packages.flatMap(p => p.touches), ...touches])], order = ['ordinary', 'careful', 'protected'];
  const highest = place.packages.map(p => p.class).sort((a, b) => order.indexOf(b) - order.indexOf(a))[0] ?? 'ordinary';
  const proof = provenBy(profile, place), criteria = acceptance.map(a => ({ ...a, proof: a.proof ?? proof }));
  if (criteria.some(a => !a.proof)) return { package: name, faults: UNPROVABLE };
  place.packages.unshift({ id: name, title, component: place.packages[0].component, goal, acceptance: criteria, exclusions: ['Anything else'], source: null, needs: [], touches: paths, environment: [...new Set(place.packages.flatMap(p => p.environment))], size: 'M', priority: 100, class: highest, waitsFor: null });
  next.revision++; next.changes.push({ revision: next.revision, at: new Date().toISOString(), what: `${name} added`, why });
  const faults = faultsOf(at, id, next, { known, contract }, await interfacesAt(at, id, now));
  if (!faults.length) await commitPlan(at, id, now, next, `${name} added: ${why}`);
  return { package: name, faults };
}

// --- The branch of a milestone ---

// Its first free name. A returned milestone gets another one, because a branch that was offered never moves.
async function free(at, id, milestone) {
  const name = `wz/milestone/${id}-${milestone}`, { stdout } = await git(['for-each-ref', '--format=%(refname)', 'refs/heads/wz/milestone', 'refs/remotes'], { cwd: at.root }), there = new Set(stdout.split('\n').map(r => r.replace(/^refs\/(heads|remotes\/[^/]+)\//, '')));
  if (!there.has(name)) return name;
  let n = 2;
  while (there.has(`${name}-${n}`)) n++;
  return `${name}-${n}`;
}
// Git refuses if somebody made it in the meantime.
async function fix(at, name, commit) {
  controllerOnly();
  await git(['update-ref', '-m', 'wz: milestone', `refs/heads/${name}`, commit, '0'.repeat(commit.length)], { cwd: at.root });
}

// --- Where a package begins ---

// { commit, files, why }. `files` hold marks of a conflict that the session has to solve.
//   new                        the branch as it is, so what the package needs is there
//   taken out                  its own work, joined with the branch, and the removal taken back
//   from a conflict            the target branch joined with the branch
//   `tip`: did not fit         its own work, joined with the branch, also for another reason (`because`)
async function beginning(at, id, name, tip = null, because = null) {
  const { root, profile, target } = at, { now } = await settled(at, id), known = now.packages.get(name), conflict = conflictOf(now, name);
  if (known?.state === 'in') throw refused('ALREADY_INTEGRATED', `${name} is on ${objectives.branchOf(id)} with ${short(known.tip)}`);
  const make = async ({ tree, files }, parents, message, why) => {
    const commit = await commitOf(root, tree, parents, message);
    await journal.append({ project: profile.project, objective: id }, { action: BEGIN, key: `${name}@${commit}`, phase: 'note', package: name, commit, result: { files, why }, exitCode: EXIT.done });
    return { commit, files, why };
  };
  if (known) return make(await undo(at, now.head, known.removal), [known.tip, now.head], `Begin the repair of ${name}\n\nThis reverts commit ${known.removal}.`, known.why);
  if (tip) return make(await join(at, tip, now.head), [tip, now.head], `Merge ${id} into ${name}`, because ?? 'it did not fit to the present state');
  if (conflict) return make(await join(at, now.head, target.commit), [now.head, target.commit], `Merge ${target.branch} into ${name}`, conflict.failed.length ? saidOf(conflict.failed) : `both sides changed ${conflict.files.join(', ')}`);
  return { commit: now.head, files: [], why: null };
}

// Where the own work of a package begins that solves a conflict with the target branch, or null: what came from there is not its work.
const ownBase = (now, name) => conflictOf(now, name) && (now.entries.findLast(e => e.action === BEGIN && e.package === name)?.commit ?? null);

// The faults that this plan would have on the branch as it is, and what the owner would have to allow: { faults, wanted }. If everything that is wrong is outside
// the mandate, `faults` is empty and `wanted` says what is missing.
async function tryPlan(at, id, plan) {
  const now = await look(at, id), { known, contract } = await agreed(at, id), grants = known.grants.get(id), wanted = planCheck.wanted(plan, contract, { profile: at.profile, grants });
  return { wanted, faults: planCheck.check(plan, contract, { profile: at.profile, interfaces: await interfacesAt(at, id, now), grants: wanted?.all ?? grants, elsewhere: planCheck.elsewhere(known, id) }) };
}

module.exports = { agreed, addFirst, saveAssumptions, free, fix, provenBy, look, start, integrate, takeOut, freshness, refresh, savePlan, tryPlan, beginning, ownBase };
