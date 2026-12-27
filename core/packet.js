'use strict';
// The context packet of a session (Spec 02, section 3.7): what is known about its package, taken by rules from Git, evidence, the state and
// the journal, and never from an earlier packet or by a model. It names files and headings; the session reads the rest itself.
const { EXIT, WzError } = require('./envelope.js');
const { git, fileAt } = require('./git.js');
const { CHECK } = require('./packages.js');
const { changes } = require('./check.js');
const { commitsSince, outside } = require('./branch.js');
const evidence = require('./evidence.js');
const { short } = require('./state.js');

const LIMIT = 6000, NEWEST = 50; // Tokens, and so many earlier commits at most.
const tokens = text => Math.ceil(Buffer.byteLength(text) / 4);
// A text from outside on one line, so that it can neither begin a line nor a section of its own.
const oneLine = (text, most = 400) => { const flat = text.replace(/[\s\p{Cc}]+/gu, ' ').trim(); return flat.length > most ? `${flat.slice(0, most)}…` : flat; };

// Everything about a package that a packet and a handoff need, at the commit where its work stands. Only reads.
async function gather({ root, profile, target }, name, commit, state, { files = [] } = {}) {
  const p = state.packages.get(name), here = evidence.read(profile.project, commit).filter(r => r.ranIn === 'clean_copy');
  const criteria = p.file.acceptance.map(({ id, statement, proof }) => {
    const check = proof.startsWith(CHECK) ? proof.slice(CHECK.length) : null, own = here.filter(r => r.check === check), run = profile.checks.find(c => c.id === check);
    // Only what a clean copy of exactly this commit showed counts, whatever anybody reports (AR-03).
    return { id, statement, proof, check, command: run ? `${run.run.join(' ')}${run.cwd === '.' ? '' : `, in ${run.cwd}`}` : null, passed: own.some(r => r.result === 'passed') && !own.some(r => r.result === 'failed') };
  });
  const [commits, { paths }] = await Promise.all([commitsSince(root, target.commit, commit), changes(root, target, commit)]);
  const said = (word, c) => [...c.body.matchAll(new RegExp(`^${word}:[ \\t]*(\\S.*)$`, 'gim'))].map(([, text]) => ({ text: oneLine(text), commit: c.sha }));
  return {
    name, commit, file: p.file, criteria, commits, paths, outside: outside(paths, p.file), files,
    contradictions: state.differences.filter(d => d.package === name && !d.clear && d.kind !== 'uncommitted_files' && d.answer !== 'set-aside'),
    failed: p.failed[0] ?? null, decisions: commits.flatMap(c => said('Decision', c)), traps: commits.flatMap(c => said('Trap', c)),
  };
}

const headingsOf = text => text.replace(/^(`{3,}|~{3,})[\s\S]*?^\1.*$/gm, '').split(/\r?\n/).map(l => l.match(/^#{1,3}\s+(.+?)\s*#*$/)?.[1]).filter(Boolean);

// The entries in the order in which they count. `fixed` ones are never shortened or left out.
async function entriesOf({ root, profile, target }, facts, stop) {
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
  const rules = [...new Set([...profile.rules.read, ...profile.rules.stricter])], texts = await Promise.all(rules.map(f => fileAt(root, target.commit, f)));
  rules.forEach((f, i) => add('Rules of the project', true, texts[i] === null ? `${f}: named in the profile, but not there` : `Read ${f} first`, f, target.commit, 'verified'));

  for (const d of facts.decisions) add('Decisions', false, d.text, 'commit message', d.commit, 'reported');
  for (const d of facts.traps) add('Traps', false, d.text, 'commit message', d.commit, 'reported');
  rules.forEach((f, i) => { const all = headingsOf(texts[i] ?? ''); if (all.length) add('Headings of the rules', false, `${f}: ${all.map(h => oneLine(h, 80)).join(' · ')}`, f, target.commit, 'verified'); });
  for (const c of facts.criteria.filter(x => x.passed)) add('Finished criteria', false, `${c.id}: ${oneLine(c.statement)}`, `evidence, ${c.proof}`, commit, 'verified');
  for (const c of facts.commits.slice(-NEWEST).reverse()) add('Earlier commits', false, oneLine(c.subject, 200), 'Git', c.sha, 'reported');
  for (const f of facts.files) add('Files that are not committed', false, oneLine(f), 'worktree', commit, 'verified');
  return found;
}

const line = e => `- ${e.text} [${e.known}; ${e.source}; ${short(e.commit)}]\n`, title = section => `\n## ${section}\n`;

// `task` is the fixed text of the step; the limit holds for both together. `stop`: why the run before stopped, { message } or null
// → { text, tokens, entries, leftOut }
async function build(at, facts, { task = '', stop = null } = {}) {
  const all = await entriesOf(at, facts, stop), note = n => n ? `\nLeft out because space is short: ${n} ${n === 1 ? 'entry' : 'entries'}. Search for more yourself.\n` : '';
  const taken = all.filter(e => e.fixed), sections = new Set(taken.map(e => e.section));
  let size = Buffer.byteLength(task) + [...sections].reduce((n, s) => n + Buffer.byteLength(title(s)), 0) + taken.reduce((n, e) => n + Buffer.byteLength(line(e)), 0) + Buffer.byteLength(note(all.length));
  const room = LIMIT * 4 - 4; // Under the limit, not at it.
  if (size > room) throw new WzError(EXIT.notReady, 'PACKAGE_TOO_LARGE', `Goal, open criteria, contradictions and the last failure of ${facts.name} alone need ${Math.ceil(size / 4)} tokens. There is room for less than ${LIMIT}`, 'Split the package');
  for (const e of all) if (!e.fixed) {
    const more = Buffer.byteLength(line(e)) + (sections.has(e.section) ? 0 : Buffer.byteLength(title(e.section)));
    if (size + more > room) continue;
    size += more; sections.add(e.section); taken.push(e);
  }
  const leftOut = all.length - taken.length, text = task + [...sections].map(s => title(s) + taken.filter(e => e.section === s).map(line).join('')).join('') + note(leftOut);
  return { text, tokens: tokens(text), leftOut, entries: taken.map(({ section, source, commit, known }) => ({ section, source, commit, known })) };
}

module.exports = { LIMIT, tokens, oneLine, gather, build };
