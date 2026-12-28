'use strict';
// The state of a project (Spec 01, section 5.13), worked out each time from Git, evidence, claims, recovery records, the journal and
// handoffs. Nothing here writes. A report never makes a package finished; only evidence for the present files does.
const fs = require('fs'), path = require('path');
const { createHash } = require('crypto');
const { WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { readFiles } = require('./files.js');
const { areRunning } = require('./running.js');
const { matches, roots } = require('./paths.js');
const { allClaims } = require('./claim.js');
const accepted = require('./accepted.js');
const evidence = require('./evidence.js');
const { lastKnown } = require('./git-settings.js');
const history = require('./history.js');
const journal = require('./journal.js');
const { MOVE, BEGIN } = require('./objectives.js');
const { CHECK } = require('./packages.js');
const schemaCheck = require('./schema-check.js');

const NEWEST = 3; // So many proofs of a package are compared with the present files, and as many later final checks of other packages.
const REPEAT = 'repeat@'; // Begins the key of the journal entry of a claim that only repeats checks: it says nothing about who works where.
const LOCAL = 'refs/heads/', short = commit => commit.slice(0, 12);
const REVERT = /^This reverts commit ([0-9a-f]{40,64})/gm; // The words of Git itself, the same in every language.
const names = place => { try { return fs.readdirSync(place); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };

// The recovery records in the order in which they were written.
async function recoveryRecords(project) {
  const place = home('records', 'recovery', project), files = names(place).filter(f => f.endsWith('.json')).sort().map(f => path.join(place, f));
  return (await readFiles(files)).map((data, i) => schemaCheck.parse('recovery', data.toString('utf8'), files[i]));
}

// Packages whose handoff says that they are finished (Spec 02, section 3.4).
const finishedHandoffs = project => new Map(names(home('records', 'handoff', project)).filter(f => f.endsWith('.md'))
  .map(f => [f.slice(0, -'.md'.length), home('records', 'handoff', project, f)])
  .filter(([, file]) => /^\W*state\W+finished\b/im.test(fs.readFileSync(file, 'utf8'))));

async function stored(project) {
  const read = async work => { try { return await work(project); } catch (e) { if (e instanceof WzError && e.code !== 'UNKNOWN_VERSION') throw Object.assign(history.unread([e.message]), e.severe && { severe: true }); throw e; } };
  const [claims, records, all, journals] = await Promise.all([allClaims, recoveryRecords, evidence.readAll, journal.readAll].map(read));
  return { claims, records, evidence: all, journals, handoffs: finishedHandoffs(project) };
}

// The holdings of packages, the oldest first: { package, claimId, branch, start, target, release: { commit, target } or null, claim or null }
function holdings({ journals, claims, records }) {
  const place = new Map(), seen = new Map(), all = new Map(), repeats = new Set();
  records.forEach((r, i) => { place.set(r.claimId, i); if (!seen.has(r.claimId)) seen.set(r.claimId, r); });
  // If wz ended between the claim and the entry about it, the recovery record tells where it began.
  const holding = (claimId, name, branch) => {
    const r = seen.get(claimId);
    if (!all.has(claimId)) all.set(claimId, { package: name, claimId, branch, start: r?.commit ?? null, target: r?.target ?? null, release: null, claim: null });
    return all.get(claimId);
  };
  for (const j of journals) if (j.claimId) for (const e of j.entries) {
    if (e.key.startsWith(REPEAT)) repeats.add(j.claimId);
    if (e.phase !== 'result' || e.exitCode !== 0 || !e.result?.branch) continue;
    if (e.action === 'claim') Object.assign(holding(j.claimId, j.package, e.result.branch), { start: e.commit, target: e.result.target });
    if (e.action === 'release') holding(j.claimId, j.package, e.result.branch).release = { commit: e.commit, target: e.result.target };
  }
  for (const c of claims) if (!repeats.has(c.claimId)) holding(c.claimId, c.package, c.branch).claim = c;
  const rank = h => place.get(h.claimId) ?? (h.claim ? records.length : -1);
  return [...all.values()].sort((a, b) => rank(a) - rank(b));
}

// What the clean copies showed. `at`: commit → check → { passed, failed }. `own`: commit → package → its checks there
function results(records) {
  const at = new Map(), own = new Map(), inside = (map, key, empty) => { if (!map.has(key)) map.set(key, empty()); return map.get(key); };
  for (const r of records) if (r.ranIn === 'clean_copy') {
    inside(inside(at, r.commit, () => new Map()), r.check, () => ({}))[r.result] = true;
    inside(inside(own, r.commit, () => new Map()), r.package, () => new Set()).add(r.check);
  }
  return { at, own };
}

const keyOf = (kind, ...more) => `${kind}-${createHash('sha256').update(JSON.stringify(more)).digest('hex').slice(0, 8)}`;

// Everything about the project at one moment.
//   at: { root, profile, target, commit, branch }    claiming: the package that a session wants on the present branch
//   holder: the claim of the session that asks, so it lives
//   planned: packages of approved objectives, which have no file of their own: id → the package as its plan has it
// → { packages: Map, differences, heads, worktrees, journals, living, early, judge, given, arrived }
//   given: what the owner decided    arrived: which of it is on the target branch, see core/accepted.js
async function rebuild(at, { claiming = null, holder = null, planned = at.planned ?? new Map() } = {}) {
  const { root, profile, target, commit: HEAD } = at, project = profile.project, reading = stored(project);
  const [from, heads, merged, folders, inTarget, inHead] = await Promise.all([reading, history.heads(root), history.merged(root, target.commit), reading.then(r => history.worktrees(root, lastKnown(r.journals))), history.packageNames(root, target.commit), history.packageNames(root, HEAD)]);
  const held = holdings(from), living = new Map(held.filter(h => h.claim).map(h => [h.package, h]));
  const headOf = branch => heads.get(LOCAL + branch) ?? null;
  const answers = new Map(), adopted = [];
  for (const j of from.journals) for (const e of j.entries) if (e.action === 'answer') answers.set(e.key, { ...e.result, package: e.package, commit: e.commit });
  const branches = [...answers.values()].filter(a => a.kind === 'branch_without_claim' && a.commit && a.answer !== 'owner');
  for (const a of answers.values()) if (a.answer === 'adopt' && a.kind === 'unexplained_commit' && a.commit && a.package) adopted.push(a);
  // An accepted change that arrived as one commit belongs to its package, so nobody has to explain that commit (R2-25).
  const given = await accepted.answers(project), arrived = await accepted.recognise(at, given, lastKnown(from.journals));
  for (const l of arrived.landed) if (l.how === 'squashed') adopted.push({ package: l.package, commit: l.as });
  const early = !from.records.length && !from.evidence.length && !held.some(h => !h.claim);

  // The past: everything that was there at the first recovery, but not the branch that was claimed then.
  const [first] = from.records;
  const ofFirst = ref => ref === LOCAL + first.branch || ref.replace(/^refs\/remotes\/[^/]+\//, '') === first.branch;
  const past = first ? history.unique([first.target, ...Object.entries(first.heads).filter(([ref]) => !ofFirst(ref)).map(([, c]) => c)]) : early ? [...new Set(heads.values())] : [];
  const needed = history.unique([...from.evidence.map(r => r.commit), ...held.map(h => h.release?.commit), ...[...adopted, ...branches].map(a => a.commit)]);
  const tips = history.unique([...heads.values(), ...folders.map(w => w.head), HEAD, target.commit]);
  const ids = history.unique([...inTarget, ...inHead, ...held.map(h => h.package), ...from.evidence.map(r => r.package), ...from.handoffs.keys(), ...[...adopted, ...branches].map(a => a.package), ...planned.keys(), claiming]);
  let [log, tree, fileAt] = await Promise.all([
    history.commits(root, [...tips, ...needed], past),
    history.trees(root, history.unique([...tips, ...needed])),
    history.packageFiles(root, [...[target.commit, HEAD].flatMap(c => ids.map(id => [c, id])), ...held.filter(h => headOf(h.branch)).map(h => [headOf(h.branch), h.package])]),
  ]);
  // Evidence from before the first recovery: its commits lie in the past, so the whole history is needed once more.
  if (past.length && !early && from.evidence.some(r => !r.repeated && tree.has(r.commit) && !log.has(r.commit))) log = await history.commits(root, [...tips, ...needed], []);
  const isAncestor = history.order(log), exists = c => log.has(c) || tree.has(c), treeOf = c => log.get(c)?.tree ?? tree.get(c);
  const before = (a, b) => a === b || (log.has(a) ? isAncestor(a, b) === true : exists(a));
  const pastHere = past.filter(p => log.has(p)), inPast = c => !log.has(c) || (first !== undefined && pastHere.some(p => isAncestor(c, p)));

  // The first-parent line from a commit down to where the work began.
  function line(head, ...stops) {
    const found = [];
    for (let c = head; c && log.has(c) && !stops.some(s => s && isAncestor(c, s)); c = log.get(c).parents[0]) found.push(c);
    return found;
  }
  const all = new Map(ids.map(id => [id, { id, commits: new Set(), own: [], last: held.filter(h => h.package === id).at(-1) ?? null, living: living.get(id) ?? null }]));
  const isMerge = c => c.parents.length > 1, workMerges = [...log.values()].filter(isMerge), lines = new Set();
  for (const r of from.evidence) {
    const p = all.get(r.package), way = `${r.package} ${r.commit} ${r.profileCommit} ${r.repeated} ${r.ranIn}`;
    if (lines.has(way)) continue;
    lines.add(way);
    if (r.ranIn === 'clean_copy' && !p.own.includes(r.commit)) p.own.push(r.commit);
    if (!r.repeated) for (const c of line(r.commit, r.profileCommit)) p.commits.add(c);
  }
  for (const h of held) {
    const p = all.get(h.package), start = h.claimId === first?.claimId ? null : h.start, end = h.claim ? { commit: headOf(h.branch), target: target.commit } : h.release;
    if (!end?.commit) continue;
    // If the work is already in the target branch, the target of the time of the claim shows where it began.
    for (const c of line(end.commit, start, before(end.commit, end.target) ? h.target : end.target)) p.commits.add(c);
  }
  for (const a of adopted) all.get(a.package).commits.add(a.commit);
  // The answer about a whole branch speaks for the commits that it had then. What wz itself made for an objective is explained by the journal;
  // the commit where its branch starts is one of the target branch, so nothing is said about that.
  const ofObjectives = new Set(from.journals.filter(j => j.claimId === null).flatMap(j => j.entries).filter(e => e.objective && e.commit && (e.action === BEGIN || (e.action === MOVE && e.result?.kind !== 'start'))).map(e => e.commit));
  const settled = new Set(ofObjectives);
  for (const a of branches) for (const c of line(a.commit, a.target)) (a.answer === 'adopt' ? all.get(a.package).commits : settled).add(c);

  for (const p of all.values()) {
    const file = fileAt(target.commit, p.id) ?? fileAt(HEAD, p.id) ?? (p.last && headOf(p.last.branch) ? fileAt(headOf(p.last.branch), p.id) : null);
    Object.assign(p, { file: file?.value ?? planned.get(p.id) ?? null, blobs: (branch, otherwise = null) => { const at = headOf(branch) ?? otherwise; return { target: fileAt(target.commit, p.id)?.blob ?? null, branch: at ? fileAt(at, p.id)?.blob ?? null : null }; } });
    p.blob = p.last ? p.blobs(p.last.branch) : null;
    p.files = new Set([...p.commits].flatMap(c => log.get(c)?.files ?? []));
    p.owns = f => p.files.has(f) || (p.file?.touches.some(t => matches(t, f)) ?? false);
  }

  // Which commits of the target branch and of claimed branches nobody explains.
  const known = new Set([...all.values()].flatMap(p => [...p.commits])), knownTrees = new Set([...known].map(treeOf));
  const everHeld = new Set(held.map(h => h.branch)), claimedBranches = [...everHeld].filter(b => b !== target.branch && headOf(b)).sort((a, b) => (b === at.branch) - (a === at.branch));
  const candidates = early ? [] : [...log.values()].filter(c => !known.has(c.sha) && !settled.has(c.sha) && !inPast(c.sha));
  const strange = [];
  for (const c of candidates) {
    if (before(c.sha, target.commit)) strange.push({ ...c, branch: null });
    else { const b = claimedBranches.find(x => before(c.sha, headOf(x))); if (b) strange.push({ ...c, branch: b }); }
  }
  const changed = await history.changedMerges(root, strange.filter(c => isMerge(c) && c.files.length).map(c => c.sha), lastKnown(from.journals));
  // What the present branch holds beyond the target, if nobody ever claimed anything there.
  const newHere = !early && at.branch !== null && !everHeld.has(at.branch) && candidates.some(c => before(c.sha, HEAD) && !before(c.sha, target.commit));

  // A commit that was moved to another place keeps its author, time and message. Its content may differ, so it only shows whose work it is.
  const identity = c => `${c.author}\0${c.message}`, owners = new Map(), copies = new Map();
  for (const p of all.values()) for (const c of p.commits) if (log.has(c) && !isMerge(log.get(c))) owners.set(identity(log.get(c)), [...(owners.get(identity(log.get(c))) ?? []), [p, c]]);
  for (const s of strange) if (!isMerge(s)) for (const [p, c] of owners.get(identity(s)) ?? []) { p.commits.add(s.sha); known.add(s.sha); copies.set(s.sha, c); }

  // A proof: every criterion passed in a clean copy at one commit, and nothing failed there.
  // At a commit where a package has evidence of its own, only the checks that ran for it count, so that it does not fall with another one.
  const shown = results(from.evidence), inProfile = new Set(profile.checks.map(c => c.id));
  const passed = (c, check) => { const r = shown.at.get(c)?.get(check); return Boolean(r?.passed && !r.failed); };
  const checksOf = (p, c) => [...shown.own.get(c)?.get(p.id) ?? shown.at.get(c).keys()];
  const failedAt = (p, c) => checksOf(p, c).filter(x => shown.at.get(c).get(x).failed);
  for (const p of all.values()) p.proving = p.file?.acceptance.filter(a => a.proof.startsWith(CHECK)).map(a => a.proof.slice(CHECK.length)) ?? [];
  const complete = (p, c) => p.file !== null && p.proving.length === p.file.acceptance.length && p.proving.every(x => inProfile.has(x) && passed(c, x)) && checksOf(p, c).every(x => passed(c, x));
  const newestFirst = list => [...list].sort((a, b) => (log.get(a)?.index ?? Infinity) - (log.get(b)?.index ?? Infinity));
  const evidenced = newestFirst([...shown.at.keys()].filter(exists));
  const firstFew = (list, fits) => { const found = []; for (const x of list) { if (found.length === NEWEST) break; if (fits(x)) found.push(x); } return found; };

  // Where the whole work of a package ends: its proofs, its release, an adopted commit, and what these became on the target branch.
  const squashes = [];
  for (const p of all.values()) {
    p.gone = p.own.filter(c => !exists(c) && complete(p, c));
    p.own = newestFirst(p.own.filter(exists));
    p.firstHand = p.own.filter(c => complete(p, c));
    p.ends = new Set(history.unique([...p.firstHand, p.last?.release?.commit, ...adopted.filter(a => a.package === p.id).map(a => a.commit)]));
    // As one commit on the target branch: the same files with the same content.
    const ends = [...p.ends].filter(c => exists(c) && !before(c, target.commit));
    for (const c of p.commits) if (p.ends.has(copies.get(c))) p.ends.add(c);
    if (p.files.size) for (const s of strange) if (!s.branch && !isMerge(s) && s.files.length && s.files.every(f => p.files.has(f))) for (const c of ends) squashes.push([p, s, c]);
  }
  const joined = await history.differ(root, squashes.map(([p, s, c]) => [treeOf(c), s.tree, [...p.files]]));
  for (const [p, s, c] of squashes) if (!joined(treeOf(c), s.tree, [...p.files]).length) { p.commits.add(s.sha); p.ends.add(s.sha); known.add(s.sha); }

  // Reverts. One that was itself taken back does not count.
  const reverts = new Map();
  for (const c of log.values()) for (const [, sha] of c.message.matchAll(REVERT)) reverts.set(sha, [...(reverts.get(sha) ?? []), c.sha]);
  const revertsAt = (c, h, depth = 0) => (reverts.get(c) ?? []).filter(r => before(r, h) && (depth > 50 || !revertsAt(r, h, depth + 1).length));
  function takenOut(p, h) {
    if (!reverts.size) return [];
    const merges = workMerges.filter(c => c.parents.slice(1).some(x => p.commits.has(x)) && !p.commits.has(c.sha)).map(c => c.sha);
    return [...p.commits, ...merges].flatMap(c => revertsAt(c, h).filter(r => !p.commits.has(r)).map(r => ({ commit: c, by: r })));
  }

  // The proofs, and which of them show the same files as the places where the package is judged. A final check of another package counts
  // too, if the work was in it. Comparing is the slowest question to Git, so the next proofs are asked only where the ones before did not hold.
  const places = p => history.unique([target.commit, HEAD, p.last && headOf(p.last.branch)]), compared = new Map(), tried = new Map();
  let differ = await history.differ(root, [], compared);
  // A proof shows only what the package asked for at that commit. A criterion that came or changed later is not proven, also if the same check stands beside it.
  let asked = () => null;
  const newSince = (p, c) => { const then = asked(c, p.id)?.value?.acceptance; return then ? p.file.acceptance.filter(a => !then.some(b => b.statement === a.statement && b.proof === a.proof)) : []; };
  const sameAt = (p, h) => p.proofs.filter(c => !newSince(p, c).length && differ(treeOf(c), treeOf(h), p.roots)?.some(p.owns) === false);
  for (const p of all.values()) {
    const holds = c => !p.firstHand.includes(c) && [...p.ends].some(e => before(e, c)) && complete(p, c) && !takenOut(p, c).length;
    const [newest, ...older] = p.firstHand.slice(0, NEWEST), renewed = newest ? firstFew(evidenced, holds) : [];
    p.proofs = newestFirst([...renewed, ...(newest ? [newest, ...older] : [])]);
    p.roots = roots(p.file?.touches ?? [], [...p.files]);
    tried.set(p, [renewed, newest ? [newest] : [], older]);
  }
  asked = await history.packageFiles(root, [...all.values()].flatMap(p => p.proofs.map(c => [c, p.id])), { broken: true });
  for (let round = 0; round < NEWEST; round++) {
    const pairs = [...tried].flatMap(([p, rounds]) => places(p).filter(h => !sameAt(p, h).length).flatMap(h => rounds[round].map(c => [treeOf(c), treeOf(h), p.roots])));
    differ = await history.differ(root, pairs, compared);
  }
  const reachable = c => [...tips].some(t => before(c, t));

  // What is known about a package at the commit `h`.
  function judge(p, h) {
    const criteria = p.file?.acceptance.length ?? 0, count = c => p.proving.filter(x => passed(c, x)).length;
    const reports = [
      ...(from.handoffs.has(p.id) ? [{ source: 'handoff', place: from.handoffs.get(p.id) }] : []),
      ...(p.living ? [] : [...p.commits].filter(c => log.has(c) && saysFinished(log.get(c).message, p.id)).map(c => ({ source: 'commit message', place: c }))),
    ];
    const later = (c, than) => c !== than && before(than, c);
    const same = sameAt(p, h);
    const failed = p.own.filter(c => before(c, h) && failedAt(p, c).length && ![...p.firstHand, ...p.proofs].some(x => later(x, c))).map(commit => ({ commit, checks: failedAt(p, commit) }));
    const out = takenOut(p, h).filter(({ by }) => ![...p.firstHand, ...p.proofs].some(x => later(x, by)));
    const included = [...p.ends].some(c => before(c, h));
    // On no branch any more, neither itself nor as a moved or joined commit.
    const end = p.firstHand[0] ?? p.gone[0] ?? (p.last?.release?.commit !== p.last?.start ? p.last?.release?.commit : null) ?? null;
    const lost = !p.living && end !== null && !same.length && ![...p.ends].some(reachable) ? end : null;
    const foreign = same.length || !p.proofs.length ? [] : history.unique(differ(treeOf(p.proofs[0]), treeOf(h), p.roots).filter(p.owns));
    const since = foreign.length ? [...log.values()].filter(c => before(c.sha, h) && !before(c.sha, p.proofs[0]) && c.files.some(f => foreign.includes(f))).map(c => c.sha) : [];
    const others = since.filter(c => !p.commits.has(c));
    const said = reports.length > 0 || p.proofs.length > 0 || p.gone.length > 0;
    // What fails while somebody works on it contradicts nobody, but it is not verified either.
    const contradicted = (failed.length && (reports.length || (said && !p.living))) || (out.length && (said || !p.living)) || (lost && said);
    const how = contradicted ? 'contradicted' : same.length && !failed.length ? 'verified' : p.proofs.length ? 'out_of_date' : reports.length ? 'reported' : null;
    return { known: how, proof: same[0] ?? p.proofs[0] ?? null, proven: { have: same.length ? criteria : Math.max(0, ...p.own.map(count)), of: criteria }, reports, failed, out, lost, included, changed: foreign, added: same.length || !p.proofs.length ? [] : newSince(p, p.proofs[0]).map(a => a.id), since, others };
  }

  for (const p of all.values()) {
    const branch = p.last && headOf(p.last.branch), landed = [...p.commits].some(c => log.has(c) && before(c, target.commit));
    // A repair: the target branch holds wrong or old work, and the branch holds everything that the target knows of these files, and a proof.
    const repaired = () => p.last.branch !== target.branch && judge(p, target.commit).known !== 'verified' && ![...log.values()].some(c => before(c.sha, target.commit) && !before(c.sha, branch) && c.files.some(p.owns)) && judge(p, branch).known === 'verified';
    p.at = branch && (p.living || !landed || repaired()) ? { ref: p.last.branch, commit: branch } : { ref: target.branch, commit: target.commit };
    Object.assign(p, judge(p, p.at.commit));
  }

  const isRevertOf = c => [...c.message.matchAll(REVERT)].some(([, sha]) => known.has(sha) || log.get(sha)?.parents.slice(1).some(p => known.has(p)));
  const unexplained = strange.filter(c => !known.has(c.sha) && !knownTrees.has(c.tree) && !(isMerge(c) && !changed.has(c.sha)) && !isRevertOf(c));
  const open = openActions(from, living), running = await whoRuns([...living.values()].map(h => h.claim).filter(c => c.process && c.claimId !== holder).map(c => ({ pid: c.process, at: c.claimedAt })), open);
  const differences = compare({ at, target, merged, from, held, living, heads, headOf, worktrees: folders, all, log, unexplained, ofObjectives, everHeld, newHere, early, claiming, holder, open, running }).map(d => ({ ...d, answer: answers.get(d.key)?.answer ?? null }));
  return { packages: all, differences, heads, worktrees: folders, journals: from.journals, living, early, judge, given, arrived };
}

let finishedWords;
const patterns = new Map();
// "p-1 done", "p-1: is finished", "completes package p-1". Only side by side, so that a sentence about a part does not count.
function saysFinished(message, id) {
  if (patterns.has(id)) return patterns.get(id).test(message);
  finishedWords ??= JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'schema', 'defaults.json'), 'utf8')).finishedWords;
  const name = `(?<![\\w.-])${id.replace(/[.]/g, '\\.')}(?![\\w-]|\\.\\w)`, word = `(?<!\\w)(?:${finishedWords.join('|')})(?!\\w)`, gap = '[^\\w\\n]+(?!not\\b)(?:\\w+[^\\w\\n]+)?';
  patterns.set(id, new RegExp(`${name}${gap}${word}|${word}${gap}${name}`, 'i'));
  return patterns.get(id).test(message);
}

