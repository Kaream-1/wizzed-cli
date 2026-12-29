'use strict';
// The user journeys of a product, journeys.json (Spec 03, section 3.9; R3-36, R3-37, R3-47). What each journey says is for people. Code looks at what can be
// compared: whether each kind of user, each area of the current description, each component and each item of a contract is on a way that somebody walks,
// or stands in the list as a gap with a reason. Code cannot tell what a user sees, so what nobody sees is such a gap too.
const { matches } = require('./paths.js');
const behaviour = require('./behaviour.js');
const documents = require('./documents.js');
const markdown = require('./markdown.js');
const schemaCheck = require('./schema-check.js');
const objectives = () => require('./objectives.js'); // Later, because it needs files that need this one.

const FILE = 'journeys.json', fileOf = profile => profile.journeys ?? FILE;
const AREA = 'area:', NAMES = { user: id => `user:${id}`, area: id => `${AREA}${id}`, component: id => `component:${id}`, item: (objective, id) => `${objective}/${id}` };
const CHECK = 'check:', checkOf = j => j.check ? j.check.replace(new RegExp(`^${CHECK}`), '') : null;

// Names used twice, and a user that the list does not have.
function contradictions({ users, journeys }) {
  const found = [], twice = (list, place) => list.forEach((x, i) => { if (list.findIndex(y => y.id === x.id) < i) found.push({ path: `${place}[${i}].id`, message: `"${x.id}" is already used` }); });
  twice(users, 'users'); twice(journeys, 'journeys');
  journeys.forEach((j, i) => { if (!users.some(u => u.id === j.user)) found.push({ path: `journeys[${i}].user`, message: `"${j.user}" is not declared under users` }); });
  return found;
}
const parse = (text, label = FILE) => schemaCheck.parse('journeys', text, label, contradictions);

// The list at one commit: { there, value, faults }. `files`: the names of all files there.
async function read(root, profile, commit, files) {
  const file = fileOf(profile);
  if (!files.includes(file)) return { there: false, value: null, faults: null };
  const [text] = await objectives().blobs(root, [[commit, file]]), { value, faults } = objectives().attempt(() => parse(text, file));
  return { there: true, value: faults ? null : value, faults: faults ?? null };
}

// What no journey covers and no gap explains: [{ name, message }]. `items`: { objective, id, statement }
function uncovered({ users, journeys, gaps = [] }, { components = [], areas = [], items = [] }) {
  const covered = new Set([...journeys.flatMap(j => [NAMES.user(j.user), ...j.parts.map(NAMES.component), ...j.covers]), ...gaps.map(g => g.what)]);
  return [
    ...users.map(u => ({ name: NAMES.user(u.id), message: `no journey is for the kind of user "${u.id}"` })),
    ...areas.map(a => ({ name: NAMES.area(a), message: `no journey covers the area "${a}" of the description` })),
    ...components.map(c => ({ name: NAMES.component(c), message: `no journey passes through the component "${c}"` })),
    ...items.map(i => ({ name: NAMES.item(i.objective, i.id), message: `no journey shows the item ${i.objective}/${i.id}: ${i.statement}` })),
  ].filter(x => !covered.has(x.name));
}

// Journeys whose place in the documents is missing: [{ journey, message, named }]. `named`: it names a place, and that is not there.
async function unexplained(root, commit, files, { journeys }) {
  const places = journeys.map(j => ({ j, to: j.explainedIn ? documents.follow('.', j.explainedIn) : null })), pages = [...new Set(places.map(p => p.to?.file).filter(f => files.includes(f)))];
  const texts = await objectives().blobs(root, pages.map(f => [commit, f])), known = new Map(pages.map((f, i) => [f, markdown.readable(f) ? markdown.read(f, texts[i]).anchors : null]));
  return places.flatMap(({ j, to }) => {
    const no = message => [{ journey: j.id, named: Boolean(to), message: `The journey "${j.title}" ${message}` }];
    if (!to) return no('names no place in the documents that explains it');
    if (!to.file || !known.has(to.file)) return no(`names ${j.explainedIn}, which is not there`);
    const anchors = known.get(to.file);
    return !to.anchor || !anchors || anchors.has(to.anchor) || anchors.has(to.anchor.toLowerCase()) ? [] : no(`names the place "${to.anchor}", which is not in ${to.file}`);
  });
}

const areasAt = (profile, files) => behaviour.areasIn(profile, files);

// --- The check of a commit ---

