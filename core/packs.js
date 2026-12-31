'use strict';
// Packs (Spec 06, section 3.1; R3-13, R3-16): a skill plus pack.json. One of the project lies in .agents/skills/<pack>/ and counts only from
// the target branch, one that ships with Wizzed in packs/<pack>/ of the release. A pack adds checks and raises classes. Its format has no
// way to remove a check or to lower a class.
const fs = require('fs'), path = require('path');
const { EXIT, WzError } = require('./envelope.js');
const { readObjects } = require('./git.js');
const { capture } = require('./process.js');
const { matches } = require('./paths.js');
const documents = require('./documents.js');
const engines = require('./engines.js');
const schemaCheck = require('./schema-check.js');

const FOLDER = '.agents/skills', SHARED = 'packs', PLACE = /^\.agents\/skills\/([^/]+)\/pack\.json$/;
const OWN = '{pack}', COMPONENT = '{component}'; // In the words of a check or a need: the folder of its pack, and in a need that of the component.
const LIMIT = 30_000, ASK_LIMIT = 120_000;

// --- Versions ---

const compare = (a, b) => { const [x, y] = [a, b].map(v => v.split('.').map(Number)); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0); return 0; };
const HOLDS = { '>=': n => n >= 0, '<=': n => n <= 0, '>': n => n > 0, '<': n => n < 0, '=': n => n === 0 };
// ">=3.0 <4": every part has to hold.
const inRange = (version, range) => range.split(' ').every(part => { const [, sign, limit] = part.match(/^([<>=]+)(.+)$/); return HOLDS[sign](compare(version, limit)); });

// The version of the technology in this project, or null if nobody can tell it. The first group of `match` is the version.
async function versionIn(root, { versions }, env = process.env) {
  if (!versions) return null;
  try {
    const { exitCode, stdout, stderr } = await capture(versions.probe, { cwd: root, env, timeout: LIMIT });
    return exitCode === 0 ? `${stdout}\n${stderr}`.match(new RegExp(versions.match, 'm'))?.[1]?.match(/^\d+(\.\d+)*/)?.[0] ?? null : null;
  } catch (e) { if (e instanceof WzError) return null; throw e; }
}

// --- One pack ---

// The head of a skill: name and description. How good its text is, other checks say.
function headOf(skill) {
  const head = skill.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/)?.[1] ?? '';
  return { name: head.match(/^name:[ \t]*["']?(.*?)["']?[ \t]*\r?$/m)?.[1] ?? null, described: /^description:[ \t]*\S/m.test(head) };
}

const groupsOf = pattern => new RegExp(`${pattern}|`, 'm').exec('').length - 1;

// What the schema cannot express. `known` are the names of the engines of the release.
function faults(pack, { id, skill, known }) {
  const found = [], fault = (place, message) => found.push({ path: place, message });
  if (pack.id !== id) fault('id', `must be "${id}", like the name of the folder`);
  if (skill === null) fault('', 'there is no SKILL.md beside it: a pack is a skill plus pack.json');
  else {
    const { name, described } = headOf(skill);
    if (name !== id) fault('', `the name in SKILL.md must be "${id}", not ${JSON.stringify(name)}`);
    if (!described) fault('', 'SKILL.md has no description, so no session would load it');
  }
  const pattern = (place, text, group) => {
    try { if (group && !groupsOf(text)) fault(place, 'needs a group in round brackets that holds the version'); else new RegExp(text, 'm'); } catch (e) { fault(place, `is not a valid pattern: ${e.message}`); }
  };
  if (pack.versions) {
    pattern('versions.match', pack.versions.match, true);
    if (!inRange(pack.versions.tested, pack.versions.range)) fault('versions.tested', `${pack.versions.tested} is outside the range ${pack.versions.range}`);
  }
  for (const [name, need] of Object.entries(pack.needs)) pattern(`needs.${name}.match`, need.match);
  if (pack.type !== 'practice' && !pack.sources.length) fault('sources', `is empty: a pack of the type "${pack.type}" names where its knowledge comes from`);
  // Only programs of Wizzed's list, or tools of the project that `needs` asks for (R3-16). A pack brings none itself.
  pack.engines.forEach((e, i) => { if (!known.includes(e)) fault(`engines[${i}]`, `"${e}" is not in the list of engines of this wz. A pack cannot bring a program itself`); });
  const undeclared = program => program.startsWith(engines.PREFIX) && !pack.engines.includes(program.slice(engines.PREFIX.length));
  for (const [name, need] of Object.entries(pack.needs)) if (undeclared(need.probe[0])) fault(`needs.${name}.probe`, `"${need.probe[0]}" is not declared under engines`);
  pack.checks.forEach((c, i) => {
    const place = `checks[${i}]`, [program] = c.run, declared = c.needs.filter(n => Object.hasOwn(pack.needs, n));
    if (pack.checks.findIndex(x => x.id === c.id) < i) fault(`${place}.id`, `"${c.id}" is already used`);
    c.needs.forEach((n, j) => { if (!declared.includes(n)) fault(`${place}.needs[${j}]`, `"${n}" is not declared under needs`); });
    (c.engines ?? []).forEach((e, j) => { if (!pack.engines.includes(e)) fault(`${place}.engines[${j}]`, `"${e}" is not declared under engines`); });
    if (undeclared(program)) fault(`${place}.run`, `"${program}" is not declared under engines`);
    else if (!program.startsWith(engines.PREFIX) && !declared.some(n => pack.needs[n].probe[0] === program)) fault(`${place}.run`, `starts "${program}", which is neither an engine nor a program that one of its needs asks for`);
  });
  pack.riskRules.forEach((r, i) => {
    if (!r.asks) return;
    const place = `riskRules[${i}]`, [program] = r.asks;
    if (undeclared(program)) fault(`${place}.asks`, `"${program}" is not declared under engines`);
    else if (!program.startsWith(engines.PREFIX)) fault(`${place}.asks`, `starts "${program}", which is not an engine`);
    (r.engines ?? []).forEach((e, j) => { if (!pack.engines.includes(e)) fault(`${place}.engines[${j}]`, `"${e}" is not declared under engines`); });
  });
  return found;
}

const parse = (text, label, about) => schemaCheck.parse('pack', text, label, p => faults(p, { known: engines.list().engines.map(e => e.id), ...about }));

// { id, source, folder, pack, errors }. One that cannot be read has no `pack`, and the others still count.
function entry(id, source, folder, text, skill) {
  try { return { id, source, folder, pack: parse(text, `${folder}/pack.json`, { id, skill }), errors: [] }; } catch (e) {
    if (!['INVALID_FILE', 'UNKNOWN_VERSION'].includes(e.code)) throw e;
    return { id, source, folder, pack: null, errors: e.errors };
  }
}

// --- All packs ---

const textAt = file => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (['ENOENT', 'ENOTDIR'].includes(e.code)) return null; throw e; } };

