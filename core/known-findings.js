'use strict';
// The findings that the owner leaves for now (Spec 02, section 3.5; R2-32, R2-33): .wizzed/known-findings.json. Only the list on the
// target branch counts, so a change cannot excuse itself. An entry names one finding at one place, has a reason and an end date, and
// counts only while the target branch has the finding too. One kind is different: a text that a scanner wrongly takes for a secret.
const { WzError } = require('./envelope.js');
const { fileAt, readObjects } = require('./git.js');
const { sha256 } = require('./records.js');
const schemaCheck = require('./schema-check.js');

const FILE = '.wizzed/known-findings.json', CHECK = 'wz.known-findings';
const DEPENDENCIES = 'dependencies', SECRETS = 'secrets', SECURITY = 'security';
const ORDER = ['minor', 'major', 'critical'], NEAR = 10, DAY = 24 * 60 * 60 * 1000, PROPOSED_DAYS = 90;
const PLACE = /^(.+) ([0-9a-f]{16})$/s;
const day = time => new Date(time).toISOString().slice(0, 10), today = () => day(Date.now());
const isDay = text => { const t = Date.parse(text); return !Number.isNaN(t) && day(t) === text; };

function contradictions({ entries }) {
  return entries.flatMap((e, i) => {
    const found = [], fault = (field, message) => found.push({ path: `entries[${i}].${field}`, message }), isSecret = e.source === SECRETS;
    if (entries.findIndex(x => x.id === e.id) < i) fault('id', `"${e.id}" is already used`);
    if (entries.findIndex(x => x.source === e.source && x.key === e.key) < i) fault('key', 'has an entry already');
    for (const f of ['until', 'secretReplacedAt']) if (e[f] !== null && !isDay(e[f])) fault(f, `"${e[f]}" is not a day`);
    if (e.falseAlarm && !isSecret) fault('falseAlarm', `is only for "${SECRETS}": anything else is a fact and no mistake of a scanner`);
    if (e.secretReplacedAt !== null && !isSecret) fault('secretReplacedAt', `is only for "${SECRETS}"`);
    if (e.secretReplacedAt !== null && e.falseAlarm) fault('secretReplacedAt', 'contradicts "falseAlarm": what was replaced was a secret');
    if (isSecret && !e.falseAlarm && e.secretReplacedAt === null) fault('secretReplacedAt', 'is missing: a secret that still works is never accepted');
    if (isSecret && e.secretReplacedAt > today()) fault('secretReplacedAt', 'lies in the future, so the secret still works');
    if (e.source === SECURITY) {
      if (!PLACE.test(e.key)) fault('key', 'must be a path and the fingerprint of the line, as wz review proposes it');
      for (const f of ['claim', 'entry']) if (!e[f]) fault(f, 'is missing: without it nobody could tell this finding from another one at the same place');
    }
    return found;
  });
}
const parse = (text, label = FILE) => schemaCheck.parse('known-findings', text, label, contradictions);

// The list of a commit: { entries, fault }. With a fault no finding counts as known.
async function load(root, { commit, branch }) {
  const text = await fileAt(root, commit, FILE);
  if (text === null) return { entries: [], fault: null };
  try { return { entries: parse(text, `${FILE} on ${branch}`).entries, fault: null }; } catch (e) {
    if (!(e instanceof WzError)) throw e;
    return { entries: [], fault: `${FILE} on ${branch} is not valid, so no finding counts as known: ${e.errors.map(x => x.message).join('; ')}` };
  }
}
const faultOf = ({ fault }) => fault ? [{ code: 'KNOWN_FINDINGS_INVALID', message: fault, hint: 'Repair the list on the target branch' }] : [];

const counts = e => e.until >= today();
// The entry for a finding: { entry }, { ended: an entry that no longer counts } or {}. One finding can have several names.
function find({ entries }, source, keys) {
  const own = entries.filter(e => e.source === source && keys.includes(e.key)), entry = own.find(counts);
  return entry ? { entry } : own.length ? { ended: own[0] } : {};
}
const isWorse = (severity, entry) => ORDER.indexOf(severity) > ORDER.indexOf(entry.severity);
const short = ({ id, until }) => ({ id, until });
const endedText = e => `${e.id} ended on ${e.until}`;

// The severity of a published weakness in our three steps. Without a number it is a major one.
const severityOf = score => score === null || Number.isNaN(+score) ? 'major' : +score >= 9 ? 'critical' : +score >= 7 ? 'major' : 'minor';

const linesOf = text => text.split(/\r?\n/), print = lines => sha256(lines.join('\n')).slice(0, 16);
// The place of a finding, without its text.
const placeKey = (file, lines) => `${file} ${print(lines)}`;

