'use strict';
// The project profile, wizzed.json (Spec 01, section 5.1).
const fs = require('fs'), path = require('path');
const { isDeepStrictEqual } = require('util');
const { EXIT, WzError } = require('./envelope.js');
const { repositoryRoot, targetBranch, fileAt } = require('./git.js');
const { probe } = require('./needs.js');
const adapters = require('./adapters.js');
const bans = require('./bans.js');
const focus = require('./focus.js');
const { controller } = require('./process-tree.js');
const documents = require('./documents.js');
const gapsOf = require('./gaps.js');
const levels = require('./levels.js');
const packs = require('./packs.js');
const proof = require('./proof.js');
const schemaCheck = require('./schema-check.js');
const workplace = require('./workplace.js');

const FILE = 'wizzed.json', OWN = 'wz.';

// Faults that a schema cannot express: names used twice, names that lead nowhere, unreadable patterns.
function contradictions(profile) {
  const found = [], fault = (place, message) => found.push({ path: place, message });
  for (const list of ['components', 'checks']) {
    profile[list].forEach(({ id }, i) => {
      if (profile[list].findIndex(x => x.id === id) < i) fault(`${list}[${i}].id`, `"${id}" is already used`);
    });
  }
  profile.checks.forEach((c, i) => { if (c.id.startsWith(OWN)) fault(`checks[${i}].id`, `"${c.id}" is not allowed: "${OWN}" begins the names of Wizzed's own checks`); });
  const declared = (place, names, table, where) => names.forEach((n, i) => {
    if (!table.includes(n)) fault(`${place}[${i}]`, `"${n}" is not declared under ${where}`);
  });
  const needs = Object.keys(profile.needs), components = profile.components.map(c => c.id);
  profile.checks.forEach((c, i) => declared(`checks[${i}].needs`, c.needs, needs, 'needs'));
  (profile.prepare ?? []).forEach((c, i) => declared(`prepare[${i}].needs`, c.needs, needs, 'needs'));
  if (profile.impact) declared('impact.needs', profile.impact.needs, needs, 'needs');
  profile.components.forEach((c, i) => (c.packsLeftOut ?? []).forEach(({ pack }, j) => { if (c.packs.includes(pack)) fault(`components[${i}].packsLeftOut[${j}].pack`, `"${pack}" is also entered under packs`); }));
  (profile.documents ?? []).forEach((d, i) => declared(`documents[${i}].components`, d.components, components, 'components'));
  for (const fact of Object.keys(profile.factPaths)) if (!Object.hasOwn(profile.facts, fact)) fault(`factPaths.${fact}`, 'is not declared under facts');
  for (const [name, need] of Object.entries(profile.needs)) {
    try { new RegExp(need.match, 'm'); } catch (e) { fault(`needs.${name}.match`, `is not a valid pattern: ${e.message}`); }
  }
  return found;
}

const parse = (text, label = FILE) => schemaCheck.parse('profile', text, label, contradictions);

