'use strict';
// The way from the owner's words to each commit and back (Spec 03, section 9; R4-38). It only reads: every line comes from the plan, Git, the journal and the records.
const { git } = require('./git.js');
const evidence = require('./evidence.js');
const objectives = require('./objectives.js');
const records = require('./records.js');
const fs = require('fs');
const { packagesOf } = require('./plan-check.js');
const { oneLine } = require('./packet.js');

const short = commit => commit.slice(0, 12), MADE = ['fix', 'fresh'];

// Which acceptance items each package serves: package → { items, how }. `how`: "directly", "needed by <package>", "repairs <milestone>", or null if it serves none.
// A package that wz made itself for a repair serves the milestone where it stands.
function serving(plan, contract) {
  const items = new Set(contract.acceptance.map(a => a.id)), all = packagesOf(plan), found = new Map();
  for (const m of plan.milestones) for (const p of m.packages) {
    const own = p.acceptance.map(a => a.id).filter(i => items.has(i)), made = MADE.some(k => p.id.startsWith(`${plan.objective}-${k}-`) || p.id.startsWith(`${plan.objective}-${m.id}-${k}-`));
    found.set(p.id, own.length ? { items: own, how: 'directly' } : made ? { items: m.covers.filter(i => items.has(i)), how: `repairs ${m.id}` } : { items: [], how: null });
  }
  for (let moved = true; moved;) {
    moved = false;
    for (const p of all) if (found.get(p.id).items.length) for (const n of p.needs) {
      const q = found.get(n);
      if (!q || q.how === 'directly' || q.how?.startsWith('repairs')) continue;
      const more = found.get(p.id).items.filter(i => !q.items.includes(i));
      if (more.length) { found.set(n, { items: [...q.items, ...more], how: q.how ?? `needed by ${p.id}` }); moved = true; }
    }
  }
  return found;
}

// Every commit on the branch of the objective that did not come from the target branch: [{ commit, subject, package, step }]
// `package` for the work of a package, `step` for what wz did itself. Without both nobody knows where it belongs.
async function commitsOf(root, { head, moves }, target) {
  if (!head) return [];
  const from = [...new Set([target.commit, ...moves.flatMap(m => m.kind === 'start' ? [m.commit] : m.target ? [m.target] : [])])], log = async (...range) => (await git(['log', '-z', '--no-show-signature', '--no-color', '--format=%H %s', ...range, '--'], { cwd: root })).stdout.split('\0').filter(Boolean).map(l => ({ commit: l.slice(0, l.indexOf(' ')), subject: l.slice(l.indexOf(' ') + 1) }));
  const all = await log(head, ...from.map(c => `^${c}`)), of = new Map(), steps = new Map(moves.map(m => [m.commit, m]));
  // The oldest integration first: what came in with it belongs to it, also if a later package holds it too.
  for (const m of moves.filter(x => x.kind === 'integrate')) for (const c of await log(m.tip, `^${m.before}`, ...from.map(x => `^${x}`))) if (!of.has(c.commit)) of.set(c.commit, m.package);
  return all.map(c => ({ ...c, package: steps.get(c.commit)?.package ?? of.get(c.commit) ?? null, step: steps.get(c.commit)?.kind ?? null }));
}

function reviewsOf(project, commit) {
  return records.files('reviews', project, commit).map(f => JSON.parse(records.unchanged(f, fs.readFileSync(f, 'utf8')))).filter(r => r.commit === commit);
}

