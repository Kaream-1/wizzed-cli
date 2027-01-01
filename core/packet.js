'use strict';
// The context packet of a session (Spec 02, section 3.7): what is known about its package, taken by rules from Git, evidence, the state and
// the journal, and never from an earlier packet or by a model. It names files and headings; the session reads the rest itself.
const { EXIT, WzError } = require('./envelope.js');
const { git, fileAt } = require('./git.js');
const { CHECK } = require('./packages.js');
const { changes } = require('./check.js');
const { commitsSince, outside } = require('./branch.js');
const { matches } = require('./paths.js');
const { decisions } = require('./approval.js');
const behaviour = require('./behaviour.js');
const evidence = require('./evidence.js');
const { REVERT, saysFinished, short } = require('./state.js');

const LIMIT = 6000, NEWEST = 50, USERS = 50, EARLIER = 200; // Tokens, so many earlier commits and so many users of its files at most, and so many on the target branch that are searched for decisions.
const tokens = text => Math.ceil(Buffer.byteLength(text) / 4);
// A text from outside on one line, so that it can neither begin a line nor a section of its own.
const oneLine = (text, most = 400) => { const flat = text.replace(/[\s\p{Cc}]+/gu, ' ').trim(); return flat.length > most ? `${flat.slice(0, most)}…` : flat; };

// What sessions wrote down in commit messages, the oldest first: "Decision: …", "Decision (topic): …", "Trap: …" or "Failed: …"
const said = (word, commits) => commits.flatMap(c => [...`${c.subject}\n${c.body}`.matchAll(new RegExp(`^${word}(?:[ \\t]*\\(([^)\\n]+)\\))?:[ \\t]*(\\S.*)$`, 'gim'))].map(([, topic, text]) => ({ text: oneLine(topic ? `${topic}: ${text}` : text), topic: topic?.trim().toLowerCase() ?? null, commit: c.sha })));

// Commits that a later one took back: sha → that later one. One that was itself taken back does not count.
function takenBack(commits) {
  const found = new Map();
  for (const c of commits) for (const [, sha] of c.body.matchAll(REVERT)) { found.set(sha, c); for (const [other, by] of found) if (by.sha === sha) found.delete(other); }
  return found;
}

// The decisions on the target branch whose commits changed files of this package, whoever made them.
async function decidedBefore(root, target, { touches }) {
  const { stdout } = await git(['log', '--reverse', '--no-show-signature', '--no-color', '--name-only', '-z', '--extended-regexp', '--regexp-ignore-case', '--grep=^Decision', '--grep=^This reverts commit', `--max-count=${EARLIER}`, '--format=%x01%H%x02%s%x02%b%x02', target, '--'], { cwd: root });
  const all = stdout.split('\x01').slice(1).map(one => { const [sha, subject, body, files] = one.split('\x02'); return { sha, subject, body, files: files.split('\0').map(f => f.trim()).filter(Boolean) }; }), gone = takenBack(all);
  return all.filter(c => !gone.has(c.sha) && (!touches.length || c.files.some(f => touches.some(t => matches(t, f)))));
}

// A later decision with the same topic takes the place of the earlier one.
const standing = list => list.filter((d, i) => !d.topic || !list.slice(i + 1).some(x => x.topic === d.topic));

