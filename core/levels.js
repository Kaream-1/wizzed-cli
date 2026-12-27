'use strict';
// Expertise levels (Spec 06, section 3.1; R3-23): 0 unknown, 1 researched, 2 demonstrated, 3 proven. What a file says counts only up to 1.
// More counts with a decision of the owner, and a level falls without anybody: by a version outside the range, and by a severe error.
const { EXIT, WzError } = require('./envelope.js');
const { OWNER, decisions } = require('./approval.js');
const { decide, person } = require('./decide.js');
const journal = require('./journal.js');
const packs = require('./packs.js');

const MEANING = ['unknown: research and propose', 'researched: build, with approval of the design and of each package', 'demonstrated: approved packages unattended, up to a reviewed branch', 'proven: may be considered for more authority'];
const UNRAISED = 1;
const newest = (records, field, id) => records.findLast(d => d.type === 'level' && d.by === OWNER && d.decision === 'accept' && d.details[field] === id) ?? null;
const least = list => list.reduce((a, b) => b.level < a.level ? b : a);

// { level, why }. `version` is what the project has now, or null if nobody can tell; `records` are decisions, the oldest first.
function ofPack(pack, { records, version }) {
  if (pack.type === 'industry' && !pack.qualifiedPerson) return { level: 0, why: 'no qualified person has confirmed it' };
  if (['technology', 'product'].includes(pack.type) && !pack.proof.length) return { level: 0, why: 'it has no example that worked' };
  const record = newest(records, 'pack', pack.id), range = pack.versions?.range ?? null, limits = [{ level: pack.level, why: 'pack.json says so' }];
  if (!record) limits.push({ level: UNRAISED, why: 'no decision of the owner raised it' });
  else limits.push({ level: record.details.to, why: `decided by the owner on ${record.at.slice(0, 10)}` });
  if (record && record.details.range !== range) limits.push({ level: UNRAISED, why: 'its range of versions is another one than the owner saw' });
  const found = least(limits);
  if (!pack.versions || (version && packs.inRange(version, range))) return found;
  return { level: Math.max(0, found.level - 1), why: version ? `version ${version} is outside its range ${range}` : 'nobody can tell which version the project has' };
}

// The same for a component. `levels` are those of its technology, product and industry packs; `severe` are times of severe errors in it.
function ofComponent(component, { records, levels, severe = [] }) {
  const record = newest(records, 'component', component.id);
  if (!levels.length && !component.familiar) return { level: 0, why: 'it has no pack for its technology, product or industry, and is not familiar' };
  const limits = levels.map(l => ({ level: l.level, why: `the pack "${l.id}": ${l.why}` }));
  if (record) limits.push({ level: record.details.to, why: `decided by the owner on ${record.at.slice(0, 10)}` });
  else if (!levels.length) limits.push({ level: UNRAISED, why: 'familiar, and no decision of the owner raised it' });
  const found = least(limits), errors = severe.filter(at => !record || Date.parse(at) > Date.parse(record.at)).length;
  return errors ? { level: Math.max(0, found.level - errors), why: `${errors} severe ${errors === 1 ? 'error' : 'errors'} since the last decision of the owner` } : found;
}

// A severe error is a line of the journal with the action "severe". Its result can name the component; without it all are concerned.
async function severeErrors(project) {
  const entries = (await journal.readAll(project)).flatMap(j => j.entries).filter(e => e.action === 'severe');
  return id => entries.filter(e => (e.result?.component ?? id) === id).map(e => e.at);
}

// { packs: [{ id, type, source, version, level, why }], components: [{ id, level, why }] } for the named packs. `found` comes from packs.all().
async function present({ root, profile }, found) {
  const [records, severe] = [await decisions(profile.project), await severeErrors(profile.project)];
  const usable = packs.named(profile).map(id => found.get(id)).filter(e => e?.pack);
  const list = await Promise.all(usable.map(async ({ id, source, pack }) => { const version = await packs.versionIn(root, pack); return { id, type: pack.type, source, version, ...ofPack(pack, { records, version }) }; }));
  const components = profile.components.map(c => {
    // One that cannot be read proves nothing.
    const lost = c.packs.filter(id => !list.some(p => p.id === id)).map(id => ({ id, level: 0, why: 'it is missing or cannot be read' }));
    return { id: c.id, ...ofComponent(c, { records, severe: severe(c.id), levels: [...lost, ...list.filter(p => c.packs.includes(p.id) && p.type !== 'practice')] }) };
  });
  return { packs: list, components };
}

// The owner sets a level: { data, text }. An agent is refused before anything else.
async function set({ root, profile, target }, { level, pack: packId, component: componentId, reason = '' }) {
  person();
  const wrong = message => new WzError(EXIT.wrongUse, 'WRONG_USE', message, 'wz profile --level <0-3> --pack <pack> | --component <component> --reason "<text>"');
  const refused = message => new WzError(EXIT.refused, 'LEVEL_REFUSED', message, 'wz profile --gaps shows the present levels and what limits them');
  if (!/^[0-3]$/.test(level)) throw wrong(`"${level}" is no level. Use 0, 1, 2 or 3`);
  if ((packId === undefined) === (componentId === undefined)) throw wrong('Name one pack or one component');
  if (!reason.trim()) throw wrong('A level needs a reason: what proves it, or why it falls');
  const to = Number(level), id = packId ?? componentId, found = await packs.all(root, target.commit), now = await present({ root, profile }, found);
  const before = now[packId === undefined ? 'components' : 'packs'].find(x => x.id === id), pack = packId === undefined ? null : found.get(id)?.pack;
  if (!before) throw wrong(packId === undefined ? `The profile has no component "${id}"` : `The profile names no usable pack "${id}"`);
  const range = pack?.versions?.range ?? null;
  // What would hold it down also with a yes. So the owner is not asked for a decision that changes nothing.
  const at = new Date().toISOString(), record = { type: 'level', by: OWNER, decision: 'accept', at, details: { [pack ? 'pack' : 'component']: id, from: before.level, to, range, proof: reason.trim() } };
  const component = profile.components.find(c => c.id === componentId);
  const after = pack ? ofPack(pack, { records: [record], version: before.version }) : ofComponent(component, { records: [record], levels: now.packs.filter(p => component.packs.includes(p.id) && p.type !== 'practice') });
  if (after.level < to) throw refused(`${id} cannot have level ${to}. It would stay at ${after.level}: ${after.why}`);
  const page = [
    `Level of the ${pack ? 'pack' : 'component'} ${id} in ${profile.project}: from ${before.level} to ${to}`,
    `    now ${MEANING[before.level]} (${before.why})`, `    then ${MEANING[to]}`,
    ...(pack ? [`Type: ${pack.type}${range ? `, versions ${range}, here ${before.version}` : ''}`, `Proof in pack.json: ${pack.proof.map(p => `${p.project}: ${p.result}`).join('; ') || 'none'}`] : []),
    `Your reason: ${reason.trim()}`,
  ].join('\n');
  const { record: stored, file } = await decide({ project: profile.project, type: 'level', commit: target.commit, decision: 'accept', reason: reason.trim(), details: record.details }, page);
  return { data: { decision: stored, file }, text: `Recorded: ${id} has level ${to}` };
}

module.exports = { MEANING, ofPack, ofComponent, severeErrors, present, set };