// An entry as the owner would add it. The reason stays empty: that is theirs to say, and without one the list is not valid.
const proposal = (source, key, severity, more = {}) => ({ id: '', source, key, severity, reason: '', until: day(Date.now() + PROPOSED_DAYS * DAY), secretReplacedAt: null, ...more });
const proposalLines = (list, about) => list.length ? [`${about} The owner adds entries to ${FILE} on the target branch, each with an id, a reason and an end date:`, ...list.map(p => `  ${JSON.stringify(p)}`)] : [];

// --- Security passes ---

const files = async (root, commit, paths) => { const found = await readObjects(root, paths.map(p => `${commit}:${p}`)); return new Map(paths.map((p, i) => [p, found[i]?.type === 'blob' && found[i].data ? linesOf(found[i].data.toString('utf8')) : null])); };

// The entries of security passes whose place is still there, on the target branch and in the commit: [{ entry, path, lines: its lines in the commit, all, before }]
async function securityEntries(root, target, commit, list) {
  const own = list.entries.filter(e => e.source === SECURITY && counts(e)).map(entry => { const [, path, mark] = PLACE.exec(entry.key); return { entry, path, mark }; }), paths = [...new Set(own.map(o => o.path))];
  if (!own.length) return [];
  const [there, here] = await Promise.all([files(root, target.commit, paths), files(root, commit, paths)]), at = (all, mark) => all.flatMap((l, i) => print([l]) === mark ? [i + 1] : []);
  return own.filter(o => there.get(o.path) && here.get(o.path)).map(({ mark, ...o }) => ({ ...o, all: here.get(o.path), before: new Set(there.get(o.path)), lines: at(here.get(o.path), mark), was: at(there.get(o.path), mark) })).filter(o => o.lines.length && o.was.length);
}

// Whether a finding is the known one that the reviewer names: null, or why not. The reviewer says that it is the same fault; everything
// that code can see is checked here, because the change could try to talk the reviewer into it.
function notSame(finding, id, known, used) {
  const o = known.find(k => k.entry.id === id);
  if (!o) return `there is no such entry that counts here`;
  if (o.path !== finding.path) return `${id} is about ${o.path}`;
  if (used.has(id)) return `${id} stands for one place, and this is another one`;
  if (isWorse(finding.severity, o.entry)) return `it is ${finding.severity} now, and ${id} says ${o.entry.severity}`;
  if (finding.line === null || !o.lines.some(l => Math.abs(l - finding.line) <= NEAR)) return `it is not at the place of ${id}`;
  if (!o.all[finding.line - 1]?.trim() || !o.before.has(o.all[finding.line - 1])) return 'its line is not on the target branch';
  return null;
}

// Entries for those findings of a security pass that the target branch has too, as far as a line can show it.
async function proposalsFor(root, target, commit, findings) {
  const own = findings.filter(f => f.line !== null), paths = [...new Set(own.map(f => f.path))];
  if (!own.length) return [];
  const [there, here] = await Promise.all([files(root, target.commit, paths), files(root, commit, paths)]);
  return own.flatMap(f => { const text = here.get(f.path)?.[f.line - 1]; return text?.trim() && there.get(f.path)?.includes(text) ? [proposal(SECURITY, placeKey(f.path, [text]), f.severity, { claim: f.claim, entry: f.entry })] : []; });
}

// --- A change of the list itself ---

// The check for it, as in builtIn of core/check.js. It says only whether the list can be used; whether it is right the owner decides.
function checks(paths, { root, commit }) {
  if (!paths.includes(FILE)) return [];
  return [{ id: CHECK, purpose: 'safe', stage: 'full', needs: [], async work() {
    const { entries, fault } = await load(root, { commit, branch: commit.slice(0, 12) });
    return fault ? { result: 'failed', reason: null, message: fault } : { result: 'passed', reason: null, message: `${entries.length} known` };
  } }];
}

// What the approval page says about the list: { count, until: the next end date, ended: [id], fault }
async function summary(root, target) {
  const { entries, fault } = await load(root, target), valid = entries.filter(counts);
  return { count: valid.length, until: valid.map(e => e.until).sort()[0] ?? null, ended: entries.filter(e => !counts(e)).map(e => e.id), fault };
}

module.exports = { FILE, CHECK, DEPENDENCIES, SECRETS, SECURITY, parse, load, faultOf, counts, find, isWorse, short, endedText, severityOf, linesOf, placeKey, proposal, proposalLines, securityEntries, notSame, proposalsFor, checks, summary, today };