// Everything about a package that a packet and a handoff need, at the commit where its work stands. Only reads.
async function gather({ root, profile, target, against = target, ownBase = null }, name, commit, state, { files = [] } = {}) {
  const p = state.packages.get(name), here = evidence.read(profile.project, commit).filter(r => r.ranIn === 'clean_copy');
  const criteria = p.file.acceptance.map(({ id, statement, proof }) => {
    const check = proof.startsWith(CHECK) ? proof.slice(CHECK.length) : null, own = here.filter(r => r.check === check), run = profile.checks.find(c => c.id === check);
    // Only what a clean copy of exactly this commit showed counts, whatever anybody reports (AR-03).
    return { id, statement, proof, check, command: run ? `${run.run.join(' ')}${run.cwd === '.' ? '' : `, in ${run.cwd}`}` : null, passed: own.some(r => r.result === 'passed') && !own.some(r => r.result === 'failed') };
  });
  const [commits, { paths }, before, records] = await Promise.all([commitsSince(root, ownBase ?? against.commit, commit), changes(root, ownBase ? { ...against, commit: ownBase } : against, commit), decidedBefore(root, against.commit, p.file), decisions(profile.project)]);
  const gone = takenBack(commits), valid = commits.filter(c => !gone.has(c.sha)), broken = p.failed.flatMap(f => f.checks), open = state.differences.filter(d => d.package === name && !d.clear && d.kind !== 'uncommitted_files' && d.answer !== 'set-aside');
  // Who says "finished" where a check says the opposite is named as a contradiction, and nowhere else.
  const upTo = commits.findIndex(c => c.sha === p.failed[0]?.commit), wrong = commits.filter((c, i) => (upTo < 0 || i <= upTo) && ((p.known !== 'verified' && broken.length && saysFinished(`${c.subject}\n${c.body}`, name)) || criteria.some(x => broken.includes(x.check) && saysFinished(`${c.subject}\n${c.body}`, x.id))));
  return {
    name, commit, file: p.file, criteria, commits, paths, outside: outside(paths, p.file), files,
    contradictions: [...open, ...wrong.map(c => ({ message: `Commit ${short(c.sha)} says that something is finished: "${oneLine(c.subject, 200)}". ${[...new Set(broken)].join(', ')} failed at ${short(p.failed[0].commit)}`, sources: ['commit message', `evidence at ${short(p.failed[0].commit)}`], commit: c.sha, answer: null }))],
    contradicted: wrong.map(c => c.sha),
    failed: p.failed[0] ?? null, decisions: standing([...said('Decision', before), ...said('Decision', valid)]), traps: said('Trap', valid), deviations: said('Deviation', valid),
    // What was tried and did not work: { text, source, commit, known }
    approaches: [
      ...p.failed.slice(1).map(f => ({ text: `At ${short(f.commit)} failed in a clean copy: ${f.checks.join(', ')}`, source: 'evidence', commit: f.commit, known: 'verified' })),
      ...[...gone].map(([sha, by]) => ({ text: `Taken back: ${oneLine(commits.find(c => c.sha === sha)?.subject ?? short(sha), 200)}`, source: 'Git', commit: by.sha, known: 'verified' })),
      ...records.filter(r => r.package === name && r.decision !== 'accept' && r.reason.trim()).map(r => ({ text: `The owner did not accept ${short(r.commit)}: ${oneLine(r.reason)}`, source: 'decision record', commit: r.commit, known: 'verified' })),
      ...said('Failed', commits).map(d => ({ text: d.text, source: 'commit message', commit: d.commit, known: 'reported' })),
    ],
  };
}

