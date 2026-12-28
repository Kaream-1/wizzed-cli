'use strict';
// The files of the objective layer (Spec 03, sections 3.1 to 3.3 and 3.6): contract, plan, goals and interface contract. What a schema
// cannot express is checked here. Whether a contract counts is told by approval.js, whether a plan holds by plan-check.js.
const fs = require('fs'), path = require('path');
const { git, readObjects } = require('./git.js');
const documents = require('./documents.js');
const { CHECK } = require('./packages.js');
const schemaCheck = require('./schema-check.js');

const GOALS = '.wizzed/goals.json', STRONG = 3;
const PLACE = /^\.wizzed\/objectives\/([^/]+)\/contract\.json$/, INTERFACE = /^contracts\/([^/]+)\.json$/;
const contractFile = id => `.wizzed/objectives/${id}/contract.json`, planFile = id => `.wizzed/objectives/${id}/plan.json`, interfaceFile = name => `contracts/${name}.json`;
const branchOf = id => `wz/obj/${id}`;
const MOVE = 'objective', BEGIN = 'objective-begin'; // Actions of the journal: wz moved this branch, or made the commit where a package begins.

// Names that a list uses twice.
const twice = (list, place, field = 'id') => list.flatMap((x, i) => list.findIndex(y => y[field] === x[field]) < i ? [{ path: `${place}[${i}].${field}`, message: `"${x[field]}" is already used` }] : []);
const like = (field, value, wanted, what) => value === wanted ? [] : [{ path: field, message: `must be "${wanted}", like the name of the ${what}` }];

// Assumptions that must be settled before a yes, because the outcome depends on them. One that says whether it can be undone stands in the register instead
// and holds back only what needs it (section 3.14).
const unsettled = contract => contract.assumptions.filter(a => a.changesOutcome && a.status !== 'confirmed' && (a.canUndo === undefined || a.status === 'wrong'));
const WITH_NAME = ['reason', 'ifWrong', 'howToChange', 'canUndo', 'dependsOnIt', 'source'];

const parseContract = (text, label, id) => schemaCheck.parse('contract', text, label, c => {
  const { mandate: m } = c, found = [...like('id', c.id, id, 'folder'), ...twice(c.acceptance, 'acceptance'), ...twice(c.assumptions.filter(a => a.id), 'assumptions')], fault = (place, message) => found.push({ path: place, message });
  if (m.maxClass === 'protected' && !m.protectedPaths) fault('mandate.protectedPaths', 'is missing: "protected" is valid only with a list of the paths meant');
  if (m.maxClass !== 'protected' && m.protectedPaths) fault('mandate.protectedPaths', `is there, but maxClass is "${m.maxClass}"`);
  if (c.qualities?.strong.length > STRONG) fault('qualities.strong', `has ${c.qualities.strong.length} entries, at most ${STRONG} can be strong`);
  c.assumptions.forEach((a, i) => {
    const missing = WITH_NAME.filter(f => a[f] === undefined);
    if (a.id && missing.length) fault(`assumptions[${i}]`, `"${a.id}" has a name, so it goes into the register and needs ${missing.join(', ')} too`);
    if (!a.id && a.canUndo !== undefined) fault(`assumptions[${i}].id`, 'is missing: one that says whether it can be undone goes into the register');
  });
  if (c.approved) for (const a of unsettled(c)) fault('approved', `cannot be true: the assumption "${a.text}" would change the outcome and is ${a.status}`);
  return found;
});

const parsePlan = (text, label, id) => schemaCheck.parse('plan', text, label, p => like('objective', p.objective, id, 'folder'));
const parseGoals = (text, label) => schemaCheck.parse('goals', text, label, g => twice(g.goals, 'goals'));

const parseInterface = (text, label, name) => schemaCheck.parse('interface', text, label, c => {
  const sides = [c.owner, ...c.users], found = [...like('name', c.name, name, 'file'), ...twice(c.tests, 'tests', 'component'), ...twice(c.tests, 'tests', 'check')];
  c.users.forEach((u, i) => { if (u === c.owner) found.push({ path: `users[${i}]`, message: `"${u}" is the owner, and nobody else would use it` }); });
  for (const s of sides) if (!c.tests.some(t => t.component === s)) found.push({ path: 'tests', message: `"${s}" has no test, so nobody would see when this side breaks` });
  c.tests.forEach((t, i) => { if (!sides.includes(t.component)) found.push({ path: `tests[${i}].component`, message: `"${t.component}" is neither the owner nor a user` }); });
  return found;
});

// Of an interface contract, what does not fit to the project: components, files and checks. `files` are all files at the same place.
// The check of each side has to run when the contract or an example changes. Otherwise one side could change it and nobody would notice.
function misfits(found, profile, files, matches) {
  const faults = [], there = new Set(files), fault = (place, message) => faults.push({ path: place, message });
  const named = [['definition', found.definition], ...['examples', 'failures'].flatMap(k => found[k].flatMap((x, i) => x.file ? [[`${k}[${i}].file`, x.file]] : []))];
  for (const [place, file] of named) if (!there.has(file)) fault(place, `there is no file ${file}`);
  found.tests.forEach((t, i) => {
    if (!profile.components.some(c => c.id === t.component)) fault(`tests[${i}].component`, `the profile has no component "${t.component}"`);
    const check = profile.checks.find(c => c.id === t.check);
    if (!check) return fault(`tests[${i}].check`, `the profile has no check "${t.check}"`);
    const deaf = [...new Set([interfaceFile(found.name), ...named.map(([, f]) => f)])].filter(f => !check.when.some(w => matches(w, f)));
    if (deaf.length) fault(`tests[${i}].check`, `"${t.check}" does not run when ${deaf.join(', ')} changes`);
  });
  return faults;
}

// A place where these files can lie: { label, files, read(paths) → Map path → text }. A file that is not there is not in the Map.
async function atCommit(root, commit, label) {
  const { stdout } = await git(['ls-tree', '-r', '--full-tree', '--name-only', '-z', commit], { cwd: root });
  return { label, files: stdout.split('\0').filter(Boolean), read: paths => blobs(root, paths.map(p => [commit, p])).then(all => new Map(paths.flatMap((p, i) => all[i] === null ? [] : [[p, all[i]]]))) };
}

async function inWorktree(root) {
  const files = [...await documents.filesHere(root)], there = new Set(files);
  return { label: 'the worktree', files, read: async paths => new Map(paths.filter(p => there.has(p)).map(p => [p, fs.readFileSync(path.join(root, p), 'utf8')])) };
}

// The texts of files in commits, for pairs [commit, path], asked at once. null for one that is not there.
const blobs = async (root, pairs) => (await readObjects(root, pairs.map(p => p.join(':')))).map(o => o?.type === 'blob' ? o.data.toString('utf8') : null);

const objectivesIn = view => view.files.flatMap(f => PLACE.exec(f)?.[1] ?? []).sort();
const interfacesIn = view => view.files.flatMap(f => INTERFACE.exec(f)?.[1] ?? []).sort();

// { value } or { faults }: one broken file must not hide the others.
function attempt(work) {
  try { return { value: work() }; } catch (e) { if (!['INVALID_FILE', 'UNKNOWN_VERSION'].includes(e.code)) throw e; return { faults: e.errors }; }
}

module.exports = { CHECK, GOALS, MOVE, BEGIN, contractFile, planFile, interfaceFile, branchOf, unsettled, parseContract, parsePlan, parseGoals, parseInterface, misfits, atCommit, inWorktree, blobs, objectivesIn, interfacesIn, attempt };
