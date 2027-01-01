'use strict';
// What a project takes in from outside (Spec 01, section 5.7): new versions of parts in its lists of dependencies, and copied components.
// Each is compared with .wizzed/intake.json of the target branch, so a change cannot loosen its own rules (R2-35, R2-36).
const fs = require('fs'), path = require('path');
const { createHash, randomBytes } = require('crypto');
const { WzError } = require('./envelope.js');
const { home } = require('./config.js');
const { scratch } = require('./copy.js');
const { git, fileAt, readObjects } = require('./git.js');
const { probe } = require('./needs.js');
const { matches } = require('./paths.js');
const { ask, partsOf } = require('./scan.js');
const schemaCheck = require('./schema-check.js');
const listPlaces = require('../engines/lists.js');
const { beside, named } = require('../engines/named.js');
const registries = require('../engines/registries.js');
const { nameOf } = require('../engines/licence-texts.js');
const { resembled } = require('../engines/much-used.js');

const FILE = '.wizzed/intake.json', RECORD = 'third-party.json', CHECK = 'wz.intake';
const DAY = 24 * 60 * 60 * 1000, FRESH = DAY, AT_ONCE = 12, ASK_CODE_AFTER_MONTHS = 12, YOUNG = 30, LARGEST = 10 * 1024 * 1024;
const defaults = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'schema', 'defaults.json'), 'utf8')), { managers: MANAGERS, limits: LIMITS, licenceFiles, unmaintainedMonths: MONTHS } = defaults.intake;
const some = (patterns, file) => patterns.some(p => matches(p, file));
const isLicence = file => some(licenceFiles, file.split('/').pop());

function contradictions(rules) {
  const found = [], tried = (place, match) => { try { new RegExp(match, 'm'); } catch (e) { found.push({ path: place, message: `is not a valid pattern: ${e.message}` }); } };
  rules.managers.forEach((m, i) => {
    if (rules.managers.findIndex(x => x.name === m.name) < i) found.push({ path: `managers[${i}].name`, message: `"${m.name}" is already used` });
    tried(`managers[${i}].match`, m.match);
    if (m.scripts) tried(`managers[${i}].scripts.match`, m.scripts.match);
  });
  return found;
}
const parse = (text, label = FILE) => schemaCheck.parse('intake', text, label, contradictions);
const parseRecord = (text, label = RECORD) => schemaCheck.parse('third-party', text, label, r => r.parts.flatMap((p, i) => r.parts.findIndex(x => x.name === p.name && x.version === p.version) < i ? [{ path: `parts[${i}].name`, message: `"${p.name}" is already there in this version` }] : []));

// The rules that count, or null if the target branch has none.
async function load(root, target) {
  const text = await fileAt(root, target.commit, FILE);
  return text === null ? null : parse(text, `${FILE} on ${target.branch}`);
}

// The check that a change needs, as in builtIn of core/check.js: { checks, warnings }. Without rules nothing can be compared: that is
// said, and stops nothing, as with documents that the profile does not name.
async function needed(root, target, paths, at) {
  const lists = paths.filter(p => some(defaults.classes.dependencies, p)), copied = paths.filter(p => some(defaults.classes.copied, p));
  if (!lists.length && !copied.length && !paths.includes(RECORD) && !paths.includes(FILE)) return { checks: [], warnings: [] };
  const rules = await load(root, target);
  if (!rules && !paths.includes(FILE)) {
    return { checks: [], warnings: [{ code: 'NO_INTAKE', message: `${target.branch} has no ${FILE}, so what this change takes in is not compared with any rule: ${[...lists, ...copied, ...paths.filter(p => p === RECORD)].slice(0, 3).join(', ')}`, hint: 'The owner of the project states waiting time, permitted licences and exceptions there' }] };
  }
  return { checks: [{ id: CHECK, purpose: 'safe', stage: 'full', needs: [], work: tools => compare({ root, rules, lists, copied, paths, ...at }, tools) }], warnings: [] };
}

// --- Licences ---