// Those that ship with Wizzed.
function shipped(release = engines.RELEASE) {
  let names;
  try { names = fs.readdirSync(path.join(release, SHARED)); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  return names.sort().map(id => [id, path.join(release, SHARED, id)]).map(([id, folder]) => [id, folder, textAt(path.join(folder, 'pack.json'))]).filter(([, , text]) => text !== null)
    .map(([id, folder, text]) => entry(id, 'wizzed', folder, text, textAt(path.join(folder, 'SKILL.md'))));
}

// Those of the project at a commit.
async function ofProject(root, commit) {
  const files = [...(await documents.tree(root, commit)).keys()], ids = files.flatMap(f => PLACE.exec(f)?.[1] ?? []).sort();
  const read = await readObjects(root, ids.flatMap(id => ['pack.json', 'SKILL.md'].map(f => `${commit}:${FOLDER}/${id}/${f}`))), text = i => read[i]?.type === 'blob' ? read[i].data.toString('utf8') : null;
  return ids.map((id, i) => entry(id, 'project', `${FOLDER}/${id}`, text(2 * i) ?? '', text(2 * i + 1)));
}

// Those in the worktree, for somebody who is writing one.
async function here(root) {
  const ids = (await documents.filesHere(root)).flatMap(f => PLACE.exec(f)?.[1] ?? []).sort();
  return ids.map(id => entry(id, 'project', `${FOLDER}/${id}`, textAt(path.join(root, FOLDER, id, 'pack.json')) ?? '', textAt(path.join(root, FOLDER, id, 'SKILL.md'))));
}

// Every pack that a project can name: id → entry. A pack that moved from the project into Wizzed is there twice for a while; that of the project counts.
async function all(root, commit) {
  return new Map([...shipped(), ...await ofProject(root, commit)].map(e => [e.id, e]));
}

// --- What the named packs add to a profile ---

const named = profile => [...new Set(profile.components.flatMap(c => c.packs))];
const absent = id => ({ code: 'PACK_MISSING', message: `The profile names the pack "${id}", but this project has none of that name on its target branch, and this wz brings none`, hint: `Bring ${FOLDER}/${id}/ onto the target branch, update wz, or take the name out of the profile` });

// What a pack needs for one component: [[name, need]]. A probe runs in the folder of the project. One that asks about the component has
// an answer, and so a name, for each.
const about = need => need.probe.some(w => w.includes(COMPONENT));
const needName = ({ id, pack }, n, component) => `${id}/${n}${about(pack.needs[n]) ? `/${component.id}` : ''}`;
const needsFor = (entry, component) => Object.entries(entry.pack.needs).map(([n, need]) => [needName(entry, n, component), { ...need, probe: need.probe.map(w => w.replaceAll(OWN, entry.folder).replaceAll(COMPONENT, component.path)) }]);

// The parts of one pack for one component. All paths of a pack begin at the folder of the component.
function partsFor(entry, component) {
  const { id, source, folder, pack } = entry, inside = p => component.path === '.' ? p : path.posix.join(component.path, p);
  return {
    needs: needsFor(entry, component),
    checks: pack.checks.map(c => {
      const cwd = inside(c.cwd), own = source === 'project' ? path.posix.relative(cwd, folder) : folder;
      return { ...c, id: `${id}.${c.id}.${component.id}`, cwd, when: c.when.map(inside), needs: c.needs.map(n => needName(entry, n, component)), run: c.run.map(w => w.replaceAll(OWN, own)), ...(c.pictures && { pictures: c.pictures.map(inside) }) };
    }),
    rules: pack.riskRules.map(r => ({ pack: id, class: r.class, when: r.when.map(inside), ...(r.asks && { asks: r.asks.map(w => w.replaceAll(OWN, folder).replaceAll(COMPONENT, component.path)), engines: r.engines ?? [] }) })),
    markers: pack.weakenedTestMarkers,
    kinds: pack.evidenceKinds ?? [],
  };
}

// The profile with everything that its packs add. `check(text)` reads the result like a profile, so that names are used only once.
// A pack that is missing or broken stops the work: a stricter rule must not vanish unseen.
async function applied(root, commit, profile, check) {
  const names = named(profile);
  if (!names.length) return profile;
  const found = await all(root, commit), errors = names.flatMap(id => found.has(id) ? found.get(id).errors : [absent(id)]);
  if (errors.length) throw new WzError(EXIT.wrongUse, errors[0].code, errors[0].message, errors[0].hint, { errors });
  const parts = profile.components.flatMap(c => c.packs.map(id => partsFor(found.get(id), c))), every = field => parts.flatMap(p => p[field]);
  const together = check(JSON.stringify({
    ...profile, needs: { ...profile.needs, ...Object.fromEntries(every('needs')) }, checks: [...profile.checks, ...every('checks')],
    tests: { ...profile.tests, skipMarkers: [...new Set([...profile.tests.skipMarkers ?? [], ...every('markers')])] },
  }));
  return { ...together, packRules: every('rules'), evidenceKinds: [...new Set(every('kinds'))] };
}

// --- Rules that look at the change itself ---

const COULD_NOT = 'could not be told';

// A rule with `asks` counts only if its command says so: it ends with 0 for no and with 1 for yes, and its first line is the reason. Every
// other end counts as yes, because a comparison that broke down must not make a change look harmless. It runs in the folder of the project and
// reads the files through Git: WZ_COMMIT is the commit in question, and without it the files as they lie here count.
async function answer(rule, { root, base, commit, env }) {
  try {
    const { words, env: own } = await engines.command(rule.asks, env), given = await engines.forScript(rule.engines, env);
    const { WZ_COMMIT: _, ...rest } = own;
    const { exitCode, stdout, stderr } = await capture(words, { cwd: root, env: { ...rest, ...given, WZ_BASE: base, ...(commit && { WZ_COMMIT: commit }) }, timeout: ASK_LIMIT });
    if (exitCode === 0) return null;
    const [first] = (exitCode === 1 ? stdout : stderr || stdout).split(/\r?\n/).filter(Boolean);
    return exitCode === 1 ? first ?? 'yes' : `${COULD_NOT}: ${first ?? `ended with ${exitCode}`}`;
  } catch (e) { if (e instanceof WzError) return `${COULD_NOT}: ${e.message}`; throw e; }
}

// The profile with an answer in each such rule that these paths touch, as `says`. core/class.js leaves out one without an answer.
async function asked(profile, paths, { root, base, commit = null, env = process.env }) {
  const rules = profile.packRules ?? [];
  if (!rules.some(r => r.asks)) return profile;
  return { ...profile, packRules: (await Promise.all(rules.map(async r => {
    if (!r.asks || !r.when.some(w => paths.some(p => matches(w, p)))) return r;
    const says = await answer(r, { root, base, commit, env });
    return says === null ? null : { ...r, says };
  }))).filter(Boolean) };
}

// Where the named packs of a project lie: evidence from before they changed does not count.
const placesOf = profile => named(profile).map(id => `${FOLDER}/${id}`);

module.exports = { FOLDER, SHARED, inRange, versionIn, parse, shipped, here, all, named, absent, needsFor, applied, asked, placesOf };