async function faultsAt(root, profile, commit) {
  const files = await documents.tree(root, commit), names = [...files.keys()], file = fileOf(profile), { there, value, faults: wrong } = await read(root, profile, commit, names), faults = [];
  const fault = (what, message) => faults.push({ file, what, message }), components = profile.components.map(c => c.id), areas = areasAt(profile, names);
  if (wrong) for (const w of wrong) fault(`${w.path}\0${w.message}`, w.message);
  if (!value) return { files, there, faults, open: [], count: 0 };
  for (const j of value.journeys) {
    for (const p of j.parts) if (!components.includes(p)) fault(`${j.id}\0part\0${p}`, `"${j.id}" passes through "${p}", which is no component of the profile`);
    for (const c of j.covers) if (c.startsWith(AREA) && !areas.includes(c.slice(AREA.length))) fault(`${j.id}\0area\0${c}`, `"${j.id}" covers "${c}", and the description has no such area`);
  }
  for (const u of await unexplained(root, commit, names, value)) if (u.named) fault(`${u.journey}\0place`, u.message);
  return { files, there, faults, open: uncovered(value, { components, areas }).map(x => ({ file, what: x.name, message: x.message })), count: value.journeys.length };
}

// What this change breaks fails. What was missing before, and what a first list does not cover yet, is only named: a project begins with the journeys of
// what it changes.
const checks = (profile, { commit, base }, files) => !files.includes(fileOf(profile)) ? [] : [{
  id: 'wz.journeys', purpose: 'documented', stage: 'full', needs: [],
  async work({ root, log }) {
    const now = await faultsAt(root, profile, commit), then = now.faults.length || now.open.length ? await faultsAt(root, profile, base) : { files: new Map(), there: true, faults: [], open: [] };
    const broken = documents.compare(now, then), open = then.there ? documents.compare({ files: now.files, faults: now.open }, { files: then.files, faults: then.open }) : { fresh: [], old: now.open };
    return documents.conclude(log, { fresh: [...broken.fresh, ...open.fresh], old: [...broken.old, ...open.old], good: `${now.count} ${now.count === 1 ? 'journey' : 'journeys'}` });
  },
}];

// --- Removed and shortened ones (R2-13) ---

// What a new list no longer holds: [{ id, kind, message, what }]. A list that cannot be read is a fault of the check above and not told here.
function shortened(before, after) {
  const [old, now] = [before, after].map(text => { try { return parse(text); } catch (e) { if (!e.errors) throw e; return null; } }), found = [];
  if (!old || !now) return [];
  for (const u of old.users) if (!now.users.some(x => x.id === u.id)) found.push({ id: u.id, kind: 'journey_removed', message: `the kind of user "${u.id}" is gone`, what: ['user', u.id] });
  for (const j of old.journeys) {
    const next = now.journeys.find(x => x.id === j.id);
    if (!next) { found.push({ id: j.id, kind: 'journey_removed', message: `the journey "${j.id}" is gone: ${j.title}`, what: [j.id] }); continue; }
    const less = [
      ...(next.steps.length < j.steps.length ? [`${j.steps.length - next.steps.length} of ${j.steps.length} steps`] : []),
      ...j.parts.filter(p => !next.parts.includes(p)).map(p => `the part "${p}"`), ...j.covers.filter(c => !next.covers.includes(c)).map(c => `"${c}"`),
      ...(checkOf(j) && !checkOf(next) ? [`its check ${checkOf(j)}`] : []),
    ];
    if (less.length) found.push({ id: j.id, kind: 'journey_shortened', message: `the journey "${j.id}" lost ${less.join(', ')}`, what: [j.id, ...less] });
  }
  return found;
}

// --- For a milestone ---

// The checks that run journeys: those of the stage, and those that a journey names.
const checksOf = (profile, value) => { const named = new Set((value?.journeys ?? []).map(checkOf)); return profile.checks.filter(c => c.stage === 'journey' || named.has(c.id)); };

// The journeys that the milestone brings: another text than at its base, or an item of this milestone.
function freshOf(value, before, wanted) {
  const same = j => { const old = before?.journeys.find(x => x.id === j.id); return old && JSON.stringify(old) === JSON.stringify(j); };
  return new Set(value.journeys.filter(j => !same(j) || j.covers.some(c => wanted.includes(c))).map(j => j.id));
}

// What each journey gave: [{ id, title, user, check, result, message, fresh, replaced, pictures }], first what did not run.
function resultsOf(value, results, fresh) {
  const ORDER = ['not_run', 'failed', 'passed'];
  return value.journeys.map(j => {
    const check = checkOf(j), r = check && results.find(x => x.check === check), about = { id: j.id, title: j.title, user: j.user, check, fresh: fresh.has(j.id), replaced: j.replaced ?? [], pictures: r?.pictures ?? [] };
    if (r) return { ...about, result: r.result, message: r.message };
    return { ...about, result: 'not_run', message: check ? `the profile has no check "${check}"` : 'no check runs it yet' };
  }).sort((a, b) => ORDER.indexOf(a.result) - ORDER.indexOf(b.result));
}

const isList = (profile, file) => matches(fileOf(profile), file);

module.exports = { FILE, NAMES, fileOf, isList, checkOf, parse, read, uncovered, unexplained, areasAt, checks, shortened, checksOf, freshOf, resultsOf };