// { items, packages, commits, gaps }. `seen`: core/scheduler.js, see(). `gaps`: [{ kind: "commit" | "evidence" | "package" | "item", id, message }]
async function trace(at, id, seen) {
  const { root, profile: { project }, target } = at, { contract, plan } = seen.known.objectives.find(o => o.id === id), stand = seen.stands.get(id), served = serving(plan, contract);
  const proofs = await evidence.readAll(project), entries = seen.state.journals.flatMap(j => j.entries), commits = await commitsOf(root, stand, target), states = new Map(seen.packages.filter(p => p.objective === id).map(p => [p.package, p.state]));
  const packages = plan.milestones.flatMap(m => m.packages.map(p => {
    const here = stand.packages.get(p.id), tip = here?.state === 'in' ? here.tip : null, mine = tip ? proofs.filter(r => r.package === p.id && r.commit === tip) : [];
    return {
      package: p.id, title: p.title, milestone: m.id, state: states.get(p.id) ?? 'unknown', ...served.get(p.id), integrated: here?.state === 'in', tip, merge: tip && here.merge,
      sessions: [...new Set(entries.filter(e => e.action === 'session-start' && e.phase === 'result' && e.package === p.id).map(e => e.result?.session ?? e.key))], commits: commits.filter(c => c.package === p.id && !c.step).map(c => c.commit),
      evidence: p.acceptance.map(a => ({ id: a.id, proof: a.proof, passed: a.proof.startsWith('check:') ? mine.some(r => r.check === a.proof.slice('check:'.length) && r.result === 'passed') : null })),
      reviews: tip ? reviewsOf(project, tip).filter(r => r.package === p.id).map(r => ({ kind: r.kind, verdict: r.verdict, at: r.at })) : [],
    };
  }));
  const items = contract.acceptance.map(a => {
    const own = packages.filter(p => p.items.includes(a.id)), direct = own.filter(p => p.how === 'directly'), done = direct.filter(p => p.integrated);
    return { id: a.id, statement: a.statement, proof: a.proof, packages: own.map(p => p.package), proven: done.length > 0 && done.length === direct.length && done.every(p => p.evidence.filter(e => e.id === a.id).every(e => e.passed === true || (e.passed === null && p.reviews.some(r => r.kind === 'general' && r.verdict === 'pass')))) };
  });
  const planned = new Set(plan.milestones.filter(m => m.detail === 'full').flatMap(m => m.covers)), gaps = [
    ...commits.filter(c => !c.package && !c.step).map(c => ({ kind: 'commit', id: c.commit, message: `The commit ${short(c.commit)} (${oneLine(c.subject, 120)}) belongs to no package` })),
    ...items.filter(i => planned.has(i.id) && !i.packages.length).map(i => ({ kind: 'item', id: i.id, message: `No package works on ${i.id}` })),
    // What is not integrated yet is only not finished, and no gap.
    ...items.filter(i => !i.proven && packages.some(p => p.how === 'directly' && p.integrated && p.items.includes(i.id)) && packages.filter(p => p.how === 'directly' && p.items.includes(i.id)).every(p => p.integrated)).map(i => ({ kind: 'evidence', id: i.id, message: `${i.id} is built, and there is no evidence for it on this device` })),
    ...packages.filter(p => !p.items.length).map(p => ({ kind: 'package', id: p.package, message: `${p.package} (${oneLine(p.title, 120)}) serves no acceptance item, directly or through a package that needs it` })),
  ];
  return { objective: id, head: stand.head, items, packages, commits, gaps };
}

function text({ objective, head, items, packages, commits, gaps }) {
  const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`, by = new Map(packages.map(p => [p.package, p]));
  return [
    `${objective}: ${many(items.length, 'acceptance item')}, ${many(packages.length, 'package')}, ${many(commits.length, 'commit')}${head ? ` up to ${short(head)}` : ', and its branch does not exist yet'}`,
    ...items.flatMap(i => [`${i.id}  ${i.proven ? 'proven' : 'open'}: ${oneLine(i.statement, 160)} (${i.proof})`, ...i.packages.map(n => by.get(n)).map(p => `   ${p.package}, ${p.state}${p.how === 'directly' ? '' : `, ${p.how}`}: ${many(p.sessions.length, 'session')}, ${many(p.commits.length, 'commit')}${p.tip ? ` up to ${short(p.tip)}` : ''}; ${p.evidence.map(e => `${e.id} ${e.passed === null ? e.proof : `${e.proof} ${e.passed ? 'passed' : 'without evidence'}`}`).join(', ')}; ${p.reviews.length ? p.reviews.map(r => `${r.kind} review: ${r.verdict}`).join(', ') : 'no review'}`)]),
    'Commits:', ...(commits.length ? commits.map(c => `   ${short(c.commit)}  ${c.package ? `${c.package} → ${by.get(c.package)?.items.join(', ') || 'no item'}` : c.step ? `wz (${c.step})` : 'NO PACKAGE'}  ${oneLine(c.subject, 100)}`) : ['   None']),
    gaps.length ? `Gaps: ${gaps.length}` : 'Gaps: none', ...gaps.map(g => `   ${g.message}`),
  ].join('\n');
}

module.exports = { serving, commitsOf, reviewsOf, trace, text };
