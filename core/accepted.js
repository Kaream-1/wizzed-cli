'use strict';
// Which commits of the target branch the owner accepted (Spec 02, section 3.3; R2-25). Accepting is not merging, so this is worked out from
// Git each time. A commit counts if it is part of an accepted branch, if it is a merge of one that Git would make in the same way, or if it
// makes exactly the accepted change as one commit (squash). Every other commit since the first decision is named. This detects; it prevents nothing.
const fs = require('fs');
const { EXIT, WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { git } = require('./git.js');
const { OWNER, decisions } = require('./approval.js');
const { sha256 } = require('./records.js');
const steps = require('./steps.js');
const history = require('./history.js');

// The change between two commits, file by file: [{ path, before, exact, moved }]. `exact` is a checksum of the whole patch of the file, with
// its content before and its line numbers. `moved` leaves these out, for a file that others changed at another place in the meantime.
async function patchOf(root, from, to) {
  const ask = (...more) => git(['-c', 'core.quotePath=false', 'diff', '--no-ext-diff', '--no-textconv', '--no-color', '--no-renames', '--ignore-submodules=none', ...more, from, to, '--'], { cwd: root, binary: true }).then(r => r.stdout);
  const [names, all] = await Promise.all([ask('--name-only', '-z'), ask('--full-index', '--binary', '--unified=3')]);
  const files = names.toString('utf8').split('\0').filter(Boolean), texts = all.toString('latin1').split(/^(?=diff --git )/m).filter(Boolean); // latin1 keeps every byte apart.
  if (texts.length !== files.length) throw new WzError(EXIT.outside, 'GIT', 'Git gave two different answers about what changed');
  return files.map((path, i) => {
    const text = texts[i].replace(/\n+$/, ''), before = /^index ([0-9a-f]+)\.\./m.exec(text)?.[1] ?? null, exact = sha256(text);
    return { path, before, exact, moved: /^GIT binary patch$/m.test(text) ? exact : sha256(text.replace(/^index .*\n?/m, '').replace(/^@@ -\S+ \+\S+ @@.*$/gm, '@@')) };
  });
}
// If the content before is the same, the place has to be the same too.
const samePatch = (a, b) => a.length === b.length && a.every((f, i) => f.path === b[i].path && (f.exact === b[i].exact || (f.before !== b[i].before && f.moved === b[i].moved)));

// The lines that were written by hand before wz had this command (Spec 00, section 3.4). They are read where they are, and never changed.
function byHand(project) {
  const file = home('records', 'approvals', `${project}.jsonl`);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  return text.split(/\r?\n/).flatMap((line, i) => {
    if (!line.trim()) return [];
    try {
      const { at, package: name = null, commit, decision, by } = JSON.parse(line);
      if (!/^([0-9a-f]{40}|[0-9a-f]{64})$/.test(commit) || Number.isNaN(Date.parse(at)) || typeof decision !== 'string') throw new Error('it needs "at", "commit" and "decision"');
      return [{ at, package: name, commit, decision, by, details: {} }];
    } catch (e) { throw new WzError(EXIT.wrongUse, 'DAMAGED_RECORD', `${file}, line ${i + 1} cannot be read: ${e.message}`); }
  });
}

// What the owner said about changes and milestones, the oldest first. A milestone that wz accepted under a signed commission stands there with
// `allowedBy` (R3-63): the owner's yes to the commission is the yes to it, and a later word of the owner counts more. No decision record is made of it.
async function answers(project) {
  const own = (await decisions(project)).filter(d => ['change', 'milestone'].includes(d.type));
  const under = (await steps.all(project)).filter(s => s.kind === 'milestone').map(({ allowedBy, commit, class: level, at, details }) => ({ type: 'milestone', project, package: null, commit, class: level, decision: 'accept', by: OWNER, allowedBy, qualifiedReviewer: null, reason: '', at, details }));
  return [...byHand(project), ...[...own, ...under].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))].filter(d => d.by === OWNER);
}
// The answer that counts about each package.
const newest = given => new Map(given.filter(d => d.package).map(d => [d.package, d]));

// { since, landed: [{ package, commit, as, how }], strange: [{ commit, message }] }. `since` is null as long as nothing was decided.
// `settings`: how Git was set before the last session, see core/git-settings.js.
async function recognise({ root, target }, given, settings) {
  if (!given.length) return { since: null, landed: [], strange: [] };
  const last = [...new Map(given.map(d => [d.commit, d])).values()], yes = last.filter(d => d.decision === 'accept');
  const starts = given.map(d => d.details.target ?? d.commit), there = await history.trees(root, history.unique([...starts, ...yes.map(d => d.commit)]));
  const since = starts.find(c => there.has(c)) ?? null;
  if (!since) return { since: null, landed: [], strange: [] };
  const known = yes.filter(d => there.has(d.commit));
  const [log, away] = await Promise.all([history.commits(root, [target.commit], [since]), history.commits(root, [target.commit, ...known.map(d => d.commit)], [target.commit])]);
  const isAncestor = history.order(log), accepted = new Set(), landed = [];
  for (const d of known) if (!away.has(d.commit)) {
    landed.push({ package: d.package, commit: d.commit, as: d.commit, how: 'merged' });
    // Everything that the branch brought. What was on the target branch already is judged by itself.
    const before = d.details.target ?? log.get(d.commit)?.parents[0], open = [d.commit];
    for (const c of open) if (log.has(c) && !accepted.has(c) && !(before && isAncestor(c, before))) { accepted.add(c); open.push(...log.get(c).parents); }
  }
  const others = [...log.values()].filter(c => !accepted.has(c.sha)), merges = others.filter(c => c.parents.length > 1 && c.parents.some(p => accepted.has(p)));
  const changed = await history.changedMerges(root, merges.map(c => c.sha), settings), fine = new Set(merges.filter(c => !changed.has(c.sha)).map(c => c.sha));
  const waiting = yes.filter(d => d.details.files?.length && !landed.some(l => l.commit === d.commit));
  for (const c of others.filter(x => x.parents.length === 1 && x.files.length).reverse()) {
    const paths = [...c.files].sort().join('\0'), same = waiting.filter(d => d.details.files.map(f => f.path).sort().join('\0') === paths);
    if (!same.length) continue;
    const patch = await patchOf(root, c.parents[0], c.sha), d = same.find(x => samePatch(x.details.files, patch));
    if (d) { fine.add(c.sha); if (!landed.some(l => l.commit === d.commit)) landed.push({ package: d.package, commit: d.commit, as: c.sha, how: 'squashed' }); }
  }
  return { since, landed, strange: others.filter(c => !fine.has(c.sha)).map(c => ({ commit: c.sha, message: c.message.split('\n')[0] })) };
}

module.exports = { patchOf, answers, newest, recognise };
