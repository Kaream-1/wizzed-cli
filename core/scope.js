'use strict';
// The comparison of the scope (Spec 03, section 3.11; R4-39): what the work has become, against the approved contract and the first plan. Code counts and compares; whether
// something new is right, the owner and the reviewer say. Nothing here stops a package. Only growth of more than a third becomes a card.
const { cleanCopy, atCommit } = require('./copy.js');
const behind = require('./walled.js');
const { clean } = require('./clean-env.js');
const { home } = require('./config.js');
const { git } = require('./git.js');
const fs = require('fs'), path = require('path');
const { randomUUID } = require('crypto');
const cards = require('./cards.js');
const documents = require('./documents.js');
const journal = require('./journal.js');
const objectives = require('./objectives.js');
const register = require('./decision-register.js');
const { matches } = require('./paths.js');
const { packagesOf } = require('./plan-check.js');
const { serving } = require('./trace.js');
const { classes: { manifests: MANIFESTS, dependencies: LISTS } } = require('../schema/defaults.json');

const SCOPE = 'scope', THIRD = 1 / 3;
const list = text => text.split('\0').filter(Boolean);

// The first plan: each milestone as it was when it was first planned in full. One that is still rough has no packages to compare with. `moves`: core/objective-branch.js, look().
async function firstPlan(root, id, moves) {
  const texts = await objectives.blobs(root, moves.filter(m => ['start', 'plan'].includes(m.kind)).map(m => [m.commit, objectives.planFile(id)])), found = new Map();
  for (const t of texts) for (const m of (t && objectives.attempt(() => objectives.parsePlan(t, 'an earlier plan', id)).value)?.milestones ?? []) if (m.detail === 'full' && m.packages.length && !found.has(m.id)) found.set(m.id, m.packages.map(p => p.id));
  return new Set([...found.values()].flat());
}

// Added and removed lines of each integrated package. Lists that a tool writes are left out: one new part would look like a thousand lines.
async function linesOf(root, stand) {
  const found = new Map();
  for (const [name, p] of stand.packages) if (p.state === 'in') {
    const { stdout } = await git(['diff', '--numstat', '-z', '--no-renames', '--no-ext-diff', `${p.merge}^1`, p.merge, '--'], { cwd: root });
    found.set(name, list(stdout).reduce((n, l) => { const [plus, minus, file] = l.split('\t'); return LISTS.some(x => matches(x, file)) ? n : n + (+plus || 0) + (+minus || 0); }, 0));
  }
  return found;
}

// How much of it is new against the first plan: 0.5 is half as much again. Lines are compared only when everything of the first plan is there: before that, nobody knows how many it needs.
function growthOf(first, now, lines) {
  const more = [...now].filter(n => !first.has(n)), sum = names => names.reduce((n, x) => n + (lines.get(x) ?? 0), 0), planned = sum([...first]), all = sum([...lines.keys()]), complete = [...first].filter(n => now.has(n)).every(n => lines.has(n));
  const packages = { first: first.size, now: now.size, added: more }, changed = { first: complete ? planned : null, now: all };
  return { packages, lines: changed, part: Math.max(0, first.size ? now.size / first.size - 1 : 0, complete && planned ? all / planned - 1 : 0) };
}

// New parts from elsewhere in the files that name them: [{ name, file }]. A file that cannot be read as fields is named itself.
async function newParts(root, base, head, paths) {
  const found = [];
  for (const file of paths) {
    const m = MANIFESTS.find(x => matches(x.path, file));
    if (!m) continue;
    const texts = await objectives.blobs(root, [[base, file], [head, file]]), read = t => { try { const v = JSON.parse(t ?? '{}'); return m.fields.flatMap(f => v[f] && typeof v[f] === 'object' ? Object.keys(v[f]) : []); } catch { return null; } }, [before, after] = m.fields ? texts.map(read) : [null, null];
    if (before && after) found.push(...[...new Set(after)].filter(n => !before.includes(n)).map(name => ({ name, file }))); else if (texts[1] !== null) found.push({ name: file, file });
  }
  return found;
}

// Entry points that the target branch does not have, or null with the reason if the command of the profile gives no answer.
async function newEntryPoints(at, head, signal, warnings = []) {
  const { root, profile, target } = at;
  if (!profile.entryPoints) return { found: [], why: null };
  const control = await behind.control(at), copy = await cleanCopy(root, head, signal).catch(async e => { await control.close(); throw e; }), log = home('state', 'runs', `${profile.project}-scope-${randomUUID()}.log`);
  fs.mkdirSync(path.dirname(log), { recursive: true });
  try {
    const place = { root: copy.root, env: clean(process.env).env, control, log, signal }, now = await documents.entryPoints(profile, place), before = now.why ? now : await atCommit(copy.root, head, target.commit, () => documents.entryPoints(profile, place));
    // A target branch without any yet is no fault: everything is new then.
    return now.why ? { found: [], why: now.why } : { found: now.list.filter(n => !(before.list ?? []).includes(n)), why: null };
  } finally { await control.close(); warnings.push(...control.warnings); copy.remove(); fs.rmSync(log, { force: true }); }
}