// Whether a licence is permitted: "A OR B" if one is, "A AND B" if both are. "A WITH B" only if the list names it so, because what
// follows can also take a right away. A text of another form must stand in the list as it is.
function permitted(licence, allowed) {
  const list = new Set(allowed.map(a => a.toLowerCase())), words = licence.toLowerCase().match(/[()]|[^\s()]+/g) ?? [];
  if (list.has(licence.toLowerCase())) return true;
  let at = 0;
  const one = () => {
    if (words[at] === '(') { at++; const inner = either(); if (words[at++] !== ')') throw new SyntaxError(); return inner; }
    let name = words[at++];
    if (!name || ['and', 'or', 'with', ')'].includes(name)) throw new SyntaxError();
    if (words[at] === 'with') { name += ` with ${words[at + 1]}`; at += 2; }
    return list.has(name);
  };
  const both = () => { let ok = one(); while (words[at] === 'and') { at++; ok = one() && ok; } return ok; };
  const either = () => { let ok = both(); while (words[at] === 'or') { at++; ok = both() || ok; } return ok; };
  try { const ok = either(); return at === words.length && ok; } catch (e) { if (e instanceof SyntaxError) return false; throw e; }
}

const plain = text => ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
// Words that limit the use, for example to private purposes: { limit, file } or null
function limited(files) {
  for (const f of files) { const t = plain(f.text), limit = LIMITS.find(l => t.includes(` ${l} `)); if (limit) return { limit, file: f.name }; }
  return null;
}

// --- Parts from registries ---

// The lists of a commit are written into a folder, because an engine reads them: the paths that are there.
async function layDown(root, commit, lists, folder) {
  const objects = await readObjects(root, lists.map(l => `${commit}:${l}`));
  return lists.filter((l, i) => {
    if (objects[i]?.type !== 'blob') return false;
    fs.mkdirSync(path.dirname(path.join(folder, l)), { recursive: true });
    fs.writeFileSync(path.join(folder, l), objects[i].data);
    return true;
  });
}

// The parts of the lists that lie in a folder, each with the place it comes from, and with `named`: whether the project names it itself, or
// null if the list does not tell. Without the project itself.
async function listed(folder, lists, tools) {
  const found = await partsOf(folder, lists, tools);
  if (found.stopped) return found;
  const texts = new Map(lists.map(l => [l, fs.readFileSync(path.join(folder, l), 'utf8')])), places = new Map(lists.map(l => [l, listPlaces.places(l, texts.get(l))]));
  const other = l => { const b = beside(l), place = b && path.join(folder, b); return place && fs.existsSync(place) ? fs.readFileSync(place, 'utf8') : null; }, asks = new Map(lists.map(l => [l, named(l, texts.get(l), other(l))]));
  const all = [...found.parts, ...found.foreign].filter(p => !registries.isOwn(p.kind, p.name)).map(p => ({ ...p, version: p.version || null, place: places.get(p.file)?.(p) ?? null, named: asks.get(p.file)?.(p) ?? null }));
  return { parts: [...all.filter(p => !p.place?.own), ...lists.flatMap(l => listPlaces.direct(l, texts.get(l))).map(p => ({ ...p, place: null }))].map(({ place, ...p }) => ({ ...p, elsewhere: place?.from ?? null })) };
}

// The versions of parts that no changed list had before: { parts: [{ kind, name, version, file, elsewhere, first: no version of it was there }] } or { stopped }. The same version
// from another place is another part. So is one that only came along before and that the project names itself now: other rules count for it.
async function newParts({ root, base, commit, lists }, tools) {
  const place = await scratch();
  try {
    const [before, now] = ['before', 'now'].map(n => path.join(place.root, n)), files = [...new Set([...lists, ...lists.map(beside).filter(Boolean)])];
    const at = async (which, folder) => { const there = await layDown(root, which, files, folder); return listed(folder, lists.filter(l => there.includes(l)), tools); };
    const known = await at(base, before), found = await at(commit, now);
    if (known.stopped || found.stopped) return { stopped: known.stopped ?? found.stopped };
    const key = p => [p.kind, p.name, p.version, p.elsewhere].join('\0');
    // A part in several lists is named if one of them says so. If none does and one does not tell, it is not known.
    const joined = parts => new Map([...Map.groupBy(parts, key)].map(([k, all]) => [k, all.find(p => p.named) ?? all.find(p => p.named === null) ?? all[0]]));
    const had = joined(known.parts), names = new Set(known.parts.map(p => `${p.kind}\0${p.name}`));
    return { parts: [...joined(found.parts)].filter(([k, p]) => !had.has(k) || (p.named && had.get(k).named === false)).map(([, p]) => ({ ...p, first: !names.has(`${p.kind}\0${p.name}`) })) };
  } finally { place.remove(); }
}