const headingsOf = text => text.replace(/^(`{3,}|~{3,})[\s\S]*?^\1.*$/gm, '').split(/\r?\n/).map(l => l.match(/^#{1,3}\s+(.+?)\s*#*$/)?.[1]).filter(Boolean);

// What comes first now, worked out from the facts.
function nextStep({ contradictions, outside: strange, failed, files, criteria }) {
  const open = criteria.find(c => !c.passed);
  return contradictions.length || strange.length ? 'Settle the contradictions, then go on with the open criteria' : failed ? `Repair what failed: ${failed.checks.join(', ')}` : files.length ? 'Look at the files that are not committed. Commit them or take them back'
    : open ? `Begin with criterion ${open.id}` : 'Every criterion passed here. Look for what is missing, and commit it';
}

// Where it stands what the package changes, and what the product does now (Spec 03, section 3.7).
async function behaviourOf({ root, profile }, { source }, commit) {
  const folder = behaviour.folderOf(profile), at = behaviour.placeOf(source), found = [];
  const [text, { stdout }] = await Promise.all([at && fileAt(root, commit, at.file), git(['ls-tree', '--full-tree', '--name-only', '-z', commit, `${folder}/`], { cwd: root })]);
  const change = text ? behaviour.readChange(text, at.file, at.anchor) : null, areas = behaviour.areasIn(profile, stdout.split('\0'));
  if (change?.areas.size) found.push({ text: `Read ${oneLine(source)} first: it says what this package adds, changes and removes. Bring ${[...change.areas.keys()].map(a => behaviour.areaFile(profile, a)).join(', ')} up to date in the same branch, with the same sentences: the final check compares them`, source: at.file });
  else if (source?.trim()) found.push({ text: `The package comes from: ${oneLine(source)}`, source: 'package file' });
  if (areas.length && !change?.areas.size) found.push({ text: `What the product does now stands in ${folder}: ${areas.slice(0, NEWEST).join(', ')}. Change a sentence there only if this package makes it false`, source: folder });
  return found;
}

// The entries in the order in which they count. `fixed` ones are never shortened or left out.
async function entriesOf({ root, profile, target }, facts, stop, saved, more, impact) {
  const { file, commit } = facts, own = `.wizzed/packages/${facts.name}.json`, found = [];
  const add = (section, fixed, text, source, at, known) => found.push({ section, fixed, text, source, commit: at, known });
  const goal = text => add('Goal', true, text, own, target.commit, 'verified');
  goal(`Package ${file.id}: ${oneLine(file.title, Infinity)}`);
  if (file.goal.trim()) goal(`Goal: ${oneLine(file.goal, Infinity)}`);
  for (const x of file.exclusions) goal(`Not part of it: ${oneLine(x, Infinity)}`);
  goal(file.touches.length ? `Change only files that match: ${file.touches.join(', ')}` : 'The package names no files, so it may change any');
  for (const x of file.environment) goal(`Environment: ${oneLine(x, Infinity)}`);
  const waiting = facts.criteria.filter(x => !x.passed);
  for (const c of waiting) add('Open criteria', true, `${c.id}: ${oneLine(c.statement, Infinity)} (proof: ${c.proof})`, own, target.commit, 'open');
  // Each command once, because many criteria can have the same check.
  for (const [check, command] of new Map(waiting.filter(c => c.command).map(c => [c.check, c.command]))) add('Open criteria', true, `check:${check} runs: ${command}`, 'wizzed.json', target.commit, 'verified');
  for (const d of facts.contradictions) add('Contradictions', true, `${oneLine(d.message)}${d.answer ? ` (answer: ${d.answer})` : ''}`, d.sources.map(s => oneLine(s, 120)).join(' | '), d.commit ?? commit, 'contradicted');
  if (facts.outside.length) add('Contradictions', true, `Changed, but not part of the package. Take it back: ${facts.outside.slice(0, 20).join(', ')}${facts.outside.length > 20 ? ` and ${facts.outside.length - 20} more` : ''}`, 'Git', commit, 'contradicted');
  if (facts.failed) add('Last failure', true, `In a clean copy failed: ${facts.failed.checks.map(id => `${id} (${oneLine(profile.checks.find(c => c.id === id)?.run.join(' ') ?? 'a check of wz itself')})`).join(', ')}`, 'evidence', facts.failed.commit, 'verified');
  if (stop) add('Last failure', true, `The run before this one stopped: ${oneLine(stop.message, 800)}`, 'journal', commit, 'verified');
  for (const m of more) add(m.section, true, m.text, m.source, commit, m.known);
  for (const a of facts.approaches) add('Failed approaches', true, a.text, a.source, a.commit, a.known);
  add('Next step', true, nextStep(facts), 'worked out by wz', commit, 'verified');
  if (saved) add('Checkpoint', true, `Files as they were at ${saved.at}, before the last session ended. ${saved.restore ? 'They lie here now, not committed' : `The files here are others. Compare with git diff ${saved.commit}, and take over only what is right`}`, 'checkpoint', saved.commit, 'verified');
  const rules = [...new Set([...profile.rules.read, ...profile.rules.stricter])], texts = await Promise.all(rules.map(f => fileAt(root, target.commit, f)));
  rules.forEach((f, i) => add('Rules of the project', true, texts[i] === null ? `${f}: named in the profile, but not there` : `Read ${f} first`, f, target.commit, 'verified'));

  for (const b of await behaviourOf({ root, profile }, file, commit)) add('Behaviour', true, b.text, b.source, commit, 'verified');
  for (const d of facts.deviations) add('Deviations', false, d.text, 'commit message', d.commit, 'reported');
  for (const d of facts.decisions) add('Decisions', false, d.text, 'commit message', d.commit, 'reported');
  for (const c of facts.criteria.filter(x => x.passed)) add('Finished criteria', false, `${c.id}: ${oneLine(c.statement)}`, `evidence, ${c.proof}`, commit, 'verified');
  found.push(...usersOf(impact, commit, profile.productPlan?.old, file.touches));
  for (const d of facts.traps) add('Traps', false, d.text, 'commit message', d.commit, 'reported');
  rules.forEach((f, i) => { const all = headingsOf(texts[i] ?? ''); if (all.length) add('Headings of the rules', false, `${f}: ${all.map(h => oneLine(h, 80)).join(' · ')}`, f, target.commit, 'verified'); });
  for (const c of facts.commits.filter(x => !facts.contradicted.includes(x.sha)).slice(-NEWEST).reverse()) add('Earlier commits', false, oneLine(c.subject, 200), 'Git', c.sha, 'reported');
  for (const f of facts.files) add('Files that are not committed', false, oneLine(f), 'worktree', commit, 'verified');
  return found;
}

// Files that the package names exactly come before those that only fit a pattern: they are what it is about.
const named = (touches, files) => files.toSorted((a, b) => touches.includes(b) - touches.includes(a));

// Who uses the files of the package (R2-42): first how far the answer reaches, then the users, the nearest first. They are names to begin with, no proof.
// `found`: an answer of core/impact.js, or null if nobody asked. A project without an engine hears nothing about it.
function usersOf(found, commit, old = [], touches = []) {
  if (!found?.engine || (found.result === 'answered' && !found.files.length)) return [];
  const section = 'Files and tests that use these paths', source = `impact engine ${oneLine(found.engine, 60)}`, some = list => `${list.slice(0, 5).map(f => oneLine(f)).join(', ')}${list.length > 5 ? ` and ${list.length - 5} more` : ''}`;
  const one = (text, known, more) => ({ section, fixed: false, text, source, commit, known, ...more });
  if (found.result === 'not_run') return [one(`not_run: ${oneLine(found.message)}. Search for the users yourself`, 'verified')];
  // A file that uses several of them stands there once, with the nearest. Users of a file that the package names exactly come first.
  // At the same distance a document comes last: it names the file, but seldom breaks with it. Old copies of a plan say nothing.
  const far = u => u.steps ?? Infinity, isText = u => /\.(md|txt)$/i.test(u.file), nearest = (a, b) => touches.includes(b.of) - touches.includes(a.of) || (far(a) === far(b) ? 0 : far(a) - far(b)) || isText(a) - isText(b) || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0);
  const all = [...Map.groupBy(found.users.filter(u => !old.some(o => matches(o, u.file))).sort(nearest), u => u.file).values()].map(([first]) => first);
  const shown = all.slice(0, USERS), asked = found.files.length - found.unknown.length;
  const reach = [`${all.length || 'No'} ${all.length === 1 ? 'user' : 'users'} seen of ${asked} ${asked === 1 ? 'file' : 'files'}. This is no proof, so search for others too`, ...(found.notSeen.length ? [`Not seen: ${found.notSeen.map(n => oneLine(n, 120)).join('; ')}`] : []),
    ...(found.unknown.length ? [`The engine cannot read ${some(found.unknown)}, so nobody knows their users`] : []), ...(found.notAsked.length ? [`Not asked about ${some(found.notAsked)}: too many files`] : []),
    ...(all.length > shown.length ? [`Only the nearest ${shown.length} stand here. The others: wz check --impact <file>`] : [])];
  return [one(reach.join('. '), 'verified'), ...shown.map(u => one(`${oneLine(u.file)} uses ${oneLine(u.of)}${u.steps === 1 ? '' : u.steps ? ` over ${u.steps} steps` : ', by a way that is not known'}${u.test ? ' (test)' : ''}`, 'reported', { after: true }))];
}

const line = e => `- ${e.text} [${e.known}; ${e.source}; ${short(e.commit)}]\n`, title = section => `\n## ${section}\n`;

// `task` is the fixed text of the step; the limit holds for both together. `stop`: why the run before stopped, { message } or null. `more`: entries of the run itself, { section, text, source, known }. `saved`: a checkpoint, see core/checkpoint.js
// `limit`: tokens, less than usual where an agent takes only a short text. `impact`: who uses the files of the package, an answer of impactAt in core/impact.js
// → { text, tokens, entries, leftOut }
async function build(at, facts, { task = '', stop = null, saved = null, more = [], impact = null, limit = LIMIT } = {}) {
  const all = await entriesOf(at, facts, stop, saved, more, impact), note = n => n ? `\nLeft out because space is short: ${n} ${n === 1 ? 'entry' : 'entries'}. Search for more yourself.\n` : '';
  const taken = all.filter(e => e.fixed), sections = new Set(taken.map(e => e.section));
  let size = Buffer.byteLength(task) + [...sections].reduce((n, s) => n + Buffer.byteLength(title(s)), 0) + taken.reduce((n, e) => n + Buffer.byteLength(line(e)), 0) + Buffer.byteLength(note(all.length));
  const room = limit * 4 - 4; // Under the limit, not at it.
  if (size > room) throw new WzError(EXIT.notReady, 'PACKAGE_TOO_LARGE', `Goal, open criteria, contradictions and failed approaches of ${facts.name} alone need ${Math.ceil(size / 4)} tokens. There is room for less than ${limit}`, 'Split the package');
  for (const e of all) if (!e.fixed) {
    if (e.after && !sections.has(e.section)) continue; // A list without the line that says how far it reaches would mislead.
    const more = Buffer.byteLength(line(e)) + (sections.has(e.section) ? 0 : Buffer.byteLength(title(e.section)));
    if (size + more > room) continue;
    size += more; sections.add(e.section); taken.push(e);
  }
  const leftOut = all.length - taken.length, text = task + [...sections].map(s => title(s) + taken.filter(e => e.section === s).map(line).join('')).join('') + note(leftOut);
  return { text, tokens: tokens(text), leftOut, entries: taken.map(({ section, source, commit, known }) => ({ section, source, commit, known })) };
}

module.exports = { LIMIT, tokens, oneLine, gather, build, named };