// Actions that began and have no result, also those of a wz that is still at work.
function openActions(from, living) {
  const named = new Set(from.records.flatMap(r => r.differences.map(d => d.key))), found = [];
  for (const j of from.journals) for (const e of j.entries) if (e.phase === 'intent') {
    const reality = { claim: () => living.get(j.package)?.claimId === j.claimId ? 'the claim exists' : 'there is no such claim', release: () => living.get(j.package)?.claimId === j.claimId ? 'the claim still exists' : 'the claim is gone', check: () => 'it did not end, and can run again', recover: () => 'it did not end, and runs again with the next claim',
      // The next wz run goes on from what lies in the worktree. A push has no line here: only the remote repository knows, and wz run asks it.
      'session-start': () => 'the session ended with its wz; its commits and files are in its worktree', worktree: () => 'it did not end, and is made again', [MOVE]: () => 'the branch of the objective says whether it moved, and wz goes on from there', record: () => 'it did not end, and is written again', checkpoint: () => 'it did not end. The one before it is still there' }[e.action];
    // One that can simply run again is over as soon as it did. Another action needs its own result.
    const ended = j.entries.some(x => x.seq > e.seq && x.phase === 'result' && x.action === e.action && (reality || x.key === e.key));
    if (!ended && !(reality && named.has(keyOf('open_intent', j.file, e.seq)))) found.push({ j, e, reality });
  }
  return found;
}