// What a registry says instead of a licence. The whole text then tells which one it is, if it is a usual one.
const VAGUE = /^(see licen[cs]e\b.*|bsd( licen[cs]e)?)$/i;

// What the registry says, kept on the device for a day.
async function known({ kind, name, version }, signal) {
  // The number changes with what is kept, so an answer that an older wz kept is not taken for a whole one.
  const file = home('state', 'parts', `${createHash('sha256').update(['4', kind, name, version].join('\0')).digest('hex')}.json`), options = { signal };
  let kept = null, from = new Date().toISOString();
  try { const { at, said } = JSON.parse(fs.readFileSync(file, 'utf8')), age = Date.now() - Date.parse(at); if (age >= 0 && age < FRESH) { kept = said; from = at; } } catch (e) { if (e.code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e; }
  // Only a place of code that gave no answer is asked again.
  if (kept && !kept.code?.silent) return kept;
  const said = kept ?? await askedOf(kind, name, version, options);
  if (!said) return null;
  if (!said.changedAt || Date.parse(said.changedAt) < monthsAgo(ASK_CODE_AFTER_MONTHS)) said.code = await registries.codeOf(said.repository, options);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const draft = `${file}.${randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(draft, JSON.stringify({ at: from, said }));
  fs.renameSync(draft, file);
  return said;
}
async function askedOf(kind, name, version, options) {
  const found = await registries.look(kind, name, version, options);
  if (!found) return null;
  const { archive, ...said } = found, { files = [], unread = null } = await registries.filesOf(archive, isLicence, options);
  // Parts inside a part can bring licences of their own; those that lie highest are the ones of the part.
  const depth = f => f.name.split('/').length, least = Math.min(...files.map(depth)), own = files.filter(f => depth(f) === least), names = own.map(f => nameOf(f.text));
  if ((!said.licence || VAGUE.test(said.licence)) && names.length && names.every(Boolean)) said.licence = [...new Set(names)].join(' AND ');
  return { ...said, limited: limited(own), unread, code: null };
}

const monthsAgo = n => { const d = new Date(); d.setUTCMonth(d.getUTCMonth() - n); return d.getTime(); };
const since = t => { const hours = Math.floor((Date.now() - Date.parse(t)) / 3_600_000); return hours < 48 ? `${hours} ${hours === 1 ? 'hour' : 'hours'} ago` : `${Math.floor(hours / 24)} days ago`; };
const latest = (...times) => times.filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;

function licenceFault(licence, limit, allowed) {
  if (limit) return `its use is limited: "${limit.limit}" stands in ${limit.file}`;
  if (!licence) return 'no licence is known';
  const word = LIMITS.find(l => plain(licence).includes(` ${l} `));
  if (word) return `its use is limited: ${licence}`;
  return permitted(licence, allowed) ? null : `the licence ${JSON.stringify(licence.slice(0, 80))} is not on the list of permitted ones`;
}
// `named`: age alone counts only for a part that the project names itself. A part that another one brings along is often small and finished.
function careFault({ unmaintained, changedAt, code }, named, file) {
  if (unmaintained) return unmaintained;
  if (code?.archived) return 'its code was archived';
  if (named === false || !old({ changedAt, code })) return null;
  return `no change since ${latest(changedAt, code?.changedAt).slice(0, 10)}${code?.silent ? `, as far as the releases tell (${code.silent})` : ''}${named === null ? `; ${file} does not tell whether the project names this part itself, so its age counts` : ''}`;
}
const old = ({ changedAt, code }) => { const last = latest(changedAt, code?.changedAt); return Boolean(last) && Date.parse(last) < monthsAgo(MONTHS); };

// What the engine says about the proofs of origin: { verified: said → [{ state, place, why, name }], stopped: why it could not, or null }. It is started once for all.
async function verify(all, tools) {
  const asked = all.filter(s => s?.proofs?.length), questions = asked.flatMap(s => s.proofs), verified = new Map();
  if (!questions.length) return { verified, stopped: null };
  const place = await scratch();
  try {
    const [from, to] = ['questions.json', 'answers.json'].map(f => path.join(place.root, f));
    fs.writeFileSync(from, JSON.stringify(questions));
    const { stopped } = await ask('provenance', [from, to], { ...tools, cwd: place.root });
    if (stopped) return { verified, stopped };
    let answers = null;
    try { answers = JSON.parse(fs.readFileSync(to, 'utf8')); } catch (e) { if (e.code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e; }
    if (answers?.length !== questions.length) return { verified, stopped: { result: 'failed', reason: null, message: 'The engine "provenance" gave no whole answer' } };
    for (const s of asked) verified.set(s, answers.splice(0, s.proofs.length).map((a, i) => ({ ...a, name: s.proofs[i].name })));
    return { verified, stopped: null };
  } finally { place.remove(); }
}

// What stands against one part: [{ rule, message }]. `proofs`: what the engine says about its proofs of origin.
function faultsOf(p, said, rules, proofs = []) {
  const found = [], fault = (rule, message) => { if (message) found.push({ rule, message }); };
  if (p.elsewhere) return [{ rule: 'source', message: `the list takes it from ${p.elsewhere}, not from the usual registry, so nobody was asked about it` }];
  if (!p.kind) return [{ rule: 'source', message: 'it comes from no registry, so licence, age and care are not known' }];
  if (!p.version) return [{ rule: 'source', message: 'the list names no exact version' }];
  if (!registries.hosts(p.kind)) return [{ rule: 'source', message: `wz cannot ask the registry of ${p.kind}, so licence, age and care are not known` }];
  const like = p.first && resembled(p.kind, p.name);
  if (like) fault('name', `its name is almost that of ${like}, which is much used, and the project did not have it before. Is it the part that was meant?`);
  if (!said) return [...found, { rule: 'source', message: 'the registry does not have this version' }];
  if (said.proofBefore) fault('proof', `the registry has no proof of where it was built, but ${said.proofBefore} had one. Somebody else could have published it`);
  const wrong = proofs.find(x => x.state === 'false');
  if (wrong) fault('proof', `its proof of origin is not genuine (${wrong.name}): ${wrong.why}. Do not take it before its makers explain this`);
  if (said.proofMoved) fault('proof', `its proof of origin names ${said.proofMoved.to}, but that of ${said.proofMoved.version} named ${said.proofMoved.from}. Did the part move, or does somebody else publish it?`);
  if (rules.waitDays && !said.publishedAt) fault('waiting', 'the registry does not say when it was published');
  else if (Date.now() - Date.parse(said.publishedAt) < rules.waitDays * DAY) fault('waiting', `published ${since(said.publishedAt)}, the project waits ${rules.waitDays} days`);
  // A false part under a name of its own resembles nothing. But it is new, and most of them are known as false within days.
  else if (p.first && said.firstAt && Date.now() - Date.parse(said.firstAt) < YOUNG * DAY) fault('young', `nobody could take it before ${said.firstAt.slice(0, 10)}, and the project did not have it before. Most false parts are found in their first ${YOUNG} days. Do you know who made it?`);
  fault('licence', licenceFault(said.licence, said.limited, rules.licencesAllowed));
  fault('care', careFault(said, p.named, p.file));
  if (said.scripts && !rules.scriptsAllowed.includes(p.name)) fault('scripts', 'it runs a script when it is installed, and scriptsAllowed does not name it');
  return found;
}

// --- Copied components ---

async function copiedParts({ root, base, commit, copied, paths }, rules, signal) {
  const [text, before] = await Promise.all([fileAt(root, commit, RECORD), fileAt(root, base, RECORD)]);
  const present = text === null ? [] : parseRecord(text, RECORD).parts;
  let old = [];
  try { old = before === null ? [] : parseRecord(before).parts; } catch (e) { if (!(e instanceof WzError)) throw e; } // What was broken before counts as new.
  const had = new Set(old.map(p => JSON.stringify(p))), fresh = present.filter(p => !had.has(JSON.stringify(p)));
  const files = present.length ? (await git(['ls-tree', '-r', '-z', '--name-only', '--full-tree', commit], { cwd: root })).stdout.split('\0').filter(Boolean) : [];
  const judged = [];
  for (const p of fresh) {
    const found = [], fault = (rule, message) => { if (message) found.push({ rule, message }); }, own = files.filter(f => some(p.paths, f)), licences = own.filter(isLicence);
    const texts = (await readObjects(root, licences.map(f => `${commit}:${f}`), LARGEST)).map((o, i) => ({ name: licences[i], text: o.data?.toString('utf8') ?? '' }));
    const code = p.source === null ? null : await registries.codeOf(p.source, { signal });
    if (p.source === null) fault('source', 'its source is not known');
    if (p.version === null) fault('source', 'its version is not known');
    if (!own.length) fault('source', `no file matches its paths: ${p.paths.join(', ')}`);
    fault('licence', licenceFault(p.licence, limited(texts), rules.licencesAllowed));
    if (code?.licence && p.licence && !permitted(p.licence, [code.licence]) && !permitted(code.licence, [p.licence])) fault('licence', `the record says ${p.licence}, but its source says ${code.licence}`);
    fault('care', careFault({ code }, true));
    judged.push({ part: { kind: 'copied', name: p.name, version: p.version, file: RECORD }, said: { source: p.source, licence: p.licence, publishedAt: null }, found, note: p.source !== null && !code?.changedAt ? `${p.name}: whether somebody still cares for it is not known${code?.silent ? ` (${code.silent})` : ''}` : null });
  }
  // Files that look copied and that no record names, one finding per folder.
  const there = await readObjects(root, copied.flatMap(f => [`${commit}:${f}`, `${base}:${f}`]), 0), bare = copied.filter((f, i) => there[2 * i] && !there[2 * i + 1] && !present.some(p => some(p.paths, f)));
  const place = f => { const parts = f.split('/'), at = parts.findIndex((x, i) => i < parts.length - 1 && some(defaults.classes.copied, [...parts.slice(0, i + 1), 'x'].join('/'))); return at < 0 ? f : parts.slice(0, Math.min(at + 2, parts.length)).join('/'); };
  for (const [name, all] of Map.groupBy(bare, place)) judged.push({ part: { kind: 'copied', name, version: null, file: all[0] }, said: null, found: [{ rule: 'source', message: `it looks copied (${all.length} ${all.length === 1 ? 'file' : 'files'}), and ${RECORD} does not name it` }] });
  return judged;
}

// --- The check ---

const today = () => new Date().toISOString().slice(0, 10);
const titled = p => `${p.name}${p.version ? ` ${p.version}` : ''}`;

async function compare({ root, rules, lists, paths, base, commit, copied }, { root: copy, env, control, log, signal }) {
  const tools = { control, signal, log }, notes = [], judged = [], broken = [];
  const say = lines => { fs.mkdirSync(path.dirname(log), { recursive: true }); fs.appendFileSync(log, `${lines.join('\n')}\n`); };
  const stopped = () => ({ result: 'not_run', reason: 'stopped_by_person', message: 'stopped' });
  // New rules count only after they are merged; a broken file would then stop every change.
  const readable = async (file, read) => { if (!paths.includes(file)) return; const text = await fileAt(root, commit, file); try { if (text !== null) read(text); } catch (e) { if (!(e instanceof WzError)) throw e; broken.push(...e.errors.map(x => x.message)); } };
  await readable(FILE, parse); await readable(RECORD, parseRecord);
  if (broken.length || !rules) {
    say(broken);
    return broken.length ? { result: 'failed', reason: null, message: broken.join('; '), notes: broken } : { result: 'passed', reason: null, message: 'the new rules are readable; they count after the merge' };
  }
  const present = (await layDownNames(root, commit, lists)), missing = [];
  // The setting of the package manager in this commit, seen with its own command.
  for (const m of present.length ? rules.managers : []) for (const [what, asked] of [['the waiting time', m], ['the rule for install scripts', m.scripts]]) if (asked) {
    const r = await probe(m.name, asked, { cwd: copy, control, env, signal });
    if (r.reason === 'stopped_by_person') return stopped();
    if (!r.present) (r.answered ? broken : missing).push(r.answered ? `${m.name}: ${what} is not switched on in this commit (${r.message})` : r.message);
  }
  let fault = null, unverified = null;
  try {
    const taken = await newParts({ root, base, commit, lists }, tools);
    if (taken.stopped) return { reason: null, ...taken.stopped, notes };
    const queue = [...taken.parts], asked = [], one = async () => {
      for (let p; !fault && (p = queue.shift());) {
        try {
          const said = p.elsewhere || !p.kind || !p.version || !registries.hosts(p.kind) ? null : await known(p, signal);
          asked.push({ part: p, said });
        } catch (e) { fault ??= e; }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, one));
    const { verified, stopped: why } = await verify(asked.map(a => a.said), tools);
    unverified = why;
    for (const { part: p, said } of asked) {
      const proofs = verified.get(said) ?? [], unknown = proofs.find(x => x.state === 'unknown');
      if (unknown) notes.push(`${titled(p)}: its proof of origin could not be verified, because ${unknown.why}`);
      judged.push({ part: p, said, found: faultsOf(p, said, rules, proofs), note: said?.unread ? `${titled(p)}: the licence text was not read (${said.unread})` : null, places: new Set(proofs.filter(x => x.state === 'good').map(x => x.place)) });
    }
    // Nobody could tell whether the code of these was archived, and they are no finding. That is said.
    const unsure = judged.filter(({ part: p, said, found }) => said && !found.some(f => f.rule === 'care') && (said.code ? said.code.silent : p.named === false && old(said)));
    if (unsure.length) notes.push(`Whether the code was archived is not known for ${unsure.length} ${unsure.length === 1 ? 'part' : 'parts'}: ${unsure.map(u => titled(u.part)).sort().join(', ')}`);
    if (!fault) judged.push(...await copiedParts({ root, base, commit, copied, paths }, rules, signal));
  } catch (e) { if (e instanceof WzError || !isNetwork(e)) throw e; fault = e; }
  if (signal?.aborted) return stopped();
  if (fault && !isNetwork(fault)) throw fault;

  judged.sort((a, b) => a.part.name < b.part.name ? -1 : 1);
  const findings = [], parts = judged.map(({ part: p, said, found, note }) => {
    const own = rules.exceptions.filter(e => e.part === p.name && e.version === p.version), valid = own.find(e => e.until >= today());
    if (note) notes.push(note);
    if (found.length && valid) notes.push(`${titled(p)}: accepted by the owner until ${valid.until} (${valid.reason}): ${found.map(f => f.message).join('; ')}`);
    else for (const f of found) findings.push({ part: p.name, version: p.version, kind: p.kind, file: p.file, rule: f.rule, message: `${titled(p)}: ${f.message}${own.length ? `. The exception ended on ${own.map(e => e.until).sort().pop()}` : ''}` });
    return { kind: p.kind || 'unknown', name: p.name, version: p.version, source: said?.source ?? null, licence: said?.licence ?? null, publishedAt: said?.publishedAt ?? null, ...(found.length && valid && { exception: valid.reason }) };
  });
  const lines = [...broken, ...findings.map(f => f.message)], ending = `${today().slice(0, 4)}-12-31`;
  const ready = [...new Map(findings.filter(f => f.version).map(f => [titled({ name: f.part, version: f.version }), f])).values()];
  say([...parts.map((p, i) => `${p.kind} ${titled(p)}: ${p.licence ?? 'licence not known'}, ${p.publishedAt ?? 'date not known'}, ${p.source ?? 'source not known'}${judged[i].places?.size ? `, proof of origin verified: ${[...judged[i].places].join(', ')}` : ''}`), ...lines, ...notes,
    ...(ready.length ? [`If the owner accepts these parts, the entries for "exceptions" in ${FILE} on the target branch:`, ...ready.map(f => `  ${JSON.stringify({ part: f.part, version: f.version, reason: '', until: ending })}`)] : [])]);
  const result = { findings, parts, notes: [...lines, ...notes] };
  // What was found counts more than what could not be asked.
  if (lines.length) return { ...result, result: 'failed', reason: null, message: `${lines.length} found: ${lines.slice(0, 3).join('; ')}${lines.length > 3 ? `; and ${lines.length - 3} more` : ''}` };
  if (fault) return { ...result, result: 'not_run', reason: 'network_absent', message: `Licence, age and care of the new parts could not be asked: ${fault.cause?.code ?? fault.message}` };
  if (unverified) return { ...result, ...unverified };
  if (missing.length) return { ...result, result: 'not_run', reason: `missing_need: ${missing[0].split(':')[0]}`, message: missing.join('; ') };
  return { ...result, result: 'passed', reason: null, message: `${parts.length} new, nothing against ${parts.length === 1 ? 'it' : 'them'}` };
}
const layDownNames = async (root, commit, lists) => { const all = await readObjects(root, lists.map(l => `${commit}:${l}`), 0); return lists.filter((l, i) => all[i]?.type === 'blob'); };
// Everything that `fetch` throws, and an answer that was no answer. Faults of our own code are of other kinds.
const isNetwork = e => e.cause !== undefined || e.name === 'TimeoutError' || e.name === 'AbortError' || e instanceof SyntaxError || / answered \d+$/.test(e.message);

// --- For wz doctor (R2-35) ---

// { errors, warnings }: package managers of the project whose waiting time or rule for install scripts is missing, off or not possible.
async function look(root, target, { control, env }) {
  const errors = [], warnings = [], fault = (code, message, hint = null) => errors.push({ code, message, hint });
  const files = (await git(['ls-tree', '-r', '-z', '--name-only', '--full-tree', target.commit], { cwd: root })).stdout.split('\0').filter(f => f && some(defaults.classes.dependencies, f));
  const rules = await load(root, target);
  if (!files.length && !rules) return { errors, warnings };
  if (!rules) fault('NO_INTAKE', `The project has lists of dependencies (${files.slice(0, 3).join(', ')}), but ${target.branch} has no ${FILE}`, 'It states waiting time, install scripts, permitted licences and exceptions');
  const used = MANAGERS.filter(m => files.some(f => some(m.lists, f))), strange = files.filter(f => !MANAGERS.some(m => some(m.lists, f)));
  for (const m of used) {
    const own = rules?.managers.find(x => x.name === m.name);
    if (!m.waiting && !own) warnings.push({ code: 'WAITING_NOT_POSSIBLE', message: `${m.name} has no setting for a waiting time that wz knows`, hint: rules ? 'The final check still refuses versions that are too new' : null });
    else if (!own && rules) fault('WAITING_MISSING', `${FILE} does not show that ${m.name} waits before it takes a new version`, `Name it under "managers"`);
    if (m.scripts === 'always') warnings.push({ code: 'SCRIPTS_NOT_POSSIBLE', message: `${m.name} has no setting that keeps parts from running code when they are installed or built` });
    else if (m.scripts === 'setting' && own && !own.scripts) fault('SCRIPTS_MISSING', `${FILE} does not show which parts may run install scripts with ${m.name}`, 'Name "scripts" in its entry under "managers"');
  }
  if (strange.length) warnings.push({ code: 'WAITING_NOT_POSSIBLE', message: `wz knows no setting for a waiting time for ${strange.slice(0, 3).join(', ')}` });
  for (const m of rules?.managers ?? []) for (const [code, asked] of [['WAITING_OFF', m], ['SCRIPTS_OFF', m.scripts]]) if (asked) {
    const r = await probe(m.name, asked, { cwd: root, control, env });
    if (!r.present) fault(code, `${code === 'WAITING_OFF' ? 'The waiting time' : 'The rule for install scripts'} is not shown to be on. ${r.message}`);
  }
  return { errors, warnings };
}

module.exports = { FILE, RECORD, CHECK, parse, parseRecord, load, needed, look, permitted };