// The file in the worktree. It counts only once it is on the target branch.
function draft(root) {
  try { return fs.readFileSync(path.join(root, FILE), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

// The profile that counts, as it is written: the one on the target branch (R1-06). { profile, target: { branch, ref, commit } }
async function read(root) {
  const target = await targetBranch(root), text = await fileAt(root, target.commit, FILE);
  if (text === null) {
    throw new WzError(EXIT.wrongUse, 'NO_PROFILE', `The target branch ${target.branch} of this project has no ${FILE}`,
      draft(root) === null ? 'wz changes nothing in a project without a profile' : `The ${FILE} here counts as soon as it is merged into ${target.branch}`);
  }
  const profile = parse(text, `${FILE} on ${target.branch}`);
  if (profile.targetBranch !== target.branch) {
    throw new WzError(EXIT.wrongUse, 'TARGET_DIFFERS', `Git names ${target.branch} as the target branch, but the profile there names ${profile.targetBranch}`,
      `Correct the profile, or on this device: git config wizzed.targetBranch ${profile.targetBranch}`);
  }
  return { profile, target };
}

// The same with what its packs add. Everything that checks or judges a change uses this one.
const whole = (root, { profile, target }) => packs.applied(root, target.commit, profile, text => parse(text, `${FILE} on ${target.branch} with its packs`));
async function load(root) {
  const found = await read(root);
  const profile = await whole(root, found);
  return { ...found, profile: profile.workplace ? { ...profile, workplacePaths: await workplace.protectedPaths(root, found) } : profile };
}

// A named document that is not there is a fault of the file too (section 5.15), but it needs the files to be seen.
function requireDocuments(profile, files, label) {
  const absent = documents.absent(profile, files);
  if (absent.length) throw schemaCheck.invalid(label, absent.map(a => ({ path: a.place, message: `no file matches "${a.pattern}"` })));
}

const unknownFacts = profile => Object.keys(profile.facts).filter(f => profile.facts[f] === 'unknown');

// The project in this folder, or null if there is none that can be read.
async function nameHere(cwd) {
  try { return (await read(await repositoryRoot(cwd))).profile.project; } catch (e) { if (e instanceof WzError) return null; throw e; }
}

const profileCommand = {
  usage: 'wz profile [--check] [--gaps] | --bans | --budget [--focus <project> | --until-consumed <project> | --withdraw <focus|until-consumed>] | --level <0-3> --pack <pack> | --component <component> --reason <text>',
  summary: 'Shows the profile of the target branch; with --check it also tries every need, names missing kinds of proof and of documentation, and reads the files in the worktree; --gaps names missing packs, traits and tools and shows the levels; --level records a level that the owner decides; --bans shows what no agent may do on this device, and takes the yes of the owner to a new version; --budget shows what may start by itself on this device, and takes the core focus of the week and the word to go on until the limit is consumed',
  words: [0, 0],
  options: { check: { type: 'boolean' }, gaps: { type: 'boolean' }, bans: { type: 'boolean' }, budget: { type: 'boolean' }, focus: { type: 'string' }, 'until-consumed': { type: 'string' }, withdraw: { type: 'string' }, level: { type: 'string' }, pack: { type: 'string' }, component: { type: 'string' }, reason: { type: 'string' } },
  async run({ options, cwd }) {
    const { check, gaps, level, pack, component, reason } = options, stray = ['pack', 'component', 'reason'].find(o => options[o] !== undefined);
    const wrong = message => new WzError(EXIT.wrongUse, 'WRONG_USE', message, this.usage);
    if (options.bans && Object.keys(options).some(o => o !== 'bans' && o !== 'json')) throw wrong('--bans stands alone');
    if (options.bans) return bans.command(adapters.list()); // It belongs to the device, so it needs no project.
    const ofBudget = ['focus', 'until-consumed', 'withdraw'], loose = ofBudget.find(o => options[o] !== undefined);
    if (loose && !options.budget) throw wrong(`--${loose} belongs to --budget`);
    if (options.budget && Object.keys(options).some(o => !['budget', 'json', ...ofBudget].includes(o))) throw wrong('--budget stands alone');
    if (options.budget) return focus.command(options, await nameHere(cwd)); // It belongs to the device too.
    if (level !== undefined && (check || gaps)) throw wrong('--level stands alone');
    if (level === undefined && stray) throw wrong(`--${stray} belongs to --level`);
    const root = await repositoryRoot(cwd), here = draft(root);
    if (level !== undefined) return levels.set({ root, ...await read(root) }, { level, pack, component, reason });
    const readHere = async () => { const label = `${FILE} in the worktree`, value = parse(here, label); requireDocuments(value, await documents.filesHere(root), label); return value; };
    if (check) { const errors = (await packs.here(root)).flatMap(p => p.errors); if (errors.length) throw new WzError(EXIT.wrongUse, errors[0].code, errors[0].message, errors[0].hint, { errors }); }
    let found;
    try { found = await read(root); } catch (e) {
      if (check && e.code === 'NO_PROFILE' && here !== null) await readHere(); // Its faults come first.
      throw e;
    }
    const { profile, target } = found, unknown = unknownFacts(profile), warnings = [], errors = [], needs = [];
    const all = check ? await whole(root, found) : profile;
    let missing = [], unproven = [], documented = { warnings: [], lines: [] }, proven = documented;
    if (unknown.length) warnings.push({ code: 'UNKNOWN_FACTS', message: `Not known: ${unknown.join(', ')}`, hint: 'An unknown fact raises the class of a change' });
    if (check) {
      const files = [...(await documents.tree(root, target.commit)).keys()];
      requireDocuments(profile, files, `${FILE} on ${target.branch}`);
      if (here !== null && !isDeepStrictEqual(await readHere(), profile)) {
        warnings.push({ code: 'PROFILE_DIFFERS', message: `The ${FILE} here differs from the one on ${target.branch}, which counts` });
      }
      missing = documents.missing(profile, files);
      documented = documents.report(missing);
      unproven = proof.missing(all, files);
      proven = proof.report(unproven);
      warnings.push(...proven.warnings, ...documented.warnings);
    }
    if (check && Object.keys(all.needs).length) {
      const control = await controller();
      try {
        for (const [name, need] of Object.entries(all.needs)) needs.push(await probe(name, need, { cwd: root, control }));
      } finally { await control.close(); }
      warnings.push(...control.warnings);
      for (const n of needs) if (!n.present) errors.push({ code: 'NEED_ABSENT', message: n.message });
    }
    const lacks = gaps ? await gapsOf.report({ root, profile, target }) : null;
    if (lacks) { warnings.push(...lacks.warnings); errors.push(...lacks.errors.filter(e => !errors.some(x => x.message === e.message))); }
    return {
      data: { profile, target, unknownFacts: unknown, needs, missingProof: unproven, missingDocuments: missing, ...lacks?.data }, warnings, errors, exitCode: errors.length ? EXIT.notReady : EXIT.done,
      text: [`${profile.project}, from ${target.ref} at ${target.commit.slice(0, 12)}`, JSON.stringify(profile, null, 2), ...needs.filter(n => n.present).map(n => n.message), ...proven.lines, ...documented.lines, ...lacks?.lines ?? []].join('\n'),
    };
  },
};

module.exports = { FILE, parse, read, load, unknownFacts, profileCommand };