// The comparison. `seen`: core/scheduler.js, see(). `reviews`: the review records of the integrated packages.
async function compare(at, id, { contract, plan, stand }, { reviews = [], signal, warnings } = {}) {
  const { root, target, profile } = at, head = stand.head, served = serving(plan, contract), first = await firstPlan(root, id, stand.moves), lines = await linesOf(root, stand);
  const paths = list((await git(['diff', '--name-only', '-z', '--no-renames', '--no-ext-diff', `${target.commit}...${head}`, '--'], { cwd: root })).stdout), decided = await register.at(root, head);
  const [profileText] = await objectives.blobs(root, [[head, 'wizzed.json']]), components = (() => { try { return JSON.parse(profileText).components.map(c => c.id).filter(c => !profile.components.some(x => x.id === c)); } catch { return []; } })();
  const parts = await newParts(root, target.commit, head, paths), entries = await newEntryPoints(at, head, signal, warnings);
  // The words of the contract, of the plan and of the decisions that hold. What none of them names, nobody designed.
  const records = await objectives.blobs(root, decided.filter(e => e.status === 'active').map(e => [head, e.file])), excluded = contract.exclusions.join('\n');
  const words = [JSON.stringify([contract.request, contract.outcome, contract.acceptance]), JSON.stringify(packagesOf(plan).map(p => [p.title, p.goal, p.acceptance])), ...records.filter(Boolean)], named = n => words.some(t => documents.names(t, n));
  const fresh = [...components.map(name => ({ kind: 'component', name })), ...parts.map(p => ({ kind: 'dependency', name: p.name })), ...entries.found.map(name => ({ kind: 'entry point', name }))].filter(x => !named(x.name)).map(x => ({ ...x, excluded: documents.names(excluded, x.name) || (x.kind === 'dependency' && contract.mandate.newDependencies === 'refuse') }));
  return {
    commit: head, revision: plan.revision, unlinked: [...served].filter(([, s]) => !s.items.length).map(([name]) => name), fresh, unread: entries.why,
    ...growthOf(first, new Set(packagesOf(plan).map(p => p.id)), lines), beyond: reviews.flatMap(r => (r.beyondScope ?? []).map(b => ({ package: r.package, ...b }))),
  };
}

const percent = part => Math.round(part * 100);
// Growth is asked about again only when another third was added.
const stepOf = part => part > THIRD ? Math.floor((part + 1e-9) / THIRD) : 0;
function cardsFor(project, id, found) {
  const asked = [], where = key => ({ project, objective: id, key }), wait = { blocks: [], costOfWaiting: 'nothing waits, the work goes on' };
  if (stepOf(found.part)) {
    const { packages: p, lines: l } = found;
    asked.push(cards.ask(where(['growth', stepOf(found.part)]), { about: 'growth', reason: 'outside-mandate', fact: 'more than a third above the first plan', question: `${id} grew by ${percent(found.part)} % against its first plan. Is that right?`,
      proof: [`Packages: ${p.first} in the first plan, ${p.now} now${p.added.length ? ` (new: ${p.added.join(', ')})` : ''}`, ...(l.first === null ? [] : [`Changed lines: ${l.first} by the packages of the first plan, ${l.now} by all`])], ...wait }));
  }
  for (const x of found.fresh.filter(f => f.excluded)) asked.push(cards.ask(where(['excluded', x.kind, x.name]), { about: 'growth', reason: 'outside-mandate', fact: `${x.kind} ${x.name}`, question: `The ${x.kind} "${x.name}" is new, and the contract excludes it. Is it right all the same?`, proof: [`It is on the branch of ${id}, and no decision names it`], ...wait }));
  return asked;
}

const lines = found => [
  ...found.unlinked.map(n => `${n} serves no acceptance item`), ...found.fresh.map(f => `New and in no design: ${f.kind} ${f.name}`), ...found.beyond.map(b => `${b.package} does more than was asked: ${b.what}${b.path ? ` (${b.path})` : ''}`),
  ...(found.unread ? [`Whether there are new entry points is not known: ${found.unread}`] : []),
  `Growth against the first plan: ${percent(found.part)} % (packages ${found.packages.first} → ${found.packages.now}${found.lines.first === null ? '' : `, changed lines ${found.lines.first} → ${found.lines.now}`})`,
];

const store = (at, id, found) => journal.append({ project: at.profile.project, objective: id }, { action: SCOPE, key: `${found.revision}@${found.commit}`, phase: 'note', commit: found.commit, result: found });
// The last comparison that was stored, or null.
const last = (entries) => entries.findLast(e => e.action === SCOPE)?.result ?? null;

module.exports = { compare, cardsFor, firstPlan, growthOf, stepOf, store, last, lines };