// → (pid, at): whether the program that had this number at this time still runs. All are asked at once, because one question takes long.
async function whoRuns(claims, open) {
  const list = [...claims, ...open.filter(o => o.e.process).map(({ e }) => ({ pid: e.process, at: e.at }))], answers = await areRunning(list);
  const known = new Map(list.map(({ pid, at }, i) => [`${pid} ${at}`, answers[i]]));
  return (pid, at) => known.get(`${pid} ${at}`);
}

// The list of differences (section 5.13). Each has a key that stays the same as long as the difference does.
//   { key, kind, package, place, message, sources: [one, other], paths, owner, clear, concerns }
//   owner: only a person may decide    clear: named, but it stops nobody    concerns: it stops a claim of `claiming`
function compare({ at, target, merged, from, held, living, heads, headOf, worktrees, all, log, unexplained, ofObjectives, everHeld, newHere, early, claiming, holder, open, running }) {
  const found = [], wanted = claiming && all.get(claiming);
  const add = (kind, parts, d) => {
    const paths = d.paths ?? [], one = { key: keyOf(kind, ...parts), kind, package: null, owner: false, clear: false, ...d, paths };
    one.concerns = Boolean(wanted) && !early && !one.clear && (one.package === claiming || Boolean(d.here) || (['unexplained_commit', 'uncommitted_files'].includes(kind) && paths.some(wanted.owns)));
    delete one.here; found.push(one);
  };
  const alive = h => { const c = h.claim; return h.claimId === holder || (!(c.process && !running(c.process, c.claimedAt)) && headOf(c.branch) !== null && worktrees.some(w => w.branch === c.branch && !w.gone)); };

  for (const p of all.values()) {
    const place = `${p.at.ref} at ${short(p.at.commit)}`, said = p.reports[0], says = said && `${said.source} (${said.source === 'handoff' ? said.place : short(said.place)}): finished`;
    if (p.failed.length && p.known === 'contradicted') { const { commit, checks } = p.failed[0]; add('finished_without_evidence', [p.id, 'failed', commit], { package: p.id, place: short(commit), message: `${p.id} ${says ? 'is said to be' : 'was'} finished, but ${checks.join(', ')} failed at ${short(commit)}`, sources: [says ?? 'evidence: passed before', `evidence at ${short(commit)}: failed`] }); }
    if (p.known === 'contradicted') for (const { commit, by } of p.out) add('commit_taken_out', [p.id, commit, by], { package: p.id, place: short(by), message: `Commit ${short(commit)} of ${p.id} was taken out again by ${short(by)}`, sources: [`${short(commit)}: added`, `${short(by)}: taken out`], paths: log.get(commit)?.files });
    if (p.lost) { const proven = p.firstHand.length + p.gone.length > 0; add('commit_missing', [p.id, p.lost], { package: p.id, place: p.last?.branch ?? place, message: `${p.id} was ${proven ? 'proven' : 'released'} at ${short(p.lost)}, but no branch holds this commit`, sources: [proven ? 'evidence: passed' : 'journal: released there', 'Git: on no branch'] }); }
    if (said && p.known === 'reported') {
      if (!p.commits.size) add('finished_without_commit', [p.id, said.place], { package: p.id, place, message: `${p.id} is said to be finished, but it has no commit`, sources: [says, 'Git: no commit'] });
      else add('finished_without_evidence', [p.id, said.place], { package: p.id, place, message: `${p.id} is said to be finished, but ${p.file ? `only ${p.proven.have} of ${p.proven.of} criteria are proven` : 'it has no package file, so nothing can prove it'}`, sources: [says, `evidence: ${p.proven.have} of ${p.proven.of}`] });
    }
    // A package that is still being worked on, or that changed its own files and says nothing, is no contradiction.
    if (p.known === 'out_of_date' && !p.living && (said || p.others.length)) add('evidence_outdated', [p.id, p.proof, p.others[0] ?? p.since[0] ?? p.added], { package: p.id, place, message: `The proof of ${p.id} at ${short(p.proof)} is older than ${p.changed.length ? `the last change of its files: ${p.changed.slice(0, 3).join(', ')}${p.changed.length > 3 ? ` and ${p.changed.length - 3} more` : ''}` : `what it asks for now: ${p.added.join(', ')}`}`, sources: [`evidence at ${short(p.proof)}`, p.changed.length ? `Git: changed since${p.others.length ? ` by ${short(p.others[0])}` : ''}` : `package file: ${p.added.join(', ')} came later`], paths: p.changed });
  }

  for (const c of unexplained) {
    const here = claiming && c.branch === at.branch, owner = c.branch ? held.filter(h => h.branch === c.branch).at(-1)?.package ?? null : null;
    add('unexplained_commit', [c.sha], { package: owner, here, owner: !c.branch, place: `${c.branch ?? target.branch} at ${short(c.sha)}`, commit: c.sha, message: `No package and no journal entry explains commit ${short(c.sha)}: ${c.message.split('\n')[0]}`, sources: ['Git: a commit', 'journal: nothing'], paths: c.files });
  }

  for (const w of worktrees) if (w.files.length) {
    const claims = held.filter(h => h.branch === w.branch), last = claims.at(-1) ?? null;
    if (claims.some(h => h.claim && alive(h))) continue;
    add('uncommitted_files', [w.path, w.files], { package: last?.package ?? null, here: w.present && w.branch === at.branch, owner: !last, place: w.path, message: `Not committed in ${w.path}: ${w.files.length} ${w.files.length === 1 ? 'file' : 'files'}`, sources: ['worktree: changed files', last ? `journal: ${last.package} is no longer worked on here` : 'journal: nobody works here'], paths: w.files });
  }

  const seen = new Set();
  for (const w of worktrees) if (!w.main && !w.present && !w.gone && !everHeld.has(w.branch) && w.branch !== target.branch) {
    seen.add(w.branch);
    add('branch_without_claim', [w.path, w.branch], { place: w.path, message: `The worktree ${w.path} (${w.branch ?? 'no branch'}) belongs to no claim`, sources: ['Git: a worktree', 'journal: no claim'] });
  }
  for (const [ref, commit] of heads) {
    const branch = ref.slice(LOCAL.length), here = branch === at.branch;
    if (!ref.startsWith(LOCAL) || everHeld.has(branch) || seen.has(branch) || merged.has(ref) || ofObjectives.has(commit) || (here && claiming && !newHere)) continue;
    const named = branch.match(/^wz\/([^/]+)\//)?.[1];
    add('branch_without_claim', [branch, commit], { package: all.has(named) ? named : null, here, place: branch, commit, message: `No claim ever belonged to branch ${branch}`, sources: ['Git: a branch', 'journal: no claim'] });
  }

  for (const [name, h] of living) {
    if (!alive(h)) {
      const c = h.claim, why = headOf(c.branch) === null ? `its branch ${c.branch} is gone` : c.process && !running(c.process, c.claimedAt) ? `its process ${c.process} has ended` : `no worktree has its branch ${c.branch} open`;
      add('claim_without_session', [c.claimId], { package: name, clear: true, place: c.branch, message: `${name} is held by session ${c.session}, but ${why}`, sources: ['claim: held', 'computer: nobody works on it'] });
    }
    const p = all.get(name), record = from.records.filter(r => r.claimId === h.claimId).at(-1);
    for (const where of ['target', 'branch']) if (record?.packageFile[where] && record.packageFile[where] !== p.blob[where] && !(where === 'branch' && (headOf(h.branch) === null || p.blob.branch === p.blob.target))) { // On the target branch it is as the owner approved it.
      add('package_changed', [name, p.blob[where]], { package: name, owner: true, place: `.wizzed/packages/${name}.json on ${where === 'target' ? target.branch : h.branch}`, message: `The package file of ${name} ${p.blob[where] ? 'changed' : 'was removed'} after the claim`, sources: [`recovery record: ${short(record.packageFile[where])}`, `Git: ${p.blob[where] ? short(p.blob[where]) : 'gone'}`] });
    }
  }

  for (const j of from.journals) {
    if (j.damage) add('journal_damaged', [j.file, j.damage.seq], { package: j.package, place: `${j.file}, entry ${j.damage.seq}`, message: `The journal is damaged: ${j.damage.message}. What follows was not read`, sources: ['journal: damaged', 'Git, evidence and claims count'] });
    for (const { e, reality } of open.filter(o => o.j === j)) {
      if (e.process && running(e.process, e.at)) continue;
      add('open_intent', [j.file, e.seq], { package: j.package, clear: Boolean(reality), place: `${j.file}, entry ${e.seq}`, message: `"${e.action}" (${e.key}) began and has no result: ${reality ? reality() : 'wz cannot tell whether it happened'}`, sources: ['journal: begun', `reality: ${reality ? reality() : 'not clear'}`] });
    }
  }
  // The end of a file can be lost without a trace in the file itself. The recovery records name the last entry that they saw.
  const byFile = new Map(from.journals.map(j => [j.file, j])), told = new Set();
  for (const r of from.records) for (const { file, seq, sha256 } of r.journal) {
    const j = byFile.get(file), ends = (j?.last?.seq ?? 0) < seq;
    if (told.has(file) || j?.damage || (!ends && j.sums[seq - 1] === sha256)) continue;
    told.add(file);
    add('journal_damaged', [file, seq], { package: file.includes('/') ? file.split('/')[0] : null, place: `${file}, entry ${ends ? (j?.last?.seq ?? 0) + 1 : seq}`, message: `The journal is damaged: ${ends ? `a recovery record saw entry ${seq}, but the file ends before it` : `entry ${seq} is not the one that a recovery record saw`}`, sources: [`recovery record: entry ${seq}`, `journal: ${ends ? 'ends before' : 'another entry'}`] });
  }
  return found;
}

module.exports = { REPEAT, REVERT, rebuild, saysFinished, short };
